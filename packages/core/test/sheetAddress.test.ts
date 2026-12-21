import { describe, expect, it } from "vitest";
import { sheetAddress } from "../src/index.ts";

// An online spreadsheet as the bulk source (backlog 8.26): a Google Sheets address turned into its CSV's, its tab kept;
// another https address as it is; anything else refused before anything is fetched.

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abcd";

describe("a spreadsheet's address", () => {
  it("turns a Google Sheets spreadsheet's address into its CSV's, its tab kept", () => {
    expect(sheetAddress(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=123`)).toEqual({
      csv: `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=123`, google: { id: ID, gid: "123", published: false },
    });
    expect(sheetAddress(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`).csv).toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv`);
    expect(sheetAddress(`  https://docs.google.com/spreadsheets/d/${ID}/edit?gid=7#gid=7 `).csv).toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=7`);
    expect(sheetAddress(`https://docs.google.com/spreadsheets/d/${ID}`).csv).toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv`);
  });

  it("turns a spreadsheet published to the web into its CSV, one tab when named", () => {
    expect(sheetAddress("https://docs.google.com/spreadsheets/d/e/2PACX-1vT_abc-DEF/pubhtml")).toEqual({
      csv: "https://docs.google.com/spreadsheets/d/e/2PACX-1vT_abc-DEF/pub?output=csv", google: { id: "2PACX-1vT_abc-DEF", published: true },
    });
    expect(sheetAddress("https://docs.google.com/spreadsheets/d/e/2PACX-1vT_abc-DEF/pub?gid=5&single=true&output=csv").csv)
      .toBe("https://docs.google.com/spreadsheets/d/e/2PACX-1vT_abc-DEF/pub?output=csv&gid=5&single=true");
  });

  it("takes another https address as it is and refuses the rest", () => {
    expect(sheetAddress("https://example.com/data/products.csv?v=2")).toEqual({ csv: "https://example.com/data/products.csv?v=2" });
    expect(() => sheetAddress("http://example.com/products.csv")).toThrow(/Only an https:\/\/ address/);
    expect(() => sheetAddress("products.csv")).toThrow(/starting with https:\/\//);
    expect(() => sheetAddress("")).toThrow(/starting with https:\/\//);
    expect(() => sheetAddress("https://docs.google.com/spreadsheets/u/0/")).toThrow(/names no spreadsheet/);
    expect(() => sheetAddress("https://docs.google.com/spreadsheets/d/e/2PACX-1vT_abc/edit")).toThrow(/names no spreadsheet/);
  });
});
