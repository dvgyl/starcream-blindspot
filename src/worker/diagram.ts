import { clearDenominators, readTransport, solveTransport } from "../checks/transport.ts";
import type { ImmutableEvidence } from "../evidence/schema.ts";

export interface FlowDiagram {
  /** Triples of source node, destination node and fraction of total weight. */
  readonly flows: Float32Array;
  readonly hallSources: Uint16Array;
  readonly hallDestinations: Uint16Array;
}

/** Project a completed match for display. Keep this outside verify() so that
 * no approximate value enters a verdict, proof, digest or arithmetic trace. */
export function diagram(evidence: ImmutableEvidence): FlowDiagram {
  const { x, a, b } = readTransport(evidence.payload);
  const result = solveTransport(x, clearDenominators(a), clearDenominators(b));
  const flows = new Float32Array(3 * result.flows.length);
  result.flows.forEach(({ source, destination, amount }, i) => {
    flows[i * 3] = source;
    flows[i * 3 + 1] = destination;
    flows[i * 3 + 2] = Number((amount << 53n) / result.total) / 2 ** 53;
  });
  return { flows, hallSources: Uint16Array.from(result.hallSources), hallDestinations: Uint16Array.from(result.hallDestinations) };
}
