/**
 * Display payloads for the visual layer: curves, grids, profiles and caveats.
 *
 * These views are for drawing only. They use binary64 numbers. Verdicts and
 * every number in a verdict come from the worker, never from these views.
 * Each parser reads one pinned event file. The store gives a view only after
 * the loader accepts the file bytes against the manifest pin.
 */
import type { CosmoCatalog, PulsarStage } from "../adapters/event-records.ts";

/** A column table as parallel number arrays, keyed by column name. */
export type Columns<K extends string> = Readonly<Record<K, readonly number[]>>;

export interface Interval {
  readonly lo: number;
  readonly hi: number;
}

// ---------------------------------------------------------------- chamber 1

export interface PulsarStageView {
  readonly id: PulsarStage;
  readonly label: string;
  /** Normalized weights on the M1 grid (sum 1). */
  readonly weights: readonly number[];
  /** Stored lower bound of the unmatched share, percent with 10 decimals (the live check recomputes it). */
  readonly storedUnmatchedPercent: string;
  /** Stored share at or above 2.08 solar masses, percent. */
  readonly tailAt208Percent: string;
}

export interface CutView {
  readonly sourceNodes: readonly [number, number];
  readonly destinationNodes: readonly [number, number];
  /** Masses of the first and last source node. */
  readonly source: Interval;
  /** Masses of the first and last destination node. */
  readonly destination: Interval;
}

export interface PulsarView {
  readonly chamber: "pulsar";
  readonly attribution: { readonly creator: string; readonly title: string; readonly source: string; readonly license: string };
  readonly unit: "solar mass";
  /** M1 grid nodes (500). */
  readonly grid: readonly number[];
  /** Closed midpoint cells: the interval inside which each node's weight may move. */
  readonly cells: { readonly lower: readonly number[]; readonly upper: readonly number[] };
  /** Released pdf_M1 of the model average, normalized. */
  readonly released: readonly number[];
  readonly stages: readonly PulsarStageView[];
  /** Per timing model: released pdf_M1 and the pdf2D_M2M1 marginal, both normalized. */
  readonly models: readonly { readonly name: string; readonly pdfM1: readonly number[]; readonly marginal: readonly number[] }[];
  readonly threshold: 2.08;
  readonly hallCut: CutView;
  readonly commonCut: CutView & { readonly attainedBy: string };
  readonly tamper: { readonly target: string; readonly delta: string; readonly expected: string };
  readonly caveats: readonly string[];
}

// ---------------------------------------------------------------- chamber 2

export type CosmoCurveColumn = "z" | "w" | "X_over_rho100" | "X_over_B" | "phi_over_Mpl" | "V_over_rho100";

export interface CosmoCatalogView {
  readonly id: CosmoCatalog;
  readonly label: string;
  /** Stored chi2 interval of the extremal non-phantom history (the live check re-proves the lower end). */
  readonly canonical: Interval;
  readonly lcdm: Interval;
  /** Upper bound on chi2 of the best CPL (w0-wa) fit. */
  readonly cplUpper: number;
  /** Lower bound on canonical chi2 minus best CPL chi2. */
  readonly gapLower: number;
  readonly cplW0Wa: readonly [number, number];
  readonly h0: number;
  /** Redshift intervals where the witness switches (very narrow). */
  readonly switchZ: readonly Interval[];
  /** Witness history, downsampled for display. */
  readonly curve: Columns<CosmoCurveColumn>;
}

export interface CosmoView {
  readonly chamber: "cosmology";
  readonly title: string;
  readonly catalogs: readonly CosmoCatalogView[];
  readonly caveats: readonly { readonly id: string; readonly text: string }[];
  readonly dataSources: readonly { readonly name: string; readonly url: string; readonly citation: string }[];
}

// ---------------------------------------------------------------- chamber 3

export type EosColumn = "n_over_nsat" | "P_MeV_fm3" | "eps_MeV_fm3";
export type ProfileColumn = "r_km" | "P_MeV_fm3" | "eps_MeV_fm3" | "m_Msun";

