/**
 * Recipes: how each case turns pinned record files into evidence.
 *
 * Every required file is checked against the manifest (byte length and
 * SHA-256, Group A) before it is decoded. The origin of the evidence comes
 * from those manifest entries, never from the files.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { parseLosslessJson } from "../exact/lossless-json.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import { buildEvidence } from "../evidence/document.ts";
import { SITE_MANIFEST, findByName, verifyPinnedBytes } from "../evidence/manifest.ts";
import type { Manifest } from "../evidence/manifest.ts";
import type { CheckKind, ImmutableEvidence, Origin } from "../evidence/schema.ts";
import { cosmoPayload, eventCutArithmeticPayload, pulsarCommonCutPayload, pulsarStagePayload, qcdPayload, readPulsarRecord, tablePairPayload } from "./event-records.ts";
import type { CosmoCatalog, PulsarStage } from "./event-records.ts";
import { lensLocalizationPayload } from "./lens-localization.ts";
import { lensExclusionPayload, lensFitPayload, lensMixturePayload } from "./lens-research.ts";
import { pulsarModelsTransportPayload, readMassGrid } from "./pulsar-grid.ts";
import { pulsarCutArithmeticPayload, pulsarCutPayload, pulsarMixturePayload, readMassJoint, REWEIGHTING_CLAIMED_GAP, TIMING_MODELS } from "./pulsar-joint.ts";
import { readMassTails } from "./pulsar-tails.ts";
import { surveyMeanPayload } from "./survey-mean.ts";
import { surveyRangePayload } from "./survey-range.ts";
import { surveyResponsePayload } from "./survey-response.ts";

export interface LoadedFile {
  readonly json: JsonValue;
  readonly sha256: string;
}

export interface Recipe {
  readonly kind: CheckKind;
  /** Manifest names of the required files, in a fixed order. */
  readonly files: readonly string[];
  readonly build: (files: Readonly<Record<string, LoadedFile>>) => CanonicalValue;
  /** "Change this proof digit": a 1-unit edit that this recipe's check must reject. */
  readonly tamper?: { readonly path: readonly (string | number)[]; readonly delta: string };
}

const f = (files: Readonly<Record<string, LoadedFile>>, name: string): LoadedFile => {
  const file = files[name];
  if (file === undefined) fail("missing-file", `recipe needs file ${name}`);
  return file;
};

const PULSAR = "event-pulsar-forensics";
const COSMO = "event-cosmo-quintessence";
const QCD = "event-qcd-phase-boundary";
const TABLE_PAIR = "event-non-astro-example";

const pulsarStage = (stage: PulsarStage) =>
  ({ kind: "transport", files: [PULSAR], build: (x) => pulsarStagePayload(readPulsarRecord(f(x, PULSAR).json), stage) }) as const satisfies Recipe;

const cosmoCatalog = (catalog: CosmoCatalog) =>
  ({
    // "Change this proof digit": raise the stored CPL upper bound by 1 millionth; the claimed gap then fails by 1 unit.
    tamper: { path: ["cpl_upper_1e6"], delta: "1" },
    kind: "cosmo-nuisance",
    files: [COSMO],
    build: (x) => cosmoPayload(f(x, COSMO).json, catalog),
  }) as const satisfies Recipe;

/** Event recipes: every input is an event file in public/evidence/event/. */
export const EVENT_RECIPES = {
  "event-pulsar-official": pulsarStage("official"),
  "event-pulsar-keep-dropped-bin": pulsarStage("keep-dropped-bin"),
  "event-pulsar-mass-transfer": pulsarStage("mass-transfer"),
  "event-pulsar-common-cut": {
    kind: "pulsar-common-cut",
    files: [PULSAR],
    build: (x) => pulsarCommonCutPayload(readPulsarRecord(f(x, PULSAR).json)),
  },
  "event-pulsar-cut-arithmetic": {
    tamper: { path: ["cut_supply", 0], delta: "-1" },
    kind: "pulsar-cut",
    files: [PULSAR],
    build: (x) => eventCutArithmeticPayload(readPulsarRecord(f(x, PULSAR).json)),
  },
  "event-cosmo-bao": cosmoCatalog("BAO"),
  "event-cosmo-pantheon": cosmoCatalog("Pantheon"),
  "event-cosmo-dovekie": cosmoCatalog("Dovekie"),
  "event-cosmo-union": cosmoCatalog("Union"),
  "event-qcd-brackets": {
    // Add 1 to the first cover's row count; the stated total of 26,375 then fails by 1 unit.
    tamper: { path: ["covers", 0, "rows"], delta: "1" },
    kind: "qcd-bracket",
    files: [QCD],
    build: (x) => qcdPayload(f(x, QCD).json),
  },
  "event-galton-heights": {
    kind: "transport",
    files: [TABLE_PAIR],
    build: (x) => tablePairPayload(f(x, TABLE_PAIR).json),
  },
} as const satisfies Record<string, Recipe>;

