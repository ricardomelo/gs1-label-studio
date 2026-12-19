import type { DecodedSymbol } from "@gs1-label-studio/core";
import { describe, expect, it } from "vitest";
import { boundsOf, CROP_MAX_SIDE, cropRect, cropScale, CROPS_PER_FRAME, cutOut, FRAME_MAX_SIDE, FRAME_SLOW_SIDE, frameSide, inFrame, missedBoxes, readFrame, SLOW_FRAME_MS, type Box, type Pixels } from "../src/frames.ts";
import { hardFrame, scaled, zxing } from "./hard-frames.ts";

// How a camera frame is read (backlog 8.9; frames.ts). The rate on the whole bench of hard frames is
// camera-bench.test.ts, run by hand (CAMERA_BENCH=1); here two of its frames, and what needs no decoder.

const corners = (x: number, y: number, w: number, h: number): DecodedSymbol["position"] => ({
  topLeft: { x, y },
  topRight: { x: x + w, y },
  bottomRight: { x: x + w, y: y + h },
  bottomLeft: { x, y: y + h },
});
const symbol = (text: string, position?: DecodedSymbol["position"]): DecodedSymbol => ({ format: "DataMatrix", symbologyIdentifier: "]d2", bytes: new TextEncoder().encode(text), position });
const text = (s: DecodedSymbol) => new TextDecoder().decode(s.bytes);

describe("a camera frame's side", () => {
  it("is the camera's 1920 px, 1280 px after a frame read slower than 400 ms, and 1920 again once frames are quick", () => {
    expect(frameSide(null)).toBe(FRAME_MAX_SIDE);
    expect(FRAME_MAX_SIDE).toBe(1920);
    expect(frameSide(SLOW_FRAME_MS - 1)).toBe(1920);
    expect(frameSide(SLOW_FRAME_MS + 1)).toBe(FRAME_SLOW_SIDE);
    expect(frameSide(200, FRAME_SLOW_SIDE)).toBe(1280);
    expect(frameSide(SLOW_FRAME_MS / 4 - 1, FRAME_SLOW_SIDE)).toBe(1920);
  });
});

describe("the codes ZXing missed", () => {
  it("are the boxes found whose centre lies outside every symbol read", () => {
    const read = [boundsOf(symbol("a", corners(100, 100, 200, 100)))!];
    expect(read[0]).toEqual({ x: 100, y: 100, width: 200, height: 100 });
    const found: Box[] = [
      { x: 90, y: 95, width: 220, height: 110 },
      { x: 600, y: 100, width: 80, height: 80 },
    ];
    expect(missedBoxes(found, read)).toEqual([found[1]]);
    expect(missedBoxes(found, [])).toEqual(found);
    expect(boundsOf(symbol("no corners"))).toBeNull();
  });
});

describe("a cut-out", () => {
  it("adds a quarter of the code's size around it, inside the frame", () => {
    expect(cropRect({ x: 100, y: 100, width: 200, height: 100 }, 1920, 1080)).toEqual({ x: 46, y: 71, width: 308, height: 158 });
    expect(cropRect({ x: 1800, y: 1000, width: 200, height: 100 }, 1920, 1080)).toEqual({ x: 1746, y: 971, width: 174, height: 109 });
  });

  it("is enlarged twice, less when that would pass its longest side, never shrunk", () => {
    expect(cropScale({ x: 0, y: 0, width: 300, height: 100 })).toBe(2);
    expect(cropScale({ x: 0, y: 0, width: 1000, height: 100 })).toBe(CROP_MAX_SIDE / 1000);
    expect(cropScale({ x: 0, y: 0, width: 1900, height: 100 })).toBe(1);
  });

  it("keeps the frame's pixels, enlarged, and its symbols' corners go back to the frame", () => {
    const image: Pixels = { data: new Uint8ClampedArray(4 * 4 * 4), width: 4, height: 4 };
    for (let i = 0; i < 16; i++) image.data.set([i * 10, i * 10, i * 10, 255], i * 4);
    const out = cutOut(image, { x: 1, y: 1, width: 2, height: 2 }, 2);
    expect([out.width, out.height]).toEqual([4, 4]);
    // pixel centres aligned: the cut-out's first pixel lies a quarter of a pixel before the frame's (1,1) = 50, so a
    // little of (0,0) = 0, (1,0) = 10 and (0,1) = 40 is in it (37.5); the others blend likewise (62.5, 112.5), and
    // Uint8ClampedArray rounds halves to even
    expect(out.data[0]).toBe(38);
    expect(out.data[(1 * 4 + 1) * 4]).toBe(62);
    expect(out.data[(3 * 4 + 3) * 4]).toBe(112);
    expect(out.data[3]).toBe(255);
    const placed = inFrame(symbol("x", corners(20, 40, 100, 50)), { x: 300, y: 200, width: 100, height: 60 }, 2);
    expect(boundsOf(placed)).toEqual({ x: 310, y: 220, width: 50, height: 25 });
  });
});

