import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

// The editor (ADR 0004, mock-ups of 28 October 2026): what the code identifies on the left, the label redrawn beside
// it as anything changes. On a phone and a tablet (backlog 1.21) the same tests move between the destinations as a
// person would, through the tab bar or the rail (on()).

const require = createRequire(import.meta.url);

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  // The Barcode Studio: the barcode alone, as these tests start (the Label Studio opens on a label, backlog 8.2)
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached(); // behind another destination on a phone
});

const PANES = ["data", "scan", "label", "export", "more"] as const;
/**
 * On a phone or a tablet, the destination that holds what the test does next, tapped in the tab bar or the rail as a
 * person would (backlog 1.21); a computer shows every destination at once. By position: the names change with the
 * language.
 */
async function on(page: Page, pane: (typeof PANES)[number]) {
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(PANES.indexOf(pane)).click();
}

/** Another studio by its address, as a link to it would: the editor and what was typed stay as they were. */
async function toStudio(page: Page, studio: "label" | "barcode") {
  await page.evaluate((to) => (window.location.hash = `#/${to}`), studio);
  await expect(page).toHaveURL(new RegExp(`#/${studio}$`));
}

/** A kind of label (backlog 6.3 g): "A label", then its card; a GS1 Logistic Label's size in the list under them. */
async function labelKind(page: Page, kind: "designer" | "a6" | "a5" | "4x6" | "6x8") {
  // The Label Studio, where the kinds are (backlog 8.2): the editor and what was typed stay as they were. By kind
  // rather than by name: some tests run in another language
  await toStudio(page, "label");
  await page.locator(`.kinds [data-kind="${kind === "designer" ? "designer" : "logistic"}"]`).click();
  if (kind !== "designer") await page.selectOption("#opt-logistic", kind);
}

/** The printer's section opened by its title when it is folded (a print file's download may have opened it already). */
async function openPrinter(page: Page) {
  const section = page.locator("details.printer");
  if (!(await section.evaluate((details) => (details as HTMLDetailsElement).open))) await section.locator("summary").click();
}

/**
 * A print file's button, in the printer's section (backlog 6.3 i): the section opened from the Export bar's Label
 * printer… when it is folded, as a person would.
 */
async function printFile(page: Page, name: string) {
  await on(page, "export");
  const section = page.locator("details.printer");
  if (!(await section.evaluate((details) => (details as HTMLDetailsElement).open))) await page.getByRole("button", { name: "Label printer…" }).click();
  return section.getByRole("button", { name: `Download ${name}`, exact: true });
}

/**
 * An option of the label, its group unfolded first when it is folded (backlog 6.3 b: on a phone each group is folded
 * under its name with a line saying what is set), as a person would.
 */
async function option(page: Page, selector: string) {
  const head = page.locator(`.group.folding:not(.open):has(${selector}) > .group-head`);
  if (await head.count()) await head.click();
  return page.locator(selector);
}

/** A qualifier's value: its row added from the key's qualifiers first if it is not in the list yet (backlog 1.15). */
async function qualifier(page: Page, ai: string, value: string) {
  await on(page, "data");
  if (!(await page.locator(`#q-${ai}`).count())) await page.locator(".add-rows button.link", { hasText: new RegExp(`^\\+ \\(${ai}\\) `) }).click();
  await page.fill(`#q-${ai}`, value);
}

test.afterEach(() => {
  expect(errors, "errors in the page").toEqual([]);
});

test("qualifiers and a decimal attribute go into the URI as typed", async ({ page }) => {
  await qualifier(page, "22", "V1");
  await qualifier(page, "21", "S1001");
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const row = page.locator(".attr").last();
  await row.getByLabel("Attribute (AI)").fill("(3103) NET WEIGHT (kg)");
  await row.getByLabel("Attribute value").fill("0,5");
  await expect(row.locator(".hint")).toContainText("→ In the code: (3103) 000500");
  await expect(page.locator(".uri")).toHaveText(
    "https://id.gs1.org/01/09506000134376/22/V1/10/B42/21/S1001?17=271231&3103=000500",
  );
  await expect(page.locator(".caption")).toContainText("QR code version");
  // The rows' order does not change the path's; (235) is not taken with (21)
  await page.locator(".attr").first().getByRole("button", { name: "Move down" }).click();
  await expect(page.locator(".uri")).toHaveText(
    "https://id.gs1.org/01/09506000134376/22/V1/10/B42/21/S1001?17=271231&3103=000500",
  );
  await qualifier(page, "235", "X1");
  await expect(page.locator(".attr.qualifier", { has: page.locator("#q-235") }).locator(".hint")).toHaveText("Not with (22), (10) and (21): the key takes one or the other.");
  await expect(page.locator(".preview .error")).toContainText("Qualifiers (22) and (235) cannot be used together");
});

// Session 55 (9 November 2026), a reviewer's comment: moving (17) above (10) changed neither a GS1 DataMatrix's data nor
// its text. The rows' order is now the element string's, in the symbol and its text; the URI keeps its own.
test("the rows' order is the element string's, in a GS1 DataMatrix and its text; the URI keeps its own", async ({ page }) => {
  await expect(page.locator(".order-hint")).toContainText("The order of these rows is the element string's");
  await page.locator(".attr").nth(1).getByRole("button", { name: "Move up" }).click();
  await expect(page.locator(".attr").first().getByRole("combobox")).toHaveValue("(17) USE BY or EXPIRY");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?17=271231");
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "No");
  await answer(page, "Is it a regulated healthcare item?", "Yes");
  await answer(page, "Is the code marked directly on the item?", "No");
  await expect(page.locator(".chosen")).toContainText("GS1 DataMatrix · table 6");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134376(17)271231(10)B42", { timeout: 30_000 });
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.filter((f) => f!.startsWith("("))).toEqual(["(01)09506000134376", "(17)271231", "(10)B42"]);
  // Pasted in that order, it stays in that order
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)281130(10)L7");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator(".attr").first().getByRole("combobox")).toHaveValue("(17) USE BY or EXPIRY");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134352(17)281130(10)L7", { timeout: 30_000 });
});

test("a wrong check digit says which it should be", async ({ page }) => {
  await page.fill("#key-value", "09506000134377");
  await expect(page.locator("#key-hint")).toHaveText("The check digit does not match: it should be 6.");
  await on(page, "label");
  await expect(page.locator(".preview .error")).toBeVisible();
});

test("pasted scanner output fills the fields and day 00 is explained", async ({ page }) => {
  await page.fill("#paste", "]d2010950600013435210ABC123{GS}17271200");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator("#key-value")).toHaveValue("09506000134352");
  await expect(page.locator("#q-10")).toHaveValue("ABC123");
  await expect(page.locator(".status")).toContainText("day 00");
});

// The engine named by its release where it checks the data and in About (mock-up A of two, 8 November 2026), so that a
// symbol can be traced to the rules it was checked by; the release is the one the dictionary was made from.
test("the data check and About name the GS1 Barcode Syntax Engine's release, linked to its notes", async ({ page }) => {
  const { release, dictionary } = JSON.parse(readFileSync(new URL("../../../packages/core/src/data/gs1_dictionary.json", import.meta.url), "utf8")) as { release: string; dictionary: string };
  await page.fill("#paste", "(01)09506000134352(10)ABC123(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  const status = page.locator(".status.ok");
  await expect(status).toHaveText(`✓ Checked by the GS1 Barcode Syntax Engine ${release}: 3 element strings.`);
  const link = status.getByRole("link", { name: `GS1 Barcode Syntax Engine ${release}` });
  await expect(link).toHaveAttribute("href", `https://github.com/gs1/gs1-syntax-engine/releases/tag/${release}`);
  await on(page, "more");
  const engine = page.locator("footer.about li", { has: page.getByRole("link", { name: `GS1 Barcode Syntax Engine ${release}` }) });
  await expect(engine).toContainText(`checks element strings and GS1 Digital Link URIs · GS1 Barcode Syntax Dictionary of ${dictionary} · Apache 2.0`);
  await expect(engine.getByRole("link")).toHaveAttribute("href", "https://github.com/gs1/gs1-syntax-engine");
  // In German, the release still in its place
  await page.selectOption("#language", "de");
  await expect(engine).toContainText(`GS1 Barcode Syntax Dictionary vom ${dictionary}`);
  await on(page, "data");
  await expect(status).toHaveText(`✓ Von der GS1 Barcode Syntax Engine ${release} geprüft: 3 Element-Strings.`);
  await expect(status.getByRole("link")).toHaveText(`GS1 Barcode Syntax Engine ${release}`);
});

test("an SSCC gets the logistic tables and no linear barcode", async ({ page }) => {
  await page.fill("#paste", "https://id.gs1.org/00/106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator("#opt-env option")).toHaveText(["Logistic units, SSCC (table 5)", "Direct part marking (table 7)"]);
  await expect(page.locator("#opt-linear")).toHaveCount(0);
  await expect(page.locator(".caption")).toContainText("X 0.743 mm");
});

test("the page fits the screen's width", async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
});

// A long barcode, as a GSRN's DataBar Expanded with a date of birth, once drew the phone's live preview wider than the
// screen, and the tab bar could no longer be tapped.
test("the page fits the screen's width with a long barcode in the live preview", async ({ page }) => {
  await page.fill("#paste", "(8018)950600013435200008(7250)19600115");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator("#key")).toHaveValue("8018");
  // The screen's width, not the window's: a phone widens its window to a page wider than the screen
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await on(page, "scan");
});

test("the EPC asks for a serial number, then writes every format", async ({ page }) => {
  const section = page.locator("details.epc");
  await expect(section.locator(".epc-message")).toHaveText("This key's EPC needs its qualifier (21), such as the serial number.");
  await qualifier(page, "21", "S1001");
  await on(page, "more");
  await page.selectOption("#epc-prefix", "7");
  const kv = section.locator(".kv");
  await expect(kv).toContainText("SGTIN-198");
  // 198 bits, zero-filled to the 16-bit word as a tag holds them: 52 hexadecimal digits
  await expect(kv).toContainText("36364433400d1f69b160c1880000000000000000000000000000");
  await expect(kv).toContainText("urn:epc:tag:sgtin-198:1.9506000.013437.S1001");
  await expect(kv).toContainText("urn:epc:id:sgtin:9506000.013437.S1001");
  await expect(kv).toContainText("https://id.gs1.org/eh36364433400d1f69b160c18800000000000000000000000000 Copy");
  await expect(kv).toContainText("https://id.gs1.org/exNjZEM0ANH2mxYMGIAAAAAAAAAAAAAAAAA");
});

test("EPC+ and EPC++ need no prefix length, and a DSGTIN puts a date of the data first", async ({ page }) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)271231(21)S1001");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "more");
  const section = page.locator("details.epc");
  const kv = section.locator(".kv");
  // Classic, as before: the prefix's length is needed, the list of dates is not offered
  await expect(section.locator(".epc-message")).toHaveText("Choose the company prefix length, or load GS1's GCP length table.");
  await expect(page.locator("#epc-date")).toHaveCount(0);
  await section.getByRole("radio", { name: "EPC+", exact: true }).click();
  await expect(page.locator("#epc-prefix")).toHaveCount(0);
  await expect(page.locator("#gcp-file")).toHaveCount(0);
  await expect(kv).toContainText("SGTIN+");
  await expect(kv).toContainText("F7109506000134352654B5D34D40");
  await expect(kv).toContainText("https://id.gs1.org/01/09506000134352/21/S1001");
  await expect(kv).not.toContainText("urn:epc");
  await section.getByRole("radio", { name: "EPC++" }).click();
  await expect(section).toContainText("EPC+ with the GS1 Digital Link URI's hostname, id.gs1.org.");
  await expect(kv).toContainText("SGTIN++");
  await expect(kv).toContainText("FD109506000134352654B5D34D62A0CFCD8DC000");
  // The expiry date of the data, before the GTIN: a DSGTIN, and its URI carries the date
  await expect(page.locator("#epc-date option")).toHaveText(["None (SGTIN)", "Expiration date (17) — DSGTIN"]);
  await page.selectOption("#epc-date", "17");
  await expect(kv).toContainText("DSGTIN++");
  await expect(kv).toContainText("FC14379F09506000134352654B5D34D62A0CFCD8DC00");
  await expect(kv).toContainText("https://id.gs1.org/01/09506000134352/21/S1001?17=271231");
  // The NFC tag is offered the URI only: the compressed link is for the classic schemes
  await expect(section).not.toContainText("The link for NFC (EPC, hexadecimal)");
  await section.getByRole("radio", { name: "Classic" }).click();
  await expect(page.locator("#epc-prefix")).toBeVisible();
});

test("the data's other element strings follow an EPC+ (+AIDC data) and come back when it is pasted", async ({ page }) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)271231(10)ABC123(3103)000500(21)S1001");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "more");
  const section = page.locator("details.epc");
  const kv = section.locator(".kv");
  await section.getByRole("radio", { name: "EPC+", exact: true }).click();
  await expect(kv).toContainText("106 bits, 7 words of the tag's EPC memory");
  // Offered for what table F can write and the EPC does not carry: the batch, the expiry and the weight, not the serial
  await expect(section.locator(".epc-aidc .hint")).toHaveText("After the EPC: (17) (10) (3103).");
  await section.getByLabel("The data's other element strings after the EPC (+AIDC data)").check();
  await expect(kv).toContainText("206 bits, 13 words of the tag's EPC memory");
  await expect(kv).toContainText("F7909506000134352654B5D34D45CDE7C409AAF048CC40C007D0");
  await expect(kv).toContainText("https://id.gs1.org/01/09506000134352/10/ABC123/21/S1001?17=271231&3103=000500");
  // As a DSGTIN the expiry goes into the EPC and no longer after it
  await page.selectOption("#epc-date", "17");
  await expect(section.locator(".epc-aidc .hint")).toHaveText("After the EPC: (10) (3103).");
  // Past the 496 bits of the largest EPC memory, said
  await on(page, "data");
  await page.fill("#paste", `(01)09506000134352(21)S1001(91)${"a!".repeat(45)}`);
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "more");
  await section.getByLabel("The data's other element strings after the EPC (+AIDC data)").check();
  await expect(kv).toContainText("More than the 496 bits (31 words) an EPC memory can hold.");
  // Pasted back in step 1, every element string returns
  await on(page, "data");
  await page.fill("#paste", "F7909506000134352654B5D34D45CDE7C409AAF048CC40C007D0");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator("#key-value")).toHaveValue("09506000134352");
  await expect(page.locator("#q-10")).toHaveValue("ABC123");
  await expect(page.locator("#q-21")).toHaveValue("S1001");
  await expect(page.locator(".attr")).toHaveCount(4);
});

test("an EPC pasted fills in the data, classic or new", async ({ page }) => {
  const paste = async (text: string) => {
    await page.fill("#paste", text);
    await page.getByRole("button", { name: "Fill in" }).click();
  };
  // TDS E.1's SGTIN-96, as an RFID reader gives it
  await paste("3074257BF7194E4000001A85");
  await expect(page.locator("#key-value")).toHaveValue("80614141123458");
  await expect(page.locator("#q-21")).toHaveValue("6789");
  await expect(page.locator("#paste")).toHaveValue("");
  // A DSGTIN++: the date comes back as data
  await paste("FC14379F09506000134352654B5D34D62A0CFCD8DC00");
  await expect(page.locator("#key-value")).toHaveValue("09506000134352");
  await expect(page.locator("#q-21")).toHaveValue("S1001");
  await expect(page.locator(".attr").nth(1).getByRole("combobox")).toHaveValue("(17) USE BY or EXPIRY");
  // An SSCC-96 in lower case with spaces
  await paste("3114 257b f442 f697 1500 0000");
  await expect(page.locator("#key")).toHaveValue("00");
  await expect(page.locator("#key-value")).toHaveValue("106141411234567897");
  // A tag URI and a pure identity URI
  await paste("urn:epc:tag:sgtin-198:1.9506000.013437.S1001");
  await expect(page.locator("#key-value")).toHaveValue("09506000134376");
  await expect(page.locator("#q-21")).toHaveValue("S1001");
  await paste("urn:epc:id:sgln:9506000.13437.7");
  await expect(page.locator("#key")).toHaveValue("414");
  await expect(page.locator("#q-254")).toHaveValue("7");
  await paste("urn:epc:id:sgtin:9506000.01343.1");
  await expect(page.locator(".paste .hint")).toHaveText("This URI is not an EPC as the EPC Tag Data Standard writes it.");
  // Hexadecimal that is no EPC
  await paste("FF00000000000000000000000000");
  await expect(page.locator(".paste .hint")).toHaveText("This hexadecimal is not an EPC as the EPC Tag Data Standard writes it.");
  await expect(page.locator("#paste")).toHaveValue("FF00000000000000000000000000");
});

test("GS1's GCP length table gives the prefix's length and stays in the browser", async ({ page }) => {
  await qualifier(page, "21", "S1001");
  await expect(page.locator("details.epc .epc-message")).toHaveText(
    "Choose the company prefix length, or load GS1's GCP length table.",
  );
  await on(page, "more");
  await page.setInputFiles("#gcp-file", {
    name: "GCPPrefixFormatList.xml",
    mimeType: "application/xml",
    buffer: Buffer.from(
      '<?xml version="1.0"?><GCPPrefixFormatList date="2026-09-17T11:04:36.316Z">' +
        '<entry prefix="950" gcpLength="7"/><entry prefix="9506" gcpLength="9"/></GCPPrefixFormatList>',
    ),
  });
  await expect(page.locator("details.epc .gcp .hint")).toContainText("GS1's list of 2026-09-17 loaded: 2 prefixes");
  await expect(page.locator("details.epc")).toContainText("A company prefix of 9 digits, from GS1's list of 2026-09-17.");
  await expect(page.locator("details.epc .kv")).toContainText("urn:epc:id:sgtin:950600013.0437.S1001");
  await page.reload();
  await expect(page.locator("details.epc .gcp .hint")).toContainText("GS1's list of 2026-09-17: 2 prefixes, kept in this browser.");
});

test("the label downloads as SVG, PNG, PDF, EPS and zip, named after the key", async ({ page }) => {
  const name = "dl-qrcode_01_09506000134376_10_B42";
  const files: [RegExp, string, number[]][] = [
    [/^Download SVG$/, `${name}.svg`, [0x3c, 0x3f, 0x78, 0x6d, 0x6c]], // <?xml
    [/^PNG \(616 dpi\)$/, `${name}.png`, [0x89, 0x50, 0x4e, 0x47]],
    [/^PDF$/, `${name}.pdf`, [0x25, 0x50, 0x44, 0x46]], // %PDF
    [/^EPS$/, `${name}.eps`, [0x25, 0x21, 0x50, 0x53]], // %!PS
    [/^Zip of all$/, `${name}.zip`, [0x50, 0x4b, 0x03, 0x04]],
  ];
  await on(page, "export");
  for (const [button, file, signature] of files) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
    expect(download.suggestedFilename()).toBe(file);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect([...Buffer.concat(chunks).subarray(0, signature.length)]).toEqual(signature);
    // The browser's own deflate wrote the zip: every entry's CRC checked by Info-ZIP's unzip.
    if (file.endsWith(".zip")) {
      expect(execFileSync("unzip", ["-tq", (await download.path())!], { encoding: "utf8" })).toContain("No errors");
      expect(execFileSync("unzip", ["-Z1", (await download.path())!], { encoding: "utf8" }).split("\n").filter(Boolean))
        .toEqual([`${name}.svg`, `${name}.png`, `${name}.pdf`, `${name}.eps`, "README.txt"]);
    }
  }
});

test("GS1 QR Code is not offered beside the QR code with a GS1 Digital Link URI", async ({ page }) => {
  const symbols = await page.locator("#opt-symbol option").allTextContents();
  expect(symbols).toContain("QR code (GS1 Digital Link)");
  expect(symbols).not.toContain("GS1 QR Code");
});

// Step 2, where the code is scanned (backlog 1.2, mock-up B of 29 October 2026): the decision tree's questions, the
// table they lead to, and the symbols it allows for the data, the recommended one drawn.
async function answer(page: Page, question: string, value: "Yes" | "No") {
  await on(page, "scan");
  await page.getByRole("group", { name: question }).getByRole("button", { name: value }).click();
}

test("at a retail till, a batch and a date: the EAN-13 with a QR code beside it, from table 1", async ({ page }) => {
  const step = page.locator("section[aria-labelledby='scan-title']");
  await expect(step).toContainText("The GTIN already answers 2 questions of the tree");
  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await answer(page, "Is it scanned in general distribution?", "No");
  await expect(step.locator(".table-box")).toContainText("Symbol specification table 1");
  await expect(step.getByRole("radio", { checked: true })).toContainText("EAN-13, with a QR code (GS1 Digital Link) beside it");
  await expect(page.locator(".chosen")).toContainText("EAN-13 with a QR code (GS1 Digital Link) beside it · table 1");
  await expect(page.locator("#opt-symbol")).toHaveCount(0);
  await expect(page.locator("#opt-env")).toHaveCount(0);
  await expect(page.locator(".caption")).toContainText("label 71.8 × 32.7 mm");
  await expect(step).toContainText("Not for this data: UPC-A (carries a GTIN-12)");

  await step.getByRole("radio", { name: /^EAN-13 alone/ }).click();
  await expect(page.locator(".caption")).toContainText("EAN-13");
  await expect(page.locator(".caption")).not.toContainText("QR code");
  // GS1 DataBar Expanded carries a fixed measure item's GTIN alone at a till (section 2.1.3).
  await step.getByRole("radio", { name: /^GS1 DataBar Expanded alone/ }).click();
  await expect(page.locator(".caption")).toContainText("GS1 DataBar Expanded · bars 11.23 mm · X 0.330 mm");
  await expect(page.locator(".preview svg path[aria-label]")).toHaveAttribute("aria-label", "(01)09506000134376");
});

// On a phone step 2 is a tab of its own, the label out of sight: a small picture of each choice (backlog 6.3 c, the
// usability study's recommendation), drawn from the data of step 1. Each picture is read back by ZXing, drawn large in
// a page of its own as the browser draws it.
async function readPicture(page: Page, src: string) {
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  const wasmBinary = readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm")).buffer as ArrayBuffer;
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
  const view = await page.context().newPage();
  await view.setContent(`<body style="margin:0;background:#fff"><img style="width:1200px;padding:40px;background:#fff" src="${src}"></body>`);
  const png = await view.locator("img").screenshot();
  await view.close();
  const results = await readBarcodes(new Blob([new Uint8Array(png)], { type: "image/png" }), { formats: [], tryHarder: true, maxNumberOfSymbols: 4 });
  return results.map((r) => `${r.symbologyIdentifier} ${r.text}`).sort();
}

test("on a phone each choice of step 2 shows its symbol, drawn from the data and read back", async ({ page }, info) => {
  const step = page.locator("section[aria-labelledby='scan-title']");
  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await answer(page, "Is it scanned in general distribution?", "No");
  const choices = step.getByRole("radio");
  await expect(choices.first()).toContainText("EAN-13, with a QR code (GS1 Digital Link) beside it");
  if (!info.project.name.includes("phone")) {
    // A computer and a tablet keep the label in view beside step 2: no pictures
    await expect(step.locator("img.pic")).toHaveCount(0);
    return;
  }
  // Every choice that can be picked has its picture; those not drawn have none
  for (const radio of await choices.all()) {
    await expect(radio.locator("img.pic")).toHaveCount((await radio.isDisabled()) ? 0 : 1);
  }
  const picture = (name: RegExp) => step.getByRole("radio", { name }).locator("img.pic").getAttribute("src");
  const both = await readPicture(page, (await picture(/^EAN-13, with a QR code/))!);
  expect(both).toHaveLength(2);
  expect(both[0]).toBe("]E0 9506000134376");
  expect(both[1]).toMatch(/^]Q1 https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231$/);
  expect(await readPicture(page, (await picture(/^EAN-13 alone/))!)).toEqual(["]E0 9506000134376"]);
  expect(await readPicture(page, (await picture(/^GS1 DataBar Omnidirectional alone/))!)).toEqual(["]e0 (01)09506000134376"]);
  // The picture follows the data: a new batch is drawn in the QR code
  await on(page, "data");
  await page.fill("#q-10", "C77");
  await on(page, "scan");
  expect((await readPicture(page, (await picture(/^EAN-13, with a QR code/))!))[1]).toContain("/10/C77");
  // The picture is for the eye: the choice is still named by its text alone
  await expect(step.getByRole("radio", { name: /^EAN-13 alone/ }).locator("img.pic")).toHaveAttribute("alt", "");
  expect(errors).toEqual([]);
});

// Until step 2 is answered, a line over the label says the symbol is the default one and leads to step 2 (backlog 6.3 d,
// mock-up A of two); step 2 says plainly how to start its answers again, and that choosing the symbol yourself keeps
// them (6.3 e).
test("until step 2 is answered the label says its symbol is the default one; step 2's answers cleared or kept", async ({ page }) => {
  const step = page.locator("section[aria-labelledby='scan-title']");
  const line = page.locator(".by-default");
  await on(page, "label");
  await expect(line).toBeVisible();
  await expect(line).toContainText("The symbol by default: QR code (GS1 Digital Link). Answer step 2, Where is it scanned?");
  await line.getByRole("link", { name: "Go to step 2" }).click();
  await expect(page.locator("#scan-title")).toBeInViewport();
  await expect(step.getByRole("button", { name: "Clear the answers" })).toHaveCount(0);
  await expect(step).not.toContainText("Your answers are kept");

  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await answer(page, "Is it scanned in general distribution?", "No");
  await expect(step.getByRole("radio", { checked: true })).toContainText("EAN-13, with a QR code (GS1 Digital Link) beside it");
  await expect(line).toHaveCount(0);
  await expect(step).toContainText("Your answers are kept and come back with Back to the guided choice.");

  // Choosing the symbol yourself sets the answers aside, and the label's line stays away; back, they are there again
  await step.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await expect(line).toHaveCount(0);
  await step.getByRole("button", { name: "Back to the guided choice" }).click();
  await expect(step.locator(".table-box")).toContainText("Symbol specification table 1");

  // Cleared: the first question again, no table, no choice, and the line over the label back
  await step.getByRole("button", { name: "Clear the answers" }).click();
  await expect(step.locator(".table-box")).toHaveCount(0);
  await expect(step.getByRole("radio")).toHaveCount(0);
  await expect(step.getByRole("group", { name: "Is it scanned at a general retail point of sale?" }).getByRole("button", { pressed: true })).toHaveCount(0);
  await expect(step.getByRole("button", { name: "Clear the answers" })).toHaveCount(0);
  await on(page, "label");
  await expect(line).toBeVisible();
  // The symbol chosen by hand before any answer: no line either
  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await step.getByRole("button", { name: "Clear the answers" }).click();
  await step.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await expect(page.locator("#label-title")).toBeVisible();
  await expect(line).toHaveCount(0);
  await on(page, "scan");
  await step.getByRole("button", { name: "Back to the guided choice" }).click();
  await on(page, "label");
  await expect(line).toBeVisible();
  // A label of one's own sizes its barcodes itself: no line over it
  await labelKind(page, "designer");
  await expect(line).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the tour points out the steps and the main buttons one at a time, beside each, and gives the focus back", async ({ page }) => {
  // On a computer from the header's button; on a phone or a tablet from More, pointing at the destinations' bar (backlog 6.4)
  const tabbed = await page.locator("nav.tabs").isVisible();
  const stops = tabbed
    ? ["tab-data", "tab-scan", "tab-label", "tab-export", "mode", "assistant", "start-over", "tab-more"]
    : ["data", "scan", "label", "options", "export", "mode", "assistant", "work", "tour"];
  await on(page, "more");
  const opener = page.getByRole("button", { name: tabbed ? "Take the tour" : "Tour", exact: true });
  await opener.click();
  const card = page.getByRole("dialog", { name: tabbed ? "Data: what the code identifies" : "1. What the code identifies" });
  await expect(card).toBeVisible();
  const view = page.viewportSize()!;
  const seen: string[] = [];
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stop);
    await expect(page.locator(".tour-card")).toContainText(`${i + 1} of ${stops.length}`);
    seen.push(stop);
    const target = page.locator(`[data-tour="${stop}"]`).first();
    await expect(target).toBeVisible();
    // On a phone or a tablet, the destination pointed at is the one shown behind
    if (tabbed) await expect(page.locator(".app")).toHaveAttribute("data-tab", ["data", "scan", "label", "export", "data", "data", "data", "more"][i]!);
    await expect(page.locator(".tour-card .btn.primary")).toBeFocused();
    // The ring around what is shown, as far as it is in the window; the card whole in the window and beside it
    await expect(async () => {
      const t = (await target.boundingBox())!;
      const ring = (await page.locator(".tour-ring").boundingBox())!;
      const box = (await page.locator(".tour-card").boundingBox())!;
      const top = Math.max(0, t.y);
      const bottom = Math.min(view.height, t.y + t.height);
      expect(ring.x).toBeLessThanOrEqual(Math.max(0, t.x) + 1);
      expect(ring.y).toBeLessThanOrEqual(top + 1);
      expect(ring.x + ring.width).toBeGreaterThanOrEqual(Math.min(view.width, t.x + t.width) - 1);
      expect(ring.y + ring.height).toBeGreaterThanOrEqual(bottom - 1);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      const apart = box.x >= ring.x + ring.width || box.x + box.width <= ring.x || box.y >= ring.y + ring.height || box.y + box.height <= ring.y;
      expect(apart).toBe(true);
    }).toPass({ timeout: 3000 });
    if (i === 1) {
      // Back, and a press on In bulk behind the dimmed page, which does nothing
      await page.locator(".tour-card").getByRole("button", { name: "Back" }).click();
      await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stops[0]!);
      const bulk = page.locator("header.top .mode button").nth(1);
      const at = (await bulk.boundingBox())!;
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await expect(bulk).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stops[0]!);
      await page.locator(".tour-card").getByRole("button", { name: "Next" }).click();
      await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stops[1]!);
    }
    if (i < stops.length - 1) await page.locator(".tour-card").getByRole("button", { name: "Next" }).click();
  }
  expect(seen).toEqual(stops);
  await expect(page.locator(".tour-card").getByRole("button", { name: "Skip the tour" })).toHaveCount(0);
  await page.locator(".tour-card").getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".tour-card")).toHaveCount(0);
  await expect(page.locator(".tour-ring")).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Escape closes it at any stop, and Skip the tour too; the arrow keys move between stops
  await opener.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stops[1]!);
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".tour-card")).toHaveAttribute("data-stop", stops[0]!);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour-card")).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await page.locator(".tour-card").getByRole("button", { name: "Skip the tour" }).click();
  await expect(page.locator(".tour-card")).toHaveCount(0);
});

test("the tour reads in the page's language, and in bulk it still points at step 1", async ({ page }) => {
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await page.getByRole("button", { name: "Em lote" }).click();
  const tabbed = await page.locator("nav.tabs").isVisible();
  await on(page, "more");
  await page.getByRole("button", { name: tabbed ? "Fazer o tour guiado" : "Tour guiado", exact: true }).click();
  await expect(page.getByRole("dialog", { name: tabbed ? "Dados: o que o código identifica" : "1. O que o código identifica" })).toBeVisible();
  await expect(page.locator(".tour-card")).toContainText(tabbed ? "1 de 8" : "1 de 9");
  await expect(page.locator(".tour-card")).toContainText("Pular o tour");
  await expect(page.locator("[data-tour=data] section[aria-labelledby='rows-title']")).toHaveCount(1);
});

test("an SSCC in distribution: GS1-128 at table 5's sizes and bar height", async ({ page }) => {
  await page.fill("#paste", "https://id.gs1.org/00/106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  const step = page.locator("section[aria-labelledby='scan-title']");
  await expect(step).toContainText("The SSCC already answers 4 questions");
  await answer(page, "Is it scanned in general distribution?", "Yes");
  await answer(page, "Is it a tobacco product under the EU traceability regulation?", "No");
  await expect(step).toContainText("The SSCC already answers 5 questions of the tree: not an asset, document or location; " +
    "not a service relationship (GSRN); not sold at a retail till; not sold in a pharmacy; a logistic unit.");
  await expect(step.getByRole("radio", { checked: true })).toContainText("GS1-128");
  await expect(page.locator(".caption")).toHaveText("GS1-128 · bars 31.75 mm · X 0.495 mm · label 89.1 × 37.6 mm at 100 % · 156 modules wide · 21 characters encoded (FNC1 included)");
  await expect(page.locator("#opt-size option")).toHaveText([
    "100 % (X 0.495 mm, recommended)", "120 % (X 0.594 mm)", "150 % (X 0.743 mm)",
  ]);
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(download.suggestedFilename()).toBe("gs1-128_00_106141411234567897.zpl");
  // In TSPL too: an SSCC alone as EAN128, its 20 digits with the check digit, and the studio's text below
  await openPrinter(page);
  await page.selectOption("#prn-profile", "tspl-203");
  const [tspl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "TSPL (203 dpi)")).click()]);
  expect(tspl.suggestedFilename()).toBe("gs1-128_00_106141411234567897.prn");
  const tsplFile = readFileSync((await tspl.path())!, "utf8");
  expect(tsplFile).toMatch(/^BARCODE \d+,\d+,"EAN128",\d+,0,0,4,4,"00106141411234567897"\r$/m);
  expect(tsplFile).toMatch(/^TEXT \d+,\d+,"\d",0,\d+,\d+,2,"\(00\)106141411234567897"\r$/m);
  await page.selectOption("#prn-profile", "zpl-203");
  await on(page, "label");
  await (await option(page, "#opt-size")).selectOption("150");
  await expect(page.locator(".caption")).toContainText("GS1-128 · bars 31.75 mm · X 0.743 mm");
  await expect(page.locator(".preview svg path[aria-label]")).toHaveAttribute("aria-label", "(00)106141411234567897");
  // Wider than a four-inch printer prints (backlog 3.1)
  await on(page, "export");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("mm wide; Any ZPL printer, 203 dpi, 104 mm prints 104 mm");
});

