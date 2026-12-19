import { describe, expect, it } from "vitest";
import { keptSize, PICTURE_SIDE } from "../src/pictures.ts";

// The pictures of the codes checked (backlog 8.12 a): kept reduced, their longest side 1024 pixels, the shape kept.

describe("keptSize", () => {
  it("reduces a camera's frame to 1024 pixels on its longest side, keeping its shape", () => {
    expect(PICTURE_SIDE).toBe(1024);
    expect(keptSize(1920, 1080)).toEqual({ width: 1024, height: 576 });
    expect(keptSize(3000, 4000)).toEqual({ width: 768, height: 1024 });
  });

  it("keeps a small picture as it is, and never makes a side of zero", () => {
    expect(keptSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(keptSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(keptSize(100_000, 10)).toEqual({ width: 1024, height: 1 });
  });
});
