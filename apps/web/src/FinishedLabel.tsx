import { useEffect, useRef, useState } from "react";
import {
  finishedBitmap,
  finishedPrintFile,
  finishedProblem,
  labelDots,
  PRINTER_LANGUAGES,
  printFileBytes,
  printWidthProblem,
  type Bitmap,
  type GreyImage,
  type PrinterLanguage,
  type PrinterProfile,
} from "@gs1-label-studio/core";
import { formatNumber, t, tm } from "./i18n.ts";
import { download } from "./download.ts";
import { scanPixels } from "./scan.ts";
import { sendKept } from "./DirectPrint.tsx";
import { DirectPrintError } from "./directPrint.ts";
import type { PrintEntry } from "./printLog.ts";

// A finished label's PDF or image turned into the printer's file (backlog 8.25, review item 7; mock-up A of two: a block
// in the printer's section; B, a dialog). The picture is laid on the printer's dots at the profile's resolution; its
// barcodes are read by ZXing in the picture and again in the dots, and the file is offered only when they read the same.
// A PDF's first page is drawn by pdf.js, loaded only when a PDF is chosen; nothing leaves the browser.

/** The picture drawn for reading and laying on dots: 600 pixels an inch, as a verifier sees a label. */
const PDF_DPI = 600;
const MM_PER_INCH = 25.4;

interface Loaded {
  name: string;
  image: GreyImage;
  /** The picture's own size when the file says it (a PDF's page, a PNG's or JPEG's resolution), mm. */
  sizeMm: [number, number] | null;
  pages?: number;
  /** What ZXing reads in the picture. */
  reads: string[];
}

interface Props {
  profile: PrinterProfile;
  language: PrinterLanguage;
  onLogged: (entry: Pick<PrintEntry, "how" | "what" | "labels" | "bytes" | "data" | "last"> & Partial<Pick<PrintEntry, "file" | "printer">>) => void;
}

/** The pixels' grey levels, 0 black to 255 white, transparent as white. */
function greyOf(data: ImageData): GreyImage {
  const grey = new Uint8Array(data.width * data.height);
  for (let i = 0; i < grey.length; i++) {
    const [r, g, b, a] = [data.data[i * 4]!, data.data[i * 4 + 1]!, data.data[i * 4 + 2]!, data.data[i * 4 + 3]! / 255];
    grey[i] = Math.round((0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a));
  }
  return { width: data.width, height: data.height, grey };
}

/** Grey levels as pixels for ZXing, with `margin` white pixels around (a printed label's paper). */
function pixelsOf(width: number, height: number, dark: (x: number, y: number) => number, margin = 0): ImageData {
  const [w, h] = [width + 2 * margin, height + 2 * margin];
  const data = new ImageData(w, h);
  data.data.fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = dark(x, y);
      const at = ((y + margin) * w + x + margin) * 4;
      data.data[at] = data.data[at + 1] = data.data[at + 2] = level;
    }
  }
  return data;
}

/** A PNG's or JPEG's resolution, when it records one: dots an inch across and down. */
function recordedDpi(bytes: Uint8Array): [number, number] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    for (let at = 8; at + 8 <= bytes.length;) {
      const length = view.getUint32(at);
      const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      if (type === "pHYs" && length >= 9 && bytes[at + 16] === 1) return [view.getUint32(at + 8) * 0.0254, view.getUint32(at + 12) * 0.0254];
      if (type === "IDAT") return null;
      at += 12 + length;
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && String.fromCharCode(...bytes.subarray(6, 10)) === "JFIF") {
    const unit = bytes[13];
    const [x, y] = [view.getUint16(14), view.getUint16(16)];
    if (unit === 1 && x > 1) return [x, y];
    if (unit === 2 && x > 1) return [x * 2.54, y * 2.54];
  }
  return null;
}

