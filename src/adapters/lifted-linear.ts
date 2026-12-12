/**
 * Adapter for standalone lifted-linear certificates, for example new
 * certificates from event research tracks.
 *
 * Accepted certificate file:
 *   { "format": "lifted-linear/v1", "certificate": "feasible" | "infeasible" | "lower" | "distance",
 *     "variables": n, "rows": [{ "terms": [[i, "a"], ...], "rhs": "b", "sense": "le" | "eq" }, ...],
 *     ...kind-specific fields (see src/checks/lifted-linear.ts) }
 * Numbers are exact: decimal strings ("0.25"), fractions ("1/4") or JSON integers.
 * The adapter only removes "format" and checks the payload with the strict reader.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import { readLifted } from "../checks/lifted-linear.ts";
import * as N from "../evidence/normalize.ts";

export const LIFTED_FORMAT = "lifted-linear/v1";

export function liftedLinearPayload(certificate: JsonValue): CanonicalValue {
  const o = N.object(certificate, "certificate");
  const format = N.string(N.field(o, "format", "certificate"), "certificate.format");
  if (format !== LIFTED_FORMAT) fail("bad-format", `expected format ${LIFTED_FORMAT}, got ${JSON.stringify(format)}`, "certificate.format");
  const payload = Object.create(null) as Record<string, JsonValue>;
  for (const key of Object.keys(o)) {
    if (key !== "format") Object.defineProperty(payload, key, { value: o[key], enumerable: true });
  }
  readLifted(payload); // reject malformed certificates at the boundary
  return payload as CanonicalValue;
}