describe("a frame read", () => {
  it("reads the whole frame harder, then each code missed, cut out and enlarged, a symbol read twice kept once", async () => {
    const calls: [number, boolean][] = [];
    const decode = async (image: Pixels, harder: boolean) => {
      calls.push([image.width, harder]);
      if (image.width === 1920) return [symbol("whole", corners(100, 100, 200, 100))];
      return image.width === 168 ? [symbol("missed", corners(10, 10, 50, 50))] : [symbol("whole", corners(0, 0, 10, 10))];
    };
    const frame: Pixels = { data: new Uint8ClampedArray(1920 * 1080 * 4), width: 1920, height: 1080 };
    const found: Box[] = [
      { x: 110, y: 110, width: 100, height: 50 },
      { x: 1000, y: 500, width: 50, height: 50 },
      { x: 1400, y: 500, width: 100, height: 100 },
    ];
    const read = await readFrame(frame, decode, async () => found);
    expect(read.symbols.map(text)).toEqual(["whole", "missed"]);
    expect(read.cutOuts).toBe(2);
    expect(calls).toEqual([[1920, true], [168, true], [316, true]]);
    expect(boundsOf(read.symbols[1]!)).toEqual({ x: 988, y: 488, width: 25, height: 25 });
  });

  it("without a detector, or when it fails, is the whole frame alone; at most four cut-outs", async () => {
    const frame: Pixels = { data: new Uint8ClampedArray(100 * 100 * 4), width: 100, height: 100 };
    const none = async () => [] as DecodedSymbol[];
    expect(await readFrame(frame, none, null)).toEqual({ symbols: [], cutOuts: 0 });
    expect(await readFrame(frame, none, async () => Promise.reject(new Error("no")))).toEqual({ symbols: [], cutOuts: 0 });
    const many = Array.from({ length: 6 }, (_, i): Box => ({ x: i * 15, y: 10, width: 10, height: 10 }));
    expect((await readFrame(frame, none, async () => many)).cutOuts).toBe(CROPS_PER_FRAME);
  });

  it("a small GS1 DataMatrix, missed in a frame scaled to 1280 px read fast as before, is read at 1920 px harder", async () => {
    const { frame } = hardFrame("gs1-datamatrix", "(01)09506000134352(17)271231(10)ABC123(21)XYZ987654", 1.6, {});
    expect(await zxing(scaled(frame, 1280), false)).toEqual([]);
    const read = await readFrame(frame, zxing);
    expect(read.symbols.map((s) => s.symbologyIdentifier)).toEqual(["]d2"]);
    expect(text(read.symbols[0]!)).toBe("0109506000134352172712311" + "0ABC123\u001d21XYZ987654");
  }, 30000);

  it("a blurred GS1 DataMatrix that the whole frame does not give is read in the cut-out around the box a detector found", async () => {
    const { frame, box } = hardFrame("gs1-datamatrix", "(01)09506000134352(17)271231(10)ABC123(21)XYZ987654", 5, { blur: 2 });
    expect(await zxing(frame, true)).toEqual([]);
    const read = await readFrame(frame, zxing, async () => [box]);
    expect(read.cutOuts).toBe(1);
    expect(read.symbols.map((s) => s.symbologyIdentifier)).toEqual(["]d2"]);
    expect(text(read.symbols[0]!)).toBe("0109506000134352172712311" + "0ABC123\u001d21XYZ987654");
    // its corners in the frame's pixels, inside the box found
    const at = boundsOf(read.symbols[0]!)!;
    expect(at.x).toBeGreaterThanOrEqual(box.x - 2);
    expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width + 2);
  }, 30000);
});
