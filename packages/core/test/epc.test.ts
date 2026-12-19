import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  companyPart,
  decodeEpc,
  EPC_QUALIFIERS,
  epcPathOf,
  encodeEpc,
  EpcError,
  epcSchemes,
  GcpError,
  gcpLengthOf,
  GcpTable,
  KEY_SCHEMES,
  keyParts,
  parseGcpTable,
  type EpcScheme,
} from "../src/index.ts";

// The resolver's answers, from its own code at a pinned commit (scripts/resolver-reference/golden.py; ADR 0004).
type Outcome = Record<string, unknown>;
type Case = [string, string, Record<string, string>, number, number, Outcome];
const reference = JSON.parse(readFileSync(new URL("./fixtures/resolver/epc.json", import.meta.url), "utf8")) as {
  keySchemes: Record<string, string[]>;
  encodings: Case[];
  refusals: Case[];
  gcp: { xml: string; parsed: Outcome; lengths: Record<string, number | null>; bad: Record<string, Outcome> };
};

let schemes: Record<string, EpcScheme>;
beforeAll(async () => {
  schemes = await epcSchemes();
});

function outcome(key: string, value: string, qualifiers: Record<string, string>, length: number, filter: number): Outcome {
  try {
    const e = encodeEpc(schemes, key, value, qualifiers, length, filter);
    // The resolver's "hex" is the link's form; the tag's is the same filled to the 16-bit word (ADR 0004).
    expect(e.hex).toBe(e.linkHex.padEnd(Math.ceil(e.bits.length / 16) * 4, "0"));
    return { scheme: e.scheme, filter: e.filter, bits: e.bits, hex: e.linkHex, base64: e.base64, tagUri: e.tagUri, pureIdentity: e.pureIdentity };
  } catch (error) {
    if (error instanceof EpcError) return { error: error.code, params: error.params };
    throw error;
  }
}

describe("EPC, as the resolver encoded it", () => {
  it("tries the same schemes for each key", () => {
    expect(KEY_SCHEMES).toEqual(reference.keySchemes);
  });

  it.each(reference.encodings)("(%s) %s %j, prefix of %i digits, filter %i", (key, value, qualifiers, length, filter, expected) => {
    expect(outcome(key, value, qualifiers, length, filter)).toEqual(expected);
  });

  it.each(reference.refusals)("refuses (%s) %s %j, prefix %i, filter %i", (key, value, qualifiers, length, filter, expected) => {
    expect(outcome(key, value, qualifiers, length, filter)).toEqual(expected);
  });

  it("starts the company part after a GTIN's indicator, an SSCC's extension and a GRAI's filler zero", () => {
    expect(companyPart("01", "09506000134376")).toBe("9506000134376");
    expect(companyPart("00", "106141411234567897")).toBe("06141411234567897");
    expect(companyPart("8003", "09506000134376123")).toBe("9506000134376123");
    expect(companyPart("414", "9506000134376")).toBe("9506000134376");
  });
});

describe("GS1's GCP length table, as the resolver read it", () => {
  it("reads the list and finds the longest prefix", () => {
    const table = parseGcpTable(reference.gcp.xml);
    expect({ date: table.date, count: table.size }).toEqual(reference.gcp.parsed);
    for (const [digits, length] of Object.entries(reference.gcp.lengths)) {
      expect(gcpLengthOf(table, digits), digits).toBe(length);
    }
    const kept = GcpTable.fromCompact(table.compact());
    expect([kept.date, kept.size, kept.lengthFor("9506000134376")]).toEqual([table.date, table.size, 9]);
  });

  it.each(Object.entries(reference.gcp.bad))("refuses a list: %s", (_name, expected) => {
    let got: Outcome = {};
    try {
      parseGcpTable(BAD_XML[_name]!);
    } catch (error) {
      if (error instanceof GcpError) got = { error: error.code, params: error.params };
    }
    expect(got).toEqual(expected);
  });
});

