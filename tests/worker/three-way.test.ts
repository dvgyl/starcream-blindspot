import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hintMove, move, practiceTable, puzzle } from "../../src/app/journey.ts";
import { EVENT_RECIPES } from "../../src/adapters/recipes.ts";
import type { RecipeName } from "../../src/adapters/recipes.ts";
import { userTablesPayload } from "../../src/adapters/user-tables.ts";
import { EVENT_MANIFEST } from "../../src/evidence/manifest.ts";
import { parityView } from "../../src/evidence/result.ts";
import { canonicalJson, sha256Hex, utf8 } from "../../src/exact/digest.ts";
import { runDual } from "../../src/worker/consensus.ts";
import { compileNative } from "../../src/worker/native.ts";
import type { NativeEngine } from "../../src/worker/native.ts";
import { loadSource, runRequest } from "../../src/worker/protocol.ts";
import type { TamperRequest, VerifyRequest, VerifySource } from "../../src/worker/protocol.ts";
import { documentBytes, fixtureText, ROOT } from "../helpers.ts";

const python = process.env.PYTHON ?? "python3";
const hasPython = spawnSync(python, ["--version"]).status === 0;
const dir = join(ROOT, "public/evidence/event");
const files = Object.fromEntries(EVENT_MANIFEST.map((e) => [e.name, readFileSync(join(ROOT, "public", e.path))]));
const binary = readFileSync(join(ROOT, "src/worker/starcream.wasm"));
const native = compileNative(binary);
const request = (source: VerifySource, tamper?: TamperRequest): VerifyRequest => ({
  sequence: 7, digest: "current", source, settings: {}, ...(tamper === undefined ? {} : { tamper }),
});
const example = (recipe: RecipeName): VerifySource => ({ type: "recipe", recipe, files });
const doc = (bytes: Uint8Array): VerifySource => ({ type: "document", bytes });

function independent(r: VerifyRequest): string {
  if (r.source.type === "recipe") {
    const extra = r.tamper ? ["--tamper", r.tamper.path.join("."), "--delta", r.tamper.delta] : [];
    return execFileSync(python, ["-B", "python/verify_parity.py", "--event", dir, r.source.recipe, ...extra], { cwd: ROOT, encoding: "utf8" }).trim();
  }
  const program = "from python.verify_parity import verify_document,canonical; import sys; print(canonical(verify_document(sys.stdin.buffer.read(),{})))";
  return execFileSync(python, ["-B", "-c", program], { cwd: ROOT, input: r.source.bytes, encoding: "utf8" }).trim();
}

async function compare(r: VerifyRequest) {
  const { engines, result, sequence, digest, diagram } = await runDual(r, native);
  const ts = canonicalJson(parityView(result));
  expect([sequence, digest]).toEqual([7, "current"]);
  expect(engines?.consensus, engines?.message).toBe("matched");
  expect(engines?.wasmBytes).toBe(binary.length);
  expect(engines?.tsMs).toBeGreaterThanOrEqual(0);
  expect(engines?.wasmMs).toBeGreaterThanOrEqual(0);
  expect(engines?.tsDigest).toBe(sha256Hex(ts));
  expect(engines?.wasmDigest).toBe(engines?.tsDigest);
  expect(engines?.wasmVerdict).toBe(result.verdict);
  expect(engines?.wasmValues).toEqual(result.values);
  if (result.kind === "transport" && result.verdict !== "check-failed") {
    expect(diagram?.hallSources.length).toBe(Number(result.values.hall_sources));
    expect(diagram?.hallDestinations.length).toBe(Number(result.values.hall_destinations));
    const flows = diagram!.flows;
    let matched = 0;
    for (let i = 0; i < flows.length; i += 3) {
      if (Math.abs(flows[i]! - flows[i+1]!) > 1) throw new Error("A flow crosses disjoint cells.");
      matched += flows[i+2]!;
    }
    expect(matched).toBeCloseTo(Number(result.values.matched) / Number(result.values.total), 6);
  }
  if (hasPython) expect(independent(r)).toBe(ts);
  return result;
}

