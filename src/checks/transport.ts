/**
 * Exact closed-cell transport between two 1D weight tables on one grid.
 *
 * Each table puts weight on grid nodes x_0 < ... < x_{n-1}. Weight at node i
 * may move anywhere inside the closed midpoint cell [l_i, u_i]. Two cells can
 * exchange weight when they share at least one point (u_i >= l_j and u_j >= l_i).
 * The check finds the largest matchable weight with a greedy interval
 * matching and proves it optimal with a Hall cut:
 *
 *   matched + (supply(S) - capacity(N(S))) === A * B
 *
 * Integer scaling: source supply a_i * B, destination capacity b_j * A.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { ceilDiv } from "../exact/integer.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import type { Trace } from "../evidence/trace.ts";
import { checkFailed, Failures, units } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export const MAX_TRANSPORT_NODES = 5000;

export interface TransportInput {
  readonly x: readonly Rational[];
  readonly a: readonly Rational[];
  readonly b: readonly Rational[];
  readonly unit: string;
  readonly labels: readonly [string, string];
  readonly thresholds: readonly { readonly text: string; readonly value: Rational }[];
  /** A claimed lower bound on the unmatched fraction. The check confirms or rejects it. */
  readonly claimedUnmatchedLower: Rational | undefined;
  /** Scope label chosen by the trusted adapter. */
  readonly scope: "posterior weights" | "weights as given";
}

const KEYS = ["x", "a", "b", "unit", "labels", "thresholds", "claimed_unmatched_lower", "scope"];

export function readTransport(p: JsonObject): TransportInput {
  N.onlyKeys(p, KEYS, "payload");
  const xs = N.array(N.field(p, "x", "payload"), "payload.x");
  if (xs.length < 1 || xs.length > MAX_TRANSPORT_NODES) fail("bad-size", `grid must have 1..${MAX_TRANSPORT_NODES} nodes, got ${xs.length}`, "payload.x");
  const x = xs.map((v, i) => N.exactNumber(v, `payload.x[${i}]`));
  for (let i = 1; i < x.length; i++) {
    if (!Q.gt(x[i]!, x[i - 1]!)) fail("grid-not-increasing", `x[${i}] is not above x[${i - 1}]`, "payload.x");
  }
  const column = (key: string): Rational[] =>
    N.array(N.field(p, key, "payload"), `payload.${key}`, x.length).map((v, i) => {
      const w = N.exactNumber(v, `payload.${key}[${i}]`);
      if (Q.sign(w) < 0) fail("negative-weight", "weights must be >= 0", `payload.${key}[${i}]`);
      return w;
    });
  const a = column("a");
  const b = column("b");
  if (Q.sign(Q.sum(a)) <= 0) fail("zero-total", "column a has total 0", "payload.a");
  if (Q.sign(Q.sum(b)) <= 0) fail("zero-total", "column b has total 0", "payload.b");
  const unitValue = N.optional(p, "unit");
  const labelsValue = N.optional(p, "labels");
  const labels = labelsValue === undefined ? (["Table A", "Table B"] as const) : (N.array(labelsValue, "payload.labels", 2).map((v, i) => N.string(v, `payload.labels[${i}]`)) as [string, string]);
  const thresholdsValue = N.optional(p, "thresholds");
  const thresholds = thresholdsValue === undefined ? [] : N.array(thresholdsValue, "payload.thresholds").map((v, i) => {
    const text = N.string(v, `payload.thresholds[${i}]`);
    return { text, value: N.exactNumber(text, `payload.thresholds[${i}]`) };
  });
  const claimed = N.optional(p, "claimed_unmatched_lower");
  const scopeValue = N.optional(p, "scope");
  const scope = scopeValue === undefined ? "weights as given" : N.string(scopeValue, "payload.scope");
  if (scope !== "weights as given" && scope !== "posterior weights") fail("bad-scope", "scope must be \"weights as given\" or \"posterior weights\"", "payload.scope");
  return {
    x,
    a,
    b,
    unit: unitValue === undefined ? "" : N.string(unitValue, "payload.unit"),
    labels,
    thresholds,
    claimedUnmatchedLower: claimed === undefined ? undefined : N.fraction(claimed, "payload.claimed_unmatched_lower"),
    scope,
  };
}

