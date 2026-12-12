/**
 * The single verification entry point. The Web Worker and the Node CLI both
 * call verify(). It is pure: no DOM, WebGL, clock or network access, and it
 * never throws for bad input (bad input gives a "check-failed" result).
 */
import { digestCanonical } from "../exact/digest.ts";
import { ExactError } from "../exact/errors.ts";
import { ORIGIN_LABELS } from "../evidence/result.ts";
import type { VerificationResult } from "../evidence/result.ts";
import { RESULT_SCHEMA } from "../evidence/schema.ts";
import type { CheckKind, ExactSettings, ImmutableEvidence } from "../evidence/schema.ts";
import { Trace } from "../evidence/trace.ts";
import { commonCutCheck } from "./pulsar-common-cut.ts";
import { nuisanceCheck } from "./cosmo-nuisance.ts";
import { qcdCheck } from "./qcd-bracket.ts";
import { exclusionCheck } from "./lens-exclusion.ts";
import { fitCheck } from "./lens-fit.ts";
import { lensMixtureCheck } from "./lens-mixture.ts";
import { liftedCheck } from "./lifted-linear.ts";
import { cutCheck } from "./pulsar-cut.ts";
import { mixtureCheck } from "./pulsar-mixture.ts";
import { scoreCheck } from "./score-difference.ts";
import { transportCheck } from "./transport.ts";
import type { CheckLabels, CheckModule } from "./types.ts";

const REGISTRY: { readonly [K in CheckKind]: CheckModule<never> } = {
  transport: transportCheck as CheckModule<never>,
  "pulsar-cut": cutCheck as CheckModule<never>,
  "pulsar-mixture": mixtureCheck as CheckModule<never>,
  "lens-exclusion": exclusionCheck as CheckModule<never>,
  "lens-fit": fitCheck as CheckModule<never>,
  "lens-mixture": lensMixtureCheck as CheckModule<never>,
  "score-difference": scoreCheck as CheckModule<never>,
  "lifted-linear": liftedCheck as CheckModule<never>,
  "pulsar-common-cut": commonCutCheck as CheckModule<never>,
  "cosmo-nuisance": nuisanceCheck as CheckModule<never>,
  "qcd-bracket": qcdCheck as CheckModule<never>,
};

/** Labels shown when the payload cannot be read. Scope never depends on the file. */
const FALLBACK_LABELS: { readonly [K in CheckKind]: Omit<CheckLabels, "arithmetic"> } = {
  transport: { scope: "weights as given", calibration: "not checked" },
  "pulsar-cut": { scope: "posterior weights", calibration: "cause unknown" },
  "pulsar-mixture": { scope: "posterior weights", calibration: "cause unknown" },
  "lens-exclusion": { scope: "not a probability", calibration: "coverage unknown" },
  "lens-fit": { scope: "not a probability", calibration: "coverage unknown" },
  "lens-mixture": { scope: "not a probability", calibration: "coverage unknown" },
  "score-difference": { scope: "not a probability", calibration: "coverage unknown" },
  "lifted-linear": { scope: "not a probability", calibration: "coverage unknown" },
  "pulsar-common-cut": { scope: "posterior weights", calibration: "cause unknown" },
  "cosmo-nuisance": { scope: "chi2 comparison, not a probability", calibration: "no sigma level" },
  "qcd-bracket": { scope: "conditional bracket, not a probability", calibration: "no confidence level" },
};

export const DEFAULT_PLACES = 10;

function normalizeSettings(settings: ExactSettings): { assumptions: Readonly<Record<string, string>>; places: number } {
  const places = settings.places ?? DEFAULT_PLACES;
  if (!Number.isSafeInteger(places) || places < 0 || places > 40) throw new ExactError("bad-settings", "places must be an integer in 0..40");
  const assumptions: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(settings.assumptions ?? {})) {
    if (typeof value !== "string") throw new ExactError("bad-settings", `assumption ${key} must be a string`);
    assumptions[key] = value;
  }
  return { assumptions: Object.freeze(assumptions), places };
}

export function verify(input: ImmutableEvidence, settings: ExactSettings = {}): VerificationResult {
  const module = REGISTRY[input.kind];
  const trace = new Trace();
  const origin = ORIGIN_LABELS[input.origin];
  let payloadDigest = "";
  let labels: CheckLabels = { arithmetic: "not run", ...FALLBACK_LABELS[input.kind] };
  try {
    payloadDigest = digestCanonical(input.payload);
    const ctx = { trace, ...normalizeSettings(settings) };
    const parsed = module.read(input.payload);
    labels = module.labels(parsed, input.origin);
    if (input.tampered) trace.failStep("tampered", "a deterministic tamper edit was applied to this evidence");
    const outcome = module.run(parsed, ctx);
    return freezeResult({
      schema: RESULT_SCHEMA,
      kind: input.kind,
      verdict: outcome.verdict,
      headline: outcome.headline,
      values: outcome.values,
      display: outcome.display,
      failures: outcome.failures,
      trace: trace.freeze(),
      provenance: { arithmetic: labels.arithmetic, origin, scope: labels.scope, calibration: labels.calibration },
      tampered: input.tampered,
      payloadDigest,
    });
  } catch (error) {
    const known = error instanceof ExactError;
    const code = known ? error.code : "internal-error";
    const message = known ? error.message : `unexpected error: ${error instanceof Error ? error.message : String(error)}`;
    trace.failStep(code, message);
    return freezeResult({
      schema: RESULT_SCHEMA,
      kind: input.kind,
      verdict: "check-failed",
      headline: `Check failed: ${message}`,
      values: {},
      display: {},
      failures: [{ code, message }],
      trace: trace.freeze(),
      provenance: { arithmetic: labels.arithmetic, origin, scope: labels.scope, calibration: labels.calibration },
      tampered: input.tampered,
      payloadDigest,
    });
  }
}

function freezeResult(r: VerificationResult): VerificationResult {
  return Object.freeze({
    ...r,
    values: Object.freeze({ ...r.values }),
    display: Object.freeze({ ...r.display }),
    failures: Object.freeze(r.failures.map((f) => Object.freeze({ ...f }))),
    provenance: Object.freeze({ ...r.provenance }),
  });
}

export { REGISTRY as CHECKS };
