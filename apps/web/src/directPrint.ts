// Direct printing from the page (backlog 3.8 b, ADR 0011): the print file the Download button gives, sent as it is to a
// printer on USB through WebUSB (Chromium browsers) or to a printer on the network through gs1ls serve on this computer
// (POST /v1/print, which writes it to the printer's raw port). Nothing is translated, so the file's proofs hold.

import { en } from "./i18n.ts";

/** The few WebUSB types used here (the browser's own; no package needed for them). */
interface UsbEndpoint {
  endpointNumber: number;
  direction: "in" | "out";
  type: "bulk" | "interrupt" | "isochronous";
}
interface UsbAlternate {
  interfaceClass: number;
  endpoints: UsbEndpoint[];
}
interface UsbInterface {
  interfaceNumber: number;
  alternates: UsbAlternate[];
}
export interface UsbDevice {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  serialNumber?: string;
  configuration: { interfaces: UsbInterface[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(number: number): Promise<void>;
  releaseInterface(number: number): Promise<void>;
  transferOut(endpoint: number, data: BufferSource): Promise<{ status: string; bytesWritten: number }>;
}
export interface Usb {
  getDevices(): Promise<UsbDevice[]>;
  requestDevice(options: { filters: { classCode?: number; vendorId?: number }[] }): Promise<UsbDevice>;
}

/** USB's printer class. */
export const PRINTER_CLASS = 7;
/** Zebra's vendor id: some of its printers name their interface by vendor rather than as a printer. */
export const ZEBRA_VENDOR = 0x0a5f;

/** A refusal said to the person, its English text given to t() by the caller with its values. */
export class DirectPrintError extends Error {
  constructor(message: string, readonly params: Record<string, string | number> = {}) {
    super(message);
  }
}

/** The browser's WebUSB, if it has one (Chromium on a computer or Android, in a secure page). */
export function webUsb(): Usb | null {
  const usb = (navigator as Navigator & { usb?: Usb }).usb;
  return usb && typeof usb.requestDevice === "function" ? usb : null;
}

/** A device's name as the person knows it. */
export const deviceName = (device: UsbDevice) =>
  [device.manufacturerName, device.productName].filter(Boolean).join(" ").trim() || `USB ${device.vendorId.toString(16).padStart(4, "0")}:${device.productId.toString(16).padStart(4, "0")}`;

/** The interface to send to: the printer's (class 7) with a bulk OUT endpoint, else any with one. */
export function printerEndpoint(device: UsbDevice): { interfaceNumber: number; endpointNumber: number } | null {
  const interfaces = device.configuration?.interfaces ?? [];
  for (const wanted of [(a: UsbAlternate) => a.interfaceClass === PRINTER_CLASS, () => true]) {
    for (const i of interfaces) {
      for (const alternate of i.alternates) {
        const out = alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
        if (out && wanted(alternate)) return { interfaceNumber: i.interfaceNumber, endpointNumber: out.endpointNumber };
      }
    }
  }
  return null;
}

/**
 * The file to the USB printer: the one this page was allowed before (the browser remembers it), else the one the person
 * picks in the browser's dialog. Resolves with the printer's name once it has taken the file.
 */
export async function printUsb(usb: Usb, bytes: Uint8Array, choose = false): Promise<string> {
  const known = choose ? [] : await usb.getDevices();
  let device: UsbDevice;
  if (known.length === 1) device = known[0]!;
  else {
    try {
      device = await usb.requestDevice({ filters: [{ classCode: PRINTER_CLASS }, { vendorId: ZEBRA_VENDOR }] });
    } catch (error) {
      if ((error as { name?: string }).name === "NotFoundError") throw new DirectPrintError(en("No printer was chosen."));
      throw error;
    }
  }
  const name = deviceName(device);
  try {
    await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
  } catch (error) {
    throw new DirectPrintError(en("{printer} could not be opened ({reason}). On Windows its driver usually holds it: print through the network with gs1ls, or give it the WinUSB driver."), { printer: name, reason: (error as Error).message });
  }
  try {
    const endpoint = printerEndpoint(device);
    if (!endpoint) throw new DirectPrintError(en("{printer} has no way in for a print file (no bulk OUT endpoint)."), { printer: name });
    try {
      await device.claimInterface(endpoint.interfaceNumber);
    } catch (error) {
      throw new DirectPrintError(en("{printer} could not be opened ({reason}). On Windows its driver usually holds it: print through the network with gs1ls, or give it the WinUSB driver."), { printer: name, reason: (error as Error).message });
    }
    const result = await device.transferOut(endpoint.endpointNumber, bytes as Uint8Array<ArrayBuffer>);
    await device.releaseInterface(endpoint.interfaceNumber).catch(() => undefined);
    if (result.status !== "ok" || result.bytesWritten !== bytes.length) {
      throw new DirectPrintError(en("{printer} took {written} of {bytes} bytes ({status})."), { printer: name, written: result.bytesWritten, bytes: bytes.length, status: result.status });
    }
    return name;
  } finally {
    await device.close().catch(() => undefined);
  }
}

/** gs1ls serve's address as given (http://127.0.0.1:8080 unless the person says otherwise), without a trailing / or /v1. */
export function agentBase(text: string): string {
  const value = text.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
  if (!/^https?:\/\/[^/\s]+$/i.test(value)) throw new DirectPrintError(en("gs1ls serve's address is like http://127.0.0.1:8080."));
  return value;
}

/** The file to a network printer through gs1ls serve; resolves with the printer's address once the printer has it. */
export async function printNetwork(agent: string, printer: string, bytes: Uint8Array, fetcher: typeof fetch = fetch): Promise<string> {
  if (!printer.trim()) throw new DirectPrintError(en("Enter the printer's address, such as 192.168.1.50."));
  const base = agentBase(agent);
  let response: Response;
  try {
    response = await fetcher(`${base}/v1/print?printer=${encodeURIComponent(printer.trim())}`, {
      method: "POST",
      body: bytes as Uint8Array<ArrayBuffer>,
      headers: { "Content-Type": "application/octet-stream" },
    });
  } catch {
    throw new DirectPrintError(en("gs1ls serve did not answer at {agent}: start it on this computer with gs1ls serve."), { agent: base });
  }
  const answer = (await response.json().catch(() => ({}))) as { printer?: string; error?: string };
  // gs1ls speaks English (ADR 0009): its reason is given as it is
  if (!response.ok) throw new DirectPrintError(en("gs1ls serve: {reason}"), { reason: answer.error ?? `HTTP ${response.status}` });
  return answer.printer ?? printer.trim();
}

// Portable printers (backlog 8.29, mock-up A of two: Bluetooth and Serial port beside USB and Network; B, one Portable
// way with a choice inside it): the same file, by Web Serial to a serial port — a USB serial adapter, or a Bluetooth
// printer paired with the computer, whose Serial Port Profile (RFCOMM) Chrome offers among the ports — or by Web
// Bluetooth to a Zebra printer's Bluetooth Low Energy parser service (Zebra's Link-OS BLE). Chromium browsers only;
// the tests stand both APIs in, and the physical printers are the owner's to test.

/** The few Web Serial types used here. */
export interface SerialPortLike {
  getInfo(): { usbVendorId?: number; usbProductId?: number; bluetoothServiceClassId?: string | number };
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly writable: WritableStream<Uint8Array> | null;
}
export interface Serial {
  getPorts(): Promise<SerialPortLike[]>;
  requestPort(options?: { allowedBluetoothServiceClassIds?: string[] }): Promise<SerialPortLike>;
}

/** Bluetooth's Serial Port Profile, which a Bluetooth printer paired with the computer offers as a serial port. */
export const SERIAL_PORT_PROFILE = "00001101-0000-1000-8000-00805f9b34fb";
/** The serial speeds a printer's port is set to; 9600 is most printers' default. */
export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200] as const;

/** The browser's Web Serial, if it has one (Chromium on a computer, in a secure page). */
export function webSerial(): Serial | null {
  const serial = (navigator as Navigator & { serial?: Serial }).serial;
  return serial && typeof serial.requestPort === "function" ? serial : null;
}

/** A serial port's name as the person knows it: by Bluetooth, or its USB adapter's ids. */
export function portName(port: SerialPortLike): string {
  const info = port.getInfo();
  if (info.bluetoothServiceClassId !== undefined) return en("Bluetooth printer (serial port)");
  if (info.usbVendorId !== undefined) {
    return `USB serial ${info.usbVendorId.toString(16).padStart(4, "0")}:${(info.usbProductId ?? 0).toString(16).padStart(4, "0")}`;
  }
  return en("Serial port");
}

/**
 * The file to a printer on a serial port, at `baudRate`: the port this page was allowed before (the browser remembers
 * it), else the one the person picks, Bluetooth printers paired with the computer among them. Resolves with its name.
 */
export async function printSerial(serial: Serial, bytes: Uint8Array, baudRate: number, choose = false): Promise<string> {
  const known = choose ? [] : await serial.getPorts();
  let port: SerialPortLike;
  if (known.length === 1) port = known[0]!;
  else {
    try {
      port = await serial.requestPort({ allowedBluetoothServiceClassIds: [SERIAL_PORT_PROFILE] });
    } catch (error) {
      if ((error as { name?: string }).name === "NotFoundError") throw new DirectPrintError(en("No printer was chosen."));
      throw error;
    }
  }
  const name = portName(port);
  try {
    await port.open({ baudRate });
  } catch (error) {
    throw new DirectPrintError(en("{printer} could not be opened ({reason}): another program may hold it, or a Bluetooth printer is off or out of reach."), { printer: name, reason: (error as Error).message });
  }
  try {
    if (!port.writable) throw new DirectPrintError(en("{printer} takes nothing (the port is not writable)."), { printer: name });
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
      await writer.close();
    } finally {
      writer.releaseLock();
    }
    return name;
  } finally {
    await port.close().catch(() => undefined);
  }
}

