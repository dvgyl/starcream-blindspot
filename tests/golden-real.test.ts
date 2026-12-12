/**
 * Golden vectors on the pinned pre-event files. The files are not in this repository.
 * Set STARCREAM_EVIDENCE_DIR to a folder that holds them (file names as in the manifest paths) to run this suite.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { RECIPES } from "../src/adapters/recipes.ts";
import type { RecipeName } from "../src/adapters/recipes.ts";
import { findByName, SITE_MANIFEST } from "../src/evidence/manifest.ts";
import { runRequest } from "../src/worker/protocol.ts";
import { ROOT } from "./helpers.ts";

const dir = process.env.STARCREAM_EVIDENCE_DIR;

function run(recipe: RecipeName, options: { tamper?: boolean; assumptions?: Record<string, string> } = {}) {
  const files: Record<string, Uint8Array> = {};
  for (const name of RECIPES[recipe].files) {
    const file = findByName(SITE_MANIFEST, name)!;
    const path = file.origin === "event" ? join(ROOT, "public", file.path) : join(dir!, basename(file.path));
    files[name] = readFileSync(path);
  }
  const tamper = options.tamper === true ? (RECIPES[recipe] as { tamper?: { path: readonly (string | number)[]; delta: string } }).tamper : undefined;
  return runRequest({ source: { type: "recipe", recipe, files }, settings: { assumptions: options.assumptions ?? {} }, ...(tamper === undefined ? {} : { tamper }) }).result;
}

describe.skipIf(dir === undefined)("golden vectors on the pinned pre-event files", () => {
  it("pulsar full-grid Hall bound", () => {
    const r = run("pulsar-cut");
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ tails_checked: "56", cross_checks: "48", capacity_lower: "552239598368", capacity_upper: "552239598369", unmatched_lower: "41623859519" });
  });

  it("pulsar re-weighting proof", () => {
    expect(run("pulsar-mixture").values).toMatchObject({ g: "33013038340", h: "-122847574203", g_minus_h: "155860612543" });
    expect(run("pulsar-mixture", { assumptions: { d: "33013038340/155860612543" } }).verdict).toBe("unresolved");
  });

  it("lens N = 26 exclusion", () => {
    expect(run("lens-exclusion-26").values).toMatchObject({ D: "52781125", M: "12675008", gap: "40106117" });
  });

  it("lens N = 28 and N = 30 fits", () => {
    expect(run("lens-fit-28").values).toMatchObject({ max_stat: "844841361/913878050", max_stat_row: "376", max_sys: "26389741/28626132", max_sys_pixel: "200", min_slack: "69036689" });
    expect(run("lens-fit-30").values).toMatchObject({ max_stat: "68779959/96943816", max_stat_row: "591", max_sys: "18341379/33709294", max_sys_pixel: "14" });
    expect(run("lens-mixture").verdict).toBe("fits");
  });

  it("lens localization", () => {
    expect(run("lens-localization-28").values).toMatchObject({ gap: "36813920", divisor: "37393813" });
  });

  it.each([
    ["survey-point", "14710943096745", "14710943113842"],
    ["survey-uniform", "19026676496260", "19026676525892"],
    ["survey-adjustable", "2971159122027", "2971159158701"],
    ["survey-mean", "105061982105", "105061982107"],
    ["survey-range", "22197788092", "326105004961"],
  ] as const)("%s bound", (recipe, lower, upper) => {
    const r = run(recipe);
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toMatchObject({ delta_lower: lower, delta_upper: upper });
  });

  it.each(Object.keys(RECIPES).filter((n) => "tamper" in RECIPES[n as RecipeName]) as RecipeName[])("%s: the default tamper fails the check", (recipe) => {
    expect(run(recipe, { tamper: true }).verdict).toBe("check-failed");
  });

  it("the isolated arithmetic fixture is short by 1 unit when tampered", () => {
    expect(run("pulsar-cut-arithmetic", { tamper: true }).headline).toBe("Check failed · Short by 1 unit");
  });
});
