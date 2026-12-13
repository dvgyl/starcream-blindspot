# Starcream

**Live observatory:** <https://starcream-blindspot.dvgyl.workers.dev>

In 2019, PSR J0740+6620 made headlines as the heaviest known neutron star. In 2021, its follow-up archive ([Zenodo 4773599](https://zenodo.org/records/4773599), 1 version since 6 July 2021, no erratum, 1,637 unique downloads / 1,727 fetches as of 13 December 2026) released the pulsar mass twice, as a 1D table (`pdf_M1`) and a 2D table (`pdf2D_M2M1`). Ask both tables for the probability above 2.08 M☉: the 1D table gives 49.73–50.66% (about 50%), while the 2D table gives 54.57–55.71% (about 55%), a gap of at least 3.91 percentage points. Even if every value moves anywhere inside its grid cell, at least **4.1623859519%** of the weight cannot match (and **3.01–5.61%** across all 8 files on `M1` and `M2`).

**Public code cause & archive scope.** Across all 96 1D-vs-2D pairs in Zenodo 4773599 (8 files × 12 pairs), 67 pairs are exact 0% — including `pdf_M1` vs `pdf2D_M1COSI` (`TV ≤ 3.4 × 10⁻¹⁶`). Only `pdf2D_M2M1` carries the 3.0–5.6% defect. In public [PSRpy](https://github.com/emmanuelfonseca/PSRpy/blob/346496dc81fd/PSRpy/bin/compute_Shapiro_pdfs.py) (`compute_Shapiro_pdfs.py`, line 943, already present on 25 March 2021 before the 19 May 2021 Zenodo release), each M2 row is resampled with half-open `np.arange(min_m1_slice, max_m1_slice, step)` after density averaging on line 909, leaving the highest occupied M1 bin at zero. Replaying that code path on `pdf2D_M2COSI` reproduces the released GLS `pdf2D_M2M1` planes to **`TV ≤ 5.7 × 10⁻¹⁷`** (and all 6 per-model peaks equal `0.5`, matching line 950; archive dictionary keys omit script metadata, so an unpublished post-processing step also ran). Checking four NICER radius papers (Riley 2021, Miller 2021, Salmi 2024, Dittmann 2024) shows none used `pdf2D_M2M1` — Riley 2021 and Salmi 2024 match the moments of consistent `pdf2D_M1COSI` (`0%` unmatched). The mismatch gives no evidence against the published mass (`+0.0079 M☉`, ~`0.11 σ`); it is a **latent archive defect** for anyone reusing the 2D mass plane.

The Blind Spot 2026 theme was *After the headlines.* [statcheck](REFERENCES.md) checks printed test statistics in papers (finding at least one inconsistent test in 49.6% of 16,695 psychology papers, and a decision-changing one in 12.9%). Reproducibility desks ([AEA Data Editor](REFERENCES.md), [cascad](REFERENCES.md), [Odum Institute](REFERENCES.md)) check code before publication, yet archived data tables in open repositories rarely receive automated internal-consistency checks. In our screen of 40 public Zenodo records (21 pinned + 19 follow-up), only 3 release directly comparable 1D+2D probability grids: Zenodo 4773599 (3.0–5.6% material defect), [SK+T2K Zenodo 12702685](https://zenodo.org/records/12702685) (certified small systematic residue `≤ 0.0161%` across 120 histogram pairs, cause unknown), and [Planck w–wa Zenodo 23129899](https://zenodo.org/records/23129899) (pass, `≤ 5.1 × 10⁻¹³`). Starcream lets journal referees, archive editors and replication teams drop a CSV, TSV, JSON or raw NumPy `.npz` archive directly into a browser, verify exact closed-cell consistency locally, test a threshold question (such as `X ≥ 2.08`), copy a Markdown referee report, and independently recheck the exported proof in Python.

## The 3D Browser Observatory

The browser always starts in the live 3D observatory while running the first exact check in parallel. Select **Inspect pulsar audit →** to open the 500-blade PSR J0740+6620 mismatch with the translucent `2.08 M☉` threshold plane, **Check your own table** to drop a CSV, TSV, JSON or raw `.npz` file immediately, or **Guided tour** for the 8-step table-audit walkthrough. **Check CSV** in the top bar jumps straight to the referee checker from anywhere. The compass opens the chamber list and the live verification status. Select the **starcream** wordmark to return to the overview.

**Space** shows the instruments above a planet. **Darkroom** closes the dome shutters around the brass and obsidian bench in golden-hour light. **Daylight** opens them. The reduced motion setting stops automatic rotation and camera flights. **Flat view** (inside settings) keeps the controls, tasks and proofs available on a two-dimensional diagram for the current session, and takes over automatically if WebGL 2 fails.

| Chamber | What the instrument shows | What the browser checks |
|---|---|---|
| **Pulsar** | Two rows of glass blades show the 500 mass bins for PSR J0740+6620. Blue glass shows the **1D mass table**. Gold glass shows **From 2D table**, or the **Reconstructed table** after a repair step. The magnifier marks the excess in bins 233–457. | Restoring the omitted bins leaves 0.7207405137% unmatched. A transfer that preserves weight brings it to zero. Every common mixture of the three timing models leaves at least 3.6250014050% unmatched in the released tables. |
| **Dark energy** | A lens follows the field through redshift. The lever selects no slope cap (∞), λ ≤ 2 or λ ≤ 1. | The original check bounds the effect of nuisance parameters on the fit. The dial also uses offline bounds from a separate AI audit. The browser checks the digest of that record. |
| **Dense matter** | A cutaway shows the pressure inside a neutron star. The calipers show how the density bracket changes with the outer layers. | The stored bounds cover 26,375 core intervals and 74 mass intervals. The fixed-crust bracket is [1.584125910098, 1.588] times nuclear saturation density. Variable layers give [1.62278007155, 1.638]. |
| **Your tables** | Galton’s 1886 heights and a local file use the same glass columns. | Two cells can match if they touch or overlap. The browser finds the minimum weight that cannot match. For Galton’s children and mid-parents, the fraction is 57/464, about 12.28%. This difference is expected, because averages of two parents vary less than individual heights. |

The pulsar result concerns the tables. It gives no evidence against the published mass. The stellar brackets depend on the stated physical assumptions. [Verification scope](HONESTY.md) explains these limits.

### Why the dark energy dial changes sign

A lower χ² means a closer fit. The dial compares a canonical field with the best Chevallier–Polarski–Linder (CPL) fit. The original browser certificate leaves the sign open for Pantheon+.

Claude Opus 5.5 checked these bounds with separate code. The audit did not include external peer review. The [audit report](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md) confirmed the additional bounds for the stated distance model. Without a slope cap, a field beats every CPL fit in the specified range by at least 0.159798 in χ². With caps of 2 and 1, CPL leads by at least 1.864994 and 2.646034, respectively.

One short episode in the uncapped field ends at exactly `z = 0.295`. The model samples that point. The survey measures a finite redshift range. The reversal applies to the model.

## The proof wheel and workbench

The **Brass Proof Wheel** (permanently labelled on stage with the exact stored cut integer and **Tamper 1 digit**) changes the certified claim integer by one unit in each science chamber. When both engines detect the change, the glass fractures. The optical loupe shows the claimed and recomputed integers side by side. Turning the wheel again restores the input.

**Proof** opens the glass-and-brass workbench. **Result** shows live TypeScript BigInt and Rust WebAssembly (WASM) timings, **Download proof** and **Copy referee report**. **Trace** shows the arithmetic. **Sweep** shows the 96-pair Zenodo 4773599 Archive Consistency Matrix, the public `PSRpy` `np.arange` root cause and NICER latent-exposure audit, the 40-record Zenodo prevalence screen, and the 21 pinned release records. **Verify** accepts a downloaded proof and compares its claim with a fresh calculation.

A Web Worker runs the two exact-integer engines. The Rust module is 54,826 bytes, about 54.8 kB or 22 kB with gzip. It uses no third-party crates and imports no host functions. The exact-arithmetic core in `src/exact/` imports no packages. The browser app uses Three.js and two font packages. **✓ Engines agree** means that the verdict and exact values agree byte for byte. A mismatch blocks export. The workbench identifies checks that ran in TypeScript alone.

**Your tables** accepts local CSV, TSV, JSON and raw NumPy `.npz` archives (up to 5,000 rows; CSV/TSV/JSON up to 2 MiB, `.npz` up to 20 MiB; safe non-executing opcode parsing that rejects unsupported pickle ops and ambiguous array pairings). It supports quoted multi-column CSV/TSV with column pickers, 2D matrix marginalization (`X × Y`), pasting CSV/TSV directly, downloading a ready CSV template, evaluating any custom threshold question (`X ≥ T`), and copying a Markdown referee report with SHA-256 hashes and Python verification command. All files stay on your device. Dropping the original Zenodo `gridPDFs.J0740+6620.ModelAveraged.npz` reproduces `4.1623859519%` unmatched weight and the `≥ 3.91 pp` (`3.91885 pp`) gap at `2.08 M☉` live in the browser.

```csv
x,Blue,Gold
1,3,0
2,0,1
3,1,3
```

## Local use

The application uses Node.js 22.18 or later and pnpm. Python 3 runs the independent checks. The repository includes the compiled WASM module.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The production build writes a static site to `dist/`. The release check runs the tests, builds the site, compares results and scans the files.

```sh
pnpm test && pnpm build && pnpm parity && pnpm scan
```

| Command | Coverage |
|---|---|
| `pnpm test` | The suite includes unit tests and altered proofs. With Python available, it compares 43 results byte for byte across TypeScript, Rust WASM and Python. The optional regression suite reads eight external files from `STARCREAM_EVIDENCE_DIR`. |
| `pnpm parity` | The TypeScript command line and Python `Fraction` verifier compare 31 fixtures and 18 event cases. |
| `pnpm scan` | The scanner checks repository files, build output and commit messages for private paths and sealed data names. |
| `pnpm verify proof.json` | The command line checks an exported `StarcreamEvidence/v1` document. |
| `pnpm verify --recipe event-pulsar-official --dir public/evidence/event` | The TypeScript verifier rebuilds the pulsar check from the pinned event records. |
| `python3 python/verify_parity.py --event public/evidence/event event-pulsar-official` | The independent Python verifier rebuilds the same check. |
| `pnpm build:wasm` | Cargo builds the Rust source in `wasm/` for `wasm32-unknown-unknown` and updates the module and its SHA-256 digest. |

[MIT Licence](LICENSE) · [Provenance and licences](LEDGER.md) · [Scientific limits](HONESTY.md) · [Sources](REFERENCES.md) · [Interface contract](docs/3D_UI_CONTRACT.md) · [Submission and demo](docs/SUBMISSION_PACKAGE.md)
