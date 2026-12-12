/**
 * Chiral-EFT neutron-star bracket for the density n* where the conformal
 * sound-speed bound c_s^2 <= 1/3 must fail (stored-bound check).
 *
 * The interval proofs (26,375 core intervals, 74 mass-coordinate intervals
 * and the 256-bit interval ODE enclosures) ran offline. This check re-derives
 * everything that the stored records state about them, in exact arithmetic:
 *
 * - each bracket is ordered, lies inside its previous bracket, and its lower
 *   end equals the lower end of the certified band-exit enclosure;
 * - the width reduction rounds to the stated percentage;
 * - the heavy-star mass enclosure reaches 2.08, the 1.4 solar-mass enclosure
 *   contains 1.4, and Lambda_1.4 stays at or below the cap;
 * - every cover row summary has positive pass codes and excess, a gap-free
 *   compactness cover from <= 1/8 to >= 1/2, and the exclusion cases at
 *   q = 1/3 cover the match range from the bracket upper end to 2 without a
 *   gap, with every energy partition starting at 0 and ending open;
 * - the row counts add up to the stated totals.
 */
import { fail } from "../exact/errors.ts";
import type { JsonObject } from "../exact/lossless-json.ts";
import * as Q from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";
import * as N from "../evidence/normalize.ts";
import { checkFailed, Failures, units } from "./types.ts";
import type { CheckContext, CheckModule, CheckOutcome } from "./types.ts";

type Pair = readonly [Rational, Rational];

export interface Bracket {
  readonly id: string;
  readonly variable: boolean;
  readonly previous: Pair;
  readonly bracket: Pair;
  /** The bracket as stated, for display. */
  readonly bracketText: readonly [string, string];
  readonly claimedReduction: string;
  readonly bandExit: Pair;
  readonly heavyMass: Pair;
  readonly starMass: Pair;
  readonly starTidal: Pair;
}

export interface CoverSummary {
  readonly set: string;
  readonly a: Rational;
  readonly b: Rational;
  readonly m: Rational;
  readonly q: Rational;
  readonly variable: boolean;
  /** Energy partition [g0, g1]; g1 undefined means open above. Absent for speed-curve sets. */
  readonly g: readonly [Rational, Rational | undefined] | undefined;
  readonly rows: bigint;
  readonly minExcess: bigint;
  readonly codesPositive: boolean;
  readonly contiguous: boolean;
  readonly compactness: readonly [bigint, bigint];
}

export interface BridgeGroup {
  readonly low: Rational;
  readonly high: Rational;
  readonly rows: bigint;
  readonly massCoordinate: Pair;
  readonly contiguous: boolean;
}

export interface QcdInput {
  readonly brackets: readonly Bracket[];
  readonly targetMass: Rational;
  readonly testMass: Rational;
  readonly lambdaCap: Rational;
  readonly compactnessScale: bigint;
  readonly covers: readonly CoverSummary[];
  readonly coreTotal: bigint;
  readonly bridge: readonly BridgeGroup[];
  readonly massTotal: bigint;
}

const num = (v: Parameters<typeof N.exactNumber>[0], path: string): Rational => N.exactNumber(v, path);

function pair(v: Parameters<typeof N.array>[0], path: string, scale?: bigint): Pair {
  const [a, b] = N.array(v, path, 2).map((x, i) => (scale === undefined ? num(x, `${path}[${i}]`) : Q.rational(N.integer(x, `${path}[${i}]`), scale))) as [Rational, Rational];
  if (Q.gt(a, b)) fail("reversed-interval", "interval is reversed", path);
  return [a, b];
}

