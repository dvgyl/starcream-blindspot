import { runDual } from "./consensus.ts";
import { loadNative } from "./native.ts";
import type { VerifyRequest, VerifyResponse } from "./protocol.ts";

interface WorkerScope {
  onmessage: ((event: { readonly data: VerifyRequest }) => void) | null;
  postMessage(message: VerifyResponse): void;
}

const scope = self as unknown as WorkerScope;
const engine = loadNative().catch((reason: unknown) => reason instanceof Error ? reason : new Error("Cannot start the Rust verifier."));

scope.onmessage = ({ data }) => {
  void runDual(data, engine).then((response) => scope.postMessage(response)).catch((error: unknown) => {
    // Convert asynchronous failures into the client's normal worker error path.
    setTimeout(() => { throw error; });
  });
};
