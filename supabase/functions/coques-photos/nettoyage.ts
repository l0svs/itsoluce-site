// Retrait du marquage du fabricant au dos et à l'intérieur des coques (cuir, silicone) : la zone basse centrale
// est repeinte avec la matière juste au-dessus. Vue écartée (null) si le résultat ne peut pas être garanti.
export type Img = { data: Uint8ClampedArray; width: number; height: number };
// réduction (moyenne par zone) à largeur max
export function reduire(img: Img, max = 900): Img {
  const { width: W, height: H, data: D } = img;
  if (W <= max && H <= max) return img;
  const k = Math.max(W, H) / max, w = Math.round(W / k), h = Math.round(H / k), o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xa = Math.floor(x * k), xb = Math.min(W, Math.floor((x + 1) * k)), ya = Math.floor(y * k), yb = Math.min(H, Math.floor((y + 1) * k));
    const s = [0, 0, 0, 0]; let n = 0;
    for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const q = 4 * (yy * W + xx); s[0] += D[q]; s[1] += D[q + 1]; s[2] += D[q + 2]; s[3] += D[q + 3]; n++; }
    for (let c = 0; c < 4; c++) o[4 * (y * w + x) + c] = s[c] / n;
  }
  return { data: o, width: w, height: h };
}
const SEUIL_SRC = 12;
export function nettoyer(img: Img): { ok: boolean; raison?: string; image?: Img } {
  const W = img.width, H = img.height, D = img.data, N = W * H;
  const M = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = D[4 * i], g = D[4 * i + 1], b = D[4 * i + 2], a = D[4 * i + 3];
    M[i] = a > 20 && (255 - Math.min(r, g, b) > 14 || Math.max(r, g, b) - Math.min(r, g, b) > 12) ? 1 : 0;
  }
  for (let y = 0; y < H; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (M[y * W + x]) { if (a < 0) a = x; b = x; } for (let x = a; x >= 0 && x <= b; x++) M[y * W + x] = 1; }
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { ok: false, raison: "vide" };
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (bw / bh < 0.38 || bw / bh > 0.75 || bw < 0.25 * W) return { ok: false, raison: "vue de profil ou atypique " + (bw / bh).toFixed(2) };
  // zone à repeindre et zone source juste au-dessus
  const zx0 = x0 + Math.round(0.22 * bw), zx1 = x0 + Math.round(0.78 * bw);
  const zy0 = y0 + Math.round(0.70 * bh), zy1 = y0 + Math.round(0.965 * bh);
  const hz = zy1 - zy0, dy = hz + Math.round(0.02 * bh);
  const sy0 = zy0 - dy;
  // la coque doit couvrir toute la zone (et sa source) : sinon le repeint déborderait sur le fond
  const bande = Math.max(4, Math.round(0.035 * bw));
  // luminance floutée (boîte 5x5), calculée seulement sur le rectangle utile
  const rx0 = Math.max(0, zx0 - bande - 12), rx1 = Math.min(W - 1, zx1 + bande + 12), ry0 = Math.max(0, sy0 - 12), ry1 = Math.min(H - 1, zy1 + 12);
  const flou = (S: Uint8ClampedArray) => {
    const T = new Float32Array(N), O = new Float32Array(N), r = 2;
    const lum = (i: number) => 0.299 * S[4 * i] + 0.587 * S[4 * i + 1] + 0.114 * S[4 * i + 2];
    for (let y = Math.max(0, ry0 - r); y <= Math.min(H - 1, ry1 + r); y++) for (let x = rx0; x <= rx1; x++) { let a = 0, n = 0; for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < W) { a += lum(y * W + xx); n++; } } T[y * W + x] = a / n; }
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) { let a = 0, n = 0; for (let j = -r; j <= r; j++) { const yy = y + j; if (yy >= 0 && yy < H) { a += T[yy * W + x]; n++; } } O[y * W + x] = a / n; }
    return O; };
  const LB = flou(D);
  const L = (x: number, y: number) => LB[y * W + x];
  for (let y = sy0; y <= zy1; y++) for (let x = zx0 - bande; x <= zx1 + bande; x++) if (!M[y * W + x]) return { ok: false, raison: "zone hors coque" };
  // la source doit être unie : pas de contour (MagSafe, texte, objectif)
  const lisse = (ya: number, yb: number) => { // contours nets : écart à une moyenne locale 9x9
    let fort = 0, n = 0;
    for (let y = ya + 6; y < yb - 6; y += 2) for (let x = zx0 + 6; x < zx1 - 6; x += 2) {
      let s = 0; for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) s += L(x + i, y + j); s /= 25;
      if (Math.abs(L(x, y) - s) > SEUIL_SRC) fort++; n++;
    }
    return fort / n;
  };
  const fSrc = lisse(sy0, sy0 + hz);
  if (fSrc > 0.012) return { ok: false, raison: "source non unie " + fSrc.toFixed(4) };
  const out = new Uint8ClampedArray(D);
  // décalage de teinte par ligne, mesuré sur les bandes juste à gauche et à droite de la zone
  const moyB = (y: number, xa: number, xb: number) => { const m = [0, 0, 0]; let n = 0; for (let x = xa; x <= xb; x++) { const k = 4 * (y * W + x); m[0] += D[k]; m[1] += D[k + 1]; m[2] += D[k + 2]; n++; } return m.map((v) => v / n); };
  const fondu = Math.max(4, Math.round(0.05 * bw));
  // décalages bruts par ligne, puis lissés sur ±lis lignes (le grain de la matière ne doit pas créer de stries)
  const nl = zy1 - zy0 + 1, offG: number[][] = [], offD: number[][] = [];
  for (let y = zy0; y <= zy1; y++) {
    const gT = moyB(y, zx0 - bande, zx0 - 1), dT = moyB(y, zx1 + 1, zx1 + bande);
    const gS = moyB(y - dy, zx0 - bande, zx0 - 1), dS = moyB(y - dy, zx1 + 1, zx1 + bande);
    offG.push(gT.map((v, c) => v - gS[c])); offD.push(dT.map((v, c) => v - dS[c]));
  }
  const lis = Math.max(6, Math.round(0.04 * bh));
  const lisser = (T: number[][]) => T.map((_, i) => { const m = [0, 0, 0]; let n = 0; for (let j = Math.max(0, i - lis); j <= Math.min(nl - 1, i + lis); j++) { for (let c = 0; c < 3; c++) m[c] += T[j][c]; n++; } return m.map((v) => v / n); });
  const OG = lisser(offG), OD = lisser(offD);
  for (let y = zy0; y <= zy1; y++) {
    const ys = y - dy, og = OG[y - zy0], od = OD[y - zy0];
    for (let x = zx0; x <= zx1; x++) {
      const t = (x - zx0) / (zx1 - zx0);
      const ax = Math.min(1, (x - zx0) / fondu, (zx1 - x) / fondu), ay = Math.min(1, (y - zy0) / fondu, (zy1 - y) / fondu);
      const a = Math.max(0, Math.min(ax, ay));
      if (!M[y * W + x]) continue;
      const kt = 4 * (y * W + x), ks = 4 * (ys * W + x);
      for (let c = 0; c < 3; c++) out[kt + c] = (1 - a) * D[kt + c] + a * (D[ks + c] + (1 - t) * og[c] + t * od[c]);
    }
  }
  // contrôle : la zone repeinte ne doit pas avoir plus de contours que la matière d'origine juste au-dessus
  const LB2 = flou(out);
  const contours = (ya: number, yb: number) => {
    let fort = 0, n = 0;
    for (let y = ya + 6; y < yb - 6; y += 2) for (let x = zx0 + 6; x < zx1 - 6; x += 2) {
      if (!M[Math.min(H - 1, y + 8) * W + x]) continue;
      let s = 0; for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) s += LB2[(y + j) * W + x + i]; s /= 25;
      if (Math.abs(LB2[y * W + x] - s) > 6) fort++; n++;
    }
    return fort / Math.max(1, n);
  };
  const apres = contours(zy0, zy1), ref = contours(sy0, sy0 + hz);
  if (apres > ref * 1.3 + 0.004) return { ok: false, raison: "contrôle après repeint " + apres.toFixed(4) + " / " + ref.toFixed(4) };
  return { ok: true, image: { data: out, width: W, height: H } };
}
