import type { FrameInput, ObservatoryActions } from "../app/instrument.ts";
import { readout } from "../app/readout.ts";
import { PULSAR_STAGES } from "../app/state.ts";
import type { ChamberId } from "../app/state.ts";
import type { PanelActions } from "./controls.ts";
import { control, el, label, massText, text, titles, witnessAction } from "./presentation.ts";

const names = { pulsar:"Pulsar",tables:"Your tables",cosmology:"Dark energy",qcd:"Dense matter" };
const rooms = Object.keys(names) as ChamberId[];
const stages = ["Released","Bins restored","Weight preserved"];
const palettes = ["space","darkroom","daylight"] as const;
export type Palette = typeof palettes[number];
const menus = [
  ["room-menu","chambers"],["environment","lighting"],["options","settings"],["stage-control","adjustments"],
] as const;

export function flyout(id = "") {
  for (const [trigger, panel] of menus) {
    el(panel).hidden = panel !== id;
    control(trigger).setAttribute("aria-expanded", String(panel === id));
  }
}

export function shortcuts(read: () => FrameInput, actions: ObservatoryActions, panel: PanelActions, light: (next: Palette) => void) {
  for (const [trigger, target] of menus) {
    control(trigger).onclick = () => {
      panel.click();
      const next = el(target).hidden ? target : "";
      flyout(next);
      if (read().instrument.inspecting) panel.set({ inspecting: false });
    };
  }
  function close() {
    flyout();
    if (read().instrument.inspecting) panel.set({ inspecting: false });
  }
  document.addEventListener("pointerdown",e => {
    // The diagram can replace the tapped SVG node before the event reaches the document.
    if (e.composedPath().includes(el("flat-panel"))) return;
    if (e.target instanceof Element && !e.target.closest(".flyout,.room-picker,.utility,.dock,#mission,#atlas,#journey,#puzzle,#observatory canvas")) close();
  });
  document.addEventListener("keydown",e => {
    if (el<HTMLDialogElement>("workbench").open || el<HTMLDialogElement>("atlas").open || e.key !== "Escape") return;
    const active = menus.find(([,panel]) => !el(panel).hidden);
    close();
    if (active) control(active[0]).focus();
  });
  for (const [id,s] of [["previous-room",-1],["next-room",1],["step-back",-1],["step-next",1]] as const) {
    control(id).onclick = () => {
      close();
      if (id.endsWith("room")) {
        const index = rooms.indexOf(read().app.chamber);
        actions.select(rooms[(index+s+rooms.length)%rooms.length]!);
      } else actions.step(s);
    };
  }
  for (const id of palettes) control(id).onclick = () => { close(); light(id); };
  control("close-controls").onclick = () => { close(); control("stage-control").focus(); };
  control("inspect-shortcut").onclick = () => {
    const active = read().instrument.inspecting;
    flyout(active ? "" : "adjustments");
    panel.click();
    panel.set({ inspecting: !active });
  };
  control("edit-shortcut").onclick = () => { close(); actions.proof(); };
  control("upload-shortcut").onclick = () => { close(); el<HTMLInputElement>("local-table").click(); };
}

