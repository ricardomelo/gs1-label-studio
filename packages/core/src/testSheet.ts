// A test sheet for a barcode verifier (backlog 8.5): symbols the studio draws, each at a known X-dimension, printed at
// real size on A4, and for each the values a verifier should report — not print quality (reflectance, contrast, which
// depend on the printer, the paper and the ink), but structure: what the symbol carries and how it reads (the
// symbology identifier and the data), and its geometry as drawn (X-dimension, size in modules and in millimetres, bar
// height, the quiet zones the table asks for, the 2D grid). A verifier that reports other values than these on a sheet
// printed at 100 % finds a printer that scales, spreads or shrinks; one that reports the same values confirms the files.
//
// The symbols are the studio's own labels, made as the command line makes them (`designFor`, `labelFor`): each can be
// made again in the Barcode Studio with the environment and size its caption gives. Every symbol fits the field of view
// of a handheld verifier such as the Microscan LVS-9580 (76 by 51 mm with its quiet zones, its manual says), so the
// GS1-128 carries a GTIN alone at 80 % and ITF-14 has bearer bars rather than a frame; a symbol wider than that (a
// logistic label's SSCC) needs the verifier's stitching. Like every file the studio makes, the sheet is in English.

import { BAR_HEIGHT, type LinearKind } from "./linear.ts";
import type { HriFont } from "./hri.ts";
import { fieldsOf, identify } from "./identify.ts";
import { designFor } from "./labelDesign.ts";
import { labelFor, type DrawnLabel } from "./batch.ts";
import { BARS, drawnWidths, type Bearer } from "./layout.ts";
import { widthInModules } from "./encode.ts";
import { ENVIRONMENTS } from "./environments.ts";
import { pdfContent } from "./pdf.ts";
import { pyFixed } from "./pyformat.ts";
import { expectedReads } from "./scan.ts";
import { specificationFor, type SymbolSpecification } from "./specifications.ts";
import { SYMBOLOGIES, type SymbologyId } from "./symbologies.ts";
import type { SyntaxEngine } from "./syntax.ts";
import { reportPdf, type ReportBlock, type ReportDocument } from "./checkReport.ts";
import { toDelimited } from "./report.ts";
import { MM_PER_INCH } from "./dots.ts";

/** One symbol of the sheet: its data, and how the studio makes it (the Barcode Studio's environment and size). */
export interface TestSheetSymbol {
  id: string;
  data: string;
  symbology: SymbologyId;
  environment: string;
  /** Percentage of the environment's (or its table's row's) target X-dimension, one the studio offers. */
  size: number;
  bearer?: Bearer;
}

/** The sheet's symbols: EAN/UPC at three sizes, ITF-14, GS1-128, GS1 DataBar, GS1 DataMatrix, and the GS1 Digital Link's QR code and Data Matrix. */
export const TEST_SHEET_SYMBOLS: readonly TestSheetSymbol[] = [
  { id: "T01", data: "(01)09506000134352", symbology: "ean13", environment: "retail", size: 80 },
  { id: "T02", data: "(01)09506000134352", symbology: "ean13", environment: "retail", size: 100 },
  { id: "T03", data: "(01)09506000134352", symbology: "ean13", environment: "retail", size: 150 },
  { id: "T04", data: "(01)00614141000036", symbology: "upca", environment: "retail", size: 100 },
  { id: "T05", data: "(01)00000096385074", symbology: "ean8", environment: "retail", size: 100 },
  { id: "T06", data: "(01)00012345000065", symbology: "upce", environment: "retail", size: 100 },
  { id: "T07", data: "(01)19506000134359", symbology: "itf14", environment: "distribution", size: 100, bearer: "bars" },
  { id: "T08", data: "(01)19506000134359", symbology: "gs1-128", environment: "other", size: 80 },
  { id: "T09", data: "(01)09506000134352", symbology: "databar-omni", environment: "retail", size: 100 },
  { id: "T10", data: "(01)09506000134352(3103)000750", symbology: "databar-expanded", environment: "retail", size: 100 },
  { id: "T11", data: "(01)09506000134352(17)271231(10)AB123(21)12345", symbology: "gs1-datamatrix", environment: "healthcare", size: 80 },
  { id: "T12", data: "(01)09506000134352(17)271231(10)AB123(21)12345", symbology: "gs1-datamatrix", environment: "healthcare", size: 100 },
  { id: "T13", data: "(01)09506000134352(17)271231(10)AB123(21)12345", symbology: "gs1-datamatrix", environment: "retail", size: 100 },
  { id: "T14", data: "https://id.gs1.org/01/09506000134352/10/AB123", symbology: "dl-qrcode", environment: "retail", size: 80 },
  { id: "T15", data: "https://id.gs1.org/01/09506000134352/10/AB123", symbology: "dl-qrcode", environment: "retail", size: 100 },
  { id: "T16", data: "https://id.gs1.org/01/09506000134352/10/AB123", symbology: "dl-datamatrix", environment: "retail", size: 100 },
];

