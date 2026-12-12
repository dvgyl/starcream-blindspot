import "./ui/site.css";
import { createAppStore, SLOT_ROLES, SLOTS, tamperAvailable } from "./app/state.ts";
import type { ChamberId } from "./app/state.ts";
import type { FrameInput, Instrument, Observatory, ObservatoryActions } from "./app/instrument.ts";
import { EVENT_MANIFEST } from "./evidence/manifest.ts";
import { VerifyClient, browserWorkerFactory } from "./worker/client.ts";
import { Foley } from "./observatory/foley.ts";
import { advance, configure, headline } from "./ui/controls.ts";
import type { PanelActions } from "./ui/controls.ts";
import { control, el, label, showEvidence, showWheel, text } from "./ui/presentation.ts";

const store = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory), initial: { cosmoCatalog: "Pantheon" } });
const sound = new Foley();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const root = document.documentElement;
const stage = el("stage");
const workbench = el<HTMLDialogElement>("workbench");
const anchors = { wheel: el("wheel"), subject: el("subject"), probe: el("probe") };
const lowMemory = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2;

function preference(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem("starcream." + key, value);
    return localStorage.getItem("starcream." + key);
  } catch { return null; }
}

let preferFlat = lowMemory || preference("flat") === "true";
let instrument: Instrument = {
  daylight: preference("daylight") === "true", reduced: motion.matches, probe: 233 / 499,
  common: false, slope: 0, bracket: "variable", star: "heavy",
};
let scene: Observatory | undefined;
let preparing = false;
let last: FrameInput | undefined;
let fileSequence = 0;

function frame(): FrameInput {
  return { app: store.getState(), view: store.view(), instrument };
}

function notice(message = "") {
  el("notice").hidden = !message;
  text(el("notice"), message);
}

const panel: PanelActions = {
  set(change) { instrument = { ...instrument, ...change }; render(); },
  click() { sound.click(); },
  async load(file) {
    const seq = ++fileSequence;
    const bytes = new Uint8Array(await file.slice(0, 2 * 1024 * 1024 + 1).arrayBuffer());
    if (fileSequence !== seq) return;
    store.loadUserTables(file.name, bytes, file.name.toLowerCase().endsWith(".json") ? "json" : "csv");
    sound.shift();
  },
};

const actions: ObservatoryActions = {
  inspect(probe) { panel.set({ probe }); },
  proof() {
    const state = store.getState();
    if (!tamperAvailable(state) || state.imported) return;
    sound.click();
    store.setTampered(!state.tampered);
  },
  select(chamber) {
    if (store.getState().chamber === chamber && !store.getState().imported) return;
    ++fileSequence;
    sound.shift();
    const probe = { pulsar: 233 / 499, cosmology: 0.35, qcd: 0.47, tables: 0 };
    instrument = { ...instrument, probe: probe[chamber], common: false };
    store.selectChamber(chamber);
  },
  step(direction) { advance(store, frame(), panel, direction); },
  lost(reason) {
    scene?.dispose();
    scene = undefined;
    preferFlat = true;
    notice(reason);
    render();
  },
};

async function start(input: FrameInput) {
  if (preparing || scene || preferFlat || input.app.verdicts.primary?.status !== "done") return;
  preparing = true;
  try {
    const { createObservatory } = await import("./observatory/index.ts");
    if (preferFlat) return;
    scene = await createObservatory(el("observatory"), anchors, frame(), actions);
    if (preferFlat) { scene.dispose(); scene = undefined; }
    render();
  } catch (error) {
    actions.lost(error instanceof Error ? error.message : "The 3D view is unavailable.");
  } finally { preparing = false; }
}

function renderProof(input: FrameInput) {
  const content = el("proof-content");
  content.replaceChildren();
  for (const slot of SLOTS) {
    const v = input.app.verdicts[slot];
    if (!v || v.status !== "done") continue;
    content.append(label("h3", SLOT_ROLES[input.app.chamber][slot] ?? slot), label("p", v.result.headline),
      label("pre", JSON.stringify(v.result.values, null, 2)), label("pre", v.result.trace.map((s) => s.detail).join("\n")));
  }
}

function render() {
  const input = frame();
  const { app } = input;
  const flat = !scene;
  root.dataset.light = instrument.daylight ? "day" : "dark";
  root.dataset.view = flat ? "flat" : "3d";
  root.dataset.room = app.chamber;
  stage.setAttribute("data-room", app.chamber);
  root.querySelectorAll<HTMLButtonElement>("#chambers button").forEach((b) => {
    if (b.dataset.room === app.chamber) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const nextMode = preferFlat ? "3D view" : "Flat view";
  control("flat").setAttribute("aria-pressed", String(preferFlat));
  control("flat").setAttribute("aria-label", nextMode);
  control("flat").title = nextMode;
  text(control("flat").querySelector("span")!, nextMode);
  control("daylight").setAttribute("aria-pressed", String(instrument.daylight));
  control("daylight").title = instrument.daylight ? "Close the shutters" : "Open the shutters";
  control("daylight").setAttribute("aria-label", instrument.daylight ? "Darkroom" : "Daylight");
  text(control("daylight").querySelector("span")!, instrument.daylight ? "Darkroom" : "Daylight");
  if (app !== last?.app) {
    showEvidence(store, input);
    showWheel(input);
    if (app.tampered && !last?.app.tampered) sound.click(0.024, 0.75);
    const v = app.verdicts[app.chamber === "pulsar" ? "fixture" : "primary"];
    if (v?.status === "done" && app.tampered && v.result.verdict === "check-failed" && v !== last?.app.verdicts[app.chamber === "pulsar" ? "fixture" : "primary"]) sound.glass();
    if (app.chamber === "tables" && app.userTables.status === "error") notice(app.userTables.message);
    if (workbench.open) renderProof(input);
  }
  if (flat) anchors.wheel.hidden = !tamperAvailable(app) || !!app.imported;
  configure(store, input, panel);
  headline(input);
  scene?.update(input);
  last = input;
  if (flat) void start(input);
}

control("flat").onclick = () => {
  preferFlat = !preferFlat;
  preference("flat", String(preferFlat));
  if (preferFlat) { scene?.dispose(); scene = undefined; }
  notice();
  render();
};
control("daylight").onclick = () => {
  sound.shift();
  preference("daylight", String(!instrument.daylight));
  panel.set({ daylight: !instrument.daylight });
};
control("sound").onclick = () => {
  const enabled = sound.toggle();
  const title = enabled ? "Mute sound" : "Turn sound on";
  control("sound").setAttribute("aria-pressed", String(enabled));
  control("sound").setAttribute("aria-label", title);
  control("sound").title = title;
};
control("zoom-in").onclick = () => scene?.zoom(0.11);
control("zoom-out").onclick = () => scene?.zoom(-0.11);
control("reset").onclick = () => scene?.reset();
control("proof-action").onclick = actions.proof;
control("open-proof").onclick = () => { renderProof(frame()); workbench.showModal(); };
control("close-proof").onclick = () => workbench.close();
motion.addEventListener("change", () => panel.set({ reduced: motion.matches }));
el("chambers").querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
  button.onclick = () => { notice(); actions.select(button.dataset.room as ChamberId); };
});

store.subscribe(render);
const files: Record<string, Uint8Array> = {};
void Promise.all(EVENT_MANIFEST.map(async ({ name, path }) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Cannot load the pinned evidence.");
  files[name] = new Uint8Array(await r.arrayBuffer());
})).then(() => store.loadFiles(files)).catch(() => notice("Cannot load the pinned evidence. Reload the page."));
