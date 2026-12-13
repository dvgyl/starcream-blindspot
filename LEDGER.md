# Provenance ledger

Starcream is the work of a solo developer with AI assistance. Blind Spot 2026 announced *After the headlines* at 17:17 UTC on 12 December 2026. The event ran from 18:00 UTC that day to 18:00 UTC on 13 December. This repository was created after the announcement. Its first commit is from 18:34 UTC.

## Before the event and during the event

| Area | Before the event | During the event |
|---|---|---|
| Location | The research archive `dvgyl/starcream` | This repository |
| Pulsar | The 4.162% cut in Zenodo 4773599, the 3.9189 percentage-point gap at 2.08 M☉ and the DMX3.0 value | A fresh extraction of the Zenodo files, a repeat of the earlier calculations, the two-step reconstruction, the common-mixture theorem, the 96-pair archive consistency matrix, the public `PSRpy` `np.arange` replay (`TV ≤ 5.7 × 10⁻¹⁷`), and the NICER latent-exposure audit |
| Dark energy | No earlier result | The distance model, field examples, certificates and slope bounds. The offline audit is in the research archive. |
| Dense matter | The interval code in `integer_intervals.py`, `eos.py` and `validated_tov.py`, and the brackets [1.583394, 1.595] and [1.583394, 1.700] | New equations of state, upper-bound partitions and brackets. The offline calculation reused the earlier interval code. |
| Software | No application code | The TypeScript, Rust and Python engines, the 3D Browser Observatory, the Journey, the proof workbench and Flat view |

## Commit history

Git records the source revisions. Three commits have the same timestamp, `2026-12-12T19:04:49Z`. They are `2c7b3c6`, `930ac90` and `8bd4606`. The clean-room build wrote this repository without code from the research archive, and it created these three commits in one batch. No commit was rewritten, rebased or squashed. Note on prior-work timestamps: the companion research archive `dvgyl/starcream` was created on GitHub at `2026-12-12T18:19:30Z` and first pushed at `19:08Z` to publish the earlier local research alongside event work; there is no earlier public git timestamp for the prior research.

## Software

All application code was written during the event and is released under the [MIT Licence](LICENSE). The source data and libraries keep their original licences.

| Component | Source and purpose |
|---|---|
| TypeScript | `src/exact/`, `src/evidence/`, `src/checks/` and `src/adapters/` implement exact arithmetic, the proof format and 11 event recipes. The command line uses the same checks. |
| Rust | `wasm/` contains the second exact-integer engine. Cargo compiles it to `src/worker/starcream.wasm`. |
| Browser workers | `src/worker/` loads local tables, checks the Rust module and compares the TypeScript BigInt and WebAssembly (WASM) outputs. |
| 3D Browser Observatory | `src/observatory/` builds the brass bench, dome shutters, Space view, four instruments, proof wheel and atlas with Three.js. Web Audio generates the sounds. |
| Interface | `src/app/` and `src/ui/` connect the Star-Map Journey, weight puzzles, proof workbench and flat diagrams to the same results. |
| Python | `python/verify_parity.py` uses standard-library integers and `Fraction`. The two curation scripts prepare the event records and the separate observatory supplement. |

The Rust binary is 54,826 bytes, about 54.8 kB or 22 kB with gzip, built with `rustc 1.99.1` (`wasm32-unknown-unknown`, zero external crates, zero host imports). Its SHA-256 digest is `d0d6104640f7f71ba33d59f2fe20e86091c60b52f79dcddd172572944817867a`. The build script checks the module imports and records the digest in `src/worker/wasm-pin.ts`.

The worker suite compared 43 canonical results across TypeScript, Rust WASM and Python. All matched byte for byte. The cases include 24 event checks and edits, plus 19 document checks. Nine document checks cover the initial states and all moves in the three weight puzzles. A separate command-line run matched TypeScript and Python on 49 cases. The two sets overlap.

## Evidence in the site

The first four records are in `public/evidence/event/`. The fifth is in `public/evidence/`. Each digest covers the exact file bytes.

| File | Bytes | SHA-256 |
|---|---:|---|
| `pulsar-forensics.json` | 230,707 | `03c14ea572eeb95ae4a7594a277fd99deb784858ddecb84e571927f3d3d0d16c` |
| `cosmo-quintessence.json` | 166,950 | `9edb1a750d20607d1d96f88cdc68daba6ddf62bd054ee667652699908151c8c4` |
| `qcd-phase-boundary.json` | 80,922 | `bf835365f3da2aad77cd9b2c64e408403fc408f93edc24098ec9f994d92ca941` |
| `non-astro-example.json` | 1,891 | `9a8bcedb115c1eda1e724474c7fa12d5148bebb37943dc02b3e4a6887ed03785` |
| `observations.json` | 61,081 | `77ddae7d1cbd6917ef4f8299bb0fd5618c8ace1741fb159a1e636742776b535d` |

