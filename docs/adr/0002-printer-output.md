# ADR 0002 — Printer output: the dot grid, the printer's own commands, templates with placeholders

| | |
|---|---|
| Status | **Accepted** for ZPL (28 October 2026); for TSPL and EPL2 (31 October 2026) and DPL (2 November 2026) with an emulator standing in for the printer, as the owner chose |
| Languages | PDF (any printer with a driver), ZPL II, EPL2, TSPL/TSPL2, PPLA, PPLB, DPL — chosen by the owner |

## Context

The resolver's label studio exported PNG and SVG only; ZPL is new in this project. The goal is to reach as many label
printers as possible: Zebra and the many printers that emulate ZPL, and the families common in Brazil and elsewhere
that speak other languages — Argox and Elgin (PPLA, PPLB), TSC and most generic thermal printers (TSPL), older Zebras
and their emulations (EPL2), Datamax-O'Neil and Honeywell (DPL).

Facts that shape the design:

1. **The dot grid.** A thermal printer prints whole dots (152, 203, 300, 406 or 600 dpi). A module that is not a whole
   number of dots is rounded differently bar by bar and the symbol degrades. An EAN-13 at 100 % (0.330 mm) prints at
   0.375 mm on a 203 dpi printer (3 dots, 114 %) or 0.339 mm on 300 dpi (4 dots); at 80 % (0.264 mm) a 203 dpi
   printer must choose between 0.250 mm (below the minimum) and 0.375 mm.
2. **Native barcode commands differ in GS1 support**, between languages, firmware versions and emulations. A symbol
   the printer encodes may silently not be the GS1 symbol meant — the tests below found three such cases in ZPL.
3. **Size and integration.** A label as an image is large: a 100 × 150 mm label is about 240 KB at 203 dpi and 520 KB
   at 300 dpi as hexadecimal, hundreds of megabytes for a batch of a thousand, slow over serial or Bluetooth, and
   tied to one resolution. With the printer's commands it is well under a kilobyte, readable, editable, and a
   **template**: a system (an ERP, a WMS) keeps the ZPL with placeholders, replaces the values and sends it to print.

## Decision

1. **The printer's own commands for symbols and text, always.** Images (ZPL `^GF`) only for what is an image — a
   logo. *(First proposed the other way round — every symbol as an image, native commands once proven; the owner
   decided for native commands on 28 October 2026, for the size and for the templates.)*
2. **Only what is proven.** A symbology is offered in a printer language only when a test prints it (Labelary for ZPL,
   physical printers for the others) and an independent decoder reads back the same symbology identifier and data.
   What the language cannot print correctly is refused with an explanation and an alternative, never printed wrong.
   *For TSPL and EPL2 (the owner, 31 October 2026, of three options: an emulator, the manual alone, or the label as an
   image), and for DPL after them (2 November 2026): no physical printer and no simulator of the firmware exist, so the tests print them with **Labelize**, an
   open-source emulator (MIT, `@goodboy008/labelize-wasm` 1.14.0 since 21 December 2026, 1.10.0 before, a test dependency only), and read every symbol back
   with ZXing. The commands follow the manufacturer's manual; what Labelize does not print as the manual describes is
   refused, not offered on the manual's word alone. The studio tells the person that these files are checked in an
   emulator, not yet on a printer, and to print the test label first. A physical printer (3.9) outranks the emulator.*
3. **Templates with placeholders**: the same label with `{{01}}`, `{{10}}`… or `{{URI}}` where the values go, each
   described at the top of the file (ZPL `^FX` comments: what it takes, how to escape, an example). The structure that
   depends on the data (FNC1 separators, code sets) is laid out so that any value of the AI's format fits.
4. **A printer profile**: language, resolution, label width and height, gap or black mark, darkness and speed, and
   the origin offset. Only X-dimensions that are whole numbers of dots and within the application's symbol
   specification table are offered, with the X-dimension actually printed. The symbol must fit the label: checked
   before printing (a GS1-128 wider than the label prints nothing).
5. **Human readable text**: the printer's interpretation line where it follows the General Specifications (EAN/UPC,
   ITF-14); the studio's text lines in the printer's scalable font (`^A0`) where it does not (GS1-128 in mode N has no
   parentheses) and below 2D symbols.
6. **Delivery of the print file**: download (`.zpl`, `.prn`, `.txt`), copy to clipboard, and direct printing where the
   browser allows it — WebUSB (Chromium), Zebra Browser Print — and later a small local agent for network printers
   (raw TCP 9100) and Windows shared printers. *Decided in [ADR 0011](0011-direct-printing.md) (20 December 2026).*
7. **PDF at the exact label size** for every printer with a driver, and for laser sheets.
8. **A compatibility matrix** (`docs/printers.md`, later): printer model, firmware, language, symbologies, result,
   date and who tested. It is the evidence behind "works with".

## ZPL II: commands chosen and what the tests found

Checked through Labelary and read back by ZXing (`packages/core/test/labelary.test.ts`):

