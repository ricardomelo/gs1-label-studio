import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

// The user guide's screenshots (docs/user-guide.md; ADR 0005), from the built application, each a step the guide
// describes. Run with `pnpm --filter @gs1-label-studio/web screenshots` after `pnpm build`.

const out = (name: string) => new URL(`../../../docs/images/guide/${name}.png`, import.meta.url).pathname;
const xlsx = new URL("../../../packages/core/test/fixtures/bulk/products.xlsx", import.meta.url).pathname;

const identify = (page: Page) => page.locator("section[aria-labelledby='identify-title']");
const scan = (page: Page) => page.locator("section[aria-labelledby='scan-title']");
const label = (page: Page) => page.locator("section[aria-labelledby='label-title']");
const answer = (page: Page, question: string, value: "Yes" | "No") =>
  page.getByRole("group", { name: question }).getByRole("button", { name: value }).click();

async function shot(target: Locator | Page, name: string) {
  await (target as Page).screenshot({ path: out(name), animations: "disabled" });
}

/** A kind of label (backlog 6.3 g): "A label", then its card; a GS1 Logistic Label's size in the list under them. */
async function labelKind(page: Page, kind: "designer" | "a6" | "a5" | "4x6" | "6x8") {
  // In the Label Studio, where the kinds are (backlog 8.2); by kind rather than by name: some run in another language
  await page.evaluate(() => (window.location.hash = "#/label"));
  await page.locator(`.kinds [data-kind="${kind === "designer" ? "designer" : "logistic"}"]`).click();
  if (kind !== "designer") await page.selectOption("#opt-logistic", kind);
}

async function paste(page: Page, data: string) {
  await page.fill("#paste", data);
  await page.getByRole("button", { name: "Fill in" }).click();
}

test.beforeEach(async ({ page }) => {
  // The Barcode Studio: the symbol alone, as most pictures show it (the Label Studio opens on a label, backlog 8.2)
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached(); // behind another destination on a phone
});

test("the start page: the studios", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Choose a studio" })).toBeVisible();
  await shot(page, "start");
});

test("the Check Studio: the worked example's result, simple and expert", async ({ page }) => {
  await page.goto("/#/check");
  const studio = page.getByRole("main", { name: "Check Studio" });
  await studio.getByRole("button", { name: "Try an example" }).click();
  await studio.getByRole("button", { name: "A product sold in a shop" }).click();
  await expect(studio.locator(".finding")).not.toHaveCount(0);
  await page.screenshot({ path: out("check"), fullPage: true, animations: "disabled" });
  await studio.getByRole("radio", { name: "Expert" }).click();
  await studio.locator(".expert").scrollIntoViewIfNeeded();
  await shot(studio.locator(".check-result"), "check-expert");
});

