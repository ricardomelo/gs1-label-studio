import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { expect, test, type Page } from "@playwright/test";

// Send to printer (backlog 3.8 b, ADR 0011): the printer's section sends the bytes its Download buttons save — the
// label's print file and the test label — to a USB printer through WebUSB (stood in for: no printer here) and to a
// network printer through gs1ls serve, the real one from the build, which writes them to a fake printer's raw port; the
// browser's preflight to a local address answered. Without WebUSB the USB way says so and the network is offered.

const GS1LS = new URL("../../../packages/cli/dist/gs1ls.mjs", import.meta.url).pathname;

/** The printer's section on the Export destination (the tab bar on a phone), opened. */
async function printerSection(page: Page) {
  // The ZPL carries the work with the time it was saved: one time for the file sent and the file saved
  await page.clock.setFixedTime(new Date("2026-12-20T10:00:00Z"));
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
  const section = page.locator("details.printer");
  if (!(await section.evaluate((d) => (d as HTMLDetailsElement).open))) await page.getByRole("button", { name: "Label printer…" }).click();
  await expect(section).toHaveAttribute("open", "");
  return section;
}

/** What the Download button saves, as bytes. */
async function downloaded(page: Page, button: ReturnType<Page["getByRole"]>): Promise<number[]> {
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return [...readFileSync((await file.path())!)];
}

/** A WebUSB with one printer that keeps what it is sent (window.usbSent), the browser's dialog picking it. */
const FAKE_USB = () => {
  const sent: number[][] = [];
  (window as unknown as { usbSent: number[][] }).usbSent = sent;
  const printer = {
    vendorId: 0x0a5f, productId: 0x0185, manufacturerName: "Zebra Technologies", productName: "ZTC ZD421-203dpi ZPL", configuration: null as unknown,
    open: async () => undefined, close: async () => undefined, claimInterface: async () => undefined, releaseInterface: async () => undefined,
    selectConfiguration: async () => {
      printer.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [{ endpointNumber: 1, direction: "out", type: "bulk" }] }] }] };
    },
    transferOut: async (_endpoint: number, data: Uint8Array) => {
      sent.push([...new Uint8Array(data.buffer, data.byteOffset, data.byteLength)]);
      return { status: "ok", bytesWritten: data.byteLength };
    },
  };
  let allowed = false;
  Object.defineProperty(Navigator.prototype, "usb", {
    configurable: true,
    get: () => ({
      getDevices: async () => (allowed ? [printer] : []),
      requestDevice: async () => {
        allowed = true;
        return printer;
      },
    }),
  });
};

test("by USB, the printer picked is sent the label's and the test label's print files as Download saves them", async ({ page }) => {
  await page.addInitScript(FAKE_USB);
  const section = await printerSection(page);
  const way = section.getByRole("radiogroup", { name: "Send to printer" });
  await expect(way.getByRole("radio", { name: "USB" })).toHaveAttribute("aria-checked", "true");
  await section.getByRole("button", { name: "Print the label", exact: true }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ [\d,]+ bytes sent to Zebra Technologies ZTC ZD421-203dpi ZPL\.$/);
  const label = await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }));
  await section.getByRole("button", { name: "Print the test label" }).click();
  await expect(section.getByRole("status")).toHaveText(/bytes sent to Zebra/);
  const testLabel = await downloaded(page, section.getByRole("button", { name: "Test print (ZPL)" }));
  const sent = await page.evaluate(() => (window as unknown as { usbSent: number[][] }).usbSent);
  expect(sent).toEqual([label, testLabel]);
  expect(Buffer.from(sent[0]!).toString()).toMatch(/^\^XA[\s\S]*\^BQN,2,[\s\S]*\^XZ/);
  // In another language, the same file and the message in that language
  const bar = page.locator("nav.tabs");
  if (await bar.isVisible()) await bar.locator("button").nth(4).click(); // the language is under More on a phone
  await page.selectOption("#language", "pt-BR");
  if (await bar.isVisible()) await bar.locator("button").nth(3).click();
  await section.getByRole("button", { name: "Imprimir a etiqueta", exact: true }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ [\d.]+ bytes enviados a Zebra Technologies ZTC ZD421-203dpi ZPL\.$/);
});

