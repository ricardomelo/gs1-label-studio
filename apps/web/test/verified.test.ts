import { describe, expect, it } from "vitest";
import { verifiedByGs1 } from "../src/verified.ts";

// Verified by GS1 (backlog 8.11): the address the resolver's item page links to, with the key already in it.

describe("verifiedByGs1", () => {
  it("puts a GTIN or a GLN in the address, as the resolver's template does", () => {
    expect(verifiedByGs1("01", "09506000134352")).toBe("https://www.gs1.org/services/verified-by-gs1/results?gtin=09506000134352");
    expect(verifiedByGs1("414", "9506000164908")).toBe("https://www.gs1.org/services/verified-by-gs1/results?gln=9506000164908");
  });

  it("offers nothing for another AI or an empty value", () => {
    expect(verifiedByGs1("00", "095060001343528902")).toBeNull();
    expect(verifiedByGs1("10", "ABC")).toBeNull();
    expect(verifiedByGs1("01", "")).toBeNull();
  });
});