/** The few Web Bluetooth types used here. */
export interface BleCharacteristic {
  writeValueWithResponse(value: BufferSource): Promise<void>;
}
export interface BleDevice {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{ getPrimaryService(uuid: string): Promise<{ getCharacteristic(uuid: string): Promise<BleCharacteristic> }> }>;
    disconnect(): void;
  };
}
export interface Bluetooth {
  requestDevice(options: { filters: { services: string[] }[]; optionalServices?: string[] }): Promise<BleDevice>;
}

/**
 * Zebra's Bluetooth Low Energy parser service and the characteristic a print file is written to (Zebra's Link-OS
 * Bluetooth LE documentation: "Parser Service", "Write To Printer").
 */
export const ZEBRA_PARSER_SERVICE = "38eb4a80-c570-11e3-9507-0002a5d5c51b";
export const ZEBRA_WRITE_CHARACTERISTIC = "38eb4a82-c570-11e3-9507-0002a5d5c51b";
/** The bytes a write carries: the least a Bluetooth LE link takes in one (a 185-byte MTU less its header), in order. */
export const BLE_CHUNK = 182;

/** The browser's Web Bluetooth, if it has one (Chromium on a computer or Android, in a secure page). */
export function webBluetooth(): Bluetooth | null {
  const bluetooth = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
  return bluetooth && typeof bluetooth.requestDevice === "function" ? bluetooth : null;
}

