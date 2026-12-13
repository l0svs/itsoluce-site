// ═══════════════════════════════════════════════════════════
//  Conditions générales de vente en PDF, jointes à la confirmation de
//  commande (support durable). Source unique : /assets/legal.json du site.
// ═══════════════════════════════════════════════════════════
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const propre = (s: string) => s
  .replace(/[\u202F\u00A0\u2009]/g, " ")
  .replace(/−/g, "-")
  .replace(/[^\u0000-ÿ€—–’‘“”…Œœ›‹•]/g, "");
const entites = (s: string) => s
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&rsquo;/g, "’");

type Bloc = { t: "h" | "p" | "li"; s: string; n?: number };

/** HTML simple (h3, p, ul/ol/li, br, b, a) → blocs de texte. */
function blocs(html: string): Bloc[] {
  const out: Bloc[] = [];
  const re = /<(h3|p|li|ol|ul|\/ol|\/ul|div[^>]*|\/div)>|<\/(h3|p|li)>/gi;
  let ol = 0, num = 0, pos = 0, ouvert: "h" | "p" | "li" | null = null, tampon = "";
  const pousser = () => {
    const s = propre(entites(tampon.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))).replace(/[ \t]+/g, " ").trim();
    if (s && ouvert) out.push({ t: ouvert, s, n: ouvert === "li" && ol ? num : undefined });
    else if (s && !ouvert) out.push({ t: "p", s });
    tampon = "";
  };
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    tampon += html.slice(pos, m.index);
    pos = re.lastIndex;
    const tag = (m[1] || "/" + m[2]).toLowerCase();
    if (tag === "ol") { pousser(); ol = 1; num = 0; }
    else if (tag === "/ol") { pousser(); ol = 0; }
    else if (tag === "ul" || tag === "/ul" || tag.startsWith("div") || tag === "/div") pousser();
    else if (tag === "h3" || tag === "p" || tag === "li") { pousser(); ouvert = tag === "h3" ? "h" : tag as "p" | "li"; if (tag === "li") num++; }
    else { pousser(); ouvert = null; }
  }
  tampon += html.slice(pos);
  pousser();
  return out;
}

export async function cgvPdf(titre: string, html: string, pied: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const L = 595.28, H = 841.89, M = 52, larg = L - 2 * M;
  let page = doc.addPage([L, H]), y = H - M;
  const noir = rgb(0.07, 0.13, 0.18), gris = rgb(0.35, 0.42, 0.48), bleu = rgb(0, 0.32, 0.8);
  const nouvelle = () => { page = doc.addPage([L, H]); y = H - M; };
  const ecrire = (texte: string, font: typeof f, taille: number, couleur = noir, retrait = 0) => {
    for (const para of texte.split("\n")) {
      const mots = para.split(" ");
      let ligne = "";
      const sortir = (l: string) => {
        if (y < M + taille) nouvelle();
        page.drawText(l, { x: M + retrait, y, size: taille, font, color: couleur });
        y -= taille * 1.45;
      };
      for (const mot of mots) {
        const essai = ligne ? ligne + " " + mot : mot;
        if (font.widthOfTextAtSize(essai, taille) > larg - retrait && ligne) { sortir(ligne); ligne = mot; }
        else ligne = essai;
      }
      if (ligne) sortir(ligne);
    }
  };
  ecrire(propre(titre), fb, 17, bleu);
  y -= 6;
  for (const b of blocs(html)) {
    if (b.t === "h") { y -= 8; if (y < M + 60) nouvelle(); ecrire(b.s, fb, 11.5); y -= 2; }
    else if (b.t === "li") ecrire((b.n ? b.n + ". " : "• ") + b.s, f, 9.5, noir, 10);
    else { ecrire(b.s, f, 9.5); y -= 4; }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(propre(`${pied} · page ${i + 1}/${pages.length}`), { x: M, y: 28, size: 8, font: f, color: gris }));
  return await doc.save();
}
