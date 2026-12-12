/**
 * Readers for the event records in public/evidence/event/ and the payload
 * builders for their checks. The loader checks each file against its pinned
 * byte length and SHA-256 digest before these readers run.
 *
 * pulsar-forensics.json   -> transport (3 stages), pulsar-common-cut, pulsar-cut (stored arithmetic)
 * cosmo-quintessence.json -> cosmo-nuisance (one catalogue per check)
 * qcd-phase-boundary.json -> qcd-bracket
 * non-astro-example.json  -> transport (Galton 1886)
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { lexemeToBinary64Rational } from "../exact/ieee754.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";

export const PULSAR_STAGES = ["official", "keep-dropped-bin", "mass-transfer"] as const;
export type PulsarStage = (typeof PULSAR_STAGES)[number];

export const COSMO_CATALOGS = ["BAO", "Pantheon", "Dovekie", "Union"] as const;
export type CosmoCatalog = (typeof COSMO_CATALOGS)[number];

const TIMING_MODELS = ["DMX3.0", "DMX6.5", "DMXhybrid"] as const;

function schema(root: JsonValue, expected: string): JsonObject {
  const o = N.object(root, "record");
  const s = N.string(N.field(o, "schema", "record"), "record.schema");
  if (s !== expected) fail("bad-schema", `expected record schema ${expected}, got ${s}`, "record.schema");
  return o;
}

/** { denominator, numerators[] } -> exact "n/d" strings. */
function integerVector(v: JsonValue | undefined, path: string, length?: number): string[] {
  const o = N.object(v, path);
  const d = N.positiveInteger(N.field(o, "denominator", path), `${path}.denominator`);
  return N.array(N.field(o, "numerators", path), `${path}.numerators`, length).map((x, i) => Q.toFractionString(Q.rational(N.nonNegativeInteger(x, `${path}.numerators[${i}]`), d)));
}

/** Shortest binary64 lexemes stored as strings -> the exact binary64 values as "n/d" strings. */
function binary64Vector(v: JsonValue | undefined, path: string, length: number): string[] {
  return N.array(v, path, length).map((x, i) => {
    const text = N.string(x, `${path}[${i}]`);
    const value = lexemeToBinary64Rational(text, `${path}[${i}]`);
    if (Q.sign(value) < 0) fail("negative-weight", "weights must be >= 0", `${path}[${i}]`);
    return Q.toFractionString(value);
  });
}

// ---------------------------------------------------------------- pulsar

export interface PulsarRecord {
  readonly x: readonly string[];
  readonly columns: ReadonlyMap<string, { readonly a: readonly string[]; readonly b: readonly string[] }>;
  readonly stages: ReadonlyMap<PulsarStage, { readonly label: string; readonly b: readonly string[]; readonly claimed: string }>;
  readonly cut: JsonObject;
  readonly common: { readonly source: JsonValue; readonly destination: JsonValue; readonly minimum: string; readonly attainedBy: string };
}

export function readPulsarRecord(root: JsonValue): PulsarRecord {
  const o = schema(root, "starcream-event/pulsar-forensics/1");
  const x = integerVector(N.field(o, "grid", "record"), "record.grid");
  const n = x.length;
  const models = N.object(N.field(o, "models", "record"), "record.models");
  const columns = new Map<string, { a: string[]; b: string[] }>();
  for (const name of ["ModelAveraged", ...TIMING_MODELS]) {
    const path = `record.models.${name}`;
    const m = N.object(N.field(models, name, "record.models"), path);
    columns.set(name, { a: integerVector(N.field(m, "pdf_M1", path), `${path}.pdf_M1`, n), b: integerVector(N.field(m, "pdf2D_M2M1_marginal", path), `${path}.pdf2D_M2M1_marginal`, n) });
  }
  const repairs = N.object(N.field(o, "repairs", "record"), "record.repairs");
  const sources: Record<PulsarStage, readonly string[]> = {
    official: columns.get("ModelAveraged")!.b,
    "keep-dropped-bin": binary64Vector(N.field(repairs, "keep_dropped_bin", "record.repairs"), "record.repairs.keep_dropped_bin", n),
    "mass-transfer": binary64Vector(N.field(repairs, "mass_transfer", "record.repairs"), "record.repairs.mass_transfer", n),
  };
  const stages = new Map<PulsarStage, { label: string; b: readonly string[]; claimed: string }>();
  N.array(N.field(o, "stages", "record"), "record.stages", PULSAR_STAGES.length).forEach((v, i) => {
    const path = `record.stages[${i}]`;
    const s = N.object(v, path);
    const id = N.string(N.field(s, "id", path), `${path}.id`);
    if (id !== PULSAR_STAGES[i]) fail("bad-stage", `stage ${i} must be ${PULSAR_STAGES[i]}`, `${path}.id`);
    const claimed = N.nonNegativeInteger(N.field(s, "unmatched_lower_1e12", path), `${path}.unmatched_lower_1e12`);
    stages.set(id, { label: N.string(N.field(s, "label", path), `${path}.label`), b: sources[id], claimed: Q.toFractionString(Q.rational(claimed, 10n ** 12n)) });
  });
  const common = N.object(N.field(o, "common_cut", "record"), "record.common_cut");
  const minimum = N.array(N.field(common, "minimum_1e12", "record.common_cut"), "record.common_cut.minimum_1e12", 2);
  return {
    x,
    columns,
    stages,
    cut: N.object(N.field(o, "hall_cut", "record"), "record.hall_cut"),
    common: {
      source: N.field(common, "source_nodes", "record.common_cut"),
      destination: N.field(common, "destination_nodes", "record.common_cut"),
      minimum: N.nonNegativeInteger(minimum[0], "record.common_cut.minimum_1e12[0]").toString(),
      attainedBy: N.string(N.field(common, "attained_by", "record.common_cut"), "record.common_cut.attained_by"),
    },
  };
}

