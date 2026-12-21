// gs1ls (backlog 5.1, ADR 0009): GS1 Label Studio's checks, labels and print files from the command line. Arguments,
// files and the exit status are handled here; what is made is commands.ts's, over the core.

import { readFileSync, writeFileSync } from "node:fs";
import { compareTestSheet, comparisonCounts, comparisonCsv, sheetAddress, type SheetResult } from "@gs1-label-studio/core";
import { parseArgs } from "node:util";
import { GcpError, HriFont, InputError, parseGcpTable, syntaxEngine, testSheet, testSheetCsv, testSheetPdf, type BatchFile, type RfidWriteFrom, type SymbologyId, type Translator } from "@gs1-label-studio/core";
import {
  bulkFile, checkData, checkStatus, checkText, checkZpl, checkZplStatus, checkZplText, epcData, epcText, epcZpl, FORMATS, makeLabel, UsageError, type BulkRequest, type EpcRequest, type Format,
} from "./commands.ts";
import { ENGLISH, language, LANGUAGES } from "./lang.ts";
import { printerAddress, sendToPrinter } from "./print.ts";
import { serve } from "./serve.ts";

export const HELP = `gs1ls — GS1 Label Studio from the command line (everything stays on this machine)

Usage:
  gs1ls check <data> [--json]
      Checks an element string, a GS1 Digital Link URI or a scanner's text as the Check Studio does.
      Exit status 0 when it follows the GS1 rules checked, 1 when it does not, 2 for a usage error.
  gs1ls check --zpl <file|-> [--json]
      Reads each barcode of a ZPL file from its commands, as the printer prints it, and checks it.
      Exit status 0 when every barcode read follows the rules, 1 when one does not or none is found.
  gs1ls label <data> [--format svg] [--symbol <id>] [--environment <name>] [--size 100]
                     [--hri full|key|none] [--dpi 203] [--stem <domain>] [-o <file>|-]
      Draws the label as the studio does: the symbol step 2 recommends in the key's first scanning
      environment, unless --symbol or --environment say otherwise. Formats: ${FORMATS.join(", ")}.
      Written to the file named (- for standard output), else to a name made from the symbol and the key.
  gs1ls epc <data> [--prefix-length 7 | --gcp <GCP length table.xml>] [--scheme classic|plus|plusplus|sgtin-198…]
                   [--filter 0-7] [--date <AI>] [--with-data] [--umi] [--hazmat] [--stem <domain>] [--json]
                   [--zpl [--dpi 203] [--write-from pc|epc] [-o <file>|-]]
      The EPC an RFID tag carries, as the RFID Studio writes it: the EPC from bit 20h, the StoredPC and EPC
      from bit 10h, the StoredCRC, the EPC URIs. With --zpl, a label for an RFID printer that writes the tag.
  gs1ls bulk <file.csv|file.xlsx|https://…|-> [--files svg,png,pdf,eps] [--pdf] [--print zpl --dpi 203]
                   [--pattern "{symbol}_{key}_{row}"] [--symbol <id>] [--environment <name>] [--size 100]
                   [--hri full|key|none] [--stem <domain>] [--rfid [EPC options]] [-o labels.zip]
      Every row's label, as the editor's bulk generation makes them, in one zip with generated.csv. The rows
      come from a file, standard input (-, e.g. a database's CSV export piped in), or an address: a CSV's or a
      Google Sheets spreadsheet's shared with anyone with the link or published to the web, read at each run.
      The columns are found from their headers, such as GTIN or (01). With --rfid, each row's tag is
      written by the ZPL file and listed in tags.csv for an encoder.
  gs1ls test-sheet [--format pdf|csv] [-o <file>|-]
      A test sheet for a barcode verifier (an A4 PDF of 16 symbols at known X-dimensions, the values the
      verifier should report and a table for the results), or those values as CSV to fill in.
  gs1ls test-sheet --compare <results.csv> [--format csv] [-o <file>|-]
      That CSV with its measured columns filled in, compared with the expected values: each symbol's
      grade, X-dimension, identifier and data. Exit status 1 when one is not as expected.
  gs1ls print <file|-> --printer <host[:port]> [--timeout 10]
      Sends a print file (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL) as it is to a network printer, port 9100
      unless named (raw printing). The file is not changed: print what gs1ls label or the studio made.
  gs1ls serve [--port 8080] [--host 127.0.0.1] [--origin <url>]...
      The same as a local HTTP API: POST /v1/check, /v1/label, /v1/epc, /v1/bulk and /v1/print; the
      OpenAPI document at /v1/openapi.json. No authentication: keep it on this machine or behind your own
      gateway. Browsers may call it from the studio's site, localhost and each --origin named; only
      those may print through it.
  gs1ls --help | --version

  --lang pt-BR|es|fr|de|it  says what the data's check, refusals and tags mean in that language (findings,
      how to fix them, the core's messages); the help, usage errors and the files made stay in English.

Examples:
  gs1ls check "(01)09506000134376(10)B42(17)271231"
  gs1ls check --zpl label.zpl
  gs1ls label "(01)09506000134376(10)B42(17)271231" --format pdf
  gs1ls label "https://id.gs1.org/01/09506000134376/10/B42" --format zpl --dpi 300 -o label.zpl
  gs1ls epc "(01)09506000134352(21)12345" --prefix-length 7
  gs1ls bulk products.xlsx --files pdf --print zpl -o labels.zip
  gs1ls test-sheet -o sheet.pdf
  gs1ls label "(00)095060001343520000" --format zpl -o - | gs1ls print - --printer 192.168.1.50
`;

