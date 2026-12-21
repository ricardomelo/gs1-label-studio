import type { DesignElement } from "./design.ts";
import type { Work, WorkValue } from "./work.ts";

// Two labels or two versions of a work compared (backlog 8.24, review item 8; mock-up A of two: A and B side by side in
// a Compare card of the label's column, the drawing's changed pixels in red and the differences listed; B, a dialog
// with the two drawings laid over each other). What differs between two works, field by field: the data, step 2's
// answers and the symbol picked, each label setting, the page of a label of one's own element by element, and the
// printer. The drawing's differences are the page's (it draws both labels as the editor does); this is the list.

export type DifferenceKind = "data" | "symbol" | "setting" | "page" | "printer";

export interface WorkDifference {
  kind: DifferenceKind;
  /** What differs, in English: "(10)", "Key", "Setting size", "Page element 3 (text)", "Printer profile"… */
  field: string;
  /** Each side's value as text; "" where that side has none. */
  a: string;
  b: string;
}

const text = (value: WorkValue | undefined): string =>
  value === undefined || value === null ? "" : Array.isArray(value) ? value.join(", ") : String(value);

/** JSON with each object's keys in order, so that the same element read back in another order is the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** An element of a label of one's own as text, without its id: what it is, where and with what. */
function elementText(element: DesignElement | undefined): string {
  if (!element) return "";
  const { id: _id, ...rest } = element as DesignElement & { id: string };
  return canonical(rest);
}

/** The differences between work A and work B, in the order the editor shows them; none for the same work. */
export function workDifferences(a: Work, b: Work): WorkDifference[] {
  const out: WorkDifference[] = [];
  const add = (kind: DifferenceKind, field: string, x: string, y: string) => {
    if (x !== y) out.push({ kind, field, a: x, b: y });
  };
  add("data", "Mode", a.mode, b.mode);
  add("data", "Key", `(${a.identification.key}) ${a.identification.value.trim()}`, `(${b.identification.key}) ${b.identification.value.trim()}`);
  // Qualifiers and attributes by their AI, in the order they come in A, then those only B has
  const values = (work: Work) => {
    const map = new Map<string, string>();
    for (const [ai, value] of Object.entries(work.identification.qualifiers)) if (value.trim()) map.set(ai, value.trim());
    for (const [ai, value] of work.identification.attributes) if (ai) map.set(ai, value.trim());
    return map;
  };
  const va = values(a);
  const vb = values(b);
  for (const ai of new Set([...va.keys(), ...vb.keys()])) add("data", `(${ai})`, va.get(ai) ?? "", vb.get(ai) ?? "");
  const parameters = (work: Work) => new Map((work.identification.parameters ?? []).filter(([n]) => n).map(([n, v]) => [n, v]));
  const pa = parameters(a);
  const pb = parameters(b);
  for (const name of new Set([...pa.keys(), ...pb.keys()])) add("data", `?${name}`, pa.get(name) ?? "", pb.get(name) ?? "");
  // Step 2 and the symbol
  for (const question of new Set([...Object.keys(a.answers), ...Object.keys(b.answers)]) as Set<keyof Work["answers"]>) {
    const answer = (work: Work) => (work.answers[question] === undefined ? "" : work.answers[question] ? "yes" : "no");
    add("symbol", `Step 2: ${question}`, answer(a), answer(b));
  }
  const picked = (work: Work) => (work.picked ? work.picked.symbol + (work.picked.with ? ` + ${work.picked.with}` : "") : "recommended");
  add("symbol", "Symbol picked", picked(a), picked(b));
  // The label's settings, by the editor's names
  for (const name of new Set([...Object.keys(a.settings), ...Object.keys(b.settings)])) {
    add("setting", `Setting ${name}`, text(a.settings[name]), text(b.settings[name]));
  }
  // A label of one's own: its size, then each element by its id
  const page = (work: Work) => (work.page ? `${work.page.widthMm} × ${work.page.heightMm} mm` : "");
  add("page", "Page", page(a), page(b));
  const ea = new Map((a.page?.elements ?? []).map((e) => [e.id, e]));
  const eb = new Map((b.page?.elements ?? []).map((e) => [e.id, e]));
  for (const id of new Set([...ea.keys(), ...eb.keys()])) {
    const kind = (ea.get(id) ?? eb.get(id))!.kind;
    add("page", `Page element ${id} (${kind})`, elementText(ea.get(id)), elementText(eb.get(id)));
  }
  // The printer
  add("printer", "Printer profile", a.printer?.profile.name ?? "", b.printer?.profile.name ?? "");
  add("printer", "Printer resolution", a.printer ? `${a.printer.profile.dpi} dpi` : "", b.printer ? `${b.printer.profile.dpi} dpi` : "");
  add("printer", "Module dots", text(a.printer?.moduleDots), text(b.printer?.moduleDots));
  return out;
}
