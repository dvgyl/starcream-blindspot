import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { millionths, observations, OBSERVATIONS } from "../src/app/observations.ts";
import { COSMO_CATALOGS } from "../src/app/state.ts";

const data = readFileSync("public/" + OBSERVATIONS.path);
const supplement = observations(data);

describe("Pinned offline records", () => {
  it("rejects a one-byte change before decoding", () => {
    const bytes = new Uint8Array(data);
    bytes[0] = 0;
    expect(() => observations(bytes)).toThrow(/SHA-256/);
    expect(() => observations(bytes.slice(1))).toThrow(/bytes/);
  });
  it("preserves the sign and all six certified decimal places", () => {
    const p = supplement.catalogs.Pantheon;
    expect(p.cpl[0]).toBe(1412471918);
    expect(p.witness).toBe(1412312120);
    expect(p.ceiling).toBe(p.witness - p.cpl[0]);
    expect(millionths(p.ceiling)).toBe("−0.159798");
    expect(millionths(p.difference)).toBe("−0.323917");
    expect(p[2].gap).toEqual([1864994, 2154552]);
    expect(p[1].gap).toEqual([2646034, 2961762]);
  });
  for (const name of COSMO_CATALOGS) {
    for (const cap of [1, 2] as const) {
      it(`uses the ${name} field for cap ${cap} and subtracts the CPL interval outwards`, () => {
        const row = supplement.catalogs[name];
        const { curve, bounds, gap } = row[cap];
        expect(gap).toEqual([bounds[0] - row.cpl[1], bounds[1] - row.cpl[0]]);
        expect(curve.z.length).toBe(141);
        expect(curve.w.every(w => w >= -1 && w <= 1)).toBe(true);
        expect(curve.V_over_rho100.every(v => v > 0)).toBe(true);
        expect(curve.phi_over_Mpl.every((p, i, a) => !i || p <= a[i-1]!)).toBe(true);
        expect(curve.z.every((z, i, a) => !i || z > a[i-1]!)).toBe(true);
        expect(supplement.sha256[name + cap + ".json"]).toMatch(/^[0-9a-f]{64}$/);
      });
    }
  }
  it("keeps structural and full passes separate", () => {
    const { m2, records } = supplement.sweep;
    expect(records.filter(r => r.status === "PASS")).toHaveLength(9);
    expect(records.filter(r => r.status === "PASS (structure only)")).toHaveLength(1);
    expect(m2.filter(r => r.archive.includes(".noGLS.") && r.enclosure[0] > 0)).toHaveLength(4);
    expect(m2.find(r => r.archive.endsWith("6620.ModelAveraged.npz"))?.enclosure).toEqual([45197351075,45197351076]);
  });
});
