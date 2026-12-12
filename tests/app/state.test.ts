import { describe, expect, it } from "vitest";
import { createAppStore, INITIAL_STATE, slotRecipes, slotRequests, tamperSlot } from "../../src/app/state.ts";
import type { AppState } from "../../src/app/state.ts";
import { VerifyClient } from "../../src/worker/client.ts";
import { fakeFactory } from "../fake-worker.ts";
import { fixtureText } from "../helpers.ts";
import { manifestFor, pulsarRecords } from "../synthetic.ts";

const files = pulsarRecords();
const manifest = manifestFor(files);

function setup(initial: Partial<AppState> = {}) {
  const workers = fakeFactory(manifest);
  const store = createAppStore({ clientFactory: () => new VerifyClient(workers.make), manifest, initial });
  const settle = async () => {
    for (const w of workers.made) await w.replyAll();
  };
  return { store, workers, settle };
}

const state = (s: Partial<AppState>): AppState => ({ ...INITIAL_STATE, ...s });

describe("slot selection (pure)", () => {
  it("maps each case to its recipes", () => {
    expect(slotRecipes(state({ caseId: "pulsar" }))).toEqual({ primary: "pulsar-cut", detail: "pulsar-mixture", fixture: "pulsar-cut-arithmetic" });
    expect(slotRecipes(state({ caseId: "lens", lensGrid: 26 }))).toEqual({ primary: "lens-exclusion-26" });
    expect(slotRecipes(state({ caseId: "lens", lensGrid: 28, coverCells: true })).primary).toBe("lens-localization-28");
    expect(slotRecipes(state({ caseId: "cosmology", survey: "mean" })).primary).toBe("survey-mean");
  });

  it("case 1 tampers the isolated arithmetic fixture; the others tamper the primary check", () => {
    expect(tamperSlot(state({ caseId: "pulsar" }))).toBe("fixture");
    expect(tamperSlot(state({ caseId: "lens" }))).toBe("primary");
  });

  it("a slot without its files has no request", () => {
    expect(slotRequests(state({ caseId: "pulsar" })).fixture).toBeUndefined();
    expect(slotRequests(state({ caseId: "pulsar", files })).fixture?.source.type).toBe("recipe");
  });
});

describe("app store", () => {
  it("runs every pulsar slot after the files load", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    expect(store.verdictLabel("fixture")).toBe("Checking…");
    await settle();
    expect(store.verdictLabel("fixture")).toBe("✕ Excluded / Disagrees");
    expect(store.metadata("fixture")).toMatch(/^Checked in your browser · .+ · pre-event data · .+ · .+$/);
    expect(store.exportProof("fixture")).toContain('"schema":"StarcreamEvidence/v1"');
  });

  it("the tamper switch clears every verdict at once and fails the fixture", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    await settle();
    store.setTampered(true);
    expect(store.verdictLabel("fixture")).toBe("Checking…");
    await settle();
    const v = store.getState().verdicts.fixture;
    expect(v?.status === "done" && v.result.headline).toBe("Check failed · Short by 1 unit");
    store.setTampered(false);
    await settle();
    expect(store.verdictLabel("fixture")).toBe("✕ Excluded / Disagrees");
  });

  it("a late reply from before an edit never shows", async () => {
    const { store, workers, settle } = setup();
    store.loadFiles(files);
    store.setTampered(true); // the first requests are now stale
    await settle();
    const v = store.getState().verdicts.fixture;
    expect(v?.status === "done" && v.result.tampered).toBe(true);
    expect(workers.made.length).toBeGreaterThan(0);
  });

  it("changing case resets the tamper switch and cover cells", () => {
    const { store } = setup({ caseId: "lens", lensGrid: 28 });
    store.setCoverCells(true);
    store.setTampered(true);
    expect(store.getState().coverCells).toBe(true);
    store.selectCase("cosmology");
    expect(store.getState()).toMatchObject({ caseId: "cosmology", tampered: false, coverCells: false });
  });

  it("cover cells is possible only at N = 28", () => {
    const { store } = setup({ caseId: "lens", lensGrid: 26 });
    store.setCoverCells(true);
    expect(store.getState().coverCells).toBe(false);
    store.setLensGrid(28);
    store.setCoverCells(true);
    store.setLensGrid(30);
    expect(store.getState().coverCells).toBe(false);
  });

  it("checks a user CSV table locally", async () => {
    const { store, settle } = setup();
    store.loadUserTables("mine.csv", new TextEncoder().encode("# unit: kg\nx,before,after\n0,2,0\n1,1,0\n2,0,1\n3,0,2\n"), "csv");
    expect(store.getState().userTables.status).toBe("loaded");
    await settle();
    const v = store.getState().verdicts.primary;
    expect(v?.status === "done" && v.result.values.unmatched_fraction).toBe("2/3");
    expect(v?.status === "done" && v.result.provenance.scope).toBe("weights as given");
  });

  it.each([
    ["an unsorted grid", "x,a,b\n1,1,1\n0,1,1\n"],
    ["a missing column", "x,a\n1,1\n"],
    ["a negative weight", "x,a,b\n0,1,1\n1,-1,1\n"],
  ])("reports %s without running a check", (_name, csv) => {
    const { store } = setup();
    store.loadUserTables("bad.csv", new TextEncoder().encode(csv), "csv");
    expect(store.getState().userTables.status).toBe("error");
    expect(store.getState().verdicts.primary).toBeUndefined();
  });

  it("re-verifies an imported proof and compares its claim", async () => {
    const { store, settle } = setup();
    store.importProof("proof.json", new TextEncoder().encode(fixtureText("lens-fit.json")));
    await settle();
    const imported = store.getState().imported;
    expect(imported?.name).toBe("proof.json");
    expect(store.verdictLabel()).toBe("✓ Fits / Compatible");
    expect(imported?.comparison).toEqual({ claimedVerdict: undefined, verdictMatches: false, differingValues: [] });
  });
});
