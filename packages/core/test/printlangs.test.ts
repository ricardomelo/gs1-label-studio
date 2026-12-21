import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { lz_render_lang } from "@goodboy008/labelize-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { hriFont } from "./font.ts";
import { GRAPHICS, logo, WITH_LOGO } from "./fixtures/graphics.ts";
import { textFile } from "./files.ts";
import { decodePng, drawnBox } from "./png.ts";
import {
  dplLabel,
  dplPage,
  dplTestLabel,
  DplUnsupportedError,
  eplLabel,
  eplLogisticLabel,
  eplTestLabel,
  logisticLabel,
  logisticPage,
  specificationFor,
  EplUnsupportedError,
  PrinterUnsupportedError,
  snapToDots,
  splitGs1128,
  tsplLabel,
  tsplTestLabel,
  TsplUnsupportedError,
  designLabel,
  PICTOGRAM_NAMES,
  PICTOGRAMS,
  eplPage,
  tsplPage,
  printPageFor,
  syntaxEngine,
  printFileBytes,
  turnedRect,
  templateById,
  identify,
  type DesignPage,
  type Identified,
  type PrintFile,
  type SymbologyId,
} from "../src/index.ts";

// TSPL, EPL2 and DPL with the printer's own commands (ADR 0002, backlog 3.3, 3.6 and 3.7), rendered by Labelize 1.14.0,
// an open-source emulator of these languages (MIT; not a printer, and not the printers' firmware), and read back by ZXing:
// the symbology identifier and the data, as ZPL is through Labelary. What Labelize does not print as the manual says is
// refused by the writers; the refusals are tested below.

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
});

type Language = "tspl" | "epl" | "dpl";
const WRITERS = { tspl: tsplLabel, epl: eplLabel, dpl: dplLabel };
const PAGES = { epl: eplPage, tspl: tsplPage, dpl: dplPage };

/**
 * Labelize's PNG of a print file, at the printer's dots a millimetre. DPL counts rows from the label's bottom, so its
 * canvas is made exactly the label's dots high at Labelize's whole dots a millimetre, or every row would move.
 */
function render(language: Language, file: PrintFile, widthDots: number, heightDots: number, dpi: number): Uint8Array {
  const mm = (dots: number) => (language === "dpl" ? dots / Math.round(dpi / 25.4) : (dots / dpi) * 25.4);
  const bytes = language === "dpl" ? dplForLabelize(printFileBytes(file), Math.round(dpi / 25.4)) : printFileBytes(file);
  return lz_render_lang(bytes, mm(widthDots), mm(heightDots), Math.round(dpi / 25.4), false, false, language);
}

/**
 * A DPL file as Labelize 1.14.0 takes it. The manual gives W1c's module multipliers in the printer's dots (as every
 * DPL multiplier); Labelize 1.14.0 takes them in dots of 8 a millimetre and multiplies them by the dots a millimetre
 * asked for (`module * dpmm / 8`: 1.5 times at 12), so at 12 each W1c's multipliers are given here as two thirds of the
 * file's, which Labelize draws as the file's dots. Nothing else in the file is touched; a multiplier that is not a whole
 * number of thirds fails the test.
 */
