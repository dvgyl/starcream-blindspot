/**
 * Lens exclusion by one weighted projection (capped exclusions and the
 * three-cell localization).
 *
 * The pixel weights sum to zero, so a constant sky cancels. With
 *   D = projected_data - stat - sysmult * systematic - numerical
 * and every non-sky amplitude >= 0 with total at most `cap`:
 *   no target cells:  gap = D - cap * max(0, max_projection)      (> 0 excludes every model)
 *   target cells:     gap = D - cap * c,  c = max(0, max_other),  divisor = max_inside - c
 *                     the target amplitudes must sum to at least gap / divisor;
 *                     covering the targets (forcing them to zero) excludes the model when gap > 0.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

/** Pixel rows are 0..n_pixels-1; the eight contrasts are rows 588..595 on every mask. */
export const CONTRAST_BASE = 588;
export const CONTRAST_COUNT = 8;

export interface ExclusionTargets {
  readonly indices: readonly number[] | "outermost ring";
  readonly maxInside: bigint;
  readonly maxOther: bigint;
  readonly divisor: bigint;
}

export interface ExclusionInput {
  readonly N: number;
  readonly cap: bigint;
  readonly nPixels: number;
  readonly weights: ReadonlyArray<readonly [number, bigint]>;
  readonly projectionUpper: readonly bigint[] | undefined;
  readonly maxProjection: bigint | undefined;
  readonly projectedData: bigint;
  readonly stat: bigint;
  readonly systematic: bigint;
  readonly numerical: bigint;
  readonly sysmult: bigint;
  readonly net: bigint;
  readonly targets: ExclusionTargets | undefined;
}

const KEYS = ["N", "cap", "n_pixels", "weights", "projection_upper", "max_projection", "projected_data", "stat", "systematic", "numerical", "sysmult", "net", "targets"];

export function readExclusion(p: JsonObject): ExclusionInput {
  N.onlyKeys(p, KEYS, "payload");
  const grid = Number(N.positiveInteger(N.field(p, "N", "payload"), "payload.N"));
  if (grid > 256) fail("out-of-range", "N must be at most 256", "payload.N");
  const nPixels = Number(N.positiveInteger(N.field(p, "n_pixels", "payload"), "payload.n_pixels"));
  if (nPixels > CONTRAST_BASE) fail("out-of-range", `n_pixels must be at most ${CONTRAST_BASE}`, "payload.n_pixels");
  const weights = N.sparseIntegers(N.field(p, "weights", "payload"), "payload.weights", CONTRAST_BASE + CONTRAST_COUNT);
  for (const [i] of weights) {
    if (i >= nPixels && i < CONTRAST_BASE) fail("index-out-of-range", `weight index ${i} is not a measured pixel or a contrast`, "payload.weights");
  }
  const projectionValue = N.optional(p, "projection_upper");
  const projectionUpper = projectionValue === undefined ? undefined : N.integerArray(projectionValue, "payload.projection_upper", grid * grid + 13);
  const maxValue = N.optional(p, "max_projection");
  const targetsValue = N.optional(p, "targets");
  let targets: ExclusionTargets | undefined;
  if (targetsValue !== undefined) {
    const t = N.object(targetsValue, "payload.targets");
    N.onlyKeys(t, ["indices", "max_inside", "max_other", "divisor"], "payload.targets");
    const iv = N.field(t, "indices", "payload.targets");
    const indices = iv === "outermost ring" ? "outermost ring" : N.array(iv, "payload.targets.indices").map((v, i) => N.index(v, `payload.targets.indices[${i}]`, grid * grid));
    targets = {
      indices,
      maxInside: N.integer(N.field(t, "max_inside", "payload.targets"), "payload.targets.max_inside"),
      maxOther: N.integer(N.field(t, "max_other", "payload.targets"), "payload.targets.max_other"),
      divisor: N.integer(N.field(t, "divisor", "payload.targets"), "payload.targets.divisor"),
    };
  }
  if (targets === undefined && maxValue === undefined && projectionUpper === undefined) {
    fail("missing-field", "need max_projection, projection_upper or targets", "payload");
  }
  return {
    N: grid,
    cap: N.positiveInteger(N.field(p, "cap", "payload"), "payload.cap"),
    nPixels,
    weights,
    projectionUpper,
    maxProjection: maxValue === undefined ? undefined : N.integer(maxValue, "payload.max_projection"),
    projectedData: N.integer(N.field(p, "projected_data", "payload"), "payload.projected_data"),
    stat: N.nonNegativeInteger(N.field(p, "stat", "payload"), "payload.stat"),
    systematic: N.nonNegativeInteger(N.field(p, "systematic", "payload"), "payload.systematic"),
    numerical: N.nonNegativeInteger(N.field(p, "numerical", "payload"), "payload.numerical"),
    sysmult: N.nonNegativeInteger(N.field(p, "sysmult", "payload"), "payload.sysmult"),
    net: N.integer(N.field(p, "net", "payload"), "payload.net"),
    targets,
  };
}

