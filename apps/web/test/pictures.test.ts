import { describe, expect, it } from "vitest";
import { keptSize, nextAdded, pictureKey, pictureNames, PICTURE_SIDE } from "../src/pictures.ts";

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

// The pictures of the item added by hand (8.12 b): each under [the reading's id, its number], never a number reused.

describe("pictureKey and nextAdded", () => {
  it("keeps the picture read in under the reading's id, a picture added under [id, number]", () => {
    expect(pictureKey(7)).toBe(7);
    expect(pictureKey(7, 2)).toEqual([7, 2]);
  });

  it("numbers a picture added one past the highest, so a number deleted is not used again", () => {
    expect(nextAdded(undefined)).toBe(1);
    expect(nextAdded([])).toBe(1);
    expect(nextAdded([2, 3])).toBe(4);
    expect(nextAdded([5, 1])).toBe(6);
  });
});

describe("pictureNames", () => {
  it("names a reading's pictures in the ZIP by its row in readings.csv and its key, the picture read in first", () => {
    expect(pictureNames(3, "09506000134352", { picture: true, added: [2, 5] })).toEqual([
      { name: "pictures/3-09506000134352-read.jpg" },
      { added: 2, name: "pictures/3-09506000134352-2.jpg" },
      { added: 5, name: "pictures/3-09506000134352-5.jpg" },
    ]);
  });

  it("gives a key a file system takes, a reading without one a word, and nothing to a reading without pictures", () => {
    expect(pictureNames(1, "ABC/12 3", { added: [1] })).toEqual([{ added: 1, name: "pictures/1-ABC-12-3-1.jpg" }]);
    expect(pictureNames(7, null, { picture: true })).toEqual([{ name: "pictures/7-reading-read.jpg" }]);
    expect(pictureNames(2, "x", {})).toEqual([]);
  });
});