/** A verifier's field of view, in mm, that every symbol with its quiet zones fits (the LVS-9580's manual: 3 by 2 inches). */
export const VERIFIER_FIELD_MM = { width: 76, height: 51 } as const;

/** The ruler at the top of the sheet, in mm: what a print at 100 % measures. */
export const SHEET_RULER_MM = 100;

/** What a verifier should report for one symbol, from the symbol as the studio drew it. */
export interface ExpectedValues {
  id: string;
  /** The symbol's name, as the studio names it. */
  symbol: string;
  /** The scanning environment, its symbol specification table, and the size, as the Barcode Studio offers them. */
  environment: string;
  table: number;
  size: number;
  /** The symbology identifier (ISO/IEC 15424) a reader transmits. */
  identifier: string;
  /** The data as a reader gives it after the identifier: a GS1 symbol's in bracketed form, an EAN/UPC's as its GTIN-13. */
  data: string;
  xMm: number;
  /** The X-dimensions the symbol's table allows, in mm: minimum and maximum (backlog 8.19 compares the measured one). */
  xRange: readonly [number, number];
  /** The symbol without its quiet zones: modules across (and down, for a 2D or stacked symbol), and in mm. */
  modules: number;
  rows: number | null;
  widthMm: number;
  heightMm: number;
  /** The bars' height (a linear symbol's normal bars, not EAN/UPC's guard bars); null for a 2D symbol. */
  barHeightMm: number | null;
  /** The quiet zones the table asks for, in X: left and right (all four sides of a 2D symbol). */
  quietZone: readonly [number, number];
  /** The minimum print quality the table asks for, as it writes it: grade/aperture/wavelength. */
  quality: string;
  /** ITF-14's wide-to-narrow ratio; null for other symbols. */
  ratio: number | null;
  matrix: boolean;
}

/** One symbol of the sheet, drawn, with its expected values. */
export interface TestSheetItem {
  symbol: TestSheetSymbol;
  drawn: DrawnLabel;
  expected: ExpectedValues;
}

/** The sheet's symbols, each drawn as the studio draws it, and what a verifier should report for each. */
export function testSheet(engine: SyntaxEngine, font: HriFont, symbols: readonly TestSheetSymbol[] = TEST_SHEET_SYMBOLS): TestSheetItem[] {
  return symbols.map((symbol) => {
    const identified = identify(engine, fieldsOf(engine.parse(symbol.data)), null);
    const design = designFor(identified, { symbology: symbol.symbology, environment: symbol.environment, size: symbol.size, hri: "full" });
    const drawn = labelFor(identified, { ...design, ...(symbol.bearer ? { bearer: symbol.bearer } : {}) }, font);
    return { symbol, drawn, expected: expectedValues(symbol, drawn) };
  });
}

/** What the drawn symbol should measure and read as. */
function expectedValues(symbol: TestSheetSymbol, drawn: DrawnLabel): ExpectedValues {
  const { options, layout, geometry } = drawn;
  const table = ENVIRONMENTS[symbol.environment]!.table;
  const spec: SymbolSpecification = options.spec ?? specificationFor(table, symbol.symbology)!;
  const x = layout.xMm;
  const [read] = expectedReads(options);
  const space = read!.indexOf(" ");
  const matrix = geometry.kind === "matrix" && !BARS.includes(symbol.symbology);
  const modules = geometry.kind === "matrix" ? geometry.cols
    // ITF-14 as drawn (its wide bars at 2.5); the others whole, GS1 DataBar's guard spaces included (it needs no quiet zone)
    : symbol.symbology === "itf14" ? drawnWidths("itf14", geometry.widths).reduce((a, b) => a + b, 0) : widthInModules(geometry);
  const rows = geometry.kind === "matrix" ? geometry.rows : null;
  const barHeight = matrix ? null : symbol.symbology in BAR_HEIGHT ? BAR_HEIGHT[symbol.symbology as LinearKind] * x : layout.barHeight! * x;
  const quietZone: readonly [number, number] = typeof spec.quietZone === "number" ? [spec.quietZone, spec.quietZone] : spec.quietZone;
  return {
    id: symbol.id, symbol: SYMBOLOGIES[symbol.symbology].name, environment: symbol.environment, table, size: symbol.size,
    identifier: read!.slice(0, space), data: read!.slice(space + 1), xMm: x, xRange: [spec.x[0], spec.x[2]], modules, rows,
    widthMm: modules * x, heightMm: matrix ? rows! * x : barHeight!, barHeightMm: barHeight, quietZone, quality: spec.quality,
    ratio: symbol.symbology === "itf14" ? 2.5 : null, matrix,
  };
}

