// ═══════════════════════════════════════════════════════════
//  Facture de la boutique, au même format que les factures de l'ERP
//  (admin/factures.html, buildTemplateHTML) : même disposition, mêmes
//  couleurs, police Inter. Le PDF est construit ici avec pdf-lib, en
//  reprenant les mesures du gabarit HTML (1 px = 0,75 pt sur une page A4).
//  Seul le bloc de conditions en bas de page est propre à la vente en ligne
//  (garantie, droit de rétractation), comme demandé.
// ═══════════════════════════════════════════════════════════
import { PDFDocument, StandardFonts, rgb, degrees } from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";

// deno-lint-ignore no-explicit-any
type Doc = any;
// deno-lint-ignore no-explicit-any
type Police = any;

const W = 595.28, H = 841.89, K = 0.75;            // A4 en points ; px → pt
const px = (v: number) => v * K;
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = { noir: hex("#1a1a1a"), g5: hex("#555555"), g6: hex("#666666"), g8: hex("#888888"), g9: hex("#999999"), ga: hex("#aaaaaa"),
  g7: hex("#777777"), bleu: hex("#1d4ed8"), vert: hex("#16a34a"), fond: hex("#f7f8fa"), trait: hex("#eeeeee"), blanc: rgb(1, 1, 1) };

