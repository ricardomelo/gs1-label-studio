import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// The RFID Studio (backlog 6.12 a to c, ADR 0008): the editor's step 1, then the encoding, the tag's memory word by
// word and writing: the bank's words, the control bits changing the StoredPC and its CRC, ZPL for an RFID printer
// alone and joined to the label, and the editor's card sharing the same choices.

/** On a phone, the destination's tab: Data, Encoding, Tag or Write (the RFID Studio's names); elsewhere nothing. */
async function show(page: Page, name: string) {
  const tab = page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name });
  if (await tab.isVisible()) await tab.click();
}

test("step 1's data, encoded, laid out in the tag's memory and written by an RFID printer", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Encoding");
  await expect(page.getByRole("heading", { name: "How is it encoded?" })).toBeVisible();
  // the label's own steps are not there; the mode is (backlog 6.12 d)
  await expect(page.locator("#scan-title")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "In bulk" })).toBeVisible();
  await show(page, "Data");
  await page.fill("#paste", "(01)09506000134376(21)6789");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await page.selectOption("#rfid-prefix", "7");
  await show(page, "Tag");
  const words = page.getByRole("list", { name: "The EPC memory bank, word by word" }).getByRole("listitem");
  await expect(words).toHaveCount(8); // CRC, PC and an SGTIN-96's six words
  // The picture's memory is the scheme's (the owner, 19 December 2026): 96 bits of EPC, the bar filled to its end
  await expect(page.getByTestId("tag-memory")).toHaveText("96 bits");
  const bar = async (kind: string) => (await page.locator(`.tag-picture .mem.${kind}`).boundingBox())!;
  const [frame, epc] = [await bar("frame"), await bar("epc")];
  expect(Math.abs(epc.x + epc.width - (frame.x + frame.width))).toBeLessThan(2);
  expect(epc.width / frame.width).toBeCloseTo(96 / 128, 2);
  await expect(words.nth(1)).toContainText("3000");
  const crc = await words.nth(0).locator("code").textContent();
  // the hazardous material bit: the PC's last byte, and the CRC that follows it
  await page.getByLabel("Hazardous material (attribute bit, Gen2 version 1 tags)").check();
  await expect(words.nth(1)).toContainText("3001");
  await expect(words.nth(0).locator("code")).not.toHaveText(crc!);
  await expect(page.locator(".rfid-tag")).toContainText(/urn:epc:tag:\[att=x01\]:sgtin-96:1\.9506000\.013437\.6789/);
  await show(page, "Write");
  // ZPL from bit 10h: the PC and the EPC, 14 bytes
  await expect(page.locator("pre.zpl-rfid")).toHaveText(/\^RS8\n\^RFW,H,1,14,1\^FD3001[0-9A-F]{24}\^FS/);
  const alone = page.waitForEvent("download");
  await page.getByRole("button", { name: "The tag and its EPC in text (.zpl)" }).click();
  const file = readFileSync((await (await alone).path())!, "utf8");
  expect(file).toMatch(/^\^XA\n\^RS8\n\^RFW,H,1,14,1\^FD3001/);
  expect(file).toContain("urn:epc:id:sgtin:9506000.013437.6789");
  const joined = page.waitForEvent("download");
  await page.getByRole("button", { name: "The tag with the Label Studio's label (.zpl)" }).click();
  const label = readFileSync((await (await joined).path())!, "utf8");
  expect(label).toMatch(/\^XA\n\^RS8\n\^RFW,H,1,14,1\^FD3001/);
  expect(label).toMatch(/\^FO\d+,\d+\^B[QX]/); // the label's own symbol still printed
  // from bit 20h: the EPC alone, the printer setting the PC
  await page.getByRole("radio", { name: /From bit 20h/ }).click();
  await expect(page.locator("pre.zpl-rfid")).toHaveText(/\^RFW,H,,,A\^FD30[0-9A-F]{22}\^FS/);
});

