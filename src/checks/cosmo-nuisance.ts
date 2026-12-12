/**
 * Canonical-quintessence nuisance stage (DESI DR2 + CMB + SN catalogues).
 *
 * The full certificate proves a lower bound on chi2 over every canonical
 * (non-phantom) dark-energy history in two stages. Python (admit.py) replays
 * the distance stage and yields physics constants: the dual linear term,
 * the dual tag lambda, a constant and three tail coefficients. This check
 * takes those constants as inputs pinned by SHA-256 and proves the second
 * stage in exact integers: over the whole nuisance box (omega_b, omega_c,
 * sum m_nu, with trilinear CAMB rulers), the bound stays at or above the
 * stated lower value.
 *
 * Arithmetic: fixed-point intervals at scale 10^36 with outward rounding.
 * Each grid cell of the ruler table starts a branch-and-bound. A box is a
 * leaf when its smallest corner value minus a second-derivative allowance
 * reaches the target; otherwise it splits along the axis with the largest
 * allowance. A box that still fails at depth 32, or whose midpoint is not
 * exact at the fixed-point scale, fails the check.
 *
 * Then the stored table arithmetic is re-derived: lower < upper, the width,
 * the canonical-minus-CPL gap (switch lower minus CPL upper) and the
 * improvement over LCDM.
 */
import { fail } from "../exact/errors.ts";
import { ceilDiv, floorDiv } from "../exact/integer.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";
import * as N from "../evidence/normalize.ts";
import { checkFailed, Failures, units } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

const S = 10n ** 36n;
const MAX_DEPTH = 32;
export const NUISANCE_CASES = ["switch", "LCDM"] as const;

type I = readonly [bigint, bigint];

export interface NuisanceCase {
  readonly kind: (typeof NUISANCE_CASES)[number];
  readonly lower: bigint;
  readonly upper: bigint;
  readonly linear: bigint;
  readonly lambda: bigint;
  readonly constant: bigint;
  readonly tail: readonly [bigint, bigint, bigint];
}

export interface NuisanceInput {
  readonly catalog: string;
  readonly label: string;
  readonly planck: {
    readonly theta: bigint;
    readonly omegaB: bigint;
    readonly omegaC: bigint;
    readonly mNu: bigint;
    readonly tt: bigint;
    readonly tb: bigint;
    readonly tc: bigint;
    readonly bb: bigint;
    readonly bc: bigint;
    readonly cc: bigint;
    readonly light: bigint;
    readonly slopes: readonly bigint[];
    readonly allowances: readonly [bigint, bigint, bigint];
  };
  readonly grid: {
    readonly b: readonly bigint[];
    readonly c: readonly bigint[];
    readonly mass: readonly bigint[];
    readonly nu: bigint;
    /** rulers[mass][b][c] = [r_d, r_*] */
    readonly rulers: readonly (readonly (readonly (readonly [bigint, bigint])[])[])[];
  };
  readonly cases: readonly NuisanceCase[];
  readonly cplUpper: bigint;
  readonly claimedGap: bigint;
}

const DECIMAL = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/;

/** A decimal string at fixed-point scale 10^36. It must be exact at that scale. */
export function fixed(text: string, path: string): bigint {
  const m = DECIMAL.exec(text);
  if (m === null || text.length > 80) fail("bad-decimal", `expected a decimal, got ${JSON.stringify(text)}`, path);
  const [, minus, whole, frac = "", exp = "0"] = m;
  const shift = 36 + Number(exp) - frac.length;
  if (!Number.isSafeInteger(shift) || shift < 0 || shift > 80) fail("bad-decimal", "decimal is not exact at scale 10^36", path);
  const v = BigInt(`${whole}${frac}`) * 10n ** BigInt(shift);
  return minus === "-" ? -v : v;
}

const dec = (v: JsonValue | undefined, path: string): bigint => fixed(N.string(v, path), path);

