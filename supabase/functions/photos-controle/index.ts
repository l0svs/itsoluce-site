// IT Soluce — Contrôle des photos des smartphones de la boutique. Edge Function Supabase : photos-controle
// (en-tête x-sync-jeton requis). Planifiée par pg_cron (boutique-photos-controle).
//  { "action": "controle" } : contrôle les photos de smartphones pas encore vérifiées : emballage de la marque
//    repéré ou photo illisible : photo retirée de toutes les fiches. Le catalogue public ne montre que les
//    photos contrôlées (boutique_catalogue / photo_sure).
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { decoder } from "./webp.ts";
import { decJpeg, decPng, partOrange, SEUIL_ORANGE } from "./controle.ts";

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// seules les photos du stockage de la boutique sont lues (jamais une adresse arbitraire)
const BASE = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/boutique/`;

const CONTROLES_PAR_APPEL = 8;
async function controle(sb: SupabaseClient) {
  const { data, error } = await sb.rpc("photos_a_controler", { n: CONTROLES_PAR_APPEL });
  if (error) throw error;
  let ok = 0, refus = 0;
  for (const { url } of (data ?? []) as { url: string }[]) {
    if (typeof url !== "string" || !url.startsWith(BASE)) continue;
    let bon = false, raison = "";
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (r.status === 404 || r.status === 400) { raison = "absente"; }
      else if (!r.ok) { await r.body?.cancel(); continue; } // réessai au prochain appel
      else {
        const oct = new Uint8Array(await r.arrayBuffer());
        const im = type === "image/webp" ? await decoder(oct) : type === "image/jpeg" ? await decJpeg(oct) : type === "image/png" ? await decPng(oct) : null;
        if (!im) raison = "format illisible";
        else { const o = partOrange(im); bon = o < SEUIL_ORANGE; if (!bon) raison = "emballage de marque (" + o.toFixed(3) + ")"; }
      }
    } catch (e) { raison = "erreur : " + String((e as Error).message).slice(0, 80); }
    await sb.from("photo_controle").upsert({ url, ok: bon, raison: raison || null, le: new Date().toISOString() });
    if (bon) ok++; else { refus++; await sb.rpc("photo_retirer", { u: url }); }
  }
  return { ok, refus };
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ erreur: "méthode non autorisée" }, 405);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "controle") return json(await controle(sb));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    console.error("photos-controle", (e as Error).message ?? e);
    return json({ erreur: "erreur interne" }, 500);
  }
});