export interface QcdBracketView {
  readonly id: "fixed" | "variable";
  readonly label: string;
  /** Match density n* in units of the saturation density n_sat. */
  readonly previous: Interval;
  readonly bracket: Interval;
  /** The bracket as stated, for text. */
  readonly bracketText: readonly [string, string];
  readonly reductionPercent: string;
  readonly status: string;
  readonly caveat: string;
  readonly eos: Columns<EosColumn>;
  readonly profiles: { readonly heavy: Columns<ProfileColumn>; readonly star14: Columns<ProfileColumn> };
  readonly observables: { readonly heavyMass: number; readonly radius14Km: number; readonly lambda14: number };
}

export interface QcdView {
  readonly chamber: "qcd";
  readonly title: string;
  readonly statement: string;
  readonly brackets: readonly QcdBracketView[];
  /** Koehn et al. 2024 chiral-EFT pressure band: low and high edges, P in MeV/fm^3 against n/n_sat. */
  readonly band: { readonly low: Columns<"n_over_nsat" | "P_MeV_fm3">; readonly high: Columns<"n_over_nsat" | "P_MeV_fm3"> };
  readonly targetMass: number;
  readonly lambdaCap: number;
  readonly displayNote: string;
  readonly caveats: readonly string[];
}

// ---------------------------------------------------------------- chamber 4

export interface TablesView {
  readonly chamber: "tables";
  readonly title: string;
  readonly question: string;
  readonly unit: string;
  readonly labels: readonly [string, string];
  readonly x: readonly number[];
  /** Normalized weights (sum 1). */
  readonly a: readonly number[];
  readonly b: readonly number[];
  readonly cells: { readonly lower: readonly number[]; readonly upper: readonly number[] };
  readonly source: { readonly citation: string; readonly url: string; readonly licence: string } | undefined;
  readonly reading: string | undefined;
}

// ---------------------------------------------------------------- parsers

type Obj = Record<string, unknown>;

const decoder = new TextDecoder("utf-8", { fatal: true });
const parse = (bytes: Uint8Array): Obj => JSON.parse(decoder.decode(bytes)) as Obj;
const o = (v: unknown): Obj => v as Obj;
const s = (v: unknown): string => String(v);
const n = (v: unknown): number => Number(v);
const nums = (v: unknown): number[] => (v as unknown[]).map(n);
const interval = (v: unknown): Interval => {
  const [lo, hi] = nums(v);
  return { lo: lo!, hi: hi! };
};

function normalize(w: readonly number[]): number[] {
  const total = w.reduce((a, b) => a + b, 0);
  return total > 0 ? w.map((x) => x / total) : w.slice();
}

/** {denominator, numerators} -> normalized weights. The common denominator cancels. */
const vector = (v: unknown): number[] => normalize(nums(o(v).numerators));

export function midpointCells(x: readonly number[]): { lower: number[]; upper: number[] } {
  const mids = x.slice(1).map((v, i) => x[i]! / 2 + v / 2);
  return { lower: [x[0]!, ...mids], upper: [...mids, x[x.length - 1]!] };
}

function columns<K extends string>(table: unknown): Columns<K> {
  const t = o(table);
  const names = t.columns as K[];
  const rows = t.rows as unknown[][];
  return Object.fromEntries(names.map((name, i) => [name, rows.map((r) => n(r[i]))])) as unknown as Columns<K>;
}

function pairColumns(rows: unknown): Columns<"n_over_nsat" | "P_MeV_fm3"> {
  const r = rows as unknown[][];
  return { n_over_nsat: r.map((x) => n(x[0])), P_MeV_fm3: r.map((x) => n(x[1])) };
}