/** The file to a Zebra printer by Bluetooth Low Energy, in writes of `BLE_CHUNK` bytes, in order; its name once sent. */
export async function printBluetooth(bluetooth: Bluetooth, bytes: Uint8Array): Promise<string> {
  let device: BleDevice;
  try {
    device = await bluetooth.requestDevice({ filters: [{ services: [ZEBRA_PARSER_SERVICE] }] });
  } catch (error) {
    if ((error as { name?: string }).name === "NotFoundError") throw new DirectPrintError(en("No printer was chosen."));
    throw error;
  }
  const name = device.name || en("Bluetooth printer");
  if (!device.gatt) throw new DirectPrintError(en("{printer} cannot be reached by Bluetooth Low Energy."), { printer: name });
  let characteristic: BleCharacteristic;
  try {
    const server = await device.gatt.connect();
    characteristic = await (await server.getPrimaryService(ZEBRA_PARSER_SERVICE)).getCharacteristic(ZEBRA_WRITE_CHARACTERISTIC);
  } catch (error) {
    device.gatt.disconnect();
    throw new DirectPrintError(en("{printer} could not be reached ({reason}): is it on, near, and its Bluetooth Low Energy on?"), { printer: name, reason: (error as Error).message });
  }
  try {
    for (let at = 0; at < bytes.length; at += BLE_CHUNK) {
      await characteristic.writeValueWithResponse(bytes.slice(at, at + BLE_CHUNK) as Uint8Array<ArrayBuffer>);
    }
    return name;
  } finally {
    device.gatt.disconnect();
  }
}
