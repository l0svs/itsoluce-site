// IT Soluce — Alignement des prix de la boutique sur la concurrence (Belgique).
// Edge Function Supabase : prix-concurrence. Appelée par pg_cron (matin et soir) avec x-sync-jeton.
//
//  action "lot" : traite jusqu'à LOT groupes de produits non vérifiés depuis RELU_H heures.
//                 Un groupe = un smartphone (modèle + capacité + état) ou un accessoire.
//                 Pour chacun : Google Shopping Belgique (SerpAPI), filtrage strict des résultats,
//                 prix de référence = le plus bas des résultats crédibles, nouveau prix juste en dessous,
//                 jamais sous le plancher de marge (le même que boutique_dispo).
//  action "essai" : { id } calcule sans rien écrire (contrôle manuel depuis l'ERP ou la console).
//
// Règles fixes :
//  - les coques ne sont jamais touchées (prix unique 19,95 €, imposé aussi par la base) ;
//  - les montres ne sont pas alignées (grades A/B/C non comparables aux annonces) ;
//  - un produit avec prix_auto = false n'est jamais modifié (prix verrouillé à la main) ;
//  - une hausse est limitée à +10 % par passage ; une baisse s'arrête au plancher ;
//  - sans au moins MIN_RESULTATS résultats crédibles, le prix ne bouge pas.
// Chaque décision (modifiée ou non) est écrite dans prix_concurrence_journal.
// Clé : secret SERPAPI_KEY (jamais dans le code). Le quota restant est vérifié avant chaque lot.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const LOT = 10;               // groupes par appel (≈ 3 s par recherche)
const RELU_H = 6;             // un groupe n'est pas revérifié avant 6 h (donc 2 fois par jour)
const MIN_RESULTATS = 2;
const HAUSSE_MAX = 0.10;
const BUDGET_MS = 110_000;
const RESERVE_QUOTA = 20;     // recherches SerpAPI gardées en réserve pour les essais manuels

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const norm = (t: string) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();
const arr2 = (v: number) => Math.round(v * 100) / 100;

// ── Prix psychologiques ──
// smartphones : entier terminé par 9 ; accessoires : ,95
const sousRef = (ref: number, tel: boolean) => tel ? Math.floor((ref - 1 - 9) / 10) * 10 + 9 : arr2(Math.floor(ref - 0.951) + 0.95);
const auDessus = (v: number, tel: boolean) => tel ? Math.ceil((v - 9) / 10) * 10 + 9 : arr2(Math.ceil(v - 0.95) + 0.95);

// Planchers : identiques aux contrôles de boutique_dispo (sinon le produit disparaîtrait de la vente).
const plancherTel = (achat: number) => auDessus(achat + Math.max(40, Math.round(achat * 0.08 * 100) / 100), true);
const plancherAcc = (achat: number) => auDessus((achat + 6.95) * 1.21 + 2, false);

type Groupe = {
  cle: string; tel: boolean; requete: string; doit: string[]; interdit: string[];
  reco: boolean; cap?: number; lignes: { id: string; prix: number; achat: number }[];
};
type Resultat = { titre: string; source: string; prix: number; occasion: boolean };

// Mots qui changent de modèle : « iPhone 16 Pro » ne doit pas accepter « iPhone 16 Pro Max ».
const VARIANTES = ["pro", "max", "plus", "ultra", "mini", "fe", "lite", "e", "edge", "flip", "fold", "5g", "4g", "s"];

