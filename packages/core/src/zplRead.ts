// The barcodes of a ZPL file, read from its commands (backlog 8.20): for a label already in production, written by
// the studio or by any other program, each barcode field's data as the printer encodes it and as a scanner would
// transmit it, symbology identifier included, so that the Check Studio checks it as it checks a code read by the
// camera. Nothing is drawn: the field data is interpreted by the rules of Zebra's ZPL II Programming Guide
// (P1134473-11EN): ^FH's hexadecimal escapes; ^BC's invocation codes and its modes N, U, A and D; ^BX's escape
// sequences at quality 200; ^BQ's switches; the digits ^BE, ^B8, ^BU, ^B9 and ^B2 complete with their check digit;
// ^BR's GS1 DataBar types 1 to 6. Where Labelary, the emulator that stands for the printer (ADR 0002), prints otherwise
// than the guide reads, the reading is Labelary's and the note says so (labelary.test.ts prints every form): ^BC's UCC
// check digit is not added, mode D puts no FNC1 between element strings, ^BX escapes only with its escape character
// given. A barcode command this does not know is listed, not read.

import { checkDigit } from "./checkDigit.ts";
import { hasPredefinedLength, parseElementString } from "./elementString.ts";
import { bytesToText, type Reading } from "./reading.ts";

/** One barcode field of a ZPL file and what it carries. */
export interface ZplCode {
  /** The label (^XA … ^XZ) it is in, from 1, and its place among that label's barcodes, from 1. */
  label: number;
  field: number;
  /** ^FO's or ^FT's origin, in dots; null when the field has none. */
  at: { x: number; y: number } | null;
  /** The barcode command, "^BC". */
  command: string;
  /** What the command prints, in English: "Code 128", "GS1-128", "Data Matrix"… */
  symbol: string;
  /** The field data as written in the file (after ^FD, before ^FS). */
  fieldData: string;
  /** What a scanner would transmit; null when the field cannot be read here (`note` says why). */
  reading: Reading | null;
  /** What the printer adds or changes (a check digit), or why the field is not read; null when nothing needs saying. */
  note: string | null;
}

const GS = "\u001d";

/** A reading of a print file's field, as a scanner would transmit it. */
function readingOf(identifier: string, text: string, at: Date): Reading {
  const bytes = new TextEncoder().encode(text);
  return {
    at: at.toISOString(), source: "printfile", carrier: "barcode", symbologyIdentifier: identifier, format: null,
    bytes, text: bytesToText(bytes), eci: false, ecLevel: null, version: null, mirrored: false, inverted: false,
    position: null, image: null, nfc: null, identifierAssumed: false,
  };
}

