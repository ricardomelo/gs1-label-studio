import { useEffect, useRef, useState } from "react";
import { workDifferences, type Work, type WorkDifference } from "@gs1-label-studio/core";
import { en, formatNumber, locale, t } from "./i18n.ts";

// Two labels or two versions of a work compared (backlog 8.24, review item 8; mock-up A of two: A and B side by side, the
// drawing's changed pixels in red and the differences listed; B, a dialog with the drawings laid over each other). The
// label shown is kept as A; then another work is opened (Open… or Open B…) or the label is changed, and B is the label
// as it now is, drawn by the editor itself. Nothing leaves the browser; A lasts for the visit.

interface Kept {
  name: string;
  svg: string;
  work: Work;
  at: Date;
}

interface Props {
  /** The label shown: its drawing, its work and its file name. */
  svg: string | undefined;
  work: Work;
  name: string;
  /** Opens a work file in the editor (the header's Open…). */
  onOpen: () => void;
}

const FIELDS: Record<string, string> = {
  Mode: en("Mode"), Key: en("Key"), "Symbol picked": en("Symbol picked"), Page: en("Page"), "Printer profile": en("Printer profile"),
  "Printer resolution": en("Printer resolution"), "Module dots": en("Module dots"),
};
const VALUES: Record<string, string> = { yes: en("yes"), no: en("no"), recommended: en("recommended"), one: en("one code"), bulk: en("in bulk") };

/** A difference's field in the language shown. */
export function fieldText(difference: WorkDifference): string {
  const { field } = difference;
  let match: RegExpExecArray | null;
  if ((match = /^Setting (.+)$/.exec(field))) return t("Setting {name}", { name: match[1]! });
  if ((match = /^Step 2: (.+)$/.exec(field))) return t("Step 2: {question}", { question: match[1]! });
  if ((match = /^Page element (\S+) \((\w+)\)$/.exec(field))) return t("Page element {id} ({kind})", { id: match[1]!, kind: match[2]! });
  return FIELDS[field] ? t(FIELDS[field]) : field;
}

const valueText = (value: string) => (value === "" ? "—" : VALUES[value] ? t(VALUES[value]) : value);

/** The SVG's size in millimetres, from its width and height. */
function sizeMm(svg: string): [number, number] | null {
  const match = /<svg[^>]*\swidth="([\d.]+)mm"[^>]*\sheight="([\d.]+)mm"/.exec(svg);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** The drawing as pixels, `width` wide. */
async function pixels(svg: string, width: number, height: number): Promise<Uint8ClampedArray> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image(width, height);
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Drawn = { same: true } | { changed: number; url: string } | { sizes: [[number, number], [number, number]] } | null;

/** The two drawings compared pixel for pixel: B faded, the pixels that differ from A in red. */
async function compareDrawings(a: string, b: string): Promise<Drawn> {
  const [sa, sb] = [sizeMm(a), sizeMm(b)];
  if (!sa || !sb) return null;
  if (Math.abs(sa[0] - sb[0]) > 0.01 || Math.abs(sa[1] - sb[1]) > 0.01) return { sizes: [sa, sb] };
  const width = 480;
  const height = Math.max(1, Math.round((width * sa[1]) / sa[0]));
  const [pa, pb] = await Promise.all([pixels(a, width, height), pixels(b, width, height)]);
  const out = new ImageData(width, height);
  let changed = 0;
  for (let i = 0; i < pa.length; i += 4) {
    const la = (pa[i]! + pa[i + 1]! + pa[i + 2]!) / 3;
    const lb = (pb[i]! + pb[i + 1]! + pb[i + 2]!) / 3;
    const differs = Math.abs(la - lb) > 96;
    if (differs) changed++;
    out.data.set(differs ? [220, 38, 38, 255] : [lb + (255 - lb) * 0.75, lb + (255 - lb) * 0.75, lb + (255 - lb) * 0.75, 255], i);
  }
  if (!changed) return { same: true };
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(out, 0, 0);
  return { changed: changed / (width * height), url: canvas.toDataURL("image/png") };
}

export function CompareSection({ svg, work, name, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<Kept | null>(null);
  const [drawn, setDrawn] = useState<Drawn>(null);
  const last = useRef(0);

  useEffect(() => {
    if (!kept || !svg) return setDrawn(null);
    const run = ++last.current;
    compareDrawings(kept.svg, svg).then((value) => run === last.current && setDrawn(value), () => run === last.current && setDrawn(null));
  }, [kept, svg]);

  const differences = kept ? workDifferences(kept.work, work) : [];
  const keep = () => svg && setKept({ name, svg, work, at: new Date() });
  return (
    <details className="compare" open={open} onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}>
      <summary>{t("Compare two labels or versions")}</summary>
      <p className="hint">
        {t("Keep the label shown as A, then open another work or change this one: B is the label as it now is, drawn beside A with what differs.")}
      </p>
      {kept && (
        <>
          <div className="compare-row">
            <figure>
              <figcaption>{t("A · {name}, kept at {time}", { name: kept.name, time: kept.at.toLocaleTimeString(locale(), { timeStyle: "short" }) })}</figcaption>
              <div className="compare-drawing" dangerouslySetInnerHTML={{ __html: kept.svg }} />
            </figure>
            <figure>
              <figcaption>{t("B · {name}, now", { name })}</figcaption>
              {svg ? <div className="compare-drawing" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="hint">{t("No label to draw yet.")}</p>}
            </figure>
            <figure>
              <figcaption>{t("What differs in the drawing")}</figcaption>
              {drawn && "url" in drawn && <img className="compare-drawing" src={drawn.url} alt={t("B with the pixels that differ from A in red")} />}
            </figure>
          </div>
          <p className="hint" role="status">
            {drawn && "same" in drawn && t("The drawings are the same, pixel for pixel.")}
            {drawn && "url" in drawn && t("{percent} % of the drawing differs: in red.", { percent: formatNumber(Math.max(0.1, drawn.changed * 100), 1) })}
            {drawn && "sizes" in drawn && t("The labels differ in size: A {a}, B {b}.", {
              a: `${formatNumber(drawn.sizes[0][0], 1)} × ${formatNumber(drawn.sizes[0][1], 1)} mm`,
              b: `${formatNumber(drawn.sizes[1][0], 1)} × ${formatNumber(drawn.sizes[1][1], 1)} mm`,
            })}{" "}
            {differences.length === 0
              ? t("The works are the same.")
              : differences.length === 1 ? t("1 difference in the work:") : t("{n} differences in the work:", { n: differences.length })}
          </p>
          {differences.length > 0 && (
            <table className="compare-table">
              <thead>
                <tr>
                  <th>{t("What")}</th>
                  <th>A</th>
                  <th>B</th>
                </tr>
              </thead>
              <tbody>
                {differences.map((d) => (
                  <tr key={`${d.kind}-${d.field}`}>
                    <td>{fieldText(d)}</td>
                    <td className="mono">{valueText(d.a)}</td>
                    <td className="mono">{valueText(d.b)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      <div className="sign-row">
        <button type="button" className={kept ? "btn" : "btn primary"} disabled={!svg} onClick={keep}>
          {kept ? t("Keep this label as A instead") : t("Keep this label as A")}
        </button>
        {kept && (
          <>
            <button type="button" className="btn" onClick={onOpen}>{t("Open B from a file…")}</button>
            <button type="button" className="btn" onClick={() => setKept(null)}>{t("Stop comparing")}</button>
          </>
        )}
      </div>
    </details>
  );
}
