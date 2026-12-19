/// <reference lib="webworker" />
import type { DecodedSymbol } from "@gs1-label-studio/core";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { readFrame, type Box, type Detect, type Pixels } from "./frames.ts";

// The Check Studio's decoder (backlog 7.1 g): frames of the camera and pictures read by ZXing off the page, so the
// camera's picture stays smooth. Each symbol is returned with its bytes and symbology identifier as decoded, before
// any text mode (reading.ts; docs/conformance.md, 3.1). The WebAssembly comes from this application, not a CDN.
// A camera frame is read as frames.ts says (backlog 8.9): with the browser's BarcodeDetector, where the worker has one,
// to find the codes ZXing missed.

export interface DecodeMessage {
  id: number;
  image: ImageData;
  /** A picture is read harder (slower, finds more); a camera frame is read as frames.ts says. */
  harder: boolean;
  /** A camera frame (backlog 8.9). */
  frame?: boolean;
}

export type DecodeReply = { id: number; symbols: DecodedSymbol[]; ms?: number; cutOuts?: number } | { id: number; error: string };

/** The kinds of code a GS1 symbol can be, as BarcodeDetector names them; GS1 DataBar has no name there. */
const DETECTED = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "itf", "data_matrix", "qr_code"];

interface Detector {
  detect(image: ImageData): Promise<{ boundingBox: { x: number; y: number; width: number; height: number } }[]>;
}
interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

/** The browser's BarcodeDetector for the formats above, or null where there is none (Chrome on Android has one). */
const detector: Promise<Detector | null> = (async () => {
  const Class = (self as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!Class) return null;
  try {
    const formats = (await Class.getSupportedFormats()).filter((f) => DETECTED.includes(f));
    return formats.length ? new Class({ formats }) : null;
  } catch {
    return null;
  }
})();

const imageData = (p: Pixels): ImageData => (p instanceof ImageData ? p : new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height));

async function decode(image: Pixels, harder: boolean): Promise<DecodedSymbol[]> {
  // Up to 16 symbols: a logistic label or a medicine's pack in one frame (the project's section 3.2)
  const results = await readBarcodes(imageData(image), { formats: [], textMode: "Plain", tryHarder: harder, maxNumberOfSymbols: 16 });
  return results
    .filter((r) => r.isValid)
    .map((r) => ({
      format: r.format,
      symbologyIdentifier: r.symbologyIdentifier,
      bytes: r.bytes,
      hasECI: r.hasECI,
      ecLevel: r.ecLevel,
      version: r.version,
      isMirrored: r.isMirrored,
      isInverted: r.isInverted,
      position: r.position,
    }));
}

const ready = prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
  fireImmediately: true,
});

self.onmessage = async (event: MessageEvent<DecodeMessage>) => {
  const { id, image, harder, frame } = event.data;
  try {
    await ready;
    const started = performance.now();
    if (frame) {
      const found = await detector;
      const detect: Detect | null = found ? async (p): Promise<Box[]> => (await found.detect(imageData(p))).map((d) => d.boundingBox) : null;
      const { symbols, cutOuts } = await readFrame(image, decode, detect);
      (self as unknown as Worker).postMessage({ id, symbols, cutOuts, ms: performance.now() - started } satisfies DecodeReply);
      return;
    }
    const symbols = await decode(image, harder);
    (self as unknown as Worker).postMessage({ id, symbols, ms: performance.now() - started } satisfies DecodeReply);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, error: String(error) } satisfies DecodeReply);
  }
};
