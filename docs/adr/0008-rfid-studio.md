# ADR 0008 — A studio of its own for RFID

| | |
|---|---|
| Status | **Proposed** (17 November 2026); the assessment's recommended option taken under the owner's rule, open to change |
| Decided by | the owner asked (15 November 2026, backlog 6.12) for a destination of its own for RFID: the EPC card, EPC+ and EPC++, +AIDC data, an EPC pasted and NFC grown past step 3's card; a menu of its own beside the label's, with its own steps (the key and data, the scheme, the tag's memory, writing and reading back); an assessment and an ideation round first, then mock-ups |

## 1. Context — what exists

- **The editor's EPC card** (step 3, below the options; items 1.8, 1.19 and 6.7): the key's EPC in every TDS scheme
  that has one, the company prefix's length typed or taken from GS1's GCP length table; EPC+ and EPC++ (TDS 2.x) with
  the filter, a DSGTIN's prioritised date, EPC++'s hostname and +AIDC data after the EPC; the hexadecimal zero-filled
  to the 16-bit word, the tag URI, the pure identity URI; NFC: the link, an `.ndef` file and Web NFC's write.
- **The Check Studio** (ADR 0007): an RFID tag's EPC pasted or typed, decoded (classic or EPC+, header, filter,
  partition) and compared with the item's barcodes; an NFC tag read with Web NFC.
- **Not there:** the tag's memory as a writer or a reader sees it (the PC word whose Length counts the EPC's 16-bit
  words, the UMI, XI and toggle bits, the attribute bits, the StoredCRC a tag computes, the space a scheme needs
  against the tag's EPC memory); printing to an RFID printer (ZPL's `^RS` and `^RF`, Zebra's guide P1134473-11EN,
  pp. 412–444); many tags at once (a serial sequence as a file an encoder takes); what a reader returned compared
  with what was meant to be written.

What a browser cannot do stays out, as ADR 0007 says: no browser reads or writes a UHF tag (only NFC on Android, with
Web NFC). A tag is written by an RFID printer or an encoder from what the studio gives, and read back by pasting what
the reader returned.

## 2. Options (the ideation round)

| | Option | For | Against |
|---|---|---|---|
| **A** (recommended) | **A studio at `#/rfid` with its own steps**: 1 what the tag identifies (the editor's step 1, the same data); 2 the encoding (classic, EPC+ or EPC++, the filter, the company prefix, a DSGTIN's date, the hostname, +AIDC data); 3 the tag's memory (the EPC bank word by word, the bits it needs against the tag's); 4 writing and reading back (hexadecimal and URIs for an encoder, ZPL for an RFID printer, NFC, a file of many tags, what a reader returned compared) | the steps the owner named; the start page's RFID card becomes real; room for the memory, printing and bulk without crowding the label's editor; the data typed is shared both ways | a second screen to keep in step with the editor's step 1 |
| B | **The editor with a carrier switch** (barcode, RFID tag, both) in step 2, step 3 showing the tag's memory instead of the label | least new code; one place for everything | the label's editor, already long, grows again; the steps the owner named do not appear; a menu of its own is not one |
| C | **A converter**: one field that takes anything (element strings, a GS1 Digital Link URI, an EPC URI, hexadecimal) and shows every form and the memory at once | quick for experts; reading back comes free | no guided steps for a first-time user; writing and bulk have no natural place; overlaps the Check Studio |

**Option A is taken**, under the owner's rule (the recommended option, open to change). C's strength is kept inside
A: step 4's *read back* takes any of the forms C would, and step 1 accepts anything pasted as the editor's does.

## 3. Decision

1. **A studio of its own** at `#/rfid`, offered by the start page and the editor's menu, with four steps (2 above).
   Step 1 is the editor's: what is typed in one studio is there in the other. The editor's EPC card stays, shortened
   to what it shows today with a link *Open in the RFID Studio*. Its screen (mock-up A of two, as Playwright screenshots
   of the application in Portuguese): the editor's two columns, steps 1 and 2 on the left, the tag's memory and writing
   on the right; B, one step at a time with Back and Next, hid step 1 while the memory was shown and was set aside. On a
   phone the tabs are Data, Encoding, Tag and Write.
2. **The logic in the core**, as everywhere (ADR 0001): the tag's memory (`tagMemory.ts`: the PC word built and read,
   the StoredCRC computed as Gen2 Annex F says, the EPC bank laid out word by word, the bits a scheme needs), the
   printer's RFID commands, the comparison of what was read with what was meant.
3. **Printing to RFID printers only as far as a test proves** (ADR 0002): ZPL's `^RS` and `^RF` first, checked
   against the guide and by decoding the hexadecimal written back to the same EPC; no other printer language until
   its RFID commands are proven the same way.
4. **Nothing pretends to touch a UHF tag.** The studio says what writes it (an RFID printer, an encoder) and what
   reads it (a reader whose output is pasted); NFC is written and read where Web NFC exists.
5. **Items** (backlog 6.12 a to f): a, the studio's screen with steps 1 and 2 (mock-ups first); b, the tag's memory
   (step 3); c, writing (step 4: encoder, ZPL, NFC); d, many tags at once; e, reading back; f, the documents, the
   inventory and the test plan.
