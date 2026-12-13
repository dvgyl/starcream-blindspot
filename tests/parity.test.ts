// Live parity: the TypeScript CLI and the independent Python verifier must print identical bytes.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers.ts";

const python = process.env.PYTHON ?? "python3";
const hasPython = spawnSync(python, ["--version"]).status === 0;

describe.skipIf(!hasPython)("Node CLI vs Python parity", () => {
  it("every fixture in cases.json gives byte-identical canonical output", () => {
    const r = spawnSync(process.execPath, ["scripts/parity.mjs"], { cwd: ROOT, encoding: "utf8" });
    const last = r.stdout.trim().split("\n").at(-1) ?? "";
    expect(r.stdout).not.toContain("DIFF");
    expect(last).toMatch(/^(\d+)\/\1 cases identical$/);
    expect(Number(last.split("/")[0])).toBeGreaterThanOrEqual(31);
    expect(r.status).toBe(0);
  }, 180_000);

  it("the Python fixture run covers every check kind", () => {
    const r = spawnSync(python, ["python/verify_parity.py"], { cwd: ROOT, encoding: "utf8" });
    expect(r.status).toBe(0);
    for (const verdict of ["excluded", "fits", "unresolved", "bound-confirmed", "check-failed"]) expect(r.stdout).toContain(verdict);
  });
});
