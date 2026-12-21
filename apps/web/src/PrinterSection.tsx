import { useState, type ComponentProps } from "react";
import { EMULATION_PROFILES, GENERIC_PROFILES, languageOf, PRINTER_LANGUAGES, profileProblem, type ModuleChoice, type PrinterLanguage, type PrinterProfile } from "@gs1-label-studio/core";
import { PRINTER_TEXTS } from "./texts.ts";
import { formatNumber, t, tm } from "./i18n.ts";
import { stored } from "./channel.ts";
import { DirectPrint, type SeriesSource } from "./DirectPrint.tsx";
import { PrintLog } from "./PrintLog.tsx";
import { FinishedLabel } from "./FinishedLabel.tsx";

// Printer profiles (backlog 3.1, mock-up A of two, 31 October 2026), above the EPC section: the printer the print files
// are for — its language (ZPL, TSPL, EPL2, DPL, PPLA, PPLB or CPCL; ADR 0002), resolution and print width —, the whole dots a module takes
// within the table's range, and a test label.
// The person's own profiles are kept in this browser (a convenience, never needed).

const KEY = stored("gs1-label-studio.printers");

export function keptProfiles(): PrinterProfile[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PrinterProfile[];
    return Array.isArray(kept) ? kept.filter((p) => !profileProblem(p)) : [];
  } catch {
    return [];
  }
}
export function keepProfiles(profiles: PrinterProfile[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profiles));
  } catch {
    // Not kept: the generic profiles stay.
  }
}

interface Props {
  profiles: PrinterProfile[];
  profile: PrinterProfile;
  onProfiles: (profiles: PrinterProfile[]) => void;
  onProfile: (profile: PrinterProfile) => void;
  /** The module's whole dots at the profile's resolution, and the person's choice (null: the nearest within the range). */
  module: ModuleChoice | null;
  dots: number | null;
  onDots: (dots: number | null) => void;
  /** The range of the symbol's table, mm, and why the label cannot print on this printer (its width), if so. */
  range: readonly [number, number] | null;
  widthProblem: string | null;
  onTestPrint: () => void;
  /** Open or folded, held by the page: the Export bar's Label printer… opens it (backlog 6.3 i). */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The print file in the profile's language, or a ZPL template; there is nothing to download yet without a label. */
  onDownload: (template: boolean) => void;
  canDownload: boolean;
  /** The print file of the label or the test label as the Download buttons give it, for Send to printer (backlog 3.8 b). */
  printFile: (kind: "label" | "test") => Uint8Array | null;
  /** Copies and series on Send to printer (backlog 8.21), for the code typed (not in bulk, whose rows are the series). */
  series?: SeriesSource;
  onSent?: ComponentProps<typeof DirectPrint>["onSent"];
  /** A finished label's file downloaded or sent (backlog 8.25), for the print log. */
  onFinished?: ComponentProps<typeof FinishedLabel>["onLogged"];
}