function dplForLabelize(bytes: Uint8Array, dpmm: number): Uint8Array {
  if (dpmm === 8) return bytes;
  const digits = "123456789ABCDEFGHIJKLMNO";
  const text = new TextDecoder("latin1").decode(bytes).replace(/(\r[1-4]W1c)([1-9A-O])([1-9A-O])/g, (_, head: string, h: string, v: string) => {
    const scaled = [h, v].map((m) => {
      const n = ((digits.indexOf(m) + 1) * 8) / dpmm;
      if (!Number.isInteger(n)) throw new Error(`W1c's multiplier ${m} has no whole equivalent for Labelize at ${dpmm} dots a millimetre`);
      return digits[n - 1]!;
    });
    return head + scaled.join("");
  });
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

/**
 * An EPL2 file with turned A and B commands as Labelize places them. The guide turns an object about its point of
 * origin, which turns with it (figure 2: at 90° the origin is the field's top right corner); Labelize puts the turned
 * field's top left corner at x, y, as ZPL does. Each turned command's origin is moved there here: its field's upright
 * width from Labelize's own print of it upright (a barcode without its interpretation line), its height Labelize's
 * (a barcode's bar height, a text's cell: the 203 dpi cells at any resolution, multiplied).
 */
function labelizeTurned(file: string, dpi: number): string {
  const CELLS = [12, 16, 20, 24, 48];
  return file.split("\r\n").map((line) => {
    const turned = /^([AB])(\d+),(\d+),([123]),(.*)$/.exec(line);
    if (!turned) return line;
    const [, kind, ox, oy, rotation, rest] = turned as unknown as [string, "A" | "B", string, string, string, string];
    const p = rest.split(",");
    const upright = kind === "B" ? `B20,20,0,${[...p.slice(0, 4), "N", ...p.slice(5)].join(",")}` : `A20,20,0,${rest}`;
    const { grey, width } = decodePng(render("epl", `\r\nN\r\nq4000\r\n${upright}\r\nP1\r\n`, 4000, 600, dpi));
    let right = 0;
    grey.forEach((value, index) => { if (value < 128) right = Math.max(right, index % width); });
    const w = right - 20 + 1;
    const h = kind === "B" ? Number(p[3]) : CELLS[Number(p[0]) - 1]! * Number(p[2]);
    const [x, y] = [Number(ox), Number(oy)];
    const [lx, ly] = rotation === "1" ? [x - h + 1, y] : rotation === "2" ? [x - w + 1, y - h + 1] : [x, y - w + 1];
    return `${kind}${lx},${ly},${rotation},${rest}`;
  }).join("\r\n");
}

/**
 * A TSPL file with turned BARCODE, TEXT and DMATRIX commands as Labelize places them. TSC's printers turn a field about
 * its origin (the manual's RSS example: four symbols from one x, y, each in its own quarter); Labelize puts the turned
 * field's top left corner at x, y, as ZPL does. Each turned command's origin is moved there here: a barcode's by its
 * field's upright width from Labelize's own print of it upright (without its interpretation line) and its bar height, a
 * Data Matrix's by its own size. Labelize draws turned TEXT a few dots off its cell (2 at font 2, up to 7 at
 * multiplier 2, unevenly by rotation), so a text's origin is moved to where Labelize's turned ink lands on the upright
 * ink turned about the origin, each found from Labelize's own prints of that command alone.
 */
function labelizeTurnedTspl(file: string, dpi: number): string {
  const ink = (command: string): [number, number, number, number] => {
    const { grey, width } = decodePng(render("tspl", `SIZE 500 mm,500 mm\r\nCLS\r\n${command}\r\nPRINT 1\r\n`, 4000, 4000, dpi));
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    grey.forEach((value, index) => {
      if (value >= 128) return;
      const [x, y] = [index % width, Math.floor(index / width)];
      [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
    });
    return [l, t, r, b];
  };
  return file.split("\r\n").map((line) => {
    const turned = /^(BARCODE|TEXT|DMATRIX) (\d+),(\d+),(.*)$/.exec(line);
    if (!turned) return line;
    const [, kind, ox, oy, rest] = turned as unknown as [string, "BARCODE" | "TEXT" | "DMATRIX", string, string, string];
    const p = rest.split(",");
    const rotation = kind === "BARCODE" ? p[3] : kind === "TEXT" ? p[1] : p.find((v) => /^r\d+$/.test(v))?.slice(1);
    if (!rotation || rotation === "0") return line;
    const [x, y] = [Number(ox), Number(oy)];
    if (kind === "TEXT") {
      // The upright ink from origin 400, 400, turned about it (dot by dot: 90° takes (u, v) to (-v, u)); then Labelize's
      // turned ink from the same origin: the origin moves by the difference of their top left corners
      const [l, t, r, b] = ink(`TEXT 400,400,${[p[0], "0", ...p.slice(2)].join(",")}`).map((v) => v - 400) as [number, number, number, number];
      const expected = rotation === "90" ? [-b, l] : rotation === "180" ? [-r, -b] : [t, -r];
      const [ll, lt] = ink(`TEXT 400,400,${rest}`).map((v) => v - 400);
      return `TEXT ${x + expected[0]! - ll!},${y + expected[1]! - lt!},${rest}`;
    }
    let [w, h] = [Number(p[0]), Number(p[1])]; // a Data Matrix's
    if (kind === "BARCODE") {
      const right = ink(`BARCODE 20,20,${[p[0], p[1], "0", "0", ...p.slice(4)].join(",")}`)[2];
      [w, h] = [right - 20 + 1, Number(p[1])];
    }
    const [lx, ly] = rotation === "90" ? [x - h + 1, y] : rotation === "180" ? [x - w + 1, y - h + 1] : [x, y - w + 1];
    return `${kind} ${lx},${ly},${rest}`;
  }).join("\r\n");
}

/**
 * A DPL file with turned records as Labelize places them. Datamax's printers turn a record clockwise about its bottom
 * left corner, its row and column (the manual's figure 8-1: four fields from one point, each in its own quarter);
 * Labelize places a turned field otherwise. Each turned record's position is moved here so that Labelize's turned ink
 * lands on its upright ink turned about that corner, both found from Labelize's own prints of the record alone (EAN's
 * and UPC's measured without the printer's digits, which Labelize does not turn with the bars). Rows and columns are
 * tenths of a millimetre, Labelize's dots whole dots a millimetre: `heightDots` is the label's, from the bottom.
 */
function labelizeTurnedDpl(file: string, dpi: number, heightDots: number): string {
  const dpmm = Math.round(dpi / 25.4);
  const N = 4000;
  const ink = (record: string): [number, number, number, number] => {
    const { grey, width } = decodePng(render("dpl", `\x02L\rm\rD11\r${record}\rQ0001\rE\r`, N, N, dpi));
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    grey.forEach((value, index) => {
      if (value >= 128) return;
      const [x, y] = [index % width, Math.floor(index / width)];
      [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
    });
    // Relative to the corner the record names: row 2000 and column 2000 tenths
    const [cx, cy] = [Math.round(200 * dpmm), N - Math.round(200 * dpmm)];
    return [l - cx, t - cy, r - cx, b - cy];
  };
  return file.split("\r").map((line) => {
    const turned = /^([234])(\w)(.{5})(\d{4})(\d{4})(.*)$/.exec(line);
    if (!turned || turned[2] === "X") return line;
    const [, rotation, kind, header, row, column, rest] = turned as unknown as [string, string, string, string, string, string, string];
    const measured = /[FGBC]/.test(kind) ? kind.toLowerCase() : kind; // EAN and UPC without the printer's digits
    const [l, t, r, b] = ink(`1${measured}${header}20002000${rest}`);
    const expected = rotation === "2" ? [-b - 1, l] : rotation === "3" ? [-r - 1, -b - 1] : [t, -r - 1];
    const [tl, tt] = ink(`${rotation}${measured}${header}20002000${rest}`);
    const x = Math.round((Number(column) * dpmm) / 10) + expected[0]! - tl;
    const y = heightDots - Math.round((Number(row) * dpmm) / 10) + expected[1]! - tt;
    const tenths = (dots: number) => String(Math.round((dots * 10) / dpmm)).padStart(4, "0");
    return `${rotation}${kind}${header}${tenths(heightDots - y)}${tenths(x)}${rest}`;
  }).join("\r");
}

async function reads(png: Uint8Array): Promise<string[]> {
  const results = await readBarcodes(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), {
    formats: [], textMode: "HRI", tryHarder: true, maxNumberOfSymbols: 4,
  });
  return results.map((r) => `${r.symbologyIdentifier} ${r.text}`).sort();
}

function options(xMm: number, dpi: number) {
  const { dots } = snapToDots(xMm, dpi);
  const margin = 15 * dots;
  return {
    x: margin, y: margin, dotsPerModule: dots, barHeightDots: Math.round((22.85 / 25.4) * dpi), dpi,
    widthDots: Math.round(6 * dpi), heightDots: Math.round(2.5 * dpi), hri: true,
  };
}

type Case = [Language, SymbologyId, string, number, number, string];
const CASES: Case[] = [
  ["tspl", "ean13", "9506000134352", 0.33, 203, "]E0 9506000134352"],
  ["tspl", "itf14", "19506000134359", 0.5, 203, "]I1 19506000134359"],
  ["tspl", "gs1-datamatrix", "(01)09506000134352(10)AB-C(17)271231(21)123", 0.38, 300, "]d2 (01)09506000134352(10)AB-C(17)271231(21)123"],
  ["tspl", "gs1-datamatrix", "(01)09506000134352(21)ABCDEFGH12345", 0.5, 203, "]d2 (01)09506000134352(21)ABCDEFGH12345"],
  ["tspl", "dl-datamatrix", "https://id.gs1.org/01/09506000134352/10/A~B", 0.495, 300, "]d1 https://id.gs1.org/01/09506000134352/10/A~B"],
  ["tspl", "dl-qrcode", "https://id.gs1.org/01/09506000134352/10/ABC123", 0.495, 203, "]Q1 https://id.gs1.org/01/09506000134352/10/ABC123"],
  ["tspl", "dl-qrcode", 'https://example.com/a"b', 0.495, 300, ']Q1 https://example.com/a"b'],
  ["tspl", "gs1-128", "(00)106141411234567897", 0.33, 203, "]C1 (00)106141411234567897"],
  ["tspl", "gs1-128", "(00)095060001343520000", 0.495, 300, "]C1 (00)095060001343520000"],
  ["epl", "ean13", "9506000134352", 0.33, 203, "]E0 9506000134352"],
  ["epl", "ean8", "95012346", 0.33, 300, "]E4 95012346"],
  ["epl", "upca", "614141000036", 0.33, 203, "]E0 0614141000036"],
  ["epl", "upce", "01234565", 0.33, 203, "]E0 0012345000065"],
  ["epl", "itf14", "19506000134359", 0.5, 203, "]I1 19506000134359"],
  ["epl", "gs1-128", "(00)106141411234567897", 0.33, 203, "]C1 (00)106141411234567897"],
  ["epl", "gs1-128", "(01)09506000134352(17)271231(10)Ab-1/2.%+'", 0.33, 300, "]C1 (01)09506000134352(17)271231(10)Ab-1/2.%+'"],
  ["epl", "dl-datamatrix", "https://id.gs1.org/01/09506000134352/10/A%22B", 0.495, 203, "]d1 https://id.gs1.org/01/09506000134352/10/A%22B"],
  ["dpl", "ean13", "9506000134352", 0.33, 203, "]E0 9506000134352"],
  ["dpl", "ean13", "9506000134352", 0.33, 300, "]E0 9506000134352"],
  ["dpl", "ean8", "95012346", 0.33, 300, "]E4 95012346"],
  ["dpl", "upca", "614141000036", 0.33, 203, "]E0 0614141000036"],
  ["dpl", "upce", "01234565", 0.33, 203, "]E0 0012345000065"],
  ["dpl", "itf14", "19506000134359", 0.5, 203, "]I1 19506000134359"],
  ["dpl", "gs1-128", "(00)106141411234567897", 0.33, 203, "]C1 (00)106141411234567897"],
  ["dpl", "gs1-128", "(00)095060001343520000", 0.495, 300, "]C1 (00)095060001343520000"],
  ["dpl", "dl-datamatrix", "https://id.gs1.org/01/09506000134352/10/A~B", 0.495, 300, "]d1 https://id.gs1.org/01/09506000134352/10/A~B"],
  ["dpl", "dl-datamatrix", 'https://example.com/a"b\\c', 0.495, 203, ']d1 https://example.com/a"b\\c'],
  ["dpl", "dl-qrcode", "https://id.gs1.org/01/09506000134352/10/ABC123", 0.495, 203, "]Q1 https://id.gs1.org/01/09506000134352/10/ABC123"],
  ["dpl", "dl-qrcode", "https://id.gs1.org/01/09506000134352/10/A,B", 0.38, 300, "]Q1 https://id.gs1.org/01/09506000134352/10/A,B"],
];

describe("TSPL, EPL2 and DPL rendered by Labelize and read back", () => {
  it.each(CASES)("%s %s %s at %s mm, %i dpi", async (language, symbology, data, xMm, dpi, read) => {
    const o = options(xMm, dpi);
    expect(await reads(render(language, WRITERS[language](symbology, data, o), o.widthDots, o.heightDots, dpi))).toEqual([read]);
  });

  it.each([["tspl", "frame"], ["tspl", "bars"], ["epl", "frame"], ["epl", "bars"], ["dpl", "frame"], ["dpl", "bars"]] as const)("%s: ITF-14 with its bearer %s, read back", async (language, kind) => {
    const o = { ...options(0.5, 203), bearer: { kind, thicknessDots: kind === "frame" ? 39 : 8 }, x: 150, y: 120 };
    const file = WRITERS[language]("itf14", "19506000134359", o);
    const command = {
      tspl: kind === "frame" ? /\nBOX / : /\nBAR /,
      epl: kind === "frame" ? /\nX\d/ : /\nLO\d/,
      dpl: kind === "frame" ? /\r1X11000\d{8}b\d{16}\r/ : /\r1X11000\d{8}l\d{8}\r/,
    }[language];
    expect(file).toMatch(command);
    if (language === "dpl") expect(file.match(/\r1X11000/g)).toHaveLength(kind === "frame" ? 1 : 2);
    expect(await reads(render(language, file, o.widthDots, o.heightDots, 203))).toEqual(["]I1 19506000134359"]);
  });

  // The symbol starts where the label's layout puts it. EPL2's printer draws a Data Matrix's quiet zone itself, a module
  // wide (guide, b command), so the command starts a module earlier; Labelize draws no such quiet zone, so there the
  // symbol shows a module before the corner — the difference between the guide and the emulator, kept in sight
  it.each([
    ["tspl", "dl-datamatrix"], ["epl", "dl-datamatrix"], ["tspl", "dl-qrcode"], ["epl", "ean13"], ["tspl", "ean13"], ["tspl", "gs1-128"],
    ["dpl", "dl-datamatrix"], ["dpl", "dl-qrcode"], ["dpl", "ean13"], ["dpl", "itf14"], ["dpl", "gs1-128"],
  ] as const)(
    "%s: %s starts at the layout's corner", (language, symbology) => {
      const o = { ...options(0.495, 203), hri: false, qrError: "H" as const }; // not the encoder's default level
      const data = { ean13: "9506000134352", itf14: "19506000134359", "gs1-128": "(00)106141411234567897" }[symbology as string]
        ?? "https://id.gs1.org/01/09506000134352";
      const { grey, width } = decodePng(render(language, WRITERS[language](symbology, data, o), o.widthDots, o.heightDots, 203));
      let left = width;
      let top = Infinity;
      grey.forEach((value, index) => {
        if (value >= 128) return;
        left = Math.min(left, index % width);
        top = Math.min(top, Math.floor(index / width));
      });
      const early = language === "epl" && symbology === "dl-datamatrix" ? o.dotsPerModule : 0;
      if (language !== "dpl") {
        expect([left, top]).toEqual([o.x - early, o.y - early]);
        return;
      }
      // DPL places a symbol by its bottom left corner (manual, ffff), in tenths of a millimetre: within a dot here.
      // Labelize draws a QR code eight modules higher (its image's quiet zone below the symbol, then a quiet zone taken
      // off once more, as for ZPL's ^FO), and an EAN's guard bars 12 dots below the others where the layout has 5X, so
      // its bars start 12 - 5X dots higher. The manual and the layout are followed, the emulator's way kept in sight
      const high = symbology === "dl-qrcode" ? 8 * o.dotsPerModule : symbology === "ean13" ? 12 - 5 * o.dotsPerModule : 0;
      expect(left).toBe(o.x);
      expect(Math.abs(top - (o.y - high))).toBeLessThanOrEqual(1);
    },
  );

  it("EPL2: GS1-128 in two symbols, stacked, each read back", async () => {
    const data = "(00)106141411234567897(02)09506000134376(37)24(15)271231(3102)001250(10)ABCDEFGHIJ";
    const parts = splitGs1128(data);
    expect(parts).toHaveLength(2);
    const o = { ...options(0.495, 203), parts, widthDots: Math.round(8 * 203), heightDots: Math.round(3 * 203) };
    const file = eplLabel("gs1-128", data, o);
    expect(file.match(/,1E,/g)).toHaveLength(2);
    expect(await reads(render("epl", file, o.widthDots, o.heightDots, 203))).toEqual(parts.map((p) => `]C1 ${p}`).sort());
  });

  // EPL2's text at its capitals' height: the fonts' capitals are 0.75 of their cell (measured through Labelize), so the
  // cell is asked that much larger; the HRI's last digit, as Labelize draws it, is as high as asked.
  it.each([2.2, 3, 4])("EPL2: the text's capitals %s mm high", (mm) => {
    const o = { ...options(0.495, 203), hriHeightMm: mm };
    const file = eplLabel("gs1-128", "(00)106141411234567897", o);
    const y = Number(file.match(/\r\nA\d+,(\d+),0,\d,\d,\d,N,"\(00\)106141411234567897"/)![1]);
    // The digits after "(00)": Labelize's font is proportional, so the glyphs are found by the blank columns between them
    const { grey, width } = decodePng(render("epl", file, o.widthDots, o.heightDots, 203));
    const height = grey.length / width;
    const ink = (row: number, col: number) => grey[row * width + col]! < 128;
    const inked = Array.from({ length: width }, (_, col) => Array.from({ length: height - y }, (_, i) => ink(y + i, col)).some(Boolean));
    const glyphs: [number, number][] = [];
    inked.forEach((on, col) => {
      if (on && !inked[col - 1]) glyphs.push([col, col]);
      if (on) glyphs.at(-1)![1] = col;
    });
    expect(glyphs).toHaveLength(22);
    const rows: number[] = [];
    for (let row = y; row < height; row++) {
      if (glyphs.slice(4).some(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => ink(row, from + i)).some(Boolean))) rows.push(row);
    }
    expect(Math.abs(Math.min(...rows) - y)).toBeLessThanOrEqual(1);
    expect(Math.abs(Math.max(...rows) - Math.min(...rows) + 1 - Math.round((mm / 25.4) * 203))).toBeLessThanOrEqual(2);
  });

  // The GS1 Logistic Label in EPL2 (backlog 4.1): each GS1-128 as UCC/EAN 128, the text in the fixed-pitch font nearest
  // its height and never wider than the layout's, the rules with LO; with a Data Matrix and its GS1 Digital Link URI
  // beside the data. Every symbol read back from the whole label as Labelize draws it.
  it.each([[203, false], [300, true]] as const)("EPL2: the GS1 Logistic Label at %i dpi, every symbol read back (a Data Matrix: %s)", async (dpi, withDataMatrix) => {
    const elementString = "(00)106141411234567897(02)09506000134376(37)24";
    const uri = "https://id.gs1.org/00/106141411234567897?02=09506000134376&37=24";
    const label = logisticLabel({
      elementString, size: withDataMatrix ? "a5" : "4x6", spec: specificationFor(5, "gs1-128")!, table: 5, percent: 100,
      from: ["Dal Giardino S.p.A."], to: ["Supermarket DC 12"], ...(withDataMatrix ? { twoD: { symbology: "dl-datamatrix" as const, data: uri } } : {}),
    }, hriFont());
    const d = snapToDots(0.495, dpi).dots;
    const file = eplLogisticLabel(label, dpi, d);
    const width = Math.round((label.layout.width * label.layout.xMm / 25.4) * dpi);
    const height = Math.round((label.layout.height * label.layout.xMm / 25.4) * dpi);
    expect(file).toContain(`\r\nq${width}\r\n`);
    expect(file.match(/,1E,/g)).toHaveLength(2);
    expect(file).toMatch(/\r\nA\d+,\d+,0,\d,\d,\d,N,"FROM"\r\n/);
    // The HRI at 3 mm (rule 5c): at 203 dpi 24 dots of capitals, font 2's 16-dot cell twice
    if (dpi === 203) expect(file).toMatch(/\r\nA\d+,\d+,0,2,2,2,N,"\(00\)106141411234567897"\r\n/);
    // Each line of the label's own text no wider in the printer's font than the layout made room for
    const font = hriFont();
    for (const t of label.printer.texts) {
      const line = file.split("\r\n").find((l) => l.endsWith(`,N,"${t.text}"`))!;
      const [, fontName, h] = line.match(/^A\d+,\d+,0,(\d),(\d),\d,N,/)!;
      const pitch = (dpi < 250 ? [8, 10, 12, 14, 32] : [12, 16, 20, 24, 48])[Number(fontName) - 1]! * Number(h);
      const em = ((t.heightMm / label.layout.xMm) * font.unitsPerEm) / font.capHeight;
      expect([...t.text].length * pitch).toBeLessThanOrEqual(Math.ceil(font.textWidth(t.text, em) * (label.layout.xMm / 25.4) * dpi));
    }
    const expected = [...label.parts.map((p) => `]C1 ${p}`), ...(withDataMatrix ? [`]d1 ${uri}`] : [])].sort();
    expect(await reads(render("epl", file, width, height, dpi))).toEqual(expected);
  });

  // The GS1 Logistic Label in TSPL and DPL (backlog 4.1): a page of their own (logisticPage), where their GS1-128 carries
  // it, an SSCC alone; the label's text and rules as on a label of one's own, a 2D symbol beside the data. Every symbol
  // read back from the whole label as Labelize draws it, the SSCC's first bar where the page puts it.
  it.each([
    ["tspl", 203, null], ["tspl", 300, "gs1-datamatrix"], ["dpl", 203.2, "dl-qrcode"], ["dpl", 304.8, null], ["dpl", 304.8, "dl-datamatrix"],
  ] as const)("%s: the GS1 Logistic Label of an SSCC at %s dpi, every symbol read back (a 2D symbol: %s)", async (language, dpi, twoD) => {
    const sscc = "(00)106141411234567897";
    const uri = "https://id.gs1.org/00/106141411234567897";
    const label = logisticLabel({
      elementString: sscc, size: twoD ? "a5" : "4x6", spec: specificationFor(5, "gs1-128")!, table: 5, percent: 100,
      from: ["Dal Giardino S.p.A."], to: ["Supermarket DC 12"], ...(twoD ? { twoD: { symbology: twoD, data: twoD === "gs1-datamatrix" ? sscc : uri } } : {}),
    }, hriFont());
    const page = logisticPage(label, dpi, snapToDots(0.495, dpi).dots);
    expect(page.symbols).toHaveLength(twoD ? 2 : 1);
    const file = textFile(PAGES[language](page));
    expect(file).toMatch({ tspl: /\r\nBARCODE \d+,\d+,"EAN128",\d+,0,0,\d,\d,"00106141411234567897"\r\n/, dpl: /\r1q\d\d\d{3}\d{8}0010614141123456789\r/ }[language]);
    expect(file).toContain("FROM");
    expect(file).toContain("Supermarket DC 12");
    // Labelize draws DPL's QR code eight modules higher than the record's row (as for a symbol alone, above): lowered
    // here by as much, so that it stays below the rule over the data, as the manual places it
    const drawn = language === "dpl" && twoD === "dl-qrcode"
      ? file.replace(/\r1W1D(\w\w000)(\d{4})/, (_, head: string, row: string) => {
        const lower = Math.round(((8 * page.symbols[1]!.options.dotsPerModule) / Math.round(dpi / 25.4)) * 10);
        return `\r1W1D${head}${String(Number(row) - lower).padStart(4, "0")}`;
      })
      : file;
    const png = render(language, drawn, page.widthDots, page.heightDots, dpi);
    const beside = twoD ? { "dl-qrcode": `]Q1 ${uri}`, "dl-datamatrix": `]d1 ${uri}`, "gs1-datamatrix": `]d2 ${sscc}` }[twoD] : null;
    const expected = [`]C1 ${sscc}`, ...(beside ? [beside] : [])].sort();
    expect(await reads(png)).toEqual(expected);
    // The SSCC's bars: their first dot where the page puts them (DPL within a dot: tenths of a millimetre)
    const { x, y, barHeightDots: h } = page.symbols[0]!.options;
    const { grey, width } = decodePng(png);
    let [left, top] = [Infinity, Infinity];
    for (let row = y - 20; row < y + h; row++) {
      for (let col = 0; col < page.widthDots; col++) {
        if (grey[row * width + col]! >= 128) continue;
        [left, top] = [Math.min(left, col), Math.min(top, row)];
      }
    }
    expect(Math.abs(left - x)).toBeLessThanOrEqual(language === "dpl" ? 1 : 0);
    expect(Math.abs(top - y)).toBeLessThanOrEqual(language === "dpl" ? 1 : 0);
    // ... and where the layout puts them: their top at its row, their middle at its middle (156 modules at the
    // printer's whole dots, a rounding either side)
    const perUnit = (label.layout.xMm / 25.4) * dpi;
    const d = page.symbols[0]!.options.dotsPerModule;
    const laid = label.printer.symbols[0]!;
    expect(Math.abs(top - Math.round(laid.y * perUnit))).toBeLessThanOrEqual(language === "dpl" ? 1 : 0);
    expect(Math.abs(left + (156 * d) / 2 - (laid.x + 156 / 2) * perUnit)).toBeLessThanOrEqual(1);
    const dark = (col: number, row: number) => grey[row * width + col]! < 128;
    // Its element string below at 3 mm (rule 5c): the last digit's ink (a 7: no descender, a capital's height) within
    // a tenth of it, as the font nearest allows
    const below = [y + h + 1, y + h + Math.round((8 / 25.4) * dpi)] as const;
    let [hriLeft, hriRight] = [Infinity, -1];
    for (let row = below[0]; row < below[1]; row++) {
      for (let col = x; col < x + 156 * d; col++) if (dark(col, row)) [hriLeft, hriRight] = [Math.min(hriLeft, col), Math.max(hriRight, col)];
    }
    let [hriTop, hriBottom] = [Infinity, -1];
    for (let row = below[0]; row < below[1]; row++) {
      for (let col = hriRight - Math.floor((hriRight - hriLeft) / 22); col <= hriRight; col++) {
        if (dark(col, row)) [hriTop, hriBottom] = [Math.min(hriTop, row), Math.max(hriBottom, row)];
      }
    }
    expect((hriBottom + 1 - hriTop) / ((3 / 25.4) * dpi)).toBeGreaterThanOrEqual(0.9);
    expect(() => logisticPage(label, dpi, 12)).toThrow(/is \d+\.\d mm wide at 12 dots a module, wider than the label/);
    // Each rule drawn across the label where the layout puts it
    expect(page.boxes).toHaveLength(label.printer.rules.length);
    for (const [rx, ry, rw] of label.printer.rules) {
      const row = Math.round(ry * perUnit);
      expect([row, dark(Math.round((rx + rw / 2) * perUnit), row)]).toEqual([row, true]);
    }
    // The SSCC's data content (7 mm, 6.6.4.2) in the tallest font that keeps it within the layout's room: its digits'
    // ink at least 5 mm high, from the layout's top; every line no wider in the printer's font than the layout's
    const content = label.printer.texts.find((t) => t.text === "106141411234567897")!;
    const [cx, cy] = [Math.round(content.x * perUnit), Math.round(content.top * perUnit)];
    let [inkTop, inkBottom] = [Infinity, -1];
    for (let row = cy - 10; row < cy + Math.round((9 / 25.4) * dpi); row++) {
      for (let col = cx; col < cx + Math.floor(content.width * perUnit); col++) {
        if (dark(col, row)) [inkTop, inkBottom] = [Math.min(inkTop, row), Math.max(inkBottom, row)];
      }
    }
    expect(Math.abs(inkTop - cy)).toBeLessThanOrEqual(language === "dpl" ? 3 : 1);
    expect(inkBottom + 1 - inkTop).toBeGreaterThanOrEqual(Math.round((5 / 25.4) * dpi));
    const font = hriFont();
    for (const t of label.printer.texts) {
      const em = ((t.heightMm / label.layout.xMm) * font.unitsPerEm) / font.capHeight;
      const room = Math.ceil(font.textWidth(t.text, em) * (label.layout.xMm / 25.4) * dpi);
      let r = -1;
      const [tx, ty, th] = [Math.round(t.x * perUnit), Math.round(t.top * perUnit), Math.round((t.heightMm / 25.4) * dpi)];
      for (let row = ty; row < ty + th; row++) {
        for (let col = tx; col < tx + room + 8; col++) if (dark(col, row)) r = Math.max(r, col); // the next block lies beyond
      }
      expect([t.text, r + 1 - tx <= room]).toEqual([t.text, true]);
    }
    // The 2D symbol's right edge and top where the layout puts them (TSPL to the dot; DPL's QR code drawn by Labelize
    // as moved above)
    const two = label.printer.twoD;
    if (two && language === "tspl") {
      const o2 = page.symbols[1]!.options;
      const right = Math.round((two.x + two.modules * two.module) * perUnit);
      let [l2, t2, r2] = [Infinity, Infinity, -1];
      for (let row = o2.y - 20; row < o2.y + two.modules * o2.dotsPerModule + 20; row++) {
        for (let col = right - two.modules * o2.dotsPerModule - 20; col < right + 20; col++) {
          if (dark(col, row)) [l2, t2, r2] = [Math.min(l2, col), Math.min(t2, row), Math.max(r2, col)];
        }
      }
      expect([r2 + 1, t2]).toEqual([right, Math.round(two.y * perUnit)]);
    }
  });

  // A label of one's own (backlog 4.2) in EPL2 and TSPL, as in ZPL: each barcode read back from the whole page, its first
  // bar where the page's layout puts it, to the dot; the text's capitals at their corner, as high as the font nearest
  // allows. Labelize draws EPL2's Data Matrix without the one-module quiet zone the guide says the printer adds (b
  // command), so a module up and left there.
  it.each([
    ["epl", 203, "distribution", [
      { id: "t", kind: "text", text: "BATCH {10}", heightMm: 4, xMm: 6, yMm: 4 },
      { id: "c", kind: "symbol", symbology: "gs1-128", ais: null, size: 100, hri: true, xMm: 2, yMm: 36 },
      { id: "m", kind: "symbol", symbology: "dl-datamatrix", ais: null, size: 100, hri: false, xMm: 90, yMm: 3 },
    ]],
    ["epl", 300, "retail", [
      { id: "e", kind: "symbol", symbology: "ean13", ais: ["01"], size: 100, hri: true, xMm: 4, yMm: 30 },
      { id: "t", kind: "text", text: "BEST BEFORE {17}\nBATCH {10}", heightMm: 3, xMm: 4, yMm: 4 },
      { id: "m", kind: "symbol", symbology: "dl-datamatrix", ais: null, size: 100, hri: false, xMm: 70, yMm: 4 },
    ]],
    ["tspl", 203, "distribution", [
      { id: "t", kind: "text", text: "BATCH {10}", heightMm: 4, xMm: 6, yMm: 4 },
      { id: "i", kind: "symbol", symbology: "itf14", ais: ["01"], size: 100, hri: true, xMm: 4, yMm: 22 },
      { id: "g", kind: "symbol", symbology: "gs1-datamatrix", ais: null, size: 100, hri: true, xMm: 120, yMm: 3 },
    ]],
    ["tspl", 300, "retail", [
      { id: "e", kind: "symbol", symbology: "ean13", ais: ["01"], size: 100, hri: true, xMm: 4, yMm: 30 },
      { id: "t", kind: "text", text: "BEST BEFORE {17}\nBATCH {10}", heightMm: 3, xMm: 4, yMm: 4 },
      { id: "q", kind: "symbol", symbology: "dl-qrcode", ais: null, size: 100, hri: false, xMm: 70, yMm: 4 },
    ]],
    ["dpl", 203.2, "distribution", [
      { id: "t", kind: "text", text: "BATCH {10}", heightMm: 4, xMm: 6, yMm: 4 },
      { id: "i", kind: "symbol", symbology: "itf14", ais: ["01"], size: 100, hri: true, xMm: 4, yMm: 22 },
      { id: "m", kind: "symbol", symbology: "dl-datamatrix", ais: null, size: 100, hri: false, xMm: 120, yMm: 3 },
    ]],
    // The first line's capitals are measured: "BEST BEFORE 271231" in font 2 at 2 would run wider than the page lays
    // it out, so it takes font 1 at 2, shorter (fittingFont); "BATCH B42" goes first
    ["dpl", 304.8, "retail", [
      { id: "e", kind: "symbol", symbology: "ean13", ais: ["01"], size: 100, hri: true, xMm: 4, yMm: 30 },
      { id: "t", kind: "text", text: "BATCH {10}\nBEST BEFORE {17}", heightMm: 3, xMm: 4, yMm: 4 },
      { id: "q", kind: "symbol", symbology: "dl-qrcode", ais: null, size: 100, hri: false, xMm: 70, yMm: 4 },
    ]],
    // A linear symbol beside a 2D one (backlog 6.6): the 2D symbol and the EAN-13 each with its own command, its bars
    // where the pair's layout puts them
    ["epl", 203, "retail", [
      { id: "p", kind: "symbol", symbology: "dl-datamatrix", ais: null, size: 100, hri: false, xMm: 4, yMm: 4, linear: "auto" },
      { id: "t", kind: "text", text: "BATCH {10}", heightMm: 3, xMm: 100, yMm: 4 },
    ]],
    ["tspl", 300, "retail", [
      { id: "p", kind: "symbol", symbology: "dl-qrcode", ais: null, size: 100, hri: false, xMm: 4, yMm: 4, linear: "auto" },
    ]],
    ["dpl", 203.2, "retail", [
      { id: "p", kind: "symbol", symbology: "dl-qrcode", ais: null, size: 100, hri: false, xMm: 4, yMm: 4, linear: "auto", linearSize: 80 },
    ]],
  ] as const)("%s: a label of one's own at %i dpi, every barcode read back, each where the layout puts it", async (language, dpi, environment, elements) => {
    const engine = await syntaxEngine();
    const page = { widthMm: 170, heightMm: 75, elements: elements as unknown as DesignPage["elements"] };
    const designed = designLabel(page, engine.parse("(01)09506000134376(17)271231(10)B42") as Identified, hriFont(), { environment });
    // Every symbol apart on the page, each 2D one in reach of the printer's own command; some further than 50 mm from the
    // EAN-13 at the point of sale (6.3.3.1), named but beside the point here
    expect(designed.problems.filter((p) => p.kind !== "far")).toEqual([]);
    const printed = printPageFor(designed, dpi);
    const png = render(language, PAGES[language](printed), printed.widthDots, printed.heightDots, dpi);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    const dark = (x: number, y: number) => grey[y * width + x]! < 128;
    const dots = (mm: number) => Math.round((mm / 25.4) * dpi);
    for (const [index, s] of designed.printer.symbols.entries()) {
      const range = s.layout.barRects && s.layout.barRects[1] > s.layout.barRects[0] ? s.layout.barRects : [0, s.layout.rects.length] as const;
      const bars = s.layout.rects.slice(...range);
      const d = printed.symbols[index]!.options.dotsPerModule;
      const early = language === "epl" && s.options.symbology === "dl-datamatrix" ? d : 0;
      // DPL: Labelize draws a QR code eight modules higher and an EAN's bars 12 - 5X dots higher (its guard bars 12 dots
      // long, the layout's 5X), as for a symbol alone ("starts at the layout's corner")
      const high = language !== "dpl" ? 0 : s.options.symbology === "dl-qrcode" ? 8 * d : s.options.symbology === "ean13" ? 12 - 5 * d : 0;
      const [left, top] = [dots(s.xMm + Math.min(...bars.map((r) => r[0])) * s.layout.xMm) - early, dots(s.yMm + Math.min(...bars.map((r) => r[1])) * s.layout.xMm) - early - high];
      let x = left - 12;
      while (x < left + 12 && !dark(x, top + 4)) x++;
      // ITF-14's bearer frame lies on its bars: the column meets the frame first, its thickness above them
      const frame = printed.symbols[index]!.options.bearer?.thicknessDots ?? 0;
      let y = top - frame - 12;
      while (y < top - frame + 12 && !dark(x + 1, y)) y++;
      // DPL places in tenths of a millimetre: to the dot at 8 dots a millimetre (a tenth is 0.8 dots), within one at 12
      // (a tenth is 1.2 dots, so the nearest tenth can miss a dot)
      const within = language === "dpl" && dpi > 300 ? 1 : 0;
      expect([s.id, Math.abs(x - left) <= within, Math.abs(y - (top - frame)) <= within, x, y]).toEqual([s.id, true, true, x, y]);
    }
    for (const t of page.elements.filter((e) => e.kind === "text")) {
      let y = dots(t.yMm) - 8;
      const row = (yy: number) => Array.from({ length: dots(20) }, (_, i) => dots(t.xMm) + i).some((xx) => dark(xx, yy));
      while (y < dots(t.yMm) + 8 && !row(y)) y++;
      expect(Math.abs(y - dots(t.yMm))).toBeLessThanOrEqual(1);
      // Its first line's capitals (no descenders in these) as high as asked, within the tenth a dot font's cells allow;
      // not EPL2 at 300 dpi, where Labelize draws the 203 dpi cells (EPL_CAPITALS)
      if (language === "epl" && dpi === 300) continue;
      let bottom = y;
      while (row(bottom + 1)) bottom++;
      const tenth = Math.max(2, Math.ceil(dots(t.heightMm) / 10));
      const first = printed.texts.find((p) => p.y === Math.min(...printed.texts.filter((q) => q.x === dots(t.xMm)).map((q) => q.y)))!;
      const record = textFile(PAGES[language](printed)).split("\r").find((r) => r.endsWith(first.text));
      if (language === "dpl" && record) {
        // DPL's three fixed-pitch fonts run wider than the page's text: a line takes the tallest font within a tenth of
        // its capitals / 0.72 that keeps it within its width, so its capitals are its font's 0.72 (a round C a dot over
        // above and below), and no taller than asked
        const cells = dpi < 250 ? [7, 13, 18] : [10, 19, 27];
        const cell = cells[Number(record[1])]! * Number.parseInt(record[2]!, 36);
        expect(Math.abs(bottom + 1 - y - Math.round(cell * 0.72))).toBeLessThanOrEqual(3);
        expect(bottom + 1 - y).toBeLessThanOrEqual(dots(t.heightMm) + tenth);
        if (dpi < 250) expect(Math.abs(bottom + 1 - y - dots(t.heightMm))).toBeLessThanOrEqual(tenth);
        continue;
      }
      expect(Math.abs(bottom + 1 - y - dots(t.heightMm))).toBeLessThanOrEqual(tenth);
    }
  });

  // Lines and boxes on a label of one's own (backlog 4.2): in EPL2 LO fills a line and a filled box, X draws an outline
  // whose ends are the box's outer edges; in TSPL BAR and BOX; each where the page puts it, to the dot
  // DPL: X records' line l and box b, their edges in tenths of a millimetre from the bottom left corner: to the dot at
  // 8 dots a millimetre, within one at 12 (a tenth is 1.2 dots there)
  it.each([["epl", 203], ["epl", 300], ["tspl", 203], ["tspl", 300], ["dpl", 203.2], ["dpl", 304.8]] as const)("%s: a label of one's own at %s dpi, its lines and boxes drawn where the page puts them", async (language, dpi) => {
    const engine = await syntaxEngine();
    const designed = designLabel(GRAPHICS, engine.parse("(01)09506000134376(10)B42") as Identified, hriFont(), { environment: "distribution" });
    const printed = printPageFor(designed, dpi);
    const file = textFile(PAGES[language](printed));
    expect(file.match({ epl: /^X\d/gm, tspl: /^BOX \d/gm, dpl: /^1X11000\d{8}b\d{16}$/gm }[language])).toHaveLength(2);
    expect(file.match({ epl: /^LO\d/gm, tspl: /^BAR \d/gm, dpl: /^1X11000\d{8}l\d{8}$/gm }[language])).toHaveLength(3);
    const png = render(language, file, printed.widthDots, printed.heightDots, dpi);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    const dark = (x: number, y: number) => grey[y * width + x]! < 128;
    const within = language === "dpl" && dpi > 300 ? 1 : 0;
    for (const b of printed.boxes) {
      const drawn = drawnBox(dark, b);
      const [right, bottom] = [b.x + b.width, b.y + b.height];
      const off = [drawn.x - b.x, drawn.y - b.y, drawn.x + drawn.width - right, drawn.y + drawn.height - bottom, drawn.thickness - b.thickness];
      expect(off.map((v) => Math.abs(v) <= within)).toEqual([true, true, true, true, true]);
    }
  });

  // An image on a label of one's own (backlog 4.2): EPL2's GW and TSPL's BITMAP send its dots as raw bytes, so the print
  // file is bytes; every dot printed where the page puts it, the symbol beside it read back. The logo 39.5 mm wide is not
  // a whole number of bytes at 203 dpi, so its last byte's spare dots are white; a picture 1 134 dots square goes as one
  // command of 142 bytes a row.
  const SMALL_LOGO = { ...WITH_LOGO, elements: WITH_LOGO.elements.map((e) => (e.kind === "image" ? { ...e, widthMm: 39.5 } : e)) };
  const BIG_PICTURE = { widthMm: 100, heightMm: 100, elements: [{ id: "big", kind: "image", name: "big", picture: logo(600, 600), widthMm: 96, xMm: 2, yMm: 3 }] } as DesignPage;
  it.each([
    ["epl", 203, SMALL_LOGO], ["epl", 300, BIG_PICTURE], ["tspl", 203, SMALL_LOGO], ["tspl", 300, BIG_PICTURE],
  ] as const)("%s: a label of one's own at %i dpi, its image printed dot for dot", { timeout: 60000 }, async (language, dpi, page) => {
    const engine = await syntaxEngine();
    const designed = designLabel(page, engine.parse("(01)09506000134376(10)B42") as Identified, hriFont(), { environment: "distribution" });
    expect(designed.problems).toEqual([]);
    const printed = printPageFor(designed, dpi);
    const file = PAGES[language](printed);
    expect(file).toBeInstanceOf(Uint8Array);
    const { x, y, bitmap } = printed.images![0]!;
    const header = language === "epl" ? `GW${x},${y},${Math.ceil(bitmap.width / 8)},${bitmap.height},` : `BITMAP ${x},${y},${Math.ceil(bitmap.width / 8)},${bitmap.height},0,`;
    expect(new TextDecoder().decode((file as Uint8Array).subarray(0, 80))).toContain(`\r\n${header}`);
    const png = render(language, file, printed.widthDots, printed.heightDots, dpi);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    let differ = 0;
    for (let i = 0; i < bitmap.width * bitmap.height; i++) {
      const dark = grey[(y + Math.floor(i / bitmap.width)) * width + x + (i % bitmap.width)]! < 128;
      if (Number(dark) !== bitmap.dark[i]) differ++;
    }
    expect(differ).toBe(0);
    expect(bitmap.dark.reduce((a, b) => a + b, 0)).toBeGreaterThan(1000);
    // Nothing printed in the spare dots right of the image
    const spare = 8 * Math.ceil(bitmap.width / 8) - bitmap.width;
    if (dpi === 203) expect(spare).toBeGreaterThan(0);
    for (let row = 0; row < bitmap.height; row++) {
      for (let dot = 0; dot < spare; dot++) expect(grey[(y + row) * width + x + bitmap.width + dot]!).toBeGreaterThanOrEqual(128);
    }
  });

  // The pictograms' drawings (backlog 6.13): EPL2 and TSPL print each as an image, dot for dot where the page puts it;
  // the lettered ones as boxes and text; the symbol beside them read back (a GS1-128 in EPL2, which has no GS1
  // DataMatrix; a GS1 DataMatrix in TSPL, whose GS1-128 is an SSCC's alone)
  it.each([["epl", 203], ["tspl", 300]] as const)("%s: a label of one's own at %i dpi, its pictograms' drawings printed dot for dot", { timeout: 60000 }, async (language, dpi) => {
    const engine = await syntaxEngine();
    const drawings = PICTOGRAM_NAMES.filter((name) => PICTOGRAMS[name].drawing);
    const page: DesignPage = {
      widthMm: 170, heightMm: 100, elements: [
        { id: "bars", kind: "symbol", symbology: language === "epl" ? "gs1-128" : "gs1-datamatrix", ais: null, size: 100, hri: false, xMm: 2, yMm: 2 },
        { id: "lot", kind: "pictogram", pictogram: "lot", heightMm: 5, xMm: 2, yMm: 45 },
        ...drawings.map((name, i) => ({ id: name, kind: "pictogram" as const, pictogram: name, heightMm: 10, xMm: 2 + (i % 4) * 24, yMm: 55 + Math.floor(i / 4) * 16, ...(i === 2 ? { rotation: 180 as const } : {}) })),
      ],
    };
    const designed = designLabel(page, engine.parse("(01)09506000134376(10)B42") as Identified, hriFont(), { environment: "distribution" });
    expect(designed.problems).toEqual([]);
    const printed = printPageFor(designed, dpi);
    const file = PAGES[language](printed);
    const png = render(language, file, printed.widthDots, printed.heightDots, dpi);
    expect(await reads(png)).toEqual(designed.expected);
    const { grey, width } = decodePng(png);
    expect(printed.images).toHaveLength(drawings.length);
    for (const { x, y, bitmap } of printed.images!) {
      let differ = 0;
      for (let i = 0; i < bitmap.width * bitmap.height; i++) {
        const dark = grey[(y + Math.floor(i / bitmap.width)) * width + x + (i % bitmap.width)]! < 128;
        if (Number(dark) !== bitmap.dark[i]) differ++;
      }
      expect(differ).toBe(0);
    }
  });

  // A turned barcode on a label of one's own (backlog 4.2, rotation): printed upright and turned a quarter, a half and
  // three quarters, each alone on a page, every dot of the turned symbol's own box is the upright one's turned about it,
  // the box's corner as turned where the page puts it, and read back each time. Labelize places turned fields otherwise
  // than the guide (labelizeTurned).
  it.each([
    ["epl", 203, "distribution", "gs1-128", "(01)09506000134376(10)B42"],
    ["epl", 300, "retail", "ean13", "(01)09506000134352"],
    ["epl", 203, "distribution", "itf14", "(01)19506000134359"],
    ["epl", 203, "retail", "upce", "(01)00012345000065"],
    ["epl", 300, "retail", "ean8", "(01)00000095012346"],
    ["tspl", 300, "retail", "ean13", "(01)09506000134352"],
    ["tspl", 203, "distribution", "itf14", "(01)19506000134359"],
    ["tspl", 203, "distribution", "gs1-datamatrix", "(01)09506000134376(10)B42"],
    ["tspl", 300, "distribution", "dl-datamatrix", "(01)09506000134376(10)B42"],
    ["tspl", 203, "distribution", "gs1-128", "(00)106141411234567897"],
    ["dpl", 203.2, "retail", "ean13", "(01)09506000134352"],
    ["dpl", 203.2, "distribution", "itf14", "(01)19506000134359"],
    ["dpl", 203.2, "distribution", "gs1-128", "(00)106141411234567897"],
    ["dpl", 203.2, "retail", "upce", "(01)00012345000065"],
    ["dpl", 203.2, "retail", "ean8", "(01)00000095012346"],
  ] as const)("%s: a label of one's own at %s dpi: a %s %s turned, each dot the upright one's", { timeout: 60000 }, async (language, dpi, environment, symbology, elementString) => {
    const engine = await syntaxEngine();
    const identified = engine.parse(elementString) as Identified;
    const pageAt = (rotation: 0 | 90 | 180 | 270) => {
      const page: DesignPage = { widthMm: 150, heightMm: 150, elements: [{ id: "s", kind: "symbol", symbology, ais: null, size: 100, hri: true, rotation, xMm: 20, yMm: 25 }] };
      const designed = designLabel(page, identified, hriFont(), { environment });
      expect(designed.problems).toEqual([]);
      return { designed, printed: printPageFor(designed, dpi) };
    };
    const dark = async ({ printed }: ReturnType<typeof pageAt>) => {
      const file = textFile(PAGES[language](printed));
      const moved = { epl: () => labelizeTurned(file, dpi), tspl: () => labelizeTurnedTspl(file, dpi), dpl: () => labelizeTurnedDpl(file, dpi, printed.heightDots) }[language]();
      const png = render(language, moved, printed.widthDots, printed.heightDots, dpi);
      const { grey, width } = decodePng(png);
      const dots = new Set<number>();
      for (let y = 0; y < printed.heightDots; y++) {
        for (let x = 0; x < printed.widthDots; x++) if (grey[y * width + x]! < 128) dots.add(y * printed.widthDots + x);
      }
      return { file, dots, read: await reads(png) };
    };
    const upright = pageAt(0);
    const before = await dark(upright);
    expect(before.read).toEqual(upright.designed.expected);
    const { x: x0, y: y0 } = upright.printed.symbols[0]!.options;
    for (const rotation of [90, 180, 270] as const) {
      const turned = pageAt(rotation);
      const { x, y, turned: t } = turned.printed.symbols[0]!.options;
      const [w, h] = [t!.width, t!.height];
      const after = await dark(turned);
      expect(after.file).toMatch({
        epl: new RegExp(`^B\\d+,\\d+,${{ 90: 1, 180: 2, 270: 3 }[rotation]},`, "m"),
        tspl: new RegExp(`^(BARCODE \\d+,\\d+,"\\w+",\\d+,\\d,${rotation},|DMATRIX \\d+,\\d+,\\d+,\\d+,c126,x\\d+,r${rotation},)`, "m"),
        dpl: new RegExp(`^${rotation / 90 + 1}[FGCdq]\\w\\w\\d{3}\\d{8}\\d`, "m"),
      }[language]);
      expect(after.read).toEqual(upright.designed.expected);
      const W = upright.printed.widthDots;
      const moved = [...before.dots].map((i) => {
        const [px, py] = [i % W - x0, Math.floor(i / W) - y0];
        const [tx, ty] = rotation === 90 ? [x + h - 1 - py, y + px] : rotation === 180 ? [x + w - 1 - px, y + h - 1 - py] : [x + py, y + w - 1 - px];
        return ty * W + tx;
      });
      const [across, down] = rotation === 180 ? [w, h] : [h, w];
      const inBox = (i: number) => i % W >= x && i % W < x + across && Math.floor(i / W) >= y && Math.floor(i / W) < y + down;
      const turnedDots = new Set(moved);
      const inside = [moved.filter((i) => inBox(i) && !after.dots.has(i)).length, [...after.dots].filter((i) => inBox(i) && !turnedDots.has(i)).length];
      // The studio's text (A) within 3 dots: Labelize draws a turned glyph a dot of its cell off, two at multiplier 2.
      // EAN's and UPC's interpretation line is the printer's own, which Labelize does not turn with the bars (the
      // leading digit up to 23 dots away): read back only.
      const near = (dots: Set<number>, i: number) => Array.from({ length: 49 }, (_, k) => (Math.floor(k / 7) - 3) * W + (k % 7) - 3).some((d) => dots.has(i + d));
      const studioText = !["ean13", "ean8", "upca", "upce"].includes(symbology);
      const text = studioText ? [moved.filter((i) => !near(after.dots, i)).length, [...after.dots].filter((i) => !near(turnedDots, i)).length] : [0, 0];
      expect([rotation, inside, text]).toEqual([rotation, [0, 0], [0, 0]]);
      // The bars' top left corner as turned where the page's layout puts it
      const s = turned.designed.printer.symbols[0]!;
      const bars = s.layout.barRects && s.layout.barRects[1] > s.layout.barRects[0] ? s.layout.rects.slice(...s.layout.barRects) : s.layout.rects;
      const own = [Math.min(...bars.map((r) => r[0])), Math.min(...bars.map((r) => r[1])), Math.max(...bars.map((r) => r[0] + r[2])), Math.max(...bars.map((r) => r[1] + r[3]))];
      const [rx, ry] = turnedRect([own[0]!, own[1]!, own[2]! - own[0]!, own[3]! - own[1]!], s.layout.width, s.layout.height, rotation);
      const toDots = (mm: number) => Math.round((mm / 25.4) * dpi);
      const corner = [...after.dots].filter(inBox).reduce(([cx, cy], i) => [Math.min(cx!, i % W), Math.min(cy!, Math.floor(i / W))], [Infinity, Infinity]);
      // DPL: Labelize draws EAN's and UPC's guard bars 12 dots below the others (UPC-E's 13 since Labelize 1.14.0, its
      // other bars a dot shorter), the layout 5X, so their bars' top is 5X - 12 dots lower than the layout's (as for a
      // symbol alone, above); turned 270° that side is the box's left
      const long = symbology === "upce" ? 13 : 12;
      const guards = language === "dpl" && rotation === 270 && ["ean13", "ean8", "upca", "upce"].includes(symbology) ? 5 * turned.printed.symbols[0]!.options.dotsPerModule - long : 0;
      expect([rotation, ...corner]).toEqual([rotation, toDots(s.xMm + rx * s.layout.xMm) + guards, toDots(s.yMm + ry * s.layout.xMm)]);
      expect(moved.filter(inBox).length).toBeGreaterThan(500);
    }
  });

  // A turned text block on a label of one's own (backlog 4.2, rotation): A turned, its capitals' top side where the page
  // puts it and its first letter where the line starts, within Labelize's cell dot (two at multiplier 2) and the
  // letter's side bearing; the printer's fixed-pitch font sets how far it runs.
  it.each([["epl", 203], ["epl", 300], ["tspl", 203], ["tspl", 300], ["dpl", 203.2], ["dpl", 304.8]] as const)("%s: a label of one's own at %s dpi: a line of text turned each way, where the page puts it", { timeout: 60000 }, async (language, dpi) => {
    const engine = await syntaxEngine();
    for (const rotation of [90, 180, 270] as const) {
      const page: DesignPage = { widthMm: 80, heightMm: 80, elements: [{ id: "t", kind: "text", text: "EXP {10}", heightMm: 4, rotation, xMm: 30, yMm: 30 }] };
      const designed = designLabel(page, engine.parse("(01)09506000134376(10)B42") as Identified, hriFont(), { environment: "distribution" });
      const printed = printPageFor(designed, dpi);
      const file = textFile(PAGES[language](printed));
      expect(file).toMatch({
        epl: new RegExp(`^A\\d+,\\d+,${{ 90: 1, 180: 2, 270: 3 }[rotation]},`, "m"),
        tspl: new RegExp(`^TEXT \\d+,\\d+,"\\d",${rotation},`, "m"),
        dpl: new RegExp(`^${rotation / 90 + 1}[0-2](\\w)\\1(?:000)\\d{8}EXP B42$`, "m"),
      }[language]);
      const turnedFile = { epl: () => labelizeTurned(file, dpi), tspl: () => labelizeTurnedTspl(file, dpi), dpl: () => labelizeTurnedDpl(file, dpi, printed.heightDots) }[language]();
      const { grey, width } = decodePng(render(language, turnedFile, printed.widthDots, printed.heightDots, dpi));
      let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
      for (let y = 0; y < printed.heightDots; y++) {
        for (let x = 0; x < printed.widthDots; x++) {
          if (grey[y * width + x]! >= 128) continue;
          [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
        }
      }
      const t = printed.texts[0]!;
      const [w, c] = [t.widthDots, t.heightDots];
      const [capitals, start] = rotation === 90 ? [right + 1 - (t.x + c), top - t.y]
        : rotation === 180 ? [bottom + 1 - (t.y + c), t.x + w - (right + 1)]
        : [left - t.x, t.y + w - (bottom + 1)];
      expect([rotation, Math.abs(capitals) <= 2]).toEqual([rotation, true]);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(start).toBeLessThanOrEqual(Math.ceil(c / 5));
    }
  });

  it("EPL2: the GS1 Logistic Label refused where EPL2 cannot write it, with the reason", () => {
    const base = { size: "a5" as const, spec: specificationFor(5, "gs1-128")!, table: 5, percent: 100 };
    // (37) has no predefined length and is not last in its symbol: EPL2's UCC/EAN 128 cannot separate it
    const batch = logisticLabel({ ...base, elementString: "(00)106141411234567897(02)09506000134376(37)24(10)ABC123" }, hriFont());
    expect(() => eplLogisticLabel(batch, 203, 4)).toThrow(/no predefined length only last/);
    const gs1dm = logisticLabel({ ...base, elementString: "(00)106141411234567897", twoD: { symbology: "gs1-datamatrix", data: "(00)106141411234567897" } }, hriFont());
    expect(() => eplLogisticLabel(gs1dm, 203, 4)).toThrow(/Data Matrix \(the b command\) has no FNC1/);
  });

  // The studio's text under a symbol in DPL and TSPL: its top must land where the layout puts it, the gap below the bars
  // (in DPL the cell's bottom is the record's row); centred by the font's pitch
  it.each([["dpl", "gs1-128", "(00)106141411234567897", 0.495], ["dpl", "itf14", "19506000134359", 0.5], ["tspl", "gs1-128", "(00)106141411234567897", 0.495]] as const)("%s: %s's text under the bars where the layout puts it", (language, symbology, data, xMm) => {
    const o = options(xMm, 203);
    const { grey, width } = decodePng(render(language, WRITERS[language](symbology, data, o), o.widthDots, o.heightDots, 203));
    const bottom = o.y + o.barHeightDots;
    let top = Infinity;
    let left = width;
    let right = 0;
    grey.forEach((value, index) => {
      const row = Math.floor(index / width);
      if (value >= 128 || row < bottom + 2) return;
      top = Math.min(top, row);
      left = Math.min(left, index % width);
      right = Math.max(right, index % width);
    });
    const gap = symbology === "itf14" ? Math.round((1.02 / 25.4) * 203) : 2 * o.dotsPerModule;
    expect(Math.abs(top - (bottom + gap))).toBeLessThanOrEqual(2);
    // ITF-14's 14 digits, capitals 2.2 mm (18 dots) high, in font 1 at 2 (a cell 26 dots high at 203 dpi, capitals 0.72
    // of it): the manual's pitch of 9 dots, the last one's spacing of 2 left out, twice, centred under the symbol.
    // Labelize draws the font a little narrower, so the left edge is what is compared: the first digit, a 1, whose ink
    // starts a few dots into its cell
    if (symbology === "itf14") {
      const symbolWidth = (7 * 18 + 9) * o.dotsPerModule;
      const inside = left - (o.x + Math.round((symbolWidth - (14 * 9 - 2) * 2) / 2));
      expect(inside).toBeGreaterThanOrEqual(0);
      expect(inside).toBeLessThanOrEqual(4);
    }
    // TSPL: GS1-128's element string centred under its 156 modules, within the glyphs' side bearings (in DPL Labelize
    // draws the font narrower than the manual's pitch, as above)
    if (language === "tspl") expect(Math.abs((left + right + 1) / 2 - (o.x + (156 * o.dotsPerModule) / 2))).toBeLessThanOrEqual(3);
    expect(right).toBeGreaterThan(left);
  });

  it.each([["tspl", tsplTestLabel], ["epl", eplTestLabel], ["dpl", dplTestLabel]] as const)("%s: a test label, the symbol read and the ruler 50 mm", async (language, test) => {
    const o = { ...options(0.495, 203), heightDots: 400 };
    const file = test(language === "epl" ? "dl-datamatrix" : "dl-qrcode", "https://id.gs1.org/01/09506000134352", o, ["Printer: any printer, 203 dpi"]);
    // DPL's rows count from the bottom: its canvas is the test label's own height (the label, 14 mm, a line a note)
    const height = language === "dpl" ? o.heightDots + Math.round((14 / 25.4) * 203) + Math.round(Math.round((2.2 / 25.4) * 203) * 1.4) : o.heightDots + 200;
    const png = render(language, file, o.widthDots, height, 203);
    expect((await reads(png)).length).toBe(1);
    // The symbol where the label puts it: in DPL its rows count from the test label's bottom (Labelize draws the QR code
    // eight modules higher, as above)
    if (language === "dpl") {
      const ink = decodePng(png);
      const top = ink.grey.findIndex((value) => value < 128);
      expect(Math.abs(Math.floor(top / ink.width) - (o.y - 8 * o.dotsPerModule))).toBeLessThanOrEqual(1);
    }
    // The ruler's line: the longest run of black on a row below the label
    const { grey, width } = decodePng(png);
    let longest = 0;
    for (let row = o.heightDots; row < grey.length / width; row++) {
      let run = 0;
      for (let col = 0; col < width; col++) {
        run = grey[row * width + col]! < 128 ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    }
    expect(longest).toBe(400); // 50 mm at 8 dots a millimetre
  });
});

// The patients' wristbands (backlog 8.27): each template's page, 25 mm across and turned, as each language prints it:
// what a language writes, Labelize prints (its turned fields placed as Labelize places them, labelizeTurnedTspl) and
// ZXing reads, both GS1 DataMatrix with the data; what it cannot write is refused with the reason (EPL2 has no Data
// Matrix, DPL's has no FNC1). ZPL's are printed by Labelary (labelary.test.ts).
describe("the patients' wristbands in TSPL, EPL2 and DPL", () => {
  const BANDS = ["patient-wristband", "patient-wristband-child", "newborn-wristband"] as const;
  it.each(BANDS.flatMap((id) => [203, 300].map((dpi) => [id, dpi] as const)))("%s in TSPL at %i dpi: both symbols read back", { timeout: 60000 }, async (id, dpi) => {
    const engine = await syntaxEngine();
    const band = templateById(id)!;
    const designed = designLabel(band.page, identify(engine, band.identification, "https://id.gs1.org"), hriFont(), { environment: "gsrn" });
    expect(designed.problems).toEqual([]);
    const printed = printPageFor(designed, dpi);
    // The symbols alone are read: the turned TEXT lines are left out, as placing each as Labelize does takes two
    // prints of a large canvas (the text's turned placement is tested above)
    const file = (tsplPage(printed) as string).split("\r\n").filter((line) => !line.startsWith("TEXT ")).join("\r\n");
    expect(file).toContain("DMATRIX");
    const png = render("tspl", labelizeTurnedTspl(file, dpi), printed.widthDots, printed.heightDots, dpi);
    expect(await reads(png)).toEqual(designed.expected);
    expect(designed.expected.length).toBe(2);
  });

  it.each(BANDS.flatMap((id) => [[id, "EPL2"], [id, "DPL"]] as const))("%s in %s: refused, with the reason", async (id, language) => {
    const engine = await syntaxEngine();
    const band = templateById(id)!;
    const designed = designLabel(band.page, identify(engine, band.identification, "https://id.gs1.org"), hriFont(), { environment: "gsrn" });
    if (language === "EPL2") expect(() => eplPage(printPageFor(designed, 203))).toThrow(EplUnsupportedError);
    else expect(() => dplPage(printPageFor(designed, 203.2))).toThrow(/DPL's Data Matrix \(W1c\) has no FNC1/);
  });
});

describe("what TSPL, EPL2 and DPL refuse, with the reason", () => {
  const o = options(0.33, 203);
  it.each([
    ["tspl", "gs1-128", "(01)09506000134352(10)ABC", /SSCC \(00\) alone/],
    ["tspl", "gs1-128", "(00)106141411234567897(02)09506000134376(37)24", /SSCC \(00\) alone/],
    ["tspl", "gs1-128", "(01)09506000134352", /SSCC \(00\) alone/],
    ["tspl", "ean8", "95012346", /does not draw it/],
    ["tspl", "upca", "614141000036", /does not draw it/],
    ["tspl", "databar-omni", "(01)09506000134352", /RSS command/],
    ["tspl", "gs1-qrcode", "(01)09506000134352", /no FNC1/],
    ["epl", "gs1-datamatrix", "(01)09506000134352", /has no FNC1/],
    ["epl", "dl-qrcode", "https://id.gs1.org/01/09506000134352", /Japanese printer models only/],
    ["epl", "gs1-128", "(01)09506000134352(10)ABC(17)271231", /only last/],
    ["epl", "databar-omni", "(01)09506000134352", /RSS-14/],
    ["epl", "dl-datamatrix", 'https://example.com/a"b', /double quote or a backslash/],
    ["epl", "gs1-128", '(01)09506000134352(10)a"b', /double quote or a backslash/],
    ["dpl", "gs1-datamatrix", "(01)09506000134352", /no FNC1/],
    ["dpl", "gs1-128", "(01)09506000134352(10)ABC", /SSCC \(00\) alone/],
    ["dpl", "gs1-128", "(00)106141411234567897(02)09506000134376(37)24", /SSCC \(00\) alone/],
    ["dpl", "databar-omni", "(01)09506000134352", /RSS \(W1k\)/],
    ["dpl", "gs1-qrcode", "(01)09506000134352", /cannot print a GS1 QR Code/],
  ] as const)("%s refuses %s %s", (language, symbology, data, reason) => {
    const error = (() => {
      try {
        WRITERS[language](symbology, data, o);
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(error).toBeInstanceOf({ tspl: TsplUnsupportedError, epl: EplUnsupportedError, dpl: DplUnsupportedError }[language]);
    expect(error).toBeInstanceOf(PrinterUnsupportedError);
    expect((error as Error).message).toMatch(reason);
  });

  it("EPL2 prints EAN and UPC with a narrow bar of 2 to 4 dots only", () => {
    expect(() => eplLabel("ean13", "9506000134352", { ...o, dotsPerModule: 5 })).toThrow(/2 to 4 dots/);
    expect(() => eplLabel("ean13", "9506000134352", { ...o, dotsPerModule: 1 })).toThrow(/2 to 4 dots/);
  });

  it("DPL refuses what its records cannot hold: a module over 24 dots, a QR module between tenths of a millimetre, a line break, one mode", () => {
    expect(() => dplLabel("ean13", "9506000134352", { ...o, dotsPerModule: 25 })).toThrow(/1 to 24/);
    expect(() => dplLabel("itf14", "19506000134359", { ...o, dotsPerModule: 9 })).toThrow(/a wide bar of 1 to 24 dots; ITF-14's needs 27/);
    expect(() => dplLabel("dl-qrcode", "https://id.gs1.org/01/09506000134352", { ...o, dpi: 600, dotsPerModule: 1 })).toThrow(/tenths of a millimetre: 1 dots at 600 dpi/);
    expect(() => dplLabel("dl-qrcode", "https://id.gs1.org/01/09506000134352", { ...o, qrMode: "byte" })).toThrow(/automatic mode/);
    expect(() => dplLabel("dl-datamatrix", "https://example.com/a\rb", o)).toThrow(/line break/);
    expect(() => dplLabel("gs1-128", "(00)106141411234567897", { ...o, parts: ["(00)106141411234567897", "(02)09506000134376(37)24"] })).toThrow(/SSCC \(00\) alone/);
  });

  it("TSPL writes an SSCC as EAN128 with its 20 digits, check digit included, and refuses GS1-128 in several symbols", () => {
    // Labelize computes the check digit from the first 19 digits; a printer that puts FNC1 before the digits as they come
    // takes the 20th as written: the same symbol either way
    expect(tsplLabel("gs1-128", "(00)106141411234567897", { ...o, hri: false })).toContain(`\r\nBARCODE ${o.x},${o.y},"EAN128",${o.barHeightDots},0,0,${o.dotsPerModule},${o.dotsPerModule},"00106141411234567897"\r\nPRINT`);
    expect(() => tsplLabel("gs1-128", "(00)106141411234567897", { ...o, parts: ["(00)106141411234567897", "(02)09506000134376(37)24"] })).toThrow(/SSCC \(00\) alone/);
  });

  it("DPL counts in tenths of a millimetre from the label's bottom left corner: the record's row and column", () => {
    // A label 50 mm high at 203 dpi: an EAN-13 at 10 mm from the left whose guard bars end 30 mm from the top
    const file = dplLabel("ean13", "9506000134352", { ...options(0.33, 203), x: 80, y: Math.round((30 / 25.4) * 203) - 15 - 183, heightDots: Math.round((50 / 25.4) * 203), barHeightDots: 183 });
    expect(file.startsWith("\x02L\rm\rD11\rz\r")).toBe(true);
    expect(file).toMatch(/\r1F33229(\d{4})0100950600013435\r/);
    expect(Number(/\r1F33229(\d{4})/.exec(file)![1])).toBeCloseTo(200, -1); // 20 mm up from the bottom, within a dot
    expect(file.endsWith("\rQ0001\rE\r")).toBe(true);
  });

  it("text beside a symbol is refused: the printer's font sets its width", () => {
    expect(() => tsplLabel("gs1-datamatrix", "(01)09506000134352(10)ABC", { ...o, hriPosition: "left" })).toThrow(/below or above/);
    expect(() => eplLabel("gs1-128", "(01)09506000134352(10)ABC", { ...o, hriPosition: "right" })).toThrow(/below or above/);
    expect(() => dplLabel("gs1-128", "(00)106141411234567897", { ...o, hriPosition: "left" })).toThrow(/below or above/);
  });

  it("TSPL quotes a double quote as \\[\"], as its manual says (read back above)", () => {
    expect(tsplLabel("dl-qrcode", 'https://example.com/a"b', options(0.495, 203))).toContain('"https://example.com/a\\["]b"');
  });
});
