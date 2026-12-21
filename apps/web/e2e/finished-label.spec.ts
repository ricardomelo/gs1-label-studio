import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

// A finished label's PDF or image turned into the printer's file (backlog 8.25, mock-up A of two): the studio's own PNG
// and PDF of the label stand for another program's, laid on the printer's dots at 203 dpi, read by ZXing in the file
// and in the dots, offered as ZPL only when they read the same; shrunk too far, refused; an image without a barcode,
// refused; the download kept in the print log.

/** A white PNG of `size` pixels a side, grey, 8 bits. */
function whitePng(size: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) rows[y * (size + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

async function exportPane(page: Page) {
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
}

async function printerSection(page: Page) {
  await exportPane(page);
  const section = page.locator("details.printer");
  if (!(await section.evaluate((d) => (d as HTMLDetailsElement).open))) await section.locator("summary").click();
  await expect(section).toHaveAttribute("open", "");
  return section.locator(".finished-label");
}

async function saved(page: Page, name: string | RegExp): Promise<string> {
  await exportPane(page);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name, exact: true }).first().click()]);
  return (await file.path())!;
}

async function choose(page: Page, block: ReturnType<Page["locator"]>, path: string) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), block.getByRole("button", { name: "Choose a PDF or an image…" }).click()]);
  await chooser.setFiles(path);
}

test("the label's PNG, laid on 203 dpi dots, reads the same and downloads as ZPL; shrunk too far it is refused", async ({ page }) => {
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  const png = await saved(page, /^PNG/);
  const block = await printerSection(page);
  await choose(page, block, png);
  // The PNG records its resolution: the label's own width
  await expect(block.getByLabel("Label width (mm)")).toHaveValue(/^32\.[56]$/);
  await expect(block.locator(".compare-table tbody tr")).toHaveText(["]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231✓ the same"]);
  await expect(block.locator(".hint.ok")).toHaveText("✓ The barcode reads the same on the printer's dots: it can be printed.");
  await expect(block.getByText(/^32\.[56] × 32\.[67] mm: 26\d × 26\d dots at 203 dpi$/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), block.getByRole("button", { name: "Download ZPL (203 dpi)" }).click()]);
  expect(file.suggestedFilename()).toMatch(/-203dpi\.zpl$/);
  const zpl = readFileSync((await file.path())!, "latin1");
  expect(zpl).toMatch(/^\^XA[\s\S]*\^PW26\d\b[\s\S]*\^FO0,0\^GFA,[\s\S]*\^XZ\s*$/);
  await expect(page.locator(".print-log li").first()).toContainText("Downloaded · Finished label · 1 label");
  await expect(page.locator(".print-log li").first()).toContainText("]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231");
  // At 8 mm wide the QR code's modules fall between dots
  await block.getByLabel("Label width (mm)").fill("8");
  await expect(block.locator(".hint.error")).toContainText("At the printer's resolution this barcode no longer reads the same: ]Q1 https://id.gs1.org/");
  await expect(block.getByRole("button", { name: "Download ZPL (203 dpi)" })).toBeDisabled();
  await expect(block.getByRole("button", { name: "Send to printer" })).toBeDisabled();
  await block.getByLabel("Label width (mm)").fill("");
  await expect(block.locator(".hint.error")).toHaveText("Give the label's width in millimetres.");
});

test("the label's PDF, drawn by pdf.js at the page's size, reads the same on the dots", async ({ page }) => {
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  const pdf = await saved(page, "PDF");
  const block = await printerSection(page);
  await choose(page, block, pdf);
  await expect(block.locator(".compare-table tbody tr")).toHaveText(["]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231✓ the same"], { timeout: 20_000 });
  await expect(block.getByLabel("Label width (mm)")).toHaveValue(/^32\.[56]$/);
  await expect(block.locator(".hint.ok")).toBeVisible();
});

test("a picture without a barcode, and a file that is no picture, are said", async ({ page }, info) => {
  await page.goto("/#/barcode");
  const block = await printerSection(page);
  // A white PNG of 8 × 8 pixels
  const blank = info.outputPath("blank.png");
  writeFileSync(blank, whitePng(64));
  await choose(page, block, blank);
  await expect(block.locator(".hint.error")).toHaveText("No barcode was read in the picture: nothing to check it against, so it is not offered for printing.");
  await expect(block.getByRole("button", { name: "Download ZPL (203 dpi)" })).toBeDisabled();
  const text = info.outputPath("label.txt");
  writeFileSync(text, "not a picture");
  await choose(page, block, text);
  await expect(block.locator(".hint.error")).toHaveText("label.txt could not be read as a PDF or an image.");
});
