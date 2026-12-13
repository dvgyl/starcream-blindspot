import type { FrameInput } from "./instrument.ts";
import { field, stellar } from "./observations.ts";

export type SeriesNames = readonly [blue: string, gold: string];

/** The words beside the main number. The 3D view and Flat view show the same readout. */
export interface Readout {
  /** Source of the numbers, shown above the instrument controls. */
  readonly context: string;
  readonly value: string;
  readonly description: string;
  readonly note: string;
  /** Legend for the blue and gold series. Undefined when the stage shows no pair of series. */
  readonly legend: SeriesNames | undefined;
  /** True when the difference is expected, so the page shows it without alarm colours. */
  readonly expected: boolean;
}

const PULSAR_SERIES = {
  released: "1D mass table",
  official: "From 2D table",
  repaired: "Reconstructed table",
} as const;

/** True for the built-in Galton example. Local files keep neutral mathematical wording. */
export function isGalton({ app }: FrameInput): boolean {
  return app.chamber === "tables" && app.userTables.status === "example" && app.tablesExample === "galton";
}

/** Names of the blue and gold series. The legend, inspection panel and Flat view use these names. */
export function seriesNames(input: FrameInput): SeriesNames | undefined {
  const { view, app } = input;
  if (view?.chamber === "pulsar") {
    return [PULSAR_SERIES.released, app.pulsarStage === "official" ? PULSAR_SERIES.official : PULSAR_SERIES.repaired];
  }
  if (view?.chamber !== "tables") return;
  if (app.userTables.status === "example" && app.tablesExample === "pulsar") return [PULSAR_SERIES.released, PULSAR_SERIES.official];
  if (!isGalton(input)) return view.labels;
  const [children, parents] = view.labels.map(name => name.replace(/ \(928(?: children)?\)$/, ""));
  return [children!, parents!];
}

export function readout(input: FrameInput): Readout {
  const { app, instrument: i } = input;
  const plain = (context: string, value: string, description = "", note = ""): Readout =>
    ({ context, value, description, note, legend: undefined, expected: false });
  if (app.chamber === "cosmology") {
    const f = field(input);
    const context = { BAO: "BAO + CMB", Pantheon: "Pantheon+", Union: "Union3.1", Dovekie: "DES-Dovekie" }[app.cosmoCatalog];
    if (!f) return plain(context, "Checking…");
    return plain(context, (f.mark < 0 ? "−" : "+") + Math.abs(f.mark).toFixed(2),
      f.capped ? "Difference in model fit · reference mark" : "Difference in model fit",
      "Negative values favour the field" + (f.extra ? " · Distance model · Separate AI audit" : ""));
  }
  if (app.chamber === "qcd") {
    const s = stellar(input);
    return s ? plain(i.bracket === "fixed" ? "Fixed crust" : "Variable layers", s.bracket.reductionPercent + "%", "Bracket reduction")
      : plain("Neutron star", "Checking…");
  }
  const tables = app.chamber === "tables";
  const local = app.userTables;
  const galton = isGalton(input);
  if (local.status === "choose" && tables) return plain(local.name, "Choose axis", "Select the matrix axis in Your tables.");
  if (local.status === "error" && tables) return plain("Your tables", "Check file", "Choose CSV, TSV, JSON or NPZ.");
  const pulsar = !tables || (local.status === "example" && !galton);
  const context = local.status !== "example" && tables ? local.name : galton ? "Galton · 1886" : "PSR J0740+6620 · Zenodo 4773599 (1,637 unique downloads)";
  const v = app.verdicts[i.common ? "detail" : "primary"];
  const result = v?.status === "done" && v.engines?.consensus !== "mismatch" ? v.result : undefined;
  const amount = result?.display[i.common ? "common_minimum_percent_lower" : "unmatched_percent_lower"];
  if (result === undefined || amount === undefined) return plain(context, "Checking…");
  const floored = amount.replace(/^(\d+\.\d\d).*$/, "$1");
  const value = result.verdict === "excluded" && floored === "0.00" ? "<0.01%" : floored + "%";
  const note = !pulsar || i.common ? "" : !tables && app.pulsarStage === "keep-dropped-bin"
    ? "Bins restored · 0.72% still cannot match · gold excess above 2.08 M☉ disappears (0.08 pp below 1D)"
    : !tables && app.pulsarStage === "mass-transfer"
    ? "Weight preserved · 0% unmatched · both tables agree"
    : "Above 2.08 M☉: 1D 49.73–50.66% vs 2D 54.57–55.71% (gap ≥ 3.91 pp)";
  const legend = i.common || input.journey?.board ? undefined : seriesNames(input);
  if (result.verdict === "fits") return { ...plain(context, "0%", "All weight matched", note), legend };
  if (i.common) return plain(context, value, "Common minimum", note);
  if (galton) {
    return { context, value, description: "Unmatched height counts", note: "Children and parent averages have different distributions.", legend, expected: true };
  }
  return { ...plain(context, value, "Share that cannot match", note), legend };
}