**Pulsar.** A fresh copy of the Fonseca et al. release, Zenodo 4773599, came under CC BY 4.0. Earlier calculations in the research archive had found the 4.1623859519% cut, the 3.9189 percentage-point gap at 2.08 M☉ and the DMX3.0 value. The event work repeated those calculations from the fresh copy. It also derived the two-step regridding mechanism and the common-mixture bound.

**Dark energy.** The distance model, field examples and certificates were built during the event. Inputs came from DESI DR2, Planck, Pantheon+, DES-Dovekie and Union3.1. The supplement records the slope bounds and global CPL intervals. The browser checks the supplement digest. The global proofs run offline.

**Dense matter.** The new equations of state, upper-bound partitions and brackets use the published pressure band and crust inputs. The offline calculation reused the existing `integer_intervals.py`, `eos.py` and `validated_tov.py`. The earlier brackets were [1.583394, 1.595] and [1.583394, 1.700]. The site contains the new results.

**Your tables.** The public-domain Galton table contains 928 pairs of child and mid-parent heights. The local CSV/TSV/JSON and non-executing `.npz` reader (including integer/float32 dtypes, explicit square-matrix axis selection, and `pnpm verify --audit-npz`), 2D matrix marginalizer, custom threshold query (`X ≥ T`), Markdown referee report export, strict CSP `_headers`, proof export/recheck, and practice tables were built during the event.

**Release sweep & follow-up screen.** The pinned supplement (`observations.json`) lists 21 public records: 9 passed 1D KDE, quantile, sample-weight or population-curve checks (none of those 9 release paired 1D+2D probability grids), 1 passed a structure check only, 1 gave the finding in Zenodo 4773599, 9 had no comparable grids and 1 was excluded because it states no licence. During the event, a follow-up offline screen examined 19 additional CC BY 4.0 Zenodo records (all 19 IDs, licences, contents and statuses are listed in [docs/SCREEN_40.md](docs/SCREEN_40.md), bringing the total to 40 screened records): 2 additional records released directly comparable paired 1D+2D probability grids — SK+T2K joint neutrino oscillation ROOT histograms (Zenodo 12702685, offline two-grid audit: certified small systematic residue `≤ 0.0161%` across 120 pairs, verified by two independent solvers, cause unknown) and Zhao, Junjie (2026) conformal scalar-tensor dark-sector release containing 200-bin 1D and 80×80 long-format 2D Planck 2018 `w–wa` CSVs (Zenodo 23129899, offline two-grid audit: pass `≤ 5.1 × 10⁻¹³`). Those two follow-up comparable records use ROOT / two-grid formats checked offline outside the browser's single-grid UI. A record without comparable grids has no transport result. The `Source SHA-256` on the Sweep tab covers the pinned `observations.json` section only; the offline audit summary above it is separately reproducible via `--audit-npz` (for all 8 Zenodo 4773599 files) and scripts.

The [source list](REFERENCES.md) identifies the publications and data licences. The optional regression suite reads eight separately pinned records from `STARCREAM_EVIDENCE_DIR`. These files stay outside the site.

## Separate AI audit

Claude Opus 5.5 checked these bounds with separate code. The audit did not include external peer review. The [audit report](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md) is in the research archive.

- **M1, solid with caveats.** The audit re-derived the identities in sections 2 and 5 of the proof. It reproduced the two capped Pantheon+ fields with `solve_ivp` and `quad`. None of 106 adversarial searches found a violation. The fixed ruler model assumes standard physics before recombination.
- **M2, solid.** A separate parser found no gaps in the four CPL partitions. The original kernel checked the inequalities at each leaf. The audit confirmed the Pantheon+ difference of 0.159798. The uncapped switch ends at `z = 0.295` within a survey bin. The sign reversal depends on the point-redshift distance model.

## Libraries and tools

The exact-arithmetic core in `src/exact/` imports no packages. The Rust module uses no third-party crates and imports no host functions. The browser app uses Three.js 0.187.0 under the MIT licence. It also uses the Geist and IBM Plex Mono font packages under the SIL Open Font License 1.1. The build and tests use TypeScript, Vite, Vitest and Playwright Core. The SHA-256 digest of `pnpm-lock.yaml` is `3658740d443b7976c90b96842142f426f56088b48d87f7a693326f54d4515ebc`.

## AI assistance

The developer directed the research and made the final decisions. Four AI assistants contributed.

- **GPT 6.3 Astra** worked on the pulsar reconstruction, cosmology bounds, dense-matter calculations, Rust engine and observatory.
- **Claude Opus 5.5** worked on TypeScript, the workers, the command line, the Python verifier and the separate audit code.
- **Gemini 4 Neon** helped with architecture, verification review and editing.
- **Claude Fable 5.2** gave one review of the interface and narrative at kickoff.
