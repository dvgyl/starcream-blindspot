/**
 * Reader for lensing-research.json (COSJ100018+022138, F277W, stress test).
 *
 * Scales: signals, radii, predictions and floors at 10^9; weights and shifts at 10^10.
 * capped_exclusions[k].w is dense over 140 pixels followed by 8 contrasts.
 * dense holds 588 pixel rows followed by the same 8 contrasts (596 rows).
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";
import { CONTRAST_BASE, CONTRAST_COUNT } from "../checks/lens-exclusion.ts";

/** Non-sky amplitude cap used by every lens record (conventions: "at most 32"). */
export const LENS_CAP = "32";
/** Systematic multiplier for the stress-test fits (s = 1). */
export const LENS_SYSMULT = "1";

const text = (values: readonly bigint[]): string[] => values.map((v) => v.toString());

function root(research: JsonValue): JsonObject {
  return N.object(research, "lensing-research");
}

export function readPairs(research: JsonValue): Array<[string, string]> {
  const geometry = N.object(N.field(root(research), "geometry", "lensing-research"), "lensing-research.geometry");
  return N.array(N.field(geometry, "pairs", "geometry"), "geometry.pairs").map((v, k) => {
    const [i, j] = N.integerArray(v, `geometry.pairs[${k}]`, 2) as [bigint, bigint];
    return [i.toString(), j.toString()];
  });
}

/** capped_exclusions[index] as a lens-exclusion payload (N = 26 for index 2). */
export function lensExclusionPayload(research: JsonValue, index = 2): CanonicalValue {
  const list = N.array(N.field(root(research), "capped_exclusions", "lensing-research"), "capped_exclusions");
  const path = `capped_exclusions[${index}]`;
  const c = N.object(list[index], path);
  const w = N.integerArray(N.field(c, "w", path), `${path}.w`);
  const nPixels = w.length - CONTRAST_COUNT;
  if (nPixels < 1) fail("bad-size", "weight vector is too short", `${path}.w`);
  const weights = w.flatMap((value, k) => (value === 0n ? [] : [[String(k < nPixels ? k : CONTRAST_BASE + (k - nPixels)), value.toString()]]));
  return {
    N: N.positiveInteger(N.field(c, "N", path), `${path}.N`).toString(),
    cap: N.positiveInteger(N.field(c, "cap", path), `${path}.cap`).toString(),
    n_pixels: String(nPixels),
    weights,
    projection_upper: text(N.integerArray(N.field(c, "projection_upper", path), `${path}.projection_upper`)),
    max_projection: N.integer(N.field(c, "max_projection", path), `${path}.max_projection`).toString(),
    projected_data: N.integer(N.field(c, "projected_data", path), `${path}.projected_data`).toString(),
    stat: N.integer(N.field(c, "stat", path), `${path}.stat`).toString(),
    systematic: N.integer(N.field(c, "systematic", path), `${path}.systematic`).toString(),
    numerical: N.integer(N.field(c, "numerical", path), `${path}.numerical`).toString(),
    sysmult: N.integer(N.field(c, "sysmult", path), `${path}.sysmult`).toString(),
    net: N.integer(N.field(c, "net", path), `${path}.net`).toString(),
  };
}

function sharedFields(research: JsonValue): { [key: string]: CanonicalValue } {
  const dense = N.object(N.field(root(research), "dense", "lensing-research"), "dense");
  return {
    cap: LENS_CAP,
    sysmult: LENS_SYSMULT,
    pairs: readPairs(research),
    d_lo: text(N.integerArray(N.field(dense, "d_lo", "dense"), "dense.d_lo")),
    d_hi: text(N.integerArray(N.field(dense, "d_hi", "dense"), "dense.d_hi")),
    radii: text(N.integerArray(N.field(dense, "radii", "dense"), "dense.radii")),
    sys_floor: text(N.integerArray(N.field(dense, "sys_floor", "dense"), "dense.sys_floor")),
  };
}

function denseResult(research: JsonValue, index: number): { model: CanonicalValue; xDenominator: string } {
  const dense = N.object(N.field(root(research), "dense", "lensing-research"), "dense");
  const path = `dense.results[${index}]`;
  const r = N.object(N.array(N.field(dense, "results", "dense"), "dense.results")[index], path);
  const grid = N.positiveInteger(N.field(r, "N", path), `${path}.N`);
  return {
    xDenominator: N.positiveInteger(N.field(r, "x_denominator", path), `${path}.x_denominator`).toString(),
    model: {
      N: grid.toString(),
      x_nonzero: N.array(N.field(r, "x_nonzero", path), `${path}.x_nonzero`).map((v, k) => text(N.integerArray(v, `${path}.x_nonzero[${k}]`, 2))),
      prediction_lo: text(N.integerArray(N.field(r, "prediction_lo", path), `${path}.prediction_lo`)),
      prediction_hi: text(N.integerArray(N.field(r, "prediction_hi", path), `${path}.prediction_hi`)),
      systematic_h: text(N.integerArray(N.field(r, "systematic_h", path), `${path}.systematic_h`)),
    },
  };
}

/** dense.results[index] as a lens-fit payload (index 4 is N = 28, index 3 is N = 30). */
export function lensFitPayload(research: JsonValue, index: number): CanonicalValue {
  const { model, xDenominator } = denseResult(research, index);
  return { ...sharedFields(research), x_denominator: xDenominator, model };
}

/** Padded convex mixture of dense.results[inner] (N) and dense.results[outer] (N + 2). */
export function lensMixturePayload(research: JsonValue, inner = 4, outer = 3): CanonicalValue {
  const a = denseResult(research, inner);
  const b = denseResult(research, outer);
  if (a.xDenominator !== b.xDenominator) fail("reference-mismatch", "the two fits use different x denominators");
  return { ...sharedFields(research), x_denominator: a.xDenominator, inner: a.model, outer: b.model };
}
