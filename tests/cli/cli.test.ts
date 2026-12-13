import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { npy, zip } from "../npz-fixture.ts";
import { sha256Hex } from "../../src/exact/digest.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARITY_DIR, ROOT } from "../helpers.ts";

function cli(...args: string[]) {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "src/cli/verify.ts", ...args], { cwd: ROOT, encoding: "utf8" });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe("CLI", () => {
  it("audits every 1D and 2D pair as Markdown or JSON", () => {
    const dir = mkdtempSync(join(tmpdir(),"starcream-npz-"));
    try {
      const path = join(dir,"pairs.npz");
      const bytes = zip({x:npy("3,",[0,1,2]),a:npy("3,",[1,0,0]),
        bad:npy("3, 2",[0,0,0,0,1,0]),good:npy("3, 2",[1,0,0,0,0,0])},true);
      writeFileSync(path,bytes);
      const md = cli("--audit-npz",path);
      expect(md.code).toBe(0);
      expect(md.stdout).toContain("bad | rows | excluded | 100.0000000000%");
      expect(md.stdout).toContain("good | rows | fits | 0%");
      expect(cli("--audit-npz",path,"--fail-on-excluded").code).toBe(1);
      expect(cli("--audit-npz",path,"--fail-above","50").code).toBe(1);
      expect(cli("--audit-npz",path,"--fail-above","100").code).toBe(0);
      expect(cli("--audit-npz",path,"--markdown").stdout).toBe(md.stdout);
      const result = cli("--audit-npz",path,"--json");
      expect(JSON.parse(result.stdout)).toMatchObject({sha256:sha256Hex(bytes),pairs:[
        {matrix:"bad",unmatched_fraction:"1"},{matrix:"good",unmatched_fraction:"0"}]});
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });

  it("reports both conditional results for an unnamed square matrix", () => {
    const dir = mkdtempSync(join(tmpdir(),"starcream-square-"));
    try {
      const path = join(dir,"square.npz");
      writeFileSync(path,zip({x:npy("3,",[0,1,2]),a:npy("3,",[1,0,0]),
        joint:npy("3, 3",[0,0,1,0,0,0,0,0,0])}));
      const result = cli("--audit-npz",path,"--json");
      expect(JSON.parse(result.stdout).pairs).toMatchObject([
        {axis:"rows",ambiguous:true,verdict:"fits"},{axis:"columns",ambiguous:true,verdict:"excluded"}]);
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });

  it("formats tiny nonzero gaps without displaying 0.0000000000% and audits 1D-only NPZ archives", () => {
    const dir = mkdtempSync(join(tmpdir(),"starcream-tiny-"));
    try {
      const path = join(dir,"tiny.npz");
      const big = 2n ** 60n;
      writeFileSync(path,zip({
        x:npy("3,",[0,1,2]),
        a:npy("3,",[big,0n,1n],false,"<u8"),
        b:npy("3,",[big+1n,0n,0n],false,"<u8"),
      }));
      const md = cli("--audit-npz",path);
      expect(md.code).toBe(0);
      expect(md.stdout).toContain("excluded | > 0 (< 10^-10%)");
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });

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
