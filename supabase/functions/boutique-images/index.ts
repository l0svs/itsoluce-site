// IT Soluce — Photos et stock du catalogue de la boutique. Protégée par sync_jeton.
//  action "gsm"     : { items:[{cle,q}] }   rendu officiel fond blanc (GSMArena, page Pictures) → bucket boutique/tel/<cle>.jpg
//  action "url"     : { items:[{cle,url}] } copie une image précise → bucket boutique/<cle>
//  action "foneday" : { ids:[...] }         photo produit Foneday (page article) → bucket boutique/acc/<id>.<ext>
//  action "stock"   : { skus:[...] }        stock Utopya lu sur la fiche (compte connecté) → utopya_offres
//  action "brut"    : { url, motif? }       lecture d'une page (diagnostic)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lire = async (u: string, ref = "") => {
  const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "fr-BE,fr;q=0.9,en;q=0.8", Accept: "text/html,*/*", ...(ref ? { Referer: ref } : {}) } });
  return { status: r.status, url: r.url, html: await r.text() };
};

class Session {
  jar = new Map<string, string>();
  async aller(url: string, init: RequestInit = {}) {
    let u = url, opts = init;
    for (let n = 0; n < 8; n++) {
      const h = new Headers(opts.headers);
      h.set("User-Agent", UA); h.set("Accept-Language", "fr-BE,fr;q=0.9");
      if (this.jar.size) h.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
      const r = await fetch(u, { ...opts, headers: h, redirect: "manual" });
      for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0], i = kv.indexOf("="); if (i > 0) this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); }
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) { await r.body?.cancel(); u = new URL(loc, u).toString(); opts = {}; continue; }
      return { url: u, status: r.status, html: await r.text() };
    }
    throw new Error("trop de redirections");
  }
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const recu = req.headers.get("x-sync-jeton") ?? "";
  const { data: lj } = await sb.from("sync_jeton").select("jeton").eq("id", 1).maybeSingle();
  if (recu.length < 32 || !lj || recu !== String(lj.jeton)) return json({ erreur: "non autorisé" }, 401);
  const c = await req.json().catch(() => ({}));
  const t0 = Date.now();
  const out: Record<string, unknown>[] = [];
  const deposer = async (chemin: string, octets: Uint8Array, type: string) => {
    const { error } = await sb.storage.from("boutique").upload(chemin, octets, { contentType: type, upsert: true });
    if (error) throw error;
    return sb.storage.from("boutique").getPublicUrl(chemin).data.publicUrl;
  };
  const copier = async (src: string, chemin: string, ref = "") => {
    const ri = await fetch(src, { headers: { "User-Agent": UA, ...(ref ? { Referer: ref } : {}) } });
    if (!ri.ok) throw new Error("image " + ri.status);
    const type = (ri.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!type.startsWith("image/")) throw new Error("pas une image : " + type);
    const oct = new Uint8Array(await ri.arrayBuffer());
    return { url: await deposer(chemin, oct, type), octets: oct.length };
  };

  if (c.action === "brut") {
    const p = await lire(String(c.url), String(c.ref || ""));
    const m = c.motif ? [...p.html.matchAll(new RegExp(String(c.motif), "g"))].map((x) => x[0]).slice(0, 40) : [];
    return json({ status: p.status, url: p.url, taille: p.html.length, debut: c.motif ? undefined : p.html.slice(0, 3000), m });
  }

  if (c.action === "gsm") {
    for (const it of (c.items || []) as { cle: string; q: string }[]) {
      if (Date.now() - t0 > 120_000) { out.push({ cle: it.cle, erreur: "temps" }); continue; }
      try {
        const r = await lire(`https://www.gsmarena.com/results.php3?sQuickSearch=yes&sName=${encodeURIComponent(it.q)}`);
        const liens = [...r.html.matchAll(/<li><a href="([a-z0-9_]+-(\d+))\.php"><img src="[^"]+"[^>]*>(?:<strong>)?<span>([\s\S]*?)<\/span>/g)];
        if (!liens.length) throw new Error("introuvable (" + r.status + ")");
        const [, page, id, nom] = liens[0];
        const p = await lire(`https://www.gsmarena.com/${page.replace(/-\d+$/, "")}-pictures-${id}.php`, "https://www.gsmarena.com/");
        const im = [...new Set([...p.html.matchAll(/(https:\/\/fdn2\.gsmarena\.com\/vv\/pics\/[^"' ]+\.(?:jpg|png))/g)].map((x) => x[1]))];
        if (!im.length) throw new Error("pas de photo officielle");
        const ext = im[0].endsWith(".png") ? "png" : "jpg";
        const d = await copier(im[0], `tel/${it.cle}.${ext}`, "https://www.gsmarena.com/");
        out.push({ cle: it.cle, trouve: nom.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), ...d, source: im[0], autres: im.slice(1, 8) });
      } catch (e) { out.push({ cle: it.cle, erreur: String((e as Error).message) }); }
      await pause(1500);
    }
    return json(out);
  }

  if (c.action === "url") {
    for (const it of (c.items || []) as { cle: string; url: string }[]) {
      try { out.push({ cle: it.cle, ...(await copier(it.url, it.cle, it.url.includes("gsmarena") ? "https://www.gsmarena.com/" : "")) }); }
      catch (e) { out.push({ cle: it.cle, erreur: String((e as Error).message) }); }
    }
    return json(out);
  }

  if (c.action === "foneday") {
    const { data: rows } = await sb.from("foneday_produits").select("id, sku, title").in("id", c.ids || []);
    for (const r of rows || []) {
      if (Date.now() - t0 > 120_000) { out.push({ id: r.id, erreur: "temps" }); continue; }
      try {
        const slug = String(r.title).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(|\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const p = await lire(`https://foneday.shop/fr/article/${slug}`);
        // Photos produit en grand ; on écarte l'emballage (nom de fichier encodé « ...Packaging... »).
        const tout = [...new Set([...p.html.matchAll(/(https:\/\/foneday\.b-cdn\.net\/media\/products\/[^"' &]+-large\.jpg)/g)].map((x) => x[1]))];
        const nomDe = (u: string) => { const m = u.match(/-meta([A-Za-z0-9+/=]+)--large\.jpg$/); try { return m ? atob(m[1]) : ""; } catch { return ""; } };
        const im = tout.filter((u) => !/packag|verpak|emballage|box|doos/i.test(nomDe(u)));
        if (!im.length) throw new Error(`pas de photo produit (page ${p.status}, ${tout.length} images)`);
        if (c.tous) {
          const l = [];
          for (let i = 0; i < im.length; i++) l.push((await copier(im[i], `tmp/f/${r.id}_${i}.jpg`)).url);
          out.push({ id: r.id, cands: l, src: im });
          await pause(200);
          continue;
        }
        const d = await copier(im[0], `acc/${r.id}.jpg`);
        await sb.from("foneday_produits").update({ image: d.url }).eq("id", r.id);
        out.push({ id: r.id, ...d });
      } catch (e) { out.push({ id: r.id, erreur: String((e as Error).message) }); }
      await pause(400);
    }
    return json(out);
  }

  if (c.action === "stock") {
    const s = new Session();
    const p = await s.aller("https://www.utopya.be/customer/account/login/");
    const fk = (p.html.match(/name="form_key"[^>]*value="([^"]+)"/) || p.html.match(/value="([^"]+)"[^>]*name="form_key"/) || [])[1] ?? "";
    const corps = new URLSearchParams({ form_key: fk, "login[username]": Deno.env.get("UTOPYA_EMAIL")!, "login[password]": Deno.env.get("UTOPYA_PASSWORD")!, send: "" });
    const r = await s.aller("https://www.utopya.be/customer/account/loginPost/", { method: "POST", body: corps, headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: p.url, Origin: "https://www.utopya.be" } });
    if (!(r.url.includes("/customer/account") && !r.url.includes("/login"))) return json({ erreur: "connexion Utopya refusée" }, 500);
    const { data: offres } = await sb.from("utopya_offres").select("sku, url").in("sku", c.skus || []);
    for (const o of offres || []) {
      if (Date.now() - t0 > 120_000) { out.push({ sku: o.sku, erreur: "temps" }); continue; }
      try {
        const f = await s.aller(o.url);
        const h = f.html.replace(/&quot;/g, '"');
        const cfg = (h.match(/class="uto-pp__qty"[^>]*data-cfg="([^"]+)"/) || [])[1] || "";
        const qmax = Number((cfg.match(/"max"\s*:\s*(\d+)/) || [])[1]);
        const txt = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
        const enStock = (txt.match(/(\d+)\s*en stock/i) || [])[1];
        const rupture = /rupture de stock|épuisé|hors stock/i.test(txt);
        const stock = enStock ? Number(enStock) : Number.isFinite(qmax) ? qmax : rupture ? 0 : null;
        if (stock !== null) await sb.from("utopya_offres").update({ stock, stock_le: new Date().toISOString() }).eq("sku", o.sku);
        out.push({ sku: o.sku, stock, qmax: Number.isFinite(qmax) ? qmax : null, enStock: enStock ?? null, rupture, extrait: (txt.match(/.{0,60}(stock|disponib).{0,60}/i) || [""])[0] });
      } catch (e) { out.push({ sku: o.sku, erreur: String((e as Error).message) }); }
      await pause(1200);
    }
    return json(out);
  }
  return json({ erreur: "action inconnue" }, 400);
});
