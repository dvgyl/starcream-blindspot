import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { FrameInput, Instrument } from "../../src/app/instrument.ts";
import { tasks } from "../../src/app/journey.ts";
import { observations, OBSERVATIONS } from "../../src/app/observations.ts";
import { readout, seriesNames } from "../../src/app/readout.ts";
import { createAppStore } from "../../src/app/state.ts";
import type { AppState, AppStore } from "../../src/app/state.ts";
import type { PulsarView } from "../../src/app/views.ts";
import { EVENT_MANIFEST } from "../../src/evidence/manifest.ts";
import { CONSENSUS_LABELS } from "../../src/ui/presentation.ts";
import { GALTON_EXPECTED, PULSAR_TAIL } from "../../src/ui/proof.ts";
import { VerifyClient } from "../../src/worker/client.ts";
import { fakeFactory } from "../fake-worker.ts";
import { ROOT } from "../helpers.ts";

const bytes = (path: string) => new Uint8Array(readFileSync(join(ROOT, "public", path)));
const files = Object.fromEntries(EVENT_MANIFEST.map(e => [e.name, bytes(e.path)]));
const data = observations(bytes(OBSERVATIONS.path));
const instrument: Instrument = {
  space: true, daylight: false, reduced: false, probe: 0, inspecting: false, common: false,
  slope: 0, bracket: "variable", star: "heavy",
};

let stores: AppStore[] = [];
afterEach(() => { for (const s of stores) s.dispose(); stores = []; });

/** Build the frame that the page draws after every check has finished. */
async function frame(initial: Partial<AppState>, tweak: Partial<Instrument> = {}, csv?: string): Promise<FrameInput> {
  const workers = fakeFactory();
  const store = createAppStore({ clientFactory: () => new VerifyClient(workers.make), initial });
  stores.push(store);
  store.loadFiles(files);
  if (csv) store.loadUserTables("three-rows.csv", new TextEncoder().encode(csv), "csv");
  for (const w of workers.made) await w.replyAll();
  return { app: store.getState(), view: store.view(), instrument: { ...instrument, ...tweak }, observations: data };
}

describe("result readout", () => {
  it("names the released pulsar tables and the minimum unmatched weight", async () => {
    const f = await frame({ chamber: "pulsar" });
    expect(readout(f)).toEqual({
      context: "PSR J0740+6620 · Zenodo 4773599 (1,637 unique downloads)", value: "4.16%", description: "Share that cannot match",
      note: "Above 2.08 M☉: 1D 49.73–50.66% vs 2D 54.57–55.71% (gap ≥ 3.91 pp)", legend: ["1D mass table", "From 2D table"], expected: false,
    });
    expect(seriesNames(f)).toEqual(["1D mass table", "From 2D table"]);
  });

  it("calls the gold series the reconstructed table after each repair step", async () => {
    const restored = await frame({ chamber: "pulsar", pulsarStage: "keep-dropped-bin" });
    expect(readout(restored)).toMatchObject({ value: "0.72%", legend: ["1D mass table", "Reconstructed table"] });
    const preserved = await frame({ chamber: "pulsar", pulsarStage: "mass-transfer" });
    expect(readout(preserved)).toMatchObject({ value: "0%", description: "All weight matched", legend: ["1D mass table", "Reconstructed table"] });
  });

  it("hides the two-series legend for the common minimum of the three timing models", async () => {
    const f = await frame({ chamber: "pulsar" }, { common: true });
    expect(readout(f)).toMatchObject({ description: "Common minimum", legend: undefined });
  });

  it("presents the Galton difference as expected but keeps the exact excluded verdict", async () => {
    const f = await frame({ chamber: "tables", tablesExample: "galton" });
    expect(readout(f)).toEqual({
      context: "Galton · 1886", value: "12.28%", description: "Unmatched height counts",
      note: "Children and parent averages have different distributions.", legend: ["Child height", "Mid-parent height"], expected: true,
    });
    const v = f.app.verdicts.primary;
    if (v?.status !== "done") throw new Error("the Galton check did not finish");
    expect(v.result.verdict).toBe("excluded");
    expect(v.result.values.unmatched_fraction).toBe("57/464");
    expect(GALTON_EXPECTED).toBe("This difference is expected. Averages of two parents vary less than individual heights.");
  });

  it("keeps neutral mathematical wording for a local file and never rounds tiny mismatches to 0.00%", async () => {
    const f = await frame({}, {}, "x,Blue,Gold\n1,3,0\n2,0,1\n3,1,3\n");
    expect(f.app.userTables.status).toBe("loaded");
    expect(readout(f)).toEqual({
      context: "three-rows.csv", value: "50.00%", description: "Share that cannot match",
      note: "", legend: ["Blue", "Gold"], expected: false,
    });
    const tiny = await frame({}, {}, "x,Blue,Gold\n1,99999,100000\n2,0,0\n3,1,0\n");
    expect(readout(tiny)).toMatchObject({ value: "<0.01%", description: "Share that cannot match" });
  });

  it("labels the dark energy number as a difference in model fit", async () => {
    const uncapped = await frame({ chamber: "cosmology", cosmoCatalog: "Pantheon" });
    expect(readout(uncapped)).toMatchObject({
      value: "−0.32", description: "Difference in model fit",
      note: "Negative values favour the field · Distance model · Separate AI audit",
    });
    const capped = await frame({ chamber: "cosmology", cosmoCatalog: "Pantheon" }, { slope: 2 });
    expect(readout(capped)).toMatchObject({ value: "+2.01", description: "Difference in model fit · reference mark" });
  });
});

describe("pulsar consequence above 2.08 solar masses", () => {
  it("quotes the outward-rounded tail intervals and lower bound on the gap", async () => {
    const view = (await frame({ chamber: "pulsar" })).view as PulsarView;
    const tail = view.stages.find(s => s.id === "official")!.tailAt208Percent;
    expect(PULSAR_TAIL).toContain("49.73–50.66%");
    expect(PULSAR_TAIL).toContain(tail.slice(0, 5) + "–55.71%");
    const record = JSON.parse(new TextDecoder().decode(files["event-pulsar-forensics"]!)) as { provenance: { pre_event_values_recomputed_at_event: string[] } };
    const gap = Number(/gap ([\d.]+) percentage points/.exec(record.provenance.pre_event_values_recomputed_at_event.join(" "))![1]);
    const lowerGap = (Math.floor(gap * 100) / 100).toFixed(2);
    expect(PULSAR_TAIL).toContain("at least " + lowerGap + " percentage points");
    expect(PULSAR_TAIL).toContain("no evidence against the published mass");
  });
});

describe("labels", () => {
  it("states engine agreement so that it reads correctly beside any verdict", () => {
    expect(CONSENSUS_LABELS).toEqual({ matched: "✓ Engines agree", "ts-only": "TS only", mismatch: "⚠ Mismatch" });
  });

  it("opens the journey with plain actions and keeps the bin 233 hint", () => {
    expect(tasks.slice(0, 4).map(t => t[0])).toEqual([
      "Find where the tables disagree", "Restore the missing bins", "Keep all the weight", "Change one proof digit",
    ]);
    expect(tasks[0]![2]).toContain("bin 233");
  });
});
