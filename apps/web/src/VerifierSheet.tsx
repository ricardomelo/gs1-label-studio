import { useState } from "react";
import { HriFont, testSheet, testSheetCsv, testSheetPdf, type SyntaxEngine } from "@gs1-label-studio/core";
import fontUrl from "@gs1-label-studio/core/assets/fonts/LiberationSans-Regular.ttf?url";
import { download } from "./download.ts";
import { t } from "./i18n.ts";

// The verifier's test sheet (backlog 8.5, mock-up A of two: a card at the Check Studio's foot; B, a button in the
// Barcode Studio's Export bar, read as a file of the label shown): 16 symbols at known X-dimensions on A4, what a
// barcode verifier should report for each, and a table for the results; the same values as CSV. Made by the core as
// `gs1ls test-sheet` makes them, in English as every file the studio makes.

let font: Promise<HriFont> | null = null;

export function VerifierSheet({ engine }: { engine: SyntaxEngine | null }) {
  const [error, setError] = useState<string | null>(null);
  const make = async (format: "pdf" | "csv") => {
    if (!engine) return;
    setError(null);
    try {
      font ??= fetch(fontUrl).then((response) => response.arrayBuffer()).then((bytes) => HriFont.fromBytes(bytes));
      const hri = await font;
      const items = testSheet(engine, hri);
      if (format === "pdf") download("verifier-test-sheet.pdf", await testSheetPdf(items, hri, __BUILD__.version), "application/pdf");
      else download("verifier-test-sheet.csv", testSheetCsv(items), "text/csv");
    } catch (e) {
      font = null;
      setError(e instanceof Error ? e.message : String(e));
    }
  };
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
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
}
