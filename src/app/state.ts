/**
 * Framework-agnostic application store. The visual layer (flat or 3D) reads
 * AppState and calls the actions. It never calls verify() itself.
 *
 * Four chambers. Each chamber runs one or more checks ("slots") in the worker.
 * Every action that changes an input clears the affected verdicts at once and
 * submits fresh requests. The VerifyClient drops any late reply (sequence +
 * digest), so a verdict on screen always belongs to the current inputs.
 *
 * Display data (curves, grids, profiles) comes from view(). It is parsed from
 * the same pinned bytes, only after they match their pin.
 */
import { COSMO_CATALOGS, PULSAR_STAGES } from "../adapters/event-records.ts";
import type { CosmoCatalog, PulsarStage } from "../adapters/event-records.ts";
import { RECIPES } from "../adapters/recipes.ts";
import type { RecipeName } from "../adapters/recipes.ts";
import { preparePayload, prepareTable } from "./table-file.ts";
import type { FileOptions, PreparedTable, TableInfo } from "./table-file.ts";
import { compareClaims, loadEvidenceDocument } from "../evidence/document.ts";
import type { ReimportComparison } from "../evidence/document.ts";
import { findByName, SITE_MANIFEST, verifyPinnedBytes } from "../evidence/manifest.ts";
import type { Manifest } from "../evidence/manifest.ts";
import { metadataLine, VERDICT_LABELS } from "../evidence/result.ts";
import type { VerdictState } from "../worker/client.ts";
import type { TamperRequest, VerifySource } from "../worker/protocol.ts";
import { HONESTY } from "./honesty.ts";
import type { ChamberHonesty } from "./honesty.ts";
import { cosmoView, pulsarTablesView, pulsarView, qcdView, tablePairView, userTablesView } from "./views.ts";
import type { CosmoView, PulsarView, QcdView, TablesView } from "./views.ts";

export { COSMO_CATALOGS, PULSAR_STAGES };
export type { CosmoCatalog, PulsarStage };

export type ChamberId = "pulsar" | "cosmology" | "qcd" | "tables";
export type SlotName = "primary" | "detail" | "fixture";
export type TablesExample = "galton" | "pulsar";

export const SLOTS: readonly SlotName[] = ["primary", "detail", "fixture"];

export const CHAMBERS: readonly { readonly id: ChamberId; readonly label: string }[] = [
  { id: "pulsar", label: "1 · Pulsar mass tables" },
  { id: "cosmology", label: "2 · Dark-energy bound" },
  { id: "qcd", label: "3 · Dense-matter bracket" },
  { id: "tables", label: "4 · Check your own tables" },
];

/** What each slot means, per chamber. The visual layer uses these as slot titles. */
export const SLOT_ROLES: Readonly<Record<ChamberId, Partial<Record<SlotName, string>>>> = {
  pulsar: { primary: "Selected stage: released pdf_M1 against the two-mass marginal", detail: "One cut for every common timing-model mixture", fixture: "Stored Hall-cut arithmetic (tamper target)" },
  cosmology: { primary: "Nuisance-stage bound for the selected catalogue" },
  qcd: { primary: "Stored bounds of both brackets" },
  tables: { primary: "Your two tables (or the built-in example)" },
};

export const COSMO_RECIPES: Readonly<Record<CosmoCatalog, RecipeName>> = {
  BAO: "event-cosmo-bao",
  Pantheon: "event-cosmo-pantheon",
  Dovekie: "event-cosmo-dovekie",
  Union: "event-cosmo-union",
};

export const TABLE_EXAMPLES: Readonly<Record<TablesExample, { readonly recipe: RecipeName; readonly label: string }>> = {
  galton: { recipe: "event-galton-heights", label: "Galton 1886: child heights against mid-parent heights" },
  pulsar: { recipe: "event-pulsar-official", label: "PSR J0740+6620: released pdf_M1 against the two-mass marginal" },
};

export type UserTables = TableInfo & (
  | { readonly status: "example"; readonly document?: Uint8Array; readonly threshold?: string }
  | { readonly status: "choose"; readonly name: string }
  | { readonly status: "reading"; readonly name: string }
  | { readonly status: "loaded"; readonly name: string; readonly document: Uint8Array }
  | { readonly status: "error"; readonly name: string; readonly message: string });

