import type { FrameInput } from "./instrument.ts";
import { CHAMBERS } from "./state.ts";
import type { ChamberId } from "./state.ts";
import { field, nearest, stellar } from "./observations.ts";

export const destinations = ["Missing weight", "Dark energy", "Stellar core", "Balance lab"];
export const chapters = [
  ["The missing weight", "Find where two mass tables for the same pulsar disagree."],
  ["Across zero", "See how a smoothness limit reverses the comparison in the DESI DR2 distance model."],
  ["Inside a neutron star", "Test how the crust changes the density bracket when cₛ² ≤ 1/3."],
  ["The last match", "Use the pulsar test on a height table, then balance the weights yourself."],
] as const;
export const flightSeconds = .92;

export const tasks = [
  ["Find where the tables disagree", "Bins 233–457 have excess weight", "Use the magnifier. Move the prism to bin 233 on the released table.", "inspect-shortcut"],
  ["Restore the missing bins", "0.72% still has no match", "Use the right arrow to restore the bins.", "step-next"],
  ["Keep all the weight", "The gap closed to 0%", "Advance the repair lever one more step.", "step-next"],
  ["Change one proof digit", "Short by 1 unit", "Turn the brass wheel. It changes the stored cut only.", "edit-shortcut"],
  ["Find the gate at z = 0.295", "Pantheon+ gate found", "Use the magnifier. Move the light to 0.295 with no slope cap.", "inspect-shortcut"],
  ["Set the slope cap to 2", "The needle crossed zero", "Keep Pantheon+ selected. Use the right arrow to set λ ≤ 2.", "step-next"],
  ["Tighten the cap to 1", "The lower bound increased", "Use the right arrow to set λ ≤ 1.", "step-next"],
  ["Find the BAO gate at z = 0.510", "BAO gate found", "Open the centre control. Choose BAO + CMB. Use the magnifier to find 0.510.", "stage-control"],
  ["Slice the star to its centre", "You reached the core", "Use the magnifier. Move the slider to the left end.", "inspect-shortcut"],
  ["Find the surface at zero pressure", "Density remains above zero", "Use variable layers. Move the slider to the right end.", "inspect-shortcut"],
  ["Select the 1.4 M☉ star", "Same scale, different radius", "Use either arrow to change the mass.", "step-next"],
  ["Fit the fixed crust", "Fixed crust selected", "Open the centre control. Choose Fixed soft crust.", "stage-control"],
  ["Find the five children at 61.7″", "No mid-parent value fits", "Use the magnifier. Find the shortest children in Galton’s table.", "inspect-shortcut"],
  ["Move one gold unit", "All units fit", "Pick a gold unit. Move it to another column. Each blue unit can reach its own column or either neighbour.", "tokens"],
  ["Balance both ends", "Both ends fit", "Each blue unit needs one gold unit in the same column or a neighbouring column.", "tokens"],
  ["Match every blue unit", "All units fit", "Gold can move anywhere. Each blue unit can only reach one column to either side.", "tokens"],
] as const;

export const completion = (1 << tasks.length) - 1;
export const chamberAt = (step: number): ChamberId => CHAMBERS[Math.floor(step / 4)]!.id;
export const progressIn = (mask: number, chapter: number) => (mask >>> (chapter * 4)) & 15;
export const count = (mask: number) => tasks.reduce((n, _, i) => n + ((mask >>> i) & 1), 0);
export function resumeAt(mask: number, chapter?: number) {
  const first = chapter === undefined ? 0 : chapter * 4;
  const last = chapter === undefined ? tasks.length : first + 4;
  for (let i = first; i < last; ++i) if (!(mask & (1 << i))) return i;
  return first;
}
export function restoreProgress(value: string | null) {
  const mask = Number(value);
  return Number.isInteger(mask) && mask >= 0 && mask <= completion ? mask : 0;
}

type Row = readonly number[];
export interface Board {
  readonly blue: Row;
  readonly gold: Row;
  readonly picked: number;
  readonly history: readonly Row[];
}

export interface Journey {
  readonly atlas: boolean;
  readonly focus: number;
  readonly landing: number;
  readonly step: number;
  readonly progress: number;
  readonly won: boolean;
  readonly board: Board | undefined;
  readonly challenge: Challenge | undefined;
}

export const initialJourney: Journey = {
  atlas: false, focus: -1, landing: -1, step: -1, progress: 0, won: false, board: undefined, challenge: undefined,
};

const layouts = [
  [[3, 1, 1, 1, 1], [0, 2, 1, 1, 3]],
  [[3, 1, 0, 2, 0, 1, 3], [1, 2, 0, 4, 0, 2, 1]],
  [[1, 4, 1, 0, 1, 0, 2, 3, 1], [0, 2, 2, 1, 4, 2, 1, 0, 1]],
] as const;

