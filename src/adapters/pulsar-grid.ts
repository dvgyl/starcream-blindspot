/**
 * Reader for mass-grid.json (PSR J0740+6620, Zenodo 4773599 extract).
 * Shape: { M1: number[], models: { <name>: { pdf_M1: number[], ... } }, ... }.
 * M1 and pdf_M1 are binary64 values; each is read exactly with ieee754.ts.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { JsonValue } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";

export interface MassGrid {
  /** Exact binary64 values as "n/d" strings. */
  readonly x: readonly string[];
  readonly models: ReadonlyMap<string, readonly string[]>;
}

export function readMassGrid(root: JsonValue): MassGrid {
  const o = N.object(root, "mass-grid");
  const x = N.array(N.field(o, "M1", "mass-grid"), "mass-grid.M1").map((v, i) => Q.toFractionString(N.binary64(v, `mass-grid.M1[${i}]`)));
  const modelsObject = N.object(N.field(o, "models", "mass-grid"), "mass-grid.models");
  const models = new Map<string, readonly string[]>();
  for (const name of Object.keys(modelsObject)) {
    const path = `mass-grid.models.${name}`;
    const m = N.object(modelsObject[name], path);
    models.set(name, N.array(N.field(m, "pdf_M1", path), `${path}.pdf_M1`, x.length).map((v, i) => Q.toFractionString(N.binary64(v, `${path}.pdf_M1[${i}]`))));
  }
  if (models.size === 0) fail("missing-field", "mass-grid has no models", "mass-grid.models");
  return { x, models };
}

export function modelColumn(grid: MassGrid, name: string): readonly string[] {
  const column = grid.models.get(name);
  if (column === undefined) fail("unknown-model", `mass-grid has no model ${name}`);
  return column;
}

/**
 * Check Your Own Tables, example A: two pdf_M1 model columns on the shared grid.
 * The allowlist does not hold the 500 individual pdf2D_M2M1 marginal weights,
 * so the example compares two timing models of the same table.
 */
export function pulsarModelsTransportPayload(grid: MassGrid, first = "DMX3.0", second = "DMXhybrid", thresholds: readonly string[] = ["2.08"]): CanonicalValue {
  return {
    x: grid.x,
    a: modelColumn(grid, first),
    b: modelColumn(grid, second),
    unit: "solar mass",
    labels: [`pdf_M1 ${first}`, `pdf_M1 ${second}`],
    thresholds,
    scope: "posterior weights",
  };
}