export function pulsarView(bytes: Uint8Array): PulsarView {
  const r = parse(bytes);
  const grid = nums(o(r.grid).numerators).map((v) => v / n(o(r.grid).denominator));
  const models = o(r.models);
  const repairs = o(r.repairs);
  const stageWeights: Record<PulsarStage, number[]> = {
    official: vector(o(models.ModelAveraged).pdf2D_M2M1_marginal),
    "keep-dropped-bin": normalize(nums(repairs.keep_dropped_bin)),
    "mass-transfer": normalize(nums(repairs.mass_transfer)),
  };
  const cut = (v: Obj): CutView => {
    const src = nums(v.source_nodes) as [number, number];
    const dst = nums(v.destination_nodes) as [number, number];
    return { sourceNodes: src, destinationNodes: dst, source: { lo: grid[src[0]]!, hi: grid[src[1]]! }, destination: { lo: grid[dst[0]]!, hi: grid[dst[1]]! } };
  };
  const attribution = o(r.attribution);
  const tamper = o(r.tamper);
  return {
    chamber: "pulsar",
    attribution: { creator: s(attribution.creator), title: s(attribution.title), source: s(attribution.source), license: s(attribution.license) },
    unit: "solar mass",
    grid,
    cells: midpointCells(grid),
    released: vector(o(models.ModelAveraged).pdf_M1),
    stages: (r.stages as Obj[]).map((st) => {
      const id = s(st.id) as PulsarStage;
      const scaled = BigInt(s(st.unmatched_lower_1e12));
      const text = scaled.toString().padStart(11, "0");
      return { id, label: s(st.label), weights: stageWeights[id], storedUnmatchedPercent: `${text.slice(0, -10)}.${text.slice(-10)}`, tailAt208Percent: s(st["tail_at_2.08_percent"]) };
    }),
    models: ["DMX3.0", "DMX6.5", "DMXhybrid"].map((name) => ({ name, pdfM1: vector(o(models[name]).pdf_M1), marginal: vector(o(models[name]).pdf2D_M2M1_marginal) })),
    threshold: 2.08,
    hallCut: cut(o(r.hall_cut)),
    commonCut: { ...cut(o(r.common_cut)), attainedBy: s(o(r.common_cut).attained_by) },
    tamper: { target: s(tamper.target), delta: s(tamper.delta), expected: s(tamper.expected) },
    caveats: (r.caveats as unknown[]).map(s),
  };
}

export function cosmoView(bytes: Uint8Array): CosmoView {
  const r = parse(bytes);
  const millionths = (v: unknown): number => n(v) / 1e6;
  return {
    chamber: "cosmology",
    title: s(r.title),
    catalogs: (r.catalogs as Obj[]).map((c) => {
      const w = o(c.witness);
      const sw = o(w.switch);
      const lc = o(w.LCDM);
      return {
        id: s(c.id) as CosmoCatalog,
        label: s(c.label),
        canonical: { lo: millionths(sw.lower_1e6), hi: millionths(sw.upper_1e6) },
        lcdm: { lo: millionths(lc.lower_1e6), hi: millionths(lc.upper_1e6) },
        cplUpper: millionths(c.cpl_upper_1e6),
        gapLower: millionths(c.claimed_gap_lower_1e6),
        cplW0Wa: nums(c.cpl_w0_wa) as unknown as readonly [number, number],
        h0: n(c.H0),
        switchZ: (c.switch_intervals_z as unknown[]).map(interval),
        curve: columns<CosmoCurveColumn>(c.curve),
      };
    }),
    caveats: (r.caveats as Obj[]).map((c) => ({ id: s(c.id), text: s(c.text) })),
    dataSources: (r.data_sources as Obj[]).map((d) => ({ name: s(d.name), url: s(d.url), citation: s(d.citation) })),
  };
}

export function qcdView(bytes: Uint8Array): QcdView {
  const r = parse(bytes);
  const eos = o(r.eos_curves);
  const profiles = o(r.radial_profiles);
  const observables = o(r.observables);
  const band = o(r.pressure_band);
  const test = o(r.test_mass);
  return {
    chamber: "qcd",
    title: s(r.title),
    statement: s(r.statement),
    brackets: (r.brackets as Obj[]).map((b) => {
      const id = s(b.id) as "fixed" | "variable";
      const p = o(profiles[id]);
      const obs = o(observables[id]);
      const text = (b.bracket as unknown[]).map(s) as [string, string];
      return {
        id,
        label: s(b.label),
        previous: interval(b.previous),
        bracket: interval(b.bracket),
        bracketText: text,
        reductionPercent: s(b.claimed_reduction_percent),
        status: s(b.status),
        caveat: s(b.caveat),
        eos: columns<EosColumn>(eos[id]),
        profiles: { heavy: columns<ProfileColumn>(p.heavy), star14: columns<ProfileColumn>(p.star_1_4) },
        observables: { heavyMass: n(obs.M_heavy_Msun), radius14Km: n(obs.R_1_4_km), lambda14: n(obs.Lambda_1_4) },
      };
    }),
    band: { low: pairColumns(band.low), high: pairColumns(band.high) },
    targetMass: n(test.target),
    lambdaCap: n(test.lambda_cap),
    displayNote: s(r.display_note),
    caveats: (r.caveats as unknown[]).map(s),
  };
}

