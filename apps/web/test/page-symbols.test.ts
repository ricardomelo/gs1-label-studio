import { beforeAll, describe, expect, it } from "vitest";
import { guidance, SyntaxEngine, templateById, walk, type DesignPage, type Guidance, type SymbologyId } from "@gs1-label-studio/core";
import { alsoAccepted, pageSymbols, standingOf } from "../src/pageSymbols.ts";

// Step 2 on a label of one's own (backlog 8.3): the table's standing on each barcode of the page, and the other symbols
// it accepts, named as text rather than offered as a choice the page would ignore.

let engine: SyntaxEngine;
beforeAll(async () => {
  engine = await SyntaxEngine.create();
});

const DATA = "(01)09506000134376(17)271231(10)B42(21)1001";
const guideOf = (template: string, data = DATA): Guidance => {
  const answers = templateById(template)!.answers;
  return guidance(walk("01", answers).leaf!, engine.parse(data));
};
const page = (...symbols: SymbologyId[]): DesignPage => ({
  widthMm: 60, heightMm: 20,
  elements: [
    { id: "t", kind: "text", text: "LOT", heightMm: 2, xMm: 0, yMm: 0 },
    ...symbols.map((symbology, i) => ({ id: `s${i}`, kind: "symbol" as const, symbology, ais: null, size: 100, hri: true, xMm: 0, yMm: 0 })),
  ],
} as DesignPage);

describe("the table's standing on a label of one's own", () => {
  it("the medicine's template: its GS1 DataMatrix is the recommended symbol of table 6", () => {
    const guide = guideOf("healthcare-pack");
    expect(guide.leaf.table).toBe(6);
    const template = templateById("healthcare-pack")!;
    expect(pageSymbols(template.page as DesignPage, guide).map(({ id, n, symbology, standing }) => ({ id, n, symbology, standing }))).toEqual([
      { id: "e1", n: 1, symbology: "gs1-datamatrix", standing: "recommended" },
    ]);
  });

  it("each symbol as table 6 stands on it, numbered among the page's barcodes only", () => {
    const guide = guideOf("healthcare-pack");
    const symbols = pageSymbols(page("gs1-128", "ean13", "ean8", "dl-qrcode"), guide);
    expect(symbols.map((s) => [s.n, s.symbology, s.standing])).toEqual([
      [1, "gs1-128", "allowed"],
      [2, "ean13", "gtin-alone"],
      [3, "ean8", "not-for-data"],
      [4, "dl-qrcode", "not-listed"],
    ]);
    expect(symbols[0]!.option?.specs.length).toBeGreaterThan(0);
    expect(symbols[2]!.option?.reason).toBeTruthy();
  });

  it("a symbol the table does not list, and one only in addition to a GTIN's symbol", () => {
    // Table 6 lists no QR code; table 1 (retail) takes a GS1 DataMatrix only beside an EAN/UPC
    expect(standingOf(guideOf("healthcare-pack"), "dl-qrcode")).toEqual({ standing: "not-listed" });
    const retail = guideOf("retail-lot-expiry", "(01)09506000134376(17)271231(10)B42");
    expect(retail.leaf.table).toBe(1);
    expect(standingOf(retail, "gs1-datamatrix").standing).toBe("in-addition");
    expect(alsoAccepted(retail).inAddition.map((o) => o.symbol)).toEqual(["dl-datamatrix", "gs1-datamatrix"]);
  });

  it("both symbols of a recommended pair are recommended (an EAN-13 with a GS1 Digital Link QR code beside it)", () => {
    const guide = guideOf("retail-lot-expiry", "(01)09506000134376(17)271231(10)B42");
    expect(guide.recommended?.with).toBeTruthy();
    const template = templateById("retail-lot-expiry")!;
    expect(pageSymbols(template.page as DesignPage, guide).map((s) => s.standing)).toEqual(["recommended", "recommended"]);
  });

  it("the other symbols the table accepts: all the data, the GTIN alone, in addition; never the recommended nor GS1 QR Code", () => {
    const guide = guideOf("healthcare-pack");
    const also = alsoAccepted(guide);
    const ids = (list: { symbol: string }[]) => list.map((o) => o.symbol);
    expect(ids(also.all)).toContain("gs1-128");
    expect(ids(also.all)).toContain("databar-expanded");
    expect(ids(also.gtinAlone)).toEqual(expect.arrayContaining(["ean13", "itf14", "databar-omni"]));
    const every = [...ids(also.all), ...ids(also.gtinAlone), ...ids(also.inAddition)];
    expect(every).not.toContain("gs1-datamatrix");
    expect(every).not.toContain("gs1-qrcode");
    expect(every).not.toContain("ean8"); // cannot carry a GTIN-13
    expect(new Set(every).size).toBe(every.length);
    for (const o of also.all) expect(o.carries).toBe("all");
    for (const o of also.gtinAlone) expect(o.carries).toBe("key");
  });

  it("never names GS1 QR Code (not offered), a symbol the studio does not draw, nor one in addition that cannot carry the data", () => {
    const guide = guideOf("healthcare-pack");
    const extra = (symbol: string, role: "carrier" | "in-addition", carries: "all" | "no", drawn: boolean) =>
      ({ symbol, name: symbol, role, specs: [], carries, drawn }) as Guidance["options"][number];
    const widened: Guidance = {
      ...guide,
      options: [...guide.options, extra("gs1-qrcode", "carrier", "all", true), extra("gs1-dotcode", "carrier", "all", false), extra("dl-qrcode", "in-addition", "no", true)],
    };
    const also = alsoAccepted(widened);
    const every = [...also.all, ...also.gtinAlone, ...also.inAddition].map((o) => o.symbol);
    expect(every).toEqual([...alsoAccepted(guide).all, ...alsoAccepted(guide).gtinAlone, ...alsoAccepted(guide).inAddition].map((o) => o.symbol));
  });
});
