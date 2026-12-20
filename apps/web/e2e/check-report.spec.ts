import { inflateSync } from "node:zlib";
import { expect, test, type Download, type Page } from "@playwright/test";

// The Check Studio's reports and files (backlog 7.1 k; the check studio's project, sections 7.2 and 7.3, and item k's
// acceptance): the one-reading report in two pages at most, the item's report from a group, the history's exports of
// what is listed (the session report, readings.csv with one row per listed reading, findings.csv, readings.json) and a
// readings file opened again giving the same readings; an export with personal data asks once.

const studio = (page: Page) => page.getByRole("main", { name: "Check Studio" });
const history = (page: Page) => studio(page).locator(".check-history");
const items = (page: Page) => history(page).locator(".history-list li");

/** Types a code as a scanner in keyboard mode would: checked and kept at once. */
async function scan(page: Page, text: string) {
  await studio(page).getByRole("button", { name: "Type or paste", exact: true }).click();
  const field = studio(page).getByRole("textbox", { name: /Paste or type it/ });
  await field.fill("");
  await field.focus();
  await page.keyboard.type(text, { delay: 5 });
  await page.keyboard.press("Enter");
}

/** The file a press downloads, its name and its bytes. */
async function downloaded(page: Page, press: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), press()]) as [Download, void];
  const path = await download.path();
  const { readFileSync } = await import("node:fs");
  return { name: download.suggestedFilename(), bytes: readFileSync(path) };
}

/** A PDF's page count and the text of its content streams (strings in parentheses, octal escapes as Latin-1). */
function pdfOf(bytes: Buffer): { pages: number; text: string } {
  const raw = bytes.toString("latin1");
  const pages = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(raw)![1]);
  let text = "";
  for (const m of raw.matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    const content = inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1");
    for (const s of content.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) {
      text += s[1]!.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, "$1") + "\n";
    }
  }
  return { pages, text };
}

test("one reading's report: its verdict, faults and print quality sentence, in two pages at most", async ({ page }) => {
  await page.goto("/#/check");
  await scan(page, "]d10109506000134352172713001" + "0ABC123");
  await expect(studio(page).locator(".check-result .verdict")).toHaveAttribute("data-verdict", "does-not-follow");
  const file = await downloaded(page, () => studio(page).getByRole("button", { name: "Report (PDF)", exact: true }).click());
  expect(file.name).toBe("check-report.pdf");
  const { pages, text } = pdfOf(file.bytes);
  expect(pages).toBeLessThanOrEqual(2);
  expect(text).toContain("Does not follow the GS1 rules");
  expect(text).toContain("Print quality: a phone or a page cannot grade it");
  expect(text).toContain("For experts");
});

test("the history exports what is listed: readings.csv has one row per listed reading; the session report counts the same", async ({ page }) => {
  await page.goto("/#/check");
  await scan(page, "]d20109506000134352");
  await expect(items(page)).toHaveCount(1);
  await scan(page, "]d10109506000134352");
  await expect(items(page)).toHaveCount(2);
  await history(page).getByRole("button", { name: "This item has no barcode" }).click();
  await expect(items(page)).toHaveCount(3);
  const exports = history(page).getByRole("group", { name: "Export what is listed" });
  const csv = await downloaded(page, () => exports.getByRole("button", { name: "Readings (CSV)" }).click());
  expect(csv.name).toBe("readings.csv");
  expect(csv.bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf])); // the byte order mark
  expect(csv.bytes.toString("utf8").trim().split("\r\n")).toHaveLength(4);
  // Filtered by verdict: only what the list shows
  await history(page).getByLabel("Verdict").selectOption("does-not-follow");
  await expect(items(page)).toHaveCount(1);
  const filtered = await downloaded(page, () => exports.getByRole("button", { name: "Readings (CSV)" }).click());
  expect(filtered.bytes.toString("utf8").trim().split("\r\n")).toHaveLength(2);
  await history(page).getByLabel("Verdict").selectOption("");
  const report = await downloaded(page, () => exports.getByRole("button", { name: "Session report (PDF)" }).click());
  expect(report.name).toBe("session-report.pdf");
  const { text } = pdfOf(report.bytes);
  expect(text).toContain("Session report: All readings");
  expect(text).toMatch(/Follows the GS1 rules\n1\n/);
  expect(text).toMatch(/Does not follow the GS1 rules\n1\n/);
  expect(text).toMatch(/No barcode\n1\n/);
  const findings = await downloaded(page, () => exports.getByRole("button", { name: "Findings (CSV)" }).click());
  expect(findings.bytes.toString("utf8")).toContain("Reading,Code,Severity,AI,Position,Rule,Sections,Engine message");
});

