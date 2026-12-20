import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jpegInfo, PICTURE_BOX, REPORT_PAGE, reportPages, reportPdf, textWidth, winAnsiCode, wrapText, type ReportDocument } from "../src/index.ts";

// The Check Studio's reports as PDF (backlog 7.1 k; the check studio's project, section 7.3 and item k's acceptance):
// written by the core with the standard fonts, the text selectable and searchable — read back here by poppler's
// pdftotext, as a reader's search would find it — accented text in each of the six languages, lines wrapped within the
// page, tables broken between rows with their heads repeated, and the pages numbered.

/** The PDF's text, page by page, as pdftotext extracts it. */
function textOf(pdf: Uint8Array): string[] {
  const dir = mkdtempSync(join(tmpdir(), "report-"));
  writeFileSync(join(dir, "report.pdf"), pdf);
  const run = spawnSync("pdftotext", ["-layout", "report.pdf", "-"], { cwd: dir, encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout.split("\f").slice(0, -1);
}

const pageCount = (pdf: Uint8Array) => Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(new TextDecoder("latin1").decode(pdf))![1]);

/** A sentence with each language's own letters, as the interface's catalogues have them. */
const SENTENCES = {
  en: "The check digit that would be right — “quoted” — costs €5…",
  "pt-BR": "Relatório da sessão: ação, coração, não, você, à, ç",
  es: "Informe de la sesión: ¿Exportarlas? ñandú, pingüino, ¡sí!",
  fr: "Rapport de vérification : élève, être, garçon, œuvre, Noël",
  de: "Prüfbericht: Größe, übermäßig, Straße, Äpfel, Öl",
  it: "Rapporto di verifica: perché, città, più, così, è",
} as const;

describe("a report as PDF", () => {
  it("has its text selectable and searchable, accents intact in each of the six languages", async () => {
    const doc: ReportDocument = {
      title: "Relatório",
      footer: "GS1 Label Studio · 16/11/2026",
      blocks: [
        { kind: "title", text: "Relatório de verificação: GS1 DataMatrix" },
        ...Object.values(SENTENCES).map((text) => ({ kind: "paragraph" as const, text })),
        { kind: "pairs", rows: [["Veredito", "Não segue as regras GS1"]] },
        { kind: "paragraph", style: "mono", text: "(01)09506000134352(17)271300(10)ABC123" },
        { kind: "paragraph", text: "An unbalanced ) and a \\ backslash" },
      ],
    };
    const pdf = await reportPdf(doc);
    const [page] = textOf(pdf);
    for (const sentence of Object.values(SENTENCES)) expect(page!.replace(/\s+/g, " ")).toContain(sentence);
    expect(page).toContain("Relatório de verificação: GS1 DataMatrix");
    expect(page).toMatch(/Veredito\s+Não segue as regras GS1/);
    expect(page).toContain("(01)09506000134352(17)271300(10)ABC123");
    expect(page).toContain("An unbalanced ) and a \\ backslash");
    expect(page).toMatch(/GS1 Label Studio · 16\/11\/2026\s+1 ?\/ ?1/); // pdftotext may close up the spaces of "1 / 1"
    // The standard fonts, not embedded: nothing but their names
    const structure = new TextDecoder("latin1").decode(pdf);
    for (const font of ["Helvetica", "Helvetica-Bold", "Courier"]) expect(structure).toContain(`/BaseFont /${font} /Encoding /WinAnsiEncoding`);
    expect(structure).not.toContain("/FontFile");
  });

  it("breaks a long table between rows, its head on every page, and numbers the pages", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => [String(i + 1), `(01) 0950600013435${i % 10}`, "Segue as regras GS1"]);
    const pdf = await reportPdf({ title: "Sessão", footer: "Rodapé", blocks: [{ kind: "heading", text: "Todas as leituras" }, { kind: "table", head: ["#", "Chave", "Veredito"], rows }] });
    const pages = textOf(pdf);
    expect(pages.length).toBeGreaterThan(1);
    expect(pageCount(pdf)).toBe(pages.length);
    pages.forEach((page, i) => {
      expect(page).toMatch(/#\s+Chave\s+Veredito/);
      expect(page).toMatch(new RegExp(`${i + 1} ?/ ?${pages.length}\\s*$`));
    });
    // Every row once, in order
    const numbers = pages.join("\n").split("\n").map((line) => /^\s*(\d+)\s+\(01\)/.exec(line)?.[1]).filter(Boolean).map(Number);
    expect(numbers).toEqual(rows.map((_, i) => i + 1));
  });

  it("starts a new page where it is asked to", async () => {
    const pdf = await reportPdf({ title: "t", footer: "f", blocks: [{ kind: "paragraph", text: "one" }, { kind: "page-break" }, { kind: "paragraph", text: "two" }] });
    const pages = textOf(pdf);
    expect(pages).toHaveLength(2);
    expect(pages[1]).toContain("two");
  });
});

