import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import {
  DRAWING_GAP, MATRIX_EXPECTED, reportPages, SHEET_RULER_MM, syntaxEngine, testSheet, testSheetCsv, testSheetDocument, testSheetPdf,
  VERIFIER_FIELD_MM, type TestSheetItem,
} from "../src/index.ts";
import { drawPdf } from "./files.ts";
import { hriFont } from "./font.ts";

// The verifier's test sheet (backlog 8.5): every symbol read back by ZXing from the PDF as printed (600 dpi), with its
// symbology identifier and data, and measured there against the values the sheet tells the verifier to expect; the
// values themselves against the symbol standards' own counts; each symbol within a handheld verifier's field of view.

const font = hriFont();
const DPI = 600;
let items: TestSheetItem[];
let pdf: Uint8Array;

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
  items = testSheet(await syntaxEngine(), font);
  pdf = await testSheetPdf(items, font, "test");
}, 60_000);

const px = (mm: number) => (mm * DPI) / 25.4;

describe("the verifier's test sheet (backlog 8.5)", () => {
  it("has the symbols the standards count: modules across and down, X-dimension, quiet zones", () => {
    const counts = items.map(({ expected: e }) => [e.id, e.identifier, e.modules, e.rows, Number(e.xMm.toFixed(3)), e.quietZone.join("/")]);
    expect(counts).toEqual([
      ["T01", "]E0", 95, null, 0.264, "11/7"],
      ["T02", "]E0", 95, null, 0.33, "11/7"],
      ["T03", "]E0", 95, null, 0.495, "11/7"],
      ["T04", "]E0", 95, null, 0.33, "9/9"],
      ["T05", "]E4", 67, null, 0.33, "7/7"],
      ["T06", "]E0", 51, null, 0.33, "9/7"],
      ["T07", "]I1", 120.5, null, 0.495, "10/10"], // 4 + 14 x (3 + 2 x 2.5) + 4.5
      ["T08", "]C1", 134, null, 0.396, "10/10"], // start C, FNC1, 8 pairs, check, stop: 12 x 11 + 13 - 11
      ["T09", "]e0", 96, null, 0.33, "0/0"],
      ["T10", "]e0", 200, null, 0.33, "0/0"],
      ["T11", "]d2", 22, 22, 0.304, "1/1"],
      ["T12", "]d2", 22, 22, 0.38, "1/1"],
      ["T13", "]d2", 22, 22, 0.495, "1/1"],
      ["T14", "]Q1", 29, 29, 0.396, "4/4"], // version 3
      ["T15", "]Q1", 29, 29, 0.495, "4/4"],
      ["T16", "]d1", 24, 24, 0.495, "1/1"],
    ]);
    // EAN/UPC's bars at the section 5.2.3.4 height for X (22.85 mm at 0.330 mm), ITF-14's and GS1-128's at the table's
    expect(items.map(({ expected: e }) => e.barHeightMm?.toFixed(2) ?? null)).toEqual([
      "18.28", "22.85", "34.27", "22.85", "18.23", "22.85", "31.75", "12.70", "15.19", "11.23", null, null, null, null, null, null,
    ]);
  });

  it("fits every symbol, with the quiet zones it needs, in a handheld verifier's field of view", () => {
    for (const { expected: e } of items) {
      const [left, right] = e.quietZone;
      const width = e.widthMm + (left + right) * e.xMm;
      const height = e.heightMm + (e.matrix ? 2 * left * e.xMm : 0);
      expect(width, e.id).toBeLessThanOrEqual(VERIFIER_FIELD_MM.width);
      expect(height, e.id).toBeLessThanOrEqual(VERIFIER_FIELD_MM.height);
    }
  });

  it("prints every symbol at real size: read back from the PDF with its identifier and data, as wide as expected", async () => {
    const found: string[] = [];
    for (const page of [1, 2]) {
      const png = drawPdf(pdf, DPI, page);
      const results = await readBarcodes(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), {
        formats: [], textMode: "HRI", tryHarder: true, maxNumberOfSymbols: 20,
      });
      const seen: string[] = [];
      for (const r of results) {
        // A symbol read twice (another scan line) is one symbol
        const where = `${r.text} ${Math.round(r.position.topLeft.x / 20)}`;
        if (seen.includes(where)) continue;
        seen.push(where);
        const item = items.find(({ expected: e }) => `${e.identifier} ${e.data}` === `${r.symbologyIdentifier} ${r.text}`
          && Math.abs(r.position.topRight.x - r.position.topLeft.x - px(e.widthMm)) <= 0.01 * px(e.widthMm) + 2
          && !found.includes(e.id));
        // GS1 DataBar Expanded is found without its outer guard modules, two each side (ZXing's position)
        const expanded = items.find(({ expected: e }) => e.id === "T10" && `${e.identifier} ${e.data}` === `${r.symbologyIdentifier} ${r.text}`
          && Math.abs(r.position.topRight.x - r.position.topLeft.x - px((e.modules - 4) * e.xMm)) <= 3);
        const id = item?.expected.id ?? expanded?.expected.id;
        expect(id, `${r.symbologyIdentifier} ${r.text} ${r.position.topRight.x - r.position.topLeft.x} px`).toBeDefined();
        found.push(id!);
      }
    }
    expect(found.sort()).toEqual(items.map((i) => i.expected.id));
  }, 60_000);

  it("draws each symbol unscaled, the ruler 100 mm long, and gives the 2D values and a table for the results", () => {
    const doc = testSheetDocument(items, font);
    const pages = reportPages(doc).join("\n");
    // Placed by a translation alone, never a scale
    expect(pages.match(/^q 1 0 0 1 [\d.]+ [\d.]+ cm$/gm)).toHaveLength(items.length + 1);
    // Side by side with DRAWING_GAP between them, so that a verifier's window centred on one sees little of another
    const at = [...pages.matchAll(/^q 1 0 0 1 ([\d.]+) [\d.]+ cm$/gm)].map((m) => Number(m[1])).slice(1);
    const widths = items.map(({ drawn }) => drawn.layout.width * drawn.layout.xMm * 72 / 25.4);
    let beside = 0;
    for (let i = 1; i < at.length; i++) {
      if (at[i]! <= at[i - 1]!) continue; // a new line
      beside++;
      expect(at[i]! - at[i - 1]!, items[i]!.expected.id).toBeGreaterThanOrEqual(widths[i - 1]! + DRAWING_GAP - 0.01);
    }
    expect(beside).toBeGreaterThan(5);
    const ruler = (SHEET_RULER_MM * 72) / 25.4;
    expect(pages).toContain(`0 22.677 m ${ruler.toFixed(3)} 22.677 l S`);
    const rule = doc.blocks.find((b) => b.kind === "drawings");
    const content = rule?.kind === "drawings" ? rule.drawings[0]!.content : "";
    expect(content.match(/ l S$/gm)).toHaveLength(1 + SHEET_RULER_MM + 1); // its line and a tick each mm, both ends
    expect(content.match(/\) Tj ET$/gm)).toHaveLength(11); // 0 to 100
    const tables = doc.blocks.filter((b) => b.kind === "table");
    expect(tables.map((t) => t.kind === "table" && t.rows.length)).toEqual([items.length, items.length, MATRIX_EXPECTED.length, items.length]);
    const sizes = tables[1]!;
    expect(sizes.kind === "table" && sizes.rows[6]).toEqual([
      "T07", "0.495 mm (19.5 mil)", "59.65 x 31.75 mm, 120.5 modules", "31.75 mm", "10X (4.95 mm) left, 10X (4.95 mm) right; wide-to-narrow ratio 2.5:1", "1.5/10/660",
    ]);
    expect(sizes.kind === "table" && sizes.rows[10]).toEqual(["T11", "0.304 mm (12.0 mil)", "6.69 x 6.69 mm, 22 x 22 modules", "-", "1X (0.30 mm) each side", "1.5/08/660"]);
  });

  it("gives the expected values as CSV, with empty columns for the results", () => {
    const lines = testSheetCsv(items).trim().split(/\r?\n/);
    expect(lines).toHaveLength(items.length + 1);
    expect(lines[0]).toMatch(/^id,symbol,environment,table,size_percent,identifier,data,x_mm,x_mil,x_min_mm,x_max_mm,.*,measured_grade,measured_x_mm,measured_identifier,measured_data,data_as_expected,notes$/);
    expect(lines[2]).toBe("T02,EAN-13,retail,1,100,]E0,9506000134352,0.330,13.0,0.264,0.660,95,,31.35,22.85,22.85,11,7,1.5/06/660,,,,,,,");
    expect(lines[14]).toBe("T14,QR code (GS1 Digital Link),retail,1,80,]Q1,https://id.gs1.org/01/09506000134352/10/AB123,0.396,15.6,0.396,0.990,29,29,11.48,11.48,,4,4,1.5/12/660,,,,,,,");
  });
});
