import { toDelimited } from "@gs1-label-studio/core";
import { openDatabase } from "./keep.ts";

// A local print log (backlog 8.23, review item 9; mock-up A of two: the last prints at the foot of the printer's
// section, the whole log as CSV; B, a dialog with a search). What was printed — a printer's file downloaded or sent to
// a printer — when, how many labels and with what data, kept on this device in the application's IndexedDB database
// (version 4 adds the store prints). It says neither who printed nor carries a signature: it is no record under
// 21 CFR Part 11, and the screen says so. Where the browser keeps nothing the log lasts for the visit.

export type PrintHow = "downloaded" | "usb" | "bluetooth" | "serial" | "network";
export type PrintWhat = "label" | "test" | "template" | "copies" | "series" | "bulk" | "finished";

export interface PrintEntry {
  id: number;
  /** When, as an ISO date and time. */
  at: string;
  how: PrintHow;
  what: PrintWhat;
  /** How many labels the file prints. */
  labels: number;
  /** The first label's element string, and the last's when a series or a bulk run printed others. */
  data: string;
  last: string;
  /** The printer's language and resolution, e.g. "ZPL", 203. */
  language: string;
  dpi: number;
  /** The printer's profile, or the printer it was sent to (the USB printer's name, the network printer's address). */
  printer: string;
  /** The file's name when it was downloaded. */
  file: string;
  bytes: number;
}

export const PRINTS = "prints";
/** The most prints kept: past it, the oldest are dropped as a new one is kept. */
export const PRINT_LOG_LIMIT = 10_000;
/** Said to the page whenever the log changes, so that what shows it reads it again. */
export const PRINT_LOGGED = "gs1ls-print-logged";

const HOW: Record<PrintHow, string> = { downloaded: "downloaded", usb: "sent by USB", bluetooth: "sent by Bluetooth", serial: "sent to a serial port", network: "sent over the network" };
const WHAT: Record<PrintWhat, string> = {
  label: "label", test: "test label", template: "ZPL template", copies: "copies", series: "series", bulk: "bulk run",
  finished: "finished label",
};

/** The log as CSV, oldest first, in English as every file the studio makes. */
export function printLogCsv(entries: readonly PrintEntry[]): string {
  return toDelimited([
    ["When (UTC)", "How", "What", "Labels", "First label's data", "Last label's data", "Language", "Resolution (dpi)", "Printer", "File", "Bytes"],
    ...[...entries].sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id).map((e) => [
      e.at, HOW[e.how], WHAT[e.what], String(e.labels), e.data, e.last, e.language, String(e.dpi), e.printer, e.file, String(e.bytes),
    ]),
  ]);
}

/** The ids of the oldest entries past the limit once `adding` more are kept. */
export function overPrintLimit(entries: readonly PrintEntry[], adding = 1, limit = PRINT_LOG_LIMIT): number[] {
  const over = entries.length + adding - limit;
  return over > 0 ? [...entries].sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id).slice(0, over).map((e) => e.id) : [];
}

// For the visit, when the browser keeps nothing
let visit: PrintEntry[] = [];

async function withPrints<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(PRINTS, mode);
    const request = run(transaction.objectStore(PRINTS));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    return request ? request.result : undefined;
  } finally {
    db.close();
  }
}

/** Every print kept, newest first; and whether the browser keeps them. */
export async function loadPrints(): Promise<{ entries: PrintEntry[]; kept: boolean }> {
  try {
    const entries = (await withPrints("readonly", (s) => s.getAll() as IDBRequest<PrintEntry[]>)) ?? [];
    return { entries: entries.sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id), kept: true };
  } catch {
    return { entries: [...visit].reverse(), kept: false };
  }
}

/** Keeps a print, the oldest dropped past the limit, and says so to the page. */
export async function logPrint(entry: Omit<PrintEntry, "id" | "at">, at: Date = new Date()): Promise<void> {
  const value = { ...entry, at: at.toISOString() };
  try {
    const { entries, kept } = await loadPrints();
    if (!kept) throw new Error("not kept");
    const old = overPrintLimit(entries);
    await withPrints("readwrite", (s) => {
      for (const id of old) s.delete(id);
      s.add(value);
    });
  } catch {
    visit = [...visit, { ...value, id: visit.length + 1 }].slice(-PRINT_LOG_LIMIT);
  }
  window.dispatchEvent(new Event(PRINT_LOGGED));
}

/** Deletes the whole log. */
export async function clearPrints(): Promise<void> {
  visit = [];
  try {
    await withPrints("readwrite", (s) => s.clear());
  } catch {
    // Nothing was kept
  }
  window.dispatchEvent(new Event(PRINT_LOGGED));
}
