import { expect, test, type Page } from "@playwright/test";

// Two labels or two versions compared (backlog 8.24, mock-up A of two): the label shown kept as A, then the data
// changed or another work opened; A and B drawn side by side, the pixels that differ in red, and the work's
// differences listed field by field.

async function paste(page: Page, text: string) {
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(0).click();
  await page.fill("#paste", text);
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
}

async function compare(page: Page) {
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(4).click();
  const section = page.locator("details.compare");
  if (!(await section.evaluate((d) => (d as HTMLDetailsElement).open))) await section.locator("summary").click();
  return section;
}

test("the label kept as A and the label changed: the drawing's differences in red, the data's in the table", async ({ page }) => {
  await page.goto("/#/barcode");
  await paste(page, "(01)09506000134376(10)B42(17)271231");
  let section = await compare(page);
  await expect(section.getByRole("button", { name: "Open B from a file…" })).toHaveCount(0);
  await section.getByRole("button", { name: "Keep this label as A" }).click();
  await expect(section.getByRole("status")).toHaveText("The drawings are the same, pixel for pixel. The works are the same.");
  // Another batch: as large a symbol, other modules
  await paste(page, "(01)09506000134376(10)B43(17)271231");
  section = await compare(page);
  await expect(section.getByRole("status")).toHaveText(/^\d+(\.\d)? % of the drawing differs: in red\. 1 difference in the work:$/);
  await expect(section.locator("img")).toHaveAttribute("alt", "B with the pixels that differ from A in red");
  await expect(section.locator(".compare-table tbody tr")).toHaveText(["(10)B42B43"]);
  await expect(section.locator("figcaption").nth(0)).toContainText("A · dl-qrcode_01_09506000134376_10_B42");
  await expect(section.locator("figcaption").nth(1)).toContainText("B · dl-qrcode_01_09506000134376_10_B43");
  // A longer batch: a larger symbol, a label of another size
  await paste(page, "(01)09506000134376(10)B43-A-LONGER-BATCH(17)271231");
  section = await compare(page);
  await expect(section.getByRole("status")).toContainText(/The labels differ in size: A 32\.6 × 32\.7 mm, B [\d.]+ × [\d.]+ mm\./);
  await expect(section.locator("img")).toHaveCount(0);
  // Back to A's data: the same again
  await paste(page, "(01)09506000134376(10)B42(17)271231");
  section = await compare(page);
  await expect(section.getByRole("status")).toHaveText("The drawings are the same, pixel for pixel. The works are the same.");
  await section.getByRole("button", { name: "Stop comparing" }).click();
  await expect(section.locator(".compare-row")).toHaveCount(0);
});

test("a work file opened as B: its settings and data set against A's", async ({ page }) => {
  await page.goto("/#/barcode");
  await paste(page, "(01)09506000134376(10)B42(17)271231");
  // A work saved as it is now, then the label changed and kept as A
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(4).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const file = (await saved.path())!;
  await paste(page, "(01)09506000134352(10)L-7");
  const section = await compare(page);
  await section.getByRole("button", { name: "Keep this label as A" }).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), section.getByRole("button", { name: "Open B from a file…" }).click()]);
  await chooser.setFiles(file);
  const again = await compare(page);
  await expect(again.locator(".compare-table tbody tr")).toHaveText(["Key(01) 09506000134352(01) 09506000134376", "(10)L-7B42", "(17)—271231"]);
  await expect(again.getByRole("status")).toContainText("3 differences in the work:");
});
