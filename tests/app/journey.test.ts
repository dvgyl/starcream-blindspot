import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  achieved, atlasLayout, challenge, chamberAt, completion, count, detent, hintMove, initialJourney,
  move, progressIn, puzzle, restoreProgress, resumeAt, targetFor, tasks, undo,
} from "../../src/app/journey.ts";
import type { Board } from "../../src/app/journey.ts";
import type { FrameInput, Instrument } from "../../src/app/instrument.ts";
import { observations, OBSERVATIONS } from "../../src/app/observations.ts";
import { createAppStore, INITIAL_STATE } from "../../src/app/state.ts";
import { solveTransport } from "../../src/checks/transport.ts";
import { EVENT_MANIFEST } from "../../src/evidence/manifest.ts";
import { fromInteger } from "../../src/exact/rational.ts";
import { probeAt } from "../../src/ui/flat.ts";
import { VerifyClient } from "../../src/worker/client.ts";
import { fakeFactory } from "../fake-worker.ts";
import { ROOT } from "../helpers.ts";

const bytes = (path: string) => new Uint8Array(readFileSync(join(ROOT, "public", path)));
const files = Object.fromEntries(EVENT_MANIFEST.map(e => [e.name, bytes(e.path)]));
const data = observations(bytes(OBSERVATIONS.path));
const instrument: Instrument = {
  space: true, daylight: false, reduced: false, probe: 0, inspecting: true, common: false,
  slope: 0, bracket: "variable", star: "heavy",
};

function storeWithFiles() {
  const workers = fakeFactory();
  return createAppStore({ clientFactory: () => new VerifyClient(workers.make), initial: { files } });
}

function deficit(board: Board) {
  const x = board.blue.map((_, i) => fromInteger(BigInt(i)));
  const result = solveTransport(x, board.blue.map(BigInt), board.gold.map(BigInt));
  expect(result.A).toBe(result.B);
  expect(result.deficit % result.A).toBe(0n);
  return Number(result.deficit / result.A);
}