export function puzzle(level: number): Board {
  const [blue, gold] = layouts[level]!;
  return { blue, gold, picked: -1, history: [] };
}

export function move(board: Board, from: number, to: number): Board {
  if (!board.gold[from] || board.gold[to] === undefined || from === to) return board;
  const gold = board.gold.map((n, i) => n - Number(i === from) + Number(i === to));
  return { ...board, gold, picked: -1, history: [...board.history, board.gold] };
}

export function undo(board: Board): Board {
  const gold = board.history.at(-1);
  return gold ? { ...board, gold, history: board.history.slice(0, -1), picked: -1 } : board;
}

export function practiceTable(board: Board) {
  return new TextEncoder().encode(JSON.stringify({
    unit: "column", labels: ["Blue", "Gold"],
    x: board.blue.map((_, i) => i + 1), a: board.blue, b: board.gold,
  }));
}

/** Pair individual counters in order to suggest a move. Only the worker can award a result. */
export function hintMove(board: Board) {
  const expand = (row: Row) => row.flatMap((n, i) => Array<number>(n).fill(i));
  const a = expand(board.blue), b = expand(board.gold);
  const missing: number[] = [], spare: number[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (j === b.length || a[i]! + 1 < b[j]!) missing.push(a[i++]!);
    else if (i === a.length || b[j]! + 1 < a[i]!) spare.push(b[j++]!);
    else { ++i; ++j; }
  }
  return missing.length ? { from: spare[0]!, to: missing[0]!, moves: missing.length } : undefined;
}

export function achieved(f: FrameInput, step: number): boolean {
  const { app: a, instrument: i, view } = f;
  if (!view || step < 0 || step >= tasks.length || a.chamber !== chamberAt(step) || a.imported || a.tampered !== (step === 3)) return false;
  const v = a.verdicts[step === 3 ? "fixture" : "primary"];
  if (v?.status !== "done" || !v.engines || v.engines.consensus === "mismatch") return false;
  const { verdict } = v.result;
  if (f.journey?.challenge && step < 13) {
    return i.inspecting && !!targetFor(f)?.found && (verdict === "bound-confirmed" || verdict === "excluded");
  }
  if (step === 3) return verdict === "check-failed" && v.result.failures.some(x => x.code === "claim-not-met") && v.result.headline.endsWith("Short by 1 unit");
  if (view.chamber === "pulsar") {
    if (i.common) return false;
    if (step === 0) return i.inspecting && a.pulsarStage === "official" && Math.round(i.probe * 499) === view.hallCut.sourceNodes[0] && verdict === "excluded";
    if (step === 1) return a.pulsarStage === "keep-dropped-bin" && verdict === "excluded";
    return a.pulsarStage === "mass-transfer" && verdict === "fits";
  }
  if (view.chamber === "cosmology") {
    const data = field(f)!;
    if (verdict !== "bound-confirmed") return false;
    if (step === 7) return a.cosmoCatalog === "BAO" && i.inspecting && Math.round(i.probe * 700) === 510;
    if (a.cosmoCatalog !== "Pantheon") return false;
    if (step === 4) return !i.slope && i.inspecting && Math.round(i.probe * 700) === 295;
    return !!data.capped && i.slope === (step === 5 ? 2 : 1);
  }
  if (view.chamber === "qcd") {
    const s = stellar(f)!;
    if (verdict !== "bound-confirmed") return false;
    if (step === 8) return i.inspecting && s.index === 0;
    if (step === 9) return i.inspecting && i.bracket === "variable" && s.index === s.profile.r_km.length - 1;
    return step === 10 ? i.star === "star14" : i.bracket === "fixed";
  }
  if (step === 12) return a.userTables.status === "example" && a.tablesExample === "galton" && i.inspecting &&
    Math.round(i.probe * (view.x.length - 1)) === 0 && verdict === "excluded";
  return !!f.journey?.board && a.userTables.status === "loaded" && verdict === "fits";
}

/** Map positions use the same coordinates for the optical scene and the HTML buttons. */
export function atlasLayout(width: number, height: number) {
  const stacked = width < 700 || width < height * 1.04;
  const radius = stacked ? Math.min(width * .117, height * .077) : Math.min(width * .063, height * .109);
  const places = stacked
    ? [[.26,.286],[.74,.312],[.74,.628],[.26,.608]]
    : [[.142,.526],[.375,.347],[.626,.548],[.859,.362]];
  return { radius, stacked, points: places.map(([x,y]) => ({ x: x! * width, y: y! * height })) };
}

