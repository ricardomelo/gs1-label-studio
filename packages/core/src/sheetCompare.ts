// The verifier's results compared with the test sheet's expected values (backlog 8.19): the sheet's CSV with its
// measured columns filled in — by hand from the verifier's reports, or pasted from its export — read back, and each
// value a verifier measures set against what the sheet expects: the overall grade against the table's minimum (grade,
// aperture and wavelength), the X-dimension against the table's range and the sheet's own, the symbology identifier
// and the data. A printer that scales the print, a symbol that grades below its table or reads as other data is named.
// The verifier's own export formats are not read: their layout is not published (the LVS-95XX keeps its reports in its
// database and prints them as PDF), so the sheet's CSV is the way in.

import { InputError } from "./syntax.ts";
import { toDelimited } from "./report.ts";
import { parseDelimited } from "./table.ts";
import type { TestSheetItem } from "./testSheet.ts";

export type SheetOutcome = "pass" | "remark" | "fail" | "missing";

/** One value compared: what the sheet expects, what the verifier measured, and the outcome with its reason. */
export interface SheetMeasure {
  what: "grade" | "x" | "identifier" | "data";
  expected: string;
  measured: string;
  outcome: SheetOutcome;
  /** Why it is a remark or a failure; null when it passes or was not measured. */
  why: string | null;
  /** A number the reason refers to (the X-dimension's difference, "+6.7 %"); null when none. */
  detail: string | null;
}

export interface SheetResult {
  id: string;
  symbol: string;
  measures: SheetMeasure[];
  /** The worst of its measures; not measured when the row has none filled in. */
  outcome: Exclude<SheetOutcome, "missing"> | "not-measured";
}

/** A grade as verifiers write it: a number from 0 to 4, a letter A to F, or the GS1 form grade/aperture/wavelength. */
export function parseGrade(text: string): { grade: number; aperture: string | null; wavelength: string | null } | null {
  const [first, aperture, wavelength] = text.trim().replace(",", ".").split("/").map((p) => p.trim());
  if (!first) return null;
  const letters: Record<string, number> = { A: 3.5, B: 2.5, C: 1.5, D: 0.5, F: 0 };
  const grade = /^[ABCDF]$/i.test(first) ? letters[first.toUpperCase()]! : /^\d(\.\d+)?$/.test(first) ? Number(first) : NaN;
  if (!(grade >= 0 && grade <= 4)) return null;
  return { grade, aperture: aperture || null, wavelength: wavelength || null };
}

/** Data as verifiers and scanners write it, compared without its identifier, brackets, spaces or separator marks. */
const plainData = (text: string) =>
  text.trim().replace(/^\][A-Za-z][0-9A-Za-z]/, "").replace(/<GS>|\{GS\}|\[GS\]|<FNC1>|<F1>|\u001d|␝/gi, "").replace(/[\s()]/g, "");

const YES = /^(yes|y|true|ok|sim|s|sí|si|oui|ja|✓)$/i;
const NO = /^(no|n|false|não|nao|non|nein|✕|x)$/i;

/** The relative difference of the measured X-dimension from the sheet's beyond which a printer is said to scale. */
export const X_TOLERANCE = 0.05;

function grade(expected: string, measured: string): SheetMeasure {
  const base = { what: "grade" as const, expected: `≥ ${expected}`, measured, detail: null };
  if (!measured.trim()) return { ...base, outcome: "missing", why: null };
  const m = parseGrade(measured);
  const e = parseGrade(expected)!;
  if (!m) return { ...base, outcome: "fail", why: "The grade is not a number from 0 to 4, a letter A to F, or grade/aperture/wavelength." };
  if (m.grade < e.grade) return { ...base, outcome: "fail", why: "The grade is below the minimum the symbol's table asks for." };
  if (m.aperture && e.aperture && Number(m.aperture) !== Number(e.aperture)) {
    return { ...base, outcome: "remark", why: "The verifier measured with another aperture than the table asks for: set it as the sheet says and verify again." };
  }
  if (m.wavelength && e.wavelength && m.wavelength !== e.wavelength) {
    return { ...base, outcome: "remark", why: "The verifier measured at another wavelength than the table asks for." };
  }
  return { ...base, outcome: "pass", why: null };
}

