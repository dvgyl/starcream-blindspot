/**
 * Reader for lensing-localization.json: three-cell localization ("Cover 3 edge cells").
 * The control is permitted only at N = 28. The record pins the digest of
 * lensing-research.json, which the caller must pass.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";

export const LOCALIZATION_GRID = 28n;

export function lensLocalizationPayload(localization: JsonValue, researchSha256: string, index = 0): CanonicalValue {
  const o = N.object(localization, "lensing-localization");
  if (N.string(N.field(o, "reference_sha256", "lensing-localization"), "reference_sha256") !== researchSha256) {
    fail("reference-mismatch", "reference_sha256 does not match the lensing-research digest");
  }
  const path = `additional_projections[${index}]`;
  const p = N.object(N.array(N.field(o, "additional_projections", "lensing-localization"), "additional_projections")[index], path);
  const grid = N.positiveInteger(N.field(p, "N", path), `${path}.N`);
  if (grid !== LOCALIZATION_GRID) fail("not-permitted", `the three-cell control is permitted only at N = 28, got N = ${grid}`, `${path}.N`);
  const indicesValue = N.field(p, "indices", path);
  const indices = indicesValue === "outermost ring" ? "outermost ring" : N.integerArray(indicesValue, `${path}.indices`).map(String);
  const int = (key: string): string => N.integer(N.field(p, key, path), `${path}.${key}`).toString();
  return {
    N: grid.toString(),
    cap: N.positiveInteger(N.field(o, "cap", "lensing-localization"), "cap").toString(),
    n_pixels: int("n_pixels"),
    weights: N.array(N.field(p, "w_nonzero_dense_order", path), `${path}.w_nonzero_dense_order`).map((v, k) => N.integerArray(v, `${path}.w_nonzero_dense_order[${k}]`, 2).map(String)),
    projected_data: int("projected_data"),
    stat: int("stat"),
    systematic: int("systematic"),
    numerical: int("numerical"),
    sysmult: int("sysmult"),
    net: int("net"),
    targets: { indices, max_inside: int("max_inside"), max_other: int("max_other"), divisor: int("divisor") },
  };
}
