import { MM_PER_INCH } from "./dots.ts";
import { URI_TEXT_MM } from "./layout.ts";
import type { QrMode } from "./encode.ts";
import { hriJoiner, hriText, type HriFormat } from "./hriFormat.ts";
import type { Bitmap } from "./raster.ts";
import type { SymbologyId } from "./symbologies.ts";

/**
 * What every printer language shares (ADR 0002): the symbol's place and size in whole dots, the label's size, the
 * human readable text laid out around the symbol, and the error a language raises for what it cannot print correctly —
 * refused with the reason, never printed wrong. Each language writes these with its own commands: zpl.ts, tspl.ts,
 * epl.ts; printFile.ts chooses among them.
 */
export class PrinterUnsupportedError extends Error {}

/**
 * A print file: text, or bytes where a command carries raw binary data that text cannot hold unchanged (EPL2's GW, an
 * image's dots). Its text is written as UTF-8 either way, as a text file is saved.
 */
export type PrintFile = string | Uint8Array<ArrayBuffer>;

/** A print file's bytes: its text as UTF-8, or its bytes as they are. */
export function printFileBytes(file: PrintFile): Uint8Array<ArrayBuffer> {
  return typeof file === "string" ? new TextEncoder().encode(file) : file;
}

/** Print files one after the other, a line feed between them: text when every one is text, else bytes. */
export function joinPrintFiles(files: readonly PrintFile[]): PrintFile {
  if (files.every((file) => typeof file === "string")) return files.join("\n");
  return concatBytes(files.flatMap((file, index) => (index ? ["\n", file] : [file])));
}

/** Text and bytes one after the other, the text as UTF-8. */
export function concatBytes(parts: readonly PrintFile[]): Uint8Array<ArrayBuffer> {
  const bytes = parts.map(printFileBytes);
  const all = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of bytes) {
    all.set(b, at);
    at += b.length;
  }
  return all;
}

export interface PrintSymbolOptions {
  /** Top left corner of the symbol (not of its quiet zone), in dots. */
  x: number;
  y: number;
  /** Module width in dots: a whole number (dots.ts). */
  dotsPerModule: number;
  /** Bar height of a linear symbol, in dots. */
  barHeightDots: number;
  /** The printer's resolution, for the text height. */
  dpi: number;
  /** Human readable text: the printer's interpretation line for linear symbols, text lines below 2D symbols. */
  hri?: boolean;
  /** The text carries the key's element string alone (the editor's "key" choice), not every element string. */
  hriKey?: boolean;
  /**
   * ITF-14's bearer bars (section 5.3.2.4): a frame around the symbol and its quiet zones of 10X, or bars at the top
   * and bottom; `thicknessDots` thick. `x` and `y` stay the symbol's corner.
   */
  bearer?: { kind: "frame" | "bars"; thicknessDots: number };
  /** A QR code's error correction level (M when not given) and one encoding mode for its data (backlog 1.14). */
  qrError?: "L" | "M" | "Q" | "H";
  qrMode?: QrMode;
  /**
   * GS1-128 over several symbols (backlog 1.13): the element strings of each, from the top; the data is then the whole
   * element string. Each symbol and its text are stacked `stackDots` apart, from `y`.
   */
  parts?: readonly string[];
  /** The human readable text's place and height in mm (backlog 1.16): below and 2.2 mm when not given. */
  hriPosition?: "below" | "above" | "split" | "left" | "right";
  hriHeightMm?: number;
  /** How the text writes each element string (backlog 6.11, `hriText`); the AI in parentheses when not given. */
  hriFormat?: HriFormat;
  /**
   * The GS1 Digital Link URI as text that is not the human readable interpretation (backlog 8.16): its lines as wrapped
   * to the symbol's width, below the human readable text or above it all, `heightMm` high (URI_TEXT_MM when not given).
   */
  uriText?: { lines: readonly string[]; position: "below" | "above"; heightMm?: number };
  /**
   * The symbol turned clockwise (backlog 4.2, a label of one's own): `x` and `y` are then the top left corner of its
   * box as turned — the symbol's own box, its bars or modules and a leading space (GS1 DataBar's left guard), without
   * its text or quiet zones — and `width` and `height` that box's size upright, in dots. Its text turns with it.
   */
  turned?: { rotation: 90 | 180 | 270; width: number; height: number };
}

