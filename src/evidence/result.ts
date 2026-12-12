import type { CanonicalValue } from "../exact/digest.ts";
import { RESULT_SCHEMA } from "./schema.ts";
import type { CheckKind, Origin, Provenance, Verdict } from "./schema.ts";
import type { TraceStep } from "./trace.ts";

export interface Failure {
  readonly code: string;
  readonly message: string;
}

export interface VerificationResult {
  readonly schema: typeof RESULT_SCHEMA;
  readonly kind: CheckKind | "unknown";
  readonly verdict: Verdict;
  /** Plain-language one-line result, for example "At least 4.1623859519% cannot match". */
  readonly headline: string;
  /** Exact values as canonical strings: integers "123", rationals "n/d". The Python verifier reproduces these. */
  readonly values: Readonly<Record<string, string>>;
  /** Rounded display strings (lower bounds rounded down, upper bounds rounded up). */
  readonly display: Readonly<Record<string, string>>;
  readonly failures: readonly Failure[];
  readonly trace: readonly TraceStep[];
  readonly provenance: Provenance;
  readonly tampered: boolean;
  /** SHA-256 of the canonical payload that was verified. */
  readonly payloadDigest: string;
}

export const VERDICT_LABELS: Readonly<Record<Verdict, string>> = {
  excluded: "✕ Excluded / Disagrees",
  fits: "✓ Fits / Compatible",
  unresolved: "? Unresolved",
  "bound-confirmed": "✓ Bound confirmed",
  "check-failed": "⚠ Check failed",
};

export const ORIGIN_LABELS: Readonly<Record<Origin, string>> = {
  "pre-event": "pre-event data",
  event: "computed at the event",
  unpinned: "unpinned file",
};

/** The one-line metadata text: "Checked in your browser · arithmetic · origin · scope · calibration". */
export function metadataLine(p: Provenance, where = "Checked in your browser"): string {
  return [where, p.arithmetic, p.origin, p.scope, p.calibration].join(" · ");
}

/** The subset of a result that the Python verifier must reproduce byte for byte. */
export function parityView(r: VerificationResult): CanonicalValue {
  return { kind: r.kind, verdict: r.verdict, values: r.values };
}

/** A result for input that could not be read at all. */
export function unreadableResult(message: string, code: string, origin: Origin = "unpinned"): VerificationResult {
  return Object.freeze({
    schema: RESULT_SCHEMA,
    kind: "unknown",
    verdict: "check-failed",
    headline: `Check failed: ${message}`,
    values: Object.freeze({}),
    display: Object.freeze({}),
    failures: Object.freeze([Object.freeze({ code, message })]),
    trace: Object.freeze([]),
    provenance: Object.freeze({ arithmetic: "not run", origin: ORIGIN_LABELS[origin], scope: "not a probability", calibration: "not checked" }),
    tampered: false,
    payloadDigest: "",
  });
}
