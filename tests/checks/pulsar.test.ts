import { describe, expect, it } from "vitest";
import { loadRecipe } from "../../src/adapters/recipes.ts";
import { verify } from "../../src/checks/index.ts";
import { ExactError } from "../../src/exact/errors.ts";
import { check, fixturePayload } from "../helpers.ts";
import { manifestFor, pulsarRecords } from "../synthetic.ts";

const mixture = (extra: Record<string, unknown> = {}) => ({ ...fixturePayload("pulsar-mixture.json"), ...extra }) as never;

describe("pulsar-mixture: timing-model re-weighting", () => {
  it("reproduces the published g, h and d_crit", () => {
    const r = check("pulsar-mixture", mixture());
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ g: "33013038340", h: "-122847574203", g_minus_h: "155860612543", d_crit: "33013038340/155860612543" });
  });

  it("the witness attains the bound g - (g - h) d", () => {
    expect(check("pulsar-mixture", mixture()).values.witness_attains).toBe("true");
  });

  it("is excluded just below d_crit and unresolved at and above it", () => {
    // d_crit = 0.21181129601...; ±1e-6 around it.
    expect(check("pulsar-mixture", mixture(), { assumptions: { d: "0.211810296012" } }).verdict).toBe("excluded");
    expect(check("pulsar-mixture", mixture(), { assumptions: { d: "33013038340/155860612543" } }).verdict).toBe("unresolved");
    expect(check("pulsar-mixture", mixture(), { assumptions: { d: "0.211812296012" } }).verdict).toBe("unresolved");
  });

  it("the bound at d_crit is exactly zero", () => {
    expect(check("pulsar-mixture", mixture(), { assumptions: { d: "33013038340/155860612543" } }).values.bound_at_d).toBe("0");
  });

  it("a claimed gap one unit above g fails the check", () => {
    expect(check("pulsar-mixture", mixture({ claimed_gap: "33013038341" })).verdict).toBe("check-failed");
  });

  it("rejects d outside [0, 1]", () => {
    expect(check("pulsar-mixture", mixture(), { assumptions: { d: "11/10" } }).verdict).toBe("check-failed");
  });
});

describe("pulsar-cut: full-grid Hall bound from synthetic records", () => {
  const files = pulsarRecords();
  const manifest = manifestFor(files);

  it("recomputes every stored tail and the cut capacity", () => {
    const r = check("pulsar-cut", fixturePayload("pulsar-cut-grid.json") as never);
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ tails_checked: "2", cross_checks: "1", capacity_lower: "50", capacity_upper: "50", unmatched_lower: "10", nodes: "4" });
  });

  it("the full-grid recipe requires the pinned 500-node grid", () => {
    const r = verify(loadRecipe("pulsar-cut", files, manifest));
    expect(r.verdict).toBe("check-failed");
    expect(r.failures[0]!.code).toBe("wrong-length");
  });

  it("the arithmetic recipe gives the unmatched lower bound", () => {
    const r = verify(loadRecipe("pulsar-cut-arithmetic", files, manifest));
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ supply_lower: "60", unmatched_lower: "10", claimed_lower: "10" });
    expect(r.provenance.origin).toBe("pre-event data");
  });

  it("an event-only manifest labels the origin as computed at the event", () => {
    expect(verify(loadRecipe("pulsar-cut-arithmetic", files, manifestFor(files, "event"))).provenance.origin).toBe("computed at the event");
  });

  it("the re-weighting recipe reads the timing models", () => {
    const r = verify(loadRecipe("pulsar-mixture", files, manifest));
    expect(r.values).toMatchObject({ g: "15", h: "5" });
    // The recipe carries the published claimed gap at 10^12 scale; these synthetic records cannot meet it.
    expect(r.verdict).toBe("check-failed");
  });

  it("rejects a joint record that points to another grid", () => {
    const bad = pulsarRecords({ gridSha256: "0".repeat(64) });
    expect(() => loadRecipe("pulsar-cut", bad, manifestFor(bad))).toThrow(ExactError);
  });

  it("a stored supply one unit lower fails the check", () => {
    const short = pulsarRecords({ supplyLower: 59 });
    const r = verify(loadRecipe("pulsar-cut-arithmetic", short, manifestFor(short)));
    expect(r.verdict).toBe("check-failed");
    expect(r.values.unmatched_lower).toBe("9");
  });

  it("a wrong stored tail fails the check", () => {
    const p = fixturePayload("pulsar-cut-grid.json") as { models: { tails: { linear_density: string[] }[] }[] };
    p.models[0]!.tails[1]!.linear_density = ["59", "60"];
    expect(check("pulsar-cut", p as never).verdict).toBe("check-failed");
  });
});