/** The built-in table pair (Galton 1886). */
export function tablePairView(bytes: Uint8Array): TablesView {
  const r = parse(bytes);
  const x = nums(r.x);
  const src = o(r.source);
  return {
    chamber: "tables",
    title: s(r.title),
    question: s(r.question),
    unit: s(r.unit),
    labels: (r.labels as unknown[]).map(s) as unknown as readonly [string, string],
    x,
    a: normalize(nums(r.a)),
    b: normalize(nums(r.b)),
    cells: midpointCells(x),
    source: { citation: s(src.citation), url: s(src.data_url), licence: s(src.licence) },
    reading: s(r.reading),
  };
}

/** The pulsar tables as a plain table pair (chamber 4 example): released pdf_M1 against the released marginal. */
export function pulsarTablesView(bytes: Uint8Array): TablesView {
  const p = pulsarView(bytes);
  const official = p.stages.find((st) => st.id === "official")!;
  return {
    chamber: "tables",
    title: "PSR J0740+6620 mass tables (Zenodo 4773599)",
    question: "Can the released pdf_M1 match the M1 marginal of the released pdf2D_M2M1 if every weight may move anywhere inside its closed midpoint cell?",
    unit: p.unit,
    labels: ["pdf_M1 (released)", official.label],
    x: p.grid,
    a: p.released,
    b: official.weights,
    cells: p.cells,
    source: { citation: `${p.attribution.creator}. ${p.attribution.title}`, url: p.attribution.source, licence: p.attribution.license },
    reading: undefined,
  };
}

/** A user table pair, from the StarcreamEvidence/v1 document that the store built for it. */
export function userTablesView(document: Uint8Array, name: string): TablesView {
  const payload = o(parse(document).payload);
  const x = (payload.x as unknown[]).map(fractionToNumber);
  const labels = (payload.labels as unknown[] | undefined)?.map(s) ?? ["Table A", "Table B"];
  return {
    chamber: "tables",
    title: name,
    question: "Can table A match table B if every weight may move anywhere inside its closed midpoint cell?",
    unit: payload.unit === undefined ? "" : s(payload.unit),
    labels: [labels[0]!, labels[1]!],
    x,
    a: relativeWeights(payload.a as unknown[]),
    b: relativeWeights(payload.b as unknown[]),
    cells: midpointCells(x),
    source: undefined,
    reading: undefined,
  };
}

function fractionToNumber(v: unknown): number {
  const text = s(v);
  const slash = text.indexOf("/");
  return slash < 0 ? Number(text) : Number(text.slice(0, slash)) / Number(text.slice(slash + 1));
}

/** If the original units exceed binary64, move the decimal point in every
 * weight by the same amount. This affects only the relative drawing heights. */
function relativeWeights(values: unknown[]): number[] {
  const direct = values.map(fractionToNumber);
  const total = direct.reduce((sum, v) => sum + v, 0);
  if (total > 0 && Number.isFinite(total)) return normalize(direct);
  const parts = values.map(v => {
    const [number, power = "0"] = String(v).split(/[Ee]/);
    const [whole, decimal = ""] = number!.replace(/^[+-]/, "").split(".");
    const digits = whole! + decimal;
    const leading = digits.search(/[1-9]/);
    const exponent = leading < 0 ? -Infinity : Number(power) + whole!.length - leading - 1;
    return { exponent, coefficient: Number(digits.slice(leading,leading+1) + "." + digits.slice(leading+1,leading+16)) };
  });
  const peak = Math.max(...parts.map(p => p.exponent));
  return normalize(parts.map(p => p.exponent === -Infinity ? 0 : p.coefficient * 10 ** (p.exponent-peak)));
}
