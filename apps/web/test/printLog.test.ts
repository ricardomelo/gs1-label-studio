import { describe, expect, it } from "vitest";
import { overPrintLimit, printLogCsv, type PrintEntry } from "../src/printLog.ts";

// The print log (backlog 8.23): its CSV, oldest first and in English, and the oldest entries dropped past the limit.
// The database itself is tested in the browser (e2e/print-log.spec.ts).

const entry = (id: number, at: string, more: Partial<PrintEntry> = {}): PrintEntry => ({
  id, at, how: "downloaded", what: "label", labels: 1, data: "(01)09506000134376", last: "", language: "ZPL", dpi: 203,
  printer: "Any ZPL printer, 203 dpi, 104 mm", file: "label.zpl", bytes: 321, ...more,
});

describe("the print log", () => {
  it("is written as CSV oldest first, each way and kind in words, commas quoted", () => {
    const csv = printLogCsv([
      entry(3, "2026-12-20T10:02:00.000Z", { how: "usb", what: "series", labels: 3, data: "(00)1", last: "(00)3", printer: "Zebra", file: "" }),
      entry(1, "2026-12-20T10:00:00.000Z"),
      entry(2, "2026-12-20T10:01:00.000Z", { how: "network", what: "bulk", language: "TSPL", dpi: 300, printer: "192.168.1.50" }),
    ]).split("\r\n");
    expect(csv).toEqual([
      "When (UTC),How,What,Labels,First label's data,Last label's data,Language,Resolution (dpi),Printer,File,Bytes",
      '2026-12-20T10:00:00.000Z,downloaded,label,1,(01)09506000134376,,ZPL,203,"Any ZPL printer, 203 dpi, 104 mm",label.zpl,321',
      "2026-12-20T10:01:00.000Z,sent over the network,bulk run,1,(01)09506000134376,,TSPL,300,192.168.1.50,label.zpl,321",
      "2026-12-20T10:02:00.000Z,sent by USB,series,3,(00)1,(00)3,ZPL,203,Zebra,,321",
      "",
    ]);
    // The same time: the one kept first comes first
    expect(printLogCsv([entry(5, "2026-12-20T10:00:00.000Z", { labels: 5 }), entry(4, "2026-12-20T10:00:00.000Z", { labels: 4 })]).split("\r\n").slice(1, 3).map((l) => l.split(",")[3]))
      .toEqual(["4", "5"]);
  });

  it("drops the oldest entries past the limit, as many as are over", () => {
    const entries = [entry(2, "2026-12-20T10:01:00Z"), entry(1, "2026-12-20T10:00:00Z"), entry(3, "2026-12-20T10:02:00Z")];
    expect(overPrintLimit(entries, 1, 4)).toEqual([]);
    expect(overPrintLimit(entries, 1, 3)).toEqual([1]);
    expect(overPrintLimit(entries, 2, 3)).toEqual([1, 2]);
  });
});
