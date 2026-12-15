// ═══════════════════════════════════════════════════════════
//  IT Soluce — Litiges : accord de règlement signé en ligne
//  Edge Function Supabase : litige   (verify_jwt = false)
//
//  Actions (POST JSON) :
//   - envoyer  (ERP)      envoie au client le lien secret pour lire et signer l'accord
//   - signe    (visiteur) après signature sur litige.html : confirmation au client
//                         et à IT Soluce, avec le texte signé et la preuve
//
//  SÉCURITÉ :
//   - « envoyer » : réservé au personnel (Gestion ou Réparations, en écriture) ;
//   - « signe » : le visiteur ne fournit QUE le jeton ; rien n'est envoyé si l'accord
//     n'a pas réellement été signé, et un « claim » atomique garantit un seul envoi ;
//   - la signature elle-même est écrite en base par signer_litige (jamais ici).
// ═══════════════════════════════════════════════════════════

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SITE = "https://itsoluce.be";
const EXPEDITEUR = "contact@itsoluce.be";
const BUCKET_PUBLIC = "00000000-0000-0000-0000-000000000000";

const ORIGINES = new Set(["https://itsoluce.be", "https://www.itsoluce.be"]);
const cors = (o: string | null): Record<string, string> => ({
  "Access-Control-Allow-Origin": o && ORIGINES.has(o) ? o : SITE,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
class ErreurClient extends Error {
  constructor(msg: string, public statut = 400) { super(msg); }
}

const svc = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };
async function rest(chemin: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${chemin}`, { ...init, headers: { ...svc, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${chemin.split("?")[0]} : ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const quand = (d: string) => {
  const x = new Date(d), o = { timeZone: "Europe/Brussels" } as const;
  return `${x.toLocaleDateString("fr-BE", { ...o, day: "numeric", month: "long", year: "numeric" })} à ${x.toLocaleTimeString("fr-BE", { ...o, hour: "2-digit", minute: "2-digit" })}`;
};
const prenomDe = (nom: unknown) => String(nom ?? "").trim().split(/\s+/)[0] || "";

// ── Personnel de l'ERP ───────────────────────────────────
async function personnel(req: Request): Promise<boolean> {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt === ANON_KEY) return false;
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${jwt}` } });
  if (!u.ok) return false;
  const { id } = await u.json();
  const p = (await rest(`profils?id=eq.${id}&select=role,pages,actif,lecture_seule`))[0];
  if (!p || !p.actif) return false;
  return p.role === "proprietaire" || (!p.lecture_seule && (p.pages || []).some((x: string) => ["gestion", "reparations"].includes(x)));
}

// ── Signature (la même que tous les mails de l'ERP) ──────
type Ent = Record<string, string>;
async function entreprise(): Promise<Ent> {
  try {
    const l = await rest("settings?select=cle,valeur&cle=in.(entreprise_nom,entreprise_adresse,entreprise_bce,entreprise_email,entreprise_telephone,entreprise_site)");
    return Object.fromEntries((l || []).map((r: { cle: string; valeur: string }) => [r.cle, String(r.valeur ?? "").trim()]));
  } catch { return {}; }
}
function signatureHTML(ent: Ent): string {
  const nom = ent.entreprise_nom || "IT Soluce", tel = ent.entreprise_telephone || "+32 474 05 66 59";
  const email = ent.entreprise_email || EXPEDITEUR;
  const site = (ent.entreprise_site || "itsoluce.be").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const adr = ent.entreprise_adresse || "Chaussée d'Hondzocht 164, 1480 Tubize", bce = ent.entreprise_bce || "BE 1027.026.003";
  const L = (href: string, t: string, c: string) => `<a href="${href}" style="color:${c};text-decoration:none;">${esc(t)}</a>`;
  const pied = [esc(adr), bce ? "BCE " + esc(bce) : ""].filter(Boolean).join(" &middot; ");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#12212e;margin:18px 0 14px;">Bien &agrave; vous,</div>` +
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;">` +
    `<tr><td style="padding:0 0 10px;"><img src="${SITE}/img/logo-full.png" width="78" height="32" alt="${esc(nom)}" style="display:block;border:0;"></td></tr>` +
    `<tr><td style="border-top:2px solid #0052CC;padding:9px 0 0;font-size:13px;font-weight:bold;color:#12212e;">R&eacute;paration informatique</td></tr>` +
    `<tr><td style="padding:8px 0 0;font-size:12.5px;line-height:1.9;color:#5a6b7b;">` +
    `<span style="color:#0052CC;font-weight:bold;">T</span>&nbsp;&nbsp;${L("tel:" + tel.replace(/[^0-9+]/g, ""), tel, "#5a6b7b")}<br>` +
    `<span style="color:#0052CC;font-weight:bold;">E</span>&nbsp;&nbsp;${L("mailto:" + email, email, "#5a6b7b")}<br>` +
    `<span style="color:#0052CC;font-weight:bold;">W</span>&nbsp;&nbsp;${L("https://" + site + "/", site, "#0052CC")}</td></tr>` +
    `<tr><td style="padding:9px 0 0;font-size:11.5px;line-height:1.6;color:#8a97a3;">${pied}</td></tr></table>`;
}

