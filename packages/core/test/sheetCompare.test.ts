import { describe, expect, it } from "vitest";
import { compareTestSheet, comparisonCounts, comparisonCsv, parseDelimited, parseGrade, syntaxEngine, testSheet, testSheetCsv, toDelimited } from "../src/index.ts";
import { hriFont } from "./font.ts";

// The verifier's results against the test sheet (backlog 8.19): the sheet's own CSV filled in as the owner would from
// the LVS-9580's reports, each symbol's grade, X-dimension, identifier and data compared with what the sheet expects;
// a grade below the table's minimum, another aperture, a scaled print, an X outside the table's range, another
// identifier or other data named; a symbol not measured left so; a file that is not the sheet's refused.

const engine = await syntaxEngine();
const items = testSheet(engine, hriFont());

/** The sheet's CSV with some rows' measured columns filled in, by id. */
function filled(values: Record<string, Partial<Record<"measured_grade" | "measured_x_mm" | "measured_identifier" | "measured_data" | "data_as_expected", string>>>): string {
  const table = parseDelimited(testSheetCsv(items));
  const rows = table.rows.map((row) => {
    const set = values[row[0]!] ?? {};
    return table.headers.map((h, i) => (h in set ? set[h as keyof typeof set]! : row[i]!));
  });
  return toDelimited([table.headers, ...rows]);
}

describe("the verifier's results against the test sheet", () => {
  it("reads grades as verifiers write them", () => {
    expect(parseGrade("3.5/06/660")).toEqual({ grade: 3.5, aperture: "06", wavelength: "660" });
    expect(parseGrade("B")).toEqual({ grade: 2.5, aperture: null, wavelength: null });
    expect(parseGrade("2,0")).toEqual({ grade: 2, aperture: null, wavelength: null });
    expect(parseGrade("f")!.grade).toBe(0);
    for (const bad of ["", "E", "5", "-1", "good"]) expect(parseGrade(bad), bad).toBeNull();
  });

  it("passes what the sheet expects, and names each value that is not", () => {
    const results = compareTestSheet(items, filled({
      // As expected, in the forms verifiers use: a letter grade, the GS1 form, data with brackets and <GS>
      T01: { measured_grade: "A", measured_x_mm: "0.266", measured_identifier: "]E0", measured_data: "9506000134352" },
      T08: { measured_grade: "3.0/06/660", measured_x_mm: "0,398", measured_identifier: "C1", measured_data: "]C10119506000134359" },
      // A print scaled by 7 %: a remark; another aperture: a remark
      T02: { measured_grade: "3.5/10/660", measured_x_mm: "0.353", measured_identifier: "]E0", data_as_expected: "yes" },
      // Below the minimum, outside the range, another identifier, other data
      T07: { measured_grade: "0.0", measured_x_mm: "1.1", measured_identifier: "]I0", measured_data: "19506000134358" },
    }));
    const by = (id: string) => results.find((r) => r.id === id)!;
    expect(by("T01").outcome).toBe("pass");
    expect(by("T01").measures.map((m) => m.outcome)).toEqual(["pass", "pass", "pass", "pass"]);
    expect(by("T08").outcome).toBe("pass");
    expect(by("T02").measures.map((m) => [m.what, m.outcome, m.detail])).toEqual([
      ["grade", "remark", null], ["x", "remark", "+7.0 %"], ["identifier", "pass", null], ["data", "pass", null],
    ]);
    expect(by("T02").measures[1]!.why).toBe("The X-dimension differs from the sheet's by more than 5 %: the printer may scale the print (print at 100 %, no fit to page).");
    expect(by("T02").outcome).toBe("remark");
    expect(by("T07").measures.map((m) => [m.outcome, m.why])).toEqual([
      ["fail", "The grade is below the minimum the symbol's table asks for."],
      ["fail", "The X-dimension is outside the range the symbol's table allows."],
      ["fail", "The verifier read another symbology identifier: another symbol, or a GS1 symbol read as an ordinary one."],
      ["fail", "The verifier read other data than the sheet's."],
    ]);
    expect(by("T07").measures[0]!.expected).toBe("≥ 1.5/10/660");
    expect(by("T11").outcome).toBe("not-measured");
    expect(comparisonCounts(results)).toEqual({ pass: 2, remark: 1, fail: 1, "not-measured": 12 });
  });

  it("gives the comparison as CSV, a row a value", () => {
    const csv = comparisonCsv(compareTestSheet(items, filled({ T02: { measured_x_mm: "0.353" } }))).trim().split(/\r?\n/);
    expect(csv[0]).toBe("id,symbol,value,expected,measured,outcome,difference,why");
    expect(csv).toHaveLength(1 + items.length * 4);
    expect(csv[6]).toBe('T02,EAN-13,x,0.330 (0.264–0.660),0.353,remark,+7.0 %,"The X-dimension differs from the sheet\'s by more than 5 %: the printer may scale the print (print at 100 %, no fit to page)."');
  });

  it("refuses a file that is not the sheet's, and reads one with only some columns or rows", () => {
    expect(() => compareTestSheet(items, "GTIN,Batch\n09506000134352,AB")).toThrow(/has no id column/);
    const few = compareTestSheet(items, "id;measured_grade\nT05;1.0\nT99;4.0");
    expect(few.find((r) => r.id === "T05")!.measures[0]!.outcome).toBe("fail");
    expect(few.filter((r) => r.outcome !== "not-measured").map((r) => r.id)).toEqual(["T05"]);
    expect(compareTestSheet(items, filled({ T03: { measured_grade: "great" } })).find((r) => r.id === "T03")!.measures[0]!.why).toBe(
      "The grade is not a number from 0 to 4, a letter A to F, or grade/aperture/wavelength.");
  });
});
