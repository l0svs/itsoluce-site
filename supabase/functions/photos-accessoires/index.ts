// IT Soluce — Photos des accessoires (câbles, chargeurs, montres, etc.) sans photo.
// Edge Function Supabase : photos-accessoires (en-tête x-sync-jeton requis). Appelée deux fois par jour (pg_cron).
// Recherche Google Images (SerpAPI, secret SERPAPI_KEY) ; seules sont gardées les images :
//  - hébergées par la marque elle-même ou par un grand revendeur (jamais par un fournisseur) ;
//  - JPEG ou WebP, au moins 500 px, sur fond blanc (bords de l'image vérifiés pixel par pixel).
// Rien de valable : la fiche reste en « Photo à venir », nouvel essai 30 jours plus tard.
// Quota SerpAPI : RESERVE recherches toujours laissées à la veille des prix.
//  { "action": "telephones" } : appareils sans photo iServices, une recherche par modèle et couleur
//    (photos copiées dans tel/web/, appliquées à toutes les offres de ce modèle dans cette couleur).
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { decoder as decWebp } from "./webp.ts";

const ARTICLES_PAR_APPEL = 3;
const PHOTOS_MAX = 3;
const RESERVE = 40;
const IMG_MAX_OCTETS = 5_000_000;
const UA = "Mozilla/5.0 (compatible; itsoluce-photos/1.0)";
const INTERDITS = /(utopya|iservices|coverme|foneday|mobilax|alibaba|aliexpress|temu|ebay|shutterstock|alamy|istock|gettyimages|dreamstime|depositphotos|123rf|pinterest|facebook|instagram)/i;
const REVENDEURS = /(^|\.)(bol\.com|coolblue\.(be|nl)|mediamarkt\.(be|nl|de|fr)|fnac\.(be|com)|vandenborre\.be|krefel\.be|amazon\.(com|fr|de|nl|com\.be)|m\.media-amazon\.com|boulanger\.com|darty\.com|ldlc\.com|currys\.co\.uk|bestbuy\.com|backmarket\.(be|fr)|cdiscount\.com)$/i;
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

// JPEG : codec mozjpeg en WebAssembly, fichier vérifié par empreinte SHA-256
let jpeg: Promise<any> | null = null;
async function decJpeg(oct: Uint8Array) {
  jpeg ??= (async () => {
    const r = await fetch("https://cdn.jsdelivr.net/npm/@jsquash/jpeg@1.6.0/codec/dec/mozjpeg_dec.wasm", { signal: AbortSignal.timeout(20_000) });
    const b = new Uint8Array(await r.arrayBuffer());
    const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b))).map((x) => x.toString(16).padStart(2, "0")).join("");
    if (h !== "a7c4b12169817e779ff4af137981393ae924944e167ad1bd95747c9199162d3e") throw new Error("wasm jpeg : empreinte inattendue");
    const m = await WebAssembly.compile(b);
    const { default: f } = await import("npm:@jsquash/jpeg@1.6.0/codec/dec/mozjpeg_dec.js");
    return await f({ noInitialRun: true, instantiateWasm: (i: any, cb: any) => { const x = new WebAssembly.Instance(m, i); cb(x); return x.exports; } });
  })().catch((e) => { jpeg = null; throw e; });
  const r = (await jpeg).decode(oct, true);
  if (!r) throw new Error("décodage JPEG impossible");
  return { data: r.data as Uint8ClampedArray, width: r.width as number, height: r.height as number };
}
// fond blanc : au moins 92 % des pixels du cadre extérieur (4 %) quasi blancs
function fondBlanc(im: { data: Uint8ClampedArray; width: number; height: number }) {
  const { data: D, width: W, height: H } = im, m = Math.max(2, Math.round(0.04 * Math.min(W, H)));
  let n = 0, b = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    if (x >= m && x < W - m && y >= m && y < H - m) continue;
    const k = 4 * (y * W + x); n++;
    if (D[k + 3] < 20 || Math.min(D[k], D[k + 1], D[k + 2]) > 236) b++;
  }
  return n > 0 && b / n >= 0.92;
}
function hoteOk(u: string, marque: string): boolean {
  let h = "";
  try { const x = new URL(u); if (x.protocol !== "https:") return false; h = x.hostname.toLowerCase(); } catch { return false; }
  if (INTERDITS.test(h)) return false;
  const mk = plat(marque);
  return (mk.length >= 3 && h.replace(/[^a-z0-9]/g, "").includes(mk)) || REVENDEURS.test(h);
}

