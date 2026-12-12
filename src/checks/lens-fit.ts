/**
 * Lens fit witness: one model on an N x N source grid fits every row.
 *
 * Scales: data a = d_lo, b = d_hi, predictions L, U, radii R and systematic
 * floors S at 10^9; amplitudes x and shifts h at 10^10.
 * Coefficients: 0..N^2-1 source (>= 0), N^2..N^2+12 foreground (>= 0),
 * N^2+13 sky (any sign). Non-sky sum <= cap.
 * Shifts: |h_i| <= 10 * sysmult * S_i for each pixel; a contrast row k with
 * ordered pair [i, j] uses h_i - h_j (no independent contrast shift).
 * Rows: max{10 (U_r - a_r) + h_r, 10 (b_r - L_r) - h_r} <= 10 R_r.
 *
 * Predictions are stored outward bounds ("stored bounds"); this check does
 * not recompute the lens model.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import type { Trace } from "../evidence/trace.ts";
import { checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export interface LensShared {
  readonly cap: bigint;
  readonly xDenominator: bigint;
  readonly sysmult: Rational;
  readonly pairs: ReadonlyArray<readonly [number, number]>;
  readonly dLo: readonly bigint[];
  readonly dHi: readonly bigint[];
  readonly radii: readonly bigint[];
  readonly sysFloor: readonly bigint[];
}

export interface LensModel {
  readonly N: number;
  readonly x: ReadonlyArray<readonly [number, bigint]>;
  readonly predictionLo: readonly bigint[];
  readonly predictionHi: readonly bigint[];
  readonly h: readonly bigint[];
}

export const SHARED_KEYS = ["cap", "x_denominator", "sysmult", "pairs", "d_lo", "d_hi", "radii", "sys_floor"];

export function readShared(p: JsonObject): LensShared {
  const sysFloor = N.integerArray(N.field(p, "sys_floor", "payload"), "payload.sys_floor");
  const pixels = sysFloor.length;
  if (pixels < 1) fail("bad-size", "sys_floor must not be empty", "payload.sys_floor");
  sysFloor.forEach((s, i) => {
    if (s < 0n) fail("negative-value", "systematic floor must be >= 0", `payload.sys_floor[${i}]`);
  });
  const pairs = N.array(N.field(p, "pairs", "payload"), "payload.pairs").map((v, k) => {
    const path = `payload.pairs[${k}]`;
    const pair = N.array(v, path, 2);
    const i = N.index(pair[0], `${path}[0]`, pixels);
    const j = N.index(pair[1], `${path}[1]`, pixels);
    if (i === j) fail("bad-pair", "a contrast needs two different pixels", path);
    return [i, j] as const;
  });
  const rows = pixels + pairs.length;
  const dLo = N.integerArray(N.field(p, "d_lo", "payload"), "payload.d_lo", rows);
  const dHi = N.integerArray(N.field(p, "d_hi", "payload"), "payload.d_hi", rows);
  dLo.forEach((lo, r) => {
    if (lo > dHi[r]!) fail("reversed-interval", `data interval [${lo}, ${dHi[r]}] is reversed`, `payload.d_lo[${r}]`);
  });
  const radii = N.integerArray(N.field(p, "radii", "payload"), "payload.radii", rows);
  radii.forEach((r, i) => {
    if (r < 0n) fail("negative-radius", "radius must be >= 0", `payload.radii[${i}]`);
  });
  const sysmult = N.fraction(N.field(p, "sysmult", "payload"), "payload.sysmult");
  if (Q.sign(sysmult) < 0) fail("negative-value", "sysmult must be >= 0", "payload.sysmult");
  return {
    cap: N.positiveInteger(N.field(p, "cap", "payload"), "payload.cap"),
    xDenominator: N.positiveInteger(N.field(p, "x_denominator", "payload"), "payload.x_denominator"),
    sysmult,
    pairs,
    dLo,
    dHi,
    radii,
    sysFloor,
  };
}

export function readModel(v: JsonValue | undefined, path: string, shared: LensShared): LensModel {
  const o = N.object(v, path);
  N.onlyKeys(o, ["N", "x_nonzero", "prediction_lo", "prediction_hi", "systematic_h"], path);
  const grid = Number(N.positiveInteger(N.field(o, "N", path), `${path}.N`));
  if (grid > 256) fail("out-of-range", "N must be at most 256", `${path}.N`);
  const rows = shared.dLo.length;
  const predictionLo = N.integerArray(N.field(o, "prediction_lo", path), `${path}.prediction_lo`, rows);
  const predictionHi = N.integerArray(N.field(o, "prediction_hi", path), `${path}.prediction_hi`, rows);
  predictionLo.forEach((lo, r) => {
    if (lo > predictionHi[r]!) fail("reversed-interval", `prediction interval [${lo}, ${predictionHi[r]}] is reversed`, `${path}.prediction_lo[${r}]`);
  });
  return {
    N: grid,
    x: N.sparseIntegers(N.field(o, "x_nonzero", path), `${path}.x_nonzero`, grid * grid + 14),
    predictionLo,
    predictionHi,
    // One shift per pixel only. A contrast never has its own shift.
    h: N.integerArray(N.field(o, "systematic_h", path), `${path}.systematic_h`, shared.sysFloor.length),
  };
}

export interface FitSummary {
  readonly maxStat: Rational;
  readonly maxStatRow: number;
  readonly maxSys: Rational;
  readonly maxSysPixel: number;
  readonly minSlack: Rational;
  readonly nonSkySum: Rational;
  readonly sky: Rational;
}

/**
 * Check one model whose x, predictions and shifts are all multiplied by the
 * positive integer q (q = 1 for a plain fit; q = denominator of t for a mixture).
 */