const P = (...l: string[]) => `<p style="margin:0 0 12px;">${l.join("<br>")}</p>`;
const bouton = (href: string, t: string) =>
  `<p style="margin:18px 0"><a href="${href}" style="background:#0052CC;color:#fff;text-decoration:none;padding:12px 22px;border-radius:24px;display:inline-block;font-weight:bold">${esc(t)}</a></p>`;
/** Le texte de l'accord, tel que signé : chaque ligne à la ligne, paragraphes conservés. */
const texteHTML = (t: unknown) =>
  `<div style="margin:6px 0 16px;padding:14px 16px;background:#f5f7fa;border-left:3px solid #0052CC;border-radius:6px;font-size:14px;line-height:1.6;color:#12212e;">` +
  String(t ?? "").trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 10px;">${esc(p).replace(/\n/g, "<br>")}</p>`).join("") + `</div>`;
const enveloppe = (corps: string, ent: Ent) =>
  `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#12212e;max-width:600px">${corps}${signatureHTML(ent)}</div>`;

async function quota(a: string): Promise<boolean> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/enregistrer_envoi_email`, {
      method: "POST", headers: svc,
      body: JSON.stringify({ p_user_id: BUCKET_PUBLIC, p_destinataire: a, p_fonction: "litige", p_limite: 30 }),
    });
    return !r.ok || (await r.json()) !== false;
  } catch { return true; }
}
async function mail(a: string, objet: string, html: string) {
  const k = Deno.env.get("RESEND_API_KEY");
  if (!k) throw new Error("RESEND_API_KEY absente");
  if (!(await quota(a))) throw new Error("Limite d'envois atteinte, réessaie dans une heure.");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `IT Soluce <${EXPEDITEUR}>`, reply_to: EXPEDITEUR, to: [a], subject: objet, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} : ${(await r.text()).slice(0, 200)}`);
  // Mail au client : copie dans « Envoyés » de la boîte contact@itsoluce.be (comme les autres mails).
  if (a.trim().toLowerCase() !== EXPEDITEUR) {
    try {
      await fetch(`${SUPABASE_URL}/functions/v1/mail-copie`, {
        method: "POST", headers: { Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ a, objet, html, pieces: [] }),
      });
    } catch (e) { console.error("copie Envoyés", e instanceof Error ? e.message : e); }
  }
}

const COLS = "id,numero,client_nom,appareil,solution,client_email,client_telephone,texte,statut,jeton,envoye_le,signe_le,signe_nom,signe_ip,signe_navigateur,texte_sha256,reparation_id";

// ═══ Envoi du lien de signature (ERP) ═══════════════════
async function envoyer(req: Request, c: Record<string, unknown>) {
  if (!(await personnel(req))) throw new ErreurClient("Droits insuffisants.", 403);
  const id = Number(c.id);
  const l = (await rest(`litiges?id=eq.${id}&select=${COLS}`))[0];
  if (!l) throw new ErreurClient("Accord introuvable.");
  if (!["brouillon", "envoye"].includes(l.statut)) throw new ErreurClient("Cet accord est déjà signé ou annulé.");
  const email = String(l.client_email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) throw new ErreurClient("Ajoute l'adresse e-mail du client.");
  if (String(l.texte || "").trim().length < 40) throw new ErreurClient("Le texte de l'accord est vide.");
  if (l.statut === "brouillon") {
    const maj = await rest(`litiges?id=eq.${id}&statut=eq.brouillon&select=${COLS}`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ statut: "envoye", envoye_le: new Date().toISOString() }),
    });
    if (!maj?.[0]) throw new ErreurClient("L'accord a changé entre-temps : recharge la page.");
  }
  const ent = await entreprise();
  const lien = `${SITE}/litige.html?t=${l.jeton}`;
  const prenom = prenomDe(l.client_nom);
  const msg = String(c.message ?? "").trim().slice(0, 4000);
  await mail(email, `IT Soluce — Accord de règlement ${l.numero} à signer`, enveloppe(
    (msg
      ? msg.split(/\n{2,}/).map((x) => P(esc(x).replace(/\n/g, "<br>"))).join("")
      : P(prenom ? `Bonjour ${esc(prenom)},` : "Madame, Monsieur,") +
        P("Suite à notre échange, vous trouverez ci-dessous l'accord de règlement relatif à votre appareil.",
          "Ce document reprend la solution convenue entre vous et IT Soluce.")) +
    recap([["Référence", l.numero], ["Appareil", l.appareil || ""], ["Solution", SOL[l.solution] || ""]]) +
    titre("Texte de l'accord") + texteHTML(l.texte) +
    P("Nous vous invitons à le lire attentivement, puis à le signer en ligne via le bouton ci-dessous.") +
    bouton(lien, "Consulter et signer l'accord") +
    P("La signature s'effectue en indiquant votre nom complet et en cochant la case de confirmation.",
      "Dès la signature, vous recevrez une copie de l'accord signé par e-mail.") +
    `<p style="margin:0 0 12px;color:#5a6b7b;font-size:13px">Ce lien vous est personnel et ne doit pas être transmis.<br>Pour toute question, il vous suffit de répondre à ce message.</p>`,
    ent));
  return { ok: true, lien };
}

