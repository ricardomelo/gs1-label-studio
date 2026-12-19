import type { DesignPage, Guidance, SymbolOption, SymbologyId } from "@gs1-label-studio/core";

// Step 2 on a label of one's own (backlog 8.3, mock-up A of two). Each barcode of the page has its own symbol, chosen in
// the designer, so step 2 offers no choice there that the page would ignore: it says how its table stands on each
// barcode of the page, and names the other symbols the table accepts as text.

/** How step 2's table stands on a barcode's symbol, for the data of step 1. */
export type Standing =
  /** The recommended symbol, or one of the recommended pair (an EAN/UPC with a 2D symbol beside it). */
  | "recommended"
  /** Allowed by the table and carrying all the data. */
  | "allowed"
  /** Allowed by the table, but carrying the GTIN alone. */
  | "gtin-alone"
  /** Allowed only in addition to a symbol that carries the GTIN. */
  | "in-addition"
  /** In the table, but unable to carry this data (an EAN-8 for a GTIN-13). */
  | "not-for-data"
  /** Not in the table at all. */
  | "not-listed";

export interface PageSymbol {
  /** The element's id on the page, to select it in the designer. */
  id: string;
  /** Its place among the page's barcodes, from 1. */
  n: number;
  symbology: SymbologyId;
  standing: Standing;
  /** The table's option for the symbol, where the table lists it. */
  option?: SymbolOption;
}

/** How the table stands on a symbol, for the data step 2 was given. */
export function standingOf(guide: Guidance, symbology: SymbologyId): { standing: Standing; option?: SymbolOption } {
  const option = guide.options.find((o) => o.symbol === symbology);
  const { recommended } = guide;
  if (recommended && (recommended.symbol === symbology || recommended.with === symbology)) return { standing: "recommended", ...(option ? { option } : {}) };
  if (!option) return { standing: "not-listed" };
  if (option.carries === "no") return { standing: "not-for-data", option };
  if (option.role === "in-addition") return { standing: "in-addition", option };
  return { standing: option.carries === "key" ? "gtin-alone" : "allowed", option };
}

/** The page's barcodes in its order, each with the table's standing on it. */
export function pageSymbols(page: DesignPage, guide: Guidance): PageSymbol[] {
  return page.elements
    .filter((element) => element.kind === "symbol")
    .map((element, index) => ({ id: element.id, n: index + 1, symbology: element.symbology, ...standingOf(guide, element.symbology) }));
}

/**
 * The other symbols the table accepts for this data and the designer can draw, as step 2 names them: those that carry
 * everything, those that carry the GTIN alone, and those only in addition to a GTIN's symbol. The recommended symbols
 * are left out (step 2 names them already), and so is GS1 QR Code, which the studio does not offer (a GS1 Digital Link
 * QR code carries the same data).
 */
export function alsoAccepted(guide: Guidance): { all: SymbolOption[]; gtinAlone: SymbolOption[]; inAddition: SymbolOption[] } {
  const { recommended } = guide;
  const others = guide.options.filter((o) =>
    o.drawn && o.carries !== "no" && o.symbol !== "gs1-qrcode" && o.symbol !== recommended?.symbol && o.symbol !== recommended?.with);
  return {
    all: others.filter((o) => o.role !== "in-addition" && o.carries === "all"),
    gtinAlone: others.filter((o) => o.role !== "in-addition" && o.carries === "key"),
    inAddition: others.filter((o) => o.role === "in-addition"),
  };
}