export function runExclusion(input: ExclusionInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const values: Record<string, string> = { N: String(input.N) };

  const pixelSum = input.weights.filter(([i]) => i < CONTRAST_BASE).reduce((s, [, w]) => s + w, 0n);
  values.pixel_weight_sum = pixelSum.toString();
  if (!trace.require(pixelSum === 0n, "sky-cancels", `direct-pixel weights sum to ${pixelSum}`)) {
    failures.add("sky-does-not-cancel", `direct-pixel weights sum to ${pixelSum}, not 0; a constant sky would not cancel`);
  }

  const D = input.projectedData - input.stat - input.sysmult * input.systematic - input.numerical;
  values.D = D.toString();
  trace.pass("margin", `D = ${input.projectedData} - ${input.stat} - ${input.sysmult} x ${input.systematic} - ${input.numerical} = ${D}`);

  let c: bigint;
  if (input.targets === undefined) {
    let maxProjection = input.maxProjection;
    if (input.projectionUpper !== undefined) {
      const recomputed = input.projectionUpper.reduce((m, v) => (v > m ? v : m));
      if (maxProjection !== undefined && maxProjection !== recomputed) {
        failures.add("max-projection-mismatch", `stored max_projection ${maxProjection} differs from the recomputed maximum ${recomputed}`, trace);
      }
      maxProjection = recomputed;
      trace.pass("max-projection", `maximum over ${input.projectionUpper.length} non-sky columns = ${recomputed}`);
    }
    c = maxProjection! > 0n ? maxProjection! : 0n;
    values.max_projection = maxProjection!.toString();
  } else {
    const t = input.targets;
    c = t.maxOther > 0n ? t.maxOther : 0n;
    const divisor = t.maxInside - c;
    values.max_inside = t.maxInside.toString();
    values.max_other = t.maxOther.toString();
    values.divisor = divisor.toString();
    if (!trace.require(divisor === t.divisor, "divisor", `divisor = max_inside - max(0, max_other) = ${t.maxInside} - ${c} = ${divisor}; stored ${t.divisor}`)) {
      failures.add("divisor-mismatch", `recomputed divisor ${divisor} differs from stored ${t.divisor}`);
    }
    if (divisor <= 0n) failures.add("bad-divisor", "max_inside must be above max(0, max_other)", trace);
  }

  const M = input.cap * c;
  const gap = D - M;
  values.M = M.toString();
  values.gap = gap.toString();
  if (!trace.require(gap === input.net, "gap", `gap = D - ${input.cap} x ${c} = ${D} - ${M} = ${gap}; stored net ${input.net}`)) {
    failures.add("net-mismatch", `recomputed gap ${gap} differs from stored net ${input.net}`);
  }
  const display: Record<string, string> = { gap_lower: Q.formatLower(Q.rational(gap, 1_000_000_000n), 9) };
  if (input.targets !== undefined && gap > 0n && input.targets.maxInside - c > 0n) {
    const required = Q.rational(gap, input.targets.maxInside - c);
    values.required_target_sum = Q.toFractionString(required);
    display.required_target_sum_lower = Q.formatLower(required, 5);
  }

  if (failures.any) return checkFailed("Check failed: the exclusion witness does not match its stored bounds", failures.list, values, display);
  if (gap <= 0n) {
    return { verdict: "unresolved", headline: gap === 0n ? "Unresolved: the margin is exactly zero" : "Unresolved: this witness does not exclude the model", values, display, failures: [] };
  }
  if (input.targets !== undefined) {
    return { verdict: "excluded", headline: `Excluded when the target cells are covered (gap ${display.gap_lower}); uncovered, they must carry at least ${display.required_target_sum_lower} of the amplitude`, values, display, failures: [] };
  }
  return { verdict: "excluded", headline: `Excluded: no permitted model on the ${input.N} x ${input.N} grid fits (gap ${display.gap_lower})`, values, display, failures: [] };
}

export const exclusionCheck: CheckModule<ExclusionInput> = {
  kind: "lens-exclusion",
  read: readExclusion,
  run: runExclusion,
  labels: () => ({ arithmetic: "stored bounds", scope: "not a probability", calibration: "coverage unknown" }),
};
