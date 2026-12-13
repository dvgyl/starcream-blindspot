import "./workbench.css";
import type { FrameInput } from "../app/instrument.ts";
import { createAppStore } from "../app/state.ts";
import type { AppStore, SlotName } from "../app/state.ts";
import { MAX_DOCUMENT_BYTES } from "../evidence/document.ts";
import { browserWorkerFactory, VerifyClient } from "../worker/client.ts";
import type { PanelActions } from "./controls.ts";
import type { MatrixAxis } from "../adapters/npz.ts";
import { isGalton, seriesNames } from "../app/readout.ts";
import { exampleNote, exportActions, thresholdSummary, action, engineCard, proofPage, reading, sweepPage } from "./proof.ts";
import { activeSlot, control, el, label } from "./presentation.ts";

type Tab = "proof" | "trace" | "sweep" | "drop";
const tabs = [["proof","Result"],["trace","Trace"],["sweep","Sweep"],["drop","Your tables"]] as const;

function chooser(id: string, name: string, run: (file: File) => void, accept = ".csv,.tsv,.json,.npz") {
  const file = document.createElement("input");
  file.id = id;
  file.type = "file";
  file.accept = accept;
  file.hidden = true;
  file.onchange = () => {
    const f = file.files?.[0];
    file.value = "";
    if (f) run(f);
  };
  const box = label("div","","file-control");
  box.append(file,action(name,()=>file.click(),"choose-button"));
  return box;
}

function compare(host: HTMLElement, proof: AppStore) {
  const { imported, verdicts } = proof.getState();
  host.replaceChildren();
  if (!imported) return;
  const v = verdicts.primary;
  host.append(label("h3",imported.name));
  if (!v || v.status === "checking") {
    host.append(label("p","Checking…"));
    return;
  }
  const claim = imported.comparison;
  if (v.status === "done") {
    host.append(reading("Claimed",claim?.claimedVerdict ?? "No verdict"));
    if (v.engines) {
      host.append(reading("TS BigInt",v.engines.tsVerdict),reading("Rust WASM",v.engines.wasmVerdict ?? "Unavailable"));
      if (claim?.claimedVerdict) {
        const matched = v.engines.consensus !== "mismatch" && claim.verdictMatches && !claim.differingValues.length;
        const status = label("p",matched ? "✓ The claim agrees with the check." : "⚠ The claim and the check differ.","claim-status");
        status.dataset.matches = String(matched);
        host.append(status);
      }
      if (claim?.differingValues.length) host.append(reading("Changed values",claim.differingValues.join(", ")));
    }
  }
  host.append(engineCard(v,proof.metadata()));
}

