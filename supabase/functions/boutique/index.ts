// ═══════════════════════════════════════════════════════════
//  IT Soluce — Boutique en ligne et comptes de l'espace client.
//  Edge Function Supabase : boutique   (verify_jwt = false)
//
//  Actions (POST JSON, sauf le webhook Mollie) :
//   - commande        (visiteur)  valide le panier (RPC), crée le paiement Mollie
//   - statut          (visiteur)  état d'une commande (id + jeton secret), pages « merci » et suivi
//   - facture         (visiteur avec id + jeton, ou client connecté) facture PDF
//   - vente           (ERP) vente sur place payée (espèces, carte, virement / QR) : facture + accès espace client
//   - etape           (ERP) préparée, expédiée, livrée, rendez-vous, remise, remboursement + mail au client
//   - retractation    (client connecté) « Droit de rétractation » depuis l’espace client + accusé de réception
//   - inscription     (visiteur)  crée l'espace client, e-mail de confirmation
//   - mdp_oubli       (visiteur)  lien pour choisir un nouveau mot de passe
//   - lien            (visiteur)  lien de connexion par e-mail
//   - supprimer_compte (connecté) supprime l'espace client (les factures restent)
//   - inactifs        (cron, jeton sync_jeton) avertit puis supprime les espaces
//                     inactifs depuis 3 ans (ni connexion ni commande)
//   - webhook Mollie  (form « id=tr_… ») : le paiement est toujours relu chez Mollie.
//
//  Secrets : MOLLIE_API_KEY, RESEND_API_KEY, SUPABASE_URL,
//  SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY.
// ═══════════════════════════════════════════════════════════

import { factureErpPdf } from "./facture.ts";
import { cgvPdf } from "./cgv.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SITE = "https://itsoluce.be";
const EXPEDITEUR = "contact@itsoluce.be";
const QUOTA_ID = "00000000-0000-0000-0000-000000000001";
// Google Pay n'est pas une méthode à part chez Mollie : il est proposé avec « creditcard ».
const NOM_METHODE: Record<string, string> = {
  bancontact: "Bancontact", creditcard: "carte bancaire", applepay: "Apple Pay", googlepay: "Google Pay", belfius: "Belfius",
};

const ORIGINES = new Set(["https://itsoluce.be", "https://www.itsoluce.be"]);
function cors(o: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": o && ORIGINES.has(o) ? o : SITE,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
class ErreurClient extends Error {
  constructor(msg: string, public statut = 400) { super(msg); }
}

// ── Peppol (fonction peppol, appel interne) : comme la fonction pack ──
// deno-lint-ignore no-explicit-any
async function peppol(corps: Record<string, unknown>): Promise<any> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/peppol`, {
    method: "POST", headers: { Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(corps),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `peppol ${r.status}`);
  return j;
}
/** N° d'entreprise belge valide (modulo 97) → 10 chiffres, sinon "". */
function numeroBE(tva: unknown): string {
  let n = String(tva ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (n.startsWith("BE")) n = n.slice(2);
  if (/^\d{9}$/.test(n)) n = "0" + n;
  if (!/^[01]\d{9}$/.test(n)) return "";
  return 97 - (Number(n.slice(0, 8)) % 97) === Number(n.slice(8)) ? n : "";
}
/** « 0652.897.793 » ou « BE 0652 897 793 » → « BE0652897793 ». */
function tvaNette(v: unknown): string {
  const b = String(v ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 16);
  return /^[01]\d{9}$/.test(b) ? "BE" + b : b;
}
const tvaFormatOk = (t: string) => /^[A-Z]{2}[0-9A-Z]{8,12}$/.test(t) && (!t.startsWith("BE") || /^BE[01]\d{9}$/.test(t));
const STATUT_PEPPOL: Record<string, string> = { livree: "transmise", en_cours: "envoyée, livraison en cours", echec: "non envoyée", incertain: "à vérifier", envoi: "en cours d'envoi" };
/** Facture payée d'une entreprise belge : envoi via Peppol (une seule fois, garanti par la fonction peppol). */
// deno-lint-ignore no-explicit-any
async function viaPeppol(f: any): Promise<{ ok: boolean; info: string }> {
  if (!f || f.statut !== "payee" || !numeroBE(f.client_tva)) return { ok: false, info: "" };
  try {
    const r = await peppol({ action: "envoyer", facture_id: f.id, attendre: false });
    const st = r?.facture?.peppol_statut;
    const info = `Peppol : ${STATUT_PEPPOL[st] || st || "?"}${r?.facture?.peppol_erreur ? " — " + r.facture.peppol_erreur : ""}`;
    return { ok: ["livree", "en_cours", "incertain", "envoi"].includes(st), info };
  } catch (e) {
    return { ok: false, info: `Peppol : ${e instanceof Error ? e.message : String(e)} (facture envoyée en PDF par e-mail)` };
  }
}

const svc = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };
async function rest(chemin: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${chemin}`, { ...init, headers: { ...svc, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) {
    // Erreur métier levée par une fonction SQL (raise exception) : message destiné au client.
    let j: { code?: string; message?: string } = {};
    try { j = JSON.parse(t); } catch { /* texte brut */ }
    if (j.code === "P0001" && j.message) throw new ErreurClient(j.message);
    throw new Error(`${chemin.split("?")[0]} : ${r.status} ${t.slice(0, 300)}`);
  }
  return t ? JSON.parse(t) : null;
}
const rpc = (fn: string, args: unknown) => rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const EUR = new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (v: unknown) => EUR.format(Number(v) || 0) + " €";
const txt = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e);
const quand = (d = new Date()) => {
  const z = { timeZone: "Europe/Brussels" } as const;
  return `${d.toLocaleDateString("fr-BE", { ...z, day: "numeric", month: "long", year: "numeric" })} à ${d.toLocaleTimeString("fr-BE", { ...z, hour: "2-digit", minute: "2-digit" })}`;
};
function egaliteConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ── Mollie ───────────────────────────────────────────────
function cleMollie(): string {
  const k = Deno.env.get("MOLLIE_API_KEY") || "";
  if (!/^(test|live)_[A-Za-z0-9]{20,}$/.test(k)) throw new Error("MOLLIE_API_KEY absente ou invalide");
  return k;
}
async function mollie(chemin: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.mollie.com/v2/${chemin}`, {
    ...init,
    headers: { Authorization: `Bearer ${cleMollie()}`, "Content-Type": "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mollie ${r.status} : ${j.detail || j.title || "erreur"}`);
  return j;
}

