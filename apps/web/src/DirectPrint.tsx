import { useState } from "react";
import { Segmented } from "./Segmented.tsx";
import { en, formatNumber, t, tm } from "./i18n.ts";
import { stored } from "./channel.ts";
import { BAUD_RATES, DirectPrintError, printBluetooth, printNetwork, printSerial, printUsb, webBluetooth, webSerial, webUsb } from "./directPrint.ts";
import { MAX_PRINT_SERIES, serialNumber, serialText, seriesNext, sequenceValues, takesSerial, type PrintSeries, type Sequence, type SerialBase } from "@gs1-label-studio/core";
import { BASES } from "./SequenceForm.tsx";
import type { PrintHow, PrintWhat } from "./printLog.ts";

// Send to printer (backlog 3.8 b, ADR 0011, mock-up A of two: a block in the printer's section with USB or Network
// (gs1ls), the label and the test label; B, a split button Print now with a menu, left aside). The file is the one the
// Download buttons give, sent as it is. The way, the printer's address and gs1ls serve's are kept in this browser.
// Copies and series (backlog 8.21, mock-up A of two: how many labels and what each carries in the block itself; B, a
// dialog Print a series…): the same label again, or each with the next serial number (21) or SSCC (00). The number the
// next series starts from is kept in this browser, by key and prefix, and given again until the person types another.

type Each = "same" | "serial" | "sscc";
const SERIES_KEY = stored("gs1-label-studio.direct-print-series");
const NEXT_KEY = stored("gs1-label-studio.direct-print-next");

/** The code typed, for a series: its key and value, and what makes its labels again. */
export interface SeriesSource {
  key: string;
  value: string;
  file: (series: PrintSeries) => Uint8Array | null;
}

interface SeriesSettings {
  count: string;
  each: Each;
  prefix: string;
  digits: string;
  companyPrefix: string;
  /** Serial numbers' suffix and how they count (backlog 8.22). */
  suffix: string;
  base: SerialBase;
}

const SERIES_START: SeriesSettings = { count: "1", each: "same", prefix: "", digits: "0", companyPrefix: "", suffix: "", base: "decimal" };

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    return value && typeof value === "object" ? { ...fallback, ...value } : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not kept: given again from the start next time
  }
}

/**
 * Where the next number of a series is kept: a serial by its key, value, prefix, suffix and base; an SSCC by its
 * extension and company prefix.
 */
export function counterName(each: Each, key: string, value: string, settings: SeriesSettings): string {
  return each === "sscc"
    ? `sscc:${value.slice(0, 1)}:${settings.companyPrefix}`
    : `serial:${key}:${value}:${settings.prefix}:${settings.suffix}:${settings.base}`;
}

/** The SSCC's serial reference (the digits after the company prefix, before the check digit), or null. */
function ssccReference(value: string, companyPrefix: string): number | null {
  return /^\d{18}$/.test(value) && /^\d{4,12}$/.test(companyPrefix) && value.slice(1).startsWith(companyPrefix)
    ? Number(value.slice(1 + companyPrefix.length, 17))
    : null;
}

// Portable printers (backlog 8.29, mock-up A of two): Bluetooth and Serial port as two more ways, each offered whatever
// the browser, and said when the browser lacks its API.
type Way = "usb" | "bluetooth" | "serial" | "network";
const WAYS: readonly Way[] = ["usb", "bluetooth", "serial", "network"];
const KEY = stored("gs1-label-studio.direct-print");
export const DEFAULT_AGENT = "http://127.0.0.1:8080";

interface Kept {
  way: Way;
  printer: string;
  agent: string;
  /** The serial port's speed (8.29). */
  baud: number;
}

function kept(): Kept {
  const usb = Boolean(webUsb());
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Kept>;
    return {
      way: value.way && WAYS.includes(value.way) ? value.way : usb ? "usb" : "network",
      printer: typeof value.printer === "string" ? value.printer : "",
      agent: typeof value.agent === "string" && value.agent ? value.agent : DEFAULT_AGENT,
      baud: (BAUD_RATES as readonly number[]).includes(value.baud as number) ? value.baud! : BAUD_RATES[0],
    };
  } catch {
    return { way: usb ? "usb" : "network", printer: "", agent: DEFAULT_AGENT, baud: BAUD_RATES[0] };
  }
}

/**
 * Sends bytes the way Send to printer was last set to (a finished label, backlog 8.25): the USB printer allowed before
 * (or the one picked) or the network printer through gs1ls serve; the printer's name, and the way.
 */
