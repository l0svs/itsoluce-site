// Décodage WebP (codec libwebp compilé en WebAssembly, paquet @jsquash/webp à version fixe).
// Le fichier .wasm est téléchargé depuis jsDelivr et vérifié par empreinte SHA-256 avant compilation :
// un fichier modifié en route est refusé.
const VERSION = "1.4.0";
const CDN = `https://cdn.jsdelivr.net/npm/@jsquash/webp@${VERSION}/codec`;
const WASM = {
  dec: { url: `${CDN}/dec/webp_dec.wasm`, sha: "30fb52fa2a80166d25ba7debf902218904ba1f05ccce9f959f722beff9e2f344" },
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
let codecs: Promise<{ dec: any }> | null = null;
function charger() {
  codecs ??= (async () => {
    const [{ default: fd }, md] = await Promise.all([
      import("npm:@jsquash/webp@1.4.0/codec/dec/webp_dec.js"),
      wasm(WASM.dec),
    ]);
    return { dec: await module(fd, md) };
  })().catch((e) => { codecs = null; throw e; });
  return codecs;
}
export async function decoder(oct: Uint8Array): Promise<Image> {
  const { dec } = await charger();
  const r = dec.decode(oct);
  if (!r) throw new Error("décodage WebP impossible");
  return { data: r.data, width: r.width, height: r.height };
}