async function groupes(sb: SupabaseClient): Promise<Groupe[]> {
  const out = new Map<string, Groupe>();
  // smartphones : offres actives dont l'offre Utopya est en stock
  const { data: tel, error: e1 } = await sb.from("boutique_produits")
    .select("id, prix, etat, capacite_go, modele_id, utopya_sku, prix_auto, boutique_modeles(marque, nom)")
    .eq("actif", true).eq("type", "telephone").not("utopya_sku", "is", null);
  if (e1) throw e1;
  const skus = (tel ?? []).map((t) => t.utopya_sku as string);
  const { data: uo } = await sb.from("utopya_offres").select("sku, prix, stock, actif").in("sku", skus.length ? skus : ["-"]);
  const U = new Map((uo ?? []).map((u) => [u.sku as string, u]));
  for (const t of tel ?? []) {
    const u = U.get(t.utopya_sku as string);
    if (!u || !u.actif || !(Number(u.stock) > 0) || t.prix_auto === false) continue;
    const m = (t as unknown as { boutique_modeles: { marque: string; nom: string } }).boutique_modeles;
    if (!m) continue;
    const reco = t.etat !== "neuf";
    const cle = `t|${t.modele_id}|${t.capacite_go}|${t.etat}`;
    const nomP = String(m.nom).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim(); // « iPhone SE (2e génération) » → « iPhone SE »
    const nomN = norm(nomP);
    let g = out.get(cle);
    if (!g) {
      const mots = nomN.split(" ");
      g = {
        cle, tel: true, reco, cap: Number(t.capacite_go),
        requete: `${m.marque} ${nomP}${/\(2e g/i.test(m.nom) ? " 2020" : ""} ${t.capacite_go} Go ${reco ? "reconditionné" : "neuf"}`,
        doit: mots, interdit: VARIANTES.filter((v) => !mots.includes(v)), lignes: [],
      };
      out.set(cle, g);
    }
    g.lignes.push({ id: t.id as string, prix: Number(t.prix), achat: Number(u.prix) });
  }
  // accessoires : câbles et chargeurs Utopya en stock (coques et montres exclues)
  const { data: acc, error: e2 } = await sb.from("boutique_produits")
    .select("id, prix, categorie, utopya_sku, prix_auto, carac")
    .eq("actif", true).eq("type", "accessoire").in("categorie", ["cables", "chargeurs"]).not("utopya_sku", "is", null);
  if (e2) throw e2;
  const ask = (acc ?? []).map((a) => a.utopya_sku as string);
  const { data: uc } = await sb.from("utopya_catalogue").select("sku, nom, marque, prix, stock").in("sku", ask.length ? ask : ["-"]);
  const C = new Map((uc ?? []).map((c) => [c.sku as string, c]));
  for (const a of acc ?? []) {
    const c = C.get(a.utopya_sku as string);
    if (!c || !(Number(c.stock) > 0) || a.prix_auto === false) continue;
    // nom fournisseur sans la couleur entre parenthèses : « Samsung Chargeur Secteur 25W EP-T2510 »
    const base = String(c.nom).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const ref = (base.match(/\b[A-Z]{2,}[-]?[A-Z0-9]{3,}\b/) || [])[0];        // référence constructeur si présente
    const nombres = [...base.matchAll(/(\d+(?:[.,]\d+)?)\s*(w|m)\b/gi)].map((x) => norm(x[1] + x[2]).replace(/ /g, ""));
    const marque = norm(c.marque || base.split(" ")[0]);
    out.set("a|" + a.id, {
      cle: "a|" + a.id, tel: false, reco: false,
      requete: ref ? `${c.marque ?? ""} ${ref}`.trim() : base,
      doit: [marque, ...nombres].filter(Boolean), interdit: [], lignes: [{ id: a.id as string, prix: Number(a.prix), achat: Number(c.prix) }],
    });
  }
  return [...out.values()];
}

function credible(g: Groupe, r: Resultat): boolean {
  const t = " " + norm(r.titre) + " ";
  const tc = t.replace(/ /g, "");
  if (!g.doit.every((w) => t.includes(" " + w + " ") || (/\d/.test(w) && tc.includes(w)))) return false;
  if (g.interdit.some((w) => t.includes(" " + w + " "))) return false;
  if (/\b(coque|etui|housse|verre|film|protection|case|cover|support|pieces?|ecran de remplacement|batterie)\b/.test(t) && g.tel) return false;
  if (g.tel) {
    if (g.cap && !new RegExp(`\\b${g.cap}\\s?(go|gb)\\b`).test(t) && !(g.cap >= 1024 && /\b1\s?(to|tb)\b/.test(t))) return false;
    const occ = r.occasion || /reconditionn|refurb|occasion|seconde main|remis a neuf|gebruikt/.test(t);
    if (g.reco !== occ) return false;
  }
  return r.prix > 0;
}

