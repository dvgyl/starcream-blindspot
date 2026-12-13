import "./ui/site.css";
import { detent } from "./app/journey.ts";
import { createAppStore, tamperAvailable } from "./app/state.ts";
import type { ChamberId } from "./app/state.ts";
import type { FrameInput, Instrument, Observatory, ObservatoryActions } from "./app/instrument.ts";
import { observations, OBSERVATIONS } from "./app/observations.ts";
import type { Observations } from "./app/observations.ts";
import { EVENT_MANIFEST } from "./evidence/manifest.ts";
import { VerifyClient, browserWorkerFactory } from "./worker/client.ts";
import { Foley } from "./observatory/foley.ts";
import { flat as showDiagram } from "./ui/flat.ts";
import { inspect } from "./ui/inspection.ts";
import { flyout, headline, shortcuts } from "./ui/chrome.ts";
import { advance, configure } from "./ui/controls.ts";
import type { PanelActions } from "./ui/controls.ts";
import { journey } from "./ui/journey.ts";
import { drawer } from "./ui/workbench.ts";
import { control, el, showEvidence, showWheel, text } from "./ui/presentation.ts";

const store = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory), initial: { cosmoCatalog: "Pantheon" } });
const sound = new Foley();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const root = document.documentElement;
const stage = el("stage");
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
  space: (preference("environment") ?? "space") === "space", daylight: preference("environment") === "daylight", reduced: motion.matches, probe: 233 / 499,
  common: false, inspecting: false, slope: 0, bracket: "variable", star: "heavy",
};
let scene: Observatory | undefined;
let preparing = false;
let last: FrameInput | undefined;
let supplement: Observations | undefined;

function frame(): FrameInput {
  return { journey: game.state, app: store.getState(), view: store.view(), instrument, observations: supplement };
}

function notice(message = "") {
  el("notice").hidden = !message;
  text(el("notice"), message);
}

const panel: PanelActions = {
  set(change) {
    instrument = { ...instrument, ...change };
    if (!instrument.inspecting && instrument.common) {
      instrument = { ...instrument, common: false, probe: instrument.probe === 229 / 499 ? 233 / 499 : instrument.probe };
    }
    const state = store.getState();
    if (change.common !== undefined && (state.pulsarStage !== "official" || state.tampered)) {
      store.setPulsarStage("official");
    } else render();
  },
  click() { sound.click(); },
  snap(probe) { return detent(frame(), probe); },
  leaveJourney() { if (game.state.step >= 0 || game.state.atlas) game.exit(); },
  load(file) {
    panel.leaveJourney();
    notice();
    flyout();
    instrument = { ...instrument, inspecting: false, common: false, probe: 0 };
    store.readUserFile(file);
    sound.shift();
  },
};

