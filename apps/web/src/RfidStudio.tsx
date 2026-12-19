import { bankFor, chipLayout, chipMisfit, chipName, chipsHolding, compareReadBack, ndefLayout, ndefUriMessage, NFC_CHIPS, nfcChip, nfcMisfit, UHF_CHIPS, uhfChip, type NfcChip, type UhfChip, encoderCsv, epcBits, EPC_MEMORY_LIMITS, tagFor, type ReadDifference, zplRfidCommands, zplRfidLabel, zplRfidLabels, zplWithRfid, type EpcBank, type GcpTable, type RfidTagRow, type RfidWriteFrom } from "@gs1-label-studio/core";
import { useState, type ReactNode } from "react";
import { Segmented } from "./Segmented.tsx";
import { EpcControls, EpcFacts, nfcChoices, type EpcChoices, type useEpc } from "./EpcSection.tsx";
import { formatNumber, t, tm } from "./i18n.ts";
import { NfcWriter } from "./NfcWriter.tsx";
import { EpcBlocks } from "./EpcBlocks.tsx";
import { ReservedBank } from "./ReservedBank.tsx";

// The RFID Studio (backlog 6.12, ADR 0008, option A of the ideation round): the editor's step 1, then three steps of
// its own in the places the label's take: 2 the encoding where step 2's question is, 3 the tag's memory where the
// label is, 4 writing and reading back where the export is. What a browser cannot do is said, never pretended: a UHF
// tag is written by an RFID printer or an encoder from what step 4 gives.

type Epc = ReturnType<typeof useEpc>;

/** Step 2: the scheme and its choices, the editor's card's controls. */
export function RfidEncodingCard({ epc, choices, onChoices, gcp, onGcp }: {
  epc: Epc;
  choices: EpcChoices;
  onChoices: (choices: EpcChoices) => void;
  gcp: GcpTable | null;
  onGcp: (table: GcpTable | null) => void;
}) {
  return (
    <section className="card rfid-encoding" aria-labelledby="encoding-title">
      <h2 id="encoding-title">
        <span className="n">2</span> {t("How is it encoded?")}
      </h2>
      <p className="hint">
        {t("The EPC Tag Data Standard's scheme for the key: classic schemes need the company prefix's length, EPC+ and EPC++ do not.")}
      </p>
      <EpcControls choices={choices} onChange={(next) => onChoices({ ...choices, ...next })} epc={epc} gcp={gcp} onGcp={onGcp} idPrefix="rfid" />
    </section>
  );
}

/** The EPC's hexadecimal and length, whichever form step 2 chose; null while there is none. */
export const epcOf = (epc: Pick<Epc, "result">) => epcBits(epc.result);

/** The bank for step 2's EPC and step 3's control bits; null while there is no EPC or it does not fit. */
export const bankOf = (epc: Pick<Epc, "result">, choices: EpcChoices): EpcBank | null => bankFor(epc.result, choices);

/** A row's tag in bulk (backlog 6.12 d), the core's `tagFor`: its reason in English for the files (epcFor's english). */
export const tagOf = (row: number, epc: Pick<Epc, "result">, choices: EpcChoices): RfidTagRow => tagFor(row, epc.result, choices);

const FIELD_NAMES = (): Record<string, string> => ({ crc: t("StoredCRC"), pc: t("StoredPC"), epc: "EPC" });

/**
 * The tag drawn: an inlay with its antenna and chip, the memory as a bar from bit 00h. With an EPC, the bar is the bank
 * the scheme takes (the owner, 19 December 2026): the StoredCRC, the StoredPC and the EPC's words, SGTIN-96's 128 bits
 * drawn as long as SGTIN-198's 240, so that the scheme chosen shows in the bar's words; without one, up to 496 bits.
 * With a chip chosen (backlog 8.13 a), the bank is the chip's: the EPC memory it leaves free hatched after the EPC, and
 * its user memory below on the same scale.
 */
