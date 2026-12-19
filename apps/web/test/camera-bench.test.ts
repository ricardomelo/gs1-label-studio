import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readFrame, type Box, type Decode, type Pixels } from "../src/frames.ts";
import { CASES, hardFrame, scaled, SYMBOLS, zxing } from "./hard-frames.ts";

// The camera's bench (backlog 8.9), run by hand: CAMERA_BENCH=1 npx vitest run test/camera-bench.test.ts in apps/web.
// Five GS1 symbols in twelve kinds of hard 1920 × 1080 frame (hard-frames.ts), each read the way the camera read
// before 8.9 (the frame scaled to 1280 px, read fast), at the camera's own size read harder, and as frames.ts reads
// it with a detector giving each code's box (BarcodeDetector's part on Android). The table goes to the file named by
// CAMERA_BENCH_OUT, or to the console. Measured on 19 December 2026: 22, 37 and 43 frames of 60.

type Way = { name: string; read: (frame: Pixels, box: Box) => Promise<boolean> };

const any = (decode: Decode) => async (image: Pixels, harder: boolean) => (await decode(image, harder)).length > 0;

const WAYS: Way[] = [
  { name: "before 8.9 (1280 px, fast)", read: (frame) => any(zxing)(scaled(frame, 1280), false) },
  { name: "1920 px, harder", read: (frame) => any(zxing)(frame, true) },
  { name: "8.9 with a detector", read: async (frame, box) => (await readFrame(frame, zxing, async () => [box])).symbols.length > 0 },
];

describe.skipIf(!process.env.CAMERA_BENCH)("the camera's bench", () => {
  it("reads more hard frames than before 8.9, the detector's cut-outs most", async () => {
    const marks: Record<string, string[]> = {};
    const times: Record<string, number[]> = {};
    for (const [name, px, hardness] of CASES) {
      for (const [symbology, data] of SYMBOLS) {
        const { frame, box } = hardFrame(symbology, data, px, hardness);
        for (const way of WAYS) {
          const started = performance.now();
          const ok = await way.read(frame, box);
          (times[way.name] ??= []).push(performance.now() - started);
          (marks[way.name] ??= []).push(ok ? "●" : "·");
        }
      }
    }
    const total = (way: Way) => marks[way.name]!.filter((m) => m === "●").length;
    const lines = [
      `symbols per case: ${SYMBOLS.map((s) => s[0]).join(", ")}`,
      ["way".padEnd(28), ...CASES.map((c) => c[0].slice(0, 12).padEnd(13)), "read   median ms"].join(""),
      ...WAYS.map((way) => {
        const t = [...times[way.name]!].sort((a, b) => a - b);
        const cells = CASES.map((_, i) => marks[way.name]!.slice(i * SYMBOLS.length, (i + 1) * SYMBOLS.length).join("").padEnd(13));
        return [way.name.padEnd(28), ...cells, `${total(way)}/${CASES.length * SYMBOLS.length}`.padEnd(7), t[Math.floor(t.length / 2)]!.toFixed(0)].join("");
      }),
    ];
    if (process.env.CAMERA_BENCH_OUT) writeFileSync(process.env.CAMERA_BENCH_OUT, lines.join("\n") + "\n");
    else console.log(lines.join("\n"));
    const [before, native, detected] = WAYS.map(total) as [number, number, number];
    expect(native).toBeGreaterThan(before);
    expect(detected).toBeGreaterThan(native);
    expect(detected).toBeGreaterThanOrEqual(40);
  }, 600_000);
});
