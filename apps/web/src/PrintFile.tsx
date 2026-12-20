import { useRef, useState } from "react";
import { zplCodes, type Verdict, type ZplCode } from "@gs1-label-studio/core";
import { formatNumber, t, tm } from "./i18n.ts";
import { VERDICT_ICONS, VERDICT_WORDS } from "./Picture.tsx";

// A label printer's file read by the Check Studio (backlog 8.20, mock-up A of two: a way in of its own; B recognised
// ZPL pasted under Type or paste): a ZPL file chosen, dropped or pasted, each barcode field read from its commands as
// the printer prints it (the core's zplCodes) and checked as a code read by the camera; the fields it cannot read
// listed with the reason.

const ACCEPT = ".zpl,.prn,.txt,text/plain";

interface Props {
  /** The barcode fields found, null before a file. */
  codes: ZplCode[] | null;
  /** The chosen field among those read (an index into the readable ones). */
  chosen: number;
  verdicts: readonly Verdict[];
  onZpl: (zpl: string) => void;
  onChoose: (index: number) => void;
}

export function PrintFile({ codes, chosen, verdicts, onZpl, onChoose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const readFile = async (file: File) => {
    const zpl = await file.text();
    setText(zpl);
    onZpl(zpl);
  };
  const readable = (codes ?? []).filter((c) => c.reading);
  const labels = new Set((codes ?? []).map((c) => c.label)).size;
  const chosenCode = readable[chosen];
  return (
    <div
      className={`check-type print-file${over ? " drop" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void readFile(file);
      }}
    >
      <h3 id="print-file-title">{t("A label printer's file (ZPL)")}</h3>
      <p className="hint">{t("Choose a ZPL file, drop it here or paste its text: each barcode is read from its commands, as the printer prints it, and checked.")}</p>
      <div className="check-row">
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          {t("Choose a file…")}
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          hidden
          aria-label={t("A label printer's file (ZPL)")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void readFile(file);
            e.target.value = "";
          }}
        />
      </div>
      <label className="field">
        <span>{t("or paste the ZPL")}</span>
        <textarea
          rows={3}
          value={text}
          spellCheck={false}
          placeholder="^XA^FO50,50^BCN,100,Y,N,N,N^FD>;>80109506000134352^FS^XZ"
          onChange={(e) => {
            setText(e.target.value);
            onZpl(e.target.value);
          }}
        />
      </label>
      {codes && codes.length === 0 && text.trim() !== "" && <p className="hint error" role="status">{t("No barcode found: a ZPL barcode field is a ^B command with its ^FD data.")}</p>}
      {codes && codes.length > 0 && (
        <>
          <p className="hint" role="status">
            {codes.length === 1
              ? t("1 barcode in {labels} label, read from its commands as the printer prints it:", { labels: formatNumber(labels) })
              : labels === 1
                ? t("{n} barcodes in 1 label, read from their commands as the printer prints them:", { n: formatNumber(codes.length) })
                : t("{n} barcodes in {labels} labels, read from their commands as the printer prints them:", { n: formatNumber(codes.length), labels: formatNumber(labels) })}
          </p>
          <ol className="picture-symbols" aria-label={t("The barcodes found")}>
            {codes.map((c, i) => {
              const index = readable.indexOf(c);
              const name = `${c.command} ${tm(c.symbol)} · ${t("label {n}", { n: formatNumber(c.label) })}`;
              if (index < 0) {
                return (
                  <li key={i}>
                    <span className="chip" data-verdict="not-assessed" title={c.note ? tm(c.note) : undefined}>
                      <b>{i + 1}</b> {name} <span>{VERDICT_ICONS["not-assessed"]}</span>
                    </span>
                  </li>
                );
              }
              const verdict = verdicts[index] ?? "not-assessed";
              return (
                <li key={i}>
                  <button type="button" className="chip" aria-pressed={index === chosen} data-verdict={verdict} onClick={() => onChoose(index)}>
                    <b>{i + 1}</b> {name} <span title={t(VERDICT_WORDS[verdict])}>{VERDICT_ICONS[verdict]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {codes.filter((c) => !c.reading).map((c) => (
            <p key={`${c.label}-${c.field}`} className="hint">
              {t("Not read: {command} in label {label}{at}.", { command: c.command, label: formatNumber(c.label), at: c.at ? ` (${c.at.x},${c.at.y})` : "" })} {c.note ? tm(c.note) : ""}
            </p>
          ))}
          {chosenCode && (
            <p className="hint print-file-field">
              {t("{command} at {at}, field data as written:", { command: chosenCode.command, at: chosenCode.at ? `${chosenCode.at.x},${chosenCode.at.y}` : "–" })} <code>{chosenCode.fieldData}</code>
              {chosenCode.note ? <><br />{tm(chosenCode.note)}</> : null}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The barcode fields of a ZPL text; null for nothing typed. */
export function readZpl(zpl: string): ZplCode[] | null {
  return zpl.trim() ? zplCodes(zpl) : null;
}