test("choosing the symbol yourself starts from the guided choice and can go back", async ({ page }) => {
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "No");
  await answer(page, "Is it a regulated healthcare item?", "Yes");
  await answer(page, "Is the code marked directly on the item?", "No");
  await expect(page.locator(".chosen")).toContainText("GS1 DataMatrix · table 6");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await expect(page.locator("#opt-symbol")).toHaveValue("gs1-datamatrix");
  await expect(page.locator("#opt-env")).toHaveValue("healthcare");
  await page.getByRole("button", { name: "Back to the guided choice" }).click();
  await expect(page.locator(".chosen")).toContainText("GS1 DataMatrix · table 6");
});

// Item 1.3: ITF-14, GS1-128 and GS1 DataBar laid out as the General Specifications place them.
test("a case in general distribution: ITF-14 with its bearer bars and digits, at table 2's sizes", async ({ page }) => {
  await page.fill("#paste", "(01)19506000134373");
  await page.getByRole("button", { name: "Fill in" }).click();
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "Yes");
  await answer(page, "Is it a tobacco product under the EU traceability regulation?", "No");
  await answer(page, "Is it a regulated healthcare item not sold at retail?", "No");
  await expect(page.locator(".chosen")).toContainText("ITF-14 · table 2");
  await expect(page.locator(".caption")).toHaveText("ITF-14 · bars 31.75 mm · X 0.495 mm · label 81.2 × 47.3 mm at 100 % · 120.5 modules wide · 14 characters encoded");
  await expect(page.locator(".preview svg path[aria-label]")).toHaveAttribute("aria-label", "19506000134373");
  await expect(page.locator("#opt-bearer option")).toHaveText([
    "A frame, 4.83 mm (any printing; needed with printing plates)", "Top and bottom, 2X (printing without plates: thermal, laser)",
  ]);
  await on(page, "label");
  await (await option(page, "#opt-bearer")).selectOption("bars");
  await expect(page.locator(".caption")).toContainText("label 71.5 × 39.6 mm at 100 %");
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF", exact: true }).click()]);
  expect(download.suggestedFilename()).toBe("itf14_01_19506000134373.pdf");
  // The ZPL draws the same bearer bars with ^GB, and the digits below them.
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const text = readFileSync((await zpl.path())!, "utf8");
  expect(text).toContain("^BY4,3.0,257^B2N,257,N,N,N^FD19506000134373^FS"); // 31.75 mm: 257 dots
  expect(text.match(/\^GB\d+,8,8\^FS/g)).toHaveLength(2);
  expect(text).toContain("^FD19506000134373^FS");
});

test("a case's GTIN at a retail till: GS1 DataBar Omnidirectional; with a batch, two symbols to choose from", async ({ page }) => {
  await page.fill("#paste", "(01)19506000134373");
  await page.getByRole("button", { name: "Fill in" }).click();
  await answer(page, "Is it scanned at a general retail point of sale?", "Yes");
  await answer(page, "Is it scanned in general distribution?", "No");
  await expect(page.locator(".chosen")).toContainText("GS1 DataBar Omnidirectional · table 1");
  await expect(page.locator(".caption")).toContainText("GS1 DataBar Omnidirectional · bars 15.19 mm · X 0.330 mm");
  // ^BR prints it 33 modules high; table 1 asks for 46: the ZPL is refused, with the reason.
  await on(page, "export");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("^BR prints GS1 DataBar Omnidirectional 33 modules high");
  await qualifier(page, "10", "B42");
  const step = page.locator("section[aria-labelledby='scan-title']");
  await expect(step).toContainText(
    "This data needs two symbols: GS1 DataBar Omnidirectional with a QR code (GS1 Digital Link) beside it.");
  await expect(page.locator(".preview .error")).toContainText("This data needs two symbols");
  await on(page, "scan");
  await step.getByRole("radio", { name: /^GS1 DataBar Stacked Omnidirectional/ }).click();
  await expect(page.locator(".caption")).toContainText("GS1 DataBar Stacked Omnidirectional · bars 31.37 mm");
});

test("choosing ITF-14 yourself offers the key's scanning environments whose table allows it", async ({ page }) => {
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("itf14");
  const environments = await page.locator("#opt-env").evaluate((select: HTMLSelectElement) => [...select.options].map((o) => o.value));
  expect(environments).toEqual(["distribution", "pharmacy", "pharmacy-gd", "healthcare", "other"]);
  await expect(page.locator(".preview .error")).toContainText("ITF-14 carries the GTIN alone");
});

// Item 1.6 (mock-up A of 29 October 2026): the preview at real size with rulers, the screen's calibration, the scan test.
test("the scan test reads the label back as intended, with ZXing in the browser", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231", { timeout: 30_000 });
  // An ITF-14 with its bearer bars, from step 2.
  await on(page, "data");
  await page.fill("#paste", "(01)19506000134373");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator(".scan-result")).toHaveText("Reads the label back with ZXing, here in the browser.");
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "Yes");
  await answer(page, "Is it a tobacco product under the EU traceability regulation?", "No");
  await answer(page, "Is it a regulated healthcare item not sold at retail?", "No");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]I1 19506000134373", { timeout: 30_000 });
  // Nothing leaves the browser: the reader and its WebAssembly come from the application.
  expect(requests.filter((url) => !url.startsWith("http://localhost:4173/") && !url.startsWith("blob:"))).toEqual([]);
});

test("at real size the label is drawn between rulers in millimetres, at the screen's calibration", async ({ page }) => {
  await on(page, "label");
  await page.getByRole("button", { name: "Real size" }).click();
  const symbol = page.locator(".real .symbol");
  // 32.6 mm wide at 96 CSS pixels an inch.
  const box = await symbol.boundingBox();
  expect(box!.width).toBeCloseTo((32.6 * 96) / 25.4, 0);
  await expect(page.locator(".real .ruler")).toHaveCount(2);
  await page.getByRole("button", { name: "Calibrate the screen" }).click();
  await page.locator("#calibrate").fill("5");
  expect((await page.locator(".card-bar").boundingBox())!.width).toBeCloseTo(53.98 * 5, 0); // a card's short side
  // At the slider's maximum the bar still fits its box, across the label's card (backlog 1.10 c); − and + fine-tune.
  if (page.viewportSize()!.width > 900) expect(Number(await page.locator("#calibrate").getAttribute("max"))).toBe(7);
  const top = Number(await page.locator("#calibrate").getAttribute("max")); // 7, or less where 7 does not fit
  await page.locator("#calibrate").fill(String(top));
  const bar = (await page.locator(".card-bar").boundingBox())!;
  const frame = (await page.locator(".calibration").boundingBox())!;
  expect(bar.width).toBeCloseTo(53.98 * top, 0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(frame.x + frame.width);
  await expect(page.getByRole("button", { name: "Longer" })).toBeDisabled();
  await page.getByRole("button", { name: "Shorter" }).click();
  expect((await page.locator(".card-bar").boundingBox())!.width).toBeCloseTo(53.98 * (top - 0.01), 1);
  await page.locator("#calibrate").fill("5");
  expect((await symbol.boundingBox())!.width).toBeCloseTo(32.6 * 5, 0);
  // Kept in this browser.
  await page.reload();
  await on(page, "label");
  await page.getByRole("button", { name: "Real size" }).click();
  expect((await page.locator(".real .symbol").boundingBox())!.width).toBeCloseTo(32.6 * 5, 0);
  await page.getByRole("button", { name: "Calibrate the screen" }).click();
  await page.getByRole("button", { name: "Reset" }).click();
  expect((await page.locator(".real .symbol").boundingBox())!.width).toBeCloseTo((32.6 * 96) / 25.4, 0);
  await page.getByRole("button", { name: "Fit" }).click();
  await expect(page.locator(".real")).toHaveCount(0);
});

// The rest of item 1.5: prepress.
test("a bar width reduction narrows the bars of a linear symbol; a PNG at a chosen resolution, in the zip too", async ({ page }) => {
  await expect(page.locator("#opt-reduction")).toHaveCount(0); // a QR code alone has no bars
  await on(page, "label");
  await (await option(page, "#opt-linear")).selectOption("auto");
  await (await option(page, "#opt-reduction")).selectOption("0.02");
  await expect(page.locator(".preview svg desc")).toContainText("bars reduced by 0.020 mm (bar width reduction)");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  // The resolution beside the PNG's button (backlog 6.3 h)
  await on(page, "export");
  await page.getByRole("button", { name: "PNG options" }).click();
  const resolutions = page.getByRole("menu", { name: "PNG resolution (the choice is kept)" });
  await expect(resolutions.getByRole("menuitemradio").nth(1)).toHaveText("300 dpi — 6 pixels a module, X 0.508 mm");
  await resolutions.getByRole("menuitemradio", { name: /^300 dpi/ }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PNG (300 dpi)" }).click()]);
  const png = readFileSync((await download.path())!);
  // pHYs: 11811 pixels a metre, 300 dpi.
  const at = png.indexOf("pHYs");
  expect(png.readUInt32BE(at + 4)).toBe(11811);
  // The zip's PNG is the same file, and its README says what it prints at.
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Zip of all" }).click()]);
  const zipped = execFileSync("unzip", ["-p", (await zip.path())!, "dl-qrcode_01_09506000134376_10_B42.png"]);
  expect(zipped.equals(png)).toBe(true);
  expect(execFileSync("unzip", ["-p", (await zip.path())!, "README.txt"], { encoding: "utf8" }))
    .toContain("PNG: 300 dpi, 6 pixels a module, so it prints at X = 0.508 mm, ");
});

// Backlog 6.3 (h), the owner's comments of 11 November 2026: each file's options beside its button, a split button.
test("the PNG's and the SVG's options open from an arrow beside their buttons, are kept, and close on Escape or a press elsewhere", async ({ page }, info) => {
  await on(page, "label");
  await expect(page.locator("#opt-png")).toHaveCount(0);
  await expect(page.locator("#opt-hritext")).toHaveCount(0);
  await on(page, "export");
  // The PNG: the choice made marked, the arrow keys move, Escape gives the focus back to the arrow
  const arrow = page.getByRole("button", { name: "PNG options" });
  await expect(arrow).toHaveAttribute("aria-expanded", "false");
  await arrow.click();
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  const menu = page.getByRole("menu", { name: "PNG resolution (the choice is kept)" });
  const items = menu.getByRole("menuitemradio");
  await expect(items).toHaveText([
    "At the label's size (616 dpi)",
    "300 dpi — 6 pixels a module, X 0.508 mm",
    "600 dpi — 12 pixels a module, X 0.508 mm",
    "1200 dpi — 23 pixels a module, X 0.487 mm",
  ]);
  await expect(items.first()).toHaveAttribute("aria-checked", "true");
  await expect(items.first()).toBeFocused();
  if (info.project.name === "phone") {
    // A sheet from the bottom of the screen on a phone
    const box = (await menu.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
    expect(box.width).toBeCloseTo(page.viewportSize()!.width, 0);
  }
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(2)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(arrow).toBeFocused();
  // Enter chooses; the button says the resolution and downloads at it
  await arrow.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("button", { name: "PNG (300 dpi)", exact: true })).toBeVisible();
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PNG (300 dpi)", exact: true }).click()]);
  const bytes = readFileSync((await png.path())!);
  expect(bytes.readUInt32BE(bytes.indexOf("pHYs") + 4)).toBe(11811);
  // A press elsewhere closes it without choosing
  await arrow.click();
  await expect(menu.getByRole("menuitemradio", { name: /^300 dpi/ })).toHaveAttribute("aria-checked", "true");
  await page.locator("h2.pane-title, .exportbar > b").locator("visible=true").first().click();
  await expect(menu).toHaveCount(0);
  // The SVG: outlines, or text that a drawing program edits
  const svgFile = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG", exact: true }).click()]);
    return readFileSync((await file.path())!, "utf8");
  };
  expect(await svgFile()).not.toContain("<text");
  await page.getByRole("button", { name: "SVG options" }).click();
  const svgMenu = page.getByRole("menu", { name: "The human readable text in the SVG" });
  await expect(svgMenu.getByRole("menuitemradio")).toHaveText([
    "Outlinesno font needed: prints the same in any program",
    "Texteditable in a drawing program; needs the Liberation Sans and OCR-B fonts",
  ]);
  await svgMenu.getByRole("menuitemradio", { name: /^Text/ }).click();
  expect(await svgFile()).toContain("font-family=\"'Liberation Sans'");
});

// Backlog 6.3 (i), the owner's comment of 11 November 2026: one button to the printer's section, which has the downloads.
test("Label printer… opens the printer's section and brings it into view; the print files are downloaded there", async ({ page }) => {
  await on(page, "export");
  const bar = page.locator(".exportbar");
  await expect(bar.getByRole("button", { name: /ZPL/ })).toHaveCount(0);
  const section = page.locator("details.printer");
  await expect(section).not.toHaveAttribute("open", "");
  await bar.getByRole("button", { name: "Label printer…" }).click();
  await expect(section).toHaveAttribute("open", "");
  await expect(section.locator("summary")).toBeFocused();
  await expect(section.locator("summary")).toBeInViewport();
  const [zpl] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Download ZPL (203 dpi)" }).click()]);
  expect(zpl.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42.zpl");
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^BQN,2,");
  const [template] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "ZPL template" }).click()]);
  expect(template.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42-template.zpl");
  // The button follows the profile's language; folded again, the bar's button opens it again
  await page.selectOption("#prn-profile", "epl2-203");
  await expect(section.getByRole("button", { name: "Download EPL2 (203 dpi)" })).toBeVisible();
  await expect(section.getByRole("button", { name: "ZPL template" })).toHaveCount(0);
  await section.locator("summary").click();
  await expect(section).not.toHaveAttribute("open", "");
  await bar.getByRole("button", { name: "Label printer…" }).click();
  await expect(section).toHaveAttribute("open", "");
});

// Backlog 6.3 (j), the owner's comment of 11 November 2026: the linear barcode's two options in one group, said plainly.
test("the linear barcode's size and bar width reduction in one group, each reduction with its share of the X and a ? that says what it is for", async ({ page }) => {
  await on(page, "label");
  await expect(page.locator("#opt-reduction")).toHaveCount(0); // a QR code alone has no bars
  await (await option(page, "#opt-linear")).selectOption("auto");
  // Its group: framed on a computer and a tablet, folded under its name on a phone (backlog 6.3 b)
  const group = page.locator(".group:has(#opt-reduction)");
  const name = group.locator(":scope > legend, .group-title");
  await expect(name).toHaveText("Linear barcode (EAN-13)");
  await option(page, "#opt-reduction");
  await expect(group.locator("#opt-linear-size option").first()).toHaveText("As the 2D symbol: 100 % (X 0.330 mm)");
  await expect(group.locator("#opt-reduction option")).toHaveText([
    "None",
    "0.010 mm less on every bar (3 % of X 0.330 mm)",
    "0.015 mm less on every bar (5 % of X 0.330 mm)",
    "0.020 mm less on every bar (6 % of X 0.330 mm)",
    "0.025 mm less on every bar (8 % of X 0.330 mm)",
    "0.030 mm less on every bar (9 % of X 0.330 mm)",
    "0.040 mm less on every bar (12 % of X 0.330 mm)",
    "0.050 mm less on every bar (15 % of X 0.330 mm)",
  ]);
  await expect(group.locator(".hint")).toHaveText(
    "The size sets the X of the EAN-13 (the width of a narrow bar). The reduction takes a fixed amount off every bar, half on each side: the barcode's size and the 2D symbol do not change, the spaces widen.",
  );
  // A smaller linear barcode: the shares follow its X
  const sizes = await group.locator("#opt-linear-size option").evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  await (await option(page, "#opt-linear-size")).selectOption(sizes.at(-1)!);
  const x = Number((await group.locator("#opt-linear-size option:checked").textContent())!.match(/X ([\d.]+) mm/)![1]);
  await expect(group.locator("#opt-reduction option").nth(3)).toHaveText(`0.020 mm less on every bar (${Math.round((0.02 / x) * 100)} % of X ${x.toFixed(3)} mm)`);
  // The ?: opens and closes, on Escape too
  const help = group.getByRole("button", { name: "What is Bar width reduction?" });
  const note = group.getByRole("note");
  await expect(note).toBeHidden();
  await help.click();
  await expect(help).toHaveAttribute("aria-expanded", "true");
  await expect(note).toHaveText("A press (offset, flexography, gravure) spreads the ink and widens the bars. Take off what the printer asks for; none for a label printer, a laser printer or an inkjet.");
  await expect(note).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();
  await expect(help).toBeFocused();
  await help.click();
  await page.locator(".hint.es").click(); // a press elsewhere
  await expect(note).toBeHidden();
  // A linear symbol alone: the reduction alone, named after the symbol and its own X
  await (await option(page, "#opt-linear")).selectOption("none");
  await expect(group).toHaveCount(0);
  await (await option(page, "#opt-symbol")).selectOption("gs1-128");
  await expect(name).toHaveText("Linear barcode (GS1-128)");
  await expect(group.locator("#opt-linear-size")).toHaveCount(0);
  await expect(group.locator("#opt-reduction option").nth(3)).toHaveText(/^0\.020 mm less on every bar \(\d+ % of X \d\.\d{3} mm\)$/);
  await expect(group.locator(".hint")).toHaveText("The reduction takes a fixed amount off every bar, half on each side: the symbol's size does not change, the spaces widen.");
});

// Backlog 6.3 (a), mock-up A of the usability study (13 November 2026): every option of the label has a ? beside its
// name that says what it is for, in the page's language; a popover on a computer, a sheet on a phone.
test("every option of the label has a ? that says what it is for", async ({ page }, info) => {
  const withoutHelp = () =>
    page.locator(".options").evaluate((options) =>
      [...options.querySelectorAll("label[for^='opt-'], .seg-label")]
        .filter((label) => !label.closest(".designer"))
        .filter((label) => !label.parentElement?.querySelector(":scope > .help .help-button"))
        .map((label) => label.textContent));
  await on(page, "label");
  expect(await withoutHelp()).toEqual([]);
  // A ? at the bottom of the screen: its text brought into view (CI's desktop opened it out of sight)
  await option(page, "#opt-crop");
  const crop = page.getByRole("button", { name: "What is Crop marks?" });
  await crop.evaluate((button) => window.scrollBy(0, button.getBoundingClientRect().bottom - window.innerHeight + 2));
  await crop.click();
  await expect(page.locator(".options .help-text:visible")).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press("Escape");
  // A QR code with an EAN-13 beside it, then a GS1 Logistic Label: their options too
  await (await option(page, "#opt-linear")).selectOption("auto");
  expect(await withoutHelp()).toEqual([]);
  const helps = page.locator(".options .help-button");
  expect(await helps.count()).toBeGreaterThanOrEqual(14);
  await option(page, "#opt-ecl");
  const ecl = page.getByRole("button", { name: "What is Error correction?" });
  await ecl.click();
  const note = page.locator(".options .help-text:visible");
  await expect(note).toHaveText("How much of the symbol may be damaged or covered and still be read. A higher level makes the symbol larger; M is a common choice.");
  await expect(note).toBeInViewport();
  if (info.project.name.includes("phone")) {
    // A sheet from the bottom of the screen, never over the field it explains
    const box = (await note.boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(page.viewportSize()!.height - 2);
    expect(box.x).toBeLessThan(1);
    expect(box.width).toBeGreaterThan(page.viewportSize()!.width - 2);
  }
  await page.keyboard.press("Escape");
  await expect(note).toHaveCount(0);
  await expect(ecl).toBeFocused();
  await on(page, "data");
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "a6");
  expect(await withoutHelp()).toEqual([]);
  await option(page, "#opt-logistic-second");
  await page.getByRole("button", { name: "What is Data titles also in?" }).click();
  await expect(page.locator(".options .help-text:visible")).toHaveText("Each data title in English and in a second language, for a receiver who reads that language.");
  // In Portuguese: the question and its text translated
  await page.keyboard.press("Escape");
  await on(page, "more");
  await page.getByLabel("Language").selectOption("pt-BR");
  await on(page, "label");
  await page.getByRole("button", { name: "O que é Títulos de dados também em?" }).click();
  await expect(page.locator(".options .help-text:visible")).toHaveText("Cada título de dados em inglês e numa segunda língua, para quem recebe e lê essa língua.");
  expect(errors).toEqual([]);
});

// The rest of item 1.5: crop marks, on a page 10 mm (28.346 pt) larger on every side, the PDF's TrimBox the label.
test("crop marks around the label in the PDF, the EPS and the zip, and around every label in bulk", async ({ page }) => {
  const box = (text: string, key: string) => /\[([\d. ]+)\]/.exec(text.slice(text.indexOf(key)))![1]!.split(" ").map(Number);
  const download = async (button: RegExp) => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
    return (await file.path())!;
  };
  await on(page, "export");
  const plain = readFileSync(await download(/^PDF$/)).toString("latin1");
  expect(plain).not.toContain("/TrimBox");
  const [, , w, h] = box(plain, "/MediaBox");
  await on(page, "label");
  await expect(page.locator("#opt-crop [aria-checked=true]")).toHaveText("None");
  await (await option(page, "#opt-crop")).getByRole("radio", { name: "In the PDF and EPS" }).click();
  await expect(page.locator(".seg-field:has(#opt-crop) .hint")).toHaveText("In the PDF and EPS, on a 10 mm margin");
  await on(page, "export");
  const marked = readFileSync(await download(/^PDF$/)).toString("latin1");
  const media = box(marked, "/MediaBox");
  expect(media[2]).toBeCloseTo(w! + 56.693, 2);
  expect(media[3]).toBeCloseTo(h! + 56.693, 2);
  const trim = box(marked, "/TrimBox");
  expect(trim[0]).toBeCloseTo(28.346, 3);
  expect(trim[2]! - trim[0]!).toBeCloseTo(w!, 2);
  expect(trim[3]! - trim[1]!).toBeCloseTo(h!, 2);
  expect(box(marked, "/BleedBox")).toEqual(trim);
  const eps = readFileSync(await download(/^EPS$/)).toString("latin1");
  expect(eps).toContain(`%%HiResBoundingBox: 0 0 ${media[2]!.toFixed(3)} ${media[3]!.toFixed(3)}\n`);
  const zip = await download(/^Zip of all$/);
  expect(execFileSync("unzip", ["-p", zip, "README.txt"], { encoding: "utf8" })).toContain(
    "Crop marks: in the PDF and EPS, 3 mm outside the label's edges, on a page 10 mm larger on every side");
  expect(execFileSync("unzip", ["-p", zip, "dl-qrcode_01_09506000134376_10_B42.pdf"], { encoding: "latin1" })).toContain("/TrimBox [28.346 28.346 ");
  // In Portuguese.
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(page.locator("#opt-crop-label")).toHaveText("Marcas de corte");
  await expect(page.getByRole("radiogroup", { name: "Marcas de corte" }).getByRole("radio", { checked: true })).toHaveText("No PDF e no EPS");
  await expect(page.locator(".seg-field:has(#opt-crop) .hint")).toHaveText("No PDF e no EPS, numa margem de 10 mm");
  // In bulk: every page of the PDF of a label a page.
  await on(page, "data");
  await page.getByRole("button", { name: "Em lote" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\n09506000134376\tB42\n09506000134352\tB43\n");
  await page.getByRole("button", { name: "Usar as linhas coladas" }).click();
  await on(page, "export");
  const bulk = await download(/^Gerar 2 etiquetas$/);
  const pdf = execFileSync("unzip", ["-p", bulk, "labels_dl-qrcode.pdf"], { encoding: "latin1" });
  expect(pdf.match(/\/TrimBox \[28\.346 28\.346 /g)).toHaveLength(2);
});

// Item 1.7: offline. The service worker keeps every file of the application on the first visit.
test("works offline once loaded, the scan test too", async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await on(page, "label");
    await expect(page.locator(".preview .symbol svg")).toBeVisible();
    // The GS1 Barcode Syntax Engine and the encoder still answer…
    await qualifier(page, "21", "S1");
    await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42/21/S1?17=271231");
    // …and ZXing's WebAssembly, never loaded before, comes from the cache.
    await on(page, "label");
    await page.getByRole("button", { name: "Scan test" }).click();
    await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  } finally {
    await context.setOffline(false);
  }
});

test("tobacco unit packs: GS1 DotCode named but not drawn, GS1 DataMatrix at table 12's size", async ({ page }) => {
  await answer(page, "Is it scanned at a general retail point of sale?", "No");
  await answer(page, "Is it a regulated healthcare item sold in a retail pharmacy?", "No");
  await answer(page, "Is it scanned in general distribution?", "Yes");
  await answer(page, "Is it a tobacco product under the EU traceability regulation?", "Yes");
  await answer(page, "Is it a unit pack?", "Yes");
  await expect(page.locator(".chosen")).toContainText("GS1 DataMatrix · table 12");
  const step = page.locator("section[aria-labelledby='scan-title']");
  await expect(step).toContainText("GS1 DotCode");
  await expect(step).toContainText("none reads GS1 DotCode yet");
  await expect(page.locator(".caption")).toContainText("X 0.380 mm");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended: ]d2 (01)09506000134376(10)B42(17)271231", { timeout: 30_000 });
});

// Item 4.2's fields bound to spreadsheet columns (mock-up A of two, 6 November 2026): in bulk, "Insert a field from the
// data" also offers the columns holding no AI, each with the row shown's value; each row's label and print file show
// its own cell, and a name no column has stays as typed.
test("a label of one's own in bulk: a {column} field shows each row's cell, on the label and in the print file", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\tProduto\tRegião\n09506000134376\tB42\tFinest Truffle Tapenade\tLiguria\n09506000134352\tB43\tPesto alla genovese\t\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-x", "48");
  await page.fill("#el-y", "8");
  await expect(page.locator("#el-field optgroup[label='Columns of the spreadsheet'] option")).toHaveText(["{Produto} — Finest Truffle Tapenade", "{Região} — Liguria"]);
  await expect(page.locator(".designer .hint", { hasText: "column's header in braces" })).toHaveText("A column's header in braces, such as {Produto}, shows that column's cell on each row's label.");
  await page.fill("#el-text", "");
  await page.selectOption("#el-field", "{Produto}");
  await expect(page.locator("#el-text")).toHaveValue("{Produto}");
  await page.fill("#el-text", "{Produto}\n{Região} · {Cor}");
  await expect(page.locator('.preview .symbol svg [aria-label="Finest Truffle Tapenade"]')).toHaveCount(1);
  await expect(page.locator('.preview .symbol svg [aria-label="Liguria · {Cor}"]')).toHaveCount(1);
  // The next row's own cells, an empty one leaving nothing
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator('.preview .symbol svg [aria-label="Pesto alla genovese"]')).toHaveCount(1);
  await expect(page.locator("#el-field option[value='{Região}']")).toHaveText("{Região} — (empty on this row)");
  // Generated: each row's label in the print file with its own cells
  await on(page, "export");
  await page.locator(".generate label.check", { hasText: "One ZPL file" }).locator("input").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  const zpl = execFileSync("unzip", ["-p", (await download.path())!, "labels_dl-qrcode_203dpi.zpl"], { encoding: "utf8" });
  expect(zpl.match(/\^FD[^^]*(Tapenade|genovese|Liguria|\{Cor\})[^^]*\^FS/g)).toEqual(["^FDFinest Truffle Tapenade^FS", "^FDLiguria · {Cor}^FS", "^FDPesto alla genovese^FS", "^FD · {Cor}^FS"]);
});

// Backlog 4.2: a column's header in braces names the generated files by each row's cell, on any label
test("in bulk: a column's header in the file names pattern names each row's files by its cell", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\tProduto\tRegião\n09506000134376\tB42\tFeijão Tropeiro\tSul\n09506000134352\tB43\tPesto alla genovese\t\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await on(page, "export");
  const panel = page.locator(".generate");
  await expect(panel.locator(".hint", { hasText: "column's header" })).toContainText("or a column's header such as {Produto}");
  await page.locator("#gen-pattern").fill("{produto}_{Cor}");
  await expect(panel.locator(".error")).toHaveText(
    "Not a name the pattern knows: {Cor}. Use {row}, {symbol}, {key}, an AI such as {01} or {10}, or a column's header such as {Produto}.");
  await expect(page.getByRole("button", { name: "Generate 2 labels" })).toBeDisabled();
  await page.locator("#gen-pattern").fill("{produto}_{ REGIÃO }_{10}");
  await expect(panel).toContainText("First: Feijao-Tropeiro_Sul_B42.svg");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  expect(execFileSync("unzip", ["-Z1", (await download.path())!], { encoding: "utf8" }).split("\n").filter(Boolean)).toEqual([
    "Feijao-Tropeiro_Sul_B42.svg", "Pesto-alla-genovese__B43.svg", "labels_dl-qrcode.pdf", "generated.csv",
  ]);
  // In Portuguese, the message too
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "export");
  await page.locator("#gen-pattern").fill("{Cor}");
  await expect(panel.locator(".error")).toHaveText(
    "O nome não é conhecido pelo padrão: {Cor}. Use {row}, {symbol}, {key}, um AI como {01} ou {10}, ou o cabeçalho de uma coluna como {Produto}.");
});

// Item 4.2 (mock-up A of two, 7 November 2026): the names a pattern may take offered in a list, as the designer's fields.
test("in bulk: a name inserted from a list into the file names pattern, with the first row's value", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\tProduto\tRegião\n09506000134352\t\tPesto\t\n09506000134376\tB42\tFeijão Tropeiro\tSul\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await on(page, "export");
  const panel = page.locator(".generate");
  const list = page.locator("#gen-field");
  // The studio's names and the first row's AIs, then the columns holding no AI; the lot's column is (10), not a column
  await expect(list.locator("option")).toHaveText([
    "Choose…", "{row} — 2", "{symbol} — dl-qrcode", "{key} — 09506000134352", "{01} — 09506000134352",
    "{Produto} — Pesto", "{Região} — (empty on the first row)",
  ]);
  await expect(list.locator("optgroup")).toHaveAttribute("label", "Columns of the spreadsheet");
  await expect(list.locator("optgroup option")).toHaveText(["{Produto} — Pesto", "{Região} — (empty on the first row)"]);
  await page.locator("#gen-pattern").fill("{01}");
  await list.selectOption("{Produto}");
  await expect(page.locator("#gen-pattern")).toHaveValue("{01}_{Produto}");
  await expect(list).toHaveValue(""); // ready for the next name
  await page.locator("#gen-pattern").fill("{Produto}-");
  await list.selectOption("{row}");
  await expect(page.locator("#gen-pattern")).toHaveValue("{Produto}-{row}");
  await expect(panel).toContainText("First: Pesto-2.svg");
  await page.locator("#gen-pattern").fill("");
  await list.selectOption("{Região}");
  await expect(page.locator("#gen-pattern")).toHaveValue("{Região}");
  await expect(panel.locator(".error")).toHaveCount(0);
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "export");
  await expect(page.locator("label[for=gen-field]")).toHaveText("Inserir um nome");
  await expect(list.locator("optgroup")).toHaveAttribute("label", "Colunas da planilha");
  await expect(list.locator("option").last()).toHaveText("{Região} — (vazio na primeira linha)");
});

// Item 2.1 (mock-up A of 29 October 2026): in bulk, rows from a file or pasted, their columns, the row shown.
test("in bulk: an Excel workbook's rows, columns guessed from their headers, each row drawn and checked", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await expect(page.locator(".preview .error")).toHaveText("Add rows: a CSV or Excel file, or rows pasted from a spreadsheet.");
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/products.xlsx", import.meta.url).pathname);
  await expect(page.locator(".source")).toContainText("products.xlsx · sheet “Produtos” · 4 rows");
  await expect(page.locator("#map-0")).toHaveValue("01");
  await expect(page.locator("#map-2")).toHaveValue("17");
  await expect(page.locator("#map-4")).toHaveValue("");
  await expect(page.locator(".summary")).toContainText("2 rows ready · 2 with errors");
  await expect(page.locator(".rrow[data-row='4'] .why")).toHaveText("The check digit does not match: it should be 2.");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?17=271231&3101=000005&11=261001");
  await on(page, "label");
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator(".row-nav")).toContainText("Row 3 · 2 of 4 · ready");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352/10/L-7?17=280105&3102=000125&11=261001");
  await on(page, "data");
  await page.locator(".rrow[data-row='5']").getByRole("button", { name: "Show" }).click();
  await expect(page.locator(".row-nav")).toContainText("Row 5 · 4 of 4 · error");
  if (page.viewportSize()!.width <= 900) await expect(page.locator(".row-nav")).toBeVisible(); // a phone opens the row's label
  await expect(page.locator(".preview .error")).toHaveText("Row 5: The key's column is empty on this row.");
  // A column left out: the production date goes.
  await on(page, "label");
  await page.getByRole("button", { name: "Previous row" }).click();
  await page.getByRole("button", { name: "Previous row" }).click();
  await on(page, "data");
  await page.selectOption("#map-5", "");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352/10/L-7?17=280105&3102=000125");
});