/** Scale a nonnegative rational column to integers by the LCM of its denominators. */
export function clearDenominators(column: readonly Rational[]): bigint[] {
  let l = 1n;
  for (const v of column) l = (l / gcdBig(l, v.d)) * v.d;
  return column.map((v) => (v.n * l) / v.d);
}

function gcdBig(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/** Closed midpoint cells: l_0 = x_0, l_i = (x_{i-1}+x_i)/2, u_i = (x_i+x_{i+1})/2, u_{n-1} = x_{n-1}. */
export function midpointCells(x: readonly Rational[]): { l: Rational[]; u: Rational[] } {
  const half = Q.rational(1n, 2n);
  const mid = x.slice(1).map((v, i) => Q.mul(Q.add(x[i]!, v), half));
  return { l: [x[0]!, ...mid], u: [...mid, x[x.length - 1]!] };
}

export interface Flow {
  readonly source: number;
  readonly destination: number;
  readonly amount: bigint;
}

export interface TransportSolution {
  readonly A: bigint;
  readonly B: bigint;
  readonly total: bigint;
  readonly supply: readonly bigint[];
  readonly capacity: readonly bigint[];
  readonly flows: readonly Flow[];
  readonly matched: bigint;
  readonly hallSources: readonly number[];
  readonly hallDestinations: readonly number[];
  readonly hallSupply: bigint;
  readonly hallCapacity: bigint;
  readonly deficit: bigint;
  /** Compatible destination range [lo, hi] for each source. */
  readonly ranges: readonly (readonly [number, number])[];
}

const compatible = (l: readonly Rational[], u: readonly Rational[], i: number, j: number): boolean => Q.ge(u[i]!, l[j]!) && Q.ge(u[j]!, l[i]!);

/** Greedy earliest-deadline matching plus alternating-reachability Hall cut. Pure; no checks of its own result. */
export function solveTransport(x: readonly Rational[], aInt: readonly bigint[], bInt: readonly bigint[]): TransportSolution {
  const n = x.length;
  const { l, u } = midpointCells(x);
  const A = aInt.reduce((s, v) => s + v, 0n);
  const B = bInt.reduce((s, v) => s + v, 0n);
  const supply = aInt.map((v) => v * B);
  const capacity = bInt.map((v) => v * A);

  // Compatible destinations of source i form a contiguous range because l and u are nondecreasing.
  const ranges: [number, number][] = [];
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    while (!Q.ge(u[lo]!, l[i]!)) lo++;
    if (hi < lo) hi = lo;
    while (hi + 1 < n && Q.le(l[hi + 1]!, u[i]!)) hi++;
    ranges.push([lo, hi]);
  }

  // Sources in order of increasing right endpoint u_i (index order, since u is nondecreasing).
  const left = capacity.slice();
  const flows: Flow[] = [];
  const sent = new Array<bigint>(n).fill(0n);
  let pointer = 0;
  for (let i = 0; i < n; i++) {
    const [rlo, rhi] = ranges[i]!;
    if (pointer < rlo) pointer = rlo;
    while (pointer < n && left[pointer] === 0n) pointer++;
    let remaining = supply[i]!;
    for (let j = pointer; j <= rhi && remaining > 0n; j++) {
      const take = remaining < left[j]! ? remaining : left[j]!;
      if (take === 0n) continue;
      left[j] = left[j]! - take;
      remaining -= take;
      sent[i] = sent[i]! + take;
      flows.push({ source: i, destination: j, amount: take });
    }
  }
  const matched = flows.reduce((s, f) => s + f.amount, 0n);

  // Alternating reachability: unmatched sources -> compatible destinations -> sources that send flow there.
  const sendersTo: number[][] = Array.from({ length: n }, () => []);
  for (const f of flows) sendersTo[f.destination]!.push(f.source);
  const inS = new Array<boolean>(n).fill(false);
  const inN = new Array<boolean>(n).fill(false);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (sent[i]! < supply[i]!) {
      inS[i] = true;
      queue.push(i);
    }
  }
  while (queue.length > 0) {
    const i = queue.pop()!;
    const [rlo, rhi] = ranges[i]!;
    for (let j = rlo; j <= rhi; j++) {
      if (inN[j]) continue;
      inN[j] = true;
      for (const s of sendersTo[j]!) {
        if (!inS[s]) {
          inS[s] = true;
          queue.push(s);
        }
      }
    }
  }
  const hallSources = [...inS.keys()].filter((i) => inS[i]);
  const hallDestinations = [...inN.keys()].filter((j) => inN[j]);
  const hallSupply = hallSources.reduce((s, i) => s + supply[i]!, 0n);
  const hallCapacity = hallDestinations.reduce((s, j) => s + capacity[j]!, 0n);
  return { A, B, total: A * B, supply, capacity, flows, matched, hallSources, hallDestinations, hallSupply, hallCapacity, deficit: hallSupply - hallCapacity, ranges };
}