const mm = (value: number, digits = 2) => pyFixed(value, digits);
const mil = (xMm: number) => pyFixed(xMm / 0.0254, 1);

/** The X-dimension in mm and mils, as a verifier set to metric or English units shows it. */
export function xText(e: ExpectedValues): string {
  return `${mm(e.xMm, 3)} mm (${mil(e.xMm)} mil)`;
}

/** The symbol's size without its quiet zones, in modules and mm. */
export function sizeText(e: ExpectedValues): string {
  const modules = e.matrix ? `${e.rows} x ${e.modules} modules` : `${e.modules} modules`;
  return `${mm(e.widthMm)} x ${mm(e.heightMm)} mm, ${modules}`;
}

/** The quiet zones the table asks for, in X and mm. */
export function quietText(e: ExpectedValues): string {
  const [left, right] = e.quietZone;
  if (e.matrix) return `${left}X (${mm(left * e.xMm)} mm) each side`;
  if (!left && !right) return "none required";
  return `${left}X (${mm(left * e.xMm)} mm) left, ${right}X (${mm(right * e.xMm)} mm) right`;
}

/** The ISO/IEC 15415 values of a 2D symbol printed as drawn, and the limits of grade A, as the sheet says them. */
export const MATRIX_EXPECTED = [
  ["Axial non-uniformity", "0.00", "A up to 0.06"],
  ["Grid non-uniformity", "0.00", "A up to 0.38"],
  ["Unused error correction", "100 %", "A from 62 %"],
  ["Fixed pattern damage", "A", "A"],
  ["Print growth (horizontal and vertical)", "0 %", "not graded: it shows ink spread (+) or shrinkage (-)"],
] as const;

/** A 100 mm ruler with a tick every mm (longer each 5 and 10 mm), numbered each 10 mm, as a drawing. */
function ruler(): { content: string; width: number; height: number } {
  const pt = 72 / MM_PER_INCH;
  const f = (v: number) => pyFixed(v, 3);
  const height = 8 * pt;
  const ops = ["0 0 0 1 K", `${f(0.15 * pt)} w`, `0 ${f(height)} m ${f(SHEET_RULER_MM * pt)} ${f(height)} l S`];
  for (let i = 0; i <= SHEET_RULER_MM; i++) {
    const tick = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2;
    ops.push(`${f(i * pt)} ${f(height)} m ${f(i * pt)} ${f(height - tick * pt)} l S`);
  }
  for (let i = 0; i <= SHEET_RULER_MM; i += 10) {
    const label = String(i);
    ops.push(`BT /F1 6.5 Tf ${f(i * pt - label.length * 1.8)} 0 Td (${label}) Tj ET`);
  }
  return { content: ops.join("\n"), width: SHEET_RULER_MM * pt, height };
}

