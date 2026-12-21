import { MM_PER_INCH } from "./dots.ts";
import { InputError } from "./syntax.ts";
import type { Bitmap } from "./raster.ts";
import type { PrintFile, PrintPage } from "./printers.ts";
import { dplPage } from "./dpl.ts";
import { eplPage } from "./epl.ts";
import { tsplPage } from "./tspl.ts";
import { cpclPage } from "./cpcl.ts";
import { pplaPage, pplbPage } from "./argox.ts";
import { zplPage } from "./zpl.ts";
import type { PrinterLanguage } from "./printFile.ts";

// A finished label's PDF or image turned into the printer's file (backlog 8.25, review item 7; mock-up A of two: a
// block in the printer's section; B, a dialog): the picture, as another program made it, laid on the printer's dots at
// its resolution — each dot dark when the part of the picture it covers is dark enough — and written as the language's
// graphic (^GFA, TSPL's BITMAP, EPL2's GW, DPL's and PPLA's image, PPLB's). The barcodes are read in the picture and
// again in the dots (the page does it, with ZXing): the print is refused when one no longer reads the same, as a
// symbol whose modules fall between dots may not.

/** A picture in grey levels, 0 black to 255 white, a row at a time. */
export interface GreyImage {
  width: number;
  height: number;
  grey: Uint8Array | Uint8ClampedArray;
}

/** The most dots a side: a 12-inch label at 600 dpi. */
const MAX_DOTS = 7200;
/** Grey levels below this are dark, as a printer prints them. */
export const FINISHED_THRESHOLD = 128;

/** The label's dots for a picture of `widthMm` by `heightMm` at `dpi`. */
export function labelDots(widthMm: number, heightMm: number, dpi: number): [number, number] {
  return [Math.max(1, Math.round((widthMm / MM_PER_INCH) * dpi)), Math.max(1, Math.round((heightMm / MM_PER_INCH) * dpi))];
}

/**
 * The picture laid on the printer's dots: the picture stretched over `width` by `height` dots, each dot the average grey
 * of the part of the picture it covers, dark below `threshold`.
 */
export function finishedBitmap(image: GreyImage, width: number, height: number, threshold = FINISHED_THRESHOLD): Bitmap {
  if (image.width < 1 || image.height < 1 || image.grey.length !== image.width * image.height) throw new InputError("The image has no pixels.");
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_DOTS || height > MAX_DOTS) {
    throw new InputError(`The label must be from 1 to ${MAX_DOTS} dots a side at the printer's resolution.`);
  }
  const dark = new Uint8Array(width * height);
  const [sx, sy] = [image.width / width, image.height / height];
  // Each dot covers [x·sx, (x+1)·sx) × [y·sy, (y+1)·sy) of the picture: its pixels weighted by how much of each it covers
  for (let y = 0; y < height; y++) {
    const [top, bottom] = [y * sy, (y + 1) * sy];
    for (let x = 0; x < width; x++) {
      const [left, right] = [x * sx, (x + 1) * sx];
      let sum = 0;
      let area = 0;
      for (let py = Math.floor(top); py < Math.min(image.height, Math.ceil(bottom)); py++) {
        const h = Math.min(bottom, py + 1) - Math.max(top, py);
        for (let px = Math.floor(left); px < Math.min(image.width, Math.ceil(right)); px++) {
          const w = Math.min(right, px + 1) - Math.max(left, px);
          sum += image.grey[py * image.width + px]! * w * h;
          area += w * h;
        }
      }
      if (sum / area < threshold) dark[y * width + x] = 1;
    }
  }
  return { width, height, dark };
}

/** The dots as the printer's file in its language: one graphic covering the label. */
export function finishedPrintFile(bitmap: Bitmap, dpi: number, language: PrinterLanguage): PrintFile {
  const page: PrintPage = { widthDots: bitmap.width, heightDots: bitmap.height, dpi, symbols: [], texts: [], boxes: [], images: [{ x: 0, y: 0, bitmap }] };
  if (language === "tspl") return tsplPage(page);
  if (language === "epl2") return eplPage(page);
  if (language === "dpl") return dplPage(page);
  if (language === "ppla") return pplaPage(page);
  if (language === "pplb") return pplbPage(page);
  if (language === "cpcl") return cpclPage(page);
  return zplPage(page);
}

/**
 * Why the dots cannot be printed, or null: a barcode read in the picture ("]<identifier> <data>", as `scanSvg` gives
 * them) not read the same in the dots, or none read at all in the picture.
 */
export function finishedProblem(picture: readonly string[], dots: readonly string[]): string | null {
  if (!picture.length) return "No barcode was read in the picture: nothing to check it against, so it is not offered for printing.";
  const lost = picture.filter((read) => !dots.includes(read));
  if (lost.length === 1) return `At the printer's resolution this barcode no longer reads the same: ${lost[0]}. Use a larger picture, another resolution, or print the label from the studio.`;
  if (lost.length) return `At the printer's resolution ${lost.length} barcodes no longer read the same: ${lost.join("; ")}. Use a larger picture, another resolution, or print the label from the studio.`;
  return null;
}