export async function sendKept(bytes: Uint8Array): Promise<{ printer: string; how: Way }> {
  const settings = kept();
  return { printer: await sendBy(settings, bytes, false), how: settings.way };
}

/** What each way needs from the browser, said when it lacks it; null when the browser has it. */
function lacking(way: Way): string | null {
  if (way === "usb" && !webUsb()) return en("This browser cannot reach a USB printer (WebUSB): use Chrome or Edge, or the network through gs1ls.");
  if (way === "bluetooth" && !webBluetooth()) return en("This browser cannot reach a Bluetooth printer (Web Bluetooth): use Chrome or Edge on a computer or Android.");
  if (way === "serial" && !webSerial()) return en("This browser cannot reach a serial port (Web Serial): use Chrome or Edge on a computer.");
  return null;
}

/** The bytes the way the settings say; the printer's name. */
async function sendBy(settings: Kept, bytes: Uint8Array, choose: boolean): Promise<string> {
  const missing = lacking(settings.way);
  if (missing) throw new DirectPrintError(missing);
  if (settings.way === "usb") return printUsb(webUsb()!, bytes, choose);
  if (settings.way === "bluetooth") return printBluetooth(webBluetooth()!, bytes);
  if (settings.way === "serial") return printSerial(webSerial()!, bytes, settings.baud, choose);
  return printNetwork(settings.agent, settings.printer, bytes);
}

interface Props {
  /** The print file of the label or of the test label, as the Download buttons give it; null when it cannot be made (the page says why). */
  file: (kind: "label" | "test") => Uint8Array | null;
  canLabel: boolean;
  canTest: boolean;
  series?: SeriesSource;
  /** Told what was sent, for the print log (backlog 8.23). */
  onSent?: (sent: { how: PrintHow; what: PrintWhat; labels: number; printer: string; bytes: number; series?: PrintSeries }) => void;
}