// ── Sendcloud (bpost : domicile signature, point relais @bpack) ──
const SC_DOMICILE = 56, SC_POINT = 95;   // identifiants des modes d'envoi bpost du compte Sendcloud
function scAuth(): string {
  const a = Deno.env.get("SENDCLOUD_PUBLIC_KEY") || "", b = Deno.env.get("SENDCLOUD_SECRET_KEY") || "";
  if (!a || !b) throw new Error("Clés Sendcloud absentes");
  return "Basic " + btoa(`${a}:${b}`);
}
async function sendcloud(url: string, init: RequestInit = {}) {
  const r = await fetch(url.startsWith("http") ? url : `https://panel.sendcloud.sc/api/v2/${url}`, { ...init, headers: { Authorization: scAuth(), "Content-Type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Sendcloud ${r.status} : ${JSON.stringify(j?.error || j).slice(0, 300)}`);
  return j;
}
// deno-lint-ignore no-explicit-any
const joli = (t: string) => t.toLowerCase().replace(/(^|[\s'(\/-])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase()).replace(/\bBbox\b/g, "bbox");
// deno-lint-ignore no-explicit-any
const pointPublic = (x: any) => ({ id: x.id, nom: joli(String(x.name || "").trim()), adresse: joli(`${x.street || ""} ${x.house_number || ""}, ${x.postal_code || ""} ${x.city || ""}`.replace(/\s+/g, " ").trim()),
  distance: x.distance ?? null, lat: Number(x.latitude) || null, lng: Number(x.longitude) || null, bbox: /bbox|24\/7/i.test(String(x.name || "")) });
/** Points relais bpost autour d'un code postal (proxy : les clés restent côté serveur). */
async function points(c: Record<string, unknown>) {
  const cp = txt(c.cp, 4);
  if (!/^[1-9]\d{3}$/.test(cp)) throw new ErreurClient("Indiquez un code postal belge (4 chiffres).");
  const l = await sendcloud(`https://servicepoints.sendcloud.sc/api/v2/service-points/?country=BE&carrier=bpost&address=${encodeURIComponent(cp + (c.ville ? " " + txt(c.ville, 60) : ""))}&radius=8000`);
  // deno-lint-ignore no-explicit-any
  return { points: (Array.isArray(l) ? l : []).filter((x: any) => x.is_active !== false).slice(0, 8).map(pointPublic) };
}

// ── Utilisateur connecté (espace client) ─────────────────
async function utilisateur(req: Request): Promise<{ id: string; email: string; confirme: boolean } | null> {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt === ANON_KEY) return null;
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${jwt}` } });
  if (!u.ok) return null;
  const j = await u.json();
  return j?.id ? { id: j.id, email: String(j.email || "").toLowerCase(), confirme: !!j.email_confirmed_at } : null;
}

// ── Quotas d'envoi ───────────────────────────────────────
async function quota(destinataire: string, fonction: string, parAdresse: number): Promise<boolean> {
  const depuis = new Date(Date.now() - 3600_000).toISOString();
  const deja = await rest(`email_envois?select=id&destinataire=eq.${encodeURIComponent(destinataire)}&fonction=eq.${fonction}&created_at=gt.${depuis}`);
  if ((deja || []).length >= parAdresse) return false;
  return (await rpc("enregistrer_envoi_email", { p_user_id: QUOTA_ID, p_destinataire: destinataire, p_fonction: fonction, p_limite: 40 })) !== false;
}

// ── E-mail (Resend) ──────────────────────────────────────
type Piece = { nom: string; octets: Uint8Array };
function base64(o: Uint8Array): string {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}
async function envoyerMail(a: string, objet: string, html: string, pieces: Piece[] = []) {
  const k = Deno.env.get("RESEND_API_KEY");
  if (!k) throw new Error("RESEND_API_KEY absente");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `IT Soluce <${EXPEDITEUR}>`, reply_to: EXPEDITEUR, to: [a], subject: objet, html,
      ...(pieces.length ? { attachments: pieces.map((x) => ({ filename: x.nom, content: base64(x.octets) })) } : {}) }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} : ${(await r.text()).slice(0, 200)}`);
  if (a.trim().toLowerCase() !== EXPEDITEUR) {
    try {
      const c = await fetch(`${SUPABASE_URL}/functions/v1/mail-copie`, {
        method: "POST", headers: { Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ a, objet, html, pieces: pieces.map((x) => ({ nom: x.nom, type: "application/pdf", base64: base64(x.octets) })) }),
      });
      if (!c.ok) console.error("copie Envoyés", c.status);
    } catch (e) { console.error("copie Envoyés", e instanceof Error ? e.message : e); }
  }
}

async function entreprise(): Promise<Record<string, string>> {
  const l = await rest("settings?select=cle,valeur&cle=in.(entreprise_nom,entreprise_adresse,entreprise_bce,entreprise_email,entreprise_telephone,entreprise_site,finance_mention_tva,finance_iban)");
  return Object.fromEntries((l || []).map((r: { cle: string; valeur: string }) => [r.cle, String(r.valeur ?? "").trim()]));
}
// Signature : copie de signatureMailHTML (admin/assets/js/signature-mail.js), comme la fonction pack.
function signatureHTML(ent: Record<string, string>): string {
  const nom = ent.entreprise_nom || "IT Soluce", tel = ent.entreprise_telephone || "+32 474 05 66 59";
  const email = ent.entreprise_email || "contact@itsoluce.be";
  const site = (ent.entreprise_site || "itsoluce.be").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const adr = ent.entreprise_adresse || "Chaussée d'Hondzocht 164, 1480 Tubize", bce = ent.entreprise_bce || "BE 1027.026.003";
  const L = (href: string, t: string, c: string) => `<a href="${href}" style="color:${c};text-decoration:none;">${esc(t)}</a>`;
  const pied = [esc(adr), bce ? "BCE " + esc(bce) : ""].filter(Boolean).join(" &middot; ");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#12212e;margin:18px 0 14px;">Bien &agrave; vous,</div>` +
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;">` +
    `<tr><td style="padding:0 0 10px;"><img src="https://itsoluce.be/img/logo-full.png" width="78" height="32" alt="${esc(nom)}" style="display:block;border:0;"></td></tr>` +
    `<tr><td style="border-top:2px solid #0052CC;padding:9px 0 0;font-size:13px;font-weight:bold;color:#12212e;">R&eacute;paration informatique</td></tr>` +
    `<tr><td style="padding:8px 0 0;font-size:12.5px;line-height:1.9;color:#5a6b7b;">` +
    `<span style="color:#0052CC;font-weight:bold;">T</span>&nbsp;&nbsp;${L("tel:" + tel.replace(/[^0-9+]/g, ""), tel, "#5a6b7b")}<br>` +
    `<span style="color:#0052CC;font-weight:bold;">E</span>&nbsp;&nbsp;${L("mailto:" + email, email, "#5a6b7b")}<br>` +
    `<span style="color:#0052CC;font-weight:bold;">W</span>&nbsp;&nbsp;${L("https://" + site + "/", site, "#0052CC")}</td></tr>` +
    `<tr><td style="padding:9px 0 0;font-size:11.5px;line-height:1.6;color:#8a97a3;">${pied}</td></tr></table>`;
}
const bouton = (href: string, t: string) =>
  `<p style="margin:18px 0"><a href="${href}" style="background:#0052CC;color:#fff;text-decoration:none;padding:12px 22px;border-radius:24px;display:inline-block;font-weight:bold">${esc(t)}</a></p>`;
/** Paragraphes : une ligne par phrase (tableau de phrases déjà échappées, ou HTML). */
const par = (...l: string[]) => `<p style="margin:0 0 12px;">${l.filter(Boolean).join("<br>")}</p>`;
const petit = (...l: string[]) => `<p style="margin:0 0 12px;color:#5a6b7b;font-size:13px">${l.filter(Boolean).join("<br>")}</p>`;
async function mail(a: string, objet: string, corps: string, pieces: Piece[] = []) {
  const ent = await entreprise();
  await envoyerMail(a, objet, `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#12212e;max-width:560px">${corps}${signatureHTML(ent)}</div>`, pieces);
}

// ── Facture PDF et archivage (comme la fonction pack) ────
async function logo(): Promise<Uint8Array | null> {
  try { const r = await fetch(`${SITE}/img/logo-full.png`); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
}
// deno-lint-ignore no-explicit-any
async function archiver(f: any, octets: Uint8Array) {
  if (f.pdf_chemin) return;
  const chemin = `${String(f.date_emission).slice(0, 4)}/${f.numero}.pdf`;
  const up = await fetch(`${SUPABASE_URL}/storage/v1/object/factures-archives/${chemin}`, {
    method: "POST", headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/pdf", "x-upsert": "false" }, body: octets,
  });
  if (!up.ok && up.status !== 409 && up.status !== 400) throw new Error(`Archive PDF : ${up.status} ${(await up.text()).slice(0, 200)}`);
  let fichier = octets;
  if (!up.ok) {
    const dl = await fetch(`${SUPABASE_URL}/storage/v1/object/factures-archives/${chemin}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    if (!dl.ok) throw new Error(`Archive PDF : ${up.status}`);
    fichier = new Uint8Array(await dl.arrayBuffer());
  }
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", fichier));
  const sha = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  await rest(`factures?id=eq.${f.id}`, { method: "PATCH", body: JSON.stringify({ pdf_chemin: chemin, pdf_sha256: sha, pdf_reconstitue: false }) });
}
/** CGV en PDF, depuis la source unique du site (assets/legal.json). */
async function cgvJointe(): Promise<Piece | null> {
  try {
    const r = await fetch(`${SITE}/assets/legal.json`, { headers: { "Cache-Control": "no-cache" } });
    if (!r.ok) return null;
    const j = await r.json();
    const d = j?.textes?.cgv;
    if (!d?.b) return null;
    const html = String(d.b).replace(/\{ID\}/g, String(j.identite || "")).replace(/\{MAJ\}/g, String(j.version || ""));
    return { nom: "Conditions_generales_de_vente_IT_Soluce.pdf", octets: await cgvPdf(d.t, html, `IT Soluce · conditions générales de vente · ${j.version || ""}`) };
  } catch (e) { console.error("CGV PDF", e instanceof Error ? e.message : e); return null; }
}

// ── Liens de connexion (générés ici, envoyés par Resend) ─
async function genererLien(type: "signup" | "magiclink" | "recovery", email: string, extra: Record<string, unknown> = {}) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
    method: "POST", headers: svc, body: JSON.stringify({ type, email, ...extra }),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, statut: r.status, code: String(j.error_code || j.code || ""), jeton: j.hashed_token || j.properties?.hashed_token, id: j.id || j.user?.id };
}
const lienPage = (jeton: string, ty: string) => `${SITE}/espace.html#t=${encodeURIComponent(jeton)}&ty=${ty}`;
async function utilisateurParEmail(email: string): Promise<{ id: string; confirme?: boolean; mdp?: boolean } | null> {
  const l = await rpc("espace_utilisateur_par_email", { p_email: email });
  return l && l.id ? l : null;
}
async function clientExiste(email: string): Promise<boolean> {
  const motif = email.replace(/[\\%_]/g, (x) => "\\" + x);
  return (await rest(`clients?select=id&email=ilike.${encodeURIComponent(motif)}&supprime_le=is.null&limit=1`)).length > 0;
}
/** Client connu de l'atelier sans compte : on lui crée un compte (e-mail confirmé). */
async function creerCompteConfirme(email: string) {
  const c = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: svc, body: JSON.stringify({ email, email_confirm: true }) });
  if (!c.ok && c.status !== 422) throw new Error(`Création du compte : ${c.status}`);
}

// ── Invitation à l'espace client (lien personnel valable 30 jours) ──
// Le lien d'e-mail Supabase n'est valable qu'une heure : trop court pour une facture.
// On envoie donc un jeton à nous ; à l'ouverture, il est échangé contre un lien
// Supabase frais. Tant qu'aucun mot de passe n'est choisi, il mène à « Choisir mon
// mot de passe » ; ensuite, il mène simplement à la page de connexion.
async function sha256(t: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function invitation(email: string, origine: string, clientId: number | null = null): Promise<string> {
  const e = email.trim().toLowerCase();
  if (!emailOk(e)) throw new Error("Adresse e-mail invalide pour l'invitation");
  const o = new Uint8Array(24); crypto.getRandomValues(o);
  const jeton = [...o].map((b) => b.toString(16).padStart(2, "0")).join("");
  await rest("espace_invitations", { method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ jeton_hash: await sha256(jeton), email: e, client_id: clientId, origine }) });
  return `${SITE}/espace.html#i=${jeton}`;
}
/** Bloc d'e-mail : accès à l'espace client. */
const blocEspace = (url: string, intro: string) =>
  `<div style="background:#f3f6fb;border-radius:12px;padding:16px 18px;margin:18px 0">` +
  par(`<b>Votre espace client IT Soluce</b>`, intro) +
  bouton(url, "Accéder à mon espace client") +
  `<p style="margin:0;color:#5a6b7b;font-size:13px">À la première connexion, vous choisissez votre mot de passe.<br>Ce lien personnel est valable 30 jours ; ensuite, connectez-vous sur itsoluce.be/espace.html.</p></div>`;

async function activer(c: Record<string, unknown>) {
  const jeton = txt(c.i, 80);
  if (!/^[0-9a-f]{48}$/.test(jeton)) throw new ErreurClient("Ce lien n’est pas valide.", 404);
  const inv = (await rest(`espace_invitations?jeton_hash=eq.${await sha256(jeton)}&select=*`))[0];
  if (!inv) throw new ErreurClient("Ce lien n’est pas valide.", 404);
  if (new Date(inv.expire_le).getTime() < Date.now()) return { expire: true, email: inv.email };
  const u = await utilisateurParEmail(inv.email);
  if (u?.mdp) return { deja: true, email: inv.email };
  if (!u) await creerCompteConfirme(inv.email);
  const g = await genererLien("recovery", inv.email);
  if (!g.ok || !g.jeton) throw new Error(`Invitation : ${g.statut} ${g.code}`);
  await rest(`espace_invitations?jeton_hash=eq.${inv.jeton_hash}`, { method: "PATCH", body: JSON.stringify({ utilise_le: new Date().toISOString() }) });
  return { t: g.jeton, ty: "recovery", email: inv.email };
}

/** Invitation demandée par l'ERP (e-mail de facture) : réservé aux comptes de gestion. */
async function invitationERP(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !(await rest(`profils?id=eq.${u.id}&select=id`)).length) throw new ErreurClient("Non autorisé", 403);
  const email = txt(c.email, 160).toLowerCase();
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail du client invalide.");
  const url = await invitation(email, "facture", Number(c.client_id) || null);
  return { url, html: blocEspace(url, "Retrouvez-y cette facture, le détail de la réparation, sa garantie et votre Pack Sérénité si vous en avez un.") };
}

// ═══ Demandes du client (problème, réparation, question) ═══
const TYPES_DEMANDE: Record<string, string> = { probleme: "Problème avec ma commande", reparation: "Demande de réparation / garantie", question: "Question" };
async function demande(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !u.confirme) throw new ErreurClient("Connectez-vous à votre espace client.", 401);
  const type = txt(c.type, 20);
  if (!TYPES_DEMANDE[type]) throw new ErreurClient("Choisissez le type de demande.");
  const description = txt(c.description, 2000).replace(/\s+/g, " ");
  if (description.length < 10) throw new ErreurClient("Décrivez le problème en quelques mots (10 caractères minimum).");
  if (!(await quota(u.email, "boutique-demande", 6))) throw new ErreurClient("Trop de demandes en une heure. Appelez-moi au +32 474 05 66 59.", 429);
  const d = await rpc("espace_creer_demande", { p: {
    user_id: u.id, email: u.email, type, description, appareil: txt(c.appareil, 120),
    commande: txt(c.commande, 12).toUpperCase(), reparation: txt(c.reparation, 30), contact: txt(c.contact, 20),
  } });
  const meta = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { headers: svc }).then((r) => r.json()).catch(() => ({}));
  const m = meta?.user_metadata || {};
  const nom = `${m.prenom || ""} ${m.nom || ""}`.trim() || u.email;
  const concerne = [d.commande_numero ? `commande ${d.commande_numero}` : "", d.reparation_numero ? `réparation ${d.reparation_numero}` : "", d.appareil || ""].filter(Boolean).join(" · ");
  await mail(u.email, `Demande ${d.numero} bien reçue — IT Soluce`,
    par(`Bonjour ${esc(m.prenom || "")},`.replace(" ,", ",")) +
    par(`J’ai bien reçu votre demande ${esc(d.numero)} : ${esc(TYPES_DEMANDE[type].toLowerCase())}${concerne ? ` (${esc(concerne)})` : ""}.`,
      "Je reviens vers vous au plus vite, en général sous 24 heures ouvrables.") +
    petit(`Votre message : « ${esc(description)} »`, "Vous suivez l’avancement dans votre espace client, rubrique Demandes.") +
    bouton(`${SITE}/espace.html#/compte/demandes`, "Suivre ma demande"));
  await mail(EXPEDITEUR, `Demande client ${d.numero} — ${TYPES_DEMANDE[type]} — ${nom}`,
    par(`<b>${esc(TYPES_DEMANDE[type])}</b>`, `Client : ${esc(nom)} · <a href="mailto:${esc(u.email)}">${esc(u.email)}</a>${m.telephone ? ` · ${esc(m.telephone)}` : ""}`,
      concerne ? `Concerne : ${esc(concerne)}` : "", d.contact ? `Préfère être contacté par : ${esc(d.contact)}` : "") +
    par(`Message : « ${esc(description)} »`) +
    petit("L’accusé de réception est parti. Réponds au client, puis passe la demande en « traitée » dans l’ERP."));
  return { ok: true, numero: d.numero };
}

// ═══ Modèles des mails de la boutique (modifiables dans l'ERP, Gestion) ═══
// Clé settings « mail_modeles_boutique » : { cle: { objet, corps } } (page Gestion). Une ligne du corps = une ligne du mail.
const MODELES: Record<string, [string, string]> = {
  confirmation: ["Votre commande {numero} est confirmée", "Merci pour votre commande, le paiement de {montant} est bien reçu.\nVotre facture {facture} est jointe à cet e-mail en PDF.\nJe prépare votre commande et je la contrôle une dernière fois avant l’envoi.\nElle part sous 2 à 3 jours ouvrables."],
  confirmation_main: ["Votre commande {numero} est confirmée", "Merci pour votre commande, le paiement de {montant} est bien reçu.\nVotre facture {facture} est jointe à cet e-mail en PDF.\nJe prépare votre appareil et je le contrôle une dernière fois avant de vous le livrer."],
  preparee: ["Votre commande {numero} est prête", "Votre commande est préparée et contrôlée.\nElle sera remise à bpost au plus tard demain."],
  expediee: ["Votre commande {numero} est en route", "Votre commande {numero} vient d’être remise à bpost.\nNuméro de colis : {colis}."],
  livree: ["Votre commande {numero} est livrée", "Votre commande {numero} a été livrée.\nLa garantie démarre aujourd’hui.\nVous disposez de 14 jours pour changer d’avis.\nUne question ? Répondez simplement à cet e-mail."],
  rdv: ["Votre rendez-vous est confirmé", "Votre rendez-vous de livraison à domicile est confirmé le {date_rdv}.\nLe jour du rendez-vous, prévoyez votre ancien appareil chargé et son code de déverrouillage."],
  remise: ["Merci pour votre confiance", "Merci pour votre confiance.\nLa garantie démarre aujourd’hui.\nVous disposez de 14 jours pour changer d’avis."],
  retractation: ["Votre demande de rétractation est reçue", "Votre demande de rétractation pour la commande {numero} est bien reçue.\nRenvoyez le produit dans son état d’origine, les frais de renvoi restent à votre charge.\nJe vous rembourse dès réception du colis."],
  vente: ["Votre facture {facture} — IT Soluce", "Merci pour votre achat, le paiement de {montant} est bien reçu.\nVotre facture {facture} est jointe à cet e-mail en PDF.\nLa garantie démarre aujourd’hui."],
  annulation: ["Votre commande {numero} est annulée", "Votre commande {numero} est bien annulée.\nLe remboursement de {montant} est lancé sur votre moyen de paiement.\nIl apparaît en général sur votre compte sous quelques jours ouvrables."],
  remboursement: ["Votre remboursement est en cours", "Le remboursement de {montant} est en cours sur votre moyen de paiement.\nIl apparaît en général sur votre compte sous quelques jours ouvrables."],
};
async function modele(cle: string, v: Record<string, string>): Promise<{ objet: string; lignes: string[] }> {
  let m = MODELES[cle];
  try {
    const l = await rest("settings?select=valeur&cle=eq.mail_modeles_boutique");
    const j = l?.[0]?.valeur ? JSON.parse(l[0].valeur) : null;
    const x = j?.[cle];
    const objet = Array.isArray(x) ? x[0] : x?.objet, corps = Array.isArray(x) ? x[1] : x?.corps;
    if (String(corps || "").trim()) m = [String(objet || m[0]), String(corps)];
  } catch (e) { console.error("modèles mails", e instanceof Error ? e.message : e); }
  const sub = (t: string) => esc(t).replace(/\{(\w+)\}/g, (x, k) => k in v ? esc(v[k]) : x);
  const lignes = m[1].split("\n").map((x) => x.trim()).filter((x) => x && x !== "{lien_suivi}").map(sub);
  return { objet: m[0].replace(/\{(\w+)\}/g, (x, k) => k in v ? v[k] : x), lignes };
}
// deno-lint-ignore no-explicit-any
const lienSuivi = (cmd: any) => `${SITE}/suivi.html#${cmd.id}.${cmd.jeton}`;
// deno-lint-ignore no-explicit-any
const varsCmd = (cmd: any, plus: Record<string, string> = {}): Record<string, string> => ({
  prenom: String(cmd.prenom || ""), numero: String(cmd.numero || ""), montant: eur(cmd.total), colis: String(cmd.suivi || ""),
  facture: "", date_rdv: cmd.rdv_le ? quand(new Date(cmd.rdv_le)) : "", lien_suivi: lienSuivi(cmd), ...plus,
});
// deno-lint-ignore no-explicit-any
async function journalMail(cmd: any, type: string) {
  const l = Array.isArray(cmd.mails) ? cmd.mails : [];
  l.push([type, new Date().toISOString()]);
  cmd.mails = l;
  await rest(`boutique_commandes?id=eq.${cmd.id}`, { method: "PATCH", body: JSON.stringify({ mails: l }) }).catch(() => {});
}
/** Mail d'étape (préparée, expédiée, livrée, rendez-vous, remise, remboursement). */
// deno-lint-ignore no-explicit-any
async function mailEtape(cmd: any, cle: string, pieces: Piece[] = [], plus: Record<string, string> = {}) {
  const m = await modele(cle, varsCmd(cmd, plus));
  const sansSuivi = cle === "remboursement" || cle === "annulation";
  await mail(cmd.email, m.objet, par(`Bonjour ${esc(cmd.prenom)},`) + par(...m.lignes) +
    (pieces.length ? par("La note de crédit correspondante est jointe à cet e-mail en PDF.") : "") +
    (sansSuivi ? "" : bouton(lienSuivi(cmd), cle === "expediee" ? "Suivre mon colis" : "Suivre ma commande")), pieces);
  await journalMail(cmd, cle);
}

// ═══ Commande ═════════════════════════════════════════════
// Même règle que la politique de mots de passe du projet (minuscule, majuscule, chiffre, symbole).
const MDP_OK = (m: string) => m.length >= 8 && m.length <= 72 && /[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m) &&
  /[!@#$%^&*()_+\-=\[\]{};'\\:"|<>?,./`~]/.test(m);
const MSG_MDP = "Mot de passe : 8 caractères minimum, avec minuscule, majuscule, chiffre et symbole.";

async function commande(req: Request, c: Record<string, unknown>) {
  cleMollie();
  const email = txt(c.email, 160).toLowerCase();
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail invalide.");
  if (!(await quota(email, "boutique-commande", 8))) throw new ErreurClient("Trop de tentatives. Réessayez dans une heure ou appelez-moi au +32 474 05 66 59.", 429);
  const u = await utilisateur(req);
  // Adresse liée à un espace client protégé par mot de passe : commande réservée au titulaire connecté.
  if (!u || u.email.toLowerCase() !== email) {
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64) || "inconnue";
    if (!(await quota(`ip:${ip}`, "boutique-commande-ip", 15))) throw new ErreurClient("Trop de tentatives. Réessayez dans une heure ou appelez-moi au +32 474 05 66 59.", 429);
    const compte = await utilisateurParEmail(email);
    if (compte?.mdp && compte.id !== u?.id) throw new ErreurClient("Cette adresse e-mail est liée à un espace client.\nConnectez-vous pour commander.", 409);
  }
  const lignes = Array.isArray(c.lignes) ? c.lignes.slice(0, 20).map((l: Record<string, unknown>) => ({ id: txt(l?.id, 60), q: Math.floor(Number(l?.q) || 0), prot: l?.prot === true })) : [];
  let pt: { id: number; nom: string; adresse: string } | null = null;
  if (txt(c.livraison, 4) === "pt") {
    const pid = Math.floor(Number(c.point_id) || 0);
    if (pid < 1) throw new ErreurClient("Choisissez un point relais bpost.");
    const x = await sendcloud(`https://servicepoints.sendcloud.sc/api/v2/service-points/${pid}`).catch(() => null);
    if (!x?.id || x.carrier !== "bpost" || x.is_active === false) throw new ErreurClient("Ce point relais n’est plus disponible : choisissez-en un autre.");
    pt = pointPublic(x);
  }
  // Entreprise : nom + n° de TVA ; la facture est établie au nom de l'entreprise.
  const pro = c.type === "entreprise";
  const societe = pro ? txt(c.societe, 120) : "", tva = pro ? tvaNette(c.tva) : "";
  if (pro) {
    if (!societe) throw new ErreurClient("Indiquez le nom de l’entreprise.");
    if (!tvaFormatOk(tva)) throw new ErreurClient("Indiquez un numéro de TVA valide (ex. : BE0123.456.789).");
    if (tva.startsWith("BE")) {
      if (!numeroBE(tva)) throw new ErreurClient("Ce numéro de TVA n’existe pas : vérifiez-le (ex. : BE0123.456.789).");
      // Entreprise inscrite sur Peppol : la facture qui lui sera envoyée est validée à blanc dès maintenant.
      let ctl: { valide?: boolean; inscrit?: boolean; ok?: boolean; erreur?: string } | null = null;
      try {
        ctl = await peppol({ action: "controle", tva, facture: {
          numero: "CONTROLE", date_emission: new Date().toISOString().slice(0, 10), statut: "payee", mode_paiement: "en_ligne",
          client_nom: `${txt(c.prenom, 60)} ${txt(c.nom, 60)}`.trim() || societe, client_societe: societe, client_tva: tva,
          client_adresse: `${txt(c.rue, 120)}, ${txt(c.cp, 4)} ${txt(c.ville, 60)}`, client_email: email,
          lignes: [{ description: "Contrôle", quantite: 1, prix_unitaire: 1, total: 1 }], total: 1, remise: 0,
        } });
      } catch (e) { console.error("contrôle Peppol", e instanceof Error ? e.message : e); }
      if (ctl && ctl.valide === false) throw new ErreurClient(ctl.erreur || "Numéro de TVA invalide.");
      if (ctl && ctl.inscrit && ctl.ok === false) {
        throw new ErreurClient("Votre entreprise reçoit ses factures via Peppol, mais ces informations ne permettent pas d’en établir une valable.\nVérifiez le nom de l’entreprise, l’adresse et le n° de TVA, ou appelez-moi au +32 474 05 66 59.");
      }
    }
  }
  const cmd = await rpc("boutique_creer_commande", { p: {
    lignes, livraison: txt(c.livraison, 4), cgv: c.cgv === true, consentement: c.consentement === true || pro,
    prenom: txt(c.prenom, 60), nom: txt(c.nom, 60), email, telephone: txt(c.telephone, 30),
    rue: txt(c.rue, 120), cp: txt(c.cp, 4), ville: txt(c.ville, 60),
    creer_compte: c.creer_compte === true && !u?.mdp, user_id: u?.confirme && u.mdp ? u.id : null,
    point_id: pt?.id ?? null, point_nom: pt?.nom ?? null, point_adresse: pt?.adresse ?? null,
    societe: societe || null, tva: tva || null,
  } });
  let p;
  try {
    p = await mollie("payments", {
      method: "POST",
      body: JSON.stringify({
        amount: { currency: "EUR", value: Number(cmd.total).toFixed(2) },
        description: `IT Soluce — commande ${cmd.numero}`,
        redirectUrl: `${SITE}/boutique.html#/merci/${cmd.id}/${cmd.jeton}`,
        webhookUrl: `${SUPABASE_URL}/functions/v1/boutique`,
        locale: "fr_BE",
        metadata: { commande: cmd.id, numero: cmd.numero },
      }),
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    await rest(`boutique_commandes?id=eq.${cmd.id}`, { method: "PATCH", body: JSON.stringify({ statut: "annulee", erreur: m.slice(0, 500), updated_at: new Date().toISOString() }) }).catch(() => {});
    throw e;
  }
  await rest(`boutique_commandes?id=eq.${cmd.id}`, { method: "PATCH", body: JSON.stringify({ mollie_payment_id: p.id, updated_at: new Date().toISOString() }) });
  // Espace client demandé au moment de la commande : créé maintenant, confirmé par e-mail.
  if (c.creer_compte === true && !u?.mdp && MDP_OK(String(c.mdp || ""))) {
    try { await inscrireCompte({ prenom: c.prenom, nom: c.nom, email, telephone: c.telephone, mdp: c.mdp, rue: c.rue, cp: c.cp, ville: c.ville }, true); }
    catch (e) { console.error("compte à la commande", e instanceof Error ? e.message : e); }
  }
  return { url: p._links?.checkout?.href, id: cmd.id, jeton: cmd.jeton };
}

// deno-lint-ignore no-explicit-any
function tableauLignes(lignes: any[], port: number, livraison: string, total: number): string {
  const td = "padding:8px 0;border-bottom:1px solid #e3e8ee;font-size:14px;vertical-align:top;";
  const l = lignes.map((x) => `<tr><td style="${td}"><b>${esc(x.nom)}${x.q > 1 ? " × " + x.q : ""}</b><br><span style="color:#5a6b7b;font-size:13px">${esc(x.detail || "")}</span></td>` +
    `<td style="${td}text-align:right;white-space:nowrap;">${x.type === "inclus" ? "inclus" : eur(Number(x.prix) * Number(x.q))}</td></tr>`).join("");
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;max-width:520px;margin:4px 0 14px;">${l}` +
    (livraison === "place" ? "" : `<tr><td style="${td}">${livraison === "main" ? "Livraison à domicile et transfert de données" : livraison === "pt" ? "Livraison en point relais bpost" : "Livraison via bpost"}</td><td style="${td}text-align:right;">${eur(port)}</td></tr>`) +
    `<tr><td style="padding:10px 0;font-size:15px;"><b>Total payé</b></td><td style="padding:10px 0;font-size:15px;text-align:right;"><b>${eur(total)}</b></td></tr></table>`;
}

// deno-lint-ignore no-explicit-any
async function mailConfirmation(cmd: any, fac: any, pieces: Piece[], espace = "", viaPeppolOk = false) {
  const main = cmd.livraison === "main";
  const adr = `${cmd.rue}, ${cmd.cp} ${cmd.ville}`;
  const aReco = (cmd.lignes || []).some((l: { tel?: boolean; etat?: string }) => l.tel && l.etat === "reco");
  const m = await modele(main ? "confirmation_main" : "confirmation", varsCmd(cmd, { facture: String(fac?.numero || "") }));
  const corps =
    par(`Bonjour ${esc(cmd.prenom)},`) +
    par(...m.lignes) +
    tableauLignes(cmd.lignes || [], cmd.port, cmd.livraison, cmd.total) +
    (viaPeppolOk ? par(`Votre facture ${esc(fac?.numero || "")} (payée) a été transmise à ${esc(cmd.societe || "votre entreprise")} via Peppol.`, "Vous la retrouvez aussi dans votre espace client.") : "") +
    (main
      ? par("Je vous contacte par téléphone sous 24 heures pour convenir du rendez-vous de livraison et de transfert de vos données.", `Adresse indiquée : ${esc(adr)}.`)
      : cmd.livraison === "pt"
      ? par("Point relais bpost choisi :", `<b>${esc(cmd.point_nom)}</b>`, esc(cmd.point_adresse || ""), "Vous recevrez le numéro de colis bpost par e-mail, puis un avis de bpost dès que le colis vous attend.")
      : par("Adresse de livraison :", `<b>${esc(adr)}</b>`, "Vous recevrez le numéro de colis bpost par e-mail.")) +
    bouton(lienSuivi(cmd), "Suivre ma commande") +
    petit("Ce lien de suivi est personnel et n’expire pas.") +
    (espace.includes("#i=") ? blocEspace(espace, "Retrouvez-y votre commande, votre facture et votre garantie, signalez un problème ou exercez votre droit de rétractation.") : "") +
    petit(
      ...(cmd.tva ? [] : ["Droit de rétractation : vous avez 14 jours après la réception pour changer d’avis, sans justification."]),
      aReco ? "Garantie légale : 1 an sur les smartphones reconditionnés, 2 ans sur les produits neufs." : "Garantie légale : 2 ans sur les produits neufs.",
    );
  await mail(cmd.email, m.objet, corps, pieces);
  await journalMail(cmd, "confirmation");
}

// deno-lint-ignore no-explicit-any
async function mailNotification(cmd: any, info: { facture?: string; envoiOk: boolean; paiement: string; methode?: string; erreur?: string; test?: boolean; peppol?: string }) {
  const td = "padding:7px 0;border-bottom:1px solid #e3e8ee;font-size:14px;vertical-align:top;";
  const ligne = (k: string, v: string) => v ? `<tr><td style="${td}color:#5a6b7b;width:150px;">${esc(k)}</td><td style="${td}">${v}</td></tr>` : "";
  const nom = `${cmd.prenom || ""} ${cmd.nom || ""}`.trim();
  const tel = String(cmd.telephone || "");
  const fournisseur = (cmd.lignes || []).filter((l: { type: string }) => l.type === "produit").map((l: { nom: string; detail: string; q: number; utopya_sku?: string; foneday_id?: number }) =>
    `<li>${esc(l.nom)} ${esc(l.detail || "")} × ${l.q} : ${l.utopya_sku ? `Utopya SKU <b>${esc(l.utopya_sku)}</b>` : l.foneday_id ? `Foneday n° <b>${esc(l.foneday_id)}</b>` : "stock propre"}</li>`).join("");
  const prot = (cmd.lignes || []).filter((l: { type: string }) => l.type === "protection").map((l: { detail: string; q: number }) => `${esc(l.detail)} × ${l.q}`).join(", ");
  const corps =
    par(info.test ? "<b>Paiement de test</b> : rien n'a été enregistré." : info.erreur ? "<b>Commande payée, mais son enregistrement a échoué.</b>" : "Bonne nouvelle : une commande vient d'être payée sur la boutique.") +
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;max-width:520px;margin:4px 0 14px;">` +
    ligne("Commande", `<b>${esc(cmd.numero)}</b>`) +
    ligne("Client", `<b>${esc(nom)}</b>`) +
    ligne("Entreprise", cmd.societe ? `<b>${esc(cmd.societe)}</b> · TVA ${esc(cmd.tva || "")}` : "") +
    ligne("E-mail", `<a href="mailto:${esc(cmd.email)}" style="color:#0052CC;text-decoration:none;">${esc(cmd.email)}</a>`) +
    ligne("Téléphone", tel ? `<a href="tel:${esc(tel.replace(/[^0-9+]/g, ""))}" style="color:#0052CC;text-decoration:none;">${esc(tel)}</a>` : "") +
    ligne("Mode", cmd.livraison === "main" ? "<b>Livraison à domicile + transfert</b> : appeler le client sous 24 h" : cmd.livraison === "pt" ? `Point relais bpost : <b>${esc(cmd.point_nom)}</b>, ${esc(cmd.point_adresse || "")}` : "Livraison via bpost à domicile") +
    ligne("Adresse", esc(`${cmd.rue}, ${cmd.cp} ${cmd.ville}`)) +
    ligne("Montant payé", `<b>${eur(cmd.total)}</b> · ${esc(NOM_METHODE[info.methode || ""] || info.methode || "")} · ${esc(info.paiement)}`) +
    ligne("Facture", esc(info.facture || "")) +
    ligne("Peppol", esc(info.peppol || "")) +
    ligne("Protection à poser", prot) +
    ligne("Erreur", esc(info.erreur || "")) +
    `</table>` +
    tableauLignes(cmd.lignes || [], cmd.port, cmd.livraison, cmd.total) +
    (fournisseur ? par("<b>À commander chez le fournisseur :</b>") + `<ul style="margin:0 0 12px;padding-left:20px">${fournisseur}</ul>` : "") +
    (info.test || info.erreur ? "" : info.envoiOk
      ? par("La facture a été archivée et envoyée au client, avec les conditions générales de vente.")
      : par(`<span style="color:#9a5b00"><b>Attention :</b> l'envoi de la confirmation au client a échoué.</span>`, "Envoie la facture depuis l'ERP (Factures)."));
  await mail(EXPEDITEUR, `${info.test ? "[TEST] " : ""}${info.erreur ? "[À VÉRIFIER] " : ""}Commande boutique ${cmd.numero} — ${nom} — ${eur(cmd.total)}`, corps);
}

/** Traitement d'un paiement (webhook Mollie, ou relecture depuis la page « merci »). */
async function traiterPaiement(paymentId: string) {
  if (!/^tr_[A-Za-z0-9]+$/.test(paymentId)) return;
  const p = await mollie(`payments/${paymentId}`);
  const cmdId = p.metadata?.commande;
  if (!cmdId || !/^[0-9a-f-]{36}$/.test(String(cmdId))) return;
  if (["failed", "canceled", "expired"].includes(p.status)) {
    await rest(`boutique_commandes?id=eq.${cmdId}&statut=eq.cree&mollie_payment_id=eq.${paymentId}`, { method: "PATCH", body: JSON.stringify({ statut: "echouee", updated_at: new Date().toISOString() }) });
    return;
  }
  if (p.status !== "paid") return;
  if (p.mode === "test") {
    // Clé de test : aucune facture, aucun numéro consommé. La commande est annulée.
    const cmdT = (await rest(`boutique_commandes?id=eq.${cmdId}&select=*`))[0];
    if (!cmdT || cmdT.statut !== "cree") return;
    await rest(`boutique_commandes?id=eq.${cmdId}`, { method: "PATCH", body: JSON.stringify({ statut: "annulee", notes: "Paiement de test Mollie", updated_at: new Date().toISOString() }) });
    await mailNotification(cmdT, { envoiOk: true, paiement: p.id, methode: p.method, test: true }).catch((e) => console.error("mail test", e));
    return;
  }
  let r;
  try {
    r = await rpc("boutique_finaliser", { p_commande: cmdId, p_payment: p.id, p_montant: Number(p.amount?.value), p_methode: p.method || null });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    const cmdE = (await rest(`boutique_commandes?id=eq.${cmdId}&select=*`))[0];
    await rest(`boutique_commandes?id=eq.${cmdId}`, { method: "PATCH", body: JSON.stringify({ erreur: m.slice(0, 500) }) }).catch(() => {});
    if (cmdE && !cmdE.erreur) await mailNotification(cmdE, { envoiOk: false, paiement: p.id, methode: p.method, erreur: m }).catch(() => {});
    throw e;
  }
  if (r.deja) return;
  const cmd = (await rest(`boutique_commandes?id=eq.${cmdId}&select=*`))[0];
  const fac = (await rest(`factures?id=eq.${r.facture_id}&select=*`))[0];
  let envoiOk = false, infoPeppol = "";
  try {
    const reco = (cmd.lignes || []).some((l: { tel?: boolean; etat?: string }) => l.tel && l.etat === "reco");
    const octets = await factureErpPdf({ ...fac, notes: "" }, await entreprise(), await logo(),
      { methode: NOM_METHODE[p.method] || p.method || "", reconditionne: reco, commande: cmd.numero });
    try { await archiver(fac, octets); } catch (e) { console.error("archive", e); }
    // Entreprise belge inscrite sur Peppol : la facture lui est transmise via Peppol, le PDF n'est pas joint.
    const pp = await viaPeppol(fac);
    infoPeppol = pp.info;
    const pieces: Piece[] = pp.ok ? [] : [{ nom: `Facture_${fac.numero}.pdf`, octets }];
    const cgv = await cgvJointe();
    if (cgv) pieces.push(cgv);
    let espace = "";
    try {
      const compte = await utilisateurParEmail(cmd.email);
      espace = compte?.mdp ? `${SITE}/espace.html#/compte/commandes/${cmd.numero}` : await invitation(cmd.email, "commande", cmd.client_id || null);
    } catch (e) { console.error("invitation", e instanceof Error ? e.message : e); }
    await mailConfirmation(cmd, fac, pieces, espace, pp.ok);
    await rest(`factures?id=eq.${fac.id}`, { method: "PATCH", body: JSON.stringify({ email_envoye: true, date_envoi: new Date().toISOString() }) }).catch(() => {});
    envoiOk = true;
  } catch (e) { console.error("confirmation", e instanceof Error ? e.message : e); }
  await mailNotification(cmd, { facture: r.facture, envoiOk, paiement: p.id, methode: p.method, peppol: infoPeppol }).catch((e) => console.error("notification", e));
}

const STATUT_PUBLIC = new Set(["cree", "echouee", "payee", "preparee", "expediee", "rdv", "livree", "retract", "remboursee", "annulee"]);
async function statut(c: Record<string, unknown>) {
  const id = txt(c.id, 40), k = txt(c.k, 80);
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{64}$/.test(k)) throw new ErreurClient("Commande introuvable.", 404);
  let cmd = (await rest(`boutique_commandes?id=eq.${id}&jeton=eq.${k}&select=*`))[0];
  if (!cmd) throw new ErreurClient("Commande introuvable.", 404);
  if (cmd.statut === "cree" && cmd.mollie_payment_id) {
    // Le webhook peut arriver après le retour du client : on relit le paiement chez Mollie.
    try { await traiterPaiement(cmd.mollie_payment_id); } catch (e) { console.error("statut", e instanceof Error ? e.message : e); }
    cmd = (await rest(`boutique_commandes?id=eq.${id}&select=*`))[0];
  }
  const compte = await utilisateurParEmail(cmd.email).catch(() => null);
  return {
    numero: cmd.numero, statut: STATUT_PUBLIC.has(cmd.statut) ? cmd.statut : "cree", date: cmd.created_at,
    livraison: cmd.livraison, port: cmd.port, total: cmd.total, sous_total: cmd.sous_total,
    methode: NOM_METHODE[cmd.methode] || cmd.methode || null, suivi: cmd.suivi, prenom: cmd.prenom,
    paye_le: cmd.paye_le, preparee_le: cmd.preparee_le, expediee_le: cmd.expediee_le, livree_le: cmd.livree_le,
    rdv_le: cmd.rdv_le, retract_le: cmd.retract_le, rembourse_le: cmd.rembourse_le, facture: !!cmd.facture_id,
    adresse: `${cmd.rue}, ${cmd.cp} ${cmd.ville}`, point_nom: cmd.point_nom || null, point_adresse: cmd.point_adresse || null, suivi_url: cmd.suivi_url || null,
    email: cmd.email, compte: !!compte,
    lignes: (cmd.lignes || []).map((l: Record<string, unknown>) => ({ nom: l.nom, detail: l.detail, prix: l.prix, q: l.q, type: l.type, image: l.image || null, tel: !!l.tel })),
  };
}

// ═══ Facture PDF (lien de suivi ou espace client) ═════════
// deno-lint-ignore no-explicit-any
async function pdfFacture(fac: any, cmd: any | null): Promise<Uint8Array> {
  if (fac.pdf_chemin) {
    const dl = await fetch(`${SUPABASE_URL}/storage/v1/object/factures-archives/${fac.pdf_chemin}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    if (dl.ok) return new Uint8Array(await dl.arrayBuffer());
  }
  const reco = (cmd?.lignes || []).some((l: { tel?: boolean; etat?: string }) => l.tel && l.etat === "reco");
  return await factureErpPdf({ ...fac, notes: "" }, await entreprise(), await logo(),
    { methode: cmd ? (NOM_METHODE[cmd.methode] || cmd.methode || "") : "", reconditionne: reco, commande: cmd?.numero || "" });
}
async function facturePdf(req: Request, c: Record<string, unknown>) {
  // deno-lint-ignore no-explicit-any
  let fac: any = null, cmd: any = null;
  if (c.k) {
    const id = txt(c.id, 40), k = txt(c.k, 80);
    if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{64}$/.test(k)) throw new ErreurClient("Facture introuvable.", 404);
    cmd = (await rest(`boutique_commandes?id=eq.${id}&jeton=eq.${k}&select=*`))[0];
    if (!cmd?.facture_id) throw new ErreurClient("La facture n’est pas encore disponible.", 404);
    fac = (await rest(`factures?id=eq.${cmd.facture_id}&supprime_le=is.null&select=*`))[0];
  } else {
    const u = await utilisateur(req);
    if (!u || !u.confirme) throw new ErreurClient("Connectez-vous à votre espace client.", 401);
    const lien = (await rest(`clients_comptes?user_id=eq.${u.id}&select=client_id`))[0];
    const fid = Math.floor(Number(c.facture) || 0);
    if (!lien || fid < 1) throw new ErreurClient("Facture introuvable.", 404);
    fac = (await rest(`factures?id=eq.${fid}&client_id=eq.${lien.client_id}&supprime_le=is.null&select=*`))[0];
    if (fac) cmd = (await rest(`boutique_commandes?facture_id=eq.${fac.id}&select=*`))[0] || null;
  }
  if (!fac) throw new ErreurClient("Facture introuvable.", 404);
  const octets = await pdfFacture(fac, cmd);
  return { nom: `${fac.type === "note_credit" ? "Note_de_credit" : "Facture"}_${fac.numero}.pdf`, pdf: base64(octets) };
}

// ═══ Note de crédit automatique (annulation, remboursement) ═══
// Même règle que l'ERP (Factures) : la base attribue le numéro de la série des notes de crédit.
// deno-lint-ignore no-explicit-any
async function noteCredit(cmd: any, montant: number, motif: string): Promise<{ octets: Uint8Array; numero: string } | null> {
  if (!cmd.facture_id) return null;
  const f = (await rest(`factures?id=eq.${cmd.facture_id}&select=*`))[0];
  if (!f || !f.emise_le) return null;
  const complet = Math.abs(montant - Number(f.total)) < 0.005 && !(Number(f.remise) > 0);
  const lignes = complet
    ? (f.lignes || []).map((l: Record<string, unknown>) => ({ description: l.description, quantite: l.quantite, prix_unitaire: -(Number(l.prix_unitaire) || 0), total: -(Number(l.total) || 0), stock_id: "" }))
    : [{ description: `Remboursement — facture ${f.numero}`, quantite: 1, prix_unitaire: -montant, total: -montant, stock_id: "" }];
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
  const nc = (await rest("factures", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({
    type_document: "note_credit", facture_origine_id: f.id, statut: "remboursee", client_id: f.client_id, client_nom: f.client_nom,
    client_email: f.client_email, client_telephone: f.client_telephone, client_adresse: f.client_adresse,
    client_societe: f.client_societe, client_tva: f.client_tva, date_emission: auj, date_paiement: auj, mode_paiement: f.mode_paiement || "en_ligne",
    lignes, total: -montant, remise: 0, acompte: 0, acompte_type: "euro", motif_credit: motif, stock_decremente: true, updated_at: new Date().toISOString(),
  }) }))[0];
  const octets = await factureErpPdf({ ...nc, notes: `Facture d'origine ${f.numero} · motif : ${motif.toLowerCase()}` }, await entreprise(), await logo(),
    { methode: NOM_METHODE[cmd.methode] || cmd.methode || "", commande: cmd.numero });
  try { await archiver(nc, octets); } catch (e) { console.error("archive NC", e); }
  await rest(`factures?id=eq.${nc.id}`, { method: "PATCH", body: JSON.stringify({ email_envoye: true, date_envoi: new Date().toISOString() }) }).catch(() => {});
  return { octets, numero: nc.numero };
}

// ═══ Étiquette bpost via Sendcloud (ERP) et suivi automatique (webhook) ═══
// deno-lint-ignore no-explicit-any
async function etiquette(cmd: any): Promise<{ maj: Record<string, unknown>; pdf: string }> {
  if (!["dom", "pt"].includes(cmd.livraison)) throw new ErreurClient("Pas d’étiquette pour ce mode de livraison.");
  if (cmd.sendcloud_colis) throw new ErreurClient("L’étiquette de cette commande existe déjà.");
  const m = String(cmd.rue || "").trim().match(/^(.*?)[\s,]+(\d+\s*[A-Za-z]?(?:\s*(?:bte|boîte|bus|b)\.?\s*\w+)?)$/i);
  const valeur = Math.max(0, Number(cmd.total) - Number(cmd.port || 0));
  const parcel: Record<string, unknown> = {
    name: `${cmd.prenom} ${cmd.nom}`.trim(), address: m ? m[1] : cmd.rue, house_number: m ? m[2] : "",
    city: cmd.ville, postal_code: cmd.cp, country: "BE", telephone: cmd.telephone, email: cmd.email,
    order_number: cmd.numero, weight: "1.000", request_label: true,
    shipment: { id: cmd.livraison === "pt" ? SC_POINT : SC_DOMICILE },
    total_order_value: valeur.toFixed(2), total_order_value_currency: "EUR",
  };
  if (cmd.livraison === "pt") parcel.to_service_point = Number(cmd.point_id);
  const j = await sendcloud("parcels", { method: "POST", body: JSON.stringify({ parcel }) });
  const p = j.parcel;
  if (!p?.id) throw new Error("Sendcloud : colis non créé");
  const url = p.label?.label_printer || p.label?.normal_printer?.[0];
  let pdf = "";
  if (url) {
    const r = await fetch(url, { headers: { Authorization: scAuth() } });
    if (r.ok) pdf = base64(new Uint8Array(await r.arrayBuffer()));
  }
  return { pdf, maj: { sendcloud_colis: p.id, suivi: String(p.tracking_number || "").toUpperCase() || null, suivi_url: p.tracking_url || null, etiquette_le: new Date().toISOString() } };
}
/** Étiquette déjà créée : on la retélécharge (réimpression). */
async function etiquetteRelire(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !(await rest(`profils?id=eq.${u.id}&select=id`)).length) throw new ErreurClient("Non autorisé", 403);
  const cmd = (await rest(`boutique_commandes?id=eq.${txt(c.id, 40)}&select=sendcloud_colis`))[0];
  if (!cmd?.sendcloud_colis) throw new ErreurClient("Aucune étiquette pour cette commande.", 404);
  const r = await fetch(`https://panel.sendcloud.sc/api/v2/labels/label_printer/${cmd.sendcloud_colis}`, { headers: { Authorization: scAuth() } });
  if (!r.ok) throw new Error(`Sendcloud étiquette ${r.status}`);
  return { pdf: base64(new Uint8Array(await r.arrayBuffer())) };
}
/** Webhook Sendcloud (signé HMAC-SHA256 avec la clé secrète) : colis livré ou retiré au point relais. */
const SC_LIVRE = new Set([11, 93]);
async function webhookSendcloud(corps: string, signature: string) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode((Deno.env.get("SENDCLOUD_SECRET_KEY") || "") + "Wh!"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const h = [...new Uint8Array(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(corps)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!egaliteConstante(h, signature.trim().toLowerCase())) throw new ErreurClient("Signature invalide", 401);
  const j = JSON.parse(corps);
  if (j.action !== "parcel_status_changed") return;
  const p = j.parcel || {};
  const cmd = (await rest(`boutique_commandes?sendcloud_colis=eq.${Number(p.id) || 0}&select=*`))[0];
  if (!cmd) return;
  const maint = new Date().toISOString();
  const maj: Record<string, unknown> = { updated_at: maint };
  if (p.tracking_number && !cmd.suivi) maj.suivi = String(p.tracking_number).toUpperCase();
  if (p.tracking_url && !cmd.suivi_url) maj.suivi_url = p.tracking_url;
  const livre = SC_LIVRE.has(Number(p.status?.id)) && cmd.statut === "expediee";
  if (livre) { maj.statut = "livree"; maj.livree_le = maint; }
  const r = await rest(`boutique_commandes?id=eq.${cmd.id}&statut=eq.${cmd.statut}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(maj) });
  if (livre && r.length) { try { await mailEtape({ ...r[0], mails: cmd.mails }, "livree"); } catch (e) { console.error("mail livrée", e instanceof Error ? e.message : e); } }
}

// ═══ Étapes de la commande, depuis l'ERP (page Boutique) ═══
const ETAPES: Record<string, { de: string[]; vers: string; mail: string | null; champ?: string }> = {
  preparee: { de: ["payee"], vers: "preparee", mail: "preparee", champ: "preparee_le" },
  expediee: { de: ["payee", "preparee"], vers: "expediee", mail: "expediee", champ: "expediee_le" },
  etiquette: { de: ["payee", "preparee"], vers: "expediee", mail: "expediee", champ: "expediee_le" },
  livree: { de: ["expediee"], vers: "livree", mail: "livree", champ: "livree_le" },
  rdv: { de: ["payee", "preparee", "rdv"], vers: "rdv", mail: "rdv" },
  remise: { de: ["rdv", "preparee", "payee"], vers: "livree", mail: "remise", champ: "livree_le" },
  rembourse: { de: ["retract"], vers: "remboursee", mail: "remboursement", champ: "rembourse_le" },
  appro: { de: [], vers: "", mail: null },
  note: { de: [], vers: "", mail: null },
  renvoyer: { de: [], vers: "", mail: null },
};
async function etape(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !(await rest(`profils?id=eq.${u.id}&select=id`)).length) throw new ErreurClient("Non autorisé", 403);
  const id = txt(c.id, 40), quoi = txt(c.etape, 12), e = ETAPES[quoi];
  if (!/^[0-9a-f-]{36}$/.test(id) || !e) throw new ErreurClient("Requête invalide.");
  const cmd = (await rest(`boutique_commandes?id=eq.${id}&select=*`))[0];
  if (!cmd) throw new ErreurClient("Commande introuvable.", 404);
  const maint = new Date().toISOString();
  // deno-lint-ignore no-explicit-any
  const maj: Record<string, any> = { updated_at: maint };
  let ncEtape: { octets: Uint8Array; numero: string } | null = null;
  let etiquettePdf = "";
  if (quoi === "appro") {
    const a = (c.appro && typeof c.appro === "object") ? c.appro as Record<string, unknown> : {};
    const propre: Record<string, string> = {};
    for (const [k, v] of Object.entries(a).slice(0, 40)) if (/^\d{1,2}$/.test(k) && ["commander", "commande", "recu"].includes(String(v))) propre[k] = String(v);
    maj.appro = propre;
  } else if (quoi === "note") {
    maj.note_interne = txt(c.note, 2000);
  } else if (quoi === "renvoyer") {
    const cle = txt(c.mail, 20);
    if (!["preparee", "expediee", "livree", "rdv", "remise"].includes(cle)) throw new ErreurClient("Mail inconnu.");
    await mailEtape(cmd, cle);
    return { ok: true, mails: cmd.mails };
  } else {
    if (!e.de.includes(cmd.statut)) throw new ErreurClient(`Impossible depuis le statut « ${cmd.statut} ».`);
    // Je ne livre moi-même que les commandes avec livraison à domicile et transfert de données.
    if (quoi === "remise" && cmd.livraison !== "main") throw new ErreurClient("Cette commande part par bpost : pas de livraison par mes soins.");
    if (quoi === "expediee") {
      const colis = txt(c.colis, 40).toUpperCase().replace(/\s+/g, "");
      if (!/^[A-Z0-9]{8,40}$/.test(colis)) throw new ErreurClient("Numéro de colis invalide.");
      maj.suivi = colis; cmd.suivi = colis;
      if (!cmd.preparee_le) maj.preparee_le = maint;
    }
    if (quoi === "etiquette") {
      const et = await etiquette(cmd);
      Object.assign(maj, et.maj); Object.assign(cmd, et.maj);
      if (!cmd.preparee_le) maj.preparee_le = maint;
      etiquettePdf = et.pdf;
    }
    if (quoi === "rdv") {
      const d = new Date(txt(c.rdv, 30));
      if (isNaN(d.getTime())) throw new ErreurClient("Date du rendez-vous invalide.");
      maj.rdv_le = d.toISOString(); cmd.rdv_le = maj.rdv_le;
    }
    if (quoi === "rembourse") {
      if (c.colis_recu !== true) throw new ErreurClient("Confirme d’abord la réception du colis retour.");
      if (!cmd.mollie_payment_id) throw new ErreurClient("Paiement Mollie introuvable pour cette commande.");
      const montant = Math.round(Number(c.montant ?? cmd.total) * 100) / 100;
      if (!(montant > 0) || montant > Number(cmd.total)) throw new ErreurClient("Montant de remboursement invalide.");
      await mollie(`payments/${cmd.mollie_payment_id}/refunds`, { method: "POST",
        body: JSON.stringify({ amount: { currency: "EUR", value: montant.toFixed(2) }, description: `Remboursement commande ${cmd.numero}` }) });
      cmd.total = montant;
      try { ncEtape = await noteCredit(cmd, montant, "Rétractation du client"); } catch (x) { console.error("note de crédit", x instanceof Error ? x.message : x); }
    }
    maj.statut = e.vers;
    if (e.champ) maj[e.champ] = maint;
  }
  const r = await rest(`boutique_commandes?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(maj) });
  const apres = { ...r[0], total: cmd.total, mails: cmd.mails };
  let mailOk = true;
  if (e.mail) { try { await mailEtape(apres, e.mail, ncEtape ? [{ nom: `Note_de_credit_${ncEtape.numero}.pdf`, octets: ncEtape.octets }] : []); } catch (x) { mailOk = false; console.error("mail étape", x instanceof Error ? x.message : x); } }
  return { ok: true, mailOk, note_credit: ncEtape?.numero || null, etiquette: etiquettePdf || null, commande: { ...r[0], mails: apres.mails } };
}

// ═══ Vente sur place, depuis l'ERP (page Boutique) ═══════
const NOM_MODE: Record<string, string> = { especes: "espèces", carte: "carte", virement: "virement / QR", mixte: "carte et espèces" };
async function vente(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !(await rest(`profils?id=eq.${u.id}&select=id`)).length) throw new ErreurClient("Non autorisé", 403);
  const lignes = Array.isArray(c.lignes) ? c.lignes.slice(0, 30).map((l: Record<string, unknown>) => ({
    id: txt(l?.id, 60), nom: txt(l?.nom, 120), detail: txt(l?.detail, 120), q: Math.floor(Number(l?.q) || 0),
    prix: l?.prix === "" || l?.prix == null ? null : Math.round(Number(l.prix) * 100) / 100,
  })) : [];
  const r = await rpc("boutique_vente_place", { p: {
    client_id: Number(c.client_id) || null, prenom: txt(c.prenom, 60), nom: txt(c.nom, 60), email: txt(c.email, 160).toLowerCase(),
    telephone: txt(c.telephone, 30), adresse: txt(c.adresse, 200), mode: txt(c.mode, 12), note: txt(c.note, 2000), lignes,
    societe: txt(c.societe, 120) || null, tva: tvaNette(c.tva) || null,
  } });
  const cmd = (await rest(`boutique_commandes?id=eq.${r.id}&select=*`))[0];
  const fac = (await rest(`factures?id=eq.${r.facture_id}&select=*`))[0];
  let mailOk = false, peppolInfo = "";
  try {
    const reco = (cmd.lignes || []).some((l: { tel?: boolean; etat?: string }) => l.tel && l.etat === "reco");
    const octets = await factureErpPdf({ ...fac, notes: "" }, await entreprise(), await logo(),
      { methode: NOM_MODE[cmd.methode] || "", reconditionne: reco, commande: cmd.numero, place: true });
    try { await archiver(fac, octets); } catch (e) { console.error("archive", e); }
    // Entreprise belge inscrite sur Peppol : facture transmise via Peppol, PDF non joint.
    const pp = await viaPeppol(fac);
    peppolInfo = pp.info;
    const pieces: Piece[] = pp.ok ? [] : [{ nom: `Facture_${fac.numero}.pdf`, octets }];
    const cgv = await cgvJointe();
    if (cgv) pieces.push(cgv);
    // Accès à l'espace client : lien direct si le mot de passe est déjà choisi, sinon invitation de 30 jours.
    const compte = await utilisateurParEmail(cmd.email).catch(() => null);
    const espace = compte?.mdp ? `${SITE}/espace.html#/compte/commandes/${cmd.numero}` : await invitation(cmd.email, "vente", cmd.client_id || null);
    const m = await modele("vente", varsCmd(cmd, { facture: String(fac.numero || "") }));
    await mail(cmd.email, m.objet,
      par(`Bonjour ${esc(cmd.prenom)},`) + par(...m.lignes) +
      tableauLignes(cmd.lignes || [], 0, "place", cmd.total) +
      (pp.ok ? par(`Votre facture ${esc(fac.numero || "")} (payée) a été transmise à ${esc(cmd.societe || "votre entreprise")} via Peppol.`) : "") +
      (espace.includes("#i=")
        ? blocEspace(espace, "Retrouvez-y votre achat, votre facture et votre garantie, et contactez-moi en cas de problème.")
        : par("Votre achat et votre facture sont aussi dans votre espace client :") + bouton(espace, "Ouvrir mon espace client")) +
      petit(reco ? "Garantie légale : 1 an sur les smartphones reconditionnés, 2 ans sur les produits neufs." : "Garantie légale : 2 ans sur les produits neufs."),
      pieces);
    await journalMail(cmd, "vente");
    await rest(`factures?id=eq.${fac.id}`, { method: "PATCH", body: JSON.stringify({ email_envoye: true, date_envoi: new Date().toISOString() }) }).catch(() => {});
    mailOk = true;
  } catch (e) { console.error("vente mail", e instanceof Error ? e.message : e); }
  return { ok: true, numero: cmd.numero, id: cmd.id, facture: fac.numero, facture_id: fac.id, total: cmd.total, mailOk, peppol: peppolInfo };
}

// ═══ Rétractation ═════════════════════════════════════════
async function retractation(req: Request, c: Record<string, unknown>) {
  const nom = txt(c.nom, 120), email = txt(c.email, 160).toLowerCase(), numero = txt(c.numero, 12).toUpperCase();
  const tout = c.tout !== false, articles = txt(c.articles, 800);
  if (!nom) throw new ErreurClient("Indiquez votre nom et prénom.");
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail invalide.");
  if (!/^BTQ-\d{4,}$/.test(numero)) throw new ErreurClient("Indiquez le numéro de commande reçu par e-mail (BTQ-…).");
  if (!tout && !articles) throw new ErreurClient("Précisez les articles concernés.");
  if (!(await quota(email, "boutique-retractation", 5))) throw new ErreurClient("Trop de demandes. Écrivez-moi à contact@itsoluce.be.", 429);
  const u = await utilisateur(req);
  if (!u || !u.confirme) throw new ErreurClient("Connectez-vous à votre espace client pour exercer votre droit de rétractation.", 401);
  const maintenant = new Date();
  const details = { nom, email, tout, articles: tout ? null : articles, le: maintenant.toISOString(), compte: u?.email || null };
  const cmd = (await rest(`boutique_commandes?numero=eq.${encodeURIComponent(numero)}&select=*`))[0];
  const correspond = cmd && [email, u?.email].includes(String(cmd.email).toLowerCase());
  const valide = correspond && ["payee", "preparee", "expediee", "rdv", "livree"].includes(cmd.statut);
  if (valide) {
    cmd.mails = [...(Array.isArray(cmd.mails) ? cmd.mails : []), ["retractation", maintenant.toISOString()]];
    await rest(`boutique_commandes?id=eq.${cmd.id}`, { method: "PATCH", body: JSON.stringify({ statut: "retract", retract_le: maintenant.toISOString(), retract_details: details, mails: cmd.mails, updated_at: maintenant.toISOString() }) });
  } else if (correspond && cmd.statut === "retract") {
    // Déjà enregistrée : on renvoie simplement l'accusé de réception.
  }
  const h = quand(maintenant);
  // Accusé de réception (support durable), envoyé dans tous les cas.
  const mr = await modele("retractation", cmd ? varsCmd(cmd) : { numero, prenom: nom });
  await mail(email, mr.objet,
    par(`Bonjour ${esc(nom)},`) +
    par(...mr.lignes) +
    par(`Reçue le ${esc(h)}.`, tout ? "Elle porte sur toute la commande." : `Elle porte sur : ${esc(articles)}.`) +
    par("<b>Et maintenant ?</b>",
      "1. Renvoyez le produit dans les 14 jours, à IT Soluce, Chaussée d’Hondzocht 164, 1480 Tubize.",
      "Les frais de renvoi sont à votre charge.",
      "2. Pour un smartphone : réinitialisez-le et retirez votre compte iCloud, Google ou Samsung.",
      "3. Vous êtes remboursé au plus tard 14 jours après votre rétractation, dès que le produit est reçu ou que vous prouvez son envoi.",
      "Le remboursement est fait avec le moyen de paiement utilisé pour la commande.") +
    petit("La protection d’écran posée et le transfert de données, s’ils ont été réalisés à votre demande, ne sont pas remboursables."));
  await mail(EXPEDITEUR, `${valide ? "" : "[À VÉRIFIER] "}Rétractation ${numero} — ${nom}`,
    par(`Rétractation reçue le ${esc(h)} via le bouton du site.`) +
    par(`Commande : <b>${esc(numero)}</b>${cmd ? ` (${eur(cmd.total)}, statut avant : ${esc(cmd.statut)})` : ""}`,
      `Nom : ${esc(nom)}`, `E-mail : ${esc(email)}`, tout ? "Porte sur : toute la commande" : `Porte sur : ${esc(articles)}`) +
    (valide ? par("La commande est passée au statut « rétractation demandée ». L'accusé de réception est parti.")
      : par(`<span style="color:#9a5b00"><b>Commande non reconnue</b> (numéro, e-mail ou statut ne correspondent pas) : vérifie et réponds au client. L'accusé de réception lui a quand même été envoyé.</span>`)));
  return { ok: true, quand: h, numero };
}

// ═══ Annulation par le client (espace client), tant que le colis n'est pas parti ═══
// Remboursement intégral automatique via Mollie ; la commande passe « annulée » (le stock se libère tout seul).
const ANNULABLE = ["payee", "preparee", "rdv"];
async function annulation(req: Request, c: Record<string, unknown>) {
  const u = await utilisateur(req);
  if (!u || !u.confirme) throw new ErreurClient("Connectez-vous à votre espace client pour annuler une commande.", 401);
  const numero = txt(c.numero, 12).toUpperCase();
  if (!/^BTQ-\d{4,}$/.test(numero)) throw new ErreurClient("Numéro de commande invalide.");
  const cmd = (await rest(`boutique_commandes?numero=eq.${encodeURIComponent(numero)}&select=*`))[0];
  if (!cmd || String(cmd.email).toLowerCase() !== u.email) throw new ErreurClient("Commande introuvable.", 404);
  if (cmd.livraison === "place") throw new ErreurClient("Un achat fait sur place ne s’annule pas en ligne : contactez-moi.");
  if (!ANNULABLE.includes(cmd.statut)) throw new ErreurClient(cmd.statut === "annulee" ? "Cette commande est déjà annulée." : "Le colis est déjà parti : utilisez le droit de rétractation.");
  if (!cmd.mollie_payment_id) throw new ErreurClient("Paiement introuvable : contactez-moi à contact@itsoluce.be.");
  const montant = Math.round(Number(cmd.total) * 100) / 100;
  // Verrou : on passe d'abord la commande en « annulée » seulement si son statut n'a pas bougé (double clic, expédition en même temps).
  const maint = new Date().toISOString();
  const r = await rest(`boutique_commandes?id=eq.${cmd.id}&statut=eq.${cmd.statut}`, { method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ statut: "annulee", rembourse_le: maint, updated_at: maint }) });
  if (!r.length) throw new ErreurClient("La commande vient de changer de statut : rechargez la page.", 409);
  try {
    await mollie(`payments/${cmd.mollie_payment_id}/refunds`, { method: "POST",
      body: JSON.stringify({ amount: { currency: "EUR", value: montant.toFixed(2) }, description: `Annulation commande ${cmd.numero}` }) });
  } catch (e) {
    // Remboursement refusé : on remet la commande dans son état et on prévient.
    await rest(`boutique_commandes?id=eq.${cmd.id}`, { method: "PATCH", body: JSON.stringify({ statut: cmd.statut, rembourse_le: null, erreur: "Annulation client : remboursement Mollie refusé", updated_at: new Date().toISOString() }) }).catch(() => {});
    console.error("annulation mollie", e instanceof Error ? e.message : e);
    throw new ErreurClient("Le remboursement n’a pas pu être lancé. Votre commande n’est pas annulée : contactez-moi à contact@itsoluce.be.", 502);
  }
  const apres = { ...r[0], mails: cmd.mails };
  let nc: { octets: Uint8Array; numero: string } | null = null;
  try { nc = await noteCredit(cmd, montant, "Annulation de la commande par le client"); } catch (e) { console.error("note de crédit", e instanceof Error ? e.message : e); }
  try { await mailEtape(apres, "annulation", nc ? [{ nom: `Note_de_credit_${nc.numero}.pdf`, octets: nc.octets }] : []); } catch (e) { console.error("mail annulation", e instanceof Error ? e.message : e); }
  await mail(EXPEDITEUR, `Commande ${cmd.numero} annulée par le client — ${cmd.prenom} ${cmd.nom}`,
    par(`Le client a annulé la commande <b>${esc(cmd.numero)}</b> depuis son espace client (statut avant : ${esc(cmd.statut)}).`,
      `Remboursement Mollie de ${esc(eur(montant))} lancé automatiquement.`) +
    petit("Si des articles avaient déjà été commandés chez le fournisseur, ils restent en stock chez toi.", nc ? `Note de crédit ${nc.numero} émise, archivée et envoyée automatiquement.` : "La note de crédit n’a pas pu être émise : établis-la dans Factures.")).catch(() => {});
  return { ok: true, numero: cmd.numero, montant };
}