export function PrinterSection({ profiles, profile, onProfiles, onProfile, module, dots, onDots, range, widthProblem, onTestPrint, open, onOpen, onDownload, canDownload, printFile, series, onSent, onFinished }: Props) {
  const [editing, setEditing] = useState<PrinterProfile | null>(null);
  const all = [...GENERIC_PROFILES, ...EMULATION_PROFILES, ...profiles];
  const own = profiles.some((p) => p.id === profile.id);
  const problem = editing ? profileProblem(editing) : null;
  const language = PRINTER_LANGUAGES[languageOf(profile)];

  function save() {
    if (!editing || problem) return;
    const next = profiles.some((p) => p.id === editing.id) ? profiles.map((p) => (p.id === editing.id ? editing : p)) : [...profiles, editing];
    keepProfiles(next);
    onProfiles(next);
    onProfile(editing);
    setEditing(null);
  }

  return (
    <details className="printer" id="printer" open={open} onToggle={(event) => onOpen((event.target as HTMLDetailsElement).open)}>
      <summary>{t("Printer (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL)")}</summary>
      <p className="hint">{t(PRINTER_TEXTS.intro)}</p>
      {language.id !== "zpl" && !language.as && (
        <p className="hint error">{t("{language} files are checked in Labelize, an emulator, not yet on a {language} printer: print the test label and scan it before a production run.", { language: language.name })}</p>
      )}
      {language.as && (
        <p className="hint error">
          {t("{language} files are written with the {base} commands Argox's manual gives alike, and checked in Labelize as {base}, an emulator, not yet on a {language} printer: print the test label and scan it before a production run.", { language: language.name, base: PRINTER_LANGUAGES[language.as].name })}
        </p>
      )}
      {language.id === "cpcl" && (
        <p className="hint">
          {t("CPCL prints EAN, UPC, ITF-14, GS1-128 for an SSCC and the Digital Link QR code and Data Matrix, upright. Zebra's Link-OS portable printers take ZPL as well: choose a ZPL profile for a GS1 DataMatrix, another GS1-128, GS1 DataBar or a turned element. Send it by Bluetooth or a serial port below.")}
        </p>
      )}
      {profile.emulation && (
        <p className="hint error">
          {t("{brand}'s printers take ZPL by their emulation ({mode}): the studio's ZPL is checked in Labelary, not in the emulation. Set the printer to it (or to choosing the language by itself), print the test label and scan it before a production run.", { brand: profile.emulation.brand, mode: profile.emulation.mode })}
        </p>
      )}
      <div className="grid">
        <div>
          <label htmlFor="prn-profile">{t("Printer profile")}</label>
          <select
            id="prn-profile"
            value={profile.id}
            onChange={(e) => {
              if (e.target.value === "new") setEditing({ id: `own-${Date.now()}`, name: "", dpi: profile.dpi, widthMm: profile.widthMm, language: languageOf(profile) });
              else onProfile(all.find((p) => p.id === e.target.value) ?? profile);
            }}
          >
            {all.map((p) => (
              <option key={p.id} value={p.id}>
                {tm(p.name)}
              </option>
            ))}
            <option value="new">{t("New profile…")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="prn-module">{t("Module")}</label>
          <select id="prn-module" value={dots ?? ""} onChange={(e) => onDots(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{module ? t("Nearest within the range: {dots} dots, X {x} mm", { dots: module.chosen.dots, x: formatNumber(module.chosen.xMm, 3) }) : t("Nearest")}</option>
            {(module?.choices ?? []).map((c) => (
              <option key={c.dots} value={c.dots}>
                {c.dots === 1 ? t("1 dot — X {x} mm", { x: formatNumber(c.xMm, 3) }) : t("{dots} dots — X {x} mm", { dots: c.dots, x: formatNumber(c.xMm, 3) })}
              </option>
            ))}
          </select>
        </div>
      </div>
      {editing && (
        <div className="grid profile-edit">
          <div>
            <label htmlFor="prn-name">{t("Name")}</label>
            <input id="prn-name" value={editing.name} placeholder={t("e.g. Warehouse ZT411")} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          </div>
          <div>
            <label htmlFor="prn-language">{t("Language")}</label>
            <select id="prn-language" value={languageOf(editing)} onChange={(e) => setEditing({ ...editing, language: e.target.value as PrinterLanguage })}>
              {Object.values(PRINTER_LANGUAGES).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} — {t(l.printers)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="prn-dpi">{t("Resolution (dpi)")}</label>
            <input id="prn-dpi" type="number" value={editing.dpi} onChange={(e) => setEditing({ ...editing, dpi: Number(e.target.value) })} />
          </div>
          <div>
            <label htmlFor="prn-width">{t("Print width (mm)")}</label>
            <input id="prn-width" type="number" step="any" value={editing.widthMm} onChange={(e) => setEditing({ ...editing, widthMm: Number(e.target.value) })} />
          </div>
          {problem && <p className="error small">{tm(problem)}</p>}
          <div className="sign-row">
            <button type="button" className="btn primary" disabled={Boolean(problem)} onClick={save}>
              {t("Save profile")}
            </button>
            <button type="button" className="btn" onClick={() => setEditing(null)}>
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}
      {module && (
        <p className={module.inRange && !widthProblem ? "hint ok" : "hint error"} aria-live="polite">
          {!module.inRange
            ? PRINTER_TEXTS.outOfRange(module.chosen.dots, module.chosen.xMm, profile.dpi, range)
            : range
              ? t("✓ X {x} mm ({dots} dots at {dpi} dpi) is within the table's {low} to {high} mm.", { x: formatNumber(module.chosen.xMm, 3), dots: module.chosen.dots, dpi: profile.dpi, low: formatNumber(range[0], 3), high: formatNumber(range[1], 3) })
              : t("✓ X {x} mm ({dots} dots at {dpi} dpi).", { x: formatNumber(module.chosen.xMm, 3), dots: module.chosen.dots, dpi: profile.dpi })}
          {widthProblem ? ` ${tm(widthProblem)}` : ""}
        </p>
      )}
      <div className="sign-row">
        {own && !editing && (
          <>
            <button type="button" className="btn" onClick={() => setEditing(profile)}>
              {t("Edit profile")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const next = profiles.filter((p) => p.id !== profile.id);
                keepProfiles(next);
                onProfiles(next);
                onProfile(GENERIC_PROFILES.find((p) => p.dpi === profile.dpi) ?? GENERIC_PROFILES[1]!);
              }}
            >
              {t("Delete profile")}
            </button>
          </>
        )}
        {/* The print files, here beside the test print, from the Export bar's Label printer… (backlog 6.3 i) */}
        <button type="button" className="btn primary" disabled={!canDownload} onClick={() => onDownload(false)}>
          {t("Download {language} ({dpi} dpi)", { language: language.name, dpi: profile.dpi })}
        </button>
        {language.templates && (
          <button type="button" className="btn" disabled={!canDownload} onClick={() => onDownload(true)}>
            {t("ZPL template")}
          </button>
        )}
        <button type="button" className="btn" disabled={!module || Boolean(widthProblem)} onClick={onTestPrint}>
          {t("Test print ({language})", { language: language.name })}
        </button>
      </div>
      <p className="hint">{t(PRINTER_TEXTS.testPrint)}</p>
      <DirectPrint file={printFile} canLabel={canDownload} canTest={Boolean(module) && !widthProblem} {...(series ? { series } : {})} {...(onSent ? { onSent } : {})} />
      <FinishedLabel profile={profile} language={languageOf(profile)} onLogged={(entry) => onFinished?.(entry)} />
      <PrintLog />
    </details>
  );
}
