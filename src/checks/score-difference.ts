/**
 * Score-interval difference (Case 3).
 *
 * Given enclosures fixed = [F_lo, F_hi] and free = [G_lo, G_hi] of two
 * minimum scores at scale D, the difference must be stored exactly as
 *   delta = [F_lo - G_hi, F_hi - G_lo].
 * R2 survey-response records use D = 10^12; R15 survey-mean and survey-range use 10^10.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

type Pair = readonly [bigint, bigint];

export const SCORE_MODES = ["survey-response", "survey-mean", "survey-range"] as const;
export type ScoreMode = (typeof SCORE_MODES)[number];

export interface ScoreInput {
  readonly denominator: bigint;
  readonly mode: ScoreMode;
  readonly label: string;
  readonly fixed: Pair;
  readonly free: Pair;
  readonly delta: Pair;
  readonly fixedIsFree: boolean | undefined;
  readonly freeIsFree: boolean | undefined;
}

export function readScore(p: JsonObject): ScoreInput {
  N.onlyKeys(p, ["denominator", "mode", "label", "fixed", "free", "delta", "fixed_is_free", "free_is_free"], "payload");
  const mode = N.string(N.field(p, "mode", "payload"), "payload.mode");
  if (!(SCORE_MODES as readonly string[]).includes(mode)) fail("bad-mode", `mode must be one of ${SCORE_MODES.join(", ")}`, "payload.mode");
  const flag = (key: string): boolean | undefined => {
    const v = N.optional(p, key);
    return v === undefined ? undefined : N.boolean(v, `payload.${key}`);
  };
  return {
    denominator: N.positiveInteger(N.field(p, "denominator", "payload"), "payload.denominator"),
    mode: mode as ScoreMode,
    label: N.string(N.field(p, "label", "payload"), "payload.label"),
    fixed: N.integerInterval(N.field(p, "fixed", "payload"), "payload.fixed"),
    free: N.integerInterval(N.field(p, "free", "payload"), "payload.free"),
    delta: N.integerInterval(N.field(p, "delta", "payload"), "payload.delta"),
    fixedIsFree: flag("fixed_is_free"),
    freeIsFree: flag("free_is_free"),
  };
}

export function runScore(input: ScoreInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  if (input.fixedIsFree !== undefined && input.fixedIsFree !== false) failures.add("bad-flag", "the fixed profile must have free === false", trace);
  if (input.freeIsFree !== undefined && input.freeIsFree !== true) failures.add("bad-flag", "the free profile must have free === true", trace);
  const lo = input.fixed[0] - input.free[1];
  const hi = input.fixed[1] - input.free[0];
  const ok = lo === input.delta[0] && hi === input.delta[1];
  if (!trace.require(ok, "difference", `[${input.fixed[0]} - ${input.free[1]}, ${input.fixed[1]} - ${input.free[0]}] = [${lo}, ${hi}]; stored [${input.delta[0]}, ${input.delta[1]}]`)) {
    failures.add("delta-mismatch", `recomputed difference [${lo}, ${hi}] differs from stored [${input.delta[0]}, ${input.delta[1]}]`);
  }
  const D = input.denominator;
  const values = { delta_lower: lo.toString(), delta_upper: hi.toString(), denominator: D.toString() };
  const display = {
    delta_lower_2: Q.formatLower(Q.rational(lo, D), 2),
    delta_upper_2: Q.formatUpper(Q.rational(hi, D), 2),
    delta_lower_5: Q.formatLower(Q.rational(lo, D), 5),
    delta_upper_5: Q.formatUpper(Q.rational(hi, D), 5),
  };
  if (failures.any) return checkFailed("Check failed: the stored score difference does not match", failures.list, values, display);
  return { verdict: "bound-confirmed", headline: `${input.label}: Δχ² in [${display.delta_lower_2}, ${display.delta_upper_2}]`, values, display, failures: [] };
}

export const scoreCheck: CheckModule<ScoreInput> = {
  kind: "score-difference",
  read: readScore,
  run: runScore,
  labels: () => ({ arithmetic: "stored bounds", scope: "not a probability", calibration: "coverage unknown" }),
};
