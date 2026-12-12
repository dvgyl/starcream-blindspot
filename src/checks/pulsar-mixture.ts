/**
 * Timing-model re-weighting proof (STARCREAM_FINAL_SPEC §4.1).
 *
 * For model j: a_j = joint closed-cell lower tail numerator, b_j = direct
 * closed-cell upper tail numerator, both at scale D (10^12).
 *
 * Common mixture (p_j >= 0, sum 1): sum_j p_j (a_j - b_j) >= g, g = min_j (a_j - b_j).
 * Unequal weights p (joint), q (direct) with total variation d:
 *   sum p_j a_j - sum q_j b_j >= (1 - d) g + d h = g - (g - h) d,  h = min_j a_j - max_j b_j.
 * Separation holds for d < d_crit = g / (g - h). At d >= d_crit the result is unresolved.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { assumption, checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export interface MixtureModel {
  readonly name: string;
  readonly jointLower: bigint;
  readonly directUpper: bigint;
}

export interface MixtureInput {
  readonly denominator: bigint;
  readonly threshold: string;
  readonly models: readonly MixtureModel[];
  readonly claimedGap: bigint | undefined;
  readonly witness: { readonly joint: readonly Rational[]; readonly direct: readonly Rational[] } | undefined;
}

export function readMixture(p: JsonObject): MixtureInput {
  N.onlyKeys(p, ["denominator", "threshold", "models", "claimed_gap", "witness"], "payload");
  const denominator = N.positiveInteger(N.field(p, "denominator", "payload"), "payload.denominator");
  const models = N.array(N.field(p, "models", "payload"), "payload.models").map((m, i) => {
    const path = `payload.models[${i}]`;
    const o = N.object(m, path);
    N.onlyKeys(o, ["name", "joint_lower", "direct_upper"], path);
    return {
      name: N.string(N.field(o, "name", path), `${path}.name`),
      jointLower: N.nonNegativeInteger(N.field(o, "joint_lower", path), `${path}.joint_lower`),
      directUpper: N.nonNegativeInteger(N.field(o, "direct_upper", path), `${path}.direct_upper`),
    };
  });
  if (models.length < 1) fail("bad-size", "at least one model is required", "payload.models");
  if (new Set(models.map((m) => m.name)).size !== models.length) fail("duplicate-model", "model names must be unique", "payload.models");
  for (const m of models) {
    if (m.jointLower > denominator || m.directUpper > denominator) fail("out-of-range", `tail of ${m.name} is above the denominator`, "payload.models");
  }
  const claimed = N.optional(p, "claimed_gap");
  const witnessValue = N.optional(p, "witness");
  let witness: MixtureInput["witness"];
  if (witnessValue !== undefined) {
    const w = N.object(witnessValue, "payload.witness");
    N.onlyKeys(w, ["joint", "direct"], "payload.witness");
    const weights = (key: string): Rational[] => {
      const path = `payload.witness.${key}`;
      const ws = N.array(N.field(w, key, "payload.witness"), path, models.length).map((v, i) => N.fraction(v, `${path}[${i}]`));
      ws.forEach((v, i) => {
        if (Q.sign(v) < 0) fail("negative-weight", "witness weights must be >= 0", `${path}[${i}]`);
      });
      if (!Q.eq(Q.sum(ws), Q.ONE)) fail("not-normalized", "witness weights must sum to 1", path);
      return ws;
    };
    witness = { joint: weights("joint"), direct: weights("direct") };
  }
  return {
    denominator,
    threshold: N.string(N.field(p, "threshold", "payload"), "payload.threshold"),
    models,
    claimedGap: claimed === undefined ? undefined : N.integer(claimed, "payload.claimed_gap"),
    witness,
  };
}

export interface MixtureBounds {
  readonly g: bigint;
  readonly h: bigint;
  /** g / (g - h), or undefined when g - h = 0. */
  readonly dCrit: Rational | undefined;
}

export function mixtureBounds(models: readonly MixtureModel[]): MixtureBounds {
  const g = models.map((m) => m.jointLower - m.directUpper).reduce((x, y) => (y < x ? y : x));
  const minA = models.map((m) => m.jointLower).reduce((x, y) => (y < x ? y : x));
  const maxB = models.map((m) => m.directUpper).reduce((x, y) => (y > x ? y : x));
  const h = minA - maxB;
  return { g, h, dCrit: g - h === 0n ? undefined : Q.rational(g, g - h) };
}

/** Numerator (at scale D) of the lower bound g - (g - h) d. */
export function boundAt(b: MixtureBounds, d: Rational): Rational {
  return Q.sub(Q.fromInteger(b.g), Q.mul(Q.fromInteger(b.g - b.h), d));
}

