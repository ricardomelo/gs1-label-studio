import { MM_PER_INCH } from "./dots.ts";
import { encode, widthInModules } from "./encode.ts";
import { parseElementString } from "./elementString.ts";
import type { Bitmap } from "./raster.ts";
import {
  fittingFont,
  hriTextDots,
  PrinterUnsupportedError,
  textLines,
  type BitmapFont,
  type PrintLabelOptions,
  type PrintPage,
  type PrintSymbolOptions,
  type TextLine,
} from "./printers.ts";
import { SYMBOLOGIES, type SymbologyId } from "./symbologies.ts";

/**
 * CPCL, the language of Zebra's portable printers (ZQ, QLn, RW, ZR; backlog 8.31), with the printer's own commands
 * (ADR 0002). Reference: Zebra's *CPCL Programming Guide for Link-OS-Enabled Printers*, P1073699-001 Rev. A (2014).
 * Every symbol here is rendered by Labelize 1.14.0 (an open-source emulator, not a printer) and read back by ZXing in
 * the tests; what Labelize does not print as the guide describes is refused with the reason, so nothing is offered that
 * no test has seen. Zebra's portable printers print at 203 dpi, so the file is made for 203 dpi only. Link-OS portable
 * printers take ZPL as well: the refusals say so.
 */
export class CpclUnsupportedError extends PrinterUnsupportedError {}

/** The resolution of Zebra's portable printers, the only one the CPCL file is made and tested for. */
export const CPCL_DPI = 203;

/**
 * Font 7 (Warwick) at size 0: a cell 24 dots high and, taken here, 12 wide; SETMAG multiplies both (the guide's
 * SETMAG table: font 7 size 0 is 1 1). Labelize draws it 10 dots a character, so 12 keeps a line within its width on
 * either.
 */
const FONTS: readonly BitmapFont[] = [{ name: "7", width: 12, height: 24 }];

/**
 * Font 7's capitals are this much of its cell, their top this much of it below TEXT's y (Labelize 1.14.0, 21 December
 * 2026: capitals 13, 26 and 39 dots high, their top 3, 7 and 10 dots down, at SETMAG 1 to 3). The studio's text heights
 * are its capitals' (section 4.14), so the cell asked for is that much larger and the TEXT that much higher.
 */
const CPCL_CAPITALS = 13 / 24;
const CPCL_CAPITALS_TOP = 0.14;

const REFUSED: Partial<Record<SymbologyId, string>> = {
  "gs1-datamatrix":
    "CPCL's GS1 DataMatrix is not offered yet: the guide encodes FNC1 as _1, which Labelize, the emulator the tests print " +
    "CPCL with, refuses, so no test has read it back. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.",
  "gs1-qrcode": "CPCL's QR code has no FNC1 in the guide, so it cannot print a GS1 QR Code. Use a QR code with a GS1 Digital Link URI. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.",
};

const MESSAGES = {
  gs1128:
    "CPCL's GS1-128 is offered for an SSCC (00) alone: the guide encodes FNC1 in a 128 bar code as the byte 134, which " +
    "Labelize, the emulator the tests print CPCL with, prints as a character, and it draws UCCEAN128 as an SSCC (FNC1, " +
    "19 digits and their check digit), so no test has read another GS1-128 back. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.",
  turned: "CPCL is written with every element upright for now: no test has printed a turned one. Turn it back to 0°. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.",
  dpi: "CPCL is made for Zebra's portable printers, which print at 203 dpi: choose a 203 dpi profile.",
};

/** One label with one symbol, ready to print: the label session, the symbol and its text, PRINT. */
export function cpclLabel(symbology: SymbologyId, data: string, options: PrintLabelOptions): string {
  checkDpi(options.dpi);
  return document(fields(symbology, data, options), options);
}

/** A test label (backlog 3.1): the label, then a 50 mm ruler with a tick every 10 mm and the settings as text. */
export function cpclTestLabel(symbology: SymbologyId, data: string, options: PrintLabelOptions, notes: readonly string[]): string {
  checkDpi(options.dpi);
  return withRuler(fields(symbology, data, options), options, notes);
}