describe("TypeScript BigInt, Rust WebAssembly and Python Fraction", () => {
  it("has no host imports and fits in 60 KiB", () => {
    expect(WebAssembly.Module.imports(new WebAssembly.Module(binary))).toEqual([]);
    expect(binary.length).toBeLessThanOrEqual(60 * 1024);
  });

  for (const recipe of Object.keys(EVENT_RECIPES) as (keyof typeof EVENT_RECIPES)[]) {
    it(recipe, async () => { await compare(request(example(recipe))); });
    const spec = EVENT_RECIPES[recipe];
    if ("tamper" in spec) {
      it(recipe + " detects one changed unit in each engine", async () => {
        const r = await compare(request(example(recipe), spec.tamper));
        expect(r.verdict).toBe("check-failed");
        expect(r.headline).toContain("1 unit");
        if (r.kind === "pulsar-cut") {
          expect(r.headline).toBe("Check failed · Short by 1 unit");
          expect(r.values).toMatchObject({ supply_lower: "593863457887", unmatched_lower: "41623859518", claimed_lower: "41623859519" });
        }
      });
    }
  }

  const edits: [RecipeName, (string | number)[], string][] = [
    ["event-pulsar-common-cut", ["claimed_minimum_1e12"], "1"],
    ["event-pulsar-common-cut", ["destination", 0], "1"],
    ["event-cosmo-bao", ["cases", 0, "lower_1e6"], "3000"],
    ["event-cosmo-union", ["cases", 1, "lambda_1e12"], "-1"],
    ["event-qcd-brackets", ["covers", 0, "min_excess"], "-370312"],
    ["event-qcd-brackets", ["mass_total"], "1"],
    ["event-qcd-brackets", ["bridge", 1, "rows"], "1"],
  ];
  for (const [recipe, path, delta] of edits) {
    it([recipe, path.join("."), delta].join(" "), async () => { await compare(request(example(recipe), { path, delta })); });
  }

  it.each(["transport-decimal", "transport-deficit", "transport-compatible", "transport-endpoint", "pulsar-cut-grid", "pulsar-cut-arithmetic-short"])("%s", async (file) => {
    await compare(request(doc(utf8(fixtureText(file + ".json")))));
  });

  it("checks 5,000 rows and threshold endpoints", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [i - 2500, i % 13, (i + 2) % 13].join(","));
    const table = userTablesPayload(utf8("x,left,right\n" + rows.join("\n")), "csv", { thresholds: ["-0.5", "0", "2.08"] });
    const r = await compare(request(doc(documentBytes("transport", table))));
    expect(r.values.nodes).toBe("5000");
  });

  for (let level = 0; level < 3; level++) {
    it("rechecks every move in practice " + (level + 1) + " in all three engines", async () => {
      let board = puzzle(level);
      for (let n = 0; n <= level + 1; n++) {
        const table = userTablesPayload(practiceTable(board), "json");
        const result = await compare(request(doc(documentBytes("transport", table))));
        expect(result.verdict).toBe(n > level ? "fits" : "excluded");
        const hint = hintMove(board);
        if (hint) board = move(board, hint.from, hint.to);
      }
    });
  }

  it("preserves exact JSON exponents, negative grid values and long decimals", async () => {
    const data = '{"unit":"m","x":[-4,-0.2,0,7.9e8],"a":[3e-130,1.000000000000000000000000000000001,0,0],"b":[0,2,8e23,1]}';
    const table = userTablesPayload(utf8(data), "json", { thresholds: ["-2.1", "0", "1/3"] });
    await compare(request(doc(documentBytes("transport", table))));
  });

  it("reduces mixed denominators and rejects a false lower bound", async () => {
    const r = await compare(request(doc(documentBytes("transport", {
      x: ["1/5", "1/3", "1/2"], a: ["1/21", "3/8", "1/2"], b: ["2/13", "3/14", "1/17"], claimed_unmatched_lower: "1",
    }))));
    expect(r.verdict).toBe("check-failed");
  });

  it("uses a new instance for each generated table", async () => {
    const rust = await native;
    let seed = 17;
    const random = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    for (let k = 0; k < 80; k++) {
      const x = Array.from({ length: 1 + random() % 48 }, (_, i) => String((i - 17) * 5));
      const weights = () => x.map((_, i) => i && random() % 3 === 0 ? "0" : String(random() + 1) + "/" + String(random() % 100 + 1));
      const source = doc(documentBytes("transport", { x, a: weights(), b: weights(), thresholds: ["-12.5", "0"] }));
      const ts = runRequest(request(source)).result;
      expect(rust.check(loadSource(source))).toBe(canonicalJson(parityView(ts)));
    }
  });
});

describe("consensus boundary", () => {
  const input = request(example("event-galton-heights"));
  it("reports the TypeScript result alone if WebAssembly is unavailable", async () => {
    const reply = await runDual(input, Promise.resolve(undefined));
    expect(reply.engines?.consensus).toBe("ts-only");
    expect(reply.engines?.wasmMs).toBeUndefined();
    expect(reply.result.values.unmatched_fraction).toBe("57/464");
  });

  it("rejects even a whitespace difference without exporting a verdict", async () => {
    const engine = await native;
    const changed: NativeEngine = { bytes: binary.length, check: (e) => engine.check(e) + " " };
    const reply = await runDual(input, Promise.resolve(changed));
    expect(reply.engines?.consensus).toBe("mismatch");
    expect(reply.result.verdict).toBe("check-failed");
    expect(reply.document).toBeUndefined();
  });

  it("rejects a modified module and never reports a trap as agreement", async () => {
    const bad = new Uint8Array(binary);
    bad[123]! ^= 1;
    await expect(compileNative(bad)).rejects.toThrow("SHA-256");
    const engine: NativeEngine = { bytes: binary.length, check: () => { throw new Error("trap"); } };
    expect((await runDual(input, Promise.resolve(engine))).engines?.consensus).toBe("mismatch");
  });

  it("ignores a forged export claim and recomputes both verdicts", async () => {
    const reply = await runDual(input, native);
    const altered = JSON.parse(reply.document!);
    altered.claimed.verdict = "fits";
    altered.claimed.values.unmatched_fraction = "0";
    const result = await compare(request(doc(utf8(JSON.stringify(altered)))));
    expect(result.verdict).toBe("excluded");
    expect(result.values.unmatched_fraction).toBe("57/464");
  });

  it("does not report consensus on malformed evidence", async () => {
    const bad = await runDual(request(doc(utf8(fixtureText("transport-unsorted.json")))), native);
    expect(bad.result.verdict).toBe("check-failed");
    expect(bad.engines).toBeUndefined();
  });
});