function TagPicture({ bank, chip }: { bank: EpcBank | null; chip: UhfChip | undefined }) {
  const layout = bank && chip ? chipLayout(chip, bank.bits) : null;
  const epcBits = layout ? layout.epc + layout.free : bank ? bank.bits + bank.fill : EPC_MEMORY_LIMITS.withoutXpc;
  const total = 32 + epcBits; // CRC, PC and the EPC
  const x = (bits: number) => 10 + (bits / total) * 300;
  const words = Array.from({ length: (bank ? 32 + bank.bits + bank.fill : total) / 16 - 1 }, (_, i) => 16 * (i + 1));
  const user = layout?.user;
  const userWidth = user ? Math.min(300, (user / total) * 300) : 0;
  return (
    <svg className="tag-picture" viewBox={`0 0 320 ${layout ? (user ? 186 : 164) : 150}`} role="img" aria-label={t("An RFID tag and its EPC memory")}>
      <defs>
        <pattern id="tag-free" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" className="free-ground" />
          <line x1="0" y1="0" x2="0" y2="6" className="free-line" />
        </pattern>
      </defs>
      <rect x="10" y="8" width="300" height="72" rx="8" className="inlay" />
      <path className="antenna" d="M24 44h40v-22h16v44h16v-44h16v44h16v-34h20M296 44h-40v-22h-16v44h-16v-44h-16v44h-16v-34h-20" />
      <rect x="148" y="34" width="24" height="20" rx="2" className="chip" />
      {bank && (
        <>
          <rect x={x(0)} y="98" width={x(16) - x(0)} height="18" className="mem crc" />
          <rect x={x(16)} y="98" width={x(32) - x(16)} height="18" className="mem pc" />
          <rect x={x(32)} y="98" width={x(32 + bank.bits) - x(32)} height="18" className="mem epc" />
          {bank.fill > 0 && <rect x={x(32 + bank.bits)} y="98" width={x(32 + bank.bits + bank.fill) - x(32 + bank.bits)} height="18" className="mem fill" />}
          {layout && layout.free > 0 && <rect x={x(32 + layout.epc)} y="98" width={x(total) - x(32 + layout.epc)} height="18" className="mem free" data-testid="chip-free" />}
        </>
      )}
      {bank && words.map((at) => <line key={at} x1={x(at)} x2={x(at)} y1="98" y2="116" className="word" />)}
      <rect x={x(0)} y="98" width={x(total) - x(0)} height="18" className="mem frame" />
      {!bank && <line x1={x(32 + EPC_MEMORY_LIMITS.withXpc)} x2={x(32 + EPC_MEMORY_LIMITS.withXpc)} y1="94" y2="120" className="limit" />}
      <text x={x(0)} y="134" className="small">00h</text>
      <text x={x(total)} y="134" className="small" textAnchor="end" data-testid="tag-memory">{t("{n} bits", { n: epcBits })}</text>
      {bank && <text x={x(32)} y="92" className="small">{t("{bits} bits, {words} words", { bits: bank.bits, words: bank.words.length - 2 })}</text>}
      {layout && (
        <>
          <text x="10" y="156" className="small" data-testid="chip-user">
            {user === null ? t("User memory: what the EPC left of it") : user ? t("User memory: {n} bits", { n: user }) : t("No user memory")}
          </text>
          {user ? <rect x="10" y="162" width={userWidth} height="18" className="mem free" /> : null}
          {user ? <rect x="10" y="162" width={userWidth} height="18" className="mem frame" /> : null}
        </>
      )}
    </svg>
  );
}

