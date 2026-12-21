import { dotsWithin, MM_PER_INCH, snapToDots, type DotSnap } from "./dots.ts";
import { PRINTER_LANGUAGES, type PrinterLanguage } from "./printFile.ts";

// Printer profiles (backlog 3.1): what the print files are made for — the printer's language and resolution, how wide
// it prints — and, for each label, how many whole dots a module takes, within the range of the symbol's specification
// table.

export interface PrinterProfile {
  id: string;
  name: string;
  /** The print head's resolution. */
  dpi: number;
  /** How wide the printer prints, mm: a label wider than this is refused. */
  widthMm: number;
  /** The printer's language (ADR 0002); ZPL when not given, as profiles kept before 31 October 2026 were. */
  language?: PrinterLanguage;
  /**
   * Another maker's printer taking the language by its emulation (backlog 8.30): the maker and the emulation's name.
   * The studio's tests print the language itself, not the emulation, so the page says to try the test label first.
   */
  emulation?: { brand: string; mode: string };
}

/** A profile's language: ZPL unless it says otherwise. */
export function languageOf(profile: Pick<PrinterProfile, "language">): PrinterLanguage {
  return profile.language ?? "zpl";
}

/**
 * A profile for any printer of each language at its common resolutions, four inches wide (104 mm), as most label
 * printers are: ZPL at 152 to 600 dpi, TSPL, EPL2, DPL, PPLA and PPLB at 203 and 300 dpi, CPCL at 203 dpi two, three and
 * four inches wide (EPL2's fonts are defined for
 * those two, and Argox's printers have those two: OS-214 and X-1000+ at 203 dpi, OS-314 and X-3000+ at 300 dpi).
 */
export const GENERIC_PROFILES: readonly PrinterProfile[] = [
  ...[152, 203, 300, 406, 600].map((dpi) => ({ id: `zpl-${dpi}`, name: `Any ZPL printer, ${dpi} dpi, 104 mm`, dpi, widthMm: 104 })),
  ...(["tspl", "epl2", "dpl", "ppla", "pplb"] as const).flatMap((language) => [203, 300].map((dpi) => ({
    id: `${language}-${dpi}`, name: `Any ${PRINTER_LANGUAGES[language].name} printer, ${dpi} dpi, 104 mm`, dpi, widthMm: 104, language,
  }))),
  // Zebra's portable printers (backlog 8.31): 203 dpi, printing 48, 72 or 104 mm wide (two, three and four inches:
  // ZQ310 and ZQ320, ZQ510 and ZQ610, ZQ520, ZQ620 and ZQ630)
  ...([[2, 48], [3, 72], [4, 104]] as const).map(([inches, widthMm]) => ({
    id: `cpcl-203-${inches}in`, name: `Zebra portable printer (CPCL), 203 dpi, ${widthMm} mm`, dpi: 203, widthMm, language: "cpcl" as const,
  })),
];

/**
 * Printers of other makers by the ZPL they emulate (backlog 8.30, the assessment in ADR 0002): their own languages
 * (Honeywell's Fingerprint, SATO's SBPL, Godex's EZPL) have no emulator to prove the studio's commands, but these
 * printers take ZPL as well — Citizen's Cross-Emulation, Honeywell's ZSim, SATO's SZPL, Godex's GZPL, each in their
 * makers' documents — so the ZPL file goes to them, at 203 and 300 dpi, four inches wide.
 */
export const EMULATION_PROFILES: readonly PrinterProfile[] = ([
  ["citizen", "Citizen", "Cross-Emulation"], ["honeywell", "Honeywell", "ZSim"], ["sato", "SATO", "SZPL"], ["godex", "Godex", "GZPL"],
] as const).flatMap(([id, brand, mode]) => [203, 300].map((dpi) => ({
  id: `${id}-zpl-${dpi}`, name: `${brand} printer, ZPL by its emulation (${mode}), ${dpi} dpi, 104 mm`, dpi, widthMm: 104, language: "zpl" as const,
  emulation: { brand, mode },
})));

/** What is wrong with a profile the person described, or null. */
export function profileProblem(profile: Pick<PrinterProfile, "name" | "dpi" | "widthMm" | "language">): string | null {
  if (!profile.name.trim()) return "A profile needs a name.";
  if (profile.language !== undefined && !(profile.language in PRINTER_LANGUAGES)) return "The printer's language is ZPL, TSPL, EPL2, DPL, PPLA, PPLB or CPCL.";
  if (!Number.isFinite(profile.dpi) || profile.dpi < 100 || profile.dpi > 1200) return "The resolution is from 100 to 1200 dpi.";
  if (!Number.isFinite(profile.widthMm) || profile.widthMm < 10 || profile.widthMm > 500) return "The print width is from 10 to 500 mm.";
  return null;
}

export interface ModuleChoice {
  /** The whole dots a module can take within the range, smallest first; empty when none can. */
  choices: DotSnap[];
  /** The one used: the person's, else the nearest to the label's X-dimension within the range, else the nearest. */
  chosen: DotSnap;
  /** Whether the one used lies within the range. */
  inRange: boolean;
}

/**
 * The dots a module takes at `dpi` for a label of X-dimension `xMm` whose table allows [min, max] mm (section 5.12.3):
 * whole dots only, as a printer prints them (dots.ts).
 */
export function moduleChoice(xMm: number, range: readonly [number, number] | null, dpi: number, wanted?: number | null): ModuleChoice {
  const choices = range ? dotsWithin(range[0], range[1], dpi) : [];
  const nearest = snapToDots(xMm, dpi);
  const pick = wanted ? choices.find((c) => c.dots === wanted) : undefined;
  const chosen = pick ?? (choices.length
    ? choices.reduce((best, c) => (Math.abs(c.xMm - xMm) < Math.abs(best.xMm - xMm) ? c : best))
    : nearest);
  const inRange = !range || (chosen.xMm >= range[0] - 1e-9 && chosen.xMm <= range[1] + 1e-9);
  return { choices, chosen, inRange };
}

/** The reason a label of `widthDots` cannot print on the profile's printer, or null. */
export function printWidthProblem(widthDots: number, profile: PrinterProfile): string | null {
  const widthMm = (widthDots / profile.dpi) * MM_PER_INCH;
  return widthMm > profile.widthMm + 1e-9
    ? `The label is ${widthMm.toFixed(1)} mm wide; ${profile.name} prints ${profile.widthMm} mm. Choose a smaller size or another printer.`
    : null;
}
