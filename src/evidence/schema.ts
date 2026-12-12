import type { JsonObject } from "../exact/lossless-json.ts";

export const EVIDENCE_SCHEMA = "StarcreamEvidence/v1";
export const RESULT_SCHEMA = "StarcreamVerification/v1";
/** Bump when an adapter or check changes the meaning of a payload. It is part of every request digest. */
export const ADAPTER_VERSION = "2026-12-12.2";

export const CHECK_KINDS = [
  "transport",
  "pulsar-cut",
  "pulsar-mixture",
  "lens-exclusion",
  "lens-fit",
  "lens-mixture",
  "score-difference",
  "lifted-linear",
  "pulsar-common-cut",
  "cosmo-nuisance",
  "qcd-bracket",
] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

export function isCheckKind(value: string): value is CheckKind {
  return (CHECK_KINDS as readonly string[]).includes(value);
}

/**
 * excluded        ✕ the data disagree with every allowed model (or the tables disagree)
 * fits            ✓ a witness satisfies every constraint (or the tables are compatible)
 * unresolved      ? the bound does not separate (for example equality, or d >= d_crit)
 * bound-confirmed ✓ a stored numeric bound is confirmed exactly
 * check-failed    ⚠ the proof is malformed, inconsistent or tampered
 */
export type Verdict = "excluded" | "fits" | "unresolved" | "bound-confirmed" | "check-failed";

/** Where the evidence came from. The loader sets it from pinned digests, never from the file. */
export type Origin = "pre-event" | "event" | "unpinned";

/** The four provenance fields that every verdict shows, in this fixed order. */
export interface Provenance {
  readonly arithmetic: string;
  readonly origin: string;
  readonly scope: string;
  readonly calibration: string;
}

/** Evidence ready to verify. Frozen; the payload is the strict lossless JSON tree. */
export interface ImmutableEvidence {
  readonly kind: CheckKind;
  readonly payload: JsonObject;
  readonly origin: Origin;
  /** SHA-256 of each source file's bytes, in a stable order. */
  readonly inputDigests: readonly string[];
  /** True when a deterministic tamper edit was applied after loading. */
  readonly tampered: boolean;
}

/** User-controlled settings. Values are strings so that requests stay serializable and exact. */
export interface ExactSettings {
  /** Kind-specific assumptions, for example { d: "1/10" } or { t: "1/2" }. */
  readonly assumptions?: Readonly<Record<string, string>>;
  /** Decimal places for display strings. Default 10. */
  readonly places?: number;
}