/** Step 3's chip (backlog 8.13 a, mock-up A of two): any Gen2 tag, or a chip by maker with its memory. */
function ChipChoice({ chip, onChip, bits }: { chip: string; onChip: (id: string) => void; bits: number | null }) {
  const chosen = uhfChip(chip);
  const makers = [...new Set(UHF_CHIPS.map((c) => c.maker))];
  const misfit = chosen && bits !== null ? chipMisfit(chosen, bits) : null;
  const holding = misfit && bits !== null ? chipsHolding(bits).map(chipName) : [];
  const describe = (c: UhfChip) => c.epcMaxBits
    ? t("{name}: EPC {bits} to {max} bits, user memory up to {user} bits", { name: chipName(c), bits: c.epcBits, max: c.epcMaxBits, user: c.userBits })
    : t("{name}: EPC {bits} bits, user memory {user} bits", { name: chipName(c), bits: c.epcBits, user: c.userBits });
  return (
    <div className="chip-choice">
      <label htmlFor="rfid-chip">{t("The tag's chip")}</label>
      <select id="rfid-chip" value={chosen ? chip : ""} onChange={(e) => onChip(e.target.value)}>
        <option value="">{t("Any Gen2 tag (sized by the EPC)")}</option>
        {makers.map((maker) => (
          <optgroup key={maker} label={maker}>
            {UHF_CHIPS.filter((c) => c.maker === maker).map((c) => <option key={c.id} value={c.id}>{describe(c)}</option>)}
          </optgroup>
        ))}
      </select>
      <p className="hint small">
        {chosen ? <>{t("From the maker's data sheet:")} <cite>{chosen.source}</cite></> : t("Choose the chip of the tags you will buy: the drawing then shows its EPC memory and its user memory.")}
      </p>
      {misfit && (
        <p className="error" role="alert">
          {tm(misfit)}{" "}
          {holding.length ? t("Chips that hold it: {chips}.", { chips: holding.join(", ") }) : t("No chip listed here holds it.")}
        </p>
      )}
    </div>
  );
}

/** Step 3's NFC chip (backlog 8.13 b): any NFC tag, or an NXP chip with its tag type and user memory. */
function NfcChipChoice({ chip, onChip, bytes }: { chip: string; onChip: (id: string) => void; bytes: number | null }) {
  const chosen = nfcChip(chip);
  const misfit = chosen && bytes !== null ? nfcMisfit(chosen, bytes) : null;
  const holding = misfit && bytes !== null ? NFC_CHIPS.filter((c) => !nfcMisfit(c, bytes)).map((c) => `${c.maker} ${c.name}`) : [];
  return (
    <div className="chip-choice">
      <label htmlFor="rfid-nfc-chip">{t("The tag's chip")}</label>
      <select id="rfid-nfc-chip" value={chosen ? chip : ""} onChange={(e) => onChip(e.target.value)}>
        <option value="">{t("Any NFC tag (sized by the message)")}</option>
        <optgroup label="NXP">
          {NFC_CHIPS.map((c) => (
            <option key={c.id} value={c.id}>{t("{name}: NFC Forum Type {type}, {bytes} bytes of user memory", { name: `${c.maker} ${c.name}`, type: c.type, bytes: c.userBytes })}</option>
          ))}
        </optgroup>
      </select>
      <p className="hint small">
        {chosen ? <>{t("From the maker's data sheet:")} <cite>{chosen.source}</cite></> : t("Choose the chip of the tags you will buy: the drawing then shows the message in its user memory.")}
      </p>
      {misfit && (
        <p className="error" role="alert">
          {tm(misfit)}{" "}
          {holding.length ? t("Chips that hold it: {chips}.", { chips: holding.join(", ") }) : t("No chip listed here holds it.")}
        </p>
      )}
    </div>
  );
}