// Backlog 4.2: a time kept from a bulk cell, from an Excel workbook's date-time cells and from pasted rows
test("in bulk: a date's time kept for the AIs that carry one, from a workbook and from pasted rows, on the label and in the print file", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  // Pasted rows, day first: the time kept as HHMM, a midnight exported with its seconds left out of (7011)
  await page.fill("#rows-paste", "GTIN\t(7003) Expiry time\t(7011) Test by\n09506000134376\t31/12/2027 8:05\t30/06/2027 00:00:00\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376?7003=2712310805&7011=270630");
  // A workbook's date-time cells, as each cell's format shows them
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/times.xlsx", import.meta.url).pathname);
  await expect(page.locator(".source")).toContainText("times.xlsx · sheet “Times” · 2 rows");
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  // (7003) and (8008) keep their times, (8008) its seconds; (7011)'s cell shows no time; (17) carries none
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376?17=271231&7003=2712311530&8008=261001080509&7011=270630&7007=270901270915");
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  await page.getByRole("button", { name: "+ Text" }).click();
  await expect(page.locator('#el-field option[value="{7003:DD/MM/YYYY hh:mm}"]')).toHaveText("{7003:DD/MM/YYYY hh:mm} — 31/12/2027 15:30");
  await page.fill("#el-text", "EXP {7003:DD/MM/YYYY hh:mm}");
  await expect(page.locator('.preview .symbol svg [aria-label="EXP 31/12/2027 15:30"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator('.preview .symbol svg [aria-label="EXP 05/01/2028 00:00"]')).toHaveCount(1);
  await on(page, "export");
  await page.locator(".generate label.check", { hasText: "One ZPL file" }).locator("input").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  const zip = (await download.path())!;
  const name = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").find((n) => n.endsWith(".zpl"))!;
  expect(execFileSync("unzip", ["-p", zip, name], { encoding: "utf8" }).match(/\^FDEXP [^^]*\^FS/g)).toEqual(["^FDEXP 31/12/2027 15:30^FS", "^FDEXP 05/01/2028 00:00^FS"]);
});

// Backlog 4.2: a time on a 12-hour clock, (7007)'s harvest period and a workbook's time cell, read in bulk
test("in bulk: a time with AM or PM, (7007)'s harvest period, and a workbook's time cell shown on the label", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\t(7003) Expiry time\t(7007) Harvest\n09506000134376\t31/12/2027 8:05 PM\t01/09/2027 – 15/09/2027\n" +
    "09506000134352\t31/12/2027 12:30 AM\t01/09/2027 a 15/09/2027\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376?7003=2712312005&7007=270901270915");
  await on(page, "label");
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352?7003=2712310030&7007=270901270915");
  await on(page, "data");
  // A workbook: the time cells (h:mm AM/PM, a custom hh:mm:ss AM/PM) as HH:MM and HH:MM:SS, in a column of its own
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/times.xlsx", import.meta.url).pathname);
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  await page.getByRole("button", { name: "+ Text" }).click();
  await expect(page.locator("#el-field option[value='{Packed at}']")).toHaveText("{Packed at} — 15:30");
  await page.fill("#el-text", "PACKED {Packed at}");
  await expect(page.locator('.preview .symbol svg [aria-label="PACKED 15:30"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator('.preview .symbol svg [aria-label="PACKED 23:59:59"]')).toHaveCount(1);
});

test("in bulk: pasted rows, a value for every row, and the columns remembered for the same headers", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "Código de barras\tLote\tVence\n9506000134376\tA1\t31/12/2027\n9506000134352\tA2\t30/06/2028\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await expect(page.locator("#map-2")).toHaveValue(""); // "Vence" is not a word the guess knows
  await page.selectOption("#map-2", "17");
  await page.getByRole("button", { name: "+ Add" }).click();
  await page.selectOption("#fixed-ai-0", "422");
  await page.fill("[aria-label='Value 1']", "076");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/A1?17=271231&422=076");
  // The same headers again, after a reload: the columns and the fixed value as they were chosen.
  await page.reload();
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "Código de barras\tLote\tVence\n9506000134352\tB7\t01/01/2029\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352/10/B7?17=290101&422=076");
});

// Item 2.2 (mock-up A of 29 October 2026): the validation report — the cell at fault fixed in place, rows skipped,
// the report and the corrected rows as CSV.
test("in bulk: the validation report, a cell fixed in place, rows skipped, the report and the corrected rows", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\tValidade\n9506000134376\tA1\t31/12/2027\n9506000134352\tA2\t31/02/2028\n" +
    "9506000134377\tA3\t30/06/2028\n\tA4\t30/06/2028\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  const report = page.locator(".report");
  await expect(report).toContainText("1 row ready · 3 with errors");
  await expect(report.getByRole("button", { name: "With errors (3)" })).toHaveAttribute("aria-pressed", "true");
  // The cell at fault, marked: the date of row 3, the GTIN of rows 4 and 5.
  await expect(page.locator("#cell-1-2")).toHaveClass(/at-fault/);
  await expect(page.locator("#cell-1-0")).not.toHaveClass(/at-fault/);
  await expect(page.locator("#cell-2-0")).toHaveClass(/at-fault/);
  await expect(page.locator(".rrow[data-row='3'] .why")).toHaveText("AI (17): The date contains an illegal day of the month.");
  // Fixed in place: the row stays in the list, now fixed, and the label shows it.
  await page.fill("#cell-1-2", "28/02/2028");
  await expect(report).toContainText("1 row ready · 2 with errors · 1 fixed");
  await expect(page.locator(".rrow[data-row='3'] .tag")).toHaveText("fixed");
  await page.locator(".rrow[data-row='3']").getByRole("button", { name: "Show" }).click();
  await expect(page.locator(".row-nav")).toContainText("Row 3 · 2 of 4 · fixed");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352/10/A2?17=280228");
  // The rows still in error skipped together; one of them included again.
  await on(page, "data"); // a phone showed the row's label
  await page.getByRole("button", { name: "Skip the 2 rows with errors" }).click();
  await expect(report).toContainText("1 row ready · 1 fixed · 2 skipped");
  await report.getByRole("button", { name: "Skipped (2)" }).click();
  await page.locator(".rrow[data-row='5']").getByRole("button", { name: "Include" }).click();
  await expect(report).toContainText("1 row ready · 1 with errors · 1 fixed · 1 skipped");
  // The report and the corrected rows as CSV.
  const [reportFile] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Report (CSV)" }).click()]);
  expect(reportFile.suggestedFilename()).toBe("Pasted_rows_report.csv");
  const reportText = readFileSync((await reportFile.path())!, "utf8");
  expect(reportText).toContain("Row,Status,Reason,Columns at fault,Fixed in the studio,GTIN (01),Lote (10),Validade (17)\r\n");
  expect(reportText).toContain("3,fixed,,,Validade,9506000134352,A2,28/02/2028\r\n");
  expect(reportText).toContain("4,skipped,The check digit does not match: it should be 6.,GTIN,,9506000134377,A3,30/06/2028\r\n");
  const [corrected] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Corrected rows (CSV)" }).click()]);
  expect(readFileSync((await corrected.path())!, "utf8")).toBe("GTIN,Lote,Validade\r\n9506000134376,A1,31/12/2027\r\n" +
    "9506000134352,A2,28/02/2028\r\n9506000134377,A3,30/06/2028\r\n,A4,30/06/2028\r\n");
  // Undone: the file's value again, the row back in error.
  await report.getByRole("button", { name: "All (4)" }).click();
  await page.locator(".rrow[data-row='3']").getByRole("button", { name: "Undo the fixes" }).click();
  await expect(page.locator("#cell-1-2")).toHaveValue("31/02/2028");
  await expect(report).toContainText("1 row ready · 2 with errors · 1 skipped");
});

// Every AI choice as "(AI) abbreviation name", in the order of that text (the owner, 30 October 2026; backlog 1.10).
test("AI choices read (AI) abbreviation name, in the GS1 order of the AI", async ({ page }) => {
  const keys = await page.locator("#key optgroup[label='GS1 Digital Link keys'] option").allTextContents();
  expect(keys.slice(0, 4)).toEqual(["(00) SSCC Logistic unit", "(01) GTIN Product", "(253) GDTI Document", "(255) GCN Coupon"]);
  expect(keys.at(-1)).toBe("(8018) GSRN Service recipient");
  expect(keys).toEqual([...keys].sort());
  await expect(page.locator("#q-10")).toHaveAccessibleName("(10) Batch/lot value");
  await expect(page.locator(".add-rows button.link")).toHaveText([/^\+ \(22\) /, /^\+ \(21\) /, "+ (235) TPX Third-party serialised extension"]);
  await page.locator(".attr .combo-arrow").nth(1).click();
  const items = await page.locator(".combo-list li").allInnerTexts();
  // The key's qualifiers not yet given first, then the attributes
  expect(items.slice(0, 3).map((text) => text.slice(0, text.indexOf(")") + 1))).toEqual(["(22)", "(21)", "(235)"]);
  expect(items.slice(0, 3).every((text) => text.endsWith(" · qualifier · in the URI's path"))).toBe(true);
  const attributes = items.slice(3).map((text) => text.replace(/ · element strings only$/, ""));
  expect(attributes.slice(0, 3)).toEqual(["(00) SSCC Logistic unit", "(02) CONTENT", "(11) PROD DATE"]); // (01) and its qualifiers are not attributes
  await page.keyboard.press("Escape");
  expect(attributes).toEqual([...attributes].sort());
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\n9506000134376\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator("#map-0 optgroup[label='Keys'] option").first()).toHaveText("(00) SSCC Logistic unit");
  await expect(page.locator("#map-0 optgroup[label='Qualifiers'] option").first()).toHaveText("(10) Batch/lot");
});

// The label's area: the canvas with its tools over it, the exports below it; the page the whole width (mock-up B of
// 30 October 2026; backlog 1.10 a). On a computer the tablet's layout (backlog 6.3 c, mock-up A of the usability
// study): steps 1 and 2 and the options on the left, the label on the right, still in view while step 2 and the options
// are answered further down.
test("on a computer the label beside steps 1 and 2 and the options, kept in view as the page scrolls", async ({ page }) => {
  test.skip(await page.locator("nav.tabs").isVisible(), "a phone and a tablet show them in destinations of their own");
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  const [stage, canvas, exports, steps, options] = [await box(".stage"), await box(".canvas"), await box(".exportbar"), await box(".steps"), await box("#opt-size")];
  expect(canvas.width).toBeGreaterThan(stage.width * 0.85);
  expect(exports.y).toBeGreaterThan(canvas.y + canvas.height - 1);
  expect(stage.x).toBeGreaterThan(steps.x + steps.width - 1); // on the right
  expect(options.x + options.width).toBeLessThan(stage.x); // the options on the left
  expect(options.y).toBeGreaterThan(steps.y + steps.height - 1); // under steps 1 and 2
  expect(stage.width).toBeGreaterThan(page.viewportSize()!.width * 0.4); // the label as wide as the steps
  // Step 2's questions, then the options, answered with the label and its exports in view
  for (const selector of ["#scan-title", "#opt-size", ".uri"]) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    await expect(page.locator(".canvas .preview")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".exportbar")).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(600); // the page did scroll
  // A laptop's short screen: the label, whole, and the exports still fit beside the options
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator("#opt-size").scrollIntoViewIfNeeded();
  await expect(page.locator(".canvas .preview")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".exportbar")).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1920, height: 1000 });
  const main = (await page.locator("main.editor").boundingBox())!;
  expect(main.width).toBeGreaterThan(1900); // no longer stopped at 1 400 pixels
});

// Zoom at the canvas's corner (the owner, 30 October 2026): of the fitted label, or of the real size.
test("zoom in and out on the label's canvas, back to 100 % on a click or a change of view", async ({ page }) => {
  await on(page, "label");
  const width = async () => (await page.locator(".canvas .preview").boundingBox())!.width;
  const fitted = await width();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".zoom-value")).toHaveText("150 %");
  expect(await width()).toBeCloseTo(fitted * 1.5, 0);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(page.locator(".zoom-value")).toHaveText("75 %");
  await page.locator(".zoom-value").click();
  await expect(page.locator(".zoom-value")).toHaveText("100 %");
  // At real size the zoom enlarges the label and its rulers together: 32.6 mm at twice 96 pixels an inch.
  await on(page, "label");
  await page.getByRole("button", { name: "Real size" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".zoom-value")).toHaveText("200 %");
  expect((await page.locator(".real .symbol").boundingBox())!.width).toBeCloseTo(((32.6 * 96) / 25.4) * 2, 0);
  await page.getByRole("button", { name: "Fit" }).click();
  await expect(page.locator(".zoom-value")).toHaveText("100 %");
});

// The caption's modules and encoded characters (the owner, 30 October 2026).
test("the caption counts the modules and the characters encoded, FNC1 and group separators included", async ({ page }) => {
  await expect(page.locator(".caption")).toContainText("QR code version 4 · 33 × 33 = 1,089 modules · correction M");
  await expect(page.locator(".caption")).toContainText("· 53 characters encoded");
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await expect(page.locator(".caption")).toContainText("31 characters encoded (FNC1 and 1 group separator included)");
});

// Item 1.11: the Made-to-Order GTIN (03), a key of element strings only (GS1 General Specifications 26.0, 1.3.1.6).
test("the Made-to-Order GTIN (03): its own group, its batch and serial, drawn in GS1 DataMatrix, never in a URI", async ({ page }) => {
  await expect(page.locator("#key optgroup[label='In element strings only'] option")).toHaveText(["(03) MtO GTIN Made-to-order product"]);
  await page.fill("#paste", "(03)09506000134376(10)B1(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator("#key")).toHaveValue("03");
  await expect(page.locator(".attr.qualifier .kind")).toHaveText(["qualifier · in the URI's path"]);
  await expect(page.locator(".add-rows button.link")).toHaveText([/^\+ \(21\) /]);
  await expect(page.locator("#q-10")).toHaveValue("B1");
  await expect(page.locator(".caption")).toContainText("GS1 DataMatrix");
  await expect(page.locator(".uri")).toHaveCount(0);
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (03)09506000134376(10)B1(17)271231", { timeout: 30_000 });
});

// The attribute's AI field (the owner's report of 30 October 2026): once an AI is chosen, the arrow still lists them all.
test("an attribute's AI: the arrow lists every AI even after one is chosen; typing filters", async ({ page }) => {
  const row = page.locator(".attr").nth(1);
  await expect(row.getByRole("combobox")).toHaveValue("(17) USE BY or EXPIRY");
  // Clicked without moving the pointer, which on a phone's narrow screen would rest on an option of the list as it opens
  await row.locator(".combo-arrow").dispatchEvent("click");
  expect(await page.locator(".combo-list li").count()).toBeGreaterThan(200);
  await expect(page.locator(".combo-list li[aria-selected='true']")).toHaveText("(17) USE BY or EXPIRY");
  // Opened from the arrow alone, the field never had the focus: Escape and a press outside close the list all the same
  // (the owner's report of 9 November 2026)
  await page.keyboard.press("Escape");
  await expect(page.locator(".combo-list")).toHaveCount(0);
  await row.locator(".combo-arrow").dispatchEvent("click");
  await expect(page.locator(".combo-list")).toHaveCount(1);
  await page.locator("#identify-title").click();
  await expect(page.locator(".combo-list")).toHaveCount(0);
  await row.getByRole("combobox").fill("imei");
  await expect(page.locator(".combo-list li")).toHaveText(["(8040) IMEI · element strings only", "(8041) IMEI2 · element strings only"]);
  await page.keyboard.press("Enter");
  await expect(row.getByRole("combobox")).toHaveValue("(8040) IMEI");
  // A chosen AI's name edited at its end: Backspace and Delete take its characters away, the AI left as it is (the
  // owner's report of 9 November 2026: the name came back whole until a character of the AI was deleted)
  const field = row.getByRole("combobox");
  await field.click();
  await field.press("End");
  await field.press("Backspace");
  await expect(field).toHaveValue("(8040) IME");
  await field.press("ArrowLeft");
  await field.press("Delete");
  await expect(field).toHaveValue("(8040) IM");
  await page.keyboard.press("Escape");
  // A qualifier typed by its AI stays in its own row's list, though typing it makes the row that qualifier; one given
  // on another row is not offered again (the owner's report of 10 November 2026: typing 21 listed (321n), (421)…)
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const added = page.locator(".attr").last().getByRole("combobox");
  for (const [typed, first] of [["21", "(21) Serial number"], ["22", "(22) Product variant"]] as const) {
    await added.fill(typed);
    await expect(page.locator(".combo-list li").first()).toHaveText(`${first} · qualifier · in the URI's path`);
  }
  await added.fill("10");
  await expect(page.locator(".combo-list li", { hasText: "(10) Batch/lot" })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

// "Start over" (the owner, 30 October 2026): every field and choice as on a first visit.
test("Start over clears the data and every choice, as on a first visit", async ({ page }) => {
  await qualifier(page, "21", "S1");
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await page.getByRole("button", { name: "Real size" }).click();
  await on(page, "more");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await expect(page.locator("#q-21")).toHaveCount(0);
  await expect(page.locator(".caption")).toContainText("QR code version 4");
  await on(page, "label");
  await expect(page.getByRole("button", { name: "Fit" })).toHaveAttribute("aria-pressed", "true");
  // In bulk, with rows loaded, it asks first.
  await page.getByRole("button", { name: "In bulk" }).click();
  await on(page, "data");
  await page.fill("#rows-paste", "GTIN\n9506000134376\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  page.once("dialog", (dialog) => void dialog.dismiss());
  await on(page, "more");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await expect(page.locator(".source")).toContainText("Pasted rows");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await expect(page.getByRole("button", { name: "One code" })).toHaveAttribute("aria-pressed", "true");
});


// Clear (the owner, 19 December 2026): the data entered goes; the label's choices and the mode stay.
test("Clear empties the data and the rows, and keeps the label's choices", async ({ page }) => {
  await qualifier(page, "21", "S1");
  await on(page, "label");
  await page.getByRole("button", { name: "Real size" }).click();
  await on(page, "more");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await on(page, "data");
  await expect(page.locator("#key-value")).toHaveValue("");
  await expect(page.locator("#q-21")).toHaveCount(0);
  await expect(page.locator("#q-10")).toHaveCount(0);
  // A new GTIN typed: the label as it was chosen
  await page.fill("#key-value", "09506000134376");
  await on(page, "label");
  await expect(page.getByRole("button", { name: "Real size" })).toHaveAttribute("aria-pressed", "true");
  // In bulk, with rows loaded, it asks first; the mode stays
  await page.getByRole("button", { name: "In bulk" }).click();
  await on(page, "data");
  await page.fill("#rows-paste", "GTIN\n9506000134376\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".source")).toContainText("Pasted rows");
  page.once("dialog", (dialog) => void dialog.accept());
  await on(page, "more");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await on(page, "data");
  await expect(page.locator(".source")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "In bulk" })).toHaveAttribute("aria-pressed", "true");
});

// Item 2.4 (mock-up A of three, 30 October 2026): in bulk, the label shown drawn for every row ready or fixed, in one zip.
test("in bulk: Generate N labels makes each row's files, a PDF and label sheets, and the CSV of what was generated", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/products.xlsx", import.meta.url).pathname);
  await expect(page.locator(".summary")).toContainText("2 rows ready · 2 with errors");
  const panel = page.locator(".generate");
  await expect(panel).toContainText("2 rows left out (errors or skipped) are named in the CSV.");
  await on(page, "export");
  await page.locator("#gen-pattern").fill("{01}_{lot}");
  await expect(panel.locator(".error")).toContainText("Not a name the pattern knows: {lot}.");
  await expect(page.getByRole("button", { name: "Generate 2 labels" })).toBeDisabled();
  await page.locator("#gen-pattern").fill("{01}_{10}");
  await expect(panel).toContainText("First: 09506000134376_B42.svg");
  // A sheet whose labels are smaller than the label shown: said before anything is generated
  await page.selectOption("#gen-sheet", "avery-l7651");
  await expect(panel).toContainText("is larger than the sheet's labels (38.1 × 21.2 mm); it is never scaled.");
  // A custom sheet described wrongly, then rightly
  await page.selectOption("#gen-sheet", "custom");
  await page.locator("#gen-xp").fill("60");
  await expect(panel.locator(".error")).toHaveText("The labels overlap: the pitch must be at least the label's size.");
  await page.locator("#gen-xp").fill("70");
  await page.locator("#gen-lh").fill("50");
  await page.locator("#gen-yp").fill("50");
  await page.locator("#gen-rows").fill("5");
  await expect(panel).toContainText("2 labels on 1 sheet.");
  await page.locator(".generate label.check", { hasText: "PNG" }).locator("input").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  expect(download.suggestedFilename()).toBe("products_labels.zip");
  const path = (await download.path())!;
  expect(execFileSync("unzip", ["-tq", path], { encoding: "utf8" })).toContain("No errors");
  expect(execFileSync("unzip", ["-Z1", path], { encoding: "utf8" }).split("\n").filter(Boolean)).toEqual([
    "09506000134376_B42.svg", "09506000134376_B42.png", "09506000134352_L-7.svg", "09506000134352_L-7.png",
    "labels_dl-qrcode.pdf", "labels_dl-qrcode_custom.pdf", "generated.csv",
  ]);
  const csv = execFileSync("unzip", ["-p", path, "generated.csv"], { encoding: "utf8" }).split("\r\n");
  expect(csv[1]).toMatch(/^2,generated,09506000134376_B42.svg; 09506000134376_B42.png; labels_dl-qrcode.pdf; labels_dl-qrcode_custom.pdf,/);
  expect(csv[3]).toBe("4,error,,,,The check digit does not match: it should be 2.");
  await expect(panel).toContainText("2 labels generated; 2 rows left out, each with its reason in generated.csv.");
});

// Item 1.17 (the owner's idea of 30 October 2026): the URI's own parameters, after the data attributes.
test("the GS1 Digital Link URI's own parameters: after the attributes, a name of digits refused, taken from a pasted URI", async ({ page }) => {
  await page.getByRole("button", { name: "+ Add parameter" }).click();
  await page.getByLabel("Parameter name").fill("20");
  await page.getByLabel("Parameter value").fill("12");
  await expect(page.locator(".param .hint")).toContainText('The parameter "20" is made of digits only');
  await expect(page.locator(".preview .error")).toContainText("such names are GS1 Application Identifiers");
  await page.getByLabel("Parameter name").fill("lang");
  await page.getByLabel("Parameter value").fill("pt BR");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?17=271231&lang=pt%20BR");
  await page.fill("#paste", "https://id.gs1.org/01/09506000134376/10/B42?17=271231&20=12&a=1&b=2&c=3");
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?17=271231&20=12&a=1&b=2&c=3");
  await expect(page.getByLabel("Parameter name")).toHaveCount(3);
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231&20=12&a=1&b=2&c=3", { timeout: 30_000 });
  // Element strings have no place for them
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134376(10)B42(17)271231(20)12", { timeout: 30_000 });
});

// Item 1.17 in bulk (mock-up A of two, 9 November 2026): a column goes to one of the URI's own parameters, named by its
// header; a header written ?name is taken for one at once.
test("in bulk: a column as one of the URI's own parameters, named by its header, on each row's URI and in the report", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GTIN\tLote\t?utm_source\tCampanha\n09506000134376\tB42\tfolheto\tNatal 2026\n09506000134352\tB43\t\tPáscoa\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  await expect(page.locator("#map-2")).toHaveValue("?");
  await expect(page.locator("#map-2 option:checked")).toHaveText("URI parameter: utm_source");
  await expect(page.locator("#map-3")).toHaveValue("");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?utm_source=folheto");
  await page.selectOption("#map-3", "?");
  await expect(page.locator("#map-3 option:checked")).toHaveText("URI parameter: Campanha");
  await expect(page.locator("#fixed-ai-0")).toHaveCount(0);
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42?utm_source=folheto&Campanha=Natal%202026");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 https://id.gs1.org/01/09506000134376/10/B42?utm_source=folheto&Campanha=Natal%202026", { timeout: 30_000 });
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134352/10/B43?Campanha=P%C3%A1scoa");
  // The report names the parameters' columns.
  await on(page, "data");
  await page.getByRole("button", { name: "All (2)" }).click();
  const [reportFile] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Report (CSV)" }).click()]);
  expect(readFileSync((await reportFile.path())!, "utf8")).toContain(
    "GTIN (01),Lote (10),?utm_source (URI parameter),Campanha (URI parameter)\r\n");
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "data");
  await expect(page.locator("#map-2 option:checked")).toHaveText("Parâmetro do URI: utm_source");
  await expect(page.locator(".drop")).toContainText("um escrito ?nome ou nome= é um parâmetro do URI GS1 Digital Link");
});

// Item 1.12: several keys in one symbol, as the General Specifications pair them (4.13).
test("several keys: an SSCC with the GTIN it contains and their count, each check digit checked, the others in the query string", async ({ page }) => {
  await page.selectOption("#key", "00");
  await page.fill("#key-value", "106141411234567897");
  const links = page.locator(".other-keys button.link");
  await expect(links.first()).toHaveText("+ (02) and (37) the GTIN of the trade items it contains, and their count");
  await links.first().click();
  const rows = page.locator(".attr");
  await expect(rows.nth(0).locator(".kind")).toHaveText("another key · in the URI's query string");
  await rows.nth(0).getByLabel("Attribute value").fill("09506000134377");
  await expect(rows.nth(0).locator(".hint")).toHaveText("The check digit does not match: it should be 6.");
  await rows.nth(0).getByLabel("Attribute value").fill("09506000134376");
  await rows.nth(1).getByLabel("Attribute value").fill("10");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/00/106141411234567897?02=09506000134376&37=10");
  await expect(links.first()).toHaveText("+ (01) a GTIN, when the logistic unit is itself a trade item");
  // (01) beside (02) is a pair the General Specifications forbid (table 4-4)
  await links.first().click();
  await rows.nth(2).getByLabel("Attribute value").fill("09506000134376");
  await expect(page.locator(".preview .error")).toContainText("It is invalid to pair AI (01) with AI (37)");
  await rows.nth(2).getByRole("button", { name: "Remove attribute" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (00)106141411234567897(02)09506000134376(37)10", { timeout: 30_000 });
});

// Item 2.3 (mock-up A of two, 30 October 2026): serial numbers and SSCCs made in the studio.
test("in bulk: SSCCs made as rows, serial numbers added as a column to a file's rows", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.selectOption("#seq-kind", "sscc");
  await page.fill("#seq-count", "3");
  await page.fill("#seq-first", "123456789");
  await page.fill("#seq-extension", "1");
  await page.fill("#seq-gcp", "061414");
  await page.fill("#seq-gcp", "0614141");
  await expect(page.locator(".sequence .hint")).toContainText("106141411234567897 to 106141411234567910");
  await page.getByRole("button", { name: "Make 3 rows" }).click();
  await expect(page.locator(".source")).toContainText("SSCCs made here · 3 rows");
  await expect(page.locator(".summary")).toContainText("3 rows ready");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/00/106141411234567897");
  // A file's rows, then a serial number for each
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/products.xlsx", import.meta.url).pathname);
  await expect(page.locator(".source")).toContainText("products.xlsx");
  await page.selectOption("#seq-kind", "serial");
  await page.fill("#seq-prefix", "S(");
  await expect(page.locator(".sequence .hint")).toContainText("character set 82");
  await page.fill("#seq-prefix", "S-");
  await page.fill("#seq-first", "1");
  await page.getByRole("button", { name: "Add as a column to the 4 rows" }).click();
  await expect(page.locator(".source")).toContainText("products.xlsx + serial numbers");
  await expect(page.locator("#map-6")).toHaveValue("21");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/01/09506000134376/10/B42/21/S-000001?17=271231&3101=000005&11=261001");
});

// Item 8.22 (mock-up A of two): serial numbers in hexadecimal or letters and digits, with a suffix and a step.
test("in bulk: serial numbers in hexadecimal with a prefix, a suffix and a step, then in letters and digits", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#seq-count", "3");
  await page.fill("#seq-prefix", "LOT-");
  await page.fill("#seq-suffix", "-BR");
  await page.fill("#seq-digits", "4");
  await page.fill("#seq-step", "5");
  await page.selectOption("#seq-base", "hex");
  await page.fill("#seq-first", "00fa");
  await expect(page.locator(".sequence .hint")).toHaveText("LOT-00FA-BR to LOT-0104-BR");
  await page.fill("#seq-first", "00G");
  await expect(page.locator(".sequence .hint")).toHaveText("The first number, the count and the step must be whole numbers, the first from 0 and the step from 1.");
  await page.fill("#seq-first", "FFFA");
  await expect(page.locator(".sequence .hint")).toHaveText("The last number, 10004, has more than 4 digits.");
  await page.fill("#seq-first", "00FA");
  await page.fill("#seq-suffix", "(BR)");
  await expect(page.locator(".sequence .hint")).toContainText("The suffix may hold");
  await page.fill("#seq-suffix", "-BR");
  await page.getByRole("button", { name: "Make 3 rows" }).click();
  await expect(page.locator(".source")).toContainText("3 rows");
  // In letters and digits
  await page.selectOption("#seq-base", "alphanumeric");
  await page.fill("#seq-step", "1");
  await page.fill("#seq-first", "0ZZ");
  await expect(page.locator(".sequence .hint")).toHaveText("LOT-00ZZ-BR to LOT-0101-BR");
});

// Item 1.16: the human readable text's place and height (GS1 General Specifications 4.14).
test("the human readable text above, split, left or right, and higher; the symbol still reads", async ({ page }) => {
  const caption = page.locator(".caption");
  const size = async () => (/label ([\d.]+) × ([\d.]+) mm/.exec((await caption.textContent())!)!).slice(1).map(Number);
  await expect(caption).toContainText("label ");
  const [w0, h0] = await size();
  await on(page, "label");
  await (await option(page, "#opt-hri-position")).selectOption("left");
  await expect.poll(async () => (await size())[0]).toBeGreaterThan(w0! + 10);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await (await option(page, "#opt-hri-position")).selectOption("split");
  await expect.poll(async () => (await size())[0]).toBe(w0);
  await (await option(page, "#opt-hri-height")).selectOption("3");
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(h0!);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  // An EAN/UPC alone keeps its digits where section 5.2.5 puts them
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("ean13");
  await expect(page.locator("#opt-hri-position")).toHaveCount(0);
});

// Item 8.16: the GS1 Digital Link URI as text that is not the human readable text (General Specifications 4.14, rule 3).
test("the GS1 Digital Link URI printed as text below or above, its lines the URI whole; the symbol still reads", async ({ page }) => {
  const caption = page.locator(".caption");
  const size = async () => (/label ([\d.]+) × ([\d.]+) mm/.exec((await caption.textContent())!)!).slice(1).map(Number);
  await expect(caption).toContainText("label ");
  const [w0, h0] = await size();
  await on(page, "label");
  const uriLines = () => page.locator(".preview svg path[aria-label]").evaluateAll((paths) =>
    paths.map((p) => p.getAttribute("aria-label")!).filter((label) => !label.startsWith("(")));
  expect(await uriLines()).toEqual([]);
  await (await option(page, "#opt-uri-text")).selectOption("below");
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(h0!);
  expect((await size())[0]).toBe(w0);
  const lines = await uriLines();
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.join("")).toMatch(/^https:\/\/id\.gs1\.org\/01\/\d{14}/);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  // Above, at 3 mm: taller still; the human readable text unchanged
  await (await option(page, "#opt-uri-text")).selectOption("above");
  await (await option(page, "#opt-uri-height")).selectOption("3");
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(h0! + 3);
  expect((await uriLines()).join("")).toBe(lines.join(""));
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  // Not offered for a symbol that carries element strings
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await expect(page.locator("#opt-uri-text")).toHaveCount(0);
  expect(await uriLines()).toEqual([]);
});

// Item 1.13: GS1-128 over several symbols (General Specifications 5.4.4.3), split automatically or where the person chooses.
test("GS1-128 beyond 48 data characters in several symbols, each read back; the person moves where one starts", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24(10)ABCDEFGHIJ(15)271231(3102)001250");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-128");
  await expect(page.locator(".caption")).toContainText("GS1-128 in 2 symbols");
  await expect(page.locator(".gs1128-head")).toContainText("2 symbols, as many element strings as fit in each");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]C1 (00)106141411234567897(02)09506000134376(37)24 and ]C1 (10)ABCDEFGHIJ(15)271231(3102)001250", { timeout: 30_000 });
  await page.locator(".gs1128-list li").nth(5).getByRole("checkbox").check();
  await expect(page.locator(".caption")).toContainText("GS1-128 in 3 symbols");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("]C1 (3102)001250");
  await page.locator(".gs1128-head").getByRole("button", { name: "Automatic" }).click();
  await expect(page.locator(".caption")).toContainText("GS1-128 in 2 symbols");
});

// Item 2.5: the generation runs in a worker, with its progress and a way to stop it.
test("in bulk: generating thousands of labels shows its progress and can be cancelled; the page stays usable", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.selectOption("#seq-kind", "sscc");
  await page.fill("#seq-count", "3000");
  await page.fill("#seq-first", "1");
  await page.fill("#seq-gcp", "0614141");
  await page.getByRole("button", { name: "Make 3,000 rows" }).click();
  await expect(page.locator(".summary")).toContainText("3000 rows ready");
  await on(page, "export");
  await page.getByRole("button", { name: "Generate 3000 labels" }).click();
  await expect(page.locator(".generate progress")).toBeVisible();
  await expect(page.locator(".generate-go .hint")).toContainText(/Drawing \d+ of 3000/);
  // The page answers while the worker draws
  await on(page, "label");
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator(".row-nav")).toContainText("2 of 3000");
  await on(page, "export");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".generate-go .hint")).toHaveText("Stopped: nothing was downloaded.");
  await expect(page.locator(".generate progress")).toHaveCount(0);
});

// Item 1.14: QR Code's encoding modes, one for the whole data (ISO/IEC 18004).
test("QR Code's encoding mode: alphanumeric with the domain in capitals, byte; each read back", async ({ page }) => {
  await on(page, "label");
  await (await option(page, "#opt-qr-mode")).selectOption("alphanumeric");
  await expect(page.locator(".preview .error")).toContainText("alphanumeric mode cannot encode “h”");
  await option(page, "#opt-qr-upper");
  await page.getByRole("radiogroup", { name: "Scheme and domain" }).getByRole("radio", { name: "In capitals" }).click();
  await expect(page.locator(".preview .error")).toContainText("cannot encode “?”"); // the query string of (17)
  await on(page, "data");
  await page.locator(".attr").nth(1).getByRole("button", { name: "Remove attribute" }).click();
  await expect(page.locator(".caption")).toContainText("QR code version 3 · 29 × 29 = 841 modules · correction M · alphanumeric mode");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 HTTPS://ID.GS1.ORG/01/09506000134376/10/B42", { timeout: 30_000 });
  await (await option(page, "#opt-qr-mode")).selectOption("byte");
  await expect(page.locator(".caption")).toContainText("QR code version 4 · 33 × 33 = 1,089 modules · correction M · byte mode");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 HTTPS://ID.GS1.ORG/01/09506000134376/10/B42", { timeout: 30_000 });
  await on(page, "export");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("ZPL writes the QR code in the printer's automatic mode");
  // The error correction as buttons in a row (the owner's request of 10 November 2026): a press, or the arrow keys on
  // the chosen one, changes it; its full name said under them
  await on(page, "label");
  await option(page, "#opt-ecl");
  const levels = page.getByRole("radiogroup", { name: "Error correction" });
  await expect(levels.getByRole("radio")).toHaveText(["L", "M", "Q", "H"]);
  await expect(page.locator(".seg-field:has(#opt-ecl) .hint")).toHaveText("M — medium (15 %)");
  await levels.getByRole("radio", { name: "H" }).click();
  await expect(page.locator(".caption")).toContainText("correction H");
  await levels.getByRole("radio", { checked: true }).press("ArrowLeft");
  await expect(levels.getByRole("radio", { checked: true })).toHaveText("Q");
  await expect(levels.getByRole("radio", { checked: true })).toBeFocused();
  await expect(page.locator(".caption")).toContainText("correction Q");
  await expect(page.locator(".seg-field:has(#opt-ecl) .hint")).toHaveText("Q — quartile (25 %)");
});