const OPTIONS = {
  json: { type: "boolean" },
  format: { type: "string", default: "svg" },
  symbol: { type: "string" },
  environment: { type: "string" },
  size: { type: "string" },
  hri: { type: "string" },
  dpi: { type: "string" },
  stem: { type: "string" },
  output: { type: "string", short: "o" },
  "prefix-length": { type: "string" },
  gcp: { type: "string" },
  scheme: { type: "string" },
  filter: { type: "string" },
  date: { type: "string" },
  "with-data": { type: "boolean" },
  umi: { type: "boolean" },
  hazmat: { type: "boolean" },
  zpl: { type: "boolean" },
  "write-from": { type: "string" },
  files: { type: "string" },
  pdf: { type: "boolean" },
  print: { type: "string" },
  pattern: { type: "string" },
  rfid: { type: "boolean" },
  port: { type: "string" },
  host: { type: "string" },
  printer: { type: "string" },
  timeout: { type: "string" },
  origin: { type: "string", multiple: true },
  compare: { type: "string" },
  lang: { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean" },
} as const;

/** What a run printed and its exit status, for the tests; `files` are those written, by name. */
export interface Run {
  status: number;
  stdout: string | Uint8Array;
  stderr: string;
}

/** The HRI font beside the bundle (dist/), or the core's own when run from the sources. */
function loadFont(): HriFont {
  for (const url of [new URL("./LiberationSans-Regular.ttf", import.meta.url), new URL("../../core/assets/fonts/LiberationSans-Regular.ttf", import.meta.url)]) {
    try {
      const bytes = readFileSync(url);
      return HriFont.fromBytes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    } catch {
      // the next place
    }
  }
  throw new Error("The HRI font (LiberationSans-Regular.ttf) is not beside gs1ls.");
}

const number = (text: string | undefined, name: string): number | undefined => {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new UsageError(`--${name} takes a number.`);
  return value;
};

/** One run of gs1ls with its arguments; files named with -o are written, everything else is returned. */
export async function run(argv: readonly string[], write: (name: string, bytes: Uint8Array) => void = writeFileSync): Promise<Run> {
  let lang = ENGLISH;
  try {
    const { values, positionals } = parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true });
    const [command, ...rest] = positionals;
    if (values.version) return { status: 0, stdout: `gs1ls ${__VERSION__}\n`, stderr: "" };
    if (values.lang !== undefined) {
      if (!/^(en|pt|es|fr|de|it)([-_]|$)/i.test(values.lang)) throw new UsageError(`--lang is one of: ${LANGUAGES.join(", ")}.`);
      lang = language(values.lang);
    }
    if (values.help || !command) return { status: values.help ? 0 : 2, stdout: values.help ? HELP : "", stderr: values.help ? "" : HELP };
    if (command === "bulk") return await bulk(rest, values, write, lang);
    if (command === "serve") {
      const host = values.host ?? "127.0.0.1";
      const server = await serve(await syntaxEngine(), loadFont(), {
        host, port: number(values.port, "port") ?? 8080, ...(values.lang ? { lang: values.lang } : {}), ...(values.origin ? { origins: values.origin } : {}),
      });
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : values.port;
      return { status: 0, stdout: "", stderr: `gs1ls serving on http://${host.includes(":") ? `[${host}]` : host}:${port}/v1/ (the document: /v1/openapi.json); Ctrl+C stops it\n` };
    }
    if (command === "print") {
      const [path, ...more] = rest;
      if (!path || more.length) throw new UsageError("gs1ls print needs one print file (- for standard input) and --printer.");
      if (!values.printer) throw new UsageError("gs1ls print needs --printer: the printer's host name or IP address, with :port when it is not 9100.");
      const address = printerAddress(values.printer);
      const timeout = number(values.timeout, "timeout") ?? 10;
      if (timeout <= 0) throw new UsageError("--timeout is a number of seconds above 0.");
      const bytes = new Uint8Array(readFileSync(path === "-" ? 0 : path));
      await sendToPrinter(address, bytes, timeout * 1000);
      return { status: 0, stdout: "", stderr: `${bytes.length} bytes sent to ${values.printer.trim()}\n` };
    }
    if (command === "test-sheet") {
      const named = argv.some((a) => a === "--format" || a.startsWith("--format="));
      if (values.compare !== undefined) {
        const results = compareTestSheet(testSheet(await syntaxEngine(), loadFont()), readFileSync(values.compare, "utf8"));
        const status = results.some((r) => r.outcome === "fail") ? 1 : 0;
        if (named && values.format !== "csv" && values.format !== "text") throw new UsageError("gs1ls test-sheet --compare writes text or csv.");
        if (!named || values.format === "text") return { status, stdout: comparisonText(results, lang), stderr: "" };
        const csv = comparisonCsv(results);
        if (values.output === "-" || values.output === undefined) return { status, stdout: csv, stderr: "" };
        write(values.output, new TextEncoder().encode(csv));
        return { status, stdout: "", stderr: `${values.output}\n` };
      }
      const format = named ? values.format : "pdf";
      if (format !== "pdf" && format !== "csv") throw new UsageError("gs1ls test-sheet writes pdf or csv.");
      const font = loadFont();
      const items = testSheet(await syntaxEngine(), font);
      const bytes = format === "pdf" ? await testSheetPdf(items, font, __VERSION__) : new TextEncoder().encode(testSheetCsv(items));
      if (values.output === "-") return { status: 0, stdout: bytes, stderr: "" };
      const name = values.output ?? `verifier-test-sheet.${format}`;
      write(name, bytes);
      return { status: 0, stdout: "", stderr: `${name}\n` };
    }
    if (command === "check" && values.zpl) {
      const [path, ...more] = rest;
      if (!path || more.length) throw new UsageError("gs1ls check --zpl needs one ZPL file (- for standard input).");
      const out = checkZpl(await syntaxEngine(), readFileSync(path === "-" ? 0 : path, "latin1"), lang);
      return { status: checkZplStatus(out), stdout: values.json ? JSON.stringify(out, null, 2) + "\n" : checkZplText(out, lang), stderr: "" };
    }
    const data = rest.join(" ");
    if (!data.trim()) throw new UsageError(`gs1ls ${command} needs the data: an element string, a GS1 Digital Link URI or a scanner's text.`);
    const engine = await syntaxEngine();
    if (command === "check") {
      const out = checkData(engine, data, lang);
      return { status: checkStatus(out), stdout: values.json ? JSON.stringify(out, null, 2) + "\n" : checkText(out, lang), stderr: "" };
    }
    if (command === "label") {
      const file = await makeLabel(engine, loadFont(), {
        data, format: values.format as Format,
        ...(values.symbol ? { symbology: values.symbol as SymbologyId } : {}),
        ...(values.environment ? { environment: values.environment } : {}),
        ...(values.hri ? { hri: values.hri as "full" | "key" | "none" } : {}),
        ...(values.stem ? { stem: values.stem } : {}),
        ...(values.size !== undefined ? { size: number(values.size, "size")! } : {}),
        ...(values.dpi !== undefined ? { dpi: number(values.dpi, "dpi")! } : {}),
      });
      if (values.output === "-") return { status: 0, stdout: file.bytes, stderr: "" };
      const name = values.output ?? file.name;
      write(name, file.bytes);
      return { status: 0, stdout: "", stderr: `${name}\n` };
    }
    if (command === "epc") {
      const out = await epcData(engine, data, epcRequest(values), lang);
      if (!values.zpl) return { status: 0, stdout: values.json ? JSON.stringify({ ...out, tag: undefined }, null, 2) + "\n" : epcText(out, lang), stderr: "" };
      const bytes = epcZpl(out, { ...(values.dpi !== undefined ? { dpi: number(values.dpi, "dpi")! } : {}), from: writeFrom(values["write-from"]) });
      if (values.output === "-") return { status: 0, stdout: bytes, stderr: "" };
      const name = values.output ?? `epc_${out.epc}.zpl`;
      write(name, bytes);
      return { status: 0, stdout: "", stderr: `${name}\n` };
    }
    throw new UsageError(`Unknown command: ${command}. Use check, label, epc, bulk, test-sheet, print or serve (gs1ls --help).`);
  } catch (error) {
    if (error instanceof InputError) return { status: 1, stdout: "", stderr: `${lang.tm(error.message)}\n` };
    const message = error instanceof Error ? error.message : String(error);
    // parseArgs's own refusals (an unknown option, a missing value) are usage errors too
    if (error instanceof UsageError || error instanceof GcpError || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
      return { status: 2, stdout: "", stderr: `${message}\n` };
    }
    return { status: 1, stdout: "", stderr: `${message}\n` };
  }
}

