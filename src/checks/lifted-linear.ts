/**
 * General lifted-linear certificates over exact rationals.
 *
 * A system has variables x in Q^n and rows a_r . x <= b_r ("le") or = b_r ("eq").
 * Some coordinates may be observed; the rest are lifted (auxiliary) variables.
 *
 * feasible:   witness x satisfies every row.
 * infeasible: multipliers y (y_r >= 0 on "le" rows) with sum_r y_r a_r = 0 and y . b < 0 (Farkas).
 * lower:      minimize c . x. Multipliers y with sum_r y_r a_r = -c prove c . x >= -y . b.
 * distance:   observed coordinates O, data mean mu, covariance C (symmetric, positive definite).
 *             w = sum_r y_r a_r must vanish on lifted coordinates; beta = y . b; margin m = w_O . mu - beta > 0.
 *             Every feasible x has (x_O - mu)^T C^-1 (x_O - mu) >= m^2 / (w_O^T C w_O).
 *             Positive definiteness is proven by an exact LDL^T factorization with all pivots > 0.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import type { Trace } from "../evidence/trace.ts";
import { checkFailed, Failures } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

export const LIFTED_KINDS = ["feasible", "infeasible", "lower", "distance"] as const;
export type LiftedKind = (typeof LIFTED_KINDS)[number];

export interface LinearRow {
  readonly terms: ReadonlyArray<readonly [number, Rational]>;
  readonly rhs: Rational;
  readonly sense: "le" | "eq";
}

export interface LiftedInput {
  readonly certificate: LiftedKind;
  readonly variables: number;
  readonly rows: readonly LinearRow[];
  readonly witness: readonly Rational[] | undefined;
  readonly multipliers: readonly Rational[] | undefined;
  readonly objective: ReadonlyArray<readonly [number, Rational]> | undefined;
  readonly claimedLower: Rational | undefined;
  readonly observed: readonly number[] | undefined;
  readonly mean: readonly Rational[] | undefined;
  readonly covariance: readonly (readonly Rational[])[] | undefined;
}

export const MAX_VARIABLES = 10_000;
export const MAX_ROWS = 100_000;

function readTerms(v: JsonValue | undefined, path: string, n: number): Array<readonly [number, Rational]> {
  const out: Array<readonly [number, Rational]> = [];
  let previous = -1;
  N.array(v, path).forEach((entry, k) => {
    const p = `${path}[${k}]`;
    const pair = N.array(entry, p, 2);
    const i = N.index(pair[0], `${p}[0]`, n);
    if (i === previous) fail("duplicate-index", `duplicate variable index ${i}`, p);
    if (i < previous) fail("unsorted-index", `variable index ${i} is not increasing`, p);
    previous = i;
    out.push([i, N.exactNumber(pair[1], `${p}[1]`)]);
  });
  return out;
}

const numbers = (v: JsonValue | undefined, path: string, length: number): Rational[] => N.array(v, path, length).map((x, i) => N.exactNumber(x, `${path}[${i}]`));

export function readLifted(p: JsonObject): LiftedInput {
  N.onlyKeys(p, ["certificate", "variables", "rows", "witness", "multipliers", "objective", "claimed_lower", "observed", "mean", "covariance"], "payload");
  const certificate = N.string(N.field(p, "certificate", "payload"), "payload.certificate");
  if (!(LIFTED_KINDS as readonly string[]).includes(certificate)) fail("bad-certificate", `certificate must be one of ${LIFTED_KINDS.join(", ")}`, "payload.certificate");
  const n = Number(N.positiveInteger(N.field(p, "variables", "payload"), "payload.variables"));
  if (n > MAX_VARIABLES) fail("bad-size", `at most ${MAX_VARIABLES} variables`, "payload.variables");
  const rowsValue = N.array(N.field(p, "rows", "payload"), "payload.rows");
  if (rowsValue.length > MAX_ROWS) fail("bad-size", `at most ${MAX_ROWS} rows`, "payload.rows");
  const rows = rowsValue.map((rv, r) => {
    const path = `payload.rows[${r}]`;
    const o = N.object(rv, path);
    N.onlyKeys(o, ["terms", "rhs", "sense"], path);
    const sense = N.string(N.field(o, "sense", path), `${path}.sense`);
    if (sense !== "le" && sense !== "eq") fail("bad-sense", "sense must be \"le\" or \"eq\"", `${path}.sense`);
    return { terms: readTerms(N.field(o, "terms", path), `${path}.terms`, n), rhs: N.exactNumber(N.field(o, "rhs", path), `${path}.rhs`), sense: sense as "le" | "eq" };
  });
  const opt = (key: string): JsonValue | undefined => N.optional(p, key);
  const need = (key: string): JsonValue => {
    const v = opt(key);
    if (v === undefined) fail("missing-field", `a ${certificate} certificate needs ${key}`, "payload");
    return v;
  };
  const kind = certificate as LiftedKind;
  const allowed: Record<LiftedKind, string[]> = {
    feasible: ["witness"],
    infeasible: ["multipliers"],
    lower: ["multipliers", "objective", "claimed_lower"],
    distance: ["multipliers", "claimed_lower", "observed", "mean", "covariance"],
  };
  for (const key of ["witness", "multipliers", "objective", "claimed_lower", "observed", "mean", "covariance"]) {
    if (opt(key) !== undefined && !allowed[kind].includes(key)) fail("unknown-field", `a ${kind} certificate has no field ${key}`, "payload");
  }
  const has = (key: string): boolean => allowed[kind].includes(key);
  const multipliers = has("multipliers") ? numbers(need("multipliers"), "payload.multipliers", rows.length) : undefined;
  multipliers?.forEach((y, r) => {
    if (rows[r]!.sense === "le" && Q.sign(y) < 0) fail("negative-multiplier", "multipliers of \"le\" rows must be >= 0", `payload.multipliers[${r}]`);
  });
  let observed: number[] | undefined;
  let mean: Rational[] | undefined;
  let covariance: Rational[][] | undefined;
  if (kind === "distance") {
    observed = N.array(need("observed"), "payload.observed").map((v, i) => N.index(v, `payload.observed[${i}]`, n));
    if (observed.length < 1) fail("bad-size", "at least one observed coordinate is required", "payload.observed");
    if (new Set(observed).size !== observed.length) fail("duplicate-index", "observed indices must be unique", "payload.observed");
    const k = observed.length;
    mean = numbers(need("mean"), "payload.mean", k);
    covariance = N.array(need("covariance"), "payload.covariance", k).map((row, i) => numbers(row, `payload.covariance[${i}]`, k));
  }
  return {
    certificate: kind,
    variables: n,
    rows,
    witness: has("witness") ? numbers(need("witness"), "payload.witness", n) : undefined,
    multipliers,
    objective: has("objective") ? readTerms(need("objective"), "payload.objective", n) : undefined,
    claimedLower: has("claimed_lower") ? N.exactNumber(need("claimed_lower"), "payload.claimed_lower") : undefined,
    observed,
    mean,
    covariance,
  };
}

/** sum_r y_r a_r as a dense vector. */
export function combineRows(rows: readonly LinearRow[], y: readonly Rational[], n: number): Rational[] {
  const out = new Array<Rational>(n).fill(Q.ZERO);
  rows.forEach((row, r) => {
    const yr = y[r]!;
    if (Q.sign(yr) === 0) return;
    for (const [i, a] of row.terms) out[i] = Q.add(out[i]!, Q.mul(yr, a));
  });
  return out;
}

