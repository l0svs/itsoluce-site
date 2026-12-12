// ═══════════════════════════════════════════════════════════
//  IT Soluce — Relevé hebdomadaire des prix iServices
//  Edge Function Supabase : releve-iservices
//  action "demarrer" : lit le plan du site (sitemap-equipments) et remplit
//                      la file prix_marche_file (une page par appareil).
//  action "lot"      : relève les N pages suivantes de la file, une par une,
//                      et met à jour prix_marche. Appelée toutes les 5 minutes
//                      par la tâche planifiée tant que la file n'est pas vide.
//  Les prix sont lus dans les données de la page (window.__PAGE__).
// ════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SITEMAP = "https://iservices.be/feed/sitemap/sitemap-equipments.xml";
const HOTE = "iservices.be";
const TAILLE_LOT = 40;          // pages par appel
const PAUSE_MS = 1500;          // pause entre deux pages
const ESSAIS_MAX = 3;
const COUVERTURE_MIN = 0.8;     // part des pages réussies pour désactiver les prix disparus
const UA = "Mozilla/5.0 (compatible; releve-prix/1.0)";

function egaliteConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const prixTexte = (s: unknown): number | null => {
  if (typeof s === "number") return s;
  const m = String(s ?? "").replace(/\s/g, "").match(/(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(",", ".")) : null;
};

async function lirePage(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr-BE" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const t = await r.text();
  const i = t.indexOf("window.__PAGE__ = ");
  if (i < 0) throw new Error("données de page absentes");
  const e = t.indexOf("</script>", i);
  const brut = t.slice(i + 18, e).trim().replace(/;$/, "");
  const d = JSON.parse(brut);
  const p = d?.payload?.product;
  if (!p?.repairs) throw new Error("aucune réparation dans la page");
  const fil = (p.breadcrumbs || []).map((b: { name: string }) => b.name);
  const marque = p.brand?.name ?? fil[2] ?? null;
  const modele = String(p.name || "").replace(new RegExp("^" + (marque ?? "") + "\\s+", "i"), "").trim();
  const lignes: Record<string, unknown>[] = [];
  for (const g of p.repairs) {
    for (const r of g.repairs || []) {
      if (!r?.has_price || r.priceRaw == null) continue;
      const prix = Number(r.priceRaw);
      if (!isFinite(prix) || prix <= 0) continue;
      const regulier = r.has_discount ? prixTexte(r.regular_price) : null;
      lignes.push({
        source: "iservices", url, marque, gamme: fil[3] ?? null, modele: modele || p.name,
        modele_code: p.model_code ?? null, groupe: g.name ?? null, reparation: String(r.name).trim(),
        reference: r.reference ?? null, prix, prix_regulier: regulier, promo: !!r.has_discount,
      });
    }
  }
  // Une même réparation peut apparaître dans deux rubriques : on n'en garde qu'une.
  const vues = new Set<string>();
  return lignes.filter((l) => !vues.has(l.reparation as string) && !!vues.add(l.reparation as string));
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egaliteConstante(recu, String(lj.jeton))) {
      return new Response(JSON.stringify({ erreur: "non autorisé" }), { status: 401 });
    }
    const corps = await req.json().catch(() => ({}));
    const action = corps.action ?? "lot";

    if (action === "demarrer") {
      const r = await fetch(SITEMAP, { headers: { "User-Agent": UA } });
      if (!r.ok) throw new Error("plan du site : HTTP " + r.status);
      const xml = await r.text();
      const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())
        .filter((u) => { try { const x = new URL(u); return x.hostname === HOTE && x.pathname.startsWith("/reparation/"); } catch { return false; } });
      if (urls.length < 100) throw new Error("plan du site anormalement court : " + urls.length + " pages");
      const cycle = new Date().toISOString();
      await sb.from("prix_marche_file").delete().neq("url", "");
      for (let i = 0; i < urls.length; i += 500) {
        const { error } = await sb.from("prix_marche_file").insert(urls.slice(i, i + 500).map((url) => ({ url, cycle })));
        if (error) throw error;
      }
      return new Response(JSON.stringify({ ok: true, pages: urls.length, cycle }), { headers: { "Content-Type": "application/json" } });
    }

    // ─── Lot suivant ───
    const { data: file, error: ef } = await sb.from("prix_marche_file").select("url,essais,cycle")
      .eq("statut", "a_faire").order("url").limit(TAILLE_LOT);
    if (ef) throw ef;
    let ok = 0, ko = 0, changes = 0;
    for (const [n, f] of (file ?? []).entries()) {
      if (n) await pause(PAUSE_MS);
      try {
        const lignes = await lirePage(f.url);
        const { data: avant } = await sb.from("prix_marche").select("reparation,prix").eq("source", "iservices").eq("url", f.url);
        const ancien = new Map((avant ?? []).map((a) => [a.reparation, Number(a.prix)]));
        const maintenant = new Date().toISOString();
        const maj = lignes.map((l) => {
          const p = ancien.get(l.reparation as string);
          const change = p != null && p !== l.prix;
          if (change) changes++;
          return { ...l, vu_le: maintenant, actif: true,
            ...(change ? { prix_precedent: p, prix_change_le: maintenant } : {}) };
        });
        if (maj.length) {
          const { error } = await sb.from("prix_marche").upsert(maj, { onConflict: "source,url,reparation" });
          if (error) throw error;
        }
        await sb.from("prix_marche_file").update({ statut: "fait", traite_le: maintenant, erreur: null }).eq("url", f.url);
        ok++;
      } catch (e) {
        ko++;
        const essais = (f.essais ?? 0) + 1;
        await sb.from("prix_marche_file").update({
          essais, erreur: String((e as Error).message ?? e).slice(0, 300),
          statut: essais >= ESSAIS_MAX ? "erreur" : "a_faire", traite_le: new Date().toISOString(),
        }).eq("url", f.url);
      }
    }

    // ─── Fin du cycle : désactiver les prix qui ont disparu du site ───
    let desactives = 0;
    const { count: reste } = await sb.from("prix_marche_file").select("url", { count: "exact", head: true }).eq("statut", "a_faire");
    if ((file ?? []).length && reste === 0) {
      const { data: n, error } = await sb.rpc("prix_marche_fin_cycle", { couverture_min: COUVERTURE_MIN });
      if (error) throw error;
      desactives = Number(n ?? 0);
    }
    return new Response(JSON.stringify({ ok: true, pages_ok: ok, pages_ko: ko, prix_changes: changes, reste, desactives }),
      { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ erreur: String((e as Error).message ?? e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