// Item 1.18 (mock-up A of two, 31 October 2026): a JWS of the code's data, a security marking's code read from the marking.
test("digital signature: a key made here, a JWS with the marking's code taken out, verified; credentials need an issuer", async ({ page }) => {
  await on(page, "more");
  await page.locator("details.sign summary").click();
  await page.fill("#sig-name", "Finest Truffle Tapenade");
  await page.fill("#sig-brand", "Dal Giardino");
  await page.selectOption("#sig-marking", "gs1:SecurityMarking-UVINK");
  await page.fill("#sig-pattern", "[A-Z0-9]{11}");
  await page.fill("#sig-code", "uv389");
  await expect(page.locator("details.sign .error")).toContainText("does not match [A-Z0-9]{11}");
  await page.fill("#sig-code", "UV389JKG4M2");
  await page.fill("#sig-where", "look on side of pack");
  await page.selectOption("#sig-hidden", "hidden");
  await expect(page.getByRole("button", { name: "Sign", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "New key" }).click();
  await expect(page.locator("details.sign .sign-row .hint").first()).toContainText("ECDSA P-256 · kid");
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(page.locator("details.sign .hint.ok")).toContainText("✓ Verified here with the public key. The code is taken out of the payload");
  const [jws] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "JWS", exact: true }).click()]);
  const parts = readFileSync((await jws.path())!, "utf8").split(".");
  expect(parts).toHaveLength(3);
  expect(JSON.parse(Buffer.from(parts[0]!, "base64url").toString())).toMatchObject({ alg: "ES256", typ: "JOSE" });
  const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString());
  expect(payload).toMatchObject({
    id: "https://id.gs1.org/01/09506000134376/10/B42?17=271231", "gs1:gtin": "09506000134376", "gs1:hasBatchLotNumber": "B42",
    "gs1:authenticity": { "gs1:authenticitySecurityFeatureType": "gs1:SecurityMarking-UVINK", "gs1:authenticitySecurityFeatureValue": "" },
  });
  await expect(page.getByRole("button", { name: "Product data credential" })).toBeDisabled();
  await page.fill("#sig-issuer", "did:web:dalgiardino.com");
  const [vc] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Product data credential" }).click()]);
  expect(vc.suggestedFilename()).toMatch(/-product-credential\.jwt$/);
  const claims = JSON.parse(Buffer.from(readFileSync((await vc.path())!, "utf8").split(".")[1]!, "base64url").toString());
  expect(claims).toMatchObject({ iss: "did:web:dalgiardino.com", sub: payload.id, vc: { type: ["VerifiableCredential", "ProductDataCredential"] } });
});

// Item 1.19: writing an NFC tag through Web NFC, read back; elsewhere the NDEF message as a file.
test("NFC: without Web NFC, the NDEF file; with it, the URI written to a tag and read back", async ({ page }) => {
  await on(page, "more");
  const nfc = page.locator(".nfc");
  await expect(nfc.getByRole("button", { name: "Write to an NFC tag" })).toBeDisabled();
  await expect(nfc).toContainText("This browser cannot write NFC tags");
  const [file] = await Promise.all([page.waitForEvent("download"), nfc.getByRole("button", { name: "NDEF file" }).click()]);
  const bytes = readFileSync((await file.path())!);
  const rest = "id.gs1.org/01/09506000134376/10/B42?17=271231";
  expect([...bytes.subarray(0, 5)]).toEqual([0xd1, 0x01, 1 + rest.length, 0x55, 0x04]);
  expect(bytes.subarray(5).toString()).toBe(rest);
  // A phone's Web NFC, stood in for: the tag keeps what was written
  await page.addInitScript(() => {
    let tag = "";
    (window as unknown as { NDEFReader: unknown }).NDEFReader = class extends EventTarget {
      async write(message: { records: { data: string }[] }) { tag = message.records[0]!.data; }
      async scan() {
        setTimeout(() => {
          const event = Object.assign(new Event("reading"), { message: { records: [{ recordType: "url", data: new DataView(new TextEncoder().encode(tag).buffer) }] } });
          this.dispatchEvent(event);
        }, 10);
      }
    };
  });
  await page.reload();
  await on(page, "more");
  await nfc.getByRole("button", { name: "Write to an NFC tag" }).click();
  await expect(nfc.locator(".hint")).toHaveText("✓ Written. Read the tag back to check it.");
  await nfc.getByRole("button", { name: "Read the tag back" }).click();
  await expect(nfc.locator(".hint")).toHaveText("✓ The tag holds https://id.gs1.org/01/09506000134376/10/B42?17=271231");
  // With a serial number the key has an EPC, and its link for NFC is offered too
  await qualifier(page, "21", "S1001");
  await on(page, "more");
  await page.selectOption("#epc-prefix", "7");
  await expect(nfc.getByLabel("What to write on the NFC tag").locator("option")).toHaveText(["The GS1 Digital Link URI", "The link for NFC (EPC, hexadecimal)"]);
});

// Item 3.1 (mock-up A of two, 31 October 2026): printer profiles, the module in whole dots within the table's range, a test label.
test("printer profiles: a profile of one's own, the module's dots within the range, the width checked, a test print", async ({ page }) => {
  await on(page, "export");
  const section = page.locator("details.printer");
  await section.locator("summary").click();
  await expect(section.locator(".hint.ok")).toContainText("✓ X 0.500 mm (4 dots at 203 dpi) is within the table's 0.396 to 0.990 mm.");
  await page.selectOption("#prn-module", "6");
  await expect(section.locator(".hint.ok")).toContainText("X 0.751 mm (6 dots at 203 dpi)");
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^BQN,2,6^FD");
  // A narrow printer of one's own: the label no longer fits
  await page.selectOption("#prn-profile", "new");
  await page.fill("#prn-name", "Desk printer");
  await page.fill("#prn-dpi", "300");
  await page.fill("#prn-width", "15");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("#prn-profile")).toHaveValue(/^own-/);
  await expect((await printFile(page, "ZPL (300 dpi)"))).toBeVisible();
  await expect(section.locator(".hint.error")).toContainText("Desk printer prints 15 mm");
  await expect(section.getByRole("button", { name: "Test print (ZPL)" })).toBeDisabled();
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.fill("#prn-width", "104");
  await page.getByRole("button", { name: "Save profile" }).click();
  const [test] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Test print (ZPL)" }).click()]);
  const text = readFileSync((await test.path())!, "utf8");
  expect(text).toContain("^FD50 mm: measure this line^FS");
  expect(text).toContain("^FDPrinter: Desk printer^FS");
  // Kept in this browser
  await page.reload();
  await on(page, "export");
  await openPrinter(page);
  await expect(page.locator("#prn-profile option", { hasText: "Desk printer" })).toHaveCount(1);
});

// Backlog 3.3 and 3.6 (ADR 0002): the print file in the profile's language, TSPL or EPL2 besides ZPL, checked in Labelize.
test("printer languages: a TSPL or EPL2 profile writes its own file, says it is checked in an emulator, refuses what it cannot print", async ({ page }) => {
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "tspl-203");
  await expect(page.locator("details.printer .hint.error")).toContainText("TSPL files are checked in Labelize, an emulator, not yet on a TSPL printer");
  await expect(page.getByRole("button", { name: "ZPL template" })).toHaveCount(0);
  const [tspl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "TSPL (203 dpi)")).click()]);
  expect(tspl.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42.prn");
  const text = readFileSync((await tspl.path())!, "utf8");
  expect(text).toMatch(/^SIZE [\d.]+ mm,[\d.]+ mm\r\n/);
  expect(text).toContain('QRCODE ');
  expect(text).toContain('"https://id.gs1.org/01/09506000134376/10/B42?17=271231"');
  const [test] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Test print (TSPL)" }).click()]);
  expect(test.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42-test-203dpi.prn");
  expect(readFileSync((await test.path())!, "utf8")).toContain('"50 mm: measure this line"');
  // EPL2 has no QR code but on Japanese models: refused, with the reason
  await page.selectOption("#prn-profile", "epl2-203");
  await (await printFile(page, "EPL2 (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("EPL2's QR code is for Japanese printer models only");
  // A profile of one's own in EPL2, kept
  await page.selectOption("#prn-profile", "new");
  await page.fill("#prn-name", "Old warehouse printer");
  await page.selectOption("#prn-language", "epl2");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect((await printFile(page, "EPL2 (203 dpi)"))).toBeVisible();
});

// Backlog 3.7 (ADR 0002): DPL for Datamax-O'Neil and Honeywell printers, checked in Labelize as TSPL and EPL2 are.
test("printer languages: a DPL profile writes a label format in tenths of a millimetre, and refuses a GS1 DataMatrix", async ({ page }) => {
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "dpl-300");
  await expect(page.locator("details.printer .hint.error")).toContainText("DPL files are checked in Labelize, an emulator, not yet on a DPL printer");
  const [dpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "DPL (300 dpi)")).click()]);
  expect(dpl.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42.dpl");
  const text = readFileSync((await dpl.path())!, "latin1");
  expect(text.startsWith("\x02L\rm\rD11\rz\r")).toBe(true);
  expect(text).toMatch(/\r1W1D(\w)\1(?:000)\d{8}MA,https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231\r\r/);
  expect(text.endsWith("\rQ0001\rE\r")).toBe(true);
  const [test] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Test print (DPL)" }).click()]);
  expect(test.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42-test-300dpi.dpl");
  expect(readFileSync((await test.path())!, "latin1")).toContain("50 mm: measure this line");
  // A GS1 DataMatrix: DPL's Data Matrix has no FNC1 in the manual, refused with the reason
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await on(page, "export");
  await (await printFile(page, "DPL (300 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("DPL's Data Matrix (W1c) has no FNC1 in the manual");
});

// Backlog 8.31 (ADR 0002): CPCL for Zebra's portable printers, a profile 48, 72 or 104 mm wide at 203 dpi
test("printer languages: a CPCL profile writes a label session for Zebra's portable printers, and refuses a GS1 DataMatrix", async ({ page }) => {
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "cpcl-203-4in");
  await expect(page.locator("details.printer .hint.error")).toContainText("CPCL files are checked in Labelize, an emulator, not yet on a CPCL printer");
  await expect(page.locator("details.printer")).toContainText("Zebra's Link-OS portable printers take ZPL as well");
  const [cpcl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "CPCL (203 dpi)")).click()]);
  expect(cpcl.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_B42.cpcl");
  const text = readFileSync((await cpcl.path())!, "latin1");
  expect(text).toMatch(/^! 0 200 200 \d+ 1\r\nPAGE-WIDTH \d+\r\n/);
  expect(text).toMatch(/\r\nB QR \d+ \d+ M 2 U \d+\r\nMA,https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231\r\nENDQR\r\n/);
  expect(text.endsWith("\r\nSETMAG 0 0\r\nPRINT\r\n")).toBe(true);
  // A GS1 DataMatrix: the guide's FNC1 (_1) is refused by Labelize, so no test has read it back: refused, ZPL named
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await on(page, "export");
  await (await printFile(page, "CPCL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("CPCL's GS1 DataMatrix is not offered yet");
  await expect(page.locator(".error.small")).toContainText("choose a ZPL printer profile");
});

// Backlog 3.4 and 3.5 (ADR 0002): Argox's PPLA and PPLB, written with the DPL and EPL2 commands Argox's manual gives alike
test("printer languages: PPLA and PPLB profiles write DPL's and EPL2's commands, say so, and refuse what Argox's manual lacks", async ({ page }) => {
  await on(page, "export");
  await openPrinter(page);
  await expect(page.locator("details.printer summary")).toHaveText("Printer (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL)");
  // The example's QR code: PPLA has none
  await page.selectOption("#prn-profile", "ppla-203");
  await expect(page.locator("details.printer .hint.error")).toContainText("PPLA files are written with the DPL commands Argox's manual gives alike, and checked in Labelize as DPL");
  await (await printFile(page, "PPLA (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("PPLA has no QR code");
  // A Data Matrix with the GS1 Digital Link URI: a PPLA label format, as DPL writes it
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("dl-datamatrix");
  await on(page, "export");
  const [ppla] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "PPLA (203 dpi)")).click()]);
  expect(ppla.suggestedFilename()).toBe("dl-datamatrix_01_09506000134376_10_B42.ppla");
  const text = readFileSync((await ppla.path())!, "latin1");
  expect(text.startsWith("\x02L\rm\rD11\rz\r")).toBe(true);
  expect(text).toMatch(/\r1W1c(\w)\1(?:000)\d{8}2000\d{6}https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231\r/);
  // PPLB has no Data Matrix
  await page.selectOption("#prn-profile", "pplb-203");
  await expect(page.locator("details.printer .hint.error")).toContainText("PPLB files are written with the EPL2 commands Argox's manual gives alike, and checked in Labelize as EPL2");
  await (await printFile(page, "PPLB (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("PPLB has no Data Matrix");
  // GS1-128: (10) before (17) is refused in EPL2's name and its reason; an SSCC alone, PPLB's B command with 1E
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-128");
  await on(page, "export");
  await (await printFile(page, "PPLB (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("PPLB is written with EPL2's commands, which its manual gives alike: EPL2's GS1-128 (UCC/EAN 128) carries an element string of no predefined length only last");
  await on(page, "data");
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "export");
  const [pplb] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "PPLB (203 dpi)")).click()]);
  expect(pplb.suggestedFilename()).toBe("gs1-128_00_106141411234567897.pplb");
  const commands = readFileSync((await pplb.path())!, "latin1");
  expect(commands).toMatch(/^\r\nN\r\nq\d+\r\n/);
  expect(commands).toMatch(/\r\nB\d+,\d+,0,1E,\d,\d,\d+,N,"00106141411234567897"\r\n/);
});

// Item 4.1 (mock-up A of two, 31 October 2026): the GS1 Logistic Label for an SSCC (General Specifications 6.6).
test("the GS1 Logistic Label: free text, data titles, GS1-128 with the SSCC lowest, each symbol read back", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24(10)ABC123");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "a6");
  await expect(page.locator(".preview .error")).toContainText("the A6 label is 148 mm high");
  await labelKind(page, "a5");
  await (await option(page, "#opt-from")).fill("Dal Giardino S.p.A.\nVia Roma 1, Milano");
  await (await option(page, "#opt-to")).fill("Supermarket DC 12");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label A5 · 2 GS1-128 symbols");
  await expect(page.locator(".caption")).toContainText("label 148.0 × 210.0 mm");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]C1 (00)106141411234567897 and ]C1 (02)09506000134376(37)24(10)ABC123", { timeout: 30_000 });
  await on(page, "export");
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF", exact: true }).click()]);
  expect(readFileSync((await pdf.path())!).subarray(0, 4).toString()).toBe("%PDF");
  // In ZPL (backlog 3.2): A5 is wider than a 4-inch printer prints, refused; a 6-inch printer of one's own writes it, each
  // GS1-128 a ^BC, the label's text and rules with it; its test label too. Another language refuses it, with the reason.
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("The label is 148.0 mm wide");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "new");
  await page.fill("#prn-name", "Six-inch printer");
  await page.fill("#prn-width", "168");
  await page.getByRole("button", { name: "Save profile" }).click();
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const text = readFileSync((await zpl.path())!, "utf8");
  expect(text.match(/\^BCN/g)).toHaveLength(2);
  expect(text).toContain("^PW1183\n^LL1678"); // 148 × 210 mm at 203 dpi
  expect(text).toContain("^FDDal Giardino S.p.A.^FS");
  expect(text).toMatch(/\^GB1183,2,2\^FS/);
  const [test] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Test print (ZPL)" }).click()]);
  expect(readFileSync((await test.path())!, "utf8")).toContain("50 mm: measure this line");
  await page.selectOption("#prn-profile", "tspl-203");
  await (await printFile(page, "TSPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("TSPL's GS1-128 is offered for an SSCC (00) alone");
});

// Item 4.1, a second language for the data titles (7 November 2026, mock-up A of two, taken under the owner's rule; B
// put it on the English title's line): each title's second line under it, in the drawing, the ZPL and the work saved.
test("the GS1 Logistic Label: the data titles also in Portuguese, Spanish, French, German or Italian, on the label, in ZPL and in the work saved", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Dal Giardino S.p.A.");
  await expect(page.locator(".preview .error")).toHaveCount(0);
  await expect(page.locator("#opt-logistic-second")).toHaveValue("none");
  await expect(page.locator("#opt-logistic-second option")).toHaveText(["English only", "Português", "Español", "Français", "Deutsch", "Italiano"]);
  const plain = await page.locator(".preview .symbol svg").innerHTML();
  // The second line takes room: with who sends it this label no longer fits its page, refused with the reason
  await (await option(page, "#opt-logistic-second")).selectOption("pt-BR");
  await expect(page.locator(".preview .error")).toContainText("The label's text and symbols need 155 mm; the 4 × 6 in label is 152.4 mm high"); // with the free text at 3 mm
  await (await option(page, "#opt-from")).fill("");
  await expect(page.locator(".preview .error")).toHaveCount(0);
  await expect.poll(() => page.locator(".preview .symbol svg").innerHTML()).not.toBe(plain);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]C1 (00)106141411234567897 and ]C1 (02)09506000134376(37)24", { timeout: 30_000 });
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const text = readFileSync((await zpl.path())!, "utf8");
  expect(text).toContain("^CI28");
  for (const title of ["CONTENT", "CONTEÚDO", "COUNT", "QUANTIDADE", "SSCC"]) expect(text).toContain(`^FD${title}^FS`);
  // The work saved keeps it; Start over forgets it; Open… brings it back, and Spanish then writes its own titles
  await on(page, "more");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const savedPath = (await saved.path())!;
  expect((JSON.parse(readFileSync(savedPath, "utf8")) as { settings: Record<string, unknown> }).settings.logisticSecond).toBe("pt-BR");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await page.getByLabel("Open a saved work").setInputFiles(savedPath);
  await expect(page.locator(".work-note")).toContainText("Opened");
  await on(page, "label");
  await expect(page.locator("#opt-logistic-second")).toHaveValue("pt-BR");
  await (await option(page, "#opt-logistic-second")).selectOption("es");
  await on(page, "export");
  const [spanish] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const es = readFileSync((await spanish.path())!, "utf8");
  for (const title of ["CONTENIDO", "CANTIDAD"]) expect(es).toContain(`^FD${title}^FS`);
  expect(es).not.toContain("^FDCONTEÚDO^FS");
  // German, French and Italian write theirs (the owner, 8 November 2026)
  for (const [language, titles] of [["de", ["INHALT", "ANZAHL"]], ["fr", ["CONTENU", "QUANTITÉ"]], ["it", ["CONTENUTO", "QUANTITÀ"]]] as const) {
    await on(page, "label");
    await (await option(page, "#opt-logistic-second")).selectOption(language);
    await expect(page.locator(".preview .error")).toHaveCount(0);
    await on(page, "export");
    const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
    const zplText = readFileSync((await download.path())!, "utf8");
    for (const title of titles) expect(zplText).toContain(`^FD${title}^FS`);
    expect(zplText).not.toContain("^FDCONTENIDO^FS");
  }
  // In Portuguese, the option's name and its first choice
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(page.locator('label[for="opt-logistic-second"]')).toHaveText("Títulos de dados também em");
  await expect(page.locator("#opt-logistic-second option").first()).toHaveText("Só em inglês");
});

// Item 4.1, From and To wrapped (8 November 2026, an open point since session 26): a line too long for its half of the
// label went on under the other column; now broken between words, at 3 mm when 3.5 mm leaves the label too short.
test("the GS1 Logistic Label: From and To wrapped within their columns, smaller before refused, the refusal naming them", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Distribuidora de Alimentos Dal Giardino Ltda.\nAvenida Engenheiro Luís Carlos Berrini 1748, São Paulo SP");
  await (await option(page, "#opt-to")).fill("Supermercados Exemplo S.A. — Centro de Distribuição 12\nRodovia Anhanguera km 26, Cajamar SP");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label 4 × 6 in · 1 GS1-128 symbol");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.slice(0, 9)).toEqual(["FROM", "Distribuidora de", "Alimentos Dal", "Giardino Ltda.", "Avenida", "Engenheiro Luís", "Carlos Berrini", "1748, São Paulo", "SP"]);
  expect(fields.slice(9, 17)).toEqual(["TO", "Supermercados", "Exemplo S.A. —", "Centro de", "Distribuição 12", "Rodovia", "Anhanguera km 26,", "Cajamar SP"]);
  expect(fields).not.toContain("Distribuidora de Alimentos Dal Giardino Ltda.");
  // Too long even at 3 mm: refused, the free text among the cures, in Portuguese too
  await on(page, "label");
  await (await option(page, "#opt-from")).fill(Array(12).fill("Avenida Engenheiro Luís Carlos Berrini 1748, São Paulo SP").join("\n"));
  await expect(page.locator(".preview .error")).toContainText("Choose a smaller size, fewer element strings, shorter text in From and To, or the larger label.");
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(page.locator(".preview .error")).toContainText("textos mais curtos em De e Até, ou a etiqueta maior.");
});

// Item 4.1, From and To broken within a word (8 November 2026, an open point since session 41): a word too long for its
// column was broken between its characters; now after a hyphen, slash or comma first, never inside a postcode.
test("the GS1 Logistic Label: a word too long for its column broken after a hyphen, slash or comma, a postcode kept whole", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Hortifrutigranjeira-Cooperativa\nRua Augusta,1500,Consolação\nCEP 01305-100");
  await (await option(page, "#opt-to")).fill("Armazém/Recebimento");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label 4 × 6 in · 1 GS1-128 symbol");
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.slice(0, 9)).toEqual(["FROM", "Hortifrutigranjeira-", "Cooperativa", "Rua Augusta,1500,", "Consolação", "CEP 01305-100", "TO", "Armazém/", "Recebimento"]);
});

// Session 50 (8 November 2026): two marks in a row kept together, the line broken after the last, so that on A5 the
// column's edge, which falls between the comma and the hyphen, does not start a line with the hyphen.
test("the GS1 Logistic Label: two marks in a row kept together, no line starting with a mark", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "a5");
  await (await option(page, "#opt-from")).fill("Cooperativa Supermercados,-Agroindustrial");
  await (await option(page, "#opt-to")).fill("");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label A5");
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "new");
  await page.fill("#prn-name", "Six-inch printer");
  await page.fill("#prn-width", "168");
  await page.getByRole("button", { name: "Save profile" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.slice(0, 4)).toEqual(["FROM", "Cooperativa", "Supermercados,-", "Agroindustrial"]);
});

// Session 53 (9 November 2026), the open points of session 50: a postcode written with a space is kept on one line, and
// a number too long for the column, broken between its digits, does not start a line with its hyphen.
test("the GS1 Logistic Label: a postcode with a space kept whole, no line starting with a mark inside a long number", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Avenida Paulista 1578 CEP 01310 200\nPedido 450001234567891-0000012345");
  await (await option(page, "#opt-to")).fill("");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label 4 × 6 in · 1 GS1-128 symbol");
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.slice(0, 7)).toEqual(["FROM", "Avenida Paulista", "1578 CEP", "01310 200", "Pedido", "45000123456789", "1-0000012345"]);
});

// Session 55 (9 November 2026), the last open point of From and To: the marks a word starts with stay with it, rather than
// ending the line before it; when they alone keep the word from fitting a line, it is broken after them, not in its letters.
test("the GS1 Logistic Label: the marks a word starts with kept with it", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Doca 3 --Hortifrutigranjeira\nCooperativa ,-Agroindustrial\nSetor --Superintendência-Administrativa");
  await (await option(page, "#opt-to")).fill("");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label 4 × 6 in · 1 GS1-128 symbol");
  await on(page, "export");
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields.slice(0, 8)).toEqual(["FROM", "Doca 3", "--Hortifrutigranjeira", "Cooperativa", ",-Agroindustrial", "Setor --", "Superintendência-", "Administrativa"]);
});

// Item 4.1 in TSPL and DPL (6 November 2026): the GS1 Logistic Label of an SSCC alone, which their GS1-128 carries.
test("the GS1 Logistic Label of an SSCC alone in TSPL and DPL", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "4x6");
  await (await option(page, "#opt-from")).fill("Dal Giardino S.p.A.");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label 4 × 6 in · 1 GS1-128 symbol");
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "tspl-203");
  const [tspl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "TSPL (203 dpi)")).click()]);
  const tsplFile = readFileSync((await tspl.path())!, "utf8");
  expect(tsplFile).toMatch(/^SIZE 101\.6 mm,152\.4 mm\r$/m);
  expect(tsplFile).toMatch(/^BARCODE \d+,\d+,"EAN128",\d+,0,0,4,4,"00106141411234567897"\r$/m);
  expect(tsplFile).toMatch(/^TEXT \d+,\d+,"\d",0,\d+,\d+,"Dal Giardino S\.p\.A\."\r$/m);
  expect(tsplFile).toMatch(/^BAR 0,\d+,812,2\r$/m);
  await page.selectOption("#prn-profile", "dpl-203");
  const [dpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "DPL (203 dpi)")).click()]);
  const dplFile = readFileSync((await dpl.path())!, "latin1");
  expect(dplFile).toMatch(/\r1q\d\d\d{3}\d{8}0010614141123456789\r/);
  expect(dplFile).toMatch(/\r1\d{3}000\d{8}Dal Giardino S\.p\.A\.\r/);
});

// Item 4.1 (mock-up A of two, 2 November 2026): a 2D symbol to the right of the GS1 Logistic Label's middle block
// (General Specifications 6.6.4.1.1), read back with the GS1-128 symbols, and in the ZPL as ^BQ.
test("the GS1 Logistic Label with a QR code beside its data, read back, and in ZPL", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24(10)ABC123");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "a5");
  await expect(page.locator("#opt-logistic-2d")).toHaveValue("none");
  await (await option(page, "#opt-logistic-2d")).selectOption("dl-qrcode");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label A5 · 2 GS1-128 symbols · QR code (GS1 Digital Link) · 33 × 33 = 1,089 modules");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]C1 (00)106141411234567897 and ]C1 (02)09506000134376(37)24(10)ABC123 and " +
      "]Q1 https://id.gs1.org/00/106141411234567897?02=09506000134376&37=24&10=ABC123", { timeout: 30_000 });
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "new");
  await page.fill("#prn-name", "Six-inch printer");
  await page.fill("#prn-width", "168");
  await page.getByRole("button", { name: "Save profile" }).click();
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toMatch(/\^BY1,3\.0,1\^FO\d+,\d+\^BQN,2,6\^FDMA,https:\/\/id\.gs1\.org\/00\/106141411234567897\?02=/);
  // A GS1 DataMatrix instead: the element string
  await on(page, "label");
  await (await option(page, "#opt-logistic-2d")).selectOption("gs1-datamatrix");
  await expect(page.locator(".caption")).toContainText("· GS1 DataMatrix ·");
});

// The interface's languages (the owner, 31 October 2026; ADR 0003): English, Brazilian Portuguese and Spanish, the
// language chosen kept for the next visit; the core's and the Syntax Engine's messages translated too.
test("the interface in Brazilian Portuguese and Spanish, kept for the next visit, messages included", async ({ page }) => {
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator("#identify-title")).toHaveText("1 O que o código identifica?");
  await expect(page.locator("#scan-title")).toHaveText("2 Onde é lido?");
  await on(page, "scan");
  await expect(page.getByRole("group", { name: "É lido num ponto de venda do varejo geral?" })).toBeVisible();
  await on(page, "data");
  await expect(page.locator(".attr").first().getByRole("combobox")).toHaveValue("(10) Lote");
  // What was typed stays; a core message and an engine message in Portuguese
  await expect(page.locator("#key-value")).toHaveValue("09506000134376");
  await page.fill("#key-value", "09506000134377");
  await expect(page.locator("#key-hint")).toHaveText("O dígito verificador não confere: deveria ser 6.");
  await page.fill("#key-value", "09506000134376");
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)271331");
  await page.getByRole("button", { name: "Preencher" }).click();
  await expect(page.locator(".paste .hint")).toContainText("A data tem um mês inválido.");
  // Kept for the next visit
  await page.reload();
  await expect(page.locator("#identify-title")).toHaveText("1 O que o código identifica?");
  await on(page, "more");
  await page.selectOption("#language", "es");
  await expect(page.locator("#identify-title")).toHaveText("1 ¿Qué identifica el código?");
  await expect(page.getByRole("button", { name: "Ejemplo", exact: true })).toBeVisible();
  await page.selectOption("#language", "en");
  await expect(page.locator("#identify-title")).toHaveText("1 What does the code identify?");
});

// French, German and Italian (the owner, 8 November 2026): the same menu, the same catalogues, the same messages.
test("the interface in French, German and Italian, kept for the next visit, messages included", async ({ page }) => {
  await on(page, "more");
  await expect(page.locator("#language option")).toHaveText(["English", "Português (Brasil)", "Español", "Français", "Deutsch", "Italiano"]);
  await page.selectOption("#language", "fr");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("#identify-title")).toHaveText("1 Qu’est-ce que le code identifie ?");
  await expect(page.locator("#scan-title")).toHaveText("2 Où est-il lu ?");
  await on(page, "data");
  await expect(page.locator("#key-value")).toHaveValue("09506000134376");
  await page.fill("#key-value", "09506000134377");
  await expect(page.locator("#key-hint")).toHaveText("La clé de contrôle ne correspond pas : elle devrait être 6.");
  await page.fill("#key-value", "09506000134376");
  await on(page, "more");
  await page.selectOption("#language", "de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.locator("#identify-title")).toHaveText("1 Was identifiziert der Code?");
  await on(page, "scan");
  await expect(page.getByRole("group", { name: "Wird er an einer allgemeinen Einzelhandelskasse gescannt?" })).toBeVisible();
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)271331");
  await page.getByRole("button", { name: "Ausfüllen" }).click();
  await expect(page.locator(".paste .hint")).toContainText("Das Datum enthält einen ungültigen Monat.");
  // Kept for the next visit
  await page.reload();
  await expect(page.locator("#identify-title")).toHaveText("1 Was identifiziert der Code?");
  await on(page, "more");
  await page.selectOption("#language", "it");
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect(page.locator("#identify-title")).toHaveText("1 Che cosa identifica il codice?");
  await expect(page.getByRole("button", { name: "Esempio", exact: true })).toBeVisible();
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134352(17)271331");
  await page.getByRole("button", { name: "Compila" }).click();
  await expect(page.locator(".paste .hint")).toContainText("La data contiene un mese dell’anno non valido.");
});

test("a browser in German, French or Italian opens the studio in its language, a new text block's months in it too", async ({ browser }) => {
  for (const [locale, title, fill, own, text, months, december] of [
    ["de-AT", "1 Was identifiziert der Code?", "Ausfüllen", "Selbst ein Symbol wählen", "+ Text", "de", "DEZ"],
    ["fr-CA", "1 Qu’est-ce que le code identifie ?", "Remplir", "Choisir un symbole soi-même", "+ Texte", "fr", "DEC"],
    ["it-IT", "1 Che cosa identifica il codice?", "Compila", "Scegli tu un simbolo", "+ Testo", "it", "DIC"],
  ] as const) {
    const context = await browser.newContext({ locale, viewport: { width: 1400, height: 950 } });
    const page = await context.newPage();
    await page.goto("/#/label");
    await expect(page.locator("#identify-title")).toHaveText(title);
    await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
    await page.getByRole("button", { name: fill }).click();
    await page.getByRole("button", { name: own }).click();
    await labelKind(page, "designer");
    await page.getByRole("button", { name: text, exact: true }).click();
    await page.fill("#el-text", "EXP {17:DD MMM YYYY}");
    await expect(page.locator("#el-months")).toHaveValue(months);
    await expect(page.locator(`.preview .symbol svg [aria-label="EXP 31 ${december} 2027"]`)).toHaveCount(1);
    await context.close();
  }
});

test("a browser in Portuguese opens the studio in Portuguese", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR" });
  const page = await context.newPage();
  await page.goto("/#/label");
  await expect(page.locator("#identify-title")).toHaveText("1 O que o código identifica?");
  await context.close();
});

// A text block's month names start in the interface's language (the owner, 3 November 2026): DEZ in Portuguese.
test("a label of one's own in Portuguese: a new text block writes its months in Portuguese", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR", viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  await page.goto("/#/label");
  await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Preencher" }).click();
  await page.getByRole("button", { name: "Escolher o símbolo você mesmo" }).click();
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Texto" }).click();
  await page.fill("#el-text", "VAL {17:MMM YYYY}");
  await expect(page.locator("#el-months")).toHaveValue("pt");
  await expect(page.locator('.preview .symbol svg [aria-label="VAL DEZ 2027"]')).toHaveCount(1);
  await expect(page.locator("label[for=el-months]")).toHaveText("Nomes dos meses");
  await context.close();
});

