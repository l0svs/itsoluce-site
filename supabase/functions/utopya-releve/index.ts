// IT Soluce — Relevé Utopya (prix d'achat et stock des appareils)
// Edge Function Supabase : utopya-releve
//  action "demarrer" : se connecte au compte, lit les listes « Devices » (smartphones
//                      et tablettes), met à jour utopya_offres et remplit la file des
//                      fiches produit à relire. Ne démarre que si le dernier passage
//                      date d'au moins 10 h (sauf { "forcer": true }) : un passage le matin,
//                      un passage le soir.
//  action "accessoires" : relit prix et stock des accessoires Utopya vendus en boutique.
//  action "lot"      : relit les fiches produit de la file (stock par grade, garantie)
//                      et clôt le passage quand la file est vide.
//  action "coques"   : découvre les coques COVERME d'une rubrique « Protection » (une marque par appel)
//  action "photos"   : copie dans le stockage Supabase la galerie de la fiche Utopya
//                      (face, dos, profils, dans la couleur exacte de l'offre) des
//                      articles vendus en boutique → boutique_produits.galerie.
// Identifiants : secrets UTOPYA_EMAIL et UTOPYA_PASSWORD (jamais dans le code).
// Appelée par pg_cron avec l'en-tête x-sync-jeton.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const BASE = "https://www.utopya.be";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const LISTES: [string, string][] = [["mobile", "14040"], ["tablette", "14041"]]; // filtre « Type d'appareil »
const PAGES_MAX = 15;          // par liste (40 offres par page)
const PAUSE_MS = 1500;         // entre deux pages
const LOT = 20;                // fiches par appel
const BUDGET_MS = 100_000;     // temps maximum de travail par appel
const ESSAIS_MAX = 3;
const COUVERTURE_MIN = 0.8;    // sous ce ratio, rien n'est retiré
const INTERVALLE_H = 10;       // deux passages par jour (matin et soir)

const ACC_AGE_H = 6;           // accessoires : relus s'ils datent de plus de 6 h (matin et soir)
const COQUES_AGE_H = 23;        // stock des coques : relu une fois par jour
const COQUES_LOT = 15;         // coques relues par appel (au plus)

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ── Session navigateur minimale : cookies + redirections ──
class Session {
  jar = new Map<string, string>();
  garder(h: Headers) {
    for (const c of h.getSetCookie()) {
      const kv = c.split(";")[0], i = kv.indexOf("=");
      if (i > 0) this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
    }
  }
  async aller(url: string, init: RequestInit = {}) {
    let u = new URL(url, BASE).toString(), opts = init;
    for (let n = 0; n < 8; n++) {
      const h = new Headers(opts.headers);
      h.set("User-Agent", UA);
      h.set("Accept-Language", "fr-BE,fr;q=0.9");
      h.set("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8");
      if (this.jar.size) h.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
      const r = await fetch(u, { ...opts, headers: h, redirect: "manual" });
      this.garder(r.headers);
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) { await r.body?.cancel(); u = new URL(loc, u).toString(); opts = {}; continue; }
      return { url: u, status: r.status, html: await r.text() };
    }
    throw new Error("trop de redirections");
  }
}
async function connecter(s: Session) {
  const email = Deno.env.get("UTOPYA_EMAIL"), mdp = Deno.env.get("UTOPYA_PASSWORD");
  if (!email || !mdp) throw new Error("secrets UTOPYA_EMAIL / UTOPYA_PASSWORD absents");
  const p = await s.aller("/customer/account/login/");
  const fk = (p.html.match(/name="form_key"[^>]*value="([^"]+)"/) || p.html.match(/value="([^"]+)"[^>]*name="form_key"/) || [])[1] ?? "";
  const corps = new URLSearchParams({ form_key: fk, "login[username]": email, "login[password]": mdp, send: "" });
  const r = await s.aller("/customer/account/loginPost/", { method: "POST", body: corps, headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: p.url, Origin: BASE } });
  if (!(r.url.includes("/customer/account") && !r.url.includes("/login"))) throw new Error("connexion Utopya refusée (statut " + r.status + ")");
}