// The same files the fixture was made from (golden.py's GCP_BAD).
const BAD_XML: Record<string, string> = {
  notXml: "hello",
  root: '<Other date="2026-01-01T00:00:00Z"/>',
  doctype: '<!DOCTYPE x [<!ENTITY a "b">]><GCPPrefixFormatList date="2026-01-01T00:00:00Z"/>',
  element: '<GCPPrefixFormatList date="2026-01-01T00:00:00Z"><x/></GCPPrefixFormatList>',
  entry: '<GCPPrefixFormatList date="2026-01-01T00:00:00Z"><entry prefix="95" gcpLength="5"/></GCPPrefixFormatList>',
  duplicate: '<GCPPrefixFormatList date="2026-01-01T00:00:00Z"><entry prefix="95" gcpLength="7"/><entry prefix="95" gcpLength="8"/></GCPPrefixFormatList>',
  empty: '<GCPPrefixFormatList date="2026-01-01T00:00:00Z"></GCPPrefixFormatList>',
};

// An independent decoder (epc-tds, as the resolver's tests used): the tag's hexadecimal read back as its tag URI. Not
// for the schemes epc-tds lacks (GSRNP, CPI-var, ITIP). Two known faults of epc-tds are allowed for: it does not
// escape "/", "%" and "&" in the URI as TDS section 7 requires, so the URIs are compared unescaped; and with a
// 12-digit company prefix it writes an empty asset type, location or document type as "0" (the resolver's ADR 0010,
// section 8.2, item 6).
describe("EPC read back by an independent decoder (epc-tds)", async () => {
  const tds = (await import("epc-tds")) as unknown as { valueOf(hex: string): { toTagURI(): string } };
  const decodable = reference.encodings.filter(([, , , length, , e]) =>
    typeof e.scheme === "string" && !["gsrnp-96", "cpi-var", "itip-110", "itip-212"].includes(e.scheme) &&
    !(length === 12 && /^(grai|sgln|gdti|sgcn)/.test(e.scheme)));
  it.each(decodable)("(%s) %s %j, prefix of %i digits", (key, value, qualifiers, length, filter, expected) => {
    const epc = encodeEpc(schemes, key, value, qualifiers, length, filter);
    expect(tds.valueOf(epc.hex).toTagURI()).toBe(decodeURIComponent(expected.tagUri as string));
  });
});