const propre = (s: unknown) => String(s ?? "").replace(/[\u202F\u00A0\u2009]/g, " ").replace(/−/g, "-");
const euro = (v: unknown) => (Number(v) || 0).toFixed(2).replace(".", ",") + " €";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const dateLongue = (d: unknown) => {
  const s = String(d ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  return `${Number(s.slice(8, 10))} ${MOIS[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
};

/** Polices Inter (400, 600, 700) depuis Google Fonts ; Helvetica si indisponible. */
async function polices(pdf: Doc): Promise<{ r: Police; s: Police; b: Police; mono: Police }> {
  const mono = await pdf.embedFont(StandardFonts.CourierBold);
  try {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700")).text();
    const urls = [...css.matchAll(/url\((https:[^)]+\.ttf)\)/g)].map((m) => m[1]);
    if (urls.length < 3) throw new Error("Inter introuvable");
    pdf.registerFontkit(fontkit);
    const [r, s, b] = await Promise.all(urls.slice(0, 3).map(async (u) => pdf.embedFont(new Uint8Array(await (await fetch(u)).arrayBuffer()), { subset: false })));
    return { r, s, b, mono };
  } catch (e) {
    console.error("police Inter", e instanceof Error ? e.message : e);
    const r = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
    return { r, s: b, b, mono };
  }
}

export type Ent = Record<string, string>;
export type Extra = { methode?: string; reconditionne?: boolean; commande?: string; place?: boolean };

export async function factureErpPdf(f: Doc, ent: Ent, logo: Uint8Array | null, x: Extra = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const nc = f.type_document === "note_credit";
  pdf.setTitle(`${nc ? "Note de crédit" : "Facture"} ${f.numero}`);
  pdf.setAuthor(ent.entreprise_nom || "IT Soluce");
  const page = pdf.addPage([W, H]);
  const P = await polices(pdf);

  const larg = (t: string, fo: Police, t2: number) => fo.widthOfTextAtSize(propre(t), px(t2));
  /** Texte : x et y en px depuis le coin haut gauche, y = ligne de base. */
  const t = (s: unknown, xx: number, y: number, o: { t?: number; f?: Police; c?: ReturnType<typeof rgb>; d?: boolean; m?: boolean; rot?: number } = {}) => {
    const s2 = propre(s), taille = o.t || 12, fo = o.f || P.r;
    const w = fo.widthOfTextAtSize(s2, px(taille));
    const x0 = o.d ? px(xx) - w : o.m ? px(xx) - w / 2 : px(xx);
    page.drawText(s2, { x: x0, y: H - px(y), size: px(taille), font: fo, color: o.c || C.noir, ...(o.rot ? { rotate: degrees(o.rot) } : {}) });
    return w / K;
  };
  const rect = (xx: number, y: number, w: number, h: number, c: ReturnType<typeof rgb>, rayon = 0) => {
    if (!rayon) { page.drawRectangle({ x: px(xx), y: H - px(y + h), width: px(w), height: px(h), color: c }); return; }
    const r = Math.min(rayon, h / 2, w / 2);
    const chemin = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    page.drawSvgPath(chemin, { x: px(xx), y: H - px(y), scale: K, color: c });
  };
  const ligne = (x1: number, y: number, x2: number, ep: number, c: ReturnType<typeof rgb>, pointille = false) =>
    page.drawLine({ start: { x: px(x1), y: H - px(y) }, end: { x: px(x2), y: H - px(y) }, thickness: px(ep), color: c, ...(pointille ? { dashArray: [px(2), px(2)] } : {}) });
  const couper = (s: string, maxPx: number, taille: number, fo: Police) => {
    const mots = propre(s).split(/\s+/), out: string[] = [];
    let l = "";
    for (const m of mots) {
      const e = l ? l + " " + m : m;
      if (larg(e, fo, taille) / K > maxPx && l) { out.push(l); l = m; } else l = e;
    }
    if (l) out.push(l);
    return out;
  };

  const PAD = 44, PW = W / K, droite = PW - PAD, contenu = PW - 2 * PAD;   // 793,7 px de large

  // ── En-tête : logo + activité / coordonnées
  let y = PAD;
  if (logo) {
    try {
      const img = await pdf.embedPng(logo);
      const h = 44, w = img.width * h / img.height;
      page.drawImage(img, { x: px(PAD), y: H - px(y + h), width: px(w), height: px(h) });
    } catch { t(ent.entreprise_nom || "IT Soluce", PAD, y + 30, { t: 24, f: P.b }); }
  } else t(ent.entreprise_nom || "IT Soluce", PAD, y + 30, { t: 24, f: P.b });
  t("Réparation informatique", PAD, y + 44 + 6 + 11, { t: 11, c: C.g6 });
  const adr = String(ent.entreprise_adresse || "Chaussée d'Hondzocht 164, 1480 Tubize");
  const i = adr.lastIndexOf(",");
  const coord = [i > 0 ? adr.slice(0, i).trim() : adr, i > 0 ? adr.slice(i + 1).trim() : "", ent.entreprise_email || "contact@itsoluce.be",
    ent.entreprise_telephone || "+32 474 05 66 59", "BCE : " + (ent.entreprise_bce || "BE 1027.026.003")].filter(Boolean);
  coord.forEach((l, k) => t(l, droite, y + 11 + k * 18.7, { t: 11, c: C.g5, d: true }));
  const basEntete = Math.max(y + 44 + 6 + 15, y + coord.length * 18.7);

  // ── Titre, numéro, dates
  y = basEntete + 40;
  const wTitre = t(nc ? "NOTE DE CRÉDIT" : "FACTURE", PAD, y + 26, { t: 28, f: P.b });
  if (f.statut === "payee") {
    const bx = PAD + wTitre + 12, bw = larg("PAYÉE", P.b, 13) / K + 24, by = y + 6;
    page.drawRectangle({ x: px(bx), y: H - px(by + 26), width: px(bw), height: px(26), borderColor: C.vert, borderWidth: px(2), rotate: degrees(4), opacity: 0 });
    t("PAYÉE", bx + 12, by + 18, { t: 13, f: P.b, c: C.vert, rot: 4 });
  }
  t(`N° ${f.numero}`, PAD, y + 26 + 20, { t: 14, f: P.mono, c: C.bleu });
  const mode = x.place ? (x.methode || "paiement sur place") : x.methode ? `paiement en ligne (${x.methode})` : "paiement en ligne";
  t(`Date d'émission : `, droite - larg(dateLongue(f.date_emission), P.s, 12) / K, y + 34, { t: 12, c: C.g5, d: true });
  t(dateLongue(f.date_emission), droite, y + 34, { t: 12, f: P.s, d: true });
  if (f.statut === "payee") t(`Réglée par ${mode}${f.date_paiement ? ` le ${dateLongue(f.date_paiement)}` : ""}`, droite, y + 52, { t: 12, c: C.vert, d: true });
  if (nc && f.statut === "remboursee") t(`Remboursée par ${mode}${f.date_paiement ? ` le ${dateLongue(f.date_paiement)}` : ""}`, droite, y + 52, { t: 12, c: C.vert, d: true });
  if (x.commande) t(`Réf. commande : ${x.commande}`, PAD, y + 26 + 20 + 17, { t: 11, c: C.g8 });

  // ── Facturé à
  y += 26 + 20 + (x.commande ? 17 : 0) + 34;
  const cl: [string, number, Police, ReturnType<typeof rgb>][] = [];
  if (f.client_societe) cl.push([String(f.client_societe).toUpperCase(), 15, P.b, C.noir]);
  if (!(f.client_societe && String(f.client_nom || "").trim() === String(f.client_societe).trim())) cl.push([f.client_nom, f.client_societe ? 13 : 15, P.s, C.noir]);
  if (f.client_tva) cl.push([`N° TVA : ${f.client_tva}`, 12, P.r, C.g5]);
  for (const l of String(f.client_adresse || "").split(/\n/).filter(Boolean)) cl.push([l, 12, P.r, C.g5]);
  if (f.client_email) cl.push([f.client_email, 12, P.r, C.g5]);
  if (f.client_telephone) cl.push([f.client_telephone, 12, P.r, C.g5]);
  const hBoite = 16 + 10 + 6 + cl.reduce((a, l) => a + l[1] * 1.45, 0) + 14;
  rect(PAD, y, contenu, hBoite, C.fond, 10);
  t("FACTURÉ À", PAD + 18, y + 16 + 9, { t: 10, c: C.g9 });
  let yc = y + 16 + 10 + 6;
  for (const [s, tt, fo, c] of cl) { yc += tt * 1.2; t(s, PAD + 18, yc, { t: tt, f: fo, c }); yc += tt * 0.25; }
  y += hBoite + 30;

  // ── Tableau des lignes
  const cQ = PAD + contenu - 260, cP = PAD + contenu - 110, cT = droite - 8;
  rect(PAD, y, contenu, 34, C.bleu, 6); rect(PAD, y + 12, contenu, 22, C.bleu);
  t("DESCRIPTION", PAD + 8, y + 21, { t: 11, f: P.s, c: C.blanc });
  t("QTÉ", cQ, y + 21, { t: 11, f: P.s, c: C.blanc, m: true });
  t("PRIX UNIT.", cP, y + 21, { t: 11, f: P.s, c: C.blanc, d: true });
  t("TOTAL", cT, y + 21, { t: 11, f: P.s, c: C.blanc, d: true });
  y += 34;
  let sousTotal = 0;
  for (const l of Array.isArray(f.lignes) ? f.lignes : []) {
    const d = couper(String(l.description || ""), cQ - 40 - PAD - 8, 12, P.r);
    const h = 18 + (d.length - 1) * 16 + 12;
    d.forEach((s, k) => t(s, PAD + 8, y + 9 + 12 + k * 16, { t: 12 }));
    t(String(l.quantite ?? 1), cQ, y + 21, { t: 12, m: true });
    t(euro(l.prix_unitaire), cP, y + 21, { t: 12, d: true });
    t(euro(l.total), cT, y + 21, { t: 12, f: P.s, d: true });
    sousTotal += Number(l.total) || 0;
    y += h; ligne(PAD, y, droite, 1, C.trait);
  }

  // ── Totaux (bloc de 280 px à droite)
  y += 18;
  const xT = droite - 280;
  t("Sous-total", xT, y + 15, { t: 12, c: C.g5 }); t(euro(sousTotal), droite, y + 15, { t: 12, c: C.g5, d: true });
  y += 22;
  if (Number(f.remise) > 0) { t("Remise", xT, y + 15, { t: 12, c: C.g5 }); t("− " + euro(f.remise), droite, y + 15, { t: 12, c: C.g5, d: true }); y += 22; }
  y += 6; ligne(xT, y, droite, 2, C.bleu);
  t("TOTAL", xT, y + 26, { t: 18, f: P.b }); t(euro(f.total), droite, y + 26, { t: 18, f: P.b, d: true });
  y += 34;
  if (f.notes) {
    const n = couper(String(f.notes), contenu - 28, 12, P.r);
    const h = 24 + n.length * 17;
    y += 30; rect(PAD, y, contenu, h, C.fond, 8);
    n.forEach((s, k) => t(s, PAD + 14, y + 12 + 13 + k * 17, { t: 12, c: C.g5 }));
  }

  // ── Pied de page (ancré en bas, comme le gabarit HTML en colonne flexible)
  const cgv: [string, string][] = [
    ["Garantie", x.reconditionne
      ? "Smartphones reconditionnés : garantie légale de conformité d'un an à compter de la livraison, avec l'accord exprès du client donné à la commande. Produits neufs : deux ans. Hors casse, oxydation, mauvaise utilisation ou intervention d'un tiers."
      : "Produits neufs : garantie légale de conformité de deux ans à compter de la livraison. Hors casse, oxydation, mauvaise utilisation ou intervention d'un tiers."],
    ["Droit de rétractation", "Le client consommateur dispose de 14 jours à compter de la réception pour se rétracter, sans justification, depuis son espace client (itsoluce.be/espace.html). Les frais de renvoi sont à sa charge. Il est remboursé au plus tard 14 jours après sa rétractation, dès réception du produit ou de la preuve de son envoi. La protection d'écran posée et le transfert de données réalisés à sa demande ne sont pas remboursables."],
    ["Conditions générales de vente", "Jointes à la confirmation de commande et consultables sur itsoluce.be. Droit belge ; le consommateur peut recourir au Service de Médiation pour le Consommateur (mediationconsommateur.be)."],
  ];
  const lignesPied: { s: string; t: number; f: Police; c: ReturnType<typeof rgb>; h: number; it?: boolean; centre?: boolean }[] = [];
  // Texte des conditions : 7,2 px, justifié dans le gabarit ; ici aligné à gauche, même taille.
  const blocCgv = cgv.map((c, k) => `${k + 1}. ${c[0]}. ${c[1]}`).join("  ");
  const lc = couper(blocCgv, contenu, 7.2, P.r);
  const hPied = 14 + 18 + 18 + 18 + 18 + 12 + 10 + 13 + lc.length * 10.8 + 10 + 18 + 4;
  let yp = 1122.5 - PAD - hPied;              // 296 mm = 1118,7 px ; hauteur utile du gabarit
  if (yp < y + 24) yp = y + 24;
  ligne(PAD, yp, droite, 1, C.trait);
  yp += 14 + 11;
  const wA = t(nc ? "Note de crédit remboursée" : "Facture acquittée", PAD, yp, { t: 10.5, f: P.b, c: C.vert });
  t(nc ? ` — remboursée par ${mode}.` : ` — réglée par ${mode}. Merci de votre paiement.`, PAD + wA, yp, { t: 10.5, c: C.g8 });
  yp += 18 + 6;
  t(ent.finance_mention_tva && !/^TVA non applicable,? (art\.|article) 56bis/i.test(ent.finance_mention_tva) ? ent.finance_mention_tva : "Régime particulier de franchise des petites entreprises", PAD, yp, { t: 10.5, c: C.g8 });
  yp += 18 + 4;
  t("Votre adresse e-mail peut être utilisée pour vous informer de nos services.", PAD, yp, { t: 10.5, c: C.g8 }); yp += 18;
  t("Vous pouvez vous y opposer à tout moment, gratuitement, en écrivant à contact@itsoluce.be.", PAD, yp, { t: 10.5, c: C.g8 });
  yp += 12; ligne(PAD, yp, droite, 1, hex("#dddddd"), true);
  yp += 10 + 8.5;
  t(x.place ? "CONDITIONS DE VENTE" : "CONDITIONS DE VENTE EN LIGNE", PAD, yp, { t: 8.5, f: P.b, c: C.g8 });
  yp += 4;
  for (const s of lc) { yp += 10.8; t(s, PAD, yp, { t: 7.2, c: C.g9 }); }
  yp += 10 + 14;
  t(`${ent.entreprise_nom || "IT Soluce"} · ${(ent.entreprise_site || "www.itsoluce.be").replace(/^https?:\/\//, "").replace(/\/$/, "")} · Merci de votre confiance`, PW / 2, yp, { t: 10.5, c: C.ga, m: true });
  void lignesPied;

  return await pdf.save();
}