| Symbol | Command | Notes |
|---|---|---|
| EAN-13, EAN-8, UPC-A | `^BE`, `^B8`, `^BU` | Field data without the check digit (12, 7, 11 digits): the printer adds it. Given one digit more, the printer drops the first — a template says so. |
| UPC-E | `^B9` | Field data is the UPC-A's 10 manufacturer and product digits, not the 8 of UPC-E: expanded by `upcaManufacturerAndProduct()`. |
| ITF-14 | `^B2` | Wide-to-narrow ratio 3 (whole dots for any module, within GS1's 2.25 to 3). With the label's bearer bars (item 1.3), drawn with `^GB`: a frame 4.83 mm thick around the symbol and its quiet zones, or bars of 2X at the top and bottom; the 14 digits printed below them, 1.02 mm away, by the studio, since the printer's interpretation line would fall under the bottom bar; the symbol then takes the whole GTIN-14 with no check digit computed, so that symbol and text carry the same value in a template. Without bearer bars: 13 digits, the printer adds the check digit. |
| GS1-128 | `^BC` mode **N** | FNC1 (`>8`) first and after each variable-length element string, code sets chosen by the studio (`gs1128FieldData()`; an even run of digits stays in C, since 2 November 2026), `>` written `>0`; the symbol's width is counted from that field data (`gs1128Modules()`), which may take a codeword more than the encoder's, and the label made as wide. **Mode D** (UCC/EAN) joins the element strings without FNC1 — "(10)ABC(21)X" reads as "(10)ABC21X" — and cannot carry a `>`; **mode A** prints `>8` as text. Text below the bars by the studio. |
| GS1 DataMatrix | `^BX` quality 200 | FNC1 is `_1` with `_` declared as the escape character: its default changed between firmware versions (`~` before V60.13.0.12), and `~1` was not read. `_` in data is `__`. |
| Data Matrix and QR with a GS1 Digital Link URI | `^BX`, `^BQ` model 2 | Plain data. `^BQ` takes the label's error correction level (it was always M before 31 October 2026); Labelary treats it as a minimum, raising M to Q where the version has room. Its manual input in one mode (N, A, B and a byte count) is not offered: Labelary printed the same version for 46 bytes in byte mode as in alphanumeric (version 2 at level L, where byte mode needs version 3), so it chooses the modes itself and nothing shows a printer would honour one (backlog 1.14). `^BQ` prints the symbol as far below `^FO` as the bar height `^BY` last set (Labelary, 2 November 2026): a one-dot `^BY` goes before it, `^FO` a dot higher. |
| GS1-128 over several symbols (backlog 1.13) | one `^BC` a symbol | Stacked from the top, each with its element strings as text below, a quiet zone of 10X between one symbol's text and the next; the label as wide as the widest symbol. Read back through Labelary, every symbol. |
| Human readable text (backlog 1.16) | `^A0` with `^FB` | At the label's height, its capitals' (^A0's capitals are 0.78 of the height it is given, measured through Labelary, so it is given 1/0.78 of it; until 2 November 2026 they came out 22 % short); below the symbol, above it, or split (the key's line below, the others above), with the gaps of the layout. Not beside it: the printer's scalable font sets the text's width, which the studio does not know, so left and right are refused. |
| **GS1 QR Code** | — | `^BQ` has no FNC1: refused, with GS1 DataMatrix or the QR code with a GS1 Digital Link URI offered instead. |
| GS1 DataBar | `^BR` | Orientation N given (its default is R). Omnidirectional, Truncated, Stacked, Stacked Omnidirectional and Limited take the GTIN's first 13 digits and add the check digit (given 14, nothing is read); Expanded takes the element strings without brackets, Expanded Stacked is Expanded with 4 segments a row. `^BR` prints each at a fixed height — Omnidirectional 33 modules, Stacked Omnidirectional 69, Truncated and Stacked 13, Limited 10, Expanded 34 a row — and its height parameter is for composite symbols only: where a table asks for more (tables 1 and 3: 46 and 95 modules at a till) the ZPL is refused and the PDF offered. No separator was read back between an element string of no predefined length and the next ("#" printed other data; a GS byte through `^FH` was not read), so Expanded carries such an element string last only. The element strings are printed below as text (a template has `{{01}}` for the symbol's 13 digits and `{{GTIN}}` for the text). Checked through Labelary, every symbol at 203 and 300 dpi (29 October 2026). |
| The GS1 Logistic Label (backlog 4.1) | `^BC`, `^A0`, `^GB`, `^BQ`, `^BX` | Each GS1-128 as the editor's `^BC` at the profile's whole dots, its element strings below at 3 mm (rule 5c); the label's own text — who sends and receives it, the data titles and contents — with `^A0` at its capitals' height (3.5, 2.5 and 7 mm); the rules between the blocks with `^GB`. Everything where the layout puts it, its millimetres turned into dots; a symbol keeps its centre, its width following the printer's module. The label is the page in dots (`^PW`, `^LL`): A6 and A5 are wider than a 4-inch printer prints, so a 4 × 6 in label or a wider printer. Every symbol read back from the whole label through Labelary (A5 at 203 dpi, 6 × 8 in at 300 dpi, 2 November 2026). The 2D symbol beside the middle block as the editor's `^BQ` or `^BX`, at the whole dots within table 5's 0.743 to 1.50 mm nearest the layout's module, its right edge and top where the layout puts them; read back with the GS1-128 and placed within a module (a GS1 DataMatrix at 203 dpi, a QR code at 300 dpi). ZPL only for now; no template. |
| A label of one's own (backlog 4.2) | the symbol alone's, `^A0`, `^GB`, `^GFA` | Each barcode with the commands of the symbol alone, at the whole dots a module within its table's row nearest to its layout's X-dimension (the nearest when no row sizes it), its first bar or module where the page's layout puts it — GS1 DataBar's `^FO` a module earlier, as `^BR` starts with its left guard's space; each line of text with `^A0` at its capitals' corner and height. Each line and box with `^GB` (its outline inside its width and height, filled when as thick as its narrower side), its edges at the nearest dots. A barcode whose bars, or a line or box, would pass the label's edge at those dots is refused. Read back through Labelary from the whole page at 203 and 300 dpi, each symbol's corner to the dot; each line and box scanned from Labelary's pixels, its edges and thickness to the dot (3 November 2026). Each image (a logo, kept as a one-bit picture) as a graphic field `^GFA` at the dots its edges round to, each dot the picture's pixel under its centre, in stripes when larger than one field: every dot as Labelary prints it at 203 and 300 dpi (4 November 2026). An image is not a symbol, so a graphic is its right command (ADR 0002 keeps graphics for images). A barcode, a text block or an image turned 90°, 180° or 270° (4 November 2026): each field of the symbol written upright, then turned about the symbol's own box with its orientation (`R`, `I`, `B`) — `^FO` is the top left corner of a field as turned, a barcode's its bars' box without the printer's interpretation line, as Labelary showed for `^BC`, `^BE`, `^B2`, `^BR` and `^BX`; `^BR`'s field runs from GS1 DataBar's leading space to its last bar, and Expanded's (Stacked too) a module further; a text line upside down or reading upwards is a one-line `^FB` block of a known width, so that it starts where the page puts it. Every dot of each turned symbol is the upright print's turned, its bars' corner where the page puts it, at 203 and 300 dpi; a turned line of text's capitals to the dot. An image is sent turned. `^BQ` has no orientation, so a turned QR code is refused (the editor keeps it upright). EPL2 writes it too, its images with `GW` and its turned barcodes and text with their rotation (below); TSPL too, its images with `BITMAP` and its turned barcodes and text with their rotation (below); DPL too, without images, its turned barcodes and text with their rotation (below). |

