// IT Soluce — Rayon coques de la boutique, construit sur le catalogue iservices.be.
// Edge Function Supabase : coques-iservices. Protégée par l'en-tête x-sync-jeton (table sync_jeton).
//  { "action": "sync" }   : relit les fiches coques (modèles, couleurs, stock, photos source) et met la
//                           boutique à jour : nouveaux modèles ajoutés, modèles disparus mis à 0.
//                           FICHES_PAR_APPEL fiches par appel, les plus anciennement lues d'abord.
//  { "action": "photos" } : copie dans le stockage Supabase les photos des coques qui n'en ont pas encore
//                           (PHOTOS_PAR_APPEL au plus). Aucun lien vers un site tiers dans la boutique.
// Textes (présentation, points forts, caractéristiques) : par catégorie, dans assets/boutique/vues.js.
// Prix : réglage « coque_prix_<catégorie> » (ERP > Gestion > Mes réglages), appliqué par boutique_coques_prix().
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const SITE = "https://iservices.be";
const PLAN = `${SITE}/feed/sitemap/sitemap-online-products.xml`;
const UA = "Mozilla/5.0 (compatible; itsoluce-coques/1.0)";
const FICHES_PAR_APPEL = 3;
const PHOTOS_PAR_APPEL = 45;
const IMAGES_MAX = 4;
const IMG_MAX_OCTETS = 5_000_000;
const PAUSE_MS = 1500;
const BUDGET_MS = 120_000;

// gamme : catégorie affichée en boutique ; t : type écrit dans le nom de l'article
type Fiche = { id: number; g: string; t: string; mk: string };
const FICHES: Fiche[] = [
  { id: 1840, g: "ring", t: "avec ring holder", mk: "Apple" },
  { id: 1482, g: "transp_coloree", t: "transparente colorée MagSafe", mk: "Apple" },
  { id: 1481, g: "cuir", t: "en cuir MagSafe", mk: "Apple" },
  { id: 1565, g: "cuir", t: "en cuir MagSafe", mk: "Samsung" },
  { id: 1127, g: "transp_magsafe", t: "transparente MagSafe", mk: "Apple" },
  { id: 1569, g: "transp_magsafe", t: "transparente MagSafe", mk: "Google" },
  { id: 275, g: "transp", t: "transparente", mk: "Samsung" },
  { id: 528, g: "transp", t: "transparente", mk: "Xiaomi" },
  { id: 1180, g: "transp", t: "transparente", mk: "Huawei" },
  { id: 251, g: "silicone", t: "en silicone MagSafe", mk: "Apple" },
  { id: 273, g: "silicone", t: "en silicone", mk: "Samsung" },
  { id: 1568, g: "silicone", t: "en silicone", mk: "Google" },
  { id: 634, g: "silicone", t: "en silicone", mk: "Xiaomi" },
  { id: 525, g: "silicone", t: "en silicone", mk: "Huawei" },
];
// prix de départ ; boutique_coques_prix() applique ensuite le réglage de l'ERP
const PRIX_DEFAUT: Record<string, number> = { ring: 29.95, transp_coloree: 24.95, cuir: 29.95, transp_magsafe: 29.95, transp: 24.95, silicone: 24.95 };
const MARQUE_RANG: Record<string, number> = { Apple: 1, Samsung: 2, Google: 3, Xiaomi: 4, Huawei: 5 };

