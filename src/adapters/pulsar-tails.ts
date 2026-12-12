/**
 * Reader for mass-tails.json: direct tails of pdf_M1 at scale 10^12.
 * Shape: { source_sha256, denominator, models: { <name>: { <threshold>: { at_nodes, linear_density, inside_cells } } } }.
 */
import { fail } from "../exact/errors.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";

type Pair = readonly [bigint, bigint];

export interface DirectTail {
  readonly threshold: string;
  readonly atNodes: Pair;
  readonly linearDensity: Pair;
  readonly insideCells: Pair;
}

export interface MassTails {
  readonly sourceSha256: string;
  readonly denominator: bigint;
  readonly models: ReadonlyMap<string, readonly DirectTail[]>;
}

export function readMassTails(root: JsonValue): MassTails {
  const o = N.object(root, "mass-tails");
  const modelsObject = N.object(N.field(o, "models", "mass-tails"), "mass-tails.models");
  const models = new Map<string, readonly DirectTail[]>();
  for (const name of Object.keys(modelsObject)) {
    const path = `mass-tails.models.${name}`;
    const m = N.object(modelsObject[name], path);
    models.set(
      name,
      Object.keys(m).map((threshold) => {
        const tp = `${path}.${threshold}`;
        const t = N.object(m[threshold], tp);
        N.decimal(threshold, tp); // the key must be an exact decimal
        return {
          threshold,
          atNodes: N.integerInterval(N.field(t, "at_nodes", tp), `${tp}.at_nodes`),
          linearDensity: N.integerInterval(N.field(t, "linear_density", tp), `${tp}.linear_density`),
          insideCells: N.integerInterval(N.field(t, "inside_cells", tp), `${tp}.inside_cells`),
        };
      }),
    );
  }
  return {
    sourceSha256: N.string(N.field(o, "source_sha256", "mass-tails"), "mass-tails.source_sha256"),
    denominator: N.positiveInteger(N.field(o, "denominator", "mass-tails"), "mass-tails.denominator"),
    models,
  };
}

export function directTail(tails: MassTails, model: string, threshold: string): DirectTail {
  const t = tails.models.get(model)?.find((x) => x.threshold === threshold);
  if (t === undefined) fail("missing-field", `mass-tails has no ${model} tail at ${threshold}`);
  return t;
}
