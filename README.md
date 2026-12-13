# Starcream

**Live observatory:** <https://starcream-blindspot.dvgyl.workers.dev>

In 2019, PSR J0740+6620 made headlines as the heaviest known neutron star. In 2021, its follow-up archive ([Zenodo 4773599](https://zenodo.org/records/4773599), 1 version since 6 July 2021, no erratum, 1,637 unique downloads / 1,727 fetches as of 13 December 2026; its README also instructs users to run `read_data.py`, which is missing from all 17 archived files) released the pulsar mass twice, as a 1D table (`pdf_M1`) and a 2D table (`pdf2D_M2M1`). Ask both tables for the probability above 2.08 M☉: the 1D table gives 49.73–50.66% (about 50%), while the 2D table gives 54.57–55.71% (about 55%), a gap of at least 3.91 percentage points. Even if every value moves anywhere inside its grid cell, at least **4.1623859519%** of the weight cannot match (and **3.01–5.61%** across all 8 files on `M1` and `M2`).

**Public code cause & archive scope.** Across all 96 1D-vs-2D pairs in Zenodo 4773599 (8 files × 12 pairs), 67 pairs are exact 0%, and only `pdf2D_M2M1` carries the 3.0–5.6% defect. In public [PSRpy](https://github.com/emmanuelfonseca/PSRpy/blob/f75f22fd71bb/PSRpy/bin/compute_Shapiro_pdfs.py#L881-L922) (`compute_Shapiro_pdfs.py`, pre-release commit `f75f22fd71bb`, 25 March 2021; same `pdf2D_M2M1` code block at lines 895–960 of commit `346496dc81fd`, 6 June 2025), line 1080 assigns `SDpdfs['pdf_M1'] = pdf_M1_m1cosi`, with an author comment at lines 883–884 (911–912 in 2025) that the `M1` probability is *"less smeared out in this space"*. Thus `pdf_M1` vs `pdf2D_M1COSI` (`0%` unmatched, `TV ≤ 3.4 × 10⁻¹⁶`) holds **by construction**, not as independent confirmation — yet `pdf2D_M2M1` was shipped in the archive with no README warning. On lines 881 and 915 of `f75f22fd71bb` (lines 909 and 943 at `346496dc81fd`), each M2 row is density-averaged and resampled with half-open `np.arange(min_m1_slice, max_m1_slice, step)`, leaving the highest occupied M1 bin at zero (`10.3–18.3%` of pre-normalization grid weight omitted — not probability lost directly, because each model is renormalized). Replaying that code path on `pdf2D_M2COSI` reproduces the released GLS `pdf2D_M2M1` planes to **`TV ≤ 5.7 × 10⁻¹⁷`** (restoring the omitted bins drops the mismatch from `4.16%` to `0.72%`; conserving weight brings it to `0%`). All 6 per-model Zenodo archives share the script's 23 metadata and PDF keys (`PSR`, `massfunc`, `bestfit_*`) and peak at exact `0.5` (line 922): the 3 finalized GLS per-model files match `compute_Shapiro_pdfs.py` lines 1079–1133 in exact insertion order, while the 3 earlier `noGLS` files hold the same 23 keys in non-sequential dict order (and also show small `6.2 × 10⁻⁸%–1.8 × 10⁻⁵%` residues on `COSI/DISTCOSI`); only the two `ModelAveraged` files omit per-model keys due to Bayesian model averaging. Checking four NICER radius papers (Riley 2021, Miller 2021, Salmi 2024, Dittmann 2024) shows none used `pdf2D_M2M1` — Riley 2021 and Salmi 2024 match the moments of consistent `pdf2D_M1COSI`. The Zenodo README states the finalized GLS grids were *"supplied to external collaborators for use in their radius analysis"*; anyone reusing `pdf2D_M2M1` as a prior shifts `P(M ≥ 2.08 M☉)` by ~5 pp. The mismatch gives no evidence against the published mass (`+0.0079 M☉`, ~`0.11 σ`); it is a **latent archive defect**.

The Blind Spot 2026 theme was *After the headlines.* Following *Nature*'s 2016 reproducibility survey ([Baker 2016](REFERENCES.md)), [statcheck](REFERENCES.md) checks printed test statistics in papers (finding at least one inconsistent test in 49.6% of 16,695 psychology papers, and a decision-changing one in 12.9%), while pre-publication desks ([AEA Data Editor](REFERENCES.md), [cascad](REFERENCES.md), [Odum Institute](REFERENCES.md)) check author code — yet archived data tables in open repositories rarely receive automated internal-consistency checks. Closed-cell verification applies to any two released distributions on a shared axis (paired 1D/2D archive grids, re-binned MCMC chains vs published 1D tables, digitized plots vs supplement tables, or v1 vs v2 archive drift). In our screen of 40 public Zenodo records (21 pinned in `observations.json` + 19 follow-up CC BY 4.0 records documented in [docs/SCREEN_40.md](docs/SCREEN_40.md)), 9 pinned records passed 1D KDE, quantile, sample-weight or population-curve checks without releasing paired 1D+2D grids; only **3 of 40** release directly comparable paired 1D+2D probability tables: Zenodo 4773599 (`3.0–5.6%` material defect), [SK+T2K Zenodo 12702685](https://zenodo.org/records/12702685) (offline two-grid audit: certified small systematic residue `≤ 0.0161%` across 120 ROOT histogram pairs, cause unknown), and [Zhao (2026) Zenodo 23129899](https://zenodo.org/records/23129899) (offline two-grid audit of Planck 2018 `w–wa` CSVs; pass, `≤ 5.1 × 10⁻¹³`). Starcream lets journal referees, archive editors and replication teams drop a CSV, TSV, JSON or raw NumPy `.npz` archive directly into a browser (under strict `connect-src 'self'` CSP) or run `pnpm verify --audit-npz FILE.npz --fail-above 0.1` in CI on any of the 8 Zenodo archives or their own data, test a threshold question (such as `X ≥ 2.08`), copy a shareable Markdown referee report (paired with the downloaded `starcream-transport.json` proof file), and independently recheck the exported proof in Python.

## The 3D Browser Observatory

The browser always starts in the live 3D observatory while running the first exact check in parallel. Select **Inspect pulsar audit →** to open the 500-blade PSR J0740+6620 mismatch with the translucent `2.08 M☉` threshold plane, **Check your own table** to drop a CSV, TSV, JSON or raw `.npz` file immediately, or **Guided tour** for the 8-step table-audit walkthrough. **Check table** in the top bar jumps straight to the referee checker from anywhere. The compass opens the chamber list and the live verification status. Select the **starcream** wordmark to return to the overview.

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

The **Brass Proof Wheel** (permanently labelled on stage with the stored witness integer and **Tamper witness −1**) changes one stored witness integer by one unit in each science chamber (for example, Pulsar `cut_supply` `593863457888 → 593863457887`, which drops the recomputed bound from `41623859519` to `41623859518`). When both engines detect the change, the glass fractures. The optical loupe shows the witness edit above the claimed and recomputed integers side by side. Turning the wheel again restores the input.

**Proof** opens the glass-and-brass workbench. **Result** shows live TypeScript BigInt and Rust WebAssembly (WASM) timings, **Download proof** and **Copy referee report**. **Trace** shows the arithmetic. **Sweep** separates the offline audit summary (the 96-pair Zenodo 4773599 Archive Consistency Matrix, the public `PSRpy` `np.arange` root cause with V6 disclosure and NICER latent-exposure audit, and the 40-record Zenodo prevalence screen) from the SHA-256-pinned 21-record release sweep in `observations.json`. **Verify** accepts a downloaded proof and compares its claim with a fresh calculation.

A Web Worker runs the two exact-integer engines. The Rust module is 54,826 bytes, about 54.8 kB or 22 kB with gzip. It uses no third-party crates and imports no host functions. The exact-arithmetic core in `src/exact/` imports no packages. The browser app uses Three.js and two font packages, and ships a strict `public/_headers` `Content-Security-Policy` (`connect-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `nosniff`, `Referrer-Policy: no-referrer`) so local files cannot leave the device. **✓ Engines agree** means that the verdict and exact values agree byte for byte. A mismatch blocks export. The workbench identifies checks that ran in TypeScript alone.

**Your tables** accepts local CSV, TSV, JSON and raw NumPy `.npz` archives (up to 5,000 rows; CSV/TSV/JSON up to 2 MiB, `.npz` up to 32 MiB; safe non-executing opcode parsing supporting `<f8`/`>f8`, `<f4`/`>f4`, `<i8`/`>i8`, `<i4`/`>i4`, `<u8`/`>u8`, `<u4`/`>u4`, `np.histogram2d` `n+1` bin-edge vectors, NumPy 2.x `numpy._core.multiarray`, skipping auxiliary scalars/strings/3D arrays, supporting 1D+1D `.npz`, multi-pair pickers, and requiring explicit axis selection on generic square matrices to prevent orientation false positives). It supports quoted multi-column CSV/TSV (including 3+ columns with numeric headers like `x,2020,2021,2022`) with column pickers, 2D matrix marginalization (`X × Y`), pasting CSV/TSV directly, downloading a ready CSV template, evaluating any custom threshold question (`X ≥ T`) using actual column names, and copying a shareable Markdown referee report (paired with the downloaded `starcream-transport.json` proof file) with SHA-256 hashes, repository URL and Python verification command. Dropping any of the 8 Zenodo 4773599 `.npz` archives (both `ModelAveraged` and per-model `DMX3.0` / `DMX6.5` / `DMXhybrid` files) reproduces its exact pairwise consistency matrix live in the browser or via `pnpm verify --audit-npz`.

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
# Pre-deposit CI check for any .npz archive (all 8 Zenodo 4773599 files supported; exits 1 if threshold exceeded):
pnpm verify --audit-npz path/to/archive.npz --fail-above 0.1 --markdown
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
| `pnpm verify --audit-npz archive.npz [--markdown \| --json] [--fail-on-excluded \| --fail-above PCT]` | Runs the non-executing `.npz` reader and exact-integer verifier across all discovered pairs in an archive, printing a Markdown consistency matrix or JSON report with the file SHA-256 (exits 1 when `--fail-on-excluded` or `--fail-above PCT` is exceeded on any non-ambiguous pair). |
| `pnpm verify --recipe event-pulsar-official --dir public/evidence/event` | The TypeScript verifier rebuilds the pulsar check from the pinned event records. |
| `python3 python/verify_parity.py --event public/evidence/event event-pulsar-official` | The independent Python verifier rebuilds the same check. |
| `pnpm build:wasm` | Cargo builds the Rust source in `wasm/` for `wasm32-unknown-unknown` and updates the module and its SHA-256 digest. |

[MIT Licence](LICENSE) · [Provenance and licences](LEDGER.md) · [Scientific limits](HONESTY.md) · [40-Record Screen](docs/SCREEN_40.md) · [Sources](REFERENCES.md) · [Interface contract](docs/3D_UI_CONTRACT.md) · [Submission and demo](docs/SUBMISSION_PACKAGE.md)