describe("the lines", () => {
  it("are cut at spaces within the width, and inside a word only when the word alone is wider", () => {
    const width = 200;
    const text = "Os bytes, em hexadecimal: " + "30313039353036303030313334333532".repeat(4) + " e depois o resto do texto que continua";
    const lines = wrapText(text, "F1", 9.5, width);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) expect(textWidth(line, "F1", 9.5)).toBeLessThanOrEqual(width);
    expect(lines.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
    expect(wrapText("one\ntwo", "F1", 10, width)).toEqual(["one", "two"]);
  });

  it("measure Helvetica by Adobe's widths, and Courier at 600", () => {
    expect(textWidth("Hello", "F1", 1000)).toBe(722 + 556 + 222 + 222 + 556);
    expect(textWidth("Hello", "F2", 1000)).toBe(722 + 556 + 278 + 278 + 611);
    expect(textWidth("ação", "F3", 10)).toBe(24);
    expect(REPORT_PAGE.width).toBeCloseTo(595.28);
  });

  it("encode WinAnsi: Latin-1, the Windows-1252 punctuation, and ? for the rest", () => {
    expect(["é", "ß", "€", "—", "“", "œ", "…", "Ω", "\u001d"].map(winAnsiCode)).toEqual([0xe9, 0xdf, 0x80, 0x97, 0x93, 0x9c, 0x85, 0x3f, 0x20]);
  });
});

// The pictures of a reading in its report (backlog 8.12 c): JPEGs drawn as they are (DCTDecode), read back by poppler —
// pdfimages gives each picture's bytes unchanged, pdftoppm draws them where the layout put them.