/** A new challenge uses only pinned samples and a separate set of counters. */
export interface Challenge {
  readonly bin: number;
  readonly fieldIndex: number;
  readonly pressureIndex: number;
  readonly catalog: "Pantheon" | "Dovekie" | "Union" | "BAO";
  readonly slope: 1 | 2;
  readonly star: "heavy" | "star14";
  readonly board: Board;
}

export function challenge(seed: number): Challenge {
  let state = seed >>> 0;
  const pick = (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  };
  const columns = 7 + 2 * pick(2);
  const total = columns + 2 + pick(5);
  const row = () => {
    const values = Array<number>(columns).fill(0);
    for (let i = 0; i < total; i++) {
      let j = pick(columns);
      while (values[j] === 4) j = (j + 1) % columns;
      values[j] = values[j]! + 1;
    }
    return values;
  };
  let board = puzzle(2);
  for (let i = 0; i < 80; i++) {
    const next: Board = { blue: row(), gold: row(), picked: -1, history: [] };
    const minimum = hintMove(next)?.moves ?? 0;
    if (minimum >= 2 && minimum <= 5) { board = next; break; }
  }
  return {
    bin: 116 + pick(235), fieldIndex: 17 + pick(73), pressureIndex: 11 + pick(49),
    catalog: (["Pantheon","Dovekie","Union","BAO"] as const)[pick(4)]!,
    slope: pick(2) ? 1 : 2, star: pick(2) ? "heavy" : "star14", board,
  };
}

export function readingNumber(value: number) {
  return Number.isFinite(value) ? String(Number(value.toPrecision(6))) : "Outside plot range";
}

export function targetFor(input: FrameInput) {
  const { journey: j, view, app, instrument: i, observations: data } = input;
  const run = j?.challenge;
  if (!j || !run || !view) return;
  if (j.step === 0 && view.chamber === "pulsar") {
    const mass = view.grid[run.bin]!;
    return {
      name: "Find " + mass.toFixed(5) + " M☉", found: Math.round(i.probe * 499) === run.bin && !i.common && app.pulsarStage === "official",
      tip: "Inspect the released table. Find bin " + run.bin + ".", mark: run.bin / 499,
    };
  }
  if (j.step === 4 && view.chamber === "cosmology" && data) {
    const source = data.catalogs[run.catalog][run.slope].curve;
    const index = run.fieldIndex;
    const z = source.z[index]!;
    const name = { Pantheon: "Pantheon+", Dovekie: "DES-Dovekie", Union: "Union3.1", BAO: "BAO + CMB" }[run.catalog];
    return {
      name: "Find φ / Mₚ = " + readingNumber(source.phi_over_Mpl[index]!),
      found: i.slope === run.slope && app.cosmoCatalog === run.catalog && nearest(source.z, i.probe * .7) === index,
      tip: name + " with λ ≤ " + run.slope + ". Look near z = " + z.toFixed(3) + ".", mark: Math.round(1000 * z) / 700,
    };
  }
  if (j.step === 8 && view.chamber === "qcd") {
    const profile = view.brackets.find(b => b.id === "variable")!.profiles[run.star];
    const n = run.pressureIndex;
    const name = run.star === "heavy" ? "2.08" : "1.4";
    return {
      name: "Find P = " + readingNumber(profile.P_MeV_fm3[n]!) + " MeV/fm³",
      found: i.star === run.star && i.bracket === "variable" && stellar(input)?.index === n,
      tip: "Use the " + name + " M☉ star with variable layers. Look near r = " + profile.r_km[n]!.toFixed(3) + " km.",
      mark: n / (profile.r_km.length - 1),
    };
  }
}

/** Keep keyboard steps exact. Snap only during a pointer drag. */
export function detent(input: FrameInput, fraction: number) {
  const { app, instrument: i, journey: j } = input;
  const target = targetFor(input);
  if (target && Math.abs(fraction - target.mark) < .011) return target.mark;
  if (app.chamber === "pulsar") {
    const main = i.common ? 229 : 233;
    const node = fraction * 499;
    const start = Math.abs(node - main);
    const end = Math.abs(node - 457);
    if (start < 3.2) return main / 499;
    if (end < 3.2) return 457 / 499;
    return Math.round(node) / 499;
  }
  if (app.chamber === "cosmology") {
    const gate = (app.cosmoCatalog === "Pantheon" ? .295 : .51) / .7;
    if (!target && Math.abs(fraction - gate) < .013) return gate;
  }
  if (j?.step === 12 && fraction < .04) return 0;
  return fraction;
}
