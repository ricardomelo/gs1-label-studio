import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// A local print log (backlog 8.23, mock-up A of two): at the foot of the printer's section, what was downloaded for a
// printer or sent to one — the label, the test label, a series, a bulk run — newest first, kept in this browser's
// IndexedDB across visits, the whole log as CSV, and deleted on request.

async function printerSection(page: Page) {
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
  const section = page.locator("details.printer");
  if (!(await section.evaluate((d) => (d as HTMLDetailsElement).open))) await page.getByRole("button", { name: "Label printer…" }).click();
  await expect(section).toHaveAttribute("open", "");
  return section;
}

/** A WebUSB with one printer that takes what it is sent. */
const FAKE_USB = () => {
  const printer = {
    vendorId: 0x0a5f, productId: 0x0185, manufacturerName: "Zebra Technologies", productName: "ZTC ZD421-203dpi ZPL", configuration: null as unknown,
    open: async () => undefined, close: async () => undefined, claimInterface: async () => undefined, releaseInterface: async () => undefined,
    selectConfiguration: async () => {
      printer.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [{ endpointNumber: 1, direction: "out", type: "bulk" }] }] }] };
    },
    transferOut: async (_endpoint: number, data: Uint8Array) => ({ status: "ok", bytesWritten: data.byteLength }),
  };
  Object.defineProperty(Navigator.prototype, "usb", {
    configurable: true,
    get: () => ({ getDevices: async () => [printer], requestDevice: async () => printer }),
  });
};

test("the label, the test label and a series are logged newest first, kept across visits, exported as CSV and deleted", async ({ page }) => {
  await page.addInitScript(FAKE_USB);
  const section = await printerSection(page);
  const log = section.locator(".print-log");
  await expect(log).toContainText("Print log · Nothing printed yet.");
  await expect(log.getByRole("button", { name: "Download the log (CSV)" })).toBeDisabled();
  await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Download ZPL (203 dpi)" }).click()]);
  await expect(log).toContainText("1 print kept in this browser");
  await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Test print (ZPL)" }).click()]);
  // A series of two by USB
  await section.getByLabel("Labels").fill("2");
  await section.getByRole("radiogroup", { name: "Each label" }).getByRole("radio", { name: "Next serial (21)" }).click();
  await section.getByLabel("Prefix").fill("S-");
  await section.getByRole("button", { name: "Print 2 labels" }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ 2 labels/);
  await expect(log).toContainText("3 prints kept in this browser");
  const items = log.locator("li");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Sent by USB · Series · 2 labels · ZPL 203 dpi · Zebra Technologies ZTC ZD421-203dpi ZPL");
  await expect(items.nth(0)).toContainText("(01)09506000134376(10)B42(21)S-1(17)271231 … (01)09506000134376(10)B42(21)S-2(17)271231");
  await expect(items.nth(1)).toContainText("Downloaded · Test label · 1 label · ZPL 203 dpi · Any ZPL printer");
  await expect(items.nth(2)).toContainText("Downloaded · Label · 1 label");
  await expect(items.nth(2)).toContainText("(01)09506000134376(10)B42(17)271231");
  // Kept for the next visit
  await page.reload();
  const again = await printerSection(page);
  await expect(again.locator(".print-log li")).toHaveCount(3);
  const [file] = await Promise.all([page.waitForEvent("download"), again.getByRole("button", { name: "Download the log (CSV)" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^print-log-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync((await file.path())!, "utf8").split("\r\n").filter(Boolean);
  expect(csv[0]).toBe("When (UTC),How,What,Labels,First label's data,Last label's data,Language,Resolution (dpi),Printer,File,Bytes");
  expect(csv.slice(1).map((line) => line.split(",").slice(1, 4).join(","))).toEqual(["downloaded,label,1", "downloaded,test label,1", "sent by USB,series,2"]);
  expect(csv[1]).toMatch(/,\(01\)09506000134376\(10\)B42\(17\)271231,,ZPL,203,"Any ZPL printer, 203 dpi, 104 mm",[\w.-]+_09506000134376_[\w.-]+\.zpl,\d+$/);
  expect(csv[3]).toContain(",(01)09506000134376(10)B42(21)S-1(17)271231,(01)09506000134376(10)B42(21)S-2(17)271231,ZPL,203,Zebra Technologies ZTC ZD421-203dpi ZPL,,");
  // Deleted only once confirmed
  page.once("dialog", (dialog) => void dialog.dismiss());
  await again.getByRole("button", { name: "Delete the log…" }).click();
  await expect(again.locator(".print-log li")).toHaveCount(3);
  page.once("dialog", (dialog) => void dialog.accept());
  await again.getByRole("button", { name: "Delete the log…" }).click();
  await expect(again.locator(".print-log")).toContainText("Nothing printed yet.");
  await page.reload();
  await expect((await printerSection(page)).locator(".print-log")).toContainText("Nothing printed yet.");
});

test("a bulk run with a printer's file is logged with its first and last labels", async ({ page }) => {
  await page.goto("/#/barcode");
  await page.getByRole("button", { name: "In bulk" }).click();
  await page.locator("#rows-file").setInputFiles(new URL("../../../packages/core/test/fixtures/bulk/products.xlsx", import.meta.url).pathname);
  await expect(page.locator(".summary")).toContainText("2 rows ready");
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
  await page.locator(".generate label.check", { hasText: "One ZPL file (203 dpi)" }).locator("input").check();
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Generate 2 labels" }).click()]);
  const section = page.locator("details.printer");
  if (!(await section.evaluate((d) => (d as HTMLDetailsElement).open))) await section.locator("summary").click();
  const item = section.locator(".print-log li").first();
  await expect(item).toContainText("Downloaded · Bulk run · 2 labels · ZPL 203 dpi");
  await expect(item).toContainText("(01)09506000134376(10)B42");
  await expect(item).toContainText(" … (01)09506000134352(10)L-7");
});

test("past 10,000 prints the oldest is dropped as a new one is kept", async ({ page }) => {
  const section = await printerSection(page);
  await expect(section.locator(".print-log")).toContainText("Nothing printed yet.");
  // 10,000 prints kept already, the oldest first
  await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name!).filter((n) => /^gs1-label-studio(-develop)?$/.test(n));
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(names[0]!);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction("prints", "readwrite");
    for (let i = 0; i < 10_000; i++) {
      transaction.objectStore("prints").add({
        at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), how: "downloaded", what: "label", labels: 1, data: `old ${i}`, last: "",
        language: "ZPL", dpi: 203, printer: "p", file: "f.zpl", bytes: 1,
      });
    }
    await new Promise((resolve) => (transaction.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  const again = await printerSection(page);
  await expect(again.locator(".print-log")).toContainText("10,000 prints kept in this browser");
  await Promise.all([page.waitForEvent("download"), again.getByRole("button", { name: "Download ZPL (203 dpi)" }).click()]);
  await expect(again.locator(".print-log li").first()).toContainText("(01)09506000134376(10)B42(17)271231");
  await expect(again.locator(".print-log")).toContainText("10,000 prints kept in this browser");
  const [file] = await Promise.all([page.waitForEvent("download"), again.getByRole("button", { name: "Download the log (CSV)" }).click()]);
  const csv = readFileSync((await file.path())!, "utf8").split("\r\n").filter(Boolean);
  expect(csv).toHaveLength(10_001);
  expect(csv[1]).toContain(",old 1,");
});
