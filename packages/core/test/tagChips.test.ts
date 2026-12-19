import { describe, expect, it } from "vitest";
import { chipHolds, LOCK_ACTIONS, reservedBank, chipLayout, chipMisfit, chipName, chipsHolding, EPC_CHOICES, epcOf, epcSchemes, ndefLayout, ndefUriMessage, NFC_CHIPS, nfcChip, nfcMisfit, tagFor, UHF_CHIPS, uhfChip, type Identification } from "../src/index.ts";

// The UHF chips of the RFID Studio's step 3 (backlog 8.13 a): each one's memory as its maker's document gives it, and
// whether an EPC fits it.

const chip = (id: string) => uhfChip(id)!;

describe("UHF_CHIPS", () => {
  it("gives each chip's EPC and user memory as its maker's document does", () => {
    const table = Object.fromEntries(UHF_CHIPS.map((c) => [chipName(c), [c.epcBits, c.epcMaxBits ?? null, c.userBits]]));
    expect(table).toEqual({
      // Impinj M700 Series product brief (010325) and M800 Series product brief (120224), specifications tables
      "Impinj M730": [128, null, 0], "Impinj M750": [96, null, 32], "Impinj M770": [128, null, 32], "Impinj M775": [128, null, 32],
      "Impinj M780": [496, null, 128], "Impinj M781": [128, null, 512], "Impinj M830": [128, null, 0], "Impinj M850": [96, null, 32],
      // NXP SL3S1205_15 Rev. 3.6 tables 6 and 7, SL3S1206 Rev. 3.5 table 5, SL3S1216 Rev. 3.3 table 4
      "NXP UCODE 8": [128, null, 0], "NXP UCODE 8m": [96, null, 32], "NXP UCODE 9": [96, null, 0], "NXP UCODE 9xe": [128, null, 0],
      // Alien Higgs 9 data sheet, 21 February 2020: 96-bit EPC expandable to 496, 688 bits of user memory
      "Alien Higgs 9": [96, 496, 688],
    });
  });

  it("names each chip's source and keeps its ids unique", () => {
    expect(new Set(UHF_CHIPS.map((c) => c.id)).size).toBe(UHF_CHIPS.length);
    for (const c of UHF_CHIPS) expect(c.source).toMatch(/^(Impinj|NXP|Alien Technology), .*(table|map)/);
    expect(uhfChip("")).toBeUndefined();
    expect(uhfChip("nobody-x1")).toBeUndefined();
  });
});

describe("chipHolds, chipsHolding, chipLayout and chipMisfit", () => {
  it("fits an EPC zero-filled to the word into the chip's EPC memory", () => {
    expect(chipHolds(chip("impinj-m750"), 96)).toBe(true);
    expect(chipHolds(chip("impinj-m750"), 97)).toBe(false);
    expect(chipHolds(chip("impinj-m730"), 128)).toBe(true);
    expect(chipHolds(chip("impinj-m730"), 113)).toBe(true); // 113 bits take 8 words, 128 bits
    expect(chipHolds(chip("impinj-m730"), 129)).toBe(false);
  });

  it("names the chips that hold a long EPC: SGTIN-198's 208 bits only on the M780 and the Higgs 9", () => {
    expect(chipsHolding(198).map(chipName)).toEqual(["Impinj M780", "Alien Higgs 9"]);
    expect(chipsHolding(496).map(chipName)).toEqual(["Impinj M780", "Alien Higgs 9"]);
    expect(chipsHolding(96)).toHaveLength(UHF_CHIPS.length);
  });

  it("lays the bank out: the EPC's words, the memory left free, the user memory", () => {
    expect(chipLayout(chip("impinj-m770"), 96)).toEqual({ epc: 96, free: 32, user: 32 });
    expect(chipLayout(chip("impinj-m780"), 198)).toEqual({ epc: 208, free: 288, user: 128 });
    expect(chipLayout(chip("alien-higgs-9"), 96)).toEqual({ epc: 96, free: 0, user: 688 });
    // the Higgs 9 grows its EPC into its user memory: what is left of the user memory is not said
    expect(chipLayout(chip("alien-higgs-9"), 198)).toEqual({ epc: 208, free: 0, user: null });
    expect(chipLayout(chip("nxp-ucode-9"), 198)).toBeNull();
  });

  it("says why an EPC does not fit", () => {
    expect(chipMisfit(chip("impinj-m730"), 198)).toBe("An EPC of 198 bits does not fit the Impinj M730's 128 bits of EPC memory.");
    expect(chipMisfit(chip("alien-higgs-9"), 198)).toBeNull();
  });
});

