import { describe, expect, it } from "vitest";
import { agentBase, deviceName, DirectPrintError, printerEndpoint, printNetwork, printUsb, ZEBRA_VENDOR, type Usb, type UsbDevice } from "../src/directPrint.ts";

// Send to printer (backlog 3.8 b, ADR 0011): the file to a USB printer through WebUSB — the printer the page was allowed
// or the one picked, its printer interface's bulk OUT endpoint, every byte taken — and to a network printer through
// gs1ls serve, with what goes wrong said. The browser's WebUSB and gs1ls are stood in for here; the browser tests send
// the Download's own bytes through both.

type Interfaces = NonNullable<UsbDevice["configuration"]>["interfaces"];

/** A USB device that keeps what it was sent, its interfaces as given, failing where told. */
function device(interfaces: Interfaces, options: { fail?: "open" | "claim"; written?: number; name?: string } = {}) {
  const log: string[] = [];
  const sent: Uint8Array[] = [];
  const d: UsbDevice = {
    vendorId: ZEBRA_VENDOR,
    productId: 0x0185,
    ...(options.name === undefined ? { manufacturerName: "Zebra Technologies", productName: "ZTC ZD421-203dpi ZPL" } : {}),
    configuration: null,
    async open() {
      log.push("open");
      if (options.fail === "open") throw new Error("Access denied.");
    },
    async close() {
      log.push("close");
    },
    async selectConfiguration(value) {
      log.push(`configuration ${value}`);
      d.configuration = { interfaces };
    },
    async claimInterface(n) {
      log.push(`claim ${n}`);
      if (options.fail === "claim") throw new Error("Unable to claim interface.");
    },
    async releaseInterface(n) {
      log.push(`release ${n}`);
    },
    async transferOut(endpoint, data) {
      const bytes = new Uint8Array(data as ArrayBuffer);
      log.push(`out ${endpoint} ${bytes.length}`);
      sent.push(bytes);
      return { status: "ok", bytesWritten: options.written ?? bytes.length };
    },
  };
  return { d, log, sent };
}

const PRINTER: Interfaces = [
  { interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [{ endpointNumber: 1, direction: "in", type: "bulk" }, { endpointNumber: 2, direction: "out", type: "bulk" }] }] },
];

function usb(devices: UsbDevice[], picked?: UsbDevice | "cancel") {
  const asked: unknown[] = [];
  const u: Usb = {
    getDevices: async () => devices,
    requestDevice: async (options) => {
      asked.push(options);
      if (!picked || picked === "cancel") throw Object.assign(new Error("No device selected."), { name: "NotFoundError" });
      return picked;
    },
  };
  return { u, asked };
}

const ZPL = new TextEncoder().encode("^XA^FO50,50^BCN,100,Y,N,N^FD>;>800095060001343520000^FS^XZ");