export function combineRhs(rows: readonly LinearRow[], y: readonly Rational[]): Rational {
  return Q.sum(rows.map((row, r) => Q.mul(y[r]!, row.rhs)));
}

/**
 * Exact LDL^T of a symmetric matrix. Returns the pivots D_i, or a reason when
 * the matrix is not symmetric or a pivot is not positive (not positive definite).
 */
export function ldlPivots(c: readonly (readonly Rational[])[]): { readonly pivots: Rational[] } | { readonly error: string } {
  const k = c.length;
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (!Q.eq(c[i]![j]!, c[j]![i]!)) return { error: `covariance is not symmetric at (${i}, ${j})` };
  const L: Rational[][] = Array.from({ length: k }, () => new Array<Rational>(k).fill(Q.ZERO));
  const D: Rational[] = [];
  for (let j = 0; j < k; j++) {
    let dj = c[j]![j]!;
    for (let m = 0; m < j; m++) dj = Q.sub(dj, Q.mul(Q.mul(L[j]![m]!, L[j]![m]!), D[m]!));
    if (Q.sign(dj) <= 0) return { error: `pivot ${j} is ${Q.toFractionString(dj)}; the covariance is not positive definite` };
    D.push(dj);
    for (let i = j + 1; i < k; i++) {
      let v = c[i]![j]!;
      for (let m = 0; m < j; m++) v = Q.sub(v, Q.mul(Q.mul(L[i]![m]!, L[j]![m]!), D[m]!));
      L[i]![j] = Q.div(v, dj);
    }
  }
  return { pivots: D };
}

