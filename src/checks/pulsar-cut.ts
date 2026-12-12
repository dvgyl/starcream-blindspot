/**
 * PSR J0740+6620 full-grid Hall bound and direct-tail verification.
 *
 * Full mode (grid present): checks the strictly increasing grid, each model's
 * weights, every stored direct tail (at nodes, linear density, inside cells),
 * the joint at-node cross-checks, cut_ranks union === cut_nodes, and
 * recomputes the cut capacity from the grid. Then:
 *
 *   unmatched >= (cut_supply.lo - cut_capacity.hi) / D   (stored supply, recomputed capacity)
 *
 * Isolated mode (no grid): the same inequality from stored values only
 * (the Group B tamper fixture).
 */
import { fail } from "../exact/errors.ts";
import { ceilDiv, floorDiv } from "../exact/integer.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { midpointCells } from "./transport.ts";
import { checkFailed, Failures, units } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

type Pair = readonly [bigint, bigint];

export interface StoredTail {
  readonly threshold: string;
  readonly t: Rational;
  readonly atNodes: Pair;
  readonly linearDensity: Pair;
  readonly insideCells: Pair;
}

export interface CutModel {
  readonly name: string;
  readonly weights: readonly Rational[];
  readonly tails: readonly StoredTail[];
  /** Joint-record at-node tails (mass-joint tails_M1) to cross-check against the recomputed at-node tails. */
  readonly jointAtNodes: readonly { readonly threshold: string; readonly t: Rational; readonly value: Pair }[];
}

export interface CutInput {
  readonly denominator: bigint;
  readonly cutSupply: Pair;
  readonly cutCapacity: Pair;
  readonly unmatched: Pair;
  readonly grid:
    | {
        readonly x: readonly Rational[];
        readonly models: readonly CutModel[];
        readonly cutModel: string;
        readonly cutRanks: readonly Pair[];
        readonly cutNodes: readonly number[];
      }
    | undefined;
}

const KEYS = ["denominator", "cut_supply", "cut_capacity", "unmatched", "x", "expected_nodes", "models", "cut_model", "cut_ranks", "cut_nodes"];

export function readCut(p: JsonObject): CutInput {
  N.onlyKeys(p, KEYS, "payload");
  const denominator = N.positiveInteger(N.field(p, "denominator", "payload"), "payload.denominator");
  const pair = (v: JsonValue | undefined, path: string): Pair => N.integerInterval(v, path);
  const base = {
    denominator,
    cutSupply: pair(N.field(p, "cut_supply", "payload"), "payload.cut_supply"),
    cutCapacity: pair(N.field(p, "cut_capacity", "payload"), "payload.cut_capacity"),
    unmatched: pair(N.field(p, "unmatched", "payload"), "payload.unmatched"),
  };
  const xValue = N.optional(p, "x");
  if (xValue === undefined) {
    for (const key of ["expected_nodes", "models", "cut_model", "cut_ranks", "cut_nodes"]) {
      if (N.optional(p, key) !== undefined) fail("missing-field", `field ${key} needs the grid field x`, "payload");
    }
    return { ...base, grid: undefined };
  }
  const x = N.array(xValue, "payload.x").map((v, i) => N.exactNumber(v, `payload.x[${i}]`));
  const expected = N.optional(p, "expected_nodes");
  if (expected !== undefined && BigInt(x.length) !== N.positiveInteger(expected, "payload.expected_nodes")) {
    fail("wrong-length", `grid has ${x.length} nodes; expected ${N.integer(expected, "payload.expected_nodes")}`, "payload.x");
  }
  for (let i = 1; i < x.length; i++) if (!Q.gt(x[i]!, x[i - 1]!)) fail("grid-not-increasing", `x[${i}] is not above x[${i - 1}]`, "payload.x");
  const n = x.length;
  const models = N.array(N.field(p, "models", "payload"), "payload.models").map((mv, mi) => {
    const path = `payload.models[${mi}]`;
    const m = N.object(mv, path);
    N.onlyKeys(m, ["name", "weights", "tails", "joint_at_nodes"], path);
    const weights = N.array(N.field(m, "weights", path), `${path}.weights`, n).map((v, i) => {
      const w = N.exactNumber(v, `${path}.weights[${i}]`);
      if (Q.sign(w) < 0) fail("negative-weight", "weights must be >= 0", `${path}.weights[${i}]`);
      return w;
    });
    if (Q.sign(Q.sum(weights)) <= 0) fail("zero-total", "weights have total 0", `${path}.weights`);
    const tailsValue = N.optional(m, "tails");
    const tails = tailsValue === undefined ? [] : N.array(tailsValue, `${path}.tails`).map((tv, ti) => {
      const tp = `${path}.tails[${ti}]`;
      const t = N.object(tv, tp);
      N.onlyKeys(t, ["threshold", "at_nodes", "linear_density", "inside_cells"], tp);
      const threshold = N.string(N.field(t, "threshold", tp), `${tp}.threshold`);
      return {
        threshold,
        t: N.decimal(threshold, `${tp}.threshold`),
        atNodes: pair(N.field(t, "at_nodes", tp), `${tp}.at_nodes`),
        linearDensity: pair(N.field(t, "linear_density", tp), `${tp}.linear_density`),
        insideCells: pair(N.field(t, "inside_cells", tp), `${tp}.inside_cells`),
      };
    });
    const jointValue = N.optional(m, "joint_at_nodes");
    const jointAtNodes = jointValue === undefined ? [] : N.array(jointValue, `${path}.joint_at_nodes`).map((jv, ji) => {
      const jp = `${path}.joint_at_nodes[${ji}]`;
      const o = N.object(jv, jp);
      N.onlyKeys(o, ["threshold", "value"], jp);
      const threshold = N.string(N.field(o, "threshold", jp), `${jp}.threshold`);
      return { threshold, t: N.decimal(threshold, `${jp}.threshold`), value: pair(N.field(o, "value", jp), `${jp}.value`) };
    });
    return { name: N.string(N.field(m, "name", path), `${path}.name`), weights, tails, jointAtNodes };
  });
  const cutModel = N.string(N.field(p, "cut_model", "payload"), "payload.cut_model");
  if (!models.some((m) => m.name === cutModel)) fail("unknown-model", `cut_model ${cutModel} is not in models`, "payload.cut_model");
  const cutRanks = N.array(N.field(p, "cut_ranks", "payload"), "payload.cut_ranks").map((v, i) => {
    const path = `payload.cut_ranks[${i}]`;
    const [lo, hi] = N.integerInterval(v, path);
    if (lo < 0n || hi >= BigInt(n)) fail("index-out-of-range", `rank interval [${lo}, ${hi}] is outside 0..${n - 1}`, path);
    return [lo, hi] as Pair;
  });
  const cutNodes = N.array(N.field(p, "cut_nodes", "payload"), "payload.cut_nodes").map((v, i) => N.index(v, `payload.cut_nodes[${i}]`, n));
  for (let i = 1; i < cutNodes.length; i++) {
    if (cutNodes[i]! <= cutNodes[i - 1]!) fail("unsorted-index", "cut_nodes must be strictly increasing", `payload.cut_nodes[${i}]`);
  }
  return { ...base, grid: { x, models, cutModel, cutRanks, cutNodes } };
}