// A classic EPC read back from its hexadecimal (backlog 6.7: an EPC pasted in step 1 fills the data): every encoding of
// the resolver's cases gives back its scheme, filter, prefix length, URIs and the key with its EPC qualifiers.
describe("a classic EPC read back from its hexadecimal or its URIs", () => {
  const encodings = reference.encodings.filter(([, , , , , e]) => typeof e.scheme === "string");
  it.each(encodings)("(%s) %s %j, prefix of %i digits", (key, value, qualifiers, length, filter) => {
    const epc = encodeEpc(schemes, key, value, qualifiers, length, filter);
    for (const hex of [epc.hex, epc.linkHex]) {
      const read = decodeEpc(schemes, hex)!;
      expect(read).toMatchObject({ scheme: epc.scheme, filter, prefixLength: length, tagUri: epc.tagUri, pureIdentity: epc.pureIdentity });
      const expected: [string, string][] = [[key, value], ...EPC_QUALIFIERS.filter((q) => qualifiers[q] && !(key === "414" && q === "254" && qualifiers[q] === "0")).map((q) => [q, qualifiers[q]!] as [string, string])];
      expect(read.elements).toEqual(expected);
      expect(read.digitalLink).toBe(`https://id.gs1.org${epcPathOf(key, value, qualifiers).replace(/\/254\/0$/, "")}`);
    }
    // its tag URI says the same; its pure identity URI the same data, in the key's first scheme that takes it
    expect(decodeEpc(schemes, epc.tagUri)).toEqual(decodeEpc(schemes, epc.hex));
    const pure = decodeEpc(schemes, ` ${epc.pureIdentity} `)!;
    expect(pure.elements).toEqual(decodeEpc(schemes, epc.hex)!.elements);
    expect(pure).toMatchObject({ filter: 0, pureIdentity: epc.pureIdentity, prefixLength: length });
    const names = KEY_SCHEMES[key]!.map((n) => n.toLowerCase());
    expect(names.slice(0, names.indexOf(epc.scheme) + 1)).toContain(pure.scheme);
  });

  it("refuses what no scheme's header and partition take", () => {
    expect(decodeEpc(schemes, "")).toBeNull();
    expect(decodeEpc(schemes, "not hex")).toBeNull();
    expect(decodeEpc(schemes, "FF00")).toBeNull();
    expect(decodeEpc(schemes, "urn:epc:tag:sgtin-96:1.9506000.013437.S1001")).toBeNull(); // a 96-bit serial is a number
    expect(decodeEpc(schemes, "urn:epc:id:sgtin:9506000.01343.1")).toBeNull();
    // SGTIN-96 cut short, then with a bit set after its 96 bits
    const epc = encodeEpc(schemes, "01", "09506000134352", { "21": "12345" }, 7, 1);
    expect(decodeEpc(schemes, epc.hex.slice(0, 20))).toBeNull();
    expect(decodeEpc(schemes, epc.hex + "0001")).toBeNull();
    expect(decodeEpc(schemes, epc.hex + "0000")?.scheme).toBe("sgtin-96");
    // the partition 7 (a prefix of 5 digits) is none of TDS's
    const bits = [...epc.hex].map((c) => parseInt(c, 16).toString(2).padStart(4, "0")).join("");
    const bad = bits.slice(0, 11) + "111" + bits.slice(14);
    expect(decodeEpc(schemes, (bad.match(/.{4}/g) ?? []).map((n) => parseInt(n, 2).toString(16)).join(""))).toBeNull();
  });

  it("encodes in the scheme named, refusing one the key has not or that cannot hold the values (backlog 8.14)", () => {
    expect(encodeEpc(schemes, "01", "09506000134352", { "21": "12345" }, 7, 1, "sgtin-198").scheme).toBe("sgtin-198");
    expect(() => encodeEpc(schemes, "01", "09506000134352", { "21": "12345" }, 7, 1, "SSCC-96")).toThrow(
      "SSCC-96 is not an EPC scheme of this key; its schemes are SGTIN-96, SGTIN-198.",
    );
    expect(() => encodeEpc(schemes, "01", "09506000134352", { "21": "1".repeat(13) }, 7, 1, "SGTIN-96")).toThrow(/^SGTIN-96 cannot hold these values: .* SGTIN-198 holds them\.$/);
    expect(() => encodeEpc(schemes, "8004", "9506000" + "x".repeat(24), {}, 7, 0, "GIAI-202")).toThrow("GIAI-202 cannot hold these values (too long, or with characters it cannot carry).");
  });

  it("reads TDS's own examples", () => {
    // TDS 2.3, E.1 and E.2: an SGTIN-96 and an SGTIN-198
    expect(decodeEpc(schemes, "3074257BF7194E4000001A85")).toMatchObject({
      scheme: "sgtin-96", filter: 3, prefixLength: 7, tagUri: "urn:epc:tag:sgtin-96:3.0614141.812345.6789",
      elements: [["01", "80614141123458"], ["21", "6789"]],
    });
  });
});