/** An NFC tag drawn (backlog 8.13 b): its coil and chip, the user memory as a bar of bytes, the NDEF message in it. */
function NfcPicture({ bytes, chip }: { bytes: number; chip: NfcChip | undefined }) {
  const layout = ndefLayout(bytes, chip);
  const total = Math.max(layout.memory ?? layout.used, layout.used);
  const x = (at: number) => 10 + (at / total) * 300;
  const parts: [string, number][] = [["cc", layout.cc], ["preset", layout.preset], ["tlv", layout.tlv], ["message", layout.message], ["tlv", layout.terminator]];
  let at = 0;
  return (
    <svg className="tag-picture nfc-picture" viewBox="0 0 320 150" role="img" aria-label={t("An NFC tag and its user memory")}>
      <defs>
        <pattern id="tag-free" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" className="free-ground" />
          <line x1="0" y1="0" x2="0" y2="6" className="free-line" />
        </pattern>
      </defs>
      <rect x="110" y="6" width="100" height="76" rx="8" className="inlay" />
      {[0, 7, 14].map((d) => <rect key={d} x={118 + d} y={14 + d} width={84 - 2 * d} height={60 - 2 * d} rx="4" className="coil" />)}
      <rect x="150" y="36" width="20" height="16" rx="2" className="chip" />
      {parts.map(([kind, n], i) => {
        const from = at;
        at += n;
        return n ? <rect key={i} x={x(from)} y="98" width={x(at) - x(from)} height="18" className={`mem ndef-${kind}`} /> : null;
      })}
      {layout.memory !== null && layout.memory > layout.used && <rect x={x(layout.used)} y="98" width={x(layout.memory) - x(layout.used)} height="18" className="mem free" data-testid="nfc-free" />}
      <rect x={x(0)} y="98" width={x(total) - x(0)} height="18" className="mem frame" />
      <text x={x(0)} y="92" className="small" data-testid="nfc-used">{t("The NDEF message: {message} bytes, {used} with its TLVs", { message: layout.message, used: layout.used })}</text>
      <text x={x(0)} y="134" className="small">0</text>
      <text x={x(total)} y="134" className="small" textAnchor="end" data-testid="nfc-memory">{t("{n} bytes", { n: layout.memory ?? layout.used })}</text>
    </svg>
  );
}

function Copy({ text }: { text: string }) {
  return (
    <button type="button" className="link" onClick={() => void navigator.clipboard?.writeText(text)}>
      {t("Copy")}
    </button>
  );
}