export interface PrintLabelOptions extends PrintSymbolOptions {
  /** Label width and height in dots. */
  widthDots: number;
  heightDots: number;
  copies?: number;
}

/**
 * A label of one's own (backlog 4.2) in dots: several symbols, each placed and sized as a symbol alone is, lines of
 * text, each with its capitals' top left corner and height, lines and boxes, and images. What a printer language writes the
 * designer's page from.
 */
export interface PrintPage {
  widthDots: number;
  heightDots: number;
  dpi: number;
  copies?: number;
  symbols: { symbology: SymbologyId; data: string; options: PrintSymbolOptions }[];
  /**
   * Each line's width as the page lays it out: a printer whose fonts are fixed-pitch picks one that fits it. Turned
   * (backlog 4.2), `x` and `y` are the top left corner of its capitals' box as turned, `widthDots` and `heightDots` its
   * own width and height, upright.
   */
  texts: { x: number; y: number; heightDots: number; widthDots: number; text: string; rotation?: 90 | 180 | 270 }[];
  /** The page's lines and boxes: each a box's top left corner and outer size, its outline as thick as its narrower side when filled. */
  boxes: { x: number; y: number; width: number; height: number; thickness: number }[];
  /**
   * The page's images (a logo): each its top left corner and its picture at the printer's dots; `drawing` for a
   * pictogram's drawing (backlog 6.13), filled at those dots.
   */
  images?: { x: number; y: number; bitmap: Bitmap; drawing?: true }[];
}

/**
 * An image's dots as raw bytes, a row at a time in whole bytes, the leftmost dot in the highest bit, a dark dot a 0 bit
 * and every other a 1 (the spare dots in a row's last byte too): as EPL2's GW and TSPL's BITMAP take them.
 */
export function darkAsZeros(bitmap: Bitmap): Uint8Array<ArrayBuffer> {
  const row = Math.ceil(bitmap.width / 8);
  const bits = new Uint8Array(row * bitmap.height).fill(0xff);
  for (let y = 0; y < bitmap.height; y++) {
    for (let x = 0; x < bitmap.width; x++) if (bitmap.dark[y * bitmap.width + x]) bits[y * row + (x >> 3)]! &= ~(0x80 >> (x & 7));
  }
  return bits;
}

export const HRI_TEXT_MM = 2.2;

/** The human readable text's height in dots at `dpi`. */
export function hriTextDots(dpi: number, mm = HRI_TEXT_MM): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

/** One line of text: its box's top left corner, width and height in dots; the text centred or left in the box. */
export interface TextLine {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
}

/**
 * Text lines around a symbol that spans [top, bottom] from `x` over `widthDots`, `gap` away (backlog 1.16): below it,
 * above it, or split with the key's line below and the others above; one element string a line unless `join`.
 * Left and right are refused: the printer's font sets the text's width, which the studio cannot know here.
 */