test("readings.json opened again gives the same readings; an export with a serial number asks once", async ({ page }) => {
  await page.goto("/#/check");
  await scan(page, "]d201095060001343522112345");
  await expect(items(page)).toHaveCount(1);
  await scan(page, "]C10109506000134352");
  await expect(items(page)).toHaveCount(2);
  const exports = history(page).getByRole("group", { name: "Export what is listed" });
  await exports.getByRole("button", { name: "All the data (JSON)" }).click();
  await expect(exports.getByRole("alert")).toContainText("carry a serial number");
  const json = await downloaded(page, () => exports.getByRole("button", { name: "Yes, export" }).click());
  expect(json.name).toBe("readings.json");
  expect(JSON.parse(json.bytes.toString("utf8")).readings).toHaveLength(2);
  // Asked once: the next export goes at once
  await downloaded(page, () => exports.getByRole("button", { name: "Readings (CSV)" }).click());
  const before = await items(page).evaluateAll((li) => li.map((l) => l.textContent));
  await history(page).getByRole("button", { name: "Delete all" }).click();
  await history(page).getByRole("button", { name: "Yes, delete all" }).click();
  await expect(items(page)).toHaveCount(0);
  await history(page).locator('input[type="file"]').setInputFiles({ name: "readings.json", mimeType: "application/json", buffer: json.bytes });
  await expect(exports.getByRole("status")).toContainText("2 readings opened from the file.");
  await expect(items(page)).toHaveCount(2);
  expect(await items(page).evaluateAll((li) => li.map((l) => l.textContent))).toEqual(before);
  // A file that is not one says so
  await history(page).locator('input[type="file"]').setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(exports.getByRole("status")).toContainText("This is not a readings file of GS1 Label Studio.");
});

test("an item's report: the matrix of the codes compared", async ({ page }) => {
  await page.goto("/#/check");
  await studio(page).getByRole("button", { name: "Type or paste", exact: true }).click();
  await studio(page).getByRole("textbox", { name: /Paste or type it/ }).fill("]d20109506000134352");
  await studio(page).getByRole("button", { name: "Add another code from this item" }).click();
  await studio(page).getByRole("textbox", { name: /Paste or type it/ }).focus();
  await page.keyboard.type("]E09506000134369", { delay: 5 });
  await page.keyboard.press("Enter");
  const group = studio(page).locator(".check-group");
  await expect(group.locator(".group-members li")).toHaveCount(2);
  const file = await downloaded(page, () => group.getByRole("button", { name: "Item report (PDF)" }).click());
  expect(file.name).toBe("item-report.pdf");
  const { text } = pdfOf(file.bytes);
  expect(text).toContain("Item report: A consumer pack");
  expect(text).toContain("09506000134352");
  expect(text).toContain("09506000134369");
  expect(text).toContain("J1");
});

test("the report and the history's ZIP carry the pictures of the item (8.12 c)", async ({ page }) => {
  await page.goto("/#/check");
  const fixture = (file: string) => new URL(`fixtures/${file}`, import.meta.url).pathname;
  // Without pictures: no picture in the report, and no ZIP offered
  await scan(page, "]d20109506000134352");
  await expect(items(page)).toHaveCount(1);
  const plain = await downloaded(page, () => studio(page).getByRole("button", { name: "Report (PDF)", exact: true }).click());
  expect(plain.bytes.toString("latin1")).not.toContain("/Subtype /Image");
  await expect(history(page).getByRole("button", { name: "Pictures (ZIP)" })).toHaveCount(0);
  // Kept: the picture it was read in and one added by hand, as JPEGs drawn as they are
  await history(page).getByRole("checkbox", { name: "Keep the pictures" }).check();
  await studio(page).getByRole("button", { name: "Picture", exact: true }).click();
  await studio(page).getByLabel("Picture", { exact: true }).setInputFiles(fixture("ean13.svg"));
  await expect(items(page)).toHaveCount(2);
  const pics = studio(page).locator(".check-result .item-pictures");
  await pics.getByLabel("Add a picture of the item").setInputFiles(fixture("gs1-datamatrix.svg"));
  await expect(pics.locator("img")).toHaveCount(2);
  const report = await downloaded(page, () => studio(page).getByRole("button", { name: "Report (PDF)", exact: true }).click());
  const pdf = report.bytes.toString("latin1");
  expect(pdf.match(/\/Subtype \/Image [^>]*\/Filter \/DCTDecode/g)).toHaveLength(2);
  expect(pdf).toContain("/XObject << /Im1");
  // The ZIP: readings.csv, and each picture named by its reading's row there and its key
  const zip = await downloaded(page, () => history(page).getByRole("button", { name: "Pictures (ZIP)" }).click());
  expect(zip.name).toBe("readings-pictures.zip");
  const names = [...zip.bytes.toString("latin1").matchAll(/PK\x01\x02[\s\S]{42}([\x20-\x7e]+?\.(?:csv|jpg))/g)].map((m) => m[1]);
  expect(names).toEqual(["readings.csv", expect.stringMatching(/^pictures\/2-\d{14}-read\.jpg$/), expect.stringMatching(/^pictures\/2-\d{14}-1\.jpg$/)]);
  await expect(history(page)).toContainText("2 readings exported, 2 pictures.");
});

