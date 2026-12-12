/**
 * Reader for mass-joint.json and the two pulsar evidence builders:
 * the full-grid Hall bound (pulsar-cut) and the timing-model re-weighting
 * proof (pulsar-mixture).
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";
import { modelColumn } from "./pulsar-grid.ts";
import type { MassGrid } from "./pulsar-grid.ts";
import { directTail } from "./pulsar-tails.ts";
import type { MassTails } from "./pulsar-tails.ts";

type Pair = readonly [bigint, bigint];

export interface JointCut {
  readonly cutRanks: readonly Pair[];
  readonly cutNodes: readonly bigint[];
  readonly cutSupply: Pair;
  readonly cutCapacity: Pair;
  readonly unmatched: Pair;
}

export interface JointModel {
  readonly cut: JointCut;
  /** tails_M1: at-node tails of the direct table. */
  readonly tailsM1: ReadonlyMap<string, Pair>;
  /** tails_M2M1: closed-cell tails of the joint table's M1 marginal. */
  readonly tailsM2M1: ReadonlyMap<string, Pair>;
}

export interface MassJoint {
  readonly gridSha256: string;
  readonly denominator: bigint;
  readonly models: ReadonlyMap<string, JointModel>;
}

function pairMap(v: JsonValue | undefined, path: string): Map<string, Pair> {
  const o = N.object(v, path);
  return new Map(Object.keys(o).map((k) => [k, N.integerInterval(o[k], `${path}.${k}`)] as const));
}

export function readMassJoint(root: JsonValue): MassJoint {
  const o = N.object(root, "mass-joint");
  const modelsObject = N.object(N.field(o, "models", "mass-joint"), "mass-joint.models");
  const models = new Map<string, JointModel>();
  for (const name of Object.keys(modelsObject)) {
    const path = `mass-joint.models.${name}`;
    const m = N.object(modelsObject[name], path);
    const cp = `${path}.M2M1_vs_M1_cells`;
    const c = N.object(N.field(m, "M2M1_vs_M1_cells", path), cp);
    models.set(name, {
      cut: {
        cutRanks: N.array(N.field(c, "cut_ranks", cp), `${cp}.cut_ranks`).map((v, i) => N.integerInterval(v, `${cp}.cut_ranks[${i}]`)),
        cutNodes: N.integerArray(N.field(c, "cut_nodes", cp), `${cp}.cut_nodes`),
        cutSupply: N.integerInterval(N.field(c, "cut_supply", cp), `${cp}.cut_supply`),
        cutCapacity: N.integerInterval(N.field(c, "cut_capacity", cp), `${cp}.cut_capacity`),
        unmatched: N.integerInterval(N.field(c, "unmatched", cp), `${cp}.unmatched`),
      },
      tailsM1: pairMap(N.field(m, "tails_M1", path), `${path}.tails_M1`),
      tailsM2M1: pairMap(N.field(m, "tails_M2M1", path), `${path}.tails_M2M1`),
    });
  }
  return {
    gridSha256: N.string(N.field(o, "grid_sha256", "mass-joint"), "mass-joint.grid_sha256"),
    denominator: N.positiveInteger(N.field(o, "denominator", "mass-joint"), "mass-joint.denominator"),
    models,
  };
}

export function jointModel(joint: MassJoint, name: string): JointModel {
  const m = joint.models.get(name);
  if (m === undefined) fail("unknown-model", `mass-joint has no model ${name}`);
  return m;
}

const pairText = (p: Pair): string[] => [p[0].toString(), p[1].toString()];

/**
 * Full-grid Hall bound evidence. Cross-record references are checked here:
 * mass-joint.grid_sha256 and mass-tails.source_sha256 must equal the mass-grid digest.
 */
export function pulsarCutPayload(grid: MassGrid, gridSha256: string, joint: MassJoint, tails: MassTails, cutModel = "ModelAveraged", expectedNodes = 500): CanonicalValue {
  if (joint.gridSha256 !== gridSha256) fail("reference-mismatch", "mass-joint.grid_sha256 does not match the mass-grid digest");
  if (tails.sourceSha256 !== gridSha256) fail("reference-mismatch", "mass-tails.source_sha256 does not match the mass-grid digest");
  if (joint.denominator !== tails.denominator) fail("reference-mismatch", "mass-joint and mass-tails use different denominators");
  const cut = jointModel(joint, cutModel).cut;
  const models = [...grid.models.keys()].map((name) => ({
    name,
    weights: modelColumn(grid, name),
    tails: (tails.models.get(name) ?? []).map((t) => ({
      threshold: t.threshold,
      at_nodes: pairText(t.atNodes),
      linear_density: pairText(t.linearDensity),
      inside_cells: pairText(t.insideCells),
    })),
    joint_at_nodes: [...(joint.models.get(name)?.tailsM1 ?? new Map<string, Pair>()).entries()].map(([threshold, value]) => ({ threshold, value: pairText(value) })),
  }));
  return {
    denominator: joint.denominator.toString(),
    x: grid.x,
    expected_nodes: expectedNodes,
    models,
    cut_model: cutModel,
    cut_ranks: cut.cutRanks.map(pairText),
    cut_nodes: cut.cutNodes.map((v) => v.toString()),
    cut_supply: pairText(cut.cutSupply),
    cut_capacity: pairText(cut.cutCapacity),
    unmatched: pairText(cut.unmatched),
  };
}

/** Isolated arithmetic fixture (Group B): stored supply, stored capacity, claimed lower bound only. */
export function pulsarCutArithmeticPayload(joint: MassJoint, cutModel = "ModelAveraged"): CanonicalValue {
  const cut = jointModel(joint, cutModel).cut;
  return {
    denominator: joint.denominator.toString(),
    cut_supply: pairText(cut.cutSupply),
    cut_capacity: pairText(cut.cutCapacity),
    unmatched: pairText(cut.unmatched),
  };
}

export const TIMING_MODELS = ["DMX3.0", "DMX6.5", "DMXhybrid"] as const;

/** The published event claim (STARCREAM_FINAL_SPEC section 4.1): g >= 33013038340 / 10^12 at 2.08 solar masses. */
export const REWEIGHTING_CLAIMED_GAP = "33013038340";

/**
 * Timing-model re-weighting evidence at a threshold:
 * a_j = joint closed-cell lower tail (tails_M2M1[t][0]),
 * b_j = direct closed-cell upper tail (inside_cells[t][1]).
 */
export function pulsarMixturePayload(joint: MassJoint, tails: MassTails, threshold = "2.08", models: readonly string[] = TIMING_MODELS, claimedGap?: string): CanonicalValue {
  if (joint.denominator !== tails.denominator) fail("reference-mismatch", "mass-joint and mass-tails use different denominators");
  return {
    denominator: joint.denominator.toString(),
    threshold,
    claimed_gap: claimedGap,
    models: models.map((name) => {
      const a = jointModel(joint, name).tailsM2M1.get(threshold);
      if (a === undefined) fail("missing-field", `mass-joint has no ${name} tails_M2M1 at ${threshold}`);
      return { name, joint_lower: a[0].toString(), direct_upper: directTail(tails, name, threshold).insideCells[1].toString() };
    }),
  };
}