export function DirectPrint({ file, canLabel, canTest, series: source, onSent }: Props) {
  const [settings, setSettings] = useState<Kept>(kept);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const usb = webUsb();
  const [series, setSeries] = useState<SeriesSettings>(() => readJson(SERIES_KEY, SERIES_START));
  const [nexts, setNexts] = useState<Record<string, number>>(() => readJson<Record<string, number>>(NEXT_KEY, {}));
  // The first number typed, or none: the number kept for this key (or the SSCC's own reference, or 1) then
  const [firstTyped, setFirstTyped] = useState<string | null>(null);

  function changeSeries(next: Partial<SeriesSettings>) {
    const value = { ...series, ...next };
    setSeries(value);
    setStatus(null);
    if (next.each || next.prefix !== undefined || next.companyPrefix !== undefined || next.suffix !== undefined || next.base) setFirstTyped(null);
    writeJson(SERIES_KEY, value);
  }

  // What the label carries: the same each time unless its key takes the series chosen
  const each: Each = !source ? "same" : series.each === "serial" && !takesSerial(source.key) ? "same" : series.each === "sscc" && source.key !== "00" ? "same" : series.each;
  const counter = source && each !== "same" ? counterName(each, source.key, source.value, series) : "";
  const keptFirst = counter ? nexts[counter] ?? (each === "sscc" ? (ssccReference(source!.value, series.companyPrefix) ?? 1) : 1) : 1;
  // A serial's first number written in its base (FA in hexadecimal), an SSCC's in digits
  const base: SerialBase = each === "serial" ? series.base : "decimal";
  const firstText = firstTyped ?? serialText(keptFirst, base);
  const first = /^\s*$/.test(firstText) ? Number.NaN : serialNumber(firstText, base);
  const count = Number(series.count);
  const planned: PrintSeries | null = !source ? null
    : each === "same" ? { kind: "copies", count }
    : each === "serial" ? {
      kind: "serial", count, first, prefix: series.prefix, digits: Number(series.digits) || 0,
      ...(series.suffix ? { suffix: series.suffix } : {}), ...(series.base !== "decimal" ? { base: series.base } : {}),
    }
    : { kind: "sscc", count, first, extension: source.value.slice(0, 1), companyPrefix: series.companyPrefix };
  const seriesProblemText = (() => {
    if (!planned) return null;
    if (!/^\d+$/.test(series.count) || count < 1 || count > MAX_PRINT_SERIES) {
      return t("The number of labels must be from 1 to {max}.", { max: formatNumber(MAX_PRINT_SERIES) });
    }
    if (planned.kind === "copies") return null;
    if (Number.isNaN(first)) {
      return base === "decimal" ? t("The first number is a whole number from 0.") : t("The first number is written in the characters it counts in: {characters}.", { characters: base === "hex" ? "0–9, A–F" : "0–9, A–Z" });
    }
    try {
      sequenceValues(planned);
      return null;
    } catch (error) {
      return tm((error as Error).message);
    }
  })();
  const range = planned && planned.kind !== "copies" && !seriesProblemText
    ? ((values) => ({ first: values[0]!, last: values.at(-1)!, next: seriesNext(planned) }))(sequenceValues(planned))
    : null;

  function change(next: Partial<Kept>) {
    const value = { ...settings, ...next };
    setSettings(value);
    setStatus(null);
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch {
      // Not kept: asked again next time
    }
  }

  async function send(kind: "label" | "test", choose = false) {
    const many = kind === "label" && planned && (planned.kind !== "copies" || planned.count > 1) ? planned : null;
    if (kind === "label" && seriesProblemText) return setStatus({ ok: false, text: seriesProblemText });
    const bytes = many ? source!.file(many) : file(kind);
    if (!bytes) return setStatus(null);
    setBusy(true);
    setStatus({ ok: true, text: t("Sending…") });
    try {
      const printer = await sendBy(settings, bytes, choose);
      onSent?.({
        how: settings.way, what: kind === "test" ? "test" : !many ? "label" : many.kind === "copies" ? "copies" : "series",
        labels: many?.count ?? 1, printer, bytes: bytes.length, ...(many ? { series: many } : {}),
      });
      if (many && many.kind !== "copies") {
        // The next series starts after this one's last number
        const kept = { ...nexts, [counter]: seriesNext(many as Sequence) };
        setNexts(kept);
        writeJson(NEXT_KEY, kept);
        setFirstTyped(null);
      }
      setStatus({
        ok: true,
        text: many
          ? t("✓ {labels} labels, {bytes} bytes, sent to {printer}.", { labels: formatNumber(many.count, 0), bytes: formatNumber(bytes.length, 0), printer })
          : t("✓ {bytes} bytes sent to {printer}.", { bytes: formatNumber(bytes.length, 0), printer }),
      });
    } catch (error) {
      setStatus({ ok: false, text: error instanceof DirectPrintError ? t(error.message, error.params) : t("The printer could not be reached: {reason}", { reason: (error as Error).message }) });
    } finally {
      setBusy(false);
    }
  }

  const missing = lacking(settings.way);
  const unavailable = missing !== null;
  return (
    <div className="direct-print">
      <Segmented<Way>
        id="direct-way"
        label={t("Send to printer")}
        value={settings.way}
        onChange={(way) => change({ way })}
        options={[
          { value: "usb", text: t("USB"), detail: t("Through this computer's USB port: Chrome or Edge ask which printer the first time.") },
          { value: "bluetooth", text: t("Bluetooth"), detail: t("To a Zebra portable printer by Bluetooth Low Energy: Chrome or Edge ask which printer each time.") },
          { value: "serial", text: t("Serial port"), detail: t("To a printer on a serial port, or a Bluetooth printer paired with this computer: Chrome or Edge ask which port the first time.") },
          { value: "network", text: t("Network (gs1ls)"), detail: t("To a printer on the network, through gs1ls serve running on this computer (the printer's port 9100).") },
        ]}
      />
      {missing && <p className="hint error">{t(missing)}</p>}
      {settings.way === "serial" && !missing && (
        <div className="grid">
          <div>
            <label htmlFor="direct-baud">{t("Speed (baud)")}</label>
            <select id="direct-baud" value={settings.baud} onChange={(e) => change({ baud: Number(e.target.value) })}>
              {BAUD_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
            </select>
          </div>
        </div>
      )}
      {settings.way === "network" && (
        <div className="grid">
          <div>
            <label htmlFor="direct-printer">{t("Printer's address")}</label>
            <input id="direct-printer" value={settings.printer} placeholder={t("e.g. 192.168.1.50")} spellCheck={false} autoComplete="off" onChange={(e) => change({ printer: e.target.value })} />
          </div>
          <div>
            <label htmlFor="direct-agent">gs1ls serve</label>
            <input id="direct-agent" value={settings.agent} spellCheck={false} autoComplete="off" onChange={(e) => change({ agent: e.target.value })} />
          </div>
        </div>
      )}
      {source && (
        <div className="print-series">
          <div className="grid">
            <div>
              <label htmlFor="series-count">{t("Labels")}</label>
              <input id="series-count" type="number" inputMode="numeric" min={1} max={MAX_PRINT_SERIES} value={series.count} onChange={(e) => changeSeries({ count: e.target.value })} />
            </div>
          </div>
          <Segmented<Each>
            id="series-each"
            label={t("Each label")}
            value={each}
            onChange={(value) => changeSeries({ each: value })}
            options={[
              { value: "same", text: t("The same"), detail: t("The label as it is, printed again.") },
              ...(takesSerial(source.key) ? [{ value: "serial" as const, text: t("Next serial (21)"), detail: t("Each label with the next serial number (21), the label's other data as they are.") }] : []),
              ...(source.key === "00" ? [{ value: "sscc" as const, text: t("Next SSCC (00)"), detail: t("Each label with the next SSCC: the serial reference counts up and the check digit is computed.") }] : []),
            ]}
          />
          {each !== "same" && (
            <div className="grid">
              <div>
                <label htmlFor="series-first">{each === "sscc" ? t("First serial reference") : t("First number")}</label>
                <input id="series-first" inputMode={base === "decimal" ? "numeric" : "text"} spellCheck={false} autoComplete="off" value={firstText} onChange={(e) => (setFirstTyped(e.target.value), setStatus(null))} />
              </div>
              {each === "serial" ? (
                <>
                  <div>
                    <label htmlFor="series-prefix">{t("Prefix")}</label>
                    <input id="series-prefix" value={series.prefix} spellCheck={false} autoComplete="off" onChange={(e) => changeSeries({ prefix: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="series-digits">{t("Digits")}</label>
                    <input id="series-digits" type="number" inputMode="numeric" min={0} max={20} value={series.digits} onChange={(e) => changeSeries({ digits: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="series-suffix">{t("Suffix")}</label>
                    <input id="series-suffix" value={series.suffix} spellCheck={false} autoComplete="off" onChange={(e) => changeSeries({ suffix: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="series-base">{t("Count in")}</label>
                    <select id="series-base" value={series.base} onChange={(e) => changeSeries({ base: e.target.value as SerialBase })}>
                      {BASES.map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}
                    </select>
                  </div>
                </>
              ) : (
                <div>
                  <label htmlFor="series-gcp">{t("GS1 Company Prefix")}</label>
                  <input id="series-gcp" inputMode="numeric" value={series.companyPrefix} placeholder={t("e.g. 0614141")} spellCheck={false} autoComplete="off" onChange={(e) => changeSeries({ companyPrefix: e.target.value.trim() })} />
                </div>
              )}
            </div>
          )}
          {seriesProblemText ? (
            <p className="hint error">{seriesProblemText}</p>
          ) : range && (
            <p className="hint">
              {t("From {first} to {last}. The next series starts at {next}, kept in this browser only: another computer or browser may repeat these numbers, so give each computer its own range.", {
                first: `(${each === "sscc" ? "00" : "21"}) ${range.first}`, last: `(${each === "sscc" ? "00" : "21"}) ${range.last}`, next: serialText(range.next, base),
              })}
            </p>
          )}
        </div>
      )}
      <div className="sign-row">
        <button type="button" className="btn primary" disabled={busy || unavailable || !canLabel} onClick={() => void send("label")}>
          {planned && count > 1 && !seriesProblemText ? t("Print {count} labels", { count: formatNumber(count, 0) }) : t("Print the label")}
        </button>
        <button type="button" className="btn" disabled={busy || unavailable || !canTest} onClick={() => void send("test")}>
          {t("Print the test label")}
        </button>
        {settings.way === "usb" && usb && (
          <button type="button" className="btn" disabled={busy || !canLabel} onClick={() => void send("label", true)}>
            {t("Another USB printer…")}
          </button>
        )}
        {settings.way === "serial" && !missing && (
          <button type="button" className="btn" disabled={busy || !canLabel} onClick={() => void send("label", true)}>
            {t("Another port…")}
          </button>
        )}
      </div>
      {status && (
        <p className={status.ok ? "hint ok" : "hint error"} role="status" aria-live="polite">
          {status.text}
        </p>
      )}
    </div>
  );
}
