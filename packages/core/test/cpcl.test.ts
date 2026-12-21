import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { lz_render_lang } from "@goodboy008/labelize-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { hriFont } from "./font.ts";
import { GRAPHICS, WITH_LOGO } from "./fixtures/graphics.ts";
import { decodePng, drawnBox } from "./png.ts";
import {
  cpclLabel,
  cpclPage,
  cpclTestLabel,
  CpclUnsupportedError,
  designLabel,
  finishedPrintFile,
  GENERIC_PROFILES,
  logisticLabel,
  logisticPage,
  PRINTER_LANGUAGES,
  printLabel,
  printPageFor,
  printTestLabel,
  profileProblem,
  snapToDots,
  specificationFor,
  syntaxEngine,
  type DesignPage,
  type Identified,
  type SymbologyId,
} from "../src/index.ts";

// CPCL, Zebra's portable printers' language (backlog 8.31), with the printer's own commands (ADR 0002), rendered by
// Labelize 1.14.0, an open-source emulator (MIT; not a printer, and not the printers' firmware), at 203 dpi, and read
// back by ZXing: the symbology identifier and the data, as the other languages are. What Labelize does not print as
// Zebra's CPCL guide for Link-OS printers says is refused; the refusals are tested below.

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
});

const DPI = 203;

/** Labelize's PNG of a CPCL file, the label's dots at 203 dpi (8 dots a millimetre, as Labelize takes it). */
function render(file: string, widthDots: number, heightDots: number): Uint8Array {
  const mm = (dots: number) => (dots / DPI) * 25.4;
  return lz_render_lang(Uint8Array.from(file, (c) => c.charCodeAt(0)), mm(widthDots), mm(heightDots), 8, false, false, "cpcl");
}

async function reads(png: Uint8Array): Promise<string[]> {
  const results = await readBarcodes(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), {
    formats: [], textMode: "HRI", tryHarder: true, maxNumberOfSymbols: 4,
  });
  return results.map((r) => `${r.symbologyIdentifier} ${r.text}`).sort();
}

function options(xMm: number) {
  const { dots } = snapToDots(xMm, DPI);
  const margin = 15 * dots;
  return {
    x: margin, y: margin, dotsPerModule: dots, barHeightDots: Math.round((22.85 / 25.4) * DPI), dpi: DPI,
    widthDots: Math.round(4 * DPI), heightDots: Math.round(2.5 * DPI), hri: true,
  };
}

const CASES: [SymbologyId, string, number, string][] = [
  ["ean13", "9506000134352", 0.33, "]E0 9506000134352"],
  ["ean8", "95012346", 0.33, "]E4 95012346"],
  ["upca", "614141000036", 0.33, "]E0 0614141000036"],
  ["upce", "01234565", 0.33, "]E0 0012345000065"],
  ["itf14", "19506000134359", 0.5, "]I1 19506000134359"],
  ["gs1-128", "(00)106141411234567897", 0.495, "]C1 (00)106141411234567897"],
  ["dl-datamatrix", "https://id.gs1.org/01/09506000134352/10/ABC_123", 0.495, "]d1 https://id.gs1.org/01/09506000134352/10/ABC_123"],
  ["dl-qrcode", "https://id.gs1.org/01/09506000134352/10/A,B", 0.495, "]Q1 https://id.gs1.org/01/09506000134352/10/A,B"],
];