// Item 4.2 (mock-up A of two, 3 November 2026): a label of one's own, barcodes and text blocks placed on a page, each
// chosen by a click or in the list and moved by dragging; every barcode read back by the scan test.
test("a label of one's own: barcodes and text placed and moved, read back, exported", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  await expect(page.locator(".caption")).toHaveText("A label of my own 100 × 60 mm · QR code (GS1 Digital Link)");
  await page.fill("#page-width", "150");
  await page.fill("#page-height", "90");
  // A text block with a field from the data, then a GS1-128 with two of the three element strings
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-text", "BATCH ");
  await page.selectOption("#el-field", "{10}");
  await expect(page.locator("#el-text")).toHaveValue("BATCH {10}");
  await page.fill("#el-x", "70");
  await page.fill("#el-y", "6");
  await expect(page.locator('.preview .symbol svg [aria-label="BATCH B42"]')).toHaveCount(1);
  // A date field in a format (step c): each date offered in the formats with the value it gives
  await page.fill("#el-text", "BATCH {10}\nEXP ");
  await expect(page.locator('#el-field option[value="{17:DD.MM.YYYY}"]')).toHaveText("{17:DD.MM.YYYY} — 31.12.2027");
  await page.selectOption("#el-field", "{17:DD.MM.YYYY}");
  await expect(page.locator("#el-text")).toHaveValue("BATCH {10}\nEXP {17:DD.MM.YYYY}");
  await expect(page.locator('.preview .symbol svg [aria-label="EXP 31.12.2027"]')).toHaveCount(1);
  // The month's abbreviation in the text block's language: English here, Portuguese or Spanish when chosen
  await expect(page.locator("#el-months")).toHaveCount(0);
  await page.fill("#el-text", "VAL {17:DD MMM YYYY}");
  await expect(page.locator('.preview .symbol svg [aria-label="VAL 31 DEC 2027"]')).toHaveCount(1);
  await expect(page.locator("#el-months")).toHaveValue("en");
  await page.selectOption("#el-months", "pt");
  await expect(page.locator('.preview .symbol svg [aria-label="VAL 31 DEZ 2027"]')).toHaveCount(1);
  await expect(page.locator('#el-field option[value="{17:DD MMM YYYY}"]')).toHaveText("{17:DD MMM YYYY} — 31 DEZ 2027");
  await page.selectOption("#el-months", "es");
  await expect(page.locator('.preview .symbol svg [aria-label="VAL 31 DIC 2027"]')).toHaveCount(1);
  // A format after an AI that is not a date is refused, naming it
  await page.fill("#el-text", "BATCH {10:DD/MM/YYYY}");
  await expect(page.locator("p.error", { hasText: "(10) is not a date, so its field takes no date format." })).toBeVisible();
  await page.fill("#el-text", "BATCH {10}\nEXP {17:DD.MM.YYYY}");
  await page.getByRole("button", { name: "+ Barcode" }).click();
  await page.selectOption("#el-symbol", "gs1-128");
  await page.getByRole("checkbox", { name: "(10)B42" }).uncheck();
  await page.fill("#el-x", "10");
  await page.fill("#el-y", "48");
  await expect(page.locator(".caption")).toHaveText("A label of my own 150 × 90 mm · QR code (GS1 Digital Link), GS1-128");
  // The first text block lies under the QR code: named, then moved out of the way by dragging it
  await expect(page.locator(".design-problems")).toContainText("overlap: a barcode's quiet zones must stay clear");
  const overlay = page.locator(".design-overlay");
  await page.locator(".design-list button", { hasText: "“{01}”" }).click();
  await page.fill("#el-y", "40");
  await page.fill("#el-x", "60");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  const qr = page.locator('.design-overlay rect[data-id="e1"]');
  await qr.scrollIntoViewIfNeeded();
  const box = (await qr.boundingBox())!;
  const pxPerMm = (await overlay.boundingBox())!.width / 150;
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 4 + 5 * pxPerMm, box.y + 4, { steps: 3 });
  await page.mouse.move(box.x + 4 + 110 * pxPerMm, box.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText(/QR code/);
  await expect(page.locator("#el-x")).toHaveValue("112");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]C1 (01)09506000134376(17)271231 and ]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231", { timeout: 30_000 });
  // Exported as PDF; in ZPL a 150 mm label is wider than the 104 mm printer prints
  await on(page, "export");
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF", exact: true }).click()]);
  expect(readFileSync((await pdf.path())!).subarray(0, 4).toString()).toBe("%PDF");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("The label is 150.0 mm wide");
  // Deleting the selected element takes it off the page
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "GS1-128" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator(".caption")).toHaveText("A label of my own 150 × 90 mm · QR code (GS1 Digital Link)");
  // On a 100 mm label the QR code, at 112 mm, would print past the edge: refused; moved inside, the ZPL has the printer's
  // own commands, each element where the page puts it
  await page.fill("#page-width", "100");
  await on(page, "export");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("runs past the label's edge");
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "QR code" }).click();
  await page.fill("#el-x", "5");
  await page.fill("#el-y", "5");
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  const dots = (mm: number) => Math.round((mm / 25.4) * 203);
  expect(file).toContain(`^PW${dots(100)}\n^LL${dots(90)}`);
  expect(file).toContain(`^FO${dots(70)},${dots(6)}^A0N`);
  expect(file).toContain("^FDBATCH B42^FS");
  expect(file).toContain("^FDEXP 31.12.2027^FS");
  expect(file).toMatch(/\^BQN,2,\d+\^FDMA,https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231\^FS/);
  await expect(page.locator(".error.small")).toHaveCount(0);
  // In DPL: records by their bottom left corner, rows up from the label's bottom in tenths of a millimetre (the text at
  // 70 mm, 559 dots at 203 dpi, so column 0699), the text in the printer's internal fonts, the QR code with W1D
  await openPrinter(page);
  await page.selectOption("#prn-profile", "dpl-203");
  const [dpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "DPL (203 dpi)")).click()]);
  const dplFile = readFileSync((await dpl.path())!, "latin1");
  expect(dplFile).toMatch(/\r1[0-2](\w)\1(?:000)\d{4}0699BATCH B42\r/);
  expect(dplFile).toMatch(/\r1[0-2](\w)\1(?:000)\d{4}0699EXP 31\.12\.2027\r/);
  expect(dplFile).toMatch(/\r1W1D\w\w000\d{8}MA,https:\/\/id\.gs1\.org\/01\/09506000134376\/10\/B42\?17=271231\r\r/);
  expect(dplFile.endsWith("\rQ0001\rE\r")).toBe(true);
  await expect(page.locator(".error.small")).toHaveCount(0);
});

// Item 4.2, step b (mock-up B of two, the owner's choice of 3 November 2026): lines and boxes on a label of one's own,
// one "+ Shape" beside the barcodes and text, the shape chosen in its properties; a frame clear of the barcodes is not
// an overlap, a line across one is; in ZPL each with ^GB where the page puts it.
test("a label of one's own: shapes added, changed, sized, named, and written in ZPL", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  // The QR code at the top left
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter"); // under a phone's tab bar
  await page.fill("#el-x", "5");
  await page.fill("#el-y", "5");
  // A shape starts as a line across: its width is its length, its height its thickness (not typed)
  await page.getByRole("button", { name: "+ Shape" }).click();
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Line across 40 mm");
  await expect(page.locator("#el-shape")).toHaveValue("across");
  await expect(page.locator("#el-height-mm")).toBeDisabled();
  await expect(page.locator("#el-height-mm")).toHaveValue("0.5");
  // Made a box: the line's length its width; then a frame around the label
  await page.selectOption("#el-shape", "box");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 40 × 20 mm");
  await page.fill("#el-width", "96");
  await page.fill("#el-height-mm", "56");
  await page.fill("#el-thickness", "0.8");
  await page.fill("#el-x", "2");
  await page.fill("#el-y", "2");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 96 × 56 mm");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  // A filled box: its outline's thickness no longer asked
  await page.selectOption("#el-shape", "filled");
  await expect(page.locator("#el-thickness")).toBeDisabled();
  await page.selectOption("#el-shape", "box");
  // A line down across the QR code overlaps it; moved to the right it does not
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "down");
  await expect(page.locator("#el-width")).toBeDisabled();
  await page.fill("#el-height-mm", "30");
  await page.fill("#el-x", "10");
  await page.fill("#el-y", "6");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Line down 30 mm");
  await expect(page.locator(".design-problems")).toContainText("Line down 30 mm");
  await page.fill("#el-x", "60");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  // Drawn on the page: the frame's four sides and the line among its rectangles
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  const dots = (mm: number) => Math.round((mm / 25.4) * 203);
  expect(file).toContain(`^FO${dots(2)},${dots(2)}^GB${dots(98) - dots(2)},${dots(58) - dots(2)},${dots(0.8)}^FS`);
  expect(file).toContain(`^FO${dots(60)},${dots(6)}^GB${dots(60.5) - dots(60)},${dots(36) - dots(6)},${dots(60.5) - dots(60)}^FS`);
  // Past the label's edge, a line is named on the page and refused in the print file
  await on(page, "label");
  await page.fill("#el-height-mm", "60");
  await expect(page.locator(".design-problems")).toContainText("Line down 60 mm goes past the label's edge.");
  await on(page, "export");
  await (await printFile(page, "ZPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("A line or box runs past the label's edge");
});

// Item 4.3 (mock-up A of two, 3 November 2026): Save downloads the work, Open… takes it back after Start over — the data,
// the choices and a label of one's own; the ZPL downloaded here carries the same work and opens too; a ZPL made
// elsewhere is refused, saying why.
test("the work saved and opened again, from its file or from the ZPL; a ZPL made elsewhere refused", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)LOT7(17)280930");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await page.fill("#el-x", "5");
  await page.fill("#el-y", "5");
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-text", "VAL {17:DD MMM YYYY}");
  await page.selectOption("#el-months", "pt");
  await page.fill("#el-x", "50");
  await page.fill("#el-y", "40");
  const drawn = '.preview .symbol svg [aria-label="VAL 30 SET 2028"]';
  await expect(page.locator(drawn)).toHaveCount(1);
  const caption = "A label of my own 100 × 60 mm · QR code (GS1 Digital Link)";
  await expect(page.locator(".caption")).toHaveText(caption);
  await on(page, "more");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  expect(saved.suggestedFilename()).toBe("dl-qrcode_01_09506000134376_10_LOT7.gs1-work.json");
  const savedPath = (await saved.path())!;
  const work = JSON.parse(readFileSync(savedPath, "utf8")) as { format: string; identification: { qualifiers: Record<string, string> }; page: { elements: unknown[] } };
  expect([work.format, work.identification.qualifiers["10"], work.page.elements.length]).toEqual(["gs1-label-studio.work", "LOT7", 3]);
  await expect(page.locator(".work-note")).toContainText(`Saved as ${saved.suggestedFilename()}: Open… takes it back`);
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const zplPath = (await zpl.path())!;
  expect(readFileSync(zplPath, "utf8")).toMatch(/^\^XA\n\^FX GS1 Label Studio work 1\/\d+ /);
  for (const file of [savedPath, zplPath]) {
    await on(page, "more");
    await page.getByRole("button", { name: "Example", exact: true }).click();
    await on(page, "data");
    await expect(page.locator("#q-10")).toHaveValue("B42");
    await on(page, "more");
    await page.getByLabel("Open a saved work").setInputFiles(file);
    await expect(page.locator(".work-note")).toContainText("Opened");
    await on(page, "data");
    await expect(page.locator("#q-10")).toHaveValue("LOT7");
    await on(page, "label");
    await expect(page.locator(".caption")).toHaveText(caption);
    await expect(page.locator(drawn)).toHaveCount(1);
    await page.locator(".design-list button", { hasText: "VAL" }).press("Enter");
    await expect(page.locator("#el-months")).toHaveValue("pt");
  }
  await on(page, "more");
  await page.getByLabel("Open a saved work").setInputFiles({ name: "hello.zpl", mimeType: "text/plain", buffer: Buffer.from("^XA^FO50,50^A0N,50^FDHello^FS^XZ") });
  await expect(page.locator(".work-note.error")).toHaveText(
    "hello.zpl: This ZPL carries no work: only the ZPL that GS1 Label Studio downloads can be opened here.×");
  await page.locator(".work-note").getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".work-note")).toHaveCount(0);
});

// Item 4.2, time parts (7 November 2026): a date followed by a time, such as (7003), offered in its date and time
// formats too, hh and mm in lower case beside the date's capitals; a time after a date that carries none refused.
test("a label of one's own: a date's time in hh and mm, in the drawing and the ZPL", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(17)271231(7003)2712311530(8008)271231064512");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Text" }).click();
  await expect(page.locator(".designer .hint", { hasText: "A date with a time" })).toHaveText(
    "A date with a time, such as {7003:DD/MM/YYYY hh:mm}, takes hh, mm and ss in lower case, so that MM stays the month.");
  // (7003) offers its date's formats and its date and time's; (17) its date's only
  await expect(page.locator('#el-field option[value="{7003:DD/MM/YYYY hh:mm}"]')).toHaveText("{7003:DD/MM/YYYY hh:mm} — 31/12/2027 15:30");
  await expect(page.locator('#el-field option[value="{7003:hh:mm}"]')).toHaveText("{7003:hh:mm} — 15:30");
  await expect(page.locator('#el-field option[value="{7003:DD.MM.YYYY}"]')).toHaveText("{7003:DD.MM.YYYY} — 31.12.2027");
  await expect(page.locator('#el-field option[value^="{17:"]')).toHaveCount(5);
  await expect(page.locator('#el-field option[value^="{7003:"][value$="ss}"]')).toHaveCount(0); // (7003) carries no seconds
  await expect(page.locator('#el-field option[value="{8008:YYYY-MM-DD hh:mm:ss}"]')).toHaveText("{8008:YYYY-MM-DD hh:mm:ss} — 2027-12-31 06:45:12");
  await page.fill("#el-text", "EXP ");
  await page.selectOption("#el-field", "{7003:YYYY-MM-DD hh:mm}");
  await expect(page.locator("#el-text")).toHaveValue("EXP {7003:YYYY-MM-DD hh:mm}");
  await expect(page.locator('.preview .symbol svg [aria-label="EXP 2027-12-31 15:30"]')).toHaveCount(1);
  // A time after a date that carries none is refused, naming the AI
  await page.fill("#el-text", "EXP {17:DD/MM/YYYY hh:mm}");
  await expect(page.locator("p.error", { hasText: "(17) carries no time, so its field takes no hh, mm or ss." })).toBeVisible();
  await page.fill("#el-text", "EXP {7003:DD/MM/YYYY hh.mm}");
  await expect(page.locator('.preview .symbol svg [aria-label="EXP 31/12/2027 15.30"]')).toHaveCount(1);
  await page.fill("#el-y", "52");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^FDEXP 31/12/2027 15.30^FS");
});

test("a label of one's own: a date of birth, YYYYMMDD, in its century, and (7251)'s time, in the drawing and the ZPL", async ({ page }) => {
  await page.fill("#paste", "(8018)950600013435200008(7250)19600115");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix"); // smaller than the GSRN's DataBar Expanded
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Text" }).click();
  // (7250) offers its date's five formats, its year as given (by the rule for YYMMDD, 60 would be 2060), no time
  await expect(page.locator('#el-field option[value^="{7250:"]')).toHaveCount(5);
  await expect(page.locator('#el-field option[value="{7250:DD/MM/YYYY}"]')).toHaveText("{7250:DD/MM/YYYY} — 15/01/1960");
  await expect(page.locator('#el-field option[value="{7250:DD MMM YYYY}"]')).toHaveText("{7250:DD MMM YYYY} — 15 JAN 1960");
  await expect(page.locator(".designer .hint", { hasText: "A date with a time" })).toHaveCount(0);
  await page.fill("#el-text", "DOB ");
  await page.selectOption("#el-field", "{7250:DD/MM/YYYY}");
  await expect(page.locator("#el-text")).toHaveValue("DOB {7250:DD/MM/YYYY}");
  await expect(page.locator('.preview .symbol svg [aria-label="DOB 15/01/1960"]')).toHaveCount(1);
  await page.fill("#el-text", "DOB {7250:DD/MM/YYYY hh:mm}");
  await expect(page.locator("p.error", { hasText: "(7250) carries no time, so its field takes no hh, mm or ss." })).toBeVisible();
  // (7251) DOB TIME: its date and time's formats too, the time from the digits after the eight of the date
  await on(page, "data");
  await page.fill("#paste", "(8018)950600013435200008(7251)196001150830");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await expect(page.locator(".designer .hint", { hasText: "A date with a time" })).toBeVisible();
  await expect(page.locator('#el-field option[value="{7251:DD/MM/YYYY hh:mm}"]')).toHaveText("{7251:DD/MM/YYYY hh:mm} — 15/01/1960 08:30");
  await expect(page.locator('#el-field option[value="{7251:hh:mm}"]')).toHaveText("{7251:hh:mm} — 08:30");
  await expect(page.locator('#el-field option[value^="{7251:"][value$="ss}"]')).toHaveCount(0);
  await page.fill("#el-text", "DOB {7251:DD/MM/YYYY hh:mm}");
  await expect(page.locator('.preview .symbol svg [aria-label="DOB 15/01/1960 08:30"]')).toHaveCount(1);
  await page.fill("#el-y", "52");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^FDDOB 15/01/1960 08:30^FS");
});

// A patient list in bulk (backlog 2.1, an open point since session 30): GSRN, the date of birth and the names guessed
// from their headers; a name's spaces written as + and accents as %XX for the Syntax Engine, and shown as written on the label.
test("in bulk: a patient list's columns guessed, names with accents encoded for the barcode and shown as written", async ({ page }) => {
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste",
    "GSRN\tData de nascimento\tPrimeiro nome\tSobrenome\tNome\n" +
      "795260646688514634\t15/01/1960\tMaria José\tConceição\tMaria José Conceição\n" +
      "795260646688514634\t1985-07-02\tJoão\tSilva\tJoão Silva\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  for (const [column, ai] of [[0, "8018"], [1, "7250"], [2, "7254"], [3, "7253"], [4, ""]] as const) {
    await expect(page.locator(`#map-${column}`)).toHaveValue(ai);
  }
  const first = page.locator("table.mapping tbody td.mono");
  await expect(first.nth(1)).toHaveText("15/01/1960 → 19600115");
  await expect(first.nth(2)).toHaveText("Maria José → Maria+Jos%C3%A9");
  await expect(first.nth(3)).toHaveText("Conceição → Concei%C3%A7%C3%A3o");
  await expect(first.nth(4)).toHaveText("Maria José Conceição"); // a column holding no AI is left as it is
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-y", "52");
  await expect(page.locator('#el-field option[value="{7254}"]')).toHaveText("{7254} — Maria José");
  await page.fill("#el-text", "{7254} {7253}");
  await expect(page.locator('.preview .symbol svg [aria-label="Maria José Conceição"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Next row" }).click();
  await expect(page.locator('.preview .symbol svg [aria-label="João Silva"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended: ]d2 (8018)795260646688514634(7250)19850702(7254)Jo%C3%A3o(7253)Silva", { timeout: 30_000 });
  // Generated: the barcode carries the encoded name, the text the name as written
  await on(page, "export");
  await page.locator(".generate label.check", { hasText: "One ZPL file" }).locator("input").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  const zpl = execFileSync("unzip", ["-p", (await download.path())!, "labels_gs1-datamatrix_203dpi.zpl"], { encoding: "utf8" });
  for (const field of ["^FDMaria José Conceição^FS", "^FDJoão Silva^FS", "_17254Maria+Jos%C3%A9_17253Concei%C3%A7%C3%A3o^FS", "_17254Jo%C3%A3o_17253Silva^FS"]) {
    expect(zpl).toContain(field);
  }
});

// One code (backlog 1.9, an open point since session 42): a name typed with spaces and accents as people write it, the
// tool writing its spaces as + and its accents as %XX for the code, as in bulk; a pasted name shown as people read it.
test("one code: a name typed with spaces and accents written as %XX in the code, a pasted one shown as written", async ({ page }) => {
  await page.fill("#paste", "(8018)950600013435200008(7254)Jo%C3%A3o");
  await page.getByRole("button", { name: "Fill in" }).click();
  const name = page.locator(".attr").first();
  await expect(name.getByLabel("Attribute value")).toHaveValue("João");
  await expect(name.locator(".hint")).toHaveText("up to 40 characters · spaces written as + and accents and other characters as %XX in the code (e.g. é as %C3%A9) → In the code: (7254) Jo%C3%A3o");
  await name.getByLabel("Attribute value").fill("Maria José");
  await expect(name.locator(".hint")).toContainText("→ In the code: (7254) Maria+Jos%C3%A9");
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const surname = page.locator(".attr").last();
  await surname.getByLabel("Attribute (AI)").fill("7253");
  await surname.getByLabel("Attribute value").fill("Conceição");
  await expect(surname.locator(".hint")).toContainText("→ In the code: (7253) Concei%C3%A7%C3%A3o");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/8018/950600013435200008?7254=Maria%2BJos%25C3%25A9&7253=Concei%25C3%25A7%25C3%25A3o");
  await expect(page.locator(".status")).toContainText("✓");
  // A data attribute that is not percent-encoded is left to the Syntax Engine, which refuses the space
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  await page.locator(".attr").last().getByLabel("Attribute (AI)").fill("7240");
  await page.locator(".attr").last().getByLabel("Attribute value").fill("Maria José");
  await expect(page.locator(".attr").last().locator(".hint")).not.toContainText("In the code");
  await expect(page.locator(".status")).toContainText("CSET 82");
  await page.locator(".attr").last().getByRole("button", { name: "Remove attribute" }).click();
  // On the label: the barcode carries the encoded name, a {7254} field the name as written
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-y", "52");
  await expect(page.locator('#el-field option[value="{7254}"]')).toHaveText("{7254} — Maria José");
  await page.fill("#el-text", "{7254} {7253}");
  await expect(page.locator('.preview .symbol svg [aria-label="Maria José Conceição"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended: ]d2 (8018)950600013435200008(7254)Maria+Jos%C3%A9(7253)Concei%C3%A7%C3%A3o", { timeout: 30_000 });
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const text = readFileSync((await zpl.path())!, "utf8");
  expect(text).toContain("^FDMaria José Conceição^FS");
  expect(text).toContain("_17254Maria+Jos%C3%A9_17253Concei%C3%A7%C3%A3o");
});

// A name or address on the GS1 Logistic Label (backlog 4.1, an open point since session 44): typed as people write it,
// its spaces written as + (General Specifications 3.8.29, 7.11: "A space character should be encoded as a single plus
// symbol") and its accents as %XX in the code and the HRI, as the barcode carries it (4.14); the middle block's content
// as people read it, being text with a data title and no AI (6.6.4.2, 4.14.1).
test("the GS1 Logistic Label: a ship-to name as people read it in the middle block, as the code carries it under the symbols", async ({ page }) => {
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const row = page.locator(".attr").last();
  await row.getByLabel("Attribute (AI)").fill("4300");
  await row.getByLabel("Attribute value").fill("Café Rio");
  await expect(row.locator(".hint")).toContainText("spaces written as + and accents and other characters as %XX in the code");
  await expect(row.locator(".hint")).toContainText("→ In the code: (4300) Caf%C3%A9+Rio");
  await expect(page.locator(".status")).toContainText("✓");
  await on(page, "label");
  await labelKind(page, "a5");
  const svg = page.locator(".preview .symbol svg");
  await expect(svg.locator('[aria-label="SHIP TO COMP"]')).toHaveCount(1);
  await expect(svg.locator('[aria-label="Café Rio"]')).toHaveCount(1);
  await expect(svg.locator('[aria-label="(4300)Caf%C3%A9+Rio"]')).toHaveCount(1);
  await expect(svg.locator('[aria-label="Caf%C3%A9+Rio"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("]C1 (4300)Caf%C3%A9+Rio", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended");
});

// A person's sex typed as a word (backlog 2.1, an open point since session 42): (7252) takes ISO/IEC 5218's digit, which
// the tool writes from a word in any of the six languages, in one code and in bulk; a letter is still refused.
test("a person's sex typed as a word, in one code and in bulk, written as ISO/IEC 5218's digit", async ({ page }) => {
  await page.fill("#paste", "(8018)950600013435200008(7252)2");
  await page.getByRole("button", { name: "Fill in" }).click();
  const sex = page.locator(".attr").first();
  await expect(sex.getByLabel("Attribute value")).toHaveValue("2");
  await expect(sex.locator(".hint")).toHaveText("one digit · sex: 0 not known, 1 male, 2 female, 9 not applicable (ISO 5218), or the word");
  await sex.getByLabel("Attribute value").fill("Masculino");
  await expect(sex.locator(".hint")).toContainText("→ In the code: (7252) 1");
  await expect(page.locator(".uri")).toHaveText("https://id.gs1.org/8018/950600013435200008?7252=1");
  await expect(page.locator(".status")).toContainText("✓");
  await sex.getByLabel("Attribute value").fill("M");
  await expect(sex.locator(".hint")).not.toContainText("In the code");
  await expect(page.locator(".status")).toContainText("(7252)");
  // In bulk: a column of words in Portuguese, German and French, one letter left for the report
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.fill("#rows-paste", "GSRN\tSexo\n795260646688514634\tFeminino\n795260646688514634\tMännlich\n" +
    "795260646688514634\tF\n795260646688514634\tInconnu\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await expect(page.locator("#map-1")).toHaveValue("7252");
  await expect(page.locator("table.mapping tbody td.mono").nth(1)).toHaveText("Feminino → 2");
  await expect(page.locator(".summary")).toContainText("3 rows ready · 1 with errors");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("(8018)795260646688514634(7252)2", { timeout: 30_000 });
  // In Portuguese, the hint says so too
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "data");
  await page.getByRole("button", { name: "Um código" }).click();
  await expect(page.locator(".attr").first().locator(".hint")).toHaveText("um dígito · sexo: 0 não conhecido, 1 masculino, 2 feminino, 9 não aplicável (ISO 5218), ou a palavra");
});

/** The work this browser keeps for the next visit (backlog 4.3 (c)), read from IndexedDB; null when nothing is kept. */
async function keptWorkText(page: Page): Promise<string | null> {
  return page.evaluate(() => new Promise<string | null>((resolve) => {
    // The database's current version (2 since the Check Studio's history, backlog 7.1 j), whatever it is
    const request = indexedDB.open("gs1-label-studio");
    request.onupgradeneeded = () => request.result.createObjectStore("kept");
    request.onsuccess = () => {
      const get = request.result.transaction("kept", "readonly").objectStore("kept").get("work");
      get.onsuccess = () => {
        request.result.close();
        resolve((get.result as string | undefined) ?? null);
      };
    };
  }));
}

// Backlog 4.3 (c), mock-up A of two (4 November 2026): the last work is kept in this browser as it changes and offered
// on the next visit in a bar under the header, never brought back unasked; a first visit's work, Start anew and Start
// over keep nothing to offer.
test("the last work kept in this browser and offered on the next visit; Start anew and Start over forget it", async ({ page }) => {
  const offer = page.getByRole("region", { name: "Your last work" });
  // A first visit's work, untouched, is not kept
  await page.waitForTimeout(800);
  expect(await keptWorkText(page)).toBeNull();
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await expect(offer).toHaveCount(0);

  await page.fill("#paste", "(01)09506000134352(10)LOT9(17)280930");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.getByRole("button", { name: "+ Text" }).click();
  await page.fill("#el-text", "LOTE {10}");
  await expect.poll(async () => (await keptWorkText(page))?.includes("LOTE {10}") ?? false).toBe(true);
  expect(JSON.parse((await keptWorkText(page))!) as { format: string }).toMatchObject({ format: "gs1-label-studio.work" });

  await page.reload();
  await expect(offer).toBeVisible();
  await expect(offer).toContainText(/^Your last work, of .+, is kept in this browser\. \(01\) 09506000134352 · a label of your own/);
  // Nothing brought back unasked, and nothing kept over it while the question is open
  await on(page, "data");
  await expect(page.locator("#q-10")).toHaveValue("B42");
  await page.fill("#q-10", "OTHER");
  await page.waitForTimeout(800);
  expect(await keptWorkText(page)).toContain("LOT9");
  await offer.getByRole("button", { name: "Continue it" }).click();
  await expect(offer).toHaveCount(0);
  await expect(page.locator(".work-note")).toHaveText("Your last work is back.×");
  await expect(page.locator("#q-10")).toHaveValue("LOT9");
  await on(page, "label");
  await expect(page.locator(".caption")).toHaveText("A label of my own 100 × 60 mm · QR code (GS1 Digital Link)");
  await expect(page.locator('.preview .symbol svg [aria-label="LOTE LOT9"]')).toHaveCount(1);

  // Still kept after it came back; Start anew forgets it
  await page.reload();
  await expect(offer).toBeVisible();
  await offer.getByRole("button", { name: "Start anew" }).click();
  await expect(offer).toHaveCount(0);
  await expect.poll(() => keptWorkText(page)).toBeNull();
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await expect(offer).toHaveCount(0);

  // Start over forgets it too, and the new visit asks nothing
  await on(page, "data");
  await page.fill("#q-10", "LOT10");
  await expect.poll(async () => (await keptWorkText(page))?.includes("LOT10") ?? false).toBe(true);
  await on(page, "more");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await on(page, "data");
  await expect(page.locator("#q-10")).toHaveValue("B42");
  await expect(offer).toHaveCount(0);
  expect(await keptWorkText(page)).toBeNull();
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await expect(offer).toHaveCount(0);
});

// Item 4.2, step d (mock-up A of two, 3 November 2026): + Image takes a file at once and places it 20 mm wide, as high as
// its proportions make it, in black and white; it prints in ZPL as a graphic field, in EPL2 with GW's raw bytes, in TSPL
// with BITMAP's, and is kept in the work file.
test("a label of one's own: an image added, sized, refused when not an image, printed in ZPL, EPL2 and TSPL, refused in DPL, and kept in the work", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await expect(page.getByRole("button", { name: "+ Image" })).toBeVisible();
  const drawing = () => page.locator(".preview .symbol svg").evaluate((svg) => svg.outerHTML.length);
  const before = await drawing();
  await page.getByTestId("image-file").setInputFiles(new URL("./fixtures/logo.png", import.meta.url).pathname);
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▨ Image logo");
  await expect(page.locator(".image-file")).toContainText("360 × 150 pixels");
  await expect(page.locator("#el-width")).toHaveValue("20");
  await expect(page.locator("#el-height-mm")).toBeDisabled();
  await expect(page.locator("#el-height-mm")).toHaveValue("8.3");
  await expect.poll(drawing).toBeGreaterThan(before + 2000); // the logo's dark rectangles drawn
  await page.fill("#el-width", "40");
  await expect(page.locator("#el-height-mm")).toHaveValue("16.7");
  await page.fill("#el-x", "50");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  // A file that is not an image is refused with the reason, the image kept
  await page.getByTestId("image-replace").setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await expect(page.getByRole("alert")).toHaveText("“notes.png” is not an image this browser can read: choose a PNG, JPEG, GIF, WebP or SVG file.");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▨ Image logo");
  // In ZPL, a graphic field at its corner, 40 mm wide at 203 dpi
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  const dots = (mm: number) => Math.round((mm / 25.4) * 203);
  expect(file).toContain(`^FO${dots(50)},${dots(4)}^GFA,`);
  expect(file).toMatch(new RegExp(`\\^GFA,(\\d+),\\1,${Math.ceil((dots(90) - dots(50)) / 8)},`));
  // In EPL2, GW with the dots as raw bytes, each byte as it was sent (a file of bytes, not of text); EPL2 has no QR
  // code, so the page's becomes a Data Matrix first
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await page.selectOption("#el-symbol", "dl-datamatrix");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  await openPrinter(page);
  await page.selectOption("#prn-profile", "epl2-203");
  const [epl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "EPL2 (203 dpi)")).click()]);
  const bytes = readFileSync((await epl.path())!);
  const latin1 = bytes.toString("latin1");
  const gw = /\r\nGW(\d+),(\d+),(\d+),(\d+),/.exec(latin1)!;
  expect([Number(gw[1]), Number(gw[2]), Number(gw[3])]).toEqual([dots(50), dots(4), Math.ceil((dots(90) - dots(50)) / 8)]);
  const end = gw.index + gw[0].length + Number(gw[3]) * Number(gw[4]);
  expect(latin1.slice(end)).toMatch(/^\r\n(?:B|A|LO|X)/);
  expect(latin1.endsWith("P1\r\n")).toBe(true);
  // In TSPL, BITMAP with the same bytes (a dark dot a 0 bit in both), then the text and the Data Matrix
  await page.selectOption("#prn-profile", "tspl-203");
  const [tspl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "TSPL (203 dpi)")).click()]);
  const tsplBytes = readFileSync((await tspl.path())!);
  const tsplText = tsplBytes.toString("latin1");
  const bitmap = /\r\nBITMAP (\d+),(\d+),(\d+),(\d+),0,/.exec(tsplText)!;
  expect(bitmap.slice(1).map(Number)).toEqual(gw.slice(1).map(Number));
  const from = bitmap.index + bitmap[0].length;
  const length = Number(gw[3]) * Number(gw[4]);
  expect(tsplBytes.subarray(from, from + length).equals(bytes.subarray(gw.index + gw[0].length, end))).toBe(true);
  expect(tsplText.slice(from + length)).toMatch(/^\r\nTEXT [^]*\r\nDMATRIX /);
  expect(tsplText.endsWith("PRINT 1\r\n")).toBe(true);
  // In DPL an image is refused with the reason: DPL prints a stored image, which Labelize does not draw
  await page.selectOption("#prn-profile", "dpl-203");
  await (await printFile(page, "DPL (203 dpi)")).click();
  await expect(page.locator(".error.small")).toContainText("an image is not offered in DPL yet");
  // Kept in the work file and opened again
  await on(page, "more");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const work = JSON.parse(readFileSync((await saved.path())!, "utf8")) as { page: { elements: { kind: string; widthMm?: number }[] } };
  expect(work.page.elements.find((e) => e.kind === "image")?.widthMm).toBe(40);
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await page.getByLabel("Open a saved work").setInputFiles((await saved.path())!);
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "Image logo" }).press("Enter");
  await expect(page.locator("#el-height-mm")).toHaveValue("16.7");
});

