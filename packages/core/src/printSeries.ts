import { qualifiersOf } from "./dictionary.ts";
import type { Identification } from "./identify.ts";
import { joinPrintFiles, type PrintFile } from "./printers.ts";
import { sequenceProblem, sequenceValues, type Sequence } from "./sequence.ts";

// Copies and series on direct printing (backlog 8.21, review item 1): Send to printer sends several labels at once,
// the same label again, or each with the next serial number (21) or SSCC (00) of a sequence (backlog 2.3). Each label
// of a series is the label shown with that one value changed, checked again by the GS1 Barcode Syntax Engine and drawn
// again, so that every symbol carries its own number.

export type PrintSeries = { kind: "copies"; count: number } | Sequence;

/** The most labels Send to printer sends at once: each is drawn in the browser, and a long run is better split. */
export const MAX_PRINT_SERIES = 1000;

/** Whether the label's key takes a serial number (21) as a qualifier: a GTIN (01) or an ITIP (8006). */
export function takesSerial(key: string): boolean {
  return qualifiersOf(key).includes("21");
}

/** What is wrong with sending the series for this identification, or null. */
export function seriesProblem(id: Identification, series: PrintSeries): string | null {
  if (!Number.isSafeInteger(series.count) || series.count < 1 || series.count > MAX_PRINT_SERIES) {
    return `The number of labels must be from 1 to ${MAX_PRINT_SERIES.toLocaleString("en-GB")}.`;
  }
  if (series.kind === "copies") return null;
  if (series.kind === "serial" && !takesSerial(id.key)) return "This label's key takes no serial number (21): a GTIN (01) does.";
  if (series.kind === "sscc" && id.key !== "00") return "A series of SSCCs needs a label whose key is the SSCC (00).";
  return sequenceProblem(series);
}

/**
 * The identifications of the series, one a label: the same one `count` times for copies; else the label's own with its
 * serial number (21) or its SSCC (00) replaced by the sequence's next value. A `RangeError` with `seriesProblem()`'s
 * reason when it has one.
 */
export function seriesIdentifications(id: Identification, series: PrintSeries): Identification[] {
  const problem = seriesProblem(id, series);
  if (problem) throw new RangeError(problem);
  if (series.kind === "copies") return Array.from({ length: series.count }, () => id);
  return sequenceValues(series).map((value) =>
    series.kind === "sscc" ? { ...id, value } : { ...id, qualifiers: { ...id.qualifiers, "21": value } });
}

/** The number the next series starts from, once this one is printed: the one after its last. */
export function seriesNext(series: Sequence): number {
  return series.first + series.count * (series.step ?? 1);
}

/**
 * One print file for the whole series: `draw` makes each label's file (the label checked and drawn again for its
 * identification), and the files follow one another as the bulk run's do. Copies draw the label once.
 */
export function seriesPrintFile(id: Identification, series: PrintSeries, draw: (id: Identification) => PrintFile): PrintFile {
  const ids = seriesIdentifications(id, series);
  if (series.kind === "copies") {
    const file = draw(id);
    return joinPrintFiles(ids.map(() => file));
  }
  return joinPrintFiles(ids.map(draw));
}