/** Independent checks on a solution: feasible flows, correct neighborhoods, and the exact optimality identity. */
export function certifyTransport(x: readonly Rational[], s: TransportSolution, failures: Failures, trace: Trace): void {
  const n = x.length;
  const { l, u } = midpointCells(x);
  const out = new Array<bigint>(n).fill(0n);
  const into = new Array<bigint>(n).fill(0n);
  let flowsOk = true;
  for (const f of s.flows) {
    if (f.amount <= 0n || !compatible(l, u, f.source, f.destination)) flowsOk = false;
    out[f.source] = out[f.source]! + f.amount;
    into[f.destination] = into[f.destination]! + f.amount;
  }
  for (let i = 0; i < n; i++) if (out[i]! > s.supply[i]! || into[i]! > s.capacity[i]!) flowsOk = false;
  if (!trace.require(flowsOk, "flows-feasible", `${s.flows.length} flows respect cell contact, supplies and capacities`)) {
    failures.add("infeasible-flow", "a flow breaks cell contact, a supply or a capacity");
  }
  // Each range must be exactly the compatible set: ends compatible, neighbors outside not compatible.
  let rangesOk = true;
  s.ranges.forEach(([lo, hi], i) => {
    if (!compatible(l, u, i, lo) || !compatible(l, u, i, hi)) rangesOk = false;
    if (lo > 0 && compatible(l, u, i, lo - 1)) rangesOk = false;
    if (hi < n - 1 && compatible(l, u, i, hi + 1)) rangesOk = false;
  });
  const inN = new Set(s.hallDestinations);
  for (const i of s.hallSources) {
    const [lo, hi] = s.ranges[i]!;
    for (let j = lo; j <= hi; j++) if (!inN.has(j)) rangesOk = false;
  }
  if (!trace.require(rangesOk, "hall-neighborhood", `N(S) contains every cell that touches a cell in S (|S| = ${s.hallSources.length}, |N(S)| = ${s.hallDestinations.length})`)) {
    failures.add("bad-neighborhood", "the Hall neighborhood misses a touching cell");
  }
  const identity = s.matched + s.deficit === s.total;
  if (!trace.require(identity, "optimality-identity", `matched ${s.matched} + (supply(S) ${s.hallSupply} - capacity(N(S)) ${s.hallCapacity}) = ${s.matched + s.deficit}; A*B = ${s.total}`)) {
    failures.add("optimality-identity", "matched + supply(S) - capacity(N(S)) is not A*B");
  }
}

/** Probability at or above t when each value moves inside its closed cell: [cells entirely >= t, cells reaching t]. */
export function cellTail(column: readonly bigint[], total: bigint, l: readonly Rational[], u: readonly Rational[], t: Rational): readonly [Rational, Rational] {
  let lower = 0n;
  let upper = 0n;
  column.forEach((w, i) => {
    if (Q.ge(l[i]!, t)) lower += w;
    if (Q.ge(u[i]!, t)) upper += w;
  });
  return [Q.rational(lower, total), Q.rational(upper, total)];
}

