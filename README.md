# Starcream

**Blind Spot 2026 key phrase:** *"After the headlines."* — *"Build for a problem that left the news but never got solved."*
Initialized after the phrase dropped (`2026-12-12T17:17:00Z`), with full clean-room git history.

In 2016, *Nature* reported that more than 70% of scientists had failed to reproduce another researcher's experiments. The story left the news, yet published scientific numbers still ship without a check a reader can run. **Starcream** attaches a compact, tamper-evident proof file to published numbers and re-verifies the arithmetic in exact whole numbers (`BigInt`) inside your browser — zero server, zero solver, byte-identical to an independent Python verifier.

## The Four Chambers

| Chamber | Question | Verified live in browser | Audited result |
|---|---|---|---|
| **1 · Pulsar mass tables** | Why do two released mass tables for PSR J0740+6620 (Fonseca et al. 2021, Zenodo 4773599) disagree? | Exact closed-cell optimal transport and Hall-cut verification across all 500 `M1` nodes. | Official tables: `≥ 4.1623859519%` cannot match. Two-step regridding mechanism reproduces every occupied cell (`TV < 8 × 10⁻¹⁴`). Step 1 (keep dropped top bin): `0.7207405137%`. Step 2 (mass-conserving transfer): `0%`. Common-mixture floor across any timing-model weights: `≥ 3.6250014050%` (attained by `DMX3.0`). |
| **2 · Dark-energy bound** | How closely can any canonical dark-energy history (`V ≥ 0`, no `w = −1` crossing) fit DESI DR2 + CMB + supernovae compared with the best `CPL (w0–wa)` fit? | `BigInt` interval branch-and-bound over the nuisance space `(ω_b, ω_c, θ*, Σm_ν)` on SHA-256-pinned physics constants (full distance replay in Python `admit.py`). | Canonical `χ²` minus best `CPL (w0–wa)` fit: `≥ 5.781887` (BAO + CMB), `≥ 0.992544` (DES-Dovekie), `≥ 1.434565` (Union3.1). On **Pantheon+**, the explicit canonical witness (`1412.3117`) beats the best CPL fit found (`1412.6359`) by `−0.324` (certified lower bound `−0.447`, sign against global CPL minimum open). |
| **3 · Dense-matter bracket** | Where must the conformal sound-speed limit `c_s² ≤ 1/3` fail under the Koehn et al. chiral-EFT band (`M ≥ 2.08 M☉`, `Λ₁.₄ ≤ 580`)? | Exact-integer verification of the stored brackets, width reductions, band exit, mass/tidal enclosures, cover structure, and `26,375 + 74` interval counts. | Fixed soft crust: `n⋆/n_sat ∈ [1.584125910098, 1.588]` (`66.6%` narrower). Variable outer layers: `[1.62278007155, 1.638]` (`87.0%` narrower, with self-bound surface caveat). Conditional mathematical brackets. |
| **4 · Check your own tables** | Can two released 1D tables agree when each value may move inside its closed midpoint cell? | Exact closed-cell transport and Hall-cut proof on any local CSV or JSON file (up to 2 MiB). Nothing leaves your device. | Built-in non-astronomy example: Galton (1886) child vs mid-parent heights (`57/464 = 12.28%` cannot match), plus the 500-bin pulsar dataset. |

Click **"Change this proof digit"** in any scientific chamber to alter a single stored integer by `1` unit and watch the exact check fail by `1` unit. Modifying any byte of a pinned event file fails its SHA-256 digest before decoding.

## Quick Start

```sh
pnpm install && pnpm test
```

| Command | What it does |
|---|---|
| `pnpm test` | Runs the full Vitest suite, including live Node-vs-Python parity checks and tamper tests. |
| `pnpm build` | Type-checks and builds the static bundle into `dist/`. |
| `pnpm parity` | Runs all 49 parity cases (synthetic fixtures, event recipes, and 1-unit tamper variants) through both the Node CLI and the independent Python verifier, asserting byte-identical output. |
| `pnpm verify <file.json>` | Verifies a `StarcreamEvidence/v1` file via the Node CLI (`0` = verdict, `1` = check failed, `2` = usage error). |
| `pnpm verify --recipe <name> --dir public/evidence/event` | Runs any of the 11 event recipes: `event-pulsar-official`, `event-pulsar-keep-dropped-bin`, `event-pulsar-mass-transfer`, `event-pulsar-common-cut`, `event-pulsar-cut-arithmetic`, `event-cosmo-bao`, `event-cosmo-pantheon`, `event-cosmo-dovekie`, `event-cosmo-union`, `event-qcd-brackets`, `event-galton-heights`. |
| `python3 python/verify_parity.py --event public/evidence/event <recipe>` | Rebuilds and verifies an event recipe independently in standard-library Python (`fractions.Fraction`). |
| `pnpm scan` | Scans tracked files, commit messages, and `dist/` for private paths and sealed dataset names. |

CLI flags: `--assume k=v`, `--places N`, `--tamper a.b.0 --delta N`, `--parity`, `--export FILE`.

## Architecture

```text
src/
  exact/      Zero-dep exact integers, rationals, intervals, IEEE-754 decoding, strict JSON, SHA-256
  evidence/   StarcreamEvidence/v1 schema, SHA-256 manifest, strict readers, results, traces
  checks/     Pure exact-integer verifiers and the single verify() dispatcher
  adapters/   Event and user-table readers plus recipe builders
  worker/     Web Worker and main-thread VerifyClient with stale-verdict protection
  cli/        Node CLI sharing the exact same verify() function
  app/        Four-chamber store, typed display views, and required scope/honesty strings
public/evidence/event/   Four SHA-256-pinned event data files (480 kB raw, 177 kB gzip)
python/       Independent Python verifier (stdlib only) and event curation script
docs/         3D visual layer contract and submission package
scripts/      Parity runner and private-path scanner
tests/        Unit, tamper, event, and Node-vs-Python parity suites
```

All verification runs through one pure function with zero DOM, WebGL, clock, or network access:

```ts
verify(input: ImmutableEvidence, settings: ExactSettings): VerificationResult
```

The Web Worker and Node CLI call the same function. Imported proofs are always re-checked from scratch; any embedded verdict, origin, or scope string is ignored.

## Event Evidence and Optional Golden Vectors

The site and tests run solely on the four pinned JSON files in `public/evidence/event/` (`src/evidence/event-pins.ts`), generated from public inputs by `python/curate_event_evidence.py`. An optional regression suite (`tests/golden-real.test.ts`) verifies 8 external pre-event JSON fixtures when `STARCREAM_EVIDENCE_DIR=<folder>` is set and skips automatically otherwise.

## Documentation

- [`HONESTY.md`](HONESTY.md) — Verification scope, scientific boundaries, and tamper trust model for every chamber.
- [`LEDGER.md`](LEDGER.md) — Provenance, SHA-256 pins, event-vs-pre-event separation, and AI tooling disclosure.
- [`REFERENCES.md`](REFERENCES.md) — Citations, public data releases, and related verification tools.
- [`docs/3D_UI_CONTRACT.md`](docs/3D_UI_CONTRACT.md) — Interface contract between the verification store and the 3D Observatory visual layer.
- [`docs/SUBMISSION_PACKAGE.md`](docs/SUBMISSION_PACKAGE.md) — Submission copy with measured character counts and `< 2:00` demo shot list.
