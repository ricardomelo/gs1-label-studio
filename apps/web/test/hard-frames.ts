import { encode, toSvg, type DecodedSymbol } from "@gs1-label-studio/core";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Box, Decode, Pixels } from "../src/frames.ts";

// Hard camera frames for backlog 8.9 (frames.test.ts and camera-bench.test.ts): a GS1 symbol the core draws, rendered
// at a given number of pixels per module and placed in a 1920 × 1080 frame made hard the way a phone's picture is
// (small, blurred, low contrast, a shadow with noise, tilted, curved, rotated, off-centre), with the box a detector
// would give around it. ZXing (zxing-wasm, as the worker) reads them in Node.

const coreRequire = createRequire(new URL("../../../packages/core/package.json", import.meta.url));
type Rendered = { pixels: Uint8Array; width: number; height: number };
const { Resvg } = coreRequire("@resvg/resvg-js") as { Resvg: new (svg: string, options: object) => { render(): Rendered } };
const webRequire = createRequire(import.meta.url);

export const W = 1920;
export const H = 1080;

/** The five symbols of the bench: what a person points a phone at. */
export const SYMBOLS: [string, string][] = [
  ["ean13", "9506000134352"],
  ["gs1-128", "(01)09506000134352(17)271231(10)ABC123"],
  ["gs1-datamatrix", "(01)09506000134352(17)271231(10)ABC123(21)XYZ987654"],
  ["dl-qrcode", "https://id.gs1.org/01/09506000134352/10/ABC123?17=271231"],
  ["databar-omni", "(01)09506000134352"],
];

/** How a frame is made hard. */
export interface Hardness {
  tilt?: number;
  curve?: number;
  rot?: number;
  offX?: number;
  offY?: number;
  lo?: number;
  hi?: number;
  grad?: number;
  noise?: number;
  blur?: number;
}

/** The bench's twelve cases: a name, the pixels per module, how hard. */
export const CASES: [string, number, Hardness][] = [
  ["clean 3px", 3, {}],
  ["small 1.6px", 1.6, {}],
  ["small 1.2px", 1.2, {}],
  ["blur r1 @3px", 3, { blur: 1 }],
  ["blur r2 @5px", 5, { blur: 2 }],
  ["low contrast", 3, { lo: 95, hi: 150 }],
  ["shadow+noise", 2.5, { grad: 0.7, noise: 25 }],
  ["tilt 0.6", 3, { tilt: 0.6 }],
  ["curved 0.8", 3, { curve: 0.8 }],
  ["rotated 35°", 2.5, { rot: 35 }],
  ["off-centre", 2, { offX: 600, offY: 250 }],
  ["small+blur", 2, { blur: 1 }],
];

let ready: Promise<typeof import("zxing-wasm/reader")> | null = null;

/** ZXing as the worker runs it, harder or not, up to 16 symbols, valid ones only. */
export const zxing: Decode = async (image, harder) => {
  ready ??= (async () => {
    const reader = (await import("zxing-wasm/reader")) as typeof import("zxing-wasm/reader");
    await reader.prepareZXingModule({ overrides: { wasmBinary: readFileSync(webRequire.resolve("zxing-wasm/reader/zxing_reader.wasm")) }, fireImmediately: true });
    return reader;
  })();
  const { readBarcodes } = await ready;
  const pixels = { data: image.data, width: image.width, height: image.height, colorSpace: "srgb" } as unknown as ImageData;
  const results = await readBarcodes(pixels, { formats: [], textMode: "Plain", tryHarder: harder, maxNumberOfSymbols: 16 });
  return results.filter((r) => r.isValid).map((r): DecodedSymbol => ({ format: r.format, symbologyIdentifier: r.symbologyIdentifier, bytes: r.bytes, position: r.position }));
};

/** A symbol rendered at the pixels per module asked, grey levels in RGBA. */
function raster(symbology: string, data: string, pxPerModule: number): Pixels {
  const svg = toSvg(encode(symbology as never, data), { xMm: 1, quietZone: 1 } as never);
  const r = new Resvg(svg, { fitTo: { mode: "zoom", value: pxPerModule / (96 / 25.4) }, background: "#fff" }).render();
  return { data: new Uint8ClampedArray(r.pixels), width: r.width, height: r.height };
}