test("the tag's picture takes the memory of the scheme chosen: SGTIN-198's 208 bits", async ({ page }) => {
  await page.goto("/#/rfid");
  await page.fill("#paste", "(01)09506000134376(21)AB-12");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await page.selectOption("#rfid-prefix", "7");
  await show(page, "Tag");
  await expect(page.getByTestId("tag-memory")).toHaveText("208 bits");
  const bar = async (kind: string) => (await page.locator(`.tag-picture .mem.${kind}`).boundingBox())!;
  const [frame, epc, fill] = [await bar("frame"), await bar("epc"), await bar("fill")];
  expect(epc.width / frame.width).toBeCloseTo(198 / 240, 2);
  expect(Math.abs(fill.x + fill.width - (frame.x + frame.width))).toBeLessThan(2);
});

test("the tag's chip sizes the picture: its EPC memory left free, its user memory, and an EPC it cannot hold refused (8.13 a)", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Tag");
  // the example's SGTIN-96 on an Impinj M770: 96 of its 128 bits of EPC, the rest free, 32 bits of user memory
  await page.selectOption("#rfid-chip", "impinj-m770");
  await expect(page.getByTestId("tag-memory")).toHaveText("128 bits");
  await expect(page.getByTestId("chip-user")).toHaveText("User memory: 32 bits");
  await expect(page.locator(".chip-choice")).toContainText("From the maker's data sheet: Impinj, M700 Series");
  const bar = async (kind: string) => (await page.locator(`.tag-picture .mem.${kind}`).first().boundingBox())!;
  const [frame, epc, free] = [await bar("frame"), await bar("epc"), await page.getByTestId("chip-free").boundingBox()];
  expect(epc.width / frame.width).toBeCloseTo(96 / 160, 2);
  expect(free!.width / frame.width).toBeCloseTo(32 / 160, 2);
  await expect(page.locator(".chip-choice .error")).toHaveCount(0);
  // SGTIN-198 does not fit an M730's 128 bits: the reason, and the chips that hold it
  await page.selectOption("#rfid-chip", "impinj-m730");
  await expect(page.getByTestId("chip-user")).toHaveText("No user memory");
  await show(page, "Encoding");
  await page.selectOption("#rfid-scheme", { label: "SGTIN-198" });
  await show(page, "Tag");
  await expect(page.locator(".chip-choice .error")).toHaveText(
    "An EPC of 198 bits does not fit the Impinj M730's 128 bits of EPC memory. Chips that hold it: Impinj M780, Alien Higgs 9.",
  );
  await expect(page.getByTestId("chip-free")).toHaveCount(0);
  // the Higgs 9 grows its EPC into its user memory
  await page.selectOption("#rfid-chip", "alien-higgs-9");
  await expect(page.locator(".chip-choice .error")).toHaveCount(0);
  await expect(page.getByTestId("tag-memory")).toHaveText("208 bits");
  await expect(page.getByTestId("chip-user")).toHaveText("User memory: what the EPC left of it");
  // any Gen2 tag: the picture as before, sized by the EPC
  await page.selectOption("#rfid-chip", "");
  await expect(page.getByTestId("chip-user")).toHaveCount(0);
});

