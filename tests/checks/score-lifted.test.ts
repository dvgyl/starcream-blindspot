import { describe, expect, it } from "vitest";
import { check, fixturePayload } from "../helpers.ts";

describe("score-difference", () => {
  it("confirms delta = [fixed_lo - free_hi, fixed_hi - free_lo]", () => {
    const r = check("score-difference", fixturePayload("score-difference.json") as never);
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toEqual({ delta_lower: "595", delta_upper: "610", denominator: "10000000000" });
  });

  it("a stored delta one unit off fails the check", () => {
    const p = fixturePayload("score-difference.json");
    p.delta = ["596", "610"];
    expect(check("score-difference", p as never).verdict).toBe("check-failed");
  });

  it("the fixed profile must not be free", () => {
    const p = fixturePayload("score-difference.json");
    p.fixed_is_free = true;
    expect(check("score-difference", p as never).verdict).toBe("check-failed");
  });

  it("rejects an unknown mode", () => {
    const p = fixturePayload("score-difference.json");
    p.mode = "survey-other";
    expect(check("score-difference", p as never).verdict).toBe("check-failed");
  });
});

const lifted = (name: string, edit: (p: Record<string, unknown>) => void = () => {}) => {
  const p = fixturePayload(name);
  edit(p);
  return check("lifted-linear", p as never);
};

describe("lifted-linear certificates", () => {
  it("feasible: the witness satisfies every row", () => {
    const r = lifted("lifted-feasible.json");
    expect(r.verdict).toBe("fits");
    expect(r.values.min_slack).toBe("0");
  });

  it("feasible: a witness that breaks an equality row fails", () => {
    expect(lifted("lifted-feasible.json", (p) => (p.witness = ["1", "0"])).verdict).toBe("check-failed");
  });

  it("infeasible: y^T A = 0 and y^T b < 0 (Farkas)", () => {
    const r = lifted("lifted-infeasible.json");
    expect(r.verdict).toBe("excluded");
    expect(r.values.combined_rhs).toBe("-1");
  });

  it("infeasible: a negative multiplier on an inequality row is rejected", () => {
    expect(lifted("lifted-infeasible.json", (p) => (p.multipliers = ["-1", "1"])).verdict).toBe("check-failed");
  });

  it("infeasible: multipliers that do not cancel the variables fail", () => {
    expect(lifted("lifted-infeasible.json", (p) => (p.multipliers = ["2", "1"])).verdict).toBe("check-failed");
  });

  it("lower: the claimed bound may equal the proven bound", () => {
    const r = lifted("lifted-lower.json");
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toMatchObject({ proven_lower: "3", claimed_lower: "3" });
  });

  it("lower: a claim one unit above the proven bound fails", () => {
    expect(lifted("lifted-lower-plus-one.json").verdict).toBe("check-failed");
  });

  it("distance: m^2 / (w^T C w) with equality at the boundary", () => {
    // w = [1, 0], beta = 1, margin = 3 - 1 = 2, w^T C w = 4, bound = 1.
    const r = lifted("lifted-distance.json");
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toMatchObject({ margin: "2", w_c_w: "4", proven_lower: "1" });
    expect(lifted("lifted-distance.json", (p) => (p.claimed_lower = "1000001/1000000")).verdict).toBe("check-failed");
  });

  it("distance: a 2x2 covariance", () => {
    const r = lifted("lifted-distance-2d.json");
    expect(r.verdict).toBe("bound-confirmed");
    expect(r.values).toMatchObject({ margin: "2", w_c_w: "6", proven_lower: "2/3" });
  });

  it("distance: a singular covariance fails the LDL^T check", () => {
    const r = lifted("lifted-distance-singular.json");
    expect(r.verdict).toBe("check-failed");
    expect(r.values.w_c_w).toBeUndefined();
  });

  it("distance: an asymmetric covariance fails", () => {
    expect(lifted("lifted-distance-asymmetric.json").verdict).toBe("check-failed");
  });

  it("distance: a multiplier combination that touches an unobserved variable fails", () => {
    expect(lifted("lifted-distance.json", (p) => (p.multipliers = ["1", "2"])).verdict).toBe("check-failed");
  });

  it("rejects a field that belongs to another certificate kind", () => {
    expect(lifted("lifted-lower.json", (p) => (p.witness = ["0", "0"])).verdict).toBe("check-failed");
  });
});
