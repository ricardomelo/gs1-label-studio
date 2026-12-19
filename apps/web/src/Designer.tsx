import {
  aiEntry, boxOf, carriesTime, DATE_FORMATS, PICTURE_THRESHOLD, formatDate, imageHeightMm, isDateAi, isFullYearDate, isPercentEncoded, percentDecode, TIME_FORMATS, type DesignImage, type DesignPictogram, MONTH_NAMES, PICTOGRAM_NAMES, PICTOGRAM_SEGMENTS, PICTOGRAMS, pictogramContours, pictogramLabel, type PictogramName, ROTATIONS, type Rotation, SIZES, type MonthLanguage, SYMBOLOGIES, type DesignBox, type DesignElement, type DesignLine, type DesignPage, type DesignSymbol, type DesignText, type ErrorLevel, type PlacedElement, type SymbologyId,
} from "@gs1-label-studio/core";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { en, formatNumber, locale, t, tm } from "./i18n.ts";
import { canDarken, darkened, percentOf, pictureFromFile, thresholdOf } from "./picture.ts";
import { gridLines, rulerTicks } from "./guides.ts";
import { freeCorner, heldMove, keyMoved, MOVE_KEYS, type MoveKey } from "./place.ts";
import { handleAt, heldResize, keyResized, resized, RESIZE_KEYS, TEXT_HEIGHTS, type ResizeKey, type SymbolSizing } from "./resize.ts";
import { keyEnd, placeSaid, sizeSaid } from "./said.ts";
import { ENVIRONMENT_NAMES, HRI_CHOICES } from "./texts.ts";
import { DesignerSymbolOptions } from "./DesignerSymbolOptions.tsx";
import { SplitButton } from "./SplitButton.tsx";

// A label of one's own (backlog 4.2, mock-up A of two, 3 November 2026): in step 3, "Label" offers it; the page on the
// canvas with its barcodes and text blocks, each selected by a click and moved by dragging it; "+ Barcode" and
// "+ Text" over the canvas; under it the page's size, the elements and the selected one's properties. Then (step b,
// mock-up B of two, the owner's choice of 3 November 2026) "+ Shape" beside them: a line across or down, a box
// outlined or filled, the shape chosen in its properties. Then (step c) a date field in a format, {17:DD/MM/YYYY}.
// Then (step d, mock-up A of two, taken under the owner's rule of 29 October) "+ Image": the file chosen at once and
// placed 20 mm wide, its height from its proportions, in black and white as label printers print it; B added an empty
// image to choose its file in the properties, with a preview of the black and white. Then rotation (mock-up A of two,
// taken under the owner's rule): a barcode, a text block or an image turned 0°, 90°, 180° or 270° by four buttons in its
// properties, its box's top left corner kept; B turned the chosen element a quarter at a time from a button over the
// canvas. A QR code stays upright: it reads in any direction, and ZPL prints it upright only. Then an image's darkness
// (mock-up A of two, 6 November 2026, taken under the owner's rule): a slider from lighter to darker in its properties,
// 5 to 95 per cent; B offered five steps in a list. Then resizing by dragging a corner (mock-up A of two, 7 November
// 2026, taken under the owner's rule): one handle at the chosen element's bottom right corner, its top left corner kept
// (resize.ts); B had a handle at each corner. An element run past the label's edge keeps its handle at the edge, in
// red, and dragging it puts the corner under the pointer (mock-up A of two, 7 November 2026, taken under the owner's
// rule; B drew the whole outline past the edge). Then resizing from the keyboard (mock-up A of two, 7 November 2026,
// taken under the owner's rule): Tab reaches the handle, a button, and the arrow keys move its corner, Shift by 5 mm,
// a hint under it while it has the keyboard's focus; B gave the keyboard to the element's outline, the arrows moving it.
// Then moving from the keyboard (mock-up A of two, 7 November 2026, taken under the owner's rule): Tab reaches the
// chosen element's outline, just before its handle, and the arrow keys move it, Shift by 5 mm (place.ts keyMoved); B
// moved it by the arrow keys on its button in the list of elements. Then what an arrow key did, said after it (mock-up
// B of two, 7 November 2026, taken under the owner's rule): the hint under the outline or the handle starts with the
// element's new place or size, and a live region tells a screen reader the same (said.ts); A told the screen reader alone.
// Then the keyboard's order (mock-up A of two, 8 November 2026, taken under the owner's rule): the outline and the handle
// come before the panel, so "On the label" beside the chosen element in the list takes the focus to its outline, and
// Escape on the outline or the handle brings it back to the element's row; B sent the focus to the outline as soon as an
// element was chosen in the list. Then the grid and rulers (mock-up A of two, 8 November 2026, taken under the owner's
// rule; guides.ts): one button over the canvas turns them on or off; B had the grid alone, from a button by the zoom.
// Then pictograms (backlog 6.5, 6.13): + Pictogram places one; its arrow lists them by segment, each with its letters or
// drawing, and the one chosen is added and becomes what the button adds (mock-up A of two, 15 November 2026, taken
// under the owner's rule: the owner asked for an arrow beside the button); B left the choice to the properties' list,
// which is now grouped by segment as B showed.

/** The symbols a barcode on the page can be: as step 3 offers them, not GS1 QR Code (ADR 0003). */
const OFFERED = Object.values(SYMBOLOGIES).filter((symbology) => symbology.id !== "gs1-qrcode");
const STEP_MM = 0.5; // dragging moves an element by half millimetres
const IMAGE_WIDTH_MM = 20; // a new image's width
const IMAGE_FILES = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml";

const round = (mm: number) => Math.round(mm / STEP_MM) * STEP_MM;

/** A new text block's month language: the interface's (the owner, 3 November 2026). */
const interfaceMonths = (): MonthLanguage => {
  const language = locale();
  return language === "pt-BR" ? "pt" : language;
};

/** The month languages a text block offers, each named with its December. */
const MONTH_LANGUAGES: { id: MonthLanguage; name: () => string }[] = [
  { id: "en", name: () => t("English ({dec})", { dec: MONTH_NAMES.en[11]! }) },
  { id: "pt", name: () => t("Portuguese ({dec})", { dec: MONTH_NAMES.pt[11]! }) },
  { id: "es", name: () => t("Spanish ({dec})", { dec: MONTH_NAMES.es[11]! }) },
  { id: "fr", name: () => t("French ({dec})", { dec: MONTH_NAMES.fr[11]! }) },
  { id: "de", name: () => t("German ({dec})", { dec: MONTH_NAMES.de[11]! }) },
  { id: "it", name: () => t("Italian ({dec})", { dec: MONTH_NAMES.it[11]! }) },
];