describe("CPCL rendered by Labelize and read back", () => {
  it.each(CASES)("%s %s at %s mm", async (symbology, data, xMm, read) => {
    const o = options(xMm);
    const file = cpclLabel(symbology, data, o);
    expect(file.startsWith(`! 0 200 200 ${o.heightDots} 1\r\nPAGE-WIDTH ${o.widthDots}\r\n`)).toBe(true);
    expect(file.endsWith("\r\nSETMAG 0 0\r\nPRINT\r\n")).toBe(true);
    expect(printLabel("cpcl", symbology, data, o)).toBe(file);
    expect(await reads(render(file, o.widthDots, o.heightDots))).toEqual([read]);
  });

  it("writes each symbol with the guide's command", () => {
    const o = { ...options(0.495), hri: false };
    expect(cpclLabel("ean13", "9506000134352", o)).toContain(`\r\nBARCODE EAN13 4 1 ${o.barHeightDots} 60 60 950600013435\r\n`);
    expect(cpclLabel("upce", "01234565", o)).toContain(" 60 60 0123456\r\n");
    expect(cpclLabel("itf14", "19506000134359", o)).toContain(`\r\nBARCODE I2OF5 4 3 ${o.barHeightDots} 60 60 19506000134359\r\n`);
    expect(cpclLabel("gs1-128", "(00)106141411234567897", o)).toContain(" 60 60 00106141411234567897\r\n");
    expect(cpclLabel("dl-datamatrix", "https://example.com/a_b", o)).toMatch(/\r\nB DATAMATRIX 60 60 H 4 S 200 C (\d+) R \1\r\nhttps:\/\/example\.com\/a__b\r\nENDDATAMATRIX\r\n/);
    expect(cpclLabel("dl-qrcode", "https://example.com/", { ...o, qrError: "H" })).toContain("\r\nB QR 60 60 M 2 U 4\r\nHA,https://example.com/\r\nENDQR\r\n");
  });

  // Every symbol starts where the label's layout puts it: Labelize draws each from its x, y, the QR code without the
  // quiet zone, as the guide places them
  it.each(["ean13", "upce", "itf14", "gs1-128", "dl-datamatrix", "dl-qrcode"] as const)("%s starts at the layout's corner", (symbology) => {
    const o = { ...options(0.495), hri: false };
    const data = { ean13: "9506000134352", upce: "01234565", itf14: "19506000134359", "gs1-128": "(00)106141411234567897" }[symbology as string]
      ?? "https://id.gs1.org/01/09506000134352";
    const { grey, width } = decodePng(render(cpclLabel(symbology, data, o), o.widthDots, o.heightDots));
    let [left, top] = [Infinity, Infinity];
    grey.forEach((value, index) => {
      if (value >= 128) return;
      left = Math.min(left, index % width);
      top = Math.min(top, Math.floor(index / width));
    });
    expect([left, top]).toEqual([o.x, o.y]);
  });

  it.each(["frame", "bars"] as const)("ITF-14 with its bearer %s, read back", async (kind) => {
    const o = { ...options(0.5), bearer: { kind, thicknessDots: kind === "frame" ? 39 : 8 }, x: 150, y: 120 };
    const file = cpclLabel("itf14", "19506000134359", o);
    expect(file.match(/\r\nBOX /g)).toHaveLength(kind === "frame" ? 1 : 2);
    const png = render(file, o.widthDots, o.heightDots);
    expect(await reads(png)).toEqual(["]I1 19506000134359"]);
    // The bearer's top edge and thickness to the dot, in the quiet zone left of the bars
    const { grey, width } = decodePng(png);
    const dark = (x: number, y: number) => grey[y * width + x]! < 128;
    const x = o.x - 5;
    let y = o.y - 60;
    while (!dark(x, y)) y++;
    let t = 0;
    while (dark(x, y + t)) t++;
    expect([y, t]).toEqual([o.y - o.bearer.thicknessDots, o.bearer.thicknessDots]);
  });

  it("prints the test label: the symbol, the ruler and the notes", async () => {
    const o = options(0.33);
    const file = cpclTestLabel("ean13", "9506000134352", o, ["Test label", "203 dpi, 2 dots a module"]);
    expect(printTestLabel("cpcl", "ean13", "9506000134352", o, ["Test label", "203 dpi, 2 dots a module"])).toBe(file);
    expect(file).toContain("TEXT 7 0 ");
    // The ruler's words centred over its 400 dots by font 7's 12 dots a character
    const [, m, x] = /\r\nSETMAG (\d+) \1\r\nTEXT 7 0 (\d+) \d+ 50 mm: measure this line\r\n/.exec(file)!.map(Number);
    expect(x).toBe(o.x + Math.round((400 - 24 * 12 * m!) / 2));
    const height = Number(/^! 0 200 200 (\d+) 1/.exec(file)![1]);
    expect(height).toBeGreaterThan(o.heightDots);
    const png = render(file, o.widthDots, height);
    expect(await reads(png)).toEqual(["]E0 9506000134352"]);
    // The ruler's line: 50 mm, 400 dots at 8 a millimetre
    const { grey, width } = decodePng(png);
    const row = o.heightDots + Math.round((5 / 25.4) * DPI);
    let run = 0;
    let best = 0;
    for (let x = 0; x < width; x++) {
      run = grey[row * width + x]! < 128 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    expect(best).toBe(Math.round((50 / 25.4) * DPI));
  });

  it("refuses what no test has read back, with the reason", () => {
    const o = options(0.495);
    const refused = (symbology: SymbologyId, data: string, more = {}) => () => cpclLabel(symbology, data, { ...o, ...more });
    expect(refused("gs1-datamatrix", "(01)09506000134352(10)ABC")).toThrow(CpclUnsupportedError);
    expect(refused("gs1-datamatrix", "(01)09506000134352(10)ABC")).toThrow(/FNC1 as _1, which Labelize[^]*take ZPL as well/);
    expect(refused("gs1-qrcode", "(01)09506000134352")).toThrow(/no FNC1/);
    expect(refused("gs1-128", "(01)09506000134352(10)ABC")).toThrow(/SSCC \(00\) alone/);
    expect(refused("gs1-128", "(01)09506000134352")).toThrow(/SSCC \(00\) alone/);
    expect(refused("gs1-128", "(00)106141411234567897", { parts: ["(00)106141411234567897", "(01)09506000134352"] })).toThrow(/SSCC \(00\) alone/);
    expect(refused("databar-omni", "(01)09506000134352")).toThrow(/RSS bar code is not offered yet for GS1 DataBar/);
    expect(refused("dl-qrcode", "https://example.com/", { qrMode: "byte" })).toThrow(/automatic mode/);
    expect(refused("ean13", "9506000134352", { turned: { rotation: 90, width: 190, height: 100 } })).toThrow(/upright/);
    expect(refused("ean13", "9506000134352", { dpi: 300 })).toThrow(/203 dpi/);
    expect(refused("ean13", "9506000134353")).toThrow(); // the data is checked: a wrong check digit
  });
});

describe("CPCL: a label of one's own, the GS1 Logistic Label and a finished label", () => {
  const parsed = async (elementString: string) => (await syntaxEngine()).parse(elementString) as Identified;

  it("draws the page's lines and boxes where the page puts them, its symbols read back", async () => {
    const designed = designLabel(GRAPHICS, await parsed("(01)09506000134376(10)B42"), hriFont(), { environment: "distribution" });
    const printed = printPageFor(designed, DPI);
    const file = cpclPage(printed);
    expect(file.match(/^BOX \d/gm)).toHaveLength(printed.boxes.length);
    const png = render(file, printed.widthDots, printed.heightDots);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    const dark = (x: number, y: number) => grey[y * width + x]! < 128;
    for (const b of printed.boxes) {
      const drawn = drawnBox(dark, b);
      const filled = b.thickness >= Math.min(b.width, b.height);
      expect([drawn.x, drawn.y, drawn.width, drawn.height, filled ? b.thickness : drawn.thickness]).toEqual([b.x, b.y, b.width, b.height, b.thickness]);
    }
  });

  it("prints an image dot for dot with EG, the symbol beside it read back", async () => {
    const page = { ...WITH_LOGO, elements: WITH_LOGO.elements.map((e) => (e.kind === "image" ? { ...e, widthMm: 39.5 } : e)) } as DesignPage;
    const designed = designLabel(page, await parsed("(01)09506000134376(10)B42"), hriFont(), { environment: "distribution" });
    expect(designed.problems).toEqual([]);
    const printed = printPageFor(designed, DPI);
    const file = cpclPage(printed);
    const { x, y, bitmap } = printed.images![0]!;
    expect(file).toContain(`\r\nEG ${Math.ceil(bitmap.width / 8)} ${bitmap.height} ${x} ${y} `);
    const png = render(file, printed.widthDots, printed.heightDots);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    let differ = 0;
    for (let i = 0; i < bitmap.width * bitmap.height; i++) {
      const dark = grey[(y + Math.floor(i / bitmap.width)) * width + x + (i % bitmap.width)]! < 128;
      if (Number(dark) !== bitmap.dark[i]) differ++;
    }
    expect(differ).toBe(0);
    expect(bitmap.dark.reduce((a, b) => a + b, 0)).toBeGreaterThan(1000);
    // Nothing printed in the spare dots right of the image (its last byte's)
    const spare = 8 * Math.ceil(bitmap.width / 8) - bitmap.width;
    expect(spare).toBeGreaterThan(0);
    for (let row = 0; row < bitmap.height; row++) {
      for (let s = 0; s < spare; s++) expect(grey[(y + row) * width + x + bitmap.width + s]! >= 128).toBe(true);
    }
  });

  it.each([2.2, 4, 7])("writes a line of text %s mm high: its capitals where the page puts them, as high as fits its width", async (heightMm) => {
    const page: DesignPage = { widthMm: 80, heightMm: 40, elements: [{ id: "t", kind: "text", text: "EXP {10}", heightMm, xMm: 10, yMm: 10 }] };
    const designed = designLabel(page, await parsed("(01)09506000134376(10)B42"), hriFont(), { environment: "distribution" });
    const printed = printPageFor(designed, DPI);
    const file = cpclPage(printed);
    expect(file).toMatch(/\r\nSETMAG (\d+) \1\r\nTEXT 7 0 \d+ \d+ EXP B42\r\n/);
    const { grey, width } = decodePng(render(file, printed.widthDots, printed.heightDots));
    let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
    grey.forEach((value, index) => {
      if (value >= 128) return;
      const [x, y] = [index % width, Math.floor(index / width)];
      [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
    });
    const t = printed.texts[0]!;
    expect(Math.abs(top - t.y)).toBeLessThanOrEqual(1);
    expect(left - t.x).toBeGreaterThanOrEqual(0);
    const multiplier = Number(/SETMAG (\d+)/.exec(file)![1]);
    expect(left - t.x).toBeLessThanOrEqual(2 * multiplier); // the letter's side bearing
    // Font 7's cells are whole multiples of 24 dots: the capitals as high as the nearest multiple gives
    expect(Math.abs(bottom + 1 - top - 13 * multiplier)).toBeLessThanOrEqual(1);
    // ...or the largest whose 12 dots a character keep the line within the width the page gives it
    const within = Math.abs(13 * multiplier - t.heightDots) / t.heightDots <= (heightMm < 3 ? 0.35 : 0.2);
    expect(within || [...t.text].length * 12 * (multiplier + 1) > t.widthDots).toBe(true);
    expect([...t.text].length * 12 * multiplier).toBeLessThanOrEqual(t.widthDots);
    expect(right).toBeLessThan(t.x + t.widthDots + 12 * multiplier);
  });

  it("refuses a turned element on a page", async () => {
    const page: DesignPage = { widthMm: 80, heightMm: 40, elements: [{ id: "t", kind: "text", text: "EXP {10}", heightMm: 3, rotation: 90, xMm: 10, yMm: 10 }] };
    const designed = designLabel(page, await parsed("(01)09506000134376(10)B42"), hriFont(), { environment: "distribution" });
    expect(() => cpclPage(printPageFor(designed, DPI))).toThrow(/upright/);
  });

  it("prints the GS1 Logistic Label of an SSCC, every symbol read back", async () => {
    const sscc = "(00)106141411234567897";
    const uri = "https://id.gs1.org/00/106141411234567897";
    const label = logisticLabel({
      elementString: sscc, size: "a5", spec: specificationFor(5, "gs1-128")!, table: 5, percent: 100,
      from: ["Dal Giardino S.p.A."], to: ["Supermarket DC 12"], twoD: { symbology: "dl-datamatrix", data: uri },
    }, hriFont());
    const page = logisticPage(label, DPI, snapToDots(0.495, DPI).dots);
    const file = cpclPage(page);
    expect(file).toMatch(/\r\nBARCODE UCCEAN128 4 1 \d+ \d+ \d+ 00106141411234567897\r\n/);
    expect(file).toContain("Supermarket DC 12");
    expect(await reads(render(file, page.widthDots, page.heightDots))).toEqual([`]C1 ${sscc}`, `]d1 ${uri}`].sort());
  });

  it("writes a finished label as one EG graphic", () => {
    const bitmap = { width: 20, height: 2, dark: Uint8Array.from({ length: 40 }, (_, i) => Number(i % 20 < 4)) };
    const file = finishedPrintFile(bitmap, DPI, "cpcl") as string;
    expect(file).toContain("\r\nEG 3 2 0 0 F00000F00000\r\n");
  });

  it("names the language and its profiles: Zebra's portable printers at 203 dpi, 48, 72 and 104 mm wide", () => {
    expect(PRINTER_LANGUAGES.cpcl).toMatchObject({ name: "CPCL", extension: "cpcl", checkedWith: "Labelize", templates: false });
    const profiles = GENERIC_PROFILES.filter((p) => p.language === "cpcl");
    expect(profiles.map((p) => [p.id, p.dpi, p.widthMm])).toEqual([["cpcl-203-2in", 203, 48], ["cpcl-203-3in", 203, 72], ["cpcl-203-4in", 203, 104]]);
    expect(profileProblem({ name: "ZQ520", dpi: 203, widthMm: 104, language: "cpcl" })).toBeNull();
  });
});