// ═══ Comptes de l'espace client ═══════════════════════════
/** Compte créé automatiquement (facture, pack) et jamais activé : aucun mot de passe, jamais connecté.
 *  On le retire pour que le client puisse s'inscrire normalement ; ses factures et packs restent liés
 *  à sa fiche client et sont rattachés à son nouveau compte dès sa connexion (même e-mail confirmé). */
async function libererCompteInactive(email: string) {
  const u = await utilisateurParEmail(email);
  if (!u || u.mdp) return;
  if ((await rest(`profils?id=eq.${u.id}&select=id`)).length) return;   // compte de gestion : jamais touché
  const d = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { method: "DELETE", headers: svc });
  if (!d.ok && d.status !== 404) throw new Error(`Compte inactif : ${d.status}`);
}
async function inscrireCompte(c: Record<string, unknown>, depuisCommande = false) {
  const email = txt(c.email, 160).toLowerCase();
  const mdp = String(c.mdp || "");
  const prenom = txt(c.prenom, 60), nom = txt(c.nom, 60);
  if (!prenom || !nom) throw new ErreurClient("Indiquez votre prénom et votre nom.");
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail invalide.");
  if (!MDP_OK(mdp)) throw new ErreurClient(MSG_MDP);
  if (!depuisCommande && c.conditions !== true) throw new ErreurClient("Merci d’accepter les conditions d’utilisation.");
  await libererCompteInactive(email);
  if (!(await quota(email, "boutique-compte", 3))) return { ok: true };
  const rue = txt(c.rue, 120), cp = txt(c.cp, 4), ville = txt(c.ville, 60);
  const data = {
    prenom, nom, telephone: txt(c.telephone, 30), nouveautes: c.nouveautes === true,
    conditions_le: new Date().toISOString(),
    adresses: rue && /^[1-9]\d{3}$/.test(cp) && ville ? [{ lib: "Domicile", adr: `${rue}, ${cp} ${ville}`, defaut: true }] : [],
  };
  const g = await genererLien("signup", email, { password: mdp, data });
  if (g.ok && g.jeton) {
    await mail(email, "Confirmez votre adresse e-mail — IT Soluce",
      par(`Bonjour ${esc(prenom)},`) +
      par(depuisCommande ? "Votre espace client IT Soluce a été créé avec votre commande." : "Votre espace client IT Soluce est presque prêt.",
        "Confirmez votre adresse e-mail pour l’activer :") +
      bouton(lienPage(g.jeton, "signup"), "Confirmer mon adresse") +
      petit("Ce lien est personnel et valable une heure.", "Passé ce délai, demandez un lien de connexion sur itsoluce.be/espace.html : il confirme aussi votre adresse.", "Si vous n’avez rien demandé, ignorez simplement ce message."));
    return { ok: true };
  }
  if (g.code === "weak_password") throw new ErreurClient(MSG_MDP);
  if (/exists|registered/i.test(g.code)) {
    // Compte existant : on n'en dit rien à l'écran, on prévient par e-mail.
    const rl = await genererLien("recovery", email);
    await mail(email, "Vous avez déjà un espace client — IT Soluce",
      par("Bonjour,") +
      par("Une demande de création d’espace client a été effectuée avec cette adresse e-mail.",
        "Un espace client existe déjà à cette adresse : aucun nouveau compte n’a donc été créé.",
        "Vous pouvez vous connecter avec votre mot de passe habituel, ou en définir un nouveau via le bouton ci-dessous.") +
      (rl.ok && rl.jeton ? bouton(lienPage(rl.jeton, "recovery"), "Définir un nouveau mot de passe") : bouton(`${SITE}/espace.html`, "Ouvrir mon espace")) +
      petit("Ce lien est valable une heure.", "Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer ce message : votre compte reste inchangé et sécurisé."));
    return { ok: true };
  }
  throw new Error(`Inscription : ${g.statut} ${g.code}`);
}