async function quota(cle: string): Promise<number> {
  const r = await fetch("https://serpapi.com/account.json?api_key=" + encodeURIComponent(cle), { signal: AbortSignal.timeout(15_000) });
  const j = await r.json().catch(() => ({}));
  const n = Number(j.total_searches_left ?? j.plan_searches_left);
  return Number.isFinite(n) ? n : 0;
}
async function chercher(cle: string, q: string): Promise<any[]> {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_images", q, gl: "be", hl: "fr", api_key: cle }).toString();
  const r = await fetch(u, { signal: AbortSignal.timeout(30_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("SerpAPI : " + String(j.error ?? r.status).slice(0, 150));
  return Array.isArray(j.images_results) ? j.images_results : [];
}

async function images(sb: SupabaseClient, cle: string, q0: string, marque: string, prefixe: string): Promise<string[]> {
  const q = q0.replace(/[<>"]/g, "").slice(0, 120) + " fond blanc";
  const res = await chercher(cle, q);
  const pub: string[] = [];
  for (const r of res.slice(0, 40)) {
    if (pub.length >= PHOTOS_MAX) break;
    const u = String(r.original ?? "");
    if (!hoteOk(u, marque)) continue;
    if (Number(r.original_width) && (Number(r.original_width) < 500 || Number(r.original_height) < 500)) continue;
    // trop grande pour être décodée dans la limite de mémoire de la fonction
    if (Number(r.original_width) * Number(r.original_height) > 9_000_000) continue;
    try {
      const x = await fetch(u, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
      const type = (x.headers.get("content-type") || "").split(";")[0];
      if (!x.ok || !/^image\/(jpeg|webp)$/.test(type)) { await x.body?.cancel(); continue; }
      const oct = new Uint8Array(await x.arrayBuffer());
      if (!oct.length || oct.length > IMG_MAX_OCTETS) continue;
      if (oct.length > 2_500_000) continue;
      const im = type === "image/webp" ? await decWebp(oct) : await decJpeg(oct);
      if (im.width < 500 || im.height < 500 || !fondBlanc(im)) continue;
      const chemin = `${prefixe}-${pub.length + 1}.${type === "image/webp" ? "webp" : "jpg"}`;
      const up = await sb.storage.from("boutique").upload(chemin, oct, { contentType: type, upsert: true });
      if (up.error) throw up.error;
      pub.push(sb.storage.from("boutique").getPublicUrl(chemin).data.publicUrl + "?v=" + Date.now());
    } catch { /* image suivante */ }
  }
  return pub;
}

async function traiter(sb: SupabaseClient, cle: string, p: any) {
  const marque = String(p.marque_txt || p.marque || "").replace(/it soluce/i, "").trim();
  const pub = await images(sb, cle, `${p.nom}`, marque, `acc/${p.id}`);
  await sb.from("boutique_produits").update({ galerie: pub, image: pub[0] ?? null, photo_essai: new Date().toISOString() }).eq("id", p.id);
  return { id: p.id, photos: pub.length };
}

// appareils sans photo iServices : regroupés par modèle et couleur (une recherche par groupe)
async function telephones(sb: SupabaseClient) {
  const cle = Deno.env.get("SERPAPI_KEY");
  if (!cle) return { erreur: "secret SERPAPI_KEY absent" };
  const limite = new Date(Date.now() - 30 * 86400e3).toISOString();
  const { data, error } = await sb.from("boutique_produits").select("id, couleur, image, galerie, photo_essai, boutique_modeles(nom, marque)")
    .eq("actif", true).eq("type", "telephone").limit(500);
  if (error) throw error;
  const isv = (u: unknown) => typeof u === "string" && u.includes("/boutique/tel/isv/");
  const web = (u: unknown) => typeof u === "string" && u.includes("/boutique/tel/web/");
  const groupes = new Map<string, any[]>();
  for (const p of (data ?? []) as any[]) {
    if (isv(p.image) || (Array.isArray(p.galerie) && p.galerie.some(isv))) continue;
    if (web(p.image)) continue;
    if (p.photo_essai && p.photo_essai > limite) continue;
    const m = p.boutique_modeles ?? {};
    const k = `${m.marque ?? ""}|${m.nom ?? ""}|${p.couleur ?? ""}`;
    if (!m.nom) continue;
    (groupes.get(k) ?? groupes.set(k, []).get(k)!).push(p);
  }
  const g = [...groupes.entries()].slice(0, 1); // photos d'appareils lourdes : un groupe par appel (limite de calcul)
  if (!g.length) return { rien: true };
  const reste = await quota(cle);
  if (reste - g.length < RESERVE) return { pause: "quota SerpAPI réservé à la veille des prix", reste };
  const out = [];
  for (const [k, ps] of g) {
    const [marque, nom, couleur] = k.split("|");
    try {
      const pub = await images(sb, cle, `${marque} ${nom} ${couleur}`, marque, `tel/web/${ps[0].id}`);
      const maj: Record<string, unknown> = { photo_essai: new Date().toISOString() };
      if (pub.length) { maj.image = pub[0]; maj.galerie = pub; }
      const { error: e } = await sb.from("boutique_produits").update(maj).in("id", ps.map((p) => p.id));
      if (e) throw e;
      out.push({ groupe: k, offres: ps.length, photos: pub.length });
    } catch (e) { out.push({ groupe: k, erreur: String((e as Error).message).slice(0, 150) }); }
  }
  return { out, reste: reste - g.length };
}

async function auto(sb: SupabaseClient) {
  const cle = Deno.env.get("SERPAPI_KEY");
  if (!cle) return { erreur: "secret SERPAPI_KEY absent" };
  const limite = new Date(Date.now() - 30 * 86400e3).toISOString();
  const { data, error } = await sb.from("boutique_produits").select("id, nom, marque, marque_txt, galerie")
    .eq("actif", true).eq("type", "accessoire")
    .or(`photo_essai.is.null,photo_essai.lt.${limite}`).limit(200);
  if (error) throw error;
  const a = (data ?? []).filter((p: any) => !Array.isArray(p.galerie) || p.galerie.length === 0).slice(0, ARTICLES_PAR_APPEL);
  if (!a.length) return { rien: true };
  const reste = await quota(cle);
  if (reste - a.length < RESERVE) return { pause: "quota SerpAPI réservé à la veille des prix", reste };
  const out = [];
  for (const p of a) { try { out.push(await traiter(sb, cle, p)); } catch (e) { out.push({ id: p.id, erreur: String((e as Error).message).slice(0, 150) }); } }
  return { out, reste: reste - a.length };
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "auto") return json(await auto(sb));
    if (corps.action === "telephones") return json(await telephones(sb));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    console.error("photos-accessoires", (e as Error).message ?? e);
    return json({ erreur: "erreur interne" }, 500);
  }
});
