/**
 * Framework-agnostic application store. The visual layer (2D or 3D) reads
 * AppState and calls the actions; it never calls verify() itself.
 *
 * Each case runs one or more checks ("slots"). Every action that changes an
 * input clears the affected verdicts at once and submits fresh requests; the
 * VerifyClient drops any late reply (sequence + digest).
 */
import { RECIPES } from "../adapters/recipes.ts";
import type { RecipeName } from "../adapters/recipes.ts";
import { userTablesPayload } from "../adapters/user-tables.ts";
import { canonicalJson, utf8 } from "../exact/digest.ts";
import { ExactError } from "../exact/errors.ts";
import { compareClaims, loadEvidenceDocument } from "../evidence/document.ts";
import type { ReimportComparison } from "../evidence/document.ts";
import { DECLARED_MANIFEST } from "../evidence/manifest.ts";
import type { Manifest } from "../evidence/manifest.ts";
import { metadataLine, VERDICT_LABELS } from "../evidence/result.ts";
import { EVIDENCE_SCHEMA } from "../evidence/schema.ts";
import type { VerdictState } from "../worker/client.ts";
import type { TamperRequest, VerifySource } from "../worker/protocol.ts";

export type CaseId = "pulsar" | "tables" | "lens" | "cosmology";
export type LensGrid = 26 | 28 | 30;
export type SurveyChoice = "point" | "uniform" | "adjustable" | "mean";
export type SlotName = "primary" | "detail" | "fixture";

export const CASES: readonly { readonly id: CaseId; readonly label: string }[] = [
  { id: "pulsar", label: "1 · Pulsar tables" },
  { id: "tables", label: "2 · Check your own tables" },
  { id: "lens", label: "3 · JWST lens" },
  { id: "cosmology", label: "4 · Our cosmology bound" },
];

export type UserTables =
  | { readonly status: "example" }
  | { readonly status: "loaded"; readonly name: string; readonly document: Uint8Array }
  | { readonly status: "error"; readonly name: string; readonly message: string };

export interface ImportedProof {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly comparison: ReimportComparison | undefined;
}

export interface AppState {
  readonly caseId: CaseId;
  /** Case 1: "Let each value move inside its cell" (display switch for the threshold bars). */
  readonly cellMovement: boolean;
  readonly lensGrid: LensGrid;
  /** Case 2: "Cover 3 edge cells". Permitted only at N = 28. */
  readonly coverCells: boolean;
  readonly survey: SurveyChoice;
  /** Drawer assumptions: d (pulsar re-weighting), t (lens mixture). */
  readonly assumptions: Readonly<Record<string, string>>;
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
  readonly assumptions: Readonly<Record<string, string>>;
  readonly tamper: TamperRequest | undefined;
}

export const INITIAL_STATE: AppState = Object.freeze({
  caseId: "pulsar",
  cellMovement: false,
  lensGrid: 26,
  coverCells: false,
  survey: "point",
  assumptions: Object.freeze({}),
  tampered: false,
  userTables: Object.freeze({ status: "example" }),
  imported: undefined,
  files: Object.freeze({}),
  verdicts: Object.freeze({}),
});

/** Which recipe each slot runs for a state. Pure. */
export function slotRecipes(s: AppState): Partial<Record<SlotName, RecipeName>> {
  switch (s.caseId) {
    case "pulsar":
      return { primary: "pulsar-cut", detail: "pulsar-mixture", fixture: "pulsar-cut-arithmetic" };
    case "tables":
      return s.userTables.status === "example" ? { primary: "pulsar-tables-example" } : {};
    case "lens":
      if (s.lensGrid === 26) return { primary: "lens-exclusion-26" };
      if (s.lensGrid === 30) return { primary: "lens-fit-30", detail: "lens-mixture" };
      return { primary: s.coverCells ? "lens-localization-28" : "lens-fit-28", detail: "lens-mixture" };
    case "cosmology":
      return {
        primary: s.survey === "mean" ? "survey-mean" : s.survey === "point" ? "survey-point" : s.survey === "uniform" ? "survey-uniform" : "survey-adjustable",
        detail: "survey-range",
      };
  }
}

/** The slot that "Change this proof digit" edits. Case 1 edits the isolated arithmetic fixture. */
export function tamperSlot(s: AppState): SlotName {
  return s.caseId === "pulsar" ? "fixture" : "primary";
}

/** Build every slot request for a state, or undefined for a slot whose files are not loaded yet. Pure. */
export function slotRequests(s: AppState): Partial<Record<SlotName, SlotRequest | undefined>> {
  const out: Partial<Record<SlotName, SlotRequest | undefined>> = {};
  const recipes = slotRecipes(s);
  for (const slot of Object.keys(recipes) as SlotName[]) {
    const recipe = recipes[slot]!;
    const needed = RECIPES[recipe].files;
    const files: Record<string, Uint8Array> = {};
    let complete = true;
    for (const name of needed) {
      const bytes = s.files[name];
      if (bytes === undefined) complete = false;
      else files[name] = bytes;
    }
    const tamper = s.tampered && slot === tamperSlot(s) ? (RECIPES[recipe] as { tamper?: TamperRequest }).tamper : undefined;
    out[slot] = complete ? { source: { type: "recipe", recipe, files }, assumptions: s.assumptions, tamper } : undefined;
  }
  if (s.caseId === "tables" && s.userTables.status === "loaded") {
    out.primary = { source: { type: "document", bytes: s.userTables.document }, assumptions: {}, tamper: undefined };
  }
  return out;
}

