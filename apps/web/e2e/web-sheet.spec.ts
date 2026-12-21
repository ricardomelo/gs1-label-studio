import { expect, test, type Page } from "@playwright/test";

// An online spreadsheet as the bulk source (backlog 8.26, mock-up A of two): a Google Sheets address read as its CSV
// (the network stood in for), its rows taken, read again before each run: the same rows, the run goes on; other rows,
// they are taken and nothing is made until the person runs again; what goes wrong said.

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abcd";
const CSV = `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=0`;
const ROWS = "GTIN,Batch,Expiry\r\n09506000134376,B42,2027-12-31\r\n09506000134352,L-7,2027-11-30\r\n";

async function sheet(page: Page, answer: () => { status?: number; body: string; type?: string } | "abort") {
  let reads = 0;
  await page.route(CSV, (route) => {
    reads++;
    const a = answer();
    if (a === "abort") return route.abort("failed");
    return route.fulfill({ status: a.status ?? 200, body: a.body, headers: { "content-type": a.type ?? "text/csv", "access-control-allow-origin": "*" } });
  });
  return () => reads;
}

async function generate(page: Page) {
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
  return page.getByRole("button", { name: /^Generate \d+ labels?$/ });
}

test("a Google Sheets spreadsheet's rows, read again before each run", async ({ page }) => {
  let body = ROWS;
  const reads = await sheet(page, () => ({ body }));
  await page.goto("/#/barcode");
  await page.getByRole("button", { name: "In bulk" }).click();
  await expect(page.getByText("The rows are fetched from that address, outside this computer, and read again before each run.", { exact: false })).toBeVisible();
  await page.getByLabel("Address (a Google Sheets spreadsheet or a CSV)").fill(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`);
  await page.getByRole("button", { name: "Read the spreadsheet" }).click();
  await expect(page.locator(".source")).toContainText("Google Sheets · 2 rows");
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  expect(reads()).toBe(1);
  // The same rows: read again, then made
  const run = await generate(page);
  const [zip] = await Promise.all([page.waitForEvent("download"), run.click()]);
  expect(zip.suggestedFilename()).toBe("Google_Sheets_labels.zip");
  expect(reads()).toBe(2);
  // A row added in the sheet: taken, nothing made until the person runs again
  body = ROWS + "09506000134369,X1,2028-01-31\r\n";
  let downloads = 0;
  page.on("download", () => downloads++);
  await (await generate(page)).click();
  await expect(page.locator(".generate")).toContainText("The spreadsheet changed since it was read: its 3 rows were read again. Check them and run again.");
  expect(downloads).toBe(0);
  await expect(page.locator(".source")).toContainText("3 rows");
  const [again] = await Promise.all([page.waitForEvent("download"), (await generate(page)).click()]);
  expect(again.suggestedFilename()).toBe("Google_Sheets_labels.zip");
  expect(reads()).toBe(4);
});

test("an address that cannot be read, answers an error or gives a web page is said; http is refused", async ({ page }) => {
  let answer: { status?: number; body: string; type?: string } | "abort" = "abort";
  await sheet(page, () => answer);
  await page.goto("/#/barcode");
  await page.getByRole("button", { name: "In bulk" }).click();
  const address = page.getByLabel("Address (a Google Sheets spreadsheet or a CSV)");
  const read = page.getByRole("button", { name: "Read the spreadsheet" });
  const error = page.locator(".card .error.small");
  await address.fill(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`);
  await read.click();
  await expect(error).toContainText("docs.google.com could not be read (");
  await expect(error).toContainText("Otherwise download it as CSV and choose the file.");
  answer = { status: 403, body: "no" };
  await read.click();
  await expect(error).toHaveText("docs.google.com answered 403: is the address right, and the spreadsheet shared or published?");
  answer = { body: "<html>Sign in</html>", type: "text/html; charset=utf-8" };
  await read.click();
  await expect(error).toHaveText("docs.google.com gave a web page, not the rows: share the spreadsheet with anyone with the link, or publish it to the web as CSV.");
  await address.fill("http://example.com/rows.csv");
  await read.click();
  await expect(error).toHaveText("Only an https:// address can be read from this page.");
});
