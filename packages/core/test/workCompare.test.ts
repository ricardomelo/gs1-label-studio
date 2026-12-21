import { describe, expect, it } from "vitest";
import { GENERIC_PROFILES, readWork, workDifferences, workFile, type Work } from "../src/index.ts";

// Two works compared (backlog 8.24): the data by AI, step 2 and the symbol, every setting, a label of one's own element
// by element, and the printer; nothing for the same work, even saved and read again.

const A: Work = {
  mode: "one",
  identification: { key: "01", value: "09506000134376", qualifiers: { "10": "B42", "21": "" }, attributes: [["17", "271231"]], parameters: [["lang", "pt"]] },
  answers: { retail: true },
  picked: null,
  settings: { size: 100, hri: "full", environment: "retail", gs1128Starts: [0, 2], note: null },
  page: { widthMm: 100, heightMm: 50, elements: [{ id: "1", kind: "text", xMm: 5, yMm: 5, text: "Feijão", heightMm: 4 } as never] },
  printer: { profile: GENERIC_PROFILES[0]!, moduleDots: null },
  columns: null,
};

describe("two works compared", () => {
  it("finds nothing between a work and itself, saved and read again", () => {
    expect(workDifferences(A, A)).toEqual([]);
    expect(workDifferences(A, readWork(workFile(A)))).toEqual([]);
    // Spaces around a value typed are not a difference, on either side
    const spaced = (work: Work): Work => ({ ...work, identification: { ...work.identification, value: ` ${work.identification.value} ` } });
    expect(workDifferences(spaced(A), A)).toEqual([]);
    expect(workDifferences(A, spaced(A))).toEqual([]);
  });

  it("names each difference with both sides, in the editor's order", () => {
    const B: Work = {
      ...A,
      identification: { key: "01", value: "09506000134376 ", qualifiers: { "10": "B43" }, attributes: [["17", "271231"], ["3103", "000500"]], parameters: [] },
      answers: { retail: false, logistics: true } as never,
      picked: { symbol: "gs1-datamatrix", with: "ean-13" } as never,
      settings: { ...A.settings, size: 120, gs1128Starts: [0], extra: true },
      page: { widthMm: 100, heightMm: 60, elements: [{ id: "1", kind: "text", xMm: 6, yMm: 5, text: "Feijão", heightMm: 4 } as never, { id: "2", kind: "symbol" } as never] },
      printer: { profile: GENERIC_PROFILES[1]!, moduleDots: 3 },
    };
    expect(workDifferences(A, B).map(({ kind, field, a, b }) => [kind, field, a, b])).toEqual([
      ["data", "(10)", "B42", "B43"],
      ["data", "(3103)", "", "000500"],
      ["data", "?lang", "pt", ""],
      ["symbol", "Step 2: retail", "yes", "no"],
      ["symbol", "Step 2: logistics", "", "yes"],
      ["symbol", "Symbol picked", "recommended", "gs1-datamatrix + ean-13"],
      ["setting", "Setting size", "100", "120"],
      ["setting", "Setting gs1128Starts", "0, 2", "0"],
      ["setting", "Setting extra", "", "true"],
      ["page", "Page", "100 × 50 mm", "100 × 60 mm"],
      ["page", "Page element 1 (text)", '{"heightMm":4,"kind":"text","text":"Feijão","xMm":5,"yMm":5}', '{"heightMm":4,"kind":"text","text":"Feijão","xMm":6,"yMm":5}'],
      ["page", "Page element 2 (symbol)", "", '{"kind":"symbol"}'],
      ["printer", "Printer profile", GENERIC_PROFILES[0]!.name, GENERIC_PROFILES[1]!.name],
      ...(GENERIC_PROFILES[0]!.dpi !== GENERIC_PROFILES[1]!.dpi ? [["printer", "Printer resolution", `${GENERIC_PROFILES[0]!.dpi} dpi`, `${GENERIC_PROFILES[1]!.dpi} dpi`]] : []),
      ["printer", "Module dots", "", "3"],
    ]);
  });

  it("tells another key, another mode and a work without a printer or a page apart", () => {
    const B: Work = { ...A, mode: "bulk", identification: { ...A.identification, key: "00", value: "106141411234567897" }, page: null, printer: null };
    const fields = workDifferences(A, B).map((d) => `${d.field}: ${d.a} → ${d.b}`);
    expect(fields).toContain("Mode: one → bulk");
    expect(fields).toContain("Key: (01) 09506000134376 → (00) 106141411234567897");
    expect(fields).toContain("Page: 100 × 50 mm → ");
    expect(fields).toContain("Printer profile: " + GENERIC_PROFILES[0]!.name + " → ");
  });
});
