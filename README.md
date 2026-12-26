# GS1 Label Studio

[![CI](https://github.com/ricardomelo/gs1-label-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ricardomelo/gs1-label-studio/actions/workflows/ci.yml)
[![Published](https://github.com/ricardomelo/gs1-label-studio/actions/workflows/pages.yml/badge.svg?branch=main)](https://ricardomelo.github.io/gs1-label-studio/)
![GS1 General Specifications 26.0](https://img.shields.io/badge/GS1%20General%20Specifications-26.0-002c6c)
![GS1 Barcode Syntax Engine 1.4.1](https://img.shields.io/badge/GS1%20Barcode%20Syntax%20Engine-1.4.1-002c6c)
![Every symbol read back by ZXing](https://img.shields.io/badge/every%20symbol-read%20back%20by%20ZXing-2e7d32)
![Languages: 6](https://img.shields.io/badge/languages-6-f26334)
![Licence: Apache 2.0](https://img.shields.io/badge/licence-Apache%202.0-blue)

**GS1 barcodes and labels, right by construction, made in your browser.** Say what the code identifies and where it
is scanned: the studio follows the GS1 General Specifications to the symbol, its size, its quiet zones and its human
readable text, reads what it drew back to prove it, and exports it for artwork or for a label printer — one code at a
time, or thousands from a spreadsheet. Nothing you type or upload leaves your computer; it works offline, on a
computer, a tablet or a phone, in English, Brazilian Portuguese, Spanish, French, German and Italian. Free and open
source.

<p align="center">
  <a href="https://ricardomelo.github.io/gs1-label-studio/"><b>Open the studio → ricardomelo.github.io/gs1-label-studio</b></a>
  &nbsp;·&nbsp; <a href="docs/user-guide.md"><b>User guide</b></a>
  &nbsp;·&nbsp; <a href="docs/printing-guide.md"><b>Printing guide</b></a>
  &nbsp;·&nbsp; <a href="docs/README.md"><b>All the manuals</b></a>
</p>

<p align="center">
  <img src="docs/images/guide/editor.png" alt="The editor: what the code identifies on the left, the label redrawn beside it, its exports below" width="820">
</p>

### Why it stands out

- **Right by construction.** It asks what the code identifies and where it is scanned, walks the GS1 decision tree
  (figure 5-68) to the symbol specification table, offers only the symbols that table allows and only the sizes within
  its range, recommends one, and computes or checks every check digit.
- **Paste anything.** A GTIN, an element string with or without brackets, a GS1 Digital Link URI or what a scanner
  types: GS1's own Barcode Syntax Engine reads it, names each Application Identifier and says in plain words what is
  wrong.
- **Proved, not assumed.** Every symbol an export makes is read back by an independent decoder (ZXing) in the tests —
  its symbology identifier and its data —; PDFs are drawn by poppler, EPS by Ghostscript, ZPL printed by Labelary.
  About 3,200 automated tests, each feature naming the tests that prove it ([features](docs/features.md)).
- **For artwork and for printers.** SVG, PNG, PDF and EPS at real size, process black, bar width reduction; ZPL II,
  TSPL, EPL2, DPL, PPLA, PPLB and CPCL with the printer's own barcode commands (not pictures), templates with
  placeholders for systems, printer profiles in whole dots, and the label sent straight to the printer by USB,
  Bluetooth, a serial port or the network.
- **A label of your own.** Barcodes, text with fields from the data, lines, boxes and images placed freely, turned and
  resized, with a grid and rulers; or the GS1 Logistic Label laid out as section 6.6 asks. The work is saved as a file
  and opened again, and the last one is kept in the browser.
- **Thousands at once.** Rows from Excel, CSV or a paste, each checked, fixed in place or skipped; serial numbers and
  SSCCs made for you; a file a row, one PDF, laser label sheets, one ZPL file and a CSV of what was made.
- **Beyond the barcode.** The Check Studio, which says whether a code scanned, photographed or pasted is right; the
  GS1 Logistic Label and templates by segment; the RFID Studio and NFC tags written from a phone; GS1 digital
  signatures and verifiable credentials; `gs1ls`, the same studio from the command line.
- **Private, offline, anywhere.** Everything runs in the page: no server, no account, no upload. After the first visit
  it works without a connection, and installs as an application.

> **Status (December 2026):** release 1.17.0, published at <https://ricardomelo.github.io/gs1-label-studio/>; the
> next version, still being tested, at <https://ricardomelo.github.io/gs1-label-studio/develop/>
> ([releases](https://github.com/ricardomelo/gs1-label-studio/releases), [changelog](CHANGELOG.md),
> [release process](docs/release-process.md)). Every phase of the [backlog](docs/backlog.md) is done but for what waits on
> printers and samples: tests on physical printers (3.9), composite components and non-Latin scripts.

> **Community software.** GS1 Label Studio is maintained by its community, not by GS1 or any GS1 Member Organisation;
> GS1 is a registered trademark of GS1 AISBL. It is provided "as is", without warranties or conditions of any kind
> (Apache License 2.0, sections 7 and 8): check a printed symbol before a production run.

## Everything it does

Every feature, as a tree: from the data you start with to the label in your hand. Open a branch to see its features;
each branch links to the manual's steps and to [features.md](docs/features.md), which names the tests that prove each
feature.

```mermaid
flowchart TB
  subgraph make["Make a code and its label"]
    direction LR
    A["1 The data"] --> B["2 The symbol"] --> C["3 Symbols and layout"] --> D["4 Seeing it"] --> E["5 Labels"]
  end
  subgraph out["Take it out"]
    direction LR
    F["6 Files for artwork"] ~~~ G["7 Label printers"] ~~~ H["8 In bulk"]
  end
  subgraph around["Around it"]
    direction LR
    I["9 Check Studio"] ~~~ J["10 RFID and NFC"] ~~~ K["11 Signatures"] ~~~ L["12 gs1ls"] ~~~ M["13 The application"] ~~~ N["14 Proof"]
  end
  make --> out
  out ~~~ around
```

The same branches as mind maps, one for each part, with their main features:

```mermaid
mindmap
  root((Make a code and its label))
    1 The data
      Paste anything
      Every GS1 key
    2 The symbol
      Assistant
      Decision tree
    3 Symbols and layout
      Linear and 2D
      Human readable text
    4 Seeing it
      Real size
      Scan test
    5 Labels
      Templates
      Logistic label
      Your own design
```

```mermaid
mindmap
  root((Take it out))
    6 Artwork files
      SVG PNG PDF EPS
    7 Label printers
      Seven languages
      Send to printer
    8 In bulk
      Spreadsheets
      Serials and SSCCs
```

```mermaid
mindmap
  root((Around it))
    9 Check Studio
      Camera and scanner
      Reports
    10 RFID and NFC
      EPC
      RFID Studio
    11 Signatures
      JWS and credentials
    12 gs1ls
      Command line and API
    13 The application
      Offline and private
      Six languages
    14 Proof
      Read back by ZXing
```

<details>
<summary><b>1. The data</b> — say what the code identifies, or paste what you have; GS1's own engine checks it</summary>

- **Paste anything**: a GTIN, an element string with or without brackets, a GS1 Digital Link URI, a scanner's output
  with its group separators, or an EPC; **Fill in** splits it into rows. **Example** and **Clear** in one click.
- **Checked by GS1's Barcode Syntax Engine**
  - every Application Identifier named; each error said in plain words, where it is and what to do
  - the engine's release named in the check and in About, and followed every week
- **The key**
  - every GS1 identification key (GTIN, SSCC, GLN, GRAI, GIAI, GSRN, GDTI, GINC, GSIN, CPID, GMN and the rest)
  - its check digit computed, or checked and corrected
  - several keys in one symbol, as the General Specifications allow (an SSCC with the GTIN it contains)
- **Qualifiers and data attributes**
  - every qualifier and attribute the key takes, in one list, each checked as you type
  - written in the element string's order; qualifiers that exclude each other said
  - decimals typed as decimals (weights, prices), dates, names and addresses as written, a person's sex as a word
- **The GS1 Digital Link URI**
  - its domain, its own parameters after the data, each part coloured

→ [User guide, step 1](docs/user-guide.md#3-step-1--what-the-code-identifies) ·
[features](docs/features.md#1-the-data)
</details>

<details>
<summary><b>2. The symbol</b> — where it is scanned decides which symbol, and the standard recommends one</summary>

- **The assistant**, for people new to GS1: what you want to identify and what for, in plain words or as you write it;
  it fills the three steps and gives the artwork's rules, each with its section
- **The guided choice**
  - the GS1 decision tree (figure 5-68) as yes-or-no questions: a retail till, general distribution, healthcare…
  - the symbol specification table (tables 1 to 13), the symbols it allows for this data, one recommended
  - a picture of each choice on a phone; retail rules for GS1 DataBar; logistic units and healthcare
- **Within the rules**: only the sizes the table allows; GS1-128's 48 data characters; **Choose a symbol yourself**
  still within the tables' ranges

→ [User guide, step 2](docs/user-guide.md#4-step-2--where-it-is-scanned) ·
[features](docs/features.md#2-the-symbol)
</details>

<details>
<summary><b>3. Symbols and their layout</b> — every GS1 symbol, sized and laid out as the standard places it</summary>

- **Linear**: EAN-13, EAN-8, UPC-A, UPC-E; ITF-14 with its bearer bars; GS1-128, over several symbols when the data is
  longer than one may carry; the GS1 DataBar family (Omnidirectional, Truncated, Stacked, Limited, Expanded)
- **Two-dimensional**: GS1 DataMatrix; the QR code and the Data Matrix with a GS1 Digital Link URI (one encoding mode
  for the QR code if asked); GS1 QR Code encoded but not offered, GS1 DotCode named
- **The layout**
  - each symbol at its table's X-dimension and bar height, with its quiet zones
  - the human readable text placed and sized as section 4.14 allows: below, above, split; its height; the AI and
    data, the data title, both, or a format of your own
  - the GS1 Digital Link URI as text, if asked; a 2D symbol within 50 mm of the linear one
  - what the symbol is — version, modules, X-dimension, size — written under it

→ [User guide, the label's options](docs/user-guide.md#6-the-labels-options) · [features](docs/features.md#3-symbols-and-their-layout) ·
[layout](docs/features.md#the-layout-and-the-human-readable-text)
</details>

<details>
<summary><b>4. Seeing it</b> — redrawn as you type, at its real size, read back in the browser</summary>

- live preview with zoom; short choices as buttons
- **Real size** between rulers in millimetres, calibrated against a bank card on your screen
- **Scan test**: ZXing reads the drawing back, here in the browser, and says whether it reads as intended

→ [User guide, real size and the scan test](docs/user-guide.md#7-seeing-it-at-real-size-and-the-scan-test) ·
[features](docs/features.md#4-seeing-it)
</details>

<details>
<summary><b>5. Labels</b> — templates by segment, the GS1 Logistic Label, or a label of your own</summary>

- **Templates by segment**: retail, healthcare (medicine for Brazil with ANVISA's registration, a medical device's box
  with its UDI, patients' wristbands for adults, children and newborns, as a wristband printer prints them), food,
  logistics; each studio starts where its people start
- **The GS1 Logistic Label** (section 6.6): A6, A5, 4 × 6 or 6 × 8 inches; From and To, the data titles also in a
  second language, a 2D symbol beside the data; refused when it cannot be right
- **A label of your own**
  - barcodes with every option of the symbol alone; text with fields from the data — `{10}`, a date as
    `{17:DD/MM/YYYY}`, a time, a spreadsheet's column such as `{Produto}`; lines, boxes, images (greys as dots),
    pictograms by segment
  - dragged or moved from the keyboard, resized from a corner, turned by quarter turns, held within the label; a grid
    and rulers
- **The work** saved as a file and opened again, the last one kept in the browser; two labels or two versions compared,
  the differing pixels in red

→ [User guide, the label](docs/user-guide.md#5-step-3--the-label) ·
[the GS1 Logistic Label](docs/user-guide.md#9-the-gs1-logistic-label) · [features](docs/features.md#5-labels)
</details>

<details>
<summary><b>6. Files for artwork</b> — at real size, ready for the press</summary>

- **SVG, PNG** (at a chosen resolution), **PDF** (of several pages) and **EPS**, or all in a zip
- process black (100 % K), bar width reduction, crop marks; file names from the data or a pattern
- each file's options beside its button, a **?** beside each option

→ [User guide, exporting](docs/user-guide.md#8-exporting-the-label) ·
[Printing guide, artwork](docs/printing-guide.md#2-artwork-and-prepress-svg-pdf-eps) ·
[features](docs/features.md#6-files-for-artwork)
</details>

<details>
<summary><b>7. Label printers</b> — the printer's own barcode commands, not pictures, and straight to the printer</summary>

- **Seven languages**, each with its own commands: **ZPL II** (Zebra, with templates of `{{AI}}` placeholders for an
  ERP or a WMS), **TSPL** (TSC and most generic printers), **EPL2**, **DPL** (Datamax, Honeywell), **PPLA** and
  **PPLB** (Argox), **CPCL** (Zebra's portable printers); Citizen, Honeywell, SATO and Godex through the ZPL they
  emulate
- **The dot grid**: printer profiles (language, resolution, width), each module on whole dots within the table's
  range, a test print with a 50 mm ruler
- **Send to printer**
  - by USB, Bluetooth, a serial port, or to a network printer through `gs1ls`
  - copies, or a series with the next serial number or SSCC (in digits, hexadecimal or letters and digits)
  - a finished label (a PDF or an image from another program) laid on the printer's dots, sent only if its barcodes
    still read the same
  - a print log on this device, as CSV
- **Proved**: ZPL printed through Labelary, the other languages through the Labelize emulator, every symbol read back;
  what a language cannot print is refused with the reason, never printed wrong

→ [Printing guide](docs/printing-guide.md) ·
[User guide, the printer](docs/user-guide.md#10-printer-zpl-tspl-epl2-dpl-ppla-pplb-cpcl) ·
[features](docs/features.md#7-label-printers)
</details>

<details>
<summary><b>8. In bulk</b> — thousands of labels from a spreadsheet</summary>

- **Sources**: an Excel workbook, a CSV, rows pasted, or a Google Sheets spreadsheet on the web, read again before each
  run; a patient list
- **Checked**: each column's AI guessed from its header and remembered; cells normalised; every row checked by the
  engine; the validation report with the cell at fault outlined and fixed in place, or the row skipped, as CSV
- **Made for you**: serial numbers and SSCCs in sequence
- **Generated** in the background, with its progress: a file a row named by a pattern, one PDF, laser label sheets
  (Avery or your own), one printer file, and a CSV of what was made

→ [User guide, in bulk](docs/user-guide.md#13-in-bulk-rows-from-a-spreadsheet) · [features](docs/features.md#8-in-bulk)
</details>

<details>
<summary><b>9. The Check Studio</b> — is a code right? Scan it, photograph it or paste it</summary>

- **Ways in**: type or paste; the camera or a picture; a barcode scanner; an NFC tag; an EPC; a label printer's ZPL
  file, its barcodes read from its commands
- **What it checks**
  - the reading against a catalogue of faults: syntax, check digits, the key, values, associations between AIs, the
    GS1 Digital Link URI
  - the code in its context (retail, healthcare, logistics); a tag's EPC; several codes of one item compared; a
    logistic label's GS1-128 symbols taken together
  - a GTIN or a GLN looked up in **Verified by GS1** (a link out)
- **The result**: each fault with what to do; size estimates from a picture (margins, bar height, X-dimension); a
  history with pictures; PDF reports of a reading, an item or a session, and their files; **Share**
- **For verifiers**: a test sheet of 16 symbols at known X-dimensions, and the verifier's results compared with what
  was expected

→ [User guide, the Check Studio](docs/user-guide.md#the-check-studio-is-a-code-right) ·
[features](docs/features.md#9-the-check-studio)
</details>

<details>
<summary><b>10. RFID and NFC</b> — the EPC, the tag's memory, NFC tags written from a phone</summary>

- **The EPC** of every key with a scheme (EPC Tag Data Standard 2.3): its hexadecimal, tag URI and pure identity;
  EPC+ and EPC++ with +AIDC data; GS1's GCP length table loaded in your browser
- **The RFID Studio**: the tag's chip and kind, the reserved bank, the EPC memory block by block; ZPL for an RFID
  printer; many tags at once; a tag read back
- **NFC**: NDEF URI records; an NFC tag written and read back from a phone

→ [User guide, RFID and NFC](docs/user-guide.md#11-rfid-and-nfc-epc-and-nfc-tags) ·
[features](docs/features.md#10-rfid-and-nfc)
</details>

<details>
<summary><b>11. Digital signatures</b> — GS1's signed data and verifiable credentials</summary>

- the code's data signed as the GS1 Digital Signatures guideline asks: JWS with ES256, the key kept in your hands
  (saved keys in the browser)
- security marking workflows; GS1 verifiable credentials

→ [User guide, digital signature](docs/user-guide.md#12-digital-signature-gs1-jws) ·
[features](docs/features.md#11-digital-signatures)
</details>

<details>
<summary><b>12. gs1ls</b> — the studio from the command line and as a local API</summary>

- `gs1ls label`, `check`, `epc` and `bulk`: the same core as the page, in six languages
- `gs1ls print` to a network printer (port 9100); `gs1ls serve`, a local HTTP API described in OpenAPI, which the page
  uses to reach network printers

→ [User guide, from the command line](docs/user-guide.md#19-from-the-command-line-gs1ls) ·
[features](docs/features.md#12-gs1ls)
</details>

<details>
<summary><b>13. The application</b> — private, offline, on any screen, in six languages</summary>

- everything runs in the page: no server, no account, no upload
- works offline after the first visit and installs as an application; a new version found by itself
- on a computer, a tablet held horizontally or a phone (a tab bar, one part at a time); a tour of the studio
- English, Português (Brasil), Español, Français, Deutsch and Italiano; the files made stay in English
- the release at the site's root, the next version under `/develop/`

→ [User guide, the screen at a glance](docs/user-guide.md#2-the-screen-at-a-glance) ·
[features](docs/features.md#13-the-application)
</details>

<details>
<summary><b>14. Proof</b> — every claim tested</summary>

- every symbol each export makes read back by an independent decoder (ZXing): its symbology identifier and its data;
  PDFs drawn by poppler, EPS by Ghostscript, ZPL printed by Labelary
- about 3,200 automated tests — the core's, the page's, `gs1ls`'s and the browser tests on a computer, a tablet and a
  phone — each feature naming the tests that prove it
- conformance to each standard, section by section, with its evidence

→ [Features](docs/features.md) · [Conformance](docs/conformance.md) · [Inventory of tests](docs/test-inventory.md)
</details>

---

## A tour of the studio

In the studio itself, **Tour** in the header (**Take the tour** in *More* on a phone or a tablet) points these out one at
a time. → [User guide, the tour](docs/user-guide.md#the-tour)

### 1. Say what the code identifies — or paste what you have

<p align="center">
  <img src="docs/images/guide/identify.png" alt="Step 1: a GTIN with its batch, expiry date, serial number and net weight, each checked" width="300">
  &nbsp;
  <img src="docs/images/guide/identify-error.png" alt="A scanner's output pasted: the day 00 of a date explained by the Syntax Engine" width="300">
</p>

Choose the key — every GS1 identification key, GTIN, SSCC, GLN, GRAI and the rest — and add its qualifiers (batch,
serial, variant…) and data attributes (expiry, weight, price…) from one list, each checked as you type; decimals are
typed as decimals and written as the AI asks. Or paste anything and press **Fill in**: an element string, a GS1
Digital Link URI, a scanner's output with its group separators. Several keys in one code (an SSCC with the GTIN it
contains), and the GS1 Digital Link URI's own parameters, are offered as the General Specifications allow them.
→ [User guide, step 1](docs/user-guide.md#3-step-1--what-the-code-identifies)

### 2. Where is it scanned? The symbol the standard recommends

<p align="center">
  <img src="docs/images/guide/guided-choice.png" alt="Step 2: questions of the GS1 decision tree, the symbol specification table and the symbols it allows" width="300">
  &nbsp;
  <img src="docs/images/guide/label-ean13-qr.png" alt="The EAN-13 with a QR code carrying a GS1 Digital Link URI beside it, from table 1" width="480">
</p>

A few yes-or-no questions — a retail till? general distribution? a regulated healthcare item? — lead to the GS1 symbol
specification table, the symbols it allows for this data, and the one it recommends, drawn at once: here an EAN-13 for
the till with a QR code carrying a GS1 Digital Link URI beside it. **Choose a symbol yourself** offers every symbol,
still within the tables' ranges. → [User guide, step 2](docs/user-guide.md#4-step-2--where-it-is-scanned)

New to GS1? The **Assistant** asks in plain words what you want to identify and what for — a product for shops or a
marketplace, a QR code that opens your website, a medicine, a pallet — or reads the need as you write it, then fills the
three steps and says the rules for the artwork, each with its section of the General Specifications.
→ [User guide, the assistant](docs/user-guide.md#the-assistant)

### 3. The label at its real size, read back in the browser

<p align="center">
  <img src="docs/images/guide/real-size.png" alt="The label at real size between rulers in millimetres" width="560">
</p>

The label is redrawn as you type, with what it is — version, modules, X-dimension, size — written under it. **Real
size** draws it between rulers in millimetres, calibrated against a bank card on your screen; **Scan test** reads it
back with ZXing, here in the browser, and says whether it reads as intended.
→ [User guide, real size and the scan test](docs/user-guide.md#7-seeing-it-at-real-size-and-the-scan-test)

### 4. Every GS1 symbol, laid out as the standard places it

<p align="center">
  <img src="docs/images/guide/itf14.png" alt="ITF-14 with its bearer bars and its digits, at table 2's sizes" width="400">
  &nbsp;
  <img src="docs/images/guide/gs1-128-stack.png" alt="GS1-128 over two symbols, each with its human readable text" width="400">
</p>

EAN-13, EAN-8, UPC-A, UPC-E, ITF-14 with its bearer bars, GS1-128 (over several symbols when the data is longer than
one may carry), the GS1 DataBar family, GS1 DataMatrix, and the QR code and Data Matrix with a GS1 Digital Link URI —
each at its table's sizes and bar height, its human readable text placed and sized as section 4.14 allows. And the
**GS1 Logistic Label** for an SSCC, in A6, A5, 4 × 6 or 6 × 8 inches.
→ [User guide, the label's options](docs/user-guide.md#6-the-labels-options) ·
[the GS1 Logistic Label](docs/user-guide.md#9-the-gs1-logistic-label)

### 5. A label of your own, or the GS1 Logistic Label

<p align="center">
  <img src="docs/images/guide/designer.png" alt="A label of one's own: a QR code, GS1-128, text with a field, a box, a line, an image and a turned text placed on a 150 × 90 mm label" width="420">
  &nbsp;
  <img src="docs/images/guide/logistic-label.png" alt="The GS1 Logistic Label in A5: From and To, the data titles and their content, a QR code beside them, two GS1-128 symbols" width="420">
</p>

**A label of my own** places barcodes, text blocks, lines, boxes and images on a label of any size: each dragged or
moved from the keyboard, turned by quarter turns and resized from its corner, held within the label, a barcode only
to the sizes its scanning environment allows. Text takes fields from the data — `{10}`, a date as `{17:DD/MM/YYYY}`, a
spreadsheet's column such as `{Produto}` — so every row in bulk gets its own label; a grid and rulers help to line
things up. The **GS1 Logistic Label** lays out an SSCC's label as section 6.6 asks, in A6, A5, 4 × 6 or 6 × 8 inches,
its data titles also in a second language. **Save** keeps the work as a file to open again.
→ [User guide, a label of one's own](docs/user-guide.md#a-label-of-ones-own-barcodes-text-lines-boxes-and-images-placed-freely) ·
[saving the work](docs/user-guide.md#saving-the-work-and-opening-it-again)

### 6. Files for artwork, print files for label printers

<p align="center">
  <img src="docs/images/guide/printer.png" alt="Printer (ZPL, TSPL, EPL2, DPL, PPLA, PPLB, CPCL): a printer profile, the module in whole dots within the table's range, a test print" width="560">
</p>

**SVG, PNG, PDF and EPS** at real size for artwork, in process black, with a bar width reduction for the press and crop marks if asked;
**ZPL II** for thermal printers with the printer's own barcode commands, every one checked by printing it through
Labelary and reading it back; **TSPL**, **EPL2**, **DPL**, **PPLA**, **PPLB** and **CPCL** the same way through the
Labelize emulator; ZPL templates with placeholders for an ERP or a WMS; printer profiles that put each module on whole
dots; **Send to printer** by USB, Bluetooth, a serial port or the network, copies and series, and a print log.
→ [Printing guide](docs/printing-guide.md)

### 7. Thousands of labels from a spreadsheet

<p align="center">
  <img src="docs/images/guide/bulk-report.png" alt="In bulk: the validation report, the cell at fault outlined and fixed in place" width="260">
  &nbsp;
  <img src="docs/images/guide/generate.png" alt="Generate in bulk: a file a row by a name pattern, one PDF, label sheets, one ZPL file" width="540">
</p>

**In bulk** takes an Excel workbook, a CSV or rows pasted from a spreadsheet; guesses each column's AI from its header
and remembers it; checks every row, with the cell at fault outlined and fixed in place, or the row skipped; makes serial
numbers or SSCCs for you; and generates every label in one zip — a file a row named by a pattern, one PDF, laser label
sheets (Avery or your own), one ZPL file and a CSV of what was made — in the background, with its progress.
→ [User guide, in bulk](docs/user-guide.md#13-in-bulk-rows-from-a-spreadsheet)

### 8. RFID, NFC and digital signatures

<p align="center">
  <img src="docs/images/guide/epc.png" alt="RFID and NFC: the EPC of an SGTIN-198 as hexadecimal, tag URI, pure identity and the links for NFC" width="420">
  &nbsp;
  <img src="docs/images/guide/signature.png" alt="Digital signature: a JWS of the code's data, a security marking's code taken out, verified" width="420">
</p>

The key's **EPC** as the EPC Tag Data Standard encodes it, for RFID and NFC tags, with GS1's GCP length table loaded in
your browser; an **NFC tag** written and read back from a phone; a **GS1 digital signature** of the code's data (the
GS1 Digital Signatures guideline) and GS1 verifiable credentials, the key kept in your hands.
→ [User guide, RFID and NFC](docs/user-guide.md#11-rfid-and-nfc-epc-and-nfc-tags) ·
[digital signature](docs/user-guide.md#12-digital-signature-gs1-jws)

### 9. On a computer, a tablet or a phone — in six languages

<p align="center">
  <img src="docs/images/guide/phone-data.png" alt="On a phone: Data, with the live preview at the top and the tab bar at the bottom" width="180">
  <img src="docs/images/guide/phone-label.png" alt="On a phone: Label" width="180">
  <img src="docs/images/guide/phone-export.png" alt="On a phone: Export" width="180">
  &nbsp;
  <img src="docs/images/guide/tablet.png" alt="On a tablet held horizontally: a rail, step 1, and the label beside it" width="400">
</p>

On a phone, one part at a time — Data, Scan, Label, Export, More — chosen in a tab bar at the bottom, as phone apps
do; on a tablet held horizontally, a rail with the label always beside you; on a computer, everything at once. English,
Português (Brasil), Español, Français, Deutsch and Italiano, in the browser's language from the first visit.
→ [User guide, the screen at a glance](docs/user-guide.md#2-the-screen-at-a-glance)

---

## The manuals

Everything the studio does, step by step, with screenshots — written for people who make barcodes and labels, people
who print them, and people who build on the studio. The index by reader: [docs/README.md](docs/README.md).

| Manual | For | What it holds |
|---|---|---|
| **[User guide](docs/user-guide.md)** | anyone making barcodes and labels | every task, step by step: [the screen](docs/user-guide.md#2-the-screen-at-a-glance) · [what the code identifies](docs/user-guide.md#3-step-1--what-the-code-identifies) · [where it is scanned](docs/user-guide.md#4-step-2--where-it-is-scanned) · [the label](docs/user-guide.md#5-step-3--the-label) and [its options](docs/user-guide.md#6-the-labels-options) · [real size and the scan test](docs/user-guide.md#7-seeing-it-at-real-size-and-the-scan-test) · [exporting](docs/user-guide.md#8-exporting-the-label) · [the GS1 Logistic Label](docs/user-guide.md#9-the-gs1-logistic-label) · [printer profiles and languages](docs/user-guide.md#10-printer-zpl-tspl-epl2-dpl-ppla-pplb-cpcl) · [RFID and NFC](docs/user-guide.md#11-rfid-and-nfc-epc-and-nfc-tags) · [digital signatures](docs/user-guide.md#12-digital-signature-gs1-jws) · [in bulk](docs/user-guide.md#13-in-bulk-rows-from-a-spreadsheet), [the validation report](docs/user-guide.md#14-in-bulk-the-validation-report), [sequences and generating](docs/user-guide.md#15-in-bulk-sequences-and-generating-every-label) · [shortcuts worth knowing](docs/user-guide.md#16-shortcuts-worth-knowing) · [messages and what to do](docs/user-guide.md#17-messages-and-what-to-do) · [glossary](docs/user-guide.md#18-glossary) |
| **[Printing guide](docs/printing-guide.md)** | people who print | [which file for which printing](docs/printing-guide.md#1-which-file-for-which-printing) · [artwork and prepress](docs/printing-guide.md#2-artwork-and-prepress-svg-pdf-eps) · [laser printers and label sheets](docs/printing-guide.md#3-office-and-laser-printers-pdf-and-label-sheets) · [thermal printers and ZPL](docs/printing-guide.md#4-thermal-label-printers-zpl) · [ZPL templates for systems](docs/printing-guide.md#5-zpl-templates-for-systems) · [checking a printed symbol](docs/printing-guide.md#6-checking-a-printed-symbol) · [what ZPL refuses, and why](docs/printing-guide.md#7-what-zpl-refuses-and-why) · [TSPL, EPL2, DPL, PPLA, PPLB and CPCL](docs/printing-guide.md#8-tspl-epl2-dpl-ppla-pplb-and-cpcl) |
| [Features](docs/features.md) | anyone checking what it does | every feature, the commit that brought it and the tests that prove it |
| [Conformance](docs/conformance.md) | quality and standards people | each standard, section by section: what is done, what is not, and the evidence |
| [Developer guide](docs/developer-guide.md) | developers | architecture, every module, the tests, how to extend |
| [The core's API reference](docs/core-api.md) | integrators | every name `@gs1-label-studio/core` exports |
| [Third-party licences](docs/third-party.md) | anyone reusing it | what the studio is made of, and why nothing restricts commercial use |
| [Backlog](docs/backlog.md) · [Inventory of tests](docs/test-inventory.md) · [History](docs/history.md) · [Changelog](CHANGELOG.md) · [Release process](docs/release-process.md) | maintainers | every item of the work by phase; every test by area; how the project grew; every change; how a release is made |

## Development

Requires Node.js 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev          # the web application on http://localhost:5173
pnpm check        # typecheck, tests and build — what CI runs
pnpm --filter @gs1-label-studio/web e2e          # browser tests on a desktop, a phone and a tablet, after pnpm build
pnpm --filter @gs1-label-studio/web screenshots  # the manuals' screenshots, after pnpm build
node scripts/metrics.mjs   # development indicators (docs/metrics/README.md)
```

Some tests run programs outside Node: poppler's `pdftoppm` and Ghostscript (`apt-get install poppler-utils
ghostscript`); the ZPL printed through Labelary only with `LABELARY=1`. The [developer guide](docs/developer-guide.md)
says more.

| Path | What |
|---|---|
| `packages/core` | GS1 encoding, geometry, printer dot grid, exporters; no user interface; runs in browser and Node |
| `apps/web` | the web application (React + Vite); `src/locales/` its languages, `test/` their test |
| `docs/adr` | architecture decision records |
| `docs/metrics` | development and management indicators, from day one |
| `scripts` | project tools: `metrics.mjs`, `inventory.mjs` and `api-reference.mjs` (ADR 0005); `syntax-engine.mjs` makes the dictionary and the engine's messages from a Syntax Engine release (0.6); `release.mjs` writes a release's version and cuts the CHANGELOG (0.4); `resolver-reference/golden.py` writes the resolver's answers as test fixtures (ADR 0004) |
| `.github/workflows` | `ci.yml` (checks, Labelary and the browser tests), `pages.yml` (publication of main at the root and develop under `/develop/`), `release.yml` (a tag's GitHub release), `docs.yml` (the documents' test), `syntax-engine.yml` (a new Syntax Engine release, every Monday) |

## Backlog

Every item of the work, by phase, with what was asked, how it was done and where it stands: **[docs/backlog.md](docs/backlog.md)**.
Every phase is done but for what waits on printers and samples: tests on physical printers (3.9), non-Latin scripts
and a verifier's own export.

## Licence

[Apache License 2.0](LICENSE). Uses [bwip-js](https://github.com/metafloor/bwip-js) (MIT), GS1's
[Barcode Syntax Engine](https://github.com/gs1/gs1-syntax-engine) (`gs1encoder`, Apache-2.0),
[opentype.js](https://github.com/opentypejs/opentype.js) (MIT), [node-qrcode](https://github.com/soldair/node-qrcode) (MIT, for a QR code in one encoding mode) and the Liberation Sans font (SIL Open Font License,
`packages/core/assets/fonts/OFL.txt`); the EPC schemes derived from GS1's EPC Tag Data Translation artefacts;
[zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT) for the editor's scan test and the tests; for tests,
[resvg-js](https://github.com/yisibl/resvg-js) (MPL-2.0), [epc-tds](https://github.com/sergiss/epc-tds) (MIT), [Playwright](https://playwright.dev) (Apache-2.0) and
poppler's `pdftoppm` (GPL-2.0) and Ghostscript (AGPL-3.0), both run as separate programs. The full list, with versions:
[third-party licences](docs/third-party.md); the studio's About lists them too.