/** Enclosure [floor(D q), ceil(D q)] of a rational q at scale D. */
export function enclose(q: Rational, D: bigint): Pair {
  return [floorDiv(q.n * D, q.d), ceilDiv(q.n * D, q.d)];
}

/** Weight at nodes x_i >= t, normalized. */
export function atNodesTail(x: readonly Rational[], w: readonly Rational[], total: Rational, t: Rational): Rational {
  return Q.div(Q.sum(w.filter((_, i) => Q.ge(x[i]!, t))), total);
}

/** Cell-movement tail: [weight of cells with l_i >= t, weight of cells with u_i >= t], normalized. */
export function insideCellsTail(x: readonly Rational[], w: readonly Rational[], total: Rational, t: Rational): readonly [Rational, Rational] {
  const { l, u } = midpointCells(x);
  return [Q.div(Q.sum(w.filter((_, i) => Q.ge(l[i]!, t))), total), Q.div(Q.sum(w.filter((_, i) => Q.ge(u[i]!, t))), total)];
}

/** Linear-interpolated density: trapezoid integral from t to x_max over the full trapezoid integral. */
export function linearDensityTail(x: readonly Rational[], w: readonly Rational[], t: Rational): Rational {
  const half = Q.rational(1n, 2n);
  let full = Q.ZERO;
  let tail = Q.ZERO;
  for (let i = 0; i + 1 < x.length; i++) {
    const a = x[i]!;
    const b = x[i + 1]!;
    const fa = w[i]!;
    const fb = w[i + 1]!;
    full = Q.add(full, Q.mul(Q.mul(Q.add(fa, fb), Q.sub(b, a)), half));
    if (Q.le(b, t)) continue;
    if (Q.ge(a, t)) {
      tail = Q.add(tail, Q.mul(Q.mul(Q.add(fa, fb), Q.sub(b, a)), half));
    } else {
      const ft = Q.add(fa, Q.div(Q.mul(Q.sub(fb, fa), Q.sub(t, a)), Q.sub(b, a)));
      tail = Q.add(tail, Q.mul(Q.mul(Q.add(ft, fb), Q.sub(b, t)), half));
    }
  }
  if (Q.sign(full) <= 0) fail("zero-total", "the linear density has zero integral");
  return Q.div(tail, full);
}

const samePair = (a: Pair, b: Pair): boolean => a[0] === b[0] && a[1] === b[1];
const showPair = (p: Pair): string => `[${p[0]}, ${p[1]}]`;

