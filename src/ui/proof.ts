import { field, millionths, OBSERVATIONS, auditStatus, stellar } from "../app/observations.ts";
import type { FrameInput } from "../app/instrument.ts";
import { isGalton, readout, seriesNames } from "../app/readout.ts";
import { SLOT_ROLES, SLOTS } from "../app/state.ts";
import type { AppStore, SlotName } from "../app/state.ts";
import { formatLower, formatUpper, fromInteger, mul, parseFractionString, toFractionString } from "../exact/rational.ts";
import { canonicalJson } from "../exact/digest.ts";
import { parityView, VERDICT_LABELS } from "../evidence/result.ts";
import type { VerdictState } from "../worker/client.ts";
import { WASM_SHA256 } from "../worker/wasm-pin.ts";
import { engineStrip, label } from "./presentation.ts";

/** Pulsar weight above 2.08 M☉ when each value can move inside its closed cell. */
export const PULSAR_TAIL = "Above 2.08 M☉, the 1D mass table allows 49.73–50.66% of the weight. The marginal from the 2D table allows 54.57–55.71%. The two released tables differ there by at least 3.91 percentage points. This gives no evidence against the published mass.";
export const GALTON_EXPECTED = "This difference is expected. Averages of two parents vary less than individual heights.";

const limit = "Someone who edits both a witness and its stored bounds can pass the arithmetic check alone; our pinned SHA-256 manifest catches altered files. Neither check proves that the underlying physics model or instrument calibration is true.";

export function action(name: string, run: () => void, className = "") {
  const button = document.createElement("button");
  button.textContent = name;
  button.className = className;
  button.onclick = run;
  return button;
}

