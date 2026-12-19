/**
 * The EPC of a key for RFID and NFC tags (backlog item 1.8): every key the EPC Tag Data Standard encodes in a scheme
 * defined before TDS 2.0 — SGTIN, SSCC, SGLN, GRAI, GIAI, GSRN, GSRNP, GDTI, SGCN, CPI, ITIP — as its binary string
 * (hexadecimal and base 64), tag URI and pure identity URI, and as the compressed GS1 Digital Link URI an NFC tag emits
 * (GS1 Digital Link URI: Compression Technical Standard for EPC binary strings 1.0.0: https://<stem>/eh<hexadecimal> or
 * /ex<base 64>). Ported from the resolver's `portal/epc.py` (its ADR 0010, section 8; ADR 0004 here) and checked
 * against it.
 *
 * The encoding follows the EPC Tag Data Translation artefacts (`data/epc_schemes.json`, the resolver's file, generated
 * from the TDT artefacts by its `tools/gen_epc_schemes.py`): the key's GS1 Digital Link path is matched by the scheme's
 * GS1_DIGITAL_LINK level for the company prefix's length, the level's EXTRACT rules give the EPC's fields, and the
 * BINARY, TAG_ENCODING and PURE_IDENTITY levels write them out (TDT 3.x). For each key the schemes are tried in order —
 * the 96-bit one first, then the longer one that takes alphanumeric values — and the first whose rules accept the
 * values is used. The artefacts' patterns are Python's: `re.match` anchors at the start only, hence `^(?:…)`.
 *
 * The partition of the GS1 Company Prefix needs its length, which the key does not say: the caller gives it (the
 * person's choice, or GS1's GCP length table, gcp.ts).
 */
export interface EpcField {
  seq?: string | number;
  name: string;
  bitLength?: string | number;
  length?: string | number;
  compaction?: string;
  decimalMinimum?: string;
  decimalMaximum?: string;
  padChar?: string;
  padDir?: string;
}
export interface EpcOption {
  optionKey: string;
  pattern: string;
  grammar: string;
  fields: EpcField[];
}
export interface EpcRule {
  type: string;
  seq: string | number;
  newFieldName: string;
  function: string;
}
export interface EpcLevel {
  options: EpcOption[];
  rules: EpcRule[];
}
export interface EpcScheme {
  name: string;
  tagLength: string | number | null;
  levels: Record<"GS1_DIGITAL_LINK" | "BINARY" | "TAG_ENCODING" | "PURE_IDENTITY", EpcLevel>;
}

/** The schemes of each primary key, in the order they are tried (GDTI-113 left out: TDS 2.0 deprecates it). */
export const KEY_SCHEMES: Record<string, string[]> = {
  "01": ["SGTIN-96", "SGTIN-198"], "00": ["SSCC-96"], "414": ["SGLN-96", "SGLN-195"],
  "8003": ["GRAI-96", "GRAI-170"], "8004": ["GIAI-96", "GIAI-202"], "8018": ["GSRN-96"], "8017": ["GSRNP-96"],
  "253": ["GDTI-96", "GDTI-174"], "255": ["SGCN-96"], "8010": ["CPI-96", "CPI-var"], "8006": ["ITIP-110", "ITIP-212"],
};
/**
 * What a key needs before it has an EPC: a key qualifier, or a serial component after the key's fixed digits (GRAI: 14
 * digits, GDTI and GCN: 13); a GLN without extension is encoded with the extension 0 (TDS 6.3.3).
 */
export const MINIMUM: Record<string, { qualifier?: string; serialAfter?: number }> = {
  "01": { qualifier: "21" }, "8006": { qualifier: "21" }, "8010": { qualifier: "8011" },
  "8003": { serialAfter: 14 }, "253": { serialAfter: 13 }, "255": { serialAfter: 13 },
};
/** Key qualifiers that are part of an EPC (the others — a batch, a variant — are not). */
export const EPC_QUALIFIERS = ["21", "254", "8011"];
export const PARTITION_LENGTHS = [6, 7, 8, 9, 10, 11, 12];
/** GS1 AI encodable character set 82. */
const CSET_82 = new Set("!\"%&'()*+,-./0123456789:;<=>?ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz");
const BASE64_URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** TDS section 7 (Table I.3.1-1): characters escaped in the strings of an EPC URI ('#' only occurs in a CPI). */
const URN_ESCAPES: Record<string, string> = { '"': "%22", "#": "%23", "%": "%25", "&": "%26", "/": "%2F", "<": "%3C", ">": "%3E", "?": "%3F" };
/** Characters a GS1 Digital Link path keeps as they are in the TDT artefacts' patterns; the others are %-escaped. */
const URL_SAFE = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"._-');

