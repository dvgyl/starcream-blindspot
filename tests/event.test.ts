/**
 * The event tier: the four files in public/evidence/event/ and the recipes that read them.
 * Every expected number here comes from an independent computation (Python curation and audit).
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_RECIPES, RECIPES } from "../src/adapters/recipes.ts";
import type { RecipeName } from "../src/adapters/recipes.ts";
import { EVENT_PINS } from "../src/evidence/event-pins.ts";
import { EVENT_MANIFEST, findByName, SITE_MANIFEST } from "../src/evidence/manifest.ts";
import { runRequest } from "../src/worker/protocol.ts";
import { ROOT } from "./helpers.ts";

const PUBLIC = join(ROOT, "public");
const bytesOf = (name: string): Uint8Array => new Uint8Array(readFileSync(join(PUBLIC, findByName(SITE_MANIFEST, name)!.path)));

function run(recipe: RecipeName, tamper?: { path: readonly (string | number)[]; delta: string }) {
  const files: Record<string, Uint8Array> = {};
  for (const name of RECIPES[recipe].files) files[name] = bytesOf(name);
  return runRequest({ source: { type: "recipe", recipe, files }, settings: {}, ...(tamper === undefined ? {} : { tamper }) }).result;
}

const builtInTamper = (recipe: RecipeName) => (RECIPES[recipe] as { tamper?: { path: readonly (string | number)[]; delta: string } }).tamper!;

describe("event files", () => {
  it("every pin matches the bytes on disk", () => {
    for (const pin of EVENT_PINS) {
      const bytes = readFileSync(join(PUBLIC, pin.path));
      expect(bytes.length, pin.name).toBe(pin.bytes);
      expect(createHash("sha256").update(bytes).digest("hex"), pin.name).toBe(pin.sha256);
    }
  });

  it("every event entry has origin event, a licence and nested provenance", () => {
    expect(EVENT_MANIFEST).toHaveLength(4);
    for (const entry of EVENT_MANIFEST) {
      expect(entry.origin).toBe("event");
      expect(entry.licence.length).toBeGreaterThan(0);
      expect(entry.nested?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("the event folder holds only the four pinned JSON files, with no private path", () => {
    expect(readdirSync(join(PUBLIC, "evidence", "event")).sort()).toEqual(EVENT_PINS.map((p) => p.path.split("/").at(-1)).sort());
    for (const pin of EVENT_PINS) expect(readFileSync(join(PUBLIC, pin.path), "utf8")).not.toMatch(/\/Users\/|\/home\/|\/private\/|[A-Z]:\\/);
  });

  it("a changed byte is rejected before any check runs", () => {
    const files = { "event-non-astro-example": bytesOf("event-non-astro-example").slice() };
    files["event-non-astro-example"][10]! ^= 1;
    const r = runRequest({ source: { type: "recipe", recipe: "event-galton-heights", files }, settings: {} }).result;
    expect(r.verdict).toBe("check-failed");
    expect(r.kind).toBe("unknown");
  });

  it("every event recipe reports origin 'computed at the event'", () => {
    for (const recipe of Object.keys(EVENT_RECIPES) as RecipeName[]) {
      if (recipe.startsWith("event-cosmo-") && recipe !== "event-cosmo-bao") continue; // one catalogue is enough here
      expect(run(recipe).provenance.origin, recipe).toBe("computed at the event");
    }
  });
});

describe("chamber 1: PSR J0740+6620 two-step forensics", () => {
  it("official released marginal: 4.1623859519% stays unmatched", () => {
    const r = run("event-pulsar-official");
    expect(r.verdict).toBe("excluded");
    expect(BigInt(r.values.deficit!)).toBeGreaterThan(0n);
    expect(r.headline).toContain("4.1623859519");
  });

  it("step 1 (keep the dropped bin): 0.7207405137% stays unmatched", () => {
    const r = run("event-pulsar-keep-dropped-bin");
    expect(r.verdict).toBe("excluded");
    expect(r.headline).toContain("0.7207405137");
  });

  it("step 2 (mass transfer): the two tables fit exactly", () => {
    const r = run("event-pulsar-mass-transfer");
    expect(r.verdict).toBe("fits");
    expect(r.values.deficit).toBe("0");
  });

  it("common-mixture cut: 3.6250014050%, attained by DMX3.0 alone", () => {
    const r = run("event-pulsar-common-cut");
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ source: "229..457", destination: "228..458", minimizers: "DMX3.0", attained: "true", minimum_floor_1e12: "36250014050" });
    expect(r.headline).toContain("3.6250014050");
  });

  it("stored Hall-cut arithmetic passes, and cut_supply[0] - 1 fails by 1 unit", () => {
    expect(run("event-pulsar-cut-arithmetic").verdict).toBe("excluded");
    const t = run("event-pulsar-cut-arithmetic", builtInTamper("event-pulsar-cut-arithmetic"));
    expect(t.verdict).toBe("check-failed");
    expect(t.tampered).toBe(true);
    expect(t.headline).toBe("Check failed · Short by 1 unit");
  });
});

describe("chamber 2: canonical quintessence nuisance stage", () => {
  const expected = {
    BAO: { gap: "5781887", width: "104031" },
    Pantheon: { gap: "-446990", width: "123377" },
    Dovekie: { gap: "992544" },
    Union: { gap: "1434565" },
  } as const;

  for (const [catalog, want] of Object.entries(expected)) {
    it(`${catalog}: both nuisance bounds hold and the claimed gap is met`, () => {
      const r = run(`event-cosmo-${catalog.toLowerCase()}` as RecipeName);
      expect(r.verdict).toBe("bound-confirmed");
      expect(r.values.gap_lower_1e6).toBe(want.gap);
      if ("width" in want) expect(r.values.width_1e6).toBe(want.width);
      expect(Number(r.values["leaves@switch"])).toBeGreaterThan(0);
      expect(Number(r.values["leaves@LCDM"])).toBeGreaterThan(0);
    });
  }

  it("BAO leaf counts match the independent replay", () => {
    expect(run("event-cosmo-bao").values).toMatchObject({ "leaves@switch": "1116", "deepest@switch": "11", "leaves@LCDM": "1118", "deepest@LCDM": "11" });
  });

  it("raising the CPL upper bound by 1 millionth fails by 1 unit", () => {
    const r = run("event-cosmo-pantheon", builtInTamper("event-cosmo-pantheon"));
    expect(r.verdict).toBe("check-failed");
    expect(r.headline).toBe("Check failed · Short by 1 unit");
  });

  it("a lower bound 0.003 above the proven value fails the branch-and-bound", () => {
    const r = run("event-cosmo-bao", { path: ["cases", 0, "lower_1e6"], delta: "3000" });
    expect(r.verdict).toBe("check-failed");
    expect(r.values["leaves@switch"]).toBe("failed");
  });
});

describe("chamber 3: dense-matter bracket (stored bounds)", () => {
  it("both brackets and both counts re-derive", () => {
    const r = run("event-qcd-brackets");
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toMatchObject({ core_rows: "26375", mass_rows: "74" });
    expect(r.display["reduction_percent@fixed"]).toBe("66.6193");
    expect(r.display["reduction_percent@variable"]).toBe("86.9475");
    expect(r.headline).toContain("[1.584125910098, 1.588]");
  });

  it("one extra interval row fails by 1 unit", () => {
    const r = run("event-qcd-brackets", builtInTamper("event-qcd-brackets"));
    expect(r.verdict).toBe("check-failed");
    expect(r.headline).toBe("Check failed · Core interval count off by 1 unit");
  });
});

describe("chamber 4: Galton 1886 heights", () => {
  it("child heights against mid-parent heights: 57/464 stays unmatched", () => {
    const r = run("event-galton-heights");
    expect(r.verdict).toBe("excluded");
    expect(r.values.unmatched_fraction).toBe("57/464");
  });
});