/** Steps 3 and 4: the tag's memory, then what writes and reads it. */
export function RfidTagCard({ epc, choices, onChoices, uri, download, more, children }: {
  epc: Epc;
  choices: EpcChoices;
  onChoices: (choices: EpcChoices) => void;
  /** The data's GS1 Digital Link URI, for an NFC tag. */
  uri?: string;
  download: (name: string, content: Uint8Array<ArrayBuffer>, type: string) => void;
  /** What a phone's or a tablet's More tab holds: the language, the work's buttons, the tour. */
  more?: ReactNode;
  children?: ReactNode;
}) {
  const own = epcOf(epc);
  const bank = bankOf(epc, choices);
  const nfc = choices.tag === "nfc";
  const [nfcIndex, setNfcIndex] = useState(0);
  const nfcList = nfcChoices(epc, uri);
  const nfcUri = nfcList[Math.min(nfcIndex, nfcList.length - 1)]?.[1];
  const ndefBytes = nfcUri ? ndefUriMessage(nfcUri).length : null;
  const names = FIELD_NAMES();
  const tagUri = epc.result.epc?.tagUri;
  const controlled = tagUri && bank?.controls ? tagUri.replace(/^urn:epc:tag:/, `urn:epc:tag:${bank.controls}:`) : tagUri;
  return (
    <section className="card label-card rfid-tag" aria-labelledby="memory-title" data-pane="label export more" data-beside="">
      <div className="stage" data-pane="label export" data-beside="">
        <h2 id="memory-title" data-pane="label" data-beside="">
          <span className="n">3</span> {t("The tag's memory")}
        </h2>
        <div data-pane="label" data-beside="">
          <Segmented<"uhf" | "nfc">
            id="rfid-kind"
            label={t("Kind of tag")}
            value={choices.tag}
            options={[
              { value: "uhf", text: t("UHF (RAIN RFID)"), detail: t("Read metres away by an RFID reader; it holds the EPC.") },
              { value: "nfc", text: "NFC", detail: t("Read by touching a phone; it holds the GS1 Digital Link URI as an NDEF message, not an EPC.") },
            ]}
            onChange={(tag) => onChoices({ ...choices, tag })}
          />
          {nfc ? (
            <>
              <NfcChipChoice chip={choices.chip} onChip={(chip) => onChoices({ ...choices, chip })} bytes={ndefBytes} />
              {ndefBytes !== null ? <NfcPicture bytes={ndefBytes} chip={nfcChip(choices.chip)} /> : <p className="hint">{t("No URI for an NFC tag yet: complete step 1.")}</p>}
              {ndefBytes !== null && (
                <p className="legend small">
                  {ndefLayout(ndefBytes, nfcChip(choices.chip)).cc > 0 && <><span className="key ndef-cc" /> {t("Capability container (Type 5)")} </>}
                  {ndefLayout(ndefBytes, nfcChip(choices.chip)).preset > 0 && <><span className="key ndef-preset" /> {t("Lock control TLV, as delivered")} </>}
                  <span className="key ndef-tlv" /> {t("TLVs")} <span className="key ndef-message" /> {t("NDEF message")}
                </p>
              )}
              <p className="hint">{t("An NFC tag carries the URI as an NDEF URI record, written by a phone or an NFC writer; step 4 writes it.")}</p>
            </>
          ) : (
          <>
          <ChipChoice chip={choices.chip} onChip={(chip) => onChoices({ ...choices, chip })} bits={bank?.bits ?? null} />
          <TagPicture bank={bank} chip={uhfChip(choices.chip)} />
          {own && !bank && (
            <p className="error">{t("More than the 496 bits (31 words) an EPC memory can hold.")}</p>
          )}
          {bank && (
            <>
              <ol className="words" aria-label={t("The EPC memory bank, word by word")}>
                {bank.words.map((w) => (
                  <li key={w.address} className={w.field} title={names[w.field]}>
                    <span className="address">{w.address.toString(16).toUpperCase().padStart(2, "0")}h</span>
                    <code>{w.hex}</code>
                  </li>
                ))}
              </ol>
              <p className="legend small">
                <span className="key crc" /> {names.crc} <span className="key pc" /> {names.pc} <span className="key epc" /> EPC
              </p>
              <p className="hint">
                {t("The StoredPC's Length counts the EPC's {words} words; the tag computes the StoredCRC itself, shown here to compare with what a reader returns.", { words: bank.words.length - 2 })}
                {bank.fill > 0 && <> {t("The last word ends in {n} zero bits.", { n: bank.fill })}</>}
                {bank.bits > EPC_MEMORY_LIMITS.withXpc && <> {t("More than {n} bits: only tags without an XPC_W1 word hold it.", { n: EPC_MEMORY_LIMITS.withXpc })}</>}
              </p>
              <fieldset className="pc-bits">
                <legend>{t("Control bits in the StoredPC")}</legend>
                <label className="check">
                  <input type="checkbox" checked={choices.hazmat} onChange={(e) => onChoices({ ...choices, hazmat: e.target.checked })} />{" "}
                  {t("Hazardous material (attribute bit, Gen2 version 1 tags)")}
                </label>
                <label className="check">
                  <input type="checkbox" checked={choices.umi} onChange={(e) => onChoices({ ...choices, umi: e.target.checked })} />{" "}
                  {t("User memory holds data (many tags set this bit themselves)")}
                </label>
              </fieldset>
            </>
          )}
          <EpcBlocks epc={epc} />
          <ReservedBank chip={uhfChip(choices.chip)} />
          </>
          )}
          <EpcFacts epc={epc} />
        </div>
        <div className="rfid-write" data-pane="export" data-beside="">
        <h2 id="write-title">
          <span className="n">4</span> {t("Writing and reading back")}
        </h2>
        {nfc ? (
          <NfcWriter choices={nfcList} download={download} chosen={nfcIndex} onChosen={setNfcIndex} />
        ) : (
        <>
        <p className="hint">
          {t("A browser cannot write or read a UHF RFID tag: an RFID printer or an encoder writes what is below, and a reader's output can be pasted in step 1.")}
        </p>
        {bank && (
          <div className="kv">
            <span>{t("EPC, from bit 20h (most encoders and readers)")}</span>
            <code>{bank.fromEpc} <Copy text={bank.fromEpc} /></code>
            <span>{t("StoredPC and EPC, from bit 10h")}</span>
            <code>{bank.fromPc} <Copy text={bank.fromPc} /></code>
            <span>{t("The whole bank, from bit 00h")}</span>
            <code>{bank.hex} <Copy text={bank.hex} /></code>
            {controlled && (
              <>
                <span>{t("Tag URI with the control bits")}</span>
                <code>{controlled} <Copy text={controlled} /></code>
              </>
            )}
          </div>
        )}
        {own && (
          <p className="hint">
            {t("{bits} bits of EPC: a tag with at least {memory} bits of EPC memory.", { bits: own.bits, memory: formatNumber(Math.ceil(own.bits / 16) * 16) })}
          </p>
        )}
        {children}
        {bank && <ReadBack bank={bank} />}
        </>
        )}
        </div>
      </div>
      <div className="extras" data-pane="more">
        <h2 className="pane-title">{t("More")}</h2>
        {more}
      </div>
    </section>
  );
}

