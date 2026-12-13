import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HONESTY } from "../../src/app/honesty.ts";
import { CHAMBERS, createAppStore, INITIAL_STATE, slotRecipes, slotRequests, tamperAvailable, tamperSlot, tamperTarget } from "../../src/app/state.ts";
import type { AppState, ChamberId } from "../../src/app/state.ts";
import type { CosmoView, PulsarView, QcdView, TablesView } from "../../src/app/views.ts";
import { EVENT_MANIFEST } from "../../src/evidence/manifest.ts";
import { VerifyClient } from "../../src/worker/client.ts";
import { fakeFactory } from "../fake-worker.ts";
import { fixtureText, ROOT } from "../helpers.ts";

/** The four event files, as main.ts loads them. */
const files: Record<string, Uint8Array> = Object.fromEntries(EVENT_MANIFEST.map((e) => [e.name, new Uint8Array(readFileSync(join(ROOT, "public", e.path)))]));

function setup(initial: Partial<AppState> = {}) {
  const workers = fakeFactory();
  const store = createAppStore({ clientFactory: () => new VerifyClient(workers.make), initial });
  const settle = async () => {
    for (const w of workers.made) await w.replyAll();
  };
  return { store, workers, settle };
}

const state = (s: Partial<AppState>): AppState => ({ ...INITIAL_STATE, ...s });
const done = (store: ReturnType<typeof setup>["store"], slot: "primary" | "detail" | "fixture" = "primary") => {
  const v = store.getState().verdicts[slot];
  if (v?.status !== "done") throw new Error(`slot ${slot} is ${v?.status ?? "empty"}`);
  return v.result;
};

describe("slot selection (pure)", () => {
  it("maps each chamber to its recipes", () => {
    expect(slotRecipes(state({ chamber: "pulsar" }))).toEqual({ primary: "event-pulsar-official", detail: "event-pulsar-common-cut", fixture: "event-pulsar-cut-arithmetic" });
    expect(slotRecipes(state({ chamber: "pulsar", pulsarStage: "mass-transfer" })).primary).toBe("event-pulsar-mass-transfer");
    expect(slotRecipes(state({ chamber: "cosmology", cosmoCatalog: "Union" }))).toEqual({ primary: "event-cosmo-union" });
    expect(slotRecipes(state({ chamber: "qcd" }))).toEqual({ primary: "event-qcd-brackets" });
    expect(slotRecipes(state({ chamber: "tables" }))).toEqual({ primary: "event-galton-heights" });
    expect(slotRecipes(state({ chamber: "tables", tablesExample: "pulsar" }))).toEqual({ primary: "event-pulsar-official" });
  });

  it("chamber 1 tampers the isolated arithmetic; chambers 2 and 3 tamper the primary check; chamber 4 has no tamper", () => {
    expect(tamperSlot(state({ chamber: "pulsar" }))).toBe("fixture");
    expect(tamperTarget(state({ chamber: "pulsar" }))).toMatchObject({ path: ["cut_supply", 0], delta: "-1" });
    expect(tamperTarget(state({ chamber: "cosmology" }))).toMatchObject({ slot: "primary", path: ["cpl_upper_1e6"], delta: "1" });
    expect(tamperTarget(state({ chamber: "qcd" }))).toMatchObject({ path: ["covers", 0, "rows"], delta: "1" });
    expect(tamperAvailable(state({ chamber: "tables" }))).toBe(false);
  });

  it("a slot without its files has no request", () => {
    expect(slotRequests(state({ chamber: "pulsar" })).fixture).toBeUndefined();
    expect(slotRequests(state({ chamber: "pulsar", files })).fixture?.source.type).toBe("recipe");
  });

  it("every chamber has a scope badge and required lines", () => {
    for (const { id } of CHAMBERS) {
      expect(HONESTY[id].scope.length).toBeGreaterThan(0);
      expect(HONESTY[id].required.length).toBeGreaterThan(0);
    }
    expect(HONESTY.cosmology.scope).toBe("Checked stored physics constants + browser BigInt nuisance bounds; full distance replay in Python admit.py");
  });
});