const SOL: Record<string, string> = { remplacement: "Remplacement de l'appareil", remboursement: "Remboursement", geste: "Geste commercial", autre: "Solution convenue" };
const recap = (lignes: [string, string][]) =>
  `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;max-width:560px;margin:4px 0 16px;font-size:13.5px;">` +
  lignes.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px solid #e3e8ee;color:#5a6b7b;width:190px;vertical-align:top">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #e3e8ee;word-break:break-word">${esc(v)}</td></tr>`).join("") + `</table>`;
const titre = (t: string) => `<p style="margin:18px 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#5a6b7b;font-weight:bold">${esc(t)}</p>`;

// ═══ Confirmations après signature (visiteur) ═══════════
async function signe(c: Record<string, unknown>) {
  const jeton = String(c.jeton || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jeton)) return { ok: true };
  // Claim atomique : seulement un accord réellement signé, dont les confirmations ne sont pas parties.
  const l = (await rest(`litiges?jeton=eq.${jeton}&signe_le=not.is.null&confirmation_envoyee_le=is.null&select=${COLS}`, {
    method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ confirmation_envoyee_le: new Date().toISOString() }),
  }))?.[0];
  if (!l) return { ok: true };
  const ent = await entreprise();
  const preuve = (interne: boolean) =>
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;max-width:560px;margin:4px 0 14px;font-size:13.5px;">` +
    [["Accord", l.numero], ["Signé par", l.signe_nom], ["Le", quand(l.signe_le)],
      ...(interne ? [["Adresse IP", l.signe_ip || "—"], ["Navigateur", l.signe_navigateur || "—"]] : []),
      ["Empreinte du texte (SHA-256)", l.texte_sha256 || "—"]]
      .map(([k, v]) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e3e8ee;color:#5a6b7b;width:190px;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;border-bottom:1px solid #e3e8ee;word-break:break-all">${esc(v)}</td></tr>`).join("") +
    `</table>`;
  const prenom = prenomDe(l.client_nom);
  const lien = `${SITE}/litige.html?t=${l.jeton}`;
  let clientOk = false;
  if (l.client_email) {
    try {
      await mail(String(l.client_email).trim(), `IT Soluce — Accord de règlement ${l.numero} signé`, enveloppe(
        P(prenom ? `Bonjour ${esc(prenom)},` : "Madame, Monsieur,") +
        P(`Nous vous confirmons la bonne réception de votre signature de l'accord de règlement <b>${esc(l.numero)}</b>.`,
          "Nous vous remercions pour votre confiance et votre compréhension.") +
        titre("Preuve de signature") + preuve(false) +
        titre("Texte signé") + texteHTML(l.texte) +
        P(`L'accord reste consultable à tout moment : <a href="${lien}" style="color:#0052CC;">accord ${esc(l.numero)}</a>.`,
          "Nous vous recommandons de conserver ce message, qui tient lieu de copie de l'accord signé."),
        ent));
      clientOk = true;
    } catch (e) { console.error("mail client", e instanceof Error ? e.message : e); }
  }
  await mail(ent.entreprise_email || EXPEDITEUR, `Litige ${l.numero} — accord signé par ${l.client_nom}`, enveloppe(
    P(`<b>L'accord de règlement ${esc(l.numero)} vient d'être signé en ligne.</b>`,
      `Client : ${esc(l.client_nom)}${l.client_telephone ? " · " + esc(l.client_telephone) : ""}${l.client_email ? " · " + esc(l.client_email) : ""}`) +
    titre("Preuve de signature") + preuve(true) +
    titre("Texte signé") + texteHTML(l.texte) +
    P(clientOk ? "Le client a reçu sa confirmation par e-mail." : "Attention : la confirmation au client n'a pas pu être envoyée.") +
    bouton(`${SITE}/admin/gestion.html#litiges`, "Ouvrir les litiges dans l'ERP"),
    ent)).catch((e) => console.error("mail notification", e instanceof Error ? e.message : e));
  return { ok: true };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Méthode non supportée" }, 405);
  let c: Record<string, unknown>;
  try { c = await req.json(); } catch { return json({ error: "Requête illisible" }, 400); }
  try {
    switch (String(c.action || "")) {
      case "envoyer": return json(await envoyer(req, c));
      case "signe": return json(await signe(c));
      default: return json({ error: "Action inconnue" }, 400);
    }
  } catch (e) {
    if (e instanceof ErreurClient) return json({ error: e.message }, e.statut);
    const m = e instanceof Error ? e.message : String(e);
    console.error("litige", c.action, m);
    return json({ error: c.action === "envoyer" ? m : "Erreur technique." }, 500);
  }
});