export function readQcd(p: JsonObject): QcdInput {
  N.onlyKeys(p, ["brackets", "target_mass", "test_mass", "lambda_cap", "compactness_scale", "covers", "core_total", "bridge", "mass_total"], "payload");
  const brackets = N.array(N.field(p, "brackets", "payload"), "payload.brackets").map((v, i) => {
    const path = `payload.brackets[${i}]`;
    const o = N.object(v, path);
    N.onlyKeys(o, ["id", "variable", "previous", "bracket", "claimed_reduction_percent", "band_exit", "witness_scale", "heavy_mass", "star_mass", "star_tidal"], path);
    const scale = N.positiveInteger(N.field(o, "witness_scale", path), `${path}.witness_scale`);
    const reduction = N.string(N.field(o, "claimed_reduction_percent", path), `${path}.claimed_reduction_percent`);
    if (!/^[0-9]{1,3}\.[0-9]{2}$/.test(reduction)) fail("bad-decimal", "the reduction must have two decimal places", `${path}.claimed_reduction_percent`);
    return {
      id: N.string(N.field(o, "id", path), `${path}.id`),
      variable: N.boolean(N.field(o, "variable", path), `${path}.variable`),
      previous: pair(N.field(o, "previous", path), `${path}.previous`),
      bracket: pair(N.field(o, "bracket", path), `${path}.bracket`),
      bracketText: N.array(N.field(o, "bracket", path), `${path}.bracket`, 2).map((t, j) => N.string(t, `${path}.bracket[${j}]`)) as [string, string],
      claimedReduction: reduction,
      bandExit: pair(N.field(o, "band_exit", path), `${path}.band_exit`),
      heavyMass: pair(N.field(o, "heavy_mass", path), `${path}.heavy_mass`, scale),
      starMass: pair(N.field(o, "star_mass", path), `${path}.star_mass`, scale),
      starTidal: pair(N.field(o, "star_tidal", path), `${path}.star_tidal`, scale),
    };
  });
  if (brackets.length < 1) fail("bad-size", "at least one bracket is required", "payload.brackets");
  const covers = N.array(N.field(p, "covers", "payload"), "payload.covers").map((v, i) => {
    const path = `payload.covers[${i}]`;
    const o = N.object(v, path);
    N.onlyKeys(o, ["set", "a", "b", "m", "q", "variable", "g", "rows", "min_excess", "codes_positive", "contiguous", "compactness"], path);
    const gValue = N.optional(o, "g");
    let g: CoverSummary["g"];
    if (gValue !== undefined) {
      const [g0, g1] = N.array(gValue, `${path}.g`, 2);
      const upper = N.string(g1, `${path}.g[1]`);
      g = [num(g0, `${path}.g[0]`), upper === "open" ? undefined : num(upper, `${path}.g[1]`)];
    }
    const [c0, c1] = N.integerInterval(N.field(o, "compactness", path), `${path}.compactness`);
    return {
      set: N.string(N.field(o, "set", path), `${path}.set`),
      a: num(N.field(o, "a", path), `${path}.a`),
      b: num(N.field(o, "b", path), `${path}.b`),
      m: num(N.field(o, "m", path), `${path}.m`),
      q: num(N.field(o, "q", path), `${path}.q`),
      variable: N.boolean(N.field(o, "variable", path), `${path}.variable`),
      g,
      rows: N.positiveInteger(N.field(o, "rows", path), `${path}.rows`),
      minExcess: N.integer(N.field(o, "min_excess", path), `${path}.min_excess`),
      codesPositive: N.boolean(N.field(o, "codes_positive", path), `${path}.codes_positive`),
      contiguous: N.boolean(N.field(o, "contiguous", path), `${path}.contiguous`),
      compactness: [c0, c1] as const,
    };
  });
  const bridge = N.array(N.field(p, "bridge", "payload"), "payload.bridge").map((v, i) => {
    const path = `payload.bridge[${i}]`;
    const o = N.object(v, path);
    N.onlyKeys(o, ["low", "high", "rows", "mass_coordinate", "contiguous"], path);
    return {
      low: num(N.field(o, "low", path), `${path}.low`),
      high: num(N.field(o, "high", path), `${path}.high`),
      rows: N.positiveInteger(N.field(o, "rows", path), `${path}.rows`),
      massCoordinate: pair(N.field(o, "mass_coordinate", path), `${path}.mass_coordinate`),
      contiguous: N.boolean(N.field(o, "contiguous", path), `${path}.contiguous`),
    };
  });
  return {
    brackets,
    targetMass: num(N.field(p, "target_mass", "payload"), "payload.target_mass"),
    testMass: num(N.field(p, "test_mass", "payload"), "payload.test_mass"),
    lambdaCap: num(N.field(p, "lambda_cap", "payload"), "payload.lambda_cap"),
    compactnessScale: N.positiveInteger(N.field(p, "compactness_scale", "payload"), "payload.compactness_scale"),
    covers,
    coreTotal: N.positiveInteger(N.field(p, "core_total", "payload"), "payload.core_total"),
    bridge,
    massTotal: N.positiveInteger(N.field(p, "mass_total", "payload"), "payload.mass_total"),
  };
}