function sample(im: Pixels, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= im.width - 1 || y >= im.height - 1) return -1;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const g = (xx: number, yy: number) => im.data[(yy * im.width + xx) * 4]!;
  return g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) + g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
}

function boxBlur(src: Float32Array, r: number): Float32Array {
  let a = src;
  for (let pass = 0; pass < 3; pass++) {
    const b = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))]!;
      for (let x = 0; x < W; x++) {
        b[y * W + x] = s / (2 * r + 1);
        s += a[y * W + Math.min(W - 1, x + r + 1)]! - a[y * W + Math.max(0, x - r)]!;
      }
    }
    const c = new Float32Array(W * H);
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[Math.min(H - 1, Math.max(0, y)) * W + x]!;
      for (let y = 0; y < H; y++) {
        c[y * W + x] = s / (2 * r + 1);
        s += b[Math.min(H - 1, y + r + 1) * W + x]! - b[Math.max(0, y - r) * W + x]!;
      }
    }
    a = c;
  }
  return a;
}

/** A hard frame of one symbol, and the box a detector would give around it. */
export function hardFrame(symbology: string, data: string, pxPerModule: number, o: Hardness, seed = 7): { frame: Pixels; box: Box } {
  const sym = raster(symbology, data, pxPerModule);
  const out = new Float32Array(W * H);
  const cx = W / 2 + (o.offX ?? 0);
  const cy = H / 2 + (o.offY ?? 0);
  const rot = ((o.rot ?? 0) * Math.PI) / 180;
  const tilt = o.tilt ?? 0;
  const curve = o.curve ?? 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const z = 1 + tilt * ((x - cx) / W);
      const dx = (x - cx) * z;
      const dy = (y - cy) * z;
      let u = dx * Math.cos(rot) + dy * Math.sin(rot);
      const v = -dx * Math.sin(rot) + dy * Math.cos(rot);
      if (curve) {
        const R = sym.width / (2 * curve);
        u = Math.asin(Math.max(-0.999, Math.min(0.999, u / R))) * R;
      }
      const s = sample(sym, u + sym.width / 2, v + sym.height / 2);
      out[y * W + x] = s < 0 ? 170 : s;
    }
  const px = o.blur ? boxBlur(out, Math.round(o.blur)) : out;
  const frame = new Uint8ClampedArray(W * H * 4);
  const lo = o.lo ?? 0;
  const hi = o.hi ?? 255;
  let state = seed;
  const rnd = () => (state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < W * H; i++) {
    let g = lo + (px[i]! / 255) * (hi - lo);
    if (o.grad) g *= 1 - o.grad * ((i % W) / W);
    if (o.noise) g += (rnd() - 0.5) * 2 * o.noise;
    frame[i * 4] = frame[i * 4 + 1] = frame[i * 4 + 2] = g;
    frame[i * 4 + 3] = 255;
  }
  // The box a detector gives: around the symbol as placed, roughly (a rotation widens it)
  const turned = o.rot ? Math.abs(Math.sin(rot)) : 0;
  const w = sym.width * (1 + Math.abs(tilt)) + sym.height * turned;
  const h = sym.height + sym.width * turned;
  return { frame: { data: frame, width: W, height: H }, box: { x: cx - w / 2, y: cy - h / 2, width: w, height: h } };
}

/** A frame scaled down so that its longest side is the one given (area average), as the camera's canvas does. */
export function scaled(im: Pixels, side: number): Pixels {
  const k = Math.min(1, side / Math.max(im.width, im.height));
  const w = Math.round(im.width * k);
  const h = Math.round(im.height * k);
  if (k === 1) return im;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx0 = Math.floor(x / k);
      const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) / k));
      const sy0 = Math.floor(y / k);
      const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) / k));
      let s = 0;
      let n = 0;
      for (let yy = sy0; yy < sy1; yy++)
        for (let xx = sx0; xx < sx1; xx++) {
          s += im.data[(yy * im.width + xx) * 4]!;
          n++;
        }
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = s / n;
      d[i + 3] = 255;
    }
  return { data: d, width: w, height: h };
}
