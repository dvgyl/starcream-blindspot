/**
 * Common-mixture Hall cut (event theorem, PSR J0740+6620 timing models).
 *
 * Fix one source interval S of grid nodes. Under closed midpoint cells its
 * neighborhood N(S) depends only on the grid, so S is a Hall cut for every
 * pair of tables on that grid. For model j with normalized tables A_j, B_j:
 *
 *   deficit_j = B_j(S) - A_j(N(S)).
 *
 * Any common mixture (weights p_j >= 0, sum 1) of the models has deficit
 * sum_j p_j deficit_j >= min_j deficit_j = g, so at least g stays unmatched.
 * The check proves the bound is sharp: the optimal matching of the minimizing
 * model alone leaves exactly g unmatched (live greedy matching + Hall cut).
 */
import { fail } from "../exact/errors.ts";
import { floorDiv } from "../exact/integer.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { certifyTransport, clearDenominators, midpointCells, solveTransport } from "./transport.ts";
import { checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export interface CommonCutModel {
  readonly name: string;
  readonly a: readonly Rational[];
  readonly b: readonly Rational[];
}

export interface CommonCutInput {
  readonly x: readonly Rational[];
  readonly models: readonly CommonCutModel[];
  readonly source: readonly [number, number];
  readonly destination: readonly [number, number];
  /** Claimed lower bound on the common-mixture unmatched fraction, numerator at scale 10^12. */
  readonly claimedMinimum: bigint;
  readonly attainedBy: string;
}

const SCALE = 10n ** 12n;

export function readCommonCut(p: JsonObject): CommonCutInput {
  N.onlyKeys(p, ["x", "models", "source", "destination", "claimed_minimum_1e12", "attained_by"], "payload");
  const x = N.array(N.field(p, "x", "payload"), "payload.x").map((v, i) => N.exactNumber(v, `payload.x[${i}]`));
  if (x.length < 2 || x.length > 5000) fail("bad-size", "grid must have 2..5000 nodes", "payload.x");
  for (let i = 1; i < x.length; i++) if (!Q.gt(x[i]!, x[i - 1]!)) fail("grid-not-increasing", `x[${i}] is not above x[${i - 1}]`, "payload.x");
  const column = (v: ReturnType<typeof N.field>, path: string): Rational[] => {
    const out = N.array(v, path, x.length).map((w, i) => {
      const q = N.exactNumber(w, `${path}[${i}]`);
      if (Q.sign(q) < 0) fail("negative-weight", "weights must be >= 0", `${path}[${i}]`);
      return q;
    });
    if (Q.sign(Q.sum(out)) <= 0) fail("zero-total", "weights have total 0", path);
    return out;
  };
  const models = N.array(N.field(p, "models", "payload"), "payload.models").map((mv, i) => {
    const path = `payload.models[${i}]`;
    const m = N.object(mv, path);
    N.onlyKeys(m, ["name", "a", "b"], path);
    return { name: N.string(N.field(m, "name", path), `${path}.name`), a: column(N.field(m, "a", path), `${path}.a`), b: column(N.field(m, "b", path), `${path}.b`) };
  });
  if (models.length < 1) fail("bad-size", "at least one model is required", "payload.models");
  if (new Set(models.map((m) => m.name)).size !== models.length) fail("duplicate-model", "model names must be unique", "payload.models");
  const range = (key: string): readonly [number, number] => {
    const [lo, hi] = N.integerInterval(N.field(p, key, "payload"), `payload.${key}`);
    if (lo < 0n || hi >= BigInt(x.length)) fail("index-out-of-range", `${key} is outside 0..${x.length - 1}`, `payload.${key}`);
    return [Number(lo), Number(hi)];
  };
  const attainedBy = N.string(N.field(p, "attained_by", "payload"), "payload.attained_by");
  if (!models.some((m) => m.name === attainedBy)) fail("unknown-model", `attained_by ${attainedBy} is not a model`, "payload.attained_by");
  return {
    x,
    models,
    source: range("source"),
    destination: range("destination"),
    claimedMinimum: N.nonNegativeInteger(N.field(p, "claimed_minimum_1e12", "payload"), "payload.claimed_minimum_1e12"),
    attainedBy,
  };
}

/** The exact closed-cell neighborhood of a contiguous source interval: [first touching node, last touching node]. */
export function neighborhood(x: readonly Rational[], source: readonly [number, number]): readonly [number, number] {
  const { l, u } = midpointCells(x);
  const touches = (i: number, j: number): boolean => Q.ge(u[i]!, l[j]!) && Q.ge(u[j]!, l[i]!);
  let lo = source[0];
  while (lo > 0 && touches(source[0], lo - 1)) lo--;
  let hi = source[1];
  while (hi + 1 < x.length && touches(source[1], hi + 1)) hi++;
  return [lo, hi];
}

/** Normalized B(S) - A(N(S)) for one model. */
export function cutDeficit(m: CommonCutModel, source: readonly [number, number], destination: readonly [number, number]): Rational {
  const part = (w: readonly Rational[], [lo, hi]: readonly [number, number]): Rational => Q.div(Q.sum(w.slice(lo, hi + 1)), Q.sum(w));
  return Q.sub(part(m.b, source), part(m.a, destination));
}

export function runCommonCut(input: CommonCutInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const [nlo, nhi] = neighborhood(input.x, input.source);
  const sameNeighborhood = nlo === input.destination[0] && nhi === input.destination[1];
  if (!trace.require(sameNeighborhood, "neighborhood", `N([${input.source[0]}, ${input.source[1]}]) = [${nlo}, ${nhi}] under closed midpoint cells; stated [${input.destination[0]}, ${input.destination[1]}]`)) {
    failures.add("bad-neighborhood", "the stated destination interval is not the exact neighborhood of the source interval");
  }
  const values: Record<string, string> = { source: `${input.source[0]}..${input.source[1]}`, destination: `${nlo}..${nhi}` };
  const deficits = input.models.map((m) => {
    const d = cutDeficit(m, input.source, [nlo, nhi]);
    values[`deficit@${m.name}`] = Q.toFractionString(d);
    trace.pass("model-cut", `${m.name}: B(S) - A(N(S)) = ${Q.toFractionString(d)}`);
    return d;
  });
  const g = deficits.reduce((a, b) => (Q.lt(b, a) ? b : a));
  const minimizers = input.models.filter((_, i) => Q.eq(deficits[i]!, g)).map((m) => m.name);
  values.common_minimum = Q.toFractionString(g);
  values.minimizers = minimizers.join(",");
  const percent = Q.mul(g, Q.fromInteger(100n));
  const display: Record<string, string> = { common_minimum_percent_lower: Q.formatLower(percent, ctx.places) };
  trace.pass("linearity", `every common mixture has deficit sum_j p_j deficit_j >= min_j deficit_j = ${values.common_minimum}`);

  // Sharpness: the optimal matching of the minimizing model leaves exactly g unmatched.
  const model = input.models.find((m) => m.name === input.attainedBy)!;
  const s = solveTransport(input.x, clearDenominators(model.a), clearDenominators(model.b));
  certifyTransport(input.x, s, failures, trace);
  const optimal = Q.rational(s.deficit, s.total);
  values.attained_unmatched = Q.toFractionString(optimal);
  const attained = Q.eq(optimal, g);
  values.attained = attained ? "true" : "false";
  if (!trace.require(attained, "attainment", `${model.name} alone: optimal unmatched ${values.attained_unmatched}; common minimum ${values.common_minimum}`)) {
    failures.add("not-attained", `the optimal unmatched fraction of ${model.name} differs from the common minimum`);
  }
  if (failures.any) return checkFailed("Check failed: the common-mixture cut does not hold", failures.list, values, display);

  const lower = floorDiv(g.n * SCALE, g.d);
  values.claimed_minimum_1e12 = input.claimedMinimum.toString();
  values.minimum_floor_1e12 = lower.toString();
  if (lower < input.claimedMinimum) {
    const short = input.claimedMinimum - lower;
    failures.add("claim-not-met", `proven minimum ${lower} is below the claimed ${input.claimedMinimum} at scale 10^12`, trace);
    return checkFailed(`Check failed · Short by ${short === 1n ? "1 unit" : `${short} units`}`, failures.list, values, display);
  }
  trace.pass("claim", `floor(10^12 g) = ${lower} >= claimed ${input.claimedMinimum}`);
  if (Q.sign(g) <= 0) return { verdict: "unresolved", headline: "Unresolved: the common cut gives no positive bound", values, display, failures: [] };
  return {
    verdict: "excluded",
    headline: `No common weighting of the ${input.models.length} timing models closes the gap: at least ${display.common_minimum_percent_lower}% stays unmatched (attained by ${model.name} alone)`,
    values,
    display,
    failures: [],
  };
}

export const commonCutCheck: CheckModule<CommonCutInput> = {
  kind: "pulsar-common-cut",
  read: readCommonCut,
  run: runCommonCut,
  labels: () => ({ arithmetic: "recomputed from tables", scope: "posterior weights", calibration: "cause unknown" }),
};
