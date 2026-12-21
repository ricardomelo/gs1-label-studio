import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { expect, test, type Page } from "@playwright/test";

// Send to printer (backlog 3.8 b, ADR 0011): the printer's section sends the bytes its Download buttons save — the
// label's print file and the test label — to a USB printer through WebUSB (stood in for: no printer here) and to a
// network printer through gs1ls serve, the real one from the build, which writes them to a fake printer's raw port; the
// browser's preflight to a local address answered. Without WebUSB the USB way says so and the network is offered.

const GS1LS = new URL("../../../packages/cli/dist/gs1ls.mjs", import.meta.url).pathname;

/** The printer's section on the Export destination (the tab bar on a phone), opened; `paste` filled in first if given. */
async function printerSection(page: Page, paste?: string) {
  // The ZPL carries the work with the time it was saved: one time for the file sent and the file saved
  await page.clock.setFixedTime(new Date("2026-12-20T10:00:00Z"));
  await page.goto("/#/barcode");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  const bar = page.locator("nav.tabs");
  if (paste) {
    if (await bar.isVisible()) await bar.locator("button").nth(0).click();
    await page.fill("#paste", paste);
    await page.getByRole("button", { name: "Fill in" }).click();
    await expect(page.locator(".preview .symbol svg")).toBeAttached();
  }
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

// Copies and series (backlog 8.21): several labels in one send, the same label again or each with the next serial
// number (21) or SSCC (00); the number the next series starts from kept in this browser.
test("copies send the Download's file again; a series gives each label the next serial, and the next series follows on", async ({ page }) => {
  await page.addInitScript(FAKE_USB);
  const section = await printerSection(page);
  const sent = () => page.evaluate(() => (window as unknown as { usbSent: number[][] }).usbSent.map((bytes) => String.fromCharCode(...bytes)));
  // No SSCC for a GTIN's label
  const each = section.getByRole("radiogroup", { name: "Each label" });
  await expect(each.getByRole("radio")).toHaveText(["The same", "Next serial (21)"]);
  await section.getByLabel("Labels").fill("3");
  await section.getByRole("button", { name: "Print 3 labels" }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ 3 labels, [\d,]+ bytes, sent to Zebra/);
  const label = Buffer.from(await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }))).toString("latin1");
  expect((await sent())[0]).toBe([label, label, label].join("\n"));
  // The next serial: each label its own, the next series from where this one ended
  await each.getByRole("radio", { name: "Next serial (21)" }).click();
  await expect(section.getByLabel("First number")).toHaveValue("1");
  await section.getByLabel("First number").fill("7");
  await section.getByLabel("Prefix").fill("S-");
  await section.getByLabel("Digits").fill("3");
  await expect(section.getByLabel("First number")).toHaveValue("1"); // a new prefix starts its own count
  await section.getByLabel("First number").fill("7");
  await expect(section.getByText("From (21) S-007 to (21) S-009. The next series starts at 10")).toBeVisible();
  await section.getByRole("button", { name: "Print 3 labels" }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ 3 labels/);
  const series = (await sent())[1]!;
  expect(series.match(/\^XA/g)).toHaveLength(3);
  expect([...series.matchAll(/\/21\/(S-\d{3})/g)].map((m) => m[1])).toEqual(["S-007", "S-008", "S-009"]);
  await expect(section.getByLabel("First number")).toHaveValue("10");
  // Kept for the next visit, as are the settings
  await page.reload();
  const again = await printerSection(page);
  await expect(again.getByLabel("First number")).toHaveValue("10");
  await expect(again.getByLabel("Prefix")).toHaveValue("S-");
  // In hexadecimal with a suffix (8.22): a count of its own, the first number written in its base
  await again.getByLabel("Suffix").fill("/X");
  await again.getByLabel("Count in").selectOption("hex");
  await expect(again.getByLabel("First number")).toHaveValue("1");
  await again.getByLabel("First number").fill("0fe");
  await expect(again.getByText("From (21) S-0FE/X to (21) S-100/X. The next series starts at 101")).toBeVisible();
  await again.getByRole("button", { name: "Print 3 labels" }).click();
  await expect(again.getByRole("status")).toHaveText(/^✓ 3 labels/);
  expect([...(await sent())[0]!.matchAll(/\/21\/(S-[0-9A-F]{3}%2FX)/g)].map((m) => m[1])).toEqual(["S-0FE%2FX", "S-0FF%2FX", "S-100%2FX"]);
  await expect(again.getByLabel("First number")).toHaveValue("101");
  await again.getByLabel("First number").fill("0G");
  await expect(again.getByText("The first number is written in the characters it counts in: 0–9, A–F.")).toBeVisible();
  await again.getByLabel("Count in").selectOption("decimal");
  await again.getByLabel("Suffix").fill("");
  await expect(again.getByLabel("First number")).toHaveValue("10");
  // What a serial cannot hold is said before anything is sent
  await again.getByLabel("Prefix").fill("S(");
  await expect(again.getByText(/character set 82/)).toBeVisible();
  await again.getByRole("button", { name: "Print the label", exact: true }).click();
  await expect(again.getByRole("status")).toHaveText(/character set 82/);
  expect(await sent()).toHaveLength(1);
});