/** Step 4's RFID printer: ZPL's ^RS and ^RF, alone with the EPC in text or added to the label's own ZPL. */
export function RfidPrinter({ bank, lines, stem, dpi, labelZpl, download, from, onFrom }: {
  bank: EpcBank;
  /** Where the printer writes, shared with the many tags of bulk. */
  from: RfidWriteFrom;
  onFrom: (from: RfidWriteFrom) => void;
  /** What the tag's own label prints in text: the EPC and what it identifies. */
  lines: string[];
  stem: string;
  dpi: number;
  /** The label of the Label Studio as ZPL, or the reason there is none. */
  labelZpl: () => { zpl: string } | { error: string };
  download: (name: string, content: string, type: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const commands = zplRfidCommands(bank, from);
  return (
    <div className="rfid-printer">
      <h3>{t("RFID printer (ZPL)")}</h3>
      <Segmented<RfidWriteFrom>
        id="rfid-from"
        label={t("Where the printer writes")}
        value={from}
        options={[
          { value: "pc", text: t("From bit 10h"), detail: t("The StoredPC and the EPC, so that the Length is right on any Gen2 printer.") },
          { value: "auto", text: t("From bit 20h"), detail: t("The EPC alone, the printer setting the StoredPC: Zebra ZD500R, ZT400 and ZT600 series only.") },
        ]}
        onChange={onFrom}
      />
      <pre className="zpl-rfid">{commands}</pre>
      <div className="buttons">
        <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(commands)}>
          {t("Copy")}
        </button>
        <button type="button" className="btn primary" onClick={() => download(`${stem}-rfid.zpl`, zplRfidLabel(bank, lines, { dpi, from }), "text/plain")}>
          {t("The tag and its EPC in text (.zpl)")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const label = labelZpl();
            if ("error" in label) return setError(label.error);
            setError(null);
            download(`${stem}-label-rfid.zpl`, zplWithRfid(label.zpl, bank, from), "text/plain");
          }}
        >
          {t("The tag with the Label Studio's label (.zpl)")}
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
      <p className="hint">{t("Printed at {dpi} dpi. Check one tag with a reader before a whole run.", { dpi })}</p>
    </div>
  );
}

/**
 * Step 4 in bulk (backlog 6.12 d, mock-up A of two): every row's tag at once, as a CSV an encoder takes, as ZPL with
 * a label a tag, or with the Label Studio's label of each row (the bulk generator, a zip with its generated.csv).
 */