// Backlog 8.15: the binary string in blocks, as the owner's RFID course and GS1 US's encoder show it.
describe("the EPC in blocks", () => {
  it.each(reference.encodings.filter((c) => !("error" in c[5])))("cuts (%s) %s %j into blocks that make up its bits", (key, value, qualifiers, length, filter) => {
    const e = encodeEpc(schemes, key, value, qualifiers, length, filter);
    expect(e.blocks.map((b) => b.bits).join("")).toBe(e.bits);
    let at = 0;
    for (const b of e.blocks) {
      expect(b.start).toBe(at);
      at += b.bits.length;
    }
    const [header, filterBlock, partition, prefix] = e.blocks;
    expect(header).toMatchObject({ kind: "header", value: e.linkHex.slice(0, 2).toUpperCase() });
    expect(filterBlock).toMatchObject({ kind: "filter", value: String(filter) });
    expect(partition!.kind).toBe("partition");
    expect(prefix).toMatchObject({ kind: "companyPrefix", value: companyPart(key, value).slice(0, length) });
    // a block's bits say its value: a number, or characters of 7 bits (6 for a CPI's reference) until a zero
    for (const b of e.blocks.filter((b) => b.field && b.field !== "prependedserial")) {
      const size = b.field === "comppartref" ? 6 : 7;
      const chars = (b.bits.match(new RegExp(`.{${size}}`, "g")) ?? []).map((c) => parseInt(c, 2)).filter((c) => c > 0);
      const text = String.fromCharCode(...chars.map((c) => (size === 6 && c < 0x20 ? c | 0x40 : c)));
      expect(/^\d+$/.test(b.value) && BigInt(`0b${b.bits}`) === BigInt(b.value) ? b.value : text).toBe(b.value);
    }
  });

  it("names each block of an SGTIN-96, an SGTIN-198, an SSCC-96, a CPI-var, an SGCN-96 and an ITIP-110", () => {
    const blocks = (ai: string, v: string, q: Record<string, string>, only?: string) =>
      encodeEpc(schemes, ai, v, q, 7, 1, only).blocks.map((b) => [b.kind, b.bits.length, b.value]);
    expect(blocks("01", "09506000134376", { "21": "6789" })).toEqual([
      ["header", 8, "30"], ["filter", 3, "1"], ["partition", 3, "5"], ["companyPrefix", 24, "9506000"], ["reference", 20, "013437"], ["serial", 38, "6789"],
    ]);
    expect(blocks("01", "09506000134376", { "21": "6789" }, "sgtin-198").at(-1)).toEqual(["serial", 140, "6789"]);
    expect(blocks("00", "095060001343769999", {}).slice(4)).toEqual([["reference", 34, "0134376999"], ["reserved", 24, "0"]]);
    expect(blocks("8010", "95060001A", { "8011": "5" }).slice(4)).toEqual([["reference", 12, "1A"], ["terminator", 6, "0"], ["serial", 40, "5"]]);
    // an SGCN's serial is written prepended with 1; its block shows the serial
    expect(blocks("255", "9506000134357123", {}).at(-1)).toEqual(["serial", 41, "123"]);
    expect(blocks("8006", "095060001343760102", { "21": "1" }).slice(5)).toEqual([["piece", 7, "01"], ["total", 7, "02"], ["serial", 38, "1"]]);
  });

  it("cuts a key's digits as its EPC takes them", () => {
    const cut = (ai: string, v: string, n: number) => keyParts(ai, v, n).map((p) => `${p.kind}:${p.text}`);
    expect(cut("01", "09506000134376", 7)).toEqual(["indicator:0", "companyPrefix:9506000", "reference:13437", "check:6"]);
    expect(cut("00", "095060001343769995", 7)).toEqual(["extension:0", "companyPrefix:9506000", "reference:134376999", "check:5"]);
    expect(cut("8003", "0950600013435212345", 7)).toEqual(["filler:0", "companyPrefix:9506000", "reference:13435", "check:2", "serial:12345"]);
    expect(cut("8006", "095060001343760102", 7)).toEqual(["indicator:0", "companyPrefix:9506000", "reference:13437", "check:6", "piece:01", "total:02"]);
    expect(cut("414", "9506000134352", 9)).toEqual(["companyPrefix:950600013", "reference:435", "check:2"]);
    expect(cut("8004", "9506000ABC", 7)).toEqual(["companyPrefix:9506000", "reference:ABC"]);
  });
});