6. **Many tags at once** (item d; mock-up A of two, as Playwright screenshots of the application in Portuguese): the
   editor's *In bulk* mode in the studio too, step 1's rows (a spreadsheet, pasted rows or a serial sequence) each a
   tag with step 2's and step 3's choices, and in step 4, above the RFID printer, a *Many tags* panel: a CSV an encoder
   takes (`encoderCsv`: each row's EPC from bit 20h, its StoredPC and EPC from bit 10h, its length and URIs, a row with
   no tag kept with its reason in English), one ZPL file with a label a tag (`zplRfidLabels`), and each row's label of
   the Label Studio with its tag (the bulk generator, `BatchRow.rfid` written after each label's `^XA`, in ZPL only).
   B, a step 5 of its own under step 2, put the run far from the printer's choice of bit 10h or 20h, which both use, and
   was set aside.

## 4. Consequences

- The start page's RFID card is no longer *coming soon* once item a is delivered.
- The editor's EPC card and the RFID Studio share one component for the encoding, so that a fix reaches both.
- Lock, kill and access passwords are not offered: a wrong one makes a tag unusable, and no test here can prove it.

## 5. Amendment: the studio by kind of tag (backlog 8.13, 19 December 2026)

The owner asked (18 December 2026) that UHF and NFC tags be told apart, each with its own information and
requirements, and that the drawing follow the chip rather than the 496 bits Gen2's StoredPC allows (its Length counts
at most 31 words; 464 bits with an XPC_W1): no common chip holds that much, and most hold 96 or 128 bits of EPC.

**What differs.** A UHF (RAIN RFID, Gen2) tag is read metres away by a reader; it holds four banks: the reserved bank
(a 32-bit kill password and, on most chips, a 32-bit access password), the EPC bank (StoredCRC, StoredPC and the
EPC), the TID (the chip's maker, model and serial, written at the factory) and, on some chips, user memory. An NFC
tag is read by touching a phone; what a GS1 tag carries there is the GS1 Digital Link URI as an NDEF URI record, not an
EPC, on an NFC Forum Type 2 tag (NXP NTAG213, 215, 216: 144, 504 and 888 bytes of user memory) or Type 5 tag (NXP
ICODE SLIX: 896 bits, 112 bytes; ICODE SLIX2: 2560 bits in 80 blocks, the last kept for a counter).

**Chips, from their makers' documents.** Each figure is read from its maker's document, opened and cited in
`packages/core/src/data/uhf_chips.json`, never from memory: Impinj's M700 Series product brief (M730 128 bits of EPC and
no user memory, M750 96 and 32, M770 and M775 128 and 32, M780 496 and 128, M781 128 and 512) and M800 Series product
brief (M830 128 and 0, M850 96 and 32); NXP's data sheets SL3S1205_15 Rev. 3.6 (UCODE 8 128 and 0, UCODE 8m 96 and 32;
64 bits of reserved memory), SL3S1206 Rev. 3.5 (UCODE 9 96 and 0; a 32-bit kill password only) and SL3S1216 Rev. 3.3
(UCODE 9xe 128 and 0); Alien's Higgs 9 data sheet of 21 February 2020 (a 96-bit EPC expandable to 496 bits by taking
user memory, 688 bits of user memory); NXP's NTAG213/215/216 Rev. 3.2 (section 2.1), ICODE SLIX Rev. 3.4 (section 9.2)
and ICODE SLIX2 Rev. 4.2 (section 2.2). The documents stay outside the repository.

**Sub-items** (under the owner's rule, the recommended split; open to change):

- **a — the UHF chip** (mock-up A of two, as Playwright screenshots of the application in Portuguese: a list *The
  tag's chip* above the drawing; B, a table of every chip with whether it holds the EPC, pushed the memory far down and
  was set aside). Any Gen2 tag, as before, or a chip by maker: the bar becomes the chip's EPC memory, what the EPC
  leaves free hatched, the user memory drawn below; an EPC the chip cannot hold is refused with the reason and the
  chips that hold it, and in bulk the row is left out with it. The chip is kept with the encoding's choices (`chip`),
  so that every row of a bulk run is checked against it.
- **b — the kind of tag and NFC by chip** (delivered with a, the screen as a's mock-up showed it): *UHF* or *NFC*
  at the top of step 3. NFC draws an NFC tag with the NDEF
  message's bytes (the URI record in its TLV, as a Type 2 or Type 5 tag holds it) against the chip's user memory, and
  step 4 leads with writing the NFC tag; the UHF printer and the EPC's forms are UHF's.
- **c — the reserved bank and locking**: drawn and explained (the kill and access passwords, what locking a bank does),
  but still not written: section 4 holds, a wrong password or lock makes a tag unusable, and there is no printer here
  to prove ZPL's `^RL` or a password written by `^RF` (ADR 0002). Offered as a native command only once a test does. *Done
  19 December 2026* (mock-up A of two: a section closed until opened, with the passwords as a bar, each chip's source
  and the Lock command's table; B, the passwords always shown without the table, set aside): the reserved bank from
  each maker's full data sheet — Impinj's M700 Series datasheet v6.2 (section 5.5.1), M775 v1.4 (5.3.1), M780/M781
  v1.3 (5.4.1) and the M700 and M800 Encoding Recommendations v1.0 (2.2): one 32-bit password, kill and access shared
  and aliased; NXP's SL3S1205_15 tables 8 and 9 (two passwords), SL3S1206 table 6 and SL3S1216 table 5 (the access
  password hardwired to 0, locked); Alien's Higgs 9 memory map (two) — and Gen2 V3 6.3.2.1.1 (kill at 00h, access at
  20h) and table 6-61 (the Lock command's actions). Impinj's documents came from distributors' copies, as Impinj's
  support site refuses automated downloads.