function link(name: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.textContent = name;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function section(name: string, ...rows: (HTMLElement | string)[]) {
  const panel = label("section", "", "drawer-section");
  panel.append(label("h3", name), ...rows.map(row => typeof row === "string" ? label("p", row) : row));
  return panel;
}

function fold(title: string, ...nodes: HTMLElement[]) {
  const details = document.createElement("details");
  details.append(label("summary", title), ...nodes);
  return details;
}

export function reading(name: string, value: string) {
  const row = label("div","","value-row");
  row.append(label("span",name),label("code",value));
  return row;
}

export function engineCard(v: VerdictState | undefined, metadata?: string) {
  const box = label("section","","engine-card");
  const strip = label("div","","engine-strip");
  engineStrip(strip,v);
  if (v?.status !== "done") {
    box.append(label("p", v?.status === "failed" ? v.reason : v?.status === "checking" ? "Checking…" : "No result."));
    return box;
  }
  const e = v.engines;
  const result = label("div", "", "engine-result");
  result.dataset.verdict = v.result.verdict;
  result.append(label("strong",VERDICT_LABELS[v.result.verdict]),label("p",v.result.headline));
  box.append(result,strip);
  if (e) {
    if (e.consensus === "matched" && v.result.tampered && v.result.verdict === "check-failed") {
      box.append(label("p","Both engines detected the one-unit change."));
    } else if (e.message) box.append(label("p",e.message));
    const hashes = [reading("TS BigInt",e.tsDigest)];
    if (e.wasmDigest) hashes.push(reading("Rust WASM",e.wasmDigest),reading("Rust binary",WASM_SHA256));
    hashes.push(reading("Input",v.result.payloadDigest));
    if (metadata) hashes.push(label("p",metadata,"drawer-meta"));
    const title = "Engine details" + (e.wasmBytes ? " · "+e.wasmBytes.toLocaleString("en-US")+" bytes" : "");
    box.append(fold(title,label("p","The engines compare canonical bytes. The SHA-256 digests identify each result."),...hashes));
  }
  if (metadata && !e) box.append(label("p",metadata,"drawer-meta"));
  return box;
}

function download(source: string, kind: string) {
  const a = document.createElement("a");
  const blob = new Blob([source],{type:"application/json"});
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = "starcream-"+kind+".json";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
}

type Checked = Extract<VerdictState, {status:"done"}>;

export function exampleNote(input: FrameInput) {
  if (input.app.chamber !== "tables" || input.app.userTables.status !== "example") return "";
  return isGalton(input) ? GALTON_EXPECTED : "This gives no evidence against the published pulsar mass.";
}

export function thresholdSummary(values: Readonly<Record<string,string>>, labels: readonly string[] = ["Table A","Table B"]) {
  const percent = (key: string, upper = false) => {
    const value = mul(parseFractionString(values[key]!),fromInteger(100n));
    return (upper ? formatUpper : formatLower)(value,2);
  };
  return Object.keys(values).filter(k => k.startsWith("threshold_gap@")).map(key => {
    const t = key.slice("threshold_gap@".length);
    const range = (id: string) => percent("tail_"+id+"_lower@"+t)+"–"+percent("tail_"+id+"_upper@"+t,true)+"%";
    return "X ≥ "+t+": "+labels[0]+" allows "+range("a")+" · "+labels[1]+" allows "+range("b")+" · minimum gap ≥ "+percent(key)+" pp";
  });
}

export function refereeReport(v: Checked, digests: readonly string[] = [], context = "") {
  const {result:r,engines} = v;
  const agreement = engines?.consensus === "matched" ? "TS BigInt + Rust WASM agree."
    : engines?.consensus === "mismatch" ? "The engines disagree." : "Only TypeScript ran.";
  const fraction = r.values.unmatched_fraction;
  const labels = v.document ? JSON.parse(v.document).payload.labels : undefined;
  return [
    "## Starcream referee report",
    "**Verdict** "+VERDICT_LABELS[r.verdict]+". "+r.headline,
    ...(fraction ? [(() => {
      const pct = toFractionString(mul(parseFractionString(fraction),fromInteger(100n)));
      return pct.length <= 48
        ? "Exact share that cannot match: "+pct+"%."
        : "Lower bound on share that cannot match: ≥ "+(r.display.unmatched_percent_lower ?? "0")+"% (exact rational recorded in `starcream-transport.json`).";
    })()] : []),
    ...thresholdSummary(r.values,labels), agreement,
    ...digests.map((hash,i) => "Input "+(i+1)+" SHA-256: `"+hash+"`"),
    "Canonical input SHA-256: `"+r.payloadDigest+"`",
    ...(context ? [context] : []),
    "The check compares normalized weights in closed midpoint cells. It is not a statistical test. The arrays cannot identify production code.",
    "Download the proof. In its folder, run the following commands.",
    "```sh\ngit clone https://github.com/dvgyl/starcream-blindspot && cd starcream-blindspot && cp ../starcream-transport.json . && python3 python/verify_parity.py starcream-transport.json\n```",
  ].join("\n\n");
}

export function exportActions(host: HTMLElement, store: AppStore, input: FrameInput, slot: SlotName = "primary") {
  const v = input.app.verdicts[slot];
  const source = store.exportProof(slot);
  if (!source || v?.status !== "done") return;
  const row = label("div","","export-row");
  const save = action("Download proof",()=>download(source,v.result.kind),"save-proof");
  save.id = "download-proof";
  row.append(save);
  if (v.result.kind === "transport") {
    const local = input.app.userTables;
    const pulsar = input.app.chamber === "pulsar" || (local.status === "example" && input.app.tablesExample === "pulsar");
    const context = pulsar ? "PSR J0740+6620 · Zenodo 4773599 · " +
      (input.app.chamber === "pulsar" ? input.app.pulsarStage : "official") +
      ". This gives no evidence against the published mass."
      : isGalton(input) ? GALTON_EXPECTED : "";
    const report = refereeReport(v,input.app.chamber === "tables" ? local.digests : undefined,context);
    const copy = action("Copy referee report",async () => {
      try {
        await navigator.clipboard.writeText(report);
        copy.textContent = "✓ Report copied";
      } catch {
        const area = document.createElement("textarea");
        area.readOnly = true;
        area.value = report;
        area.setAttribute("aria-label","Referee report");
        row.after(area);
        area.select();
        copy.textContent = "Select and copy below";
        copy.disabled = true;
      }
    },"choose-button");
    copy.id = "copy-report";
    row.append(copy);
  }
  host.append(row);
}

function pulsarReplay() {
  const file = "PSRpy/bin/compute_Shapiro_pdfs.py";
  const source = (commit: string, lines: string) =>
    "https://github.com/emmanuelfonseca/PSRpy/blob/"+commit+"/"+file+"#L"+lines;
  return [
    "PSRpy assigns SDpdfs['pdf_M1'] = pdf_M1_m1cosi (line 1080 at commit f75f22fd71bb; line 1109 at 346496dc81fd). A comment at lines 883–884 (911–912 in 2025) describes M1 as “less smeared out in this space”. The 0% mismatch between pdf_M1 and pdf2D_M1COSI follows by construction. It provides no independent confirmation.",
    "The archive also contains pdf2D_M2M1. The README gives no warning about the difference. It tells users to run read_data.py, which is missing from all 17 files in Zenodo 4773599.",
    "The 25 March 2021 code predates the 19 May release. Line 881 averages densities with np.mean. Line 914 computes n_steps but never uses it. The half-open np.arange on line 915 omits the highest occupied M1 bin in each M2 row. Line 922 scales the peak with * 0.5.",
    "In the replay, this off-by-one defect omits 10.3–18.3% of pre-normalization grid weight (not probability lost directly, because each model is renormalized). Restoring the omitted bins reduces the mismatch from 4.16% to 0.72%, and conserving weight brings it to 0%.",
    "The replay reproduces the released GLS pdf2D_M2M1 tables within 5.7 × 10⁻¹⁷ in total variation. All 6 per-model files share the script's 23 metadata and PDF keys (PSR, massfunc, bestfit_*) and exact 0.5 peak (line 922); the 3 finalized GLS per-model files match lines 1079–1133 in exact insertion order (the 3 earlier noGLS files hold the same 23 keys in non-sequential dict order). Only the two ModelAveraged files omit per-model metadata because they were produced by Bayesian model averaging.",
    link("PSRpy · compute_Shapiro_pdfs.py · f75f22fd71bb · lines 881–922",source("f75f22fd71bb","881-L922")),
    link("25 March 2021 · pdf_M1 assignment · line 1080",source("f75f22fd71bb","1080")),
    link("6 June 2025 · 346496dc81fd · same pdf2D_M2M1 code · lines 895–960",source("346496dc81fd","895-L960")),
    link("6 June 2025 · pdf_M1 assignment · line 1109",source("346496dc81fd","1109")),
  ];
}

function research(input: FrameInput): HTMLElement[] {
  const { view } = input;
  if (!view) return [];
  switch (view.chamber) {
    case "pulsar": {
      const attribution = view.attribution;
      const panel = section("The two mass tables",
        "Blue glass shows the 1D mass table (pdf_M1). Gold glass shows the marginal from the 2D table (pdf2D_M2M1). After a repair step, gold shows the reconstructed table.",
        "Each blade is one bin. A closed cell includes the two midpoints next to its bin. Only cells that touch can exchange weight. The motion switch shows those limits. Both checks always use them.",
        "At the released cut, bins 233–457 (2.0735–2.4327 M☉, 225 bins in pdf2D_M2M1) can send weight only to bins 232–458; the complementary Transport cut on pdf_M1 selects 177 source bins against 179 destinations and certifies the exact same 4.1623859519% lower bound.",
        "The minimum for a common mixture of three timing models uses bins 229–457 (2.0671–2.4327 M☉) and 228–458. DMX3.0 attains that minimum.",
        ...pulsarReplay(),
        "In the offline audit, 67 of 96 pairs matched exactly. The four radius studies that we checked give no evidence of a radius error from this table.",
        PULSAR_TAIL);
      const sources = section("Source",attribution.creator,link(attribution.title,attribution.source),
        attribution.license,
        "Starcream summed and normalized the tables, reconstructed two transfers and compared the weights. The original archives are unchanged.");
      return [panel,sources];
    }
    case "cosmology": {
      const { catalog, extra, gate } = field(input)!;
      const event = section("Original browser certificate",
        "The live check uses the event constants and bounds the nuisance parameters. A nuisance parameter affects the fit but is outside the question under study.",
        "Gold shows w against redshift z. Blue shows potential V against the scalar field φ. Each curve uses its own vertical range. The two lights indicate the same history sample.",
        "The uncapped switch at z = "+gate.toFixed(3)+" has width 2 × 10⁻⁶ in ln(1 + z). The lens shows this switch. With a slope cap, the lens shows the smooth field near the same redshift.");
      if (catalog.id === "Pantheon") event.append(label("p","The original witness difference is −0.324236 against the best CPL fit found. The original lower bound is −0.446990. It leaves the sign open."));
      const sources = section("Sources",...view.dataSources.map(s=>link(s.name+" · "+s.citation,s.url)));
      if (!extra) return [event,sources];
      const interval = (a: readonly number[]) => "["+a.map(millionths).join(", ")+"]";
      const batch = section("Offline certificates", auditStatus,
        "The audit reproduced both capped Pantheon+ fields. None of 106 searches violated a slope bound. An independent parser found no gaps in the four CPL partitions.",
        "The dial uses the new records. The browser checks their file digest. It does not replay the new global proofs.",
        "The distance model uses a trilinear ruler grid and a fixed Gaussian constraint. The scalar density ratio at recombination is at most 10⁻⁷. The ruler grid omits scalar energy before recombination.",
        "CPL means the Chevallier–Polarski–Linder model. The search covers w₀ from −3 to 1 and wₐ from −8 to 4. Δχ² is the difference in model fit. A negative Δχ² favours the canonical field. A positive value favours CPL.",
        reading("CPL χ²",interval(extra.cpl)),reading("Uncapped witness χ² ≤",millionths(extra.witness)),
        reading("Witness upper minus CPL upper",millionths(extra.difference)),
        reading("Uncapped Δχ² ≤",millionths(extra.ceiling)),
        "The slope caps use reduced Planck units. The light arc marks the stored range. The needle points to a reference inside each capped interval. It does not locate the exact minimum.");
      for (const cap of [2,1] as const) {
        batch.append(reading("λ ≤ "+cap+" · χ²",interval(extra[cap].bounds)), reading("λ ≤ "+cap+" · Δχ²",interval(extra[cap].gap)));
      }
      if (catalog.id === "Pantheon") batch.append(label("p","The uncapped witness beats every CPL fit in the box by at least 0.159798 in χ². A switch within a redshift bin ends at z = 0.295. The model samples that point. DESI averages over a range of redshifts. For caps 2 and 1, the dial marks are +2.01 and +2.78. The lower bounds are +1.864994 and +2.646034."));
      batch.append(reading("Supplement SHA-256",OBSERVATIONS.sha256));
      return [event,batch,sources];
    }
    case "qcd": {
      const { bracket, radius } = stellar(input)!;
      const panel = section("Conditional bracket",view.statement,view.displayNote,
        "The left plate shows the chiral effective field theory pressure band and the equation of state. The right plate shows pressure against radius. The cut plane passes through the selected radius on the central axis.",
        "The color of the section encodes the sampled pressure, energy density and enclosed mass. The surface pattern illustrates the star. Both stars use one kilometre scale.",
        reading("Selected radius",radius.toFixed(6)+" km"),
        reading("Previous n* / nₛₐₜ",`[${bracket.previous.lo.toFixed(12)}, ${bracket.previous.hi}]`),
        reading("Stored n* / nₛₐₜ","["+bracket.bracketText.join(", ")+"]"),
        reading("Width reduction",bracket.reductionPercent+"%"),
        ...view.brackets.map(b=>b.caveat),link("Koehn et al. (2024) · Pressure band","https://arxiv.org/abs/2402.04172"));
      return [panel];
    }
    case "tables": {
      const [blue, gold] = seriesNames(input)!;
      const info = section("The table pair",view.title,view.question,
        "The blue and gold columns show "+blue+" and "+gold+". The display normalizes each column. Horizontal positions follow row order.");
      if (view.reading) info.append(label("p",view.reading));
      if (view.source) info.append(link(view.source.citation,view.source.url),label("p",view.source.licence));
      if (isGalton(input)) {
        info.append(label("p","The five children at 61.7 inches have no compatible mid-parent destination. The total unmatched share is 57/464, about 12.28%."));
        info.append(label("p","Galton multiplied female heights by 1.08 before he made the table. The mid-parent height is the mean of the two parent heights."));
      }
      return [info];
    }
  }
}

export function proofPage(host: HTMLElement, store: AppStore, input: FrameInput, slot: SlotName, trace: boolean, select: (slot: SlotName) => void) {
  const { app,view } = input;
  const v = app.verdicts[slot];
  if (app.chamber === "pulsar") {
    const choices = label("div","","slot-options");
    const names = { primary: "Transport", detail: "Mixture", fixture: "Stored cut" };
    for (const id of SLOTS) {
      const item = action(names[id],()=>select(id));
      item.setAttribute("aria-pressed",String(id===slot));
      choices.append(item);
    }
    host.append(choices);
  }
  if (trace) host.append(label("p",SLOT_ROLES[app.chamber][slot] ?? slot,"drawer-subtitle"));
  const card = engineCard(v,store.metadata(slot));
  if (readout(input).expected) card.dataset.tone = "expected";
  host.append(card);
  if (!trace && v?.status === "done" && !app.imported) {
    const note = exampleNote(input);
    if (note) host.append(label("p",note,"drawer-subtitle"));
    else if (app.chamber === "pulsar" && slot === "primary" && app.pulsarStage === "official") host.append(label("p",PULSAR_TAIL,"drawer-subtitle"));
  }
  if (v?.status === "done") {
    exportActions(host,store,input,slot);
    if (trace) {
      const steps = label("ol","","trace");
      for (const entry of v.result.trace) {
        const item = label("li","","trace-step");
        item.append(label("strong",(entry.ok ? "✓ " : "⚠ ")+entry.step),label("p",entry.detail));
        item.dataset.ok = String(entry.ok);
        steps.append(item);
      }
      host.append(section("Arithmetic trace",steps));
      if (v.engines) {
        host.append(section("Canonical result",label("pre",canonicalJson(parityView(v.result)))));
        if (v.engines.wasmValues && v.engines.consensus === "mismatch") {
          host.append(section("Rust values",label("pre",canonicalJson(v.engines.wasmValues))));
        }
      }
    } else {
      const values = Object.entries(v.result.values).map(([name,value])=>reading(name,value));
      host.append(fold("Exact values",...values));
    }
  }
  if (!trace) {
    const honesty = store.honesty();
    host.append(fold("Method and sources",section("Scope",honesty.scope),...research(input)));
    const caveats = new Set(honesty.required);
    if (view && "caveats" in view) for (const c of view.caveats) caveats.add(typeof c === "string" ? c : c.text);
    host.append(fold("Limits of the browser check",...[...caveats].map(c=>label("p",c))),
      fold("What this check cannot catch",label("p",limit)));
  }
}

const ARCHIVE_MATRIX: readonly [string, string, string, string, string][] = [
  ["ModelAveraged", "4.16%", "4.52%", "0.034%", "0% (9/9)"],
  ["DMX3.0", "3.63%", "3.94%", "0.035%", "0% (9/9)"],
  ["DMX6.5", "5.16%", "5.61%", "0.044%", "0% (9/9)"],
  ["DMXhybrid", "3.82%", "4.11%", "0.023%", "0% (8/9)*"],
];

function matrixTable() {
  const table = document.createElement("table");
  table.className = "matrix-table";
  const head = document.createElement("thead");
  const hrow = document.createElement("tr");
  for (const col of ["GLS archive", "M1/M2M1", "M2/M2M1", "M1/DIST", "Other 9"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = col;
    hrow.append(th);
  }
  head.append(hrow);
  const body = document.createElement("tbody");
  for (const [name, m1, m2, dist, rest] of ARCHIVE_MATRIX) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = name;
    tr.append(th);
    const cells: [string, string][] = [[m1, "large"], [m2, "large"], [dist, "small"], [rest, "zero"]];
    for (const [text, tier] of cells) {
      const td = document.createElement("td");
      td.dataset.tier = tier;
      td.textContent = text;
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(head, body);
  return table;
}

export function sweepPage(host: HTMLElement, input: FrameInput) {
  if (!input.observations) {
    host.append(label("p","The pinned sweep record is unavailable."));
    return;
  }
  const { records, m2 } = input.observations.sweep;
  const tally = (test: (status: string) => boolean) => records.filter(r=>test(r.status)).length;
  const full = tally(s=>s==="PASS");
  const structure = tally(s=>s==="PASS (structure only)");
  const findings = tally(s=>s==="FINDING");
  const noGrids = tally(s=>s.startsWith("NO-COMPARABLE-GRIDS"));
  const excluded = tally(s=>s.startsWith("EXCLUDED"));
  const noGls = m2.filter(m=>m.archive.includes(".noGLS.") && m.enclosure[0]>0).length;
  const average = m2.find(r=>r.archive.endsWith("6620.ModelAveraged.npz"))!;
  const share = (average.enclosure[0]/1e10).toFixed(2);
  const matrix = section("Archive consistency matrix (96 pairs)",
    "We checked 12 pairs in each of the 8 files in Zenodo 4773599. In 67 of 96 pairs, exactly 0% of the weight failed to match. Only pdf2D_M2M1 has a gap of 3.0–5.6%.",
    matrixTable(),
    "*DMXhybrid pdf_COSI vs pdf2D_DISTCOSI has 2.1 × 10⁻⁸% residue. The 4 exploratory noGLS archives show 3.01–4.33% on M1, 3.20–4.64% on M2, 0.014–0.016% on M1/DIST, and small 6.2 × 10⁻⁸%–1.8 × 10⁻⁵% residues on COSI/DISTCOSI (8/9 exact 0% among the other pairs). Table cells round to 2–3 significant digits while stage bounds floor downward (3.62% vs 3.63% for DMX3.0). Colour tiers (0%, <1%, ≥1%) are display groupings, not scientific limits.");
  const cause = section("PSRpy replay and risk of reuse",
    ...pulsarReplay(),
    "The README says that collaborators received the GLS grids for radius analysis. Riley (2021) and Salmi (2024) used moments consistent with pdf2D_M1COSI. Miller (2021) and Dittmann (2024) used independent Gaussian priors. We found no evidence that these studies used pdf2D_M2M1.",
    link("Fonseca et al. (2021) · Zenodo 4773599 · CC BY 4.0","https://zenodo.org/records/4773599"));
  const screen = section("40-record Zenodo prevalence screen",
    "We screened 21 pinned records and 19 follow-up records. Only 3 of 40 records (K = 3) release comparable paired 1D and 2D probability tables. One came from the pinned sweep and two from the follow-up.",
    reading("Zenodo 4773599 · PSR J0740+6620","3.0–5.6% (material)"),
    reading("Zenodo 12702685 · SK+T2K (120 pairs)","≤ 0.0161% (small residue)"),
    reading("Zenodo 23129899 · Zhao, Junjie (2026)","≤ 5.1 × 10⁻¹³ (pass)"),
    "Two independent exact solvers confirmed the SK+T2K residue offline (cause unknown). Both follow-up records (ROOT histograms and two-grid CSVs) were checked offline outside the browser's single-grid UI; all 19 follow-up IDs are listed in docs/SCREEN_40.md. Three comparable archives cannot establish how often this problem occurs across science.",
    link("SK+T2K joint oscillation release · Zenodo 12702685","https://zenodo.org/records/12702685"),
    link("Zhao, Junjie (2026) · Conformal scalar-tensor dark-sector release with Planck 2018 w–wa CSVs · Zenodo 23129899 · CC BY 4.0","https://zenodo.org/records/23129899"));
  const lead = section("The companion mass",
    "The pinned offline sweep checked the M2 marginal of the two-mass table against the released M2 distribution.",
    `About ${share}% cannot match in ModelAveraged. All ${noGls} noGLS archives also have unmatched weight.`,
    "The independent maximum-flow calculation returned the same rational result. The browser checks the summary file digest.",
    link("Fonseca et al. (2021) · Zenodo 4773599 · CC BY 4.0","https://zenodo.org/records/4773599"));
  lead.append(label("p","Unmatched share in units of 10⁻¹²"));
  for (const sample of m2) lead.append(reading(sample.archive.replace("gridPDFs.J0740+6620.","").replace(".npz",""),"["+sample.enclosure.join(", ")+"]"));
  const list = section("Pinned release sweep (21 records)",
    `The pinned sweep examined ${records.length} public records: ${full} full passes, ${structure} structure-only pass, ${findings} finding (Zenodo 4773599), ${noGrids} without comparable grids and ${excluded} excluded for a missing licence. The records include NICER, NANOGrav, GWTC-3 and equation-of-state data.`,
    "The 9 PASS records cover 1D kernel density estimates, quantile tables, sample weights and population curves. None supplies paired 1D and 2D grids. The hash below identifies only the pinned sweep summary.",
    reading("Source SHA-256 · sweep_summary.json",input.observations.sha256["sweep_summary.json"]!));
  for (const row of records) {
    const item = label("div","","record-row");
    item.append(label("strong",row.status),link(String(row.id)+" · "+row.title,"https://zenodo.org/records/"+row.id));
    list.append(item);
  }
  const offline = label("section","");
  offline.append(label("h3","Offline audit summary"),
    label("p","Run pnpm verify --audit-npz FILE.npz on any of the 8 Zenodo 4773599 archives (or your own .npz) to reproduce its consistency matrix."),matrix,cause,screen);
  host.append(offline,lead,list);
}
