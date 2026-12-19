import { describe, expect, it } from "vitest";
import { chipHolds, chipLayout, chipMisfit, chipName, chipsHolding, EPC_CHOICES, epcOf, epcSchemes, tagFor, UHF_CHIPS, uhfChip, type Identification } from "../src/index.ts";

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