export function runCut(input: CutInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const D = input.denominator;
  const values: Record<string, string> = {};
  let capacity = input.cutCapacity;

  if (input.grid !== undefined) {
    const { x, models, cutModel, cutRanks, cutNodes } = input.grid;
    trace.pass("grid", `${x.length} strictly increasing nodes`);
    let tailsChecked = 0;
    let crossChecked = 0;
    for (const m of models) {
      const total = Q.sum(m.weights);
      trace.pass("normalization", `${m.name}: ${x.length} nonnegative weights, total ${Q.toFractionString(total)} > 0`);
      for (const tail of m.tails) {
        const at = enclose(atNodesTail(x, m.weights, total, tail.t), D);
        const lin = enclose(linearDensityTail(x, m.weights, tail.t), D);
        const [cellLo, cellHi] = insideCellsTail(x, m.weights, total, tail.t);
        const cells: Pair = [enclose(cellLo, D)[0], enclose(cellHi, D)[1]];
        const ok = samePair(at, tail.atNodes) && samePair(lin, tail.linearDensity) && samePair(cells, tail.insideCells);
        if (!ok) {
          failures.add("tail-mismatch", `${m.name} at ${tail.threshold}: recomputed at_nodes ${showPair(at)}, linear ${showPair(lin)}, cells ${showPair(cells)} differ from stored ${showPair(tail.atNodes)}, ${showPair(tail.linearDensity)}, ${showPair(tail.insideCells)}`, trace);
        }
        tailsChecked++;
      }
      for (const j of m.jointAtNodes) {
        const at = enclose(atNodesTail(x, m.weights, total, j.t), D);
        if (!samePair(at, j.value)) failures.add("cross-check-mismatch", `${m.name} at ${j.threshold}: joint record ${showPair(j.value)} differs from recomputed ${showPair(at)}`, trace);
        crossChecked++;
      }
    }
    trace.require(!failures.any, "direct-tails", `${tailsChecked} direct tails recomputed; ${crossChecked} joint cross-checks`);
    values.tails_checked = String(tailsChecked);
    values.cross_checks = String(crossChecked);

    const union = new Set<number>();
    for (const [lo, hi] of cutRanks) for (let i = Number(lo); i <= Number(hi); i++) union.add(i);
    const unionOk = union.size === cutNodes.length && cutNodes.every((i) => union.has(i));
    if (!trace.require(unionOk, "cut-ranks", `${cutRanks.length} inclusive rank intervals; union has ${union.size} nodes; cut_nodes has ${cutNodes.length}`)) {
      failures.add("cut-ranks-mismatch", "the union of cut_ranks is not cut_nodes");
    }
    const model = models.find((m) => m.name === cutModel)!;
    const total = Q.sum(model.weights);
    const recomputed = enclose(Q.div(Q.sum(cutNodes.map((i) => model.weights[i]!)), total), D);
    values.capacity_lower = recomputed[0].toString();
    values.capacity_upper = recomputed[1].toString();
    if (!trace.require(samePair(recomputed, input.cutCapacity), "cut-capacity", `recomputed capacity ${showPair(recomputed)} on ${cutNodes.length} nodes; stored ${showPair(input.cutCapacity)}`)) {
      failures.add("capacity-mismatch", `recomputed capacity ${showPair(recomputed)} differs from stored ${showPair(input.cutCapacity)}`);
    }
    capacity = recomputed;
    values.nodes = String(x.length);
  }

  const lower = input.cutSupply[0] - capacity[1];
  const claimed = input.unmatched[0];
  values.supply_lower = input.cutSupply[0].toString();
  values.unmatched_lower = lower.toString();
  values.claimed_lower = claimed.toString();
  values.denominator = D.toString();
  const percent = Q.rational(lower * 100n, D);
  const display = { unmatched_percent_lower: Q.formatLower(percent, ctx.places) };
  trace.pass("hall-bound", `cut_supply.lo ${input.cutSupply[0]} - cut_capacity.hi ${capacity[1]} = ${lower}; claimed lower ${claimed}`);
  trace.pass("stored-upper", `the stored upper bound ${input.unmatched[1]} is a stored result; the records hold no matching witness`);

  if (failures.any) return checkFailed("Check failed: a stored value does not match the recomputed value", failures.list, values, display);
  if (lower < claimed) {
    const short = claimed - lower;
    failures.add("claim-not-met", `proven lower bound ${lower} is below the claimed ${claimed}`, trace);
    return checkFailed(`Check failed · Short by ${units(short)}`, failures.list, values, display);
  }
  if (lower <= 0n) return { verdict: "unresolved", headline: "Unresolved: the cut gives no positive bound", values, display, failures: [] };
  return { verdict: "excluded", headline: `Tables disagree: at least ${display.unmatched_percent_lower}% cannot match across the full grid`, values, display, failures: [] };
}

export const cutCheck: CheckModule<CutInput> = {
  kind: "pulsar-cut",
  read: readCut,
  run: runCut,
  labels: (input) => ({
    arithmetic: input.grid === undefined ? "stored supply + stored capacity" : "stored supply + recomputed capacity",
    scope: "posterior weights",
    calibration: "cause unknown",
  }),
};
