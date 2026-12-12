# Provenance ledger

Blind Spot 2026 announced *After the headlines* at 17:17 UTC on 12 December 2026. The event ran from 18:00 UTC that day to 18:00 UTC on 13 December. The team created this repository after the announcement.

## Software

The team wrote the application and checks during the event. Git records the source revisions. The team retains the rights to its code. The source data and libraries keep their original licences.

| Component | Source and purpose |
|---|---|
| TypeScript | `src/exact/`, `src/evidence/`, `src/checks/` and `src/adapters/` implement exact arithmetic, the proof format and 11 event recipes. The command line uses the same checks. |
| Rust | `wasm/` contains the independent exact-integer engine. Cargo compiles it to `src/worker/starcream.wasm`. It has no third-party crates or host imports. |
| Browser workers | `src/worker/` loads local tables, checks the Rust module and compares the TypeScript BigInt and WebAssembly (WASM) outputs. |
| 3D Browser Observatory | `src/observatory/` builds the brass bench, dome shutters, Space view, four instruments, proof wheel and atlas with Three.js. Web Audio generates the sounds. |
| Interface | `src/app/` and `src/ui/` connect the Star-Map Journey, weight puzzles, proof workbench and flat diagrams to the same results. |
| Python | `python/verify_parity.py` uses standard-library integers and `Fraction`. The two curation scripts prepare the event records and the separate observatory supplement. |

The Rust binary is 54,826 bytes, about 54.8 kB or 22 kB with gzip. Its SHA-256 digest is `d0d6104640f7f71ba33d59f2fe20e86091c60b52f79dcddd172572944817867a`. The build script checks the module imports and records the digest in `src/worker/wasm-pin.ts`.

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

**Pulsar.** The team obtained a fresh copy of the Fonseca et al. release, Zenodo 4773599, under CC BY 4.0. Earlier calculations had identified the 4.1623859519% cut, the 3.9189 percentage point gap at 2.08 M☉ and the DMX3.0 value. The team repeated those calculations and derived the two-step regridding mechanism and common-mixture bound during the event.

**Dark energy.** The team built the distance model, field examples and certificates during the event. Inputs came from DESI DR2, Planck, Pantheon+, DES-Dovekie and Union3.1. The supplement records the slope bounds and global CPL intervals. The browser checks the supplement digest. The global proofs run offline.

**Dense matter.** The new equations of state, upper-bound partitions and brackets use the published pressure band and crust inputs. The offline calculation reused the team’s existing `integer_intervals.py`, `eos.py` and `validated_tov.py`. The earlier brackets were [1.583394, 1.595] and [1.583394, 1.700]. The site contains the new results.

**Your tables.** The public-domain Galton table contains 928 pairs of child and mid-parent heights. The local reader, proof export and recheck, and practice tables were built during the event.

**Release sweep.** The supplement lists ten public releases. Nine passed their full checks. One passed a structure check only. A release without comparable grids has no transport result.

The [source list](REFERENCES.md) identifies the publications and data licences. The optional regression suite reads eight separately pinned records from `STARCREAM_EVIDENCE_DIR`. These files stay outside the site.

## Independent computational audit

Claude Opus 5.5 used separate code for the [cosmology audit](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md). The audit did not include external peer review.

- **M1, solid with caveats.** The audit re-derived the identities in sections 2 and 5 of the proof. It reproduced the two capped Pantheon+ fields with `solve_ivp` and `quad`. None of 106 adversarial searches found a violation. The fixed ruler model assumes standard physics before recombination.
- **M2, solid.** An independent parser found no gaps in the four CPL partitions. The original kernel checked the inequalities at each leaf. The audit confirmed the Pantheon+ difference of 0.159798. The uncapped switch ends at `z = 0.295` within a survey bin. The sign reversal depends on the point-redshift distance model.

## Libraries and tools

Three.js 0.187.0 uses the MIT licence. Geist and IBM Plex Mono use the SIL Open Font License 1.1. The build and tests use TypeScript, Vite, Vitest and Playwright Core. The SHA-256 digest of `pnpm-lock.yaml` is `3658740d443b7976c90b96842142f426f56088b48d87f7a693326f54d4515ebc`.

The team directed the research and used three AI assistants. GPT 6.3 Astra worked on the pulsar reconstruction, cosmology bounds, dense-matter calculations, Rust engine and observatory. Claude Opus 5.5 worked on TypeScript, the workers, the command line, the Python verifier and independent computational checks. Gemini 4 Neon helped with architecture, verification review and editing.