/** The sheet's blocks: how to print it, the ruler and the symbols at real size, the expected values, and a results table to fill in. */
export function testSheetDocument(items: readonly TestSheetItem[], font: HriFont, version = ""): ReportDocument {
  const drawings = items.map(({ drawn, expected: e }) => {
    const page = pdfContent(drawn.layout, font);
    return { content: page.content, width: page.width, height: page.height, caption: `${e.id} ${e.symbol}, X ${mm(e.xMm, 3)} mm (${e.environment}, ${e.size} %)` };
  });
  const ruled = ruler();
  const matrixIds = items.filter((i) => i.expected.matrix).map((i) => i.expected.id);
  const blocks: ReportBlock[] = [
    { kind: "title", text: "Verifier test sheet" },
    {
      kind: "paragraph",
      text: `Print this page at 100 % ("actual size", never "fit to page"), on plain white paper, then measure the ruler: it must be ${SHEET_RULER_MM} mm. `
        + "Each symbol is the studio's own label at the X-dimension its caption gives; verify each one, its quiet zones clear, and compare what the "
        + "verifier reports with the expected values on the next pages. Write the results in the last table.",
    },
    { kind: "drawings", drawings: [{ ...ruled, caption: `Ruler: ${SHEET_RULER_MM} mm` }] },
    { kind: "drawings", drawings },
    { kind: "page-break" },
    { kind: "heading", text: "Expected values: what each symbol carries" },
    {
      kind: "paragraph", style: "small",
      text: "The symbology identifier and the data as a reader sends them (a GS1 symbol's element strings shown in brackets; a verifier's data structure check splits them the same way). An EAN/UPC reads as its GTIN-13.",
    },
    {
      kind: "table", head: ["ID", "Symbol", "Made as", "Identifier", "Data"], widths: [0.6, 2, 1.6, 0.9, 4.2], mono: [3, 4],
      rows: items.map(({ expected: e }) => [e.id, e.symbol, `${e.environment} (table ${e.table}), ${e.size} %`, e.identifier, e.data]),
    },
    { kind: "heading", text: "Expected values: sizes" },
    {
      kind: "paragraph", style: "small",
      text: "As drawn: the X-dimension (the narrow bar or the module), the symbol without its quiet zones, the bars' height (an EAN/UPC's normal bars, "
        + "its guard bars longer), the quiet zones the table asks for (the sheet leaves more), and the minimum grade the table asks for (grade/aperture/wavelength).",
    },
    {
      kind: "table", head: ["ID", "X-dimension", "Size without quiet zones", "Bar height", "Quiet zones", "Minimum grade"], widths: [0.6, 1.8, 2.4, 1, 2.6, 1.2],
      rows: items.map(({ expected: e }) => [
        e.id, xText(e), sizeText(e), e.barHeightMm === null ? "-" : `${mm(e.barHeightMm)} mm`,
        quietText(e) + (e.ratio ? `; wide-to-narrow ratio ${e.ratio}:1` : ""), e.quality,
      ]),
    },
    {
      kind: "paragraph", style: "small",
      text: `The 2D symbols (${matrixIds.join(", ")}), printed as drawn, should report the ISO/IEC 15415 values below; a printer that spreads ink shows a positive print growth, one that scales the page another X-dimension.`,
    },
    { kind: "table", head: ["Parameter", "Expected", "Grade A"], widths: [2, 1, 3], rows: MATRIX_EXPECTED.map((row) => [...row]) },
    { kind: "page-break" },
    { kind: "heading", text: "Results" },
    {
      kind: "paragraph", style: "small",
      text: "Printer, its settings (paper, quality, no scaling), the verifier and its application standard, the date:",
    },
    { kind: "paragraph", text: " " },
    { kind: "paragraph", text: `Ruler measured: ________ mm of ${SHEET_RULER_MM}` },
    {
      kind: "table", head: ["ID", "Overall grade", "X-dimension measured", "Identifier and data as expected?", "Notes"], widths: [0.6, 1.2, 1.6, 1.8, 3.4],
      rows: items.map(({ expected: e }) => [e.id, "", "", "", " \n "]),
    },
  ];
  return { title: "GS1 Label Studio - verifier test sheet", footer: `GS1 Label Studio${version ? ` ${version}` : ""} - verifier test sheet`, blocks };
}

/** The sheet as a PDF on A4 pages, the symbols at real size. */
export async function testSheetPdf(items: readonly TestSheetItem[], font: HriFont, version = ""): Promise<Uint8Array<ArrayBuffer>> {
  return reportPdf(testSheetDocument(items, font, version));
}

/** The expected values as CSV, with empty columns for the results: a sheet to fill in a spreadsheet. */
export function testSheetCsv(items: readonly TestSheetItem[]): string {
  const head = [
    "id", "symbol", "environment", "table", "size_percent", "identifier", "data", "x_mm", "x_mil", "x_min_mm", "x_max_mm",
    "modules_across", "rows", "width_mm", "height_mm", "bar_height_mm", "quiet_zone_left_x", "quiet_zone_right_x", "minimum_grade",
    "itf_ratio", "measured_grade", "measured_x_mm", "measured_identifier", "measured_data", "data_as_expected", "notes",
  ];
  const lines = items.map(({ expected: e }) => [
    e.id, e.symbol, e.environment, String(e.table), String(e.size), e.identifier, e.data, mm(e.xMm, 3), mil(e.xMm), mm(e.xRange[0], 3), mm(e.xRange[1], 3), String(e.modules),
    e.rows === null ? "" : String(e.rows), mm(e.widthMm), mm(e.heightMm), e.barHeightMm === null ? "" : mm(e.barHeightMm),
    String(e.quietZone[0]), String(e.quietZone[1]), e.quality, e.ratio === null ? "" : String(e.ratio), "", "", "", "", "", "",
  ]);
  return toDelimited([head, ...lines]);
}