/** ^FH: each indicator followed by two hexadecimal digits is that byte. */
function unhex(data: string, indicator: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (data[i] === indicator && /^[0-9A-Fa-f]{2}$/.test(data.slice(i + 1, i + 3))) {
      bytes.push(parseInt(data.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...new TextEncoder().encode(data[i]!));
  }
  return new TextDecoder("latin1").decode(Uint8Array.from(bytes));
}

const digitsOnly = (text: string) => text.replace(/\D/g, "");
const withCheck = (digits: string) => digits + checkDigit(digits);

/** Code 128 in mode N (and A): the invocation codes of table 2 taken out, FNC1 kept as a marker. */
function code128(data: string): { text: string; fnc1First: boolean; trailing: string } {
  let set: "A" | "B" | "C" = "B";
  let out = "";
  let fnc1First = false;
  let first = true;
  for (let i = 0; i < data.length; ) {
    const c = data[i]!;
    if (c === ">" && i + 1 < data.length) {
      const code = data[i + 1]!;
      i += 2;
      if (code === "9") set = "A";
      else if (code === ":") set = "B";
      else if (code === ";") set = "C";
      else if (code === "5") set = "C";
      else if (code === "6" && set !== "B") set = "B";
      else if (code === "7" && set !== "A") set = "A";
      else if (code === "8") {
        if (first) fnc1First = true;
        else out += GS;
        first = false;
        continue;
      } else if (code === "<" || code === "0") out += ">";
      else if (code === "=") out += "~";
      // >1 to >4 and FNC4: DEL, FNC2, FNC3, SHIFT; nothing a GS1 symbol carries
      first = first && ["9", ":", ";"].includes(code);
      continue;
    }
    if (set === "C") {
      // Digit pairs; a pair whose second character is not a digit is ignored, as is a non-digit first (the guide). A
      // lone digit at the end is kept apart: the UCC check digit completes its pair
      const pair = data.slice(i, i + 2);
      if (/^\d$/.test(pair)) return { text: out, fnc1First, trailing: pair };
      if (/^\d>/.test(pair)) {
        i++; // an unpaired digit just before a code shift is ignored
        continue;
      }
      if (/^\d\d$/.test(pair)) out += pair;
      i += /^\D/.test(pair) ? 1 : 2;
    } else {
      out += c;
      i++;
    }
    first = false;
  }
  return { text: out, fnc1First, trailing: "" };
}

/** The AIs whose value ends in a check digit, which ^BC mode D computes when it comes first (Labelary). */
const FIRST_CHECKED = new Set(["00", "01", "02"]);

type Read = { identifier: string; text: string; symbol: string; note?: string } | { symbol: string; note: string };

function readBc(params: string[], data: string): Read {
  const mode = (params[5] || "N").toUpperCase();
  const ucc = (params[4] || "N").toUpperCase() === "Y";
  if (mode === "U") {
    // UCC case mode: exactly 19 digits, FNC1 and the check digit added. Fewer are padded with zeros on the left as
    // Labelary prints them (the guide says on the right); more are dropped
    const given = digitsOnly(data);
    const digits = given.slice(0, 19).padStart(19, "0");
    return {
      identifier: "]C1", text: withCheck(digits), symbol: "GS1-128",
      note: given.length < 19
        ? "UCC case mode: fewer than 19 digits are padded with zeros on the left (as Labelary prints them; Zebra's guide says on the right), and the printer adds the SSCC's check digit."
        : "UCC case mode: the printer adds the SSCC's check digit.",
    };
  }
  if (mode === "D") {
    // UCC/EAN mode: brackets and spaces left out, FNC1 first. As Labelary prints it: the first element string's check
    // digit computed when it has one (the digit written is a placeholder, the guide's figure 11), the others as
    // written, and no FNC1 between element strings
    let text = data.replace(/[\s()]/g, "");
    let joined = false;
    let computed = false;
    try {
      const elements = parseElementString(data.replace(/\s/g, ""));
      joined = elements.slice(0, -1).some((e) => !hasPredefinedLength(e.ai));
      const first = elements[0];
      if (first && FIRST_CHECKED.has(first.ai) && /^\d+$/.test(first.value)) {
        const fixed = withCheck(first.value.slice(0, -1));
        computed = fixed !== first.value;
        text = first.ai + fixed + text.slice(first.ai.length + first.value.length);
      }
    } catch {
      // not bracketed: read as written
    }
    const notes = [
      computed ? "UCC/EAN mode: the printer computes the first element string's check digit in place of the one written." : null,
      joined ? "UCC/EAN mode: the printer puts no FNC1 after an element string of variable length (as Labelary prints it), so it runs into the next. Write the field in mode N with >8, or put it last." : null,
    ].filter(Boolean);
    return { identifier: "]C1", text, symbol: "GS1-128", ...(notes.length ? { note: notes.join(" ") } : {}) };
  }
  const { text, fnc1First, trailing } = mode === "A" ? { text: data, fnc1First: false, trailing: "" } : code128(data);
  const out = text;
  let note: string | undefined;
  if (ucc) {
    note = trailing
      ? "The UCC check digit of ^BC is on: Zebra's guide says the printer adds a mod 10 check digit, but Labelary, the emulator, adds none and drops the last, unpaired digit. Print one and scan it before relying on either."
      : "The UCC check digit of ^BC is on: Zebra's guide says the printer adds a mod 10 check digit, but Labelary, the emulator, adds none. Print one and scan it before relying on either.";
  } else if (trailing) {
    note = trailing ? "The last digit has no pair in code set C, so the printer leaves it out." : undefined;
  }
  return fnc1First ? { identifier: "]C1", text: out, symbol: "GS1-128", ...(note ? { note } : {}) } : { identifier: "]C0", text: out, symbol: "Code 128", ...(note ? { note } : {}) };
}

/** ^BX at quality 200: the escape sequences of the guide, with the escape character given (underscore by default). */
function readBx(params: string[], data: string): Read {
  if ((params[2] || "0") !== "200") return { symbol: "Data Matrix", note: "Data Matrix ECC 000 to 140 is not GS1: only ECC 200 (quality 200) carries GS1 data." };
  // The escape character must be given (the guide: "if no value is entered, the command is ignored"); Labelary then
  // encodes the field as written. A tilde is ZPL's control prefix: Labelary prints nothing
  const escape = params[6];
  if (escape === "~") return { symbol: "Data Matrix", note: "A tilde as ^BX's escape character is also ZPL's control prefix: Labelary prints no symbol." };
  if (!escape) return { identifier: "]d1", text: data, symbol: "Data Matrix", ...(/^_1/.test(data) ? { note: "No escape character is given to ^BX, so _1 is not FNC1: the printer encodes it as written and the symbol is not a GS1 DataMatrix. Give _ as its 7th parameter." } : {}) };
  let out = "";
  let fnc1First = false;
  for (let i = 0; i < data.length; ) {
    if (data[i] !== escape) {
      out += data[i++];
      continue;
    }
    const next = data[i + 1];
    if (next === escape) {
      out += escape;
      i += 2;
    } else if (next === "1") {
      if (i === 0) fnc1First = true;
      else out += GS;
      i += 2;
    } else if (next === "d" && /^\d{3}$/.test(data.slice(i + 2, i + 5))) {
      out += String.fromCharCode(Number(data.slice(i + 2, i + 5)));
      i += 5;
    } else if (next === "5" && /^\d{3}$/.test(data.slice(i + 2, i + 5))) {
      i += 5; // a code page (ECI): not carried as data
    } else if (next === "2") {
      i += 11; // structured append and its nine digits
    } else if (next === "3") {
      i += 2;
    } else if (next !== undefined && /[@-_]/.test(next)) {
      out += String.fromCharCode(next.charCodeAt(0) - 64); // _X: a control character (_@ NUL, _G BEL, _] GS)
      i += 2;
    } else {
      out += data[i++];
    }
  }
  return fnc1First ? { identifier: "]d2", text: out, symbol: "GS1 DataMatrix" } : { identifier: "]d1", text: out, symbol: "Data Matrix" };
}

/** ^BQ: the switches before the data (mixed mode, error correction, A or M and a character mode). */
function readBq(data: string): Read {
  let rest = data;
  if (/^D\d{4}[0-9A-Fa-f]{2},/.test(rest)) rest = rest.slice(8);
  const m = /^([HQML])?([AM]),/.exec(rest);
  if (!m) return { identifier: "]Q1", text: rest, symbol: "QR Code", note: "No error correction and input switches before the data: read as written." };
  rest = rest.slice(m[0].length);
  if (m[2] === "M") {
    const mode = /^(N|A|K|B(\d{4}))/.exec(rest);
    if (mode) rest = mode[2] ? rest.slice(5, 5 + Number(mode[2])) : rest.slice(1);
  }
  return { identifier: "]Q1", text: rest, symbol: "QR Code" };
}

const DATABAR_NAMES = ["", "GS1 DataBar Omnidirectional", "GS1 DataBar Truncated", "GS1 DataBar Stacked", "GS1 DataBar Stacked Omnidirectional", "GS1 DataBar Limited", "GS1 DataBar Expanded"];

function readBr(params: string[], data: string): Read {
  const type = Number(params[1] || "1");
  if (type >= 1 && type <= 5) {
    const digits = digitsOnly(data);
    // 13 digits and the printer's check digit; 14 given: the last taken as the check digit
    const gtin = digits.length >= 14 ? digits.slice(0, 14) : withCheck(digits.slice(0, 13).padStart(13, "0"));
    return { identifier: "]e0", text: `01${gtin}`, symbol: DATABAR_NAMES[type]!, note: "The printer adds the GTIN's check digit." };
  }
  if (type === 6) {
    // The element strings without brackets: brackets would be encoded as characters (Labelary)
    return { identifier: "]e0", text: data, symbol: DATABAR_NAMES[6]!, ...(data.includes("(") ? { note: "The brackets are encoded as characters: write the element strings without them." } : {}) };
  }
  return { symbol: `^BR type ${type}`, note: "A composite symbol or ^BR's EAN/UPC: not read here." };
}

/** The GS1 barcodes the guide gives with their check digit added by the printer; the rest are named only. */
function readField(command: string, params: string[], data: string): Read {
  const digits = digitsOnly(data);
  switch (command) {
    case "BC":
      return readBc(params, data);
    case "BX":
      return readBx(params, data);
    case "BQ":
      return readBq(data);
    case "BR":
      return readBr(params, data);
    case "BE":
      // 12 digits and the printer's check digit (given 13, the 13th is not kept)
      return { identifier: "]E0", text: withCheck(digits.slice(0, 12).padStart(12, "0")), symbol: "EAN-13", note: "The printer adds the check digit." };
    case "B8":
      return { identifier: "]E4", text: withCheck(digits.slice(0, 7).padStart(7, "0")), symbol: "EAN-8", note: "The printer adds the check digit." };
    case "BU":
      return { identifier: "]E0", text: `0${withCheck(digits.slice(0, 11).padStart(11, "0"))}`, symbol: "UPC-A", note: "The printer adds the check digit." };
    case "B9": {
      // The UPC-A's manufacturer and product numbers (number system 0), zero-suppressed by the printer
      const upca = `0${digits.slice(0, 10).padStart(10, "0")}`;
      return { identifier: "]E0", text: `0${withCheck(upca)}`, symbol: "UPC-E", note: "The printer zero-suppresses the UPC-A and adds the check digit." };
    }
    case "B2": {
      const check = (params[4] || "N").toUpperCase() === "Y";
      return check
        ? { identifier: "]I1", text: withCheck(digits), symbol: "Interleaved 2 of 5", note: "The printer adds a mod 10 check digit." }
        : { identifier: "]I0", text: digits, symbol: "Interleaved 2 of 5" };
    }
    default:
      return { symbol: "Another barcode", note: "Not a GS1 barcode: not read here." };
  }
}

/** Every barcode command of ZPL (^B0 to ^BZ) but ^BY, which sets defaults. */
const BARCODE = /^B[0-9A-Z]$/;

/**
 * The barcode fields of a ZPL file, label by label, each with what a scanner would read; `at` gives the readings'
 * time. The format prefix is ^ unless ^CC changes it; ~ commands are skipped.
 */
export function zplCodes(zpl: string, at: Date = new Date()): ZplCode[] {
  const codes: ZplCode[] = [];
  let prefix = "^";
  let label = 0;
  let field = 0;
  let origin: { x: number; y: number } | null = null;
  let barcode: { command: string; params: string[] } | null = null;
  let hex: string | null = null;
  let data: string | null = null;
  const end = () => {
    if (barcode && data !== null) {
      const read = readField(barcode.command, barcode.params, hex === null ? data : unhex(data, hex));
      field++;
      codes.push({
        label: Math.max(label, 1), field, at: origin, command: `^${barcode.command}`, symbol: read.symbol, fieldData: data,
        reading: "identifier" in read ? readingOf(read.identifier, read.text, at) : null, note: read.note ?? null,
      });
    } else if (barcode && data === null) {
      field++;
      codes.push({ label: Math.max(label, 1), field, at: origin, command: `^${barcode.command}`, symbol: `^${barcode.command}`, fieldData: "", reading: null, note: "No field data: a template's variable field (^FN) or a serial (^SN) filled when printing." });
    }
    origin = null;
    barcode = null;
    hex = null;
    data = null;
  };
  let i = 0;
  while (i < zpl.length) {
    const start = zpl.indexOf(prefix, i);
    if (start < 0) break;
    const name = zpl.slice(start + 1, start + 3).toUpperCase();
    // The field data runs to ^FS whatever it holds; other commands to the next prefix
    if (name === "FD" || name === "FV" || name === "SN") {
      const stop = zpl.toUpperCase().indexOf(`${prefix}FS`, start + 3);
      const value = zpl.slice(start + 3, stop < 0 ? zpl.length : stop);
      data = name === "SN" ? value.split(",")[0]! : value.replace(/\r?\n$/, "");
      i = stop < 0 ? zpl.length : stop;
      continue;
    }
    if (name === "CC") {
      // ^CCx: the format prefix from here on is x
      prefix = zpl[start + 3] ?? prefix;
      i = start + 4;
      continue;
    }
    const next = zpl.indexOf(prefix, start + 1);
    const args = zpl.slice(start + 3, next < 0 ? zpl.length : next).replace(/[\r\n]+/g, "");
    i = next < 0 ? zpl.length : next;
    if (name === "XA") {
      label++;
      field = 0;
    } else if (name === "FO" || name === "FT") {
      const [x, y] = args.split(",").map((v) => Number(v.trim()));
      origin = { x: Number.isFinite(x) ? x! : 0, y: Number.isFinite(y) ? y! : 0 };
    } else if (name === "FH") hex = args[0] || "_";
    else if (name === "FS" || name === "XZ") end();
    else if (BARCODE.test(name) && name !== "BY") barcode = { command: name, params: args.split(",").map((p) => p.trim()) };
  }
  end();
  return codes;
}
