import { InputError } from "./syntax.ts";

// An online spreadsheet as the bulk source (backlog 8.26, review item 14; mock-up A of two: "…or a spreadsheet on the
// web" in step 1; B, a link beside Choose a file): the address of a CSV, or of a Google Sheets spreadsheet turned into
// the address of its CSV. The rows are fetched from there, so they leave the computer's hands; the page says so and
// reads them again before each run. A database's rows reach the studio as a CSV its own tools export, or through gs1ls.

/** Where a sheet's rows are read: its CSV's address, and what the person gave. */
export interface SheetAddress {
  /** The address the rows are fetched from. */
  csv: string;
  /** A Google Sheets spreadsheet, with its tab when the address names one. */
  google?: { id: string; gid?: string; published: boolean };
}

/**
 * The CSV's address for what the person pasted: a Google Sheets spreadsheet's address (edit, view, share or "publish
 * to the web") becomes its CSV's, its tab kept; any other https address is taken as it is. An `InputError` for what is
 * not an https address.
 */
export function sheetAddress(text: string): SheetAddress {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new InputError("Give the spreadsheet's address, starting with https://.");
  }
  if (url.protocol !== "https:") throw new InputError("Only an https:// address can be read from this page.");
  if (url.hostname === "docs.google.com" && url.pathname.startsWith("/spreadsheets/")) {
    const gid = url.searchParams.get("gid") ?? /(?:^|[#&])gid=(\d+)/.exec(url.hash.slice(1))?.[1] ?? undefined;
    // Published to the web: /spreadsheets/d/e/<id>/pubhtml or /pub
    const published = /^\/spreadsheets\/d\/e\/([\w-]+)\/pub(?:html)?$/.exec(url.pathname);
    if (published) {
      const csv = new URL(`https://docs.google.com/spreadsheets/d/e/${published[1]}/pub`);
      csv.searchParams.set("output", "csv");
      if (gid) {
        csv.searchParams.set("gid", gid);
        csv.searchParams.set("single", "true");
      }
      return { csv: csv.toString(), google: { id: published[1]!, ...(gid ? { gid } : {}), published: true } };
    }
    const shared = /^\/spreadsheets\/d\/([\w-]+)/.exec(url.pathname);
    if (shared && shared[1] !== "e") {
      const csv = new URL(`https://docs.google.com/spreadsheets/d/${shared[1]}/export`);
      csv.searchParams.set("format", "csv");
      if (gid) csv.searchParams.set("gid", gid);
      return { csv: csv.toString(), google: { id: shared[1]!, ...(gid ? { gid } : {}), published: false } };
    }
    throw new InputError("This Google Sheets address names no spreadsheet: copy it from the browser's address bar or from Share.");
  }
  return { csv: url.toString() };
}
