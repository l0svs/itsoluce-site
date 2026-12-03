// ═══════════════════════════════════════════════════════════
//  IT Soluce — Agenda synchronisé (abonnement iCal)
//  Edge Function Supabase : agenda-ics   (verify_jwt désactivé)
//
//  Le calendrier du téléphone (iPhone, Google Agenda…) s'abonne à
//  https://…/functions/v1/agenda-ics?t=<jeton> et relit régulièrement les
//  rendez-vous du Planning. Sens unique : ERP → calendrier.
//  Avec &quoi=publications : un second calendrier, « IT Soluce · Publications »,
//  avec le calendrier éditorial (réseaux, texte à publier) ; même jeton.
//
//  SÉCURITÉ — un calendrier ne sait pas s'authentifier : l'accès repose sur
//  un jeton secret de 64 caractères (table agenda_jeton, lisible seulement
//  par le service). Comparaison en temps constant ; jeton régénérable dans
//  Gestion › Intégrations si le lien a circulé.
// ═══════════════════════════════════════════════════════════

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

function egaliteConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Texte iCal : antislash, point-virgule, virgule et retours à la ligne échappés.
const esc = (v: unknown) =>
  String(v ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Date UTC au format iCal : 20261112T143000Z
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// Lignes de 75 octets maximum (RFC 5545), coupées sans casser un caractère UTF-8.
function plier(ligne: string): string {
  const enc = new TextEncoder();
  if (enc.encode(ligne).length <= 75) return ligne;
  const morceaux: string[] = [];
  let cur = "";
  let taille = 0;
  for (const ch of ligne) {
    const n = enc.encode(ch).length;
    const max = morceaux.length ? 74 : 75; // la suite commence par une espace
    if (taille + n > max) {
      morceaux.push(cur);
      cur = "";
      taille = 0;
    }
    cur += ch;
    taille += n;
  }
  morceaux.push(cur);
  return morceaux.join("\r\n ");
}

const TYPES: Record<string, string> = { domicile: "Intervention à domicile", depot: "Dépôt / restitution" };

const RESEAUX: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", google: "Google", whatsapp: "WhatsApp" };
const COURT: Record<string, string> = { instagram: "IG", facebook: "FB", tiktok: "TT", youtube: "YT", linkedin: "IN", google: "Google", whatsapp: "WA" };
const p2 = (n: number) => String(n).padStart(2, "0");
/** « 2026-12-03 » + « 17:30 » (heure de Bruxelles) → instant UTC exact, heure d'été comprise. */
function bruxelles(date: string, hm: string): Date {
  const [y, m, d] = date.split("-").map(Number), [h, mi] = hm.split(":").map(Number);
  let t = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const v = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(t)).reduce((o: Record<string, number>, x) => (x.type !== "literal" && (o[x.type] = Number(x.value)), o), {});
    t += Date.UTC(y, m - 1, d, h, mi) - Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute);
  }
  return new Date(t);
}
const jourIcs = (s: string) => s.replace(/-/g, "");
const lendemain = (s: string) => { const [y, m, d] = s.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1, d + 1)); return `${x.getUTCFullYear()}${p2(x.getUTCMonth() + 1)}${p2(x.getUTCDate())}`; };

// deno-lint-ignore no-explicit-any
function evenementsPublications(pubs: any[], maintenant: string): string[] {
  const out: string[] = [];
  for (const p of pubs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date_pub))) continue;
    const codes: string[] = Array.isArray(p.reseaux_codes) ? p.reseaux_codes : [];
    const tache = !codes.length || /sans objet/i.test(p.statut_publication || "");
    const titre = (p.publie_le ? "✓ " : "") + (tache ? "Tournage · " : codes.map((c) => COURT[c] || c).join(" ") + " · ") + (p.sujet || "Publication");
    const desc = [
      codes.length ? `Réseaux : ${codes.map((c) => RESEAUX[c] || c).join(", ")}` : (p.reseaux ? `Réseaux : ${p.reseaux}` : ""),
      p.type_contenu ? `Type : ${p.type_contenu}` : "",
      p.heure ? `Heure : ${p.heure}` : "",
      p.a_faire ? `\nÀ faire : ${p.a_faire}` : "",
      p.description ? `\nTexte à publier :\n${p.description}` : "",
      p.publie_le ? "\nPublié (marqué dans l'ERP)." : "",
      "\nOuvrir dans l'ERP : https://itsoluce.be/admin/gestion.html#editorial",
    ].filter(Boolean).join("\n");
    const hm = String(p.heure_tri || "").slice(0, 5);
    const quand = /^\d{2}:\d{2}$/.test(hm)
      ? (() => { const d = bruxelles(p.date_pub, hm); return [`DTSTART:${utc(d)}`, `DTEND:${utc(new Date(d.getTime() + 15 * 60000))}`]; })()
      : [`DTSTART;VALUE=DATE:${jourIcs(p.date_pub)}`, `DTEND;VALUE=DATE:${lendemain(p.date_pub)}`];
    out.push(
      "BEGIN:VEVENT",
      `UID:pub-${p.id}@itsoluce.be`,
      `DTSTAMP:${maintenant}`,
      `LAST-MODIFIED:${utc(new Date(p.maj_le || p.importe_le || Date.now()))}`,
      ...quand,
      `SUMMARY:${esc(titre)}`,
      `DESCRIPTION:${esc(desc)}`,
      "URL:https://itsoluce.be/admin/gestion.html#editorial",
      "TRANSP:TRANSPARENT",
      "STATUS:CONFIRMED",
      "END:VEVENT",
    );
  }
  return out;
}

