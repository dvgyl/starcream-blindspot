import "./workbench.css";
import type { FrameInput } from "../app/instrument.ts";
import { createAppStore } from "../app/state.ts";
import type { AppStore, SlotName } from "../app/state.ts";
import { MAX_DOCUMENT_BYTES } from "../evidence/document.ts";
import { browserWorkerFactory, VerifyClient } from "../worker/client.ts";
import type { PanelActions } from "./controls.ts";
import { action, engineCard, proofPage, reading, sweepPage } from "./proof.ts";
import { activeSlot, control, el, label } from "./presentation.ts";

type Tab = "proof" | "trace" | "sweep" | "drop";
const tabs = [["proof","Result"],["trace","Trace"],["sweep","Sweep"],["drop","Verify"]] as const;

function chooser(id: string, name: string, run: (file: File) => void, accept = ".csv,.json") {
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

  function dropPage(input: FrameInput) {
    const box = label("section","","drop-zone");
    box.id = "drop-zone";
    box.append(label("h3","Drop a CSV or JSON table"),
      label("p","Up to 5,000 rows and 2 MiB. Your file stays on this device."),
      chooser("drawer-table","Choose a table",actions.load));
    const examples = label("div","","slot-options");
    for (const name of ["galton","pulsar"] as const) {
      const b = action(name === "galton" ? "Galton 1886" : "PSR J0740+6620", () => {
        actions.click();
        actions.leaveJourney();
        actions.set({ inspecting:false, probe: name === "galton" ? 0 : 233/499 });
        store.useExampleTables(name);
      });
      b.setAttribute("aria-pressed",String(input.app.chamber === "tables" && input.app.userTables.status === "example" && input.app.tablesExample === name));
      examples.append(b);
    }
    body.append(box, examples);
    if (input.app.chamber === "tables") {
      const { userTables,verdicts } = input.app;
      if (userTables.status === "error") body.append(label("p",userTables.message,"file-error"));
      else if (userTables.status === "reading") body.append(label("p","Reading the table…"));
      else {
        if (userTables.status === "loaded") body.append(label("h3",userTables.name));
        body.append(engineCard(verdicts.primary,store.metadata()),action("Inspect proof",()=>choose("proof"),"save-proof"));
      }
    }
    const sample = document.createElement("details");
    sample.append(label("summary","Table format"),
      label("p","Use one increasing grid and two nonnegative weight columns. Each column needs a positive total. Use decimal numbers. CSV fields cannot contain quotes."),
      label("pre","# unit: cm\nx,First,Second\n1,3,0\n2,0,1\n3,1,3"),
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
  control("open-proof").onclick = () => {
    actions.click();
    const input = frame();
    selected = activeSlot(input);
    choose(input.app.userTables.status === "error" && input.app.chamber === "tables" ? "drop" : "proof");
    dialog.showModal();
    control("tab-"+page).focus({preventScroll:true});
  };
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
  return { update(input: FrameInput) { if (dialog.open) paint(input); } };
}