export interface ImportedProof {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly comparison: ReimportComparison | undefined;
}

export interface AppState {
  readonly chamber: ChamberId;
  /** Chamber 1: which version of the two-mass marginal to compare. */
  readonly pulsarStage: PulsarStage;
  /** Chamber 2: which data combination. */
  readonly cosmoCatalog: CosmoCatalog;
  /** Chamber 4: the built-in example shown until the user loads a file. */
  readonly tablesExample: TablesExample;
  /** Chambers 1 and 4: "Let each value move inside its cell" (a display switch, no new check). */
  readonly cellMovement: boolean;
  /** "Change this proof digit" is active. */
  readonly tampered: boolean;
  readonly userTables: UserTables;
  readonly imported: ImportedProof | undefined;
  /** Pinned files loaded so far, keyed by manifest name. */
  readonly files: Readonly<Record<string, Uint8Array>>;
  readonly verdicts: Readonly<Partial<Record<SlotName, VerdictState>>>;
}

/** What the store needs from a verification client (VerifyClient satisfies this). */
export interface SlotClient {
  submit(source: VerifySource, settings?: { assumptions?: Readonly<Record<string, string>> }, tamper?: TamperRequest): number;
  clear(): void;
  subscribe(listener: (state: VerdictState) => void): () => void;
  dispose(): void;
}

export interface SlotRequest {
  readonly source: VerifySource;
  readonly tamper: TamperRequest | undefined;
}

export const INITIAL_STATE: AppState = Object.freeze({
  chamber: "pulsar",
  pulsarStage: "official",
  cosmoCatalog: "BAO",
  tablesExample: "galton",
  cellMovement: false,
  tampered: false,
  userTables: Object.freeze({ status: "example" }),
  imported: undefined,
  files: Object.freeze({}),
  verdicts: Object.freeze({}),
});

/** Which recipe each slot runs for a state. Pure. */
export function slotRecipes(s: AppState): Partial<Record<SlotName, RecipeName>> {
  switch (s.chamber) {
    case "pulsar":
      return { primary: `event-pulsar-${s.pulsarStage}`, detail: "event-pulsar-common-cut", fixture: "event-pulsar-cut-arithmetic" };
    case "cosmology":
      return { primary: COSMO_RECIPES[s.cosmoCatalog] };
    case "qcd":
      return { primary: "event-qcd-brackets" };
    case "tables":
      return s.userTables.status === "example" && !s.userTables.document ? { primary: TABLE_EXAMPLES[s.tablesExample].recipe } : {};
  }
}

/** The slot that "Change this proof digit" edits, or undefined when the chamber has no tamper. */
export function tamperSlot(s: AppState): SlotName | undefined {
  switch (s.chamber) {
    case "pulsar":
      return "fixture"; // the isolated stored Hall-cut arithmetic
    case "cosmology":
    case "qcd":
      return "primary";
    case "tables":
      return undefined;
  }
}

/** The built-in 1-unit edit for the current chamber, if it has one. */
export function tamperTarget(s: AppState): { readonly slot: SlotName; readonly recipe: RecipeName; readonly path: readonly (string | number)[]; readonly delta: string } | undefined {
  const slot = tamperSlot(s);
  if (slot === undefined) return undefined;
  const recipe = slotRecipes(s)[slot];
  const tamper = recipe === undefined ? undefined : (RECIPES[recipe] as { tamper?: TamperRequest }).tamper;
  return tamper === undefined ? undefined : { slot, recipe: recipe!, path: tamper.path, delta: tamper.delta };
}

export function tamperAvailable(s: AppState): boolean {
  return tamperTarget(s) !== undefined;
}

