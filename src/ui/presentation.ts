import type { AppState, AppStore, ChamberId, SlotName } from "../app/state.ts";
import { tamperSlot, tamperTarget } from "../app/state.ts";
import type { FrameInput } from "../app/instrument.ts";
import { readout } from "../app/readout.ts";
import type { VerdictState } from "../worker/client.ts";
import type { EngineReport } from "../worker/protocol.ts";

export const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const control = (id: string): HTMLButtonElement => el<HTMLButtonElement>(id);
export const titles: Record<ChamberId, string> = {
  pulsar: "The missing weight",
  cosmology: "The balance of dark energy",
  qcd: "Open a neutron star",
  tables: "Compare two tables",
};

export function activeSlot(input: FrameInput): SlotName {
  if (input.app.tampered) return tamperSlot(input.app) ?? "primary";
  return input.app.chamber === "pulsar" && input.instrument.common ? "detail" : "primary";
}

export function text(node: HTMLElement, content: string): void {
  if (node.textContent !== content) node.textContent = content;
}

export function massText(node: HTMLElement, content: string) {
  if (node.textContent === content) return;
  const [before,after] = content.split("M☉");
  if (after === undefined) return text(node,content);
  const unit = label("span","M","solar");
  unit.append(label("sub","☉"));
  node.replaceChildren(before!,unit,after);
}

export function label(tag: string, content: string, className = ""): HTMLElement {
  const item = document.createElement(tag);
  item.textContent = content;
  item.className = className;
  return item;
}

/** The badge beside the engine times. It must read correctly next to any verdict, including Check failed. */
export const CONSENSUS_LABELS: Readonly<Record<EngineReport["consensus"], string>> = {
  matched: "✓ Engines agree",
  "ts-only": "TS only",
  mismatch: "⚠ Mismatch",
};

export function engineStrip(node: HTMLElement, v?: VerdictState) {
  node.replaceChildren();
  delete node.dataset.consensus;
  if (v?.status !== "done" || !v.engines) {
    node.append(label("span", v?.status === "checking" ? "Checking in this browser…" : "No engine result"));
    return;
  }
  const e = v.engines;
  const ms = (value: number) => value < 0.005 ? "<0.01 ms" : value.toFixed(value < 10 ? 2 : 1) + " ms";
  const pill = (name: string, value: number) => {
    const el = label("span", name + " ", "engine");
    el.append(label("b", ms(value)));
    return el;
  };
  node.append(pill("TS BigInt", e.tsMs));
  if (e.wasmMs !== undefined) node.append(pill("Rust WASM", e.wasmMs));
  const badge = label("span", CONSENSUS_LABELS[e.consensus], "match");
  badge.title = e.message ?? "Both engines returned identical bytes.";
  node.dataset.consensus = e.consensus;
  node.append(badge);
}

export function showEvidence(store: AppStore, input: FrameInput) {
  const { app } = input;
  const slot = activeSlot(input);
  const v = app.verdicts[slot];
  const h = store.honesty();
  const invalid = app.chamber === "tables" && app.userTables.status === "error";
  const choosing = app.chamber === "tables" && app.userTables.status === "choose";
  text(el("verdict"), choosing ? "Choose the matrix axis" : store.verdictLabel(slot) ?? (invalid ? "⚠ Cannot read the table" : "Checking…"));
  text(el("headline"), v?.status === "done" ? v.result.headline.replace(/^Check failed · /, "") : v?.status === "failed" ? v.reason : "");
  el("evidence").dataset.outcome = v?.status === "done" ? v.result.verdict : v?.status ?? "idle";
  el("evidence").dataset.tone = readout(input).expected ? "expected" : "";
  text(el("scope"), h.scope);
  text(el("meta"), store.metadata(slot) ?? "");
  engineStrip(el("consensus"), v);
  if (el("honesty").dataset.room !== app.chamber) {
    el("honesty").dataset.room = app.chamber;
    el("honesty").replaceChildren(...h.required.map((line) => label("li", line)));
  }
}

export function wheelDigits(input: FrameInput): string | undefined {
  if (input.app.imported) return;
  const v = input.app.verdicts[tamperSlot(input.app) ?? "primary"];
  if (v?.status !== "done" || !v.document) return;
  if (v.result.kind === "pulsar-cut") return v.result.values.supply_lower;
  if (v.result.kind === "cosmo-nuisance") return v.result.values.cpl_upper_1e6;
  if (v.result.kind === "qcd-bracket") return String(JSON.parse(v.document).payload.covers[0].rows);
  return;
}

function digits(value: string): HTMLElement {
  const row = label("span", value.slice(0, -1));
  row.append(label("b", value.slice(-1)));
  return row;
}

export function witnessAction(app: AppState) {
  if (app.tampered) return "Restore witness";
  return "Tamper witness "+(tamperTarget(app)?.delta === "-1" ? "−1" : "+1");
}

export function showWheel(input: FrameInput) {
  const { app } = input;
  const slot = tamperSlot(app);
  const v = slot ? app.verdicts[slot] : undefined;
  const reading = wheelDigits(input);
  const button = control("proof-action");
  const loupe = el("loupe");
  const broken = v?.status === "done" && v.result.verdict === "check-failed" && v.engines?.consensus !== "mismatch" && app.tampered;
  button.title = witnessAction(app);
  button.setAttribute("aria-label",reading ? "Witness "+reading+". "+button.title : button.title);
  button.setAttribute("aria-pressed", String(app.tampered));
  text(button.querySelector(".proof-label span")!,button.title);
  el("wheel").classList.toggle("failed", broken);
  el("wheel-value").replaceChildren("Witness ",reading ? digits(reading) : label("span", "Checking…"));
  loupe.hidden = !broken;
  const target = tamperTarget(app);
  if (!broken || !v.document || !reading || !target) return;
  const original = BigInt(reading) - BigInt(target.delta);
  const { values, kind } = v.result;
  const [claim, recomputed] = kind === "pulsar-cut" ? [values.claimed_lower!, values.unmatched_lower!]
    : kind === "cosmo-nuisance" ? [values.claimed_gap_lower_1e6!, values.gap_lower_1e6!]
    : [String(JSON.parse(v.document).payload.core_total), values.core_rows!];
  const row = (name: string, value: string) => {
    const line = label("div", name);
    line.append(digits(value));
    return line;
  };
  loupe.replaceChildren(
    label("strong", kind === "qcd-bracket" ? "Count off by 1 unit" : "Short by 1 unit"),
    label("p","Witness "+original+" → "+reading,"witness-change"),
    row("Claimed", claim), row("Recomputed", recomputed),
    label("small", v.engines?.consensus === "matched" ? "✓ TS BigInt  ·  ✓ Rust WASM" : "✓ TS BigInt only"),
  );
}