describe("tagFor with a chip", async () => {
  const schemes = await epcSchemes();
  const gtin: Identification = { key: "01", value: "09506000134352", qualifiers: { "21": "ABC-12345" }, attributes: [] };
  const { result } = epcOf({ id: gtin, stem: "", gcp: null, choices: { ...EPC_CHOICES, prefix: 7 } }, schemes);

  it("leaves a row out when its EPC does not fit the chip chosen, with the reason", () => {
    expect(result.epc?.scheme).toBe("sgtin-198");
    expect(tagFor(5, result, { umi: false, hazmat: false, chip: "impinj-m730" })).toEqual({ row: 5, error: "An EPC of 198 bits does not fit the Impinj M730's 128 bits of EPC memory." });
    expect(tagFor(5, result, { umi: false, hazmat: false, chip: "impinj-m780" }).bank?.bits).toBe(198);
    expect(tagFor(5, result, { umi: false, hazmat: false, chip: "" }).bank?.bits).toBe(198);
    expect(tagFor(5, result, { umi: false, hazmat: false }).bank?.bits).toBe(198);
  });
});

describe("the chips' memory", () => {
  it("is whole 16-bit words, so that an EPC fits by its bits alone", () => {
    for (const c of UHF_CHIPS) for (const bits of [c.epcBits, c.epcMaxBits ?? c.epcBits, c.userBits]) expect(bits % 16).toBe(0);
  });
});

describe("NFC_CHIPS, ndefLayout and nfcMisfit (8.13 b)", () => {
  const nfc = (id: string) => nfcChip(id)!;

  it("gives each chip's tag type and user memory as NXP's data sheets do", () => {
    expect(Object.fromEntries(NFC_CHIPS.map((c) => [c.name, [c.type, c.userBytes, c.presetBytes]]))).toEqual({
      // NTAG213/215/216 Rev. 3.2, section 2.1 (144, 504 or 888 bytes) and table 5 (NTAG213's lock control TLV 01 03 A0 0C 34)
      NTAG213: [2, 144, 5], NTAG215: [2, 504, 0], NTAG216: [2, 888, 0],
      // ICODE SLIX Rev. 3.4 section 9.2 (28 blocks of 4 bytes); ICODE SLIX2 Rev. 4.2 section 2.2 (80 blocks, the last the counter's)
      "ICODE SLIX": [5, 112, 0], "ICODE SLIX2": [5, 316, 0],
    });
    for (const c of NFC_CHIPS) expect(c.source).toMatch(/^NXP, .*Rev\. [\d.]+, .*(section|table)/);
    expect(new Set(NFC_CHIPS.map((c) => c.id)).size).toBe(NFC_CHIPS.length);
    expect(nfcChip("")).toBeUndefined();
  });

  it("lays an NDEF message out as the tag holds it: CC on a Type 5, the preset TLVs, the message TLV, the terminator", () => {
    expect(ndefLayout(30)).toEqual({ cc: 0, preset: 0, tlv: 2, message: 30, terminator: 1, used: 33, memory: null });
    expect(ndefLayout(30, nfc("nxp-ntag213"))).toMatchObject({ cc: 0, preset: 5, tlv: 2, used: 38, memory: 144 });
    expect(ndefLayout(30, nfc("nxp-icode-slix"))).toMatchObject({ cc: 4, preset: 0, tlv: 2, used: 37, memory: 112 });
    // from 255 bytes the TLV's length takes 3 bytes (FFh and two)
    expect(ndefLayout(254).tlv).toBe(2);
    expect(ndefLayout(255).tlv).toBe(4);
  });

  it("measures a GS1 Digital Link URI's message and says when a chip cannot hold it", () => {
    const uri = "https://id.gs1.org/01/09506000134376/21/6789";
    const bytes = ndefUriMessage(uri).length;
    // a short record: its header, type length, payload length, type U and the prefix code, then the URI after https://
    expect(bytes).toBe(5 + uri.length - "https://".length);
    expect(nfcMisfit(nfc("nxp-ntag213"), bytes)).toBeNull();
    // NTAG213: 144 bytes less its 5 preset, 2 of TLV and 1 terminator leave 136 for the message
    expect(nfcMisfit(nfc("nxp-ntag213"), 136)).toBeNull();
    expect(nfcMisfit(nfc("nxp-ntag213"), 137)).toBe("The NDEF message takes 145 bytes: more than the NXP NTAG213's 144 bytes of user memory.");
    // ICODE SLIX: 112 less the CC's 4, 2 of TLV and 1 terminator leave 105
    expect(nfcMisfit(nfc("nxp-icode-slix"), 105)).toBeNull();
    expect(nfcMisfit(nfc("nxp-icode-slix"), 106)).not.toBeNull();
  });
});