test("the reserved bank drawn by chip, the Lock command's actions explained, nothing written (8.13 c)", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Tag");
  const bank = page.getByTestId("reserved-bank");
  await expect(bank.getByRole("table")).toBeHidden(); // closed until opened
  await bank.getByText("The reserved bank: passwords and locking").click();
  const kill = bank.getByRole("listitem").filter({ hasText: "Kill password" });
  const access = bank.getByRole("listitem").filter({ hasText: "Access password" });
  await expect(kill).toContainText("32 bits at 00h");
  await expect(access).toContainText("32 bits at 20h");
  await expect(bank).toContainText("Any Gen2 tag");
  await expect(bank.getByRole("row")).toHaveCount(5); // the heading and Gen2's four actions
  await expect(bank.getByRole("row", { name: /Permanently locked 11/ })).toContainText("Never readable or writable again");
  await expect(bank).toContainText("Not written here");
  // Impinj: one password, kill and access; NXP UCODE 9: no access password; UCODE 8: two of their own
  await page.selectOption("#rfid-chip", "impinj-m730");
  await expect(access).toContainText("The same password as the kill password");
  await expect(bank.locator("cite")).toContainText("section 5.5.1");
  await page.selectOption("#rfid-chip", "nxp-ucode-9");
  await expect(access).toHaveAttribute("data-holds", "none");
  await expect(access).toContainText("Not on this chip");
  await expect(kill).toContainText("cannot be killed");
  await page.selectOption("#rfid-chip", "nxp-ucode-8");
  await expect(access).toHaveAttribute("data-holds", "own");
  await expect(access).toContainText("a reader gives it");
  // an NFC tag has no reserved bank
  await page.getByRole("radio", { name: "NFC" }).click();
  await expect(bank).toHaveCount(0);
});

test("an NFC tag: the NDEF message in the chip's user memory, step 4 writing it, an ICODE SLIX too small for a long URI (8.13 b)", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Tag");
  await page.locator("#rfid-kind").getByRole("radio", { name: "NFC" }).click();
  // the UHF tag's bank, control bits and blocks are UHF's
  await expect(page.getByRole("list", { name: "The EPC memory bank, word by word" })).toHaveCount(0);
  await expect(page.locator(".pc-bits")).toHaveCount(0);
  const uri = "https://id.gs1.org/01/09506000134376/21/6789";
  const message = 5 + uri.length - "https://".length; // a short URI record, https:// as its prefix code
  await expect(page.getByTestId("nfc-used")).toHaveText(`The NDEF message: ${message} bytes, ${message + 3} with its TLVs`);
  await expect(page.getByTestId("nfc-memory")).toHaveText(`${message + 3} bytes`);
  // an NTAG213: 144 bytes, its lock control TLV first; an ICODE SLIX: its capability container first
  await page.selectOption("#rfid-nfc-chip", "nxp-ntag213");
  await expect(page.getByTestId("nfc-used")).toHaveText(`The NDEF message: ${message} bytes, ${message + 8} with its TLVs`);
  await expect(page.getByTestId("nfc-memory")).toHaveText("144 bytes");
  await expect(page.getByTestId("nfc-free")).toHaveCount(1);
  await page.selectOption("#rfid-nfc-chip", "nxp-icode-slix");
  await expect(page.getByTestId("nfc-used")).toHaveText(`The NDEF message: ${message} bytes, ${message + 7} with its TLVs`);
  await expect(page.locator(".chip-choice .error")).toHaveCount(0);
  // step 4 writes the NFC tag; the RFID printer is UHF's
  await show(page, "Write");
  await expect(page.getByRole("button", { name: "NDEF file" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "RFID printer (ZPL)" })).toHaveCount(0);
  // a URI of about 120 characters fits an NTAG213's 136 bytes of message, not an ICODE SLIX's 105
  await show(page, "Data");
  await page.fill("#paste", `(01)09506000134376(22)${"C".repeat(20)}(10)${"B".repeat(20)}(21)${"A".repeat(20)}(17)271231`);
  await page.press("#paste", "Enter");
  await show(page, "Tag");
  await page.selectOption("#rfid-nfc-chip", "nxp-ntag213");
  await expect(page.locator(".chip-choice .error")).toHaveCount(0);
  await page.selectOption("#rfid-nfc-chip", "nxp-icode-slix");
  await expect(page.locator(".chip-choice .error")).toContainText("The NDEF message takes");
  await expect(page.locator(".chip-choice .error")).toContainText("Chips that hold it: NXP NTAG213, NXP NTAG215, NXP NTAG216, NXP ICODE SLIX2.");
  // back to UHF: the chip is any Gen2 tag again
  await page.locator("#rfid-kind").getByRole("radio", { name: "UHF (RAIN RFID)" }).click();
  await expect(page.locator("#rfid-chip")).toHaveValue("");
});