test("without WebUSB, the USB way says why and the network is chosen first", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "usb", { configurable: true, get: () => undefined }));
  const section = await printerSection(page);
  const way = section.getByRole("radiogroup", { name: "Send to printer" });
  await expect(way.getByRole("radio", { name: "Network (gs1ls)" })).toHaveAttribute("aria-checked", "true");
  await way.getByRole("radio", { name: "USB" }).click();
  await expect(section.getByText("This browser cannot reach a USB printer (WebUSB): use Chrome or Edge, or the network through gs1ls.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Print the label", exact: true })).toBeDisabled();
});

test.describe("through gs1ls serve", () => {
  let printer: Server;
  let printerPort: number;
  const jobs: Buffer[] = [];
  let agent: ChildProcess;
  let agentUrl: string;

  test.beforeAll(async () => {
    printer = createServer((socket) => {
      const chunks: Buffer[] = [];
      socket.on("data", (chunk: Buffer) => chunks.push(chunk));
      socket.on("end", () => jobs.push(Buffer.concat(chunks)));
    });
    printerPort = await new Promise<number>((resolve) => printer.listen(0, "127.0.0.1", () => resolve((printer.address() as AddressInfo).port)));
    agent = spawn(process.execPath, [GS1LS, "serve", "--port", "0"], { stdio: ["ignore", "ignore", "pipe"] });
    agentUrl = await new Promise<string>((resolve, reject) => {
      agent.stderr!.on("data", (data: Buffer) => {
        const match = /serving on (http:\/\/[^/]+)\//.exec(String(data));
        if (match) resolve(match[1]!);
      });
      agent.once("exit", (code) => reject(new Error(`gs1ls serve stopped (${code})`)));
    });
  });
  test.afterAll(() => {
    agent?.kill();
    printer?.close();
  });

  test("the printer at the address given is sent the label's print file as Download saves it", async ({ page }) => {
    const section = await printerSection(page);
    await section.getByRole("radiogroup", { name: "Send to printer" }).getByRole("radio", { name: "Network (gs1ls)" }).click();
    await section.getByLabel("Printer's address").fill(`127.0.0.1:${printerPort}`);
    await section.getByLabel("gs1ls serve").fill(agentUrl);
    const before = jobs.length;
    await section.getByRole("button", { name: "Print the label", exact: true }).click();
    await expect(section.getByRole("status")).toHaveText(new RegExp(`^✓ [\\d,]+ bytes sent to 127\\.0\\.0\\.1:${printerPort}\\.$`));
    await expect.poll(() => jobs.length).toBe(before + 1);
    const label = await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }));
    expect([...jobs.at(-1)!]).toEqual(label);
    // Kept for the next visit
    await page.reload();
    const again = await printerSection(page);
    await expect(again.getByLabel("Printer's address")).toHaveValue(`127.0.0.1:${printerPort}`);
  });

  test("a printer that refuses, gs1ls not running and no address are said", async ({ page }) => {
    const section = await printerSection(page);
    await section.getByRole("radiogroup", { name: "Send to printer" }).getByRole("radio", { name: "Network (gs1ls)" }).click();
    const print = section.getByRole("button", { name: "Print the label", exact: true });
    await section.getByLabel("gs1ls serve").fill(agentUrl);
    await section.getByLabel("Printer's address").fill("");
    await print.click();
    await expect(section.getByRole("status")).toHaveText("Enter the printer's address, such as 192.168.1.50.");
    // A port nobody listens on
    const closed = createServer();
    const port = await new Promise<number>((resolve) => closed.listen(0, "127.0.0.1", () => resolve((closed.address() as AddressInfo).port)));
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await section.getByLabel("Printer's address").fill(`127.0.0.1:${port}`);
    await print.click();
    await expect(section.getByRole("status")).toHaveText(`gs1ls serve: The printer at 127.0.0.1:${port} refused the connection: is raw printing on port ${port} enabled?`);
    await section.getByLabel("gs1ls serve").fill(`http://127.0.0.1:${port}`);
    await print.click();
    await expect(section.getByRole("status")).toHaveText(`gs1ls serve did not answer at http://127.0.0.1:${port}: start it on this computer with gs1ls serve.`);
  });
});
