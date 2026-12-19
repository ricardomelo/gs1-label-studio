import data from "./data/uhf_chips.json";

// The chips of RAIN RFID (UHF, Gen2) tags and their memory (backlog 8.13 a, ADR 0008 section 5): the RFID Studio's
// step 3 draws the tag the person will buy, its EPC bank as large as the chip's and its user memory, and says when the
// EPC chosen does not fit. Each figure is taken from its maker's document, named in `source`, never from memory: a chip
// missing here is "any Gen2 tag", sized by the EPC alone (up to the 496 bits the StoredPC's Length allows).

/** A UHF chip's memory as its maker's data sheet gives it. */
export interface UhfChip {
  /** The id kept in the choices: the maker and the chip in lower case, such as impinj-m730. */
  id: string;
  maker: string;
  name: string;
  /** The EPC memory in bits, without the StoredCRC and the StoredPC. */
  epcBits: number;
  /** The most EPC bits the chip takes when it can grow its EPC into its user memory (Alien Higgs 9). */
  epcMaxBits?: number;
  /** The user memory (bank 11b) in bits; for a chip that grows its EPC, with the EPC at its usual size. */
  userBits: number;
  /** The maker's document and where the figures are in it. */
  source: string;
}

/** Common UHF chips, by maker (data/uhf_chips.json: their figures and each one's source). */
export const UHF_CHIPS: readonly UhfChip[] = data.chips;

/** The chip by its id; undefined for "" (any Gen2 tag) or an id no longer listed. */
export const uhfChip = (id: string): UhfChip | undefined => UHF_CHIPS.find((chip) => chip.id === id);

/** The most EPC bits the chip holds. */
export const chipEpcLimit = (chip: UhfChip): number => chip.epcMaxBits ?? chip.epcBits;

/**
 * Whether an EPC of so many bits fits the chip's EPC memory. A tag holds it zero-filled to the word, but every chip's
 * EPC memory is whole words, so the bits alone decide.
 */
export const chipHolds = (chip: UhfChip, bits: number): boolean => bits <= chipEpcLimit(chip);

/** The listed chips that hold an EPC of so many bits. */
export const chipsHolding = (bits: number): UhfChip[] => UHF_CHIPS.filter((chip) => chipHolds(chip, bits));

/** The chip's name with its maker: Impinj M730. */
export const chipName = (chip: UhfChip): string => `${chip.maker} ${chip.name}`;

/**
 * The EPC bank as the chip lays it out for an EPC of so many bits: the bits the EPC takes (zero-filled to the word),
 * the chip's EPC memory left after them, and its user memory. A chip that grows its EPC (Higgs 9) takes the words
 * beyond its usual size from its user memory, as its data sheet says, so its user memory is not given then. Null when
 * the EPC does not fit.
 */
export function chipLayout(chip: UhfChip, bits: number): { epc: number; free: number; user: number | null } | null {
  if (!chipHolds(chip, bits)) return null;
  const epc = Math.ceil(bits / 16) * 16;
  if (epc > chip.epcBits) return { epc, free: 0, user: null };
  return { epc, free: chip.epcBits - epc, user: chip.userBits };
}

/** Why an EPC does not fit the chip, in English (translated where it is shown); null when it fits. */
export function chipMisfit(chip: UhfChip, bits: number): string | null {
  if (chipHolds(chip, bits)) return null;
  const name = chipName(chip);
  const limit = chipEpcLimit(chip);
  return `An EPC of ${bits} bits does not fit the ${name}'s ${limit} bits of EPC memory.`;
}