/** Released pdf_M1 (model average) against one stage of the two-mass marginal. */
export function pulsarStagePayload(r: PulsarRecord, stage: PulsarStage): CanonicalValue {
  const s = r.stages.get(stage)!;
  return {
    x: r.x,
    a: r.columns.get("ModelAveraged")!.a,
    b: s.b,
    unit: "solar mass",
    labels: ["pdf_M1 (released)", s.label],
    thresholds: ["2.08"],
    claimed_unmatched_lower: s.claimed,
    scope: "posterior weights",
  };
}

export function pulsarCommonCutPayload(r: PulsarRecord): CanonicalValue {
  const pairOf = (v: JsonValue, path: string): string[] => N.integerInterval(v, path).map(String);
  return {
    x: r.x,
    models: TIMING_MODELS.map((name) => ({ name, a: r.columns.get(name)!.a, b: r.columns.get(name)!.b })),
    source: pairOf(r.common.source, "record.common_cut.source_nodes"),
    destination: pairOf(r.common.destination, "record.common_cut.destination_nodes"),
    claimed_minimum_1e12: r.common.minimum,
    attained_by: r.common.attainedBy,
  };
}

/** The isolated Hall-cut arithmetic (stored supply and capacity). Its 1-unit tamper edits cut_supply[0]. */
export function eventCutArithmeticPayload(r: PulsarRecord): CanonicalValue {
  const pairOf = (key: string): string[] => N.integerInterval(N.field(r.cut, key, "record.hall_cut"), `record.hall_cut.${key}`).map(String);
  return {
    denominator: N.positiveInteger(N.field(r.cut, "denominator", "record.hall_cut"), "record.hall_cut.denominator").toString(),
    cut_supply: pairOf("cut_supply"),
    cut_capacity: pairOf("cut_capacity"),
    unmatched: pairOf("unmatched"),
  };
}

// ---------------------------------------------------------------- cosmology

export function cosmoPayload(root: JsonValue, catalog: CosmoCatalog): CanonicalValue {
  const o = schema(root, "starcream-event/cosmo-quintessence/1");
  const model = N.object(N.field(o, "nuisance_model", "record"), "record.nuisance_model");
  const planck = N.object(N.field(model, "planck", "record.nuisance_model"), "record.nuisance_model.planck");
  const grid = N.object(N.field(model, "grid", "record.nuisance_model"), "record.nuisance_model.grid");
  const entry = N.array(N.field(o, "catalogs", "record"), "record.catalogs")
    .map((v, i) => N.object(v, `record.catalogs[${i}]`))
    .find((c) => c.id === catalog);
  if (entry === undefined) fail("unknown-catalog", `record has no catalogue ${catalog}`, "record.catalogs");
  const witness = N.object(N.field(entry, "witness", "record.catalogs"), "record.catalogs.witness");
  const text = (v: JsonValue | undefined, path: string): string => N.string(v, path);
  const keep = (src: JsonObject, keys: readonly string[], path: string): Record<string, CanonicalValue> =>
    Object.fromEntries(keys.map((k) => [k, N.field(src, k, path) as unknown as CanonicalValue]));
  return {
    catalog,
    label: text(N.field(entry, "label", "record.catalogs"), "record.catalogs.label"),
    planck: keep(planck, ["mean", "covariance", "c100_mpc", "ruler_ratio_slopes", "second_derivative_allowances"], "record.nuisance_model.planck"),
    grid: keep(grid, ["b", "c", "mass", "nu", "rulers"], "record.nuisance_model.grid"),
    cases: ["switch", "LCDM"].map((kind) => {
      const path = `record.catalogs.witness.${kind}`;
      const w = N.object(N.field(witness, kind, "record.catalogs.witness"), path);
      return {
        kind,
        lower_1e6: text(N.field(w, "lower_1e6", path), `${path}.lower_1e6`),
        upper_1e6: text(N.field(w, "upper_1e6", path), `${path}.upper_1e6`),
        linear_1e12: text(N.field(w, "linear_1e12", path), `${path}.linear_1e12`),
        lambda_1e12: text(N.field(w, "lambda_1e12", path), `${path}.lambda_1e12`),
        constant_1e12: text(N.field(w, "constant_1e12", path), `${path}.constant_1e12`),
        tail_upper_1e12: N.array(N.field(w, "tail_upper_1e12", path), `${path}.tail_upper_1e12`, 3).map((x, i) => text(x, `${path}.tail_upper_1e12[${i}]`)),
      };
    }),
    cpl_upper_1e6: text(N.field(entry, "cpl_upper_1e6", "record.catalogs"), "record.catalogs.cpl_upper_1e6"),
    claimed_gap_lower_1e6: text(N.field(entry, "claimed_gap_lower_1e6", "record.catalogs"), "record.catalogs.claimed_gap_lower_1e6"),
  };
}

