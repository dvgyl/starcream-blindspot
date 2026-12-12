import { verify } from "../checks/index.ts";
import { exportEvidenceDocument } from "../evidence/document.ts";
import { parityView } from "../evidence/result.ts";
import type { VerificationResult } from "../evidence/result.ts";
import { canonicalJson, sha256Hex } from "../exact/digest.ts";
import { diagram } from "./diagram.ts";
import { NATIVE_KINDS } from "./native.ts";
import type { NativeEngine } from "./native.ts";
import { prepareRequest } from "./protocol.ts";
import type { EngineReport, VerifyRequest, VerifyResponse } from "./protocol.ts";

type NativeStatus = NativeEngine | Error | undefined;
type Arithmetic = Pick<VerificationResult, "kind" | "values" | "verdict">;

/** Measure each engine after the shared input load. Compare the actual UTF-8
 * text before calculating the two SHA-256 digests for display. */
export async function runDual(request: VerifyRequest, native: Promise<NativeStatus>): Promise<VerifyResponse> {
  const started = performance.now();
  const { sequence, digest } = request;
  const elapsed = () => performance.now() - started;
  const input = prepareRequest(request);
  if ("error" in input) return { sequence, digest, result: input.error, elapsedMs: elapsed() };
  const { evidence } = input;
  const tsStart = performance.now();
  const result = verify(evidence, request.settings);
  const tsMs = performance.now() - tsStart;
  if (result.provenance.arithmetic === "not run") return { sequence, digest, result, elapsedMs: elapsed() };
  const ts = canonicalJson(parityView(result));
  const base = { tsMs, tsDigest: sha256Hex(ts), tsVerdict: result.verdict };
  let engines: EngineReport;
  const engine = await native;
  if (!NATIVE_KINDS.some((kind) => kind === evidence.kind)) {
    engines = { ...base, consensus: "ts-only", message: "This proof type is outside the five observatory checks." };
  } else if (engine === undefined) {
    engines = { ...base, consensus: "ts-only", message: "WebAssembly is unavailable in this browser." };
  } else {
    const wasmStart = performance.now();
    try {
      if (engine instanceof Error) throw engine;
      const wasm = engine.check(evidence);
      const wasmMs = performance.now() - wasmStart;
      const parsed = JSON.parse(wasm) as Arithmetic;
      engines = {
        ...base, wasmMs, wasmBytes: engine.bytes, wasmVerdict: parsed.verdict, wasmValues: parsed.values,
        wasmDigest: sha256Hex(wasm), consensus: wasm === ts ? "matched" : "mismatch",
      };
    } catch (error) {
      engines = { ...base, consensus: "mismatch", message: error instanceof Error ? error.message : "The Rust check stopped." };
    }
  }

  // A trap or byte difference must never produce a verified proof download.
  if (engines.consensus === "mismatch") {
    const message = engines.message ?? "The exact results from TypeScript and Rust differ.";
    const failure = {
      ...result, verdict: "check-failed" as const, headline: "Check failed · " + message,
      failures: [...result.failures, { code: "engine-mismatch", message }],
      trace: [...result.trace, { step: "consensus", ok: false, detail: message }],
    };
    return { sequence, digest, result: failure, engines, elapsedMs: elapsed() };
  }
  const document = exportEvidenceDocument(evidence, result);
  const drawing = evidence.kind === "transport" && result.verdict !== "check-failed" ? { diagram: diagram(evidence) } : {};
  return { sequence, digest, result, engines, document, ...drawing, elapsedMs: elapsed() };
}
