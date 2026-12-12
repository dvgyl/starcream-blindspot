/**
 * Reader for transverse-response.json (R2): Δχ² intervals at scale denominators.score (10^12).
 * profiles[7] single redshift, profiles[11] fixed uniform ±0.04, profiles[4] adjustable ±0.04.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";

export const SURVEY_PROFILES = {
  point: { index: 7, label: "Single redshift" },
  uniform: { index: 11, label: "Fixed uniform ±0.04" },
  adjustable: { index: 4, label: "Adjustable ±0.04" },
} as const;

export type SurveyProfile = keyof typeof SURVEY_PROFILES;

export function surveyResponsePayload(record: JsonValue, profile: SurveyProfile): CanonicalValue {
  const o = N.object(record, "transverse-response");
  const denominators = N.object(N.field(o, "denominators", "transverse-response"), "denominators");
  const { index, label } = SURVEY_PROFILES[profile];
  const path = `profiles[${index}]`;
  const p = N.object(N.array(N.field(o, "profiles", "transverse-response"), "profiles")[index], path);
  const side = (key: string): { interval: string[]; free: boolean } => {
    const s = N.object(N.field(p, key, path), `${path}.${key}`);
    return {
      interval: [N.integer(N.field(s, "floor", `${path}.${key}`), `${path}.${key}.floor`).toString(), N.integer(N.field(s, "ceiling", `${path}.${key}`), `${path}.${key}.ceiling`).toString()],
      free: N.boolean(N.field(s, "free", `${path}.${key}`), `${path}.${key}.free`),
    };
  };
  const fixed = side("fixed");
  const free = side("free");
  return {
    denominator: N.positiveInteger(N.field(denominators, "score", "denominators"), "denominators.score").toString(),
    mode: "survey-response",
    label,
    fixed: fixed.interval,
    free: free.interval,
    delta: N.integerArray(N.field(p, "delta_chi2", path), `${path}.delta_chi2`, 2).map(String),
    fixed_is_free: fixed.free,
    free_is_free: free.free,
  };
}
