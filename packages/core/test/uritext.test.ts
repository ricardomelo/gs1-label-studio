import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import {
  labelFor, labelSvg, layoutLabel, printFileFor, syntaxEngine, URI_TEXT_MM, wrapUri, type LabelDesign, type LabelOptions, type Layout,
  type PrinterLanguage, type SyntaxEngine,
} from "../src/index.ts";
import { textFile } from "./files.ts";
import { MARGIN } from "../src/layout.ts";
import { hriFont } from "./font.ts";

// The GS1 Digital Link URI as text that is not the human readable interpretation (backlog 8.16; General
// Specifications 4.14, rule 3: the URI may be printed near its symbol, the HRI staying the element strings): below
// everything or above it, wrapped to the label's width, the URI unchanged when its lines are joined; the symbol still
// reads.

const font = hriFont();
const URI = "https://id.gs1.org/01/09506000134376/10/B42/21/S12345678?17=271231";
const QR: LabelOptions = {
  symbology: "dl-qrcode", data: URI, hriLines: ["(01)09506000134376", "(10)B42", "(21)S12345678", "(17)271231"], showHri: true,
  environment: "retail", size: 100,
};

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
});

async function reads(options: LabelOptions, layout: Layout) {
  const png = new Resvg(labelSvg(options, layout, font), { fitTo: { mode: "zoom", value: 4 }, background: "#fff" }).render().asPng();
  const results = await readBarcodes(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), { formats: [], textMode: "HRI", tryHarder: true });
  return results.map((r) => `${r.symbologyIdentifier} ${r.text}`);
}

const box = (layout: Layout, from: number, to = layout.texts.length) =>
  layout.texts.slice(from, to).map((t) => ({
    left: t.x, right: t.x + font.textWidth(t.text, t.em), top: t.baseline - (t.em * font.capHeight) / font.unitsPerEm, bottom: t.baseline,
    height: ((t.em * font.capHeight) / font.unitsPerEm) * layout.xMm,
  }));
const symbol = (layout: Layout) => {
  const rects = layout.rects.slice(0, layout.symbolRects);
  return { top: Math.min(...rects.map((r) => r[1])), bottom: Math.max(...rects.map((r) => r[1] + r[3])) };
};

describe("wrapUri", () => {
  it("breaks after / ? & = and #, and a part too long where it fills the line; joined, the URI again", () => {
    const fits = (n: number) => (text: string) => text.length <= n;
    expect(wrapUri("https://id.gs1.org/01/09506000134376?17=271231", fits(20))).toEqual(["https://id.gs1.org/", "01/09506000134376?", "17=271231"]);
    const long = wrapUri(URI, fits(12));
    expect(long.join("")).toBe(URI);
    expect(long.every((l) => l.length <= 12)).toBe(true);
    expect(wrapUri(URI, fits(1000))).toEqual([URI]);
  });
});