// The reserved bank (backlog 8.13 c): drawn and explained, never written (ADR 0008 section 4).
describe("reservedBank and LOCK_ACTIONS", () => {
  it("gives each chip's access password as its maker's document does", () => {
    const table = Object.fromEntries(UHF_CHIPS.map((c) => [chipName(c), c.access]));
    expect(table).toEqual({
      // Impinj M700 datasheet v6.2 5.5.1, M775 v1.4 5.3.1, M780/M781 v1.3 5.4.1, M700 and M800 Encoding Recommendations v1.0 2.2
      "Impinj M730": "shared", "Impinj M750": "shared", "Impinj M770": "shared", "Impinj M775": "shared",
      "Impinj M780": "shared", "Impinj M781": "shared", "Impinj M830": "shared", "Impinj M850": "shared",
      // NXP SL3S1205_15 tables 8 and 9; SL3S1206 table 6 and SL3S1216 table 5: access password hardwired to 0, locked
      "NXP UCODE 8": "own", "NXP UCODE 8m": "own", "NXP UCODE 9": "none", "NXP UCODE 9xe": "none",
      // Alien Higgs 9 memory map: RES-Kill Pwd 00h to 1Fh, RES-Access Pwd 20h to 3Fh
      "Alien Higgs 9": "own",
    });
    for (const c of UHF_CHIPS) expect(c.reservedSource).toMatch(/^(Impinj|NXP|Alien Technology), .*(section|table|map)/);
  });

  it("lays the kill password at 00h and the access password at 20h, 32 bits each (Gen2 6.3.2.1.1)", () => {
    expect(reservedBank()).toEqual([
      { field: "kill", start: 0, bits: 32, holds: "gen2" },
      { field: "access", start: 32, bits: 32, holds: "gen2" },
    ]);
    expect(reservedBank(chip("nxp-ucode-8")).map((p) => p.holds)).toEqual(["own", "own"]);
    expect(reservedBank(chip("impinj-m730")).map((p) => p.holds)).toEqual(["shared", "shared"]);
    expect(reservedBank(chip("nxp-ucode-9")).map((p) => p.holds)).toEqual(["own", "none"]);
  });

  it("gives the Lock command's four actions in the order of Gen2's table 6-61", () => {
    expect(LOCK_ACTIONS.map((a) => `${a.lock}${a.permalock} ${a.id}`)).toEqual([
      "00 unlocked", "01 permanently-unlocked", "10 locked", "11 permanently-locked",
    ]);
  });
});
