// Décodage / encodage WebP (codecs libwebp compilés en WebAssembly, paquet @jsquash/webp à version fixe).
// Les fichiers .wasm sont téléchargés depuis jsDelivr et vérifiés par empreinte SHA-256 avant compilation :
// un fichier modifié en route est refusé.
const VERSION = "1.4.0";
const CDN = `https://cdn.jsdelivr.net/npm/@jsquash/webp@${VERSION}/codec`;
const WASM = {
  dec: { url: `${CDN}/dec/webp_dec.wasm`, sha: "30fb52fa2a80166d25ba7debf902218904ba1f05ccce9f959f722beff9e2f344" },
  enc: { url: `${CDN}/enc/webp_enc_simd.wasm`, sha: "39c279269ec1163b987b6d69749458e3d5b03b9585f58b6ca5455b76b504a305" },
};
export type Image = { data: Uint8ClampedArray; width: number; height: number };

async function wasm(w: { url: string; sha: string }): Promise<WebAssembly.Module> {
  const r = await fetch(w.url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`wasm HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b))).map((x) => x.toString(16).padStart(2, "0")).join("");
  if (h !== w.sha) throw new Error("wasm : empreinte inattendue, refusé");
  return await WebAssembly.compile(b);
}
function module(fabrique: any, m: WebAssembly.Module) {
  return fabrique({
    noInitialRun: true,
    instantiateWasm: (imports: any, cb: (i: WebAssembly.Instance) => void) => { const i = new WebAssembly.Instance(m, imports); cb(i); return i.exports; },
  });
}
let codecs: Promise<{ dec: any; enc: any }> | null = null;
function charger() {
  codecs ??= (async () => {
    const [{ default: fd }, { default: fe }, md, me] = await Promise.all([
      import("npm:@jsquash/webp@1.4.0/codec/dec/webp_dec.js"),
      import("npm:@jsquash/webp@1.4.0/codec/enc/webp_enc_simd.js"),
      wasm(WASM.dec), wasm(WASM.enc),
    ]);
    return { dec: await module(fd, md), enc: await module(fe, me) };
  })().catch((e) => { codecs = null; throw e; });
  return codecs;
}
export async function decoder(oct: Uint8Array): Promise<Image> {
  const { dec } = await charger();
  const r = dec.decode(oct);
  if (!r) throw new Error("décodage WebP impossible");
  return { data: r.data, width: r.width, height: r.height };
}
export async function encoder(img: Image, qualite = 88): Promise<Uint8Array> {
  const { enc } = await charger();
  const o = {
    quality: qualite, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0,
    filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0,
    alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0,
    thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0,
  };
  const r = enc.encode(img.data, img.width, img.height, o);
  if (!r) throw new Error("encodage WebP impossible");
  return new Uint8Array(r.buffer ?? r);
}
