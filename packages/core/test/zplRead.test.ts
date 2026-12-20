import { describe, expect, it } from "vitest";
import { check, expectedReads, hasPredefinedLength, parseElementString, syntaxEngine, zplCodes, zplLabel, type SymbologyId } from "../src/index.ts";

// The barcodes of a ZPL file (backlog 8.20): every symbol the studio writes in ZPL read back from its commands to
// what a scanner transmits, the same as the studio expects ZXing to read from the printed symbol; the forms another
// program may write — ^BC's modes U, D and A and its UCC check digit, ^FH's hexadecimal escapes, ^BX's other escape
// character, ^BQ's manual input, a changed format prefix — as Zebra's guide defines them (Labelary prints them in
// labelary.test.ts); what is not read said so; each reading checked as the Check Studio checks one.

const at203 = { x: 40, y: 40, dotsPerModule: 3, barHeightDots: 120, dpi: 203, widthDots: 1200, heightDots: 800 };
const AT = new Date("2026-12-20T12:00:00Z");
const read = (zpl: string) => zplCodes(zpl, AT).map((c) => (c.reading ? `${c.reading.symbologyIdentifier} ${c.reading.text}` : `- ${c.note}`));

/** An expected read (the bracketed form ZXing gives) as a scanner transmits it: a group separator after each variable-length element string but the last. */
function transmitted(read: string): string {
  const [identifier, data] = [read.slice(0, read.indexOf(" ")), read.slice(read.indexOf(" ") + 1)];
  if (!data.startsWith("(")) return read;
  const elements = parseElementString(data);
  return `${identifier} ${elements.map((e, i) => e.ai + e.value + (i < elements.length - 1 && !hasPredefinedLength(e.ai) ? "\u001d" : "")).join("")}`;
}

const CASES: [SymbologyId, string][] = [
  ["ean13", "9506000134352"],
  ["ean8", "95012346"],
  ["upca", "614141000036"],
  ["upce", "01234565"],
  ["itf14", "19506000134359"],
  ["gs1-128", "(01)09506000134352(10)AB12345>(21)7(17)271231"],
  ["gs1-128", "(00)106141411234567897"],
  ["gs1-datamatrix", "(01)09506000134352(10)ABC_1(17)271231(21)XYZ"],
  ["dl-qrcode", "https://id.gs1.org/01/09506000134352/10/AB123?17=271231"],
  ["dl-datamatrix", "https://id.gs1.org/01/09506000134352/10/AB_12"],
  ["databar-omni", "(01)09506000134352"],
  ["databar-limited", "(01)05012345678900"],
  ["databar-expanded", "(01)09506000134352(3103)001500"],
];