export function drawer(store: AppStore, frame: () => FrameInput, actions: PanelActions) {
  const dialog = el<HTMLDialogElement>("workbench");
  const body = el("proof-content");
  const strip = label("div","","tab-strip");
  strip.setAttribute("role","tablist");
  strip.setAttribute("aria-label","Workbench");
  dialog.insertBefore(strip, body);
  const recheck = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory) });
  let page: Tab = "proof";
  let selected: SlotName = "primary";
  let fileTicket = 0;
  let error = "";
  let opening = false;

  function showRecheck() {
    const area = document.getElementById("comparison");
    if (!area) return;
    if (error) area.replaceChildren(label("p",error));
    else if (opening) area.replaceChildren(label("p","Checking…"));
    else compare(area,recheck);
  }
  recheck.subscribe(showRecheck);
  async function reimport(file: File) {
    const ticket = ++fileTicket;
    error = "";
    opening = true;
    showRecheck();
    try {
      if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Choose a proof of 32 MiB or less.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (ticket !== fileTicket) return;
      opening = false;
      recheck.importProof(file.name,bytes);
    } catch (e) {
      if (ticket !== fileTicket) return;
      opening = false;
      error = e instanceof Error ? e.message : "Cannot read this proof.";
      showRecheck();
    }
  }

  const template = "x,Table A,Table B\n1,3,0\n2,0,1\n3,1,3\n";
  let file: File | undefined;
  let matrix: File | undefined;
  let columns: number[] | undefined;
  let matrixMode = false;
  let paste = false;
  let draft = "", joint = "", threshold = "";
  let timer = 0;
  let lastImport: ReturnType<AppStore["getState"]>["userTables"] | undefined;
  const csv = (text: string, name = "Pasted.csv") => new File([text],name,{ type:"text/csv" });

  function submit(pair = 0, axis?: MatrixAxis) {
    if (!file) return;
    window.clearTimeout(timer);
    store.readUserFile({file, matrixMode, pair, ...(axis && {axis}), ...(matrixMode && matrix && {matrix}), ...(columns && {columns}),
      ...(threshold.trim() && {thresholds:[threshold.trim()]})});
  }

  function openTables() {
    choose("drop");
    if (!dialog.open) dialog.showModal();
    control("tab-drop").focus({preventScroll:true});
  }

  function read(next: File) {
    if (matrixMode && file && !matrix && !/\.(json|npz)$/i.test(next.name)) matrix = next;
    else {
      file = next;
      threshold = "";
      columns = undefined;
      if (!matrixMode || matrix && file && lastImport?.status === "loaded" || /\.(json|npz)$/i.test(next.name)) {
        matrixMode = false;
        matrix = undefined;
      }
    }
    draft = joint = "";
    paste = false;
    submit();
    openTables();
  }

  function dropPage(input: FrameInput) {
    const { userTables: local, verdicts } = input.app;
    const tables = input.app.chamber === "tables";
    const v = tables ? verdicts.primary : undefined;
    const changed = tables && lastImport !== local;
    if (tables) lastImport = local;
    if (changed && local.matrixFirst && file) {
      matrix = file;
      file = undefined;
      matrixMode = true;
    }
    if (changed && local.needsMatrix) matrixMode = true;
    if (changed && local.status === "example") {
      threshold = local.threshold ?? (input.app.tablesExample === "pulsar" ? "2.08" : "");
      file = matrix = columns = undefined;
      matrixMode = false;
    }
    if (changed && local.npz) file = local.npz.file;
    if (changed && local.status === "loaded" && local.npz) {
      threshold = JSON.parse(new TextDecoder().decode(local.document)).payload.thresholds?.[0] ?? "";
    }
    const box = label("section","","drop-zone");
    box.id = "drop-zone";
    const prompt = matrixMode ? !file ? "Add the 1D table (X, weight)" : "Add the 2D matrix (Y × X)" : "Drop CSV, TSV, JSON or NPZ";
    box.append(label("h3",prompt),label("p","Stays on this device · Text ≤ 2 MiB · NPZ ≤ 32 MiB"));
    const tools = label("div","","file-tools");
    const toggle = action("Paste CSV / TSV",()=>{ paste = !paste; paint(); if (paste) el("paste-table").focus(); },"choose-button");
    toggle.setAttribute("aria-expanded",String(paste));
    tools.append(chooser("drawer-table","Choose file",actions.load),toggle);
    box.append(tools);
    const mode = document.createElement("input");
    mode.type = "checkbox";
    mode.checked = matrixMode;
    mode.onchange = () => {
      matrixMode = mode.checked;
      window.clearTimeout(timer);
      matrix = undefined;
      file = undefined;
      columns = undefined;
      paste = matrixMode;
      draft = joint = "";
      paint();
    };
    const switcher = label("label","Marginalize 2D table","matrix-toggle");
    switcher.prepend(mode);
    const link = document.createElement("a");
    link.href = "data:text/csv;charset=utf-8,"+encodeURIComponent(template);
    link.download = "starcream-template.csv";
    link.textContent = "Download CSV template";
    const extras = label("div","","file-tools");
    extras.append(switcher,link);
    box.append(extras);
    if (matrixMode) {
      box.append(label("p","Use X values across the top and Y values down the left. The check sums each column exactly."));
      if (file || matrix) box.append(label("p","1D: "+(file?.name ?? "Choose file")+" · 2D: "+(matrix?.name ?? "Choose file")));
    }
    if (paste) {
      const area = (id: string, value: string, placeholder: string, update: (value:string)=>void) => {
        const field = document.createElement("textarea");
        field.id = id;
        field.value = value;
        field.placeholder = placeholder;
        field.setAttribute("aria-label",id === "paste-table" ? "Paste table" : "Paste 2D matrix");
        field.oninput = () => update(field.value);
        box.append(field);
      };
      area("paste-table",draft,matrixMode ? file?.name ?? "x,A\n1,3\n2,1" : template,t => draft=t);
      if (matrixMode) area("paste-matrix",joint,"Y,1,2\n0,1,1\n1,2,0",t=>joint=t);
      box.append(action("Check pasted data",()=>{
        if (matrixMode && joint.trim()) matrix = csv(joint,"Matrix.csv");
        if (draft.trim()) file = csv(draft);
        if (!draft.trim() && !(matrixMode && joint.trim())) { el("paste-table").focus(); return; }
        if (!file) { paint(); return; }
        columns = undefined;
        paste = false;
        if (frame().journey?.step !== 4) actions.leaveJourney();
        submit();
      },"choose-button"));
    }
    body.append(box);
    const examples = label("div","","sample-buttons");
    for (const name of ["pulsar","galton","hand"] as const) {
      const title = {pulsar:"PSR J0740+6620",galton:"Galton 1886 (expected difference)",hand:"3-row hand check"}[name];
      const b = action(title, () => {
        actions.click();
        if (frame().journey?.step !== 4) actions.leaveJourney();
        actions.set({ inspecting:false, common:false, probe: name === "pulsar" ? 233/499 : 0 });
        window.clearTimeout(timer);
        file = matrix = columns = undefined;
        matrixMode = paste = false;
        draft = joint = "";
        threshold = name === "pulsar" ? "2.08" : name === "hand" ? "2" : "";
        if (name === "hand") { file = csv(template,"Hand check.csv"); submit(); }
        else store.useExampleTables(name);
      });
      b.setAttribute("aria-pressed",String(tables && local.status === "example" && input.app.tablesExample === name));
      examples.append(b);
    }
    body.append(examples);
    if (tables && local.columns) {
      const pickers = label("div","","column-pickers");
      const choices = local.columns;
      columns ??= choices.slice(0,3).map(c=>c.index);
      ["Grid X","Table A","Table B"].forEach((title,i) => {
        const item = label("label",title);
        const select = document.createElement("select");
        select.id = "column-"+i;
        for (const c of choices) select.append(new Option(c.name,String(c.index)));
        select.value = String(columns![i]);
        select.onchange = () => {
          const next = Number(select.value), other = columns!.indexOf(next);
          if (other >= 0) columns![other] = columns![i]!;
          columns![i] = next;
          submit();
        };
        item.append(select);
        pickers.append(item);
      });
      body.append(pickers);
    }
    if (tables && local.npz && !matrixMode) {
      const {pairs,index,axis,file:archive} = local.npz;
      const pair = pairs[index]!;
      const pickers = label("div","","column-pickers npz-pickers");
      const item = label("label","Pair");
      const select = document.createElement("select");
      select.id = "npz-pair";
      for (const [i,p] of pairs.entries()) {
        const left = p.pulsar ? p.x : (p.x || "Index")+" · "+p.a;
        select.append(new Option(left+" vs "+p.b,String(i)));
      }
      select.value = String(index);
      select.onchange = () => {
        threshold = "";
        file = archive;
        submit(Number(select.value));
      };
      item.append(select);
      pickers.append(item);
      if (pair.axis === "choose") {
        const axisLabel = label("label","Matrix axis");
        const axes = document.createElement("select");
        axes.id = "matrix-axis";
        const prompt = new Option("Choose the X axis","");
        prompt.disabled = true;
        axes.append(prompt,new Option("Rows = X (np.histogram2d)","rows"),new Option("Columns = X","columns"));
        axes.value = axis ?? "";
        axes.onchange = () => { file = archive; submit(index,axes.value as MatrixAxis); };
        axisLabel.append(axes);
        pickers.append(axisLabel);
      }
      body.append(pickers);
    }
    const question = label("label","Threshold question (e.g. X ≥ 2.08)","threshold");
    const field = document.createElement("input");
    field.id = "threshold";
    field.placeholder = "Optional";
    field.disabled = tables && (local.status === "reading" || local.status === "choose" || v?.status === "checking" && local.status === "example");
    field.value = threshold;
    field.inputMode = "decimal";
    const ask = () => {
      if (!dialog.open || page !== "drop" || store.getState().chamber !== "tables") return;
      try {
        if (local.status === "error" && file) submit(local.npz?.index,local.npz?.axis);
        else store.queryThreshold(threshold.trim());
      }
      catch { field.setCustomValidity("Enter a decimal value, such as 2.08."); field.reportValidity(); }
    };
    field.oninput = () => {
      body.querySelectorAll(".tail-result,.export-row").forEach(n => n.remove());
      threshold = field.value;
      field.setCustomValidity("");
      window.clearTimeout(timer);
      timer = window.setTimeout(ask,350);
    };
    field.onkeydown = e => { if (e.key === "Enter") { window.clearTimeout(timer); ask(); } };
    question.append(field);
    body.append(question);
    if (tables) {
      if (local.status === "error") body.append(label("p",local.message,"file-error"));
      else if (local.status === "choose") body.append(label("p","Select the X axis of this square matrix to start the check."));
      else if (local.status === "reading") body.append(label("p","Reading the table…"));
      else {
        if (local.status === "loaded") body.append(label("h3",local.name));
        if (v?.status === "done" && v.engines?.consensus !== "mismatch") {
          for (const line of thresholdSummary(v.result.values,seriesNames(input))) body.append(label("p",line,"tail-result"));
        }
        const result = engineCard(v,store.metadata());
        if (isGalton(input)) result.dataset.tone = "expected";
        body.append(result);
        const note = exampleNote(input);
        if (note) body.append(label("p",note,"drawer-subtitle"));
        exportActions(body,store,input);
      }
    }
    const sample = document.createElement("details");
    sample.append(label("summary","Table format"),
      label("p","Use up to 5,000 increasing X values and two nonnegative weight columns with positive totals. Use commas, tabs or semicolons. Start comments with #."),
      label("pre",template),
      label("p","NPZ accepts 32-bit and 64-bit integers and floats. Include an increasing grid named x and two weight vectors, or one vector and a matrix. For a square matrix, select the X axis unless the array name specifies it. A single vector with a matrix uses zero-based indices."),
      label("pre",'{"unit":"cm","x":[1,2,3],"a":[3,0,1],"b":[0,1,3]}'));
    const other = label("section","","drawer-section");
    other.id = "proof-drop";
    const result = label("div","","comparison");
    result.id = "comparison";
    result.setAttribute("aria-live","polite");
    other.append(label("h3","Re-check exported proof"), label("p","Drop a proof here. The engines recompute the result and compare it with the claim."),
      chooser("proof-file","Choose proof JSON",reimport,".json"), result);
    body.append(sample,other);
    showRecheck();
  }

  function paint(input = frame()) {
    const prior = body.scrollTop;
    const focus = body.contains(document.activeElement) && document.activeElement?.id;
    if (input.app.chamber !== "pulsar") selected = "primary";
    body.replaceChildren();
    if (page === "sweep") sweepPage(body,input);
    else if (page === "drop") dropPage(input);
    else proofPage(body,store,input,selected,page==="trace",(slot) => {
      selected = slot;
      paint();
      body.querySelector<HTMLButtonElement>(".slot-options [aria-pressed=true]")?.focus({ preventScroll:true });
    });
    if (focus) document.getElementById(focus)?.focus({preventScroll:true});
    body.scrollTop = prior;
  }

  function choose(tab: Tab) {
    page = tab;
    for (const item of strip.querySelectorAll("button")) {
      const active = item.dataset.page === page;
      item.setAttribute("aria-selected", String(active));
      item.tabIndex = active ? 0 : -1;
    }
    body.setAttribute("role","tabpanel");
    body.setAttribute("aria-labelledby","tab-"+tab);
    body.tabIndex = 0;
    paint();
    body.scrollTop = 0;
  }

  for (const [id,name] of tabs) {
    const tab = action(name,()=>{ actions.click(); choose(id); });
    tab.id = "tab-"+id;
    tab.dataset.page = id;
    tab.setAttribute("role","tab");
    tab.setAttribute("aria-controls","proof-content");
    tab.onkeydown = e => {
      if (!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
      e.preventDefault();
      const index = tabs.findIndex(([tab])=>tab===page);
      const i = e.key === "Home" ? 0 : e.key === "End" ? tabs.length-1 : (index+tabs.length+(e.key==="ArrowLeft"?-1:1))%tabs.length;
      choose(tabs[i]![0]);
      control("tab-"+page).focus();
    };
    strip.append(tab);
  }
  control("open-sweep").onclick = () => {
    actions.click();
    choose("sweep");
    dialog.showModal();
    control("tab-sweep").focus({preventScroll:true});
  };
  control("open-proof").onclick = () => {
    actions.click();
    const input = frame();
    selected = activeSlot(input);
    choose(["error","choose"].includes(input.app.userTables.status) && input.app.chamber === "tables" ? "drop" : "proof");
    dialog.showModal();
    control("tab-"+page).focus({preventScroll:true});
  };
  dialog.onclose = () => window.clearTimeout(timer);
  control("close-proof").onclick = () => dialog.close();
  dialog.addEventListener("click",e => {
    if (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left) dialog.close();
  });

  const root = document.documentElement;
  function drag(event: DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    root.dataset.drop = dialog.open ? (event.target instanceof Element && event.target.closest("#proof-drop") ? "proof" : "drawer") : "stage";
  }
  window.addEventListener("dragenter",drag);
  window.addEventListener("dragover",drag);
  window.addEventListener("dragleave",e => { if (!e.relatedTarget) delete root.dataset.drop; });
  window.addEventListener("dragend",()=>{delete root.dataset.drop;});
  window.addEventListener("drop",e=>{
    const file = e.dataTransfer?.files[0];
    const proof = root.dataset.drop === "proof" || (e.target instanceof Element && e.target.closest("#proof-drop"));
    delete root.dataset.drop;
    if (!file) return;
    e.preventDefault();
    if (dialog.open && page !== "drop") choose("drop");
    if (proof) void reimport(file);
    else actions.load(file);
  });
  return { read, openTables, update(input: FrameInput) { if (dialog.open) paint(input); } };
}