test("an SSCC's label prints the next SSCCs, their check digits computed, from its own serial reference", async ({ page }) => {
  await page.addInitScript(FAKE_USB);
  const section = await printerSection(page, "https://id.gs1.org/00/106141411234567897");
  const each = section.getByRole("radiogroup", { name: "Each label" });
  await expect(each.getByRole("radio")).toHaveText(["The same", "Next SSCC (00)"]);
  await each.getByRole("radio", { name: "Next SSCC (00)" }).click();
  await expect(section.getByText("The GS1 Company Prefix has 4 to 12 digits.")).toBeVisible();
  await section.getByLabel("GS1 Company Prefix").fill("0614141");
  await expect(section.getByLabel("First serial reference")).toHaveValue("123456789");
  await section.getByLabel("Labels").fill("2");
  await expect(section.getByText("From (00) 106141411234567897 to (00) 106141411234567903.")).toBeVisible();
  await section.getByRole("button", { name: "Print 2 labels" }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ 2 labels/);
  const file = await page.evaluate(() => String.fromCharCode(...(window as unknown as { usbSent: number[][] }).usbSent[0]!));
  expect([...file.matchAll(/\^FD[^^]*?(10614141123456\d{4})/g)].map((m) => m[1])).toEqual(["106141411234567897", "106141411234567903"]);
  await expect(section.getByLabel("First serial reference")).toHaveValue("123456791");
  // Another company prefix keeps a count of its own, starting from the SSCC's reference under it
  await section.getByLabel("GS1 Company Prefix").fill("06141411");
  await expect(section.getByLabel("First serial reference")).toHaveValue("23456789");
  await section.getByLabel("GS1 Company Prefix").fill("0614141");
  await expect(section.getByLabel("First serial reference")).toHaveValue("123456791");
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

// Portable printers (backlog 8.29): by a serial port through Web Serial and by Bluetooth Low Energy to a Zebra's parser
// service through Web Bluetooth, both stood in for (no printer here); the bytes the Download button saves, the serial
// port at the speed chosen, the Bluetooth writes in order; the print log names the way.
const FAKE_PORTABLE = () => {
  const w = window as unknown as { serialSent: number[][]; serialBaud: number[]; bleSent: number[][]; bleAsked: unknown[] };
  [w.serialSent, w.serialBaud, w.bleSent, w.bleAsked] = [[], [], [], []];
  let chunks: number[] = [];
  // As a port does, a new writable stream each time it is opened
  const port = {
    writable: null as WritableStream<Uint8Array> | null,
    getInfo: () => ({ bluetoothServiceClassId: "00001101-0000-1000-8000-00805f9b34fb" }),
    open: async ({ baudRate }: { baudRate: number }) => {
      w.serialBaud.push(baudRate);
      port.writable = new WritableStream<Uint8Array>({ write: (chunk) => void chunks.push(...chunk) });
    },
    close: async () => {
      port.writable = null;
      w.serialSent.push(chunks.splice(0));
    },
  };
  let allowed = false;
  Object.defineProperty(Navigator.prototype, "serial", {
    configurable: true,
    get: () => ({ getPorts: async () => (allowed ? [port] : []), requestPort: async () => ((allowed = true), port) }),
  });
  let writes: number[] = [];
  Object.defineProperty(Navigator.prototype, "bluetooth", {
    configurable: true,
    get: () => ({
      requestDevice: async (options: unknown) => {
        w.bleAsked.push(options);
        return {
          name: "XXZQN221",
          gatt: {
            connected: true,
            connect: async () => ({
              getPrimaryService: async () => ({
                getCharacteristic: async () => ({ writeValueWithResponse: async (value: Uint8Array) => void writes.push(...value) }),
              }),
            }),
            disconnect: () => void w.bleSent.push(writes.splice(0)),
          },
        };
      },
    }),
  });
};

test("by a serial port and by Bluetooth, the printer is sent the Download's file; the print log names the way", async ({ page }) => {
  await page.addInitScript(FAKE_PORTABLE);
  const section = await printerSection(page);
  const way = section.getByRole("radiogroup", { name: "Send to printer" });
  await expect(way.getByRole("radio")).toHaveText(["USB", "Bluetooth", "Serial port", "Network (gs1ls)"]);
  // A serial port, at 19200 baud: the port picked the first time, then the one allowed
  await way.getByRole("radio", { name: "Serial port" }).click();
  await section.getByLabel("Speed (baud)").selectOption("19200");
  await section.getByRole("button", { name: "Print the label", exact: true }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ [\d,]+ bytes sent to Bluetooth printer \(serial port\)\.$/);
  await section.getByRole("button", { name: "Print the test label" }).click();
  await expect(section.getByRole("status")).toHaveText(/bytes sent to Bluetooth printer/);
  const label = await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }));
  const testLabel = await downloaded(page, section.getByRole("button", { name: "Test print (ZPL)" }));
  const serial = await page.evaluate(() => {
    const w = window as unknown as { serialSent: number[][]; serialBaud: number[] };
    return { serialSent: w.serialSent, serialBaud: w.serialBaud };
  });
  expect(serial.serialSent).toEqual([label, testLabel]);
  expect(serial.serialBaud).toEqual([19200, 19200]);
  // Bluetooth: a Zebra's parser service asked for, the file written whole
  await way.getByRole("radio", { name: "Bluetooth" }).click();
  await section.getByRole("button", { name: "Print the label", exact: true }).click();
  await expect(section.getByRole("status")).toHaveText(/^✓ [\d,]+ bytes sent to XXZQN221\.$/);
  const ble = await page.evaluate(() => {
    const w = window as unknown as { bleSent: number[][]; bleAsked: unknown[] };
    return { bleSent: w.bleSent, bleAsked: w.bleAsked };
  });
  expect(ble.bleSent).toEqual([label]);
  expect(ble.bleAsked).toEqual([{ filters: [{ services: ["38eb4a80-c570-11e3-9507-0002a5d5c51b"] }] }]);
  // The way kept for the next visit; the print log says how each went
  await page.reload();
  const again = await printerSection(page);
  await expect(again.getByRole("radiogroup", { name: "Send to printer" }).getByRole("radio", { name: "Bluetooth" })).toHaveAttribute("aria-checked", "true");
  await expect(again.locator(".print-log")).toContainText("Sent by Bluetooth");
  await expect(again.locator(".print-log")).toContainText("Sent to a serial port");
});

