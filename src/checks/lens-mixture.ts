/**
 * Padded convex mixture of two lens fits.
 *
 * The inner model lives on an N x N grid and the outer model on (N+2) x (N+2).
 * Pad the inner model with a ring of zeros: source (i, j) -> (i+1, j+1),
 * foreground N^2+k -> (N+2)^2+k, sky N^2+13 -> (N+2)^2+13. Then
 *   x(t) = (1 - t) pad(x_inner) + t x_outer, with predictions and shifts mixed the same way,
 * and every row is checked again in exact arithmetic (scaled by the denominator of t).
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { checkFit, fitDisplay, fitValues, readModel, readShared, SHARED_KEYS } from "./lens-fit.ts";
import type { LensModel, LensShared } from "./lens-fit.ts";
import { assumption, checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export interface MixtureFitInput {
  readonly shared: LensShared;
  readonly inner: LensModel;
  readonly outer: LensModel;
}

export function readLensMixture(p: JsonObject): MixtureFitInput {
  N.onlyKeys(p, [...SHARED_KEYS, "inner", "outer"], "payload");
  const shared = readShared(p);
  const inner = readModel(N.field(p, "inner", "payload"), "payload.inner", shared);
  const outer = readModel(N.field(p, "outer", "payload"), "payload.outer", shared);
  if (outer.N !== inner.N + 2) fail("bad-grid", `outer N must be inner N + 2 (${inner.N + 2}), got ${outer.N}`, "payload.outer.N");
  return { shared, inner, outer };
}

/** Map an inner coefficient index to the padded outer grid. */
export function padIndex(index: number, inner: number): number {
  const outer = inner + 2;
  if (index < inner * inner) {
    const row = Math.floor(index / inner);
    const col = index % inner;
    return (row + 1) * outer + (col + 1);
  }
  return index - inner * inner + outer * outer;
}

/** The mixed model, with every value multiplied by q where t = p / q. */
export function mixModels(inner: LensModel, outer: LensModel, p: bigint, q: bigint): LensModel {
  const coefficients = new Map<number, bigint>();
  for (const [i, v] of inner.x) coefficients.set(padIndex(i, inner.N), (q - p) * v);
  for (const [i, v] of outer.x) coefficients.set(i, (coefficients.get(i) ?? 0n) + p * v);
  const x = [...coefficients.entries()].filter(([, v]) => v !== 0n).sort((a, b) => a[0] - b[0]);
  const mix = (a: readonly bigint[], b: readonly bigint[]): bigint[] => a.map((v, r) => (q - p) * v + p * b[r]!);
  return {
    N: outer.N,
    x,
    predictionLo: mix(inner.predictionLo, outer.predictionLo),
    predictionHi: mix(inner.predictionHi, outer.predictionHi),
    h: mix(inner.h, outer.h),
  };
}

export function runLensMixture(input: MixtureFitInput, ctx: CheckContext): CheckOutcome {
  const tText = assumption(ctx, "t") ?? "1/2";
  const t = N.exactNumber(tText, "assumptions.t");
  if (Q.sign(t) < 0 || Q.gt(t, Q.ONE)) fail("out-of-range", "t must be in [0, 1]", "assumptions.t");
  const failures = new Failures();
  ctx.trace.pass("mixture", `t = ${Q.toFractionString(t)}; inner ${input.inner.N} x ${input.inner.N} padded into ${input.outer.N} x ${input.outer.N}`);
  const mixed = mixModels(input.inner, input.outer, t.n, t.d);
  const s = checkFit(input.shared, mixed, t.d, failures, ctx.trace);
  const values: Record<string, string> = { ...fitValues(mixed, input.shared.dLo.length, s), t: Q.toFractionString(t) };
  const display = fitDisplay(s);
  if (failures.any) return checkFailed(`Check failed: the mixture at t = ${values.t} breaks a constraint`, failures.list, values, display);
  return { verdict: "fits", headline: `Fits · mixture at t = ${values.t} passes ${values.rows} rows`, values, display, failures: [] };
}

export const lensMixtureCheck: CheckModule<MixtureFitInput> = {
  kind: "lens-mixture",
  read: readLensMixture,
  run: runLensMixture,
  labels: () => ({ arithmetic: "stored bounds", scope: "not a probability", calibration: "coverage unknown" }),
};