// An image's darkness (backlog 4.2, mock-up A of two, 6 November 2026): a slider from lighter to darker makes the black
// and white again from the file's grey levels, kept in this page's memory only; the work keeps the picture and its
// threshold, so after a reload the slider waits for the file to be chosen again, which keeps the darkness chosen.
test("a label of one's own: an image's darkness changed by its slider, printed and kept, and changed again after a reload once its file is chosen again", async ({ page }) => {
  const shades = new URL("./fixtures/shades.png", import.meta.url).pathname; // a black circle, squares at grey 110 and 180, a grey ramp
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.getByTestId("image-file").setInputFiles(shades);
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▨ Image shades");
  await page.fill("#el-x", "50");
  const slider = page.locator("#el-darkness");
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveValue("50");
  await expect(page.locator(".darkness output")).toHaveText("50 %");
  await expect(page.getByText("Darker prints more of the image's light colours in black; lighter, fewer.")).toBeVisible();
  /** The image's pixels as the kept work holds them: whether (x, y) is dark, and how many are. */
  const kept = async () => {
    const work = JSON.parse((await keptWorkText(page))!) as { page: { elements: { kind: string; threshold?: number; picture?: { width: number; bits: string } }[] } };
    const image = work.page.elements.find((e) => e.kind === "image")!;
    const bytes = Buffer.from(image.picture!.bits, "base64");
    const row = Math.ceil(image.picture!.width / 8);
    const dark = (x: number, y: number) => (bytes[y * row + (x >> 3)]! & (0x80 >> (x & 7))) !== 0;
    let count = 0;
    for (const byte of bytes) for (let bit = 0; bit < 8; bit++) count += (byte >> bit) & 1;
    return { threshold: image.threshold, circle: dark(55, 55), mid: dark(175, 55), light: dark(297, 55), count };
  };
  await expect.poll(async () => (await keptWorkText(page))?.includes("shades") ?? false).toBe(true);
  const usual = await kept();
  expect(usual).toMatchObject({ threshold: undefined, circle: true, mid: true, light: false });
  const zplOf = async () => {
    await on(page, "export");
    const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
    await on(page, "label");
    return /\^GFA,[^]*?\^FS/.exec(readFileSync((await zpl.path())!, "utf8"))![0];
  };
  const usualZpl = await zplOf();
  // Darker: the light grey square prints too, and the drawing and the ZPL follow
  await page.locator(".design-list button", { hasText: "Image shades" }).press("Enter");
  await slider.fill("80");
  await expect(page.locator(".darkness output")).toHaveText("80 %");
  await expect.poll(async () => (await kept()).light).toBe(true);
  const darker = await kept();
  expect(darker).toMatchObject({ threshold: 205, circle: true, mid: true });
  expect(darker.count).toBeGreaterThan(usual.count);
  expect(await zplOf()).not.toBe(usualZpl);
  // Lighter: the grey 110 square goes as well; back at 50 % the picture is the first one, no threshold kept
  await page.locator(".design-list button", { hasText: "Image shades" }).press("Enter");
  await slider.fill("25");
  await expect.poll(async () => (await kept()).mid).toBe(false);
  expect(await kept()).toMatchObject({ threshold: 64, circle: true, light: false });
  await slider.fill("50");
  await expect.poll(async () => (await kept()).threshold).toBeUndefined();
  expect(await kept()).toEqual(usual);
  await slider.fill("80");
  await expect.poll(async () => (await kept()).threshold).toBe(205);
  // After a reload the work is back with its darkness, but its grey levels are not: the slider waits for the file
  await page.reload();
  await page.getByRole("region", { name: "Your last work" }).getByRole("button", { name: "Continue it" }).click();
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "Image shades" }).press("Enter");
  await expect(slider).toBeDisabled();
  await expect(slider).toHaveValue("80");
  await expect(page.getByText("To change its darkness or its dots, choose its file again with Replace…: the work keeps only the black and white.")).toBeVisible();
  expect(await kept()).toEqual(darker);
  // Chosen again, the file is made at the darkness kept, and the slider works again
  await page.getByTestId("image-replace").setInputFiles(shades);
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveValue("80");
  await page.waitForTimeout(800); // the work is kept half a second after it changes
  expect(await kept()).toEqual(darker);
  await slider.fill("50");
  await expect.poll(async () => (await kept()).light).toBe(false);
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(page.locator('label[for="el-darkness"]')).toHaveText("Escurecimento");
  await expect(page.getByText("Mais escura imprime em preto mais das cores claras da imagem; mais clara, menos.")).toBeVisible();
});

// Dithering (backlog 4.2, mock-up A of two, 7 November 2026, taken under the owner's rule): a box under the darkness
// makes the image's greys dots, the darker the closer, for a photo; the darkness then darkens the greys; kept in the
// work, and after a reload waiting for the file, as the darkness does.
test("a label of one's own: an image's greys as dots for a photo, at its darkness, printed and kept", async ({ page }) => {
  const photo = new URL("./fixtures/photo.png", import.meta.url).pathname; // 300 × 200: a shaded sphere, a sky, a square at grey 128
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.getByTestId("image-file").setInputFiles(photo);
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▨ Image photo");
  await page.fill("#el-x", "40");
  const dither = page.locator("#el-dither");
  await expect(dither).toBeEnabled();
  await expect(dither).not.toBeChecked();
  /** The image as the kept work holds it: its threshold, whether it is dithered, and the share of the grey square that is dark. */
  const kept = async () => {
    const work = JSON.parse((await keptWorkText(page))!) as { page: { elements: { kind: string; threshold?: number; dither?: boolean; picture?: { width: number; bits: string } }[] } };
    const image = work.page.elements.find((e) => e.kind === "image")!;
    const bytes = Buffer.from(image.picture!.bits, "base64");
    const row = Math.ceil(image.picture!.width / 8);
    let dark = 0;
    for (let y = 130; y < 190; y++) for (let x = 20; x < 80; x++) dark += (bytes[y * row + (x >> 3)]! & (0x80 >> (x & 7))) !== 0 ? 1 : 0;
    return { threshold: image.threshold, dither: image.dither, square: dark / 3600 };
  };
  await expect.poll(async () => (await keptWorkText(page))?.includes("photo") ?? false).toBe(true);
  expect(await kept()).toEqual({ threshold: undefined, dither: undefined, square: 0 }); // grey 128 is not below half way
  const zplOf = async () => {
    await on(page, "export");
    const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
    await on(page, "label");
    return /\^GFA,[^]*?\^FS/.exec(readFileSync((await zpl.path())!, "utf8"))![0];
  };
  const plainZpl = await zplOf();
  // Dots: half the grey square prints, and the drawing and the ZPL follow
  await page.locator(".design-list button", { hasText: "Image photo" }).press("Enter");
  await dither.check();
  await expect(page.getByText("Its greys print as dots, closer together where it is darker. Darker prints all its greys darker; lighter, lighter.")).toBeVisible();
  await expect.poll(async () => (await kept()).dither).toBe(true);
  const dots = await kept();
  expect(dots.threshold).toBeUndefined();
  expect(dots.square).toBeGreaterThan(0.45);
  expect(dots.square).toBeLessThan(0.55);
  expect(await zplOf()).not.toBe(plainZpl);
  // Darker: the greys darker, still dots
  await page.locator(".design-list button", { hasText: "Image photo" }).press("Enter");
  await page.locator("#el-darkness").fill("80");
  await expect.poll(async () => (await kept()).threshold).toBe(205);
  const darker = await kept();
  expect(darker.dither).toBe(true);
  expect(darker.square).toBeGreaterThan(dots.square + 0.15);
  expect(darker.square).toBeLessThan(1);
  // Unticked: black and white at that darkness, the whole square dark
  await dither.uncheck();
  await expect.poll(async () => (await kept()).dither).toBeUndefined();
  expect(await kept()).toEqual({ threshold: 205, dither: undefined, square: 1 });
  await expect(page.getByText("Darker prints more of the image's light colours in black; lighter, fewer.")).toBeVisible();
  await dither.check();
  await expect.poll(async () => (await kept()).dither).toBe(true);
  expect(await kept()).toEqual(darker);
  // After a reload the box waits for the file, as the darkness does; chosen again, it keeps both
  await page.reload();
  await page.getByRole("region", { name: "Your last work" }).getByRole("button", { name: "Continue it" }).click();
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "Image photo" }).press("Enter");
  await expect(dither).toBeDisabled();
  await expect(dither).toBeChecked();
  await expect(page.getByText("To change its darkness or its dots, choose its file again with Replace…: the work keeps only the black and white.")).toBeVisible();
  await page.getByTestId("image-replace").setInputFiles(photo);
  await expect(dither).toBeEnabled();
  await page.waitForTimeout(800); // the work is kept half a second after it changes
  expect(await kept()).toEqual(darker);
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(page.getByText("Cinzas em pontos, para uma foto")).toBeVisible();
  await expect(page.getByText("Os cinzas saem em pontos, mais juntos onde a imagem é mais escura.", { exact: false })).toBeVisible();
});

// Item 4.2 (mock-up A of two, 7 November 2026, taken under the owner's rule): the chosen element's handle at its bottom
// right corner resizes it by dragging, its top left corner kept: a barcode and a text block to the sizes their
// properties offer, an image in its proportions, a box to the corner; the files follow.
test("a label of one's own: an element resized by dragging its corner, its top left corner kept", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42(17)271231");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const handle = page.getByTestId("resize-handle");
  const overlay = page.locator(".design-overlay");
  await expect(handle).toHaveCount(0);
  await expect(page.getByText("drag it on the label, or press the arrow keys on its outline, to move it; drag its corner, or press the arrow keys on its corner, to resize it.")).toBeVisible();
  /** Drags the handle by (dx, dy) pixels, or in mm when `mm` is set, and lets go. */
  const drag = async (dx: number, dy: number, mm = false) => {
    await overlay.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const scale = mm ? (await overlay.boundingBox())!.width / 100 : 1;
    const h = (await handle.boundingBox())!;
    const [x, y] = [h.x + h.width / 2, h.y + h.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx * scale, y + dy * scale, { steps: 6 });
    await page.mouse.up();
  };
  /** The handle's centre and the chosen element's box, in pixels from the label's top left corner. */
  const corner = async () => {
    const o = (await overlay.boundingBox())!;
    const h = (await handle.boundingBox())!;
    const r = (await overlay.locator("rect.selected").boundingBox())!;
    const box = { x: r.x - o.x, y: r.y - o.y, width: r.width, height: r.height };
    return { handle: [h.x + h.width / 2 - o.x, h.y + h.height / 2 - o.y], corner: [box.x + box.width, box.y + box.height], box };
  };
  // The QR code in general distribution: its handle at its box's corner; dragged 10 mm, its modules about 10 mm larger,
  // 150 %; dragged far back, never smaller than the 100 % that general distribution allows. The label 120 mm high, as
  // resizing is held within it (session 46) and 150 % with its text runs past the foot of a 60 mm one
  await page.fill("#page-height", "120");
  await page.selectOption("#page-env", "distribution");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await expect(handle).toHaveAttribute("title", "Drag this corner, or press the arrow keys, to resize the element");
  const qr = await corner();
  expect(Math.abs(qr.handle[0]! - qr.corner[0]!)).toBeLessThan(1);
  expect(Math.abs(qr.handle[1]! - qr.corner[1]!)).toBeLessThan(1);
  await drag(10, 10, true);
  await expect(page.locator("#el-size")).toHaveValue("150");
  await drag(-40, -40, true);
  await expect(page.locator("#el-size")).toHaveValue("100");
  // At retail point of sale: 80 % dragged far back, 200 % dragged far on, its top left corner kept
  await page.selectOption("#page-env", "retail");
  await drag(-40, -40, true);
  await expect(page.locator("#el-size")).toHaveValue("80");
  const smaller = await corner();
  await drag(40, 40, true);
  await expect(page.locator("#el-size")).toHaveValue("200");
  await expect(page.locator("#el-x")).toHaveValue("2");
  await expect(page.locator("#el-y")).toHaveValue("2");
  await expect.poll(async () => (await corner()).box.height / smaller.box.height).toBeGreaterThan(1.5);
  const larger = await corner();
  expect(Math.abs(larger.box.x - smaller.box.x)).toBeLessThan(1);
  expect(Math.abs(larger.box.y - smaller.box.y)).toBeLessThan(1);
  expect(Math.abs(larger.handle[0]! - larger.corner[0]!)).toBeLessThan(1);
  expect(Math.abs(larger.handle[1]! - larger.corner[1]!)).toBeLessThan(1);
  // The text block twice as high: 3 mm becomes 6 mm
  await page.locator(".design-list button", { hasText: "“{01}”" }).press("Enter");
  await page.fill("#el-y", "40");
  const text = await corner();
  await drag(text.box.width, text.box.height);
  await expect(page.locator("#el-height")).toHaveValue("6");
  await expect(page.locator("#el-y")).toHaveValue("40");
  // The logo, 20 mm wide, made 30 mm wide in its proportions (360 × 150 pixels), and printed so in ZPL
  await page.getByTestId("image-file").setInputFiles(new URL("./fixtures/logo.png", import.meta.url).pathname);
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▨ Image logo");
  await page.fill("#el-x", "60");
  await drag(10, (10 * 150) / 360, true);
  await expect(page.locator("#el-width")).toHaveValue("30");
  await expect(page.locator("#el-height-mm")).toHaveValue("12.5");
  await expect(page.locator("#el-x")).toHaveValue("60");
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const dots = (mm: number) => Math.round((mm / 25.4) * 203);
  expect(readFileSync((await zpl.path())!, "utf8")).toMatch(new RegExp(`\\^GFA,(\\d+),\\1,${Math.ceil((dots(90) - dots(60)) / 8)},`));
  await on(page, "label");
  // A box takes the corner's width and height: 40 × 20 mm made 30 × 25 mm
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await expect(page.locator("#el-width")).toHaveValue("40");
  await expect(page.locator("#el-height-mm")).toHaveValue("20");
  await drag(-10, 5, true);
  await expect(page.locator("#el-width")).toHaveValue("30");
  await expect(page.locator("#el-height-mm")).toHaveValue("25");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 30 × 25 mm");
  // Nothing chosen, no handle
  await overlay.click({ position: { x: 1, y: 1 } });
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveCount(0);
  await expect(handle).toHaveCount(0);
});

// Item 4.2 (mock-up A of two, 7 November 2026, taken under the owner's rule): an element run past the label's edge keeps
// its handle at the edge, where it is cut, in red; dragging it puts the corner under the pointer, so it shrinks back.
test("a label of one's own: the handle of an element past the label's edge held at the edge, and dragged back", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const handle = page.getByTestId("resize-handle");
  const overlay = page.locator(".design-overlay");
  /** The handle's centre, the label's box and the chosen element's outline, in pixels on the screen. */
  const where = async () => {
    await overlay.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const h = (await handle.boundingBox())!;
    return { x: h.x + h.width / 2, y: h.y + h.height / 2, label: (await overlay.boundingBox())!, outline: (await overlay.locator("rect.selected").boundingBox())! };
  };
  /** Drags the handle by (dx, dy) mm and lets go. */
  const drag = async (dx: number, dy: number) => {
    const { x, y, label } = await where();
    const scale = label.width / 100;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx * scale, y + dy * scale, { steps: 6 });
    await page.mouse.up();
  };
  // The QR code at retail, 100 %, moved 78 mm across: past the right edge, its handle at the edge level with its bottom
  await page.selectOption("#page-env", "retail");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await expect(handle).not.toHaveClass(/past/);
  await page.fill("#el-x", "78");
  await expect(handle).toHaveClass(/past/);
  await expect(handle).toHaveAttribute("title", "The element runs past the label's edge: drag this corner, or press the arrow keys, to make it smaller");
  const qr = await where();
  expect(Math.abs(qr.x - (qr.label.x + qr.label.width))).toBeLessThan(1);
  expect(Math.abs(qr.y - (qr.outline.y + qr.outline.height))).toBeLessThan(1);
  expect(await handle.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe("rgb(217, 48, 37)");
  // Pulled 1 mm in, its corner comes under the pointer at once: the smallest size retail allows, its corner kept
  await drag(-1, 0);
  await expect(page.locator("#el-size")).toHaveValue("80");
  await expect(page.locator("#el-x")).toHaveValue("78");
  // A box 40 × 20 mm at 80 mm across: its handle held at the edge; pulled 5 mm in, 15 mm wide, on the label, blue again
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-x", "80");
  await page.fill("#el-y", "30");
  await expect(handle).toHaveClass(/past/);
  await drag(-5, 0);
  await expect(page.locator("#el-width")).toHaveValue("15");
  await expect(page.locator("#el-height-mm")).toHaveValue("20");
  await expect(handle).not.toHaveClass(/past/);
  await expect(handle).toHaveAttribute("title", "Drag this corner, or press the arrow keys, to resize the element");
  const box = await where();
  expect(Math.abs(box.x - (box.outline.x + box.outline.width))).toBeLessThan(1);
  expect(Math.abs(box.y - (box.outline.y + box.outline.height))).toBeLessThan(1);
  // Past the bottom edge too: held at the label's bottom right corner
  await page.fill("#el-y", "50");
  await page.fill("#el-x", "90");
  const corner = await where();
  expect(Math.abs(corner.x - (corner.label.x + corner.label.width))).toBeLessThan(1);
  expect(Math.abs(corner.y - (corner.label.y + corner.label.height))).toBeLessThan(1);
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(handle).toHaveAttribute("title", "O elemento passa da borda da etiqueta: arraste este canto, ou use as setas, para diminuí-lo");
});

// Item 4.2 (mock-up A of two, 7 November 2026, taken under the owner's rule): the chosen element's handle takes the
// keyboard: Tab reaches it, a hint under it says what the keys do, and the arrow keys move its corner, Shift by 5 mm; a
// barcode and a text block go to their next size; the page does not scroll and the handle keeps the focus.
test("a label of one's own: an element resized from the keyboard, by the arrow keys on its handle", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  const handle = page.getByTestId("resize-handle");
  // Chosen from the list with Enter, then back with Shift and Tab to its handle on the label, before the list
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  for (let n = 0; n < 40 && !(await handle.evaluate((element) => element === document.activeElement)); n++) await page.keyboard.press("Shift+Tab");
  await expect(handle).toBeFocused();
  await expect(handle).toHaveAttribute("title", "Drag this corner, or press the arrow keys, to resize the element");
  expect(await handle.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Arrow keys: resize · Shift: larger steps"');
  expect(await handle.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  // The QR code to its next size and back; general distribution allows nothing under 100 %, so it stays there
  const scrolled = await page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".canvas")!.scrollTop]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#el-size")).toHaveValue("120");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#el-size")).toHaveValue("150");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#el-size")).toHaveValue("120");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#el-size")).toHaveValue("100");
  await expect(handle).toBeFocused();
  expect(await page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".canvas")!.scrollTop])).toEqual(scrolled);
  await expect(page.locator("#el-x")).toHaveValue("2");
  await expect(page.locator("#el-y")).toHaveValue("2");
  // A box, 40 × 20 mm: half a millimetre across, 5 mm down with Shift, half a millimetre up; Ctrl and an arrow do nothing
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-x", "50");
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#el-width")).toHaveValue("41");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.locator("#el-height-mm")).toHaveValue("25");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#el-height-mm")).toHaveValue("24.5");
  await page.keyboard.press("Control+ArrowUp");
  await expect(page.locator("#el-height-mm")).toHaveValue("24.5");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 41 × 24.5 mm");
  await expect(page.locator("#el-x")).toHaveValue("50");
  // Run past the right edge, at 70 mm to 111 mm, its handle held there in red; three times Shift and Left make it 26 mm
  // wide, within the label
  await page.fill("#el-x", "70");
  await expect(handle).toHaveClass(/past/);
  await expect(handle).toHaveAttribute("title", "The element runs past the label's edge: drag this corner, or press the arrow keys, to make it smaller");
  await handle.focus();
  for (let n = 0; n < 3; n++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#el-width")).toHaveValue("26");
  await expect(handle).not.toHaveClass(/past/);
  await expect(handle).toBeFocused();
  // In the ZPL, a box 26 × 24.5 mm: 208 × 196 dots at 203 dpi
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toMatch(/\^GB208,196,/);
  await on(page, "label");
  // The text block: 3 mm to 3.5 mm, then down four heights and more, never under 2 mm
  await page.locator(".design-list button", { hasText: "“{01}”" }).press("Enter");
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#el-height")).toHaveValue("3.5");
  for (let n = 0; n < 4; n++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#el-height")).toHaveValue("2");
  // In Portuguese, the hint and the title
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(handle).toHaveAttribute("title", "Arraste este canto, ou use as setas, para redimensionar o elemento");
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#el-height")).toHaveValue("2.5");
  // The hint after a key: the new size, then the keys (said.ts)
  expect(await handle.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Altura do texto 2,5 mm\\a Setas: redimensionam · Shift: passos maiores"');
});

// Moving from the keyboard (backlog 4.2, mock-up A of two, 7 November 2026): Tab reaches the chosen element's outline,
// just before its handle, and the arrow keys move it, Shift by 5 mm; the pointer still drags the element through it.
test("a label of one's own: an element moved from the keyboard, by the arrow keys on its outline", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const outline = page.getByTestId("move-outline");
  const handle = page.getByTestId("resize-handle");
  await expect(outline).toHaveCount(0);
  // Chosen from the list with Enter, then back with Shift and Tab past its handle to its outline
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  for (let n = 0; n < 40 && !(await outline.evaluate((element) => element === document.activeElement)); n++) await page.keyboard.press("Shift+Tab");
  await expect(outline).toBeFocused();
  await expect(outline).toHaveAccessibleName("QR code (GS1 Digital Link): press the arrow keys to move it");
  expect(await outline.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Arrow keys: move · Shift: larger steps"');
  expect(await outline.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  // Over the element's box on the label
  const rect = page.locator(".design-overlay rect.selected");
  const near = async () => {
    const [a, b] = [(await outline.boundingBox())!, (await rect.boundingBox())!];
    // The SVG's rectangle has its stroke half outside
    for (const [p, q] of [[a.x, b.x], [a.y, b.y], [a.width, b.width], [a.height, b.height]]) expect(Math.abs(p! - q!)).toBeLessThan(2);
  };
  await near();
  // Half a millimetre right, 5 mm down, half a millimetre up; Ctrl and an arrow do nothing; the page does not scroll
  const scrolled = await page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".canvas")!.scrollTop]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#el-x")).toHaveValue("2.5");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.locator("#el-y")).toHaveValue("7");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#el-y")).toHaveValue("6.5");
  await page.keyboard.press("Control+ArrowRight");
  await expect(page.locator("#el-x")).toHaveValue("2.5");
  await expect(outline).toBeFocused();
  expect(await page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".canvas")!.scrollTop])).toEqual(scrolled);
  await near();
  await expect(page.locator("#el-size")).toHaveValue("100"); // moved, not resized
  // Tab goes on to the handle, whose arrow keys resize
  await page.keyboard.press("Tab");
  await expect(handle).toBeFocused();
  // A box at 70 mm, 40 mm wide, past the right edge: its outline held within the label; three times Shift and Left
  // bring it to 55 mm, within the label
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-x", "70");
  await page.fill("#el-y", "30");
  await expect(handle).toHaveClass(/past/);
  const label = (await page.locator(".design-overlay").boundingBox())!;
  const held = (await outline.boundingBox())!;
  expect(held.x + held.width).toBeLessThanOrEqual(label.x + label.width + 0.5);
  expect(held.width).toBeGreaterThan(label.width * 0.25);
  await outline.focus();
  for (let n = 0; n < 3; n++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator("#el-x")).toHaveValue("55");
  await expect(handle).not.toHaveClass(/past/);
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 40 × 20 mm");
  // The pointer still drags the element underneath the outline: 5 mm left
  await page.locator(".design-overlay").evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = (await rect.boundingBox())!;
  const mm = (await page.locator(".design-overlay").boundingBox())!.width / 100;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 2.5 * mm, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2 - 5 * mm, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("#el-x")).toHaveValue("50");
  // In the ZPL, the box at 50 mm and 30 mm: 400 and 240 dots at 203 dpi (its right edge, 90 mm, rounded to dot 719)
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toMatch(/\^FO400,240\^GB319,160,/);
  // In Portuguese, the name and the hint
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(outline).toHaveAccessibleName("Caixa de 40 × 20 mm: use as setas para mover o elemento");
  await outline.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#el-y")).toHaveValue("30.5");
  // The hint after a key: the new place, then the keys (said.ts)
  expect(await outline.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Esquerda 50 mm · topo 30,5 mm\\a Setas: movem · Shift: passos maiores"');
});

// Moving held within the label (session 43, an open point since session 30, taken under the owner's rule): dragging an
// element stops it at the label's edge, its corner on the last half millimetre that keeps it on the label; one past the
// edge (a Left typed) is never dragged further past it but comes back as far as it is dragged; Left typed still places
// it anywhere.
test("a label of one's own: an element dragged held within the label, never further past its edge", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  const overlay = page.locator(".design-overlay");
  const handle = page.getByTestId("resize-handle");
  const x = page.locator("#el-x");
  const y = page.locator("#el-y");
  /** Drags the chosen element by (dx, dy) mm from its middle, held within the label as seen, and lets go. */
  const drag = async (dx: number, dy: number) => {
    await overlay.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const label = (await overlay.boundingBox())!;
    const box = (await overlay.locator("rect.selected").boundingBox())!;
    // The part of its box on the label, so that the pointer lands on the element even when it runs past the edge
    const [left, right] = [Math.max(box.x, label.x), Math.min(box.x + box.width, label.x + label.width)];
    const [top, bottom] = [Math.max(box.y, label.y), Math.min(box.y + box.height, label.y + label.height)];
    const [px, py] = [(left + right) / 2, (top + bottom) / 2];
    const mm = label.width / 100;
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px + (dx * mm) / 2, py + (dy * mm) / 2, { steps: 4 });
    await page.mouse.move(px + dx * mm, py + dy * mm, { steps: 4 });
    await page.mouse.up();
  };
  // A box 40 × 20 mm on the 100 × 60 mm label: dragged far right and down, it stops with its right edge and foot on the
  // label's, at 60 mm and 40 mm; far left and up, at 0 and 0; never past the edge, its handle never red
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("◇ Box 40 × 20 mm");
  await x.fill("40"); // clear of the QR code, so that the pointer takes the box
  await y.fill("20");
  await drag(10, 5);
  await expect(x).toHaveValue("50");
  await expect(y).toHaveValue("25");
  await drag(80, 0);
  await expect(x).toHaveValue("60");
  await expect(handle).not.toHaveClass(/past/);
  await drag(0, 70);
  await expect(y).toHaveValue("40");
  await expect(handle).not.toHaveClass(/past/);
  await drag(-120, -90);
  await expect(x).toHaveValue("0");
  await expect(y).toHaveValue("0");
  await expect(page.locator(".design-problems")).not.toContainText("past the label's edge");
  // Left typed still puts it past the edge, as the page says; dragged right it moves no further, dragged left it comes
  // back as far as it is dragged, then stops at the edge again
  await x.fill("70");
  await y.fill("30");
  await expect(handle).toHaveClass(/past/);
  await expect(page.locator(".design-problems")).toContainText("past the label's edge");
  await drag(10, 0);
  await expect(x).toHaveValue("70");
  await drag(-5, 0);
  await expect(x).toHaveValue("65");
  await expect(handle).toHaveClass(/past/);
  await drag(-10, 0);
  await expect(x).toHaveValue("55");
  await expect(handle).not.toHaveClass(/past/);
  await drag(30, 0);
  await expect(x).toHaveValue("60");
  // The QR code, whose box is not a whole number of half millimetres wide: dragged far right and down, its corner on
  // the last half millimetre that keeps it on the label, nothing past the edge
  await page.locator(".design-list button", { hasText: "QR code" }).click();
  await drag(150, 150);
  await expect(handle).not.toHaveClass(/past/);
  const [qx, qy] = [Number(await x.inputValue()), Number(await y.inputValue())];
  expect(qx * 2).toBe(Math.round(qx * 2));
  expect(qy * 2).toBe(Math.round(qy * 2));
  // Its box as the overlay draws it, in the label's millimetres: within the label, and half a millimetre more would not be
  const qr = overlay.locator("rect.selected");
  const [qw, qh] = [Number(await qr.getAttribute("width")), Number(await qr.getAttribute("height"))];
  expect(qw * 2).not.toBe(Math.round(qw * 2));
  expect(qx + qw).toBeLessThanOrEqual(100);
  expect(qx + 0.5 + qw).toBeGreaterThan(100);
  expect(qy + qh).toBeLessThanOrEqual(60);
  expect(qy + 0.5 + qh).toBeGreaterThan(60);
  await expect(page.locator(".design-problems")).not.toContainText("past the label's edge");
  // Half a millimetre further would run past: the arrow keys say the edge is reached
  const outline = page.getByTestId("move-outline");
  await outline.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("design-said")).toHaveText(`Left ${qx} mm · top ${qy} mm · at the label's edge`);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("design-said")).toHaveText(`Left ${qx} mm · top ${qy} mm · at the label's edge`);
  await expect(x).toHaveValue(String(qx));
});

// Item 4.2 (session 46, an open point since session 43, taken under the owner's rule): resizing by dragging the corner
// or by the arrow keys on it held within the label, as moving is: a box to the label's edge, a barcode and a text block
// to the largest of their sizes that stays on it; one already past never grows further past; the properties stay free.
test("a label of one's own: an element resized held within the label, never further past its edge", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  const overlay = page.locator(".design-overlay");
  const handle = page.getByTestId("resize-handle");
  const said = page.getByTestId("design-said");
  // The page's report of an element past the edge (there is no list when there is no problem)
  const past = page.locator(".design-problems", { hasText: "goes past the label's edge" });
  /** Drags the handle by (dx, dy) mm from where it is drawn, and lets go. */
  const drag = async (dx: number, dy: number) => {
    await overlay.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const mm = (await overlay.boundingBox())!.width / 100;
    const h = (await handle.boundingBox())!;
    const [x, y] = [h.x + h.width / 2, h.y + h.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (dx * mm) / 2, y + (dy * mm) / 2, { steps: 4 });
    await page.mouse.move(x + dx * mm, y + dy * mm, { steps: 4 });
    await page.mouse.up();
  };
  /** The chosen element's box as the overlay draws it, in the label's millimetres. */
  const box = async () => {
    const r = overlay.locator("rect.selected");
    const [x, y, w, h] = await Promise.all(["x", "y", "width", "height"].map(async (name) => Number(await r.getAttribute(name))));
    return { x: x!, y: y!, right: x! + w!, foot: y! + h! };
  };
  // A box 40 × 20 mm at 40, 20 on the 100 × 60 mm label: dragged far right and down, its corner stops on the label's
  const width = page.locator("#el-width");
  const height = page.locator("#el-height-mm");
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-x", "40");
  await page.fill("#el-y", "20");
  await drag(80, 70);
  await expect(width).toHaveValue("60");
  await expect(height).toHaveValue("40");
  await expect(handle).not.toHaveClass(/past/);
  await expect(past).toHaveCount(0);
  // The arrow keys on its handle grow it no further, and say that the edge is reached; smaller is never held
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Width 60 mm · height 40 mm · at the label's edge");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(said).toHaveText("Width 60 mm · height 40 mm · at the label's edge");
  await expect(width).toHaveValue("60");
  await page.keyboard.press("ArrowLeft");
  await expect(said).toHaveText("Width 59.5 mm · height 40 mm");
  await expect(width).toHaveValue("59.5");
  // Width typed past the edge, as the page says; dragged on it grows no further, dragged back it shrinks
  await width.fill("70");
  await expect(handle).toHaveClass(/past/);
  await expect(past).toHaveCount(1);
  await drag(20, 0);
  await expect(width).toHaveValue("70");
  // From the handle held at the edge, 100 mm: the corner under the pointer, 85 mm
  await drag(-15, 0);
  await expect(width).toHaveValue("45");
  await expect(handle).not.toHaveClass(/past/);
  // The QR code dragged far on: the largest size whose box, its text included, stays on the label, and no larger
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  const size = page.locator("#el-size");
  await expect(size).toHaveValue("100");
  await drag(150, 150);
  // 150 %: its box about 46 × 53 mm; 200 % would run past the foot
  const held = "150";
  await expect(size).toHaveValue(held);
  const qr = await box();
  expect(qr.right).toBeLessThanOrEqual(100);
  expect(qr.foot).toBeLessThanOrEqual(60);
  await expect(page.locator("#el-x")).toHaveValue("2");
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText(`Size ${held} % · at the label's edge`);
  await expect(size).toHaveValue(held);
  // The next size chosen in its properties still runs past the edge, as the page says
  await size.selectOption("200");
  await expect(past).toHaveCount(1);
  await expect(handle).toHaveClass(/past/);
  // Dragged on from there, no larger; back, smaller
  await drag(20, 20);
  await expect(size).toHaveValue("200");
  await drag(-60, -60);
  await expect(size).toHaveValue("100");
  // On a label 72 mm high, 200 %: its box as laid out at that size, about 61 × 69 mm, its text no larger than at 100 %
  // (in proportion to its box at 100 % it would be some 75 mm high)
  await page.fill("#page-height", "72");
  await drag(150, 150);
  await expect(size).toHaveValue("200");
  await expect(past).toHaveCount(0);
  await size.selectOption("100");
  await page.fill("#page-height", "60");
  // The text block at the foot: dragged far on, the largest of its heights that keeps it on the label, 8 mm (about
  // 91 mm wide; 10 mm would be some 113 mm wide), and the arrow keys say so
  await page.locator(".design-list button", { hasText: "“{01}”" }).press("Enter");
  await page.fill("#el-x", "2");
  await page.fill("#el-y", "50");
  await drag(150, 150);
  const text = await box();
  expect(text.foot).toBeLessThanOrEqual(60);
  expect(text.right).toBeLessThanOrEqual(100);
  await expect(page.locator("#el-height")).toHaveValue("8");
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  await expect(said).toHaveText("Text height 8 mm · at the label's edge");
  await expect(past).toHaveCount(0);
});

