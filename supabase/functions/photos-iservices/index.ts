// IT Soluce — Photos des appareils de la boutique (source : iservices.be, fond blanc, sans filigrane)
// Edge Function Supabase : photos-iservices. Protégée par l'en-tête x-sync-jeton (table sync_jeton).
//  { "action": "auto" }            : traite les appareils sans photo iServices ou avec moins de 2 photos (PAR_APPEL par appel).
//  { "action": "auto", "ids": [] } : traite ces articles-là (au plus PAR_APPEL).
// Ordre de recherche : fiche boutique iServices (galerie dans la couleur de l'article), sinon page
// réparation du modèle (une photo). Les images sont copiées dans le stockage Supabase : aucun lien
// vers un site tiers n'apparaît dans la boutique. Une tentative est notée (photos_isv_le) : un article
// sans correspondance n'est réessayé qu'au bout de 7 jours.
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const SITE = "https://iservices.be";
const PLANS = [`${SITE}/feed/sitemap/sitemap-online-products.xml`, `${SITE}/feed/sitemap/sitemap-equipments.xml`];
const UA = "Mozilla/5.0 (compatible; itsoluce-photos/1.0)";
const PAR_APPEL = 4;
const IMAGES_MAX = 6;
const IMG_MAX_OCTETS = 5_000_000;
const REESSAI_J = 7;
const PAUSE_MS = 1200;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const imageSure = (u: unknown): u is string => typeof u === "string" && /^https:\/\/r\.iservices\.be\/common\/(online_products|products)\/[\w\-.\/]+\.(webp|jpe?g|png)$/i.test(u);
const pageSure = (u: string) => /^https:\/\/iservices\.be\/(produit|reparation)\/[a-z0-9\-\/]+$/.test(u);

async function texte(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr-BE,fr;q=0.9" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
  return await r.text();
}
// données JSON posées dans la page : window.<nom> = {...};
function donnees(html: string, nom: string): any {
  const i = html.indexOf(`window.${nom} =`);
  if (i < 0) return null;
  const s = html.slice(i + nom.length + 9).trimStart();
  let prof = 0, dansChaine = false, echap = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (dansChaine) { if (echap) echap = false; else if (c === "\\") echap = true; else if (c === '"') dansChaine = false; continue; }
    if (c === '"') dansChaine = true;
    else if (c === "{") prof++;
    else if (c === "}" && --prof === 0) { try { return JSON.parse(s.slice(0, k + 1)); } catch { return null; } }
  }
  return null;
}

// index des pages : dernier segment d'adresse normalisé → adresse (boutique d'abord, réparation ensuite)
async function index() {
  const prod = new Map<string, string>(), rep = new Map<string, string>();
  for (const plan of PLANS) {
    const xml = await texte(plan);
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const u = m[1].trim();
      if (!pageSure(u)) continue;
      const seg = u.split("/").pop()!;
      if (u.includes("/produit/")) { const cle = seg.replace(/^\d+-/, ""); if (!prod.has(cle)) prod.set(cle, u); }
      else if (!rep.has(seg)) rep.set(seg, u);
    }
    await pause(PAUSE_MS);
  }
  return { prod, rep };
}

// images de la fiche boutique : la déclinaison de la même couleur en priorité
function imagesBoutique(d: any, couleur: string | null): string[] {
  const D = d?.data;
  if (!D) return [];
  // vues de l'appareil = première série continue (ordres 12, 13, 14…) ; après un saut viennent la boîte
  // et les accessoires du vendeur (logo, fond coloré) : écartés
  const vues = (l: any[]) => {
    const t = (l ?? []).filter((x) => !x?.is_video && imageSure(x?.path)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const out: string[] = [];
    for (let i = 0; i < t.length; i++) { if (i && t[i].order !== t[i - 1].order + 1) break; out.push(t[i].path); }
    return out;
  };
  if (couleur) {
    const c = norm(couleur);
    const rx = new RegExp(`(^|-)${c}(-|$)`);
    const comb = (D.combinations ?? []).find((x: any) => rx.test(norm(String(x?.name ?? ""))) && (x.images ?? []).length);
    if (comb) return vues(comb.images).slice(0, IMAGES_MAX);
  }
  // couleur absente : la photo principale seule (la galerie générale mélange les couleurs)
  return [D.image].filter(imageSure);
}

async function copier(sb: SupabaseClient, url: string, chemin: string): Promise<string | null> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Referer: SITE + "/" }, signal: AbortSignal.timeout(20_000) });
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) { await r.body?.cancel(); return null; }
  const oct = new Uint8Array(await r.arrayBuffer());
  if (!oct.length || oct.length > IMG_MAX_OCTETS) return null;
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const up = await sb.storage.from("boutique").upload(`${chemin}.${ext}`, oct, { contentType: type, upsert: true });
  if (up.error) throw up.error;
  return sb.storage.from("boutique").getPublicUrl(`${chemin}.${ext}`).data.publicUrl;
}

