import type { DecodedSymbol } from "@gs1-label-studio/core";

// How a camera frame is read (backlog 8.9): measured on a bench of 60 hard frames (small, blurred, low contrast, a
// shadow with noise, tilted, curved, rotated, off-centre; apps/web/test/camera-bench.test.ts). A frame scaled to
// 1280 px and read fast found 22; the frame at its own 1920 px read harder found 38; then each code that the browser's
// BarcodeDetector finds and ZXing missed, cut out with a margin, enlarged twice and read harder: 43. ZXing still reads
// every symbol handed on, for its bytes and symbology identifier, which BarcodeDetector does not give. Here only what
// needs no browser, so that unit tests and the bench reach it; the worker (decode.worker.ts) runs it.

/** Pixels as ImageData holds them (RGBA, row by row). */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A rectangle in a frame's pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Reads the symbols in pixels; harder is slower and finds more. */
export type Decode = (image: Pixels, harder: boolean) => Promise<DecodedSymbol[]>;
/** Finds where codes are in a frame (the browser's BarcodeDetector), without what they hold. */
export type Detect = (image: Pixels) => Promise<Box[]>;

/** The longest side a frame is read at: a 1080p camera's own, so that a small code keeps its modules. */
export const FRAME_MAX_SIDE = 1920;
/** The side a slow device falls back to, as before 8.9. */
export const FRAME_SLOW_SIDE = 1280;
/** A frame read slower than this is read at the smaller side next time (a frame is asked for every 200 ms). */
export const SLOW_FRAME_MS = 400;

/** The side the next frame is read at, from the time the last one took (null: none read yet). */
export function frameSide(lastMs: number | null, current = FRAME_MAX_SIDE): number {
  if (lastMs === null) return current;
  if (lastMs > SLOW_FRAME_MS) return FRAME_SLOW_SIDE;
  // back up only when well inside the time a full frame would need
  if (current < FRAME_MAX_SIDE && lastMs < SLOW_FRAME_MS / 4) return FRAME_MAX_SIDE;
  return current;
}

/** The rectangle around a symbol's four corners as ZXing gives them. */
export function boundsOf(symbol: DecodedSymbol): Box | null {
  const p = symbol.position;
  if (!p) return null;
  const xs = [p.topLeft.x, p.topRight.x, p.bottomRight.x, p.bottomLeft.x];
  const ys = [p.topLeft.y, p.topRight.y, p.bottomRight.y, p.bottomLeft.y];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

const inside = (px: number, py: number, b: Box, slack: number) =>
  px >= b.x - slack && px <= b.x + b.width + slack && py >= b.y - slack && py <= b.y + b.height + slack;

/** The codes found that no symbol read covers: the centre of each lies outside every symbol read (with some slack). */
export function missedBoxes(found: readonly Box[], read: readonly Box[]): Box[] {
  return found.filter((f) => {
    const cx = f.x + f.width / 2;
    const cy = f.y + f.height / 2;
    return !read.some((r) => inside(cx, cy, r, Math.max(8, Math.min(r.width, r.height) * 0.1)));
  });
}

/** How much of a code's size is added around it on each side: its quiet zone and what the detector cut short. */
export const CROP_MARGIN = 0.25;
/** How much a cut-out code is enlarged, so that each module spans more pixels. */
export const CROP_SCALE = 2;
/** The longest side of an enlarged cut-out: a code filling the frame gains nothing from it. */
export const CROP_MAX_SIDE = 1600;
/** The most cut-outs read in one frame. */
export const CROPS_PER_FRAME = 4;

/** The rectangle cut out around a code found: its box with a margin, in whole pixels, inside the frame. */
export function cropRect(box: Box, width: number, height: number, margin = CROP_MARGIN): Box {
  const mx = box.width * margin + 4;
  const my = box.height * margin + 4;
  const x0 = Math.max(0, Math.floor(box.x - mx));
  const y0 = Math.max(0, Math.floor(box.y - my));
  const x1 = Math.min(width, Math.ceil(box.x + box.width + mx));
  const y1 = Math.min(height, Math.ceil(box.y + box.height + my));
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

/** The scale a cut-out is enlarged by: twice, less when that would pass CROP_MAX_SIDE, never below its own size. */
export const cropScale = (rect: Box, scale = CROP_SCALE, max = CROP_MAX_SIDE): number =>
  Math.max(1, Math.min(scale, max / Math.max(1, rect.width, rect.height)));

/** A rectangle of the pixels, enlarged by the scale with bilinear interpolation (smooth edges, which ZXing prefers). */
export function cutOut(image: Pixels, rect: Box, scale: number): Pixels {
  const width = Math.max(1, Math.round(rect.width * scale));
  const height = Math.max(1, Math.round(rect.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const src = image.data;
  const w = image.width;
  const maxX = image.width - 1;
  const maxY = image.height - 1;
  for (let y = 0; y < height; y++) {
    const sy = Math.min(maxY, Math.max(0, rect.y + (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(maxY, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.min(maxX, Math.max(0, rect.x + (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(maxX, x0 + 1);
      const fx = sx - x0;
      const a = (y0 * w + x0) * 4;
      const b = (y0 * w + x1) * 4;
      const c = (y1 * w + x0) * 4;
      const d = (y1 * w + x1) * 4;
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        data[o + k] = (src[a + k]! * (1 - fx) + src[b + k]! * fx) * (1 - fy) + (src[c + k]! * (1 - fx) + src[d + k]! * fx) * fy;
      }
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}

/** A symbol read in a cut-out, its corners put back in the frame's pixels. */
export function inFrame(symbol: DecodedSymbol, rect: Box, scale: number): DecodedSymbol {
  const p = symbol.position;
  if (!p) return symbol;
  const back = ({ x, y }: { x: number; y: number }) => ({ x: rect.x + x / scale, y: rect.y + y / scale });
  return { ...symbol, position: { topLeft: back(p.topLeft), topRight: back(p.topRight), bottomRight: back(p.bottomRight), bottomLeft: back(p.bottomLeft) } };
}

const sameSymbol = (a: DecodedSymbol, b: DecodedSymbol) =>
  a.symbologyIdentifier === b.symbologyIdentifier && a.bytes.length === b.bytes.length && a.bytes.every((v, i) => v === b.bytes[i]);

/** What a frame gave: its symbols, and how many cut-outs were read for it. */
export interface FrameRead {
  symbols: DecodedSymbol[];
  cutOuts: number;
}

/**
 * Reads a camera frame: the whole frame harder; then, where a detector is offered, each code it finds that no symbol
 * read covers, cut out, enlarged and read harder. A symbol read twice is kept once.
 */
export async function readFrame(image: Pixels, decode: Decode, detect?: Detect | null): Promise<FrameRead> {
  const symbols = await decode(image, true);
  if (!detect) return { symbols, cutOuts: 0 };
  let found: Box[];
  try {
    found = await detect(image);
  } catch {
    return { symbols, cutOuts: 0 };
  }
  const read = symbols.map(boundsOf).filter((b): b is Box => b !== null);
  const missed = missedBoxes(found, read).slice(0, CROPS_PER_FRAME);
  let cutOuts = 0;
  for (const box of missed) {
    const rect = cropRect(box, image.width, image.height);
    if (rect.width < 8 || rect.height < 8) continue;
    const scale = cropScale(rect);
    cutOuts++;
    for (const symbol of await decode(cutOut(image, rect, scale), true)) {
      const placed = inFrame(symbol, rect, scale);
      if (!symbols.some((s) => sameSymbol(s, placed))) symbols.push(placed);
    }
  }
  return { symbols, cutOuts };
}
