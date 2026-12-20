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