async function auto(sb: SupabaseClient, ids: unknown) {
  const t0 = Date.now();
  let q = sb.from("boutique_produits").select("id, marque, couleur, image, galerie, photos_isv_le, boutique_modeles(nom, marque)").eq("actif", true).eq("type", "telephone");
  const choix = Array.isArray(ids) ? ids.filter((x) => typeof x === "string" && /^[\w-]{1,40}$/.test(x)).slice(0, PAR_APPEL) : [];
  if (choix.length) q = q.in("id", choix);
  const { data: lus, error } = await q.order("image", { ascending: true, nullsFirst: true }).limit(500);
  if (error) throw error;
  // une seule photo ne suffit pas : la fiche doit montrer plusieurs vues
  // seules les photos iServices copiées (tel/isv) sont admises : toute autre source est remplacée
  const isv = (u: unknown) => typeof u === "string" && u.includes("/boutique/tel/isv/");
  const tous = (lus ?? []).filter((p: any) => choix.length || !isv(p.image) || !Array.isArray(p.galerie) || p.galerie.length < 2 || !p.galerie.every(isv));
  const limite = Date.now() - REESSAI_J * 86400e3;
  const prods = (tous ?? []).filter((p: any) => choix.length || !p.photos_isv_le || new Date(p.photos_isv_le).getTime() < limite).slice(0, PAR_APPEL);
  if (!prods?.length) return { rien: true };
  const { prod, rep } = await index();
  const res: Record<string, unknown>[] = [];
  for (const p of prods as any[]) {
    if (Date.now() - t0 > 110_000) break;
    const modele = String(p.boutique_modeles?.nom ?? "");
    const marque = String(p.marque || p.boutique_modeles?.marque || (/^galaxy\b/i.test(modele) ? "Samsung" : /^pixel\b/i.test(modele) ? "Google" : ""));
    const cles = [...new Set([norm(`${marque} ${modele}`), norm(modele)].filter(Boolean))];
    try {
      let images: string[] = [], source = "";
      const up = cles.map((c) => prod.get(c)).find(Boolean);
      if (up) {
        const d = donnees(await texte(up), "__ONLINE_PRODUCTS_PAGE__");
        images = imagesBoutique(d, p.couleur);
        source = "boutique";
        await pause(PAUSE_MS);
      }
      if (!images.length) {
        const ur = cles.map((c) => rep.get(c)).find(Boolean);
        if (ur) {
          const d = donnees(await texte(ur), "__PAGE__");
          images = [d?.payload?.product?.image].filter(imageSure);
          source = "réparation";
          await pause(PAUSE_MS);
        }
      }
      if (!images.length) throw new Error(`aucune page iServices pour « ${cles.join(" / ")} »`);
      const pub: string[] = [];
      for (let i = 0; i < images.length; i++) {
        const u = await copier(sb, images[i], `tel/isv/${p.id}-${i + 1}`);
        if (u) pub.push(u + "?v=" + new Date().toISOString().slice(0, 10));
        await pause(300);
      }
      if (!pub.length) throw new Error("images illisibles");
      const maj: Record<string, unknown> = { photos_isv_le: new Date().toISOString() };
      const galIsv = Array.isArray(p.galerie) && p.galerie.length && p.galerie.every(isv);
      if (!isv(p.image)) maj.image = pub[0];
      if (!galIsv || p.galerie.length < pub.length) maj.galerie = pub;
      await sb.from("boutique_produits").update(maj).eq("id", p.id);
      res.push({ id: p.id, source, photos: pub.length });
    } catch (e) {
      await sb.from("boutique_produits").update({ photos_isv_le: new Date().toISOString() }).eq("id", p.id);
      res.push({ id: p.id, erreur: String((e as Error).message).slice(0, 200) });
    }
  }
  return { traites: res.length, index: { boutique: prod.size, reparation: rep.size }, res };
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "auto") return json(await auto(sb, corps.ids));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    return json({ erreur: String((e as Error).message ?? e) }, 500);
  }
});