export function runTransport(input: TransportInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const aInt = clearDenominators(input.a);
  const bInt = clearDenominators(input.b);
  trace.pass("read", `${input.x.length} nodes; strictly increasing grid; nonnegative weights with positive totals`);
  const s = solveTransport(input.x, aInt, bInt);
  trace.pass("greedy-matching", `matched ${s.matched} of ${s.total} (A = ${s.A}, B = ${s.B})`);
  certifyTransport(input.x, s, failures, trace);

  const fraction = Q.rational(s.deficit, s.total);
  const tvNumerator = aInt.reduce((acc, a, i) => {
    const d = a * s.B - bInt[i]! * s.A;
    return acc + (d < 0n ? -d : d);
  }, 0n);
  const totalVariation = Q.rational(tvNumerator, 2n * s.total);
  const values: Record<string, string> = {
    nodes: String(input.x.length),
    A: s.A.toString(),
    B: s.B.toString(),
    total: s.total.toString(),
    matched: s.matched.toString(),
    deficit: s.deficit.toString(),
    hall_sources: String(s.hallSources.length),
    hall_destinations: String(s.hallDestinations.length),
    hall_supply: s.hallSupply.toString(),
    hall_capacity: s.hallCapacity.toString(),
    unmatched_fraction: Q.toFractionString(fraction),
    total_variation: Q.toFractionString(totalVariation),
  };
  const percent = Q.mul(fraction, Q.fromInteger(100n));
  const display: Record<string, string> = {
    unmatched_percent_lower: Q.formatLower(percent, ctx.places),
    total_variation_lower: Q.formatLower(totalVariation, ctx.places),
  };

  const { l, u } = midpointCells(input.x);
  for (const t of input.thresholds) {
    const ta = cellTail(aInt, s.A, l, u, t.value);
    const tb = cellTail(bInt, s.B, l, u, t.value);
    const gap = Q.max(Q.ZERO, Q.max(Q.sub(tb[0], ta[1]), Q.sub(ta[0], tb[1])));
    values[`tail_a_lower@${t.text}`] = Q.toFractionString(ta[0]);
    values[`tail_a_upper@${t.text}`] = Q.toFractionString(ta[1]);
    values[`tail_b_lower@${t.text}`] = Q.toFractionString(tb[0]);
    values[`tail_b_upper@${t.text}`] = Q.toFractionString(tb[1]);
    values[`threshold_gap@${t.text}`] = Q.toFractionString(gap);
    display[`threshold_gap_pp_lower@${t.text}`] = Q.formatLower(Q.mul(gap, Q.fromInteger(100n)), ctx.places);
    trace.pass("threshold", `at ${t.text}: ${input.labels[0]} in [${Q.toFractionString(ta[0])}, ${Q.toFractionString(ta[1])}], ${input.labels[1]} in [${Q.toFractionString(tb[0])}, ${Q.toFractionString(tb[1])}]`);
  }

  if (failures.any) return checkFailed("Check failed: the matching certificate is not valid", failures.list, values, display);

  if (input.claimedUnmatchedLower !== undefined) {
    const claimed = input.claimedUnmatchedLower;
    values.claimed_unmatched_lower = Q.toFractionString(claimed);
    if (Q.lt(fraction, claimed)) {
      const shortBy = Q.sub(claimed, fraction);
      failures.add("claim-not-met", `the proven unmatched fraction is below the claim by ${Q.toFractionString(shortBy)}`, trace);
      return checkFailed(`Check failed · Short by ${units(ceilDiv(shortBy.n * s.total, shortBy.d))} of ${s.total}`, failures.list, values, display);
    }
    trace.pass("claim", `proven unmatched fraction ${Q.toFractionString(fraction)} >= claimed ${Q.toFractionString(claimed)}`);
  }

  if (s.deficit > 0n) {
    return { verdict: "excluded", headline: `At least ${display.unmatched_percent_lower}% cannot match across the full grid`, values, display, failures: [] };
  }
  return { verdict: "fits", headline: "Compatible: every value can match inside its cell", values, display, failures: [] };
}

export const transportCheck: CheckModule<TransportInput> = {
  kind: "transport",
  read: readTransport,
  run: runTransport,
  // An unpinned file cannot claim "posterior weights"; only pinned inputs keep the adapter's scope.
  labels: (input, origin) => {
    const scope = origin === "unpinned" ? "weights as given" : input.scope;
    return { arithmetic: "recomputed from tables", scope, calibration: scope === "posterior weights" ? "cause unknown" : "not checked" };
  },
};

/** Payload writer used by adapters and export. */
export function writeTransport(input: {
  x: readonly string[];
  a: readonly string[];
  b: readonly string[];
  unit?: string;
  labels?: readonly [string, string];
  thresholds?: readonly string[];
  claimedUnmatchedLower?: string;
  scope?: TransportInput["scope"];
}): CanonicalValue {
  return {
    x: input.x,
    a: input.a,
    b: input.b,
    unit: input.unit,
    labels: input.labels,
    thresholds: input.thresholds,
    claimed_unmatched_lower: input.claimedUnmatchedLower,
    scope: input.scope,
  };
}