async function loadImage(file: File): Promise<Omit<Loaded, "reads">> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x25 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-") {
    const pdfjs = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const document = await pdfjs.getDocument({ data: bytes }).promise;
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: PDF_DPI / 72 });
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const size = page.getViewport({ scale: 1 });
    return {
      name: file.name, pages: document.numPages, image: greyOf(context.getImageData(0, 0, canvas.width, canvas.height)),
      sizeMm: [(size.width / 72) * MM_PER_INCH, (size.height / 72) * MM_PER_INCH],
    };
  }
  const bitmap = await createImageBitmap(new Blob([bytes], { type: file.type || "application/octet-stream" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const dpi = recordedDpi(bytes);
  return {
    name: file.name, image: greyOf(context.getImageData(0, 0, canvas.width, canvas.height)),
    sizeMm: dpi ? [(bitmap.width / dpi[0]) * MM_PER_INCH, (bitmap.height / dpi[1]) * MM_PER_INCH] : null,
  };
}

export function FinishedLabel({ profile, language, onLogged }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [widthText, setWidthText] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dots, setDots] = useState<{ bitmap: Bitmap; reads: string[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);

  const widthMm = Number(widthText.replace(",", "."));
  const heightMm = loaded && widthMm > 0 ? (widthMm * loaded.image.height) / loaded.image.width : 0;
  const size = loaded && widthMm > 0 ? labelDots(widthMm, heightMm, profile.dpi) : null;
  const sizeProblem = !loaded ? null : !(widthMm > 0) ? t("Give the label's width in millimetres.") : null;

  // The picture laid on the printer's dots and read again, whenever the file, the width or the resolution change
  useEffect(() => {
    setDots(null);
    if (!loaded || !size) return;
    let live = true;
    try {
      const bitmap = finishedBitmap(loaded.image, size[0], size[1]);
      void scanPixels(pixelsOf(bitmap.width, bitmap.height, (x, y) => (bitmap.dark[y * bitmap.width + x] ? 0 : 255), 20)).then(
        (reads) => live && setDots({ bitmap, reads }),
        () => live && setDots({ bitmap, reads: [] }),
      );
    } catch (error) {
      setStatus({ ok: false, text: tm((error as Error).message) });
    }
    return () => {
      live = false;
    };
  }, [loaded, size?.[0], size?.[1]]);

  // The dots drawn small, as they print
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || !dots) return;
    const { bitmap } = dots;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")!.putImageData(pixelsOf(bitmap.width, bitmap.height, (x, y) => (bitmap.dark[y * bitmap.width + x] ? 0 : 255)), 0, 0);
  }, [dots]);

  async function choose(file: File) {
    setStatus(null);
    setLoaded(null);
    setBusy(true);
    try {
      const picture = await loadImage(file);
      const reads = await scanPixels(pixelsOf(picture.image.width, picture.image.height, (x, y) => picture.image.grey[y * picture.image.width + x]!, 20));
      setLoaded({ ...picture, reads });
      setWidthText(picture.sizeMm ? formatNumber(Math.round(picture.sizeMm[0] * 10) / 10, 1).replace(/[.,]0$/, "") : String(Math.min(100, profile.widthMm)));
    } catch {
      setStatus({ ok: false, text: t("{file} could not be read as a PDF or an image.", { file: file.name }) });
    } finally {
      setBusy(false);
    }
  }

  const problem = sizeProblem
    ?? (dots && loaded ? (finishedProblem(loaded.reads, dots.reads) ? tm(finishedProblem(loaded.reads, dots.reads)!) : null) : null)
    ?? (dots ? (printWidthProblem(dots.bitmap.width, profile) ? tm(printWidthProblem(dots.bitmap.width, profile)!) : null) : null);
  const ready = Boolean(loaded && dots && !problem);
  const lang = PRINTER_LANGUAGES[language];
  const fileName = loaded ? `${loaded.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_") || "label"}-${profile.dpi}dpi.${lang.extension}` : "";

  function file(): Uint8Array<ArrayBuffer> | null {
    if (!dots) return null;
    try {
      return printFileBytes(finishedPrintFile(dots.bitmap, profile.dpi, language));
    } catch (error) {
      setStatus({ ok: false, text: tm((error as Error).message) });
      return null;
    }
  }
  const entry = (bytes: Uint8Array) => ({ what: "finished" as const, labels: 1, bytes: bytes.length, data: loaded!.reads[0] ?? "", last: loaded!.reads.length > 1 ? loaded!.reads.at(-1)! : "" });

  return (
    <div className="finished-label">
      <b>{t("A finished label (PDF or image)")}</b>
      <p className="hint">{t("A label another program made, laid on the printer's dots and its barcodes read again before it is offered.")}</p>
      <input ref={input} type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp,image/bmp,image/gif" onChange={(e) => {
        const chosen = e.target.files?.[0];
        e.target.value = "";
        if (chosen) void choose(chosen);
      }} />
      <div className="sign-row">
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>{t("Choose a PDF or an image…")}</button>
        {loaded && (
          <span className="hint">
            {loaded.name}
            {loaded.pages && loaded.pages > 1 ? ` · ${t("page 1 of {n}", { n: loaded.pages })}` : ""}
            {` · ${formatNumber(loaded.image.width, 0)} × ${formatNumber(loaded.image.height, 0)} px`}
          </span>
        )}
      </div>
      {busy && <p className="hint" role="status">{t("Reading…")}</p>}
      {loaded && (
        <>
          <div className="grid">
            <div>
              <label htmlFor="finished-width">{t("Label width (mm)")}</label>
              <input id="finished-width" inputMode="decimal" value={widthText} onChange={(e) => (setWidthText(e.target.value), setStatus(null))} />
              {size && <div className="hint">{t("{w} × {h} mm: {dw} × {dh} dots at {dpi} dpi", {
                w: formatNumber(widthMm, 1), h: formatNumber(heightMm, 1), dw: size[0], dh: size[1], dpi: profile.dpi,
              })}</div>}
            </div>
          </div>
          <div className="finished-compare">
            {dots && <canvas ref={preview} className="finished-dots" aria-label={t("The label on the printer's dots")} />}
            <table className="compare-table">
              <thead>
                <tr>
                  <th>{t("Read in the file")}</th>
                  <th>{t("Read in the dots")}</th>
                </tr>
              </thead>
              <tbody>
                {loaded.reads.map((read) => (
                  <tr key={read}>
                    <td className="mono">{read}</td>
                    <td>{!dots ? "…" : dots.reads.includes(read) ? t("✓ the same") : t("✗ not read")}</td>
                  </tr>
                ))}
                {loaded.reads.length === 0 && (
                  <tr>
                    <td colSpan={2}>{t("No barcode read.")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className={problem ? "hint error" : "hint ok"} role="status">
            {problem ?? (dots ? (loaded.reads.length === 1 ? t("✓ The barcode reads the same on the printer's dots: it can be printed.") : t("✓ The {n} barcodes read the same on the printer's dots: it can be printed.", { n: loaded.reads.length })) : t("Reading…"))}
          </p>
          <div className="sign-row">
            <button type="button" className="btn primary" disabled={!ready} onClick={() => {
              const bytes = file();
              if (!bytes) return;
              download(fileName, bytes, "application/octet-stream");
              onLogged({ how: "downloaded", ...entry(bytes), file: fileName, printer: profile.name });
            }}>
              {t("Download {language} ({dpi} dpi)", { language: lang.name, dpi: profile.dpi })}
            </button>
            <button type="button" className="btn" disabled={!ready || busy} onClick={() => {
              const bytes = file();
              if (!bytes) return;
              setBusy(true);
              setStatus({ ok: true, text: t("Sending…") });
              sendKept(bytes).then(({ printer, how }) => {
                setStatus({ ok: true, text: t("✓ {bytes} bytes sent to {printer}.", { bytes: formatNumber(bytes.length, 0), printer }) });
                onLogged({ how, ...entry(bytes), printer });
              }, (error: unknown) => {
                setStatus({ ok: false, text: error instanceof DirectPrintError ? t(error.message, error.params) : t("The printer could not be reached: {reason}", { reason: (error as Error).message }) });
              }).finally(() => setBusy(false));
            }}>
              {t("Send to printer")}
            </button>
          </div>
        </>
      )}
      {status && <p className={status.ok ? "hint ok" : "hint error"} role="status" aria-live="polite">{status.text}</p>}
    </div>
  );
}