describe("app store", () => {
  it("chamber 1 runs all three slots live after the files load", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    expect(store.verdictLabel("primary")).toBe("Checking…");
    await settle();
    expect(done(store).headline).toContain("4.1623859519");
    expect(done(store, "detail").headline).toContain("3.6250014050");
    expect(store.verdictLabel("fixture")).toBe("✕ Excluded / Disagrees");
    expect(store.metadata()).toMatch(/^Checked in your browser · .+ · computed at the event · .+ · .+$/);
    expect(store.exportProof()).toContain('"schema":"StarcreamEvidence/v1"');
  });

  it.each(["galton","pulsar"] as const)("keeps the %s example after a threshold change", async tablesExample => {
    const {store,settle} = setup({chamber:"tables",tablesExample});
    store.loadFiles(files);
    await settle();
    const view = store.view();
    const fraction = done(store).values.unmatched_fraction;
    for (const threshold of ["2","2.1",""]) {
      store.queryThreshold(threshold);
      await settle();
      expect(store.getState()).toMatchObject({tablesExample,userTables:{status:"example",threshold}});
      expect(store.view()).toBe(view);
      expect(done(store).values.unmatched_fraction).toBe(fraction);
      expect(JSON.parse(store.exportProof()!).payload.thresholds).toEqual(threshold ? [threshold] : []);
    }
    store.dispose();
  });

  it("chamber 1 walks the two-step repair: 4.162% -> 0.721% -> 0", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    await settle();
    store.setPulsarStage("keep-dropped-bin");
    expect(store.verdictLabel()).toBe("Checking…");
    await settle();
    expect(done(store).headline).toContain("0.7207405137");
    store.setPulsarStage("mass-transfer");
    await settle();
    expect(done(store).verdict).toBe("fits");
  });

  it("the tamper switch clears every verdict at once and fails the fixture by 1 unit", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    await settle();
    store.setTampered(true);
    expect(store.verdictLabel("fixture")).toBe("Checking…");
    await settle();
    expect(done(store, "fixture").headline).toBe("Check failed · Short by 1 unit");
    expect(done(store).tampered).toBe(false);
    store.setTampered(false);
    await settle();
    expect(store.verdictLabel("fixture")).toBe("✕ Excluded / Disagrees");
  });

  it("chamber 2 checks the selected catalogue and its tamper fails by 1 unit", async () => {
    const { store, settle } = setup({ files });
    store.setCosmoCatalog("Pantheon");
    await settle();
    expect(done(store).values.gap_lower_1e6).toBe("-446990");
    store.setTampered(true);
    await settle();
    expect(done(store).headline).toBe("Check failed · Short by 1 unit");
  });

  it("chamber 3 confirms the stored brackets", async () => {
    const { store, settle } = setup({ files });
    store.selectChamber("qcd");
    await settle();
    expect(done(store).verdict).toBe("bound-confirmed");
  });

  it("a late reply from before an edit never shows", async () => {
    const { store, settle } = setup();
    store.loadFiles(files);
    store.setTampered(true); // the first requests are now stale
    await settle();
    expect(done(store, "fixture").tampered).toBe(true);
  });

  it("changing chamber resets the tamper switch; chamber 4 ignores it", () => {
    const { store } = setup({ files });
    store.setTampered(true);
    expect(store.getState().tampered).toBe(true);
    store.selectChamber("tables");
    expect(store.getState().tampered).toBe(false);
    store.setTampered(true);
    expect(store.getState().tampered).toBe(false);
  });

  it("checks a user CSV table locally", async () => {
    const { store, settle } = setup();
    store.loadUserTables("mine.csv", new TextEncoder().encode("# unit: kg\nx,before,after\n0,2,0\n1,1,0\n2,0,1\n3,0,2\n"), "csv");
    expect(store.getState().userTables.status).toBe("loaded");
    await settle();
    expect(done(store).values.unmatched_fraction).toBe("2/3");
    expect(done(store).provenance.scope).toBe("weights as given");
    const view = store.view() as TablesView;
    expect(view.x).toEqual([0, 1, 2, 3]);
    expect(view.a[0]).toBeCloseTo(2 / 3);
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

  it("clears an imported comparison on the next input and ignores a late import", async () => {
    const { store, settle } = setup({ files });
    store.importProof("old.json", new TextEncoder().encode(fixtureText("lens-fit.json")));
    expect(store.verdictLabel()).toBe("Checking…");
    store.useExampleTables("galton");
    await settle();
    expect(store.getState().imported).toBeUndefined();
    expect(done(store).values.unmatched_fraction).toBe("57/464");
    store.importProof("new.json", new TextEncoder().encode(fixtureText("lens-fit.json")));
    await settle();
    expect(store.getState().imported?.comparison).toBeDefined();
    store.useExampleTables("pulsar");
    expect(store.getState().imported).toBeUndefined();
  });

  it("an exported proof re-imports with the same verdict and values", async () => {
    const { store, settle } = setup({ files });
    store.selectChamber("qcd");
    await settle();
    const proof = store.exportProof()!;
    store.importProof("qcd-proof.json", new TextEncoder().encode(proof));
    await settle();
    expect(store.getState().imported?.comparison).toMatchObject({ verdictMatches: true, differingValues: [] });
  });
});

describe("display views", () => {
  it("gives typed curve and grid payloads for all four chambers", () => {
    const { store } = setup({ files });
    const pulsar = store.view("pulsar") as PulsarView;
    expect(pulsar.grid).toHaveLength(500);
    expect(pulsar.stages.map((s) => s.storedUnmatchedPercent)).toEqual(["4.1623859519", "0.7207405137", "0.0000000000"]);
    expect(pulsar.stages[0]!.weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(pulsar.hallCut.sourceNodes).toEqual([233, 457]);
    expect(pulsar.commonCut.attainedBy).toBe("DMX3.0");

    const cosmo = store.view("cosmology") as CosmoView;
    expect(cosmo.catalogs.map((c) => c.id)).toEqual(["BAO", "Pantheon", "Dovekie", "Union"]);
    expect(cosmo.catalogs[0]!.curve.z.length).toBe(cosmo.catalogs[0]!.curve.w.length);
    expect(cosmo.caveats.map((c) => c.id)).toContain("no-sigma");

    const qcd = store.view("qcd") as QcdView;
    expect(qcd.brackets.map((b) => b.bracketText)).toEqual([["1.584125910098", "1.588"], ["1.62278007155", "1.638"]]);
    expect(qcd.brackets[0]!.profiles.heavy.r_km.length).toBeGreaterThan(10);

    const tables = store.view("tables") as TablesView;
    expect(tables.x).toHaveLength(25);
    expect(tables.labels[0]).toBe("Child height (928)");
  });

  it("draws nothing from bytes that do not match their pin", () => {
    const bad = files["event-qcd-phase-boundary"]!.slice();
    bad[20]! ^= 1;
    const { store } = setup({ files: { ...files, "event-qcd-phase-boundary": bad } });
    expect(store.view("qcd")).toBeUndefined();
    expect(store.view("pulsar")).toBeDefined();
  });

  it("every chamber id has a view once the files load", () => {
    const { store } = setup({ files });
    for (const id of ["pulsar", "cosmology", "qcd", "tables"] as ChamberId[]) expect(store.view(id)?.chamber).toBe(id);
  });
});