// What an arrow key did (backlog 4.2, mock-up B of two, 7 November 2026, taken under the owner's rule): the element's new
// place or size at the head of the hint under the outline or the handle, and the same in a live region for a screen
// reader; the end of a barcode's sizes and the label's edge said too; nothing said once the focus has left them.
test("a label of one's own: what an arrow key did, in the hint and to a screen reader", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution");
  const outline = page.getByTestId("move-outline");
  const handle = page.getByTestId("resize-handle");
  const said = page.getByTestId("design-said");
  // A live region from the start, unseen, saying nothing yet
  await expect(said).toHaveAttribute("aria-live", "polite");
  await expect(said).toHaveText("");
  expect((await said.boundingBox())!.width).toBeLessThanOrEqual(1);
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  for (let n = 0; n < 40 && !(await outline.evaluate((element) => element === document.activeElement)); n++) await page.keyboard.press("Shift+Tab");
  await expect(outline).toBeFocused();
  await expect(outline).toHaveAttribute("data-keys", "Arrow keys: move · Shift: larger steps");
  // The hint drawn from it, its lines kept: what was said, then the keys on a line of their own
  const hint = (element: typeof outline) => element.evaluate((e) => [getComputedStyle(e, "::after").content, getComputedStyle(e, "::after").whiteSpace]);
  expect(await hint(outline)).toEqual(['"Arrow keys: move · Shift: larger steps"', "pre"]);
  // Moved: its place in the live region and at the head of the hint, on a line of its own; the name unchanged
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Left 2.5 mm · top 2 mm");
  await expect(outline).toHaveAttribute("data-keys", "Left 2.5 mm · top 2 mm\nArrow keys: move · Shift: larger steps");
  expect(await hint(outline)).toEqual(['"Left 2.5 mm · top 2 mm\\a Arrow keys: move · Shift: larger steps"', "pre"]);
  await expect(outline).toHaveAccessibleName("QR code (GS1 Digital Link): press the arrow keys to move it");
  await expect(handle).toHaveAttribute("data-keys", "Arrow keys: resize · Shift: larger steps"); // the handle's own hint
  await page.keyboard.press("Shift+ArrowDown");
  await expect(said).toHaveText("Left 2.5 mm · top 7 mm");
  // Tab to the handle: nothing said until its own key; the QR code smaller than 100 % is not allowed, then 120 %
  await page.keyboard.press("Tab");
  await expect(handle).toBeFocused();
  await expect(said).toHaveText("");
  await expect(outline).toHaveAttribute("data-keys", "Arrow keys: move · Shift: larger steps");
  await expect(handle).toHaveAttribute("data-keys", "Arrow keys: resize · Shift: larger steps");
  await page.keyboard.press("ArrowLeft");
  await expect(said).toHaveText("Size 100 % · no smaller size");
  await expect(handle).toHaveAttribute("data-keys", "Size 100 % · no smaller size\nArrow keys: resize · Shift: larger steps");
  expect((await hint(handle))[0]).toBe('"Size 100 % · no smaller size\\a Arrow keys: resize · Shift: larger steps"');
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Size 120 %");
  await expect(page.locator("#el-size")).toHaveValue("120");
  // A box past the right edge: said with its place and with its size; back within the label, the edge no longer said
  await page.getByRole("button", { name: "+ Shape" }).click();
  await page.selectOption("#el-shape", "box");
  await page.fill("#el-x", "70");
  await page.fill("#el-y", "30");
  await outline.focus();
  // Held within the label (place.ts heldMove): Right moves it no further past the edge, which is said
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Left 70 mm · top 30 mm · past the label's edge");
  for (let n = 0; n < 3; n++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(said).toHaveText("Left 55 mm · top 30 mm");
  // Shift and Right a full step to the edge, then Right held there: the edge reached, said
  await page.keyboard.press("Shift+ArrowRight");
  await expect(said).toHaveText("Left 60 mm · top 30 mm");
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Left 60 mm · top 30 mm · at the label's edge");
  await expect(page.locator("#el-x")).toHaveValue("60");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(said).toHaveText("Left 55 mm · top 30 mm");
  await handle.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(said).toHaveText("Width 40 mm · height 25 mm");
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Width 40.5 mm · height 25 mm");
  // The focus gone elsewhere: nothing said, the hint back to the keys alone
  await page.locator("#el-x").focus();
  await expect(said).toHaveText("");
  await expect(handle).toHaveAttribute("data-keys", "Arrow keys: resize · Shift: larger steps");
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await outline.focus();
  await page.keyboard.press("ArrowUp");
  await expect(said).toHaveText("Esquerda 55 mm · topo 29,5 mm");
  await expect(outline).toHaveAttribute("data-keys", "Esquerda 55 mm · topo 29,5 mm\nSetas: movem · Shift: passos maiores");
  for (let n = 0; n < 2; n++) await page.keyboard.press("Shift+ArrowRight");
  await expect(said).toHaveText("Esquerda 59,5 mm · topo 29,5 mm · na borda da etiqueta"); // 40.5 mm wide by now
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(said).toHaveText("Largura 40 mm · altura 25 mm");
});

// The keyboard's order (backlog 4.2, mock-up A of two, 8 November 2026): the outline and the handle come before the
// panel, so "On the label" beside the chosen element in the list takes the focus to its outline, and Escape on the
// outline or the handle brings it back to the element's row; B sent the focus to the outline as the element was chosen.
test("a label of one's own: from the list to the chosen element's outline on the label, and back with Escape", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const outline = page.getByTestId("move-outline");
  const handle = page.getByTestId("resize-handle");
  const toLabel = page.getByTestId("to-label");
  const row = page.locator(".design-list button", { hasText: "QR code" });
  await expect(toLabel).toHaveCount(0); // nothing chosen
  // Chosen with Enter: "On the label" beside it alone, next in the keyboard's order
  await row.press("Enter");
  await expect(toLabel).toHaveCount(1);
  await expect(page.locator(".design-list li").first().getByTestId("to-label")).toHaveText("On the label");
  await expect(toLabel).toHaveAccessibleName("On the label — QR code (GS1 Digital Link): press the arrow keys to move or resize it");
  const [a, b] = [(await row.boundingBox())!, (await toLabel.boundingBox())!];
  expect(Math.abs(a.y - b.y)).toBeLessThan(2); // on the element's line
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  await page.keyboard.press("Tab");
  await expect(toLabel).toBeFocused();
  // Enter: the outline has the focus, its ring and hint showing; the arrow keys move the element
  await page.keyboard.press("Enter");
  await expect(outline).toBeFocused();
  expect(await outline.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  expect(await outline.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Arrow keys: move · Shift: larger steps"');
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#el-x")).toHaveValue("2.5");
  // Escape: back to the element's row, which stays chosen; Tab then Enter go to the outline again, Tab to the handle,
  // whose Escape comes back too
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("design-said")).toHaveText(""); // the outline's blur
  await expect(outline).not.toHaveAttribute("data-called");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(handle).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator("#el-size")).not.toHaveValue("100");
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  // A tap or a click on it: the outline's ring and hint shown all the same, which :focus-visible alone leaves out
  await toLabel.click();
  await expect(outline).toBeFocused();
  await expect(outline).toHaveAttribute("data-called", "");
  expect(await outline.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  expect(await outline.evaluate((element) => getComputedStyle(element, "::after").content)).not.toBe("none");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#el-y")).toHaveValue("2.5");
  // Another element chosen: the button goes with it
  await page.locator(".design-list button", { hasText: "{01}" }).click();
  await expect(toLabel).toHaveCount(1);
  await expect(outline).not.toHaveAttribute("data-called");
  await expect(page.locator(".design-list li").nth(1).getByTestId("to-label")).toHaveCount(1);
  // and Escape comes back to that element's row
  await toLabel.press("Enter");
  await expect(outline).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".design-list button", { hasText: "{01}" })).toBeFocused();
  // In real size the label has no outline to go to
  await page.getByRole("button", { name: "Real size" }).click();
  await expect(outline).toHaveCount(0);
  await expect(toLabel).toHaveCount(0);
  await page.getByRole("button", { name: "Fit" }).click();
  await expect(toLabel).toHaveCount(1);
  // In Portuguese
  await on(page, "more");
  await page.selectOption("#language", "pt-BR");
  await on(page, "label");
  await expect(toLabel).toHaveText("Na etiqueta");
  await expect(toLabel).toHaveAccessibleName(/^Na etiqueta — .+: use as setas para mover ou redimensionar o elemento$/);
});

// Rotation (backlog 4.2, mock-up A of two): a barcode and a text block turned from their properties, their box on the
// label turned with them, printed in ZPL with its field orientation and in EPL2 and TSPL with their rotation, and kept
// in the work; a QR code stays upright.
test("a label of one's own: a barcode and a text turned, printed in ZPL, EPL2, TSPL and DPL and kept in the work", async ({ page }) => {
  await page.fill("#paste", "(01)09506000134376(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.fill("#page-height", "110");
  await page.selectOption("#page-env", "distribution");
  await page.locator(".design-list button").first().click();
  const rotation = page.getByRole("group", { name: "Rotation" });
  // A QR code reads in any direction: no rotation offered, and one turned before stands upright
  await page.selectOption("#el-symbol", "gs1-128");
  await rotation.getByRole("button", { name: "180°", exact: true }).click();
  await page.selectOption("#el-symbol", "dl-qrcode");
  await expect(rotation).toHaveCount(0);
  await expect(page.getByText("A QR code reads in any direction, so it stays upright.")).toBeVisible();
  await page.selectOption("#el-symbol", "gs1-128");
  await expect(rotation.getByRole("button", { name: "0°", exact: true })).toHaveAttribute("aria-pressed", "true");
  const box = async () => {
    const rect = page.locator(".design-overlay rect.selected");
    return [Number(await rect.getAttribute("width")), Number(await rect.getAttribute("height"))];
  };
  const [w, h] = await box();
  expect(w).toBeGreaterThan(h!);
  await rotation.getByRole("button", { name: "90°", exact: true }).click();
  await expect(rotation.getByRole("button", { name: "90°", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(box).toEqual([h, w]);
  await expect(page.locator("#el-x")).toHaveValue("2");
  // A text block read upwards
  await page.locator(".design-list button[aria-pressed]").nth(1).click();
  await page.fill("#el-text", "BATCH {10}");
  await page.fill("#el-x", "80");
  await rotation.getByRole("button", { name: "270°", exact: true }).click();
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  expect(file).toMatch(/\^BCR,/);
  expect(file).toMatch(/\^A0B,\d+,\d+\^FB\d+,1,0,L\^FDBATCH B42\^FS/);
  // In EPL2 too, B and A with their rotation (1 a quarter, 3 three quarters)
  await openPrinter(page);
  await page.selectOption("#prn-profile", "epl2-203");
  const [epl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "EPL2 (203 dpi)")).click()]);
  const eplFile = readFileSync((await epl.path())!, "utf8");
  expect(eplFile).toMatch(/^B\d+,\d+,1,1E,/m);
  expect(eplFile).toMatch(/^A\d+,\d+,3,\d,\d,\d,N,"BATCH B42"/m);
  // In TSPL, DMATRIX's r90 and TEXT's 270 (TSPL's GS1-128 carries an SSCC alone: the barcode becomes a GS1 DataMatrix,
  // still turned)
  await on(page, "label");
  await page.locator(".design-list button").first().click();
  await page.selectOption("#el-symbol", "gs1-datamatrix");
  await expect(rotation.getByRole("button", { name: "90°", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  const printer = page.locator("details.printer");
  if ((await printer.getAttribute("open")) === null) await printer.locator("summary").click();
  await page.selectOption("#prn-profile", "tspl-203");
  const [tspl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "TSPL (203 dpi)")).click()]);
  const tsplFile = readFileSync((await tspl.path())!, "utf8");
  expect(tsplFile).toMatch(/^DMATRIX \d+,\d+,\d+,\d+,c126,x\d+,r90,/m);
  expect(tsplFile).toMatch(/^TEXT \d+,\d+,"\d",270,\d+,\d+,"BATCH B42"\r$/m);
  // In DPL, each record with its rotation, 2 for 90° and 4 for 270° clockwise (DPL turns no Data Matrix in Labelize: the
  // barcode becomes an ITF-14, still turned)
  await on(page, "label");
  await page.locator(".design-list button").first().click();
  await page.selectOption("#el-symbol", "itf14");
  await page.getByRole("checkbox", { name: "(10)B42" }).uncheck(); // ITF-14 carries the GTIN alone
  await expect(rotation.getByRole("button", { name: "90°", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await on(page, "export");
  if ((await printer.getAttribute("open")) === null) await printer.locator("summary").click();
  await page.selectOption("#prn-profile", "dpl-203");
  const [dpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "DPL (203 dpi)")).click()]);
  const dplFile = readFileSync((await dpl.path())!, "latin1");
  expect(dplFile).toMatch(/\r2d\w\w\d{3}\d{8}09506000134376\r/);
  expect(dplFile).toMatch(/\r4[0-2](\w)\1(?:000)\d{8}BATCH B42\r/);
  // Kept in the work file and opened again
  await on(page, "more");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const work = JSON.parse(readFileSync((await saved.path())!, "utf8")) as { page: { elements: { kind: string; rotation?: number }[] } };
  expect(work.page.elements.map((e) => e.rotation)).toEqual([90, 270]);
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await page.getByLabel("Open a saved work").setInputFiles((await saved.path())!);
  await on(page, "label");
  await page.locator(".design-list button").first().press("Enter");
  await expect(page.getByRole("group", { name: "Rotation" }).getByRole("button", { name: "90°", exact: true })).toHaveAttribute("aria-pressed", "true");
});

// The owner, 3 November 2026: a new element never lands exactly on another, so that the person sees it was made — a
// step of 5 mm right and down from one at its corner.
test("a label of one's own: each new element a step right and down from one already at its corner", async ({ page }) => {
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const corner = async () => [await page.locator("#el-x").inputValue(), await page.locator("#el-y").inputValue()];
  for (const expected of [["4", "4"], ["9", "9"], ["14", "14"]]) {
    await page.getByRole("button", { name: "+ Text" }).click();
    expect(await corner()).toEqual(expected);
  }
  // The QR code of the starting page is at (2, 2): a new barcode goes beside it
  await page.getByRole("button", { name: "+ Barcode" }).click();
  expect(await corner()).toEqual(["7", "7"]);
  // A shape's corner (4, 4) is taken by the first text, (9, 9) by the second, (14, 14) by the third
  await page.getByRole("button", { name: "+ Shape" }).click();
  expect(await corner()).toEqual(["19", "19"]);
  await expect(page.locator(".design-list button[aria-pressed]")).toHaveCount(7);
});

// The Delete key (backlog 6.9, the owner, 13 November 2026): Delete or Backspace removes the chosen element, as the
// Delete button does, from the canvas, its tools or the designer's buttons; never in a field, where the keys edit the
// text, nor with Ctrl, nor from a button elsewhere; a screen reader is told what was removed.
test("a label of one's own: the Delete key removes the chosen element, never while a field is being typed in", async ({ page }) => {
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  const list = page.locator(".design-list button[aria-pressed]");
  const removed = page.getByTestId("design-removed");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "+ Text" }).click();
  await expect(list).toHaveCount(5);
  // In the text's field the keys edit the text
  await page.fill("#el-text", "LOT");
  await page.locator("#el-text").press("Backspace");
  await page.locator("#el-text").press("Home");
  await page.locator("#el-text").press("Delete");
  await expect(page.locator("#el-text")).toHaveValue("O");
  await expect(list).toHaveCount(5);
  // From the list of elements, Delete; from the chosen one's outline on the label, Backspace
  await page.locator(".design-list button", { hasText: "“O”" }).press("Delete");
  await expect(list).toHaveCount(4);
  await expect(page.locator(".design-list")).not.toContainText("“O”");
  await expect(removed).toHaveText("Removed: “O”");
  await page.locator(".design-list button", { hasText: "“Text”" }).first().click();
  await expect(removed).toHaveText("");
  await page.getByTestId("move-outline").focus();
  await page.keyboard.press("Backspace");
  await expect(list).toHaveCount(3);
  await expect(removed).toHaveText("Removed: “Text”");
  // With Ctrl, or from a button outside the label's canvas and the designer, nothing is removed
  await page.locator(".design-list button", { hasText: "“Text”" }).first().click();
  await page.locator(".design-list button", { hasText: "“Text”" }).first().press("Control+Backspace");
  await page.getByRole("button", { name: "Scan test" }).focus();
  await page.keyboard.press("Delete");
  await expect(list).toHaveCount(3);
  // The Delete button says what it removed too
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(list).toHaveCount(2);
  await expect(removed).toHaveText("Removed: “Text”");
});

// The grid and rulers (backlog 4.2, mock-up A of two, 8 November 2026, taken under the owner's rule): one button over the
// canvas turns them on or off, kept in this browser; lines every few millimetres, stronger every 10 mm; rulers in
// millimetres along the label's top and left, the chosen element's span marked on them; drawn only, never in the label.
test("a label of one's own: a grid and rulers turned on and off, kept for the next visit, never in the label", async ({ page }) => {
  const open = async () => {
    await on(page, "scan");
    await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
    await on(page, "label");
    await labelKind(page, "designer");
  };
  await open();
  const toggle = page.getByRole("button", { name: "Grid and rulers" });
  const grid = page.getByTestId("design-grid");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(grid).toHaveCount(0);
  await expect(page.locator(".design-ruler")).toHaveCount(0);
  const label = await page.locator(".designed .symbol").innerHTML();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // 100 × 60 mm: a major line every 10 mm, 9 down and 5 across, the edges left out; the finer ones at least 6 pixels apart
  await expect(grid.locator("line.major")).toHaveCount(14);
  const [first, second] = await grid.locator("line").evaluateAll((lines) => lines.slice(0, 2).map((line) => line.getBoundingClientRect().x));
  expect(second! - first!).toBeGreaterThanOrEqual(6);
  // Every step across and down, the same step both ways
  const lines = await grid.locator("line").evaluateAll((all) => all.map((line) => ["x1", "x2", "y1", "y2"].map((name) => Number(line.getAttribute(name)))));
  const downward = lines.filter(([x1, x2]) => x1 === x2).map(([x1]) => x1!);
  const sideways = lines.filter(([, , y1, y2]) => y1 === y2).map(([, , y1]) => y1!);
  const stepMm = downward[0]!;
  expect([1, 2, 5]).toContain(stepMm);
  expect(downward).toEqual(Array.from({ length: 100 / stepMm - 1 }, (_, n) => (n + 1) * stepMm));
  expect(sideways).toEqual(Array.from({ length: 60 / stepMm - 1 }, (_, n) => (n + 1) * stepMm));
  expect(await page.locator(".designed .symbol").innerHTML()).toBe(label); // the label itself unchanged
  // Rulers above and left of the label, numbered in millimetres
  const drawn = (await page.locator(".designed .symbol").boundingBox())!;
  const across = (await page.getByTestId("ruler-across").boundingBox())!;
  const down = (await page.getByTestId("ruler-down").boundingBox())!;
  expect(across.y + across.height).toBeLessThanOrEqual(drawn.y);
  expect(across.width).toBeCloseTo(drawn.width, 0);
  expect(down.x + down.width).toBeLessThanOrEqual(drawn.x);
  expect(down.height).toBeCloseTo(drawn.height, 0);
  expect((await page.getByTestId("ruler-across").locator("text").allTextContents()).slice(0, 3)).toEqual(["0", "10", "20"]);
  expect((await page.getByTestId("ruler-down").locator("text").allTextContents()).slice(0, 3)).toEqual(["0", "10", "20"]);
  // The chosen element's span on the rulers, following it as it moves: the text block, wider than it is tall
  await expect(page.locator(".design-ruler .span")).toHaveCount(0);
  await page.locator(".design-list button").nth(1).click();
  const span = async () => {
    const outline = (await page.getByTestId("move-outline").boundingBox())!;
    const x = (await page.getByTestId("ruler-across").locator(".span").boundingBox())!;
    const y = (await page.getByTestId("ruler-down").locator(".span").boundingBox())!;
    expect(x.x).toBeCloseTo(outline.x, 0);
    expect(x.width).toBeCloseTo(outline.width, 0);
    expect(y.y).toBeCloseTo(outline.y, 0);
    expect(y.height).toBeCloseTo(outline.height, 0);
    return x.x;
  };
  const before = await span();
  await page.fill("#el-x", "30");
  await expect.poll(span).toBeGreaterThan(before + 20);
  // Past the label's foot, held within the label as its outline is
  await page.fill("#el-y", "58.5");
  await expect.poll(async () => (await page.getByTestId("ruler-down").locator(".span").boundingBox())!.height).toBeLessThan(drawn.height * 0.03);
  await span();
  // The pointer goes through the grid to the elements
  await page.locator('.design-overlay rect[data-id="e1"]').click();
  await expect(page.locator(".design-list button[aria-pressed='true']")).toHaveText(/QR code/);
  // Kept for the next visit, then turned off and kept off
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  if (!(await page.locator(".designed").count())) await open();
  await on(page, "label"); // a phone opens on Data again
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(grid.locator("line.major")).toHaveCount(14);
  await toggle.click();
  await expect(grid).toHaveCount(0);
  await expect(page.locator(".design-ruler")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  if (!(await page.locator(".designed").count())) await open();
  await on(page, "label");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(grid).toHaveCount(0);
});

// Backlog 6.10 (ADR 0006, mock-up A of two, 13 November 2026): the assistant for first-time users, one question per
// screen, a need written in one's own words read by keywords, then the editor's steps filled in.
test("the assistant opens by itself on a first visit only; the owner's sentence sets up an EAN-13 with a QR code to the brand's website", async ({ browser }, info) => {
  // A first visit: a browser with nothing kept, neither the assistant seen nor a last work
  const context = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto("/#/label");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "What do you want to identify?" })).toBeVisible();
  await dialog.getByLabel("Describe what you need").fill("Preciso adicionar um QR Code com o site da minha marca no produto que vou vender no varejo");
  await expect(dialog.locator(".assistant-found .chip")).toHaveText(["A product I sell", "In shops", "Yes, my website"]);
  await expect(dialog.getByRole("radio", { name: /A product I sell/ })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("heading", { name: "Where will it be sold?" })).toBeFocused();
  await expect(dialog.getByRole("radio", { name: /^In shops/ })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("checkbox", { name: /Batch or lot/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("radio", { name: /Yes, my website/ })).toHaveAttribute("aria-checked", "true");
  const next = dialog.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled(); // the domain first
  await dialog.getByLabel("Your website's domain").fill("www.minhamarca.com.br");
  await next.click();
  await dialog.getByRole("radio", { name: /On the packaging's artwork/ }).click();
  await dialog.getByRole("button", { name: "See the result" }).click();
  await expect(dialog.getByRole("heading", { name: "Ready: EAN-13, with a QR code (GS1 Digital Link) beside it" })).toBeVisible();
  await expect(dialog.locator(".assistant-summary li")).toContainText(["within 50 mm of the EAN-13's centre"]);
  await expect(dialog.locator(".assistant-summary")).toContainText("(General Specifications 6.3.3.1)");
  await expect(dialog.locator(".assistant-todo")).toHaveText("The example values are only for trying the studio. Replace them with yours: GTIN, Batch or lot.");
  await dialog.getByRole("button", { name: "Fill in my data" }).click();
  await expect(dialog).toBeHidden();
  const card = page.getByRole("region", { name: "Set up by the assistant" });
  await expect(card).toContainText("A product I sell · In shops · Batch or lot · Yes, my website · On the packaging's artwork");
  await expect(page.locator("#key-value")).toHaveValue("09506000134352");
  await expect(page.locator(".uri")).toHaveText("https://www.minhamarca.com.br/01/09506000134352/10/ABC123");
  await on(page, "label");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]E0 9506000134352 and ]Q1 https://www.minhamarca.com.br/01/09506000134352/10/ABC123", { timeout: 30_000 });
  // The card shows the summary again; a second visit does not open the assistant by itself
  await on(page, "data");
  await card.getByRole("button", { name: "See the rules again" }).click();
  await expect(dialog.getByRole("heading", { name: /^Ready: / })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

// Backlog 6.10, mock-up A7: the fields still holding the assistant's examples are marked until replaced; and the first
// screen's way out is a button as large as Continue (the owner, 14 November 2026: the link was too discreet on a phone).
test("the assistant's example values are marked in step 1 until replaced; its way to the editor is a button", async ({ page }, info) => {
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Assistant", exact: true }).click();
  const skip = dialog.getByRole("button", { name: "I know what I want: go to the editor" });
  await expect(skip).toHaveClass(/\bbtn\b/);
  const continueBox = (await dialog.getByRole("button", { name: "Continue" }).boundingBox())!;
  const skipBox = (await skip.boundingBox())!;
  expect(skipBox.height).toBeGreaterThanOrEqual(continueBox.height - 1);
  if (info.project.name.includes("phone")) {
    // The whole width, under Continue
    const dialogBox = (await dialog.boundingBox())!;
    expect(skipBox.width).toBeGreaterThan(dialogBox.width * 0.8);
    expect(skipBox.y).toBeGreaterThan(continueBox.y);
  }
  await dialog.getByRole("radio", { name: /A product I sell/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /^Online only/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("checkbox", { name: /Batch or lot/ }).click();
  await dialog.getByRole("checkbox", { name: /Expiry date/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /No, the barcode alone/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /On label sheets/ }).click();
  await dialog.getByRole("button", { name: "See the result" }).click();
  await dialog.getByRole("button", { name: "Fill in my data" }).click();
  await on(page, "data");
  const card = page.getByRole("region", { name: "Set up by the assistant" });
  const key = page.locator("#key-value");
  const lot = page.getByLabel("(10) BATCH/LOT value");
  await expect(key).toHaveClass(/\bexample\b/);
  await expect(key).toHaveAccessibleDescription(/Example value: replace it with yours\./);
  await expect(lot).toHaveClass(/\bexample\b/);
  await expect(page.locator(".example-note")).toHaveCount(3);
  await expect(card.locator(".assistant-todo")).toHaveText("The example values are only for trying the studio. Replace them with yours: GTIN, Batch or lot, Expiry date.");
  // The GTIN replaced: its mark goes, the card names what is left
  await key.fill("04012345000016");
  await expect(key).not.toHaveClass(/\bexample\b/);
  await expect(page.locator(".example-note")).toHaveCount(2);
  await expect(card.locator(".assistant-todo")).toHaveText("The example values are only for trying the studio. Replace them with yours: Batch or lot, Expiry date.");
  // The lot changed and the date removed: nothing is left
  await lot.fill("L42");
  await page.getByRole("button", { name: "Remove attribute" }).click();
  await expect(page.locator("input.example")).toHaveCount(0);
  await expect(card.locator(".assistant-todo")).toHaveCount(0);
  await expect(card).toContainText("✓ Every example value is replaced with yours.");
  // Typed back, the example is marked again
  await lot.fill("ABC123");
  await expect(lot).toHaveClass(/\bexample\b/);
  await expect(card.locator(".assistant-todo")).toHaveText("The example values are only for trying the studio. Replace them with yours: Batch or lot.");
  expect(errors).toEqual([]);
});

test("the assistant from its button: a sentence it does not know leaves the cards; a pallet gets a GS1 Logistic Label; Escape changes nothing", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const open = async () => {
    await page.getByRole("button", { name: "Assistant", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "What do you want to identify?" })).toBeVisible();
  };
  await open();
  await dialog.getByLabel("Describe what you need").fill("bom dia");
  await expect(dialog.locator(".assistant-found")).toHaveText("No word I know yet: choose one of the cards.");
  await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
  await dialog.getByRole("radio", { name: /A pallet or a parcel I ship/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /On labels, with a label printer/ }).click();
  await dialog.getByRole("button", { name: "See the result" }).click();
  await expect(dialog.getByRole("heading", { name: "Ready: GS1-128 on a GS1 Logistic Label" })).toBeVisible();
  await expect(dialog.locator(".assistant-summary")).toContainText("between 400 mm and 800 mm from its base");
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByRole("radio", { name: /On labels, with a label printer/ })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await on(page, "data");
  await expect(page.locator("#key-value")).toHaveValue("09506000134376"); // nothing changed
  await open();
  await dialog.getByRole("radio", { name: /A pallet or a parcel I ship/ }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("radio", { name: /On labels, with a label printer/ }).click();
  await dialog.getByRole("button", { name: "See the result" }).click();
  await dialog.getByRole("button", { name: "Fill in my data" }).click();
  await on(page, "data");
  await expect(page.locator("#key")).toHaveValue("00");
  await expect(page.locator("#key-value")).toHaveValue("109506000000000016");
  await on(page, "label");
  await expect(page.locator("#opt-logistic")).toHaveValue("4x6");
  await expect(page.locator("#printer")).toHaveAttribute("open", "");
  expect(errors).toEqual([]);
});

// The assistant's button beside One code and In bulk on every device (the owner, 14 November 2026: on a phone it was
// only under More, and on a computer it should stand by the mode): on a phone the mode and the assistant take a row of
// their own under the name, the header no wider than the screen.
test("the assistant's button stands beside One code and In bulk, on every destination of a phone too", async ({ page }, info) => {
  const mode = page.getByRole("group", { name: "Mode" });
  const button = page.locator("header.top").getByRole("button", { name: "Assistant", exact: true });
  for (const pane of PANES) {
    await on(page, pane);
    await expect(button).toBeVisible();
  }
  const modeBox = (await mode.boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThan(modeBox.x + modeBox.width - 1);
  expect(box.x - (modeBox.x + modeBox.width)).toBeLessThan(32); // beside it, not across the header
  expect(Math.abs(box.y + box.height / 2 - (modeBox.y + modeBox.height / 2))).toBeLessThan(4); // on the same row
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  // Both modes whole, never squeezed out of the switch (one row on a phone hid In bulk)
  for (const name of ["One code", "In bulk"]) {
    const part = (await mode.getByRole("button", { name }).boundingBox())!;
    expect(part.width, name).toBeGreaterThan(40);
    expect(part.x + part.width, name).toBeLessThanOrEqual(modeBox.x + modeBox.width + 1);
  }
  if (info.project.name.includes("phone")) {
    // A row of their own under the name
    const brand = (await page.locator("header.top .brand").boundingBox())!;
    expect(modeBox.y).toBeGreaterThanOrEqual(brand.y + brand.height);
  }
  await button.click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "What do you want to identify?" })).toBeVisible();
});

// Backlog 6.3 (b), mock-up B of the usability study (13 November 2026): the label's options grouped by what they do,
// framed and named on a computer and a tablet; folded on a phone under their names, each with a line saying what is set.
test("the label's options in groups by what they do, folded with a line of what is set on a phone", async ({ page }, info) => {
  await on(page, "label");
  const names = page.locator(".options .group > legend, .options .group-title");
  await expect(names).toHaveText(["The symbol and its size", "Human readable text", "GS1 Digital Link URI", "Prepress"]);
  // Each option in its group
  for (const [group, ids] of [
    ["The symbol and its size", ["#opt-symbol", "#opt-env", "#opt-size", "#opt-version", "#opt-qr-mode", "#opt-ecl", "#opt-linear"]],
    ["Human readable text", ["#opt-hri", "#opt-hri-position", "#opt-hri-height"]],
    ["GS1 Digital Link URI", ["#opt-stem", "#opt-uri-text", "#opt-qr-upper"]],
    ["Prepress", ["#opt-crop"]],
  ] as const) {
    const box = page.locator(".options .group").filter({ has: page.locator(":scope > legend, .group-title", { hasText: new RegExp(`^${group.replace(/[()]/g, "\\$&")}$`) }) });
    for (const id of ids) await expect(box.locator(id), `${id} in ${group}`).toHaveCount(1);
  }
  const phone = info.project.name.includes("phone");
  const symbolGroup = page.locator(".options .group:has(#opt-size)");
  if (!phone) {
    await expect(page.locator(".options .group.folding")).toHaveCount(0);
    await expect(page.locator("#opt-size")).toBeVisible();
    return;
  }
  // On a phone: folded, the line saying what is set; a tap opens one, another folds it
  const head = symbolGroup.locator(".group-head");
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#opt-size")).toBeHidden();
  await expect(page.locator(".options .group-summary")).toHaveText([
    "QR code (GS1 Digital Link) · 100 % · error correction M",
    "Full (every element) · Below the symbol · 2.2 mm (default)",
    "https://id.gs1.org · As typed",
    "No crop marks",
  ]);
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("group", { name: "The symbol and its size" })).toBeVisible();
  await page.locator("#opt-size").selectOption("200");
  await expect(symbolGroup.locator(".group-summary")).toHaveText("QR code (GS1 Digital Link) · 200 % · error correction M");
  await head.click();
  await expect(page.locator("#opt-size")).toBeHidden();
  // The linear barcode's group appears with its own line; crop marks said in theirs
  await (await option(page, "#opt-linear")).selectOption("auto");
  await expect(page.locator(".options .group:has(#opt-reduction) .group-summary")).toHaveText("as the 2D symbol · no bar width reduction");
  await (await option(page, "#opt-crop")).getByRole("radio", { name: "In the PDF and EPS" }).click();
  await expect(page.locator(".options .group:has(#opt-crop) .group-summary")).toHaveText("Crop marks in the PDF and EPS");
  // A GS1 Logistic Label: its own group, named first
  await on(page, "data");
  await page.fill("#paste", "(00)106141411234567897(02)09506000134376(37)24");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "a6");
  await expect(names.first()).toHaveText("The GS1 Logistic Label");
  await (await option(page, "#opt-to")).fill("Supermarket DC 12\nCajamar");
  await expect(page.locator(".options .group:has(#opt-to) .group-summary")).toHaveText("No 2D symbol · English only · to Supermarket DC 12");
});