async function mdpOubli(c: Record<string, unknown>) {
  const email = txt(c.email, 160).toLowerCase();
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail invalide.");
  if (!(await quota(email, "boutique-mdp", 3))) return { ok: true };
  if (!(await utilisateurParEmail(email))) {
    if (!(await clientExiste(email))) return { ok: true };   // réponse identique : on ne révèle pas qui est client
    await creerCompteConfirme(email);
  }
  const g = await genererLien("recovery", email);
  if (!g.ok || !g.jeton) throw new Error(`Lien mot de passe : ${g.statut} ${g.code}`);
  await mail(email, "Choisir un nouveau mot de passe — IT Soluce",
    par("Bonjour,") + par("Voici le lien pour choisir un nouveau mot de passe pour votre espace client IT Soluce :") +
    bouton(lienPage(g.jeton, "recovery"), "Choisir mon mot de passe") +
    petit("Ce lien est personnel et valable une heure.", "Si vous n’avez rien demandé, ignorez simplement ce message : votre mot de passe actuel reste valable."));
  return { ok: true };
}

async function lienConnexion(c: Record<string, unknown>) {
  const email = txt(c.email, 160).toLowerCase();
  if (!emailOk(email)) throw new ErreurClient("Adresse e-mail invalide.");
  if (!(await quota(email, "boutique-lien", 3))) return { ok: true };
  if (!(await utilisateurParEmail(email))) {
    if (!(await clientExiste(email))) return { ok: true };
    await creerCompteConfirme(email);
  }
  const g = await genererLien("magiclink", email);
  if (!g.ok || !g.jeton) throw new Error(`Lien de connexion : ${g.statut} ${g.code}`);
  await mail(email, "Votre lien de connexion — IT Soluce",
    par("Bonjour,") + par("Voici votre lien pour ouvrir votre espace client IT Soluce :") +
    bouton(lienPage(g.jeton, "magiclink"), "Ouvrir mon espace client") +
    petit("Ce lien est personnel et valable une heure.", "Si vous n’avez rien demandé, ignorez simplement ce message."));
  return { ok: true };
}

