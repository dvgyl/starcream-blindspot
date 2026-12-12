/**
 * Group A: changes to pinned input bytes. The loader must reject them before it decodes JSON.
 * Group B: a 1-unit change to one proof number. The check must fail, and the restored value must pass.
 */
import { describe, expect, it } from "vitest";
import { loadRecipe, RECIPES } from "../src/adapters/recipes.ts";
import { ExactError } from "../src/exact/errors.ts";
import { runRequest } from "../src/worker/protocol.ts";
import type { TamperRequest } from "../src/worker/protocol.ts";
import { documentBytes, fixturePayload } from "./helpers.ts";
import { manifestFor, pulsarRecords } from "./synthetic.ts";

const files = pulsarRecords();
const manifest = manifestFor(files);

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof ExactError) return error.code;
    throw error;
  }
  return "no error";
}

describe("Group A: pinned bytes", () => {
  it("one flipped byte gives pinned-digest-mismatch", () => {
    const joint = files["mass-joint"]!.slice();
    const at = joint.indexOf("6".charCodeAt(0));
    joint[at] = "7".charCodeAt(0);
    expect(codeOf(() => loadRecipe("pulsar-cut-arithmetic", { ...files, "mass-joint": joint }, manifest))).toBe("pinned-digest-mismatch");
  });

  it("one added byte gives pinned-length-mismatch", () => {
    const joint = new Uint8Array([...files["mass-joint"]!, 0x20]);
    expect(codeOf(() => loadRecipe("pulsar-cut-arithmetic", { ...files, "mass-joint": joint }, manifest))).toBe("pinned-length-mismatch");
  });

  it("a file that is not in the manifest is not loaded", () => {
    const partial = manifestFor({ "mass-grid": files["mass-grid"]! });
    expect(codeOf(() => loadRecipe("pulsar-cut-arithmetic", files, partial))).toBe("not-pinned");
  });

  it("the worker contract turns a byte change into check-failed", () => {
    const joint = new Uint8Array([...files["mass-joint"]!, 0x20]);
    const { result, document } = runRequest({ source: { type: "recipe", recipe: "pulsar-cut-arithmetic", files: { ...files, "mass-joint": joint } }, settings: {} }, manifest);
    expect(result.verdict).toBe("check-failed");
    expect(result.failures[0]!.code).toBe("pinned-length-mismatch");
    expect(document).toBeUndefined();
  });
});

describe("Group B: one proof digit", () => {
  const arithmetic = (tamper?: TamperRequest) =>
    runRequest({ source: { type: "recipe", recipe: "pulsar-cut-arithmetic", files }, settings: {}, ...(tamper === undefined ? {} : { tamper }) }, manifest).result;

  it("cut supply minus 1 is short by 1 unit; the restored value is excluded", () => {
    const tampered = arithmetic(RECIPES["pulsar-cut-arithmetic"].tamper);
    expect(tampered.verdict).toBe("check-failed");
    expect(tampered.headline).toBe("Check failed · Short by 1 unit");
    expect(tampered.tampered).toBe(true);
    expect(tampered.trace.some((s) => s.step === "tampered" && !s.ok)).toBe(true);
    const restored = arithmetic();
    expect(restored.verdict).toBe("excluded");
    expect(restored.tampered).toBe(false);
  });

  it("the re-weighting tamper lowers g by one unit", () => {
    const base = runRequest({ source: { type: "recipe", recipe: "pulsar-mixture", files }, settings: {} }, manifest).result;
    const tampered = runRequest({ source: { type: "recipe", recipe: "pulsar-mixture", files }, settings: {}, tamper: RECIPES["pulsar-mixture"].tamper }, manifest).result;
    expect(BigInt(base.values.g!) - BigInt(tampered.values.g!)).toBe(1n);
  });

  // The other recipes need the pinned research files. Their default tamper paths are applied here to
  // synthetic documents of the same kind whose proofs are tight at that number.
  const tight: [string, string, Record<string, unknown>, TamperRequest][] = [
    ["lens exclusion data", "lens-exclusion", fixturePayload("lens-exclusion.json"), RECIPES["lens-exclusion-26"].tamper],
    ["lens fit cap", "lens-fit", { ...fixturePayload("lens-fit.json"), cap: "6" }, RECIPES["lens-fit-28"].tamper],
    ["lens localization divisor", "lens-exclusion", fixturePayload("lens-localization.json"), RECIPES["lens-localization-28"].tamper],
    ["survey delta", "score-difference", fixturePayload("score-difference.json"), RECIPES["survey-point"].tamper],
  ];

  it.each(tight)("%s: the tamper fails the check and the restored value passes", (_name, kind, payload, tamper) => {
    const bytes = documentBytes(kind, payload as never);
    const restored = runRequest({ source: { type: "document", bytes }, settings: {} }).result;
    expect(restored.verdict).not.toBe("check-failed");
    const tampered = runRequest({ source: { type: "document", bytes }, settings: {}, tamper }).result;
    expect(tampered.verdict).toBe("check-failed");
    expect(tampered.tampered).toBe(true);
  });

  it("every recipe that offers a tamper names a path", () => {
    for (const [name, recipe] of Object.entries(RECIPES)) {
      const tamper = (recipe as { tamper?: TamperRequest }).tamper;
      if (tamper !== undefined) expect(tamper.path.length, name).toBeGreaterThan(0);
    }
  });
});