// Backlog 6.3 (g), the study's mock-up: a switch between the barcode only and a label, the kinds of label as cards
// under it; the GS1 Logistic Label greyed with its reason until the key is an SSCC; a work saved opens a file.
test("each studio starts where its people start: the Barcode Studio the barcode alone, the Label Studio a label of one's own, the kinds as cards", async ({ page }, info) => {
  // Backlog 8.2 (the owner, 23 November 2026; mock-up A of two): the Barcode Studio offers no label, and the Label
  // Studio no barcode alone; it opens on a label of one's own, that choice first and on top (6.3 g, 6.5 before it)
  await on(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  const card = (name: RegExp) => kinds.getByRole("radio", { name });
  await expect(page.locator("#opt-label")).toHaveCount(0);
  await expect(kinds).toHaveCount(0);
  await expect(page.locator(".designer")).toHaveCount(0);
  await expect(page.locator(".caption")).toContainText("QR code version 4");
  // The Label Studio: a label of one's own at once, its card first; nine cards by segment, one's own on top
  await toStudio(page, "label");
  await expect(page.locator("#opt-label")).toHaveCount(0);
  await expect(kinds.locator(".segment h4")).toHaveText(["Your own", "Logistics", "Retail", "Food", "Healthcare"]);
  await expect(kinds.getByRole("radio")).toHaveCount(14);
  await expect(kinds.getByRole("radio").first()).toContainText("A label of my own");
  await expect(card(/^A label of my own/)).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".designer")).toBeVisible();
  await expect(page.locator(".caption")).toContainText("A label of my own");
  await expect(page.getByText("Choose a kind of label; until then the barcode is drawn alone.")).toHaveCount(0);
  await page.locator("#page-width").fill("80"); // the label left here, to find again
  // A GTIN: the GS1 Logistic Label says why it cannot be chosen, and a press does nothing
  const logistic = card(/^GS1 Logistic Label/);
  await expect(logistic).toHaveAttribute("aria-disabled", "true");
  await expect(logistic).toContainText("Needs an SSCC, (00), as the key in step 1");
  await logistic.click({ force: true });
  await expect(logistic).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#opt-logistic")).toHaveCount(0);
  // A segment's cards in a row on a computer and a tablet, the segments one under another; every card under the one
  // before on a phone, never wider than the screen
  const boxes = await Promise.all((await kinds.getByRole("radio").all()).map(async (one) => (await one.boundingBox())!));
  const under = (a: number, b: number) => expect(boxes[b]!.y).toBeGreaterThan(boxes[a]!.y + boxes[a]!.height - 1);
  if (info.project.name === "phone") {
    for (let i = 1; i < boxes.length; i++) under(i - 1, i);
    for (const box of boxes) expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  } else {
    // Your own (0, 1); Logistics (2); Retail (3, 4, 5), Food (6) and Healthcare (7 to 13), a third card wrapping where
    // the row is too narrow
    for (const [a, b] of [[0, 1], [3, 4], [7, 8]] as const) {
      expect(Math.abs(boxes[b]!.y - boxes[a]!.y)).toBeLessThan(2);
      expect(boxes[b]!.x).toBeGreaterThan(boxes[a]!.x + boxes[a]!.width - 1);
    }
    under(1, 2);
    under(2, 3);
    under(5, 6);
    under(6, 7);
  }
  // A work saved: the file chooser of Open…
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), card(/^A work saved/).click()]);
  expect(chooser.isMultiple()).toBe(false);
  // Back in the Barcode Studio: the cards and the designer gone, the symbol drawn alone again
  await toStudio(page, "barcode");
  await expect(kinds).toHaveCount(0);
  await expect(page.locator(".designer")).toHaveCount(0);
  await expect(page.locator(".caption")).toContainText("QR code version 4");
  // and back in the Label Studio, the label of one's own as it was left
  await toStudio(page, "label");
  await expect(card(/^A label of my own/)).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#page-width")).toHaveValue("80");
  await toStudio(page, "barcode");
  // An SSCC: the GS1 Logistic Label can be chosen in the Label Studio, A6 at first, its size in the list under the cards
  await on(page, "data");
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await toStudio(page, "label");
  await expect(logistic).not.toHaveAttribute("aria-disabled", "true");
  await expect(logistic).toContainText("A6, A5, 4 × 6 or 6 × 8 in");
  await logistic.click();
  await expect(logistic).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#opt-logistic")).toHaveValue("a6");
  await expect(page.locator(".caption")).toContainText("GS1 Logistic Label A6");
});

test("a template by segment opens its label of one's own, fills steps 1 and 2 with examples to replace, and asks about data it has no place for", async ({ page }) => {
  // Backlog 6.5: the templates under A label, by segment. The start's data, (01)(10)(17), fits the medicine's
  // template: its serial number added as an example, nothing asked
  await on(page, "label");
  await toStudio(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  const medicine = kinds.locator('[data-template="healthcare-pack"]');
  await expect(kinds.locator('[data-segment="healthcare"] .kind')).toHaveCount(7);
  await expect(medicine).toContainText("Medicine or medical device");
  await expect(medicine).toContainText("60 × 18 mm");
  await medicine.click();
  await expect(page.locator(".template-ask")).toHaveCount(0);
  await expect(medicine).toHaveAttribute("aria-checked", "true");
  await expect(kinds.locator('[data-kind="designer"]')).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".designer")).toBeVisible();
  await expect(page.locator("#page-width")).toHaveValue("60");
  // Step 2 answered for hospitals, so the table of healthcare (table 6) sizes the GS1 DataMatrix; read back
  await expect(page.locator(".caption")).toContainText("A label of my own 60 × 18 mm · GS1 DataMatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134376(17)271231(10)B42(21)1001", { timeout: 30_000 });
  // Step 1: the serial number is the template's example, marked and named until it is replaced
  await on(page, "data");
  const card = page.getByRole("region", { name: "Set up from a template" });
  await expect(card).toContainText("Set up from the template Medicine or medical device.");
  await expect(card).toContainText("Replace them with yours: (21) Serial number.");
  await expect(page.locator("input.example")).toHaveCount(1);
  await qualifier(page, "21", "S77");
  await expect(card).toContainText("✓ Every example value is replaced with yours.");
  await expect(page.locator("input.example")).toHaveCount(0);
  await on(page, "scan");
  await expect(page.locator("#scan-title")).toBeVisible();
  // Data the template has no place for: named first; Keep it leaves it in step 1, Leave it out takes it out
  await on(page, "label");
  const lotExpiry = kinds.locator('[data-template="retail-lot-expiry"]');
  await kinds.locator('[data-template="retail-weight"]').click();
  const ask = page.getByRole("region", { name: "Before the template" });
  await expect(ask).toContainText("The template Fresh food sold by weight has no place for: (17) USE BY or EXPIRY, (10) Batch/lot, (21) Serial number.");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toHaveCount(0);
  await expect(medicine).toHaveAttribute("aria-checked", "true");
  await lotExpiry.click();
  await expect(ask).toContainText("has no place for: (21) Serial number.");
  await ask.getByRole("button", { name: "Leave it out" }).click();
  await expect(lotExpiry).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText(
    "✓ Read as intended: ]E0 9506000134376 and ]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231", { timeout: 30_000 },
  );
  // Another key: step 1 gives way to the template's example, after saying so
  await on(page, "data");
  await page.fill("#paste", "(00)106141411234567897");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await medicine.click();
  await expect(ask).toContainText("The template Medicine or medical device is for a GTIN, (01): step 1's data gives way to its example values, for you to replace.");
  await ask.getByRole("button", { name: "Use the template" }).click();
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134352(17)291231(10)ABC123(21)1001", { timeout: 30_000 });
  await on(page, "data");
  await expect(page.getByRole("region", { name: "Set up from a template" })).toContainText("Replace them with yours: (01) GTIN Product, (17) USE BY or EXPIRY, (10) Batch/lot, (21) Serial number.");
});

test("on a label of one's own, step 2 says how its table stands on each barcode, whose symbol is changed in the designer", async ({ page }) => {
  // Backlog 8.3 (the owner, 23 November 2026: GS1-128 picked in step 2 changed nothing on the medicine's label; mock-up
  // A of two): each barcode of the page has its own symbol, so step 2 offers no choice there, it checks the page
  await on(page, "label");
  await toStudio(page, "label");
  await page.getByRole("radiogroup", { name: "Kind of label" }).locator('[data-template="healthcare-pack"]').click();
  await on(page, "scan");
  const step2 = page.locator("section:has(#scan-title)");
  const barcodes = step2.getByRole("region", { name: "This label's barcodes" });
  await expect(step2.locator("[role=radio]")).toHaveCount(0);
  await expect(barcodes.locator(".page-symbol")).toHaveCount(1);
  await expect(barcodes.locator(".page-symbol")).toContainText("Barcode 1 · GS1 DataMatrixRecommended");
  await expect(barcodes.locator(".page-symbol")).toContainText("✓ Table 6 recommends this symbol for this data.");
  await expect(barcodes.locator(".also-accepted")).toContainText("GS1-128, GS1 DataBar Expanded, GS1 DataBar Expanded Stacked. With the GTIN alone (the rest of the data is left out): GS1 DataBar Omnidirectional");
  // Its symbol in the designer, selected and in view
  await barcodes.getByRole("button", { name: "Change its symbol in the designer" }).click();
  const symbol = page.locator("#el-symbol");
  await expect(symbol).toBeVisible();
  await expect(symbol).toHaveValue("gs1-datamatrix");
  await expect(symbol).toBeFocused();
  await symbol.selectOption("ean13");
  // The designer says so too until its element strings are only the GTIN
  await expect(page.getByText("EAN-13 carries the GTIN alone.", { exact: false }).filter({ visible: true })).toHaveCount(1);
  await on(page, "scan");
  await expect(barcodes.locator(".page-symbol")).toHaveAttribute("data-standing", "gtin-alone");
  await expect(barcodes.locator(".page-symbol")).toContainText("⚠ Table 6 allows this symbol, but it carries the GTIN alone: the rest of the data is on no barcode of this label.");
  await expect(barcodes.locator(".page-symbol")).toContainText("The recommended one is GS1 DataMatrix.");
  // GS1-128 chosen in the designer: step 2 allows it, and the label carries it, read back
  await barcodes.getByRole("button", { name: "Change its symbol in the designer" }).click();
  await symbol.selectOption("gs1-128");
  await expect(page.locator(".caption")).toContainText("GS1-128");
  // GS1-128 is wider than the template's 60 mm and its texts: a larger page, the barcode below them with its quiet zones
  await page.locator("#page-width").fill("160");
  await page.locator("#page-height").fill("45");
  await page.locator("#el-x").fill("8");
  await page.locator("#el-y").fill("20");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]C1 (01)09506000134376(17)271231(10)B42(21)1001", { timeout: 30_000 });
  await on(page, "scan");
  await expect(barcodes.locator(".page-symbol")).toHaveAttribute("data-standing", "allowed");
  await expect(barcodes.locator(".page-symbol")).toContainText("Barcode 1 · GS1-128Allowed");
  // The Barcode Studio's step 2 still offers the choice
  await page.goto("/#/barcode");
  await expect(page.locator("section:has(#scan-title) [role=radio]").first()).toBeAttached();
  await expect(page.locator("section:has(#scan-title) .on-page")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the medical device's UDI template shows the UDI's element strings under its pictogram, and + Pictogram places UDI or MD on any label", async ({ page }) => {
  // Backlog 6.5 (the owner, 15 November 2026: let the UDI pictogram be placed): the template's GS1 DataMatrix, its
  // element strings beside it, the UDI pictogram over it and MD; each pictogram one element, chosen, sized and printed
  await on(page, "label");
  await toStudio(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  const udi = kinds.locator('[data-template="healthcare-udi"]');
  await expect(udi).toContainText("Medical device with its UDI");
  await expect(udi).toContainText("46 × 21 mm");
  await udi.click();
  await expect(page.locator(".designer")).toBeVisible();
  await expect(page.locator(".caption")).toContainText("A label of my own 46 × 21 mm · GS1 DataMatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134376(17)271231(10)B42(21)1001", { timeout: 30_000 });
  await on(page, "label");
  const list = page.locator(".design-list button");
  await expect(list).toHaveText(["▥ GS1 DataMatrix", "▭ Pictogram UDI", "T “(01){01}”", "▭ Pictogram MD"]);
  // MD chosen: which pictogram, with its symbol's number in ISO 15223-1, and its frame's height
  await list.nth(3).press("Enter");
  await expect(page.locator("#el-pictogram")).toHaveValue("md");
  await expect(page.locator(".designer")).toContainText("ISO 15223-1:2021, symbol 5.7.7: the letters in a frame, as the standard draws them.");
  await expect(page.locator("#el-pictogram-height")).toHaveValue("4");
  await page.locator("#el-pictogram-height").fill("3");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  // + Pictogram: a UDI pictogram, 4 mm high, made MD; on the GS1 DataMatrix's quiet zone it is named
  await page.getByRole("button", { name: "+ Pictogram" }).click();
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▭ Pictogram UDI");
  await page.selectOption("#el-pictogram", "md");
  await expect(page.locator(".design-list button[aria-pressed=true]")).toHaveText("▭ Pictogram MD");
  await page.fill("#el-x", "2");
  await page.fill("#el-y", "8");
  await expect(page.locator(".design-problems")).toContainText("Pictogram MD");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(list).toHaveCount(4);
  // Printed as a box and its letters
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  expect(file).toContain("^FDUDI^FS");
  expect(file).toContain("^FDMD^FS");
  expect(file).toContain("^FD(01)09506000134376^FS");
});

test("+ Pictogram's arrow lists the pictograms by segment: the one chosen is added at its height, drawn, and printed as an image", async ({ page }) => {
  // Backlog 6.13 (the owner, 15 November 2026: an arrow beside + Pictogram to choose among pictograms by segment;
  // mock-up A of two): three segments, each pictogram with its letters or drawing; the one chosen is added and is
  // what the button adds next; the properties list them by segment; a drawing prints as an image (^GFA)
  await on(page, "label");
  await toStudio(page, "label");
  await page.locator('[data-template="healthcare-udi"]').click();
  await expect(page.locator(".designer")).toBeVisible();
  const arrow = page.getByRole("button", { name: "Choose a pictogram" });
  await expect(arrow).toHaveAttribute("aria-expanded", "false");
  await arrow.click();
  const menu = page.getByRole("menu", { name: "Pictograms by segment: the one chosen is added, and the button adds it again" });
  await expect(menu.locator(".split-group")).toHaveText(["Healthcare · ISO 15223-1", "Logistics · ISO 7000 / ISO 780", "Prepacked goods · Directive 76/211/EEC"]);
  const items = menu.getByRole("menuitemradio");
  await expect(items).toHaveCount(17);
  await expect(items.first()).toHaveAttribute("aria-checked", "true");
  await expect(items.nth(7)).toHaveText("STERILEEOSterilized using ethylene oxide");
  await expect(menu.locator("svg.pictogram-drawing")).toHaveCount(7);
  // Within the window, whatever the screen
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  // The keyboard: the choice made has the focus; down to the next, Escape closes and gives the focus back
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(arrow).toBeFocused();
  // Use-by date chosen: added 4 mm high, its drawing named in the properties, listed by segment
  await arrow.click();
  await menu.getByRole("menuitemradio", { name: "Use-by date" }).click();
  const chosen = page.locator(".design-list button[aria-pressed=true]");
  await expect(chosen).toHaveText("▭ Pictogram Use-by date");
  await expect(page.locator("#el-pictogram")).toHaveValue("use-by");
  await expect(page.locator("#el-pictogram-height")).toHaveValue("4");
  await expect(page.locator(".designer")).toContainText("ISO 15223-1:2021, symbol 5.1.4 (ISO 7000-2607): drawn after the standard's symbol; a printer prints it as an image (not yet in DPL).");
  await expect(page.locator("#el-pictogram optgroup")).toHaveCount(3);
  await expect(page.locator("#el-pictogram optgroup").nth(1).locator("option")).toHaveText(["Fragile", "This way up", "Keep dry"]);
  // The button adds it again; the arrow shows it chosen
  await page.getByRole("button", { name: "+ Pictogram" }).click();
  const hourglasses = page.locator(".design-list button", { hasText: "Pictogram Use-by date" });
  await expect(hourglasses).toHaveCount(2);
  await expect(chosen).toHaveText("▭ Pictogram Use-by date");
  await arrow.click();
  await expect(menu.getByRole("menuitemradio", { name: "Use-by date" })).toHaveAttribute("aria-checked", "true");
  // Fragile: a carton's pictogram, 15 mm high; STERILE R by the list, its letters in two cells
  await menu.getByRole("menuitemradio", { name: "Fragile" }).click();
  await expect(page.locator("#el-pictogram-height")).toHaveValue("15");
  await page.selectOption("#el-pictogram", "sterile-r");
  await expect(chosen).toHaveText("▭ Pictogram STERILE R");
  await expect(page.locator(".designer")).toContainText("ISO 15223-1:2021, symbol 5.2.4: the letters in a frame, as the standard draws them.");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  // The two hourglasses side by side within the label, printed as images; the other pictograms as boxes and text
  await hourglasses.nth(0).press("Enter");
  await page.fill("#el-x", "30");
  await page.fill("#el-y", "15");
  await hourglasses.nth(1).press("Enter");
  await page.fill("#el-x", "35");
  await page.fill("#el-y", "15");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  expect(file.match(/\^GFA/g)).toHaveLength(2);
  expect(file).toContain("^FDUDI^FS");
});

test("the patient's wristband template sets step 1 to a GSRN with the patient's data, its two GS1 DataMatrix read back", async ({ page }) => {
  // Backlog 6.5: another key than the start's GTIN, so step 1 gives way to the template's example after saying so
  await on(page, "label");
  await toStudio(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  const band = kinds.locator('[data-template="patient-wristband"]');
  await expect(band).toContainText("Patient's wristband");
  await expect(band).toContainText("25 × 150 mm");
  await band.click();
  const ask = page.getByRole("region", { name: "Before the template" });
  await expect(ask).toContainText("The template Patient's wristband is for a GSRN, (8018): step 1's data gives way to its example values, for you to replace.");
  await ask.getByRole("button", { name: "Use the template" }).click();
  await expect(page.locator(".designer")).toBeVisible();
  await expect(page.locator(".caption")).toContainText("A label of my own 25 × 150 mm · GS1 DataMatrix, GS1 DataMatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("(8018)950600013435200008(7253)SILVA(7254)MARIA(7250)19800315(7252)2");
});

test("the newborn's wristband template: an infant band as it prints, the baby's data in both GS1 DataMatrix, its ZPL turned", async ({ page }) => {
  // Backlog 8.27: 25 mm across the printer's head, every element turned a quarter; the family's name (7259), the birth
  // sequence (7258) and the date and time of birth (7251)
  await on(page, "label");
  await toStudio(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  await expect(kinds.locator('[data-template="patient-wristband-child"]')).toContainText("Child's wristband");
  const band = kinds.locator('[data-template="newborn-wristband"]');
  await expect(band).toContainText("Newborn's wristband");
  await expect(band).toContainText("An infant band (1 × 6 in) as it prints");
  await expect(band).toContainText("25 × 75 mm");
  await band.click();
  await page.getByRole("region", { name: "Before the template" }).getByRole("button", { name: "Use the template" }).click();
  await expect(page.locator(".caption")).toContainText("A label of my own 25 × 75 mm · GS1 DataMatrix, GS1 DataMatrix");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("(8018)950600013435200008(7259)SILVA(7258)1/2(7251)202612210830(7252)2");
  // The printer's file 25 mm across (200 dots at 203 dpi), its two Data Matrix and its text turned (R)
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  expect(file).toContain("^PW200");
  expect(file.match(/\^BXR/g)).toHaveLength(2);
  expect(file).toContain("^A0R");
});

test("more templates by segment: Brazil's medicine with ANVISA's registration and the food carton in two GS1-128, read back", async ({ page }) => {
  // Backlog 8.28: a Food segment; ANVISA's (713) in the GS1 DataMatrix and beside it; a variable measure carton
  await on(page, "label");
  await toStudio(page, "label");
  const kinds = page.getByRole("radiogroup", { name: "Kind of label" });
  await expect(kinds.locator('[data-template="healthcare-udi-128"]')).toContainText("Medical device's box with its UDI in GS1-128");
  const anvisa = kinds.locator('[data-template="healthcare-anvisa"]');
  await expect(anvisa).toContainText("Medicine for Brazil (ANVISA)");
  await anvisa.click();
  await expect(page.locator(".caption")).toContainText("A label of my own 60 × 20 mm · GS1 DataMatrix");
  await page.getByRole("button", { name: "Scan test" }).click();
  // Step 1's GTIN, expiry, lot and serial kept, ANVISA's registration added from the example, before the lot
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended: ]d2 (01)09506000134376(17)271231(713)1234567890123(10)B42(21)1001", { timeout: 30_000 });
  const carton = kinds.locator('[data-segment="food"] [data-template="food-carton"]');
  await expect(carton).toContainText("Food carton with weight and dates");
  await carton.click();
  // Step 1's GTIN without the indicator digit 9 gives way to the example's; the medicine's data it has no place for left out
  await page.getByRole("region", { name: "Before the template" }).getByRole("button", { name: "Leave them out" }).click();
  await expect(page.locator(".caption")).toContainText("A label of my own 148 × 105 mm · GS1-128, GS1-128");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("]C1 (01)99506000134355(3103)012345 and ]C1 (10)B42(11)261101(15)291231");
});

test("the consumer unit template: an EAN-13 and a QR code with GS1 Digital Link, named once the QR code is more than 50 mm away", async ({ page }) => {
  // Backlog 6.5: the GTIN alone, so step 1's data fits; General Specifications 6.3.3.1's radius in the designer
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134376");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await toStudio(page, "label");
  const unit = page.getByRole("radiogroup", { name: "Kind of label" }).locator('[data-template="retail-digital-link"]');
  await expect(unit).toContainText("Consumer unit with GS1 Digital Link");
  await expect(unit).toContainText("64 × 32 mm");
  await unit.click();
  await expect(page.locator(".designer")).toBeVisible();
  await expect(page.locator(".caption")).toContainText("A label of my own 64 × 32 mm · EAN-13, QR code (GS1 Digital Link)");
  await expect(page.locator(".design-problems")).toHaveCount(0);
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]E0 9506000134376 and ]Q1 https://id.gs1.org/01/09506000134376", { timeout: 30_000 });
  // A wider label, the QR code moved to its far end: named, and back within the radius, no longer
  await page.locator(".design-list button").nth(1).press("Enter");
  await page.fill("#page-width", "120");
  await page.fill("#el-x", "95");
  await expect(page.locator(".design-problems")).toContainText("QR code (GS1 Digital Link) is more than 50 mm from the centre of EAN-13");
  await expect(page.locator(".design-problems")).toContainText("(General Specifications 6.3.3.1)");
  await page.fill("#el-x", "41");
  await expect(page.locator(".design-problems")).toHaveCount(0);
});

// Backlog 6.11 (the owner, 15 November 2026; mock-up A of two): the human readable text's format chosen, the AI in
// parentheses, data titles, both (General Specifications 4.14.1, figure 4-8) or a format of one's own, each choice
// showing the data as it writes it; the titles in six languages; in the label, the print file and a label of one's own.
test("the human readable text's format: the AI, data titles, both or one's own, in the label and the print file", async ({ page }, info) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134376(17)271231(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "scan");
  await page.getByRole("button", { name: "Choose a symbol yourself" }).click();
  await on(page, "label");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  const format = await option(page, "#opt-hri-format");
  await expect(format).toHaveValue("ai");
  await expect(format.locator("option")).toHaveText([
    "AI and data: (17)271231", "Data title and data: USE BY or EXPIRY 271231", "Both: USE BY or EXPIRY (17) 271231", "A format of my own",
  ]);
  await expect(page.locator("#opt-hri-titles")).toHaveCount(0);
  await format.selectOption("both");
  await page.selectOption("#opt-hri-titles", "pt-BR");
  await expect(format.locator("option").nth(2)).toHaveText(/^Both: \S.* \(17\) 271231$/);
  const ptExpiry = (await format.locator("option").nth(1).textContent())!.replace(/^Data title and data: (.*) 271231$/, "$1");
  expect(ptExpiry).not.toBe("USE BY or EXPIRY");
  // The symbol is the same: it still reads as intended
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]d2 (01)09506000134376(17)271231(10)B42", { timeout: 30_000 });
  // The print file writes the text so
  const [download] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await download.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields).toContain("GTIN (01) 09506000134376");
  expect(fields).toContain(`${ptExpiry} (17) 271231`);
  expect(fields).toContain("LOTE (10) B42");
  // A format of one's own, its example as it is typed; a date in a format of its own without its AI (figure 4-9)
  await on(page, "label");
  await page.selectOption("#opt-hri-titles", "en");
  await format.selectOption("own");
  await expect(page.locator("#opt-hri-pattern")).toHaveValue("{title} ({ai}) {value:DD MMM YYYY}");
  await expect(page.getByTestId("hri-example")).toHaveText("Example: USE BY or EXPIRY 31 DEC 2027");
  await page.fill("#opt-hri-pattern", "{title}: {value:DD/MM/YYYY}");
  await expect(page.getByTestId("hri-example")).toHaveText("Example: USE BY or EXPIRY: 31/12/2027");
  // One that cannot write the text says why, beside it and in place of the label
  await page.fill("#opt-hri-pattern", "{title}");
  await expect(page.getByTestId("hri-example")).toHaveText("The text's format must show the data: put {value} in it.");
  await expect(page.locator("#opt-hri-pattern")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".preview .error")).toContainText("put {value} in it");
  await page.fill("#opt-hri-pattern", "{title} {value}");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  // On a phone, the folded group's line names the format
  const hriSummary = page.locator(".options .group:has(#opt-hri) .group-summary");
  const phone = info.project.name.includes("phone");
  if (phone) await expect(hriSummary).toContainText("A format of my own");
  // Digits under ITF-14 and EAN/UPC are written as they are: no format there, nor in the group's line
  await (await option(page, "#opt-symbol")).selectOption("ean13");
  await expect(page.locator("#opt-hri-format")).toHaveCount(0);
  if (phone) await expect(hriSummary).not.toContainText("A format of my own");
  await (await option(page, "#opt-symbol")).selectOption("gs1-datamatrix");
  // A label of one's own: the same format under a barcode's Human readable text, and on the page
  await labelKind(page, "designer");
  await page.locator(".design-list button", { hasText: "GS1 DataMatrix" }).press("Enter");
  await expect(page.locator("#opt-hri-format")).toHaveValue("own");
  await expect(page.locator("#opt-hri-pattern")).toHaveValue("{title} {value}");
  await page.locator("#opt-hri-format").selectOption("title");
  const [page2] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const pageFields = [...readFileSync((await page2.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(pageFields).toContain("BATCH/LOT B42");
  expect(pageFields).toContain("USE BY or EXPIRY 271231");
});

// Backlog 6.6 (mock-up A of two): a barcode on a label of one's own with the options of the symbol alone, in a group of
// its own (folded on a phone): the text's place and height, a QR code's level and mode, the bar width reduction of a
// linear symbol, ITF-14's bearer bars; each shown only where it applies, on the label and in the print file.
test("a barcode on a label of one's own takes the options of the symbol alone", async ({ page }) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134376(17)271231(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "distribution"); // where ITF-14 and GS1-128 are allowed too
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  // A QR code: the text's place and height, its level (the label's until changed) and mode; no reduction, no bearer bars
  await expect(await option(page, "#el-ecl")).toHaveValue("m");
  await expect(page.locator("#el-reduction")).toHaveCount(0);
  await expect(page.locator("#el-bearer")).toHaveCount(0);
  await page.selectOption("#el-hri-position", "above");
  await page.selectOption("#el-hri-height", "3");
  await page.selectOption("#el-ecl", "h");
  await expect(page.locator("#el-hri-position")).toHaveValue("above");
  await expect(page.locator("#el-hri-height")).toHaveValue("3");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231", { timeout: 30_000 });
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^FDHA,https://id.gs1.org/01/09506000134376/10/B42?17=271231^FS");
  // One mode for the whole data, the barcode's own: numeric cannot take a URI, which the label says; automatic again
  await on(page, "label");
  await (await option(page, "#el-qr-mode")).selectOption("numeric");
  await expect(page.locator(".preview .error")).toBeVisible();
  await page.selectOption("#el-qr-mode", "auto");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  // ITF-14: bearer bars, its text not split; no level
  await page.selectOption("#el-symbol", "itf14");
  await expect(await option(page, "#el-bearer")).toHaveValue("frame");
  await expect(page.locator("#el-hri-position option[value=split]")).toHaveCount(0);
  await expect(page.locator("#el-ecl")).toHaveCount(0);
  await page.selectOption("#el-bearer", "bars");
  // GS1-128: the bar width reduction, no bearer bars (the page widened for its three element strings)
  await page.fill("#page-width", "180");
  await page.locator(".design-list button", { hasText: "ITF-14" }).press("Enter");
  await page.selectOption("#el-symbol", "gs1-128");
  await expect(page.locator("#el-bearer")).toHaveCount(0);
  await (await option(page, "#el-reduction")).selectOption("0.02");
  await expect(page.locator("#el-reduction")).toHaveValue("0.02");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]C1 (01)09506000134376(17)271231(10)B42", { timeout: 30_000 });
  // An EAN-13's digits stay where the standard puts them: no place or height to choose
  await page.selectOption("#el-symbol", "ean13");
  await expect(page.locator("#el-hri-position")).toHaveCount(0);
  await expect(await option(page, "#el-reduction")).toBeVisible();
});

// Backlog 8.4 (mock-up A of two): every option the Barcode Studio has for a symbol, on a label of one's own too: the
// text with the key's line alone, a QR code's version, the URI's scheme and domain in capitals (each the barcode's
// own), the URI's domain and the crop marks (the label's).
test("a barcode on a label of one's own takes every option of the symbol alone, and the label its domain and crop marks", async ({ page }) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134376(17)271231(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await expect(await option(page, "#el-qr-upper")).toHaveValue("as");
  await page.selectOption("#el-qr-upper", "upper");
  // The label's domain, also on a label of one's own; its capitals are the barcode's own
  await expect(await option(page, "#opt-stem")).toHaveValue("https://id.gs1.org");
  await expect(page.locator("#opt-qr-upper")).toHaveCount(0);
  await page.fill("#opt-stem", "https://example.com");
  await expect(await option(page, "#opt-crop")).toBeVisible();
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  expect(readFileSync((await zpl.path())!, "utf8")).toContain("^FDMA,HTTPS://EXAMPLE.COM/01/09506000134376/10/B42?17=271231^FS");
  // A version of its own: the symbol at that size, read back
  await on(page, "label");
  await (await option(page, "#el-version")).selectOption("9");
  await expect(page.locator("#el-version")).toHaveValue("9");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toHaveText("✓ Read as intended: ]Q1 HTTPS://EXAMPLE.COM/01/09506000134376/10/B42?17=271231", { timeout: 30_000 });
  // The text: the key's line alone, in the print file too; none; every line again
  await on(page, "label");
  await page.selectOption("#el-symbol", "gs1-datamatrix");
  await expect(page.locator("#el-hri")).toHaveValue("full");
  await page.selectOption("#el-hri", "key");
  const [keyed] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const fields = [...readFileSync((await keyed.path())!, "utf8").matchAll(/\^FD([^^]*)\^FS/g)].map((m) => m[1]);
  expect(fields).toContain("(01)09506000134376");
  expect(fields).not.toContain("(10)B42");
  await on(page, "label");
  await page.selectOption("#el-hri", "none");
  await expect(page.locator("#el-hri-position")).toHaveCount(0);
  await page.selectOption("#el-hri", "full");
  await expect(await option(page, "#el-hri-position")).toBeVisible();
});

// A linear symbol beside a 2D one on a label of one's own (backlog 6.6; mock-up A of two): in This barcode's options,
// where the page's environment has an EAN/UPC; its size and bar width reduction then; both read back, and the print
// file with the printer's own commands for each.
test("a 2D barcode on a label of one's own takes an EAN-13 beside it, as the symbol alone does", async ({ page }) => {
  await on(page, "data");
  await page.fill("#paste", "(01)09506000134376(17)271231(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await labelKind(page, "designer");
  await page.selectOption("#page-env", "retail");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  // None until chosen: no size of its own, no reduction (a 2D symbol's modules are not reduced)
  await expect(await option(page, "#el-linear")).toHaveValue("none");
  await expect(page.locator("#el-linear-size")).toHaveCount(0);
  await expect(page.locator("#el-reduction")).toHaveCount(0);
  await page.selectOption("#el-linear", "auto");
  await expect(page.locator("#el-linear-size")).toHaveValue("");
  await expect(page.locator("#el-linear-size option").first()).toHaveText("As the 2D symbol: 100 % (X 0.330 mm)");
  await page.selectOption("#el-linear-size", "120");
  await page.selectOption("#el-reduction", "0.02");
  await expect(page.locator("#el-linear-size")).toHaveValue("120");
  await expect(page.locator("#el-reduction")).toHaveValue("0.02");
  // On a phone, the group's line names it when folded
  const summary = page.locator(".group:has(#el-linear) .group-summary");
  if (await summary.count()) await expect(summary).toContainText("EAN-13 / UPC-A / EAN-8, as the GTIN takes");
  await page.getByRole("button", { name: "Scan test" }).click();
  await expect(page.locator(".scan-result")).toContainText("✓ Read as intended", { timeout: 30_000 });
  await expect(page.locator(".scan-result")).toContainText("]E0 9506000134376");
  await expect(page.locator(".scan-result")).toContainText("]Q1 https://id.gs1.org/01/09506000134376/10/B42?17=271231");
  const [zpl] = await Promise.all([page.waitForEvent("download"), (await printFile(page, "ZPL (203 dpi)")).click()]);
  const file = readFileSync((await zpl.path())!, "utf8");
  expect(file).toContain("^BQN");
  expect(file).toMatch(/\^BEN,[^\n]*\^FD950600013437\^FS/);
  // None again: its size and reduction go with it
  await on(page, "label");
  await (await option(page, "#el-linear")).selectOption("none");
  await expect(page.locator("#el-linear-size")).toHaveCount(0);
  await expect(page.locator("#el-reduction")).toHaveCount(0);
  // A GTIN that is not a consumer unit's: the label says why it cannot be drawn
  await on(page, "data");
  await page.fill("#paste", "(01)19506000134373(10)B42");
  await page.getByRole("button", { name: "Fill in" }).click();
  await on(page, "label");
  await page.locator(".design-list button", { hasText: "QR code" }).press("Enter");
  await (await option(page, "#el-linear")).selectOption("auto");
  await expect(page.locator(".preview .error")).toContainText("An EAN/UPC is only for GTINs of consumer units (indicator 0).");
});
