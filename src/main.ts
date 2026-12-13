import "./ui/site.css";
import "./ui/prologue.css";
import { detent } from "./app/journey.ts";
import { createAppStore, tamperAvailable } from "./app/state.ts";
import type { ChamberId } from "./app/state.ts";
import type { FrameInput, Instrument, Observatory, ObservatoryActions } from "./app/instrument.ts";
import { observations, OBSERVATIONS } from "./app/observations.ts";
import type { Observations } from "./app/observations.ts";
import { EVENT_MANIFEST } from "./evidence/manifest.ts";
import { VerifyClient, browserWorkerFactory } from "./worker/client.ts";
import { Foley } from "./observatory/foley.ts";
import { flat as showDiagram, probeAt } from "./ui/flat.ts";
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
const anchors = { threshold: el("threshold-marker"), wheel: el("wheel"), subject: el("subject"), probe: el("probe") };
const prologue = el<HTMLDialogElement>("prologue");
prologue.append(el("notice"));
prologue.showModal();

function preference(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem("starcream." + key, value);
    return localStorage.getItem("starcream." + key);
  } catch { return null; }
}

// A reload starts a new 3D view, even in a tab that previously used Flat view.
let preferFlat = false;
try { sessionStorage.removeItem("starcream.flat"); } catch { /* Storage is optional. */ }
let instrument: Instrument = {
  space: (preference("environment") ?? "space") === "space", daylight: preference("environment") === "daylight", reduced: motion.matches, probe: 233 / 499,
  common: false, inspecting: false, slope: 0, bracket: "variable", star: "heavy",
};
let scene: Observatory | undefined;
let preparing = false;
let last: FrameInput | undefined;
let supplement: Observations | undefined;

function frame(): FrameInput {
  return { prologue: prologue.open, journey: game.state, app: store.getState(), view: store.view(), instrument, observations: supplement };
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
    if (prologue.open) dismiss();
    if (game.state.step !== 4) panel.leaveJourney();
    notice();
    flyout();
    instrument = { ...instrument, inspecting: false, common: false, probe: 0 };
    workbench.read(file);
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

async function start() {
  if (preparing || scene || preferFlat) return;
  preparing = true;
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!context) throw new Error("WebGL 2 is unavailable. Flat view is active.");
    const { createObservatory } = await import("./observatory/index.ts");
    if (preferFlat) {
      context.getExtension("WEBGL_lose_context")?.loseContext();
      return;
    }
    scene = await createObservatory(canvas, context, el("observatory"), anchors, frame(), actions, store.view);
    if (preferFlat) { scene.dispose(); scene = undefined; }
    render();
  } catch (error) {
    actions.lost(error instanceof Error ? error.message : "The 3D view is unavailable.");
  } finally { preparing = false; }
}

function readiness(input: FrameInput) {
  const v = input.app.verdicts.primary;
  const status = el("readiness");
  const released = input.app.chamber === "pulsar" && input.app.pulsarStage === "official" && !input.app.imported;
  const ready = v?.status === "done" && v.engines?.consensus === "matched";
  status.classList.toggle("ready", ready);
  control("guide").classList.toggle("ready", ready);
  const size = ready && v.engines?.wasmBytes ? (v.engines.wasmBytes/1000).toFixed(1) + " kB " : "";
  text(el("engines"), ready ? "TS BigInt + " + size + "Rust WASM ✓"
    : v?.status === "failed" ? "The check failed."
    : v?.status === "done" ? v.engines?.consensus === "mismatch" ? "The engines disagree." : "TypeScript BigInt only"
    : !input.view && !el("notice").hidden ? el("notice").textContent! : "Checking the numbers in this browser…");
  const amount = ready && v.result.display.unmatched_percent_lower;
  text(el("first-result"), ready && released && amount
    ? "Live check · PSR J0740+6620 (Zenodo 4773599): ≥ " + amount.replace(/^(\d+\.\d\d).*$/, "$1") + "% cannot match · " : ready ? "Engines agree · " : "");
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
  const flat = preferFlat;
  if (prologue.open) readiness(input);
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
  root.dataset.view = flat ? "flat" : scene ? "3d" : "loading";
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
  if (!flat && !scene) void start();
}