describe("a USB printer", () => {
  it("is sent the file whole on its printer interface's bulk OUT endpoint, then let go", async () => {
    const printer = device(PRINTER);
    const { u, asked } = usb([], printer.d);
    expect(await printUsb(u, ZPL)).toBe("Zebra Technologies ZTC ZD421-203dpi ZPL");
    expect(asked).toEqual([{ filters: [{ classCode: 7 }, { vendorId: 0x0a5f }] }]);
    expect(printer.log).toEqual(["open", "configuration 1", "claim 0", `out 2 ${ZPL.length}`, "release 0", "close"]);
    expect(printer.sent).toEqual([ZPL]);
  });

  it("is the one the page was allowed before, unless another is asked for or there are several", async () => {
    const known = device(PRINTER);
    const other = device(PRINTER);
    const once = usb([known.d], other.d);
    await printUsb(once.u, ZPL);
    expect([once.asked.length, known.sent.length, other.sent.length]).toEqual([0, 1, 0]);
    await printUsb(once.u, ZPL, true);
    expect([once.asked.length, other.sent.length]).toEqual([1, 1]);
    const two = usb([known.d, other.d], other.d);
    await printUsb(two.u, ZPL);
    expect([two.asked.length, other.sent.length]).toEqual([1, 2]);
  });

  it("prefers the printer interface over another with a bulk OUT endpoint, and takes any when none is a printer's", () => {
    const vendorFirst: Interfaces = [
      { interfaceNumber: 0, alternates: [{ interfaceClass: 255, endpoints: [{ endpointNumber: 3, direction: "out", type: "bulk" }] }] },
      { interfaceNumber: 1, alternates: [{ interfaceClass: 7, endpoints: [{ endpointNumber: 5, direction: "out", type: "interrupt" }] }, { interfaceClass: 7, endpoints: [{ endpointNumber: 6, direction: "out", type: "bulk" }] }] },
    ];
    const d = device(vendorFirst).d;
    d.configuration = { interfaces: vendorFirst };
    expect(printerEndpoint(d)).toEqual({ interfaceNumber: 1, endpointNumber: 6 });
    d.configuration = { interfaces: [vendorFirst[0]!] };
    expect(printerEndpoint(d)).toEqual({ interfaceNumber: 0, endpointNumber: 3 });
    d.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [{ endpointNumber: 1, direction: "in", type: "bulk" }] }] }] };
    expect(printerEndpoint(d)).toBeNull();
    expect(deviceName(device(PRINTER, { name: "" }).d)).toBe("USB 0a5f:0185");
  });

  it("says why nothing was printed: none chosen, held by another driver, no way in, bytes left", async () => {
    const reason = async (promise: Promise<unknown>) => {
      const error = await promise.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DirectPrintError);
      return [(error as DirectPrintError).message, (error as DirectPrintError).params];
    };
    expect(await reason(printUsb(usb([], "cancel").u, ZPL))).toEqual(["No printer was chosen.", {}]);
    const held = "{printer} could not be opened ({reason}). On Windows its driver usually holds it: print through the network with gs1ls, or give it the WinUSB driver.";
    const name = "Zebra Technologies ZTC ZD421-203dpi ZPL";
    const opened = device(PRINTER, { fail: "open" });
    expect(await reason(printUsb(usb([opened.d]).u, ZPL))).toEqual([held, { printer: name, reason: "Access denied." }]);
    const claimed = device(PRINTER, { fail: "claim" });
    expect(await reason(printUsb(usb([claimed.d]).u, ZPL))).toEqual([held, { printer: name, reason: "Unable to claim interface." }]);
    expect(claimed.log.at(-1)).toBe("close");
    const noWay = device([{ interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [] }] }]);
    expect(await reason(printUsb(usb([noWay.d]).u, ZPL))).toEqual(["{printer} has no way in for a print file (no bulk OUT endpoint).", { printer: name }]);
    const short = device(PRINTER, { written: 10 });
    expect(await reason(printUsb(usb([short.d]).u, ZPL))).toEqual(["{printer} took {written} of {bytes} bytes ({status}).", { printer: name, written: 10, bytes: ZPL.length, status: "ok" }]);
  });
});

describe("a network printer through gs1ls serve", () => {
  it("is sent the file in the body of POST /v1/print, the printer in the query", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ printer: "192.168.1.50:9100", bytes: ZPL.length }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await printNetwork(" http://127.0.0.1:8080/v1/ ", " 192.168.1.50 ", ZPL, fetcher)).toBe("192.168.1.50:9100");
    expect(calls[0]!.url).toBe("http://127.0.0.1:8080/v1/print?printer=192.168.1.50");
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.body).toBe(ZPL);
    expect(calls[0]!.init.headers).toEqual({ "Content-Type": "application/octet-stream" });
    expect(agentBase("http://localhost:9000")).toBe("http://localhost:9000");
  });

  it("says when gs1ls does not answer, what it refused, and what is missing", async () => {
    const down = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const refused = (async () => new Response(JSON.stringify({ error: "The printer at 192.168.1.50:9100 refused the connection: is raw printing on port 9100 enabled?" }), { status: 502 })) as unknown as typeof fetch;
    const failure = async (promise: Promise<unknown>) => {
      const error = (await promise.catch((e: unknown) => e)) as DirectPrintError;
      expect(error).toBeInstanceOf(DirectPrintError);
      return [error.message, error.params];
    };
    expect(await failure(printNetwork("http://127.0.0.1:8080", "192.168.1.50", ZPL, down))).toEqual(["gs1ls serve did not answer at {agent}: start it on this computer with gs1ls serve.", { agent: "http://127.0.0.1:8080" }]);
    expect(await failure(printNetwork("http://127.0.0.1:8080", "192.168.1.50", ZPL, refused))).toEqual(["gs1ls serve: {reason}", { reason: "The printer at 192.168.1.50:9100 refused the connection: is raw printing on port 9100 enabled?" }]);
    expect(await failure(printNetwork("http://127.0.0.1:8080", "  ", ZPL, refused))).toEqual(["Enter the printer's address, such as 192.168.1.50.", {}]);
    expect(await failure(printNetwork("127.0.0.1:8080", "192.168.1.50", ZPL, refused))).toEqual(["gs1ls serve's address is like http://127.0.0.1:8080.", {}]);
  });
});
