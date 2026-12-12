import { readFileSync } from "node:fs";
import { join } from "node:path";
import { verify } from "../src/checks/index.ts";
import { canonicalJson, sha256Hex, utf8 } from "../src/exact/digest.ts";
import type { CanonicalValue } from "../src/exact/digest.ts";
import { buildEvidence, loadEvidenceDocument } from "../src/evidence/document.ts";
import type { VerificationResult } from "../src/evidence/result.ts";
import type { CheckKind, ExactSettings, Origin } from "../src/evidence/schema.ts";

export const ROOT = join(import.meta.dirname, "..");
export const PARITY_DIR = join(ROOT, "tests", "fixtures", "parity");

/** Verify a payload built by test code, as trusted adapter output. */
export function check(kind: CheckKind, payload: CanonicalValue, settings: ExactSettings = {}, origin: Origin = "pre-event"): VerificationResult {
  return verify(buildEvidence(kind, payload, origin, [sha256Hex(utf8(canonicalJson(payload)))]), settings);
}

/** Canonical StarcreamEvidence/v1 bytes for a payload. */
export function documentBytes(kind: string, payload: CanonicalValue, extra: Record<string, CanonicalValue> = {}): Uint8Array {
  return utf8(canonicalJson({ schema: "StarcreamEvidence/v1", kind, payload, ...extra }));
}

/** Verify a document as an imported (unpinned) file. */
export function checkDocument(bytes: Uint8Array | string, settings: ExactSettings = {}): VerificationResult {
  return verify(loadEvidenceDocument(bytes).evidence, settings);
}

export function fixtureText(name: string): string {
  return readFileSync(join(PARITY_DIR, name), "utf8");
}

/** The payload of a parity fixture, as a plain mutable object for edits in tests. */
export function fixturePayload(name: string): Record<string, unknown> {
  return (JSON.parse(fixtureText(name)) as { payload: Record<string, unknown> }).payload;
}

export const failureCodes = (r: VerificationResult): string[] => r.failures.map((f) => f.code);
