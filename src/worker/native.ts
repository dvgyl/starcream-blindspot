import { sha256Hex } from "../exact/digest.ts";
import { isJsonArray, isJsonObject, JsonNumber } from "../exact/lossless-json.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import type { ImmutableEvidence } from "../evidence/schema.ts";
import { WASM_SHA256 } from "./wasm-pin.ts";

export const NATIVE_KINDS = ["transport", "pulsar-cut", "pulsar-common-cut", "cosmo-nuisance", "qcd-bracket"] as const;

interface WasmExports {
  readonly memory: WebAssembly.Memory;
  prepare(length: number): number;
  check(): number;
  output(): number;
}

export interface NativeEngine {
  readonly bytes: number;
  check(evidence: ImmutableEvidence): string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

// The wire format only frames the lossless tree. It supplies no intermediate
// arithmetic, claims from exported documents, trace steps or expected results.
function encode(evidence: ImmutableEvidence): Uint8Array {
  let bytes = new Uint8Array(16384);
  let view = new DataView(bytes.buffer);
  let used = 0;
  function reserve(size: number): void {
    if (used + size <= bytes.length) return;
    const next = new Uint8Array(Math.max(2 * bytes.length, used + size));
    next.set(bytes);
    bytes = next;
    view = new DataView(bytes.buffer);
  }
  function write(value: JsonValue): void {
    reserve(4);
    const begin = used;
    used += 4;
    if (isJsonArray(value)) {
      for (const v of value) write(v);
    } else if (isJsonObject(value)) {
      for (const key of Object.keys(value)) {
        write(key);
        write(value[key]!);
      }
    } else {
      const text = value instanceof JsonNumber ? value.raw : String(value);
      reserve(text.length * 3);
      used += encoder.encodeInto(text, bytes.subarray(used)).written;
    }
    view.setUint32(begin, used - begin - 4, true);
  }
  write(evidence.kind);
  write(evidence.payload);
  return bytes.subarray(0, used);
}

export async function compileNative(binary: Uint8Array<ArrayBuffer>): Promise<NativeEngine> {
  if (sha256Hex(binary) !== WASM_SHA256) throw new Error("The Rust verifier failed its SHA-256 check.");
  const module = await WebAssembly.compile(binary);
  return {
    bytes: binary.length,
    check(evidence) {
      // Each call has fresh linear memory. A trap cannot affect the next proof.
      const wasm = new WebAssembly.Instance(module).exports as unknown as WasmExports;
      const input = encode(evidence);
      const dst = wasm.prepare(input.length);
      new Uint8Array(wasm.memory.buffer, dst, input.length).set(input);
      const length = wasm.check();
      return decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.output(), length));
    },
  };
}

export async function loadNative(): Promise<NativeEngine | undefined> {
  if (typeof WebAssembly === "undefined") return undefined;
  const response = await fetch(new URL("./starcream.wasm", import.meta.url));
  if (!response.ok) throw new Error("Cannot load the Rust verifier.");
  return compileNative(new Uint8Array(await response.arrayBuffer()));
}
