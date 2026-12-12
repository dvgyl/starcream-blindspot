/**
 * Web Worker entry. It runs the same runRequest() as the Node CLI and echoes
 * the request's sequence and digest, so the client can drop stale replies.
 */
import { runRequest } from "./protocol.ts";
import type { VerifyRequest, VerifyResponse } from "./protocol.ts";

interface WorkerScope {
  onmessage: ((event: { readonly data: VerifyRequest }) => void) | null;
  postMessage(message: VerifyResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { sequence, digest, source, settings, tamper } = event.data;
  const start = performance.now();
  const { result, document } = runRequest(tamper === undefined ? { source, settings } : { source, settings, tamper });
  const elapsedMs = performance.now() - start;
  scope.postMessage(document === undefined ? { sequence, digest, result, elapsedMs } : { sequence, digest, result, document, elapsedMs });
};
