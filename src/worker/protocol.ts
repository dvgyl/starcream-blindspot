/**
 * The request/response contract shared by the Web Worker, the main-thread
 * client and the Node CLI. runRequest() is pure: given the same request it
 * gives the same result in every runtime.
 */
import { canonicalJson, sha256Hex } from "../exact/digest.ts";
import type { CanonicalValue } from "../exact/digest.ts";
import { ExactError } from "../exact/errors.ts";
import { parseCanonicalInteger } from "../exact/integer.ts";
import { verify } from "../checks/index.ts";
import { exportEvidenceDocument, loadEvidenceDocument, tamperEvidence } from "../evidence/document.ts";
import { SITE_MANIFEST } from "../evidence/manifest.ts";
import type { Manifest } from "../evidence/manifest.ts";
import { unreadableResult } from "../evidence/result.ts";
import type { VerificationResult } from "../evidence/result.ts";
import { ADAPTER_VERSION } from "../evidence/schema.ts";
import type { ExactSettings, ImmutableEvidence, Verdict } from "../evidence/schema.ts";
import { loadRecipe } from "../adapters/recipes.ts";
import type { FlowDiagram } from "./diagram.ts";
import type { RecipeName } from "../adapters/recipes.ts";

export type VerifySource =
  | { readonly type: "document"; readonly bytes: Uint8Array }
  | { readonly type: "recipe"; readonly recipe: RecipeName; readonly files: Readonly<Record<string, Uint8Array>> };

export interface TamperRequest {
  readonly path: readonly (string | number)[];
  /** A canonical integer string, for example "-1". */
  readonly delta: string;
}

export interface VerifyRequest {
  readonly sequence: number;
  readonly digest: string;
  readonly source: VerifySource;
  readonly settings: ExactSettings;
  readonly tamper?: TamperRequest;
}

export interface EngineReport {
  readonly consensus: "matched" | "mismatch" | "ts-only";
  readonly tsMs: number;
  readonly tsDigest: string;
  readonly tsVerdict: Verdict;
  readonly wasmMs?: number;
  readonly wasmBytes?: number;
  readonly wasmDigest?: string;
  readonly wasmVerdict?: Verdict;
  readonly wasmValues?: Readonly<Record<string, string>>;
  readonly message?: string;
}

export interface VerifyResponse {
  /** Absent if loading or schema validation rejected the evidence. */
  readonly engines?: EngineReport;
  readonly diagram?: FlowDiagram;
  readonly sequence: number;
  readonly digest: string;
  readonly result: VerificationResult;
  /** Canonical StarcreamEvidence/v1 text for "Download proof"; absent when the input could not be read. */
  readonly document?: string;
  readonly elapsedMs: number;
}

export function loadSource(source: VerifySource, manifest: Manifest = SITE_MANIFEST): ImmutableEvidence {
  return source.type === "document" ? loadEvidenceDocument(source.bytes, manifest).evidence : loadRecipe(source.recipe, source.files, manifest);
}

/** Both engines receive the same lossless input, including any proof edit. */
export function prepareRequest(
  request: Pick<VerifyRequest, "source" | "settings" | "tamper">,
  manifest: Manifest = SITE_MANIFEST,
): { evidence: ImmutableEvidence } | { error: VerificationResult } {
  let evidence: ImmutableEvidence;
  try {
    evidence = loadSource(request.source, manifest);
    if (request.tamper !== undefined) {
      evidence = tamperEvidence(evidence, { path: request.tamper.path, delta: parseCanonicalInteger(request.tamper.delta, "tamper.delta") });
    }
  } catch (error) {
    if (error instanceof ExactError) return { error: unreadableResult(error.message, error.code) };
    return { error: unreadableResult(`unexpected error: ${String(error)}`, "internal-error") };
  }
  return { evidence };
}

/** Load, optionally tamper, and verify. Never throws for bad input. */
export function runRequest(
  request: Pick<VerifyRequest, "source" | "settings" | "tamper">,
  manifest: Manifest = SITE_MANIFEST,
): { readonly result: VerificationResult; readonly document: string | undefined } {
  const prepared = prepareRequest(request, manifest);
  if ("error" in prepared) return { result: prepared.error, document: undefined };
  const { evidence } = prepared;
  const result = verify(evidence, request.settings);
  return { result, document: exportEvidenceDocument(evidence, result) };
}

/**
 * Snapshot digest of everything that decides a verdict: input bytes, adapter
 * version, recipe (model selection), assumptions, places and tamper edit.
 * `digestOf` lets the client cache byte digests.
 */
export function snapshotDigest(
  request: Pick<VerifyRequest, "source" | "settings" | "tamper">,
  digestOf: (bytes: Uint8Array) => string = sha256Hex,
): string {
  const { source, settings, tamper } = request;
  const inputs: CanonicalValue =
    source.type === "document"
      ? { type: "document", sha256: digestOf(source.bytes) }
      : { type: "recipe", recipe: source.recipe, files: Object.fromEntries(Object.keys(source.files).sort().map((k) => [k, digestOf(source.files[k]!)])) };
  return sha256Hex(
    canonicalJson({
      adapter: ADAPTER_VERSION,
      inputs,
      assumptions: { ...(settings.assumptions ?? {}) },
      places: settings.places ?? null,
      tamper: tamper === undefined ? null : { path: [...tamper.path], delta: tamper.delta },
    }),
  );
}