function nextId(page: DesignPage): string {
  const used = page.elements.map((e) => Number(e.id.replace(/^e/, "")) || 0);
  return `e${Math.max(0, ...used) + 1}`;
}

/** The page a label of one's own starts with: 100 × 60 mm, the symbol of step 3 at the top left, a line of text below. */
export function startingPage(symbology: SymbologyId, firstAi: string | undefined): DesignPage {
  return {
    widthMm: 100,
    heightMm: 60,
    elements: [
      { id: "e1", kind: "symbol", symbology, ais: null, size: 100, hri: true, xMm: 2, yMm: 2 },
      { id: "e2", kind: "text", text: firstAi ? `{${firstAi}}` : t("Text"), heightMm: 3, months: interfaceMonths(), xMm: 4, yMm: 52 },
    ],
  };
}

/** The name an element goes by in the list and in the problems: its symbol, its text's first line, a line or a box with its size. */
export function elementName(element: DesignElement): string {
  if (element.kind === "symbol") return tm(SYMBOLOGIES[element.symbology].name);
  if (element.kind === "text") return `“${element.text.split("\n")[0] || t("Text")}”`;
  if (element.kind === "image") return t("Image {name}", { name: element.name });
  if (element.kind === "pictogram") return t("Pictogram {letters}", { letters: pictogramName(element.pictogram) });
  if (element.kind === "line") {
    const mm = formatNumber(element.lengthMm);
    return element.vertical ? t("Line down {mm} mm", { mm }) : t("Line across {mm} mm", { mm });
  }
  const size = { w: formatNumber(element.widthMm), h: formatNumber(element.heightMm) };
  return element.filled ? t("Filled box {w} × {h} mm", size) : t("Box {w} × {h} mm", size);
}

/** The mark beside an element's name in the list. */
function elementIcon(element: DesignElement): string {
  if (element.kind === "symbol") return "▥";
  if (element.kind === "text") return "T";
  if (element.kind === "image") return "▨";
  if (element.kind === "pictogram") return "▭";
  return "◇";
}

/** A shape: a line across or down, a box outlined or filled (the core's line and box). */
type Shape = "across" | "down" | "box" | "filled";
const BOX_SIDE_MM = 20; // a box made from a line takes the line's length one way and this the other

function shapeOf(element: DesignLine | DesignBox): Shape {
  if (element.kind === "line") return element.vertical ? "down" : "across";
  return element.filled ? "filled" : "box";
}

/** The shape changed to another, its corner and thickness kept, and the length it shares with the new one. */
function reshaped(element: DesignLine | DesignBox, shape: Shape): DesignLine | DesignBox {
  const { id, xMm, yMm, thicknessMm } = element;
  if (shape === "across" || shape === "down") {
    const lengthMm = element.kind === "line" ? element.lengthMm : shape === "across" ? element.widthMm : element.heightMm;
    return { id, kind: "line", vertical: shape === "down", lengthMm, thicknessMm, xMm, yMm };
  }
  const [widthMm, heightMm] = element.kind === "box" ? [element.widthMm, element.heightMm]
    : element.vertical ? [BOX_SIDE_MM, element.lengthMm] : [element.lengthMm, BOX_SIDE_MM];
  return { id, kind: "box", widthMm, heightMm, thicknessMm, filled: shape === "filled", xMm, yMm };
}

interface ToolsProps {
  page: DesignPage;
  selected: string | null;
  symbology: SymbologyId;
  onChange: (page: DesignPage, selected: string | null) => void;
  /** Whether the grid and rulers are drawn, and turning them on or off. */
  guides: boolean;
  onGuides: (on: boolean) => void;
}

/** The image file's name, without its extension, as the element is named. */
const imageName = (file: File) => file.name.replace(/\.[^.]+$/, "") || file.name;

/**
 * Whether a key pressed removes the chosen element (backlog 6.9, the owner, 13 November 2026): Delete or Backspace, as
 * in drawing programs, when the focus is on the label's canvas, its tools, the designer's buttons or nowhere; never in
 * a field, where the keys edit its text, nor with Ctrl, Alt or the Command key, which belong to the browser.
 */
export function removesElement(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "target">): boolean {
  if ((event.key !== "Delete" && event.key !== "Backspace") || event.ctrlKey || event.altKey || event.metaKey) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (!target || target === document.body || target === document.documentElement) return true;
  if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return false;
  return target.closest(".canvas-frame, .design-tools, .designer") !== null;
}

// The core's one-word names, which its catalogue of messages cannot hold (a message has a space): translated here
en("Sterile");
en("Non-sterile");
en("Manufacturer");
en("Fragile");
en("Healthcare");
en("Logistics");

/** What a pictogram goes by: its letters (STERILE EO), or its name for a drawing, in the page's language. */
function pictogramName(name: PictogramName): string {
  return PICTOGRAMS[name].cells ? pictogramLabel(name) : tm(PICTOGRAMS[name].name);
}