// ── Lecture des pages ──
const ENT: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const texte = (s: string) => decode(s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const lirePrix = (s: string | undefined) => { if (!s) return null; const m = decode(s).replace(/[\s\u00a0\u202f]/g, "").match(/(\d+(?:[.,]\d{1,2})?)/); return m ? Number(m[1].replace(",", ".")) : null; };

function analyserNom(nom: string, marqueCarte: string) {
  const m = nom.match(/^(.*?)\s+(\d+)\s*(Go|To|GB|TB)\b\s*(.*)$/i);
  let modele = (m ? m[1] : nom).trim();
  const cap = m ? Number(m[2]) * (/^t/i.test(m[3]) ? 1024 : 1) : null;
  const us = /version\s+usa?\b/i.test(nom);
  const couleur = (m ? m[4] : "").replace(/version\s+usa?\b/i, "").replace(/\s+/g, " ").trim() || null;
  const marque = marqueCarte || (/^(iphone|ipad)/i.test(modele) ? "Apple" : /^galaxy/i.test(modele) ? "Samsung" : /^(redmi|poco)/i.test(modele) ? "Xiaomi" : /^pixel/i.test(modele) ? "Google" : modele.split(" ")[0]);
  modele = modele.replace(/^(Apple|Samsung|Google|Honor|Motorola|Huawei|Lenovo)\s+/i, "").replace(/^Xiaomi\s+(?=(Redmi|Poco|Mi)\b)/i, "").trim();
  return { modele, cap, couleur, us, marque };
}
function cartes(html: string, type: string) {
  return html.split(/<article class="uto-card\b/).slice(1).map((b) => {
    b = b.split("</article>")[0];
    const d = (n: string) => { const m = b.match(new RegExp(`data-${n}="([^"]*)"`)); return m ? decode(m[1]) : null; };
    const pr = (b.match(/class="uto-card__prices">([\s\S]*?)<\/div>/) || [])[1] ?? "";
    const actuel = lirePrix((pr.replace(/<s\b[\s\S]*?<\/s>/g, "").match(/data-uto-price>([^<]+)</) || [])[1]);
    const barre = lirePrix((pr.match(/<s\b[\s\S]*?data-uto-price>([^<]+)</) || [])[1]);
    const cfg = texte((b.match(/class="uto-card__cfg">([\s\S]*?)<\/p>/) || [])[1] ?? "");
    const tags = [...b.matchAll(/<span class="uto-tag[^"]*">([\s\S]*?)<\/span>/g)].map((m) => texte(m[1]).toLowerCase());
    const nom = d("name") ?? "";
    const n = analyserNom(nom, decode((b.match(/class="uto-card__logo"[^>]*alt="([^"]*)"/) || [])[1] ?? ""));
    const [etat, gr] = cfg.split("·").map((x) => x.trim());
    const grade = gr ? (/mix/i.test(gr) ? "Mix" : (gr.match(/Grade\s+([A-Z])\b/i) || [])[1]?.toUpperCase() ?? null) : null;
    return {
      sku: d("sku"), pid: d("pid"), nom, url: (b.match(/<a href="([^"]+)" class="uto-card__name"/) || [])[1] ?? null,
      type, marque: n.marque || null, modele: n.modele, capacite_go: n.cap, couleur: n.couleur, version_us: n.us,
      etat: etat || null, grade,
      tva: tags.some((t) => t.includes("marge")) ? "marge" : tags.some((t) => t.includes("classique")) ? "classique" : null,
      prix: actuel, prix_barre: barre,
    };
  }).filter((c) => c.sku && c.url && c.prix !== null && c.prix > 0);
}
const suivante = (html: string) => decode((html.match(/<a[^>]*href="([^"]+)"[^>]*class="[^"]*pages-item-next/) || html.match(/class="[^"]*pages-item-next[^"]*"[^>]*href="([^"]+)"/) || [])[1] ?? "") || null;

// fiche produit : une ligne par grade (la ligne active n'a pas de lien)
function grades(html: string, urlPage: string) {
  const out: { url: string; grade: string | null; stock: number; prix: number | null }[] = [];
  for (const m of html.matchAll(/<(span|a) class="uto-pp__var-row[^"]*"(?:\s+href="([^"]+)")?[^>]*>([\s\S]*?)<\/\1>\s*<\/li>/g)) {
    const corps = m[3];
    const st = texte((corps.match(/class="uto-pp__var-stock">([\s\S]*?)<\/span>/) || [])[1] ?? "");
    const n = st.match(/(\d+)\s*en stock/i);
    out.push({
      url: m[2] ? decode(m[2]) : urlPage,
      grade: (corps.match(/uto-pp__grade--([a-z])/i) || [])[1]?.toUpperCase() ?? null,
      stock: n ? Number(n[1]) : 0,
      prix: lirePrix((corps.match(/data-uto-price>([^<]+)</) || [])[1]),
    });
  }
  // fiche à variante unique (tablettes) : pas de bloc des grades, le stock est le maximum du sélecteur de quantité
  const qmax = Number((decode((html.match(/class="uto-pp__qty"[^>]*data-cfg="([^"]+)"/) || [])[1] ?? "").match(/"max"\s*:\s*(\d+)/) || [])[1]);
  if (!out.length && Number.isFinite(qmax) && qmax >= 0) out.push({ url: urlPage, grade: null, stock: qmax, prix: null });
  const t = texte(html);
  return { lignes: out, garantie: Number((t.match(/Garantie\s+(\d{1,2})\s+mois/i) || [])[1]) || null, ean: (t.match(/\bEAN\s+(\d{8,14})\b/) || [])[1] ?? null };
}

// ── Passage complet ──
async function demarrer(sb: SupabaseClient, forcer: boolean) {
  const { data: der } = await sb.from("utopya_releves").select("id, debut, statut").order("debut", { ascending: false }).limit(1).maybeSingle();
  if (der && !forcer) {
    const age = (Date.now() - new Date(der.debut).getTime()) / 3_600_000;
    if (der.statut === "en_cours" && age < 3) return { saute: "passage déjà en cours" };
    if (der.statut !== "en_cours" && age < INTERVALLE_H) return { saute: `dernier passage il y a ${Math.round(age)} h` };
  }
  if (der?.statut === "en_cours") await sb.from("utopya_releves").update({ statut: "echec", fin: new Date().toISOString(), message: "passage interrompu" }).eq("id", der.id);

  const { data: rel, error: eRel } = await sb.from("utopya_releves").insert({}).select("id, debut").single();
  if (eRel) throw eRel;
  const finir = (o: Record<string, unknown>) => sb.from("utopya_releves").update({ fin: new Date().toISOString(), ...o }).eq("id", rel.id);

  const s = new Session();
  try { await connecter(s); } catch (e) { await finir({ statut: "echec", message: String((e as Error).message) }); return { erreur: String((e as Error).message) }; }

  try {
    return await parcourir(sb, s, rel);
  } catch (e) {
    await finir({ statut: "echec", message: String((e as Error).message).slice(0, 500) });
    return { erreur: String((e as Error).message) };
  }
}

async function parcourir(sb: SupabaseClient, s: Session, rel: { id: number; debut: string }) {
  const finir = (o: Record<string, unknown>) => sb.from("utopya_releves").update({ fin: new Date().toISOString(), ...o }).eq("id", rel.id);
  const vues = new Map<string, ReturnType<typeof cartes>[number]>();
  let pages = 0;
  for (const [type, id] of LISTES) {
    let url: string | null = `/devices.html?pre_owned_type=${id}`;
    for (let i = 0; url && i < PAGES_MAX; i++) {
      const p = await s.aller(url);
      if (p.status !== 200) throw new Error(`liste ${type} page ${i + 1} : HTTP ${p.status}`);
      const c = cartes(p.html, type);
      pages++;
      const neuves = c.filter((x) => !vues.has(x.sku!)).length; // la dernière page garde un lien « suivant »
      for (const x of c) vues.set(x.sku!, x);
      const nx = suivante(p.html);
      url = neuves && nx && nx !== p.url ? nx : null;
      await pause(PAUSE_MS);
    }
  }
  if (!vues.size) { await finir({ statut: "echec", pages, message: "aucune offre lue : la page a peut-être changé" }); return { erreur: "aucune offre lue" }; }

  // état actuel en base
  const { data: exist, error: eEx } = await sb.from("utopya_offres").select("*");
  if (eEx) throw eEx;
  const avant = new Map((exist ?? []).map((r) => [r.sku as string, r]));
  const actifsAvant = (exist ?? []).filter((r) => r.actif).length;
  const now = new Date().toISOString();
  let nouvelles = 0, changes = 0;
  const lignes: Record<string, unknown>[] = [], hist: Record<string, unknown>[] = [];
  for (const c of vues.values()) {
    const a = avant.get(c.sku!);
    const change = a && Number(a.prix) !== c.prix;
    if (!a) nouvelles++;
    if (change) changes++;
    if (!a || change) hist.push({ sku: c.sku, prix: c.prix, stock: a?.stock ?? null, le: now });
    lignes.push({
      ...c, vu_le: now, actif: true,
      prix_precedent: change ? a.prix : a?.prix_precedent ?? null,
      prix_change_le: change ? now : a?.prix_change_le ?? null,
      stock: a?.stock ?? null, stock_le: a?.stock_le ?? null, garantie_mois: a?.garantie_mois ?? null, ean: a?.ean ?? null,
      premiere_vue: a?.premiere_vue ?? now,
    });
  }
  for (let i = 0; i < lignes.length; i += 200) {
    const { error } = await sb.from("utopya_offres").upsert(lignes.slice(i, i + 200), { onConflict: "sku" });
    if (error) throw error;
  }
  for (let i = 0; i < hist.length; i += 500) await sb.from("utopya_historique").insert(hist.slice(i, i + 500));

  // retrait des offres disparues, seulement si le relevé est assez complet
  let retirees = 0, statut = "en_cours", message: string | null = null;
  if (!actifsAvant || vues.size >= COUVERTURE_MIN * actifsAvant) {
    const { data: r } = await sb.from("utopya_offres").update({ actif: false }).eq("actif", true).lt("vu_le", now).select("sku");
    retirees = r?.length ?? 0;
  } else {
    statut = "partiel";
    message = `seulement ${vues.size} offres lues pour ${actifsAvant} actives : rien n'a été retiré`;
  }

  // file des fiches à relire : neufs, reconditionnés (et toutes les tablettes), hors versions US
  await sb.from("utopya_file").delete().neq("url", "");
  const file = [...new Set([...vues.values()].filter((c) => (c.etat === "Reconditionné" || c.etat === "Neuf" || c.type === "tablette") && !c.version_us).map((c) => c.url!))]
    .map((url) => ({ url, releve_id: rel.id }));
  for (let i = 0; i < file.length; i += 500) await sb.from("utopya_file").insert(file.slice(i, i + 500));

  await sb.from("utopya_releves").update({ statut, pages, offres: vues.size, nouvelles, prix_changes: changes, retirees, message }).eq("id", rel.id);
  return { releve: rel.id, pages, offres: vues.size, nouvelles, prix_changes: changes, retirees, fiches_a_lire: file.length, statut };
}

async function lot(sb: SupabaseClient) {
  const t0 = Date.now();
  const { data: rel } = await sb.from("utopya_releves").select("id, statut, fiches_ok, fiches_err").in("statut", ["en_cours", "partiel"]).is("fin", null).order("debut", { ascending: false }).limit(1).maybeSingle();
  if (!rel) return { rien: true };
  const { data: aFaire } = await sb.from("utopya_file").select("url, essais").eq("releve_id", rel.id)
    .or(`statut.eq.a_faire,and(statut.eq.erreur,essais.lt.${ESSAIS_MAX})`).limit(LOT);
  if (!aFaire?.length) {
    await sb.from("utopya_releves").update({ fin: new Date().toISOString(), statut: rel.statut === "en_cours" ? "ok" : rel.statut }).eq("id", rel.id);
    return { termine: rel.id };
  }
  const s = new Session();
  await connecter(s);
  let ok = 0, err = 0;
  const faites = new Set<string>();
  for (const f of aFaire) {
    if (Date.now() - t0 > BUDGET_MS) break;
    if (faites.has(f.url)) continue;
    try {
      const p = await s.aller(f.url);
      if (p.status !== 200) throw new Error("HTTP " + p.status);
      const g = grades(p.html, f.url);
      if (!g.lignes.length) throw new Error("stock introuvable sur la fiche");
      const now = new Date().toISOString();
      for (const l of g.lignes) {
        const { data: o } = await sb.from("utopya_offres").select("sku, stock, prix").eq("url", l.url).maybeSingle();
        if (!o) continue;
        const maj: Record<string, unknown> = { stock: l.stock, stock_le: now };
        if (l.url === f.url) { maj.garantie_mois = g.garantie; maj.ean = g.ean; }
        await sb.from("utopya_offres").update(maj).eq("sku", o.sku);
        if (o.stock !== l.stock) await sb.from("utopya_historique").insert({ sku: o.sku, prix: o.prix, stock: l.stock, le: now });
        faites.add(l.url);
      }
      faites.add(f.url);
      ok++;
    } catch (e) {
      err++;
      await sb.from("utopya_file").update({ statut: "erreur", essais: f.essais + 1, erreur: String((e as Error).message).slice(0, 300), traite_le: new Date().toISOString() }).eq("url", f.url);
    }
    await pause(PAUSE_MS);
  }
  if (faites.size) await sb.from("utopya_file").update({ statut: "fait", traite_le: new Date().toISOString(), erreur: null }).in("url", [...faites]);
  await sb.from("utopya_releves").update({ fiches_ok: (rel.fiches_ok ?? 0) + ok, fiches_err: (rel.fiches_err ?? 0) + err }).eq("id", rel.id);
  return { releve: rel.id, fiches_ok: ok, fiches_err: err, mises_a_jour: faites.size };
}

// ── Accessoires de la boutique (câbles, chargeurs, coques…) : prix et stock relus sur chaque fiche ──
function fiche(html: string) {
  const qmax = Number((decode((html.match(/class="uto-pp__qty"[^>]*data-cfg="([^"]+)"/) || [])[1] ?? "").match(/"max"\s*:\s*(\d+)/) || [])[1]);
  const zone = (html.match(/class="uto-pp__price"[^>]*>[^<]*/) || [])[0] ?? "";
  const prix = lirePrix(zone.split(">").pop());
  // Sans sélecteur de quantité, l'article n'est pas commandable : on le considère épuisé.
  return { stock: Number.isFinite(qmax) && qmax > 0 ? Math.min(qmax, 9) : 0, prix };
}
async function accessoires(sb: SupabaseClient) {
  const t0 = Date.now();
  const { data: bp } = await sb.from("boutique_produits").select("utopya_sku").eq("type", "accessoire").eq("actif", true).not("utopya_sku", "is", null);
  const skus = [...new Set((bp ?? []).map((x) => x.utopya_sku as string))];
  const limite = new Date(Date.now() - ACC_AGE_H * 3600e3).toISOString();
  // accessoires en boutique + toutes les coques COVERME du catalogue (pour savoir lesquelles sont en stock)
  const { data: a1 } = skus.length ? await sb.from("utopya_catalogue").select("sku, url, prix, vu_le").in("sku", skus).lt("vu_le", limite) : { data: [] };
  const { data: a2 } = await sb.from("utopya_catalogue").select("sku, url, prix, vu_le").like("rubrique", "coques:%").ilike("nom", "coverme%").lt("vu_le", new Date(Date.now() - COQUES_AGE_H * 3600e3).toISOString()).order("vu_le", { ascending: true }).limit(COQUES_LOT);
  const cat = [...new Map([...(a1 ?? []), ...(a2 ?? [])].map((x) => [x.sku, x])).values()].sort((x, y) => String(x.vu_le).localeCompare(String(y.vu_le))).slice(0, 40);
  if (!cat.length) return { rien: true };
  const s = new Session();
  await connecter(s);
  let ok = 0, err = 0;
  for (const c of cat) {
    if (Date.now() - t0 > BUDGET_MS) break;
    if (!c.url) continue;
    try {
      const p = await s.aller(c.url);
      if (p.status !== 200) throw new Error("HTTP " + p.status);
      const f = fiche(p.html);
      if (!p.html.includes("uto-pp__")) throw new Error("fiche illisible");
      await sb.from("utopya_catalogue").update({ stock: f.stock, ...(f.prix ? { prix: f.prix } : {}), vu_le: new Date().toISOString() }).eq("sku", c.sku);
      ok++;
    } catch (_e) { err++; }
    await pause(PAUSE_MS);
  }
  return { accessoires: ok, erreurs: err };
}

// ── Galeries photo des articles vendus (fiche Utopya → stockage Supabase) ──
const PHOTOS_LOT = 5;          // articles par appel
const PHOTOS_MAX = 6;          // images gardées par article
const PHOTOS_AGE_J = 30;       // une galerie est recopiée au plus une fois par mois
const IMG_MAX_OCTETS = 5_000_000;
function galerie(html: string): string[] {
  // grande image de la galerie : <img data-type="image" src="…/cache/<taille>/x/y/nom.jpg">
  const base = [...html.matchAll(/<img[^>]*data-type="image"[^>]*>/g)]
    .map((m) => decode((m[0].match(/\ssrc="([^"]+)"/) || [])[1] ?? ""))
    .filter((u) => /^https:\/\/www\.utopya\.be\/media\/catalog\/product\//.test(u));
  // version haute définition quand elle existe (même nom de fichier)
  const hd = [...html.matchAll(/https:\/\/www\.utopya\.be\/media\/opti_image\/highres\/2x\/[^\s",']+/g)].map((m) => decode(m[0]));
  const nom = (u: string) => u.split("?")[0].split("/").pop() ?? u;
  const vus = new Set<string>(), out: string[] = [];
  for (const u of base) {
    const n = nom(u);
    if (vus.has(n)) continue;
    vus.add(n);
    out.push(hd.find((h) => nom(h) === n) ?? u);
  }
  return out.slice(0, PHOTOS_MAX);
}
async function photos(sb: SupabaseClient) {
  const t0 = Date.now();
  const limite = new Date(Date.now() - PHOTOS_AGE_J * 86400e3).toISOString();
  const { data: prod, error } = await sb.from("boutique_produits").select("id, type, utopya_sku, image")
    .eq("actif", true).not("utopya_sku", "is", null).or(`galerie_le.is.null,galerie_le.lt.${limite}`)
    .order("galerie_le", { ascending: true, nullsFirst: true }).limit(PHOTOS_LOT);
  if (error) throw error;
  if (!prod?.length) return { rien: true };
  const skus = prod.map((p) => p.utopya_sku as string);
  const [{ data: o }, { data: c }] = await Promise.all([
    sb.from("utopya_offres").select("sku, url").in("sku", skus),
    sb.from("utopya_catalogue").select("sku, url").in("sku", skus),
  ]);
  const urlDe = new Map<string, string>();
  for (const x of [...(c ?? []), ...(o ?? [])]) if (x.url) urlDe.set(x.sku as string, x.url as string);
  const s = new Session();
  await connecter(s);
  const res: Record<string, unknown>[] = [];
  for (const p of prod) {
    if (Date.now() - t0 > BUDGET_MS) break;
    const now = new Date().toISOString();
    const url = urlDe.get(p.utopya_sku as string);
    try {
      if (!url || !url.startsWith(BASE + "/")) throw new Error("fiche Utopya inconnue");
      const pg = await s.aller(url);
      if (pg.status !== 200) throw new Error("HTTP " + pg.status);
      const im = galerie(pg.html);
      if (!im.length) throw new Error("aucune photo sur la fiche");
      const publiques: string[] = [];
      for (let i = 0; i < im.length; i++) {
        const r = await fetch(im[i], { headers: { "User-Agent": UA, Referer: url }, signal: AbortSignal.timeout(20_000) });
        const type = (r.headers.get("content-type") || "").split(";")[0];
        if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) { await r.body?.cancel(); continue; }
        const oct = new Uint8Array(await r.arrayBuffer());
        if (!oct.length || oct.length > IMG_MAX_OCTETS) continue;
        const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
        const chemin = `${p.type === "telephone" ? "tel" : "acc"}/g/${p.id}-${i + 1}.${ext}`;
        const up = await sb.storage.from("boutique").upload(chemin, oct, { contentType: type, upsert: true });
        if (up.error) throw up.error;
        publiques.push(sb.storage.from("boutique").getPublicUrl(chemin).data.publicUrl + "?v=" + now.slice(0, 10));
        await pause(300);
      }
      if (!publiques.length) throw new Error("photos illisibles");
      await sb.from("boutique_produits").update(p.image ? { galerie: publiques, galerie_le: now } : { galerie: publiques, galerie_le: now, image: publiques[0] }).eq("id", p.id);
      res.push({ id: p.id, photos: publiques.length });
    } catch (e) {
      // tentative notée pour ne pas bloquer la file : nouvel essai le lendemain
      await sb.from("boutique_produits").update({ galerie_le: new Date(Date.now() - (PHOTOS_AGE_J - 1) * 86400e3).toISOString() }).eq("id", p.id);
      res.push({ id: p.id, erreur: String((e as Error).message).slice(0, 200) });
    }
    await pause(PAUSE_MS);
  }
  return { traites: res.length, res };
}


// ── Coques COVERME : découverte par les rubriques « Protection » (la recherche du site est bloquée) ──
// Ajoute les nouvelles références dans utopya_catalogue (stock inconnu : relu ensuite sur la fiche
// par l'action « accessoires »). La mise en vente se fait en base (boutique_coques_auto), en stock uniquement.
const MODELE_RX = /\b((?:iPhone|Samsung Galaxy|Galaxy|Google Pixel|Pixel|Xiaomi|Redmi|Poco|OnePlus|Oppo|Motorola|Moto|Nothing Phone|Honor|Huawei)\b[^()]*?)\s*(?:\(|$)/i;
function cartesCoques(html: string) {
  return html.split(/<article class="uto-card\b/).slice(1).map((b) => {
    b = b.split("</article>")[0];
    const d = (n: string) => { const m = b.match(new RegExp(`data-${n}="([^"]*)"`)); return m ? decode(m[1]) : null; };
    const nom = d("name") ?? texte((b.match(/class="uto-card__name"[^>]*>([\s\S]*?)<\/a>/) || [])[1] ?? "");
    const pr = (b.match(/class="uto-card__prices">([\s\S]*?)<\/div>/) || [])[1] ?? "";
    const img = decode((b.match(/<img[^>]+(?:data-src|src)="(https:[^"]+)"/) || [])[1] ?? "") || null;
    return { sku: d("sku"), nom, url: decode((b.match(/<a href="([^"]+)" class="uto-card__name"/) || [])[1] ?? "") || null, img,
      prix: lirePrix((pr.replace(/<s\b[\s\S]*?<\/s>/g, "").match(/data-uto-price>([^<]+)</) || [])[1]) };
  }).filter((c) => c.sku && c.url && /^coverme\b/i.test(c.nom) && /coque/i.test(c.nom) && /^https:\/\/www\.utopya\.be\//.test(c.url));
}
// Une seule rubrique « Protection » par appel, peu de pages, pauses longues : charge minimale sur le compte.
const RUBRIQUES: Record<string, string> = { iphone: "/protection/iphone.html", samsung: "/protection/samsung.html", google: "/protection/google.html",
  xiaomi: "/protection/xiaomi.html", motorola: "/protection/motorola.html", oppo: "/protection/oppo.html", honor: "/protection/honor.html" };
const COQUES_PAGES_MAX = 10;
const COQUES_PAUSE_MS = 3000;
// lien du filtre « marque COVERME » de la rubrique (navigation à facettes) : réduit fortement le nombre de pages lues
function filtreCoverme(html: string): string | null {
  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,300}?)<\/a>/g)) {
    const u = decode(m[1]);
    if (/^\s*coverme\b/i.test(texte(m[2])) && /^https:\/\/www\.utopya\.be\/protection\//.test(u)) return u;
  }
  return null;
}
// page suivante : lien « suivant » ou, à défaut, lien vers ?p=<page + 1> de la même liste
function pageSuivante(html: string, ici: string): string | null {
  const nx = suivante(html);
  if (nx) return nx;
  const u0 = new URL(ici), cur = Number(u0.searchParams.get("p") || "1");
  for (const m of html.matchAll(/href="([^"]*[?&]p=\d+[^"]*)"/g)) {
    try {
      const u = new URL(decode(m[1]), ici);
      if (u.origin === u0.origin && u.pathname === u0.pathname && Number(u.searchParams.get("p")) === cur + 1) return u.toString();
    } catch (_e) { /* lien illisible */ }
  }
  return null;
}
async function coques(sb: SupabaseClient, marque?: unknown, diag = false) {
  const cles = Object.keys(RUBRIQUES);
  // rotation : une marque par jour (7 marques = tout le catalogue chaque semaine)
  const cle = typeof marque === "string" && cles.includes(marque) ? marque : cles[Math.floor(Date.now() / 86400e3) % cles.length];
  const t0 = Date.now(), s = new Session();
  await connecter(s);
  const vues = new Map<string, ReturnType<typeof cartesCoques>[number]>();
  let url: string | null = RUBRIQUES[cle], pages = 0, filtre: string | null = null, info = "";
  while (url && pages < COQUES_PAGES_MAX && Date.now() - t0 < BUDGET_MS) {
    const p = await s.aller(url);
    if (p.status !== 200) { if (!pages) return { erreur: "rubrique HTTP " + p.status, marque: cle }; info += ` · arrêt HTTP ${p.status}`; break; }
    if (!/^https:\/\/www\.utopya\.be\//.test(p.url)) { info += " · arrêt : redirection hors du site"; break; }
    pages++;
    if (diag && pages === 2) info += ` · page 2 : cartes ${(p.html.match(/<article class="uto-card\b/g) || []).length}, coverme ${cartesCoques(p.html).length}`;
    if (pages === 1) {
      filtre = filtreCoverme(p.html);
      if (diag) info = `cartes ${(p.html.match(/<article class="uto-card\b/g) || []).length} · filtre ${filtre ?? "aucun"}`;
      if (filtre) { url = filtre; await pause(COQUES_PAUSE_MS); continue; }
    }
    const c = cartesCoques(p.html);
    const neuves = c.filter((x) => !vues.has(x.sku!)).length;
    for (const x of c) vues.set(x.sku!, x);
    const nx = pageSuivante(p.html, p.url);
    // sans filtre, on parcourt la rubrique entière (dans la limite de pages) ; avec filtre, on s'arrête dès qu'une page n'apporte rien
    url = nx && nx !== p.url && (neuves || !filtre) ? nx : null;
    if (url) await pause(COQUES_PAUSE_MS);
  }
  if (!vues.size) return { marque: cle, pages, coques: 0, ...(diag ? { info } : {}) };
  const { data: ex } = await sb.from("utopya_catalogue").select("sku").in("sku", [...vues.keys()]);
  const deja = new Set((ex ?? []).map((x) => x.sku as string));
  const nouv = [...vues.values()].filter((c) => !deja.has(c.sku!)).map((c) => {
    const m = (c.nom.match(MODELE_RX) || [])[1]?.trim() ?? "";
    const pour = /^galaxy\b/i.test(m) ? "Samsung " + m : m;
    // stock inconnu tant que la fiche n'a pas été lue ; vu_le ancien pour passer en tête de l'action « accessoires »
    return { sku: c.sku, nom: c.nom, prix: c.prix, img: c.img, url: c.url, rubrique: "coques:" + (pour || "?"), stock: null, vu_le: "2000-01-01T00:00:00Z" };
  });
  for (let i = 0; i < nouv.length; i += 200) { const { error } = await sb.from("utopya_catalogue").insert(nouv.slice(i, i + 200)); if (error) throw error; }
  // prix des références connues
  for (const c of vues.values()) if (deja.has(c.sku!) && c.prix) await sb.from("utopya_catalogue").update({ prix: c.prix }).eq("sku", c.sku);
  return { marque: cle, pages, coques: vues.size, nouvelles: nouv.length, duree_s: Math.round((Date.now() - t0) / 1000), ...(diag ? { info } : {}) };
}

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "demarrer") return json(await demarrer(sb, corps.forcer === true));
    if (corps.action === "lot") return json(await lot(sb));
    if (corps.action === "accessoires") return json(await accessoires(sb));
    if (corps.action === "coques") return json(await coques(sb, corps.marque, corps.diag === true));
    if (corps.action === "photos") return json(await photos(sb));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    return json({ erreur: String((e as Error).message ?? e) }, 500);
  }
});