type Values = ReturnType<typeof parseArgs<{ args: string[]; options: typeof OPTIONS; allowPositionals: true }>>["values"];

const writeFrom = (value: string | undefined): RfidWriteFrom => {
  if (value === undefined || value === "pc") return "pc";
  if (value === "epc") return "auto";
  throw new UsageError("--write-from is pc (the printer writes the StoredPC and EPC from bit 10h) or epc (from bit 20h).");
};

/** The EPC options shared by gs1ls epc and gs1ls bulk --rfid; GS1's GCP length table read from its file. */
function epcRequest(values: Values): EpcRequest {
  return {
    ...(values.scheme ? { scheme: values.scheme } : {}),
    ...(values["prefix-length"] !== undefined ? { prefixLength: number(values["prefix-length"], "prefix-length")! } : {}),
    ...(values.filter !== undefined ? { filter: number(values.filter, "filter")! } : {}),
    ...(values.date ? { date: values.date } : {}),
    ...(values["with-data"] ? { withData: true } : {}),
    ...(values.umi ? { umi: true } : {}),
    ...(values.hazmat ? { hazmat: true } : {}),
    ...(values.stem ? { stem: values.stem } : {}),
    ...(values.gcp ? { gcp: parseGcpTable(readFileSync(values.gcp, "utf8")) } : {}),
  };
}