/** The key cannot be written as an EPC; `code` is the resolver's message code. */
export class EpcError extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(EPC_MESSAGES[code]?.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? "")) ?? code);
    this.name = "EpcError";
  }
}

const EPC_MESSAGES: Record<string, string> = {
  "epc.needsQualifier": "This key's EPC needs its qualifier ({qualifier}), such as the serial number.",
  "epc.needsSerial": "This key's EPC needs its serial component after the first {serialAfter} digits.",
  "epc.unsupported": "This key has no EPC scheme in the EPC Tag Data Standard.",
  "epc.notEncodable": "These values fit no EPC scheme of this key (too long, or with characters an EPC cannot carry).",
  "epc.schemeUnknown": "{scheme} is not an EPC scheme of this key; its schemes are {schemes}.",
  "epc.schemeShort": "{scheme} cannot hold these values: its serial component is digits only, without a leading zero, and no larger than its bits allow. {other} holds them.",
  "epc.schemeLong": "{scheme} cannot hold these values (too long, or with characters it cannot carry).",
  "epc.prefixLength": "Choose the company prefix length (6 to 12 digits).",
  "epc.filterInvalid": "Invalid filter (0 to 7).",
  "epc.hostname": "A '++' EPC carries the GS1 Digital Link URI's hostname: up to 63 characters of the GS1 set, such as example.com.",
  "epc.notDecodable": "This hexadecimal is not an EPC as the EPC Tag Data Standard writes it.",
  "epc.uriNotDecodable": "This URI is not an EPC as the EPC Tag Data Standard writes it.",
  "epc.aidcUnknown": "({ai}) cannot follow an EPC: the EPC Tag Data Standard has no encoding for it.",
  "epc.aidcValue": "The value of ({ai}) does not fit its encoding after the EPC (EPC Tag Data Standard, table F).",
  "epc.aidcTwice": "({ai}) is already in the EPC.",
  "epc.notGcp": "GS1's list says this key's range is not a GS1 Company Prefix: choose the prefix's length to write an EPC.",
  "epc.notListed": "GS1's list of {date} has no entry for this key: choose the company prefix length.",
  "epc.choosePrefix": "Choose the company prefix length, or load GS1's GCP length table.",
  "epc.prefixFromList": "A company prefix of {n} digits, from GS1's list of {date}.",
};

export interface Epc {
  /** Lower case, as in the tag URI: sgtin-96, sscc-96, … */
  scheme: string;
  filter: number;
  bits: string;
  /**
   * The EPC bank's contents from bit 20h: the binary string zero-filled to the 16-bit word boundary, as a tag holds it
   * and an RFID encoder takes it (TDS 2.3: the PC bits' Length counts 16-bit words; "the EPC is then zero-filled to the
   * word boundary"). The resolver showed `linkHex` here, which is shorter for the schemes whose length is not a
   * multiple of 16 (SGTIN-198, SGLN-195, GRAI-170, GIAI-202, ITIP, CPI-var).
   */
  hex: string;
  /** The binary string in hexadecimal, filled to 4 bits only: the resolver's form, in the NFC link /eh… */
  linkHex: string;
  /** The binary string in base64url, filled to 6 bits: the NFC link /ex… */
  base64: string;
  tagUri: string;
  pureIdentity: string;
  /** The binary string's blocks, in order (backlog 8.15): they cover `bits` from its first bit to its last. */
  blocks: EpcBlock[];
}

/**
 * What a block of an EPC's binary string is: the header (the scheme), the filter, the partition (the company prefix's
 * length), the GS1 Company Prefix, the key's reference (item, serial, location, document type, asset…), the serial
 * component, an ITIP's piece and total, the zeros that end a CPI's characters or fill a 96-bit SSCC, GSRN or GSRNP.
 */