function rowValue(row: LinearRow, x: readonly Rational[]): Rational {
  return Q.sum(row.terms.map(([i, a]) => Q.mul(a, x[i]!)));
}

function zeroOutside(w: readonly Rational[], keep: ReadonlySet<number>, failures: Failures, trace: Trace, what: string): void {
  const bad = w.map((v, i) => (Q.sign(v) !== 0 && !keep.has(i) ? i : -1)).filter((i) => i >= 0);
  if (!trace.require(bad.length === 0, "combination", `${what}; ${bad.length} nonzero entries where zero is required`)) {
    failures.add("combination-not-zero", `the row combination is nonzero at variable ${bad[0]}`);
  }
}

export function runLifted(input: LiftedInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const n = input.variables;
  const values: Record<string, string> = { certificate: input.certificate, variables: String(n), rows: String(input.rows.length) };
  const display: Record<string, string> = {};
  trace.pass("read", `${input.certificate} certificate: ${n} variables, ${input.rows.length} rows`);

  switch (input.certificate) {
    case "feasible": {
      const x = input.witness!;
      let minSlack: Rational | undefined;
      let violated = -1;
      input.rows.forEach((row, r) => {
        const slack = Q.sub(row.rhs, rowValue(row, x));
        const ok = row.sense === "eq" ? Q.sign(slack) === 0 : Q.sign(slack) >= 0;
        if (!ok && violated < 0) violated = r;
        if (row.sense === "le" && (minSlack === undefined || Q.lt(slack, minSlack))) minSlack = slack;
      });
      values.min_slack = minSlack === undefined ? "none" : Q.toFractionString(minSlack);
      if (!trace.require(violated < 0, "rows", violated < 0 ? `every row holds; minimum slack ${values.min_slack}` : `row ${violated} fails`)) {
        failures.add("row-violated", `the witness breaks row ${violated}`);
      }
      if (failures.any) return checkFailed("Check failed: the witness breaks a row", failures.list, values, display);
      return { verdict: "fits", headline: "Fits: the witness satisfies every row", values, display, failures: [] };
    }
    case "infeasible": {
      const y = input.multipliers!;
      zeroOutside(combineRows(input.rows, y, n), new Set(), failures, trace, "sum_r y_r a_r = 0");
      const rhs = combineRhs(input.rows, y);
      values.combined_rhs = Q.toFractionString(rhs);
      if (!trace.require(Q.sign(rhs) < 0, "farkas", `y . b = ${values.combined_rhs} < 0`)) failures.add("not-negative", `y . b = ${values.combined_rhs} is not negative`);
      if (failures.any) return checkFailed("Check failed: the infeasibility certificate is not valid", failures.list, values, display);
      return { verdict: "excluded", headline: "Excluded: no point satisfies every row", values, display, failures: [] };
    }
    case "lower": {
      const y = input.multipliers!;
      const w = combineRows(input.rows, y, n);
      for (const [i, c] of input.objective!) w[i] = Q.add(w[i]!, c);
      zeroOutside(w, new Set(), failures, trace, "sum_r y_r a_r + c = 0");
      const proven = Q.neg(combineRhs(input.rows, y));
      return finishLower(proven, input.claimedLower!, values, display, failures, trace, ctx.places, "c . x");
    }
    case "distance": {
      const y = input.multipliers!;
      const observed = input.observed!;
      const w = combineRows(input.rows, y, n);
      zeroOutside(w, new Set(observed), failures, trace, "the combination vanishes on lifted variables");
      const beta = combineRhs(input.rows, y);
      const wo = observed.map((i) => w[i]!);
      const margin = Q.sub(Q.sum(wo.map((v, k) => Q.mul(v, input.mean![k]!))), beta);
      values.margin = Q.toFractionString(margin);
      const ldl = ldlPivots(input.covariance!);
      if ("error" in ldl) {
        failures.add("covariance-not-positive-definite", ldl.error, trace);
        return checkFailed("Check failed: the covariance is not symmetric positive definite", failures.list, values, display);
      }
      trace.pass("ldl", `exact LDL^T: ${ldl.pivots.length} pivots, all > 0`);
      const cov = input.covariance!;
      const quad = Q.sum(wo.flatMap((wi, i) => wo.map((wj, j) => Q.mul(Q.mul(wi, cov[i]![j]!), wj))));
      values.w_c_w = Q.toFractionString(quad);
      if (!trace.require(Q.sign(margin) > 0, "margin", `m = w . mu - beta = ${values.margin} > 0`)) failures.add("margin-not-positive", `margin ${values.margin} is not positive`);
      if (Q.sign(quad) <= 0) failures.add("zero-direction", "w^T C w is not positive; the combination is zero on observed variables", trace);
      if (failures.any) return checkFailed("Check failed: the distance certificate is not valid", failures.list, values, display);
      const proven = Q.div(Q.mul(margin, margin), quad);
      return finishLower(proven, input.claimedLower!, values, display, failures, trace, ctx.places, "(x - mu)^T C^-1 (x - mu)");
    }
  }
}

