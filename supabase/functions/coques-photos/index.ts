// IT Soluce — Photos du rayon coques. Edge Function Supabase : coques-photos (en-tête x-sync-jeton requis).
//  { "action": "photos" } : copie dans le stockage les photos des coques qui n'en ont pas encore (nouvelles
//    déclinaisons comprises, automatiquement). Cuir et silicone : photo réduite, marquage du fabricant effacé
//    (nettoyage.ts) ; vue de profil ou résultat non garanti : vue écartée. Appelée chaque minute (pg_cron).
//  { "action": "purge" } : supprime les anciennes copies brutes des photos cuir / silicone et le dossier d'essai.
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { decoder, encoder } from "./webp.ts";
import { nettoyer, reduire } from "./nettoyage.ts";

const SITE = "https://iservices.be";
const UA = "Mozilla/5.0 (compatible; itsoluce-coques/1.0)";
const IMG_MAX_OCTETS = 5_000_000;
const IMAGES_MAX = 4;
const TRAITEES_MAX = 4;   // images décodées par appel (limite de calcul de la fonction)
const COPIES_MAX = 30;
const BUDGET_MS = 100_000;
const A_NETTOYER = new Set(["cuir", "silicone"]);
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const imageSure = (u: unknown): u is string => typeof u === "string" && /^https:\/\/r\.iservices\.be\/common\/(online_products|products)\/[\w\-.\/]+\.(webp|jpe?g|png)$/i.test(u);
const empreinte = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 20);
const ext = (u: string) => (u.match(/\.(webp|jpe?g|png)$/i)?.[1] ?? "").toLowerCase().replace("jpeg", "jpg");

async function source(url: string): Promise<{ oct: Uint8Array; type: string } | null> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Referer: SITE + "/" }, signal: AbortSignal.timeout(20_000) });
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) { await r.body?.cancel(); return null; }
  const oct = new Uint8Array(await r.arrayBuffer());
  if (!oct.length || oct.length > IMG_MAX_OCTETS) return null;
  return { oct, type };
}
const existe = async (u: string) => (await fetch(u, { method: "HEAD" })).ok;

async function photos(sb: SupabaseClient) {
  const t0 = Date.now();
  const st = sb.storage.from("boutique"), pubU = (c: string) => st.getPublicUrl(c).data.publicUrl;
  const { data, error } = await sb.from("boutique_produits").select("id, gamme, isv_imgs").not("isv_ref", "is", null).is("galerie", null).gt("isv_stock", 0).order("ordre").limit(80);
  if (error) throw error;
  let traitees = 0, copiees = 0, faits = 0, ecartees = 0;
  const erreurs: string[] = [];
  for (const p of data ?? []) {
    if (Date.now() - t0 > BUDGET_MS || traitees >= TRAITEES_MAX || copiees >= COPIES_MAX || erreurs.length >= 5) break;
    const net = A_NETTOYER.has(String(p.gamme));
    const src = (Array.isArray(p.isv_imgs) ? p.isv_imgs : []).filter(imageSure).slice(0, IMAGES_MAX);
    const pub: string[] = [];
    let incomplet = false;
    for (const u of src) {
      try {
        const h = await empreinte(u);
        if (!net) {
          const c = `coques/${h}.${ext(u)}`, x = pubU(c);
          if (!(await existe(x))) {
            const s = await source(u); if (!s) continue;
            const up = await st.upload(c, s.oct, { contentType: s.type, upsert: true }); if (up.error) throw up.error;
            copiees++;
          }
          pub.push(x); continue;
        }
        const c = `coques/n/${h}.webp`, x = pubU(c), rej = pubU(`coques/n/${h}.rejet`);
        if (await existe(x)) { pub.push(x); continue; }
        if (await existe(rej)) continue;
        if (traitees >= TRAITEES_MAX) { incomplet = true; break; }
        const s = await source(u);
        if (!s) continue;
        traitees++;
        const r = s.type === "image/webp" ? nettoyer(reduire(await decoder(s.oct))) : { ok: false };
        if (!r.ok || !r.image) {
          ecartees++;
          await st.upload(`coques/n/${h}.rejet`, new TextEncoder().encode("1"), { contentType: "text/plain", upsert: true });
          continue;
        }
        const up = await st.upload(c, await encoder(r.image, 85), { contentType: "image/webp", upsert: true });
        if (up.error) throw up.error;
        copiees++; pub.push(x);
      } catch (e) { incomplet = true; erreurs.push(String((e as Error).message).slice(0, 120)); break; }
    }
    if (incomplet) continue; // repris au prochain appel
    await sb.from("boutique_produits").update({ galerie: pub, image: pub[0] ?? null }).eq("id", p.id);
    faits++;
  }
  return { articles: faits, decodees: traitees, copiees, ecartees, erreurs };
}

async function purge(sb: SupabaseClient) {
  const st = sb.storage.from("boutique");
  const { data } = await sb.from("boutique_produits").select("isv_imgs").not("isv_ref", "is", null).in("gamme", [...A_NETTOYER]);
  const ch = new Set<string>();
  for (const p of data ?? []) for (const u of (p.isv_imgs ?? []).filter(imageSure)) ch.add(`coques/${await empreinte(u)}.${ext(u)}`);
  const { data: t } = await st.list("coques/test", { limit: 1000 });
  for (const f of t ?? []) ch.add(`coques/test/${f.name}`);
  const l = [...ch]; let n = 0;
  for (let i = 0; i < l.length; i += 100) { const { data: r } = await st.remove(l.slice(i, i + 100)); n += r?.length ?? 0; }
  return { supprimes: n };
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const recu = req.headers.get("x-sync-jeton") ?? "";
    const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
    if (recu.length < 32 || !lj || !egal(recu, String(lj.jeton))) return json({ erreur: "non autorisé" }, 401);
    const corps = await req.json().catch(() => ({}));
    if (corps.action === "photos") return json(await photos(sb));
    if (corps.action === "purge") return json(await purge(sb));
    return json({ erreur: "action inconnue" }, 400);
  } catch (e) {
    return json({ erreur: String((e as Error).message ?? e) }, 500);
  }
});