function dismiss() {
  el("route").hidePopover();
  stage.append(el("notice"));
  prologue.close();
  delete root.dataset.prologue;
  render();
  control("overview").focus({ preventScroll: true });
}
control("overview").onclick = () => {
  flyout();
  window.scrollTo({top: 0, behavior: "instant"});
  root.dataset.prologue = "";
  control("return").hidden = false;
  prologue.append(el("notice"));
  prologue.showModal();
  render();
};
prologue.oncancel = e => { e.preventDefault(); dismiss(); };
control("return").onclick = dismiss;
control("embark").onclick = () => {
  dismiss();
  sound.travel();
  game.begin();
};
control("explore").onclick = () => {
  dismiss();
  actions.select("pulsar");
  instrument = { ...instrument, inspecting: false, common: false, probe: 233 / 499 };
  if (store.getState().pulsarStage !== "official" || store.getState().tampered) store.setPulsarStage("official");
  else render();
  scene?.reset();
};
function checkTable() {
  if (prologue.open) dismiss();
  if (game.state.step !== 4) actions.select("tables");
  workbench.openTables();
}
control("check-table").onclick = control("check-csv").onclick = checkTable;
el("route").querySelectorAll<HTMLButtonElement>("button").forEach(button => {
  button.onclick = () => { dismiss(); if (button.dataset.room === "tables") checkTable(); else actions.select(button.dataset.room as ChamberId); };
});
control("flat").onclick = () => {
  flyout();
  preferFlat = !preferFlat;
  try { sessionStorage.setItem("starcream.flat", String(preferFlat)); } catch { /* Storage is optional. */ }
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
const plate = el("flat-panel");
function readPlate(e: PointerEvent) {
  const plot = plate.querySelector("svg");
  if (!plot) return;
  const transform = plot.getScreenCTM();
  if (!transform) return;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
  const probe = probeAt(frame(),p.x,p.y);
  if (game.state.board) actions.inspect(probe);
  else panel.set({ probe: panel.snap(probe) });
}
plate.addEventListener("pointerdown", e => {
  if (e.button || !e.isPrimary) return;
  if (!game.state.board) plate.setPointerCapture(e.pointerId);
  readPlate(e);
});
plate.addEventListener("pointermove",e => {
  if (plate.hasPointerCapture(e.pointerId)) readPlate(e);
});
// Keep the plot in place for the entire drag. Open the reading on release.
plate.addEventListener("pointerup", e => {
  if (plate.hasPointerCapture(e.pointerId)) actions.inspect(instrument.probe);
});
control("zoom-in").onclick = () => scene?.zoom(0.11);
control("zoom-out").onclick = () => scene?.zoom(-0.11);
control("reset").onclick = () => scene?.reset();
control("proof-action").onclick = actions.proof;
motion.addEventListener("change", () => panel.set({ reduced: motion.matches }));
el("chambers").querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
  button.onclick = () => { notice(); if (button.dataset.room === "tables") checkTable(); else actions.select(button.dataset.room as ChamberId); };
});

const files: Record<string, Uint8Array> = {};
void Promise.allSettled(EVENT_MANIFEST.map(async ({ name, path }) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Cannot load the pinned evidence.");
  files[name] = new Uint8Array(await r.arrayBuffer());
})).then((responses) => {
  if (responses.some(r => r.status === "rejected")) notice("A pinned record is unavailable. Reload the page.");
  store.loadFiles(files);
});
void fetch(OBSERVATIONS.path).then(async r => {
  if (!r.ok) throw new Error();
  supplement = observations(new Uint8Array(await r.arrayBuffer()));
  render();
}).catch(() => notice("The additional research records are unavailable. The original checks still run."));

store.subscribe(render);