export function headline(input: FrameInput) {
  const { app,instrument:i,view } = input;
  text(el("instrument-name"),titles[app.chamber]);
  text(control("room-menu").querySelector("span")!,names[app.chamber]);
  for (const id of palettes) control(id).setAttribute("aria-pressed",String(id===(i.space?"space":i.daylight?"daylight":"darkroom")));
  const slot = i.common ? "detail" : "primary";
  const tables = app.chamber === "tables";
  const r = readout(input);
  text(el("kicker"),r.context);
  const pulsar = app.chamber === "pulsar";
  control("open-sweep").hidden = !pulsar;
  text(el("source-line"),pulsar ? r.context : "");
  massText(el("excess"),pulsar && !i.common && app.pulsarStage === "official" && r.legend ? "Excess across 2.07–2.43 M☉ · bins 233–457" : "");
  const audit = app.verdicts[app.tampered ? "fixture" : slot];
  const status = audit?.status !== "done" ? audit?.status === "failed" ? "Check failed" : "Checking…"
    : audit.engines?.consensus === "matched"
      ? (app.tampered && audit.result.verdict === "check-failed" ? "TS BigInt + Rust WASM · ⚠ Both engines caught tamper" : "TS BigInt + Rust WASM · ✓ Engines agree")
    : audit.engines?.consensus === "mismatch" ? "Engines disagree" : "TS BigInt only";
  text(el("audit-status"),pulsar ? status + " · Tables only — published mass unchanged" : "");
  if (view?.chamber === "pulsar") {
    const stage = view.stages.find(s => s.id === app.pulsarStage)!;
    text(el("blue-tail"),"● ~50%");
    text(el("gold-tail"),"◆ ~" + Math.round(Number(stage.tailAt208Percent)) + "%");
  }
  const title = el("title");
  const unit = r.value.endsWith("%") ? "%" : "";
  if (title.textContent !== r.value) {
    title.replaceChildren(unit ? r.value.slice(0,-1) : r.value);
    if (unit) title.append(label("span",unit));
  }
  title.classList.toggle("words", !/[\d]/.test(r.value));
  title.setAttribute("aria-label",titles[app.chamber]+". "+r.value+" "+r.description);
  text(el("discovery"),r.description);
  el("indicator-note").hidden = !r.note;
  massText(el("indicator-note"),r.note);
  const legend = el("legend");
  legend.hidden = !r.legend;
  if (r.legend) r.legend.forEach((name,k) => text(legend.children[k]!.querySelector("span")!,name));
  let name = "", n=0, count=2;
  if (app.chamber === "pulsar" || tables) {
    const local = app.userTables;
    if (!tables) {
      n = PULSAR_STAGES.indexOf(app.pulsarStage);
      count = 3;
      name = (n + 1) + "/3 · " + stages[n]!;
    } else {
      n = Number(app.tablesExample === "pulsar");
      name = local.status === "example" ? n ? "Pulsar" : "Galton 1886" : "Local table";
      count = local.status === "example" ? 2 : 0;
    }
  } else if (app.chamber === "cosmology") {
    count = 3;
    n = [0,2,1].indexOf(i.slope);
    name = i.slope===0 ? "No slope cap" : "λ ≤ "+i.slope;
  } else {
    n = Number(i.star === "star14");
    name = n ? "1.4 M☉" : "2.08 M☉";
  }
  const dock = control("stage-control");
  massText(dock.querySelector("span")!,name);
  const dots = dock.querySelector("i")!;
  if (dots.childElementCount !== count) dots.replaceChildren(...Array.from({length:count},()=>label("b","")));
  [...dots.children].forEach((dot,j) => dot.classList.toggle("selected",j===n));
  dock.title = name+" · Instrument controls";
  dock.setAttribute("aria-label",dock.title);
  control("upload-shortcut").hidden = !tables;
  const edit = control("edit-shortcut");
  edit.hidden = tables;
  edit.title = witnessAction(app);
  edit.setAttribute("aria-label",edit.title);
  edit.setAttribute("aria-pressed",String(app.tampered));
  control("inspect-shortcut").setAttribute("aria-pressed",String(i.inspecting));
  control("inspect-shortcut").disabled = !view;
  const proof = control("open-proof");
  const verdict = app.verdicts[app.tampered && app.chamber==="pulsar" ? "fixture" : slot];
  const pending = verdict?.status==="checking" || app.userTables.status==="reading" && tables;
  const failed = verdict?.status==="failed" || (verdict?.status==="done" && verdict.result.verdict==="check-failed");
  proof.dataset.outcome = failed?"failed":pending?"checking":"ready";
  text(proof.querySelector("span")!,pending?"Checking…":failed?"⚠ Check failed":"Proof");
  proof.title = verdict?.status==="done" ? verdict.result.headline : "Open proof";
}
