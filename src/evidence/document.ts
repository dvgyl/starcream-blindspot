/**
 * StarcreamEvidence/v1 documents: load, build, export and strict re-import.
 *
 * Document form:
 *   { "schema": "StarcreamEvidence/v1", "kind": <CheckKind>, "payload": {...},
 *     "claimed": { "verdict": ..., "values": {...}, "provenance": {...} } }   // optional
 *
 * The "claimed" block is written on export so a reader can compare, but the
 * loader never trusts it: verdict, origin and scope are always recomputed.
 */
import { canonicalJson, sha256Hex } from "../exact/digest.ts";
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { isJsonObject, parseLosslessJson } from "../exact/lossless-json.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import { DECLARED_MANIFEST, findByDigest } from "./manifest.ts";
import type { Manifest } from "./manifest.ts";
import * as N from "./normalize.ts";
import type { VerificationResult } from "./result.ts";
import { EVIDENCE_SCHEMA, isCheckKind } from "./schema.ts";
import type { CheckKind, ImmutableEvidence, Origin } from "./schema.ts";
import { applyTamper } from "./tamper.ts";
import type { TamperSpec } from "./tamper.ts";

export const MAX_DOCUMENT_BYTES = 32 * 1024 * 1024;

export interface LoadedDocument {
  readonly evidence: ImmutableEvidence;
  /** What the file claims about itself. Shown for comparison only; never used. */
  readonly claimed: JsonObject | undefined;
  /** Top-level keys that the loader ignored because they try to set trusted fields. */
  readonly ignored: readonly string[];
}

/** Keys that a file may contain but that never influence the result. */
const UNTRUSTED_KEYS = ["claimed", "origin", "scope", "provenance", "verdict"];

export function loadEvidenceDocument(bytes: Uint8Array | string, manifest: Manifest = DECLARED_MANIFEST): LoadedDocument {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  if (raw.length > MAX_DOCUMENT_BYTES) fail("too-large", `document has ${raw.length} bytes; the limit is ${MAX_DOCUMENT_BYTES}`);
  const digest = sha256Hex(raw);
  const pinned = findByDigest(manifest, digest);
  const root = N.object(parseLosslessJson(raw, { maxBytes: MAX_DOCUMENT_BYTES }), "$");
  N.onlyKeys(root, ["schema", "kind", "payload", ...UNTRUSTED_KEYS], "$");
  const schema = N.string(N.field(root, "schema", "$"), "$.schema");
  if (schema !== EVIDENCE_SCHEMA) fail("bad-schema", `expected schema ${EVIDENCE_SCHEMA}, got ${JSON.stringify(schema)}`, "$.schema");
  const kind = N.string(N.field(root, "kind", "$"), "$.kind");
  if (!isCheckKind(kind)) fail("unknown-kind", `unknown check kind ${JSON.stringify(kind)}`, "$.kind");
  const payload = N.object(N.field(root, "payload", "$"), "$.payload");
  const claimedValue = N.optional(root, "claimed");
  return Object.freeze({
    evidence: freezeEvidence({ kind, payload, origin: pinned?.origin ?? "unpinned", inputDigests: [digest], tampered: false }),
    claimed: claimedValue === undefined ? undefined : N.object(claimedValue, "$.claimed"),
    ignored: Object.freeze(UNTRUSTED_KEYS.filter((k) => k !== "claimed" && N.optional(root, k) !== undefined)),
  });
}

/**
 * Build evidence from a payload that trusted adapter code produced. The
 * payload goes through canonical JSON and the strict parser, so adapters and
 * imported files reach verify() through the same representation.
 */
export function buildEvidence(kind: CheckKind, payload: CanonicalValue, origin: Origin, inputDigests: readonly string[]): ImmutableEvidence {
  const tree = parseLosslessJson(canonicalJson(payload));
  if (!isJsonObject(tree)) fail("wrong-type", "payload must be an object");
  return freezeEvidence({ kind, payload: tree, origin, inputDigests, tampered: false });
}

/** Apply a deterministic tamper edit to the payload. The origin stays; the evidence is marked tampered. */
export function tamperEvidence(evidence: ImmutableEvidence, spec: TamperSpec): ImmutableEvidence {
  const payload = applyTamper(evidence.payload, spec);
  if (!isJsonObject(payload)) fail("wrong-type", "payload must stay an object");
  return freezeEvidence({ ...evidence, payload, tampered: true });
}

function freezeEvidence(e: { kind: CheckKind; payload: JsonObject; origin: Origin; inputDigests: readonly string[]; tampered: boolean }): ImmutableEvidence {
  return Object.freeze({ ...e, inputDigests: Object.freeze([...e.inputDigests]) });
}

/** Canonical StarcreamEvidence/v1 text for download. The claimed block records this result for comparison. */
export function exportEvidenceDocument(evidence: ImmutableEvidence, result?: VerificationResult): string {
  const doc: { [key: string]: CanonicalValue | undefined } = {
    schema: EVIDENCE_SCHEMA,
    kind: evidence.kind,
    payload: evidence.payload as JsonValue as CanonicalValue,
  };
  if (result !== undefined) {
    doc.claimed = { verdict: result.verdict, values: result.values, provenance: { ...result.provenance } };
  }
  return `${canonicalJson(doc)}\n`;
}

export interface ReimportComparison {
  /** The file's claimed verdict, if any. */
  readonly claimedVerdict: string | undefined;
  /** True only when a claimed verdict exists and equals the recomputed verdict. */
  readonly verdictMatches: boolean;
  /** Keys whose claimed values differ from the recomputed values. */
  readonly differingValues: readonly string[];
}

/** Compare what a re-imported file claims with what verify() recomputed. The recomputed result always wins. */
export function compareClaims(claimed: JsonObject | undefined, result: VerificationResult): ReimportComparison {
  if (claimed === undefined) return { claimedVerdict: undefined, verdictMatches: false, differingValues: [] };
  const verdict = N.optional(claimed, "verdict");
  const claimedVerdict = typeof verdict === "string" ? verdict : undefined;
  const valuesValue = N.optional(claimed, "values");
  const differing: string[] = [];
  if (isJsonObject(valuesValue)) {
    for (const key of Object.keys(valuesValue)) if (valuesValue[key] !== result.values[key]) differing.push(key);
    for (const key of Object.keys(result.values)) if (!(key in valuesValue)) differing.push(key);
  }
  return { claimedVerdict, verdictMatches: claimedVerdict === result.verdict, differingValues: [...new Set(differing)].sort() };
}