export function runMixture(input: MixtureInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const D = Q.fromInteger(input.denominator);
  const bounds = mixtureBounds(input.models);
  const { g, h, dCrit } = bounds;
  for (const m of input.models) trace.pass("model", `${m.name}: a - b = ${m.jointLower} - ${m.directUpper} = ${m.jointLower - m.directUpper}`);
  trace.pass("bounds", `g = min(a - b) = ${g}; h = min a - max b = ${h}; g - h = ${g - h}`);
  const values: Record<string, string> = {
    g: g.toString(),
    h: h.toString(),
    g_minus_h: (g - h).toString(),
    d_crit: dCrit === undefined ? "none" : Q.toFractionString(dCrit),
    common_lower: Q.toFractionString(Q.div(Q.fromInteger(g), D)),
  };
  const pp = (numerator: Rational): Rational => Q.div(Q.mul(numerator, Q.fromInteger(100n)), D);
  const display: Record<string, string> = {
    common_lower_pp: Q.formatLower(pp(Q.fromInteger(g)), ctx.places),
  };
  if (dCrit !== undefined) {
    display.d_crit_lower = Q.formatLower(dCrit, 12);
    display.d_crit_upper = Q.formatUpper(dCrit, 12);
  }

  if (input.claimedGap !== undefined) {
    values.claimed_gap = input.claimedGap.toString();
    if (input.claimedGap > g) {
      failures.add("claim-not-met", `claimed gap ${input.claimedGap} is above the proven gap ${g}`, trace);
    } else {
      trace.pass("claim", `claimed gap ${input.claimedGap} <= proven gap ${g}`);
    }
  }

  const dText = assumption(ctx, "d");
  let d: Rational = Q.ZERO;
  if (dText !== undefined) {
    d = N.exactNumber(dText, "assumptions.d");
    if (Q.sign(d) < 0 || Q.gt(d, Q.ONE)) fail("out-of-range", "d must be in [0, 1]", "assumptions.d");
    values.d = Q.toFractionString(d);
    const bound = boundAt(bounds, d);
    values.bound_at_d = Q.toFractionString(Q.div(bound, D));
    display.bound_at_d_pp = Q.formatLower(pp(bound), ctx.places);
    trace.pass("unequal-weights", `at d = ${values.d}: lower bound numerator g - (g - h) d = ${Q.toFractionString(bound)}`);
  }

  if (input.witness !== undefined) {
    const { joint, direct } = input.witness;
    let tv = Q.ZERO;
    let value = Q.ZERO;
    input.models.forEach((m, j) => {
      tv = Q.add(tv, Q.abs(Q.sub(joint[j]!, direct[j]!)));
      value = Q.add(value, Q.sub(Q.mul(joint[j]!, Q.fromInteger(m.jointLower)), Q.mul(direct[j]!, Q.fromInteger(m.directUpper))));
    });
    tv = Q.mul(tv, Q.rational(1n, 2n));
    const bound = boundAt(bounds, tv);
    values.witness_d = Q.toFractionString(tv);
    values.witness_value = Q.toFractionString(value);
    values.witness_attains = Q.eq(value, bound) ? "true" : "false";
    if (Q.lt(value, bound)) {
      failures.add("bound-violated", "the witness value is below the proven lower bound; the bound arithmetic is wrong", trace);
    } else {
      trace.pass("witness", `witness at d = ${values.witness_d} gives ${values.witness_value}; ${values.witness_attains === "true" ? "equal to" : "above"} the relaxed endpoint bound`);
    }
  }

  if (failures.any) return checkFailed("Check failed: the re-weighting proof does not hold", failures.list, values, display);
  if (g <= 0n) return { verdict: "unresolved", headline: "Unresolved: some model has no gap at this threshold", values, display, failures: [] };
  if (dText !== undefined && dCrit !== undefined && Q.ge(d, dCrit)) {
    return { verdict: "unresolved", headline: `Unresolved at d = ${values.d}: d is at or above d_crit`, values, display, failures: [] };
  }
  const shown = dText === undefined ? display.common_lower_pp : display.bound_at_d_pp;
  return {
    verdict: "excluded",
    headline: `No ${dText === undefined ? "shared" : "allowed"} weighting of the timing models closes the ${input.threshold} gap: at least ${shown} percentage points remain`,
    values,
    display,
    failures: [],
  };
}

export const mixtureCheck: CheckModule<MixtureInput> = {
  kind: "pulsar-mixture",
  read: readMixture,
  run: runMixture,
  labels: () => ({ arithmetic: "stored joint tails + direct tails", scope: "posterior weights", calibration: "cause unknown" }),
};