/** Build every slot request for a state, or undefined for a slot whose files are not loaded yet. Pure. */
export function slotRequests(s: AppState): Partial<Record<SlotName, SlotRequest | undefined>> {
  const out: Partial<Record<SlotName, SlotRequest | undefined>> = {};
  const recipes = slotRecipes(s);
  const target = s.tampered ? tamperTarget(s) : undefined;
  for (const slot of Object.keys(recipes) as SlotName[]) {
    const recipe = recipes[slot]!;
    const files: Record<string, Uint8Array> = {};
    let complete = true;
    for (const name of RECIPES[recipe].files) {
      const bytes = s.files[name];
      if (bytes === undefined) complete = false;
      else files[name] = bytes;
    }
    const tamper = target !== undefined && target.slot === slot ? { path: target.path, delta: target.delta } : undefined;
    out[slot] = complete ? { source: { type: "recipe", recipe, files }, tamper } : undefined;
  }
  if (s.chamber === "tables" && (s.userTables.status === "loaded" || s.userTables.status === "example") && s.userTables.document) {
    out.primary = { source: { type: "document", bytes: s.userTables.document }, tamper: undefined };
  }
  return out;
}

export type ChamberView = PulsarView | CosmoView | QcdView | TablesView;

const VIEW_FILES: Readonly<Record<Exclude<ChamberId, "tables">, { readonly file: string; readonly parse: (bytes: Uint8Array) => ChamberView }>> = {
  pulsar: { file: "event-pulsar-forensics", parse: pulsarView },
  cosmology: { file: "event-cosmo-quintessence", parse: cosmoView },
  qcd: { file: "event-qcd-phase-boundary", parse: qcdView },
};

export type Exploration = Pick<AppState, "chamber" | "pulsarStage" | "cosmoCatalog" | "tablesExample" | "cellMovement" | "tampered" | "userTables">;

export interface AppStore {
  setExploration(settings: Exploration): void;
  getState(): AppState;
  subscribe(listener: (state: AppState) => void): () => void;

  selectChamber(chamber: ChamberId): void;
  setPulsarStage(stage: PulsarStage): void;
  setCosmoCatalog(catalog: CosmoCatalog): void;
  setTablesExample(example: TablesExample): void;
  setCellMovement(on: boolean): void;
  /** "Change this proof digit". Ignored when the chamber has no tamper. */
  setTampered(on: boolean): void;
  loadFiles(files: Readonly<Record<string, Uint8Array>>): void;
  readUserFile(options: FileOptions): void;
  queryThreshold(threshold: string): void;
  loadUserTables(name: string, bytes: Uint8Array, format: "csv" | "json", thresholds?: readonly string[]): void;
  useExampleTables(example?: TablesExample): void;
  /** Offline re-verify: check a downloaded proof file. The recomputed verdict replaces the file's claim. */
  importProof(name: string, bytes: Uint8Array): void;

  /** The current proof document for "Download proof", if the check in this slot has finished. */
  exportProof(slot?: SlotName): string | undefined;
  /** One-line provenance text for a slot: "Checked in your browser · arithmetic · origin · scope · calibration". */
  metadata(slot?: SlotName): string | undefined;
  verdictLabel(slot?: SlotName): string | undefined;
  /** Display data for a chamber (default: the current one), or undefined until its file is loaded and matches its pin. */
  view(chamber?: ChamberId): ChamberView | undefined;
  /** Scope badge and required lines for a chamber (default: the current one). */
  honesty(chamber?: ChamberId): ChamberHonesty;
  dispose(): void;
}