export interface AppStore {
  getState(): AppState;
  subscribe(listener: (state: AppState) => void): () => void;
  selectCase(caseId: CaseId): void;
  setCellMovement(on: boolean): void;
  setLensGrid(grid: LensGrid): void;
  setCoverCells(on: boolean): void;
  setSurvey(choice: SurveyChoice): void;
  setAssumption(key: "d" | "t", value: string | undefined): void;
  setTampered(on: boolean): void;
  loadFiles(files: Readonly<Record<string, Uint8Array>>): void;
  loadUserTables(name: string, bytes: Uint8Array, format: "csv" | "json", thresholds?: readonly string[]): void;
  useExampleTables(): void;
  /** Offline re-verify: check a downloaded proof file. The recomputed verdict replaces the file's claim. */
  importProof(name: string, bytes: Uint8Array): void;
  /** The current proof document for "Download proof", if a check has finished. */
  exportProof(slot?: SlotName): string | undefined;
  /** One-line provenance text for a slot, in the fixed 4-field order. */
  metadata(slot?: SlotName): string | undefined;
  verdictLabel(slot?: SlotName): string | undefined;
  dispose(): void;
}

export function createAppStore(options: { readonly clientFactory: () => SlotClient; readonly manifest?: Manifest; readonly initial?: Partial<AppState> }): AppStore {
  const manifest = options.manifest ?? DECLARED_MANIFEST;
  let state: AppState = { ...INITIAL_STATE, ...options.initial };
  const listeners = new Set<(s: AppState) => void>();
  const clients = new Map<SlotName, SlotClient>();
  let importClient: SlotClient | undefined;
  let pendingImport: { sequence: number; name: string; bytes: Uint8Array; claimed: ReturnType<typeof loadEvidenceDocument>["claimed"] } | undefined;

  /** One client for offline re-verify. Replies arrive asynchronously, after submit() returns. */
  const ensureImportClient = (): SlotClient => {
    if (importClient !== undefined) return importClient;
    importClient = options.clientFactory();
    importClient.subscribe((v) => {
      const p = pendingImport;
      if (p === undefined || v.sequence !== p.sequence || (v.status !== "done" && v.status !== "failed")) return;
      pendingImport = undefined;
      const comparison = v.status === "done" ? compareClaims(p.claimed, v.result) : undefined;
      state = { ...state, imported: { name: p.name, bytes: p.bytes, comparison }, verdicts: { ...state.verdicts, primary: v } };
      emit();
    });
    return importClient;
  };

  const emit = (): void => {
    for (const l of listeners) l(state);
  };

  const setVerdict = (slot: SlotName, v: VerdictState): void => {
    state = { ...state, verdicts: { ...state.verdicts, [slot]: v } };
    emit();
  };

  const clientFor = (slot: SlotName): SlotClient => {
    let c = clients.get(slot);
    if (c === undefined) {
      c = options.clientFactory();
      c.subscribe((v) => setVerdict(slot, v));
      clients.set(slot, c);
    }
    return c;
  };

  /** Clear every verdict at once, then submit the requests for the new state. */
  const refresh = (next: AppState): void => {
    state = { ...next, verdicts: {} };
    for (const c of clients.values()) c.clear();
    emit();
    const requests = slotRequests(state);
    for (const slot of Object.keys(requests) as SlotName[]) {
      const r = requests[slot];
      if (r === undefined) continue;
      clientFor(slot).submit(r.source, { assumptions: r.assumptions }, r.tamper);
    }
  };

  const verdictOf = (slot: SlotName): VerdictState | undefined => state.verdicts[slot];

  const store: AppStore = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    selectCase: (caseId) => refresh({ ...state, caseId, tampered: false, coverCells: false }),
    setCellMovement(on) {
      // A display switch: both threshold intervals come from the same verified result.
      state = { ...state, cellMovement: on };
      emit();
    },
    setLensGrid: (grid) => refresh({ ...state, lensGrid: grid, coverCells: grid === 28 ? state.coverCells : false, tampered: false }),
    setCoverCells: (on) => refresh({ ...state, coverCells: on && state.lensGrid === 28, tampered: false }),
    setSurvey: (choice) => refresh({ ...state, survey: choice, tampered: false }),
    setAssumption(key, value) {
      const assumptions: Record<string, string> = { ...state.assumptions };
      if (value === undefined) delete assumptions[key];
      else assumptions[key] = value;
      refresh({ ...state, assumptions });
    },
    setTampered: (on) => refresh({ ...state, tampered: on }),
    loadFiles: (files) => refresh({ ...state, files: { ...state.files, ...files } }),
    loadUserTables(name, bytes, format, thresholds) {
      try {
        const payload = userTablesPayload(bytes, format, thresholds === undefined ? {} : { thresholds });
        const document = utf8(canonicalJson({ schema: EVIDENCE_SCHEMA, kind: "transport", payload }));
        refresh({ ...state, caseId: "tables", userTables: { status: "loaded", name, document } });
      } catch (error) {
        const message = error instanceof ExactError ? error.message : String(error);
        refresh({ ...state, caseId: "tables", userTables: { status: "error", name, message } });
      }
    },
    useExampleTables: () => refresh({ ...state, caseId: "tables", userTables: { status: "example" } }),
    importProof(name, bytes) {
      let claimed: ReturnType<typeof loadEvidenceDocument>["claimed"];
      try {
        claimed = loadEvidenceDocument(bytes, manifest).claimed;
      } catch {
        claimed = undefined; // the worker reports why the file cannot be read
      }
      state = { ...state, imported: { name, bytes, comparison: undefined } };
      emit();
      const sequence = ensureImportClient().submit({ type: "document", bytes }, {});
      pendingImport = { sequence, name, bytes, claimed };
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
    dispose() {
      for (const c of clients.values()) c.dispose();
      importClient?.dispose();
      clients.clear();
      listeners.clear();
    },
  };
  return store;
}
