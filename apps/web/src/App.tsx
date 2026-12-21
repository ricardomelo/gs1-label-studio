import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AttributeError,
  applyEdits,
  BARS,
  checkRows,
  correctedCsv,
  editCell,
  reportCsv,
  rowCells,
  rowStatus,
  guessMapping,
  parseDelimited,
  parseTableFile,
  baseX,
  encodedCount,
  expectedReads,
  ENVIRONMENTS,
  environmentsFor,
  decodeEpc,
  decodeEpcPlus,
  EpcError,
  epcSchemes,
  fieldsOf,
  fieldColumns,
  fileName,
  HriFont,
  identify,
  printFileBytes,
  seriesIdentifications,
  seriesPrintFile,
  seriesProblem,
  type PrintSeries,
  InputError,
  labelFor,
  patternFields,
  patternName,
  zplOptionsFor,
  printFileFor,
  printWidthDots,
  type DrawnLabel,
  languageOf,
  PRINTER_LANGUAGES,
  EMULATION_PROFILES,
  GENERIC_PROFILES,
  moduleChoice,
  printWidthProblem,
  type PrinterProfile,
  uriParameters,
  parseElementString,
  LOGISTIC_SIZES,
  sequenceTable,
  withSequence,
  type BatchRow,
  type LabelDesign,
  isDigitalLinkKey,
  ITF14_RATIO,
  labelEps,
  labelPdf,
  labelPng,
  labelSvg,
  labelZip,
  linearSizesFor,
  linearXDimension,
  pngAt,
  pngDpi,
  sizesFor,
  specificationFor,
  SYMBOLOGIES,
  POS_RADIUS_MM,
  syntaxEngine,
  xDimension,
  zplTemplate,
  GcpTable,
  guidance,
  SIZES,
  specSizesFor,
  walk,
  exampleValues,
  examplesLeft,
  examplesStillIn,
  aiEntry,
  attributeByCode,
  leaveOut,
  templateById,
  templateFit,
  type LabelTemplate,
  type TemplateFit,
  type DesignPage,
  type Answers,
  type AssistantAnswers,
  type AssistantOutcome,
  type CellEdits,
  type ColumnMapping,
  type FixedValue,
  type Table,
  type Identification,
  type Identified,
  type LabelOptions,
  type Layout,
  type SymbolGeometry,
  type SymbolSpecification,
  type SyntaxEngine,
  type SymbologyId,
  readWork,
  workFromParam,
  workParam,
  workFile,
  zplWithWork,
  type Work,
  zplRfidCommands,
  type RfidTagRow,
  type RfidWriteFrom,
} from "@gs1-label-studio/core";
import fontUrl from "@gs1-label-studio/core/assets/fonts/LiberationSans-Regular.ttf?url";
import { About } from "./About.tsx";
import { answersText, Assistant, examplesText } from "./Assistant.tsx";
import { Tour } from "./Tour.tsx";
import { COMPUTER_TOUR, TABBED_TOUR } from "./tour.ts";
import { BulkCard } from "./BulkCard.tsx";
import { EPC_CHOICES, epcFor, EpcSection, useEpc, type EpcChoices } from "./EpcSection.tsx";
import { bankOf, RfidEncodingCard, RfidMany, RfidPrinter, RfidTagCard, tagOf } from "./RfidStudio.tsx";
import { SignSection } from "./SignSection.tsx";
import { keepProfiles, keptProfiles, PrinterSection } from "./PrinterSection.tsx";
import { logPrint, type PrintEntry } from "./printLog.ts";
import { CompareSection } from "./CompareSection.tsx";
import { readWebSheet, SheetError, sheetName, type WebSheet } from "./webSheet.ts";
import { DEFAULT_STEM, openedSettings, savedSettings, START_SETTINGS } from "./work.ts";
import { CHANNEL, stored, versionLabel } from "./channel.ts";
import { keptWork, LAST_WORK, workKey, workSummary, workToKeep, type KeptWork } from "./lastwork.ts";
import type { GenerateMessage } from "./generate.worker.ts";
import { GeneratePanel, type GenerateChoice } from "./GeneratePanel.tsx";
import { IdentifyCard } from "./IdentifyCard.tsx";
import { keep, kept } from "./keep.ts";
import { symbolSizing } from "./resize.ts";
import { elementName, startingPage } from "./Designer.tsx";
import { hriFormatOf } from "./HriFormatFields.tsx";
import { LabelCard, type FileKind, type LabelSettings, type LabelView } from "./LabelCard.tsx";
import { pageSymbols } from "./pageSymbols.ts";
import { AppNav } from "./AppNav.tsx";
import { chosen, ScanCard, type Choice } from "./ScanCard.tsx";
import { choicePictures } from "./choicePictures.ts";
import { aiText, aiTitle, BULK_TEXTS, GUIDE_TEXTS, KEY_TEXTS } from "./texts.ts";
import { PERSONAL_AIS } from "./history.ts";
import { TabBar } from "./TabBar.tsx";
import { InstallApp } from "./InstallApp.tsx";
import { onUpdateReady, updateReady } from "./update.ts";
import { paneOf, PHONE_QUERY, TABLET_QUERY, useMedia, type Pane } from "./layout.ts";
import { LOCALES, locale, t, tm, formatNumber, type Locale } from "./i18n.ts";
import { download } from "./download.ts";
import { routeHash, useRoute } from "./routes.ts";
import { studioLink, workShareText, type ShareContent } from "./share.ts";
import { ShareButton } from "./ShareButton.tsx";
import { checkAddress, CheckStudio } from "./CheckStudio.tsx";
import { ComingStudio, StartPage } from "./StartPage.tsx";

// One code: the resolver's editor without its records (ADR 0004, mock-ups approved on 28 October 2026) — what the
// code identifies and where it is scanned on the left (step 2, the guided choice: mock-up B of 29 October 2026), the
// label beside them on the right, redrawn as anything changes. Everything stays in the
// browser: the GS1 Barcode Syntax Engine and the encoder run here.

const TWO_D: SymbologyId[] = ["dl-qrcode", "gs1-qrcode", "dl-datamatrix", "gs1-datamatrix"];
const PNG_RESOLUTIONS = [300, 600, 1200]; // besides the PNG at the label's size (backlog 1.5)

/** Kept in this browser once the assistant has opened by itself, so that it does so on a first visit only. */
const ASSISTANT_SEEN = stored("gs1-label-studio.assistant-seen");

const START: Identification = { key: "01", value: "09506000134376", qualifiers: { "10": "B42" }, attributes: [["17", "271231"]] };
/**
 * The RFID Studio's example: a GTIN with a serial number, which an SGTIN carries (a batch and a date do not identify one
 * tag). The owner, 19 December 2026: the label's example gave no EPC. Each studio shows its own while it is untouched.
 */
const RFID_START: Identification = { key: "01", value: "09506000134376", qualifiers: { "21": "6789" }, attributes: [] };

// A print file is text, or bytes when EPL2 sends an image (GW): then not text, so that nothing changes its bytes
const printFileType = (file: string | Uint8Array) => (typeof file === "string" ? "text/plain" : "application/octet-stream");

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

// In bulk, the columns chosen for a file are kept for the next file with the same headers (localStorage: a convenience
// of this browser, never needed).
const mappingKey = (headers: string[]) => stored(`gs1-label-studio.columns.${headers.join("\u001f")}`);
function rememberedColumns(headers: string[]): { mapping: ColumnMapping; fixed: FixedValue[] } | null {
  try {
    const kept = JSON.parse(localStorage.getItem(mappingKey(headers)) ?? "null") as { mapping: ColumnMapping; fixed: FixedValue[] } | null;
    return kept && kept.mapping.length === headers.length ? kept : null;
  } catch {
    return null;
  }
}
function rememberColumns(headers: string[], mapping: ColumnMapping, fixed: FixedValue[]) {
  try {
    localStorage.setItem(mappingKey(headers), JSON.stringify({ mapping, fixed }));
  } catch {
    // Not kept: the guess is made again next time.
  }
}

