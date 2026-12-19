import { keyParts, type EpcBlock, type EpcBlockKind, type KeyPartKind } from "@gs1-label-studio/core";
import { t } from "./i18n.ts";
import type { useEpc } from "./EpcSection.tsx";

// The EPC in blocks (backlog 8.15), as the owner's RFID course and GS1 US's encoder lay it out: the key's digits
// coloured by what the EPC makes of them, the binary string as a bar of its blocks, and a table of each block's bits
// and value. Only a classic EPC has these blocks; an EPC+ is shown as before.

const NAMES = (): Record<EpcBlockKind | KeyPartKind, string> => ({
  header: t("Header"),
  filter: t("Filter value"),
  partition: t("Partition"),
  companyPrefix: t("Company prefix"),
  reference: t("Reference"),
  serial: t("Serial number"),
  piece: t("Piece"),
  total: t("Total"),
  terminator: t("End of the characters"),
  reserved: t("Reserved"),
  indicator: t("Indicator digit"),
  extension: t("Extension digit"),
  filler: t("Filler zero"),
  check: t("Check digit"),
});

/** What a block's value means, beside the value. */
function meaning(block: EpcBlock, scheme: string, prefix: number): string {
  switch (block.kind) {
    case "header":
      return scheme.toUpperCase();
    case "filter":
      return block.value === "1" ? t("point of sale") : block.value === "0" ? t("all others") : "";
    case "partition":
      return t("a {n}-digit company prefix", { n: prefix });
    default:
      return "";
  }
}

export function EpcBlocks({ epc }: { epc: ReturnType<typeof useEpc> }) {
  const code = epc.result.epc;
  if (!code) return null;
  const names = NAMES();
  const prefix = code.blocks.find((b) => b.kind === "companyPrefix")?.value.length ?? 0;
  const parts = keyParts(epc.key, epc.value, prefix);
  const total = code.bits.length;
  return (
    <section className="epc-blocks" aria-labelledby="blocks-title">
      <h3 id="blocks-title">{t("The EPC in blocks")}</h3>
      <p className="key-parts" aria-label={t("The key's digits")}>
        {parts.map((p, i) => (
          <span key={i} className={`part k-${p.kind}`} title={names[p.kind]}>
            {p.text}
          </span>
        ))}
      </p>
      <p className="legend small">
        {parts.map((p) => (
          <span key={p.kind}>
            <span className={`key k-${p.kind}`} /> {names[p.kind]}
          </span>
        ))}
      </p>
      <p className="hint">
        {parts.some((p) => p.kind === "indicator") && <>{t("The indicator digit goes in front of the item reference.")} </>}
        {parts.some((p) => p.kind === "extension") && <>{t("The extension digit goes in front of the serial reference.")} </>}
        {parts.some((p) => p.kind === "check") && t("The check digit is not in the EPC: whoever reads it computes it again.")}
      </p>
      <div className="block-bar" role="img" aria-label={t("The EPC's {n} bits in blocks", { n: total })}>
        {code.blocks.map((b) => (
          <span key={b.start} className={`block k-${b.kind}`} style={{ flexGrow: b.bits.length }} title={`${names[b.kind]}: ${b.bits.length}`}>
            {b.bits.length}
          </span>
        ))}
      </div>
      <table className="blocks">
        <thead>
          <tr>
            <th>{t("Block")}</th>
            <th>{t("Bits")}</th>
            <th>{t("Value")}</th>
            <th className="binary">{t("Binary")}</th>
          </tr>
        </thead>
        <tbody>
          {code.blocks.map((b) => (
            <tr key={b.start} className={`k-${b.kind}`}>
              <td>
                <span className={`key k-${b.kind}`} /> {names[b.kind]}
              </td>
              <td className="num">{b.bits.length}</td>
              <td>
                <code>{b.value}</code> <span className="small">{meaning(b, code.scheme, prefix)}</span>
              </td>
              <td className="binary">
                <code>{b.bits}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
