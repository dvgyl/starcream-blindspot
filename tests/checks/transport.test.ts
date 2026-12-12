import { describe, expect, it } from "vitest";
import { check, failureCodes } from "../helpers.ts";

const T = (x: string[], a: string[], b: string[], extra: Record<string, unknown> = {}) => check("transport", { x, a, b, ...extra } as never);

/** Edmonds–Karp max flow on the closed-midpoint-cell compatibility graph. Independent of src/. */
function bruteForceMatched(x: number[], a: number[], b: number[]): bigint {
  const n = x.length;
  const lo = x.map((v, i) => (i === 0 ? v : (x[i - 1]! + v) / 2));
  const hi = x.map((v, i) => (i === n - 1 ? v : (v + x[i + 1]!) / 2));
  const A = BigInt(a.reduce((s, v) => s + v, 0));
  const B = BigInt(b.reduce((s, v) => s + v, 0));
  const size = 2 * n + 2;
  const source = 2 * n;
  const sink = 2 * n + 1;
  const cap: bigint[][] = Array.from({ length: size }, () => new Array<bigint>(size).fill(0n));
  for (let i = 0; i < n; i++) {
    cap[source]![i] = BigInt(a[i]!) * B;
    cap[n + i]![sink] = BigInt(b[i]!) * A;
    for (let j = 0; j < n; j++) if (hi[i]! >= lo[j]! && hi[j]! >= lo[i]!) cap[i]![n + j] = 1n << 60n;
  }
  let flow = 0n;
  for (;;) {
    const parent = new Array<number>(size).fill(-1);
    parent[source] = source;
    const queue = [source];
    while (queue.length > 0 && parent[sink] === -1) {
      const u = queue.shift()!;
      for (let v = 0; v < size; v++) if (parent[v] === -1 && cap[u]![v]! > 0n) (parent[v] = u), queue.push(v);
    }
    if (parent[sink] === -1) return flow;
    let push = 1n << 62n;
    for (let v = sink; v !== source; v = parent[v]!) push = cap[parent[v]!]![v]! < push ? cap[parent[v]!]![v]! : push;
    for (let v = sink; v !== source; v = parent[v]!) {
      cap[parent[v]!]![v]! -= push;
      cap[v]![parent[v]!]! += push;
    }
    flow += push;
  }
}

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("transport: closed midpoint cells", () => {
  it("equal tables fit with zero deficit", () => {
    const r = T(["1", "2", "3"], ["1", "2", "3"], ["1", "2", "3"]);
    expect(r.verdict).toBe("fits");
    expect(r.values.deficit).toBe("0");
    expect(r.values.unmatched_fraction).toBe("0");
  });

  it("one node always fits", () => {
    const r = T(["5"], ["3"], ["7"]);
    expect(r.verdict).toBe("fits");
    expect(r.values.matched).toBe(r.values.total);
  });

  it("zero weights are allowed when each total is positive", () => {
    expect(T(["0", "1", "2"], ["0", "1", "0"], ["0", "0", "1"]).verdict).toBe("fits");
  });

  it("cells that touch only at an endpoint are compatible", () => {
    // Cells: [0,0.5], [0.5,1.5], [1.5,2]. Node 0 and node 1 share the point 0.5.
    expect(T(["0", "1", "2"], ["1", "0", "0"], ["0", "1", "0"]).verdict).toBe("fits");
    // Node 0 and node 2 do not touch.
    const r = T(["0", "1", "2"], ["1", "0", "0"], ["0", "0", "1"]);
    expect(r.verdict).toBe("excluded");
    expect(r.values.unmatched_fraction).toBe("1");
  });

  it("a deficit comes with a Hall cut that proves it", () => {
    const r = T(["0", "1", "2", "3"], ["2", "1", "0", "0"], ["0", "0", "1", "2"]);
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ A: "3", B: "3", total: "9", matched: "3", deficit: "6", unmatched_fraction: "2/3" });
    expect(BigInt(r.values.hall_supply!) - BigInt(r.values.hall_capacity!)).toBe(6n);
    expect(BigInt(r.values.matched!) + 6n).toBe(9n);
  });

  it("rescaling one table does not change the unmatched fraction", () => {
    const base = T(["0", "1", "2", "3"], ["2", "1", "0", "1"], ["0", "1", "1", "2"]);
    const scaled = T(["0", "1", "2", "3"], ["14", "7", "0", "7"], ["0", "1", "1", "2"]);
    const decimal = T(["0", "1", "2", "3"], ["0.2", "0.1", "0", "0.1"], ["0", "1", "1", "2"]);
    expect(scaled.values.unmatched_fraction).toBe(base.values.unmatched_fraction);
    expect(decimal.values.unmatched_fraction).toBe(base.values.unmatched_fraction);
  });

  it("matches a brute-force max flow on 300 random small tables", () => {
    const next = random(20261212);
    for (let trial = 0; trial < 300; trial++) {
      const n = 1 + Math.floor(next() * 6);
      const x: number[] = [];
      let at = 0;
      for (let i = 0; i < n; i++) x.push((at += 1 + Math.floor(next() * 3)));
      const w = () => Array.from({ length: n }, () => Math.floor(next() * 4));
      let a = w();
      let b = w();
      if (a.every((v) => v === 0)) a = a.map((_, i) => (i === 0 ? 1 : 0));
      if (b.every((v) => v === 0)) b = b.map((_, i) => (i === n - 1 ? 1 : 0));
      const r = T(x.map(String), a.map(String), b.map(String));
      expect(r.verdict, JSON.stringify({ x, a, b })).not.toBe("check-failed");
      expect(BigInt(r.values.matched!), JSON.stringify({ x, a, b })).toBe(bruteForceMatched(x, a, b));
    }
  });

  it("reports threshold tails as cell intervals", () => {
    const r = T(["0", "1", "2", "3"], ["2", "1", "0", "0"], ["0", "0", "1", "2"], { thresholds: ["2"] });
    expect(r.values["tail_a_lower@2"]).toBe("0");
    expect(r.values["tail_b_upper@2"]).toBe("1");
  });

  it("a claimed unmatched lower bound above the proof fails the check", () => {
    const ok = T(["0", "1", "2", "3"], ["2", "1", "0", "0"], ["0", "0", "1", "2"], { claimed_unmatched_lower: "2/3" });
    expect(ok.verdict).toBe("excluded");
    const short = T(["0", "1", "2", "3"], ["2", "1", "0", "0"], ["0", "0", "1", "2"], { claimed_unmatched_lower: "7/9" });
    expect(short.verdict).toBe("check-failed");
    expect(short.headline).toContain("Short by");
  });

  it.each([
    ["unsorted grid", ["0", "2", "1"], ["1", "1", "1"], ["1", "1", "1"]],
    ["repeated node", ["0", "1", "1"], ["1", "1", "1"], ["1", "1", "1"]],
    ["negative weight", ["0", "1", "2"], ["1", "-1", "1"], ["1", "1", "1"]],
    ["zero total", ["0", "1", "2"], ["0", "0", "0"], ["1", "1", "1"]],
    ["wrong length", ["0", "1", "2"], ["1", "1"], ["1", "1", "1"]],
  ])("rejects %s", (_name, x, a, b) => {
    const r = T(x, a, b);
    expect(r.verdict).toBe("check-failed");
    expect(r.values).toEqual({});
  });

  it("rejects more than 5000 nodes", () => {
    const x = Array.from({ length: 5001 }, (_, i) => String(i));
    const w = x.map(() => "1");
    expect(failureCodes(T(x, w, w))).toHaveLength(1);
    expect(T(x, w, w).verdict).toBe("check-failed");
  });

  it("rejects an unknown payload field", () => {
    expect(T(["0"], ["1"], ["1"], { verdict: "fits" }).verdict).toBe("check-failed");
  });
});