export function readNuisance(p: JsonObject): NuisanceInput {
  N.onlyKeys(p, ["catalog", "label", "planck", "grid", "cases", "cpl_upper_1e6", "claimed_gap_lower_1e6"], "payload");
  const pl = N.object(N.field(p, "planck", "payload"), "payload.planck");
  N.onlyKeys(pl, ["mean", "covariance", "c100_mpc", "ruler_ratio_slopes", "second_derivative_allowances"], "payload.planck");
  const mean = N.object(N.field(pl, "mean", "payload.planck"), "payload.planck.mean");
  const cov = N.object(N.field(pl, "covariance", "payload.planck"), "payload.planck.covariance");
  const mp = (key: string): bigint => dec(N.field(mean, key, "payload.planck.mean"), `payload.planck.mean.${key}`);
  const cp = (key: string): bigint => dec(N.field(cov, key, "payload.planck.covariance"), `payload.planck.covariance.${key}`);
  const slopes = N.array(N.field(pl, "ruler_ratio_slopes", "payload.planck"), "payload.planck.ruler_ratio_slopes").map((v, i) => dec(v, `payload.planck.ruler_ratio_slopes[${i}]`));
  if (slopes.length < 1) fail("bad-size", "at least one ruler-ratio slope is required", "payload.planck.ruler_ratio_slopes");
  const allowances = N.array(N.field(pl, "second_derivative_allowances", "payload.planck"), "payload.planck.second_derivative_allowances", 3).map((v, i) =>
    N.nonNegativeInteger(v, `payload.planck.second_derivative_allowances[${i}]`),
  ) as [bigint, bigint, bigint];

  const g = N.object(N.field(p, "grid", "payload"), "payload.grid");
  const axis = (key: string): bigint[] => {
    const out = N.array(N.field(g, key, "payload.grid"), `payload.grid.${key}`).map((v, i) => dec(v, `payload.grid.${key}[${i}]`));
    if (out.length < 2 || out.length > 64) fail("bad-size", `axis ${key} needs 2..64 nodes`, `payload.grid.${key}`);
    for (let i = 1; i < out.length; i++) if (out[i]! <= out[i - 1]!) fail("grid-not-increasing", `axis ${key} is not increasing`, `payload.grid.${key}`);
    return out;
  };
  const b = axis("b");
  const c = axis("c");
  const mass = axis("mass");
  const rulers = N.array(N.field(g, "rulers", "payload.grid"), "payload.grid.rulers", mass.length).map((plane, i) =>
    N.array(plane, `payload.grid.rulers[${i}]`, b.length).map((row, j) =>
      N.array(row, `payload.grid.rulers[${i}][${j}]`, c.length).map((cell, k) => {
        const path = `payload.grid.rulers[${i}][${j}][${k}]`;
        const values = N.array(cell, path);
        if (values.length < 2) fail("wrong-length", "a ruler cell needs r_d and r_*", path);
        return [dec(values[0], `${path}[0]`), dec(values[1], `${path}[1]`)] as const;
      }),
    ),
  );

  const cases = N.array(N.field(p, "cases", "payload"), "payload.cases").map((v, i) => {
    const path = `payload.cases[${i}]`;
    const o = N.object(v, path);
    N.onlyKeys(o, ["kind", "lower_1e6", "upper_1e6", "linear_1e12", "lambda_1e12", "constant_1e12", "tail_upper_1e12"], path);
    const kind = N.string(N.field(o, "kind", path), `${path}.kind`);
    if (!(NUISANCE_CASES as readonly string[]).includes(kind)) fail("bad-case", `case kind must be one of ${NUISANCE_CASES.join(", ")}`, `${path}.kind`);
    const int = (key: string): bigint => N.integer(N.field(o, key, path), `${path}.${key}`);
    const tail = N.integerArray(N.field(o, "tail_upper_1e12", path), `${path}.tail_upper_1e12`, 3) as [bigint, bigint, bigint];
    return { kind: kind as NuisanceCase["kind"], lower: int("lower_1e6"), upper: int("upper_1e6"), linear: int("linear_1e12"), lambda: int("lambda_1e12"), constant: int("constant_1e12"), tail };
  });
  if (cases.map((c) => c.kind).join(",") !== NUISANCE_CASES.join(",")) fail("bad-case", `cases must be ${NUISANCE_CASES.join(", ")} in this order`, "payload.cases");

  return {
    catalog: N.string(N.field(p, "catalog", "payload"), "payload.catalog"),
    label: N.string(N.field(p, "label", "payload"), "payload.label"),
    planck: {
      theta: mp("theta"),
      omegaB: mp("omega_b"),
      omegaC: mp("omega_c"),
      mNu: mp("m_nu"),
      tt: cp("tt"),
      tb: cp("tb"),
      tc: cp("tc"),
      bb: cp("bb"),
      bc: cp("bc"),
      cc: cp("cc"),
      light: dec(N.field(pl, "c100_mpc", "payload.planck"), "payload.planck.c100_mpc"),
      slopes,
      allowances,
    },
    grid: { b, c, mass, nu: dec(N.field(g, "nu", "payload.grid"), "payload.grid.nu"), rulers },
    cases,
    cplUpper: N.integer(N.field(p, "cpl_upper_1e6", "payload"), "payload.cpl_upper_1e6"),
    claimedGap: N.integer(N.field(p, "claimed_gap_lower_1e6", "payload"), "payload.claimed_gap_lower_1e6"),
  };
}

