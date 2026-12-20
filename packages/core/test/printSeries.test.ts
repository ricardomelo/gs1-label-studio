import { beforeAll, describe, expect, it } from "vitest";
import {
  hasValidCheckDigit,
  identify,
  labelFor,
  MAX_PRINT_SERIES,
  printFileFor,
  seriesIdentifications,
  seriesNext,
  seriesPrintFile,
  seriesProblem,
  specificationFor,
  syntaxEngine,
  takesSerial,
  zplCodes,
  type Identification,
  type LabelDesign,
  type PrintFile,
  type PrinterLanguage,
  type SyntaxEngine,
} from "../src/index.ts";
import { hriFont } from "./font.ts";

// Copies and series on direct printing (backlog 8.21): the same label again, or each label with the next serial number
// (21) or SSCC (00), each checked again and drawn again; the ZPL's barcodes read back by zplCodes (8.20), and by
// Labelary and ZXing in labelary.test.ts.

const font = hriFont();
let engine: SyntaxEngine;
beforeAll(async () => {
  engine = await syntaxEngine();
});

const GTIN: Identification = { key: "01", value: "09506000134376", qualifiers: { "10": "B42", "21": "OLD" }, attributes: [["17", "271231"]] };
const SSCC: Identification = { key: "00", value: "106141411234567897", qualifiers: {}, attributes: [] };
const DM: LabelDesign = {
  symbology: "gs1-datamatrix", hri: "full", version: null, error: "m", environment: "healthcare", size: 100, linear: "none",
  linearSize: null, bearer: "frame", reduction: 0,
};
const GS1_128: LabelDesign = { ...DM, symbology: "gs1-128", environment: "distribution", spec: specificationFor(5, "gs1-128")!, table: 5 };

const draw = (design: LabelDesign, language: PrinterLanguage = "zpl") => (id: Identification): PrintFile =>
  printFileFor(language, labelFor(identify(engine, id), design, font), design, 203);
const text = (file: PrintFile) => (typeof file === "string" ? file : new TextDecoder().decode(file));

describe("a series of labels on direct printing", () => {
  it("prints copies of the label drawn once", () => {
    let drawn = 0;
    const file = seriesPrintFile(GTIN, { kind: "copies", count: 3 }, (id) => (drawn++, draw(DM)(id)));
    expect(drawn).toBe(1);
    const codes = zplCodes(text(file));
    expect(codes).toHaveLength(3);
    expect(new Set(codes.map((c) => c.reading?.text)).size).toBe(1);
  });

  it("gives each label the next serial number (21), checked and drawn again", () => {
    const series = { kind: "serial", first: 41, count: 3, prefix: "S-", digits: 4 } as const;
    const ids = seriesIdentifications(GTIN, series);
    expect(ids.map((id) => id.qualifiers["21"])).toEqual(["S-0041", "S-0042", "S-0043"]);
    expect(ids.every((id) => id.qualifiers["10"] === "B42" && id.attributes[0]![1] === "271231")).toBe(true);
    const codes = zplCodes(text(seriesPrintFile(GTIN, series, draw(DM))));
    expect(codes.map((c) => c.label)).toEqual([1, 2, 3]);
    // Each symbol carries its own serial and the label's other data
    expect(codes.map((c) => c.reading?.text.match(/\x1d?21(S-\d{4})/)?.[1])).toEqual(["S-0041", "S-0042", "S-0043"]);
    expect(codes.every((c) => c.reading?.text.includes("10B42"))).toBe(true);
    // A label without a serial gains one
    const none = { ...GTIN, qualifiers: { "10": "B42" } };
    expect(seriesIdentifications(none, series)[0]!.qualifiers).toEqual({ "10": "B42", "21": "S-0041" });
    expect(seriesNext(series)).toBe(44);
    expect(seriesNext({ ...series, step: 5 })).toBe(56);
  });

  it("gives each label the next SSCC, its check digit computed", () => {
    const series = { kind: "sscc", first: 1234567, count: 3, extension: "1", companyPrefix: "0614141" } as const;
    const values = seriesIdentifications(SSCC, series).map((id) => id.value);
    expect(values).toEqual(["106141410012345672", "106141410012345689", "106141410012345696"]);
    expect(values.every(hasValidCheckDigit)).toBe(true);
    const codes = zplCodes(text(seriesPrintFile(SSCC, series, draw(GS1_128))));
    expect(codes.map((c) => c.reading?.text)).toEqual(values.map((v) => `00${v}`));
  });

  it("joins the labels in the printer's other languages too", () => {
    const series = { kind: "serial", first: 1, count: 4, prefix: "", digits: 0 } as const;
    expect(text(seriesPrintFile(GTIN, series, draw(DM, "tspl"))).match(/^PRINT /gm)).toHaveLength(4);
    const ssccs = { kind: "sscc", first: 1, count: 4, extension: "1", companyPrefix: "0614141" } as const;
    expect(text(seriesPrintFile(SSCC, ssccs, draw(GS1_128, "epl2"))).match(/^P1$/gm)).toHaveLength(4);
  });

  it("refuses a series the label cannot take, before anything is drawn", () => {
    expect(takesSerial("01")).toBe(true);
    expect(takesSerial("8006")).toBe(true);
    expect(takesSerial("00")).toBe(false);
    expect(seriesProblem(GTIN, { kind: "copies", count: 0 })).toMatch(/from 1 to 1,000/);
    expect(seriesProblem(GTIN, { kind: "copies", count: MAX_PRINT_SERIES + 1 })).toMatch(/from 1 to 1,000/);
    expect(seriesProblem(GTIN, { kind: "copies", count: 2.5 })).toMatch(/from 1 to/);
    expect(seriesProblem(GTIN, { kind: "copies", count: MAX_PRINT_SERIES })).toBeNull();
    expect(seriesProblem(SSCC, { kind: "serial", first: 1, count: 2, prefix: "", digits: 0 })).toMatch(/takes no serial number/);
    expect(seriesProblem(GTIN, { kind: "sscc", first: 1, count: 2, extension: "1", companyPrefix: "0614141" })).toMatch(/key is the SSCC/);
    // The sequence's own checks
    expect(seriesProblem(GTIN, { kind: "serial", first: 1, count: 2, prefix: "LOT(", digits: 0 })).toMatch(/character set 82/);
    expect(seriesProblem(SSCC, { kind: "sscc", first: 1, count: 2, extension: "", companyPrefix: "0614141" })).toMatch(/extension digit/);
    let drawn = 0;
    expect(() => seriesPrintFile(SSCC, { kind: "serial", first: 1, count: 2, prefix: "", digits: 0 }, () => String(drawn++))).toThrow(RangeError);
    expect(drawn).toBe(0);
  });
});