function xDimension(item: TestSheetItem, measured: string): SheetMeasure {
  const { xMm, xRange } = item.expected;
  const base = { what: "x" as const, expected: [xMm.toFixed(3), `(${xRange[0].toFixed(3)}–${xRange[1].toFixed(3)})`].join(" "), measured };
  if (!measured.trim()) return { ...base, outcome: "missing", why: null, detail: null };
  const x = Number(measured.trim().replace(",", ".").replace(/\s*mm$/i, ""));
  if (!Number.isFinite(x) || x <= 0) return { ...base, outcome: "fail", why: "The X-dimension is not a number of millimetres.", detail: null };
  const difference = (x - xMm) / xMm;
  const detail = `${difference >= 0 ? "+" : "−"}${Math.abs(difference * 100).toFixed(1)} %`;
  if (x < xRange[0] - 0.0005 || x > xRange[1] + 0.0005) {
    return { ...base, outcome: "fail", why: "The X-dimension is outside the range the symbol's table allows.", detail };
  }
  if (Math.abs(difference) > X_TOLERANCE) {
    return { ...base, outcome: "remark", why: "The X-dimension differs from the sheet's by more than 5 %: the printer may scale the print (print at 100 %, no fit to page).", detail };
  }
  return { ...base, outcome: "pass", why: null, detail };
}

function identifier(expected: string, measured: string): SheetMeasure {
  const base = { what: "identifier" as const, expected, measured, detail: null };
  const m = measured.trim();
  if (!m) return { ...base, outcome: "missing", why: null };
  return (m.startsWith("]") ? m : `]${m}`) === expected
    ? { ...base, outcome: "pass", why: null }
    : { ...base, outcome: "fail", why: "The verifier read another symbology identifier: another symbol, or a GS1 symbol read as an ordinary one." };
}

function data(expected: string, measured: string, asExpected: string): SheetMeasure {
  const base = { what: "data" as const, expected, measured: measured || asExpected, detail: null };
  if (measured.trim()) {
    return plainData(measured) === plainData(expected)
      ? { ...base, outcome: "pass", why: null }
      : { ...base, outcome: "fail", why: "The verifier read other data than the sheet's." };
  }
  if (YES.test(asExpected.trim())) return { ...base, outcome: "pass", why: null };
  if (NO.test(asExpected.trim())) return { ...base, outcome: "fail", why: "The verifier read other data than the sheet's." };
  return { ...base, outcome: "missing", why: null };
}

const RANK: Record<SheetOutcome, number> = { missing: 0, pass: 1, remark: 2, fail: 3 };

/**
 * The sheet's CSV with the measured columns filled in, compared with the sheet's expected values: a result for each
 * symbol of the sheet, in its order (one the CSV leaves out is not measured; a row of another id is ignored).
 */
export function compareTestSheet(items: readonly TestSheetItem[], csv: string): SheetResult[] {
  const table = parseDelimited(csv);
  const column = (name: string) => table.headers.findIndex((h) => h.trim().toLowerCase() === name);
  const id = column("id");
  if (id < 0) throw new InputError("The file is not the test sheet's CSV: it has no id column. Fill in the CSV the Expected values button gives.");
  const at = { grade: column("measured_grade"), x: column("measured_x_mm"), identifier: column("measured_identifier"), data: column("measured_data"), asExpected: column("data_as_expected") };
  const rows = new Map(table.rows.map((r) => [r[id]!.trim().toUpperCase(), r]));
  return items.map((item) => {
    const row = rows.get(item.expected.id);
    const cell = (index: number) => (row && index >= 0 ? (row[index] ?? "").trim() : "");
    const measures = [
      grade(item.expected.quality, cell(at.grade)),
      xDimension(item, cell(at.x)),
      identifier(item.expected.identifier, cell(at.identifier)),
      data(item.expected.data, cell(at.data), cell(at.asExpected)),
    ];
    const worst = measures.reduce((a, m) => (RANK[m.outcome] > RANK[a] ? m.outcome : a), "missing" as SheetOutcome);
    return { id: item.expected.id, symbol: item.expected.symbol, measures, outcome: worst === "missing" ? "not-measured" : worst };
  });
}

/** How many symbols passed, had a remark, failed or were not measured. */
export function comparisonCounts(results: readonly SheetResult[]): Record<SheetResult["outcome"], number> {
  const counts = { pass: 0, remark: 0, fail: 0, "not-measured": 0 };
  for (const r of results) counts[r.outcome]++;
  return counts;
}

/** The comparison as CSV, a row a value compared (in English, as every file the studio makes). */
export function comparisonCsv(results: readonly SheetResult[]): string {
  return toDelimited([
    ["id", "symbol", "value", "expected", "measured", "outcome", "difference", "why"],
    ...results.flatMap((r) => r.measures.map((m) => [r.id, r.symbol, m.what, m.expected, m.measured, m.outcome, m.detail ?? "", m.why ?? ""])),
  ]);
}
