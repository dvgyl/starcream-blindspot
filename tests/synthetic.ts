/**
 * Synthetic pulsar records with the same shape as the pinned pre-event files.
 * Hand values: x = [1, 2, 3, 4], uniform weights, denominator 100.
 *   t = 2.5: at_nodes [50, 50], linear_density [50, 50], inside_cells [50, 75]
 *   t = 2.2: at_nodes [50, 50], linear_density [60, 60], inside_cells [50, 75]
 *   cut nodes {2, 3}: capacity 50; stored supply [60, 61]; unmatched [10, 11]
 * The timing-model tails at 2.08 are small made-up integers: g = 15, h = 5.
 * The grid has 4 nodes, so only the arithmetic and mixture recipes accept these records.
 */
import { sha256Hex, utf8 } from "../src/exact/digest.ts";
import { createManifest } from "../src/evidence/manifest.ts";
import type { Manifest, PinnedFile } from "../src/evidence/manifest.ts";
import type { Origin } from "../src/evidence/schema.ts";

const cut = {
  cut_ranks: [[2, 2], [2, 3]],
  cut_nodes: [2, 3],
  cut_supply: [60, 61],
  cut_capacity: [50, 50],
  unmatched: [10, 11],
};

/** Timing models for the re-weighting proof: joint lower tail a_j and direct upper tail b_j. */
export const TIMING = { "DMX3.0": [70, 55], "DMX6.5": [65, 40], DMXhybrid: [80, 60] } as const;

export function pulsarRecords(options: { gridSha256?: string; supplyLower?: number } = {}): Record<string, Uint8Array> {
  const grid = utf8(JSON.stringify({ M1: [1.0, 2.0, 3.0, 4.0], models: { ModelAveraged: { pdf_M1: [0.25, 0.25, 0.25, 0.25] } } }));
  const gridSha = options.gridSha256 ?? sha256Hex(grid);
  const jointModels: Record<string, unknown> = {
    ModelAveraged: {
      M2M1_vs_M1_cells: { ...cut, cut_supply: [options.supplyLower ?? 60, 61] },
      tails_M1: { "2.5": [50, 50] },
      tails_M2M1: { "2.5": [50, 50] },
    },
  };
  const tailModels: Record<string, unknown> = {
    ModelAveraged: {
      "2.5": { at_nodes: [50, 50], linear_density: [50, 50], inside_cells: [50, 75] },
      "2.2": { at_nodes: [50, 50], linear_density: [60, 60], inside_cells: [50, 75] },
    },
  };
  for (const [name, [a, b]] of Object.entries(TIMING)) {
    jointModels[name] = { M2M1_vs_M1_cells: cut, tails_M1: {}, tails_M2M1: { "2.08": [a, a + 1] } };
    tailModels[name] = { "2.08": { at_nodes: [b - 1, b], linear_density: [b - 1, b], inside_cells: [b - 1, b] } };
  }
  const joint = utf8(JSON.stringify({ grid_sha256: gridSha, denominator: 100, models: jointModels }));
  const tails = utf8(JSON.stringify({ source_sha256: gridSha, denominator: 100, models: tailModels }));
  return { "mass-grid": grid, "mass-joint": joint, "mass-tails": tails };
}

export function manifestFor(files: Record<string, Uint8Array>, origin: Exclude<Origin, "unpinned"> = "pre-event"): Manifest {
  return createManifest(
    Object.entries(files).map(
      ([name, bytes]): PinnedFile => ({
        name,
        path: `evidence/${name}.json`,
        bytes: bytes.length,
        sha256: sha256Hex(bytes),
        origin,
        tier: origin === "event" ? "event" : "tier-1",
        licence: "test",
        source: "synthetic",
      }),
    ),
  );
}
