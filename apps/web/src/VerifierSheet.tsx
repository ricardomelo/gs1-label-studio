import { useRef, useState } from "react";
import {
  compareTestSheet, comparisonCounts, comparisonCsv, HriFont, testSheet, testSheetCsv, testSheetPdf, type SheetMeasure, type SheetResult, type SyntaxEngine,
} from "@gs1-label-studio/core";
import fontUrl from "@gs1-label-studio/core/assets/fonts/LiberationSans-Regular.ttf?url";
import { download } from "./download.ts";
import { en, formatNumber, t, tm } from "./i18n.ts";

// The verifier's test sheet (backlog 8.5, mock-up A of two: a card at the Check Studio's foot; B, a button in the
// Barcode Studio's Export bar, read as a file of the label shown): 16 symbols at known X-dimensions on A4, what a
// barcode verifier should report for each, and a table for the results; the same values as CSV. Made by the core as
// `gs1ls test-sheet` makes them, in English as every file the studio makes.
// The results compared (backlog 8.19, mock-up A of two: a table in this card; B, a card a symbol): the CSV with its
// measured columns filled in, each symbol's grade, X-dimension, identifier and data against what the sheet expects.

let font: Promise<HriFont> | null = null;
const hriFont = () => (font ??= fetch(fontUrl).then((response) => response.arrayBuffer()).then((bytes) => HriFont.fromBytes(bytes)));

const MARKS: Record<SheetMeasure["outcome"], string> = { pass: "✓", remark: "!", fail: "✕", missing: "" };
const OUTCOMES: Record<SheetResult["outcome"], string> = {
  pass: en("✓ As expected"),
  remark: en("! With a remark"),
  fail: en("✕ Not as expected"),
  "not-measured": en("Not measured"),
};

function Measured({ measure }: { measure: SheetMeasure }) {
  if (measure.outcome === "missing") return <td>—</td>;
  return (
    <td data-outcome={measure.outcome} title={measure.why ? tm(measure.why) : undefined}>
      {measure.measured} {MARKS[measure.outcome]}
      {measure.what === "x" && measure.detail ? <span className="small"> ({measure.detail})</span> : null}
    </td>
  );
}

export function VerifierSheet({ engine }: { engine: SyntaxEngine | null }) {
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SheetResult[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const make = async (format: "pdf" | "csv") => {
    if (!engine) return;
    setError(null);
    try {
      const hri = await hriFont();
      const items = testSheet(engine, hri);
      if (format === "pdf") download("verifier-test-sheet.pdf", await testSheetPdf(items, hri, __BUILD__.version), "application/pdf");
      else download("verifier-test-sheet.csv", testSheetCsv(items), "text/csv");
    } catch (e) {
      font = null;
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const compare = async (file: File) => {
    if (!engine) return;
    setError(null);
    try {
      setResults(compareTestSheet(testSheet(engine, await hriFont()), await file.text()));
    } catch (e) {
      setResults(null);
      setError(tm(e instanceof Error ? e.message : String(e)));
    }
  };
  const counts = results ? comparisonCounts(results) : null;
  const notes = (results ?? []).flatMap((r) => r.measures.filter((m) => m.why).map((m) => ({ id: r.id, why: m.why! })));
  return (
    <section className="card verifier-sheet" aria-labelledby="verifier-sheet-title">
      <h2 id="verifier-sheet-title">{t("Printed symbols, checked with a verifier")}</h2>
      <p className="hint">
        {t("A phone reads a code but cannot grade its printing. To check a printer with a barcode verifier, print this test sheet at 100 %: 16 symbols at known X-dimensions, the values the verifier should report for each, and a table for the results.")}
      </p>
      <div className="check-row">
        <button type="button" className="btn" disabled={!engine} onClick={() => void make("pdf")}>
          {t("Test sheet (PDF)")}
        </button>
        <button type="button" className="btn" disabled={!engine} onClick={() => void make("csv")}>
          {t("Expected values (CSV)")}
        </button>
      </div>
      <p className="hint">{t("Fill in the CSV's measured columns from the verifier's reports (grade, X-dimension, identifier, data), then compare them with what the sheet expects.")}</p>
      <div className="check-row">
        <button type="button" className="btn" disabled={!engine} onClick={() => input.current?.click()}>
          {t("Compare results (CSV)…")}
        </button>
        <input
          ref={input}
          type="file"
          accept=".csv,.txt,text/csv"
          hidden
          aria-label={t("Compare results (CSV)…")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void compare(file);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="error small" role="alert">{error}</p>}
      {results && counts && (
        <>
          <p className="hint" role="status">
            {t("{n} symbols: {pass} as expected, {remark} with a remark, {fail} not as expected, {missing} not measured.", {
              n: formatNumber(results.length), pass: formatNumber(counts.pass), remark: formatNumber(counts.remark), fail: formatNumber(counts.fail), missing: formatNumber(counts["not-measured"]),
            })}
          </p>
          <div className="table-scroll">
            <table className="sheet-compare">
              <thead>
                <tr>
                  <th scope="col">{t("Symbol")}</th>
                  <th scope="col">{t("Minimum grade")}</th>
                  <th scope="col">{t("Grade measured")}</th>
                  <th scope="col">{t("X expected (range), mm")}</th>
                  <th scope="col">{t("X measured")}</th>
                  <th scope="col">{t("Identifier")}</th>
                  <th scope="col">{t("Data")}</th>
                  <th scope="col">{t("Result")}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id} data-outcome={r.outcome}>
                    <th scope="row">{r.id} {tm(r.symbol)}</th>
                    <td>{r.measures[0]!.expected}</td>
                    <Measured measure={r.measures[0]!} />
                    <td>{r.measures[1]!.expected}</td>
                    <Measured measure={r.measures[1]!} />
                    <Measured measure={r.measures[2]!} />
                    {r.measures[3]!.outcome === "missing" ? <td>—</td> : <td data-outcome={r.measures[3]!.outcome}>{MARKS[r.measures[3]!.outcome]}</td>}
                    <td>{t(OUTCOMES[r.outcome])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {notes.length > 0 && (
            <ul className="sheet-notes">
              {notes.map((n, i) => (
                <li key={i}>
                  <b>{n.id}</b> {tm(n.why)}
                </li>
              ))}
            </ul>
          )}
          <div className="check-row">
            <button type="button" className="btn" onClick={() => download("verifier-comparison.csv", comparisonCsv(results), "text/csv")}>
              {t("Download the comparison (CSV)")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