test("without Web Serial or Web Bluetooth, their ways say why and print nothing", async ({ page }) => {
  await page.addInitScript(() => {
    for (const api of ["serial", "bluetooth"]) Object.defineProperty(Navigator.prototype, api, { configurable: true, get: () => undefined });
  });
  const section = await printerSection(page);
  const way = section.getByRole("radiogroup", { name: "Send to printer" });
  await way.getByRole("radio", { name: "Serial port" }).click();
  await expect(section.getByText("This browser cannot reach a serial port (Web Serial): use Chrome or Edge on a computer.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Print the label", exact: true })).toBeDisabled();
  await way.getByRole("radio", { name: "Bluetooth" }).click();
  await expect(section.getByText("This browser cannot reach a Bluetooth printer (Web Bluetooth): use Chrome or Edge on a computer or Android.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Print the label", exact: true })).toBeDisabled();
});

// Other makers' printers by the ZPL they emulate (backlog 8.30): the profile gives the same ZPL as any ZPL printer at
// its resolution, and the page says the emulation is not what the tests print
test("a Citizen, Honeywell, SATO or Godex profile gives the ZPL file and says to try the test label on the emulation", async ({ page }) => {
  const section = await printerSection(page);
  const generic = await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }));
  await section.getByLabel("Printer profile").selectOption("sato-zpl-203");
  await expect(section.getByText("SATO's printers take ZPL by their emulation (SZPL): the studio's ZPL is checked in Labelary, not in the emulation.", { exact: false })).toBeVisible();
  // The same commands; the work the file carries in ^FX comments names the profile
  const commands = (bytes: number[]) => Buffer.from(bytes).toString().replace(/\^FX[^^]*/g, "");
  const emulated = await downloaded(page, section.getByRole("button", { name: "Download ZPL (203 dpi)" }));
  expect(commands(emulated)).toBe(commands(generic));
  await section.getByLabel("Printer profile").selectOption("zpl-203");
  await expect(section.getByText("by their emulation", { exact: false })).toHaveCount(0);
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
