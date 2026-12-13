import type { FrameInput } from "./instrument.ts";
import type { ChamberId } from "./state.ts";

export const destinations = ["Missing weight", "Your tables"];
export const chapters = [
  ["The missing weight", "Find where two mass tables for the same pulsar disagree."],
  ["Your tables", "Check a threshold. Then match the weights in three puzzles."],
] as const;
export const flightSeconds = .92;

export const tasks = [
  ["Find where the tables disagree", "Bins 233–457 have excess weight", "Use the magnifier. Move the prism to bin 233 on the released table.", "inspect-shortcut"],
  ["Restore the missing bins", "0.72% still has no match", "Use the right arrow to restore the bins.", "step-next"],
  ["Keep all the weight", "The gap closed to 0%", "Advance the repair lever one more step.", "step-next"],
  ["Change one proof digit", "Short by 1 unit", "Turn the brass wheel. It changes the stored cut only.", "edit-shortcut"],
  ["Check a table at a threshold", "Threshold checked", "Open Check table. Try the 3-row hand check or enter a threshold for your own table. Close the panel to continue.", "check-csv"],
  ["Move one gold unit", "All units fit", "Pick a gold unit. Move it to another column. Each blue unit can reach its own column or either neighbour.", "tokens"],
  ["Balance both ends", "Both ends fit", "Each blue unit needs one gold unit in the same column or a neighbouring column.", "tokens"],
  ["Match every blue unit", "All units fit", "Gold can move anywhere. Each blue unit can only reach one column to either side.", "tokens"],
] as const;

export const completion = (1 << tasks.length) - 1;
export const chamberAt = (step: number): ChamberId => step < 4 ? "pulsar" : "tables";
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
  if (f.journey?.challenge && step === 0) {
    return i.inspecting && !!targetFor(f)?.found && verdict === "excluded";
  }
  if (step === 3) return verdict === "check-failed" && v.result.failures.some(x => x.code === "claim-not-met") && v.result.headline.endsWith("Short by 1 unit");
  if (view.chamber === "pulsar") {
    if (i.common) return false;
    if (step === 0) return i.inspecting && a.pulsarStage === "official" && Math.round(i.probe * 499) === view.hallCut.sourceNodes[0] && verdict === "excluded";
    if (step === 1) return a.pulsarStage === "keep-dropped-bin" && verdict === "excluded";
    return a.pulsarStage === "mass-transfer" && verdict === "fits";
  }
  if (view.chamber !== "tables") return false;
  if (step === 4) return a.userTables.status === "loaded" && (verdict === "fits" || verdict === "excluded")
    && Object.keys(v.result.values).some(k => k.startsWith("threshold_gap@"));
  return !!f.journey?.board && a.userTables.status === "loaded" && verdict === "fits";
}

/** Map positions use the same coordinates for the optical scene and the HTML buttons. */
export function atlasLayout(width: number, height: number) {
  const stacked = width < 700 || width < height * 1.04;
  const radius = stacked ? Math.min(width * .117, height * .077) : Math.min(width * .063, height * .109);
  const places = stacked
    ? [[.5,.303],[.5,.602]]
    : [[.31,.44],[.69,.46]];
  return { radius, stacked, points: places.map(([x,y]) => ({ x: x! * width, y: y! * height })) };
}

/** A new challenge uses only pinned samples and a separate set of counters. */
export interface Challenge {
  readonly bin: number;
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
    bin: 116 + pick(235), board,
  };
}

export function readingNumber(value: number) {
  return Number.isFinite(value) ? String(Number(value.toPrecision(6))) : "Outside plot range";
}

export function targetFor(input: FrameInput) {
  const { journey: j, view, app, instrument: i } = input;
  const run = j?.challenge;
  if (!j || !run || !view) return;
  if (j.step === 0 && view.chamber === "pulsar") {
    const mass = view.grid[run.bin]!;
    return {
      name: "Find " + mass.toFixed(5) + " M☉", found: Math.round(i.probe * 499) === run.bin && !i.common && app.pulsarStage === "official",
      tip: "Inspect the released table. Find bin " + run.bin + ".", mark: run.bin / 499,
    };
  }
}

/** Keep keyboard steps exact. Snap only during a pointer drag. */
export function detent(input: FrameInput, fraction: number) {
  const { app, instrument: i } = input;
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
  return fraction;
}
