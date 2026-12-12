/**
 * Reader for range.checked.json (R15): outer enclosure for all shared, centered responses within ±0.04.
 * profile.free and profile.long hold only lower, upper and penalty_upper.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";
import { readProfileSide } from "./survey-mean.ts";

export function surveyRangePayload(record: JsonValue): CanonicalValue {
  const o = N.object(record, "survey-range");
  const p = N.object(N.field(o, "profile", "survey-range"), "profile");
  N.onlyKeys(p, ["free", "long", "delta"], "profile");
  for (const side of ["free", "long"]) N.onlyKeys(N.object(N.field(p, side, "profile"), `profile.${side}`), ["lower", "upper", "penalty_upper"], `profile.${side}`);
  return {
    denominator: N.positiveInteger(N.field(o, "score_denominator", "survey-range"), "score_denominator").toString(),
    mode: "survey-range",
    label: "All shared, centered responses ±0.04",
    fixed: readProfileSide(p, "long", "profile"),
    free: readProfileSide(p, "free", "profile"),
    delta: N.integerArray(N.field(p, "delta", "profile"), "profile.delta", 2).map(String),
  };
}