// ---------------------------------------------------------------- fixed-point intervals

const point = (x: bigint): I => [x, x];
const add = (a: I, b: I): I => [a[0] + b[0], a[1] + b[1]];
const neg = (a: I): I => [-a[1], -a[0]];
const sub = (a: I, b: I): I => add(a, neg(b));
function mul(a: I, b: I): I {
  const xs = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  let lo = xs[0]!;
  let hi = xs[0]!;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return [floorDiv(lo, S), ceilDiv(hi, S)];
}
function inv(a: I): I {
  if (a[0] <= 0n) fail("interval-division", "interval division by a range that is not positive");
  return [floorDiv(S * S, a[1]), ceilDiv(S * S, a[0])];
}
const div = (a: I, b: I): I => mul(a, inv(b));

/** Integer square root (floor) of a non-negative BigInt. */
export function isqrt(n: bigint): bigint {
  if (n < 0n) fail("square-root", "square root of a negative value");
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}
const sqrtI = (a: I): I => [isqrt(a[0] * S), isqrt(a[1] * S) + 1n];

type Corner = readonly [readonly bigint[], bigint];

export interface NuisanceOutcome {
  readonly ok: boolean;
  readonly leaves: number;
  readonly deepest: number;
  readonly reason: string;
}

/** Prove that the nuisance-stage bound reaches `lower` (in millionths) over the whole grid. */
export function proveNuisance(input: NuisanceInput, c: NuisanceCase): NuisanceOutcome {
  const pl = input.planck;
  const two = point(2n * S);
  const A = point(pl.bb);
  const B = point(pl.bc);
  const D = point(pl.cc);
  const det = sub(mul(A, D), mul(B, B));
  const q = div(D, det);
  const j = div(neg(B), det);
  const k = div(A, det);
  const rb = point(pl.tb);
  const rc = point(pl.tc);
  const u = add(mul(rb, q), mul(rc, j));
  const v = add(mul(rb, j), mul(rc, k));
  const cond = sub(point(pl.tt), add(mul(rb, u), mul(rc, v)));
  const theta = point(pl.theta);
  const b0 = point(pl.omegaB);
  const c0 = point(pl.omegaC);
  const m0 = point(pl.mNu);
  const unit = (x: bigint): I => point(x * 10n ** 24n);
  const C = unit(c.linear);
  const lam = unit(c.lambda);
  const cost = unit(c.constant);
  const [h0, h1, hm] = c.tail.map(unit) as [I, I, I];
  if (lam[1] >= 0n) return { ok: false, leaves: 0, deepest: 0, reason: "the dual tag lambda must be negative" };
  const t = mul(two, lam);
  const light = point(pl.light);
  const nu = point(input.grid.nu);
  const slopes = pl.slopes.map((s) => div(mul(t, point(s)), mul(theta, theta)));
  const adj = slopes.map((s) => div(mul(cond, mul(s, s)), point(4n * S)));
  const target = c.lower * 10n ** 30n;

  const corner = (arr: readonly bigint[]): Corner => {
    const [b, cc, m, rd, rs] = arr.map(point) as [I, I, I, I, I];
    const dx = sub(b, b0);
    const dy = sub(cc, c0);
    const om = add(add(b, cc), mul(nu, m));
    const scale = div(light, mul(rd, sqrtI(om)));
    const h = add(h0, add(div(h1, om), mul(hm, sub(m, m0))));
    const lin = add(C, mul(lam, h));
    const geom = sub(mul(mul(two, scale), lin), div(mul(t, rs), mul(rd, theta)));
    const reg = add(mul(dx, u), mul(dy, v));
    const chi = add(mul(dx, add(mul(q, dx), mul(j, dy))), mul(dy, add(mul(j, dx), mul(k, dy))));
    const z = add(add(cost, chi), geom);
    let best: bigint | undefined;
    slopes.forEach((s, i) => {
      const value = sub(mul(s, reg), adj[i]!)[0];
      if (best === undefined || value < best) best = value;
    });
    return [arr, z[0] + best!];
  };

  const H = [2n * q[1] + pl.allowances[0] * S, 2n * k[1] + pl.allowances[1] * S, pl.allowances[2] * S];
  let leaves = 0;
  let deepest = 0;
  let reason = "";
  const visit = (box: readonly Corner[], depth: number): boolean => {
    const err = H.map((x, i) => {
      const h = box[1 << i]![0][i]! - box[0]![0][i]!;
      return ceilDiv(x * h * h, 8n * S * S);
    });
    let low = box[0]![1];
    for (const corner of box) if (corner[1] < low) low = corner[1];
    if (low - err[0]! - err[1]! - err[2]! >= target) {
      leaves++;
      if (depth > deepest) deepest = depth;
      return true;
    }
    if (depth >= MAX_DEPTH) {
      reason = "the requested lower bound failed at the depth limit";
      return false;
    }
    let axis = 0;
    for (let i = 1; i < 3; i++) if (err[i]! > err[axis]!) axis = i;
    const step = 1 << axis;
    const left = box.slice();
    const right = box.slice();
    for (let i = 0; i < 8; i++) {
      if (i & step) continue;
      const mid: bigint[] = [];
      for (let d = 0; d < box[i]![0].length; d++) {
        const s = box[i]![0][d]! + box[i + step]![0][d]!;
        if (s % 2n !== 0n) {
          reason = "a box midpoint is not exact at scale 10^36";
          return false;
        }
        mid.push(s / 2n);
      }
      left[i + step] = right[i] = corner(mid);
    }
    return visit(left, depth + 1) && visit(right, depth + 1);
  };

  const g = input.grid;
  const bank = g.rulers.map((plane, i) => plane.map((row, jj) => row.map(([rd, rs], kk) => corner([g.b[jj]!, g.c[kk]!, g.mass[i]!, rd, rs]))));
  for (let i = 0; i + 1 < g.mass.length; i++) {
    for (let jj = 0; jj + 1 < g.b.length; jj++) {
      for (let kk = 0; kk + 1 < g.c.length; kk++) {
        const box = Array.from({ length: 8 }, (_, a) => bank[i + (a >> 2)]![jj + (a & 1)]![kk + ((a >> 1) & 1)]!);
        if (!visit(box, 0)) return { ok: false, leaves, deepest, reason };
      }
    }
  }
  return { ok: true, leaves, deepest, reason: "" };
}

