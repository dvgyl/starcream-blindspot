# Provenance Ledger

This ledger tracks the origin, licence, and cryptographic digest of every component in this repository.

- **Event window:** 2026-12-12 18:00 UTC to 2026-12-13 18:00 UTC (key phrase *"After the headlines."* dropped at 2026-12-12 17:17 UTC).
- **Repository history:** Clean-room repository initialized after the phrase drop, with real git timestamps and no backdated commits.

## 1. Repository Components

| Component | Origin | Licence | Verification / Pin | Description |
|---|---|---|---|---|
| `src/exact/`, `src/evidence/`, `src/checks/`, `src/adapters/` | Built during event | Team retains IP | Git commits | Zero-dependency TypeScript `BigInt` exact-arithmetic core (`StarcreamEvidence/v1`) and 11 verification checks. |
| `src/worker/`, `src/cli/`, `src/app/`, `src/main.ts` | Built during event | Team retains IP | Git commits | Web Worker, Node CLI, four-chamber `AppState` store, typed view projections, and flat fallback UI. |
| `python/verify_parity.py`, `python/curate_event_evidence.py` | Built during event | Team retains IP | Git commits | Independent standard-library Python `Fraction` verifier (`49/49` byte-identical parity cases) and event data curation script. |
| `scripts/`, `tests/`, `docs/` | Built during event | Team retains IP | Git commits | Node-vs-Python parity runner, private-path scanner, Vitest unit/tamper/event test suites, 3D UI contract, and submission copy. |
| `public/evidence/event/pulsar-forensics.json` (`230,707 B`) | Generated during event (from Zenodo 4773599) | CC BY 4.0 (source data) | `03c14ea572eeb95ae4a7594a277fd99deb784858ddecb84e571927f3d3d0d16c` | Full 500-node PSR J0740+6620 tables, two-step regridding stages, and common-mixture Hall cut. |
| `public/evidence/event/cosmo-quintessence.json` (`166,950 B`) | Generated during event (from DESI DR2, Planck, SNe) | Public releases (see `REFERENCES.md`) | `9edb1a750d20607d1d96f88cdc68daba6ddf62bd054ee667652699908151c8c4` | Nuisance-stage proof inputs, certified intervals, and witness curves across all 4 cosmology catalogues. |
| `public/evidence/event/qcd-phase-boundary.json` (`80,922 B`) | Generated during event (from Koehn/Hebeler inputs) | Team / public band inputs | `bf835365f3da2aad77cd9b2c64e408403fc408f93edc24098ec9f994d92ca941` | Fixed-crust and variable-layer brackets, interval counts, and display EOS/radial profiles. |
| `public/evidence/event/non-astro-example.json` (`1,891 B`) | Generated during event (from Galton 1886) | Public domain (1886 table) | `9a8bcedb115c1eda1e724474c7fa12d5148bebb37943dc02b3e4a6887ed03785` | 928 child vs mid-parent height pairs on a shared grid for Chamber 4. |
| Build & test toolchain (`typescript` 7.0.2, `vite` 8.4.2, `vitest` 5.1.2, `@types/node` 22.20.8) | Third-party | MIT / Apache-2.0 | `pnpm-lock.yaml` SHA-256 `e286ee5225191265580d30b756a73b56b0a1b2f0677c40c1f65b6317849e71bb` | Build and test tooling only; the verification engine has zero runtime dependencies. |

## 2. Separation of Event Work and Pre-Event Research

The deployed site and test suite depend **only** on the four event-generated files in `public/evidence/event/`. No pre-event code or data file is bundled in this repository.

| Area | Built during the event | Pre-event baseline / dependency |
|---|---|---|
| Verification engine & parity | Clean-room TypeScript `BigInt` core, Web Worker, CLI, 4-chamber store, Python `Fraction` verifier, tamper/parity tests. | None. |
| Chamber 1 (Pulsar tables) | Fresh Zenodo 4773599 download, two-step regridding mechanism (`TV < 8 × 10⁻¹⁴`), Step 1/Step 2 repaired marginals, and the common-mixture floor theorem (`3.6250014050%`). | Earlier finding of the `4.1623859519%` averaged-table Hall cut, `3.9189 pp` gap at `2.08 M☉`, and `DMX3.0` per-model value (all independently recomputed from the fresh download). |
| Chamber 2 (Dark energy) | Full parameter-free canonical quintessence likelihood, global nuisance-space branch-and-bound certificates across 4 catalogues, witness fields, independent audit, and browser `BigInt` nuisance verifier. | None. |
| Chamber 3 (Dense matter) | Both new equations of state, chiral-EFT band checks, tightened brackets (`[1.584125910098, 1.588]` and `[1.62278007155, 1.638]`), upper-proof partition records (`26,375 + 74` intervals), and browser bracket verifier. | Read-only pre-event Starcream interval ODE library (`integer_intervals.py`, `eos.py`, `validated_tov.py`) used to certify the two new stars offline, and earlier wider baseline brackets (`[1.583394, 1.595]` and `[1.583394, 1.700]`). |
| Chamber 4 (User tables) | CSV/JSON parser, browser transport & Hall-cut generator, proof export/re-import, and Galton 1886 example. | None. |

Optional golden-vector regression tests (`tests/golden-real.test.ts`) can also verify 8 SHA-256-pinned pre-event JSON records if supplied locally via `STARCREAM_EVIDENCE_DIR`, and skip automatically otherwise.

## 3. AI Tooling Disclosure

We used AI coding and research assistants under human direction throughout the event. The team directs all research questions, reviews all outputs, and takes responsibility for the final code and claims.

- **GPT 6.3 Astra (OpenAI):** Pulsar regridding forensics, global canonical-quintessence branch-and-bound proofs, dense-matter EOS construction and partition proofs, and the final 3D visual layer.
- **Claude Opus 5.5 (Anthropic):** Clean-room TypeScript engine, Web Worker, CLI, four-chamber store, independent Python parity verifier, and independent adversarial verification of both physics studies.
- **Gemini 4 Neon (Google):** Architecture coordination, verification review, and editorial cleanup.

## 4. Third-Party Data Sources

Full citations and licences are listed in [`REFERENCES.md`](REFERENCES.md). All raw public datasets (Zenodo 4773599, DESI DR2, Pantheon+, DES-Dovekie, Union3.1, Planck PR3, Koehn et al. 2024, Galton 1886) are credited to their respective authors and collaborations.
