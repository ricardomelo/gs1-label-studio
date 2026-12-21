# Printing guide

How to get the studio's files printed right: by a printer of packaging (artwork and prepress), on an office or laser
printer (PDF and label sheets), or on a thermal label printer (ZPL). How to make the files: the
[user guide](user-guide.md). Why the printer files are as they are: [ADR 0002](adr/0002-printer-output.md).

## Contents

1. [Which file for which printing](#1-which-file-for-which-printing)
2. [Artwork and prepress: SVG, PDF, EPS](#2-artwork-and-prepress-svg-pdf-eps)
3. [Office and laser printers: PDF and label sheets](#3-office-and-laser-printers-pdf-and-label-sheets)
4. [Thermal label printers: ZPL](#4-thermal-label-printers-zpl)
5. [ZPL templates for systems](#5-zpl-templates-for-systems)
6. [Checking a printed symbol](#6-checking-a-printed-symbol)
7. [What ZPL refuses, and why](#7-what-zpl-refuses-and-why)
8. [TSPL, EPL2, DPL, PPLA, PPLB and CPCL](#8-tspl-epl2-dpl-ppla-pplb-and-cpcl)

## 1. Which file for which printing

| Printing | File | Why |
|---|---|---|
| Packaging, printed by a converter (offset, flexography, gravure) | **PDF** or **EPS**, with a bar width reduction if the printer asks | Vector, at real size, in process black alone |
| Artwork in a design application | **SVG** (text as outlines), **PDF** or **EPS** | Placed at 100 %, never scaled |
| A web page, a document, a screen | **SVG** or **PNG** | PNG at the label's size or at 300, 600 or 1200 dpi |
| An office or laser printer | **PDF**, one label a page or on **label sheets** | Printed at 100 % ("actual size") |
| A thermal label printer (Zebra and printers that emulate ZPL) | **ZPL** | The printer's own commands, at its resolution |
| A TSC or generic thermal printer, an older Zebra, a Datamax-O'Neil or Honeywell, an Argox | **TSPL**, **EPL2**, **DPL**, **PPLA** or **PPLB** (section 8) | The printer's own commands, checked in an emulator: test-print first |
| A system (ERP, WMS) that prints labels | **ZPL template** | Placeholders the system fills in |
| Every file of one label, to send to someone | **Zip of all** | SVG, PNG, PDF, EPS and a README of the data, sizes and how to print; the PNG at the resolution chosen |

## 2. Artwork and prepress: SVG, PDF, EPS

- **Never scale a symbol.** Its size was chosen within the symbol specification table's range; scaling it moves it out
  of the range or breaks the module grid. Change the **Size** in the studio and export again.
- **Process black.** The PDF and the EPS paint in DeviceCMYK, black as 0 0 0 100 % (K only), never as a grey or a
  rich black: one plate, no registration between plates.
- **Bar width reduction.** Printing spreads ink: the bars come out wider than drawn. A converter knows by how much for
  its press and substrate and asks for a reduction (for example 0.03 mm). The studio takes it off every bar of a linear
  symbol, half on each side, and says it in the SVG and the README; ITF-14's bearer bars are left as they are. It is not
  applied to 2D symbols.
- **Crop marks.** For a label printed on a larger sheet and cut out, choose *Crop marks*: the PDF and the EPS then have
  a page 10 mm larger on every side, and at each corner of the label two hairlines (0.25 pt) start 3 mm outside its
  edges, on the lines of those edges, 5 mm long — clear of a 3 mm bleed. They are in process black, the one ink the
  file uses, not in registration colour. The PDF's TrimBox and BleedBox are the label, nothing bleeding past it, so
  imposition software places it by them. Leave them off for a file placed in packaging artwork, which has its own.
- **Text.** In the SVG the human readable text is glyph outlines by default (no font needed). *Text, editable* writes
  real text, which needs Liberation Sans (and OCR-B for EAN/UPC digits) where it is printed.
- **The URI as text.** A GS1 Digital Link URI printed under or over the label (*The URI as text*, backlog 8.16) is
  text for a person to type, not the human readable text: the element strings stay that. A printer language writes
  it with its own font, the lines broken to the symbol's width as a font about 0.6 of its height a character would
  take them; EPL2 and PPLB print no symbol that carries a URI.
- **Quiet zones.** Keep the margins the label includes free of print; the label is laid out with them.
- **Colours.** Dark bars on a light background; if the artwork changes the colours, check the contrast with the
  printer (General Specifications 5.12.3, the quality grade in each table).

## 3. Office and laser printers: PDF and label sheets

- Print the PDF at **100 %** — *actual size*, never *fit to page* — and check the result with a ruler against the
  label's size (in the caption and the README).
- **Label sheets** (Generate in bulk): Avery L7160, L7163, L7651 (A4), 5160 (Letter), or a custom sheet measured from
  the sheet itself (page size, label size, columns, rows, margins and pitch). Labels are placed at 100 % centred in
  their place; a label larger than the sheet's labels is refused. Print a page on plain paper first and hold it against
  a sheet to the light.
- Laser printers print at 600 dpi or more, so the module grid matters less than on a thermal printer; the smallest
  sizes of a table still need a good printer.

## 4. Thermal label printers: ZPL

A thermal printer prints whole dots (152, 203, 300, 406 or 600 dpi). A module that is not a whole number of dots is
rounded differently bar by bar and the symbol degrades: an EAN-13 at 100 % (0.330 mm) prints as 3 dots (0.375 mm) at
203 dpi or 4 dots (0.339 mm) at 300 dpi.

1. **Choose the printer** in *Printer (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL)*: a generic profile at its resolution, or a profile of your own with its
   print width (the printer's specification sheet gives both).
2. **Choose the module**: the studio offers the whole numbers of dots within the table's range and says the
   X-dimension that prints. If none fits, the nearest is printed and said.
3. **Print a test**: *Test print (ZPL)* adds a 50 mm ruler and the settings under the label. Measure the ruler: if it is
   not 50 mm, the printer's resolution or its scale setting differs from the profile.
4. **Send the ZPL** to the printer: download it with the section's *Download ZPL (203 dpi)* and copy the `.zpl` file to it (on Windows, `copy /b label.zpl \\computer\printer`
   to a shared printer; on Linux and macOS, `lp -d printer -o raw label.zpl`), or through the printer's own utility.
   Or send it from the section's **Send to printer**, by USB or through `gs1ls serve` (below).

The ZPL is the printer's own commands, not an image: a few hundred bytes a label, printed at the printer's resolution,
readable and editable. Each symbol was printed by Labelary, which renders what Zebra firmware prints, and read back
(see the table below). Printers of other brands that emulate ZPL are proven only on their own hardware: print a test and
scan it before a production run.

| Symbol | ZPL command | Notes |
|---|---|---|
| EAN-13, EAN-8, UPC-A, UPC-E | `^BE`, `^B8`, `^BU`, `^B9` | The printer adds the check digit |
| ITF-14 | `^B2`, bearer bars as `^GB` | Ratio 3; the 14 digits printed below the bearer bar by the studio |
| GS1-128 | `^BC` mode N | FNC1 and code sets written by the studio; several symbols stacked |
| GS1 DataMatrix | `^BX` quality 200 | FNC1 as `_1` with `_` declared as the escape character |
| QR code and Data Matrix with a GS1 Digital Link URI | `^BQ` model 2, `^BX` | At the label's error correction level; `^BY1,3.0,1` before `^BQ`, which prints the symbol as far below `^FO` as `^BY`'s bar height |
| GS1 DataBar | `^BR` | At its fixed heights; refused where the table asks for more |
| Human readable text | `^A0` with `^FB` | Below, above or split, its capitals at the label's height; every element string, the key's alone or none, as chosen for the label; written in the label's text format (the AI, data titles, both or one's own), as in every printer language |
| A label of one's own | As the symbol alone, `^A0`, `^GB` | Each barcode with its own commands and its own options (text place and height, QR code level, ITF-14's bearer bars) at the whole dots nearest to its X-dimension, its bars where the label puts them (an EAN/UPC beside a 2D symbol as a symbol of its own, `^BE` or `^BU` at its own X-dimension, where the pair puts its bars); each line of text at its capitals' height; each line and box with `^GB`, its edges at the nearest dots (in EPL2 `LO` and `X`, in TSPL `BAR` and `BOX`, in DPL an `X` record's line and box); each pictogram's letters as `^GB` and text, its drawing (a factory, an hourglass, a glass, arrows, an umbrella, the ℮) as `^GFA` filled at the printer's dots; each image (a logo) as `^GFA` at the printer's dots, in black and white and in ZPL's own compression (a photo's greys as dots, dithered again at the printer's dots) (in EPL2 `GW`, in TSPL `BITMAP`; not in DPL); a turned barcode or text with its field orientation (`R`, `I`, `B`; in EPL2 `A`'s and `B`'s rotation; in TSPL `BARCODE`'s, `TEXT`'s and `DMATRIX`'s; in DPL each record's rotation) |

To see a ZPL file without a printer, paste it into Labelary's viewer (<https://labelary.com/viewer.html>) with the
printer's resolution (8 dpmm is 203 dpi, 12 dpmm is 300 dpi).

### Sending the file to the printer

A print file (ZPL, TSPL, EPL2, DPL, PPLA, PPLB) is sent to the printer as it is; nothing is translated. A printer on
the network takes it on its raw printing port, 9100 on almost every label printer (in its network settings: *raw*,
*port 9100* or *JetDirect*). `gs1ls`, the command line, sends it (ADR 0011):

1. Find the printer's IP address on its configuration label (on a Zebra, hold the feed button until it prints) or its
   display, for example `192.168.1.50`.
2. `gs1ls print label.zpl --printer 192.168.1.50` (with `:port` when it is not 9100). It answers
   `1234 bytes sent to 192.168.1.50`, and the printer prints the label.
3. Without a file in between: `gs1ls label "(00)095060001343520000" --format zpl -o - | gs1ls print - --printer
   192.168.1.50`.

To check a ZPL file that is already in use, written by the studio or by another program, open it in the Check Studio's
**Print file**, or run `gs1ls check --zpl label.zpl`: each barcode is read from its commands as the printer prints it
(with the check digit it adds) and checked.

If it says the printer *refused the connection*, raw printing is off or on another port; if it *did not answer*, the
address is wrong or the printer is on another network.

From the studio, the printer section's **Send to printer** does the same without a file in between: **USB** (Chrome
or Edge; the browser asks which printer the first time) or **Network (gs1ls)** with `gs1ls serve` running on the same
computer and the printer's address ([user guide, section 10](user-guide.md#10-printer-zpl-tspl-epl2-dpl-ppla-pplb-cpcl)),
or, for a portable printer (backlog 8.29), **Bluetooth**, to a Zebra's Bluetooth Low Energy parser service in writes of
182 bytes (Zebra's Link-OS documentation), or **Serial port**, at the speed chosen, which also reaches a Bluetooth
printer paired with the computer through its Serial Port Profile. Both are Chromium's (Web Bluetooth, Web Serial); the
tests stand them in and check that the bytes are the Download's, so a first print on each printer is the owner's test. On Windows a USB printer is usually held
by its driver, which the browser cannot take over: use the network way, or give the printer the WinUSB driver (Zadig)
if it is used only from the browser. **Labels** and **Each label** send up to 1,000 labels in one file: the same
label again, or each with the next serial number (21) or SSCC (00), each label checked and drawn again (backlog
8.21); the next number is kept in that browser only, so give each computer printing a series its own range.

A label made by another program, as a PDF or an image, prints through **A finished label (PDF or image)** in the same
section (backlog 8.25): it is laid on the printer's dots as one graphic, and offered only when every barcode ZXing reads
in the file reads the same in the dots. A graphic is the label's picture, not the printer's own barcode commands: the
bars fall where the picture's pixels fall, not on whole dots, which is why the reading is checked. Where the studio can
make the label itself, its own file prints the barcodes as the printer's commands, to whole dots.

### RFID printers

An RFID printer (a Zebra with an RFID encoder) writes a UHF tag while it prints the label. The RFID Studio's step 4
gives the ZPL:

- `^RS8` (a Gen2 tag), then `^RFW,H,1,n,1^FD…^FS`: n bytes of hexadecimal written to the EPC bank from its block 1,
  bit 10h: the StoredPC and the EPC together, so that the PC's Length matches the EPC on any Gen2 printer, whatever
  the EPC's length (an SGTIN-96 is 14 bytes, an SGTIN-198 28).
- Or `^RFW,H,,,A^FD…^FS`: the EPC alone from bit 20h, the printer adjusting the PC; Zebra's guide (P1134473-11EN,
  `^RF`) says only the ZD500R and the ZT400 and ZT600 series take it.
- **The tag and its EPC in text** is a label of its own; **The tag with the Label Studio's label** puts the commands
  after each `^XA` of the label's ZPL, its printing unchanged.
- In bulk, **Many tags** writes the same for every row: one ZPL file with a label a tag, or every row's label from the
  Label Studio with its own tag (in the zip, with `generated.csv`); and a CSV for an encoder with each row's EPC from
  bit 20h and its StoredPC and EPC from bit 10h. The labels with their tags are written in ZPL whatever the printer's
  profile says; another language would print the labels without the tags.

Labelary prints the label but does not write tags: its linter finds no fault in these commands (a test checks this),
and the tests read what `^RF` writes back to the same EPC. Lock and passwords are not written: a wrong one makes a tag
unusable. Before a run, write one tag and read it with a reader: its EPC (from bit 20h) must be the one in step 4.

### Patients' wristbands

A wristband printer (a Zebra ZD510-HC, for one) prints along the band: its print head is as wide as the band, 1 inch,
and the label as long as the band's print area. The templates *Patient's wristband* (an adult's band, 1 × 11 in),
*Child's wristband* (paediatric, 1 × 7 in) and *Newborn's wristband* (infant, 1 × 6 in) are therefore pages 25 mm
wide and 150, 100 and 75 mm long, their text and their two GS1 DataMatrix turned a quarter (backlog 8.27): the
printer's file is the page as it stands, with nothing to turn in the driver. Set the printer's label length to the
page's, or let it find the band's gap or black mark.

- **ZPL** writes both symbols as `^BXR` and the text as `^A0R`; Labelary prints the three bands at 203 and 300 dpi
  and ZXing reads both symbols of each.
- **TSPL** writes `DMATRIX` and `TEXT` turned 90°; Labelize prints the three bands at 203 and 300 dpi and ZXing reads
  both symbols of each.
- **EPL2** and **DPL** refuse them, with the reason: EPL2 has no Data Matrix, and DPL's Data Matrix has no FNC1, so
  neither can print a GS1 DataMatrix.

The bands' sizes are Zebra's (its ZD510-HC fact sheet); another maker's band of another width takes the page's width
changed in the designer, the elements moved to fit.

## 5. ZPL templates for systems

*ZPL template* writes the same label with placeholders where the values go — `{{01}}`, `{{10}}`, `{{17}}`, `{{21}}` or
`{{URI}}` — each described in a `^FX` comment at the top: what it takes, how to escape it, an example. A system keeps the
template, replaces each placeholder with the row's value (escaping reserved characters as the comment says) and sends
the result to the printer. The structure that depends on the data (FNC1 separators, code sets) is laid out so that any
value of the AI's format fits. For GS1 DataBar, `{{01}}` is the GTIN's first 13 digits for the symbol and `{{GTIN}}` the
whole GTIN for the text. The text under the symbol follows the label's text format, `BATCH/LOT (10) {{10}}`; a date
written in a format of its own stays as encoded, with its AI, as the printer fills the value.

## 6. Checking a printed symbol

- **Before printing**: the *Scan test* reads the label back in the browser with ZXing and compares each symbol with
  what it should carry.
- **After printing**: scan it with a barcode scanner set to send the symbology identifier (`]C1`, `]d2`, `]Q1`…) and
  paste what it typed into the studio's *Paste it* box (a group separator written `{GS}`): the studio recognises it and fills in the fields, which should
  be the data you printed.
- **Quality**: the tables of the General Specifications set a minimum print quality grade (ISO/IEC 15416 and 15415)
  for each application, measured with a barcode verifier. A scanner reading the symbol is not a verification.

### A test sheet for a verifier

A verifier grades the printing (reflectance, contrast, defects), which depends on the printer, the paper and the ink;
it also measures the symbol's structure, which should be what the studio drew. The **verifier test sheet** (the Check
Studio's *Printed symbols, checked with a verifier*: *Test sheet (PDF)* and *Expected values (CSV)*; or
`gs1ls test-sheet -o sheet.pdf`, `gs1ls test-sheet --format csv -o expected.csv`; backlog 8.5) checks both the printer
and the files: A4 pages with a 100 mm ruler and 16 symbols at known X-dimensions at real size (EAN-13 at 80, 100 and
150 %, UPC-A, EAN-8, UPC-E, ITF-14 with bearer bars, GS1-128, GS1 DataBar Omnidirectional and Expanded, GS1 DataMatrix at
0.304, 0.380 and 0.495 mm, the GS1 Digital Link's QR code at 0.396 and 0.495 mm and its Data Matrix), then the values a
verifier should report for each and a table for the results. Each symbol is the studio's own label, made with the
environment and size its caption gives (the Barcode Studio makes it again), and each fits, with its quiet zones, a
handheld verifier's field of view (the Microscan LVS-9580's is 76 by 57 mm, and it grades symbols up to 76 by 51 mm
with their quiet zones, its manual says): a longer symbol, such as a logistic label's SSCC, needs the verifier's
stitching. The sheet is in English, as every file the studio makes.

**Printing it (an inkjet or laser printer).**

1. Open the PDF in a PDF reader (not the browser's preview, which may fit the page) and choose *Print*.
2. Set the size to **Actual size** or **100 %**: never *Fit*, *Shrink oversized pages* or *Scale to fit*. On an Epson
   printer, in the driver's own settings, also turn off *Borderless* (it enlarges the page) and any *Reduce/Enlarge*
   or *Fit to Page*.
3. Choose plain white A4 paper and the driver's best quality for plain paper (on an Epson: *Quality* or *High*, and
   *Black/Grayscale* if offered, so that black is printed with black ink alone). Note the settings: they go in the
   results.
4. Print, let the ink dry, and measure the ruler on the first page with a good ruler: it must be **100 mm**. A printer
   that scales shows here first (99 mm is 1 % smaller: every X-dimension 1 % smaller too).

**Verifying each symbol (the Microscan LVS-9580, from its operating instructions and the LVS-95XX operations
manual).**

1. Start the LVS-95XX software and log in (*Setup* tab, operator *admin* until you have your own). In *Setup*, choose
   the camera *9580/9585* and *Auto-Sector* in *Grading mode*; choose *Metric* in *System Settings* so that sizes are
   in micrometres and millimetres.
2. **Calibrate** (*Calibration* tab) with the calibrated conformance test card packed with the verifier, as its
   instructions say, until *Calibration OK*; the card is replaced every two years.
3. Choose the **application standard** *GS1 General Specifications* (Shift+G; the title bar names it). The sheet says
   which table each symbol was made for and the minimum grade that table asks for (grade/aperture/wavelength, such as
   1.5/06/660: grade 1.5 or better at a 0.15 mm aperture and 660 nm light, the LVS-9580's red light).
4. On the *Grading* tab, hold the trigger, place the window flat on the sheet over one symbol (the four feet on the
   paper), move it until the green cross is in the symbol's centre, and release the trigger. If the software frames a
   neighbour, cover it with a sheet of paper or draw the sector around the right symbol with the mouse.
5. Read the **overall grade** (4.0 is A, 0.0 is F) and, in the *ISO/IEC parameters* list, the decoded data and the
   symbol's measures; the *Structure* tab splits the data into its element strings, and *Traditional parameters* and
   *Dimensional analysis* (on the *SRP View* tab) give the X-dimension and each bar's width. Compare them with the
   sheet's expected values:
   - **The data and the symbology identifier** must be exactly the sheet's (an EAN/UPC reads as its GTIN-13; a GS1
     symbol's element strings are in brackets on the sheet, as the *Structure* tab splits them). A difference is a
     fault of the file, not of the printer: report it.
   - **The X-dimension**: the sheet's, in mm and mil. Measured a few micrometres larger, the printer spreads ink
     (bar gain, *print growth* for a 2D symbol); smaller, it shrinks the bars. Several per cent off on every symbol
     alike, with the ruler off by as much, the printer scales the page.
   - **The size in modules** (95 for an EAN-13, 22 x 22 for these GS1 DataMatrix) is the symbol's own; **the size in
     mm** is the modules times X, without the quiet zones; **the bar height** is the normal bars' (an EAN/UPC's guard
     bars are longer).
   - **The quiet zones** the table asks for: the sheet leaves more around each symbol; a quiet zone error then means
     something printed where it should not (a smudge, the paper's edge).
   - **ITF-14's wide-to-narrow ratio** is drawn at 2.5:1 (GS1 accepts 2.25 to 3).
   - **A 2D symbol**, printed as drawn, should report axial non-uniformity 0.00 (A up to 0.06), grid non-uniformity
     0.00 (A up to 0.38), unused error correction 100 % (A from 62 %), fixed pattern damage A, and a print growth near
     0 % (positive: ink spread; negative: shrinkage; not graded).
6. Write each result in the sheet's last table (or the CSV's empty columns: *measured_grade* as the verifier gives it,
   such as 3.5/06/660, a number or a letter; *measured_x_mm*; *measured_identifier*; *measured_data*, or
   *data_as_expected* yes or no; *notes*), with the printer, its settings, the paper, the verifier and its application
   standard and the date. Print the verifier's report too (*Print* on the *Structure* or *SRP View* tab) and keep it
   with the sheet.
7. In the Check Studio, **Compare results (CSV)…** with that CSV (or `gs1ls test-sheet --compare results.csv`): each
   symbol's grade against the table's minimum and aperture, its X-dimension against the sheet's (more than 5 % off is a
   remark: scaling) and the table's range (outside is a failure), its identifier and data against the sheet's. The
   LVS-95XX's own exports are not read: their layout is not published, so the CSV is the way in.

A grade below the table's minimum on a sheet printed at 100 % with the expected X-dimension is the printer's (its
resolution, ink spread or contrast on that paper), not the file's; a wrong X-dimension on every symbol is a scaling
setting; wrong data would be the studio's. The test plan has the steps to record the owner's runs.

## 7. What ZPL refuses, and why

The studio never prints a symbol wrong: what ZPL cannot print as the standard asks is refused with its reason, and the
PDF offered instead.

| Refused | Why |
|---|---|
| GS1 QR Code | `^BQ` has no FNC1 (not offered in the editor anyway) |
| GS1 DataBar at a till (tables 1 and 3) | `^BR` prints each DataBar at a fixed height, below the table's minimum there |
| GS1 DataBar Expanded with an element string of no predefined length before another | No separator was read back from `^BR` |
| A QR code in one encoding mode | Nothing showed a printer honours the mode (Labelary chose its own) |
| Text left or right of the symbol | The printer's font sets the text's width, which the studio does not know |
| A label wider than the printer prints | It would be cut |
| The GS1 Logistic Label | In ZPL and EPL2; in TSPL, DPL and CPCL for an SSCC alone (their GS1-128 carries nothing else yet); not as a template: print its PDF meanwhile. In EPL2, an element string of no predefined length must end its symbol, and the 2D symbol can only be a Data Matrix with a URI. A6 and A5 are wider than a 4-inch printer prints: a 4 × 6 in label, or a wider printer's profile |
| A label of one's own | In ZPL, EPL2, TSPL, DPL and CPCL (not as a template; CPCL upright only). EPL2, TSPL and DPL refuse what they refuse for a symbol alone (in TSPL: GS1-128, EAN-8, UPC, GS1 DataBar; in DPL: GS1 DataMatrix, GS1-128 but for an SSCC alone, GS1 DataBar). DPL places each record in tenths of a millimetre from the label's bottom left corner, so the printer must know the label's length (it senses the gap) and an edge can land a dot off at 300 dpi; DPL refuses an image, and a pictogram's drawing, which it would print as one (it prints one stored in the printer first, which Labelize does not draw); a pictogram of letters prints in DPL: print its PDF, or another language, meanwhile. A turned barcode or text goes in DPL with its record's rotation (2, 3, 4: 90°, 180°, 270° clockwise), turned about its bottom left corner as the manual's figure 8-1 shows, which Labelize places otherwise (the tests move it for Labelize), not yet seen on a Datamax or Honeywell printer: print a test label turned before a production run; Labelize does not turn DPL's Data Matrix or QR code, so a turned one is refused. In TSPL an image goes as `BITMAP`, whose dots are raw bytes as `GW`'s (a dot whose bit is 0 prints black, as Labelize draws it): send that file unchanged too. A turned barcode or text goes in TSPL with `BARCODE`'s, `TEXT`'s and `DMATRIX`'s rotation, turned about its point of origin as the manual's own example prints it (four symbols from one point, each in its own quarter), which Labelize places otherwise (the tests move it for Labelize), not yet seen on a TSC printer: print a test label turned before a production run; Labelize does not turn `QRCODE`, so a turned QR code is refused in TSPL. A barcode whose bars, or a line, box, image or pictogram's drawing, would run past the label's edge at the printer's dots is refused. An image goes in EPL2 as `GW`, whose dots are raw bytes: send that file to the printer unchanged, as a binary file (not opened and saved in a text editor, nor sent line by line); a dot whose bit is 0 prints black, as Zebra says (Labelize, the emulator of the tests, printed them the other way round until its version 1.14.0, which prints them as Zebra says), not yet seen on an EPL2 printer; if an image prints wrapped or not at all, the printer's Windows mode should be off (`WN`, the guide's default). A turned barcode or text goes in EPL2 with `A`'s and `B`'s rotation, its point of origin turned with it (the guide's figure 2: at 90° the origin is the field's top right corner), which Labelize places otherwise (the tests move it for Labelize), not yet seen on an EPL2 printer: print a test label turned before a production run; a Data Matrix has no rotation in EPL2 (`b`), so one turned is refused there; a QR code is printed upright (ZPL's `^BQ` has no orientation) |

## 8. TSPL, EPL2, DPL, PPLA, PPLB and CPCL

**Citizen, Honeywell, SATO and Godex printers** (backlog 8.30) take ZPL by their emulation: Citizen's Cross-Emulation,
Honeywell's ZSim, SATO's SZPL and Godex's GZPL. Their profiles (for example *SATO printer, ZPL by its emulation
(SZPL), 203 dpi, 104 mm*) give the same ZPL as *Any ZPL printer*; set the printer to that emulation, or to choosing
the language by itself, and print the test label and scan it first, as the tests print ZPL in Labelary rather than in
the emulation. Their own languages (Fingerprint, SBPL, EZPL) are not written: nothing yet can prove them ([ADR
0002](adr/0002-printer-output.md)).

**Zebra's portable printers** (ZQ, QLn, RW, ZR; backlog 8.31) speak **CPCL** (`.cpcl`), and ZPL as well when they
run Link-OS. Their profiles, *Zebra portable printer (CPCL), 203 dpi*, 48, 72 or 104 mm wide (two, three and four
inches), give a CPCL label session with the printer's own commands, from Zebra's *CPCL Programming Guide for
Link-OS-Enabled Printers* (P1073699-001): EAN-13, EAN-8, UPC-A, UPC-E, ITF-14 with its bearer bars, GS1-128 for an
SSCC alone, and the QR code and the Data Matrix with a GS1 Digital Link URI; the studio's text in font 7, lines and
boxes, and images (`EG`). Labelize 1.14.0 prints them and ZXing reads them back. A GS1 DataMatrix (Labelize refuses
the guide's FNC1, `_1`), another GS1-128 (the guide's FNC1 in a `128` bar code, the byte 134, Labelize prints as a
character), GS1 DataBar (`RSS`, not drawn by Labelize) and a turned element are refused: choose a ZPL profile for
them. Send the file by Bluetooth or a serial port (section 4), and print the test label on the printer first.

Besides ZPL, the studio writes **TSPL/TSPL2** (TSC and most generic thermal printers; `.prn`), **EPL2** (older
Zebras and printers that emulate it; `.epl`) and **DPL** (Datamax-O'Neil and Honeywell printers; `.dpl`) with the
printer's own commands (backlog 3.3 and 3.6, 31 October 2026; 3.7, 2 November 2026), and **PPLA** and **PPLB**
(Argox printers; `.ppla`, `.pplb`; backlog 3.4 and 3.5, 13 November 2026, below). Choose a profile in that language
under *Printer (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL)* (the Export bar's **Label printer…** opens it): the section's
download button, the test print and the bulk print file then use it.

**How they are checked.** No simulator renders TSPL, EPL2 or DPL the way Labelary renders ZPL from Zebra's firmware.
The tests print them with **Labelize**, an open-source emulator of these languages, and read every symbol back with
ZXing, as ZPL is checked through Labelary; the commands follow each manufacturer's manual (TSC's *TSPL/TSPL2
Programming Manual* 3.0, Zebra's *EPL Programming Guide* 14245L-003, Datamax's *Class Series 2 Programmer's Manual*
88-2341-01). An emulator is not the printer's firmware: **print the test label on your printer and scan it before a
production run**. The studio says so beside a TSPL, EPL2 or DPL profile.

| Symbol | ZPL | TSPL | EPL2 | DPL | CPCL |
|---|---|---|---|---|---|
| EAN-13 | ✓ | ✓ | ✓ | ✓ | ✓ |
| EAN-8, UPC-A, UPC-E | ✓ | not yet: Labelize does not draw them | ✓ | ✓ | ✓ |
| ITF-14, with bearer bars | ✓ | ✓ | ✓ | ✓ | ✓ |
| GS1-128 | ✓, over several symbols too | an SSCC (00) alone (`EAN128`); the rest not yet: Labelize encodes TSPL's `!102` (FNC1) as text | ✓, an element string of no predefined length last only; several symbols too | an SSCC (00) alone; the rest not yet: Labelize does not draw DPL's ways to write FNC1 | an SSCC (00) alone (`UCCEAN128`); the rest not yet: Labelize prints the guide's FNC1 (the byte 134) as a character |
| GS1 DataBar | ✓ (see section 7) | not yet: Labelize does not draw `RSS` | not yet: Labelize does not draw `R14` | not yet: Labelize does not draw `W1k` | not yet: Labelize does not draw `RSS` |
| GS1 DataMatrix | ✓ | ✓ | ✗ EPL2's Data Matrix has no FNC1 | ✗ the manual gives DPL's Data Matrix no FNC1 | not yet: Labelize refuses the guide's FNC1 (`_1`) |
| Data Matrix with a GS1 Digital Link URI | ✓ | ✓ | ✓, without a double quote or a backslash | ✓, square | ✓, square |
| QR code with a GS1 Digital Link URI | ✓ | ✓ | ✗ Japanese models only (the guide) | ✓, its module in tenths of a millimetre | ✓ |
| Text below or above the symbol | `^A0`, its capitals at the label's height | dot fonts 1 to 5, their capitals at the nearest height | fonts 1 to 5, their capitals at the nearest height | fonts 0 to 2, their capitals at the nearest height | font 7 with `SETMAG`, its capitals at the nearest height |
| Templates with `{{AI}}` | ✓ | — | — | — | — |
| Checked with | Labelary | Labelize | Labelize | Labelize | Labelize |

What a language cannot print, or what no test has read back, is refused with the reason, never printed wrong; the PDF
or ZPL print it meanwhile. TSPL, EPL2, DPL, PPLA and PPLB at 203 and 300 dpi, and CPCL at 203 dpi, are offered as generic
profiles; a profile of your own takes any language.

**DPL counts from the label's bottom.** A DPL record places a field by its bottom left corner, measured from the
label's bottom left corner in tenths of a millimetre. The studio turns its positions into those, so the printer must
know the label's length: calibrate it to the labels loaded (it senses the gap) before printing. The QR code's module is
also given in tenths of a millimetre; a module that would not print as whole dots is refused, with another size to
choose.

**PPLA and PPLB (Argox).** An Argox printer speaks one of two languages, set on the printer (its display or its
self-test printout says which). Argox's *Programmer's Manual* (49.20002.001, December 2000) gives **PPLA** as
compatible with Datamax's DPL and **PPLB** with Eltron's EPL2, and the same syntax for every command the studio
writes; so a PPLA file is written as DPL's and a PPLB file as EPL2's, and the tests print each in Labelize as DPL or
EPL2 and read every symbol back. PPLA prints what the DPL column says, but no QR code: the manual's bar codes are 20
linear ones, MaxiCode, PDF-417 and Data Matrix. PPLB prints what the EPL2 column says, but no Data Matrix: its only 2D
bar codes are PDF-417 and MaxiCode. Any other refusal is DPL's or EPL2's, said in PPLA's or PPLB's name. PPLA and PPLB
at 203 and 300 dpi are generic profiles (Argox's OS-214 and X-1000+ print at 203 dpi, OS-314 and X-3000+ at 300).
Elgin's printers, and other Argox models, may speak PPLA, PPLB or EPL2: check with the test label.