Deno.serve(async (req) => {
  const refus = () => new Response("Accès refusé", { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Méthode non supportée", { status: 405 });
    const jeton = new URL(req.url).searchParams.get("t") ?? "";
    if (jeton.length < 32) return refus();

    const rj = await fetch(`${SUPABASE_URL}/rest/v1/agenda_jeton?select=jeton&id=eq.1`, { headers: svc });
    const lignesJ = rj.ok ? await rj.json() : [];
    const attendu = String(lignesJ?.[0]?.jeton ?? "");
    if (!attendu || !egaliteConstante(jeton, attendu)) return refus();

    const maintenant = utc(new Date());
    const entete = (nom: string) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//IT Soluce//ERP//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      `X-WR-CALNAME:${nom}`, "X-WR-TIMEZONE:Europe/Brussels", "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M"];
    const repondre = (lignes: string[], fichier: string) => new Response(req.method === "HEAD" ? null : lignes.map(plier).join("\r\n") + "\r\n", {
      status: 200,
      headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `inline; filename="${fichier}"`, "Cache-Control": "private, max-age=300" },
    });

    // Calendrier éditorial : 2 mois en arrière, 6 mois en avant.
    if (new URL(req.url).searchParams.get("quoi") === "publications") {
      const d1 = new Date(Date.now() - 62 * 86400000).toISOString().slice(0, 10), d2 = new Date(Date.now() + 186 * 86400000).toISOString().slice(0, 10);
      const rp = await fetch(`${SUPABASE_URL}/rest/v1/editorial?select=*&date_pub=gte.${d1}&date_pub=lte.${d2}&order=date_pub.asc`, { headers: svc });
      if (!rp.ok) {
        console.error("Lecture du calendrier éditorial impossible", rp.status, await rp.text());
        return new Response("Erreur temporaire", { status: 503 });
      }
      return repondre([...entete("IT Soluce · Publications"), ...evenementsPublications(await rp.json(), maintenant), "END:VCALENDAR"], "itsoluce-publications.ics");
    }

    // 3 mois en arrière, 12 mois en avant : assez pour le quotidien, léger pour le téléphone.
    const depuis = new Date(Date.now() - 92 * 86400000).toISOString();
    const jusqua = new Date(Date.now() + 366 * 86400000).toISOString();
    const rr = await fetch(
      `${SUPABASE_URL}/rest/v1/rendezvous?select=id,titre,type,date_debut,date_fin,client_nom,reparation_numero,lieu,notes,termine,updated_at` +
        `&supprime_le=is.null&date_debut=gte.${encodeURIComponent(depuis)}&date_debut=lte.${encodeURIComponent(jusqua)}&order=date_debut.asc`,
      { headers: svc },
    );
    if (!rr.ok) {
      console.error("Lecture des rendez-vous impossible", rr.status, await rr.text());
      return new Response("Erreur temporaire", { status: 503 });
    }
    // deno-lint-ignore no-explicit-any
    const rdvs: any[] = await rr.json();

    const out: string[] = entete("IT Soluce");
    for (const r of rdvs) {
      const debut = new Date(r.date_debut);
      if (isNaN(debut.getTime())) continue;
      let fin = r.date_fin ? new Date(r.date_fin) : new Date(debut.getTime() + 60 * 60000);
      if (isNaN(fin.getTime()) || fin <= debut) fin = new Date(debut.getTime() + 60 * 60000);
      const type = TYPES[r.type] || "Rendez-vous";
      const titre = (r.titre && String(r.titre).trim()) || `${type}${r.client_nom ? " · " + r.client_nom : ""}`;
      const desc = [
        r.client_nom ? `Client : ${r.client_nom}` : "",
        r.reparation_numero ? `Dossier : ${r.reparation_numero}` : "",
        type,
        r.notes ? `\n${r.notes}` : "",
        "\nOuvrir le planning : https://itsoluce.be/admin/planning.html",
      ].filter(Boolean).join("\n");
      out.push(
        "BEGIN:VEVENT",
        `UID:rdv-${r.id}@itsoluce.be`,
        `DTSTAMP:${maintenant}`,
        `LAST-MODIFIED:${utc(new Date(r.updated_at || r.date_debut))}`,
        `DTSTART:${utc(debut)}`,
        `DTEND:${utc(fin)}`,
        `SUMMARY:${esc((r.termine ? "✓ " : "") + titre)}`,
        ...(r.lieu ? [`LOCATION:${esc(r.lieu)}`] : []),
        `DESCRIPTION:${esc(desc)}`,
        "URL:https://itsoluce.be/admin/planning.html",
        "STATUS:CONFIRMED",
        "END:VEVENT",
      );
    }
    out.push("END:VCALENDAR");
    return repondre(out, "itsoluce.ics");
  } catch (err) {
    console.error("agenda-ics", err);
    return new Response("Erreur temporaire", { status: 503 });
  }
});
