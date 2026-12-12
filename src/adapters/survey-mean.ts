/**
 * Reader for mean-40000-0.checked.json (R15): fixed-mean survey response ±0.04.
 * delta = [long.lower - free.upper, long.upper - free.lower] at score_denominator (10^10).
 */
import type { CanonicalValue } from "../exact/digest.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";

export function readProfileSide(profile: ReturnType<typeof N.object>, key: string, path: string): string[] {
  const s = N.object(N.field(profile, key, path), `${path}.${key}`);
  return [N.integer(N.field(s, "lower", `${path}.${key}`), `${path}.${key}.lower`).toString(), N.integer(N.field(s, "upper", `${path}.${key}`), `${path}.${key}.upper`).toString()];
}

export function surveyMeanPayload(record: JsonValue): CanonicalValue {
  const o = N.object(record, "survey-mean");
  const p = N.object(N.field(o, "profile", "survey-mean"), "profile");
  return {
    denominator: N.positiveInteger(N.field(o, "score_denominator", "survey-mean"), "score_denominator").toString(),
    mode: "survey-mean",
    label: "Fixed mean ±0.04",
    fixed: readProfileSide(p, "long", "profile"),
    free: readProfileSide(p, "free", "profile"),
    delta: N.integerArray(N.field(p, "delta", "profile"), "profile.delta", 2).map(String),
  };
}
