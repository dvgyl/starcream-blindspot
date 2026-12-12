/**
 * Headless page and flat fallback. It wires the store to the worker, loads the
 * four pinned event files and shows each chamber as plain controls and text.
 * The 3D visual layer replaces the contents of #observatory and reads the
 * same store (see docs/3D_UI_CONTRACT.md).
 */
import { CHAMBERS, COSMO_CATALOGS, createAppStore, PULSAR_STAGES, SLOT_ROLES, SLOTS, tamperAvailable } from "./app/state.ts";
import type { AppState } from "./app/state.ts";
import { EVENT_MANIFEST } from "./evidence/manifest.ts";
import { browserWorkerFactory, VerifyClient } from "./worker/client.ts";

const store = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory) });
const controls = document.getElementById("controls");
const status = document.getElementById("status");

function button(label: string, pressed: boolean, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.disabled = disabled;
  b.setAttribute("aria-pressed", String(pressed));
  b.addEventListener("click", onClick);
  return b;
}

function group(label: string, buttons: readonly HTMLElement[]): HTMLElement {
  const g = document.createElement("div");
  g.setAttribute("role", "group");
  g.setAttribute("aria-label", label);
  g.append(...buttons);
  return g;
}

function renderControls(s: AppState): void {
  if (controls === null) return;
  const rows: HTMLElement[] = [group("Chamber", CHAMBERS.map((c) => button(c.label, s.chamber === c.id, () => store.selectChamber(c.id))))];
  if (s.chamber === "pulsar") rows.push(group("Stage", PULSAR_STAGES.map((id) => button(id, s.pulsarStage === id, () => store.setPulsarStage(id)))));
  if (s.chamber === "cosmology") rows.push(group("Catalogue", COSMO_CATALOGS.map((id) => button(id, s.cosmoCatalog === id, () => store.setCosmoCatalog(id)))));
  if (s.chamber === "tables") {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.json";
    input.setAttribute("aria-label", "Load two tables (CSV or JSON)");
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file !== undefined) void file.arrayBuffer().then((b) => store.loadUserTables(file.name, new Uint8Array(b), file.name.endsWith(".json") ? "json" : "csv"));
    });
    rows.push(group("Tables", [button("Galton 1886", s.tablesExample === "galton" && s.userTables.status === "example", () => store.useExampleTables("galton")), button("Pulsar tables", s.tablesExample === "pulsar" && s.userTables.status === "example", () => store.useExampleTables("pulsar")), input]));
  }
  rows.push(group("Proof", [button("Change this proof digit", s.tampered, () => store.setTampered(!s.tampered), !tamperAvailable(s))]));
  controls.replaceChildren(...rows);
}

function renderStatus(s: AppState): void {
  if (status === null) return;
  const honesty = store.honesty();
  const lines: string[] = [honesty.title, `Scope: ${honesty.scope}`, ""];
  for (const slot of SLOTS) {
    const label = store.verdictLabel(slot);
    if (label === undefined) continue;
    const v = s.verdicts[slot];
    const headline = v?.status === "done" ? ` — ${v.result.headline} · ${v.elapsedMs.toFixed(0)} ms` : "";
    lines.push(`${SLOT_ROLES[s.chamber][slot] ?? slot}: ${label}${headline}`);
    if (v?.status === "done" && v.engines) {
      const e = v.engines;
      const native = e.wasmMs === undefined ? e.message : "Rust WASM " + e.wasmMs.toFixed(2) + " ms";
      lines.push(["TS BigInt " + e.tsMs.toFixed(2) + " ms", native, e.consensus].join(" · "));
    }
    const meta = store.metadata(slot);
    if (meta !== undefined) lines.push(`  ${meta}`);
  }
  if (s.userTables.status === "error" && s.chamber === "tables") lines.push(`${s.userTables.name}: ${s.userTables.message}`);
  lines.push("", ...honesty.required.map((r) => `• ${r}`));
  status.textContent = Object.keys(s.files).length === 0 ? "Loading the pinned event files…" : lines.join("\n");
}

let lastChamber: AppState | undefined;
store.subscribe((s) => {
  if (lastChamber === undefined || lastChamber.chamber !== s.chamber || lastChamber.pulsarStage !== s.pulsarStage || lastChamber.cosmoCatalog !== s.cosmoCatalog || lastChamber.tampered !== s.tampered || lastChamber.tablesExample !== s.tablesExample || lastChamber.userTables !== s.userTables) renderControls(s);
  lastChamber = s;
  renderStatus(s);
});

async function loadEventFiles(): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  await Promise.all(
    EVENT_MANIFEST.map(async (entry) => {
      try {
        const response = await fetch(entry.path);
        if (response.ok) files[entry.name] = new Uint8Array(await response.arrayBuffer());
      } catch {
        // A missing file leaves its slots without a verdict.
      }
    }),
  );
  store.loadFiles(files);
}

void loadEventFiles();