async function supprimerCompte(req: Request) {
  const u = await utilisateur(req);
  if (!u) throw new ErreurClient("Session expirée : reconnectez-vous.", 401);
  if ((await rest(`profils?id=eq.${u.id}&select=id`)).length) throw new ErreurClient("Ce compte est un compte de gestion : il ne se supprime pas ici.", 403);
  const d = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { method: "DELETE", headers: svc });
  if (!d.ok) throw new Error(`Suppression du compte : ${d.status}`);
  await rest(`espace_avertissements?user_id=eq.${u.id}`, { method: "DELETE" }).catch(() => {});
  await mail(u.email, "Votre espace client a été supprimé — IT Soluce",
    par("Bonjour,") + par("Votre espace client IT Soluce a bien été supprimé.", "Vos factures sont conservées pendant la durée imposée par la loi.", "Vous pouvez recréer un espace à tout moment avec la même adresse e-mail.")).catch((e) => console.error("mail suppression", e));
  return { ok: true };
}

/** Cron quotidien : avertit par e-mail les espaces inactifs depuis 3 ans, supprime 30 jours plus tard. */
async function inactifs(req: Request) {
  const recu = req.headers.get("x-sync-jeton") ?? "";
  const lj = (await rest("sync_jeton?select=jeton&id=eq.1"))?.[0];
  if (recu.length < 32 || !lj || !egaliteConstante(recu, String(lj.jeton))) throw new ErreurClient("Non autorisé", 401);
  const liste = await rpc("espace_inactifs", {});
  let avertis = 0, supprimes = 0;
  for (const x of (liste || []).slice(0, 50)) {
    try {
      if (x.averti_le && x.reconnecte) {
        await rest(`espace_avertissements?user_id=eq.${x.user_id}`, { method: "DELETE" });
      } else if (!x.averti_le) {
        await mail(x.email, "Votre espace client IT Soluce va être supprimé",
          par("Bonjour,") +
          par("Vous ne vous êtes plus connecté à votre espace client IT Soluce depuis 3 ans, et vous n’avez plus passé de commande.",
            "Pour protéger vos données, je supprimerai cet espace dans 30 jours.") +
          par("Pour le garder, il suffit de vous connecter avant cette date :") +
          bouton(`${SITE}/espace.html`, "Me connecter") +
          petit("Vos factures sont conservées pendant la durée imposée par la loi, même si l’espace est supprimé."));
        await rest("espace_avertissements", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ user_id: x.user_id, email: x.email, averti_le: new Date().toISOString() }) });
        avertis++;
      } else if (new Date(x.averti_le).getTime() < Date.now() - 30 * 86400_000) {
        const d = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${x.user_id}`, { method: "DELETE", headers: svc });
        if (d.ok) { await rest(`espace_avertissements?user_id=eq.${x.user_id}`, { method: "DELETE" }); supprimes++; }
      }
    } catch (e) { console.error("inactif", x.user_id, e instanceof Error ? e.message : e); }
  }
  return { ok: true, avertis, supprimes };
}

// ═══ Point d'entrée ══════════════════════════════════════
Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Méthode non supportée" }, 405);

  if ((req.headers.get("Content-Type") || "").includes("application/x-www-form-urlencoded")) {
    try {
      await traiterPaiement(new URLSearchParams(await req.text()).get("id") || "");
      return new Response("ok", { status: 200 });
    } catch (e) {
      console.error("webhook", e instanceof Error ? e.message : e);
      return new Response("erreur", { status: 500 });
    }
  }

  const sig = req.headers.get("Sendcloud-Signature");
  if (sig) {
    try { await webhookSendcloud(await req.text(), sig); return new Response("ok", { status: 200 }); }
    catch (e) { console.error("webhook Sendcloud", e instanceof Error ? e.message : e); return new Response("erreur", { status: e instanceof ErreurClient ? e.statut : 500 }); }
  }

  let c: Record<string, unknown>;
  try { c = await req.json(); } catch { return json({ error: "Requête illisible" }, 400); }
  try {
    switch (String(c.action || "")) {
      case "commande": return json(await commande(req, c));
      case "statut": return json(await statut(c));
      case "retractation": return json(await retractation(req, c));
      case "annulation": return json(await annulation(req, c));
      case "inscription": return json(await inscrireCompte(c));
      case "mdp_oubli": return json(await mdpOubli(c));
      case "lien": return json(await lienConnexion(c));
      case "supprimer_compte": return json(await supprimerCompte(req));
      case "inactifs": return json(await inactifs(req));
      case "activer": return json(await activer(c));
      case "invitation": return json(await invitationERP(req, c));
      case "demande": return json(await demande(req, c));
      case "facture": return json(await facturePdf(req, c));
      case "etape": return json(await etape(req, c));
      case "vente": return json(await vente(req, c));
      case "points": return json(await points(c));
      case "tva": {
        const t = tvaNette(c.tva);
        if (!(await quota("tva", "boutique-tva", 200))) return json({ valide: tvaFormatOk(t), belge: t.startsWith("BE"), inscrit: null });
        if (!t.startsWith("BE")) return json({ valide: tvaFormatOk(t), belge: false, inscrit: false });
        if (!numeroBE(t)) return json({ valide: false, belge: true, inscrit: false });
        try {
          const ctl = await peppol({ action: "controle", tva: t });
          return json({ valide: true, belge: true, inscrit: !!ctl.inscrit });
        } catch { return json({ valide: true, belge: true, inscrit: null }); }
      }
      case "etiquette_pdf": return json(await etiquetteRelire(req, c));
      default: return json({ error: "Action inconnue" }, 400);
    }
  } catch (e) {
    if (e instanceof ErreurClient) return json({ error: e.message }, e.statut);
    const m = e instanceof Error ? e.message : String(e);
    console.error("boutique", c.action, m);
    const publique = /MOLLIE_API_KEY/.test(m) ? "Le paiement en ligne n'est pas disponible pour le moment. Appelez-moi au +32 474 05 66 59." : "Erreur technique, réessayez ou appelez-moi au +32 474 05 66 59.";
    return json({ error: publique }, 500);
  }
});
