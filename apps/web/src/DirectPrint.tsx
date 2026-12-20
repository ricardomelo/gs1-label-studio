import { useState } from "react";
import { Segmented } from "./Segmented.tsx";
import { formatNumber, t } from "./i18n.ts";
import { stored } from "./channel.ts";
import { DirectPrintError, printNetwork, printUsb, webUsb } from "./directPrint.ts";

// Send to printer (backlog 3.8 b, ADR 0011, mock-up A of two: a block in the printer's section with USB or Network
// (gs1ls), the label and the test label; B, a split button Print now with a menu, left aside). The file is the one the
// Download buttons give, sent as it is. The way, the printer's address and gs1ls serve's are kept in this browser.

type Way = "usb" | "network";
const KEY = stored("gs1-label-studio.direct-print");
export const DEFAULT_AGENT = "http://127.0.0.1:8080";

interface Kept {
  way: Way;
  printer: string;
  agent: string;
}

function kept(): Kept {
  const usb = Boolean(webUsb());
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Kept>;
    return {
      way: value.way === "network" || value.way === "usb" ? value.way : usb ? "usb" : "network",
      printer: typeof value.printer === "string" ? value.printer : "",
      agent: typeof value.agent === "string" && value.agent ? value.agent : DEFAULT_AGENT,
    };
  } catch {
    return { way: usb ? "usb" : "network", printer: "", agent: DEFAULT_AGENT };
  }
}

interface Props {
  /** The print file of the label or of the test label, as the Download buttons give it; null when it cannot be made (the page says why). */
  file: (kind: "label" | "test") => Uint8Array | null;
  canLabel: boolean;
  canTest: boolean;
}

export function DirectPrint({ file, canLabel, canTest }: Props) {
  const [settings, setSettings] = useState<Kept>(kept);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const usb = webUsb();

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
    const bytes = file(kind);
    if (!bytes) return setStatus(null);
    setBusy(true);
    setStatus({ ok: true, text: t("Sending…") });
    try {
      const printer = settings.way === "usb"
        ? await printUsb(usb!, bytes, choose)
        : await printNetwork(settings.agent, settings.printer, bytes);
      setStatus({ ok: true, text: t("✓ {bytes} bytes sent to {printer}.", { bytes: formatNumber(bytes.length, 0), printer }) });
    } catch (error) {
      setStatus({ ok: false, text: error instanceof DirectPrintError ? t(error.message, error.params) : t("The printer could not be reached: {reason}", { reason: (error as Error).message }) });
    } finally {
      setBusy(false);
    }
  }

  const unavailable = settings.way === "usb" && !usb;
  return (
    <div className="direct-print">
      <Segmented<Way>
        id="direct-way"
        label={t("Send to printer")}
        value={settings.way}
        onChange={(way) => change({ way })}
        options={[
          { value: "usb", text: t("USB"), detail: t("Through this computer's USB port: Chrome or Edge ask which printer the first time.") },
          { value: "network", text: t("Network (gs1ls)"), detail: t("To a printer on the network, through gs1ls serve running on this computer (the printer's port 9100).") },
        ]}
      />
      {unavailable && <p className="hint error">{t("This browser cannot reach a USB printer (WebUSB): use Chrome or Edge, or the network through gs1ls.")}</p>}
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
      <div className="sign-row">
        <button type="button" className="btn primary" disabled={busy || unavailable || !canLabel} onClick={() => void send("label")}>
          {t("Print the label")}
        </button>
        <button type="button" className="btn" disabled={busy || unavailable || !canTest} onClick={() => void send("test")}>
          {t("Print the test label")}
        </button>
        {settings.way === "usb" && usb && (
          <button type="button" className="btn" disabled={busy || !canLabel} onClick={() => void send("label", true)}>
            {t("Another USB printer…")}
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