test("the classic scheme chosen by name: SGTIN-198 for a serial SGTIN-96 holds, SGTIN-96 refused with the reason (8.14)", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Encoding");
  await expect(page.locator("#rfid-scheme")).toHaveValue("");
  await page.selectOption("#rfid-scheme", "SGTIN-198");
  await show(page, "Tag");
  await expect(page.locator(".rfid-tag")).toContainText("urn:epc:tag:sgtin-198:1.9506000.013437.6789");
  await expect(page.getByTestId("tag-memory")).toHaveText("208 bits");
  await show(page, "Data");
  await page.fill("#paste", "(01)09506000134376(21)AB-12");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await page.selectOption("#rfid-scheme", "SGTIN-96");
  await show(page, "Tag");
  await expect(page.locator(".rfid-tag").getByText(/SGTIN-96 cannot hold these values: .* SGTIN-198 holds them\./).first()).toBeVisible();
  // a key with one classic scheme offers no choice
  await show(page, "Data");
  await page.fill("#paste", "(00)095060001343520000");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await expect(page.locator("#rfid-scheme")).toHaveCount(0);
});

test("step 1 of the RFID Studio offers only keys with an EPC scheme and what an EPC carries; the Label Studio all (8.14)", async ({ page }) => {
  await page.goto("/#/rfid");
  const keys = () => page.locator("#key option").evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  const rfidKeys = await keys();
  expect(rfidKeys).toEqual(expect.arrayContaining(["01", "00", "414", "8003", "8004", "253", "8010", "8006"]));
  expect(rfidKeys).not.toContain("401");
  expect(rfidKeys).not.toContain("8013");
  await page.getByRole("button", { name: "+ Add attributes" }).click();
  const combo = page.locator(".attr").last().getByLabel("Attribute (AI)");
  await combo.fill("801");
  await expect(page.getByRole("option", { name: /^\(8014\)/ })).toHaveCount(0);
  await combo.fill("10");
  await expect(page.getByRole("option", { name: /^\(10\)/ }).first()).toBeVisible();
  await page.goto("/#/label");
  expect(await keys()).toContain("401");
});

