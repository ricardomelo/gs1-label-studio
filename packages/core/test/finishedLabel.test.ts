import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import {
  finishedBitmap,
  finishedPrintFile,
  finishedProblem,
  labelDots,
  labelFor,
  labelPixels,
  syntaxEngine,
  zplCodes,
  type Bitmap,
  type GreyImage,
  type LabelDesign,
  type SyntaxEngine,
} from "../src/index.ts";
import { hriFont } from "./font.ts";

// A finished label's picture laid on the printer's dots (backlog 8.25): every barcode read by ZXing in the picture and
// again in the dots at 203 and 300 dpi; a picture shrunk until its modules fall between dots refused; the dots written
// as each language's graphic. Labelary prints the ZPL in labelary.test.ts.

const font = hriFont();
let engine: SyntaxEngine;
beforeAll(async () => {
  engine = await syntaxEngine();
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
});

async function reads(width: number, height: number, grey: (i: number) => number): Promise<string[]> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([grey(i), grey(i), grey(i), 255], i * 4);
  const results = await readBarcodes({ width, height, data, colorSpace: "srgb" } as ImageData, { formats: [], textMode: "HRI", tryHarder: true, maxNumberOfSymbols: 4 });
  return results.map((r) => `${r.symbologyIdentifier} ${r.text}`).sort();
}
const pictureReads = (image: GreyImage) => reads(image.width, image.height, (i) => image.grey[i]!);
const dotReads = (bitmap: Bitmap) => {
  // A quiet border of white dots around the label, as the printer's paper gives
  const m = 20;
  const [w, h] = [bitmap.width + 2 * m, bitmap.height + 2 * m];
  return reads(w, h, (i) => {
    const [x, y] = [(i % w) - m, Math.floor(i / w) - m];
    return x >= 0 && y >= 0 && x < bitmap.width && y < bitmap.height && bitmap.dark[y * bitmap.width + x] ? 0 : 255;
  });
};

const DM: LabelDesign = {
  symbology: "gs1-datamatrix", hri: "full", version: null, error: "m", environment: "healthcare", size: 100, linear: "none",
  linearSize: null, bearer: "frame", reduction: 0,
};
const QR: LabelDesign = { ...DM, symbology: "dl-qrcode", environment: "retail", linear: "auto" };

/** A finished label as another program would export it: the studio's drawing at 12 pixels a module, and its size. */
function finished(design: LabelDesign, elementString: string) {
  const { layout } = labelFor(engine.parse(elementString) as never, design, font);
  const image = labelPixels(layout, font, 12);
  return { image, widthMm: layout.width * layout.xMm, heightMm: layout.height * layout.xMm };
}