/**
 * gs1ls bulk's rows (backlog 8.26): a file's bytes, standard input's (-), or an address's — a Google Sheets spreadsheet's
 * turned into its CSV's, as the editor does, or any other http(s) address — fetched at each run.
 */
async function bulkRows(path: string): Promise<Uint8Array> {
  if (path === "-") return new Uint8Array(readFileSync(0));
  if (!/^https?:\/\//i.test(path)) return new Uint8Array(readFileSync(path));
  const address = path.toLowerCase().startsWith("https:") ? sheetAddress(path).csv : path;
  let response: Response;
  try {
    response = await fetch(address, { redirect: "follow" });
  } catch (error) {
    throw new InputError(`${address} could not be read: ${((error as Error).cause as Error | undefined)?.message ?? (error as Error).message}.`);
  }
  if (!response.ok) throw new InputError(`${address} answered ${response.status}: is the address right, and the spreadsheet shared or published?`);
  if ((response.headers.get("content-type") ?? "").includes("text/html")) {
    throw new InputError(`${address} gave a web page, not the rows: share the spreadsheet with anyone with the link, or publish it to the web as CSV.`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/** gs1ls bulk: the file read, the zip written (labels.zip unless -o names another; - for standard output). */
async function bulk(rest: string[], values: Values, write: (name: string, bytes: Uint8Array) => void, lang: Translator): Promise<Run> {
  const [path, ...more] = rest;
  if (!path || more.length) throw new UsageError("gs1ls bulk needs one file: a CSV or an Excel workbook (.xlsx).");
  const rows = await bulkRows(path);
  const request: BulkRequest = {
    ...(values.files ? { files: values.files.split(",").map((f) => f.trim()).filter(Boolean) as BatchFile[] } : {}),
    ...(values.pdf ? { pdf: true } : {}),
    ...(values.print ? { print: values.print as BulkRequest["print"] } : {}),
    ...(values.dpi !== undefined ? { dpi: number(values.dpi, "dpi")! } : {}),
    ...(values.pattern ? { pattern: values.pattern } : {}),
    ...(values.symbol ? { symbology: values.symbol as SymbologyId } : {}),
    ...(values.environment ? { environment: values.environment } : {}),
    ...(values.size !== undefined ? { size: number(values.size, "size")! } : {}),
    ...(values.hri ? { hri: values.hri as BulkRequest["hri"] } : {}),
    ...(values.stem ? { stem: values.stem } : {}),
    ...(values.rfid ? { rfid: { ...epcRequest(values), from: writeFrom(values["write-from"]) } } : {}),
  };
  const out = await bulkFile(await syntaxEngine(), loadFont(), rows, request);
  const counts = { generated: out.generated, rows: out.rows, left: out.left };
  const summary = `${out.left ? lang.t("{generated} of {rows} rows generated; {left} left out (their reasons are in generated.csv)", counts) : lang.t("{generated} of {rows} rows generated", counts)}\n`;
  if (values.output === "-") return { status: out.left ? 1 : 0, stdout: out.zip, stderr: summary };
  const name = values.output ?? "labels.zip";
  write(name, out.zip);
  return { status: out.left ? 1 : 0, stdout: "", stderr: `${name}\n${summary}` };
}

const OUTCOME_WORDS: Record<SheetResult["outcome"], string> = {
  pass: "✓ As expected", remark: "! With a remark", fail: "✕ Not as expected", "not-measured": "Not measured",
};

/** gs1ls test-sheet --compare as text: each symbol's outcome and the reasons, then the counts. */
function comparisonText(results: readonly SheetResult[], lang: Translator): string {
  const lines = results.map((r) => {
    const reasons = r.measures.filter((m) => m.why).map((m) => `\n  ${lang.tm(m.why!)}${m.detail && m.what === "x" ? ` (${m.measured} mm, ${m.detail})` : m.measured ? ` (${m.measured})` : ""}`);
    return `${r.id} ${lang.tm(r.symbol)}: ${lang.t(OUTCOME_WORDS[r.outcome])}${reasons.join("")}`;
  });
  const c = comparisonCounts(results);
  lines.push("", lang.t("{n} symbols: {pass} as expected, {remark} with a remark, {fail} not as expected, {missing} not measured.", {
    n: results.length, pass: c.pass, remark: c.remark, fail: c.fail, missing: c["not-measured"],
  }));
  return lines.join("\n") + "\n";
}

declare const __VERSION__: string;

// Run when Node starts this file (the bundle), not when a test imports it
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("gs1ls.mjs") || process.argv[1]?.endsWith("/gs1ls")) {
  const result = await run(process.argv.slice(2));
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exitCode = result.status;
}