describe("the URI as text on a QR code's label", () => {
  it("below everything: under the human readable text, every line within the margins, 2 mm high, the URI whole", async () => {
    const plain = layoutLabel(QR, font);
    const options = { ...QR, uriText: { position: "below" as const } };
    const layout = layoutLabel(options, font);
    const hri = plain.texts.length;
    expect(layout.texts.slice(0, hri)).toEqual(plain.texts);
    const uri = layout.texts.slice(hri);
    expect(uri.length).toBeGreaterThan(1);
    expect(uri.map((t) => t.text).join("")).toBe(URI);
    const lines = box(layout, hri);
    const above = box(layout, 0, hri);
    for (const l of lines) {
      expect(l.top).toBeGreaterThan(Math.max(...above.map((a) => a.bottom)));
      expect(l.left).toBeGreaterThanOrEqual(MARGIN - 1e-9);
      expect(l.right).toBeLessThanOrEqual(layout.width - MARGIN + 1e-9);
      expect(l.height).toBeCloseTo(URI_TEXT_MM, 6);
    }
    expect(layout.width).toBe(plain.width);
    expect(layout.height).toBeGreaterThan(plain.height);
    expect(Math.max(...lines.map((l) => l.bottom))).toBeLessThan(layout.height - MARGIN);
    expect(await reads(options, layout)).toEqual([`]Q1 ${URI}`]);
  });

  it("above everything: the symbol and its text moved down, clear of the URI, at its own height", async () => {
    const plain = layoutLabel(QR, font);
    const options = { ...QR, uriText: { position: "above" as const, heightMm: 3 } };
    const layout = layoutLabel(options, font);
    const hri = plain.texts.length;
    const lines = box(layout, hri);
    expect(lines[0]!.top).toBeCloseTo(MARGIN, 6);
    expect(Math.max(...lines.map((l) => l.bottom))).toBeLessThan(symbol(layout).top - 4); // clear of the quiet zone
    const moved = symbol(layout).top - symbol(plain).top;
    expect(moved).toBeGreaterThan(0);
    expect(layout.texts[0]!.baseline - plain.texts[0]!.baseline).toBeCloseTo(moved, 9);
    expect(lines.every((l) => Math.abs(l.height - 3) < 1e-6)).toBe(true);
    expect(await reads(options, layout)).toEqual([`]Q1 ${URI}`]);
  });

  it("is only a GS1 Digital Link URI's: an element string's symbol has none, and a height out of 2 to 10 mm is refused", () => {
    const dm: LabelOptions = { ...QR, symbology: "gs1-datamatrix", data: "(01)09506000134376(10)B42", uriText: { position: "below" } };
    expect(layoutLabel(dm, font).texts.map((t) => t.text)).toEqual(layoutLabel({ ...dm, uriText: null }, font).texts.map((t) => t.text));
    expect(() => layoutLabel({ ...QR, uriText: { position: "below", heightMm: 1.5 } }, font)).toThrow(/from 2 mm/);
    const dl = layoutLabel({ ...QR, symbology: "dl-datamatrix", uriText: { position: "below" } }, font);
    expect(dl.texts.slice(-3).map((t) => t.text).join("")).toContain("271231");
  });
});

describe("the URI as text in the printer languages", () => {
  let engine: SyntaxEngine;
  beforeAll(async () => {
    engine = await syntaxEngine();
  });
  const DESIGN: LabelDesign = {
    symbology: "dl-qrcode", hri: "full", version: null, error: "m", environment: "retail", size: 100, linear: "none",
    linearSize: null, bearer: "frame", reduction: 0,
  };
  const file = (language: PrinterLanguage, design: LabelDesign) => {
    const identified = engine.parse("(01)09506000134376(10)B42(21)S12345678(17)271231") as never;
    return textFile(printFileFor(language, labelFor(identified, design, font), design, 203));
  };

  // EPL2 and PPLB print no symbol that carries a URI (a QR code on Japanese models only; no Data Matrix)
  it.each([["zpl", "dl-qrcode"], ["tspl", "dl-qrcode"], ["dpl", "dl-qrcode"], ["ppla", "dl-datamatrix"], ["zpl", "dl-datamatrix"]] as const)(
    "%s, %s: the URI's lines after the human readable text, the label taller", (language, symbology) => {
      const design = { ...DESIGN, symbology };
      const plain = file(language, design);
      const below = file(language, { ...design, uriText: { position: "below" } });
      // The URI's host and its last value written once more than in the symbol's data and the element strings
      const count = (text: string, piece: string) => text.split(piece).length - 1;
      expect(count(below, "id.gs1.org/")).toBe(count(plain, "id.gs1.org/") + 1);
      expect(count(below, "271231")).toBe(count(plain, "271231") + 1);
      expect(below.lastIndexOf("271231")).toBeGreaterThan(below.lastIndexOf("(17)"));
      expect(below.length).toBeGreaterThan(plain.length);
    });

  it("zpl: above, the symbol moves down to make room, and the URI's lines are as wrapped, whole once joined", () => {
    const plain = file("zpl", DESIGN);
    const above = file("zpl", { ...DESIGN, uriText: { position: "above", heightMm: 2.5 } });
    const qrAt = (zpl: string) => Number(/\^FO\d+,(\d+)\^BQ/.exec(zpl)![1]);
    expect(qrAt(above)).toBeGreaterThan(qrAt(plain));
    const uriLines = [...above.matchAll(/\^FO\d+,(\d+)\^A0N,(\d+),\d+\^FB\d+,1,0,C\^FD([^^]*)\^FS/g)].filter((m) => !m[3]!.startsWith("("));
    expect(uriLines.map((m) => m[3]).join("")).toBe(URI.replace("/21/S12345678", "/21/S12345678"));
    expect(uriLines.every((m) => Number(m[1]) < qrAt(above))).toBe(true);
    const height = (zpl: string) => Number(/\^LL(\d+)/.exec(zpl)![1]);
    expect(height(above)).toBeGreaterThan(height(plain));
  });
});