export function App({ onStartOver, onLocale }: { locale?: Locale; onStartOver?: () => void; onLocale?: (locale: Locale) => void }) {
  const lang = locale();
  const [engine, setEngine] = useState<SyntaxEngine | null>(null);
  const [font, setFont] = useState<HriFont | null>(null);
  const [id, setId] = useState<Identification>(START);
  const [settings, setSettings] = useState<LabelSettings>(START_SETTINGS);
  // The studios' addresses (backlog 7.1 e): the editor stays drawn, hidden, while another studio or the start page is
  // shown, so that what was typed survives the visit. Coming from the start page, the Label Studio asks for a label and
  // the Barcode Studio for the barcode only; an address opened directly leaves the editor as it was.
  const route = useRoute();
  const inEditor = route.studio === "label" || route.studio === "barcode" || route.studio === "rfid";
  const rfid = route.studio === "rfid";
  // Each studio starts where its people start (backlog 8.2, mock-up A of two): the Label Studio on a label, one's own
  // unless a label is there already; the Barcode Studio on the barcode alone. On entering, opened directly too.
  // The work a first visit starts with (backlog 4.3 c), taken once the studio has set itself up; see below
  const startWork = useRef<string | null>(null);
  const lastStudio = useRef<string | null>(null);
  const startingRef = useRef<{ symbology: SymbologyId; firstAi: string | undefined }>({ symbology: "dl-qrcode", firstAi: undefined });
  useEffect(() => {
    const from = lastStudio.current;
    lastStudio.current = route.studio;
    if (from === route.studio) return;
    // The settings as this render has them, the studio's own on entering
    const next: LabelSettings | null =
      route.studio === "barcode"
        ? !settings.designer && settings.logistic === "none" && !settings.template ? null : { ...settings, designer: false, logistic: "none", template: null }
        : route.studio === "label"
          ? settings.designer || settings.logistic !== "none" ? null
          : { ...settings, designer: true, template: null, page: settings.page ?? startingPage(startingRef.current.symbology, startingRef.current.firstAi) }
          : null;
    if (!next) return;
    // On the first load, a first visit's work is the one the studio starts with (lastwork.ts keeps nothing of it)
    if (from === null) startWork.current = null;
    setSettings(next);
  }, [route.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<Choice | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [gcp, setGcp] = useState<GcpTable | null>(null);
  // The EPC's choices, shared by the editor's card and the RFID Studio (ADR 0008).
  const [epcChoices, setEpcChoices] = useState<EpcChoices>(EPC_CHOICES);
  // Each studio's example while it is untouched: a GTIN with a serial number in the RFID Studio, the label's elsewhere.
  // The example's company prefix (9506000) is 7 digits: chosen so that its EPC shows without GS1's length table.
  useEffect(() => {
    // The examples themselves, not data equal to them: anything typed, pasted or opened is a new object, and stays
    const next = rfid && id === START ? RFID_START : !rfid && id === RFID_START ? START : null;
    if (!next) return;
    setId(next);
    setOpened((n) => n + 1);
    if (next === RFID_START && !gcp) setEpcChoices((c) => (c.prefix === null ? { ...c, prefix: 7 } : c));
  }, [rfid]); // eslint-disable-line react-hooks/exhaustive-deps
  // The printer the ZPL files are for (backlog 3.1): its profile, and the module's whole dots chosen (null: the nearest
  // within the table's range).
  const [profiles, setProfiles] = useState<PrinterProfile[]>(keptProfiles);
  const [profile, setProfile] = useState<PrinterProfile>(GENERIC_PROFILES.find((p) => p.dpi === 203)!);
  const [zplDots, setZplDots] = useState<number | null>(null);
  // In bulk (backlog 2.1): the rows, each column's AI, the values every row takes, and the row shown.
  const [mode, setMode] = useState<"one" | "bulk">("one");
  const [dataTable, setDataTable] = useState<Table | null>(null);
  const [source, setSource] = useState("");
  // The spreadsheet on the web the rows came from (backlog 8.26), read again before each run
  const [webSheet, setWebSheet] = useState<WebSheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [fixed, setFixed] = useState<FixedValue[]>([]);
  const [rowIndex, setRowIndex] = useState(0);
  const [tableError, setTableError] = useState<string | null>(null);
  // The validation report (backlog 2.2): values fixed in the studio and rows skipped, until another file is taken.
  const [edits, setEdits] = useState<CellEdits>({});
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
  // Generating every row (backlog 2.4): its progress while it runs, then what was made.
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [generated, setGenerated] = useState<{ result: string | null; error: string | null }>({ result: null, error: null });
  // The work saved or opened (backlog 4.3): what happened, in words, under the header.
  const [workNote, setWorkNote] = useState<{ text: string; error: boolean } | null>(null);
  const openInput = useRef<HTMLInputElement>(null);
  // Step 1 keeps its rows of fields itself: a work opened draws it anew from the data opened
  const [opened, setOpened] = useState(0);
  // The last work kept in this browser (backlog 4.3 (c)): read on arrival ("reading"), offered until the person answers,
  // and nothing kept meanwhile, so that the work offered is not replaced by the first visit's.
  const [offer, setOffer] = useState<KeptWork | "reading" | null>("reading");
  // The assistant (backlog 6.10, ADR 0006): open at its first question or at its summary; what it last set up, said in
  // a card above step 1. It opens by itself on a first visit — nothing kept, and never opened here before.
  const [assistant, setAssistant] = useState<{ atSummary: boolean } | null>(null);
  // The tour of the studio (backlog 6.4): open or not
  const [touring, setTouring] = useState(false);
  const [assisted, setAssisted] = useState<{ answers: AssistantAnswers; outcome: AssistantOutcome } | null>(null);
  // A template by segment (backlog 6.5): what it asks before it is applied, and the example values it set in step 1
  const [templateAsk, setTemplateAsk] = useState<{ template: LabelTemplate; fit: TemplateFit } | null>(null);
  const [templated, setTemplated] = useState<{ id: string; examples: [string, string][] } | null>(null);
  const firstVisit = useRef(true);
  useEffect(() => {
    // The assistant sets up a label: not offered by itself in the RFID Studio (ADR 0008)
    if (offer === "reading" || !firstVisit.current || rfid) return;
    firstVisit.current = false;
    if (offer !== null) return;
    try {
      if (localStorage.getItem(ASSISTANT_SEEN)) return;
      localStorage.setItem(ASSISTANT_SEEN, "1");
    } catch {
      return; // no storage: never opened by itself, rather than on every visit
    }
    setAssistant({ atSummary: false });
  }, [offer]);
  useEffect(() => {
    kept("gcp").then((text) => text && setGcp(GcpTable.fromCompact(text)), () => undefined);
    kept(LAST_WORK).then((text) => setOffer(keptWork(text)), () => setOffer(null));
    syntaxEngine().then(setEngine, (e: unknown) => console.error(e));
    fetch(fontUrl)
      .then((response) => response.arrayBuffer())
      .then((bytes) => setFont(HriFont.fromBytes(bytes)), (e: unknown) => console.error(e));
  }, []);

  // The rows with the values fixed in the studio: what is checked, and what a label of one's own's {column} fields show
  const edited = useMemo(() => (dataTable ? applyEdits(dataTable, edits) : null), [dataTable, edits]);
  const rows = useMemo(
    () => (engine && edited ? checkRows(engine, edited, mapping, fixed, settings.stem.trim() || DEFAULT_STEM) : []),
    [engine, edited, mapping, fixed, settings.stem],
  );
  // In the RFID Studio too (backlog 6.12 d): each row a tag
  const bulk = mode === "bulk";
  const current = bulk ? rows[Math.min(rowIndex, rows.length - 1)] : undefined;
  // The row shown's cells by their column's header (backlog 4.2: fields bound to spreadsheet columns)
  const cellsOf = (index: number) => (edited?.rows[index] ? rowCells(edited.headers, edited.rows[index]) : undefined);
  const currentCells = useMemo(() => (bulk && rows.length ? cellsOf(Math.min(rowIndex, rows.length - 1)) : undefined), [bulk, edited, rowIndex, rows.length]);
  // What the steps after the first work from: the identification typed, or the row shown.
  const active: Identification = bulk ? (current?.id ?? id) : id;

  function takeTable(next: Table, name: string, web: WebSheet | null = null) {
    setWebSheet(web);
    const kept = rememberedColumns(next.headers);
    setDataTable(next);
    setSource(name);
    setMapping(kept?.mapping ?? guessMapping(next.headers));
    setFixed(kept?.fixed ?? []);
    setRowIndex(0);
    setEdits({});
    setSkipped(new Set());
    setGenerated({ result: null, error: null });
    setTableError(null);
    setFileError(null);
  }

  const checked = useMemo((): { identified?: Identified; error?: string; markup?: string } => {
    if (bulk) {
      if (!dataTable) return { error: t(BULK_TEXTS.noRows) };
      if (!current) return { error: t("The file has no data rows.") };
      return current.identified ? { identified: current.identified } : { error: t("Row {row}: {error}", { row: current.row, error: tm(current.error ?? "") }) };
    }
    if (!engine) return {};
    try {
      return { identified: identify(engine, id, settings.stem.trim() || DEFAULT_STEM) };
    } catch (error) {
      if (error instanceof InputError) return { error: tm(error.message), markup: error.markup };
      if (error instanceof AttributeError) return { error: tm(error.message) };
      return { error: errorText(error) };
    }
  }, [engine, id, settings.stem, bulk, dataTable, current, lang]);

  // Step 2: the decision tree walked with the answers so far; at a leaf, the symbols its table allows for this data
  // and the one chosen (the recommended one unless another was picked). Until then, or when the person chooses the
  // symbol themselves, the label's own fields decide.
  const walked = walk(active.key, answers);
  const guide = walked.leaf && checked.identified ? guidance(walked.leaf, checked.identified) : null;
  const guided = guide !== null && !settings.expert;
  const choice = guided ? chosen(guide, picked) : null;
  // On a label of one's own each barcode's symbol is chosen in the designer (backlog 8.3): step 2 shows how its table
  // stands on them instead of a choice the page would not follow.
  const onOwnPage = settings.designer && settings.page ? settings.page : null;
  const chosenSymbol = choice ? (choice.with ?? choice.symbol) : settings.symbology;
  // A key a GS1 Digital Link URI cannot carry ((03), backlog 1.11) is drawn in GS1 DataMatrix, not a symbol for a URI.
  // A GS1 Logistic Label (backlog 4.1) for an SSCC: GS1-128 at table 5's row, whatever step 2 says.
  // The RFID Studio's EPC (ADR 0008): step 1's data with the choices shared with the editor's card
  const epc = useEpc({ id: active, stem: settings.stem, gcp, elements: checked.identified?.elements.map((e) => [e.ai, e.value] as [string, string]) ?? [], choices: epcChoices }, rfid);
  const rfidBank = rfid ? bankOf(epc, epcChoices) : null;
  // Where an RFID printer writes, for one tag and for many (backlog 6.12 c, d)
  const [rfidFrom, setRfidFrom] = useState<RfidWriteFrom>("pc");
  // In bulk, every row's tag with the same choices (backlog 6.12 d): a skipped row or one in error has none; the reasons
  // in English, for the CSV and generated.csv
  const rfidTags = useMemo((): RfidTagRow[] => {
    if (!rfid || !bulk || !epc.schemes) return [];
    return rows.map((row, index) => {
      if (skipped.has(index)) return { row: row.row, error: "Skipped" };
      if (!row.id || !row.identified) return { row: row.row, error: row.error ?? "Not checked" };
      const elements = row.identified.elements.map((e) => [e.ai, e.value] as [string, string]);
      return tagOf(row.row, epcFor({ id: row.id, stem: settings.stem, gcp, elements, choices: epcChoices }, epc.schemes, true), epcChoices);
    });
  }, [rfid, bulk, rows, skipped, epc.schemes, settings.stem, gcp, epcChoices]);
  const logisticOn = active.key === "00" && settings.logistic !== "none" && !settings.designer;
  const symbology: SymbologyId = logisticOn ? "gs1-128"
    : !isDigitalLinkKey(active.key) && SYMBOLOGIES[chosenSymbol].data === "uri" ? "gs1-datamatrix" : chosenSymbol;
  startingRef.current = { symbology, firstAi: checked.identified?.elements[0]?.ai ?? active.key };
  // A symbol chosen alone that carries the GTIN alone (an EAN-13 alone, with a batch typed): it draws the GTIN.
  const gtinOnly = Boolean(choice && !choice.with && guide?.options.find((o) => o.symbol === choice.symbol)?.carries === "key");

  // The key's scanning environments, its default first; for ITF-14, GS1-128 and GS1 DataBar, those whose table allows
  // the symbol. Guided, the table of step 2 decides.
  const bars = BARS.includes(symbology);
  const allowed = (name: string) => !bars || Boolean(specificationFor(ENVIRONMENTS[name]!.table, symbology));
  const environments = environmentsFor(active.key).filter(allowed);
  const environment: string | null = guided
    ? guide.environment && environmentsFor(active.key).includes(guide.environment) ? guide.environment : null
    : environments.includes(settings.environment) ? settings.environment : (environments[0] ?? null);
  // The table's row that sizes the symbol: ITF-14, GS1-128 and GS1 DataBar always; a 2D symbol of a table without a
  // scanning environment (12, 13). The others are sized by the scanning environment, as the resolver sized them.
  const option = guided ? guide.options.find((o) => o.symbol === symbology) : undefined;
  const table = logisticOn ? 5 : guided ? guide.leaf.table : environment ? ENVIRONMENTS[environment]!.table : undefined;
  const spec: SymbolSpecification | undefined = logisticOn ? specificationFor(5, "gs1-128")
    : !bars && environment !== null
    ? undefined
    : option ? (option.specs.find((row) => row.part) ?? option.specs[0])
    : table !== undefined ? specificationFor(table, symbology) : undefined;
  const twoD = TWO_D.includes(symbology);
  // An EAN/UPC beside the 2D symbol only where it can be: a GTIN, in an environment with an EAN/UPC range. Otherwise
  // the choice is kept for later but not applied (its field is not shown). Guided, the choice of step 2 decides.
  const linearPossible = !guided && twoD && active.key === "01" && Boolean(environment && ENVIRONMENTS[environment]?.linear);
  const linearChoice = choice ? (choice.with ? (choice.symbol === "upce" ? "upce" : "auto") : "none") : linearPossible ? settings.linear : "none";
  const effective: LabelSettings = { ...settings, symbology, environment: environment ?? "", linear: linearChoice };
  const sizes = spec
    ? specSizesFor(spec, SIZES)
    : environment === null ? [] : twoD ? sizesFor(environment, linearChoice !== "none" && settings.linearSize === null) : linearSizesFor(environment);
  const size = sizes.includes(settings.size) ? settings.size : sizes.includes(100) ? 100 : (sizes[0] ?? 100);
  effective.size = size;
  const blocked = guided && !choice
    ? guide.together ? `${t(GUIDE_TEXTS.together)} ${t(GUIDE_TEXTS.togetherLater)}`
    : guide.waiting ? `${t(GUIDE_TEXTS.waiting)} ${tm(guide.options.find((o) => o.symbol === guide.waiting)?.name ?? "")}.` : t(GUIDE_TEXTS.nothing)
    : !spec && environment === null ? t("No scanning environment of this key allows {symbol}: choose it in step 2.", { symbol: tm(SYMBOLOGIES[symbology].name) })
    : null;

  // The text's format (backlog 6.11), one object while its settings stay the same
  const hriFormat = useMemo(() => hriFormatOf(settings), [settings.hriFormat, settings.hriPattern, settings.hriTitles]);
  // The label's design, the same for the code typed and for every row in bulk (backlog 2.4).
  const design = useMemo((): LabelDesign => ({
    symbology, hri: effective.hri, version: effective.version, error: effective.error, environment: environment ?? undefined,
    size, linear: effective.linear, linearSize: effective.linearSize, ...(spec ? { spec, table } : {}),
    bearer: effective.bearer, reduction: effective.reduction, gtinOnly,
    // Beside an EAN/UPC, a 2D symbol's text stays below or above it (backlog 1.16)
    hriPosition: effective.linear !== "none" && (effective.hriPosition === "left" || effective.hriPosition === "right") ? "below" : effective.hriPosition,
    ...(effective.hriHeightMm ? { hriHeightMm: effective.hriHeightMm } : {}),
    ...(hriFormat && !logisticOn ? { hriFormat } : {}),
    ...(effective.gs1128Starts ? { gs1128Starts: effective.gs1128Starts } : {}),
    ...(effective.qrMode !== "auto" ? { qrMode: effective.qrMode } : {}),
    ...(effective.qrUpperDomain ? { qrUpperDomain: true } : {}),
    // The GS1 Digital Link URI as text (backlog 8.16), on the label alone
    ...(effective.uriText !== "none" && !logisticOn && !settings.designer
      ? { uriText: { position: effective.uriText, ...(effective.uriTextHeightMm ? { heightMm: effective.uriTextHeightMm } : {}) } }
      : {}),
    ...(logisticOn && settings.logistic !== "none"
      ? {
        logistic: {
          size: settings.logistic, from: settings.logisticFrom.split("\n"), to: settings.logisticTo.split("\n"),
          ...(settings.logisticTwoD !== "none" ? { twoD: settings.logisticTwoD } : {}),
          ...(settings.logisticSecond !== "none" ? { secondLanguage: settings.logisticSecond } : {}),
        },
      }
      : {}),
    // A label of one's own (backlog 4.2): its page, the environment and table sizing its barcodes
    ...(settings.designer && settings.page ? { page: settings.page } : {}),
  }), [settings.designer, settings.page, symbology, effective.hri, effective.version, effective.error, environment, size, effective.linear, effective.linearSize, spec, table, effective.bearer, effective.reduction, gtinOnly, effective.hriPosition, effective.hriHeightMm, hriFormat, effective.gs1128Starts, effective.qrMode, effective.qrUpperDomain, effective.uriText, effective.uriTextHeightMm, logisticOn, settings.logistic, settings.logisticFrom, settings.logisticTo, settings.logisticTwoD, settings.logisticSecond]);

  // What the files are drawn from: the label's options and layout (a symbol without a layout yet: the symbol alone).
  const label = useMemo((): {
    view: Omit<LabelView, "environments" | "sizes" | "twoD" | "isQr" | "linearPossible" | "bars">;
    data?: string;
    geometry?: SymbolGeometry;
    options?: LabelOptions;
    layout?: Layout;
    logistic?: DrawnLabel["logistic"];
    designed?: DrawnLabel["designed"];
  } => {
    const identified = checked.identified;
    const base = {
      xMm: spec ? (baseX(spec) * size) / 100 : !environment ? 0.495 : twoD ? xDimension(environment, size) : linearXDimension(environment, size), uri: identified?.digitalLinkUri ?? "", elementString: identified?.elementString ?? "",
    };
    if (!identified || !font) return { view: { ...base, error: checked.error ?? (engine && font ? undefined : t("Loading…")) } };
    if (blocked) return { view: { ...base, error: blocked } };
    try {
      const { symbology } = effective;
      const { data, options, layout, geometry, logistic, designed } = labelFor(identified, design, font, currentCells);
      if (designed && design.page) {
        // A label of one's own: its size and its barcodes in the caption, its problems in words, its symbols expected
        const page = design.page;
        const named = (id: string) => {
          const element = page.elements.find((e) => e.id === id);
          return element ? elementName(element) : id;
        };
        const problems = designed.problems.map((p) => p.kind === "edge"
          ? t("{name} goes past the label's edge.", { name: named(p.id) })
          : p.kind === "far"
            ? t("{b} is more than {mm} mm from the centre of {a}: at the point of sale the 2D barcode and its quiet zones should stay within that radius, or the scanner may not take both for the same trade item (General Specifications 6.3.3.1).", { a: named(p.ids[0]), b: named(p.ids[1]), mm: formatNumber(POS_RADIUS_MM) })
            : t("{a} and {b} overlap: a barcode's quiet zones must stay clear.", { a: named(p.ids[0]), b: named(p.ids[1]) }));
        const names = designed.symbols.map((s) => tm(SYMBOLOGIES[s.symbology].name)).join(", ");
        return {
          view: {
            ...base, xMm: layout.xMm, svg: labelSvg(options, layout, font, effective.hriAsText), pngDpi: pngDpi(layout),
            widthMm: page.widthMm, heightMm: page.heightMm, expected: designed.expected,
            pngResolutions: PNG_RESOLUTIONS.map((dpi) => pngAt(layout, dpi)),
            caption: t("A label of my own {w} × {h} mm · {symbols}", { w: formatNumber(page.widthMm), h: formatNumber(page.heightMm), symbols: names }),
            designer: { placed: designed.placed, sizing: Object.fromEntries(designed.printer.symbols.map((symbol) => [symbol.id, symbolSizing(symbol, font)])), problems },
          },
          data, geometry, options, layout, designed,
        };
      }
      const wMm = layout.width * layout.xMm;
      const hMm = layout.height * layout.xMm;
      // The modules in all (a matrix's rows times its columns, a linear symbol's width) and the characters encoded,
      // FNC1 and group separators included (the owner's request of 30 October 2026), at the end of the caption.
      const matrix = geometry.kind === "matrix"
        ? t("{rows} × {cols} = {total} modules", { rows: geometry.rows, cols: geometry.cols, total: formatNumber(geometry.rows * geometry.cols) })
        : "";
      const count = encodedCount(symbology, gtinOnly ? { ...identified, elements: identified.elements.filter((e) => e.ai === "01") } : identified, data);
      const marks = [count.fnc1 ? "FNC1" : "", count.separators ? (count.separators === 1 ? t("1 group separator") : t("{n} group separators", { n: count.separators })) : ""]
        .filter(Boolean).join(t(" and "));
      const tail = [
        // From the first bar to the last (bwip-js may end the widths with a space); ITF-14 as the layout draws it, its
        // wide bars at the ratio 2.5 (bwip-js gives 2)
        geometry.kind === "linear"
          ? t("{n} modules wide", { n: formatNumber(geometry.widths.slice(0, geometry.widths.length % 2 ? undefined : -1)
            .reduce((sum, w) => sum + (symbology === "itf14" && w > 1 ? ITF14_RATIO : w), 0)) })
          : "",
        marks ? t("{n} characters encoded ({marks} included)", { n: count.characters, marks }) : t("{n} characters encoded", { n: count.characters }),
      ].filter(Boolean).join(" · ");
      // GS1-128 over several symbols (backlog 1.13): its element strings and where each symbol starts
      const gs1128 = symbology === "gs1-128" && !logisticOn
        ? (() => {
            const elements = parseElementString(data).map((e) => `(${e.ai})${e.value}`);
            const starts = [0];
            for (const part of (layout.parts ?? []).slice(0, -1)) starts.push(starts.at(-1)! + parseElementString(part).length);
            return { elements, starts };
          })()
        : undefined;
      const logisticName = logisticOn && settings.logistic !== "none" ? LOGISTIC_SIZES[settings.logistic].name : null;
      const beside = logistic?.printer.twoD;
      const symbolPart = logisticName
        ? ((layout.parts?.length ?? 1) === 1
          ? t("GS1 Logistic Label {size} · 1 GS1-128 symbol", { size: logisticName })
          : t("GS1 Logistic Label {size} · {n} GS1-128 symbols", { size: logisticName, n: layout.parts?.length ?? 1 })) +
          (beside ? ` · ${tm(SYMBOLOGIES[beside.symbology].name)} · ${t("{rows} × {cols} = {total} modules", { rows: beside.modules, cols: beside.modules, total: formatNumber(beside.modules ** 2) })}` : "")
        : layout.version
        ? t("QR code version {version} · {matrix} · correction {level}", { version: layout.version, matrix, level: effective.error.toUpperCase() }) +
          (options.qrMode ? ` · ${{ numeric: t("numeric mode"), alphanumeric: t("alphanumeric mode"), byte: t("byte mode") }[options.qrMode]}` : "")
        : layout.modules
          ? `${tm(SYMBOLOGIES[symbology].name)} · ${matrix}`
          : layout.barHeight !== undefined
            ? (layout.parts ? t("{symbol} in {n} symbols", { symbol: tm(SYMBOLOGIES[symbology].name), n: layout.parts.length }) : tm(SYMBOLOGIES[symbology].name)) +
              ` · ${t("bars {mm} mm", { mm: formatNumber(layout.barHeight * layout.xMm, 2) })}`
            : tm(SYMBOLOGIES[symbology].name);
      return {
        view: {
          ...base, xMm: layout.xMm, svg: labelSvg(options, layout, font, effective.hriAsText), pngDpi: pngDpi(layout),
          widthMm: wMm, heightMm: hMm, expected: layout.parts
            ? [...layout.parts.map((part) => `]C1 ${part}`), ...(beside ? expectedReads({ symbology: beside.symbology, data: beside.data }) : [])].sort()
            : expectedReads(options), ...(gs1128 ? { gs1128 } : {}),
          pngResolutions: PNG_RESOLUTIONS.map((dpi) => pngAt(layout, dpi)),
          hasBars: Boolean(layout.barRects && layout.barRects[1] > layout.barRects[0]),
          caption: `${symbolPart} · ${t("X {x} mm · label {w} × {h} mm at 100 %", { x: formatNumber(layout.xMm, 3), w: formatNumber(wMm, 1), h: formatNumber(hMm, 1) })} · ${tail}`,
        },
        data, geometry, options, layout, ...(logistic ? { logistic } : {}),
      };
    } catch (error) {
      return { view: { ...base, error: tm(errorText(error)) } };
    }
  }, [checked, currentCells, gtinOnly, font, engine, blocked, spec, design, effective.symbology, effective.hriAsText, effective.error, environment, size, twoD, lang]);

  const view: LabelView = {
    ...label.view, environments, sizes, twoD, bars, isQr: symbology.endsWith("qrcode"), linearPossible, logisticPossible: active.key === "00",
    ...(guided && walked.leaf
      ? {
          guided: {
            summary: choice
              ? choice.with
                ? t("{symbol} with a {beside} beside it", { symbol: tm(SYMBOLOGIES[choice.symbol].name), beside: tm(SYMBOLOGIES[choice.with].name) })
                : tm(SYMBOLOGIES[choice.symbol].name)
              : t("No symbol yet"),
            table: walked.leaf.table,
            application: tm(walked.leaf.application),
          },
        }
      : {}),
    ...(spec ? { sizeBase: baseX(spec) } : {}),
    // In bulk, the columns holding no AI as {column} fields, each with the row shown's value
    ...(bulk && edited
      ? { columns: fieldColumns(edited.headers, mapping).map(({ column, name }) => ({ name, value: currentCells?.[edited.headers[column]!] ?? "" })) }
      : {}),
  };

  // ZPL with the printer's own commands (ADR 0002); a label just large enough for the symbol, its quiet zones and text.
  // The range of the symbol's table (section 5.12.3) the printed X-dimension must stay within (backlog 3.1).
  const xRange: readonly [number, number] | null = spec
    ? [spec.x[0], spec.x[2]]
    : environment ? ((range) => (range ? [range[0], range[2]] as const : null))(twoD ? ENVIRONMENTS[environment]?.["2d"] : ENVIRONMENTS[environment]?.linear) : null;
  const module = label.layout ? moduleChoice(label.layout.xMm, xRange, settings.dpi, zplDots) : null;
  const drawn = (): DrawnLabel | null => {
    const { geometry, data, options, layout, logistic, designed } = label;
    return geometry && data && options && layout ? { geometry, data, options, layout, ...(logistic ? { logistic } : {}), ...(designed ? { designed } : {}) } : null;
  };
  const zplWidthProblem = (() => {
    try {
      const d = drawn();
      return d ? printWidthProblem(printWidthDots(d, design, settings.dpi, module?.chosen.dots), profile) : null;
    } catch {
      return null;
    }
  })();

  // The print file in the profile's language (ADR 0002): ZPL, TSPL, EPL2, DPL, PPLA, PPLB or CPCL; templates in ZPL only
  const language = PRINTER_LANGUAGES[languageOf(profile)];
  /** The label's print file as Download gives it (throws what the language or the printer refuses); null without a label. */
  function labelPrintFile(template: boolean): { name: string; file: string | Uint8Array<ArrayBuffer> } | null {
    const d = drawn();
    if (!d) return null;
    // What the language cannot write first, then whether the printer prints that wide
    const file = template
      ? zplTemplate(symbology, d.data, zplOptionsFor(d, design, settings.dpi, module?.chosen.dots)).zpl
      : printFileFor(language.id, d, design, settings.dpi, module?.chosen.dots);
    if (zplWidthProblem) throw new Error(zplWidthProblem);
    // The ZPL carries the work in comments, so that Open… takes it back (backlog 4.3)
    return {
      name: `${name}${template ? "-template.zpl" : `.${language.extension}`}`,
      file: !template && typeof file === "string" && language.id === "zpl" ? zplWithWork(file, currentWork()) : file,
    };
  }
  function downloadZpl(template: boolean) {
    try {
      const out = labelPrintFile(template);
      if (!out) return;
      download(out.name, out.file, printFileType(out.file));
      setFileError(null);
      logged({ how: "downloaded", what: template ? "template" : "label", labels: 1, file: out.name, bytes: printFileBytes(out.file).length });
    } catch (error) {
      setFileError(tm(errorText(error)));
    }
  }

  /** Send to printer (backlog 3.8 b): the bytes Download would save, the label's or the test label's; null, with the reason said, when there are none. */
  function directPrintFile(kind: "label" | "test"): Uint8Array | null {
    try {
      const out = kind === "label" ? labelPrintFile(false) : testPrintFile();
      if (!out) return null;
      setFileError(null);
      return typeof out.file === "string" ? new TextEncoder().encode(out.file) : out.file;
    } catch (error) {
      setFileError(tm(errorText(error)));
      return null;
    }
  }

  /**
   * Send to printer's copies and series (backlog 8.21): the label's print file again, or the label with each next
   * serial number (21) or SSCC (00), checked by the engine and drawn again; null, with the reason said, when it cannot.
   */
  function directPrintSeries(series: PrintSeries): Uint8Array | null {
    try {
      const d = drawn();
      if (!d || !engine || !font) return null;
      const problem = seriesProblem(id, series);
      if (problem) throw new Error(problem);
      const file = seriesPrintFile(id, series, (each) => {
        // The label shown is the Download's file; another is checked and drawn again, and must fit the printer too
        if (each === id) return labelPrintFile(false)!.file;
        const next = labelFor(identify(engine, each, settings.stem.trim() || DEFAULT_STEM), design, font, currentCells);
        const wide = printWidthProblem(printWidthDots(next, design, settings.dpi, module?.chosen.dots), profile);
        if (wide) throw new Error(wide);
        return printFileFor(language.id, next, design, settings.dpi, module?.chosen.dots);
      });
      setFileError(null);
      return printFileBytes(file);
    } catch (error) {
      setFileError(tm(errorText(error)));
      return null;
    }
  }

  /**
   * The print log (backlog 8.23): a printer's file downloaded or sent, with the label's data (a series' first and last
   * labels'), the printer's language, resolution and profile unless the printer it went to is named.
   */
  function logged(entry: Pick<PrintEntry, "how" | "what" | "labels" | "bytes"> & Partial<Pick<PrintEntry, "file" | "printer" | "data" | "last" | "language" | "dpi">> & { series?: PrintSeries }) {
    let data = entry.data ?? checked.identified?.elementString ?? "";
    let last = entry.last ?? "";
    if (entry.series && entry.series.kind !== "copies" && engine) {
      try {
        const ids = seriesIdentifications(id, entry.series);
        const stem = settings.stem.trim() || DEFAULT_STEM;
        data = identify(engine, ids[0]!, stem).elementString;
        last = ids.length > 1 ? identify(engine, ids.at(-1)!, stem).elementString : "";
      } catch {
        // The label's own data then
      }
    }
    void logPrint({
      how: entry.how, what: entry.what, labels: entry.labels, data, last, language: entry.language ?? language.name, dpi: entry.dpi ?? settings.dpi,
      printer: entry.printer ?? profile.name, file: entry.file ?? "", bytes: entry.bytes,
    });
  }

  /** The label as ZPL for the RFID Studio's printer (backlog 6.12 c), whatever language the printer's profile names. */
  function labelZpl(): { zpl: string } | { error: string } {
    try {
      const d = drawn();
      if (!d) return { error: view.error ?? t("The label is not ready.") };
      const file = printFileFor("zpl", d, design, settings.dpi, module?.chosen.dots);
      if (zplWidthProblem) return { error: zplWidthProblem };
      return typeof file === "string" ? { zpl: file } : { error: t("The label is not ready.") };
    } catch (error) {
      return { error: tm(errorText(error)) };
    }
  }

  // The Export bar's Label printer… (backlog 6.3 i): the printer's section opened and brought into view, its title in
  // focus, where its print files, profile and test print are.
  const [printerOpen, setPrinterOpen] = useState(false);
  function openPrinter() {
    setPrinterOpen(true);
    requestAnimationFrame(() => {
      const section = document.getElementById("printer");
      section?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      section?.querySelector("summary")?.focus({ preventScroll: true });
    });
  }

  // A test label (backlog 3.1): the label with a 50 mm ruler and the settings below it.
  function testPrintFile(): { name: string; file: string | Uint8Array<ArrayBuffer> } | null {
    const data = label.data;
    const d = drawn();
    if (!d || !data || !module) return null;
    const notes = [
      `Printer: ${profile.name}`,
      `Module: ${module.chosen.dots} ${module.chosen.dots === 1 ? "dot" : "dots"}, X ${module.chosen.xMm.toFixed(3)} mm` +
        (xRange ? ` (table range ${xRange[0].toFixed(3)} to ${xRange[1].toFixed(3)} mm)` : ""),
      `${SYMBOLOGIES[symbology].name}: ${data.length > 60 ? `${data.slice(0, 57)}...` : data}`,
      `GS1 Label Studio, ${new Date().toISOString().slice(0, 10)}`,
    ];
    const file = printFileFor(language.id, d, design, settings.dpi, module.chosen.dots, notes);
    return { name: `${name}-test-${settings.dpi}dpi.${language.extension}`, file };
  }
  function testPrint() {
    try {
      const out = testPrintFile();
      if (!out) return;
      download(out.name, out.file, printFileType(out.file));
      setFileError(null);
      logged({ how: "downloaded", what: "test", labels: 1, file: out.name, bytes: printFileBytes(out.file).length });
    } catch (error) {
      setFileError(tm(errorText(error)));
    }
  }

  // The files' name, as the resolver named them: the symbol, the key and its qualifiers.
  const qualifiers = Object.entries(active.qualifiers).filter(([, v]) => v.trim()).map(([q, v]) => `_${q}_${v.trim()}`);
  const name = fileName(`${symbology}_${active.key}_${active.value.trim()}${qualifiers.join("")}`);

  async function downloadFile(kind: FileKind) {
    const { options, layout } = label;
    if (!view.svg || !options || !layout || !font) return;
    try {
      if (kind === "svg") download(`${name}.svg`, view.svg, "image/svg+xml");
      if (kind === "png") {
        const chosen = settings.pngResolution ? pngAt(layout, settings.pngResolution) : null;
        const png = chosen ? await labelPng(layout, font, chosen.pixelsPerModule, chosen.dpi) : await labelPng(layout, font);
        download(`${name}.png`, png, "image/png");
      }
      if (kind === "pdf") download(`${name}.pdf`, await labelPdf(options, layout, font, settings.cropMarks), "application/pdf");
      if (kind === "eps") download(`${name}.eps`, labelEps(options, layout, font, settings.cropMarks), "application/postscript");
      if (kind === "zip") download(`${name}.zip`, await labelZip(options, layout, font, name, view.svg, settings.cropMarks, settings.pngResolution), "application/zip");
      setFileError(null);
    } catch (error) {
      setFileError(tm(errorText(error)));
    }
  }

  // Share (7.1 l): the data in words, the PNG just made, and a link that opens the same work (#/label?w=…)
  async function shareLabel(): Promise<ShareContent> {
    const { layout } = label;
    if (!layout || !font) throw new Error("no label");
    const chosen = settings.pngResolution ? pngAt(layout, settings.pngResolution) : null;
    const png = chosen ? await labelPng(layout, font, chosen.pixelsPerModule, chosen.dpi) : await labelPng(layout, font);
    const link = studioLink(route.studio === "barcode" ? "barcode" : "label", "w", await workParam(currentWork()));
    const elements = checked.identified?.elements.map((e) => ({ ai: e.ai, title: aiTitle(e.ai, e.title), value: e.value })) ?? [];
    return {
      title: tm(SYMBOLOGIES[symbology].name),
      text: workShareText(tm(SYMBOLOGIES[symbology].name), elements, view.elementString, view.uri),
      link,
      linkTooLong: !link,
      file: new File([png], `${name}.png`, { type: "image/png" }),
    };
  }

  // In bulk: every row ready or fixed drawn with the label's design, in one zip (backlog 2.4).
  const batchRows: BatchRow[] = rows.map((row, index) => ({
    row: row.row, ...(row.identified ? { identified: row.identified } : {}), ...(row.error ? { error: row.error } : {}),
    ...(skipped.has(index) ? { skipped: true } : {}), cells: cellsOf(index),
  }));
  const readyRows = batchRows.filter((row) => row.identified && !row.skipped);
  /** A spreadsheet on the web read as the rows (backlog 8.26). */
  async function takeWebSheet(given: string) {
    try {
      const { sheet, table } = await readWebSheet(given);
      takeTable(table, sheetName(sheet.address), sheet);
    } catch (error) {
      setTableError(error instanceof SheetError ? t(error.message, error.params) : tm(errorText(error)));
    }
  }
  /**
   * A run from a spreadsheet on the web reads it again first (backlog 8.26): the same rows, the run goes on; other
   * rows, they are taken and the person checks them before running again; unreadable, nothing is made.
   */
  async function generateFresh(choice: GenerateChoice, only?: BatchRow[]) {
    if (!webSheet) return generate(choice, only);
    setGenerated({ result: t("Reading the spreadsheet again…"), error: null });
    try {
      const { sheet, table } = await readWebSheet(webSheet.given);
      if (sheet.bytes !== webSheet.bytes) {
        takeTable(table, sheetName(sheet.address), sheet);
        setGenerated({ result: null, error: t("The spreadsheet changed since it was read: its {n} rows were read again. Check them and run again.", { n: table.rows.length }) });
        return;
      }
    } catch (error) {
      setGenerated({ result: null, error: error instanceof SheetError ? t(error.message, error.params) : tm(errorText(error)) });
      return;
    }
    generate(choice, only);
  }

  // Generated in a worker (backlog 2.5): the page stays usable, the progress shows, and Cancel ends the worker.
  const [worker, setWorker] = useState<Worker | null>(null);
  function generate(choice: GenerateChoice, only: BatchRow[] = batchRows) {
    setGenerated({ result: null, error: null });
    setProgress({ done: 0, total: only.filter((row) => row.identified && !row.skipped).length });
    const running = new Worker(new URL("./generate.worker.ts", import.meta.url), { type: "module" });
    setWorker(running);
    const finish = () => {
      running.terminate();
      setWorker(null);
      setProgress(null);
    };
    running.onmessage = (event: MessageEvent<GenerateMessage>) => {
      const message = event.data;
      if (message.type === "progress") setProgress({ done: message.done, total: message.total });
      else if (message.type === "error") {
        setGenerated({ result: null, error: tm(message.message) });
        finish();
      } else {
        const stem = source.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_") || "rows";
        download(`${stem}_labels.zip`, message.zip, "application/zip");
        // A printer's file in the zip: the bulk run in the print log, its first and last labels' data
        if (choice.zplDpi && message.generated) {
          const made = only.filter((row) => row.identified && !row.skipped);
          logged({
            how: "downloaded", what: "bulk", labels: message.generated, file: `${stem}_labels.zip`, bytes: message.zip.length,
            language: PRINTER_LANGUAGES[choice.printLanguage ?? language.id].name, dpi: choice.zplDpi,
            data: made[0]?.identified?.elementString ?? "", last: made.length > 1 ? made.at(-1)!.identified!.elementString : "",
          });
        }
        setGenerated({
          result: (message.generated === 1 ? t("1 label generated") : t("{n} labels generated", { n: message.generated })) +
            (message.left ? (message.left === 1 ? t("; 1 row left out, with its reason in generated.csv.") : t("; {n} rows left out, each with its reason in generated.csv.", { n: message.left })) : "."),
          error: null,
        });
        finish();
      }
    };
    running.onerror = (event) => {
      setGenerated({ result: null, error: event.message || t("The generation stopped.") });
      finish();
    };
    running.postMessage({
      rows: only,
      request: { ...choice, design, pngResolution: settings.pngResolution, hriAsText: settings.hriAsText, cropMarks: settings.cropMarks, ...(choice.zplDpi ? { printLanguage: choice.printLanguage ?? language.id } : {}), ...(choice.zplDpi && module ? { zplDots: module.chosen.dots } : {}) },
    });
  }
  /** The RFID Studio in bulk (backlog 6.12 d): each row's label in ZPL with its tag; a row with no tag left out with its reason. */
  function generateTagged() {
    const tags = new Map(rfidTags.map((tag) => [tag.row, tag]));
    const tagged = batchRows.map((row): BatchRow => {
      const tag = tags.get(row.row);
      if (!row.identified || row.skipped) return row;
      if (!tag?.bank) return { row: row.row, error: tag?.error ?? "No EPC" };
      return { ...row, rfid: zplRfidCommands(tag.bank, rfidFrom) };
    });
    void generateFresh({ files: [], pattern: "{row}", pdf: false, zplDpi: settings.dpi, printLanguage: "zpl" }, tagged);
  }
  // The destination shown on a phone or a tablet (backlog 1.21, layout.ts); a computer shows them all. Each keeps
  // where it was scrolled to, as the tabs of phone apps do; a link to a part of another destination opens it.
  const phone = useMedia(PHONE_QUERY);
  const tablet = useMedia(TABLET_QUERY);
  const tabbed = phone || tablet;
  // On a phone step 2 is a tab of its own, the label out of sight: each choice shows its symbol (backlog 6.3 c). Drawn
  // again only when the data, the answers or the key change (the guidance is a new object at every render).
  const pictures = useMemo(
    () => (phone && guide && checked.identified && font && !settings.expert ? choicePictures(guide, checked.identified, font, active.key) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone, checked.identified, font, settings.expert, active.key, answers],
  );
  const [tab, setTab] = useState<Pane>("data");
  // A new release ready (backlog 6.1, update.ts): offered as a reload, or put off until the next visit
  const [update, setUpdate] = useState(updateReady);
  useEffect(() => onUpdateReady(() => setUpdate(true)), []);
  const scrolled = useRef<Partial<Record<Pane, number>>>({});
  const goTo = useRef<string | null>(null);
  /** A barcode of a label of one's own selected from step 2 (backlog 8.3): its symbol's field in the designer, in view. */
  function selectOnPage(id: string) {
    setSettings({ ...settings, selected: id });
    if (tabbed) showPane("label", "el-symbol");
    requestAnimationFrame(() => {
      const field = document.getElementById("el-symbol");
      if (!field) return;
      field.scrollIntoView({ block: "center" });
      field.focus({ preventScroll: true });
    });
  }
  function showPane(next: Pane, target?: string) {
    if (!tabbed) return;
    scrolled.current[tab] = window.scrollY;
    goTo.current = target ?? null;
    setTab(next);
  }
  useLayoutEffect(() => {
    if (!tabbed) return;
    const target = goTo.current ? document.getElementById(goTo.current) : null;
    goTo.current = null;
    if (target) target.scrollIntoView({ block: "start" });
    else window.scrollTo(0, scrolled.current[tab] ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  useEffect(() => {
    if (!tabbed) return;
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href^='#']");
      const id = link?.getAttribute("href")?.slice(1);
      const pane = id ? paneOf(document.getElementById(id)) : null;
      if (!id || !pane) return;
      event.preventDefault();
      if (pane === tab) document.getElementById(id)!.scrollIntoView({ block: "start" });
      else showPane(pane, id);
    };
    document.addEventListener("click", follow);
    return () => document.removeEventListener("click", follow);
  });

  // The work saved on this computer and opened again (backlog 4.3, mock-up A of two): the data typed, step 2's answers,
  // the label's settings and page, the printer, in bulk the columns chosen (the rows stay in their spreadsheet).
  function currentWork(): Work {
    return {
      mode, identification: id, answers, picked, settings: savedSettings(settings), page: settings.page,
      printer: { profile, moduleDots: zplDots },
      columns: dataTable ? { headers: dataTable.headers, mapping, fixed } : null,
    };
  }
  function saveWork() {
    const file = `${name}.gs1-work.json`;
    download(file, workFile(currentWork()), "application/json");
    setWorkNote({ text: t("Saved as {file}: Open… takes it back, with the data, the choices and the label.", { file }), error: false });
  }
  async function openWork(file: File) {
    let work: Work;
    try {
      work = readWork(await file.text());
    } catch (error) {
      setWorkNote({ text: `${file.name}: ${tm(errorText(error))}`, error: true });
      return;
    }
    takeWork(work);
    setWorkNote({
      text: work.mode === "bulk" && !dataTable
        ? t("Opened {file}. Take the spreadsheet again: its columns are chosen as they were saved.", { file: file.name })
        : t("Opened {file}.", { file: file.name }),
      error: false,
    });
  }
  // A shared work's link (7.1 l): "#/label?w=…" or "#/barcode?w=…" opens the work it carries
  const sharedWork = inEditor ? route.params.w : undefined;
  const takeWorkRef = useRef(takeWork);
  takeWorkRef.current = takeWork;
  useEffect(() => {
    if (!sharedWork) return;
    let live = true;
    workFromParam(sharedWork).then(
      (work) => {
        if (!live) return;
        takeWorkRef.current(work);
        setWorkNote({ text: t("Opened the work the link carries."), error: false });
      },
      (error: unknown) => live && setWorkNote({ text: tm(errorText(error)), error: true }),
    );
    return () => {
      live = false;
    };
  }, [sharedWork]);
  /** A work opened from a file or from this browser: the data, the answers, the label, the printer and the columns. */
  function takeWork(work: Work) {
    setOffer(null);
    setTemplated(null);
    setTemplateAsk(null);
    setMode(work.mode);
    setId(work.identification);
    setOpened(opened + 1);
    setAnswers(work.answers);
    setPicked(work.picked);
    setSettings(openedSettings(work.settings, work.page, START_SETTINGS));
    if (work.printer) {
      const saved = work.printer.profile;
      const known = [...GENERIC_PROFILES, ...EMULATION_PROFILES, ...profiles].find((p) => p.id === saved.id);
      if (!known) {
        // A profile of another browser: kept here too, so that it can be chosen again
        const next = [...profiles, saved];
        keepProfiles(next);
        setProfiles(next);
      }
      setProfile(known ?? saved);
      setZplDots(work.printer.moduleDots);
    }
    if (work.columns) {
      rememberColumns(work.columns.headers, work.columns.mapping, work.columns.fixed);
      if (dataTable && dataTable.headers.join("\u001f") === work.columns.headers.join("\u001f")) {
        setMapping(work.columns.mapping);
        setFixed(work.columns.fixed);
      }
    }
  }

  // The work kept in this browser as it changes (backlog 4.3 (c)), a moment after the last change and when the page is
  // left; a first visit's work keeps nothing.
  startWork.current ??= workKey(currentWork());
  const workNow = offer === null ? workKey(currentWork()) : null;
  useEffect(() => {
    if (workNow === null) return;
    const store = () => {
      const work = JSON.parse(workNow) as Work;
      void keep(LAST_WORK, workToKeep(work, startWork.current!));
    };
    const timer = window.setTimeout(store, 500);
    window.addEventListener("pagehide", store);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", store);
    };
  }, [workNow]);
  function continueKept(kept: KeptWork) {
    takeWork(kept.work);
    setWorkNote({
      text: kept.work.mode === "bulk" && !dataTable
        ? t("Your last work is back. Take the spreadsheet again: its columns are chosen as they were.")
        : t("Your last work is back."),
      error: false,
    });
  }
  // Start anew: the question closes and keeping resumes, so what is kept becomes the work now (nothing, at first)
  const startAnew = () => setOffer(null);
  const keptTime = offer && offer !== "reading" && offer.saved
    ? new Intl.DateTimeFormat(lang, { dateStyle: "long", timeStyle: "short" }).format(offer.saved)
    : null;
  const workButtons = (
    <span className="work" data-tour="work">
      <button type="button" className={phone ? "btn" : "start-over"} title={t("Opens a work saved here (.json), or a ZPL downloaded here")} onClick={() => openInput.current?.click()}>
        {t("Open…")}
      </button>
      <button type="button" className={phone ? "btn" : "start-over"} title={t("Downloads the work: the data, the choices and the label")} onClick={saveWork}>
        {t("Save")}
      </button>
      <input
        ref={openInput}
        type="file"
        hidden
        accept=".json,.zpl,.txt,application/json,text/plain"
        aria-label={t("Open a saved work")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openWork(file);
        }}
      />
    </span>
  );

  const languageMenu = (
    <label className="lang">
      <span>{t("Language")}</span>
      <select id="language" value={lang} onChange={(e) => onLocale?.(e.target.value as Locale)}>
        {LOCALES.map((l) => (
          <option key={l.tag} value={l.tag} lang={l.tag}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
  const startOverClick = () => {
    if (dataTable && !window.confirm(t("Clear the rows, the fixes and every choice, and start over?"))) return;
    // What is kept is emptied before the new visit reads it: IndexedDB runs the two in the order they were asked
    void keep(LAST_WORK, null);
    onStartOver?.();
  };
  /**
   * Clear (the owner, 19 December 2026): every piece of data entered goes — step 1's, step 2's answers and a bulk run's
   * rows — while the label, the printer and the language stay. The data is a new empty object, so no studio's example
   * takes its place.
   */
  const clearClick = () => {
    if (dataTable && !window.confirm(t("Clear the data and the rows?"))) return;
    setId({ key: id.key, value: "", qualifiers: {}, attributes: [] });
    setOpened((n) => n + 1);
    setAnswers({});
    setPicked(null);
    setDataTable(null);
    setEdits({});
    setSkipped(new Set());
    setGenerated({ result: null, error: null });
  };
  // In the header on a computer and a tablet as words; on a phone as round icons (the owner, 31 October 2026), their
  // names kept for screen readers, at the right of the name, so that every tab has them (the owner, 14 November 2026).
  // Start over became Example, beside Clear (the owner, 19 December 2026; mock-up A of two: B, one icon with a menu).
  const exampleTitle = t("Clears the data and every choice, and shows the example, as on a first visit");
  const clearTitle = t("Clears the data entered; the label, the printer and the language stay");
  const startOver = phone ? (
    <span className="start-overs">
      <button type="button" className="start-over round" data-tour="start-over" aria-label={t("Example")} title={exampleTitle} onClick={startOverClick}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18h6M10 21h4" />
          <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
        </svg>
      </button>
      <button type="button" className="start-over round clear" aria-label={t("Clear")} title={clearTitle} onClick={clearClick}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 21h10" />
          <path d="M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H8.5l-3-3a.7.7 0 0 1 0-.5z" />
          <path d="M9.5 10.5l5 5" />
        </svg>
      </button>
    </span>
  ) : (
    <span className="start-overs">
      <button type="button" className="start-over" data-tour="start-over" title={exampleTitle} onClick={startOverClick}>
        {t("Example")}
      </button>
      <button type="button" className="start-over clear" title={clearTitle} onClick={clearClick}>
        {t("Clear")}
      </button>
    </span>
  );

  /** The symbols step 2 will draw for what the assistant sets up, by name. */
  function symbolsOf(outcome: AssistantOutcome): string {
    if (!engine) return "";
    try {
      const identified = identify(engine, outcome.identification, outcome.stem ?? DEFAULT_STEM);
      const leaf = walk(outcome.identification.key, outcome.answers).leaf;
      const pair = outcome.choice ?? (leaf ? guidance(leaf, identified).recommended : null);
      if (!pair) return "";
      const name = tm(SYMBOLOGIES[pair.symbol].name);
      const names = pair.with ? t("{symbol}, with a {beside} beside it", { symbol: name, beside: tm(SYMBOLOGIES[pair.with].name) }) : name;
      return outcome.logistic ? t("{symbols} on a GS1 Logistic Label", { symbols: names }) : names;
    } catch {
      return "";
    }
  }
  /** What the assistant set up, in the editor: step 1's data, step 2's answers and choice, the label's domain. */
  function applyAssistant(answersGiven: AssistantAnswers, outcome: AssistantOutcome) {
    setOffer(null);
    setMode("one");
    setId(outcome.identification);
    setOpened(opened + 1);
    setAnswers(outcome.answers);
    setPicked(outcome.choice ?? null);
    setSettings({ ...settings, expert: false, designer: false, stem: outcome.stem ?? DEFAULT_STEM, logistic: outcome.logistic ?? "none" });
    setFileError(null);
    if (outcome.print === "label-printer") setPrinterOpen(true);
    setAssisted({ answers: answersGiven, outcome });
    setTemplated(null);
    setTemplateAsk(null);
    setAssistant(null);
    showPane("data");
    window.scrollTo(0, 0);
  }
  /**
   * A template chosen (backlog 6.5): applied at once when step 1's data fits it; otherwise it first names the data it
   * has no place for (Keep it, Leave it out) or says that step 1's key gives way to its example.
   */
  function chooseTemplate(templateId: string) {
    const template = templateById(templateId);
    if (!template) return;
    const fit = templateFit(template, id);
    if (mode === "one" && (fit.replaced || fit.extra.length)) setTemplateAsk({ template, fit });
    else applyTemplate(template, fit, false);
  }
  /** The template's page as a label of one's own, step 2's answers and, with one code, step 1's data as it fits. */
  function applyTemplate(template: LabelTemplate, fit: TemplateFit, leave: boolean) {
    setTemplateAsk(null);
    if (mode === "one") {
      setId(leave ? leaveOut(fit.identification, fit.extra) : fit.identification);
      setOpened(opened + 1);
      setAssisted(null);
      setTemplated(fit.examples.length ? { id: template.id, examples: fit.examples } : null);
    }
    setAnswers(template.answers);
    setPicked(template.picked);
    setSettings({ ...settings, expert: false, designer: true, logistic: "none", template: template.id, page: structuredClone(template.page) as DesignPage, selected: null });
    setFileError(null);
  }
  /** An AI as step 1's lists name it. */
  const aiLabel = (ai: string) => aiText(ai, attributeByCode(ai)?.title ?? aiEntry(ai)?.title);
  const templateQuestion = templateAsk && (() => {
    const { template, fit } = templateAsk;
    const name = tm(template.name);
    const key = KEY_TEXTS[template.identification.key];
    return (
      <div className="template-ask" role="region" aria-label={t("Before the template")}>
        {fit.replaced ? (
          <p>{t("The template {name} is for a {key}: step 1's data gives way to its example values, for you to replace.", { name, key: key ? `${key.short}, (${template.identification.key})` : `(${template.identification.key})` })}</p>
        ) : (
          <>
            <p>{t("The template {name} has no place for: {fields}.", { name, fields: fit.extra.map(aiLabel).join(", ") })}</p>
            <p className="hint">{t("Kept, it stays in step 1 and in the symbols that carry all the data, but no text on the label shows it.")}</p>
          </>
        )}
        <p className="acts">
          {fit.replaced ? (
            <button type="button" className="btn primary" onClick={() => applyTemplate(template, fit, false)}>{t("Use the template")}</button>
          ) : (
            <>
              <button type="button" className="btn primary" onClick={() => applyTemplate(template, fit, false)}>{fit.extra.length > 1 ? t("Keep them") : t("Keep it")}</button>
              <button type="button" className="btn" onClick={() => applyTemplate(template, fit, true)}>{fit.extra.length > 1 ? t("Leave them out") : t("Leave it out")}</button>
            </>
          )}
          <button type="button" className="link" onClick={() => setTemplateAsk(null)}>{t("Cancel")}</button>
        </p>
      </div>
    );
  })();
  // The example values still in step 1 (mock-up A7), the assistant's or a template's: marked in their fields, named in
  // the card above step 1
  const examples = useMemo(
    () => (assisted ? new Map(exampleValues(assisted.outcome)) : templated ? new Map(templated.examples) : undefined),
    [assisted, templated],
  );
  const left = assisted ? examplesLeft(assisted.outcome, id) : [];
  const templateLeft = templated && !assisted ? examplesStillIn(templated.examples, id) : [];
  const assistantButton = (
    <button type="button" className="start-over assistant-open" data-tour="assistant" onClick={() => setAssistant({ atSummary: false })}>
      {t("Assistant")}
    </button>
  );
  // The tour's entry (backlog 6.4, the owner, 13 November 2026): a button in the header on a computer, an entry of More
  // on a phone or a tablet
  const tourButton = (
    <button type="button" className={tabbed ? "btn tour-open" : "start-over tour-open"} data-tour="tour" title={t("Shows the steps and the main buttons, one at a time")} onClick={() => setTouring(true)}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M15.5 8.5l-2 5-5 2 2-5z" />
      </svg>
      {tabbed ? t("Take the tour") : t("Tour")}
    </button>
  );

  // On a phone or a tablet, "More" holds the language, the work's buttons, the tour and installing: in the Label
  // Studio's card and in the RFID Studio's, which has no label card
  const morePane = tabbed && (
    <div className="settings">
      {phone && languageMenu}
      {phone && workButtons}
      {tourButton}
      <InstallApp />
    </div>
  );

  function cancelGeneration() {
    worker?.terminate();
    setWorker(null);
    setProgress(null);
    setGenerated({ result: t("Stopped: nothing was downloaded."), error: null });
  }

  return (
    <div className="app" data-tab={tab} data-studio={route.studio}>
      <header className="top">
        {/* Back, Forward and All studios in an installed app, which has no browser buttons (backlog 8.1) */}
        <AppNav atStart={route.studio === "start"} />
        {/* The version under the name (backlog 6.1, mock-up A of two), linking to About, which says more */}
        <span className="brand">
          <h1>
            <a href="#/" title={t("All studios")}>GS1 Label Studio</a>
          </h1>
          {/* The release on the stable site, the commit on develop (backlog 0.4, ADR 0010) */}
          <a className="version mono" href="#about-title" title={t("Version")} data-channel={CHANNEL}>
            {versionLabel()}
          </a>
        </span>
        {phone && startOver}
        <span className="mode" role="group" aria-label={t("Mode")} data-tour="mode">
          <button type="button" aria-pressed={!bulk} onClick={() => setMode("one")}>
            {t("One code")}
          </button>
          <button type="button" aria-pressed={bulk} onClick={() => setMode("bulk")}>
            {t("In bulk")}
          </button>
        </span>
        {assistantButton}
        {!tabbed && tourButton}
        <span className="tagline">{t("Everything stays in your browser, and it works offline.")}</span>
        {/* On a phone the language is in "More" and Start over an icon beside the name, leaving the header to the name,
            the mode and the assistant */}
        {(!phone || !inEditor) && languageMenu}
        {!phone && workButtons}
        {!phone && startOver}
      </header>
      {!inEditor &&
        (route.studio === "start" ? (
          <StartPage />
        ) : route.studio === "check" ? (
          <CheckStudio
            engine={engine}
            params={route.params}
            onMakeRight={(elementString) => {
              if (!engine) return;
              setId(fieldsOf(engine.parse(elementString)));
              setOpened((n) => n + 1);
              window.location.hash = routeHash({ studio: "barcode" });
            }}
          />
        ) : (
          <ComingStudio studio={route.studio} />
        ))}
      {update && (
        <div className="update-ready" role="status">
          <span>{t("A new version of GS1 Label Studio is ready.")}</span>
          <button type="button" className="btn primary" onClick={() => window.location.reload()}>
            {t("Reload")}
          </button>
          <button type="button" className="close" aria-label={t("Later")} title={t("Later")} onClick={() => setUpdate(false)}>
            ×
          </button>
        </div>
      )}
      {offer && offer !== "reading" && (
        <div className="kept-work" role="region" aria-label={t("Your last work")}>
          <span>
            {keptTime
              ? t("Your last work, of {time}, is kept in this browser.", { time: keptTime })
              : t("Your last work is kept in this browser.")}
            {workSummary(offer.work) && <> <b>{workSummary(offer.work)}</b></>}
            {offer.work.page && <> · {t("a label of your own")}</>}
          </span>
          <span className="kept-actions">
            <button type="button" className="btn primary" onClick={() => continueKept(offer)}>
              {t("Continue it")}
            </button>
            <button type="button" className="btn" onClick={startAnew}>
              {t("Start anew")}
            </button>
          </span>
        </div>
      )}
      {workNote && (
        <div className={`work-note${workNote.error ? " error" : ""}`} role={workNote.error ? "alert" : "status"}>
          <span>{workNote.text}</span>
          <button type="button" aria-label={t("Close")} onClick={() => setWorkNote(null)}>
            ×
          </button>
        </div>
      )}
      <div className="mini-bar" data-pane="data scan export more">
        {view.svg ? (
          <a className="mini" href="#label-title" aria-label={t("Live preview: go to the label")}>
            <span dangerouslySetInnerHTML={{ __html: view.svg }} />
            <span>{t("Live preview · tap to go to the label")}</span>
          </a>
        ) : (
          <a className="mini" href="#label-title">
            <span className="error small">{view.error ?? t("Loading…")}</span>
          </a>
        )}
      </div>
      <main className="editor">
        <div className="steps" data-pane="data scan">
          <div data-pane="data" data-tour="data">
          {bulk ? (
            <BulkCard
              table={dataTable}
              source={source}
              mapping={mapping}
              fixed={fixed}
              rows={rows}
              edits={edits}
              skipped={skipped}
              error={tableError}
              onFile={(file) => {
                file.arrayBuffer()
                  .then((bytes) => parseTableFile(new Uint8Array(bytes)))
                  .then((next) => takeTable(next, file.name), (error: unknown) => setTableError(tm(errorText(error))));
              }}
              onAddress={takeWebSheet}
              {...(webSheet ? { address: webSheet.given } : {})}
              onPaste={(text) => {
                try {
                  takeTable(parseDelimited(text), t("Pasted rows"));
                } catch (error) {
                  setTableError(tm(errorText(error)));
                }
              }}
              onSequence={(sequence, as) => {
                try {
                  if (as === "rows" || !dataTable) {
                    takeTable(sequenceTable(sequence), sequence.kind === "sscc" ? t("SSCCs made here") : t("Serial numbers made here"));
                  } else {
                    // A column after the others: the fixes, the rows skipped and the columns chosen stay as they are
                    const next = withSequence(dataTable, sequence);
                    const nextMapping = [...mapping, sequence.kind === "sscc" ? "00" : "21"];
                    setDataTable(next);
                    setMapping(nextMapping);
                    setSource(`${source} + ${sequence.kind === "sscc" ? t("SSCCs") : t("serial numbers")}`);
                    rememberColumns(next.headers, nextMapping, fixed);
                    setTableError(null);
                  }
                } catch (error) {
                  setTableError(tm(errorText(error)));
                }
              }}
              onMapping={(next) => {
                setMapping(next);
                if (dataTable) rememberColumns(dataTable.headers, next, fixed);
              }}
              onFixed={(next) => {
                setFixed(next);
                if (dataTable) rememberColumns(dataTable.headers, mapping, next);
              }}
              onShow={(index) => {
                setRowIndex(index);
                setFileError(null);
                if (phone) showPane("label"); // beside the rows already on a tablet
              }}
              onEdit={(index, column, value) => dataTable && setEdits(editCell(edits, dataTable, index, column, value))}
              onUndo={(index) => {
                const next = { ...edits };
                delete next[index];
                setEdits(next);
              }}
              onSkip={(indexes, skip) => {
                const next = new Set(skipped);
                for (const index of indexes) {
                  if (skip) next.add(index);
                  else next.delete(index);
                }
                setSkipped(next);
              }}
              onDownload={(what) => {
                if (!dataTable) return;
                const stem = source.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_") || "rows";
                if (what === "report") download(`${stem}_report.csv`, reportCsv(dataTable, mapping, rows, edits, skipped), "text/csv");
                else download(`${stem}_corrected.csv`, correctedCsv(dataTable, edits), "text/csv");
              }}
            />
          ) : (
          <>
          {assisted && (
            <div className="assisted" role="region" aria-label={t("Set up by the assistant")}>
              <p>
                <b>{t("Set up by the assistant:")}</b> {answersText(assisted.answers)}.
              </p>
              {left.length ? (
                <p className="assistant-todo">
                  {t("The example values are only for trying the studio. Replace them with yours: {fields}.", { fields: examplesText(assisted.outcome, assisted.answers, left) })}
                </p>
              ) : (
                <p className="assistant-done">{t("✓ Every example value is replaced with yours.")}</p>
              )}
              <p className="acts">
                <button type="button" className="link" onClick={() => setAssistant({ atSummary: true })}>
                  {t("See the rules again")}
                </button>
                <button type="button" className="link" onClick={() => setAssistant({ atSummary: false })}>
                  {t("Start the answers again")}
                </button>
                <button type="button" className="link" onClick={() => setAssisted(null)}>
                  {t("Close")}
                </button>
              </p>
            </div>
          )}
          {templated && !assisted && (
            <div className="assisted" role="region" aria-label={t("Set up from a template")}>
              <p>
                <b>{t("Set up from the template {name}.", { name: tm(templateById(templated.id)?.name ?? "") })}</b>
              </p>
              {templateLeft.length ? (
                <p className="assistant-todo">
                  {t("The example values are only for trying the studio. Replace them with yours: {fields}.", { fields: templateLeft.map(aiLabel).join(", ") })}
                </p>
              ) : (
                <p className="assistant-done">{t("✓ Every example value is replaced with yours.")}</p>
              )}
              <p className="acts">
                <button type="button" className="link" onClick={() => setTemplated(null)}>
                  {t("Close")}
                </button>
              </p>
            </div>
          )}
          <IdentifyCard
            key={opened}
            id={id}
            epcOnly={rfid}
            {...(examples ? { examples } : {})}
            onChange={(next) => {
              setId(next);
              setFileError(null);
            }}
            onPaste={(text) => {
              if (!engine) throw new Error(t("The GS1 Barcode Syntax Engine is still loading."));
              const take = (input: string) => {
                // The URI's own parameters, which the engine leaves out (backlog 1.17)
                const parameters = uriParameters(input);
                const fields = { ...fieldsOf(engine.parse(input)), ...(parameters.length ? { parameters } : {}) };
                setId(fields);
                return fields;
              };
              // An EPC's hexadecimal, as an RFID reader gives it (backlog 6.7): its GS1 Digital Link URI fills the data.
              // Read as data first, so that digits that are an element string stay one.
              const hex = text.replace(/\s+/g, "");
              // a classic EPC's tag URI or pure identity URI: no element string looks like one
              if (/^urn:epc:(tag|id):/.test(text.trim())) {
                return epcSchemes().then((schemes) => {
                  const classic = decodeEpc(schemes, text);
                  if (!classic) throw new Error(new EpcError("epc.uriNotDecodable").message);
                  return take(classic.digitalLink);
                });
              }
              if (!/^[0-9A-Fa-f]{24,}$/.test(hex)) return take(text);
              try {
                return take(text);
              } catch (error) {
                const plus = (() => {
                  try {
                    return decodeEpcPlus(hex);
                  } catch {
                    throw new Error(new EpcError("epc.notDecodable").message);
                  }
                })();
                if (plus) return take(plus.digitalLink);
                return epcSchemes().then((schemes) => {
                  const classic = decodeEpc(schemes, hex);
                  if (!classic) throw new Error(new EpcError("epc.notDecodable").message);
                  return take(classic.digitalLink);
                });
              }
            }}
            status={{ error: checked.error, markup: checked.markup, count: checked.identified?.elements.length }}
            {...(checked.identified?.dataStr ? { checkHref: checkAddress(checked.identified.dataStr) } : {})}
          />
          </>
          )}
          </div>
          <div data-pane="scan" data-tour="scan">
          {rfid ? (
            <RfidEncodingCard epc={epc} choices={epcChoices} onChoices={setEpcChoices} gcp={gcp} onGcp={setGcp} />
          ) : (
          <ScanCard
            identifierKey={active.key}
            walked={walked}
            guide={guide}
            dataError={checked.error}
            answers={answers}
            onAnswer={(question, answer) => {
              setAnswers({ ...answers, [question]: answer });
              setPicked(null);
            }}
            choice={choice}
            onPick={setPicked}
            expert={settings.expert}
            pictures={pictures}
            {...(guided && onOwnPage ? { onPage: { symbols: pageSymbols(onOwnPage, guide), select: selectOnPage } } : {})}
            onClear={() => {
              setAnswers({});
              setPicked(null);
            }}
            onExpert={(expert) =>
              // Choosing it yourself starts from the guided choice.
              setSettings(expert ? { ...settings, expert, symbology, linear: linearChoice, environment: environment ?? settings.environment } : { ...settings, expert })
            }
          />
          )}
          </div>
        </div>
        {rfid ? (
          <RfidTagCard epc={epc} choices={epcChoices} onChoices={setEpcChoices} {...(checked.identified?.digitalLinkUri ? { uri: checked.identified.digitalLinkUri } : {})} download={download} more={morePane}>
            {bulk && (
              <RfidMany
                tags={rfidTags}
                stem={source.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_") || "rows"}
                dpi={settings.dpi}
                from={rfidFrom}
                download={download}
                onLabels={generateTagged}
                progress={progress}
                generated={generated}
                onCancel={cancelGeneration}
              />
            )}
            {rfidBank && (
              <RfidPrinter
                bank={rfidBank}
                lines={[rfidBank.fromEpc, epc.result.epc?.pureIdentity ?? epc.result.link ?? checked.identified?.digitalLinkUri ?? ""].filter(Boolean)}
                stem={name}
                dpi={settings.dpi}
                labelZpl={labelZpl}
                download={download}
                from={rfidFrom}
                onFrom={setRfidFrom}
              />
            )}
          </RfidTagCard>
        ) : (
        <LabelCard
          studio={route.studio === "label" ? "label" : route.studio === "barcode" ? "barcode" : "rfid"}
          settings={effective}
          onChange={(next) => {
            setSettings(next);
            setFileError(null);
          }}
          view={view}
          byDefault={!walked.leaf && !settings.expert && !settings.designer && !logisticOn
            ? t(GUIDE_TEXTS.byDefault, { symbol: tm(SYMBOLOGIES[symbology].name) })
            : undefined}
          onDownload={(kind) => void downloadFile(kind)}
          onPrinter={openPrinter}
          share={!bulk && <ShareButton disabled={!view.svg} personal={checked.identified?.elements.some((e) => PERSONAL_AIS.has(e.ai))} prepare={shareLabel} />}
          onOpenWork={() => openInput.current?.click()}
          onTemplate={chooseTemplate}
          templateQuestion={templateQuestion}
          rows={bulk && rows.length
            ? {
                index: Math.min(rowIndex, rows.length - 1), count: rows.length, row: current?.row ?? 2,
                status: current ? rowStatus(current, Math.min(rowIndex, rows.length - 1), edits, skipped) : "error",
                onMove: (index) => {
                  setRowIndex(index);
                  setFileError(null);
                },
              }
            : undefined}
          fileError={fileError}
          generate={bulk && rows.length
            ? (
                <GeneratePanel
                  ready={blocked || !font ? 0 : readyRows.length}
                  left={batchRows.length - readyRows.length}
                  example={(pattern) => readyRows[0] ? patternName(pattern, readyRows[0].row, symbology, readyRows[0].identified!, readyRows[0].cells) : null}
                  columns={edited?.headers ?? []}
                  fields={readyRows[0] && edited ? patternFields(readyRows[0], symbology, fieldColumns(edited.headers, mapping).map((c) => c.name)) : []}
                  dpi={settings.dpi}
                  {...(view.widthMm && view.heightMm ? { labelMm: [view.widthMm, view.heightMm] as const } : {})}
                  progress={progress}
                  result={generated.result}
                  error={blocked ?? generated.error}
                  onGenerate={(choice) => void generateFresh(choice)}
                  onCancel={cancelGeneration}
                  languageName={language.name}
                />
              )
            : undefined}
          printer={
          <PrinterSection
            profiles={profiles}
            profile={profile}
            onProfiles={setProfiles}
            onProfile={(next) => {
              setProfile(next);
              setZplDots(null);
              setSettings({ ...settings, dpi: next.dpi });
            }}
            module={module}
            dots={zplDots}
            onDots={setZplDots}
            range={xRange}
            widthProblem={zplWidthProblem}
            onTestPrint={testPrint}
            open={printerOpen}
            onOpen={setPrinterOpen}
            onDownload={downloadZpl}
            canDownload={Boolean(view.svg)}
            printFile={directPrintFile}
            {...(bulk ? {} : { series: { key: id.key, value: id.value.trim(), file: directPrintSeries } })}
            onSent={(sent) => logged(sent)}
            onFinished={(entry) => logged(entry)}
          />
          }
        >
          {morePane}
          <CompareSection svg={view.svg} work={currentWork()} name={name} onOpen={() => openInput.current?.click()} />
          <EpcSection id={active} stem={settings.stem} gcp={gcp} onGcp={setGcp} choices={epcChoices} onChoices={setEpcChoices} elements={checked.identified?.elements.map((e) => [e.ai, e.value] as [string, string]) ?? []} {...(checked.identified?.digitalLinkUri ? { uri: checked.identified.digitalLinkUri } : {})} download={download} />
          <SignSection {...(checked.identified ? { identified: checked.identified } : {})} name={name} download={download} />
        </LabelCard>
        )}
      </main>
      <About />
      {assistant && (
        <Assistant
          initial={assistant.atSummary && assisted ? assisted.answers : {}}
          atSummary={assistant.atSummary}
          symbolsOf={symbolsOf}
          onApply={applyAssistant}
          onClose={() => setAssistant(null)}
        />
      )}
      {touring && <Tour stops={tabbed ? TABBED_TOUR : COMPUTER_TOUR} onPane={(pane) => showPane(pane)} onClose={() => {
            setTouring(false);
            if (tabbed) showPane("more"); // where it was opened from
          }} />}
      <TabBar
        rfid={rfid}
        tab={tab}
        onTab={(next) => showPane(next)}
        alerts={{ data: Boolean(bulk ? tableError : checked.error), label: Boolean(view.error && !checked.error) }}
      />
    </div>
  );
}
