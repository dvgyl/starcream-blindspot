import { auditStatus } from "../app/observations.ts";
import { COSMO_CATALOGS, PULSAR_STAGES } from "../app/state.ts";
import type { AppStore } from "../app/state.ts";
import type { FrameInput, Instrument } from "../app/instrument.ts";
import { el, label, massText } from "./presentation.ts";

export interface PanelActions {
  set(change: Partial<Instrument>): void;
  load(file: File): void;
  snap(probe: number): number;
  leaveJourney(): void;
  click(): void;
}

const catalogNames = { BAO: "BAO + CMB", Pantheon: "Pantheon+", Dovekie: "DES-Dovekie", Union: "Union3.1" };
const repairLabels = ["Released", "Restore dropped bins", "Preserve weight during transfer"];
const slopes = [0, 2, 1] as const;

export function advance(store: AppStore, input: FrameInput, actions: PanelActions, direction: number) {
  if (input.journey?.board) return;
  const cycle = <T>(list: readonly T[], value: T) => list[(list.indexOf(value) + list.length + direction) % list.length]!;
  switch (input.app.chamber) {
    case "pulsar": store.setPulsarStage(cycle(PULSAR_STAGES, input.app.pulsarStage)); break;
    case "cosmology": if (input.observations) actions.set({ slope: cycle(slopes, input.instrument.slope) }); break;
    case "qcd": actions.set({ star: input.instrument.star === "heavy" ? "star14" : "heavy" }); break;
    case "tables": actions.leaveJourney(); store.useExampleTables(input.app.tablesExample === "galton" ? "pulsar" : "galton"); break;
  }
  actions.click();
}

function options(name: string, labels: string[], selected: number, select: (index: number) => void, kind = "lever") {
  const box = label("div", "", kind);
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", name);
  box.style.setProperty("--index", String(selected));
  labels.forEach((title, index) => {
    const button = label("button", "");
    massText(button,title);
    button.setAttribute("aria-pressed", String(index === selected));
    button.addEventListener("click", () => select(index));
    box.append(button);
  });
  return box;
}

export function configure(store: AppStore, input: FrameInput, actions: PanelActions) {
  const { app, instrument } = input;
  const box = el("controls");
  const key = [app.chamber, app.userTables.status].join("-");
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren();
    switch (app.chamber) {
      case "pulsar":
        box.append(options("Repair lever", repairLabels, 0, (i) => {
          actions.click();
          store.setPulsarStage(PULSAR_STAGES[i]!);
        }));
        break;
      case "cosmology": {
        const catalog = document.createElement("select");
        catalog.id = "catalog";
        catalog.setAttribute("aria-label", "Catalogue");
        for (const id of COSMO_CATALOGS) catalog.append(new Option(catalogNames[id], id));
        catalog.onchange = () => { actions.click(); store.setCosmoCatalog(COSMO_CATALOGS[catalog.selectedIndex]!); };
        box.append(catalog);
        const scope = label("p", auditStatus);
        scope.id = "research-status";
        box.append(scope);
        box.append(options("Smoothness lever", ["∞   No slope cap", "λ ≤ 2", "λ ≤ 1"], 0, (i) => { actions.click(); actions.set({ slope: slopes[i]! }); }));
        break;
      }
      case "qcd":
        box.append(options("Outer layers", ["Fixed soft crust", "Variable layers"], 0, (i) => { actions.click(); actions.set({ bracket: i ? "variable" : "fixed" }); }));
        box.append(options("Stellar mass", ["2.08 M☉", "1.4 M☉"], 0, (i) => { actions.click(); actions.set({ star: i ? "star14" : "heavy" }); }, "choices"));
        break;
      case "tables": {
        box.append(options("Example tables", ["Galton 1886", "PSR J0740+6620"], 0, (i) => { actions.click(); actions.leaveJourney(); store.useExampleTables(i ? "pulsar" : "galton"); }));
        const file = document.createElement("input");
        file.type = "file";
        file.accept = ".csv,.tsv,.json,.npz";
        file.id = "local-table";
        file.hidden = true;
        file.onchange = () => { if (file.files?.[0]) actions.load(file.files[0]); file.value = ""; };
        const choose = label("button", "Choose CSV, TSV, JSON or NPZ", "select-file");
        choose.onclick = () => file.click();
        box.append(file, choose);
        break;
      }
    }
    if (app.chamber === "pulsar" || app.chamber === "tables") {
      const check = document.createElement("input");
      check.type = "checkbox";
      check.id = "movement";
      check.onchange = () => { actions.click(); store.setCellMovement(check.checked); };
      const wrapper = label("label", "Allow motion inside cells", "checkbox");
      check.setAttribute("aria-label", "Let each value move inside its cell");
      wrapper.title = "Let each value move inside its cell";
      wrapper.prepend(check);
      box.append(wrapper);
    }
  }
  function mark(node: Element | null, index: number) {
    if (!node) return;
    (node as HTMLElement).style.setProperty("--index", String(index));
    node.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(index === i)));
  }
  const selected = app.chamber === "pulsar" ? PULSAR_STAGES.indexOf(app.pulsarStage)
    : app.chamber === "cosmology" ? slopes.indexOf(instrument.slope)
    : app.chamber === "qcd" ? Number(instrument.bracket === "variable")
    : app.userTables.status === "example" ? Number(app.tablesExample === "pulsar") : -1;
  mark(box.querySelector(".lever"), selected);
  mark(box.querySelector(".choices"), Number(instrument.star === "star14"));
  if (app.chamber === "cosmology") {
    el<HTMLSelectElement>("catalog").value = app.cosmoCatalog;
    el("research-status").hidden = !input.observations;
    box.querySelectorAll<HTMLButtonElement>(".lever button").forEach((b,i) => { b.disabled = i > 0 && !input.observations; });
  }
  if (app.chamber === "tables" || app.chamber === "pulsar") el<HTMLInputElement>("movement").checked = app.cellMovement;
}
