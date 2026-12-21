import { parseTableFile, sheetAddress, type SheetAddress, type Table } from "@gs1-label-studio/core";
import { en } from "./i18n.ts";

// An online spreadsheet as the bulk source (backlog 8.26): its rows fetched from its CSV's address, with no cookie and
// no cache, so that each run reads the sheet as it now is. What goes wrong is said in words the person can act on.

export class SheetError extends Error {
  constructor(message: string, readonly params: Record<string, string | number> = {}) {
    super(message);
  }
}

export interface WebSheet {
  address: SheetAddress;
  /** What the person gave, and the bytes read last, to tell whether the sheet changed. */
  given: string;
  bytes: string;
}

/** The rows at the address the person gave, and what was read. */
export async function readWebSheet(given: string): Promise<{ sheet: WebSheet; table: Table }> {
  const address = sheetAddress(given);
  let response: Response;
  try {
    response = await fetch(address.csv, { cache: "no-store", credentials: "omit", redirect: "follow" });
  } catch (error) {
    throw new SheetError(
      en("{address} could not be read ({reason}). A Google Sheets spreadsheet must be shared with anyone with the link or published to the web; another site must let other pages read it. Otherwise download it as CSV and choose the file."),
      { address: new URL(address.csv).host, reason: (error as Error).message },
    );
  }
  if (!response.ok) throw new SheetError(en("{address} answered {status}: is the address right, and the spreadsheet shared or published?"), { address: new URL(address.csv).host, status: response.status });
  if ((response.headers.get("content-type") ?? "").includes("text/html")) {
    throw new SheetError(en("{address} gave a web page, not the rows: share the spreadsheet with anyone with the link, or publish it to the web as CSV."), { address: new URL(address.csv).host });
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const table = await parseTableFile(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return { sheet: { address, given, bytes: binary }, table };
}

/** The rows' source as the page names it: "Google Sheets", or the CSV's file name (its host when it has none). */
export function sheetName(address: SheetAddress): string {
  if (address.google) return "Google Sheets";
  const url = new URL(address.csv);
  return decodeURIComponent(url.pathname.split("/").filter(Boolean).at(-1) ?? "") || url.host;
}
