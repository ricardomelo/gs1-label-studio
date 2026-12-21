import { describe, expect, it } from "vitest";
import { agentBase, BAUD_RATES, BLE_CHUNK, deviceName, DirectPrintError, printBluetooth, printerEndpoint, printNetwork, printSerial, printUsb, SERIAL_PORT_PROFILE, ZEBRA_PARSER_SERVICE, ZEBRA_VENDOR, ZEBRA_WRITE_CHARACTERISTIC, type BleDevice, type Bluetooth, type Serial, type SerialPortLike, type Usb, type UsbDevice } from "../src/directPrint.ts";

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

// Portable printers (backlog 8.29): the file to a serial port through Web Serial — the port allowed before or the one
// picked, Bluetooth's Serial Port Profile offered, at the speed chosen, every byte written and the port closed — and
// to a Zebra printer by Bluetooth Low Energy, in writes of BLE_CHUNK bytes in order to its parser service, the link
// closed after. Both APIs stood in for.
describe("by a serial port and by Bluetooth (8.29)", () => {
  function port(info: ReturnType<SerialPortLike["getInfo"]>, fail?: "open") {
    const log: string[] = [];
    const written: number[] = [];
    const p: SerialPortLike = {
      getInfo: () => info,
      async open({ baudRate }) {
        log.push(`open ${baudRate}`);
        if (fail === "open") throw new Error("Failed to open serial port.");
      },
      async close() {
        log.push("close");
      },
      writable: new WritableStream<Uint8Array>({ write: (chunk) => void written.push(...chunk) }),
    };
    return { p, log, written };
  }

  it("writes every byte to the port allowed before, at the speed chosen, and closes it", async () => {
    const { p, log, written } = port({ usbVendorId: 0x0a5f, usbProductId: 0x0080 });
    const asked: unknown[] = [];
    const serial: Serial = { getPorts: async () => [p], requestPort: async (o) => (asked.push(o), p) };
    const bytes = new TextEncoder().encode("^XA^FO10,10^BXN,5,200^FD_101234^FS^XZ");
    expect(await printSerial(serial, bytes, 19200)).toBe("USB serial 0a5f:0080");
    expect(written).toEqual([...bytes]);
    expect(log).toEqual(["open 19200", "close"]);
    expect(asked).toEqual([]);
  });

  it("asks for a port, Bluetooth's Serial Port Profile among them, when none or another is wanted", async () => {
    const { p } = port({ bluetoothServiceClassId: SERIAL_PORT_PROFILE });
    const asked: unknown[] = [];
    const serial: Serial = { getPorts: async () => [p], requestPort: async (o) => (asked.push(o), p) };
    expect(await printSerial(serial, new Uint8Array([1, 2]), 9600, true)).toBe("Bluetooth printer (serial port)");
    expect(asked).toEqual([{ allowedBluetoothServiceClassIds: ["00001101-0000-1000-8000-00805f9b34fb"] }]);
    expect(BAUD_RATES[0]).toBe(9600);
  });

  it("says when no port was chosen or the port cannot be opened", async () => {
    const none: Serial = { getPorts: async () => [], requestPort: async () => { throw Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" }); } };
    await expect(printSerial(none, new Uint8Array([1]), 9600)).rejects.toThrow("No printer was chosen.");
    const { p, log } = port({}, "open");
    const busy: Serial = { getPorts: async () => [p], requestPort: async () => p };
    const error = await printSerial(busy, new Uint8Array([1]), 9600).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DirectPrintError);
    expect((error as DirectPrintError).params).toEqual({ printer: "Serial port", reason: "Failed to open serial port." });
    expect(log).toEqual(["open 9600"]);
  });

  function zebra(fail?: "connect") {
    const log: string[] = [];
    const writes: number[][] = [];
    const device: BleDevice = {
      name: "XXZQN221",
      gatt: {
        connected: false,
        async connect() {
          log.push("connect");
          if (fail === "connect") throw new Error("GATT Server is disconnected.");
          return {
            async getPrimaryService(uuid: string) {
              log.push(`service ${uuid}`);
              return {
                async getCharacteristic(c: string) {
                  log.push(`characteristic ${c}`);
                  return { async writeValueWithResponse(value: BufferSource) { writes.push([...new Uint8Array(value as ArrayBuffer)]); } };
                },
              };
            },
          };
        },
        disconnect: () => void log.push("disconnect"),
      },
    };
    return { device, log, writes };
  }

  it("writes the file to Zebra's parser service in chunks, in order, and disconnects", async () => {
    const { device, log, writes } = zebra();
    const asked: unknown[] = [];
    const bluetooth: Bluetooth = { requestDevice: async (o) => (asked.push(o), device) };
    const bytes = Uint8Array.from({ length: 2 * BLE_CHUNK + 7 }, (_, i) => i % 251);
    expect(await printBluetooth(bluetooth, bytes)).toBe("XXZQN221");
    expect(asked).toEqual([{ filters: [{ services: ["38eb4a80-c570-11e3-9507-0002a5d5c51b"] }] }]);
    expect(writes.map((w) => w.length)).toEqual([BLE_CHUNK, BLE_CHUNK, 7]);
    expect(writes.flat()).toEqual([...bytes]);
    expect(log).toEqual(["connect", `service ${ZEBRA_PARSER_SERVICE}`, `characteristic ${ZEBRA_WRITE_CHARACTERISTIC}`, "disconnect"]);
  });

  it("says when no printer was chosen or it cannot be reached", async () => {
    const none: Bluetooth = { requestDevice: async () => { throw Object.assign(new Error("User cancelled the requestDevice() chooser."), { name: "NotFoundError" }); } };
    await expect(printBluetooth(none, new Uint8Array([1]))).rejects.toThrow("No printer was chosen.");
    const { device, log } = zebra("connect");
    const error = await printBluetooth({ requestDevice: async () => device }, new Uint8Array([1])).catch((e: unknown) => e);
    expect((error as DirectPrintError).params).toEqual({ printer: "XXZQN221", reason: "GATT Server is disconnected." });
    expect(log).toEqual(["connect", "disconnect"]);
  });
});