test("the verifier's test sheet (backlog 8.5): the PDF with every symbol, the expected values and a results table, and the CSV; the results compared (8.19)", async ({ page }) => {
  await page.goto("/#/check");
  const card = studio(page).locator(".verifier-sheet");
  await expect(card.getByRole("heading", { name: "Printed symbols, checked with a verifier" })).toBeVisible();
  const sheet = await downloaded(page, () => card.getByRole("button", { name: "Test sheet (PDF)" }).click());
  expect(sheet.name).toBe("verifier-test-sheet.pdf");
  const { pages, text } = pdfOf(sheet.bytes);
  expect(pages).toBe(5);
  expect(text).toContain("Verifier test sheet");
  expect(text).toContain("Ruler: 100 mm");
  for (let n = 1; n <= 16; n++) expect(text).toContain(`T${String(n).padStart(2, "0")} `);
  expect(text).toContain("Expected values: sizes");
  expect(text).toContain("Results");
  const csv = await downloaded(page, () => card.getByRole("button", { name: "Expected values (CSV)" }).click());
  expect(csv.name).toBe("verifier-test-sheet.csv");
  const lines = csv.bytes.toString("utf8").trim().split(/\r?\n/);
  expect(lines).toHaveLength(17);
  expect(lines[2]).toMatch(/^T02,EAN-13,retail,1,100,\]E0,9506000134352,0\.330,13\.0,0\.264,0\.660,95,/);

  // The CSV filled in from the verifier's reports and compared (backlog 8.19): T02 scaled, T07 below its grade
  const results = lines.map((line) =>
    line.startsWith("T02,") ? line.replace(/,,,,,,$/, ",3.5,0.353,]E0,9506000134352,,") : line.startsWith("T01,") ? line.replace(/,,,,,,$/, ",A,0.266,]E0,,yes,") : line.startsWith("T07,") ? line.replace(/,,,,,,$/, ",0.0,0.495,]I1,,yes,") : line).join("\n");
  await card.locator("input[type=file]").setInputFiles({ name: "results.csv", mimeType: "text/csv", buffer: Buffer.from(results) });
  await expect(card.getByRole("status")).toHaveText("16 symbols: 1 as expected, 1 with a remark, 1 not as expected, 13 not measured.");
  const table = card.locator(".sheet-compare");
  await expect(table.locator("tbody tr")).toHaveCount(16);
  await expect(table.locator("tbody tr").nth(1)).toHaveText(/^T02 EAN-13≥ 1\.5\/06\/6603\.5 ✓0\.330 \(0\.264–0\.660\)0\.353 ! \(\+7\.0 %\)\]E0 ✓✓! With a remark$/);
  await expect(table.locator("tbody tr").nth(6)).toHaveAttribute("data-outcome", "fail");
  await expect(card.locator(".sheet-notes")).toContainText("T07 The grade is below the minimum the symbol's table asks for.");
  const comparison = await downloaded(page, () => card.getByRole("button", { name: "Download the comparison (CSV)" }).click());
  expect(comparison.name).toBe("verifier-comparison.csv");
  expect(comparison.bytes.toString("utf8").split(/\r?\n/)[0]).toBe("id,symbol,value,expected,measured,outcome,difference,why");
  // A file that is not the sheet's
  await card.locator("input[type=file]").setInputFiles({ name: "other.csv", mimeType: "text/csv", buffer: Buffer.from("GTIN,Batch\n09506000134352,AB") });
  await expect(card.getByRole("alert")).toHaveText("The file is not the test sheet's CSV: it has no id column. Fill in the CSV the Expected values button gives.");
});
