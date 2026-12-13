import { verifyPinnedBytes } from "../evidence/manifest.ts";
import type { PinnedFile } from "../evidence/manifest.ts";
import { OBSERVATION_PIN } from "../evidence/observation-pin.ts";
import type { FrameInput } from "./instrument.ts";
import type { CosmoCatalog } from "./state.ts";
import type { Columns } from "./views.ts";

export const OBSERVATIONS: PinnedFile = {
  ...OBSERVATION_PIN, name: "observations", origin: "event", tier: "event",
  source: "Milestone 1 and 2 certificates and Zenodo cross-release sweep",
  licence: "Team calculations. Fonseca et al. (2021), Zenodo 4773599, CC BY 4.0.",
};

type Field = Columns<"z" | "w" | "phi_over_Mpl" | "V_over_rho100">;
type Pair = readonly [number, number];
interface Capped {
  readonly bounds: Pair;
  readonly gap: Pair;
  readonly curve: Field;
}

/** The endpoints use millionths of chi squared. Only the offline research
 * proves these endpoints. The live verifier checks the original event record. */
export interface Observations {
  readonly schema: "observatory/1";
  readonly catalogs: Readonly<Record<CosmoCatalog, {
    readonly cpl: Pair;
    readonly witness: number;
    readonly difference: number;
    readonly ceiling: number;
    readonly 1: Capped;
    readonly 2: Capped;
  }>>;
  readonly sweep: {
    readonly records: readonly { readonly id: number; readonly status: string; readonly title: string }[];
    readonly m2: readonly { readonly archive: string; readonly enclosure: Pair }[];
  };
  readonly sha256: Readonly<Record<string, string>>;
}

export function observations(bytes: Uint8Array): Observations {
  verifyPinnedBytes(bytes, OBSERVATIONS);
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Observations;
}

export const auditStatus = "Claude Opus 5.5 checked the slope and CPL bounds for this distance model with separate code. The audit did not include external peer review.";

export function millionths(value: number): string {
  const digits = String(Math.abs(value)).padStart(7, "0");
  return (value < 0 ? "−" : "") + digits.slice(0, -6) + "." + digits.slice(-6);
}

export function field(input: FrameInput) {
  const { view, observations, instrument, app } = input;
  if (view?.chamber !== "cosmology") return;
  const catalog = view.catalogs.find(c => c.id === app.cosmoCatalog)!;
  const extra = observations?.catalogs[catalog.id];
  const capped = instrument.slope && extra ? extra[instrument.slope] : undefined;
  const curve: Field = capped?.curve ?? catalog.curve;
  const gate = catalog.id === "Pantheon" ? .295 : .51;
  const difference = extra ? extra.difference / 1e6 : catalog.canonical.hi - catalog.cplUpper;
  const arc: Pair = capped ? [capped.gap[0] / 1e6, capped.gap[1] / 1e6]
    : [difference, extra ? extra.ceiling / 1e6 : difference];
  // The two Pantheon dial marks are reference positions within the
  // certified intervals. Neither mark gives an exact optimum.
  const mark = !capped ? difference : catalog.id === "Pantheon" ? instrument.slope === 2 ? 2.01 : 2.78
    : (arc[0] + arc[1]) * .5;
  const limit = { Pantheon: 3.25, Dovekie: 4.5, BAO: 6.5, Union: 5.5 }[catalog.id];
  const bound = capped ? "Δχ² ≥ +" + millionths(capped.gap[0])
    : extra && extra.ceiling < 0 ? "Δχ² ≤ " + millionths(extra.ceiling) : undefined;
  return { catalog, extra, capped, curve, gate, arc, mark, limit, bound, difference };
}

export function stellar(input: FrameInput) {
  if (input.view?.chamber !== "qcd") return;
  const bracket = input.view.brackets.find(b => b.id === input.instrument.bracket)!;
  const profile = bracket.profiles[input.instrument.star];
  const index = Math.round(input.instrument.probe * (profile.r_km.length - 1));
  return { bracket, profile, index, radius: profile.r_km.at(-1)! };
}

export function nearest(values: readonly number[], value: number): number {
  let left = 0, right = values.length - 1;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (values[mid]! < value) left = mid + 1;
    else right = mid;
  }
  return left > 0 && Math.abs(values[left-1]! - value) < Math.abs(values[left]! - value) ? left - 1 : left;
}