export type EpcBlockKind = "header" | "filter" | "partition" | "companyPrefix" | "reference" | "serial" | "piece" | "total" | "terminator" | "reserved";

export interface EpcBlock {
  kind: EpcBlockKind;
  /** The TDT artefacts' field name (itemref, serialref, cpiserial…); absent for the grammar's literal bits. */
  field?: string;
  /** Its first bit in the binary string, from 0. */
  start: number;
  bits: string;
  /**
   * What the bits say: the header in hexadecimal, a number in decimal, the company prefix and a reference with their
   * leading zeros, a serial's characters; a serial component prepended with 1 (SGCN) without its 1.
   */
  value: string;
}

const BLOCK_KINDS: Record<string, EpcBlockKind> = {
  filter: "filter", gs1companyprefix: "companyPrefix", serial: "serial", cpiserial: "serial", prependedserial: "serial",
  piece: "piece", total: "total",
};

function hexOf(bits: string, boundary = 4): string {
  const padded = bits + "0".repeat((boundary - (bits.length % boundary)) % boundary);
  let out = "";
  for (let i = 0; i < padded.length; i += 4) out += parseInt(padded.slice(i, i + 4), 2).toString(16);
  return out;
}

function base64Of(bits: string): string {
  const padded = bits + "0".repeat((6 - (bits.length % 6)) % 6);
  let out = "";
  for (let i = 0; i < padded.length; i += 6) out += BASE64_URL[parseInt(padded.slice(i, i + 6), 2)];
  return out;
}

const pyMatch = (pattern: string, text: string) => new RegExp(`^(?:${pattern})`).exec(text);

function option(level: EpcLevel, key: string): EpcOption | undefined {
  return level.options.find((o) => o.optionKey === key);
}

