import { DECLARED_MANIFEST } from "../src/evidence/manifest.ts";
import type { Manifest } from "../src/evidence/manifest.ts";
import type { WorkerLike } from "../src/worker/client.ts";
import { runRequest } from "../src/worker/protocol.ts";
import type { VerifyRequest, VerifyResponse } from "../src/worker/protocol.ts";

/**
 * A worker that holds requests until the test releases them. Replies are
 * always asynchronous, the same as a real Web Worker.
 */
export class FakeWorker implements WorkerLike {
  onmessage: ((event: { readonly data: VerifyResponse }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly pending: VerifyRequest[] = [];
  terminated = false;
  readonly #manifest: Manifest;

  constructor(manifest: Manifest = DECLARED_MANIFEST) {
    this.#manifest = manifest;
  }

  postMessage(message: VerifyRequest): void {
    if (this.terminated) throw new Error("worker is terminated");
    this.pending.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Answer a held request (default: the oldest) after a microtask. */
  async reply(index = 0, edit: (r: VerifyResponse) => VerifyResponse = (r) => r): Promise<void> {
    const [request] = this.pending.splice(index, 1);
    if (request === undefined) throw new Error("no pending request");
    const { result, document } = runRequest(request, this.#manifest);
    const response: VerifyResponse = document === undefined
      ? { sequence: request.sequence, digest: request.digest, result, elapsedMs: 1 }
      : { sequence: request.sequence, digest: request.digest, result, document, elapsedMs: 1 };
    await Promise.resolve();
    this.onmessage?.({ data: edit(response) });
  }

  async replyAll(): Promise<void> {
    while (this.pending.length > 0) await this.reply();
  }

  crash(message = "out of memory"): void {
    this.onerror?.({ message });
  }
}

/** A factory that records every worker it makes. */
export function fakeFactory(manifest?: Manifest): { make: () => FakeWorker; made: FakeWorker[] } {
  const made: FakeWorker[] = [];
  return {
    made,
    make: () => {
      const w = new FakeWorker(manifest);
      made.push(w);
      return w;
    },
  };
}
