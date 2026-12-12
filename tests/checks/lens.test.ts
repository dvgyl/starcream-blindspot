import { describe, expect, it } from "vitest";
import { padIndex } from "../../src/checks/lens-mixture.ts";
import { runRequest } from "../../src/worker/protocol.ts";
import { check, fixturePayload, fixtureText } from "../helpers.ts";

type Model = { N: string; x_nonzero: string[][]; prediction_lo: string[]; prediction_hi: string[]; systematic_h: string[] };
type Fit = Record<string, unknown> & { cap: string; x_denominator: string; sysmult: string; model: Model };

const fit = (): Fit => fixturePayload("lens-fit.json") as Fit;
const runFit = (p: Fit) => check("lens-fit", p as never);

describe("lens-fit: row rule max{10(U-a)+h, 10(b-L)-h} <= 10R", () => {
  it("the synthetic model fits with zero slack on its tightest row", () => {
    const r = runFit(fit());
    expect(r.verdict).toBe("fits");
    expect(r.values).toMatchObject({ rows: "4", min_slack: "0", max_stat: "1", max_stat_row: "1" });
  });

  it("one unit past the boundary fails the check", () => {
    const p = fit();
    // Row 1: 10(b - L) - h = 10(201 - 200) + 10 = 20 = 10R. Lower L by one unit.
    p.model.prediction_lo[1] = "199";
    expect(runFit(p).verdict).toBe("check-failed");
  });

  it("the contrast row uses the shift h_i - h_j", () => {
    // Row 3 compares pixels 0 and 1 with h_0 - h_1. With h_1 = -10, the row limit 50 allows h_0 = 40, not 41.
    // Pixel row 0 still has slack at h_0 = 41, so only the contrast row can fail.
    const at = fit();
    at.model.systematic_h = ["40", "-10", "0"];
    expect(runFit(at).verdict).toBe("fits");
    const over = fit();
    over.model.systematic_h = ["41", "-10", "0"];
    expect(runFit(over).verdict).toBe("check-failed");
  });

  it("a negative non-sky coefficient fails the check", () => {
    const p = fit();
    p.model.x_nonzero[1] = ["4", "-1"];
    expect(runFit(p).verdict).toBe("check-failed");
  });

  it("the non-sky sum may equal the cap but not exceed it", () => {
    // Non-sky sum = (5e10 + 1e10) / 1e10 = 6.
    const at = fit();
    at.cap = "6";
    expect(runFit(at).verdict).toBe("fits");
    const over = fit();
    over.cap = "5";
    expect(runFit(over).verdict).toBe("check-failed");
  });

  it("rejects a systematic vector with one entry per row instead of per pixel", () => {
    const p = fit();
    p.model.systematic_h = ["10", "-10", "0", "0"];
    const r = runFit(p);
    expect(r.verdict).toBe("check-failed");
    expect(r.failures[0]!.code).toBe("wrong-length");
  });

  it.each([
    ["a fractional index", (p: Fit) => (p.model.x_nonzero[0] = ["0.5", "50000000000"])],
    ["a zero denominator", (p: Fit) => (p.x_denominator = "0")],
    ["a zero sysmult denominator", (p: Fit) => (p.sysmult = "1/0")],
    ["a non-canonical integer", (p: Fit) => (p.cap = "032")],
    ["a negative radius", (p: Fit) => ((p.radii as string[])[0] = "-1")],
  ])("rejects %s", (_name, edit) => {
    const p = fit();
    edit(p);
    const r = runFit(p);
    expect(r.verdict).toBe("check-failed");
    expect(r.values).toEqual({});
  });

  it("rejects a document with a duplicate key", () => {
    const text = fixtureText("lens-fit.json").replace('"cap":"32"', '"cap":"32","cap":"31"');
    const { result } = runRequest({ source: { type: "document", bytes: new TextEncoder().encode(text) }, settings: {} });
    expect(result.verdict).toBe("check-failed");
    expect(result.failures[0]!.code).toBe("duplicate-key");
  });

  it("rejects a JSON float where an integer must be", () => {
    const text = fixtureText("lens-fit.json").replace('"cap":"32"', '"cap":32.0');
    const { result } = runRequest({ source: { type: "document", bytes: new TextEncoder().encode(text) }, settings: {} });
    expect(result.verdict).toBe("check-failed");
  });
});

describe("lens-mixture", () => {
  it("pads an inner index into the outer grid", () => {
    expect(padIndex(0, 1)).toBe(4); // (0+1)*3 + (0+1)
    expect(padIndex(14, 1)).toBe(22); // sky index N^2+13 -> (N+2)^2+13
    expect(padIndex(5, 4)).toBe(14); // row 1, column 1 of 4x4 -> row 2, column 2 of 6x6
  });

  it.each(["1/2", "0", "1/3", "1"])("t = %s fits", (t) => {
    const r = check("lens-mixture", fixturePayload("lens-mixture.json") as never, { assumptions: { t } });
    expect(r.verdict).toBe("fits");
    expect(r.values.t).toBe(t === "1/2" ? "1/2" : t);
  });

  it("rejects t outside [0, 1]", () => {
    expect(check("lens-mixture", fixturePayload("lens-mixture.json") as never, { assumptions: { t: "3/2" } }).verdict).toBe("check-failed");
  });
});

describe("lens-exclusion", () => {
  it("D - cap * max(0, c) > 0 excludes", () => {
    const r = check("lens-exclusion", fixturePayload("lens-exclusion.json") as never);
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ D: "699", max_projection: "3", M: "96", gap: "603" });
  });

  it("a gap of exactly zero is unresolved", () => {
    expect(check("lens-exclusion", fixturePayload("lens-exclusion-equal.json") as never).verdict).toBe("unresolved");
  });

  it("a stored net one unit off fails the check", () => {
    const p = fixturePayload("lens-exclusion.json");
    p.net = "604";
    expect(check("lens-exclusion", p as never).verdict).toBe("check-failed");
  });

  it("pixel weights must sum to zero", () => {
    const p = fixturePayload("lens-exclusion.json");
    p.weights = [["0", "5"], ["1", "-4"], ["588", "7"]];
    const r = check("lens-exclusion", p as never);
    expect(r.verdict).toBe("check-failed");
    expect(r.values.pixel_weight_sum).toBe("1");
  });

  it("a stored maximum that disagrees with the projection vector fails the check", () => {
    const p = fixturePayload("lens-exclusion.json");
    p.max_projection = "2";
    expect(check("lens-exclusion", p as never).verdict).toBe("check-failed");
  });

  it("localization: the divisor is max_inside - max(0, max_other)", () => {
    const r = check("lens-exclusion", fixturePayload("lens-localization.json") as never);
    expect(r.verdict).toBe("excluded");
    expect(r.values).toMatchObject({ divisor: "47", gap: "603", required_target_sum: "603/47" });
    const p = fixturePayload("lens-localization.json") as { targets: { divisor: string } };
    p.targets.divisor = "46";
    expect(check("lens-exclusion", p as never).verdict).toBe("check-failed");
  });
});