const fmt6 = (x: bigint): string => {
  const negative = x < 0n;
  const digits = (negative ? -x : x).toString().padStart(7, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -6)}.${digits.slice(-6)}`;
};

export function runNuisance(input: NuisanceInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const values: Record<string, string> = { catalog: input.catalog };
  const display: Record<string, string> = {};
  trace.pass("grid", `${input.grid.mass.length} x ${input.grid.b.length} x ${input.grid.c.length} ruler nodes; ${(input.grid.mass.length - 1) * (input.grid.b.length - 1) * (input.grid.c.length - 1)} starting boxes`);
  for (const c of input.cases) {
    const r = proveNuisance(input, c);
    values[`leaves@${c.kind}`] = r.ok ? String(r.leaves) : "failed";
    values[`deepest@${c.kind}`] = r.ok ? String(r.deepest) : "failed";
    if (!trace.require(r.ok, "nuisance-bound", `${c.kind}: chi2 >= ${fmt6(c.lower)} over the nuisance box (${r.ok ? `${r.leaves} leaves, depth <= ${r.deepest}` : r.reason})`)) {
      failures.add("nuisance-bound-failed", `${c.kind}: ${r.reason}`);
    }
    if (!trace.require(c.lower < c.upper, "bound-order", `${c.kind}: lower ${fmt6(c.lower)} < upper ${fmt6(c.upper)}`)) {
      failures.add("bound-order", `${c.kind}: the lower bound is not below the upper bound`);
    }
    values[`lower_1e6@${c.kind}`] = c.lower.toString();
    values[`upper_1e6@${c.kind}`] = c.upper.toString();
  }
  const sw = input.cases[0]!;
  const lc = input.cases[1]!;
  const gap = sw.lower - input.cplUpper;
  values.cpl_upper_1e6 = input.cplUpper.toString();
  values.width_1e6 = (sw.upper - sw.lower).toString();
  values.gap_lower_1e6 = gap.toString();
  values.lcdm_improvement_1e6 = `${lc.lower - sw.upper}..${lc.upper - sw.lower}`;
  values.claimed_gap_lower_1e6 = input.claimedGap.toString();
  display.canonical = `[${fmt6(sw.lower)}, ${fmt6(sw.upper)}]`;
  display.lcdm = `[${fmt6(lc.lower)}, ${fmt6(lc.upper)}]`;
  display.cpl_upper = fmt6(input.cplUpper);
  display.gap_lower = fmt6(gap);
  display.width = fmt6(sw.upper - sw.lower);
  display.lcdm_improvement = `[${fmt6(lc.lower - sw.upper)}, ${fmt6(lc.upper - sw.lower)}]`;
  trace.pass("table", `canonical minus CPL >= ${display.gap_lower}; width ${display.width}; canonical improves on LCDM by ${display.lcdm_improvement}`);
  if (failures.any) return checkFailed(`Check failed: the ${input.label} nuisance bound does not hold`, failures.list, values, display);
  if (gap < input.claimedGap) {
    failures.add("claim-not-met", `the derived gap ${gap} is below the claimed ${input.claimedGap} (millionths)`, trace);
    return checkFailed(`Check failed · Short by ${units(input.claimedGap - gap)}`, failures.list, values, display);
  }
  trace.pass("claim", `derived gap ${gap} >= claimed ${input.claimedGap} (millionths)`);
  return {
    verdict: "bound-confirmed",
    headline: `${input.label}: canonical chi2 in ${display.canonical}; canonical minus best CPL fit >= ${display.gap_lower}`,
    values,
    display,
    failures: [],
  };
}

export const nuisanceCheck: CheckModule<NuisanceInput> = {
  kind: "cosmo-nuisance",
  read: readNuisance,
  run: runNuisance,
  labels: () => ({ arithmetic: "BigInt nuisance bounds + stored physics constants", scope: "chi2 comparison, not a probability", calibration: "no sigma level" }),
};
