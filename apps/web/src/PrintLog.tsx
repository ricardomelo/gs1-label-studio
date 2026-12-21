import { useEffect, useState } from "react";
import { en, formatNumber, locale, t } from "./i18n.ts";
import { download } from "./download.ts";
import { clearPrints, loadPrints, PRINT_LOGGED, printLogCsv, type PrintEntry, type PrintHow, type PrintWhat } from "./printLog.ts";

// The print log at the foot of the printer's section (backlog 8.23, mock-up A of two): how many prints this browser
// keeps, the last few, the whole log as CSV and a way to delete it.

const SHOWN = 5;

const HOW: Record<PrintHow, string> = { downloaded: en("Downloaded"), usb: en("Sent by USB"), bluetooth: en("Sent by Bluetooth"), serial: en("Sent to a serial port"), network: en("Sent over the network") };
const WHAT: Record<PrintWhat, string> = {
  label: en("Label"), test: en("Test label"), template: en("ZPL template"), copies: en("Copies"), series: en("Series"), bulk: en("Bulk run"),
  finished: en("Finished label"),
};

export function PrintLog() {
  const [log, setLog] = useState<{ entries: PrintEntry[]; kept: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    const read = () => void loadPrints().then((value) => live && setLog(value));
    read();
    window.addEventListener(PRINT_LOGGED, read);
    return () => {
      live = false;
      window.removeEventListener(PRINT_LOGGED, read);
    };
  }, []);

  if (!log) return null;
  const { entries, kept } = log;
  const when = (at: string) => new Date(at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
  return (
    <div className="print-log">
      <b>{t("Print log")}</b>{" "}
      <span className="hint">
        ·{" "}
        {entries.length === 0
          ? t("Nothing printed yet.")
          : kept
            ? entries.length === 1 ? t("1 print kept in this browser") : t("{n} prints kept in this browser", { n: formatNumber(entries.length, 0) })
            : t("{n} prints this visit: this browser keeps nothing", { n: formatNumber(entries.length, 0) })}
      </span>
      {entries.length > 0 && (
        <ol className="print-log-list">
          {entries.slice(0, SHOWN).map((e) => (
            <li key={`${e.id}-${e.at}`}>
              <span>
                {when(e.at)} · {t(HOW[e.how])} · {t(WHAT[e.what])} ·{" "}
                {e.labels === 1 ? t("1 label") : t("{n} labels", { n: formatNumber(e.labels, 0) })} · {e.language} {e.dpi} dpi · {e.printer}
              </span>
              <span className="mono">{e.last ? `${e.data} … ${e.last}` : e.data}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="sign-row">
        <button type="button" className="btn" disabled={!entries.length}
          onClick={() => download(`print-log-${new Date().toISOString().slice(0, 10)}.csv`, printLogCsv(entries), "text/csv")}>
          {t("Download the log (CSV)")}
        </button>
        <button type="button" className="btn danger" disabled={!entries.length}
          onClick={() => window.confirm(t("Delete the whole print log from this browser?")) && void clearPrints()}>
          {t("Delete the log…")}
        </button>
      </div>
      <p className="hint">
        {t("What was downloaded for a printer or sent to one, when, how many labels and with what data. It is no record under 21 CFR Part 11: it says neither who printed nor carries a signature.")}
      </p>
    </div>
  );
}