function finishLower(
  proven: Rational,
  claimed: Rational,
  values: Record<string, string>,
  display: Record<string, string>,
  failures: Failures,
  trace: Trace,
  places: number,
  what: string,
): CheckOutcome {
  values.proven_lower = Q.toFractionString(proven);
  values.claimed_lower = Q.toFractionString(claimed);
  display.proven_lower = Q.formatLower(proven, places);
  if (!failures.any) {
    // Cross-multiplied comparison: claimed.n * proven.d <= proven.n * claimed.d.
    if (!trace.require(Q.le(claimed, proven), "claim", `${what} >= ${values.proven_lower}; claimed ${values.claimed_lower}`)) {
      failures.add("claim-not-met", `claimed lower bound ${values.claimed_lower} is above the proven ${values.proven_lower}`);
    }
  }
  if (failures.any) return checkFailed("Check failed: the lower-bound certificate is not valid", failures.list, values, display);
  return { verdict: "bound-confirmed", headline: `Bound confirmed: ${what} >= ${Q.formatLower(claimed, places)}`, values, display, failures: [] };
}

export const liftedCheck: CheckModule<LiftedInput> = {
  kind: "lifted-linear",
  read: readLifted,
  run: runLifted,
  labels: () => ({ arithmetic: "recomputed from certificate", scope: "not a probability", calibration: "coverage unknown" }),
};
