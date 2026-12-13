import type { FrameInput } from "../app/instrument.ts";
import { readingNumber as number } from "../app/journey.ts";
import { field, nearest, stellar } from "../app/observations.ts";
import { isGalton, seriesNames } from "../app/readout.ts";
import type { PanelActions } from "./controls.ts";
import { control, el, label, text } from "./presentation.ts";

const titles = { pulsar: "Inspect bins", cosmology: "Inspect the field", qcd: "Slice the star", tables: "Inspect rows" };
const icon = '<svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg>';

function setup(input: FrameInput, actions: PanelActions) {
  const box = el("inspection");
  const room = input.app.chamber;
  if (box.dataset.key === room) return;
  box.dataset.key = room;
  box.replaceChildren();
  const toggle = label("button", "", "inspect-toggle");
  toggle.id = "inspect-toggle";
  toggle.setAttribute("aria-controls", "inspection-content");
  toggle.innerHTML = icon;
  toggle.append(label("span", titles[room]));
  const card = label("div", "", "inspection-content");
  card.id = "inspection-content";
  const scale = label("div", "", "inspection-scale");
  const read = label("output", "", "inspection-value");
  read.id = "reading";
  const range = document.createElement("input");
  range.type = "range";
  range.id = "scrub";
  range.setAttribute("aria-label", titles[room]);
  range.min = "0";
  let dragging = false;
  range.onpointerdown = () => { dragging = true; };
  range.onlostpointercapture = range.onpointercancel = range.onpointerup = () => { dragging = false; };
  range.onkeydown = () => { dragging = false; };
  range.oninput = () => {
    const ratio = Number(range.value) / Number(range.max);
    actions.set({ probe: dragging ? actions.snap(ratio) : ratio });
  };
  toggle.onclick = () => {
    actions.click();
    actions.set({ inspecting: !!card.hidden });
  };
  const message = label("p", "", "inspection-hint");
  message.id = "probe-note";
  scale.append(read, range);
  card.append(scale, message);
  if (room === "pulsar") {
    const choices = label("div", "", "choices");
    const single = label("button", "Released cut"), common = label("button", "All models");
    single.id = "cut-single";
    common.id = "cut-common";
    single.onclick = () => { actions.click(); actions.set({ common: false, probe: 233 / 499 }); };
    common.onclick = () => { actions.click(); actions.set({ common: true, probe: 229 / 499 }); };
    choices.append(single, common);
    card.append(choices);
  }
  box.append(toggle, card);
}

function fraction(n: number) { return Number.isFinite(n) ? (100 * n).toFixed(4) + "%" : "—"; }

/** A pair of rows gives the blue and gold series values, each with the legend mark. */
function read(rangeSize: number, at: number, name: string, data: string | readonly [string, string], note: string) {
  const range = el<HTMLInputElement>("scrub");
  range.max = String(Math.max(1, rangeSize));
  range.disabled = !rangeSize;
  range.value = String(Math.round(at * rangeSize));
  const content = typeof data === "string" ? data : data.join(" · ");
  range.setAttribute("aria-valuetext", name + " · " + content);
  const reading = el("reading");
  if (reading.dataset.text !== name + content) {
    reading.dataset.text = name + content;
    reading.replaceChildren(label("b", name), ...(typeof data === "string" ? [label("span", data)] : data.map((row, k) => {
      const line = label("span", "", "series");
      line.append(label("i", "", k ? "series-mark gold" : "series-mark"), row);
      return line;
    })));
  }
  text(el("probe-note"), note);
}

function annotate(id: "subject" | "probe", title: string, accent = "") {
  const node = el(id);
  if (node.textContent === title + accent) return;
  const content = label("span", title, "annotation");
  if (accent) content.append(label("b", accent));
  node.replaceChildren(content);
}