test("the Check Studio: a picture of three symbols, outlined and numbered", async ({ page }) => {
  const symbol = (file: string) =>
    readFileSync(new URL(`../e2e/fixtures/${file}`, import.meta.url), "utf8").trim().replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1 width="320" height="320"');
  const inner = ["gs1-datamatrix.svg", "datamatrix-brackets.svg", "ean13.svg"].map((f, i) => symbol(f).replace("<svg", `<svg x="${20 + i * 360}" y="40"`)).join("");
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="400" viewBox="0 0 1120 400"><rect width="100%" height="100%" fill="#f4efe6"/>${inner}</svg>`;
  await page.goto("/#/check");
  const studio = page.getByRole("main", { name: "Check Studio" });
  await studio.getByRole("button", { name: "Picture", exact: true }).click();
  await studio.getByLabel("Picture", { exact: true }).setInputFiles({ name: "pack.svg", mimeType: "image/svg+xml", buffer: Buffer.from(picture) });
  await studio.getByRole("list", { name: "The symbols found" }).getByRole("button", { name: /\bData Matrix/ }).click();
  await expect(studio.locator(".verdict")).toHaveAttribute("data-verdict", "does-not-follow");
  await shot(studio.locator(".check-input"), "check-picture");
});

test("the Check Studio: the codes of one item, the matrix and a group fault", async ({ page }) => {
  await page.goto("/#/check");
  const studio = page.getByRole("main", { name: "Check Studio" });
  await studio.getByRole("button", { name: "Type or paste", exact: true }).click();
  await studio.getByRole("textbox", { name: /Paste or type it/ }).fill("]d201095060001343521727123110ABC123\u001d2100417");
  await studio.getByRole("button", { name: "Add another code from this item" }).click();
  await studio.getByRole("textbox", { name: /Paste or type it/ }).fill("]E09506000134352");
  await studio.getByRole("button", { name: "Add this code to the item" }).click();
  await studio.locator(".check-group").getByRole("button", { name: "Add another code from this item" }).click();
  await studio.getByRole("button", { name: "RFID / NFC", exact: true }).click();
  await studio.getByLabel(/Paste the EPC/).fill("30364433400d1ec0000001a1");
  await studio.getByRole("button", { name: "Add this code to the item" }).click();
  await expect(studio.locator('.check-group .finding[data-code="J7"]')).toBeVisible();
  await shot(studio.locator(".check-group"), "check-group");
});

test("the Check Studio: the history, a session and four readings", async ({ page }) => {
  await page.goto("/#/check");
  const studio = page.getByRole("main", { name: "Check Studio" });
  await studio.getByRole("button", { name: "Type or paste", exact: true }).click();
  const history = studio.locator(".check-history");
  await history.getByLabel(/Name a session/).fill("Ward 3, 16 November");
  await history.getByRole("button", { name: "Start a session" }).click();
  for (const [i, code] of ["]d2010950600013435210ABC123", "]d20109506000134352172713311", "]d20109506000134352211234"].entries()) {
    const field = studio.getByRole("textbox", { name: /Paste or type it/ });
    await field.fill("");
    await field.focus();
    await page.keyboard.type(code, { delay: 5 });
    await page.keyboard.press("Enter");
    await expect(history.locator(".history-list li")).toHaveCount(i + 1);
  }
  await history.getByRole("button", { name: "This item has no barcode" }).click();
  await expect(history.locator(".history-list li")).toHaveCount(4);
  await page.evaluate(() => document.querySelectorAll(".history-when").forEach((e) => (e.textContent = "16/11/2026, 10:30")));
  await shot(history, "check-history");
});

test("the Check Studio's Share on a computer: the report saved, then the menu", async ({ page }) => {
  // A computer saves the report first (backlog 8.6), whether or not the browser has a share sheet
  await page.addInitScript(() => {
    delete (Navigator.prototype as { share?: unknown }).share;
    delete (Navigator.prototype as { canShare?: unknown }).canShare;
  });
  await page.goto(`/#/check?s=]d1&d=${encodeURIComponent("0109506000134352172712311" + "0ABC123")}`);
  const result = page.getByRole("main", { name: "Check Studio" }).locator(".check-result");
  await Promise.all([page.waitForEvent("download"), result.getByRole("button", { name: "Share…" }).click()]);
  await expect(result.getByRole("menu")).toBeVisible();
  await page.evaluate(() => document.querySelector(".check-report")?.scrollIntoView({ block: "center" }));
  await shot(page, "check-share");
});

