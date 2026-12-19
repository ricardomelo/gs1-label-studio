# Audit of the editor's options (backlog 8.4)

The owner felt that options were lost when the screens were reworked (6.3 and 7.1, from 13 November 2026). This audit
lists every option of the editor at **5d500a5** (13 November 2026, the last commit before 6.3's screens, 6a2c2ec)
beside today's (19 December 2026), each found where it was, moved, or gone, with the reason. It was made by reading the
application's sources at both commits (`git archive 5d500a5 apps/web/src`): every field's `id` and its label, every
setting the work file keeps, every check box.

**Result: nothing was lost by mistake.** Every setting the editor kept on 13 November is still kept and still offered.
Five fields moved and one choice went on purpose. What was missing was older than 6.3: a barcode on a label of one's
own never had all the options of the symbol alone, and the label's own options (the GS1 Digital Link URI's domain, the
crop marks) were hidden as soon as a label of one's own was chosen. Both come with 8.4, below.

## Moved

| Option at 5d500a5 | Where it was | Where it is today | Why |
|---|---|---|---|
| PNG resolution (`opt-png`) | a field in the label's options | the arrow beside *PNG* in the export bar | 6.3 h: each file's options beside its button |
| Text in the SVG (`opt-hritext`) | a field in the label's options | the arrow beside *Download SVG* | 6.3 h, as above |
| EPC: company prefix length (`epc-prefix`) | RFID and NFC (EPC) section | the same section, and the RFID Studio's step (ids by place since 6.12) | 6.7 and 6.12: one set of choices shared by both |
| EPC: filter (`epc-filter`) | as above | as above | as above |
| GS1's GCP length table (`gcp-file`) | as above | as above | as above |
| Every option of the label (symbol, environment, size, bearer bars, QR code version, encoding mode, error correction, linear barcode beside and its size, bar width reduction, human readable text, its place, height and format, the URI's domain and capitals, crop marks) | one list | the same fields in groups named after what they set (*The symbol and its size*, *Linear barcode*, *Human readable text*, *GS1 Digital Link URI*, *Prepress*), folded on a phone, each with a *?* | 6.3 a and b |

## Gone on purpose

| Option at 5d500a5 | Today | Why |
|---|---|---|
| *The barcode only* / *A label* (`opt-label`) | only in the RFID Studio | 8.2 (the owner, 23 November 2026): the Label Studio opens on a label of one's own and offers no barcode alone; the Barcode Studio offers no label |

## Found where they were

Every other field: step 1 (the key, the data, qualifiers, attributes, *Paste it*, the sequences), step 2 (the answers
and the symbol), the label's page (width, height, scanning environment) and each element's fields (symbol, size,
human readable text, the element strings it carries, text, month names, text height, shapes, images, darkness, left,
top), the printer's profile (name, language, resolution, print width, module), bulk generation (insert a name, file
names, label sheets and their measures), the digital signature (every field), and screen calibration.

## A barcode on a label of one's own against the symbol alone (8.4)

| Option of the Barcode Studio | On a label of one's own before 8.4 | With 8.4 |
|---|---|---|
| Symbol, size | each barcode's | unchanged |
| Scanning environment | the page's | unchanged |
| Human readable text: full, the identification key only, none | on or off | the three choices, the key's line alone also in the print files |
| Text position, height and format | each barcode's (6.6, 6.11) | unchanged |
| QR code version | none: always the smallest | each QR code's (*Automatic* or 1 to 40) |
| Encoding mode, error correction | each QR code's (6.6) | unchanged |
| Scheme and domain in capitals | none | each GS1 Digital Link QR code's |
| Linear barcode beside a 2D symbol, its size | each barcode's (6.6) | unchanged |
| Bar width reduction, bearer bars | each barcode's (6.6) | unchanged |
| Domain in the GS1 Digital Link URI | hidden | the label's, in its group under the designer |
| Crop marks | hidden (the PDF and EPS took the setting all the same) | the label's, in *Prepress* under the designer |
| GS1-128 split into several symbols | not offered | not offered: on a label of one's own each GS1-128 carries the element strings chosen for it, so a split is two barcodes |

A GS1 QR Code is offered by neither studio (ZPL's `^BQ` has no FNC1, ADR 0002), so its options are not listed.
