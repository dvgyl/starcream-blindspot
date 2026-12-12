# 3D UI contract

This document is the interface between the verification core and the visual layer (the 3D Observatory). The visual layer is the last step. It reads state and calls actions. It must not change a verdict, a number in a verdict, or a required line.

A "slot" is one check that runs in the Web Worker. A "chamber" is one scene of the app. Each chamber has one to three slots.

## 1. Imports

Use only these imports. Do not import from `src/checks/` or call `verify()` in the main thread.

```ts
import { createAppStore, CHAMBERS, SLOTS, SLOT_ROLES, PULSAR_STAGES, COSMO_CATALOGS, TABLE_EXAMPLES, tamperAvailable, tamperTarget } from "./src/app/state.ts";
import type { AppState, AppStore, ChamberId, SlotName, PulsarStage, CosmoCatalog, TablesExample, ChamberView } from "./src/app/state.ts";
import type { PulsarView, CosmoView, QcdView, TablesView } from "./src/app/views.ts";
import { HONESTY } from "./src/app/honesty.ts";
import { VerifyClient, browserWorkerFactory } from "./src/worker/client.ts";
import type { VerdictState } from "./src/worker/client.ts";
import { EVENT_MANIFEST } from "./src/evidence/manifest.ts";
import { VERDICT_LABELS } from "./src/evidence/result.ts";
```

Create one store:

```ts
const store = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory) });
```

Load the four pinned event files. Their paths are relative to the site root (`public/evidence/event/*`):

| Manifest name | Path | Chamber |
|---|---|---|
| `event-pulsar-forensics` | `evidence/event/pulsar-forensics.json` | 1 (and 4, pulsar example) |
| `event-cosmo-quintessence` | `evidence/event/cosmo-quintessence.json` | 2 |
| `event-qcd-phase-boundary` | `evidence/event/qcd-phase-boundary.json` | 3 |
| `event-non-astro-example` | `evidence/event/non-astro-example.json` | 4 |

```ts
const files: Record<string, Uint8Array> = {};
await Promise.all(EVENT_MANIFEST.map(async (e) => {
  const r = await fetch(e.path);
  if (r.ok) files[e.name] = new Uint8Array(await r.arrayBuffer());
}));
store.loadFiles(files);
```

Do not parse or change the bytes before `loadFiles`. The worker rejects any byte that does not match its SHA-256 pin. `store.view()` also returns `undefined` for such bytes.

## 2. State shape

`store.subscribe(listener)` calls the listener at once and after every change. `store.getState()` returns the same frozen object.

```ts
interface AppState {
  chamber: "pulsar" | "cosmology" | "qcd" | "tables";
  pulsarStage: "official" | "keep-dropped-bin" | "mass-transfer";
  cosmoCatalog: "BAO" | "Pantheon" | "Dovekie" | "Union";
  tablesExample: "galton" | "pulsar";
  cellMovement: boolean;            // display switch only
  tampered: boolean;                // "Change this proof digit"
  userTables: { status: "example" } | { status: "loaded"; name; document } | { status: "error"; name; message };
  imported: { name; bytes; comparison } | undefined;
  files: Record<string, Uint8Array>;
  verdicts: Partial<Record<"primary" | "detail" | "fixture", VerdictState>>;
}
```

`VerdictState` has four forms:

| `status` | Meaning | Show |
|---|---|---|
| `idle` | No request yet. | Nothing. |
| `checking` | The worker runs the check. | "Checking…" and a progress cue. Do not show an old verdict. |
| `done` | `result` and `elapsedMs` are present. | `VERDICT_LABELS[result.verdict]`, `result.headline`, `store.metadata(slot)`. |
| `failed` | The worker crashed. | "⚠ Check failed" and `reason`. |

Every action clears all verdicts at once. A late reply from an earlier request never shows (sequence and digest guard in `VerifyClient`).

Useful read helpers:

| Helper | Returns |
|---|---|
| `store.verdictLabel(slot)` | `"Checking…"`, a `VERDICT_LABELS` text or `undefined`. |
| `store.metadata(slot)` | `"Checked in your browser · arithmetic · origin · scope · calibration"`. |
| `store.exportProof(slot)` | The proof document (JSON text) for "Download proof". |
| `store.view(chamber?)` | Typed display data: `PulsarView`, `CosmoView`, `QcdView` or `TablesView`. |
| `store.honesty(chamber?)` | `{ title, scope, required[] }` from `src/app/honesty.ts`. |
| `SLOT_ROLES[chamber][slot]` | The title of each slot. |
| `tamperAvailable(state)` | `false` in chamber 4. Disable the tamper control then. |

## 3. Controls per chamber

All controls are plain store actions. Each action is synchronous. Verdicts arrive later through `subscribe`.

### Chamber 1: PSR J0740+6620 mass tables (`chamber: "pulsar"`)

| Control | Action | Slots |
|---|---|---|
| Stage selector: official, step 1, step 2 | `store.setPulsarStage(stage)` | `primary` re-runs. |
| "Let each value move inside its cell" | `store.setCellMovement(on)` | None. Draw `view.cells` bands. |
| "Change this proof digit" | `store.setTampered(on)` | `fixture` fails by 1 unit (`cut_supply[0] - 1`). |
| "Download proof" | `store.exportProof(slot)` | None. |

Slots: `primary` = selected stage (expected 4.1623859519% → 0.7207405137% → 0.0000000000%). `detail` = common-mixture cut (3.6250014050%, attained by DMX3.0). `fixture` = stored Hall-cut arithmetic.