describe("guided observations", () => {
  it("allows any starting destination and remembers only completed tasks", () => {
    expect(count(completion)).toBe(tasks.length);
    expect(tasks).toHaveLength(8);
    expect(tasks.map((_,i) => chamberAt(i))).toEqual([...Array(4).fill("pulsar"),...Array(4).fill("tables")]);
    const mask = restoreProgress("239");
    expect(count(mask)).toBe(7);
    expect(progressIn(mask, 0)).toBe(15);
    expect(resumeAt(mask)).toBe(4);
    expect(resumeAt(mask, 1)).toBe(4);
    expect(resumeAt(completion, 1)).toBe(4);
    expect(resumeAt(completion)).toBe(0);
    for (const value of [null, "Infinity", "{}", "2.7", "-1", "65536"]) expect(restoreProgress(value)).toBe(0);
  });

  it("keeps the same display coordinates at phone, tablet and desktop sizes", () => {
    for (const [w,h] of [[360,780],[390,844],[820,1180],[1440,740],[1280,900],[1920,1080]] as const) {
      const {radius,points} = atlasLayout(w,h);
      expect(points).toHaveLength(2);
      for (const p of points) {
        expect(p.x - 1.75 * radius).toBeGreaterThan(0);
        expect(p.x + 1.75 * radius).toBeLessThan(w);
        expect(p.y - radius).toBeGreaterThan(0);
        expect(p.y + radius).toBeLessThan(h);
      }
    }
  });

  it("requires a completed threshold check before the three puzzles",async () => {
    const workers = fakeFactory();
    const store = createAppStore({clientFactory:()=>new VerifyClient(workers.make)});
    store.loadUserTables("table.csv",new TextEncoder().encode("x,a,b\n1,3,0\n2,0,1\n3,1,3"),"csv");
    const evaluate = () => achieved({app:store.getState(),view:store.view(),instrument,observations:data},4);
    const answer = () => workers.made[0]!.reply(0,r=>({...r,engines:{
      consensus:"ts-only",tsMs:1,tsDigest:"test",tsVerdict:r.result.verdict,
    }}));
    await answer();
    expect(evaluate()).toBe(false);
    store.queryThreshold("2");
    expect(evaluate()).toBe(false);
    await answer();
    expect(evaluate()).toBe(true);
    store.queryThreshold("");
    await answer();
    expect(evaluate()).toBe(false);
    store.dispose();
  });

  it("restores a private table and submits a new check after playing", () => {
    const store = storeWithFiles();
    store.loadUserTables("comparison.csv", new TextEncoder().encode("x,a,b\n0,1,2\n1,2,1\n"), "csv");
    const prior = store.getState();
    const table = store.view();
    store.setExploration(INITIAL_STATE);
    store.loadUserTables("practice.json", new TextEncoder().encode('{"unit":"test","x":[1,2],"a":[2,1],"b":[1,2]}'), "json");
    store.setExploration(prior);
    expect(store.view()).toBe(table);
    expect(store.getState().userTables).toBe(prior.userTables);
    expect(store.getState().verdicts.primary?.status).toBe("checking");
    expect(store.getState().verdicts.primary).not.toBe(prior.verdicts.primary);
    store.dispose();
  });

  it("makes every generated target reachable with the same slider and pinned samples", () => {
    const store = storeWithFiles();
    for (let seed = 0; seed < 96; seed++) {
      const run = challenge(seed * 172637);
      for (const step of [0]) {
        const chamber = chamberAt(step);
        const f: FrameInput = {
          app: { ...INITIAL_STATE, chamber },
          instrument,
          observations: data, journey: { ...initialJourney, step, challenge: run }, view: store.view(chamber),
        };
        const target = targetFor(f)!;
        expect(target.name).not.toMatch(/undefined|NaN/);
        expect(target.found).toBe(false);
        const max = 499;
        const fraction = Math.round(target.mark * max) / max;
        expect(detent(f, fraction)).toBeCloseTo(target.mark);
        const active = { ...f, instrument: { ...f.instrument, probe: fraction } };
        expect(targetFor(active)?.found).toBe(true);
        expect(achieved(active, step)).toBe(false);
      }
    }
    store.dispose();
  });

  it("selects the same profile samples on the radial section and the pressure plot", () => {
    const store = storeWithFiles();
    const f: FrameInput = {
      app: { ...INITIAL_STATE, chamber: "qcd" }, view: store.view("qcd"), instrument, observations: data,
    };
    for (const u of [0,.2,.5,.9,1]) {
      expect(probeAt(f,161,179+108*u)).toBe(probeAt(f,319+357*u,100));
    }
    expect(probeAt(f,161,179)).toBe(0);
    expect(probeAt(f,269,179)).toBe(1);
    store.dispose();
  });

  it("maps the potential plot back to redshift when the field decreases", () => {
    const store = storeWithFiles();
    const f: FrameInput = {
      app: { ...INITIAL_STATE, chamber: "cosmology", cosmoCatalog: "Pantheon" },
      view: store.view("cosmology"), instrument: { ...instrument, slope: 2 }, observations: data,
    };
    const low = probeAt(f,202,240);
    const high = probeAt(f,518,240);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(high);
    expect(high).toBeLessThan(1);
    expect(probeAt(f,202,100)).toBe(.25);
    store.dispose();
  });

  it("snaps a pointer to the cut, to the common cut and to the catalogue gates", () => {
    const f: FrameInput = { app: INITIAL_STATE, view: undefined, instrument, observations: data };
    expect(detent(f, 231 / 499)).toBe(233 / 499);
    expect(detent({ ...f, instrument: { ...instrument, common: true } }, 230 / 499)).toBe(229 / 499);
    expect(detent({ ...f, app: { ...INITIAL_STATE, chamber: "cosmology" } }, .73)).toBeCloseTo(.51 / .7);
    expect(detent({ ...f, app: { ...INITIAL_STATE, chamber: "cosmology", cosmoCatalog: "Pantheon" } }, .42)).toBeCloseTo(.295 / .7);
  });
});

describe("balance lab", () => {
  for (let i = 0; i < 3; i++) {
    it("requires " + (i + 1) + " unit moves in puzzle " + (i + 1), () => {
      let board = puzzle(i);
      for (let remaining = i + 1; remaining > 0; --remaining) {
        // One relocated counter can reduce the unmatched mass by at most one unit.
        expect(deficit(board)).toBe(remaining);
        const hint = hintMove(board)!;
        const next = move(board, hint.from, hint.to);
        expect(undo(next)).toEqual(board);
        board = next;
      }
      expect(deficit(board)).toBe(0);
      expect(hintMove(board)).toBeUndefined();
    });
  }

  it("cannot create units, move an empty column or move outside the board", () => {
    const b = puzzle(0);
    expect(move(b,0,3)).toBe(b);
    expect(move(b,2,2)).toBe(b);
    expect(move(b,1,-1)).toBe(b);
    expect(move(b,1,5)).toBe(b);
    expect(undo(b)).toBe(b);
  });

  it("can solve 512 new challenges with exact transport checks after each move", () => {
    const examples = new Set<string>();
    for (let i = 0; i < 512; ++i) {
      let b = challenge(i * 1262117).board;
      examples.add(JSON.stringify(b));
      const needed = deficit(b);
      expect(needed).toBeGreaterThanOrEqual(2);
      expect(needed).toBeLessThanOrEqual(5);
      for (let j = 0; j < needed; ++j) {
        const hint = hintMove(b)!;
        b = move(b,hint.from,hint.to);
        expect(deficit(b)).toBe(needed-j-1);
      }
      expect(hintMove(b)).toBeUndefined();
    }
    expect(examples.size).toBeGreaterThan(490);
  });
});