test("the editor's card and the RFID Studio share the scheme chosen", async ({ page }) => {
  await page.goto("/#/rfid");
  await page.fill("#paste", "(01)09506000134376(21)6789");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await page.locator("#rfid-form").getByRole("radio", { name: /EPC\+$/ }).click();
  await show(page, "Tag");
  await expect(page.locator(".rfid-tag")).toContainText("SGTIN+");
  await page.goto("/#/label");
  await show(page, "More");
  await expect(page.locator("details.epc")).toContainText("SGTIN+");
  await page.locator("details.epc").getByRole("link", { name: "Open in the RFID Studio" }).click();
  await expect(page).toHaveURL(/#\/rfid$/);
});

test("what a reader returned, pasted in step 4, compared with the tag meant", async ({ page }) => {
  await page.goto("/#/rfid");
  await page.fill("#paste", "(01)09506000134376(21)1001");
  await page.press("#paste", "Enter");
  await show(page, "Encoding");
  await page.selectOption("#rfid-prefix", "7");
  await show(page, "Write");
  const read = page.locator("#rfid-read");
  const box = page.locator(".read-back");
  // the EPC alone, as most readers report it
  await read.fill("3036 4433 400D 1F40 0000 03E9");
  await expect(box.getByRole("status")).toHaveText("✓ The tag holds what was meant (the EPC alone).");
  // the whole bank, CRC first: B7E6 is the CRC Python's binascii gives for 3000 and this EPC
  await read.fill("B7E6300030364433400D1F40000003E9");
  await expect(box.getByRole("status")).toContainText("the whole bank, CRC first");
  // the hazardous material bit meant but not written
  await show(page, "Tag");
  await page.getByLabel("Hazardous material (attribute bit, Gen2 version 1 tags)").check();
  await show(page, "Write");
  await expect(box.getByRole("alert")).toContainText("The attribute bits differ");
  // another serial number, and text that is no EPC
  await read.fill("30364433400D1F40000003EA");
  await expect(box.getByRole("alert")).toContainText("The EPC read is not the one meant");
  await read.fill("hello");
  await expect(box).toContainText("Not an EPC or an EPC bank");
});

// Many tags at once (backlog 6.12 d, mock-up A of two): the rows of step 1 in bulk, each its tag, as a CSV for an
// encoder, as ZPL with a tag per label, and with the Label Studio's label of each row.
test("in bulk, every row's tag: a CSV for an encoder, ZPL a tag a label, and each row's label with its tag", async ({ page }) => {
  await page.goto("/#/rfid");
  await page.getByRole("button", { name: "In bulk" }).click();
  await show(page, "Data");
  // three rows, the second with a GTIN whose check digit is wrong
  await page.fill("#rows-paste", "GTIN\tSerial\n09506000134376\t1000\n09506000134377\t1001\n09506000134376\t1002\n");
  await page.getByRole("button", { name: "Use the pasted rows" }).click();
  await show(page, "Encoding");
  await page.selectOption("#rfid-prefix", "7");
  await show(page, "Write");
  const many = page.locator(".rfid-many");
  await expect(many.getByRole("status").first()).toHaveText("2 tags ready, one a row. 1 row left out, with its reason in the CSV.");
  await expect(many.locator("tbody tr")).toHaveCount(2);
  await expect(many.locator("tbody tr").first()).toContainText("30364433400D1F40000003E8");

  const csv = page.waitForEvent("download");
  await many.getByRole("button", { name: "For an encoder (.csv)" }).click();
  const lines = readFileSync((await (await csv).path())!, "utf8").split("\r\n");
  expect(lines[0]).toBe("Row,EPC,PC and EPC,EPC bits,Pure identity,Tag URI,Reason");
  expect(lines[1]).toBe("2,30364433400D1F40000003E8,300030364433400D1F40000003E8,96,urn:epc:id:sgtin:9506000.013437.1000,urn:epc:tag:sgtin-96:1.9506000.013437.1000,");
  expect(lines[2]).toMatch(/^3,,,,,,.*check digit/i); // in English, as the files made stay
  expect(lines[3]).toMatch(/^4,30364433400D1F40000003EA,/);

  // the ZPL from bit 20h, as the printer's choice says
  await page.getByRole("radio", { name: /From bit 20h/ }).click();
  const zpl = page.waitForEvent("download");
  await many.getByRole("button", { name: "Each tag with its EPC in text (.zpl)" }).click();
  const file = readFileSync((await (await zpl).path())!, "utf8");
  expect(file.match(/\^RFW,H,,,A\^FD(\w+)\^FS/g)).toEqual(["^RFW,H,,,A^FD30364433400D1F40000003E8^FS", "^RFW,H,,,A^FD30364433400D1F40000003EA^FS"]);

  // each row's label with its tag, written from bit 10h, in the zip with generated.csv
  await page.getByRole("radio", { name: /From bit 10h/ }).click();
  const zip = page.waitForEvent("download");
  await many.getByRole("button", { name: "Each tag with the Label Studio's label (.zip)" }).click();
  const path = (await (await zip).path())!;
  await expect(many).toContainText("2 labels generated; 1 row left out");
  const names = execFileSync("unzip", ["-Z1", path], { encoding: "utf8" }).split("\n").filter(Boolean);
  expect(names).toHaveLength(2);
  const labels = execFileSync("unzip", ["-p", path, names.find((n) => n.endsWith(".zpl"))!], { encoding: "utf8" });
  expect(labels.match(/\^XA\n\^RS8\n\^RFW,H,1,14,1\^FD3000(\w+)\^FS/g)).toEqual([
    "^XA\n^RS8\n^RFW,H,1,14,1^FD300030364433400D1F40000003E8^FS", "^XA\n^RS8\n^RFW,H,1,14,1^FD300030364433400D1F40000003EA^FS",
  ]);
  expect(labels).toMatch(/\^FO\d+,\d+\^B[QX]/);

  // in Portuguese, the CSV's reasons stay in English: a row with no serial number has no EPC
  await show(page, "More");
  await page.selectOption("#language", "pt-BR");
  const data = page.getByRole("navigation", { name: "Seções" }).getByRole("button", { name: "Dados" });
  if (await data.isVisible()) await data.click();
  await page.fill("#rows-paste", "GTIN\tSerial\n09506000134376\t\n");
  await page.getByRole("button", { name: "Usar as linhas coladas" }).click();
  const write = page.getByRole("navigation", { name: "Seções" }).getByRole("button", { name: "Gravar" });
  if (await write.isVisible()) await write.click();
  const reasons = page.waitForEvent("download");
  await page.getByRole("button", { name: "Para um codificador (.csv)" }).click();
  expect(readFileSync((await (await reasons).path())!, "utf8").split("\r\n")[1]).toMatch(/^2,,,,,,.*\(21\)/);
  expect(readFileSync((await (await reasons).path())!, "utf8")).not.toMatch(/precisa|número/);
});

test("the RFID Studio starts on a GTIN with a serial number and gives its EPC at once; the label keeps its own example", async ({ page }) => {
  // The owner, 19 December 2026: the label's example (a batch and a date) gave no EPC
  await page.goto("/#/rfid");
  await show(page, "Tag");
  await expect(page.locator(".rfid-tag")).toContainText("urn:epc:tag:sgtin-96:1.9506000.013437.6789");
  await show(page, "Encoding");
  await expect(page.locator("#rfid-prefix")).toHaveValue("7");
  await page.goto("/#/label");
  await expect(page.getByText("(01)09506000134376(10)B42(17)271231").first()).toBeAttached();
});

test("the EPC in blocks: the key's digits coloured, the bits as a bar and a table of each block (8.15)", async ({ page }) => {
  await page.goto("/#/rfid");
  await show(page, "Tag");
  const blocks = page.getByRole("region", { name: "The EPC in blocks" });
  // the owner's course: the indicator digit, the company prefix, the item reference and the check digit left out
  await expect(blocks.getByLabel("The key's digits").locator(".part")).toHaveText(["0", "9506000", "13437", "6"]);
  await expect(blocks).toContainText("The check digit is not in the EPC");
  const rows = blocks.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(1)).toContainText(/Header\s*8\s*30\s*SGTIN-96/);
  await expect(rows.nth(3)).toContainText(/Partition\s*3\s*5\s*a 7-digit company prefix/);
  await expect(rows.nth(4)).toContainText(/Company prefix\s*24\s*9506000/);
  await expect(rows.nth(5)).toContainText(/Reference\s*20\s*013437/);
  await expect(rows.nth(6)).toContainText(/Serial number\s*38\s*6789/);
  // the bar's blocks as wide as their bits
  const bar = blocks.getByRole("img", { name: "The EPC's 96 bits in blocks" });
  const widths = await bar.locator(".block").evaluateAll((spans) => spans.map((s) => s.getBoundingClientRect().width));
  const whole = widths.reduce((a, b) => a + b, 0);
  expect(widths[3]! / whole).toBeCloseTo(24 / 96, 1);
  expect(widths[5]! / whole).toBeCloseTo(38 / 96, 1);
  // an EPC+ has no classic blocks
  await show(page, "Encoding");
  await page.getByRole("radio", { name: "EPC+", exact: true }).click();
  await show(page, "Tag");
  await expect(page.locator(".rfid-tag")).toContainText("GS1 Digital Link URI it carries");
  await expect(blocks).toHaveCount(0);
});