/** A pictogram as the editor shows it in a list (backlog 6.13): its letters in their cells, or its drawing. */
function PictogramMark({ name }: { name: PictogramName }) {
  const { cells, drawing } = PICTOGRAMS[name];
  if (cells) {
    return (
      <span className="pictogram-mark">
        {cells.map((letters) => (
          <span key={letters}>{letters}</span>
        ))}
      </span>
    );
  }
  const d = pictogramContours(name).map((contour) => contour.map(([x, y], i) => `${i ? "L" : "M"}${(x * 100).toFixed(1)},${(y * 100).toFixed(1)}`).join("") + "Z").join("");
  return (
    <svg className="pictogram-drawing" viewBox={`0 0 ${drawing!.aspect * 100} 100`} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The pictograms in + Pictogram's menu, each under its segment's heading (backlog 6.13, mock-up A of two). */
function pictogramChoices() {
  return PICTOGRAM_NAMES.map((name) => {
    const segment = PICTOGRAM_SEGMENTS.find((s) => s.segment === PICTOGRAMS[name].segment)!;
    return { value: name, text: tm(PICTOGRAMS[name].name), group: `${tm(segment.name)} · ${tm(segment.source)}`, icon: <PictogramMark name={name} /> };
  });
}

/** + Barcode, + Text, + Shape, + Pictogram, + Image, the grid and rulers, and Delete, over the canvas. */
export function DesignerTools({ page, selected, symbology, onChange, guides, onGuides }: ToolsProps) {
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What was removed, said to a screen reader (backlog 6.9): the button's or the key's work, its element gone from sight
  const [removed, setRemoved] = useState("");
  const remove = () => {
    const element = page.elements.find((e) => e.id === selected);
    if (!element) return false;
    setRemoved(t("Removed: {name}", { name: elementName(element) }));
    onChange({ ...page, elements: page.elements.filter((e) => e.id !== selected) }, null);
    return true;
  };
  // Said once: an element chosen again clears it, so that the next removal is said even under the same name
  useEffect(() => {
    if (selected) setRemoved("");
  }, [selected]);
  const removeNow = useRef(remove);
  removeNow.current = remove;
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !removesElement(event)) return;
      if (removeNow.current()) event.preventDefault(); // nor anything else the key would do
    };
    document.addEventListener("keydown", keyDown);
    return () => document.removeEventListener("keydown", keyDown);
  }, []);
  // A new element never lands exactly on another: a step right and down from one at its corner (place.ts)
  const add = (element: DesignElement) => {
    const placed = { ...element, ...freeCorner(page, element.xMm, element.yMm) };
    onChange({ ...page, elements: [...page.elements, placed] }, placed.id);
  };
  // + Pictogram (backlog 6.13): the pictogram last chosen from its arrow, UDI at first, at its own height
  const [pictogram, setPictogram] = useState<PictogramName>("udi");
  const addPictogram = (name: PictogramName) => add({ id: nextId(page), kind: "pictogram", pictogram: name, heightMm: PICTOGRAMS[name].heightMm, xMm: 4, yMm: 4 });
  const addImage = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const picture = await pictureFromFile(chosen);
      setProblem(null);
      add({ id: nextId(page), kind: "image", name: imageName(chosen), picture, widthMm: IMAGE_WIDTH_MM, xMm: 4, yMm: 4 });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <div className="design-tools" data-pane="label" data-beside="">
      <button type="button" className="btn" onClick={() => add({ id: nextId(page), kind: "symbol", symbology, ais: null, size: 100, hri: true, xMm: 2, yMm: 2 })}>
        {t("+ Barcode")}
      </button>
      <button type="button" className="btn" onClick={() => add({ id: nextId(page), kind: "text", text: t("Text"), heightMm: 3, months: interfaceMonths(), xMm: 4, yMm: 4 })}>
        {t("+ Text")}
      </button>
      <button type="button" className="btn" onClick={() => add({ id: nextId(page), kind: "line", vertical: false, lengthMm: 40, thicknessMm: 0.5, xMm: 4, yMm: 4 })}>
        {t("+ Shape")}
      </button>
      <SplitButton
        text={t("+ Pictogram")}
        title={t("Adds the pictogram {name}; the arrow lists them all, by segment", { name: pictogramName(pictogram) })}
        menuLabel={t("Choose a pictogram")}
        heading={t("Pictograms by segment: the one chosen is added, and the button adds it again")}
        menuClass="scrolls"
        onClick={() => addPictogram(pictogram)}
        value={pictogram}
        choices={pictogramChoices()}
        onChoose={(name) => {
          setPictogram(name);
          addPictogram(name);
        }}
      />
      <button type="button" className="btn" onClick={() => file.current?.click()}>
        {t("+ Image")}
      </button>
      <input
        ref={file}
        type="file"
        accept={IMAGE_FILES}
        hidden
        data-testid="image-file"
        onChange={(e) => {
          void addImage(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <span className="grow" />
      <button
        type="button"
        className="btn toggle"
        aria-pressed={guides}
        data-testid="guides"
        title={t("Lines every few millimetres over the label, and rulers along its top and left")}
        onClick={() => onGuides(!guides)}
      >
        <span aria-hidden="true">#</span> {t("Grid and rulers")}
      </button>
      <button type="button" className="btn" disabled={!selected} title={t("Removes the chosen element (Delete key)")} aria-keyshortcuts="Delete Backspace" onClick={remove}>
        {t("Delete")}
      </button>
      <p className="visually-hidden" aria-live="polite" data-testid="design-removed">
        {removed}
      </p>
      {problem && (
        <p className="hint error wide" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

interface OverlayProps {
  page: DesignPage;
  placed: PlacedElement[];
  /** Each barcode's bars or modules and the sizes it can take, by its id: what resizing it follows. */
  sizing: Readonly<Record<string, SymbolSizing>>;
  selected: string | null;
  onChange: (page: DesignPage, selected: string | null) => void;
}

const graphic = (page: DesignPage, id: string) => page.elements.some((e) => e.id === id && (e.kind === "line" || e.kind === "box"));

/**
 * Over the drawn page, in its millimetres: each element's box, selected by a click, moved by dragging; the chosen one's
 * handle at its bottom right corner, resizing it by dragging or by the arrow keys once Tab reaches it (resize.ts); its
 * outline, just before the handle, moving it by the arrow keys once Tab reaches it (place.ts); what the last arrow key did,
 * in the hint under the one that has the focus and in a live region for a screen reader (said.ts).
 */
export function DesignerOverlay({ page, placed, sizing, selected, onChange }: OverlayProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; xMm: number; yMm: number } | null>(null);
  // The pointer's start and where the corner was taken from: the handle as drawn, held within the label (handleAt)
  const resizing = useRef<{ x: number; y: number; xMm: number; yMm: number; element: DesignElement; placed: PlacedElement; sizing?: SymbolSizing } | null>(null);
  // The last arrow key's work on the chosen element, until the focus leaves its outline or handle: said from the element
  // as it is now, so that a page redrawn later (the box past the edge, a barcode's size) is what it says
  const [keyed, setKeyed] = useState<{ id: string; what: "move" | "size"; end: number; held?: boolean } | null>(null);
  const mmPerPx = () => page.widthMm / svg.current!.getBoundingClientRect().width;
  const move = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !svg.current) return;
    const scale = mmPerPx();
    const element = page.elements.find((e) => e.id === d.id);
    const box = placed.find((p) => p.id === d.id);
    if (!element || !box) return;
    // Held within the label (place.ts heldMove), never further past its edge than it is
    const { xMm, yMm } = heldMove(element, round(d.xMm + (event.clientX - d.x) * scale), round(d.yMm + (event.clientY - d.y) * scale), box, page);
    if (element.xMm !== xMm || element.yMm !== yMm) {
      onChange({ ...page, elements: page.elements.map((e) => (e.id === d.id ? { ...e, xMm, yMm } : e)) }, d.id);
    }
  };
  const resize = (event: React.PointerEvent) => {
    const r = resizing.current;
    if (!r || !svg.current) return;
    const scale = mmPerPx();
    const [xMm, yMm] = [r.xMm + (event.clientX - r.x) * scale, r.yMm + (event.clientY - r.y) * scale];
    // Held within the label (resize.ts heldResize), never further past its edge than it was when the drag began
    const next = heldResize(r.element, resized(r.element, r.placed, xMm, yMm, r.sizing), r.placed, page, r.sizing);
    const now = page.elements.find((e) => e.id === r.element.id);
    if (now && JSON.stringify(now) !== JSON.stringify(next)) {
      onChange({ ...page, elements: page.elements.map((e) => (e.id === next.id ? next : e)) }, next.id);
    }
  };
  const chosen = placed.find((p) => p.id === selected);
  const chosenElement = page.elements.find((e) => e.id === selected);
  const handle = chosen && handleAt(chosen, page);
  const said = !keyed || !chosen || !chosenElement || keyed.id !== chosen.id ? ""
    : keyed.what === "move" ? placeSaid(chosenElement, chosen, page, keyed.end !== 0) : sizeSaid(chosenElement, chosen, page, keyed.end, keyed.held);
  const keys = (what: "move" | "size", hint: string) => (said && keyed?.what === what ? `${said}\n${hint}` : hint);
  return (
    <>
      <p className="visually-hidden" aria-live="polite" data-testid="design-said">
        {said}
      </p>
      <svg
        ref={svg}
        className="design-overlay"
        viewBox={`0 0 ${page.widthMm} ${page.heightMm}`}
        aria-label={t("The label's elements: click one to choose it, drag it to move it")}
        onPointerDown={(event) => {
          if (event.target === svg.current) onChange(page, null);
        }}
      >
        {/* Lines and boxes underneath, so that a frame around a barcode or text leaves them to be chosen */}
        {[...placed].sort((a, b) => Number(!graphic(page, a.id)) - Number(!graphic(page, b.id))).map((p) => {
          const element = page.elements.find((e) => e.id === p.id);
          if (!element) return null;
          return (
            <rect
              key={p.id}
              data-id={p.id}
              className={p.id === selected ? "selected" : undefined}
              x={p.xMm}
              y={p.yMm}
              width={Math.max(p.widthMm, 1)}
              height={Math.max(p.heightMm, 1)}
              onPointerDown={(event) => {
                event.stopPropagation();
                (event.target as Element).setPointerCapture?.(event.pointerId);
                drag.current = { id: p.id, x: event.clientX, y: event.clientY, xMm: element.xMm, yMm: element.yMm };
                if (p.id !== selected) onChange(page, p.id);
              }}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              <title>{elementName(element)}</title>
            </rect>
          );
        })}
      </svg>
      {chosen && chosenElement && (
        // Over the chosen element's box, held within the label; the pointer goes through it to the element underneath
        <button
          type="button"
          className="design-move"
          data-testid="move-outline"
          data-keys={keys("move", t("Arrow keys: move · Shift: larger steps"))}
          aria-label={t("{name}: press the arrow keys to move it", { name: elementName(chosenElement) })}
          aria-keyshortcuts="ArrowRight ArrowLeft ArrowDown ArrowUp Shift+ArrowRight Shift+ArrowLeft Shift+ArrowDown Shift+ArrowUp"
          style={outlineStyle(chosen, page)}
          onKeyDown={(event) => {
            if (toList(event)) return;
            if (!(MOVE_KEYS as readonly string[]).includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            const wanted = keyMoved(chosenElement, event.key as MoveKey, event.shiftKey);
            const next = heldMove(chosenElement, wanted.xMm, wanted.yMm, chosen, page);
            if (next.xMm !== chosenElement.xMm || next.yMm !== chosenElement.yMm) {
              onChange({ ...page, elements: page.elements.map((e) => (e.id === next.id ? next : e)) }, next.id);
            }
            // Held short of the step: at the label's edge, which the hint and the live region say
            setKeyed({ id: next.id, what: "move", end: Number(next.xMm !== wanted.xMm || next.yMm !== wanted.yMm) });
          }}
          onBlur={(event) => {
            delete event.currentTarget.dataset.called;
            setKeyed(null);
          }}
        />
      )}
      {chosen && chosenElement && handle && (
        <button
          type="button"
          className={handle.past ? "design-handle past" : "design-handle"}
          data-testid="resize-handle"
          data-keys={keys("size", t("Arrow keys: resize · Shift: larger steps"))}
          aria-keyshortcuts="ArrowRight ArrowLeft ArrowDown ArrowUp Shift+ArrowRight Shift+ArrowLeft Shift+ArrowDown Shift+ArrowUp"
          title={
            handle.past
              ? t("The element runs past the label's edge: drag this corner, or press the arrow keys, to make it smaller")
              : t("Drag this corner, or press the arrow keys, to resize the element")
          }
          style={{ left: `${(handle.xMm / page.widthMm) * 100}%`, top: `${(handle.yMm / page.heightMm) * 100}%` }}
          onPointerDown={(event) => {
            event.stopPropagation();
            (event.target as Element).setPointerCapture?.(event.pointerId);
            resizing.current = { x: event.clientX, y: event.clientY, xMm: handle.xMm, yMm: handle.yMm, element: chosenElement, placed: chosen, sizing: sizing[chosen.id] };
          }}
          onPointerMove={resize}
          onPointerUp={() => (resizing.current = null)}
          onPointerCancel={() => (resizing.current = null)}
          onKeyDown={(event) => {
            if (toList(event)) return;
            if (!(RESIZE_KEYS as readonly string[]).includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            const wanted = keyResized(chosenElement, chosen, event.key as ResizeKey, event.shiftKey, sizing[chosen.id]);
            const next = heldResize(chosenElement, wanted, chosen, page, sizing[chosen.id]);
            if (JSON.stringify(next) !== JSON.stringify(chosenElement)) {
              onChange({ ...page, elements: page.elements.map((e) => (e.id === next.id ? next : e)) }, next.id);
            }
            // Held short of the step: at the label's edge, which the hint and the live region say, rather than its sizes' end
            const held = JSON.stringify(next) !== JSON.stringify(wanted);
            setKeyed({ id: next.id, what: "size", end: held ? 0 : keyEnd(chosenElement, next, event.key), held });
          }}
          onBlur={() => setKeyed(null)}
        />
      )}
    </>
  );
}

/** The width this element is drawn at, in CSS pixels, followed as the canvas is zoomed or the window resized. */
function useDrawnWidth(element: React.RefObject<Element | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const target = element.current;
    if (!target) return;
    setWidth(target.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(target.getBoundingClientRect().width));
    observer.observe(target);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

const percent = (mm: number, of: number) => `${(mm / of) * 100}%`;

/**
 * The grid and rulers (guides.ts), over the drawn page under the elements' boxes: the grid's lines as fine as the label's
 * drawn size allows, and rulers in millimetres beside its top and left edges, the chosen element's span marked on them.
 * Only drawn, never in the files made; the pointer goes through them.
 */
export function DesignerGuides({ page, placed, selected }: { page: DesignPage; placed: PlacedElement[]; selected: string | null }) {
  const grid = useRef<SVGSVGElement>(null);
  const pxPerMm = useDrawnWidth(grid) / page.widthMm;
  const chosen = placed.find((p) => p.id === selected);
  // The chosen element's span, held within the label as its outline is
  const span = (from: number, length: number, max: number) => {
    const [start, end] = [Math.min(Math.max(from, 0), max), Math.min(Math.max(from + length, 0), max)];
    return end > start ? { start, end } : null;
  };
  const across = chosen && span(chosen.xMm, chosen.widthMm, page.widthMm);
  const down = chosen && span(chosen.yMm, chosen.heightMm, page.heightMm);
  const tickLength = { long: 9, middle: 6, short: 3 } as const;
  return (
    <>
      <svg ref={grid} className="design-grid" data-testid="design-grid" aria-hidden="true" viewBox={`0 0 ${page.widthMm} ${page.heightMm}`} preserveAspectRatio="none">
        {gridLines(page.widthMm, pxPerMm).map((line) => (
          <line key={`x${line.atMm}`} className={line.major ? "major" : undefined} x1={line.atMm} x2={line.atMm} y1={0} y2={page.heightMm} />
        ))}
        {gridLines(page.heightMm, pxPerMm).map((line) => (
          <line key={`y${line.atMm}`} className={line.major ? "major" : undefined} y1={line.atMm} y2={line.atMm} x1={0} x2={page.widthMm} />
        ))}
      </svg>
      <svg className="design-ruler across" data-testid="ruler-across" aria-hidden="true">
        {across && <rect className="span" x={percent(across.start, page.widthMm)} width={percent(across.end - across.start, page.widthMm)} y={0} height="100%" />}
        {rulerTicks(page.widthMm, pxPerMm).map((tick) => (
          <g key={tick.atMm}>
            <line x1={percent(tick.atMm, page.widthMm)} x2={percent(tick.atMm, page.widthMm)} y1="100%" y2={20 - tickLength[tick.size]} />
            {tick.number !== undefined && tick.number < page.widthMm && (
              <text x={percent(tick.atMm, page.widthMm)} dx={2} y={8}>
                {formatNumber(tick.number)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <svg className="design-ruler down" data-testid="ruler-down" aria-hidden="true">
        {down && <rect className="span" y={percent(down.start, page.heightMm)} height={percent(down.end - down.start, page.heightMm)} x={0} width="100%" />}
        {rulerTicks(page.heightMm, pxPerMm).map((tick) => (
          <g key={tick.atMm}>
            <line y1={percent(tick.atMm, page.heightMm)} y2={percent(tick.atMm, page.heightMm)} x1="100%" x2={20 - tickLength[tick.size]} />
            {tick.number !== undefined && tick.number < page.heightMm && (
              <text y={percent(tick.atMm, page.heightMm)} dy={9} x={1}>
                {formatNumber(tick.number)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </>
  );
}

/** Where the chosen element's outline is drawn, in percentages of the label: its box held within the label. */
function outlineStyle(placed: PlacedElement, page: DesignPage): React.CSSProperties {
  const clip = (value: number, max: number) => Math.min(Math.max(value, 0), max);
  const [left, top] = [clip(placed.xMm, page.widthMm), clip(placed.yMm, page.heightMm)];
  const [right, bottom] = [clip(placed.xMm + placed.widthMm, page.widthMm), clip(placed.yMm + placed.heightMm, page.heightMm)];
  return {
    left: `${(left / page.widthMm) * 100}%`,
    top: `${(top / page.heightMm) * 100}%`,
    width: `${((right - left) / page.widthMm) * 100}%`,
    height: `${((bottom - top) / page.heightMm) * 100}%`,
  };
}

interface PanelProps {
  page: DesignPage;
  selected: string | null;
  /** The data's AIs, in order, and their element strings: what a barcode can carry and a text can show. */
  elements: { ai: string; text: string }[];
  /** In bulk, the spreadsheet's columns holding no AI, with the row shown's value: what a {column} field shows. */
  columns: { name: string; value: string }[];
  environments: string[];
  environment: string;
  guided: boolean;
  problems: string[];
  onEnvironment: (environment: string) => void;
  onChange: (page: DesignPage, selected: string | null) => void;
  /** Whether the chosen element's outline is on the label (not in real size): "On the label" in the list goes to it. */
  outlined: boolean;
  /** The human readable text's format (backlog 6.11), shared by every barcode of the label, under a barcode's text. */
  hriFields?: ReactNode;
  /** The label's error correction level, a QR code's until it has its own (backlog 6.6). */
  labelError: ErrorLevel;
}

/** The symbols whose text is their digits, which no format writes: EAN/UPC and ITF-14. */
const LINEAR_TEXT: readonly SymbologyId[] = ["ean13", "ean8", "upca", "upce", "itf14"];

/**
 * From the chosen element's row in the list to its outline on the label (the keyboard's order, backlog 4.2): the outline
 * and the handle come before the panel, so that Tab from the list would reach the export first. Marked so that its ring
 * and hint show after a tap too, which :focus-visible alone leaves out.
 */
function toOutline() {
  const outline = document.querySelector<HTMLElement>(".design-move");
  if (!outline) return;
  outline.dataset.called = "";
  outline.focus();
}

/** Escape on the outline or the handle: back to the chosen element's row in the list, Tab then to "On the label". */
function toList(event: React.KeyboardEvent): boolean {
  const row = document.querySelector<HTMLElement>('.design-list button[aria-pressed="true"]');
  if (event.key !== "Escape" || !row) return false;
  event.preventDefault();
  row.focus();
  return true;
}

const millimetres = (value: string, fallback: number) => (Number.isFinite(Number(value)) && value !== "" ? Number(value) : fallback);
// A size or thickness is kept while the field holds nothing above 0 (being typed): the core refuses none
const positive = (value: string, fallback: number) => (millimetres(value, fallback) > 0 ? millimetres(value, fallback) : fallback);

/**
 * A shape's properties (mock-up B): its shape, then its width, height and thickness. A line's width (across) or height
 * (down) is its length and the other its thickness, shown but not typed; a filled box has no outline to thicken.
 */
function ShapeFields({ element, onChange }: { element: DesignLine | DesignBox; onChange: (element: DesignLine | DesignBox) => void }) {
  const shape = shapeOf(element);
  const { widthMm, heightMm } = boxOf(element);
  const setWidth = (value: number) => onChange(element.kind === "line" ? { ...element, lengthMm: value } : { ...element, widthMm: value });
  const setHeight = (value: number) => onChange(element.kind === "line" ? { ...element, lengthMm: value } : { ...element, heightMm: value });
  return (
    <>
      <div>
        <label htmlFor="el-shape">{t("Shape")}</label>
        <select id="el-shape" value={shape} onChange={(e) => onChange(reshaped(element, e.target.value as Shape))}>
          <option value="across">{t("Line across")}</option>
          <option value="down">{t("Line down")}</option>
          <option value="box">{t("Box")}</option>
          <option value="filled">{t("Filled box")}</option>
        </select>
      </div>
      <div>
        <label htmlFor="el-width">{t("Width (mm)")}</label>
        <input id="el-width" type="number" min={STEP_MM} step={STEP_MM} disabled={shape === "down"} value={widthMm} onChange={(e) => setWidth(positive(e.target.value, widthMm))} />
      </div>
      <div>
        <label htmlFor="el-height-mm">{t("Height (mm)")}</label>
        <input id="el-height-mm" type="number" min={STEP_MM} step={STEP_MM} disabled={shape === "across"} value={heightMm} onChange={(e) => setHeight(positive(e.target.value, heightMm))} />
      </div>
      <div>
        <label htmlFor="el-thickness">{t("Thickness (mm)")}</label>
        <input id="el-thickness" type="number" min={0.1} step={0.1} disabled={shape === "filled"} value={element.thicknessMm} onChange={(e) => onChange({ ...element, thicknessMm: positive(e.target.value, element.thicknessMm) })} />
      </div>
    </>
  );
}

/**
 * A pictogram's properties (backlog 6.5, 6.13): which one, listed by segment, named and with its standard's symbol; and
 * its height, its width following its letters or its drawing.
 */
function PictogramFields({ element, onChange }: { element: DesignPictogram; onChange: (element: DesignPictogram) => void }) {
  const chosen = PICTOGRAMS[element.pictogram];
  return (
    <>
      <div className="wide">
        <label htmlFor="el-pictogram">{t("Pictogram")}</label>
        <select id="el-pictogram" value={element.pictogram} onChange={(e) => onChange({ ...element, pictogram: e.target.value as PictogramName })}>
          {PICTOGRAM_SEGMENTS.map((segment) => (
            <optgroup key={segment.segment} label={`${tm(segment.name)} · ${tm(segment.source)}`}>
              {PICTOGRAM_NAMES.filter((name) => PICTOGRAMS[name].segment === segment.segment).map((name) => (
                <option key={name} value={name}>
                  {PICTOGRAMS[name].cells ? `${pictogramLabel(name)} · ${tm(PICTOGRAMS[name].name)}` : tm(PICTOGRAMS[name].name)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="hint">
          {chosen.cells
            ? t("{source}: the letters in a frame, as the standard draws them.", { source: tm(chosen.source) })
            : t("{source}: drawn after the standard's symbol; a printer prints it as an image (not yet in DPL).", { source: tm(chosen.source) })}
        </p>
      </div>
      <div>
        <label htmlFor="el-pictogram-height">{t("Height (mm)")}</label>
        <input id="el-pictogram-height" type="number" min={STEP_MM} step={STEP_MM} value={element.heightMm} onChange={(e) => onChange({ ...element, heightMm: positive(e.target.value, element.heightMm) })} />
      </div>
    </>
  );
}

/**
 * An image's properties (mock-up A): its file, replaced by another at the same place and width; its width, its height
 * following its proportions; a note that it prints in black and white.
 */
function ImageFields({ element, onChange }: { element: DesignImage; onChange: (element: DesignImage) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const replace = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const picture = await pictureFromFile(chosen, element.threshold, element.dither);
      setProblem(null);
      onChange({ ...element, name: imageName(chosen), picture });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <>
      <div className="wide">
        <span className="label">{t("Image")}</span>
        <p className="image-file">
          <span>{element.name}</span> <span className="hint">{t("{w} × {h} pixels", { w: element.picture.width, h: element.picture.height })}</span>{" "}
          <button type="button" className="btn" onClick={() => file.current?.click()}>
            {t("Replace…")}
          </button>
        </p>
        <input
          ref={file}
          type="file"
          accept={IMAGE_FILES}
          hidden
          data-testid="image-replace"
          onChange={(e) => {
            void replace(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {problem && (
          <p className="hint error" role="alert">
            {problem}
          </p>
        )}
        <p className="hint">{t("It prints in black and white, as label printers print: a light colour may vanish, so a logo in black works best.")}</p>
      </div>
      <DarknessField element={element} onChange={onChange} />
      <div>
        <label htmlFor="el-width">{t("Width (mm)")}</label>
        <input id="el-width" type="number" min={STEP_MM} step={STEP_MM} value={element.widthMm} onChange={(e) => onChange({ ...element, widthMm: positive(e.target.value, element.widthMm) })} />
      </div>
      <div>
        <label htmlFor="el-height-mm">{t("Height (mm)")}</label>
        <input id="el-height-mm" type="number" disabled value={Math.round(imageHeightMm(element) * 10) / 10} />
      </div>
    </>
  );
}

/**
 * The image's darkness (mock-up A): a slider from lighter to darker, the black and white made again from the file's
 * grey levels as it moves; after a reload they are gone, so the slider waits for the file to be chosen again. Below
 * it, its greys as dots for a photo (dithering, mock-up A of two, 7 November 2026: a box to tick).
 */
function DarknessField({ element, onChange }: { element: DesignImage; onChange: (element: DesignImage) => void }) {
  const threshold = element.threshold ?? PICTURE_THRESHOLD;
  const percent = percentOf(threshold);
  const dither = element.dither === true;
  const can = canDarken(element.picture);
  const remake = (next: number, nextDither: boolean) => {
    const picture = darkened(element.picture, next, nextDither);
    if (!picture) return;
    const { threshold: _, dither: __, ...rest } = element;
    onChange({ ...rest, picture, ...(next === PICTURE_THRESHOLD ? {} : { threshold: next }), ...(nextDither ? { dither: true as const } : {}) });
  };
  const change = (value: string) => remake(thresholdOf(Number(value)), dither);
  return (
    <div className="wide darkness">
      <label htmlFor="el-darkness">{t("Darkness")}</label>
      <span className="range">
        <span className="hint">{t("Lighter")}</span>
        <input id="el-darkness" type="range" min={5} max={95} step={5} value={percent} disabled={!can} onChange={(e) => change(e.target.value)} />
        <span className="hint">{t("Darker")}</span>
        <output htmlFor="el-darkness">{formatNumber(percent)} %</output>
      </span>
      <label className="inline dither">
        <input type="checkbox" id="el-dither" checked={dither} disabled={!can} onChange={(e) => remake(threshold, e.target.checked)} /> {t("Greys as dots, for a photo")}
      </label>
      <p className="hint">
        {!can
          ? t("To change its darkness or its dots, choose its file again with Replace…: the work keeps only the black and white.")
          : dither
            ? t("Its greys print as dots, closer together where it is darker. Darker prints all its greys darker; lighter, lighter.")
            : t("Darker prints more of the image's light colours in black; lighter, fewer.")}
      </p>
    </div>
  );
}

/** Rotation (mock-up A): four buttons, the element's turn pressed; none for a QR code, which stays upright. */
function RotationField({ element, onChange }: { element: DesignSymbol | DesignText | DesignImage | DesignPictogram; onChange: (rotation: Rotation) => void }) {
  if (element.kind === "symbol" && element.symbology === "dl-qrcode") {
    return <p className="hint wide">{t("A QR code reads in any direction, so it stays upright.")}</p>;
  }
  const rotation = element.rotation ?? 0;
  return (
    <div className="wide">
      <span className="label" id="el-rotation">
        {t("Rotation")}
      </span>
      <span className="seg" role="group" aria-labelledby="el-rotation">
        {ROTATIONS.map((r) => (
          <button key={r} type="button" aria-pressed={r === rotation} onClick={() => onChange(r)}>
            {t("{degrees}°", { degrees: r })}
          </button>
        ))}
      </span>
    </div>
  );
}

/** A field's value in the data: "(17)271231" without its AI. */
const valueOf = ({ ai, text }: { ai: string; text: string }) => text.slice(ai.length + 2);

/**
 * The formats offered for a date AI: the date's, and for one followed by a time, such as (7003), its date and time
 * too (hh and mm in lower case beside the date's capitals, the recommended of two, 7 November 2026; the other was
 * HH and MI), with its seconds when the AI may carry them, as (8008).
 */
function formatsFor(ai: string): readonly string[] {
  if (!carriesTime(ai)) return DATE_FORMATS;
  const seconds = aiEntry(ai)?.components.some((c) => c.linters.includes("ss")) ? ["YYYY-MM-DD hh:mm:ss"] : [];
  return [...DATE_FORMATS, ...TIME_FORMATS, ...seconds];
}

/**
 * "Insert a field from the data" (backlog 4.2, step c, mock-up B of two): each AI's field, and each date's in the formats
 * offered as well, each with the value it gives (its month in the text block's language); the other mock-up had a date
 * format select beside it. The month's language is the text block's "Month names" (mock-up B of two, 3 November 2026;
 * A wrote it in each field, {17:DD MMM YYYY:pt}). In bulk, the spreadsheet's columns holding no AI after them, each
 * with the row shown's value (mock-up A of two, 6 November 2026; B offered them in a second list).
 */
function FieldInsert({ elements, columns, months, onInsert }: {
  elements: { ai: string; text: string }[]; columns: { name: string; value: string }[]; months: MonthLanguage; onInsert: (field: string) => void;
}) {
  const today = new Date();
  return (
    <div>
      <label htmlFor="el-field">{t("Insert a field from the data")}</label>
      <select id="el-field" value="" onChange={(e) => e.target.value && onInsert(e.target.value)}>
        <option value="">{t("Choose…")}</option>
        {elements.map((x) =>
          isDateAi(x.ai) ? (
            <optgroup key={x.ai} label={x.text}>
              <option value={`{${x.ai}}`}>{`{${x.ai}}`} — {valueOf(x)}</option>
              {formatsFor(x.ai).map((format) => (
                <option key={format} value={`{${x.ai}:${format}}`}>
                  {`{${x.ai}:${format}}`} — {formatDate(valueOf(x), format, { today, months, fullYear: isFullYearDate(x.ai) })}
                </option>
              ))}
            </optgroup>
          ) : (
            <option key={x.ai} value={`{${x.ai}}`}>
              {`{${x.ai}}`} — {isPercentEncoded(x.ai) ? percentDecode(valueOf(x)) : x.text}
            </option>
          ),
        )}
        {columns.length > 0 && (
          <optgroup label={t("Columns of the spreadsheet")}>
            {columns.map((c) => (
              <option key={c.name} value={`{${c.name}}`}>
                {`{${c.name}}`} — {c.value || t("(empty on this row)")}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

/** The page's size, its elements and the selected one's properties, under the canvas. */
export function DesignerPanel({ page, selected, elements, columns, environments, environment, guided, problems, onEnvironment, onChange, outlined, hriFields, labelError }: PanelProps) {
  const element = page.elements.find((e) => e.id === selected) ?? null;
  const update = (patch: Partial<DesignSymbol> | Partial<DesignText> | Partial<DesignImage>) =>
    onChange({ ...page, elements: page.elements.map((e) => (e.id === selected ? ({ ...e, ...patch } as DesignElement) : e)) }, selected);
  const mm = (value: string, fallback: number) => millimetres(value, fallback);
  const timed = elements.find((x) => carriesTime(x.ai));
  return (
    <div className="designer">
      <div className="grid">
        <div>
          <label htmlFor="page-width">{t("Label width (mm)")}</label>
          <input id="page-width" type="number" min={10} max={300} step={1} value={page.widthMm} onChange={(e) => onChange({ ...page, widthMm: mm(e.target.value, page.widthMm) }, selected)} />
        </div>
        <div>
          <label htmlFor="page-height">{t("Label height (mm)")}</label>
          <input id="page-height" type="number" min={10} max={300} step={1} value={page.heightMm} onChange={(e) => onChange({ ...page, heightMm: mm(e.target.value, page.heightMm) }, selected)} />
        </div>
        {!guided && (
          <div>
            <label htmlFor="page-env">{t("Scanning environment")}</label>
            <select id="page-env" value={environment} onChange={(e) => onEnvironment(e.target.value)}>
              {environments.map((name) => (
                <option key={name} value={name}>
                  {ENVIRONMENT_NAMES[name] ? t(ENVIRONMENT_NAMES[name]) : name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {problems.length > 0 && (
        <ul className="hint error design-problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <div className="design-columns">
        <div>
          <span className="label">{t("Elements")}</span>
          <ul className="design-list">
            {page.elements.map((e) => (
              <li key={e.id}>
                <button type="button" aria-pressed={e.id === selected} onClick={() => onChange(page, e.id)}>
                  <span aria-hidden="true">{elementIcon(e)}</span> {elementName(e)}
                </button>
                {e.id === selected && outlined && (
                  <button
                    type="button"
                    className="design-to-label"
                    data-testid="to-label"
                    aria-label={t("On the label — {name}: press the arrow keys to move or resize it", { name: elementName(e) })}
                    onClick={toOutline}
                  >
                    {t("On the label")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          {!element ? (
            <p className="hint">{t("Choose an element in the list or on the label to change it; drag it on the label, or press the arrow keys on its outline, to move it; drag its corner, or press the arrow keys on its corner, to resize it.")}</p>
          ) : (
            <div className="grid">
              {element.kind === "symbol" ? (
                <>
                  <div>
                    <label htmlFor="el-symbol">{t("Symbol")}</label>
                    <select
                      id="el-symbol"
                      value={element.symbology}
                      onChange={(e) => {
                        const symbology = e.target.value as SymbologyId;
                        // A QR code stays upright (RotationField)
                        update(symbology === "dl-qrcode" ? { symbology, rotation: 0 } : { symbology });
                      }}
                    >
                      {OFFERED.map((symbology) => (
                        <option key={symbology.id} value={symbology.id}>
                          {tm(symbology.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="el-size">{t("Size")}</label>
                    <select id="el-size" value={element.size} onChange={(e) => update({ size: Number(e.target.value) })}>
                      {SIZES.map((size) => (
                        <option key={size} value={size}>
                          {t("{size} %", { size })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    {/* The text's three choices as the Barcode Studio has them (backlog 8.4): every line, the key's alone, none */}
                    <label htmlFor="el-hri">{t("Human readable text")}</label>
                    <select
                      id="el-hri"
                      value={!element.hri ? "none" : element.hriKey ? "key" : "full"}
                      onChange={(e) => update(e.target.value === "none" ? { hri: false, hriKey: undefined } : { hri: true, hriKey: e.target.value === "key" ? true : undefined })}
                    >
                      {Object.entries(HRI_CHOICES).map(([value, text]) => (
                        <option key={value} value={value}>
                          {t(text)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {element.hri && !LINEAR_TEXT.includes(element.symbology) && hriFields}
                  <DesignerSymbolOptions element={element} labelError={labelError} environment={environment} onChange={update} />
                  <fieldset className="wide">
                    <legend>{t("Element strings it carries")}</legend>
                    {SYMBOLOGIES[element.symbology].data === "uri" ? (
                      <p className="hint">{t("A GS1 Digital Link URI carries them all.")}</p>
                    ) : (
                      elements.map(({ ai, text }) => (
                        <label key={ai} className="inline">
                          <input
                            type="checkbox"
                            checked={!element.ais || element.ais.includes(ai)}
                            onChange={(e) => {
                              const now = element.ais ?? elements.map((x) => x.ai);
                              const next = e.target.checked ? elements.map((x) => x.ai).filter((a) => a === ai || now.includes(a)) : now.filter((a) => a !== ai);
                              update({ ais: next.length === elements.length ? null : next });
                            }}
                          />{" "}
                          <code>{text}</code>
                        </label>
                      ))
                    )}
                  </fieldset>
                </>
              ) : element.kind === "line" || element.kind === "box" ? (
                <ShapeFields element={element} onChange={(shape) => onChange({ ...page, elements: page.elements.map((e) => (e.id === selected ? shape : e)) }, selected)} />
              ) : element.kind === "pictogram" ? (
                <PictogramFields element={element} onChange={(pictogram) => onChange({ ...page, elements: page.elements.map((e) => (e.id === selected ? pictogram : e)) }, selected)} />
              ) : element.kind === "image" ? (
                <ImageFields element={element} onChange={(image) => onChange({ ...page, elements: page.elements.map((e) => (e.id === selected ? image : e)) }, selected)} />
              ) : (
                <>
                  <div className="wide">
                    <label htmlFor="el-text">{t("Text")}</label>
                    <textarea id="el-text" rows={2} value={element.text} onChange={(e) => update({ text: e.target.value })} />
                    <p className="hint">{t("A date takes a format after a colon, such as {field}: DD, MM, MMM, YY and YYYY.", { field: "{17:DD/MM/YYYY}" })}</p>
                    {timed && <p className="hint">{t("A date with a time, such as {field}, takes hh, mm and ss in lower case, so that MM stays the month.", { field: `{${timed.ai}:DD/MM/YYYY hh:mm}` })}</p>}
                    {columns.length > 0 && (
                      <p className="hint">{t("A column's header in braces, such as {field}, shows that column's cell on each row's label.", { field: `{${columns[0]!.name}}` })}</p>
                    )}
                  </div>
                  <FieldInsert elements={elements} columns={columns} months={element.months ?? "en"} onInsert={(field) => update({ text: element.text + field })} />
                  {/MMM/.test(element.text) && (
                    <div>
                      <label htmlFor="el-months">{t("Month names")}</label>
                      <select id="el-months" value={element.months ?? "en"} onChange={(e) => update({ months: e.target.value as MonthLanguage })}>
                        {MONTH_LANGUAGES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name()}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label htmlFor="el-height">{t("Text height")}</label>
                    <select id="el-height" value={element.heightMm} onChange={(e) => update({ heightMm: Number(e.target.value) })}>
                      {TEXT_HEIGHTS.map((h) => (
                        <option key={h} value={h}>
                          {t("{mm} mm", { mm: formatNumber(h) })}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div>
                <label htmlFor="el-x">{t("Left (mm)")}</label>
                <input id="el-x" type="number" step={STEP_MM} value={element.xMm} onChange={(e) => update({ xMm: mm(e.target.value, element.xMm) })} />
              </div>
              <div>
                <label htmlFor="el-y">{t("Top (mm)")}</label>
                <input id="el-y" type="number" step={STEP_MM} value={element.yMm} onChange={(e) => update({ yMm: mm(e.target.value, element.yMm) })} />
              </div>
              {(element.kind === "symbol" || element.kind === "text" || element.kind === "image" || element.kind === "pictogram") && (
                <RotationField element={element} onChange={(rotation) => update({ rotation })} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