async function chercher(cle: string, q: string): Promise<Resultat[]> {
  const u = new URL("https://serpapi.com/search.json");
  for (const [k, v] of Object.entries({ engine: "google_shopping", q, gl: "be", hl: "fr", google_domain: "google.be", num: "40", api_key: cle })) u.searchParams.set(k, v);
  const r = await fetch(u, { signal: AbortSignal.timeout(45_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("SerpAPI : " + String(j.error ?? r.status).slice(0, 200));
  return ((j.shopping_results ?? []) as Record<string, unknown>[]).map((x) => ({
    titre: String(x.title ?? ""), source: String(x.source ?? ""),
    prix: Number(x.extracted_price), occasion: !!x.second_hand_condition,
  })).filter((x) => Number.isFinite(x.prix));
}

// Référence : plus bas prix crédible, après élimination des prix aberrants (< 65 % de la médiane).
function reference(l: Resultat[]) {
  if (l.length < MIN_RESULTATS) return null;
  const p = l.map((x) => x.prix).sort((a, b) => a - b);
  const med = p[Math.floor(p.length / 2)];
  const ok = l.filter((x) => x.prix >= med * 0.65).sort((a, b) => a.prix - b.prix);
  return ok.length >= MIN_RESULTATS ? ok[0] : null;
}

function decider(g: Groupe, ref: Resultat | null) {
  return g.lignes.map((l) => {
    const plancher = g.tel ? plancherTel(l.achat) : plancherAcc(l.achat);
    if (!ref) return { ...l, nouveau: Math.max(l.prix, plancher), plancher, motif: l.prix < plancher ? "remonté au plancher de marge" : "pas assez de résultats comparables" };
    let cible = sousRef(ref.prix, g.tel), motif = "aligné sous " + ref.source + " (" + ref.prix + " €)";
    // hausse plafonnée à +10 % par passage (prix psychologique juste sous ce plafond)
    const plafond = Math.max(l.prix, g.tel ? auDessus(l.prix * (1 + HAUSSE_MAX), true) - 10 : arr2(auDessus(l.prix * (1 + HAUSSE_MAX), false) - 1));
    if (cible > plafond) { cible = plafond; motif += " · hausse limitée à 10 %"; }
    // jamais sous le plancher de marge (sinon boutique_dispo retirerait le produit de la vente)
    if (cible < plancher) { cible = plancher; motif = "plancher de marge (concurrence à " + ref.prix + " €)"; }
    return { ...l, nouveau: arr2(cible), plancher, motif };
  });
}

async function traiter(sb: SupabaseClient, cle: string, g: Groupe, ecrire: boolean) {
  let resultats: Resultat[] = [], erreur: string | null = null;
  try { resultats = await chercher(cle, g.requete); } catch (e) { erreur = String((e as Error).message); }
  const bons = resultats.filter((r) => credible(g, r));
  const ref = erreur ? null : reference(bons);
  const d = erreur ? g.lignes.map((l) => ({ ...l, nouveau: l.prix, plancher: null, motif: erreur })) : decider(g, ref);
  if (ecrire) {
    const now = new Date().toISOString();
    for (const x of d) {
      if (x.nouveau !== x.prix) {
        // garde-fou : on ne réécrit que si le prix n'a pas été changé entre-temps, jamais une coque
        await sb.from("boutique_produits").update({ prix: x.nouveau, updated_at: now })
          .eq("id", x.id).eq("prix", x.prix).neq("categorie", "coques");
      }
    }
    await sb.from("prix_concurrence_journal").insert(d.map((x) => ({
      groupe: g.cle, produit_id: x.id, requete: g.requete, ancien: x.prix, nouveau: x.nouveau, achat: x.achat,
      plancher: x.plancher, reference: ref?.prix ?? null, reference_source: ref?.source ?? null,
      nb_resultats: resultats.length, nb_credibles: bons.length, motif: x.motif,
      echantillon: bons.slice(0, 8).map((b) => ({ t: b.titre.slice(0, 120), s: b.source, p: b.prix })),
    })));
    await sb.from("prix_concurrence_etat").upsert({ groupe: g.cle, verifie_le: now }, { onConflict: "groupe" });
  }
  return { groupe: g.cle, requete: g.requete, resultats: resultats.length, credibles: bons.length, reference: ref, decisions: d };
}

async function quota(cle: string): Promise<number> {
  const r = await fetch("https://serpapi.com/account.json?api_key=" + encodeURIComponent(cle), { signal: AbortSignal.timeout(15_000) });
  const j = await r.json().catch(() => ({}));
  const n = Number(j.total_searches_left ?? j.plan_searches_left);
  return Number.isFinite(n) ? n : 0;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ erreur: "méthode" }, 405);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const cle = Deno.env.get("SERPAPI_KEY");
    if (!cle) return json({ erreur: "secret SERPAPI_KEY absent" }, 500);
    const corps = await req.json().catch(() => ({}));
    const tous = await groupes(sb);

    if (corps.action === "essai") {
      const id = String(corps.id ?? "");
      const g = tous.find((x) => x.lignes.some((l) => l.id === id));
      if (!g) return json({ erreur: "produit inconnu, sans stock fournisseur, verrouillé ou exclu (coque, montre)" }, 404);
      return json(await traiter(sb, cle, g, false));
    }
    if (corps.action !== "lot") return json({ erreur: "action inconnue" }, 400);

    const { data: etat } = await sb.from("prix_concurrence_etat").select("groupe, verifie_le");
    const vu = new Map((etat ?? []).map((e) => [e.groupe as string, new Date(e.verifie_le as string).getTime()]));
    const limite = Date.now() - RELU_H * 3600e3;
    // smartphones d'abord, puis les plus anciennement vérifiés
    const file = tous.filter((g) => (vu.get(g.cle) ?? 0) < limite)
      .sort((a, b) => Number(b.tel) - Number(a.tel) || (vu.get(a.cle) ?? 0) - (vu.get(b.cle) ?? 0));
    if (!file.length) return json({ rien: true, groupes: tous.length });
    const reste = await quota(cle);
    const n = Math.min(LOT, file.length, Math.max(0, reste - RESERVE_QUOTA));
    if (!n) return json({ erreur: "quota SerpAPI épuisé", restant: reste }, 429);
    const t0 = Date.now(), faits = [];
    for (const g of file.slice(0, n)) {
      if (Date.now() - t0 > BUDGET_MS) break;
      const r = await traiter(sb, cle, g, true);
      faits.push({ groupe: r.groupe, credibles: r.credibles, reference: r.reference?.prix ?? null, changes: r.decisions.filter((d) => d.nouveau !== d.prix).length });
    }
    return json({ traites: faits.length, restants: file.length - faits.length, quota: reste - faits.length, faits });
  } catch (e) {
    return json({ erreur: String((e as Error).message ?? e).slice(0, 300) }, 500);
  }
});