export const RECIPES = {
  ...EVENT_RECIPES,
  "pulsar-cut": {
    tamper: { path: ["cut_supply", 0], delta: "-1" },
    kind: "pulsar-cut",
    files: ["mass-grid", "mass-joint", "mass-tails"],
    build: (x) => pulsarCutPayload(readMassGrid(f(x, "mass-grid").json), f(x, "mass-grid").sha256, readMassJoint(f(x, "mass-joint").json), readMassTails(f(x, "mass-tails").json)),
  },
  "pulsar-cut-arithmetic": {
    tamper: { path: ["cut_supply", 0], delta: "-1" },
    kind: "pulsar-cut",
    files: ["mass-joint"],
    build: (x) => pulsarCutArithmeticPayload(readMassJoint(f(x, "mass-joint").json)),
  },
  "pulsar-mixture": {
    tamper: { path: ["models", 0, "joint_lower"], delta: "-1" },
    kind: "pulsar-mixture",
    files: ["mass-joint", "mass-tails"],
    build: (x) => pulsarMixturePayload(readMassJoint(f(x, "mass-joint").json), readMassTails(f(x, "mass-tails").json), "2.08", TIMING_MODELS, REWEIGHTING_CLAIMED_GAP),
  },
  "pulsar-tables-example": {
    kind: "transport",
    files: ["mass-grid"],
    build: (x) => pulsarModelsTransportPayload(readMassGrid(f(x, "mass-grid").json)),
  },
  "lens-exclusion-26": {
    tamper: { path: ["projected_data"], delta: "-1" },
    kind: "lens-exclusion",
    files: ["lensing-research"],
    build: (x) => lensExclusionPayload(f(x, "lensing-research").json, 2),
  },
  "lens-fit-28": {
    tamper: { path: ["cap"], delta: "-1" },
    kind: "lens-fit",
    files: ["lensing-research"],
    build: (x) => lensFitPayload(f(x, "lensing-research").json, 4),
  },
  "lens-fit-30": {
    tamper: { path: ["cap"], delta: "-1" },
    kind: "lens-fit",
    files: ["lensing-research"],
    build: (x) => lensFitPayload(f(x, "lensing-research").json, 3),
  },
  "lens-mixture": {
    tamper: { path: ["cap"], delta: "-1" },
    kind: "lens-mixture",
    files: ["lensing-research"],
    build: (x) => lensMixturePayload(f(x, "lensing-research").json, 4, 3),
  },
  "lens-localization-28": {
    tamper: { path: ["targets", "divisor"], delta: "-1" },
    kind: "lens-exclusion",
    files: ["lensing-research", "lensing-localization"],
    build: (x) => lensLocalizationPayload(f(x, "lensing-localization").json, f(x, "lensing-research").sha256, 0),
  },
  "survey-point": {
    tamper: { path: ["delta", 0], delta: "1" },
    kind: "score-difference",
    files: ["transverse-response"],
    build: (x) => surveyResponsePayload(f(x, "transverse-response").json, "point"),
  },
  "survey-uniform": {
    tamper: { path: ["delta", 0], delta: "1" },
    kind: "score-difference",
    files: ["transverse-response"],
    build: (x) => surveyResponsePayload(f(x, "transverse-response").json, "uniform"),
  },
  "survey-adjustable": {
    tamper: { path: ["delta", 0], delta: "1" },
    kind: "score-difference",
    files: ["transverse-response"],
    build: (x) => surveyResponsePayload(f(x, "transverse-response").json, "adjustable"),
  },
  "survey-mean": {
    tamper: { path: ["delta", 0], delta: "1" },
    kind: "score-difference",
    files: ["survey-mean"],
    build: (x) => surveyMeanPayload(f(x, "survey-mean").json),
  },
  "survey-range": {
    tamper: { path: ["delta", 0], delta: "1" },
    kind: "score-difference",
    files: ["survey-range"],
    build: (x) => surveyRangePayload(f(x, "survey-range").json),
  },
} as const satisfies Record<string, Recipe>;

export type RecipeName = keyof typeof RECIPES;

export function isRecipeName(name: string): name is RecipeName {
  return Object.prototype.hasOwnProperty.call(RECIPES, name);
}

/**
 * Load a recipe from raw file bytes keyed by manifest name.
 * Throws ExactError on a digest mismatch, a missing file or a malformed record.
 */
export function loadRecipe(name: RecipeName, bytes: Readonly<Record<string, Uint8Array>>, manifest: Manifest = SITE_MANIFEST): ImmutableEvidence {
  const recipe: Recipe = RECIPES[name];
  const files: Record<string, LoadedFile> = {};
  const origins = new Set<Origin>();
  for (const fileName of recipe.files) {
    const entry = findByName(manifest, fileName);
    if (entry === undefined) fail("not-pinned", `file ${fileName} is not in the manifest`);
    const raw = bytes[fileName];
    if (raw === undefined) fail("missing-file", `recipe ${name} needs file ${fileName}`);
    const sha256 = verifyPinnedBytes(raw, entry);
    files[fileName] = { json: parseLosslessJson(raw), sha256 };
    origins.add(entry.origin);
  }
  // Mixed inputs count as pre-event: "computed at the event" applies only when every input is event-derived.
  const origin: Origin = origins.has("pre-event") ? "pre-event" : "event";
  return buildEvidence(recipe.kind, recipe.build(files), origin, recipe.files.map((n) => files[n]!.sha256));
}