export function inspect(input: FrameInput, actions: PanelActions) {
  setup(input, actions);
  const { instrument: i, app, view } = input;
  const open = i.inspecting;
  const toggle = control("inspect-toggle");
  toggle.setAttribute("aria-expanded", String(open));
  text(toggle.querySelector("span")!, open ? "Back to controls" : titles[app.chamber]);
  el("inspection-content").hidden = !open;
  el("controls").hidden = open;
  el("stage").classList.toggle("inspecting", open);
  toggle.disabled = !view;
  if (!view) return;
  const primary = app.verdicts.primary;
  const live = primary?.status === "done" && primary.engines?.consensus !== "mismatch" ? primary.result : undefined;
  switch (view.chamber) {
    case "pulsar": {
      const cut = i.common ? view.commonCut : view.hallCut;
      const n = Math.round(i.probe * 499);
      const detail = app.verdicts.detail;
      const floor = detail?.status === "done" && detail.engines?.consensus !== "mismatch" ? detail.result.display.common_minimum_percent_lower : undefined;
      const amount = i.common ? floor : live?.display.unmatched_percent_lower;
      annotate("subject", "Illustration of pulsar timing");
      annotate("probe", amount === undefined ? "Checking…" : amount + "%");
      const stage = view.stages.find(s => s.id === app.pulsarStage)!;
      const atCut = (i.common || app.pulsarStage === "official") && n === cut.sourceNodes[0];
      const [blue, gold] = seriesNames(input)!;
      const values = i.common ? view.models.map(m => m.name + " " + fraction(m.pdfM1[n]!)).join(" · ")
        : [blue + " " + fraction(view.released[n]!), gold + " " + fraction(stage.weights[n]!)] as const;
      const note = atCut ? cut.sourceNodes.join("–") + " → " + cut.destinationNodes.join("–") + ". This region contains more weight than its neighbors can accept."
        : "Closed cell " + view.cells.lower[n]!.toFixed(5) + "–" + view.cells.upper[n]!.toFixed(5) + " M☉.";
      read(499, i.probe, `Bin ${n}  ·  ${view.grid[n]!.toFixed(5)} M☉`, values, note + (i.common && floor ? ` ${view.commonCut.attainedBy} sets the ${floor}% minimum.` : ""));
      control("cut-common").setAttribute("aria-pressed", String(i.common));
      control("cut-single").setAttribute("aria-pressed", String(!i.common));
      break;
    }
    case "tables": {
      const last = view.x.length - 1;
      const n = Math.round(i.probe * last);
      const galton = isGalton(input);
      const unmatched = live?.values.unmatched_fraction;
      annotate("probe", !unmatched ? "Checking…" : unmatched.length < 16 ? unmatched : live!.display.unmatched_percent_lower + "%");
      const [blue, gold] = seriesNames(input)!;
      const values = galton ? [`${Math.round(view.a[n]! * 928)} children`, `${Math.round(view.b[n]! * 928)} mid-parents`] as const
        : [`${blue} ${fraction(view.a[n]!)}`, `${gold} ${fraction(view.b[n]!)}`] as const;
      read(last, i.probe, `${number(view.x[n]!)} ${view.unit}`, values, galton && n === 0
        ? "The five children at 61.7 inches have no compatible mid-parent destination."
        : `Row ${n + 1} of ${last+1}. The closed cell extends from ${number(view.cells.lower[n]!)} to ${number(view.cells.upper[n]!)}.`);
      break;
    }
    case "cosmology": {
      const { mark, bound, capped, curve, gate } = field(input)!;
      const value = (mark >= 0 ? "+" : "−") + Math.abs(mark).toFixed(2);
      annotate("probe", (capped ? "Dial mark  " : "Witness Δχ²  ") + value, bound ?? "");
      annotate("subject", "z = " + gate.toFixed(3), capped ? "DESI gate" : "2 × 10⁻⁶ in ln(1 + z)");
      const n = nearest(curve.z, i.probe * .7);
      read(700, i.probe, "z = " + number(curve.z[n]!), `w = ${number(curve.w[n]!)} · φ / Mₚ = ${number(curve.phi_over_Mpl[n]!)}`,
        `V / ρ₁₀₀ = ${number(curve.V_over_rho100[n]!)}. ${capped ? "The slope cap uses reduced Planck units." : "The magnifier shows the switch at the DESI gate."}`);
      break;
    }
    case "qcd": {
      const { bracket, profile, index, radius } = stellar(input)!;
      annotate("subject", bracket.id === "variable" ? "Self-bound surface" : "Fixed soft crust",
        bracket.id === "variable" ? "159.462 MeV/fm³ at P = 0" : "R = " + radius.toFixed(3) + " km");
      annotate("probe", "n* / nₛₐₜ", "[" + bracket.bracketText.join(", ") + "]");
      read(profile.r_km.length - 1, i.probe, `r = ${profile.r_km[index]!.toFixed(3)} km`, `P = ${number(profile.P_MeV_fm3[index]!)} MeV/fm³`,
        `Energy density ${number(profile.eps_MeV_fm3[index]!)} MeV/fm³. Enclosed mass ${number(profile.m_Msun[index]!)} M☉. Radius ${radius.toFixed(3)} km.`);
      break;
    }
  }
}