// ---------------------------------------------------------------- dense matter

export function qcdPayload(root: JsonValue): CanonicalValue {
  const o = schema(root, "starcream-event/qcd-phase-boundary/1");
  const witnesses = N.object(N.field(o, "witnesses", "record"), "record.witnesses");
  const pass = (v: JsonValue | undefined): CanonicalValue => v as unknown as CanonicalValue;
  const brackets = N.array(N.field(o, "brackets", "record"), "record.brackets").map((v, i) => {
    const path = `record.brackets[${i}]`;
    const b = N.object(v, path);
    const id = N.string(N.field(b, "id", path), `${path}.id`);
    const w = N.object(N.field(witnesses, id, "record.witnesses"), `record.witnesses.${id}`);
    const star = N.object(N.field(w, "star_1_4", `record.witnesses.${id}`), `record.witnesses.${id}.star_1_4`);
    const heavy = N.object(N.field(w, "heavy", `record.witnesses.${id}`), `record.witnesses.${id}.heavy`);
    return {
      id,
      variable: id === "variable",
      previous: pass(N.field(b, "previous", path)),
      bracket: pass(N.field(b, "bracket", path)),
      claimed_reduction_percent: pass(N.field(b, "claimed_reduction_percent", path)),
      band_exit: pass(N.field(w, "band_exit", `record.witnesses.${id}`)),
      witness_scale: pass(N.field(w, "scale", `record.witnesses.${id}`)),
      heavy_mass: pass(N.field(heavy, "mass", `record.witnesses.${id}.heavy`)),
      star_mass: pass(N.field(star, "mass", `record.witnesses.${id}.star_1_4`)),
      star_tidal: pass(N.field(star, "tidal", `record.witnesses.${id}.star_1_4`)),
    };
  });
  const testMass = N.object(N.field(o, "test_mass", "record"), "record.test_mass");
  const covers = N.array(N.field(o, "covers", "record"), "record.covers").map((v, i) => {
    const path = `record.covers[${i}]`;
    const c = N.object(v, path);
    const out: Record<string, CanonicalValue> = {};
    for (const key of ["set", "a", "b", "m", "q", "variable", "rows", "min_excess", "codes_positive", "contiguous", "compactness"]) {
      const value = N.field(c, key, path);
      out[key] = key === "rows" ? String(N.positiveInteger(value, `${path}.rows`)) : pass(value);
    }
    const g = N.field(c, "g", path);
    if (g !== null) out.g = pass(g);
    return out;
  });
  const totals = N.object(N.field(o, "cover_total", "record"), "record.cover_total");
  const bridge = N.object(N.field(o, "bridge", "record"), "record.bridge");
  return {
    brackets,
    target_mass: pass(N.field(testMass, "target", "record.test_mass")),
    test_mass: pass(N.field(testMass, "used", "record.test_mass")),
    lambda_cap: pass(N.field(testMass, "lambda_cap", "record.test_mass")),
    compactness_scale: pass(N.field(o, "compactness_scale", "record")),
    covers,
    core_total: pass(N.field(totals, "core_intervals", "record.cover_total")),
    bridge: N.array(N.field(bridge, "groups", "record.bridge"), "record.bridge.groups").map((v, i) => {
      const path = `record.bridge.groups[${i}]`;
      const g = N.object(v, path);
      return {
        low: pass(N.field(g, "low", path)),
        high: pass(N.field(g, "high", path)),
        rows: String(N.positiveInteger(N.field(g, "rows", path), `${path}.rows`)),
        mass_coordinate: pass(N.field(g, "mass_coordinate", path)),
        contiguous: pass(N.field(g, "contiguous", path)),
      };
    }),
    mass_total: pass(N.field(totals, "mass_intervals", "record.cover_total")),
  };
}

// ---------------------------------------------------------------- non-astronomy example

export function tablePairPayload(root: JsonValue): CanonicalValue {
  const o = schema(root, "starcream-event/table-pair/1");
  const strings = (key: string): string[] => N.array(N.field(o, key, "record"), `record.${key}`).map((v, i) => N.string(v, `record.${key}[${i}]`));
  return {
    x: strings("x"),
    a: strings("a"),
    b: strings("b"),
    unit: N.string(N.field(o, "unit", "record"), "record.unit"),
    labels: strings("labels"),
    scope: "weights as given",
  };
}