/**
 * A label of one's own (backlog 4.2) with CPCL's own commands, as TSPL writes it: each barcode with the commands of a
 * symbol alone where the page puts it; each line of text with TEXT in font 7, as large as SETMAG makes it nearest its
 * height within the width the page gives it; each line and box with BOX (a line or filled box as thick as half its
 * narrower side, so filled); each image with EG, its dots in hexadecimal. A turned element is refused. With `notes`, a
 * test label (backlog 3.1).
 */
export function cpclPage(page: PrintPage, options: { notes?: readonly string[] } = {}): string {
  checkDpi(page.dpi);
  if (page.symbols.some((s) => s.options.turned) || page.texts.some((t) => t.rotation)) throw new CpclUnsupportedError(MESSAGES.turned);
  const images = (page.images ?? []).map((image) => graphic(image.bitmap, image.x, image.y));
  const symbols = page.symbols.flatMap(({ symbology, data, options: o }) => fields(symbology, data, o));
  const texts = page.texts.flatMap((t) => text({ x: t.x, y: t.y, width: t.widthDots, height: t.heightDots, text: t.text }, "L"));
  const boxes = page.boxes.map((b) => box(b.x, b.y, b.width, b.height, b.thickness >= Math.min(b.width, b.height) ? Math.ceil(Math.min(b.width, b.height) / 2) : b.thickness));
  const size = { x: 0, y: 0, dotsPerModule: 1, barHeightDots: 0, dpi: page.dpi, widthDots: page.widthDots, heightDots: page.heightDots, ...(page.copies ? { copies: page.copies } : {}) };
  const commands = [...images, ...boxes, ...texts, ...symbols];
  return options.notes ? withRuler(commands, size, options.notes) : document(commands, size);
}

function checkDpi(dpi: number): void {
  if (dpi !== CPCL_DPI) throw new CpclUnsupportedError(MESSAGES.dpi);
}

/**
 * BOX (the guide, BOX): its top left and bottom right corners, the far one exclusive as Labelize draws it, and the
 * outline's width inside them; an outline half the narrower side or more fills the box.
 */
function box(x: number, y: number, width: number, height: number, thickness: number): string {
  const command = `BOX ${x} ${y} ${x + width} ${y + height} ${thickness}`;
  return command;
}

/**
 * An image with EXPANDED-GRAPHICS (the guide, EG): its width in bytes (eight dots a byte), its height in dots, its
 * corner, then its dots in hexadecimal, a row at a time, the leftmost dot in the highest bit, a 1 bit a black dot; the
 * spare dots in a row's last byte 0, white.
 */
