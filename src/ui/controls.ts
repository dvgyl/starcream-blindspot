import { COSMO_CATALOGS, PULSAR_STAGES } from "../app/state.ts";
import type { AppStore } from "../app/state.ts";
import type { FrameInput, Instrument } from "../app/instrument.ts";
import { el, label, text, titles } from "./presentation.ts";

export interface PanelActions {
  set(change: Partial<Instrument>): void;
  load(file: File): void;
  click(): void;
}

const catalogNames = { BAO: "BAO + CMB", Pantheon: "Pantheon+", Dovekie: "DES-Dovekie", Union: "Union3.1" };
const repairLabels = ["Released", "Restore dropped bins", "Preserve weight during transfer"];
const slopes = [0, 2, 1] as const;

export function advance(store: AppStore, input: FrameInput, actions: PanelActions, direction: number) {
  const cycle = <T>(list: readonly T[], value: T) => list[(list.indexOf(value) + list.length + direction) % list.length]!;
  switch (input.app.chamber) {
    case "pulsar": store.setPulsarStage(cycle(PULSAR_STAGES, input.app.pulsarStage)); break;
    case "cosmology": actions.set({ slope: cycle(slopes, input.instrument.slope) }); break;
    case "qcd": actions.set({ star: input.instrument.star === "heavy" ? "star14" : "heavy" }); break;
    case "tables": store.useExampleTables(input.app.tablesExample === "galton" ? "pulsar" : "galton"); break;
  }
  actions.click();
}

function options(name: string, labels: string[], selected: number, select: (index: number) => void, kind = "lever") {
  const box = label("div", "", kind);
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", name);
  box.style.setProperty("--index", String(selected));
  labels.forEach((title, index) => {
    const button = label("button", title);
    button.setAttribute("aria-pressed", String(index === selected));
    button.addEventListener("click", () => select(index));
    box.append(button);
  });
  return box;
}

function sentence(before: string, main: string, after: string) {
  const line = el("discovery");
  if (line.textContent !== before + main + after) line.replaceChildren(before, label("strong", main), after);
}

export function headline({ app, view }: FrameInput) {
  text(el("title"), titles[app.chamber]);
  const v = app.verdicts.primary;
  const result = v?.status === "done" && !app.imported && v.engines?.consensus !== "mismatch" ? v.result : undefined;
  switch (app.chamber) {
    case "pulsar": {
      text(el("kicker"), "PSR J0740+6620 · 500 bins");
      const amount = result?.display.unmatched_percent_lower;
      if (amount === undefined) sentence("", "How much weight can the two mass tables share?", "");
      else if (result?.verdict === "fits") sentence("", "All the weight can match", " when the transfer preserves each bin’s weight.");
      else sentence("At least ", amount + "%", " of the weight cannot match, even when values can move inside their cells.");
      break;
    }
    case "cosmology":
      text(el("kicker"), "DESI DR2 · " + catalogNames[app.cosmoCatalog]);
      sentence("Does a limit on the slope of the potential ", "change which model fits better", "?");
      break;
    case "qcd":
      text(el("kicker"), "Dense matter · Sound speed");
      sentence("Where must the ", "sound-speed limit", " fail inside a neutron star?");
      break;
    case "tables": {
      text(el("kicker"), app.userTables.status === "example" ? (app.tablesExample === "galton" ? "Galton · 1886" : "PSR J0740+6620") : "Local data");
      const amount = result?.display.unmatched_percent_lower;
      if (amount && view?.chamber === "tables") {
        if (result?.verdict === "fits") sentence("", "All the weight can match.", "");
        else sentence("At least ", amount.replace(/^(\d+\.\d\d).*$/, "$1") + "%", " of the weight cannot match between the tables.");
      } else sentence("Drop a ", "CSV or JSON file", " on the bench to check your own numbers.");
      break;
    }
  }
}

export function configure(store: AppStore, input: FrameInput, actions: PanelActions) {
  const { app, instrument } = input;
  const box = el("controls");
  const key = [app.chamber, app.userTables.status].join("-");
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren();
    const title = (name: string) => box.append(label("p", name, "legend"));
    switch (app.chamber) {
      case "pulsar":
        title("Repair lever");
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
        title("Smoothness lever");
        box.append(options("Smoothness lever", ["∞   No slope cap", "λ ≤ 2", "λ ≤ 1"], 0, (i) => { actions.click(); actions.set({ slope: slopes[i]! }); }));
        break;
      }
      case "qcd":
        title("Outer layers");
        box.append(options("Outer layers", ["Fixed soft crust", "Variable layers"], 0, (i) => { actions.click(); actions.set({ bracket: i ? "variable" : "fixed" }); }));
        box.append(options("Stellar mass", ["2.08 M☉", "1.4 M☉"], 0, (i) => { actions.click(); actions.set({ star: i ? "star14" : "heavy" }); }, "choices"));
        break;
      case "tables": {
        title("Example tables");
        box.append(options("Example tables", ["Galton 1886", "PSR J0740+6620"], 0, (i) => { actions.click(); store.useExampleTables(i ? "pulsar" : "galton"); }));
        const file = document.createElement("input");
        file.type = "file";
        file.accept = ".csv,.json";
        file.id = "local-table";
        file.hidden = true;
        file.onchange = () => { if (file.files?.[0]) actions.load(file.files[0]); file.value = ""; };
        const choose = label("button", "Choose CSV or JSON", "select-file");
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
      const wrapper = label("label", "Let each value move inside its cell", "checkbox");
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
  if (app.chamber === "cosmology") el<HTMLSelectElement>("catalog").value = app.cosmoCatalog;
  if (app.chamber === "tables" || app.chamber === "pulsar") el<HTMLInputElement>("movement").checked = app.cellMovement;
}