// couleurs : libellés source (parfois en portugais) → libellé français et pastille
const COUL: Record<string, [string, string]> = {
  noir: ["Noir", "#1d1d1f"], blanc: ["Blanc", "#f5f5f0"], rouge: ["Rouge", "#c9302c"], bleu: ["Bleu", "#2f5d9e"],
  "bleu clair": ["Bleu clair", "#9cc3e6"], "bleu marine": ["Bleu marine", "#1f2b47"], gris: ["Gris", "#8e8e93"],
  marron: ["Marron", "#7b4a2d"], vert: ["Vert", "#3d6b52"], "vert clair": ["Vert clair", "#a8d5a2"], rose: ["Rose", "#e9a7c4"],
  jaune: ["Jaune", "#f2d15c"], orange: ["Orange", "#f08a3c"], violet: ["Violet", "#8a6fb8"], lavanda: ["Lavande", "#c7b9e6"],
  lavande: ["Lavande", "#c7b9e6"], "roxo escuro": ["Violet foncé", "#4b2e6b"], areia: ["Sable", "#d8c3a5"], sable: ["Sable", "#d8c3a5"],
  beige: ["Beige", "#e8dcc4"], vin: ["Bordeaux", "#6d1f2f"], "transparent givre": ["Transparent givré", "#e9eef5"],
  transparent: ["Transparent", "#e9eef5"], argente: ["Argenté", "#c9ccd1"], titane: ["Titane", "#b9b4ab"], "dore desert": ["Doré désert", "#c8a878"],
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const imageSure = (u: unknown): u is string => typeof u === "string" && /^https:\/\/r\.iservices\.be\/common\/(online_products|products)\/[\w\-.\/]+\.(webp|jpe?g|png)$/i.test(u);
const pageSure = (u: string) => /^https:\/\/iservices\.be\/produit\/\d+-[a-z0-9\-]+$/.test(u);
const texteSur = (v: unknown, max = 80) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

async function texte(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr-BE,fr;q=0.9" }, signal: AbortSignal.timeout(25_000) });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
  return await r.text();
}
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

// nom du modèle tel qu'affiché en boutique (« Samsung Galaxy … », « Google Pixel … », etc.)
function modele(mk: string, v: string): string {
  let m = texteSur(v, 60);
  if (mk === "Apple") return /^iphone\b/i.test(m) ? m.replace(/^iphone/i, "iPhone") : "iPhone " + m;
  if (mk === "Samsung") {
    m = m.replace(/^samsung\s*/i, "").replace(/^galaxy\s*/i, "").replace(/^(S\d+)\s+Plus\b/i, "$1+");
    return "Samsung Galaxy " + m;
  }
  if (mk === "Google") { m = m.replace(/^google\s*/i, "").replace(/^pixel\s*/i, ""); return "Google Pixel " + m; }
  if (mk === "Huawei") return "Huawei " + m.replace(/^huawei\s*/i, "");
  if (mk === "Xiaomi") {
    m = m.replace(/^xiaomi\s*/i, "").replace(/^poco\b/i, "Poco");
    if (/^(redmi|poco)\b/i.test(m)) return m.replace(/^redmi/i, "Redmi");
    if (/^note\b/i.test(m)) return "Redmi " + m;
    return "Xiaomi " + m;
  }
  return m;
}
function couleur(v: string): [string, string] | null {
  const k = plat(v);
  if (!k) return null;
  return COUL[k] ?? [texteSur(v, 30).replace(/^./, (c) => c.toUpperCase()), "#e5e5ea"];
}
// photos : première série continue d'ordres (les vues de la coque), IMAGES_MAX au plus
function vues(l: any[]): string[] {
  const t = (l ?? []).filter((x) => !x?.is_video && imageSure(x?.path)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const out: string[] = [];
  for (let i = 0; i < t.length && out.length < IMAGES_MAX; i++) { if (i && t[i].order !== t[i - 1].order + 1) break; out.push(t[i].path); }
  return out;
}
// adresse actuelle de chaque fiche (l'identifiant numérique est stable, le texte de l'adresse peut changer)
async function adresses(): Promise<Map<number, string>> {
  const xml = await texte(PLAN);
  const out = new Map<number, string>();
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const u = m[1].trim();
    if (!pageSure(u)) continue;
    const id = Number(u.split("/").pop()!.split("-")[0]);
    if (FICHES.some((f) => f.id === id) && !out.has(id)) out.set(id, u);
  }
  return out;
}

async function lireFiche(sb: SupabaseClient, f: Fiche, url: string) {
  const d = donnees(await texte(url), "__ONLINE_PRODUCTS_PAGE__");
  const D = d?.data;
  if (!D || !Array.isArray(D.combinations)) throw new Error("fiche illisible");
  const groupes: any[] = Array.isArray(D.attributes) ? D.attributes : [];
  const val = new Map<number, { g: string; v: string; pos: number }>();
  for (const g of groupes) {
    const gn = plat(String(g?.name ?? ""));
    const type = /^(modele|modelo)$/.test(gn) ? "mod" : /^(couleur|cor|color)$/.test(gn) ? "col" : "";
    if (!type) continue;
    for (const v of g.values ?? []) val.set(Number(v.attribute_id), { g: type, v: String(v.attribute_value ?? ""), pos: Number(v.attribute_position) || 0 });
  }
  const imgProduit = vues(D.images);
  const vus = new Map<string, any>();
  for (const c of D.combinations) {
    const ref = `${Number(D.id_product) || f.id}-${Number(c?.id_product_attribute) || 0}`;
    if (!/^\d+-\d+$/.test(ref) || ref.endsWith("-0")) continue;
    const at = (c.attribute_ids ?? []).map((x: number) => val.get(Number(x))).filter(Boolean);
    const mod = at.find((x: any) => x.g === "mod"), col = at.find((x: any) => x.g === "col");
    if (!mod) continue;
    const pour = modele(f.mk, mod.v), cl = col ? couleur(col.v) : null;
    const stock = Math.max(0, Math.floor(Number(c.stock ?? c?.pricing?.stock) || 0));
    let imgs = vues(c.images);
    if (!imgs.length) imgs = imgProduit.slice(0, 2);
    // un même modèle et une même couleur peuvent apparaître deux fois dans la source : on garde la mieux fournie
    const cle = plat(pour + "|" + (cl ? cl[0] : ""));
    const prec = vus.get(cle);
    if (prec && (prec.isv_stock > 0 || stock === 0)) continue;
    vus.set(cle, {
      isv_ref: ref, pour, cl, stock, imgs, pos: mod.pos,
      isv_stock: stock,
    });
  }
  const now = new Date().toISOString();
  const { data: exist, error } = await sb.from("boutique_produits").select("id, isv_ref, isv_imgs").like("isv_ref", `${Number(D.id_product) || f.id}-%`);
  if (error) throw error;
  const parRef = new Map((exist ?? []).map((x: any) => [x.isv_ref, x]));
  const nouveaux: any[] = [], majs: any[] = [];
  for (const v of vus.values()) {
    const nom = `Coque de protection ${f.t}` + (v.cl ? ` · ${v.cl[0]}` : "");
    const commun = {
      nom, pour: v.pour, marque: f.mk, marque_txt: "IT Soluce", gamme: f.g, couleur: v.cl ? v.cl[0] : null, couleur_hex: v.cl ? v.cl[1] : "#e9eef5",
      isv_stock: v.isv_stock, isv_vu_le: now, isv_imgs: v.imgs,
      ordre: (MARQUE_RANG[f.mk] ?? 9) * 10000 + Math.max(0, 9999 - v.pos),
    };
    const e = parRef.get(v.isv_ref);
    if (e) {
      // photos source changées : on recopiera (galerie remise à vide)
      const change = JSON.stringify(e.isv_imgs ?? []) !== JSON.stringify(v.imgs);
      majs.push({ id: e.id, ...commun, ...(change ? { image: null, galerie: null } : {}) });
    } else {
      nouveaux.push({
        id: "ic" + v.isv_ref.replace("-", "_"), type: "accessoire", categorie: "coques", etat: "neuf", isv_ref: v.isv_ref, actif: true,
        prix: PRIX_DEFAUT[f.g] ?? 24.95, ajout_auto: now, compat: [], pho: "Photo d’illustration", ...commun,
      });
    }
  }
  for (const m of majs) { const { id, ...r } = m; const { error: e } = await sb.from("boutique_produits").update(r).eq("id", id); if (e) throw e; }
  if (nouveaux.length) { const { error: e } = await sb.from("boutique_produits").insert(nouveaux); if (e) throw e; }
  // déclinaisons qui ont disparu de la source : plus en vente (stock 0), l'article reste pour l'historique
  const gardes = new Set([...vus.values()].map((v) => v.isv_ref));
  const partis = (exist ?? []).filter((x: any) => !gardes.has(x.isv_ref)).map((x: any) => x.id);
  if (partis.length) await sb.from("boutique_produits").update({ isv_stock: 0, isv_vu_le: now }).in("id", partis);
  return { fiche: f.id, declinaisons: vus.size, nouvelles: nouveaux.length, maj: majs.length, retirees: partis.length };
}

async function sync(sb: SupabaseClient, ids: unknown) {
  const t0 = Date.now();
  // fiches à relire : celles demandées, sinon les plus anciennement lues (au plus FICHES_PAR_APPEL)
  const { data: lus } = await sb.from("boutique_produits").select("isv_ref, isv_vu_le").not("isv_ref", "is", null).order("isv_vu_le", { ascending: false });
  const derniere = new Map<number, number>();
  for (const r of lus ?? []) { const id = Number(String(r.isv_ref).split("-")[0]); if (!derniere.has(id)) derniere.set(id, new Date(r.isv_vu_le ?? 0).getTime()); }
  const demandees = Array.isArray(ids) ? ids.map(Number).filter((n) => FICHES.some((f) => f.id === n)) : [];
  const semaine = Date.now() - 6.5 * 86400e3;
  const choix = (demandees.length ? FICHES.filter((f) => demandees.includes(f.id)) : FICHES.filter((f) => (derniere.get(f.id) ?? 0) < semaine)
    .sort((a, b) => (derniere.get(a.id) ?? 0) - (derniere.get(b.id) ?? 0))).slice(0, FICHES_PAR_APPEL);
  if (!choix.length) return { rien: true };
  const urls = await adresses();
  const res: unknown[] = [];
  for (const f of choix) {
    if (Date.now() - t0 > BUDGET_MS) break;
    await pause(PAUSE_MS);
    const u = urls.get(f.id);
    if (!u) { res.push({ fiche: f.id, erreur: "fiche absente du plan du site" }); continue; }
    try { res.push(await lireFiche(sb, f, u)); } catch (e) { res.push({ fiche: f.id, erreur: String((e as Error).message).slice(0, 200) }); }
  }
  const { data: n } = await sb.rpc("boutique_coques_prix");
  return { res, prix_maj: n ?? 0 };
}

async function copier(sb: SupabaseClient, url: string): Promise<string | null> {
  // nom de fichier = empreinte de l'adresse source : une photo partagée par plusieurs coques n'est copiée qu'une fois
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(url)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 20);
  const ext0 = (url.match(/\.(webp|jpe?g|png)$/i)?.[1] ?? "").toLowerCase().replace("jpeg", "jpg");
  const chemin = `coques/${h}.${ext0}`;
  const pub = sb.storage.from("boutique").getPublicUrl(chemin).data.publicUrl;
  const deja = await fetch(pub, { method: "HEAD" });
  if (deja.ok) return pub;
  const r = await fetch(url, { headers: { "User-Agent": UA, Referer: SITE + "/" }, signal: AbortSignal.timeout(20_000) });
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) { await r.body?.cancel(); return null; }
  const oct = new Uint8Array(await r.arrayBuffer());
  if (!oct.length || oct.length > IMG_MAX_OCTETS) return null;
  const up = await sb.storage.from("boutique").upload(chemin, oct, { contentType: type, upsert: true });
  if (up.error) throw up.error;
  await pause(250);
  return pub;
}

