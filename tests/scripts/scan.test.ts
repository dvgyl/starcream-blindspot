import { describe, expect, it } from "vitest";
// @ts-expect-error: plain JavaScript module without types
import { scanRepository, scanText } from "../../scripts/scan_private_paths.mjs";

type Finding = { where: string; pattern: string };
const scan = scanText as (label: string, text: string) => Finding[];

// Build the test strings at run time so the scanner also checks this file.
const home = ["", "Users", "someone", "x"].join("/");
const temporary = ["", "tmp", "y"].join("/");
const url = "file:" + "///etc";
const filter = "F" + "410M";
const tile = "S0" + "7";

describe("private path scanner", () => {
  it("finds home paths, file URLs, temp paths and sealed names", () => {
    const text = [home, url, temporary, filter, tile].join("\n");
    expect(scan("x.md", text).map((f) => f.pattern)).toEqual(["home path", "file URL", "temp path", "sealed filter", "sealed tile"]);
  });

  it("checks the scientific scope document and commit messages", () => {
    for (const label of ["HONESTY.md", "git log"]) {
      expect(scan(label, [filter, tile, home].join(" "))).toHaveLength(3);
    }
  });

  it("finds the same byte sequences in hashes, binary data and longer names", () => {
    expect(scan("pnpm-lock.yaml", "    resolution: {integrity: sha512-abc" + tile + "def==}")).toHaveLength(1);
    expect(scan("x.wasm", "\0" + home)).toHaveLength(1);
    expect(scan("x.ts", "prefix" + filter + "suffix")).toHaveLength(1);
  });

  it("the repository is clean", () => {
    expect((scanRepository() as { findings: Finding[] }).findings).toEqual([]);
  });
});