test("the Check Studio's size estimates from a picture", async ({ page }) => {
  const fixture = (file: string, width: number, height: number) =>
    readFileSync(new URL(`../e2e/fixtures/${file}`, import.meta.url), "utf8").trim()
      .replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, `<svg$1 width="${width}" height="${height}"`);
  // An EAN-13 and a GS1 DataMatrix at the same scale, 4 pixels a module
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="280"><rect width="100%" height="100%" fill="#fff"/>${fixture("ean13.svg", 428, 200).replace("<svg", '<svg x="20" y="40"')}${fixture("gs1-datamatrix.svg", 128, 128).replace("<svg", '<svg x="520" y="70"')}</svg>`;
  await page.goto("/#/check");
  const studio = page.getByRole("main", { name: "Check Studio" });
  await studio.getByRole("button", { name: "Picture", exact: true }).click();
  await studio.getByLabel("Picture", { exact: true }).setInputFiles({ name: "pack.svg", mimeType: "image/svg+xml", buffer: Buffer.from(picture) });
  const estimates = studio.getByRole("region", { name: "Size estimates" });
  await estimates.getByLabel("Printed width (mm)").fill("47.5");
  await estimates.getByRole("button", { name: "Estimate" }).click();
  await expect(estimates.getByRole("row").nth(1)).toContainText("mm ±");
  await page.evaluate(() => document.querySelector(".estimates")?.scrollIntoView({ block: "center" }));
  await shot(page, "check-estimates");
});

test("the editor at a glance", async ({ page }) => {
  await shot(page, "editor");
});

test("the assistant: a question, and the summary", async ({ page }) => {
  await page.getByRole("button", { name: "Assistant", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Describe what you need").fill("A QR code with my website on the product I sell in shops");
  await shot(page, "assistant");
  for (let i = 0; i < 3; i++) await dialog.getByRole("button", { name: "Continue" }).click(); // what, where, the data on each unit
  await dialog.getByLabel("Your website's domain").fill("www.example.com");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /On the packaging's artwork/ }).click();
  await dialog.getByRole("button", { name: "See the result" }).click();
  await shot(page, "assistant-summary");
});

test("the tour: step 2 pointed out", async ({ page }) => {
  await page.getByRole("button", { name: "Tour", exact: true }).click();
  await page.locator(".tour-card").getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", "scan");
  await page.waitForTimeout(400); // the ring's move
  await shot(page, "tour");
});

test("step 1: what the code identifies", async ({ page }) => {
  await paste(page, "]d2010950600013435210ABC123{GS}17271200");
  await expect(page.locator(".status")).toContainText("day 00");
  await shot(identify(page), "identify-error");
  await paste(page, "(01)09506000134352(10)ABC123(17)271231");
  await page.locator(".add-rows button.link", { hasText: /^\+ \(21\) / }).click();
  await page.fill("#q-21", "S1001");
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const row = page.locator(".attr").last();
  await row.getByLabel("Attribute (AI)").fill("(3103) NET WEIGHT (kg)");
  await row.getByLabel("Attribute value").fill("0,5");
  await expect(row.locator(".hint")).toContainText("→ In the code: (3103) 000500");
  await shot(identify(page), "identify");
});

test("step 1: several keys and the URI's parameters", async ({ page }) => {
  await page.selectOption("#key", "00");
  await page.fill("#key-value", "106141411234567897");
  await page.locator(".other-keys button.link").first().click();
  const rows = page.locator(".attr");
  await rows.nth(0).getByLabel("Attribute value").fill("09506000134376");
  await rows.nth(1).getByLabel("Attribute value").fill("10");
  await page.getByRole("button", { name: "+ Add parameter" }).click();
  await page.locator(".param").last().locator("input").first().fill("lang");
  await page.locator(".param").last().locator("input").last().fill("pt");
  await shot(identify(page), "several-keys");
});

test("step 2: where it is scanned", async ({ page }) => {
  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await answer(page, "Is it scanned in general distribution?", "No");
  await expect(scan(page).locator(".table-box")).toContainText("Symbol specification table 1");
  await shot(scan(page), "guided-choice");
  await shot(label(page).locator(".stage"), "label-ean13-qr");
});

test("step 3: the label, its options and exports", async ({ page }) => {
  await shot(label(page).locator(".stage"), "label-card"); // the label and its exports; the options are beside them (6.3 c)
  await page.getByRole("button", { name: "Real size" }).click();
  await page.getByRole("button", { name: "Calibrate the screen" }).click();
  await shot(label(page).locator(".stage"), "real-size");
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await shot(label(page).locator(".toolbar"), "scan-test");
});

test("step 3: symbols laid out by their table", async ({ page }) => {
  await paste(page, "(01)19506000134373");
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "Yes");
  await answer(page, "Is it a tobacco product under the EU traceability regulation?", "No");
  await answer(page, "Is it a regulated healthcare item not sold at retail?", "No");
  await shot(label(page).locator(".canvas-frame"), "itf14");
  await paste(page, "(00)106141411234567897(02)09506000134376(37)24(10)ABC123(15)271231(3103)000500(400)PO-2026-0042(410)9506000134352");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await page.selectOption("#opt-symbol", "gs1-128");
  await shot(label(page).locator(".canvas-frame"), "gs1-128-stack");
});

test("step 3: a label of one's own", async ({ page }) => {
  await paste(page, "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  await page.fill("#page-width", "150");
  await page.fill("#page-height", "90");
  await page.locator(".design-list button", { hasText: "“{01}”" }).click();
  await page.fill("#el-text", "Finest Truffle Tapenade");
  await page.selectOption("#el-height", "5");
  await page.fill("#el-x", "6");
  await page.fill("#el-y", "6");
  await page.locator(".design-list button", { hasText: "QR code" }).click();
  await page.locator("#el-x").fill("112");
  await page.locator("#el-y").fill("4");
  await page.getByRole("checkbox", { name: "Human readable text" }).uncheck();
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-text", "BATCH {10}\nBEST BEFORE {17:DD.MM.YYYY}");
  await page.selectOption("#el-height", "3.5");
  await page.fill("#el-x", "6");
  await page.fill("#el-y", "18");
  await page.getByRole("button", { name: "+ Barcode" }).click();
  await page.selectOption("#el-symbol", "gs1-128");
  await page.getByRole("checkbox", { name: "(10)B42" }).uncheck();
  await page.fill("#el-x", "14");
  await page.fill("#el-y", "48");
  // A frame around the label and a rule under the text (step b)
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-width", "146");
  await page.fill("#el-height-mm", "86");
  await page.fill("#el-thickness", "0.8");
  await page.fill("#el-x", "2");
  await page.fill("#el-y", "2");
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.fill("#el-width", "100");
  await page.fill("#el-x", "6");
  await page.fill("#el-y", "38");
  // A logo beside the text (step d)
  await page.getByTestId("image-file").setInputFiles(new URL("../e2e/fixtures/logo.png", import.meta.url).pathname);
  await page.fill("#el-width", "30");
  await page.fill("#el-x", "76");
  await page.fill("#el-y", "18");
  // A line read upwards by the right edge (rotation)
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-text", "PRODUCT OF ITALY");
  await page.fill("#el-x", "138");
  await page.fill("#el-y", "42");
  await page.getByRole("group", { name: "Rotation" }).getByRole("button", { name: "270°", exact: true }).click();
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await shot(label(page).locator(".stage"), "designer");
});

test("step 3: a template by segment", async ({ page }) => {
  await page.evaluate(() => (window.location.hash = "#/label"));
  await page.locator('[data-template="healthcare-pack"]').click();
  await page.locator(".segments").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect(page.locator('[data-kind="logistic"]')).toBeInViewport();
  await shot(page, "templates");
});

test("step 3: the GS1 Logistic Label", async ({ page }) => {
  await paste(page, "(00)106141411234567897(02)09506000134376(37)24(10)ABC123");
  await labelKind(page, "a5");
  await page.fill("#opt-from", "Dal Giardino S.p.A.\nVia Roma 1, Milano");
  await page.fill("#opt-to", "Supermarket DC 12");
  await page.selectOption("#opt-logistic-2d", "dl-qrcode");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label A5");
  await shot(label(page).locator(".stage"), "logistic-label");
});

test("printer, RFID and NFC, signature", async ({ page }) => {
  await page.locator("details.printer summary").click();
  await shot(page.locator("details.printer"), "printer");
  await page.locator("details.printer summary").click();
  await page.locator(".add-rows button.link", { hasText: /^\+ \(21\) / }).click();
  await page.fill("#q-21", "S1001");
  await page.selectOption("#epc-prefix", "7");
  await shot(page.locator("details.epc"), "epc");
  await page.locator("details.sign summary").click();
  await page.fill("#sig-name", "Finest Truffle Tapenade");
  await page.fill("#sig-brand", "Dal Giardino");
  await page.getByRole("button", { name: "New key" }).click();
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(page.locator("details.sign .hint.ok")).toContainText("✓ Verified here");
  await shot(page.locator("details.sign"), "signature");
});

test("the RFID Studio: the tag's memory and the RFID printer", async ({ page }) => {
  await page.goto("/#/rfid");
  await paste(page, "(01)09506000134376(21)1001");
  await page.selectOption("#rfid-prefix", "7");
  await expect(page.locator("ol.words li")).toHaveCount(8);
  await shot(page, "rfid-studio");
  await shot(page.locator(".rfid-write"), "rfid-write");
});

test("the RFID Studio in bulk: many tags at once", async ({ page }) => {
  await page.goto("/#/rfid");
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tSerial\n" + Array.from({ length: 12 }, (_, i) => `09506000134376\t${1000 + i}`).join("\n") + "\n09506000134376\t\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await page.selectOption("#rfid-prefix", "7");
  await expect(page.locator(".rfid-many tbody tr")).toHaveCount(4);
  await shot(page.locator(".rfid-many"), "rfid-many");
});

test("in bulk", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await shot(page.locator("section[aria-labelledby='rows-title']"), "bulk-start");
  await page.fill("#rows-paste", "GTIN\tLote\tValidade\n9506000134376\tA1\t31/12/2027\n9506000134352\tA2\t31/02/2028\n" +
    "9506000134377\tA3\t30/06/2028\n\tA4\t30/06/2028\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".report")).toContainText("1 row ready · 3 with errors");
  await shot(page.locator("section[aria-labelledby='rows-title']"), "bulk-report");
  await page.locator("#rows-file").setInputFiles(xlsx);
  await expect(page.locator(".summary")).toContainText("2 rows ready · 2 with errors");
  await page.locator("#gen-pattern").fill("{01}_{10}");
  await page.selectOption("#gen-sheet", "avery-l7163");
  await shot(page.locator(".generate"), "generate");
  await page.selectOption("#seq-kind", "sscc");
  await page.fill("#seq-count", "3");
  await page.fill("#seq-first", "123456789");
  await page.fill("#seq-extension", "1");
  await page.fill("#seq-gcp", "0614141");
  await expect(page.locator(".sequence .hint")).toContainText("106141411234567897 to 106141411234567910");
  await shot(page.locator(".sequence"), "sequence");
});

// The layouts of backlog 1.21: a destination at a time on a phone, a rail and the label beside on a tablet.
test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test("one destination at a time, chosen in the tab bar", async ({ page }) => {
    const bar = page.getByRole("navigation", { name: "Sections" });
    await shot(page, "phone-data");
    // Use: step 2, each choice with a small picture of its symbol (backlog 6.3 c)
    await bar.getByRole("button", { name: "Use" }).click();
    await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
    await answer(page, "Is it scanned in general distribution?", "No");
    await expect(scan(page).locator("img.pic").first()).toBeVisible();
    await page.evaluate(() => {
      const group = document.querySelector(".pick-group")!;
      window.scrollTo(0, group.getBoundingClientRect().top + window.scrollY - 200);
    });
    await shot(page, "phone-use");
    await bar.getByRole("button", { name: "Label" }).click();
    await shot(page, "phone-label");
    await bar.getByRole("button", { name: "Export" }).click();
    await shot(page, "phone-export");
    await bar.getByRole("button", { name: "More" }).click();
    await shot(page, "phone-more");
  });
});

test.describe("on a tablet held horizontally", () => {
  test.use({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  test("the rail, the destination and the label beside it", async ({ page }) => {
    await shot(page, "tablet");
  });
});

test("the studio in Portuguese", async ({ page }) => {
  await page.selectOption("#language", "pt-BR");
  await expect(page.locator("#identify-title")).toContainText("O que o código identifica?");
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "language");
});