function graphic(picture: Bitmap, x: number, y: number): string {
  const row = Math.ceil(picture.width / 8);
  const bytes = new Uint8Array(row * picture.height);
  for (let py = 0; py < picture.height; py++) {
    for (let px = 0; px < picture.width; px++) if (picture.dark[py * picture.width + px]) bytes[py * row + (px >> 3)]! |= 0x80 >> (px & 7);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join("");
  const command = `EG ${row} ${picture.height} ${x} ${y} ${hex}`;
  return command;
}

/** The commands, then a 50 mm ruler below the label with a tick every 10 mm and the settings as text. */
function withRuler(commands: string[], options: PrintLabelOptions, notes: readonly string[]): string {
  const dpi = options.dpi;
  const mm = (value: number) => Math.round((value / MM_PER_INCH) * dpi);
  const top = options.heightDots + mm(2);
  const x = Math.max(mm(2), Math.min(options.x, options.widthDots - mm(50) - mm(2)));
  const line = Math.max(2, mm(0.3));
  const t = hriTextDots(dpi);
  const step = Math.round(t * 1.4);
  const ruler = [
    box(x, top + mm(3), mm(50), line, line),
    ...[0, 10, 20, 30, 40, 50].map((at) => box(x + mm(at) - (at === 50 ? line : 0), top, line, mm(at % 50 ? 2.5 : 4), line)),
    ...text({ x, y: top + mm(5), width: mm(50), height: t, text: "50 mm: measure this line" }, "C"),
    ...notes.flatMap((note, index) => text({ x: mm(2), y: top + mm(10) + index * step, width: options.widthDots, height: t, text: note }, "L")),
  ];
  const height = options.heightDots + Math.round((14 / MM_PER_INCH) * dpi) + notes.length * step;
  return document([...commands, ...ruler], { ...options, widthDots: Math.max(options.widthDots, x + mm(52)), heightDots: height });
}

/**
 * The print file: the label session's header (the guide, section 6.1: no offset, resolution 200 — any value but 100
 * is the printer's full resolution —, the label's height in dots and the copies), PAGE-WIDTH, the commands, SETMAG 0 0
 * (kept between labels otherwise), PRINT; each line ending CR LF.
 */
function document(commands: string[], options: PrintLabelOptions): string {
  return [
    `! 0 200 200 ${options.heightDots} ${options.copies ?? 1}`,
    `PAGE-WIDTH ${options.widthDots}`,
    ...commands,
    "SETMAG 0 0",
    "PRINT",
    "",
  ].join("\r\n");
}

/**
 * A line of text in font 7, as large as SETMAG makes it nearest its capitals' height, no wider than `line.width` where
 * that fits (else the largest that does): its capitals' top at `line.y`, from its left edge, or centred in its box by
 * the font's pitch.
 */
function text(line: TextLine, align: "C" | "L"): string[] {
  const { multiplier } = fittingFont(FONTS, line.text, line.height, line.width, CPCL_CAPITALS, (f, m) => f.width * m, 10);
  const width = [...line.text].length * FONTS[0]!.width * multiplier;
  const x = align === "C" ? line.x + Math.max(0, Math.round((line.width - width) / 2)) : line.x;
  const y = line.y - Math.round(FONTS[0]!.height * multiplier * CPCL_CAPITALS_TOP);
  return [`SETMAG ${multiplier} ${multiplier}`, `TEXT 7 0 ${x} ${Math.max(0, y)} ${line.text}`];
}

function around(lines: string[], x: number, top: number, bottom: number, width: number, gap: number, options: PrintSymbolOptions, join: boolean, align: "C" | "L" = "C"): string[] {
  return textLines(lines, x, top, bottom, width, gap, options, join, "CPCL").flatMap((line) => text(line, align));
}

const HRI_GAP_MM = 1.02; // section 5.3.2.2: from the bearer bar to the text
const ITF14_RATIO = 3; // narrow to wide 1:3; the guide's ratio 3 is 3.0:1

function fields(symbology: SymbologyId, data: string, options: PrintSymbolOptions): string[] {
  const refused = REFUSED[symbology];
  if (refused) throw new CpclUnsupportedError(refused);
  if (symbology.startsWith("databar")) {
    throw new CpclUnsupportedError(`CPCL's RSS bar code is not offered yet for ${SYMBOLOGIES[symbology].name}: Labelize, the emulator the tests print CPCL with, does not draw it, so no test has read it back. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.`);
  }
  if (options.turned) throw new CpclUnsupportedError(MESSAGES.turned);
  if (options.parts && options.parts.length > 1) throw new CpclUnsupportedError(MESSAGES.gs1128);
  const geometry = encode(symbology, data); // checks the data: GS1 syntax, check digits
  const { x, y, dotsPerModule: d, barHeightDots: h } = options;
  const width = () => widthInModules(geometry) * d;
  // EAN and UPC: the printer draws no digits (BARCODE-TEXT is off), so the studio's are a line below the guard bars,
  // which the printer draws longer than the others (Labelize: 12 dots; the layout: 5X)
  const digits = (shown: string) => around([shown], x, y, y + h + 5 * d, width(), d, options, true);
  // BARCODE {type} {narrow} {ratio} {height} {x} {y} {data} (the guide, 6.2.1); ratio 1 (2.0:1) where it has none
  const barcode = (type: string, value: string, ratio = 1, narrow = d) => `BARCODE ${type} ${narrow} ${ratio} ${h} ${x} ${y} ${value}`;

  switch (symbology) {
    case "ean13":
      // 12 digits: the printer adds the check digit
      return [barcode("EAN13", data.slice(0, 12)), ...digits(data)];
    case "ean8":
      return [barcode("EAN8", data.slice(0, 7)), ...digits(data)];
    case "upca":
      // 12 digits: the printer replaces the twelfth with the check digit it works out, the same
      return [barcode("UPCA", data.slice(0, 12)), ...digits(data)];
    case "upce":
      // 7 digits, the number system and six: the printer adds the check digit
      return [barcode("UPCE", data.slice(0, 7)), ...digits(data)];
    case "itf14":
      return itf14(data, options);
    case "gs1-128": {
      // UCCEAN128 with the SSCC's 20 digits, "00" and its 18 (check digit included), as TSPL's EAN128 (tspl.ts)
      const elements = parseElementString(data);
      if (elements.length !== 1 || elements[0]!.ai !== "00") throw new CpclUnsupportedError(MESSAGES.gs1128);
      const symbol = barcode("UCCEAN128", `00${elements[0]!.value}`);
      return [symbol, ...around([`(00)${elements[0]!.value}`], x, y, y + h, width(), 2 * d, options, true)];
    }
    case "dl-datamatrix": {
      // BARCODE DATAMATRIX (the guide, 6.2.3): H the module in dots, S 200 (ECC 200), C and R the symbol's columns and
      // rows; the data on its own line, the escape character "_" doubled, then ENDDATAMATRIX
      const { rows, cols } = geometry as { rows: number; cols: number };
      if (rows !== cols) throw new CpclUnsupportedError("CPCL's Data Matrix is printed square for now: Labelize, the emulator the tests print CPCL with, draws no rectangular one. Choose a square symbol. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL printer profile, or the PDF.");
      return [`B DATAMATRIX ${x} ${y} H ${d} S 200 C ${cols} R ${rows}`, data.replace(/_/g, "__"), "ENDDATAMATRIX",
        ...around([], x, y, y + rows * d, cols * d, 2 * d, options, false)];
    }
    case "dl-qrcode": {
      // BARCODE QR (the guide, 6.2.2): model 2, U the module in dots; the data line the error correction level, A
      // (automatic input), a comma and the data, then ENDQR
      if (options.qrMode) throw new CpclUnsupportedError("CPCL is written with the QR code in the printer's automatic mode: one mode for the whole data is not offered yet.");
      const { rows, cols } = geometry as { rows: number; cols: number };
      return [`B QR ${x} ${y} M 2 U ${d}`, `${options.qrError ?? "M"}A,${data}`, "ENDQR",
        // The GS1 Digital Link URI's lines (backlog 8.16), when asked for
        ...around([], x, y, y + rows * d, cols * d, 2 * d, options, false)];
    }
    default:
      throw new CpclUnsupportedError(`no CPCL command for ${SYMBOLOGIES[symbology].name}`);
  }
}

/**
 * ITF-14 as I2OF5 with its 14 digits (the guide: I2OF5 adds no check digit), narrow to wide 1:3; its bearer bars drawn
 * with BOX, and its 14 digits below them, 1.02 mm away.
 */
function itf14(data: string, options: PrintSymbolOptions): string[] {
  const { x, y, dotsPerModule: d, barHeightDots: h, bearer } = options;
  const width = (7 * (4 * ITF14_RATIO + 6) + ITF14_RATIO + 6) * d; // section 5.3.2.2: P(4N+6)+N+6 modules
  const symbol = `BARCODE I2OF5 ${d} ${ITF14_RATIO} ${h} ${x} ${y} ${data}`;
  const gap = Math.round((HRI_GAP_MM / MM_PER_INCH) * options.dpi);
  if (!bearer) return [symbol, ...around([data], x, y, y + h, width, gap, options, true)];
  const t = bearer.thicknessDots;
  const quiet = 10 * d;
  const side = bearer.kind === "frame" ? t : 0;
  const left = x - quiet - side;
  const outer = width + 2 * quiet + 2 * side;
  const boxes = bearer.kind === "frame"
    ? [box(left, y - t, outer, h + 2 * t, t)]
    : [box(left, y - t, outer, t, Math.ceil(t / 2)), box(left, y + h, outer, t, Math.ceil(t / 2))];
  const placed = { ...options, hriPosition: options.hriPosition === "split" ? "below" as const : options.hriPosition };
  return [symbol, ...boxes, ...around([data], left, y - t, y + h + t, outer, gap, placed, true)];
}
