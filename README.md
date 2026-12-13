# Starcream

**Live observatory:** <https://starcream-blindspot.dvgyl.workers.dev>

In 2019, PSR J0740+6620 made headlines as the heaviest known neutron star. In 2021, its follow-up archive ([Zenodo 4773599](https://zenodo.org/records/4773599), 1,637 unique downloads as of 13 December 2026) released the pulsar mass twice, as a 1D table and a 2D table. Ask both tables for the probability above 2.08 M☉: the 1D table gives 49.73–50.66% (about 50%), while the 2D table gives 54.57–55.71% (about 55%), a gap of at least 3.91 percentage points. Even if every value moves anywhere inside its grid cell, at least **4.1623859519%** of the weight cannot match. Starcream shows where the mismatch starts, how two changes remove it, and how to check the result. The mismatch gives no evidence against the published mass.

The Blind Spot 2026 theme was *After the headlines.* [statcheck](REFERENCES.md) checks the test statistics printed in papers. It found at least one inconsistent reported test in 49.6% of 16,695 psychology papers, and a decision-changing one in 12.9%. Archived data tables get fewer checks. Starcream lets journal referees, archive editors and replication teams repeat the arithmetic behind a table in a browser.

## The 3D Browser Observatory

The browser starts the 3D observatory and the first check in parallel. Select **Begin journey** for a guided tour. Select **Explore** to use the instruments directly. The compass opens the chamber list and the live verification status. Select the **starcream** wordmark to return to the overview. **Journey** opens the map. Each destination has four tasks. The final three tasks are weight puzzles. Each move creates a new pair of tables for the same verifier that checks the published data.

**Space** shows the instruments above a planet. **Darkroom** closes the dome shutters around the brass and obsidian bench in golden-hour light. **Daylight** opens them. The reduced motion setting stops automatic rotation and camera flights. **Flat view** keeps the controls, tasks and proofs available on a two-dimensional diagram. It also takes over if WebGL 2 fails.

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

The **Brass Proof Wheel** changes one stored integer by one unit in each science chamber. When both engines detect the change, the glass fractures. The optical loupe shows the claimed and recomputed integers side by side. Turning the wheel again restores the input.

**Proof** opens the glass-and-brass workbench. **Result** shows live TypeScript BigInt and Rust WebAssembly (WASM) timings. **Trace** shows the arithmetic. **Sweep** summarizes the release sweep. It examined 21 public records. Nine passed their full checks, and one passed a structure check only. One gave the finding in Zenodo 4773599. Ten had no comparable grids or no stated licence. **Verify** accepts a downloaded proof and compares its claim with a fresh calculation.

A Web Worker runs the two exact-integer engines. The Rust module is 54,826 bytes, about 54.8 kB or 22 kB with gzip. It uses no third-party crates and imports no host functions. The exact-arithmetic core in `src/exact/` imports no packages. The browser app uses Three.js and two font packages. **✓ Engines agree** means that the verdict and exact values agree byte for byte. A mismatch blocks export. The workbench identifies checks that ran in TypeScript alone.

Local CSV and JSON tables can have up to 5,000 rows and a file size of 2 MiB. The first column gives a strictly increasing grid. The other two columns hold nonnegative weights. Each needs a positive total. The file stays on the device.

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

[Provenance and licences](LEDGER.md) · [Scientific limits](HONESTY.md) · [Sources](REFERENCES.md) · [Interface contract](docs/3D_UI_CONTRACT.md) · [Submission and demo](docs/SUBMISSION_PACKAGE.md)