Reserved characters (`^`, `~`, `\`) go through `^FH`. In templates, values are placed in the code set any value of the
AI's format fits: element strings of predefined length (all digits, even length) in code set C, other values in code
set B; a Data Matrix keeps the sample's size so that the text below it stays clear.

## TSPL/TSPL2: commands chosen and what Labelize showed

Reference: TSC's *TSPL/TSPL2 Programming Manual*, 31-0000001-00 version 3.0 (2025). `packages/core/src/tspl.ts`;
tests in `packages/core/test/printlangs.test.ts`.

| Symbol | Command | Notes |
|---|---|---|
| EAN-13 | `BARCODE …,"EAN13"` | 12 digits; the printer adds the check digit and prints its interpretation line. |
| ITF-14 | `BARCODE …,"ITF14"` | 13 digits, narrow to wide 1:3; bearer bars as `BOX` (frame) or `BAR` (bars), the 14 digits as `TEXT` below them. The manual's `"25"` (Interleaved 2 of 5) is not drawn by Labelize. Whether a TSC printer adds bearer bars of its own to ITF14 the manual does not say. |
| GS1 DataMatrix, Data Matrix with a URI | `DMATRIX …,c126,x{dots},{rows},{cols}` | `~` declared the escape character: `~1` is FNC1, first and after each element string of no predefined length that is not the last (the manual's own GS1 example); `~` in data is `~~`. The size forced to the layout's. |
| QR code with a URI | `QRCODE x,y,{level},{dots},A,0` | The label's error correction level, automatic mode; one mode for the data is not offered yet. |
| Text | `TEXT` with the dot fonts 1 to 5 | The fonts' capitals are 0.75 of their cell in Labelize (9, 15, 18, 24 and 36 dots in cells of 12, 20, 24, 32 and 48, the same at 203 and 300 dpi, their top at `y`; measured 4 November 2026), so the cell asked is the text's capital height / 0.75, the font and multiplier nearest it that keeps the line within its width; centred with alignment 2, a line from its left edge with no alignment (the default; alignment came with firmware V6.73 EZ). Font "0" (scalable) is TSPL2 only and not drawn by Labelize. A double quote is written `\["]`, read back. |
| A label of one's own (backlog 4.2) | the symbol alone's, `TEXT`, `BAR`, `BOX`, `BITMAP` | As in ZPL and EPL2 (4 November 2026): each barcode with the commands of the symbol alone, where the page's layout puts it; each line of text with `TEXT` at its capitals' corner, in the dot font whose capitals come nearest its height and that keeps it within the width the page gives it; each line and filled box with `BAR`, each outlined box with `BOX` (its far corner the box's outer edge, its outline inside, as for ITF-14's bearer frame). Each image with `BITMAP` (the manual): its corner, its width in bytes, its height in dots, mode 0 (overwrite), then its dots as raw bytes, a row at a time, the leftmost dot in the highest bit, a dark dot a 0 bit and the last byte's spare dots 1 — Labelize prints cleared bits black (its parser: "TSC BITMAP prints cleared bits"); the manual's own example does not say in words, and its sample image is lost in the PDF's text. A page with an image is a print file of bytes, as in EPL2. Rendered by Labelize at 203 and 300 dpi and read back from the whole page: each first bar or module to the dot (ITF-14 with its frame, a GS1 DataMatrix, EAN-13, a QR code), each line of text's capitals at its corner (±1 dot) and as high as asked within a tenth, each line and box scanned to the dot, every dot of an image as the page puts it, a picture of 1 134 dots square as one `BITMAP`. A barcode or text turned 90°, 180° or 270° (4 November 2026): `BARCODE`'s and `TEXT`'s rotation and `DMATRIX`'s `r#`. The manual does not say in words about which point a field turns, but its `RSS` example prints four symbols from one x, y turned 0°, 90°, 180° and 270°, and its picture shows them around that point, each in its own quarter: a field turns about its origin, as EPL2's guide draws it. So, as in EPL2, each field is written upright from the symbol's corner, then its origin — the dot its upright top left dot was — is turned about the symbol's own box, as is each `BAR` and `BOX` rectangle (ITF-14's bearer bars), and a line of text's about its capitals' box; a centred `TEXT` (alignment 2) is written from its left edge first, by its font's pitch. Labelize 1.10.0 places a turned field's top left corner at x, y, as ZPL does, so its tests move each origin there (a barcode's from its field as Labelize prints it upright, a Data Matrix's from its size); Labelize also draws turned `TEXT` 2 to 7 dots off its cell, unevenly by rotation and growing with the multiplier, so a text's origin is moved by where Labelize's own turned ink lands. Every dot of a turned EAN-13, ITF-14 (its bearer frame too), GS1 DataMatrix and Data Matrix with a URI inside its box is then the upright print's turned, at 203 and 300 dpi, its corner where the page puts it, the studio's text within 3 dots; EAN-13's interpretation line, the printer's own, read back only; a turned line of text's capitals within 2 dots. Labelize does not turn `QRCODE` (its rotation is ignored), so a turned QR code is refused. Not yet seen on a TSC printer: whether the origin is that dot or the corner a dot beyond is not shown. |
| The GS1 Logistic Label (backlog 4.1) | as a label of one's own | For an SSCC alone, the element string `EAN128` carries (6 November 2026): `logisticPage` lays the label out in the printer's dots as ZPL and EPL2 do — each GS1-128 at the profile's dots, kept centred, its element string below at 3 mm; the label's own text at its capitals' corner in the font nearest its height within the width the layout gave it; the rules as filled boxes (`BAR`); the 2D symbol at whole dots within table 5's X-dimensions, its right edge and top where the layout puts them — and the page is written as a label of one's own; other element strings refused as for a symbol alone. Read back through Labelize (4 × 6 in at 203 dpi; A5 with a GS1 DataMatrix at 300 dpi), the SSCC's bars and the 2D symbol where the layout puts them, the data content's digits at least 5 mm high, each line within the layout's room. |
| GS1-128 of an SSCC alone | `BARCODE …,"EAN128",{height},0,0,{dots},{dots},"00…"` | The SSCC's 20 digits, `00` and its 18 with the check digit, and the studio's text below (6 November 2026). The manual lists `EAN128` ("switching code subset automatically") without saying how it takes element strings; Labelize 1.10.0 draws it as ZPL's UCC case mode (FNC1, the first 19 digits and their check digit, its parser: `EAN128` → mode U), and a printer that puts FNC1 before the digits as they come draws the same symbol from the same 20 digits. Read back at 203 and 300 dpi, its first bar at the layout's corner, its text centred under it at the layout's gap, turned 90°, 180° and 270° every dot the upright one's. |
| **GS1-128 beyond an SSCC alone** | — | The manual writes FNC1 as `!102` in a `128M` bar code (its own GS1 example), but Labelize encodes `!102` as text (and `EAN128M`'s too), and its `EAN128` carries 19 digits only: not offered until a printer or the emulator shows it. Not yet seen on a TSC printer: how `EAN128` takes other element strings. |
| **EAN-8, UPC-A, UPC-E, GS1 DataBar (`RSS`)** | — | Not drawn by Labelize: not offered yet. |
| **GS1 QR Code** | — | `QRCODE` has no FNC1. |

The file: `SIZE` in mm, `CODEPAGE UTF-8`, `CLS`, the commands, `PRINT`, each line ending CR LF (a `BITMAP`'s raw bytes before its line's end). `GAP` is not sent:
the printer keeps the gap it was calibrated for.

## EPL2: commands chosen and what Labelize showed

Reference: Zebra's *EPL Programming Guide*, 14245L-003 Rev. A (2013). `packages/core/src/epl.ts`; the same tests.

| Symbol | Command | Notes |
|---|---|---|
| EAN-13, EAN-8, UPC-A, UPC-E | `B…,E30`, `E80`, `UA0`, `UE0` | 12, 7, 11 and 7 digits (UPC-E: number system and the six digits); the printer adds the check digit and its interpretation line. The guide allows a narrow bar of 2 to 4 dots only: other X-dimensions are refused. |
| ITF-14 | `B…,2` | The 14 digits, narrow to wide 1:3; bearer bars as `X` (frame) or `LO` (bars), the digits as text below. |
| GS1-128 | `B…,1E` (UCC/EAN 128) | The printer puts FNC1 first. No separator between element strings was read back (the guide's ASCII 06 delimiter was not), so an element string of no predefined length goes last only, as with ZPL's GS1 DataBar Expanded. Over several symbols, stacked as in ZPL. |
| Data Matrix with a URI | `b…,D,c{cols},r{rows},h{dots}` | The guide says the printer draws a quiet zone of one module around the symbol, so the command starts a module before the layout's corner; Labelize draws none — the difference is tested in sight. |
| Text | `A` with fonts 1 to 5 | Their cells differ at 203 and 300 dpi (the guide's table); centred by the font's pitch. The capitals are 0.75 of the cell (Labelize, 2 November 2026, every font at 203 dpi; at 300 dpi Labelize draws the 203 dpi cells), so the cell asked is 1/0.75 of the text height, a narrower font where the taller one would be wider than the symbol; until 2 November 2026 the text came out 25 % short. |
| The GS1 Logistic Label (backlog 4.1) | `B…,1E`, `A`, `LO`, `b` | As in ZPL: each GS1-128 at the profile's dots, kept centred, its element strings below at 3 mm; the label's own text in the font whose capitals come nearest its height within the width the layout gave it (the printer's fixed pitch is wider than the layout's font); the rules with `LO`; a Data Matrix with a URI beside the data. Element strings of no predefined length must end their symbol; GS1 DataMatrix and QR refused as above. Read back through Labelize (4 × 6 in at 203 dpi; A5 with a Data Matrix at 300 dpi, 3 November 2026). |
| A label of one's own (backlog 4.2) | the symbol alone's, `A`, `LO`, `X` | As in ZPL: each barcode with the commands of the symbol alone, where the page's layout puts it; each line of text with `A` in the font whose capitals come nearest its height and that keeps it within the width the page gives it; each line and filled box with `LO`, each outlined box with `X` (its ends the box's outer edges, as for ITF-14's bearer frame), scanned from Labelize's pixels to the dot at 203 and 300 dpi. Rendered by Labelize at 203 and 300 dpi and read back from the whole page, each first bar to the dot; Labelize draws the Data Matrix without the guide's one-module quiet zone, so a module up and left of the layout's corner there (the printer, by the guide, puts it on the corner). Each image with `GW` (4 November 2026): its corner, its width in bytes, its height in dots, then its dots as raw bytes, a row at a time, the leftmost dot in the highest bit, the last byte's spare dots white. A dot whose bit is 0 prints black (Zebra's support note on `GW`, and code written for Zebra printers; the guide does not say); Labelize 1.10.0 printed a 1 black, as `^GF` does, so the tests inverted each `GW`'s data bytes before it drew them; Labelize 1.14.0 prints a 0 black, as Zebra's note says, and the file goes to it unchanged (21 December 2026): every dot as the page puts it at 203 and 300 dpi, a picture of 1 134 dots square as one `GW`. A page with an image is a print file of bytes, its text UTF-8 as before, sent unchanged. Not yet seen on an EPL2 printer. A barcode or text turned 90°, 180° or 270° (4 November 2026): `A`'s and `B`'s rotation (1, 2, 3, clockwise). The guide: "the point of origin for a non-rotated object is the upper left corner; as an object rotates, the point of origin rotates with the object" (figure 2: a text turned 90° has its origin at its top right corner, 270° at its bottom left). So each field of the symbol is written upright from its corner, then its origin — the dot its upright top left dot was — is turned about the symbol's own box, as is each `LO` and `X` rectangle (ITF-14's bearer bars), and a line of text's about its capitals' box, so that it starts where the page puts it. Labelize 1.10.0 places a turned field's top left corner at x, y, as ZPL does, so its tests move each origin there (from the field's width as Labelize prints it upright and its height, a barcode's bar height or a text's cell). Every dot of a turned GS1-128, EAN-13, EAN-8, UPC-E and ITF-14 (its bearer frame too) inside its bars' box is then the upright print's turned, at 203 and 300 dpi, its corner where the page puts it; the studio's text within 3 dots, as Labelize draws a turned glyph a dot of its cell off; EAN's and UPC's interpretation line, the printer's own, is read back only, as Labelize does not turn it with the bars (the leading digit up to 23 dots away); a turned line of text's capitals within 2 dots. `b` has no rotation, so a turned Data Matrix is refused. Not yet seen on an EPL2 printer: whether its origin is that dot or the corner a dot beyond is not shown. |
| **A double quote or a backslash in a symbol's data** | — | The guide escapes them with a backslash, which Labelize encodes too: refused (a URI percent-encodes them). |
| **GS1 DataMatrix** | — | EPL2's Data Matrix has no FNC1. |
| **QR code** | — | Japanese printer models only (the guide). |
| **GS1 DataBar** | — | `R14` is not drawn by Labelize: not offered yet. |

The file: a blank line, `N`, `q` (the print width in dots), the commands, `P`, each line ending CR LF (a `GW`'s raw bytes
before its line's end). `Q` (label
length and gap) is not sent: the printer keeps the length it sensed.

## DPL: commands chosen and what Labelize showed

Reference: Datamax's *Class Series 2 Programmer's Manual*, 88-2341-01 Rev. B (2008), public on datamax-printers.com;
Honeywell's current *Command Reference User Guide: DPL* (DPL-EN-CR Rev H, March 2026) is behind a sign-in. `packages/core/src/dpl.ts`;
the same tests.

A DPL label format is `<STX>L`, label formatting commands, one **record** a field — a 15-character header (rotation,
font or bar code, two multipliers, height, row, column), the data, a carriage return — then `Q` (the quantity) and `E`.
Rows and columns are counted from the label's **bottom left corner**, in tenths of a millimetre after `m`; the studio's
dots, counted from the top, are turned into them, within half a tenth of a millimetre (0.4 dots at 203 dpi). So the
printer must know the label's length (it senses the gap), as rows depend on it. Modules and bars are in whole dots,
1 to 24 (the multipliers 1 to 9 and A to O, where the manual and Labelize agree).

| Symbol | Record | Notes |
|---|---|---|
| EAN-13, EAN-8, UPC-A, UPC-E | `F`, `G`, `B`, `C` | 12, 7, 11 and 6 digits (UPC-E: the six digits, number system 0); the printer adds the check digit and, in upper case, its human readable digits. The row is the guard bars' bottom, 5X below the others as the layout draws them; Labelize extends them 12 dots instead, so there its bars start 12 − 5X dots higher — tested in sight. |
| ITF-14 | `d` (Interleaved 2 of 5) | The 14 digits, narrow to wide 1:3 (the manual allows 2:1 to 3:1); bearer bars as an `X` record's box `b` (frame) or lines `l` (bars), the digits as text below. |
| GS1-128 | `q` (UCC/EAN Code 128) | **An SSCC (00) alone**: the manual's 19 digits, `00` and the SSCC's first 17, the printer adding FNC1 and the check digit (Labelize reads back the SSCC whole); lower case leaves out the printer's text, which it puts above, and the studio's text goes where asked. Every other element string is refused: FNC1 written `&G` in Code 128 (`E`) is encoded as text by Labelize and EAN 128 with automatic subsets (`W1I`) is not drawn. Not over several symbols. |
| Data Matrix with a URI | `W1c` | ECC 200, its rows and columns given (square only), the module in dots. Labelize 1.14.0 reads `W1c`'s multipliers in dots of 8 a millimetre and multiplies them by the dots a millimetre asked for (1.5 times at 12), unlike the manual ("module size multiplier", as every DPL multiplier, in the printer's dots) and unlike its own linear bar codes: the file keeps the manual's dots, and the tests at 12 dots a millimetre give Labelize two thirds of each multiplier, which it draws as the file's dots (21 December 2026). |
| QR code with a URI | `W1D` | Manual formatting: the label's error correction level, `A` (automatic input), the data, two carriage returns. The module is given in tenths of a millimetre, not dots: the nearest, refused when it would not print the layout's dots. Labelize draws the symbol eight modules higher than its bottom left corner (its image's quiet zone, as for ZPL's `^FO`) — tested in sight. One encoding mode for the whole data (backlog 1.14) is refused. |
| Text | Internal fonts 0 to 2 | Fixed pitch, their cells and spacing in dots at 203, 300, 406 and 600 dpi (the manual's tables C-2 to C-5). Labelize draws their capitals at 0.72 of the cell (0.69 to 0.74 for fonts 1 and 2 at multipliers 1 to 3, at 8 and 12 dots a millimetre), their top at the cell's top (measured 6 November 2026; the manual gives the cells only), so the cell asked is the text's capital height / 0.72, the font and multiplier nearest it that keeps the line within its width; the record's row is the cell's bottom. Centred by the pitch, as the `J` command is for scalable fonts on display-equipped models only. `z` takes the slash out of the zeros. |
| A label of one's own (backlog 4.2) | the symbol alone's, internal fonts, `X` | As in ZPL, EPL2 and TSPL (6 November 2026): each barcode with the records of the symbol alone, where the page's layout puts it; each line of text at its capitals' corner, in the internal font whose capitals come nearest its height and that keeps it within the width the page gives it; each line and filled box as an `X` record's line `l`, each outlined box as its box `b` (its outline inside its size, as Labelize draws it). Every record by its bottom left corner, rows up from the label's bottom, in tenths of a millimetre; a rectangle's corner and size each rounded to the nearest tenth on its own, as the printer turns each into its dots (Labelize does: a size taken as the difference of two rounded edges printed a dot short when the rotation's tests turned ITF-14's frame, 6 November 2026). A tenth is 0.8 dots at 8 dots a millimetre and 1.2 at 12: the nearest tenth lands on the dot at 203 dpi and can miss one at 300 dpi. Labelize prints DPL at whole dots a millimetre, so the tests print at 8 and 12 (203.2 and 304.8 dpi); at 203 and 300 dpi its millimetres would drift from the printer's dots by 0.1 % and 1.6 %. Read back from the whole page: each first bar or module to the dot at 8 dots a millimetre and within one at 12 (ITF-14 with its frame, a Data Matrix, EAN-13, a QR code — the last two as Labelize places them, above), each line of text's capitals at its corner (±1 dot) and as high as its font's 0.72, as asked within a tenth at 8 dots a millimetre; each line and box scanned, to the dot at 8 and within one at 12. **An image** is refused: DPL prints an image stored in a module first (`<STX>I`, then a `Y` record, in rotation 1 only), which Labelize does not draw ("DPL stored images (Y records) are not supported"). A barcode or a line of text turned 90°, 180° or 270° (6 November 2026): its records written upright from its box's corner, each with its rotation (the header's first character, 2, 3 or 4: the manual says clockwise, about the field's bottom left corner, and its figure 8-1 prints four fields from one point, each in its own quarter, at 90° reading downwards to the right of it), its bottom left corner — the record's row and column — turned with the symbol's box or the text's capitals' box; a line or box (ITF-14's bearer bars) turned as a rectangle, as an `X` record's rotation must be 1; a part turned past the label's top or left edge refused. Labelize places a turned field otherwise: its tests move each record's position so that Labelize's turned ink lands on its upright ink turned about that corner (both from Labelize's own prints of the record alone; EAN's and UPC's measured without the printer's digits, which Labelize does not turn with the bars). Then every dot of each turned symbol's bars is the upright print's turned, their corner where the page puts it, at 8 dots a millimetre (EAN-13, EAN-8, UPC-E, ITF-14 with its frame, GS1-128 for an SSCC; EAN's and UPC's digits read back only), and a turned line of text's capitals within 2 dots at 8 and 12. Labelize does not turn `W1c` or `W1D`, so a turned Data Matrix or QR code is refused. Not yet seen on a Datamax or Honeywell printer. |
| The GS1 Logistic Label (backlog 4.1) | as a label of one's own | For an SSCC alone, the element string `q` carries (6 November 2026): laid out as in TSPL (`logisticPage`), the rules as `X` records' lines, every record by its bottom left corner. Read back through Labelize at 8 and 12 dots a millimetre (4 × 6 in; A5 with a QR code, Labelize drawing it eight modules higher as for a symbol alone, so the test lowers it; A5 with a Data Matrix and a URI). A QR code's module must fall on a tenth of a millimetre, as for a symbol alone. |
| **GS1 DataMatrix** | — | The manual gives no FNC1 for `W1c`. |
| **GS1 DataBar** | — | `W1k` (RSS) is not drawn by Labelize: not offered yet. |
| **A line break in the data** | — | It would end the record. |

The file: `<STX>L`, `m` (metric), `D11` (each dot once), `z`, the records, `Q0001`, `E`, each ending CR. System-level
commands (label length, sensor, speed, heat) are not sent: the printer keeps its configuration.

## CPCL: commands chosen and what Labelize showed (backlog 8.31, 21 December 2026)

Reference: Zebra's *CPCL Programming Guide for Link-OS-Enabled Printers*, P1073699-001 Rev. A (2014), public on
zebra.com (the older *CPCL Programming Manual*, PROMAN-CPCL Rev. Y, 2011, has no Data Matrix). `packages/core/src/cpcl.ts`;
`packages/core/test/cpcl.test.ts`. CPCL is the language of Zebra's portable printers (ZQ, QLn, RW, ZR), which print at
**203 dpi**: the file is made for 203 dpi only, and the profiles are Zebra's portable printers 48, 72 and 104 mm wide
(two, three and four inches). Rendered by Labelize 1.14.0 at 8 dots a millimetre and read back by ZXing; mock-up A of
two in the printer's section (a note under the profile; B left the refusals alone to say it). Link-OS portable printers
take ZPL as well, so every refusal names ZPL.

| Symbol | Command | Notes |
|---|---|---|
| EAN-13, EAN-8, UPC-A, UPC-E | `BARCODE EAN13`, `EAN8`, `UPCA`, `UPCE` | 12, 7, 12 and 7 digits (UPC-E: the number system and six); the printer adds the check digit (UPC-A: replaces the twelfth with it, the same). `BARCODE-TEXT` is off, so the printer prints no digits: the studio's are a line centred below the guard bars, which the printer draws longer (Labelize: 12 dots; the line is 5X + X below the others). Each from its x, y, its first bar to the dot. |
| ITF-14 | `BARCODE I2OF5` | Its 14 digits (`I2OF5` adds no check digit), ratio 3 (3.0:1, the guide's table), the narrow bar in dots; its bearer frame or bars with `BOX`, the studio's digits below. Read back with either bearer, the bearer's edge and thickness to the dot. |
| GS1-128 of an SSCC alone | `BARCODE UCCEAN128` | The SSCC's 20 digits, as TSPL's `EAN128`: Labelize draws `UCCEAN128` as ZPL's UCC case mode (FNC1, the first 19 digits and their check digit). The guide encodes FNC1 in a `128` bar code as the byte 134, which Labelize prints as a character, so any other GS1-128 (and one over several symbols) is refused. |
| Data Matrix with a URI | `BARCODE DATAMATRIX` … `ENDDATAMATRIX` | `H` the module in dots, `S 200`, `C` and `R` the symbol's columns and rows (square only: Labelize draws no rectangular one); the data on its own line, the escape character `_` doubled. Labelize sizes `H` by the dots a millimetre over the header's resolution, the same at 203 dpi. |
| QR code with a URI | `BARCODE QR` … `ENDQR` | Model 2, `U` the module in dots; the data line the error correction level, `A` (automatic input), a comma and the data. Labelize draws it from x, y without a quiet zone. One encoding mode for the whole data is refused. |
| **GS1 DataMatrix** | — | The guide's FNC1 is the escape `_1`; Labelize 1.14.0 refuses it ("unsupported CPCL DATAMATRIX escape"), so it is refused until a printer or an emulator proves it. |
| **GS1 QR Code** | — | The guide gives no FNC1 for `QR`. |
| **GS1 DataBar** | — | `BARCODE RSS` is not drawn by Labelize ("unsupported CPCL barcode type RSS"): not offered yet. |
| Text | `SETMAG {m} {m}`, `TEXT 7 0` | Font 7 (Warwick) size 0, a cell 24 dots high, its multiplier with `SETMAG` (the guide's table: font 7 size 0 is `1 1`), reset with `SETMAG 0 0` before `PRINT` as the printer keeps it between labels. Labelize draws its capitals 13 dots high at multiplier 1 (26 and 39 at 2 and 3), their top 3, 7 and 10 dots below `TEXT`'s y, and 10 dots a character; a line is taken as 12 dots a character, so that it keeps within its width on either. Each line's capitals at its corner within a dot, as high as the nearest multiplier makes them, or the largest that keeps the line within the width the page gives it. |
| A label of one's own (backlog 4.2) | the symbol alone's, `TEXT`, `BOX`, `EG` | As in TSPL: each barcode with the commands of the symbol alone, where the page's layout puts it; each line and box with `BOX` (its far corner exclusive and its outline inside, as Labelize draws it; a line or filled box with an outline half its narrower side or more, so filled), each to the dot; each image with `EG` (expanded graphics: its width in bytes, its height, its corner, its dots in hexadecimal, a 1 a black dot as the guide and Labelize have it), every dot as the page puts it. A turned barcode or text is refused: CPCL's `VBARCODE` and `TEXT90` to `TEXT270` are not yet tested. |
| The GS1 Logistic Label (backlog 4.1) | as a label of one's own | For an SSCC alone, as TSPL and DPL (`logisticPage`); read back with a Data Matrix beside it. |

The file: `! 0 200 200 {height} {copies}` (no offset; the guide's resolution, any value but 100 meaning the printer's
full one; the label's height in dots), `PAGE-WIDTH`, the commands, `SETMAG 0 0`, `PRINT`, each line ending CR LF.
The printer keeps its media settings (gap or bar, `FORM` is not sent). Not yet seen on a Zebra portable printer: the
owner's first print, by Bluetooth or a serial port (backlog 8.29), is the test.

## References and verification

- ZPL: Zebra's *ZPL II, ZBI 2, Set-Get-Do, Mirror, WML Programming Guide*, P1134473-11EN Rev A
  (https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/software/zpl-zbi2-pg-en.pdf).
  Its `^GF` takes byte counts from 1 to 99999: a larger image (a logo) is sent as horizontal stripes, one graphic
  field each (`graphicFields()`). Each field's ASCII data is written with the guide's *Alternative Data Compression
  Scheme* (6 November 2026): repeat counts G to Y and g to z, a row's trailing white `,` and black `!` (from a whole
  byte), a repeated row `:`. Every ZPL II printer reads it, unlike `:Z64:` (deflate and Base64, which needs newer
  firmware and an asynchronous deflate in the browser); every dot of a field using each token is as Labelary prints it
  at 600 dpi. Labelary also prints a fill after an odd number of digits, which the guide does not allow: the studio keeps
  the guide's rule.
- No physical printer is available for now. ZPL is checked with **Labelary** (labelary.com), which renders what
  Zebra firmware prints; emulations by other brands are proven only on their own hardware.
- TSPL, EPL2, DPL and CPCL are checked with **Labelize** (github.com/GOODBOY008/labelize), an open-source emulator. It is young (version 1.10.0, October 2026; 1.14.0, 13 December 2026, since 21 December 2026, when every TSPL, EPL2, DPL, PPLA and PPLB test ran again: three tests needed Labelize's new ways — `GW` now as Zebra prints it, `W1c`'s module at 12 dots a millimetre, UPC-E's guard bars a dot longer — and none a change to a writer) and an approximation of the firmware, which it says itself;
  where it and the manual disagree the symbol is refused, and a print from a physical printer always outranks it.
- PPLA and PPLB have no simulator known. Argox's programmer's manual (49.20002.001, December 2000) gives PPLA as
  compatible with DPL and PPLB with EPL2, with the same syntax for every command the studio writes: their files are
  DPL's and EPL2's, checked in Labelize as those languages, refusing what Argox's manual lacks (13 November 2026).

## More languages: an assessment (backlog 8.30, 21 December 2026)

The market review asked for Honeywell's Fingerprint, SATO's SBPL, Godex's EZPL and Citizen's. What could prove each
(this ADR: a native command only once a test shows the same symbol):

| Language | Emulator or simulator | What the makers' printers also take |
|---|---|---|
| Fingerprint (Honeywell, also Direct Protocol and IPL) | none known | ZSim/ZSim2 (ZPL), DPL, ESim (EPL) on the PC42 and PM45 series (Honeywell's product pages) |
| SBPL (SATO) | none known | SZPL, SDPL, SEPL by auto-switch on the CL4NX Plus (SATO's help centre, "Emulations / languages supported") |
| EZPL (Godex) | none known | GZPL, GEPL, GDPL by auto-switch on the G500 and RT200i (Godex's data sheets) |
| Citizen | none of its own language | Zebra ZPL II and Datamax DPL by Cross-Emulation (CL-S521, CL-S621, CL-S631, CL-E700) |
| CPCL (Zebra's portable printers) | Labelize 1.14.0 (13 December 2026) renders it | ZPL on Link-OS portables |

Decided (the owner's rule: the recommended option, open to change; A of three — B, the assessment only; C, native
writers untested, which this ADR forbids):

1. **No native Fingerprint, SBPL or EZPL writer** until an emulator or a printer proves it; their printers are reached
   through the ZPL they emulate.
2. **Profiles for those printers by their ZPL emulation**: Citizen (Cross-Emulation), Honeywell (ZSim), SATO (SZPL),
   Godex (GZPL), at 203 and 300 dpi; the file is the ZPL Labelary checks, and the page says that the emulation is not
   what the tests print, so the test label is printed and scanned first. A symbol an emulation prints wrongly is the
   open point below.
3. **CPCL next** (backlog 8.31): Labelize 1.14.0 renders it, Data Matrix included, so a writer can be proved as TSPL's
   was, from Zebra's CPCL programming guide; Labelize is upgraded from 1.10.0 for it, every test run again. Done the
   same day: the CPCL section above.

## Order of work

ZPL II (done for the symbols above, GS1 DataBar and ITF-14's bearer bars included; the label layout next), then TSPL
and EPL2 (31 October 2026, the symbols above), DPL (2 November 2026, the symbols above), then PPLB and PPLA (13 November
2026, as EPL2 and DPL).
The order can change with the printers the owner has at hand for tests.

## Open points for the owner

- Physical printers for tests (model, resolution, language): none for now; to be listed when available.
- Manuals: TSPL's, EPL2's and DPL's (Datamax's Class Series 2) are the manufacturers' public PDFs (above); Honeywell's
  current DPL reference needs a sign-in; PPLA's and PPLB's is Argox's programmer's manual (both languages, in the Drive since 11 November 2026). Copies go in the Drive `references` folder, never in this repository.
- A printer whose ZPL emulation fails a symbol: refuse it for that printer profile, or offer the image as an exception?
  To be decided with the first such printer.