export function checkFit(shared: LensShared, model: LensModel, q: bigint, failures: Failures, trace: Trace): FitSummary {
  const sky = model.N * model.N + 13;
  let nonSky = 0n;
  let skyValue = 0n;
  let negative = 0;
  for (const [i, v] of model.x) {
    if (i === sky) skyValue = v;
    else {
      if (v < 0n) negative++;
      nonSky += v;
    }
  }
  if (!trace.require(negative === 0, "nonnegative", `${model.x.length} coefficients; ${negative} negative source or foreground values`)) {
    failures.add("negative-coefficient", `${negative} source or foreground coefficient(s) are negative`);
  }
  const capLimit = shared.cap * shared.xDenominator * q;
  if (!trace.require(nonSky <= capLimit, "cap", `non-sky sum ${nonSky} <= cap ${capLimit} (scale ${q})`)) {
    failures.add("cap-exceeded", `non-sky amplitude sum ${nonSky} is above the cap ${capLimit}`);
  }

  const { sysmult } = shared;
  let sysBad = 0;
  let maxSys = Q.ZERO;
  let maxSysPixel = 0;
  shared.sysFloor.forEach((S, i) => {
    const h = model.h[i]!;
    const a = h < 0n ? -h : h;
    if (a * sysmult.d > 10n * sysmult.n * S * q) sysBad++;
    if (S > 0n) {
      const ratio = Q.rational(a, 10n * S * q);
      if (Q.gt(ratio, maxSys)) {
        maxSys = ratio;
        maxSysPixel = i;
      }
    } else if (a > 0n) {
      sysBad++;
    }
  });
  if (!trace.require(sysBad === 0, "shift-limits", `${shared.sysFloor.length} pixel shifts within 10 x ${Q.toFractionString(sysmult)} x floor; max fraction ${Q.toFractionString(maxSys)} at pixel ${maxSysPixel}`)) {
    failures.add("shift-limit", `${sysBad} pixel shift(s) exceed their systematic limit`);
  }

  const pixels = shared.sysFloor.length;
  let rowBad = 0;
  let firstBad = -1;
  let maxStat: Rational | undefined;
  let maxStatRow = 0;
  let minSlack: bigint | undefined;
  for (let r = 0; r < shared.dLo.length; r++) {
    let h: bigint;
    if (r < pixels) h = model.h[r]!;
    else {
      const [i, j] = shared.pairs[r - pixels]!;
      h = model.h[i]! - model.h[j]!;
    }
    const up = 10n * (model.predictionHi[r]! - shared.dLo[r]! * q) + h;
    const down = 10n * (shared.dHi[r]! * q - model.predictionLo[r]!) - h;
    const worst = up > down ? up : down;
    const limit = 10n * shared.radii[r]! * q;
    if (worst > limit) {
      rowBad++;
      if (firstBad < 0) firstBad = r;
    }
    const slack = limit - worst;
    if (minSlack === undefined || slack < minSlack) minSlack = slack;
    if (limit > 0n) {
      const ratio = Q.rational(worst, limit);
      if (maxStat === undefined || Q.gt(ratio, maxStat)) {
        maxStat = ratio;
        maxStatRow = r;
      }
    }
  }
  if (!trace.require(rowBad === 0, "rows", `${shared.dLo.length} rows; ${rowBad} outside their radius${firstBad >= 0 ? ` (first: row ${firstBad})` : ""}`)) {
    failures.add("row-outside-radius", `${rowBad} row(s) are outside their radius; first is row ${firstBad}`);
  }
  return {
    maxStat: maxStat ?? Q.ZERO,
    maxStatRow,
    maxSys,
    maxSysPixel,
    minSlack: Q.rational(minSlack ?? 0n, q),
    nonSkySum: Q.rational(nonSky, shared.xDenominator * q),
    sky: Q.rational(skyValue, shared.xDenominator * q),
  };
}