const actions: ObservatoryActions = {
  inspect(probe) {
    if (game.state.board) {
      game.token(Math.round(probe * (game.state.board.blue.length - 1)));
      return;
    }
    probe = panel.snap(probe);
    flyout("adjustments");
    panel.set({ probe, inspecting: true });
  },
  proof() {
    const state = store.getState();
    flyout();
    if (!tamperAvailable(state) || state.imported) return;
    sound.click();
    instrument = { ...instrument, common: false, inspecting: false };
    store.setTampered(!state.tampered);
  },
  token(index, to) { game.token(index, to); },
  select(chamber) {
    panel.leaveJourney();
    flyout();
    if (store.getState().chamber === chamber && !store.getState().imported) return;
    sound.shift();
    const probe = { pulsar: 233 / 499, cosmology: 0.35, qcd: 0.47, tables: 0 };
    instrument = { ...instrument, probe: probe[chamber], common: false, inspecting: false };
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

async function afterVerdictPaint() {
  // Give the verdict a frame even when the first paint was the page heading.
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const paint = "first-contentful-paint";
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes("paint")
    || performance.getEntriesByName(paint, "paint").length) return;

  // On a busy display the compositor can still be preparing the first frame.
  await new Promise<void>(resolve => {
    const observer = new PerformanceObserver(entries => {
      if (entries.getEntriesByName(paint).length) finish();
    });
    // Some embedded browsers support the API but omit paint entries.
    const timeout = window.setTimeout(finish, 1500);
    function finish() {
      window.clearTimeout(timeout);
      observer.disconnect();
      resolve();
    }
    observer.observe({ type: "paint", buffered: true });
  });
}

async function start(input: FrameInput) {
  if (preparing || scene || preferFlat || input.app.verdicts.primary?.status !== "done") return;
  preparing = true;
  try {
    await afterVerdictPaint();
    if (preferFlat) return;
    const { createObservatory } = await import("./observatory/index.ts");
    if (preferFlat) return;
    scene = await createObservatory(el("observatory"), anchors, frame(), actions, store.view);
    if (preferFlat) { scene.dispose(); scene = undefined; }
    render();
  } catch (error) {
    actions.lost(error instanceof Error ? error.message : "The 3D view is unavailable.");
  } finally { preparing = false; }
}

const game = journey(store, sound, {
  read: frame, draw: render, preference, centre: () => scene?.reset(),
  instrument(next) { instrument = next; },
});
const workbench = drawer(store,frame,panel);

function render() {
  let input = frame();
  if (game.record(input) !== input.journey) input = frame();
  const { app } = input;
  const flat = !scene;
  if (last?.app === app && last.journey === input.journey && last.observations === supplement && last.instrument.probe !== instrument.probe
    && last.instrument.inspecting === instrument.inspecting && last.instrument.common === instrument.common) {
    inspect(input, panel);
    if (flat) showDiagram(input);
    scene?.update(input);
    last = input;
    return;
  }
  root.dataset.environment = instrument.space ? "space" : instrument.daylight ? "daylight" : "darkroom";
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
  if (app !== last?.app || instrument.common !== last?.instrument.common) {
    showEvidence(store, input);
    showWheel(input);
    if (app.tampered && !last?.app.tampered) sound.click(0.024, 0.75);
    const v = app.verdicts[app.chamber === "pulsar" ? "fixture" : "primary"];
    if (v?.status === "done" && app.tampered && v.result.verdict === "check-failed" && v !== last?.app.verdicts[app.chamber === "pulsar" ? "fixture" : "primary"]) sound.glass();
    if (app.chamber === "tables" && app.userTables !== last?.app.userTables) {
      notice(app.userTables.status === "error" ? app.userTables.message : "");
    }
    const main = app.verdicts.primary;
    if (app.chamber === "pulsar" && app.pulsarStage === "mass-transfer" && main?.status === "done"
      && main !== last?.app.verdicts.primary && main.result.verdict === "fits" && main.engines?.consensus !== "mismatch") {
      window.setTimeout(() => { if (store.getState().verdicts.primary === main) sound.latch(); }, instrument.reduced ? 0 : 480);
    }
    workbench.update(input);
  }
  if (flat) {
    anchors.wheel.hidden = !tamperAvailable(app) || !!app.imported;
    showDiagram(input);
  }
  game.refresh(input);
  configure(store, input, panel);
  headline(input);
  inspect(input, panel);
  scene?.update(input);
  last = input;
  if (flat) void start(input);
}

control("flat").onclick = () => {
  flyout();
  preferFlat = !preferFlat;
  preference("flat", String(preferFlat));
  if (preferFlat) { scene?.dispose(); scene = undefined; }
  notice();
  render();
};
shortcuts(frame,actions,panel,(next)=>{
  sound.shift();
  preference("environment",next);
  panel.set({ space: next==="space", daylight: next==="daylight" });
});
control("sound").onclick = () => {
  const enabled = sound.toggle();
  const title = enabled ? "Mute sound" : "Turn sound on";
  control("sound").setAttribute("aria-pressed", String(enabled));
  control("sound").setAttribute("aria-label", title);
  control("sound").title = title;
};
el("flat-panel").addEventListener("pointerdown", (e) => {
  const plot = el("flat-panel").querySelector("svg");
  if (!plot) return;
  const transform = plot.getScreenCTM();
  if (!transform) return;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
  actions.inspect(Math.min(1,Math.max(0,(p.x - 44)/632)));
});
control("zoom-in").onclick = () => scene?.zoom(0.11);
control("zoom-out").onclick = () => scene?.zoom(-0.11);
control("reset").onclick = () => scene?.reset();
control("proof-action").onclick = actions.proof;
motion.addEventListener("change", () => panel.set({ reduced: motion.matches }));
el("chambers").querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
  button.onclick = () => { notice(); actions.select(button.dataset.room as ChamberId); };
});

store.subscribe(render);
const files: Record<string, Uint8Array> = {};
void Promise.allSettled(EVENT_MANIFEST.map(async ({ name, path }) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Cannot load the pinned evidence.");
  files[name] = new Uint8Array(await r.arrayBuffer());
})).then((responses) => {
  store.loadFiles(files);
  if (responses.some(r => r.status === "rejected")) notice("A pinned record is unavailable. Reload the page.");
});
void fetch(OBSERVATIONS.path).then(async r => {
  if (!r.ok) throw new Error();
  supplement = observations(new Uint8Array(await r.arrayBuffer()));
  render();
}).catch(() => notice("The additional research records are unavailable. The original checks still run."));