const picture = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/pictures/${name}`, import.meta.url)));
const RED = picture("red-64x48.jpg");
const GREY = picture("grey-30x60.jpg");
const BLUE = picture("blue-progressive.jpg");

describe("jpegInfo", () => {
  it("reads a JPEG's size and colour components from its frame header, baseline or progressive", () => {
    expect(jpegInfo(RED)).toEqual({ width: 64, height: 48, components: 3 });
    expect(jpegInfo(GREY)).toEqual({ width: 30, height: 60, components: 1 });
    expect(jpegInfo(BLUE)).toEqual({ width: 40, height: 40, components: 3 });
  });

  it("refuses what is not a JPEG, or one cut before its frame", () => {
    expect(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
    expect(jpegInfo(RED.slice(0, 20))).toBeNull();
    expect(jpegInfo(new Uint8Array(0))).toBeNull();
  });
});

describe("a report's pictures", () => {
  const doc = (pictures: { jpeg: Uint8Array; caption: string }[]): ReportDocument => ({
    title: "Pictures",
    footer: "GS1 Label Studio",
    blocks: [{ kind: "title", text: "Check report" }, { kind: "heading", text: "Pictures of the item" }, { kind: "pictures", pictures }],
  });

  it("keeps each JPEG's bytes as they are, with its size and colour space", async () => {
    const pdf = await reportPdf(doc([{ jpeg: RED, caption: "The picture it was read in" }, { jpeg: GREY, caption: "Picture 1 of the item" }]));
    const dir = mkdtempSync(join(tmpdir(), "pictures-"));
    writeFileSync(join(dir, "report.pdf"), pdf);
    const list = spawnSync("pdfimages", ["-list", "report.pdf"], { cwd: dir, encoding: "utf8" }).stdout.split("\n").slice(2).filter(Boolean);
    expect(list.map((l) => l.trim().split(/\s+/).slice(2, 6))).toEqual([
      ["image", "64", "48", "rgb"],
      ["image", "30", "60", "gray"],
    ]);
    expect(list.every((l) => / jpeg /.test(l))).toBe(true);
    expect(spawnSync("pdfimages", ["-j", "report.pdf", "out"], { cwd: dir }).status).toBe(0);
    const out = readdirSync(dir).filter((f) => f.startsWith("out")).sort();
    expect(out.map((f) => Buffer.compare(readFileSync(join(dir, f)), Buffer.from(out[0] === f ? RED : GREY)))).toEqual([0, 0]);
    expect(textOf(pdf)[0]).toContain("The picture it was read in");
    expect(textOf(pdf)[0]).toContain("Picture 1 of the item");
  });

  it("draws each picture in its box, its shape kept, where the layout puts it", async () => {
    const pdf = await reportPdf(doc([{ jpeg: RED, caption: "Red" }, { jpeg: GREY, caption: "Grey" }]));
    const dir = mkdtempSync(join(tmpdir(), "pictures-"));
    writeFileSync(join(dir, "report.pdf"), pdf);
    // 72 pixels to the inch: one pixel a point, y from the top
    expect(spawnSync("pdftoppm", ["-r", "72", "-f", "1", "-l", "1", "report.pdf", "page"], { cwd: dir }).status).toBe(0);
    const ppm = readFileSync(join(dir, readdirSync(dir).find((f) => f.startsWith("page"))!));
    const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.toString("latin1", 0, 30))!;
    const width = Number(header[1]);
    const at = (x: number, y: number) => {
      const i = header[0].length + (Math.round(y) * width + Math.round(x)) * 3;
      return [ppm[i]!, ppm[i + 1]!, ppm[i + 2]!];
    };
    const content = reportPages(doc([{ jpeg: RED, caption: "Red" }, { jpeg: GREY, caption: "Grey" }]))[0]!;
    const placed = [...content.matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Im\d+ Do Q/g)].map((m) => m.slice(1).map(Number));
    // The red picture fills the box's width (64 by 48 is the box's shape), the grey one its height
    expect(placed[0]!.slice(0, 2)).toEqual([PICTURE_BOX.width, PICTURE_BOX.height]);
    expect(placed[1]![1]).toBeCloseTo(PICTURE_BOX.height, 1);
    expect(placed[1]![0]).toBeCloseTo((30 / 60) * PICTURE_BOX.height, 1);
    expect(placed[1]![2]).toBeCloseTo(REPORT_PAGE.margin + PICTURE_BOX.width + PICTURE_BOX.gap, 1);
    const centre = (p: number[]) => at(p[2]! + p[0]! / 2, REPORT_PAGE.height - (p[3]! + p[1]! / 2));
    const [r, g, b] = centre(placed[0]!);
    expect(r).toBeGreaterThan(180);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
    const grey = centre(placed[1]!);
    expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(10);
    expect(grey[0]).toBeGreaterThan(60);
    expect(grey[0]).toBeLessThan(120);
  });

  it("puts three to a line, the fourth on the next, and leaves out what is not a JPEG", () => {
    const pictures = [RED, BLUE, RED, GREY, Uint8Array.from([1, 2, 3])].map((jpeg, i) => ({ jpeg, caption: `Picture ${i + 1}` }));
    const content = reportPages(doc(pictures))[0]!;
    const placed = [...content.matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Im(\d+) Do Q/g)].map((m) => m.slice(1).map(Number));
    expect(placed.map((p) => p[4])).toEqual([1, 2, 3, 4]);
    expect(placed[3]![2]).toBe(REPORT_PAGE.margin);
    expect(placed[3]![3]).toBeLessThan(placed[0]![3]! - PICTURE_BOX.height);
    expect(content).not.toContain("Picture 5");
  });
});