export function fitValues(model: LensModel, rows: number, s: FitSummary): Record<string, string> {
  return {
    N: String(model.N),
    rows: String(rows),
    max_stat: Q.toFractionString(s.maxStat),
    max_stat_row: String(s.maxStatRow),
    max_sys: Q.toFractionString(s.maxSys),
    max_sys_pixel: String(s.maxSysPixel),
    min_slack: Q.toFractionString(s.minSlack),
    non_sky_sum: Q.toFractionString(s.nonSkySum),
    sky: Q.toFractionString(s.sky),
  };
}

export function fitDisplay(s: FitSummary): Record<string, string> {
  return {
    max_stat_percent_upper: Q.formatUpper(Q.mul(s.maxStat, Q.fromInteger(100n)), 2),
    max_sys_percent_upper: Q.formatUpper(Q.mul(s.maxSys, Q.fromInteger(100n)), 2),
    min_slack_lower: Q.formatLower(Q.div(s.minSlack, Q.fromInteger(10_000_000_000n)), 10),
  };
}

export interface FitInput {
  readonly shared: LensShared;
  readonly model: LensModel;
}

export function readFit(p: JsonObject): FitInput {
  N.onlyKeys(p, [...SHARED_KEYS, "model"], "payload");
  const shared = readShared(p);
  return { shared, model: readModel(N.field(p, "model", "payload"), "payload.model", shared) };
}

export function runFit(input: FitInput, ctx: CheckContext): CheckOutcome {
  const failures = new Failures();
  const s = checkFit(input.shared, input.model, 1n, failures, ctx.trace);
  const values = fitValues(input.model, input.shared.dLo.length, s);
  const display = fitDisplay(s);
  if (failures.any) return checkFailed("Check failed: the fit witness breaks a constraint", failures.list, values, display);
  return { verdict: "fits", headline: `Fits · ${values.rows} rows on the ${input.model.N} x ${input.model.N} grid`, values, display, failures: [] };
}

export const fitCheck: CheckModule<FitInput> = {
  kind: "lens-fit",
  read: readFit,
  run: runFit,
  labels: () => ({ arithmetic: "stored bounds", scope: "not a probability", calibration: "coverage unknown" }),
};