export function textLines(lines: string[], x: number, top: number, bottom: number, widthDots: number, gap: number,
  options: PrintSymbolOptions, join: boolean, language: string): TextLine[] {
  if (!(options.hri ?? true)) lines = [];
  if (!lines.length && !options.uriText) return [];
  if (options.hriKey) lines = lines.slice(0, 1);
  const position = options.hriPosition ?? "below";
  if (position === "left" || position === "right") {
    throw new PrinterUnsupportedError(`${language} places the text below or above the symbol: beside it, the printer's font would set its width.`);
  }
  const t = hriTextDots(options.dpi, options.hriHeightMm);
  const step = Math.round(t * 1.4);
  lines = lines.map((line) => hriText(line, options.hriFormat));
  const joined = (from: string[]) => (join && from.length ? [from.join(hriJoiner(options.hriFormat))] : from);
  const below = position === "below" ? joined(lines) : position === "split" ? [lines[0]!] : [];
  const above = position === "above" ? joined(lines) : position === "split" ? joined(lines.slice(1)) : [];
  const line = (text: string, y: number): TextLine => ({ x, y, width: widthDots, height: t, text });
  const placed = [
    ...above.map((text, index) => line(text, top - gap - t - (above.length - 1 - index) * step)),
    ...below.map((text, index) => line(text, bottom + gap + index * step)),
  ];
  if (!options.uriText) return placed;
  // The URI's lines (backlog 8.16): under the lowest line below, or over the highest above (or the symbol), a gap apart
  const u = hriTextDots(options.dpi, options.uriText.heightMm ?? URI_TEXT_MM);
  const uStep = Math.round(u * 1.4);
  const uri = options.uriText.lines;
  const foot = below.length ? bottom + gap + (below.length - 1) * step + t : bottom;
  const head = above.length ? top - gap - t - (above.length - 1) * step : top;
  const uriLine = (text: string, y: number): TextLine => ({ x, y, width: widthDots, height: u, text });
  return [
    ...placed,
    ...uri.map((text, index) => (options.uriText!.position === "below"
      ? uriLine(text, foot + gap + index * uStep)
      : uriLine(text, head - gap - u - (uri.length - 1 - index) * uStep))),
  ];
}

/** The room, in dots, that the URI's lines take beside a symbol (backlog 8.16): what a label's height adds for them. */
export function uriTextDots(options: Pick<PrintSymbolOptions, "uriText" | "dpi" | "dotsPerModule">): number {
  if (!options.uriText?.lines.length) return 0;
  const u = hriTextDots(options.dpi, options.uriText.heightMm ?? URI_TEXT_MM);
  return (options.uriText.lines.length - 1) * Math.round(u * 1.4) + u + 2 * options.dotsPerModule + Math.round(u * 0.5);
}

/** A fixed-pitch bitmap font of the printer: its number and its cell at multiplier 1, in dots. */
export interface BitmapFont {
  name: string;
  width: number;
  height: number;
}

/**
 * The font and whole multiplier whose cell height comes closest to `heightDots` without passing it by more than a
 * tenth (a bitmap font cannot be scaled finely); the smallest font at multiplier 1 when none is that small.
 */
/**
 * The font and multiplier for a line of `text` whose capitals are `capitalsDots` high, in a printer's fixed-pitch fonts
 * whose capitals are `capitals` of their cell: the cell that much larger, as `bitmapFontFor` picks it; when that runs
 * wider than `widthDots`, the tallest cell within a tenth of it that keeps the line within its width (multipliers 1 to
 * `most`), else the smallest. `pitch` is a character's width in a font at a multiplier.
 */
export function fittingFont(fonts: readonly BitmapFont[], text: string, capitalsDots: number, widthDots: number, capitals: number,
  pitch: (font: BitmapFont, multiplier: number) => number, most: number): { font: BitmapFont; multiplier: number } {
  const chars = [...text].length;
  const cell = Math.round(capitalsDots / capitals);
  const best = bitmapFontFor(fonts, cell);
  if (chars * pitch(best.font, best.multiplier) <= widthDots) return best;
  const fitting = fonts.flatMap((font) => Array.from({ length: most }, (_, i) => ({ font, multiplier: i + 1, height: font.height * (i + 1) })))
    .filter((c) => c.height <= cell * 1.1 && chars * pitch(c.font, c.multiplier) <= widthDots)
    .sort((a, b) => b.height - a.height);
  const { font, multiplier } = fitting[0] ?? { font: fonts[0]!, multiplier: 1 };
  return { font, multiplier };
}

export function bitmapFontFor(fonts: readonly BitmapFont[], heightDots: number): { font: BitmapFont; multiplier: number } {
  let best = { font: fonts[0]!, multiplier: 1 };
  let bestHeight = 0;
  for (const font of fonts) {
    for (let multiplier = 1; multiplier <= 10; multiplier++) {
      const h = font.height * multiplier;
      if (h <= heightDots * 1.1 && h > bestHeight) {
        best = { font, multiplier };
        bestHeight = h;
      }
    }
  }
  return best;
}
