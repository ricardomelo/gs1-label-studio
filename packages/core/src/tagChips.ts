import data from "./data/uhf_chips.json";
import nfcData from "./data/nfc_chips.json";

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

/** An NFC chip's user memory as its maker's data sheet gives it (backlog 8.13 b). */
export interface NfcChip {
  /** The id kept in the choices, such as nxp-ntag213. */
  id: string;
  maker: string;
  name: string;
  /** The NFC Forum tag type: 2 (ISO/IEC 14443 A, NTAG) or 5 (ISO/IEC 15693, ICODE). */
  type: number;
  /** The user memory in bytes, where the NDEF message goes. */
  userBytes: number;
  /** Bytes of the user memory the chip is delivered with before the NDEF TLV (NTAG213's lock control TLV). */
  presetBytes: number;
  source: string;
}

/** Common NFC chips (data/nfc_chips.json: their figures and each one's source). */
export const NFC_CHIPS: readonly NfcChip[] = nfcData.chips;

/** The NFC chip by its id; undefined for "" (any NFC tag) or an id not listed. */
export const nfcChip = (id: string): NfcChip | undefined => NFC_CHIPS.find((chip) => chip.id === id);

/** An NDEF message as an NFC tag's user memory holds it, in bytes. */
export interface NdefLayout {
  /** A Type 5 tag's capability container, in its first block (NFC Forum Type 5 Tag); a Type 2 tag's is outside. */
  cc: number;
  /** The TLVs the chip is delivered with (NTAG213's lock control TLV). */
  preset: number;
  /** The NDEF message TLV's type and length: 2 bytes, 4 from 255 bytes of message. */
  tlv: number;
  message: number;
  /** The terminator TLV, FEh. */
  terminator: number;
  /** All of them. */
  used: number;
  /** The user memory, null for any tag. */
  memory: number | null;
}

/**
 * The bytes an NDEF message takes on an NFC tag (NFC Forum Type 2 and Type 5 Tag specifications): the NDEF message TLV
 * (03h, its length in 1 byte or in 3 from 255 bytes), the message, the terminator TLV FEh; on a Type 5 tag the
 * capability container's 4 bytes first. NXP's NTAG data sheet shows the same at delivery: 03h 00h FEh after NTAG213's
 * lock control TLV (tables 5 to 7).
 */
export function ndefLayout(messageBytes: number, chip?: NfcChip): NdefLayout {
  const cc = chip?.type === 5 ? 4 : 0;
  const preset = chip?.presetBytes ?? 0;
  const tlv = messageBytes < 255 ? 2 : 4;
  return { cc, preset, tlv, message: messageBytes, terminator: 1, used: cc + preset + tlv + messageBytes + 1, memory: chip?.userBytes ?? null };
}

/** Why an NDEF message does not fit the NFC chip, in English (translated where it is shown); null when it fits. */
export function nfcMisfit(chip: NfcChip, messageBytes: number): string | null {
  const { used } = ndefLayout(messageBytes, chip);
  if (used <= chip.userBytes) return null;
  const name = `${chip.maker} ${chip.name}`;
  const memory = chip.userBytes;
  return `The NDEF message takes ${used} bytes: more than the ${name}'s ${memory} bytes of user memory.`;
}