describe("the barcodes of a ZPL file", () => {
  it.each(CASES)("reads %s as the studio expects a scanner to read it", (symbology, data) => {
    // ^BR prints GS1 DataBar at its own height in modules (3 dots a module here)
    const height = { "databar-omni": 99, "databar-limited": 30, "databar-expanded": 102 }[symbology as string] ?? at203.barHeightDots;
    const zpl = `^XA${zplLabel(symbology, data, { ...at203, barHeightDots: height })}^XZ`;
    const codes = zplCodes(zpl, AT);
    expect(codes.map((c) => c.reading?.source)).toEqual(codes.map(() => "printfile"));
    expect(read(zpl).sort()).toEqual(expectedReads({ symbology, data }).map(transmitted).sort());
  });

  it("names the label, the field and its origin, and keeps the field data as written", () => {
    const zpl = "^XA^FO40,50^BEN,120,Y,N^FD950600013435^FS^FO10,300^A0N,30^FDtext^FS^XZ\n^XA^FT7,8^BXN,3,200,0,0,6,_^FD_10109506000134352^FS^FO1,2^B2N,100,Y,N,Y^FD1950600013435^FS^XZ";
    expect(zplCodes(zpl, AT).map(({ label, field, at, command, symbol, fieldData, note }) => ({ label, field, at, command, symbol, fieldData, note }))).toEqual([
      { label: 1, field: 1, at: { x: 40, y: 50 }, command: "^BE", symbol: "EAN-13", fieldData: "950600013435", note: "The printer adds the check digit." },
      { label: 2, field: 1, at: { x: 7, y: 8 }, command: "^BX", symbol: "GS1 DataMatrix", fieldData: "_10109506000134352", note: null },
      { label: 2, field: 2, at: { x: 1, y: 2 }, command: "^B2", symbol: "Interleaved 2 of 5", fieldData: "1950600013435", note: "The printer adds a mod 10 check digit." },
    ]);
  });

  it("reads ^BC's modes as the guide gives them: N's invocation codes and UCC check digit, U, D and A", () => {
    // N: subset C, FNC1, the SSCC's digits; the UCC check digit (e = Y) not added and an unpaired last digit dropped,
    // as Labelary prints it (the guide's figure 9 says the printer adds it): said in the note
    const ucc = zplCodes("^XA^BCN,100,Y,N,Y,N^FD>;>80010614141123456789^FS^XZ", AT)[0]!;
    expect([ucc.reading!.text, ucc.note]).toEqual(["001061414112345678",
      "The UCC check digit of ^BC is on: Zebra's guide says the printer adds a mod 10 check digit, but Labelary, the emulator, adds none and drops the last, unpaired digit. Print one and scan it before relying on either."]);
    // U: 19 digits, FNC1 and the check digit added (figure 10); fewer padded with zeros on the left, as Labelary prints them
    expect(read("^XA^BCN,100,Y,N,N,U^FD0010614141123456789^FS^XZ")).toEqual(["]C1 00106141411234567897"]);
    expect(read("^XA^BCN,100,Y,N,N,U^FD0012345^FS^XZ")).toEqual(["]C1 00000000000000123457"]);
    // D: brackets and spaces left out; the first element string's check digit computed in place of the placeholder
    // (the guide's figure 11), the others' as written, as Labelary prints them
    expect(read("^XA^BCN,100,Y,N,N,D^FD(00) 1061414112345678 90^FS^XZ")).toEqual(["]C1 00106141411234567897"]);
    // D: no FNC1 between element strings (Labelary): a variable-length one not last runs into the next, and the note says so
    const joined = zplCodes("^XA^BCN,100,Y,N,N,D^FD(10)AB1(01)09506000134350^FS^XZ", AT)[0]!;
    expect([joined.reading!.text, joined.note]).toEqual(["10AB10109506000134350",
      "UCC/EAN mode: the printer puts no FNC1 after an element string of variable length (as Labelary prints it), so it runs into the next. Write the field in mode N with >8, or put it last."]);
    expect(read("^XA^BCN,100,Y,N,N,D^FD(01)09506000134350(10)AB^FS^XZ")).toEqual(["]C1 010950600013435210AB"]);
    // A: the data as written, no FNC1: a Code 128 that is not GS1
    expect(read("^XA^BCN,100,Y,N,N,A^FD0109506000134352^FS^XZ")).toEqual(["]C0 0109506000134352"]);
    // No FNC1 first: Code 128; ">0" is ">", subset switches dropped, a stray digit before a switch in C ignored
    expect(read("^XA^BCN,100^FD>:AB>0C>512345>6D^FS^XZ")).toEqual(["]C0 AB>C1234D"]);
  });

  it("applies ^FH's hexadecimal escapes first, with the indicator given", () => {
    expect(read("^XA^BXN,3,200,0,0,6,_^FH\\^FD_10110\\5E\\7E_117271231^FS^XZ")).toEqual(["]d2 0110^~\u001d17271231"]);
    expect(read("^XA^FH\\^BQN,2,4^FDMA,https://example.com/\\5E^FS^XZ")).toEqual(["]Q1 https://example.com/^"]);
  });

  it("reads ^BX with the escape character given, and ^BQ's switches", () => {
    expect(read("^XA^BXN,3,200,0,0,6,#^FD#10109506000134352#d04910X##Y^FS^XZ")).toEqual(["]d2 0109506000134352110X#Y"]);
    // No escape character given: the field as written, not GS1 (Labelary); a tilde prints nothing
    expect(read("^XA^BXN,3,200^FD_10109506000134352^FS^XZ")).toEqual(["]d1 _10109506000134352"]);
    expect(zplCodes("^XA^BXN,3,200^FD_10109506000134352^FS^XZ")[0]!.note).toMatch(/^No escape character is given to \^BX, so _1 is not FNC1/);
    expect(read("^XA^BXN,3,200,0,0,6,~^FD~10109506000134352^FS^XZ")).toEqual(["- A tilde as ^BX's escape character is also ZPL's control prefix: Labelary prints no symbol."]);
    expect(read("^XA^BXN,3,200,0,0,6,_^FDhttps://id.gs1.org/01/09506000134352^FS^XZ")).toEqual(["]d1 https://id.gs1.org/01/09506000134352"]);
    expect(read("^XA^BXN,3,140^FD0109506000134352^FS^XZ")).toEqual(["- Data Matrix ECC 000 to 140 is not GS1: only ECC 200 (quality 200) carries GS1 data."]);
    expect(read("^XA^BQN,2,4^FDQA,https://id.gs1.org/01/09506000134352^FS^XZ")).toEqual(["]Q1 https://id.gs1.org/01/09506000134352"]);
    expect(read("^XA^BQN,2,4^FDHM,B0012https://x.ioEXTRA^FS^XZ")).toEqual(["]Q1 https://x.io"]);
    expect(read("^XA^BQN,2,4^FDD03048C,LA,https://x.io^FS^XZ")).toEqual(["]Q1 https://x.io"]);
  });

  it("follows a format prefix changed by ^CC, lists what it does not read, and a field with no data", () => {
    expect(read("^XA^CC%%FO1,1%BEN,100%FD950600013435%FS%XZ")).toEqual(["]E0 9506000134352"]);
    expect(read("^XA^FO1,1^B3N,N,100^FDABC^FS^FO1,1^BRN,11,2^FD12345^FS^FN1^BCN,100^FN1^FS^XZ")).toEqual([
      "- Not a GS1 barcode: not read here.",
      "- A composite symbol or ^BR's EAN/UPC: not read here.",
      "- No field data: a template's variable field (^FN) or a serial (^SN) filled when printing.",
    ]);
    expect(zplCodes("no ZPL here")).toEqual([]);
  });

  it("gives readings the Check Studio checks as it checks a code read by the camera", async () => {
    const engine = await syntaxEngine();
    const [good, wrong] = zplCodes("^XA^BCN,100,Y,N,N,N^FD>;>80109506000134352^FS^BXN,3,200,0,0,6,_^FD_10109506000134353^FS^XZ", AT);
    expect(check(engine, good!.reading!).verdict).toBe("follows");
    const result = check(engine, wrong!.reading!);
    expect(result.verdict).toBe("does-not-follow");
    expect(result.findings.map((f) => f.code)).toContain("C1");
  });
});