export function RfidMany({ tags, stem, dpi, from, download, onLabels, progress, generated, onCancel }: {
  tags: readonly RfidTagRow[];
  stem: string;
  dpi: number;
  from: RfidWriteFrom;
  download: (name: string, content: string, type: string) => void;
  /** Every row's label with its tag, generated in the worker. */
  onLabels: () => void;
  progress: { done: number; total: number } | null;
  generated: { result: string | null; error: string | null };
  onCancel: () => void;
}) {
  const ready = tags.filter((tag) => tag.bank);
  const left = tags.length - ready.length;
  const shown = ready.slice(0, 3);
  return (
    <div className="rfid-many" aria-labelledby="many-title">
      <h3 id="many-title">{t("Many tags")}</h3>
      <p className="hint" role="status">
        {ready.length === 1 ? t("1 tag ready, one a row.") : t("{n} tags ready, one a row.", { n: formatNumber(ready.length) })}
        {left > 0 && <> {left === 1 ? t("1 row left out, with its reason in the CSV.") : t("{n} rows left out, each with its reason in the CSV.", { n: formatNumber(left) })}</>}
      </p>
      {shown.length > 0 && (
        <table className="many-tags small">
          <thead>
            <tr><th>{t("Row")}</th><th>{t("EPC, from bit 20h")}</th></tr>
          </thead>
          <tbody>
            {shown.map((tag) => <tr key={tag.row}><td>{tag.row}</td><td className="mono">{tag.bank!.fromEpc}</td></tr>)}
            {ready.length > shown.length && <tr><td colSpan={2}>{t("… and {n} more", { n: formatNumber(ready.length - shown.length) })}</td></tr>}
          </tbody>
        </table>
      )}
      <div className="buttons">
        <button type="button" className="btn primary" disabled={!tags.length} onClick={() => download(`${stem}-tags.csv`, encoderCsv(tags), "text/csv")}>
          {t("For an encoder (.csv)")}
        </button>
        <button type="button" className="btn" disabled={!ready.length} onClick={() => download(`${stem}-tags.zpl`, zplRfidLabels(tags, { dpi, from }), "text/plain")}>
          {t("Each tag with its EPC in text (.zpl)")}
        </button>
        <button type="button" className="btn" disabled={!ready.length || Boolean(progress)} onClick={onLabels}>
          {t("Each tag with the Label Studio's label (.zip)")}
        </button>
      </div>
      {progress && (
        <p className="hint" role="status">
          {progress.done === progress.total && progress.total ? t("Writing the zip…") : t("Drawing {n} of {total}…", { n: progress.done, total: progress.total })}{" "}
          <button type="button" className="link" onClick={onCancel}>{t("Cancel")}</button>
        </p>
      )}
      {generated.result && <p className="ok small" role="status">{generated.result}</p>}
      {generated.error && <p className="error small">{generated.error}</p>}
      <p className="hint">
        {t("The CSV gives each row's EPC from bit 20h, its StoredPC and EPC from bit 10h and its URIs; the ZPL, a label a tag, written from where the RFID printer below writes.")}
      </p>
    </div>
  );
}

/** What each difference between the tag read and the bank meant says (backlog 6.12 e). */
const DIFFERENCES = (): Record<ReadDifference, string> => ({
  epc: t("The EPC read is not the one meant: the tag was written with other data, or not written."),
  length: t("The StoredPC's Length counts other than the EPC's words: write from bit 10h, or let the printer set the PC."),
  attributes: t("The attribute bits differ (the hazardous material bit in step 3)."),
  toggle: t("The toggle bit says the tag holds no EPC but an ISO identifier."),
  crc: t("The StoredCRC does not match the PC and EPC read: read the tag again."),
});

/** Step 4's reading back: what a reader returned, pasted, compared with the bank. */
function ReadBack({ bank }: { bank: EpcBank }) {
  const [text, setText] = useState("");
  const comparison = text.trim() ? compareReadBack(bank, text) : null;
  const texts = DIFFERENCES();
  const forms = { epc: t("the EPC alone"), pc: t("from the StoredPC"), bank: t("the whole bank, CRC first") };
  return (
    <div className="read-back">
      <h3>{t("Reading back")}</h3>
      <label htmlFor="rfid-read">{t("What the reader returned (hexadecimal: the EPC, or the bank from bit 10h or 00h)")}</label>
      <input id="rfid-read" className="mono" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" />
      {text.trim() && !comparison && <p className="error small">{t("Not an EPC or an EPC bank: hexadecimal in whole 16-bit words (4 digits each).")}</p>}
      {comparison && (comparison.differences.length === 0
        ? <p className="ok" role="status">✓ {t("The tag holds what was meant ({form}).", { form: forms[comparison.form] })}</p>
        : (
          <div role="alert">
            <p className="error">{t("The tag does not hold what was meant ({form}):", { form: forms[comparison.form] })}</p>
            <ul className="small">{comparison.differences.map((d) => <li key={d}>{texts[d]}</li>)}</ul>
          </div>
        ))}
    </div>
  );
}