/** [isLiteral, text] for each token of a TDT grammar ('literal' or field name). */
function tokens(grammar: string): [boolean, string][] {
  return [...grammar.matchAll(/'[^']*'|\S+/g)].map(([t]) => (t.startsWith("'") ? [true, t.slice(1, -1)] : [false, t]));
}

function checksum(digits: string): string {
  let sum = 0;
  [...digits].reverse().forEach((d, i) => (sum += Number(d) * (i % 2 === 0 ? 3 : 1)));
  return String((10 - (sum % 10)) % 10);
}

export function urnEscape(text: string): string {
  return [...text].map((c) => URN_ESCAPES[c] ?? c).join("");
}

export function urlEscape(text: string): string {
  return [...text]
    .map((c) => (URL_SAFE.has(c) ? c : [...new TextEncoder().encode(c)].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join("")))
    .join("");
}

/** Python's urllib.parse.unquote: %XX sequences decoded as UTF-8, malformed ones left as they are. */
function unquote(text: string): string {
  return text.replace(/(%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

const isDigits = (s: string) => /^[0-9]+$/.test(s);

/** The functions of the artefacts' rules (TDT Table 3-3). */
function call(fn: string, values: Record<string, string>): string {
  const match = /^(\w+)\((.*)\)$/s.exec(fn.trim());
  if (!match) throw new EpcError("epc.notEncodable");
  const [, name, raw] = match;
  const arg = (token: string) => {
    const t = token.trim();
    if (t in values) return values[t]!;
    if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1);
    if (isDigits(t)) return t;
    throw new EpcError("epc.notEncodable");
  };
  const args = raw!.split(",").map(arg);
  switch (name) {
    case "SUBSTR": {
      const start = Number(args[1]);
      return args.length > 2 ? args[0]!.slice(start, start + Number(args[2])) : args[0]!.slice(start);
    }
    case "CONCAT":
      return args.join("");
    case "GS1CHECKSUM":
      return checksum(args[0]!);
    case "URLENCODE":
      return urlEscape(args[0]!);
    case "URLDECODE":
    case "URNDECODE":
      return unquote(args[0]!);
    case "URNENCODE":
      return urnEscape(args[0]!);
    default:
      throw new EpcError("epc.notEncodable");
  }
}

function run(level: EpcLevel, kind: string, values: Record<string, string>): void {
  for (const rule of level.rules.filter((r) => r.type === kind).sort((a, b) => Number(a.seq) - Number(b.seq))) {
    values[rule.newFieldName] = call(rule.function, values);
  }
}

/** A string compacted at 6 or 7 bits per character (TDT 3.13), or null when a character does not fit. */
function characters(text: string, compaction: string): string | null {
  if (compaction === "7-bit") {
    return [...text].every((c) => CSET_82.has(c)) ? [...text].map((c) => c.charCodeAt(0).toString(2).padStart(7, "0")).join("") : null;
  }
  if (compaction === "6-bit") {
    // TDS 14.3.6: the characters 0x20 to 0x5F, written as their low 6 bits
    if (![...text].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0x5f)) return null;
    return [...text].map((c) => (c.charCodeAt(0) & 0x3f).toString(2).padStart(6, "0")).join("");
  }
  return null;
}

/** The BINARY grammar filled in, with its blocks, or null when a value does not fit its field. */
function binary(opt: EpcOption, values: Record<string, string>): { bits: string; blocks: EpcBlock[] } | null {
  const fields = Object.fromEntries(opt.fields.map((f) => [f.name, f]));
  const all = tokens(opt.grammar);
  const blocks: EpcBlock[] = [];
  let bits = "";
  const block = (kind: EpcBlockKind, part: string, value: string, field?: string) => {
    blocks.push({ kind, ...(field ? { field } : {}), start: bits.length, bits: part, value });
    bits += part;
  };
  for (const [index, [literal, token]] of all.entries()) {
    if (literal) {
      // the first literal is the header; the one after the filter the partition; zeros elsewhere end a CPI's
      // characters or fill a 96-bit scheme
      if (index === 0) block("header", token, parseInt(token, 2).toString(16).toUpperCase().padStart(2, "0"));
      else if (all[index - 1]?.[1] === "filter") block("partition", token, String(parseInt(token, 2)));
      else block(index === all.length - 1 ? "reserved" : "terminator", token, "0");
      continue;
    }
    const spec = fields[token]!;
    const value = values[token] ?? "";
    const length = spec.bitLength ? Number(spec.bitLength) : null;
    if (spec.compaction) {
      const part = characters(value, spec.compaction);
      if (part === null || !value || (length !== null && part.length > length)) return null;
      block(BLOCK_KINDS[token] ?? "reference", length ? part.padEnd(length, "0") : part, value, token);
      continue;
    }
    if (value && !isDigits(value)) return null;
    // a number without a fixed width (a serial of a 96-bit scheme) is written without leading zeros (TDS 14.3.2):
    // "012" goes to the longer scheme, which keeps it as characters
    if (value && !spec.length && value !== BigInt(value).toString()) return null;
    const number = BigInt(value || "0");
    const minimum = BigInt(spec.decimalMinimum ?? "0");
    const maximum = spec.decimalMaximum !== undefined ? BigInt(spec.decimalMaximum) : 2n ** BigInt(length!) - 1n;
    if (!(minimum <= number && number <= maximum) || number >= 2n ** BigInt(length!)) return null;
    const shown = token === "prependedserial" ? (values.serial ?? value.slice(1)) : value;
    block(BLOCK_KINDS[token] ?? "reference", number.toString(2).padStart(length!, "0"), shown, token);
  }
  return pyMatch(opt.pattern, bits) ? { bits, blocks } : null;
}

/**
 * A TAG_ENCODING or PURE_IDENTITY URI: the level's FORMAT rules, then its grammar, numbers padded as its fields say;
 * null unless the level's own pattern accepts it.
 */
function text(level: EpcLevel, key: string, given: Record<string, string>): string | null {
  const opt = option(level, key)!;
  const values = { ...given };
  run(level, "FORMAT", values);
  const fields = Object.fromEntries(opt.fields.map((f) => [f.name, f]));
  let out = "";
  for (const [literal, token] of tokens(opt.grammar)) {
    if (literal) {
      out += token;
      continue;
    }
    let value = values[token] ?? "";
    const spec = fields[token] ?? ({} as EpcField);
    if (spec.padChar && spec.length && Number(spec.length)) {
      value = spec.padDir === "LEFT" ? value.padStart(Number(spec.length), spec.padChar) : value;
    }
    out += value;
  }
  return pyMatch(opt.pattern, out) ? out : null;
}

/** The GS1 Digital Link path the artefacts read: the key and the qualifiers that are part of an EPC. */
export function epcPathOf(ai: string, value: string, qualifiers: Record<string, string>): string {
  let path = `/${ai}/${urlEscape(value)}`;
  for (const q of EPC_QUALIFIERS) if (qualifiers[q]) path += `/${q}/${urlEscape(qualifiers[q]!)}`;
  if (ai === "414" && !qualifiers["254"]) path += "/254/0"; // a GLN without extension: the extension 0 (TDS 6.3.3)
  return path;
}

/** What the key lacks before it has an EPC ({qualifier: "21"} or {serialAfter: 14}), or null. */
export function epcMissing(ai: string, value: string, qualifiers: Record<string, string>): { qualifier?: string; serialAfter?: number } | null {
  const rule = MINIMUM[ai] ?? {};
  if (rule.qualifier && !qualifiers[rule.qualifier]) return { qualifier: rule.qualifier };
  if (rule.serialAfter && value.length <= rule.serialAfter) return { serialAfter: rule.serialAfter };
  return null;
}

/** The filter a key's EPC takes by default: 1 (point of sale) for trade items, 0 (all others) for the other keys. */
export function defaultFilter(ai: string): number {
  return ai === "01" || ai === "8006" ? 1 : 0;
}

/**
 * The EPC of a key (and its EPC qualifiers) with a company prefix of `prefixLength` digits: in the first of the key's
 * schemes that holds the values, or in the one named (backlog 8.14: `SGTIN-198` for a serial SGTIN-96 could hold),
 * refused with the reason when it cannot hold them.
 */
export function encodeEpc(
  schemes: Record<string, EpcScheme>,
  ai: string,
  value: string,
  qualifiers: Record<string, string>,
  prefixLength: number,
  filter = 1,
  only?: string,
): Epc {
  if (!(ai in KEY_SCHEMES)) throw new EpcError("epc.unsupported", { key: ai });
  if (!PARTITION_LENGTHS.includes(prefixLength)) throw new EpcError("epc.prefixLength");
  if (!Number.isInteger(filter) || filter < 0 || filter > 7) throw new EpcError("epc.filterInvalid");
  const need = epcMissing(ai, value, qualifiers);
  if (need) throw new EpcError(need.qualifier ? "epc.needsQualifier" : "epc.needsSerial", need as Record<string, string | number>);
  const path = epcPathOf(ai, value, qualifiers);
  const key = String(prefixLength);
  const all = KEY_SCHEMES[ai]!;
  const named = only ? all.find((name) => name.toLowerCase() === only.toLowerCase()) : undefined;
  if (only && !named) throw new EpcError("epc.schemeUnknown", { scheme: only, schemes: all.join(", ") });
  for (const name of named ? [named] : all) {
    const scheme = schemes[name]!;
    const levels = scheme.levels;
    const link = levels.GS1_DIGITAL_LINK;
    const opt = option(link, key);
    const match = opt ? pyMatch(opt.pattern, path) : null;
    if (!opt || !match) continue;
    const values: Record<string, string> = {
      gs1companyprefixlength: key, filter: String(filter), tagLength: String(scheme.tagLength ?? ""),
    };
    for (const spec of opt.fields) values[spec.name] = match[Number(spec.seq)] ?? "";
    try {
      run(link, "EXTRACT", values);
      run(levels.BINARY, "FORMAT", values);
      const filled = binary(option(levels.BINARY, key)!, values);
      if (filled === null) continue;
      const { bits, blocks } = filled;
      const tagUri = text(levels.TAG_ENCODING, key, values);
      const pureIdentity = text(levels.PURE_IDENTITY, key, values);
      if (!tagUri || !pureIdentity) continue;
      return {
        scheme: name.toLowerCase(), filter, bits, hex: hexOf(bits, 16), linkHex: hexOf(bits), base64: base64Of(bits),
        tagUri, pureIdentity, blocks,
      };
    } catch {
      continue; // a rule that cannot apply to these values: the next scheme
    }
  }
  if (named) {
    // why the scheme named cannot: a short scheme's serial is a number; the scheme that can is named
    const other = all.find((name) => name !== named && (() => {
      try {
        encodeEpc(schemes, ai, value, qualifiers, prefixLength, filter, name);
        return true;
      } catch {
        return false;
      }
    })());
    if (other && /-(96|110)$/.test(named)) throw new EpcError("epc.schemeShort", { scheme: named, other });
    throw new EpcError("epc.schemeLong", { scheme: named });
  }
  throw new EpcError("epc.notEncodable", { key: ai });
}

/** The part of a key value where the GS1 Company Prefix starts: after a GTIN's or ITIP's indicator, an SSCC's
 * extension digit and a GRAI's filler zero. */
export function companyPart(ai: string, value: string): string {
  return ["01", "8006", "00", "8003"].includes(ai) ? value.slice(1) : value;
}

/** What a digit of a key is to its EPC (backlog 8.15), as the owner's course colours them. */
export type KeyPartKind = "indicator" | "extension" | "filler" | "companyPrefix" | "reference" | "check" | "serial" | "piece" | "total";

/** The digits of the fixed part of the key that the check digit closes, after the company part starts. */
const CHECKED: Record<string, number> = { "01": 13, "8006": 13, "00": 17, "414": 13, "8018": 18, "8017": 18, "253": 13, "255": 13, "8003": 13 };

/**
 * A key value cut as its EPC takes it (backlog 8.15): a GTIN's or ITIP's indicator digit, an SSCC's extension digit,
 * a GRAI's filler zero; the GS1 Company Prefix of `prefixLength` digits; the reference; the check digit, which no EPC
 * carries; then an ITIP's piece and total, and the serial component of a GDTI, GCN or GRAI. A GIAI and a CPI have no
 * check digit: the rest is their reference.
 */
export function keyParts(ai: string, value: string, prefixLength: number): { kind: KeyPartKind; text: string }[] {
  const parts: { kind: KeyPartKind; text: string }[] = [];
  const add = (kind: KeyPartKind, text: string) => text && parts.push({ kind, text });
  const lead = value.length - companyPart(ai, value).length;
  add(ai === "00" ? "extension" : ai === "8003" ? "filler" : "indicator", value.slice(0, lead));
  add("companyPrefix", value.slice(lead, lead + prefixLength));
  const fixed = CHECKED[ai];
  if (fixed === undefined) {
    add("reference", value.slice(lead + prefixLength));
    return parts;
  }
  const end = lead + fixed;
  add("reference", value.slice(lead + prefixLength, end - 1));
  add("check", value.slice(end - 1, end));
  if (ai === "8006") {
    add("piece", value.slice(end, end + 2));
    add("total", value.slice(end + 2, end + 4));
  } else add("serial", value.slice(end));
  return parts;
}

let loaded: Promise<Record<string, EpcScheme>> | undefined;

/** The TDT schemes (about 550 KB), loaded once, when the EPC is first needed. */
export function epcSchemes(): Promise<Record<string, EpcScheme>> {
  loaded ??= import("./data/epc_schemes.json").then((module) => {
    const data = (module.default ?? module) as unknown as { schemes: EpcScheme[] };
    return Object.fromEntries(data.schemes.map((s) => [s.name, s]));
  });
  return loaded;
}

export interface DecodedEpc {
  /** Lower case, as in the tag URI: sgtin-96, sscc-96, … */
  scheme: string;
  filter: number;
  /** The company prefix's length, which the binary string's partition says. */
  prefixLength: number;
  /** The key, then the qualifiers that are part of the EPC, as the GS1 Digital Link path carries them. */
  elements: [string, string][];
  tagUri: string;
  pureIdentity: string;
  /** The GS1 Digital Link URI on id.gs1.org. */
  digitalLink: string;
}

/** A field of a BINARY grammar read back: a number written out in decimal, or characters until a zero character. */
function unbinary(spec: EpcField, bits: string): string {
  if (spec.compaction) {
    const size = spec.compaction === "7-bit" ? 7 : 6;
    let out = "";
    for (let i = 0; i + size <= bits.length; i += size) {
      const code = parseInt(bits.slice(i, i + size), 2);
      if (code === 0) break;
      // TDS 14.3.6: a 6-bit character is the low six bits of 0x20 to 0x5F
      out += String.fromCharCode(size === 6 && code < 0x20 ? code | 0x40 : code);
    }
    return out;
  }
  const value = BigInt(`0b${bits || "0"}`).toString();
  // a field of no digits (a GRAI's asset type under a 12-digit prefix) is written as zero bits (TDS 14.3.2)
  if (spec.length !== undefined && spec.length !== "" && Number(spec.length) === 0) return "";
  return spec.length && Number(spec.length) ? value.padStart(Number(spec.length), "0") : value;
}

/** The fields of a classic EPC, from whichever level was read, written out at every level; null when one refuses them. */
function written(scheme: EpcScheme, key: string, values: Record<string, string>): DecodedEpc | null {
  const path = text(scheme.levels.GS1_DIGITAL_LINK, key, { ...values, uriStem: "" });
  const tagUri = text(scheme.levels.TAG_ENCODING, key, values);
  const pureIdentity = text(scheme.levels.PURE_IDENTITY, key, values);
  if (!path || !tagUri || !pureIdentity) return null;
  const parts = path.split("/").slice(1);
  const elements: [string, string][] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) elements.push([parts[i]!, unquote(parts[i + 1]!)]);
  // the extension 0 a GLN without extension takes (TDS 6.3.3) is not data
  const data = elements.filter(([ai, v], i) => !(i > 0 && ai === "254" && v === "0"));
  return {
    scheme: scheme.name.toLowerCase(), filter: Number(values.filter ?? 0), prefixLength: Number(key), elements: data,
    tagUri, pureIdentity, digitalLink: `https://id.gs1.org${data.map(([ai, v]) => `/${ai}/${urlEscape(v)}`).join("")}`,
  };
}

/**
 * A classic EPC (one of the schemes defined before TDS 2.0) read from its hexadecimal, as it is on a tag (zero-filled
 * to a 16-bit word or not), or from its tag URI or pure identity URI: the level whose pattern takes it gives the fields
 * (TDT 3.x, decoding), the other levels write them back, the GS1 Digital Link path among them. A pure identity URI
 * says no filter nor scheme: the key's first scheme that takes it, with the filter 0. Null when no scheme takes it.
 */
export function decodeEpc(schemes: Record<string, EpcScheme>, input: string): DecodedEpc | null {
  const uri = input.trim();
  const level = uri.startsWith("urn:epc:tag:") ? "TAG_ENCODING" : uri.startsWith("urn:epc:id:") ? "PURE_IDENTITY" : null;
  if (level) {
    const order = [...Object.values(KEY_SCHEMES).flat(), ...Object.keys(schemes)];
    for (const name of new Set(order)) {
      const scheme = schemes[name];
      if (!scheme) continue;
      for (const opt of scheme.levels[level].options) {
        const match = pyMatch(opt.pattern, uri);
        if (!match) continue;
        const values: Record<string, string> = { gs1companyprefixlength: opt.optionKey, tagLength: String(scheme.tagLength ?? "") };
        try {
          for (const spec of opt.fields) values[spec.name] = match[Number(spec.seq)] ?? "";
          run(scheme.levels[level], "EXTRACT", values);
          const read = written(scheme, opt.optionKey, values);
          if (read) return read;
        } catch {
          continue;
        }
      }
    }
    return null;
  }
  const clean = input.replace(/\s+/g, "");
  if (!/^[0-9A-Fa-f]+$/.test(clean)) return null;
  const all = [...clean].map((c) => parseInt(c, 16).toString(2).padStart(4, "0")).join("");
  for (const scheme of Object.values(schemes)) {
    const length = scheme.tagLength ? Number(scheme.tagLength) : null;
    const bits = length === null ? all : all.slice(0, length);
    // the zero fill after the binary string, to the word boundary or the end of the EPC memory, is zeros only
    if (length !== null && /1/.test(all.slice(length))) continue;
    for (const opt of scheme.levels.BINARY.options) {
      const match = pyMatch(opt.pattern, bits);
      if (!match) continue;
      const values: Record<string, string> = { gs1companyprefixlength: opt.optionKey, tagLength: String(scheme.tagLength ?? "") };
      try {
        for (const spec of opt.fields) values[spec.name] = unbinary(spec, match[Number(spec.seq)] ?? "");
        run(scheme.levels.BINARY, "EXTRACT", values);
        const read = written(scheme, opt.optionKey, values);
        if (read) return read;
      } catch {
        continue;
      }
    }
  }
  return null;
}
