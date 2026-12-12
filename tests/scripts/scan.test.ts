import { describe, expect, it } from "vitest";
// @ts-expect-error: plain JavaScript module without types
import { scanRepository, scanText } from "../../scripts/scan_private_paths.mjs";

type Finding = { where: string; pattern: string };
const scan = scanText as (label: string, text: string) => Finding[];

describe("private path scanner", () => {
  it("finds home paths, file URLs, temp paths and sealed names", () => {
    const text = ["a /Users/someone/x", "b file:///etc", "c /tmp/y", "d the F410M filter", "e tile S07"].join("\n");
    expect(scan("x.md", text).map((f) => f.pattern)).toEqual(["home path", "file URL", "temp path", "sealed filter", "sealed tile"]);
  });

  it("allows sealed names only in HONESTY.md", () => {
    expect(scan("HONESTY.md", "F410M and S07 stay sealed")).toEqual([]);
    expect(scan("HONESTY.md", "/Users/x")).toHaveLength(1);
  });

  it("ignores lockfile integrity hashes and partial matches", () => {
    expect(scan("pnpm-lock.yaml", "    resolution: {integrity: sha512-abcS07defF410Mxyz==}")).toEqual([]);
    expect(scan("x.ts", "const S070 = 1; const XF410M = 2;")).toEqual([]);
  });

  it("the repository is clean", () => {
    expect((scanRepository() as { findings: Finding[] }).findings).toEqual([]);
  });
});
