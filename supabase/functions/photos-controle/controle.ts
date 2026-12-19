// Contrôle des photos des smartphones : décodage (WebP, JPEG, PNG) et repérage de l'emballage orange de la marque.
export type Img = { data: Uint8ClampedArray; width: number; height: number };

// PNG : décodage natif (zlib via DecompressionStream), 8 bits, non entrelacé ; sinon null (photo écartée)
export async function decPng(oct: Uint8Array): Promise<Img | null> {
  const dv = new DataView(oct.buffer, oct.byteOffset, oct.byteLength);
  if (dv.getUint32(0) !== 0x89504e47) return null;
  let p = 8, W = 0, H = 0, bd = 0, ct = 0, il = 0; const idat: Uint8Array[] = []; let pal: Uint8Array | null = null;
  while (p + 8 <= oct.length) {
    const n = dv.getUint32(p), t = String.fromCharCode(...oct.subarray(p + 4, p + 8)), d = oct.subarray(p + 8, p + 8 + n);
    if (t === "IHDR") { W = dv.getUint32(p + 8); H = dv.getUint32(p + 12); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (t === "PLTE") pal = d;
    else if (t === "IDAT") idat.push(d);
    else if (t === "IEND") break;
    p += 12 + n;
  }
  if (bd !== 8 || il !== 0 || ![0, 2, 3, 4, 6].includes(ct) || !W || !H || W * H > 25e6) return null;
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct as 0 | 2 | 3 | 4 | 6]!;
  const z = new Blob(idat).stream().pipeThrough(new DecompressionStream("deflate"));
  const raw = new Uint8Array(await new Response(z).arrayBuffer());
  const st = W * bpp; if (raw.length < H * (st + 1)) return null;
  const out = new Uint8ClampedArray(W * H * 4); let prev = new Uint8Array(st), cur = new Uint8Array(st);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (st + 1)], s = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1));
    for (let i = 0; i < st; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = s[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < W; x++) {
      const k = 4 * (y * W + x), q = x * bpp;
      if (ct === 6) { out[k] = cur[q]; out[k + 1] = cur[q + 1]; out[k + 2] = cur[q + 2]; out[k + 3] = cur[q + 3]; }
      else if (ct === 2) { out[k] = cur[q]; out[k + 1] = cur[q + 1]; out[k + 2] = cur[q + 2]; out[k + 3] = 255; }
      else if (ct === 3) { const i = 3 * cur[q]; if (!pal || i + 2 >= pal.length) return null; out[k] = pal[i]; out[k + 1] = pal[i + 1]; out[k + 2] = pal[i + 2]; out[k + 3] = 255; }
      else { const g = cur[q]; out[k] = out[k + 1] = out[k + 2] = g; out[k + 3] = ct === 4 ? cur[q + 1] : 255; }
    }
    [prev, cur] = [cur, prev];
  }
  return { data: out, width: W, height: H };
}

// part des pixels orange vif (teinte 12–38°, saturation > 0,6, luminosité > 0,7)
export function partOrange(im: Img): number {
  const D = im.data, N = im.width * im.height, pas = Math.max(1, Math.floor(N / 200_000));
  let o = 0, n = 0;
  for (let i = 0; i < N; i += pas) {
    const k = 4 * i; if (D[k + 3] < 128) continue; n++;
    const r = D[k], g = D[k + 1], b = D[k + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx !== r || mx < 178 || (mx - mn) / mx < 0.6) continue;
    const h = 60 * (g - b) / (mx - mn);
    if (h >= 12 && h <= 38) o++;
  }
  return n ? o / n : 0;
}
// emballage de la marque visible : photo écartée
export const SEUIL_ORANGE = 0.05;

// JPEG : codec mozjpeg en WebAssembly, fichier vérifié par empreinte SHA-256
let jpeg: Promise<any> | null = null;
export async function decJpeg(oct: Uint8Array): Promise<Img> {
  jpeg ??= (async () => {
    const r = await fetch("https://cdn.jsdelivr.net/npm/@jsquash/jpeg@1.6.0/codec/dec/mozjpeg_dec.wasm", { signal: AbortSignal.timeout(20_000) });
    const b = new Uint8Array(await r.arrayBuffer());
    const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b))).map((x) => x.toString(16).padStart(2, "0")).join("");
    if (h !== "a7c4b12169817e779ff4af137981393ae924944e167ad1bd95747c9199162d3e") throw new Error("wasm jpeg : empreinte inattendue");
    const m = await WebAssembly.compile(b);
    const { default: f } = await import("npm:@jsquash/jpeg@1.6.0/codec/dec/mozjpeg_dec.js");
    return await f({ noInitialRun: true, instantiateWasm: (i: any, cb: any) => { const x = new WebAssembly.Instance(m, i); cb(x); return x.exports; } });
  })().catch((e) => { jpeg = null; throw e; });
  const r = (await jpeg).decode(oct, true);
  if (!r) throw new Error("décodage JPEG impossible");
  return { data: r.data, width: r.width, height: r.height };
}