export function createAppStore(options: { readonly clientFactory: () => SlotClient; readonly manifest?: Manifest; readonly initial?: Partial<AppState> }): AppStore {
  const manifest = options.manifest ?? SITE_MANIFEST;
  let state: AppState = { ...INITIAL_STATE, ...options.initial };
  const listeners = new Set<(s: AppState) => void>();
  const clients = new Map<SlotName, SlotClient>();
  const tableViews = new WeakMap<Uint8Array, TablesView>();
  const views = new WeakMap<Uint8Array, Map<(bytes: Uint8Array) => ChamberView, ChamberView | null>>();
  let importClient: SlotClient | undefined;
  let pendingImport: { sequence: number | undefined; name: string; bytes: Uint8Array; claimed: ReturnType<typeof loadEvidenceDocument>["claimed"] } | undefined;

  let batching = false;
  const emit = (): void => {
    if (batching) return;
    for (const l of listeners) l(state);
  };

  /** One client for offline re-verify. Replies arrive asynchronously, after submit() returns. */
  const ensureImportClient = (): SlotClient => {
    if (importClient !== undefined) return importClient;
    importClient = options.clientFactory();
    importClient.subscribe((v) => {
      if (v.status === "checking" && state.imported !== undefined) {
        state = { ...state, verdicts: { primary: v } };
        emit();
        return;
      }
      const p = pendingImport;
      if (p === undefined || (p.sequence !== undefined && v.sequence !== p.sequence) || (v.status !== "done" && v.status !== "failed")) return;
      pendingImport = undefined;
      const comparison = v.status === "done" ? compareClaims(p.claimed, v.result) : undefined;
      state = { ...state, imported: { name: p.name, bytes: p.bytes, comparison }, verdicts: { primary: v } };
      emit();
    });
    return importClient;
  };

  const clientFor = (slot: SlotName): SlotClient => {
    let c = clients.get(slot);
    if (c === undefined) {
      c = options.clientFactory();
      c.subscribe((v) => {
        state = { ...state, verdicts: { ...state.verdicts, [slot]: v } };
        emit();
      });
      clients.set(slot, c);
    }
    return c;
  };

  /** Clear every verdict at once, then submit the requests for the new state. */
  const refresh = (next: AppState): void => {
    pendingImport = undefined;
    batching = true;
    try {
      for (const c of clients.values()) c.clear();
      state = { ...next, imported: undefined, verdicts: {}, tampered: next.tampered && tamperAvailable(next) };
      const requests = slotRequests(state);
      for (const slot of Object.keys(requests) as SlotName[]) {
        const r = requests[slot];
        if (r !== undefined) clientFor(slot).submit(r.source, {}, r.tamper);
      }
    } finally {
      batching = false;
      emit();
    }
  };

  /** Parse a pinned file for display, once per byte array, and only if it matches its pin. */
  const pinnedView = (name: string, parse: (bytes: Uint8Array) => ChamberView): ChamberView | undefined => {
    const bytes = state.files[name];
    const entry = findByName(manifest, name);
    if (bytes === undefined || entry === undefined) return undefined;
    let cache = views.get(bytes);
    if (cache === undefined) views.set(bytes, (cache = new Map()));
    if (!cache.has(parse)) {
      let view: ChamberView | null = null;
      try {
        verifyPinnedBytes(bytes, entry);
        view = parse(bytes);
      } catch {
        view = null; // the worker reports why; nothing unpinned is drawn
      }
      cache.set(parse, view);
    }
    return cache.get(parse) ?? undefined;
  };

  const verdictOf = (slot: SlotName): VerdictState | undefined => state.verdicts[slot];

  let reader: Worker | undefined;
  const accept = (table: PreparedTable) => {
    let userTables: UserTables;
    if (table.status === "loaded") {
      const { view, ...loaded } = table;
      tableViews.set(table.document, view);
      userTables = loaded;
    } else userTables = table;
    if (state.chamber === "tables" && !state.imported) refresh({ ...state, userTables });
    else { state = { ...state, userTables }; emit(); }
  };

  const store: AppStore = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    setExploration({ chamber, pulsarStage, cosmoCatalog, tablesExample, cellMovement, tampered, userTables }) {
      refresh({ ...state, chamber, pulsarStage, cosmoCatalog, tablesExample, cellMovement, tampered, userTables });
    },
    selectChamber: (chamber) => refresh({ ...state, chamber, tampered: false, imported: undefined }),
    setPulsarStage: (pulsarStage) => refresh({ ...state, chamber: "pulsar", pulsarStage, tampered: false }),
    setCosmoCatalog: (cosmoCatalog) => refresh({ ...state, chamber: "cosmology", cosmoCatalog, tampered: false }),
    setTablesExample: (tablesExample) => refresh({ ...state, chamber: "tables", tablesExample, userTables: { status: "example" } }),
    setCellMovement(on) {
      // A display switch: both threshold intervals come from the same verified result.
      state = { ...state, cellMovement: on };
      emit();
    },
    setTampered(on) {
      if (on && !tamperAvailable(state)) return;
      refresh({ ...state, tampered: on });
    },
    loadFiles: (files) => refresh({ ...state, files: { ...state.files, ...files } }),
    loadUserTables(name, bytes, format, thresholds) {
      state = { ...state, chamber: "tables", imported: undefined };
      accept(prepareTable(name, bytes, format, thresholds));
    },
    queryThreshold(threshold) {
      const local = state.userTables;
      if (local.status !== "example" && local.status !== "loaded") return;
      const source = local.document ? new TextDecoder().decode(local.document) : store.exportProof();
      if (!source || state.chamber !== "tables" || state.imported) return;
      // All three columns in the generated transport payload are exact strings.
      const { payload } = JSON.parse(source);
      const name = local.status === "example" ? TABLE_EXAMPLES[state.tablesExample].label : local.name;
      const updated = preparePayload(name, { ...payload, thresholds: threshold ? [threshold] : [], scope: "weights as given" });
      if (local.status === "example") {
        refresh({ ...state, userTables: { status:"example", document:updated.document, threshold } });
      } else accept({ ...local, ...updated });
    },
    readUserFile(options) {
      const { file } = options;
      reader?.terminate();
      const reading = { status: "reading", name: file.name } as const;
      refresh({ ...state, chamber: "tables", userTables: reading });
      const finish = (result: PreparedTable) => {
        worker?.terminate();
        if (reader === worker) reader = undefined;
        if (state.userTables === reading) accept(result);
      };
      const error = () => finish({ status: "error", name: file.name, message: "Cannot open the table reader." });
      let worker: Worker | undefined;
      try {
        reader = worker = new Worker(new URL("../worker/table.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }: MessageEvent<PreparedTable>) => finish(data);
        worker.onerror = error;
        worker.postMessage(options);
      } catch { error(); }
    },
    useExampleTables: (example) => refresh({ ...state, chamber: "tables", tablesExample: example ?? state.tablesExample, userTables: { status: "example" } }),
    importProof(name, bytes) {
      let claimed: ReturnType<typeof loadEvidenceDocument>["claimed"];
      try {
        claimed = loadEvidenceDocument(bytes, manifest).claimed;
      } catch {
        claimed = undefined; // the worker reports why the file cannot be read
      }
      batching = true;
      try {
        for (const c of clients.values()) c.clear();
        state = { ...state, tampered: false, imported: { name, bytes, comparison: undefined }, verdicts: {} };
        const pending = { sequence: undefined as number | undefined, name, bytes, claimed };
        pendingImport = pending;
        pending.sequence = ensureImportClient().submit({ type: "document", bytes }, {});
      } finally {
        batching = false;
        emit();
      }
    },
    exportProof(slot = "primary") {
      const v = verdictOf(slot);
      return v?.status === "done" ? v.document : undefined;
    },
    metadata(slot = "primary") {
      const v = verdictOf(slot);
      return v?.status === "done" ? metadataLine(v.result.provenance) : undefined;
    },
    verdictLabel(slot = "primary") {
      const v = verdictOf(slot);
      if (v === undefined || v.status === "idle") return undefined;
      if (v.status === "checking") return "Checking…";
      if (v.status === "failed") return VERDICT_LABELS["check-failed"];
      return VERDICT_LABELS[v.result.verdict];
    },
    view(chamber = state.chamber) {
      if (chamber !== "tables") return pinnedView(VIEW_FILES[chamber].file, VIEW_FILES[chamber].parse);
      const u = state.userTables;
      if (u.status === "loaded") {
        if (!tableViews.has(u.document)) tableViews.set(u.document, userTablesView(u.document, u.name));
        return tableViews.get(u.document);
      }
      if (u.status !== "example") return undefined;
      return state.tablesExample === "galton" ? pinnedView("event-non-astro-example", tablePairView) : pinnedView(VIEW_FILES.pulsar.file, pulsarTablesView);
    },
    honesty: (chamber = state.chamber) => HONESTY[chamber],
    dispose() {
      reader?.terminate();
      for (const c of clients.values()) c.dispose();
      importClient?.dispose();
      clients.clear();
      listeners.clear();
    },
  };
  return store;
}