async function photos(sb: SupabaseClient) {
  const t0 = Date.now();
  const { data, error } = await sb.from("boutique_produits").select("id, isv_imgs").not("isv_ref", "is", null).is("galerie", null).gt("isv_stock", 0).order("ordre").limit(60);
  if (error) throw error;
  let copiees = 0, faits = 0;
  const erreurs: string[] = [];
  for (const p of data ?? []) {
    if (Date.now() - t0 > BUDGET_MS || copiees >= PHOTOS_PAR_APPEL) break;
    const src = (Array.isArray(p.isv_imgs) ? p.isv_imgs : []).filter(imageSure).slice(0, IMAGES_MAX);
    const pub: string[] = [];
    let echec = false;
    for (const u of src) {
      try { const x = await copier(sb, u); if (x) { pub.push(x); copiees++; } } catch (e) { echec = true; erreurs.push(String((e as Error).message).slice(0, 120)); }
    }
    // erreur réseau sans aucune photo copiée : on réessaiera au prochain appel ; trop d'erreurs : on s'arrête
    if (echec && !pub.length) { if (erreurs.length >= 5) break; continue; }
    // aucune photo source : galerie vide (la fiche affiche « Photo à venir »), pour ne pas la retraiter sans fin
    await sb.from("boutique_produits").update({ galerie: pub, image: pub[0] ?? null }).eq("id", p.id);
    faits++;
  }
  return { articles: faits, photos: copiees, erreurs: erreurs.slice(0, 5) };
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "sync") return json(await sync(sb, corps.ids));
    if (corps.action === "photos") return json(await photos(sb));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    return json({ erreur: String((e as Error).message ?? e) }, 500);
  }
});