/** Round x * 100 half up to 2 decimal places, as text. */
export function percent2(x: Rational): string {
  const scaled = Q.mul(x, Q.fromInteger(10000n));
  const twice = Q.add(Q.mul(scaled, Q.fromInteger(2n)), Q.ONE);
  const n = (twice.n / (2n * twice.d)) as bigint; // floor(scaled + 1/2) for scaled >= 0
  const text = n.toString().padStart(3, "0");
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}

/** True when the closed intervals cover [from, to] without a gap. */
export function coversRange(intervals: readonly Pair[], from: Rational, to: Rational): boolean {
  const sorted = [...intervals].sort((x, y) => Q.cmp(x[0], y[0]));
  let reach = from;
  for (const [a, b] of sorted) {
    if (Q.gt(a, reach)) return false;
    if (Q.gt(b, reach)) reach = b;
  }
  return Q.ge(reach, to);
}

export function runQcd(input: QcdInput, ctx: CheckContext): CheckOutcome {
  const { trace } = ctx;
  const failures = new Failures();
  const values: Record<string, string> = {};
  const display: Record<string, string> = {};
  const TWO = Q.fromInteger(2n);
  const scale = input.compactnessScale;

  for (const br of input.brackets) {
    const [lo, hi] = br.bracket;
    const [plo, phi] = br.previous;
    const inside = Q.lt(lo, hi) && Q.le(plo, lo) && Q.le(hi, phi) && Q.lt(plo, phi);
    if (!trace.require(inside, "bracket", `${br.id}: [${Q.toFractionString(lo)}, ${Q.toFractionString(hi)}] lies inside the previous [${Q.toFractionString(plo)}, ${Q.toFractionString(phi)}]`)) {
      failures.add("bracket-order", `${br.id}: the bracket is not ordered inside the previous bracket`);
    }
    const reduction = Q.sub(Q.ONE, Q.div(Q.sub(hi, lo), Q.sub(phi, plo)));
    values[`reduction@${br.id}`] = Q.toFractionString(reduction);
    display[`reduction_percent@${br.id}`] = Q.formatLower(Q.mul(reduction, Q.fromInteger(100n)), 4);
    const rounded = percent2(reduction);
    if (!trace.require(rounded === br.claimedReduction, "reduction", `${br.id}: width reduction ${display[`reduction_percent@${br.id}`]}% rounds to ${rounded}%; stated ${br.claimedReduction}%`)) {
      failures.add("reduction-mismatch", `${br.id}: the width reduction rounds to ${rounded}%, not ${br.claimedReduction}%`);
    }
    if (!trace.require(Q.eq(lo, br.bandExit[0]), "band-exit", `${br.id}: lower end ${Q.toFractionString(lo)} equals the certified band-exit lower end ${Q.toFractionString(br.bandExit[0])}`)) {
      failures.add("band-exit-mismatch", `${br.id}: the lower end is not the certified band-exit value`);
    }
    const heavyOk = Q.ge(br.heavyMass[0], input.targetMass) && Q.ge(input.targetMass, input.testMass);
    if (!trace.require(heavyOk, "heavy-mass", `${br.id}: stable mass >= ${Q.toFractionString(br.heavyMass[0])} >= target ${Q.toFractionString(input.targetMass)}`)) {
      failures.add("mass-below-target", `${br.id}: the heavy-star enclosure does not reach the target mass`);
    }
    const onePointFour = Q.rational(7n, 5n);
    const starOk = Q.le(br.starMass[0], onePointFour) && Q.ge(br.starMass[1], onePointFour) && Q.le(br.starTidal[1], input.lambdaCap);
    if (!trace.require(starOk, "tidal", `${br.id}: the 1.4 solar-mass enclosure contains 1.4 and Lambda_1.4 <= ${Q.toFractionString(br.starTidal[1])} <= ${Q.toFractionString(input.lambdaCap)}`)) {
      failures.add("tidal-cap", `${br.id}: the 1.4 solar-mass star breaks the mass or tidal condition`);
    }
    values[`bracket@${br.id}`] = `${Q.toFractionString(lo)}..${Q.toFractionString(hi)}`;
    values[`lambda_upper@${br.id}`] = Q.toFractionString(br.starTidal[1]);

    // Exclusion cover: q = 1/3 at the test mass, this class, from the bracket upper end to 2.
    const exclusion = input.covers.filter((c) => c.variable === br.variable && Q.eq(c.q, Q.rational(1n, 3n)) && Q.eq(c.m, input.testMass) && c.g !== undefined);
    const groups = new Map<string, CoverSummary[]>();
    for (const c of exclusion) {
      const key = `${Q.toFractionString(c.a)}..${Q.toFractionString(c.b)}`;
      groups.set(key, [...(groups.get(key) ?? []), c]);
    }
    let partitionsOk = groups.size > 0;
    for (const list of groups.values()) {
      const parts = list.map((c) => c.g!).sort((x, y) => Q.cmp(x[0], y[0]));
      let reach: Rational | undefined = Q.ZERO;
      for (const [g0, g1] of parts) {
        if (reach === undefined || !Q.eq(g0, reach)) partitionsOk = false;
        reach = g1;
      }
      if (reach !== undefined) partitionsOk = false;
    }
    const matchOk = coversRange(exclusion.map((c) => [c.a, c.b] as Pair), hi, TWO);
    values[`exclusion_groups@${br.id}`] = String(groups.size);
    if (!trace.require(matchOk && partitionsOk, "exclusion-cover", `${br.id}: ${exclusion.length} exclusion cases in ${groups.size} match ranges cover [${Q.toFractionString(hi)}, 2]; every energy partition starts at 0 and ends open`)) {
      failures.add("exclusion-gap", `${br.id}: the exclusion cases leave a gap in the match range or in an energy partition`);
    }
  }

  let rowsOk = true;
  let total = 0n;
  let smallest: bigint | undefined;
  for (const c of input.covers) {
    total += c.rows;
    if (smallest === undefined || c.minExcess < smallest) smallest = c.minExcess;
    if (!(c.codesPositive && c.contiguous && c.minExcess > 0n && c.compactness[0] * 8n <= scale && c.compactness[1] * 2n >= scale)) rowsOk = false;
  }
  values.core_rows = total.toString();
  values.smallest_excess = (smallest ?? 0n).toString();
  if (!trace.require(rowsOk, "cover-rows", `${input.covers.length} case summaries: positive pass codes and excess (smallest ${values.smallest_excess}), gap-free compactness covers from <= 1/8 to >= 1/2`)) {
    failures.add("cover-row", "a case summary has a non-positive code or excess, or a gap in its compactness cover");
  }
  let bridgeTotal = 0n;
  let bridgeOk = true;
  for (const g of input.bridge) {
    bridgeTotal += g.rows;
    if (!(g.contiguous && Q.eq(g.massCoordinate[0], Q.ZERO) && Q.ge(g.massCoordinate[1], Q.rational(1n, 2n)))) bridgeOk = false;
  }
  bridgeOk = bridgeOk && input.bridge.length > 0 && coversRange(input.bridge.map((g) => [g.low, g.high] as Pair), input.bridge.map((g) => g.low).reduce(Q.min), TWO);
  values.mass_rows = bridgeTotal.toString();
  if (!trace.require(bridgeOk, "bridge", `${input.bridge.length} density groups, each a gap-free mass-coordinate cover from 0 to 1/2`)) {
    failures.add("bridge-gap", "a bridge group leaves a gap");
  }
  if (failures.any) return checkFailed("Check failed: a stored bound does not hold", failures.list, values, display);

  for (const [label, got, want] of [["core", total, input.coreTotal], ["mass", bridgeTotal, input.massTotal]] as const) {
    if (got !== want) {
      const diff = got > want ? got - want : want - got;
      failures.add("count-mismatch", `${label} interval count is ${got}; the record states ${want}`, trace);
      return checkFailed(`Check failed · ${label === "core" ? "Core" : "Mass"} interval count off by ${units(diff)}`, failures.list, values, display);
    }
  }
  trace.pass("counts", `${total} core intervals and ${bridgeTotal} mass-coordinate intervals, as stated`);
  const shown = input.brackets.map((b) => `${b.id} [${b.bracketText[0]}, ${b.bracketText[1]}]`).join("; ");
  return { verdict: "bound-confirmed", headline: `Stored brackets confirmed: ${shown} (n*/n_sat)`, values, display, failures: [] };
}

export const qcdCheck: CheckModule<QcdInput> = {
  kind: "qcd-bracket",
  read: readQcd,
  run: runQcd,
  labels: () => ({ arithmetic: "stored bounds re-derived", scope: "conditional bracket, not a probability", calibration: "no confidence level" }),
};
