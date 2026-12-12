import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARITY_DIR, ROOT } from "../helpers.ts";

function cli(...args: string[]) {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "src/cli/verify.ts", ...args], { cwd: ROOT, encoding: "utf8" });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe("CLI", () => {
  it("exit 0 for a verdict, with canonical JSON on stdout", () => {
    const r = cli("--parity", join(PARITY_DIR, "transport-deficit.json"));
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ kind: "transport", verdict: "excluded" });
    expect(r.stderr).toBe("");
  });

  it("exit 1 for check-failed", () => {
    expect(cli("--parity", join(PARITY_DIR, "lens-fit-cap-exceeded.json")).code).toBe(1);
  });

  it("exit 2 for a usage error", () => {
    expect(cli("--no-such-option").code).toBe(2);
    expect(cli().code).toBe(2);
    expect(cli("--recipe", "nothing", "--dir", ".").code).toBe(2);
  });

  it("--tamper and --delta change one integer", () => {
    const r = cli("--parity", "--tamper", "delta.0", "--delta", "1", join(PARITY_DIR, "score-difference.json"));
    expect(r.code).toBe(1);
  });

  it("--assume passes an assumption", () => {
    const r = cli("--parity", "--assume", "d=1/10", join(PARITY_DIR, "pulsar-mixture.json"));
    expect(JSON.parse(r.stdout).values.d).toBe("1/10");
  });

  it("--export writes a document that verifies to the same result", () => {
    const dir = mkdtempSync(join(tmpdir(), "starcream-cli-"));
    try {
      const out = join(dir, "proof.json");
      const first = cli("--parity", "--export", out, join(PARITY_DIR, "lens-mixture.json"));
      const second = cli("--parity", out);
      expect(second.stdout).toBe(first.stdout);
      expect(JSON.parse(readFileSync(out, "utf8")).claimed.verdict).toBe("fits");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