Drawing data (`PulsarView`): `grid` (500 M1 nodes), `cells`, `released` (pdf_M1), `stages[].weights`, `models[]` (3 timing models), `hallCut` and `commonCut` node ranges and masses, `threshold` (2.08).

### Chamber 2: canonical dark energy (`chamber: "cosmology"`)

| Control | Action | Slots |
|---|---|---|
| Catalogue selector: BAO, Pantheon, Dovekie, Union | `store.setCosmoCatalog(id)` | `primary` re-runs (0.3–0.5 s). |
| "Change this proof digit" | `store.setTampered(on)` | `primary` fails by 1 unit (`cpl_upper_1e6 + 1`). |

Drawing data (`CosmoView`): per catalogue `canonical` and `lcdm` chi2 intervals, `cplUpper`, `gapLower`, `switchZ`, and `curve` columns `z`, `w`, `X_over_rho100`, `X_over_B`, `phi_over_Mpl`, `V_over_rho100`. On Pantheon+, display both the explicit witness difference (`-0.324` vs best CPL fit found) and the sign caveat (certified gap lower bound `-0.447` does not fix the sign against an uncertified global CPL minimum).

### Chamber 3: dense-matter bracket (`chamber: "qcd"`)

| Control | Action | Slots |
|---|---|---|
| Bracket focus: fixed, variable | View state only (no action). | None. |
| "Change this proof digit" | `store.setTampered(on)` | `primary` fails ("Core interval count off by 1 unit"). |

Drawing data (`QcdView`): `brackets[]` with `previous`, `bracket`, `bracketText`, `eos` curves, `profiles.heavy` and `profiles.star14` radial profiles; `band.low` and `band.high` (pressure band); `targetMass`; `lambdaCap`. Use `bracketText` for printed numbers.

### Chamber 4: check your own tables (`chamber: "tables"`)

| Control | Action | Slots |
|---|---|---|
| Example selector: Galton 1886, pulsar tables | `store.useExampleTables(example)` | `primary` re-runs. |
| File input (CSV or JSON, at most 2 MiB) | `store.loadUserTables(name, bytes, "csv" \| "json")` | `primary` runs on the user file. |
| "Let each value move inside its cell" | `store.setCellMovement(on)` | None. |
| "Re-check a downloaded proof" | `store.importProof(name, bytes)` | `primary` shows the recomputed verdict; `imported.comparison` shows any difference from the claim. |

If `userTables.status` is `"error"`, show `userTables.message` next to the file input. No check runs.

## 4. Required lines (must stay visible)

For the current chamber, always show:

1. `store.honesty().scope` as a badge next to the verdict.
2. Every line in `store.honesty().required`.
3. `store.metadata(slot)` under each finished verdict.

The visual layer may restyle these lines. It must not shorten, hide, collapse by default or reword them. Show the full caveat list from the view (`view.caveats`) in "Open proof".

Show this text inside "Open proof" under "What this check cannot catch":

> Someone who edits both a witness and its stored bounds can pass the arithmetic check alone; our pinned SHA-256 manifest catches altered files. Neither check proves that the underlying physics model or instrument calibration is true.

Wording rules for any new text (see `HONESTY.md`):

- Chamber 1: name the two-step regridding mechanism. Say that the archives do not identify the production code or its intent. Never say that the published mass is wrong.
- Chamber 2: say "extremal non-phantom histories" and "best CPL (w0-wa) fit". Give no sigma level and no p-value.
- Chamber 3: say "conditional bracket" and "stored bounds". Give no confidence level.
- Follow the attribution, scope, and scientific-boundary rules in `HONESTY.md`.

## 5. Performance

Measured in-process check times (Node 22, Apple M1, median of 3):

| Recipe | Time |
|---|---|
| Pulsar stages and common cut | 110–142 ms each |
| Stored Hall-cut arithmetic | 89 ms |
| Cosmology nuisance bound | 307–456 ms per catalogue |
| Dense-matter bracket | 31 ms |
| Galton tables | 1 ms |

Requirements:

- Run every check in the worker. Keep the render loop at 60 frames per second during a check.
- Show "Checking…" within one frame of an action.
- Keep the first view usable before 3D assets load. Load heavy assets after the first verdict.
- The JavaScript bundle is about 58 kB (main) and 101 kB (worker) before 3D code. The four event files are 480 kB raw and 177 kB with gzip.

## 6. Accessibility

- Every control is a real `button`, `input` or `select` element with a visible label. Keyboard focus is visible.
- Touch targets are at least 44 × 44 CSS pixels.
- Put verdicts in an `aria-live="polite"` region. Announce the verdict label and the headline.
- Do not use colour as the only signal. Each verdict has a symbol: ✕, ✓, ? or ⚠.
- Respect `prefers-reduced-motion`: no camera flights and no automatic rotation then.
- Text contrast is at least 4.5:1 on every background, including over 3D scenes.

## 7. Flat fallback

The 3D layer is optional. The app must work without it.

- If WebGL is not available, if the device reports low memory, or if the user selects "Flat view", show the flat view.
- The flat view uses the same store and shows the same controls, verdicts, scope badges and required lines.
- `src/main.ts` is the current flat fallback. It renders controls into `#controls` and text into `#status`. The 3D layer renders into `#observatory`.
- A WebGL context loss must not lose state. Switch to the flat view and keep the store.
