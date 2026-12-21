# Developer guide

How GS1 Label Studio is built: its parts, its source files, how a label is made from what a person types, the tests
and how to extend it. Read [CLAUDE.md](../CLAUDE.md) for the working rules (language, commits, tests), then the
[architecture decision records](README.md#architecture-decision-records). Every exported name of the core is in the
[core's API reference](core-api.md); every test in the [inventory](test-inventory.md).

## Contents

1. [Architecture](#1-architecture)
2. [Repository layout](#2-repository-layout)
3. [Getting started](#3-getting-started)
4. [How a label is made](#4-how-a-label-is-made)
5. [The core (`packages/core`)](#5-the-core-packagescore)
6. [The web application (`apps/web`)](#6-the-web-application-appsweb)
7. [What the browser keeps](#7-what-the-browser-keeps)
8. [Continuous integration and publication](#8-continuous-integration-and-publication)
9. [Tests](#9-tests)
10. [Documents and indicators](#10-documents-and-indicators)
11. [How to extend](#11-how-to-extend)
12. [Conventions](#12-conventions)

## 1. Architecture

A static web application; everything runs in the browser ([ADR 0001](adr/0001-browser-first-architecture.md)):

```
apps/web (React 19 + Vite)          packages/core (TypeScript, no user interface)
┌───────────────────────────┐       ┌──────────────────────────────────────────────────────────┐
│ App.tsx — state, steps    │──────▶│ syntax.ts      GS1 Barcode Syntax Engine (WebAssembly)   │
│ IdentifyCard  step 1      │       │ identify.ts    key, qualifiers, attributes → data        │
│ ScanCard      step 2      │       │ guide.ts       decision tree, carriers, recommendation   │
│ Assistant     the dialog  │       │ assistant.ts   scenarios, questions, keywords, rules     │
│ LabelCard     step 3      │       │ specifications.ts / environments.ts  sizes by table      │
│ BulkCard, GeneratePanel   │       │ encode.ts      bwip-js, node-qrcode → geometry           │
│ PrinterSection, EpcSection│       │ layout.ts, gs1128.ts, logistic.ts, hri.ts  the label     │
│ SignSection, NfcWriter    │       │ svg/png/pdf/eps/zip/zpl/tspl/epl.ts  exporters           │
│ generate.worker.ts ───────┼──────▶│ batch.ts       every row from one design                 │
│ scan.ts (zxing-wasm)      │       │ epc.ts, gcp.ts, ndef.ts, sign.ts  RFID, NFC, signatures  │
└───────────────────────────┘       └──────────────────────────────────────────────────────────┘
```

- **The core** holds every GS1 rule, encoder and exporter. It runs in the browser, in a Web Worker and in Node 22 (the
  tests), so a command line or an HTTP API could use it later (backlog 5.1).
- **The web application** holds state and screens only; it calls the core and downloads what the core writes.
- **No server**: the product data never leaves the computer; GitHub Pages serves the files; a service worker keeps them
  for offline use.
- **One source per rule**: GS1's Syntax Engine for AI syntax and associations, the General Specifications' tables
  for sizes ([ADR 0003](adr/0003-product-scope-and-ux.md)), the resolver's code for what it already did
  ([ADR 0004](adr/0004-port-of-the-resolver-label-studio.md)), the printer's commands for ZPL
  ([ADR 0002](adr/0002-printer-output.md)).

## 2. Repository layout

| Path | What |
|---|---|
| `packages/core/src/` | The core's modules (section 5); `index.ts` exports its API |
| `packages/core/src/data/` | `gs1_dictionary.json` (the GS1 Barcode Syntax Dictionary as the resolver read it, release 1.4.1) `epc_schemes.json` (the EPC schemes derived from GS1's Tag Data Translation artefacts) and `data_titles.json` (the data titles in Portuguese, Spanish, French, German and Italian for the GS1 Logistic Label, keyed by the English title, an AI in brackets where one title has two meanings; drafts by Claude) |
| `packages/core/assets/fonts/` | Liberation Sans (SIL Open Font License), for the human readable text as outlines |
| `packages/core/test/` | Vitest tests (`*.test.ts`), helpers (`files.ts`, `font.ts`, `png.ts`, `resolver.ts`) and fixtures |
| `packages/core/test/fixtures/resolver/` | The resolver's own answers, written by `scripts/resolver-reference/golden.py` |
| `packages/core/test/fixtures/bulk/` | The test workbooks (`products.xlsx`, `times.xlsx` with dates and times, a harvest period and cells of a time alone) and the scripts that write them |
| `apps/web/src/` | The application (section 6) |
| `apps/web/e2e/` | Playwright browser tests of the editor |
| `apps/web/test/` | Vitest unit tests of the web application: its languages |
| `packages/cli/` | `gs1ls`, the command line (ADR 0009): `src/commands.ts` (each command a thin layer over the core), `src/main.ts` (arguments, files, exit status), `src/serve.ts` (`gs1ls serve`, the local HTTP API over the same commands), `src/openapi.ts` (its OpenAPI document), `src/print.ts` (`gs1ls print` and `/v1/print`: a file to a printer's raw port, ADR 0011); `gs1ls check --zpl` and `gs1ls test-sheet --compare` in `src/commands.ts` and `src/main.ts`, `src/lang.ts` and `src/locales.json` (`--lang`: the page's catalogues and the command line's own labels), `vite.config.ts` (the bundle `dist/gs1ls.mjs`, the HRI font beside it), `test/` (its commands from the sources and from the bundle, every symbol read back) |
| `apps/web/screenshots/` | The user guide's screenshots, written to `docs/images/guide/` |
| `apps/web/offline.ts` | The Vite plugin that writes the service worker |
| `apps/web/public/` | Web app manifest and icons |
| `docs/` | The documents ([index](README.md)); `docs/adr/` the decisions; `docs/metrics/` the indicators |
| `scripts/metrics.mjs` | Development indicators |
| `scripts/inventory.mjs` | The inventory of tests (`docs/test-inventory.*`) |
| `scripts/api-reference.mjs` | The core's API reference (`docs/core-api.md`) |
| `scripts/syntax-engine.mjs` | The dictionary and the engine's messages made from a GS1 Barcode Syntax Engine release (section 11) |
| `scripts/resolver-reference/golden.py` | Runs the resolver's Python and writes its answers as fixtures |
| `.github/workflows/` | `ci.yml` (checks), `pages.yml` (publication), `docs.yml` (the documents' test), `syntax-engine.yml` (a new Syntax Engine release, section 8) |

## 3. Getting started

Node.js 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev                       # the application on http://localhost:5173
pnpm check                     # typecheck, tests and build — run before every push
pnpm --filter @gs1-label-studio/web e2e   # browser tests, after pnpm build (Playwright 1.63.0)
```

Some tests need programs outside Node: poppler's `pdftoppm` (PDFs drawn and read back) and Ghostscript (EPS); install
them with `apt-get install poppler-utils ghostscript`. The ZPL tests through Labelary run only with `LABELARY=1`
(behind a proxy also `NODE_USE_ENV_PROXY=1`):

```bash
cd packages/core && NODE_USE_ENV_PROXY=1 LABELARY=1 npx vitest run test/labelary.test.ts
```

## 4. How a label is made

1. **Input.** `syntaxEngine()` loads the GS1 Barcode Syntax Engine (`gs1encoder`, WebAssembly) once.
   `SyntaxEngine.parse()` takes whatever was pasted and returns a `ParsedInput` (each AI with its data title, the
   element string, the GS1 Digital Link URI) or an `InputError` with the characters at fault marked. `fieldsOf()` turns
   it into the editor's `Identification`: key, value, qualifiers, attributes, parameters.
2. **Identification.** As the person types, `identify(engine, id, stem)` writes the element string (`elementStringOf`:
   qualifiers in path order, decimal families and percent-encoded names resolved by `attributes.ts`' `resolveAttribute`), has the engine check it, and appends the
   URI's own parameters (`withParameters`). `checkKeyValue` and `checkDigitProblem` check digits on the row.
3. **Where it is scanned.** `walk(key, answers)` follows figure 5-68 to a leaf — a section 2 application with its
   symbol specification table; `guidance(leaf, identified)` lists the carriers in the standard's order and recommends
   one, using `carries()` (what each symbol can carry, GS1-128's 48 characters included). `specificationFor()` gives
   the table's row (X-dimension range, bar height, quiet zones).
4. **The design.** The editor's choices become a `LabelDesign` (symbol, size, text, version, error level, bearer bars,
   bar width reduction, text position and height, GS1-128 starts, QR mode, logistic label).
5. **The label.** `labelFor(identified, design, font)` derives the data the symbol carries (`dataFor`), builds
   `LabelOptions` and lays them out: `layoutLabel()` places the symbol (encoded by `encode()` through bwip-js, or
   node-qrcode for one QR mode), its quiet zone, the text as glyph outlines (`HriFont`), an EAN/UPC beside it, or the
   stacked GS1-128 symbols (`gs1128.ts`), the GS1 Logistic Label (`logistic.ts`) or a label of one's own (`design.ts`). The `Layout` is
   format-independent: rectangles, modules and paths in millimetres.
6. **Exports.** Every format draws the same `Layout`: `labelSvg`, `labelPng`/`pngAt`, `labelPdf`/`pdfDocument`,
   `labelEps`, `labelZip`. A printer language is different — the printer draws the symbol — so `zplOptionsFor(drawn,
   design, dpi, dots)` places it in dots and `printLabel(language, …)` writes it with that language's commands:
   `zplLabel`/`zplTemplate`/`zplTestLabel`, `tsplLabel`/`tsplTestLabel` or `eplLabel`/`eplTestLabel`.
7. **Checking.** `expectedReads(options)` says what a reader should give back for each symbol; the scan test and the
   tests compare ZXing's reading with it.
8. **In bulk.** `parseTableFile`/`parseDelimited` read the rows, `guessMapping` maps columns to AIs, `checkRows` makes
   each row an `Identification` and checks it, `applyEdits`/`rowStatus` apply the report's fixes and skips, and
   `generateBatch(rows, request, font, progress)` draws every row with `labelFor` in a Web Worker and zips the files,
   PDF, sheets, ZPL and `generated.csv`.

## 5. The core (`packages/core`)

Each module, in the order of the flow above. 
### Input and identification

| Module | What it does |
|---|---|
| `syntax.ts` | The Syntax Engine: `SyntaxEngine.parse`, `dataFor` (what each symbol carries: the GTIN in its length, the element string, the URI), `zeroSuppress` (UPC-E), `encodedCount` (the caption's characters, FNC1 and separators) |
| `elementString.ts` | Bracketed element strings into AIs and values; `hasPredefinedLength` |
| `checkDigit.ts` | The GS1 check digit |
| `dictionary.ts` | The resolver's dictionary file: keys, qualifiers in path order, exclusive qualifier sets, AIs with their formats; `primaryKeys`, `isDigitalLinkKey`; a percent-encoded value (`percentEncode`, `percentDecode`); ISO/IEC 5218's code from a word in six languages (`isSexCode`, `sexCode`); `SYNTAX_ENGINE` (the engine's release and its dictionary's date, which the screen and the files made name) |
| `attributes.ts` | Data attributes as the resolver offered them, decimal families (310n, 392n…) and their conversion, a percent-encoded AI's text with + and %XX and (7252)'s word as its digit (`resolveAttribute`); dates with day zero |
| `identify.ts` | `Identification` → `Identified`: `identify`, `elementStringOf`, `fieldsOf`, `rowsOf`/`splitRows` (one list of qualifiers and attributes), `OTHER_KEYS` (the pairings of 4.13), `parametersProblem`, `withParameters`, `uriParameters` |

### Where it is scanned

| Module | What it does |
|---|---|
| `specifications.ts` | Every row of the symbol specification tables 1 to 13 (General Specifications 26.0, 5.12.3); `specificationFor`, `specSizesFor`, `baseX`, `minimumBarHeight` |
| `environments.ts` | The resolver's scanning environments (its `label.py`), sizes and checks; `environmentsFor` a key |
| `guide.ts` | `TREE`, `QUESTIONS`, `walk` (figure 5-68), `guidance` and `carries` (section 2's carriers), `gs1128DataCharacters` |
| `assistant.ts` | The assistant for first-time users (6.10, ADR 0006): `ASSISTANT_QUESTIONS`, `assistantSteps` and `nextAssistantStep` (the screens for the answers given), `assistantOutcome` (the key with example values, step 2's answers — never a symbol of its own but the EAN-13 and QR code pair a table allows in addition —, the URI's domain, a GS1 Logistic Label, the rules with their sections), `readNeed` (a sentence read by keywords in six languages) |

### Symbols and the label

| Module | What it does |
|---|---|
| `symbologies.ts` | The symbologies: id, name, bwip-js encoder, symbology identifier |
| `encode.ts` | `encode()` through bwip-js `raw()` → `SymbolGeometry` (bars or a module matrix); one QR mode through node-qrcode (`QR_MODES`, `qrModeProblem`); a cache of recent symbols |
| `linear.ts` | EAN/UPC as the resolver encoded them: guard bars, digits, quiet zones (`encodeLinear`, `symbolFor`) |
| `layout.ts` | `layoutLabel` (the resolver's `_layout` and `_place_linear`, and `layoutBars` for symbols sized by their table's row), `labelSvg`, the text's position and height, bar width reduction, ITF-14's bearer bars |
| `gs1128.ts` | `splitGs1128` and `dataCharacters` (48 data characters and 165.10 mm a symbol); the stack is laid out by `layout.ts` |
| `logistic.ts` | `logisticLabel`: the GS1 Logistic Label as one `Layout` (6.6), its data titles also in a second language (`secondTitle`), a percent-encoded name in the middle block as people read it |
| `design.ts` | `designLabel`: a label of one's own, barcodes, text blocks, lines, boxes and images placed on a page, each barcode, text block and image turned or not (`turnedRect`), as one `Layout` (backlog 4.2) |
| `picture.ts` | `pictureOf`, `pictureBitmap`, `resample`, `bitmapRects`, `turnedPicture`: an image as a one-bit picture, at a printer's dots, as rectangles, turned |
| `pictograms.ts` | `PICTOGRAMS`, `PICTOGRAM_SEGMENTS`, `pictogramContours`: the pictograms a label of one's own may carry, by segment (backlog 6.13): letters in cells (ISO 15223-1's UDI, LOT, STERILE EO…) or drawings of the studio's own after ISO 7000 and Directive 76/211/EEC, as contours filled by the nonzero rule (`Layout.shapes`), an image at the printer's dots |
| `hri.ts` | `HriFont`: Liberation Sans through opentype.js, contours drawn as fontTools does, glyph points cached |
| `hriFormat.ts` | `hriText`, `hriJoiner`, `checkHriPattern`, `dataTitle`, `secondTitle`: how the human readable text writes an element string, the AI in parentheses, data titles in six languages, both (figure 4-8) or a pattern of one's own (backlog 6.11); the layout and every printer language take it |
| `dates.ts` | `formatDate`, `DATE_FORMATS`, `MONTH_NAMES`: a YYMMDD date (or YYYYMMDD, with its time) in a format of DD, MM, MMM, YY, YYYY, hh, mm and ss, for a text field and the human readable text |
| `pyformat.ts` | `pyFixed`: Python's `%.3f` with ties to even, so the SVG equals the resolver's |
| `translate.ts` | `translator`, `localeFor`, `fillText`, `LOCALE_TAGS`: texts in another language from the page's catalogues (exact, then the messages' templates, a hint part by part), shared by the page and `gs1ls --lang` (backlog 5.1 d, moved from the page) |
| `scan.ts` | `expectedReads`: the symbology identifier and data each symbol of a label should read as |

### Exports

| Module | What it does |
|---|---|
| `svg.ts`, `raster.ts` | The bare symbol as SVG; geometry to a bitmap (graphic fields and tests) |
| `png.ts` | `labelPng` (12 pixels a module, pHYs dpi), `pngAt` (300/600/1200 dpi), text rasterised from the outlines |
| `pdf.ts` | `labelPdf` (the resolver's `render_pdf` operators) and `pdfDocument` (several pages), DeviceCMYK |
| `eps.ts` | `labelEps`: the PDF's content stream under a PostScript prolog |
| `zip.ts`, `deflate.ts` | `labelZip` with its README; deflate through Compression Streams |
| `dots.ts` | `snapToDots`, `dotsWithin`: the printer's dot grid |
| `zpl.ts` | `zplLabel`, `zplTemplate`, `fillTemplate`, `zplTestLabel`, `gs1128FieldData` (mode N, FNC1, code sets), graphic fields in stripes and in ZPL's ASCII compression, `zplPage` (a label of one's own, its turned fields: `zplTurnedField`) |
| `printers.ts` | What every printer language shares: `PrintSymbolOptions`, `PrintLabelOptions`, `PrinterUnsupportedError`, `PrintFile` (text, or bytes where EPL2's `GW` carries an image) with `printFileBytes` and `joinPrintFiles`, the text lines around a symbol (`textLines`), the bitmap font nearest a height |
| `tspl.ts`, `epl.ts`, `dpl.ts` | TSPL/TSPL2, EPL2 and DPL with the printer's commands (`tsplLabel`, `eplLabel`, `dplLabel` and their test labels; a label of one's own with `tsplPage` and `eplPage`, a fixed-pitch font fitted to a line's capitals and width by `fittingFont` in `printers.ts`); DPL's positions in tenths of a millimetre from the label's bottom left corner; what Labelize does not read back refused |
| `argox.ts` | Argox's PPLA and PPLB (`pplaLabel`, `pplbLabel`, their test labels and pages, `pplbLogisticLabel`): the DPL and EPL2 writers' files, refusing what Argox's manual lacks and saying DPL's or EPL2's refusals in PPLA's or PPLB's name |
| `printFile.ts` | `PRINTER_LANGUAGES` (name, extension, printers, how checked, templates), `printLabel` and `printTestLabel` by language |
| `printer.ts` | `GENERIC_PROFILES`, `profileProblem`, `moduleChoice`, `printWidthProblem` |

### In bulk

| Module | What it does |
|---|---|
| `table.ts` | `parseDelimited` (RFC 4180, delimiter detected), `parseXlsx` (the workbook's zip and XML), `parseTableFile` |
| `bulk.ts` | `guessColumn`/`guessMapping`, `normaliseCell` (dates, names with + and %XX, (7252)'s word as its digit), `rowIdentification`, `checkRows` (columns at fault, hints) |
| `report.ts` | `CellEdits`, `applyEdits`, `editCell`, `rowStatus`, `reportCounts`, `reportCsv`, `correctedCsv` |
| `sequence.ts` | `sequenceValues`, `ssccFor`, `sequenceProblem`, `sequenceTable`, `withSequence` (at most `MAX_SEQUENCE` rows) |
| `sheets.ts` | Avery sheets with centred margins, `sheetProblem`, `fitsSheet` |
| `batch.ts` | `LabelDesign`, `labelFor`, `zplOptionsFor`, `patternName`, `generateBatch` (its print file in the profile's language), `upperCaseDomain` |

### RFID, NFC and signatures

| Module | What it does |
|---|---|
| `epc.ts` | Every EPC scheme for a key (the resolver's `epc.py`, schemes loaded lazily, BigInt), hexadecimal in 16-bit words, base 64, tag and pure identity URIs, NFC links |
| `epcPlus.ts` | `encodeEpcPlus`, `decodeEpcPlus`: the '+' and '++' EPC schemes of TDS 2.x (backlog 6.7), the key four bits a digit (no company prefix length), six encodings for a serial, the DSGTIN's date, the '++' hostname with TDS's optimisation tables (`data/epc_hostname.json`); hexadecimal in 16-bit words |
| `gcp.ts` | `GcpTable`: GS1's GCP length table read without a DOM, kept compact |
| `epcChoices.ts` | `epcOf`, `epcBits`, `bankFor`, `tagFor`, `EPC_CHOICES`: the EPC with the person's choices (backlog 5.1 b, moved from the page), shared by the editor's card, the RFID Studio and `gs1ls epc`; its reasons in English |
| `check.ts` | `check`: the Check Studio's check of one reading (backlog 7.1 b to d, ADR 0007): the carrier (group A), the named repairs, every element string through the Syntax Engine alone and then the whole message, the structure (group B), then the own rules of `checkValues.ts` and `checkUri.ts`; each finding with its code, severity, the reading's bytes, the AI, the engine's message, what explains it and the data made right; what could not be assessed |
| `checkContext.ts` | `contextRules`, `symbolsOf`, `isTwoD`, `isPointOfSaleLinear`, `CONTEXT_CODES`: the Check Studio's checks of the reading context (group F, 7.1 d): the symbol against the context's specification table with the symbols allowed for the data, recommended first as step 2 of the Label Studio lists them (`guidance()`), a 2D symbol alone at a retail till, an EAN/UPC asked for attributes; "I do not know" gives F5 and the context's checks not assessed |
| `checkGroup.ts` | `checkGroup`: several carriers of one item (group J, 7.1 d): the matrix, one row per AI and one column per carrier, values compared character by character; different keys or attributes, an EPC or an NFC tag that disagrees with the barcodes, attributes whose key is in another symbol, a retail pack's 2D symbol without a linear one, a case's or logistic label's GS1-128 data missing from its 2D symbol, a logistic label that contradicts itself; the readings' findings the group answers |
| `checkTag.ts` | `checkTag`: an RFID tag's EPC (group I, 7.1 d): a header no GS1 scheme has, or fields that do not decode; a reserved filter, a partition the GCP table contradicts; what decodes becomes element strings for the engine and the matrix |
| `checkUri.ts` | `checkUri`, `uriValueRange`: the Check Studio's checks of a GS1 Digital Link URI (group G, 7.1 c): short names, a compressed URI, a slash or percent sign left raw, qualifiers out of order, an attribute in the path, the scheme, the canonical form; each mended URI given |
| `checkValues.ts` | `valueRules`, `expectedCheckDigit`, `reorderedDate`: the Check Studio's own rules on keys, values and associations (groups C to E, 7.1 c): the indicator and prefixes, the company prefix against a GCP table, day 00, an order that looks swapped, dates against today, a measure of zero |
| `engineFaults.ts` | `ENGINE_MESSAGE_FAULTS`, `ENGINE_LINTER_FAULTS`, `ENGINE_UNMAPPED`, `engineMessageId`, `faultOfEngineMessage`: every Syntax Engine message and linter named by a Check Studio fault, or listed with its reason (`data/engine_messages.json`) |
| `faults.ts` | `FAULTS`, `FAULT_GROUPS`, `fault`, `SEVERITY_RANK`: the Check Studio's catalogue of 77 faults in ten groups (`data/check_faults.json`), each with its severity, sections of the General Specifications, the backlog item that finds it and four English texts (what, where, why, how to fix) |
| `ndef.ts` | `ndefUriMessage`, `ndefUri`, `ndefRecords`, `firstUriRecord`: the NFC Forum URI record, and an NDEF message's records for the Check Studio (I3) |
| `reading.ts` | `readingFromDecoder`, `readingFromText`, `readingFromNdef`, `readingFromEpc`, `bytesToText`, `bytesToHex`, `withControlPictures`: the Check Studio's reading record (backlog 7.1 a, ADR 0007), the symbol's bytes and symbology identifier as decoded, a scanner's text with its identifier and group separators, an NFC tag's URI, an EPC |
| `zplRead.ts` | `zplCodes`: the barcode fields of a ZPL file read from its commands as the printer prints them (backlog 8.20), as readings with source `printfile`; where Labelary prints otherwise than Zebra's guide, Labelary's reading and a note |
| `printSeries.ts` | `seriesPrintFile`: Send to printer's copies and series (backlog 8.21), the label again or with each next serial number (21) or SSCC (00), one print file; `seriesProblem`, `seriesNext` |
| `sheetCompare.ts` | `compareTestSheet`, `comparisonCounts`, `comparisonCsv`, `parseGrade`: the verifier's results in the test sheet's CSV against its expected values (backlog 8.19) |
| `workCompare.ts` | `workDifferences`: two works compared field by field — the data by AI, step 2 and the symbol, each setting, a label of one's own element by element, the printer (backlog 8.24) |
| `finishedLabel.ts` | `finishedBitmap`, `finishedPrintFile`, `finishedProblem`, `labelDots`: a finished label's picture laid on the printer's dots (each dot the average grey it covers) and written as the language's graphic; refused when a barcode no longer reads the same (backlog 8.25) |
| `sheetAddress.ts` | `sheetAddress`: a spreadsheet on the web as the bulk source — a Google Sheets address turned into its CSV's, its tab kept, another https address as it is (backlog 8.26) |
| `repair.ts` | `REPAIR_PROVES` and the named repairs (strip a flag typed as text, assume the FNC1, strip spaces and titles, a stand-in made a separator, the split into element strings bracketed or not), each character keeping the offset of the byte it came from |
| `sign.ts` | `signedPayload`, `signJws`, `verifyJws`, `hideAuthenticationCode`, `keyCredential`, `productDataCredential`, `signCredential` (Web Crypto, ES256) |

## 6. The web application (`apps/web`)

| File | What it does |
|---|---|
| `src/main.tsx` | Registers the service worker; `Root` remounts `App` for *Example* (once *Start over*) |
| `src/App.tsx` | The state of the editor (identification, answers, settings, bulk rows, edits, printer) and the label memo through `labelFor`; downloads; the destination shown on a phone or a tablet, each keeping its scroll, a link to another destination opening it |
| `src/layout.ts` | The layouts (backlog 1.21): the destinations (`Pane`), the phone's and the tablet's media queries, `useMedia`, `paneOf` |
| `src/TabBar.tsx` | The destinations' bar: at the bottom on a phone, a rail on a tablet held horizontally, hidden on a computer; a dot where something needs attention |
| `src/routes.ts` | The studios' addresses (backlog 7.1 e): `parseRoute`, `routeHash`, `useRoute`, `followRoute`; `#/` the start page, `#/label` (on a label, backlog 8.2) and `#/barcode` (the barcode alone) the editor, `#/rfid` the RFID Studio and `#/check` the Check Studio; an anchor without the slash stays in the studio of the editor it was followed in (the Label Studio's when there is none) |
| `src/StartPage.tsx` | The start page offering the studios as cards (mock-up A of two), the ones to come named and marked, and a studio's page while it is coming |
| `src/AppNav.tsx` | Back, Forward and All studios before the name in an installed app only (`isInstalled()`; backlog 8.1): `history.back()` and `history.forward()` over the studios' addresses, disabled where the Navigation API's `canGoBack` and `canGoForward` say so, followed on `currententrychange` and `hashchange` |
| `src/install.ts`, `src/InstallApp.tsx` | Installing as an app: `beforeinstallprompt` caught as soon as the page loads (main.tsx imports it), `install()`, the state (installed, ready, iOS, the browser's menu); the button under More |
| `src/About.tsx` | About, at the foot of the page: the repository, the licence, the manuals, the version (`__BUILD__`, the commit the build was made from, set in `vite.config.ts`), the software it is made with |
| `src/IdentifyCard.tsx` | Step 1: paste box, key, the list of qualifiers and attributes (`AiCombo`), other keys, parameters |
| `src/AiCombo.tsx` | The AI field: every AI from its arrow, filtered by typing |
| `src/ScanCard.tsx` | Step 2: the tree's questions, the table, the recommended and allowed symbols, *Choose a symbol yourself* |
| `src/choicePictures.ts` | On a phone, a small picture of each choice of step 2: the choice drawn as the label would (`labelFor`, `labelSvg`) from the data of step 1, at 100 % and without text, as an SVG data URI; App.tsx draws them again only when the data, the answers or the key change |
| `src/Assistant.tsx` | The assistant's dialog (`<dialog>`, one question per screen, the whole screen on a phone), the sentence read as it is typed, the summary; App.tsx opens it on a first visit (`gs1-label-studio.assistant-seen` in localStorage, set in the Playwright configs so that other tests start without it), applies its outcome and says it in a card above step 1 |
| `src/LabelCard.tsx` | Step 3: canvas, caption, zoom, *Fit / Real size*, scan test, Export bar, options, GS1-128 symbols, the coloured URI |
| `src/RealSize.tsx` | Rulers and the screen's calibration |
| `src/resize.ts` | A label of one's own resized by dragging the chosen element's corner: `resized` (its top left corner kept, a barcode and a text block to the sizes their properties offer), `symbolSizing` (a barcode's bars or modules and allowed sizes), `handleAt` (the handle held within the label when the element runs past its edge), `keyResized` (an arrow key on the handle: the corner by a step, a barcode and a text block to their next size), `boxAfter` (the box an element would have at its new size, a barcode's laid out by `symbolSizing`'s `boxAt`), `heldResize` (dragging and the arrow keys held within the label: the last half millimetre or the largest size that keeps the element's box on it, never further past the edge than it is) |
| `src/place.ts` | A label of one's own: `freeCorner` (where a new element lands, never on another), `keyMoved` (an arrow key on the chosen element's outline: the element by a step, its corner on the half millimetres), `heldMove` (dragging and the arrow keys held within the label: the last half millimetre that keeps the element's box on it, never further past the edge than it is) |
| `src/said.ts` | A label of one's own: what an arrow key did, said in the hint and in a live region: `placeSaid` (Left and Top), `sizeSaid` (the size as the properties give it, the end of the sizes), `keyEnd` (which end a key that changed nothing met); the label's edge after either |
| `src/pageSymbols.ts` | Step 2 on a label of one's own (backlog 8.3): `standingOf` (how the table stands on a symbol for the data: recommended, allowed, GTIN alone, in addition, not for this data, not in the table), `pageSymbols` (the page's barcodes in order, each with its standing), `alsoAccepted` (the other symbols the table accepts and the designer draws); shown by `ScanCard.tsx` in place of the choice |
| `src/guides.ts` | A label of one's own: the grid and rulers, `gridLines` (every 1, 2, 5 or 10 mm as the label is drawn, stronger every 10 mm), `rulerTicks` (ticks and the millimetres numbered where they have room), `keptGuides` and `keepGuides` (on or off, in localStorage); drawn by `DesignerGuides` in `Designer.tsx` |
| `src/scan.ts` | The scan test: the SVG drawn on a canvas, read by zxing-wasm (its WebAssembly served by the application) |
| `src/BulkCard.tsx` | Step 1 in bulk: rows, column mapping, fixed values, the validation report |
| `src/SequenceForm.tsx` | Serial numbers and SSCCs |
| `src/GeneratePanel.tsx` | *Generate in bulk*: formats, name pattern, PDF, sheets, ZPL; its choices kept in localStorage |
| `src/generate.worker.ts` | `generateBatch` in a Web Worker, with progress; Cancel ends the worker |
| `src/PrinterSection.tsx` | Printer profiles, the module's dots, the test print |
| `src/PrintFile.tsx` | The Check Studio's Print file (8.20): a ZPL file chosen, dropped or pasted, its barcodes listed with their verdicts |
| `src/VerifierSheet.tsx` | The verifier's test sheet and the comparison of its results (8.5, 8.19) |
| `src/DirectPrint.tsx`, `src/directPrint.ts` | Send to printer (ADR 0011): the print file by USB through WebUSB or to a network printer through `gs1ls serve`; copies and series (8.21), the next number kept in the browser |
| `src/PrintLog.tsx`, `src/printLog.ts` | The print log (8.23): what was downloaded for a printer or sent to one, kept in IndexedDB (store `prints`, database version 4), the last at the foot of the printer's section, the whole as CSV |
| `src/CompareSection.tsx` | Two labels or versions compared (8.24): the label kept as A, B the label as it now is, drawn side by side, the pixels that differ in red, the work's differences listed |
| `src/FinishedLabel.tsx` | A finished label's PDF (pdf.js, loaded only then) or image laid on the printer's dots, read by ZXing in the file and in the dots, downloaded or sent when they read the same (8.25) |
| `src/webSheet.ts` | A spreadsheet on the web read as the bulk rows (8.26), with no cookie or cache; read again before each run (App.tsx's `generateFresh`) |
| `src/EpcSection.tsx`, `src/NfcWriter.tsx` | RFID and NFC: the EPC formats, the GCP table, writing an NFC tag through Web NFC or the NDEF file |
| `src/SignSection.tsx` | The digital signature and credentials |
| `src/keep.ts` | IndexedDB for the GCP table and the last work |
| `src/lastwork.ts` | The last work kept in this browser: kept once it is not a first visit's, read back with its time, its key's element string to tell it apart |
| `src/texts.ts` | The page's texts kept apart from the code (keys, qualifiers, environments, guide, bulk), in English; `aiText`, `aiTitle` |
| `src/i18n.ts` | The languages: `t()` for the page's texts, `en()` to mark a constant, `tm()` for the core's and the engine's messages (the core's `translator`: exact, then by template, a hint part by part), `setLocale`, `initialLocale`, `formatNumber` |
| `src/locales/` | `pt-BR.json`, `es.json` (the page), `pt-BR.messages.json`, `es.messages.json` (the core and the Syntax Engine), `ai-titles.pt-BR.json` (the AIs' Portuguese names, the resolver's) |
| `test/i18n.test.ts`, `test/texts.ts` | Every text in each language: the page's `t()`/`en()` literals and texts.ts, the core's messages found in its sources, the engine's (`packages/core/src/data/engine_messages.json`, release 1.4.1) |
| `src/styles.css` | Light and dark; the computer's layout, the phone's (one destination, a tab bar) and the tablet's (a rail, the label beside), by `data-pane` and `data-beside` |
| `offline.ts` | The Vite plugin writing `sw.js` with every built file: pages network-first, hashed files cache-first |

## 7. What the browser keeps

Nothing is sent anywhere. What the browser keeps, for convenience only — the page works without it. The names are the
stable site's; develop, published on the same origin under `/develop/`, keeps the same things under names starting
with `gs1-label-studio-develop` (`channel.ts`, `stored()`; [ADR 0010](adr/0010-releases-and-two-sites.md)), so that a
develop that changes what it keeps never touches the stable site's:

| What | Where | Key |
|---|---|---|
| The screen's calibration | localStorage | set by `RealSize.tsx` |
| The columns chosen for a file's headers | localStorage | `gs1-label-studio.columns.<headers>` |
| The bulk generation's choices | localStorage | set by `GeneratePanel.tsx` |
| The designer's grid and rulers, on | localStorage | `gs1-label-studio.guides` |
| Printer profiles of one's own | localStorage | set by `PrinterSection.tsx` |
| Send to printer's way, the printer's address and gs1ls serve's | localStorage | set by `DirectPrint.tsx` |
| Send to printer's copies and series, and the number each series starts from next (by key and prefix, or by SSCC extension and company prefix) | localStorage | set by `DirectPrint.tsx` (8.21, 8.22) |
| The print log | IndexedDB `gs1-label-studio` / `prints` (version 4) | `printLog.ts` (8.23) |
| GS1's GCP length table | IndexedDB `gs1-label-studio` / `kept` | `gcp` |
| The last work (its work file), offered on the next visit; emptied by *Example* | IndexedDB `gs1-label-studio` / `kept` | `work` |
| Every file of the application | Cache Storage | `gs1-label-studio <base path> <hash>`, one per site (`offline.ts`) |

A signing key is never kept: the person saves it as a JWK and loads it again.

## 8. Continuous integration and publication

- **`ci.yml`** on every push to `main` or `develop` (except documents) and every pull request: install, typecheck, install poppler
  and Ghostscript, the core's tests with `LABELARY=1` (failures also as annotations, for environments that cannot read
  the logs), build, then the browser tests against the build on a desktop, a phone and a tablet held horizontally.
- **`docs.yml`** when only documents change: the documents' test (`packages/core/test/docs.test.ts`).
- **`pages.yml`** on every push to `main` or `develop`: builds `main` with `BASE_PATH=/gs1-label-studio/` and
  `CHANNEL=stable` and `develop` with `BASE_PATH=/gs1-label-studio/develop/` and `CHANNEL=develop`, and publishes both
  to GitHub Pages as one site (`develop/` inside it).
- **`release.yml`** when a tag `vX.Y.Z` is pushed: checks the tag is on `main` and the files at its version, packs
  `gs1ls` and makes the GitHub release with the CHANGELOG's section ([release process](release-process.md)).
- **`syntax-engine.yml`** every Monday and on demand: follows the GS1 Barcode Syntax Engine's releases (section 11,
  *A new Syntax Engine release*). `ci.yml` also runs on demand (`workflow_dispatch`), which is how this workflow
  starts it on the branch it pushes.
- After a push that changes code, read the run (`gh run list --branch develop`, `gh run view --log-failed`, or the
  check run's annotations).
- Releases (backlog 0.4, [ADR 0010](adr/0010-releases-and-two-sites.md)): `main` holds the last release and `develop`
  the work in progress; `scripts/release.mjs` writes a release's version into the four `package.json` files and cuts
  the CHANGELOG; the steps are in the [release process](release-process.md). The build defines `__BUILD__` with the
  commit, its date, the root `package.json`'s version and the channel; the header shows `X.Y.Z · <date>` on the stable
  site and `develop · <commit>` on develop.

## 9. Tests

Every symbol an exporter produces is read back by ZXing (`zxing-wasm`), comparing the symbology identifier and the
data; PDFs are drawn by poppler's `pdftoppm`, EPS by Ghostscript, SVG by resvg, ZPL by Labelary, EPCs read back by
epc-tds and signatures verified by Node's crypto. Ported modules are compared with the resolver's own answers. A new
check is proven able to fail by a mutation (the file restored and its checksum compared). The test names are sentences
that say what is true; together they are the [inventory of features](test-inventory.md).

| File | What it tests | Tests |
|---|---|---:|
| `attributes` | data attributes and decimal families, against the resolver | 29 |
| `assistant` | the assistant's scenarios reaching step 2's table and symbol, read back by ZXing; a need read by keywords | 38 |
| `bars` | ITF-14, GS1-128 and GS1 DataBar laid out by their table, read back from SVG, PNG and PDF | 20 |
| `batch` | label sheets, several-page PDF, file names, generating every row | 18 |
| `bulk` | columns guessed from headers, cells normalised, rows checked | 119 |
| `checkDigit` | the GS1 check digit | 5 |
| `release` | releases (ADR 0010): versions and their order, the package.json edit, the CHANGELOG cut and a release's notes, the repository's package.json files at one version | 4 |
| `docs` | the documents in step with the code and the tests | 7 |
| `designSymbol` | a barcode on a label of one's own with the options of the symbol alone, read back and in ZPL | 8 |
| `dots` | the printer's dot grid | 3 |
| `environments` | the resolver's scanning environments, its 2,970 answers | 4 |
| `epc` | EPC against the resolver and read back by epc-tds; the GCP length table | 218 |
| `epcPlus` | the 24 '+' and '++' examples of TDS 2.3 E.3 encoded and decoded; the six encodings; hostnames; refusals | 1,109 |
| `epcChoices` | the EPC with the person's choices, shared by the editor, the RFID Studio and `gs1ls epc`: the prefix length chosen or from GS1's list, the reasons there is none, EPC+ and EPC++ with dates and +AIDC data, a row's tag with its control fields | 7 |
| `tagMemory` | the EPC memory bank of a Gen2 tag: the StoredCRC against Python's CRC-CCITT and Annex F's residue, the StoredPC's Length and control bits, the bank word by word, a bank read back whole or from the PC, and compared with the bank meant | 15 |
| `tagChips` | the chips of the RFID Studio's step 3: each UHF chip's EPC and user memory and each NFC chip's tag type and user memory as its maker's document gives them, the chips that hold an EPC, the bank laid out on a chip, a bulk row left out when its EPC does not fit, and an NDEF message laid out with its TLVs | 14 |
| `labelDesign` | a label's design from its data alone: the symbol step 2 recommends in an environment, or the one named, sized as the editor sizes it; what to choose when neither gives one | 3 |
| `cli` | `gs1ls` (packages/cli): `check` as text, JSON and exit status; `label` in every format from the sources and from the bundle, every symbol read back, the print files the core's own; usage errors; `epc` and `serve` from the bundle; `bulk -` from standard input (8.26) | 12 |
| `epc-bulk` | `gs1ls epc`: the core's EPC, bank and URIs decoded back, EPC+ and EPC++, GS1's GCP length table, ZPL for an RFID printer from bit 10h or 20h, reasons and usage errors; `gs1ls bulk`: a CSV and a workbook as the editor's bulk generation, every symbol read back, the PDF and print file for all, each row's tag in the ZPL and tags.csv; the rows from an address at each run, its errors said (8.26) | 11 |
| `lang` | `gs1ls --lang`: the verdict and the Check Studio's plain words in text and JSON, the core's and the engine's refusals, an EPC's reasons and labels, a bulk run's counts, an unknown language refused; every label in five languages; `gs1ls serve` by Accept-Language, else its --lang | 6 |
| `serve` | `gs1ls serve` through fetch: 127.0.0.1 by default; `/v1/check`, `/v1/label`, `/v1/epc` and `/v1/bulk` giving what the commands give, every symbol read back and every tag decoded; the refusals as 400, 422, 404, 405 and 413; the OpenAPI document naming the routes, formats and options the routes take | 7 |
| `print` | `gs1ls print` and `POST /v1/print` against a fake printer: the printer's address, the file `gs1ls label` made sent byte for byte, a printer that keeps its side open, one that stops taking the file (504), one that refuses (exit 1, 502); usage errors; the studio's pages served with CORS and the private network preflight, a page elsewhere refused (403) and nothing sent; the origins allowed | 10 |
| `sheetCompare` | The verifier's results against the test sheet (8.19): grades as verifiers write them; the sheet's CSV filled in, each symbol's grade, X, identifier and data compared, a scaled print, another aperture, a grade below the minimum, an X out of range, other data named; the comparison CSV; a file that is not the sheet's refused | 4 |
| `rfid` | ZPL for an RFID printer: `^RS8` and `^RF` from bit 10h or 20h, the bytes counted, what is written read back to the same EPC, classic and EPC++; joined to every label of a file | 6 |
| `gs1128` | GS1-128 over several symbols, in the label and in ZPL | 6 |
| `guide` | the decision tree, the carriers, the recommendation, GS1-128's 48 characters | 38 |
| `hriFormat` | the human readable text's format: AI, data titles, both, one's own; in the SVG and every printer language, still read | 15 |
| `hriplace` | the human readable text's position and height, still read | 12 |
| `uritext` | the GS1 Digital Link URI as text below or above (8.16), in the files and the printer languages | 10 |
| `identifiers` | every identification key, (03), attributes of element strings only | 5 |
| `identify` | the editor's identification, one list, parameters, several keys | 24 |
| `labelary` | ZPL printed by Labelary and read back (LABELARY=1) | 104 |
| `labelsvg` | the label's SVG drawn by resvg and read back | 6 |
| `layout` | EAN/UPC and the label's layout against the resolver | 45 |
| `logistic` | the GS1 Logistic Label | 13 |
| `design` | a label of one's own: barcodes, text blocks, lines, boxes and images on a page, read back, in bulk | 22 |
| `templates` | labels by segment: each template's page whole and read back, step 2 offering its symbol; step 1's data kept, examples added, the rest named | 21 |
| `picture` | an image as a one-bit picture: its pixels, its size at a printer's dots, its rectangles | 9 |
| `ndef` | NDEF URI records | 7 |
| `prepress` | EPS through Ghostscript, 100 % K, bar width reduction, PNG at a resolution | 15 |
| `testSheet` | the verifier test sheet (8.5): every symbol read back from the PDF at 600 dpi and measured, the expected values against the standards, within a verifier's field, the CSV | 5 |
| `printer` | the module in whole dots, profiles, the test label | 7 |
| `pyformat` | Python's fixed-point rounding | 2 |
| `qrmode` | QR Code's encoding modes and the domain in capitals | 7 |
| `check` | The Check Studio's check of one reading: each fault of groups A and B drawn in a symbol by bwip-js, read back by ZXing and found at its bytes; every symbol the studio makes found clean; the project's worked example; several faults in one symbol; the repairs; the key, the values, the associations and GS1 Digital Link URIs (groups C, D, E, G) | 91 |
| `engine-map` | Every message of the Syntax Engine and every linter's named by a fault of the Check Studio, or listed with the reason none applies | 7 |
| `check-group` | The Check Studio's context (group F), tags (group I) and several carriers of one item (group J), with the matrix of the project's section 5.3 | 19 |
| `check-studio` | The Check Studio's result screen: the 77 faults told in plain words, one sentence each, and the places a code is scanned mapped to scanning environments | 3 |
| `camera` | The Check Studio's camera and pictures without a camera: a refused, missing or busy camera named, the torch, zoom and continuous focus offered, the same symbol counted once in three seconds, the readings of a frame or a picture, the Composite part said to be left out, the symbols' names, a picture's size | 8 |
| `frames` | How the Check Studio's camera reads a frame (8.9): its side from the last frame's time, the codes a detector found that ZXing missed, a cut-out's margin and enlargement, its symbols' corners put back, the whole frame then the cut-outs; two hard frames read for real | 9 |
| `camera-bench` | The camera's bench (8.9), run by hand with `CAMERA_BENCH=1`: 60 hard frames read the old way, at the camera's size and with a detector's cut-outs, the table written to `CAMERA_BENCH_OUT` or the console | 1 |
| `wedge` | The Check Studio's scanner in keyboard mode and NFC tags without a screen: a scan told from typing by its rhythm, a keyboard layout's damage undone and offered (AZERTY, QWERTZ, ABNT2, Spanish, Italian), Web NFC's records made an NDEF message again and listed | 8 |
| `group` | The Check Studio's group without a screen: the kind of group guessed from the readings (a tag, an SSCC, a GS1-128), a code already in the group, a column's name, the codes a finding concerns, what a group finding's details say | 5 |
| `history` | The Check Studio's history without a browser: what is kept of a reading (bytes, verdict, codes, counts, key, values, releases), an item with no barcode, serial and personal numbers marked, the list's order, filters and search, the oldest past the limit, the re-check's mark, the same code not kept twice in a row | 7 |
| `pictures` | The pictures of the codes checked: the size a camera's frame or a picture is kept at, 1024 pixels on its longest side, the shape kept | 6 |
| `verified` | Verified by GS1's address with a GTIN or a GLN in it, as the resolver's template makes it; nothing for another AI | 2 |
| `readings` | The Check Studio's readings as files: readings.json exported and opened again gives identical readings and, checked again, identical findings, its bytes in hexadecimal, a file from elsewhere refused; readings.csv with the project's columns, a byte order mark, accents and quoted fields, its semicolon variant; findings.csv one row per finding; a session's counts equal to filtering by verdict, GS1, non-GS1 and no barcode, the ten most frequent faults, the ten most frequent faults kept when more are found; by company or GS1 prefix; the symbologies' names | 11 |
| `checkReport` | The reports as PDF: their text read back by pdftotext with the accents of the six languages, the standard fonts not embedded, a long table broken between rows with its head on every page, the pages numbered, a page break; lines wrapped within the width; Helvetica's and Courier's widths; WinAnsi | 11 |
| `reports` | The Check Studio's three reports without a browser: one reading (verdict, what the code says, each fault, print quality, the expert annex, two pages at most), an item (the matrix with its differing cells in bold, the group's faults), a session (counts by verdict and kind, one line per reading) | 5 |
| `share` | Shared links: a reading's link (a GS1 DataMatrix with a fault, typed text, an NFC tag, an RFID EPC) comes back the same and is checked the same, with or without a place; a link cut, changed or of a newer version refused with a message; compression; the 2,000-character limit; a work's link opens the same work as its file, a link of something else refused | 10 |
| `estimate` | Size estimates from a picture: symbols the encoder draws at known sizes, turned and scaled, read by ZXing and measured; the X-dimension within its own tolerance (EAN-13, GS1-128, GS1 DataMatrix, GS1 QR Code, GS1 DataBar Expanded, ITF-14) and the scale from one symbol's printed width; H1 outside the range only when the whole interval is; H2 on the side intruded on, not at the picture's edge, round a 2D symbol; H3 bars cut short, with and without a scale, and a turned picture's bars followed; H4 a warning, a note in direct part marking; J5 at 60 mm and not at 40 mm, not assessed without a scale; no grade | 40 |
| `estimates` | The size estimates on the page: a width typed with a point or a comma, the scale given to every symbol measured, each size finding in plain words with the estimate's note | 3 |
| `sharing` | Sharing without a browser: WhatsApp's and e-mail's addresses decoded and compared, the e-mail saying to attach the file; the share sheet given the file and the text, not used when it does not take the file, a cancel counted as done; the 2,000-character limit; the texts of a reading, an item, a session and a label | 11 |
| `faults` | The Check Studio's catalogue: the project's 77 codes and no other, each with its severity, four texts and a source; the table of `docs/conformance.md`, 3.2 | 9 |
| `reading` | The Check Studio's reading record: what ZXing reads of every carrier, measured and held to `docs/conformance.md`; a scanner's text, an NFC tag, an EPC | 34 |
| `render` | PNG, PDF and zip against the resolver, PDFs drawn by pdftoppm | 20 |
| `report` | the validation report and its CSVs | 11 |
| `roundtrip` | every symbology encoded, rasterised and read back; SVG; graphic fields | 25 |
| `sequence` | serial numbers (in digits, hexadecimal or letters and digits, with a prefix and a suffix; 8.22) and SSCCs | 10 |
| `sheetAddress` | a spreadsheet's address (8.26): Google Sheets' edit, share and published addresses as their CSV's, the tab kept; another https address as it is; http and the rest refused | 3 |
| `sign` | the signed payload, JWS, workflows, saved keys, credentials | 8 |
| `specifications` | every row of tables 1 to 13 against the standard's text | 143 |
| `syntax` | input through the Syntax Engine, what each symbol carries, characters encoded | 15 |
| `syntax-engine` | the engine's release, one for the code, the screen and the files; the dictionary and messages made from a release's sources | 11 |
| `table` | CSV and Excel read without a library | 14 |
| `zpl` | ZPL with the printer's commands, templates, GS1 DataBar, bearer bars | 16 |
| `work` | the work file and the studio's ZPL carrying it, opened again; what is refused | 4 |
| `workCompare` | two works compared: nothing between a work and itself or read back, spaces around a value no difference; each difference named with both sides; another key, mode, no printer or page (8.24) | 3 |
| `i18n` | the interface's languages: every text translated, messages by template (apps/web/test) | 15 |
| `translate` | the translator the page and `gs1ls` share: exact texts and placeholders, the template with the most fixed text, values translated in turn, hints part by part, English left alone, a language among a browser's or an Accept-Language header's | 4 |
| `channel` | the two sites (ADR 0010): the stable site's storage names unchanged and develop's its own, the header's release and day or develop's commit (apps/web/test) | 3 |
| `opened` | the label's settings of a work opened, the editor's kept where one does not fit (apps/web/test) | 2 |
| `lastwork` | the last work kept in this browser: not a first visit's, read back with its time, nothing offered when damaged (apps/web/test) | 3 |
| `place` | where a new element lands on a label of one's own, never on another; the arrow keys on its outline; moving held within the label (apps/web/test) | 9 |
| `imagefile` | the size an image file is drawn at before it becomes a picture (apps/web/test) | 3 |
| `resize` | an element resized by dragging its corner on a label of one's own, a barcode by its modules to the sizes allowed, its handle held at the label's edge, the arrow keys on its handle, resizing held within the label (apps/web/test) | 30 |
| `said` | what an arrow key did on a label of one's own, said in the hint and to a screen reader, the label's edge reached by moving or resizing (apps/web/test) | 7 |
| `guides` | the grid and rulers of a label of one's own: the grid's and the ticks' steps as the label is drawn, the choice kept (apps/web/test) | 10 |
| `page-symbols` | step 2 on a label of one's own: the table's standing on each barcode of the page, a recommended pair, the other symbols the table accepts named (apps/web/test) | 6 |
| `tour` | the tour of the studio: its card beside what it points at and whole within the window, its ring within the window, its stops on a computer and on a phone or a tablet (apps/web/test) | 8 |
| `editor` | the editor in a browser, desktop, phone and tablet (Playwright) | 126 |
| `layouts` | the computer's, the phone's and the tablet's layouts, installing the app, About (Playwright) | 10 |
| `routes` | the studios' addresses: the start page, each studio, a shared link's query, the editor's anchors (apps/web/test) | 5 |
| `studios` | the start page and the studios' addresses in a browser: one tap to the editor, the keyboard, back and forward, what was typed kept, the shortcuts (Playwright) | 5 |
| `check-result` | the Check Studio's result in a browser: the worked example's verdict, cards and expert panels, the place re-running the checks, Make it right, Portuguese, the Identify card's link (Playwright) | 7 |
| `check-camera` | the Check Studio's camera and pictures in a browser: the camera first on a touch screen, a code read and the camera stopped, hidden and shown, left; torch and zoom; refused and missing; a picture of three symbols outlined and numbered; no barcode and fault A9; pasted and dropped (Playwright, a canvas stream as the camera) | 9 |
| `check-scan` | the Check Studio's scanner, NFC tags and EPCs in a browser: a scan with ]d2 and a separator, a scan without identifier and AIM ID, Ctrl+] by hand, a lost separator told as the scanner's, another keyboard layout, an NFC tag's records and I3, no Web NFC and an .ndef file, a pasted SGTIN-96 (Playwright, a stand-in NDEFReader) | 8 |
| `check-matrix` | the Check Studio's group in a browser: a picture's two symbols of different GTINs checked as one item (J1, the cells marked, a code left out, one not joining twice), the project's example 5.3 by the camera then a tag (J7, a column's own result, the tag removed), the indicator question and a scanner's code joining by itself (Playwright, a canvas camera) | 4 |
| `check-history` | the Check Studio's history in a browser: codes kept through a reload and opened again, typed text kept once it rests, search and filter; version 1 of the database upgraded keeping the GCP table, a session, Delete all read back; a reading of an older release marked; a browser that keeps nothing; History off remembered, an item with no barcode; pictures kept only when chosen, shown beside their reading, deleted with it (Playwright, IndexedDB) | 8 |
| `check-report` | the Check Studio's reports and files in a browser: one reading's report in two pages at most; readings.csv with one row per listed reading, filtered as the list is, and the session report counting the same; findings.csv; readings.json opened again after Delete all giving the same list, a file that is not one refused; an export with a serial number asking once; an item's report (Playwright, downloads) | 6 |
| `check-estimate` | Size estimates in a browser: the margins at once, the X-dimension within its tolerance from one symbol's printed width typed with a comma, a grade named only in the sentence saying there is none, a wrong width refused; a size outside a shop's range a finding with its estimate and the table's grade (Playwright) | 2 |
| `rfid-studio` | The RFID Studio in a browser: step 1's data encoded, the bank's words, the hazardous material bit changing the PC and its CRC, ZPL alone and joined to the label, from bit 20h; a reader's output compared; the editor's card sharing the scheme (Playwright) | 12 |
| `direct-print` | Send to printer in a browser: by USB (WebUSB stood in for) the label's and the test label's print files as Download saves them, in another language too; without WebUSB the network chosen and USB said why; through the real gs1ls serve to a fake printer's raw port, the bytes Download saves, kept for the next visit; a refusing printer, gs1ls not running and no address said (Playwright) | 9 |
| `print-log` | The print log in a browser (8.23): the label, the test label, a series by USB and a bulk run logged newest first with their data, kept across visits, exported as CSV, deleted only once confirmed; past 10,000 prints the oldest dropped (Playwright) | 3 |
| `compare` | Two labels compared in a browser (8.24): the label kept as A and changed, the drawing's pixels in red and the data's difference listed, labels of other sizes said, the same again once A's data is back; a work file opened as B (Playwright) | 2 |
| `finished-label` | A finished label in a browser (8.25): the studio's PNG and PDF laid on 203 dpi dots read the same and download as ZPL with ^GFA, logged; shrunk too far refused; no width, no barcode and no picture said (Playwright) | 3 |
| `web-sheet` | A spreadsheet on the web in a browser (8.26, the network stood in for): a Google Sheets address read as its CSV, read again before each run, other rows taken and nothing made until the next run; an unreadable address, an error, a web page and http said (Playwright) | 2 |
| `check-printfile` | A label printer's file in the Check Studio (8.20): a pasted ZPL's barcodes listed with their verdicts, one chosen showing its result, field data and the printer's note, a field not read with its reason, the expert view's source; a file chosen in Portuguese; nothing found said so (Playwright) | 2 |
| `channels` | Both sites built as `pages.yml` builds them and served on one origin: develop's title, theme colour, manifest, header and About, its own worker and storage, both offline each as itself (Playwright) | 1 |
| `check-share` | Share in a browser: without a share sheet, the menu (WhatsApp with the text and the link, Copy the text, Download, Escape); with one, the PDF and the text together and the link opened in another browser giving the same verdict and faults; a link cut on its way refused; a serial asking once a visit; the editor's Share sending the PNG and a link that opens the same work (Playwright, fakes for the share sheet, the clipboard and window.open) | 6 |
| `printlangs` | TSPL, EPL2 and DPL rendered by Labelize and read back; what they refuse | 142 |
| `argox` | PPLA and PPLB as the DPL and EPL2 files Argox's manual allows, read back; what they refuse | 27 |
| `cpcl` | CPCL for Zebra's portable printers rendered by Labelize and read back, a label of one's own, the GS1 Logistic Label; what it refuses (8.31) | 28 |
| `directPrint` | Send to printer's ways (apps/web/test): a USB printer through WebUSB sent the file whole on its printer interface's bulk OUT endpoint, the one allowed before or the one picked, what goes wrong said (none chosen, held by another driver, no way in, bytes left); a network printer through gs1ls serve's POST /v1/print, gs1ls down, its refusal and a missing address said | 11 |
| `printLog` | The print log (8.23, apps/web/test): its CSV oldest first in English, each way and kind in words; the oldest entries past the limit | 2 |
| `compareFields` | A difference's field in the interface's language (8.24, apps/web/test) | 1 |
| `zplRead` | The barcodes of a ZPL file read from its commands (8.20): every symbol the studio writes in ZPL read back to what the studio expects a scanner to read; ^BC's modes N, U, A and D, its UCC check digit and invocation codes, ^FH, ^BX's escape character or none, ^BQ's switches, ^CC; what is not read and why; the readings checked | 19 |
| `printSeries` | Copies and series on Send to printer (8.21): copies of the label drawn once, each label with the next serial number (21) or SSCC (00) checked and drawn again, read back from the ZPL; the labels joined in TSPL and EPL2 too; a series the key cannot take and a sequence that cannot be made refused before anything is drawn | 5 |
| `finishedLabel` | A finished label's picture on the printer's dots (8.25): a GS1 DataMatrix and a QR code with an EAN-13 read the same at 203 and 300 dpi; shrunk too far refused; each dot the weighted average of what it covers; each language's graphic, DPL and PPLA refused | 4 |

The core's and the web application's unit tests run with `pnpm test` (Vitest); the browser tests with `pnpm --filter @gs1-label-studio/web e2e` after
`pnpm build`, each on a desktop, a phone and a tablet held horizontally (a test about one layout skipped in the others).

## 10. Documents and indicators

- `docs/test-inventory.md` and `.json`: `NODE_USE_ENV_PROXY=1 LABELARY=1 node scripts/inventory.mjs` after a change to
  the tests; it runs the core's tests (refusing to write if one fails) and lists the browser tests.
- `docs/core-api.md`: `node scripts/api-reference.mjs` after a change to the core's exports or their comments.
- `docs/images/guide/`: `pnpm --filter @gs1-label-studio/web screenshots` after `pnpm build`, when a screen changes.
- `docs/features.md`: a row for each new feature, naming at least one test.
- This guide's table of tests: the counts follow the inventory.
- `packages/core/test/docs.test.ts` fails when any of these is out of step
  ([ADR 0005](adr/0005-documentation-and-feature-inventory.md)).
- Indicators: `node scripts/metrics.mjs --write` at the end of each backlog item ([docs/metrics](metrics/README.md)).

## 11. How to extend

- **A symbology.** Add it to `symbologies.ts` (its bwip-js encoder and symbology identifier), to the tables of
  `specifications.ts` where the General Specifications list it, to `carries()` and the carriers of `guide.ts`, and to
  `layoutBars` or the 2D path of `layout.ts`. Read it back in `roundtrip.test.ts` and from every file in a test like
  `bars.test.ts`; a symbol no independent decoder reads is not offered (GS1 DotCode).
- **An export format.** Draw the `Layout` (rectangles, modules, paths in millimetres) as `pdf.ts` does; add it to
  `labelZip` and `generateBatch`; read the file back in a test through a program that draws it.
- **A printer language.** Follow ADR 0002: the printer's own commands, each symbol proven by a test that prints it and
  reads it back, refusals with their reason; a profile per language in `printer.ts`.
- **An AI or a key.** The Syntax Engine and the dictionary file decide; they move together with a new release (next
  point). Run the tests of `identify`, `identifiers` and `attributes`; a new data title fails `logistic` until
  `src/data/data_titles.json` translates it or the test lists it as an acronym.
- **A new Syntax Engine release.** `src/data/gs1_dictionary.json` and `src/data/engine_messages.json` are not
  written by hand: `scripts/syntax-engine.mjs` makes them from the release's sources (`gs1-syntax-dictionary.txt`,
  `tr_EN.h`, the linters' codes and texts in `gs1syntaxdictionary.h` and `.c`, fetched with git from
  github.com/gs1/gs1-syntax-engine at the release's tag), byte for byte as the resolver's tools made them for 1.4.1.
  `--latest` compares our `gs1encoder` with npm's; `--verify` makes both files again from our release and compares;
  `--update [X.Y.Z]` moves to a release: `packages/core/package.json`, both files, and the release where the documents
  name it (the script's `RELEASE_MENTIONS`), printing the engine messages added, changed and removed. Then
  `pnpm install` and `pnpm check`; a new message fails `engine-map` until `engineFaults.ts` names its fault or its reason. The workflow `syntax-engine.yml` does this every Monday: `--verify` (a red run
  means the script no longer gives what the repository holds), and on a newer release a branch `syntax-engine/X.Y.Z`
  with the update, the lockfile and `pnpm check`'s result, a draft pull request (or an issue, when *Settings → Actions
  → General → Allow GitHub Actions to create and approve pull requests* is off) listing what is left, and CI started
  on the branch. Nothing is merged by itself: the new messages need their translations (`i18n.test.ts` names them),
  a new data title its place in `data_titles.json`, and the comparisons with the resolver (pinned at 1.4.1, ADR 0004)
  their differences explained. The release named on the screen and in the files made follows from
  `gs1_dictionary.json` (`SYNTAX_ENGINE`), and `syntax-engine.test.ts` holds it equal to the `gs1encoder` installed.
- **A screen.** Mock-ups first (Playwright screenshots of the real application), then the component in `apps/web/src`,
  a browser test in `e2e/editor.spec.ts`, and its screenshots for the user guide.
- **A text.** In English through `t("…")` (a constant marked `en("…")` or kept in `src/texts.ts`), with its
  translations in `src/locales/pt-BR.json` and `es.json`; a message the core writes is shown through `tm()` and
  translated in `*.messages.json` (the same text with `{placeholders}` where its `${…}` are, named after them).
  `pnpm --filter @gs1-label-studio/web test` lists what is missing ([ADR 0003](adr/0003-product-scope-and-ux.md)).
  The documentation stays in English.

## 12. Conventions

- British English in code, comments, identifiers, commits and documents.
- One topic per commit, a message that says why, an area prefix (`core:`, `web:`, `docs:`, `ci:`, `metrics:`); code and
  its documents in the same commit.
- `pnpm check` before every push; pushed commits are never rewritten.
- Comments say why, citing the section of the standard or the ADR.
- No copyrighted standard in the repository: the General Specifications, the ZPL guide and the EPC standards are read
  from the maintainer's references.
