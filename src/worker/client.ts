/**
 * Main-thread client for the verification worker.
 *
 * Stale-verdict contract:
 * - every submit() or clear() increments the sequence and clears the verdict at once;
 * - a reply is accepted only if its (sequence, digest) equals the current pair;
 * - a worker crash clears the verdict, shows "check failed", and the next
 *   submit() starts a fresh worker.
 */
import { sha256Hex } from "../exact/digest.ts";
import type { VerificationResult } from "../evidence/result.ts";
import type { ExactSettings } from "../evidence/schema.ts";
import { snapshotDigest } from "./protocol.ts";
import type { FlowDiagram } from "./diagram.ts";
import type { EngineReport, TamperRequest, VerifyRequest, VerifyResponse, VerifySource } from "./protocol.ts";

export interface WorkerLike {
  postMessage(message: VerifyRequest): void;
  terminate(): void;
  onmessage: ((event: { readonly data: VerifyResponse }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type VerdictState =
  | { readonly status: "idle"; readonly sequence: number }
  | { readonly status: "checking"; readonly sequence: number; readonly digest: string }
  | {
      readonly status: "done";
      readonly sequence: number;
      readonly digest: string;
      readonly result: VerificationResult;
      readonly document: string | undefined;
      readonly elapsedMs: number;
      readonly engines: EngineReport | undefined;
      readonly diagram: FlowDiagram | undefined;
    }
  | { readonly status: "failed"; readonly sequence: number; readonly digest: string; readonly reason: string };

export type Listener = (state: VerdictState) => void;

export class VerifyClient {
  readonly #factory: () => WorkerLike;
  readonly #listeners = new Set<Listener>();
  readonly #byteDigests = new WeakMap<Uint8Array, string>();
  #worker: WorkerLike | undefined;
  #sequence = 0;
  #digest = "";
  #state: VerdictState = { status: "idle", sequence: 0 };

  constructor(factory: () => WorkerLike) {
    this.#factory = factory;
  }

  get state(): VerdictState {
    return this.#state;
  }

  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    listener(this.#state);
    return () => this.#listeners.delete(listener);
  }

  /** Start a check. The previous verdict is cleared before anything else happens. */
  submit(source: VerifySource, settings: ExactSettings = {}, tamper?: TamperRequest): number {
    const sequence = ++this.#sequence;
    const request = tamper === undefined ? { source, settings } : { source, settings, tamper };
    const digest = snapshotDigest(request, (bytes) => this.#digestOf(bytes));
    this.#digest = digest;
    this.#set({ status: "checking", sequence, digest });
    try {
      this.#ensureWorker().postMessage({ sequence, digest, ...request });
    } catch (error) {
      this.#crash(`could not start the check: ${String(error)}`);
    }
    return sequence;
  }

  /** Call on every edit: the verdict disappears at once and any late reply is ignored. */
  clear(): void {
    this.#digest = "";
    this.#set({ status: "idle", sequence: ++this.#sequence });
  }

  dispose(): void {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#listeners.clear();
  }

  #digestOf(bytes: Uint8Array): string {
    let d = this.#byteDigests.get(bytes);
    if (d === undefined) {
      d = sha256Hex(bytes);
      this.#byteDigests.set(bytes, d);
    }
    return d;
  }

  #ensureWorker(): WorkerLike {
    if (this.#worker !== undefined) return this.#worker;
    const worker = this.#factory();
    worker.onmessage = (event) => this.#receive(event.data);
    worker.onerror = (event) => this.#crash(`the verification worker stopped: ${describe(event)}`);
    this.#worker = worker;
    return worker;
  }

  #receive(response: VerifyResponse): void {
    if (response.sequence !== this.#sequence || response.digest !== this.#digest) return; // stale reply
    this.#set({
      status: "done",
      sequence: response.sequence,
      digest: response.digest,
      result: response.result,
      document: response.document,
      elapsedMs: response.elapsedMs,
      engines: response.engines,
      diagram: response.diagram,
    });
  }

  #crash(reason: string): void {
    this.#worker?.terminate();
    this.#worker = undefined;
    if (this.#state.status === "checking") {
      this.#set({ status: "failed", sequence: this.#state.sequence, digest: this.#state.digest, reason });
    }
  }

  #set(state: VerdictState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener(state);
  }
}

function describe(event: unknown): string {
  if (typeof event === "object" && event !== null && "message" in event) return String((event as { message: unknown }).message);
  return "unknown error";
}

/** Browser factory: a module worker bundled by Vite. */
export function browserWorkerFactory(): WorkerLike {
  return new Worker(new URL("./verify.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
}