describe("a finished label on the printer's dots", () => {
  it("reads the same in the dots at 203 and 300 dpi as in the picture", async () => {
    for (const [design, data] of [[DM, "(01)09506000134376(17)271231(10)B42(21)S1"], [QR, "(01)09506000134376(10)B42"]] as const) {
      const { image, widthMm, heightMm } = finished(design, data);
      const before = await pictureReads(image);
      expect(before.length).toBe(design === QR ? 2 : 1);
      for (const dpi of [203, 300]) {
        const [w, h] = labelDots(widthMm, heightMm, dpi);
        const dots = finishedBitmap(image, w, h);
        expect([dots.width, dots.height]).toEqual([w, h]);
        const after = await dotReads(dots);
        expect(after, `${design.symbology} at ${dpi} dpi`).toEqual(before);
        expect(finishedProblem(before, after)).toBeNull();
      }
    }
  });

  it("is refused when a barcode no longer reads the same in the dots, or none was read", async () => {
    const { image, widthMm, heightMm } = finished(DM, "(01)09506000134376(17)271231(10)B42(21)S1");
    const before = await pictureReads(image);
    // A quarter of the size at 203 dpi: about a dot a module, too few
    const [w, h] = labelDots(widthMm / 4, heightMm / 4, 203);
    const after = await dotReads(finishedBitmap(image, w, h));
    expect(after).not.toEqual(before);
    expect(finishedProblem(before, after)).toMatch(/^At the printer's resolution this barcode no longer reads the same: \]d2 /);
    expect(finishedProblem(["]C1 a", "]E0 b"], [])).toMatch(/^At the printer's resolution 2 barcodes no longer read the same: \]C1 a; \]E0 b\./);
    expect(finishedProblem([], ["]C1 a"])).toMatch(/No barcode was read in the picture/);
    expect(finishedProblem(["]C1 a"], ["]C1 a", "]E0 b"])).toBeNull();
  });

  it("averages the picture over each dot, dark below the threshold", () => {
    // 4 × 2 pixels on 2 × 1 dots: the left dot covers 0, 255, 255, 255 (191.25 on average: light), the right 0, 0, 0, 255
    const image: GreyImage = { width: 4, height: 2, grey: Uint8Array.from([0, 255, 0, 0, 255, 255, 0, 255]) };
    expect([...finishedBitmap(image, 2, 1).dark]).toEqual([0, 1]);
    expect([...finishedBitmap(image, 2, 1, 192).dark]).toEqual([1, 1]);
    // Upscaled: each pixel over several dots
    expect([...finishedBitmap({ width: 2, height: 1, grey: Uint8Array.from([0, 255]) }, 4, 2).dark]).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
    // A third of a pixel each: the middle dot halves two pixels
    expect([...finishedBitmap({ width: 2, height: 1, grey: Uint8Array.from([0, 200]) }, 3, 1).dark]).toEqual([1, 1, 0]);
    // Exactly the threshold is light
    expect([...finishedBitmap({ width: 1, height: 1, grey: Uint8Array.from([128]) }, 1, 1).dark]).toEqual([0]);
    // Down a column, each pixel weighted by how much of the dot it covers: 0, 0 | ½ of 0, 255 → dark, light (170)
    expect([...finishedBitmap({ width: 1, height: 3, grey: Uint8Array.from([0, 0, 255]) }, 1, 2).dark]).toEqual([1, 0]);
    expect(() => finishedBitmap({ width: 0, height: 0, grey: new Uint8Array() }, 1, 1)).toThrow(/no pixels/);
    expect(() => finishedBitmap(image, 7201, 10)).toThrow(/from 1 to 7200 dots/);
    expect(() => finishedBitmap(image, 1.5, 10)).toThrow(/from 1 to 7200 dots/);
    expect(labelDots(100, 50, 203)).toEqual([799, 400]);
    expect(labelDots(25.4, 25.4, 300)).toEqual([300, 300]);
    expect(labelDots(10, 10, 203)).toEqual([80, 80]); // 79.9 dots, the nearest whole
  });

  it("is written as each language's graphic covering the label", () => {
    const bitmap: Bitmap = { width: 16, height: 2, dark: Uint8Array.from([...Array(16).fill(1), ...Array(16).fill(0)]) };
    const zpl = finishedPrintFile(bitmap, 203, "zpl") as string;
    expect(zpl).toMatch(/\^PW16\b/);
    expect(zpl).toMatch(/\^FO0,0\^GFA,4,4,2,/);
    expect(zplCodes(zpl)).toEqual([]);
    const text = (file: string | Uint8Array) => (typeof file === "string" ? file : new TextDecoder("latin1").decode(file));
    expect(text(finishedPrintFile(bitmap, 203, "tspl"))).toMatch(/BITMAP 0,0,2,2,0,/);
    expect(text(finishedPrintFile(bitmap, 203, "epl2"))).toMatch(/GW0,0,2,2,/);
    expect(text(finishedPrintFile(bitmap, 203, "pplb"))).toMatch(/GW0,0,2,2,/);
    // DPL and PPLA print an image only from the printer's memory, which no emulator has shown: refused (ADR 0002)
    for (const language of ["dpl", "ppla"] as const) expect(() => finishedPrintFile(bitmap, 203, language)).toThrow(/an image is not offered in DPL yet/);
  });
});
