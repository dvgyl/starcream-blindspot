# Provenance Ledger

This ledger records every item in this repository and every declared input: who or what made it, when, its event status, its version, its licence, its digest and its purpose.

- **Event window:** 2026-12-12 18:00 UTC to 2026-12-13 18:00 UTC. The key phrase dropped at 2026-12-12 17:17 UTC.
- **Repository start:** 2026-12-12, after the phrase drop. Git timestamps are real. No commit is backdated.
- **Event status values:** `Event work` (made after the phrase drop), `Pre-event research` (made before the event), `Third-party` (made by others).

## 1. AI assistance

We used AI tools for design, code, review and text. People on the team direct the work and own the result.

| Tool | Provider | Role in this project | Event status |
|---|---|---|---|
| Codex / GPT 6.3 Astra | OpenAI | Technical architecture, research tracks, checks of the `2.08` solar-mass arithmetic during kickoff spec finalization. | Event work and pre-event research |
| Claude Opus 5.5 | Anthropic | Judging and honesty audit of the spec. Implementation of this repository: exact-arithmetic engine, checks, adapters, worker, CLI, Python verifier, tests and documents. | Event work |
| Claude Fable 5.2 | Anthropic | One review round of narrative and user experience. | Event work |
| Gemini 4 Neon (through Antigravity) | Google | Final verification pass of the spec, including the `2.08` solar-mass arithmetic. | Event work |

The `2.08` solar-mass re-weighting arithmetic was checked by GPT 6.3 Astra and Gemini 4 Neon during kickoff spec finalization. The event deliverables are the fresh TypeScript and Python implementations, the browser checker, the reusable local table tool and the tamper and parity tests.

## 2. Repository items

| Item | Author / tool | Date | Event status | Version / revision | Licence | SHA-256 / lockfile | Purpose / changes |
|---|---|---|---|---|---|---|---|
| `README.md`, `HONESTY.md`, `LEDGER.md`, `PRIOR_WORK.md`, `PRIOR_ART_SEARCH.md` | Team with Claude Opus 5.5 | 2026-12-12 | Event work | Commit 1 | Team retains IP (licence not yet chosen) | Git object IDs | Phrase record, honesty charter, provenance, prior work and dated search log. |
| `src/exact/`, `src/evidence/`, `src/checks/`, `src/adapters/` | Team with Claude Opus 5.5 | 2026-12-12 | Event work | See git history | Team retains IP | Git object IDs | Exact-integer verification engine (`StarcreamEvidence/v1`). Written from scratch. No code copied from pre-event work. |
| `src/worker/`, `src/cli/`, `src/app/` | Team with Claude Opus 5.5 | 2026-12-12 | Event work | See git history | Team retains IP | Git object IDs | Web Worker, Node CLI and application store. They call the same `verify()` function. |
| `python/verify_parity.py` | Team with Claude Opus 5.5 | 2026-12-12 | Event work | See git history | Team retains IP | Git object ID | Independent Python verifier. Standard library only. Shares no code with the TypeScript engine. |
| `tests/` | Team with Claude Opus 5.5 | 2026-12-12 | Event work | See git history | Team retains IP | Git object IDs | Synthetic fixtures, tamper tests (Group A and Group B) and parity tests. The fixtures contain no pre-event data record. |
| Toolchain (`pnpm`, TypeScript, Vite, Vitest, `@types/node`) | Third-party | 2026-12-12 | Third-party | TypeScript 7.0.2, Vite 8.4.2, Vitest 5.1.2, `@types/node` 22.20.8 (exact pins); all versions in `pnpm-lock.yaml` | MIT / Apache-2.0 (see each package) | `pnpm-lock.yaml` SHA-256 `e286ee5225191265580d30b756a73b56b0a1b2f0677c40c1f65b6317849e71bb` | Build and test only. The engine has zero runtime dependencies. |
| Runtimes | Third-party | 2026-12-12 | Third-party | Node.js 22.23.2 (native TypeScript type stripping), pnpm 11.28.0, Python 3.15.2 | See each project | Not applicable | Node runs the CLI and the tests. Python runs the independent verifier. |

## 3. Declared inputs

**Status: permission pending.** We copy no pre-event data record into this repository until the organizers permit it. The engine pins the expected byte length and SHA-256 digest of each file in `src/evidence/manifest.ts`, so it can verify the files when they arrive.

| Item | Author / tool | Date | Event status | Version | Licence | SHA-256 | Purpose |
|---|---|---|---|---|---|---|---|
| `mass-grid.json` (58,335 B) | Team (from Zenodo 4773599) | Before 2026-12-12 | Pre-event research | Tier 1 | CC BY 4.0 (Fonseca et al. 2021) | `3275a992915c4f3580022ac0202af47fbecdb4b0e48fbc59376044ea503f27b2` | Shared 500-node mass grid and four `pdf_M1` columns. |
| `mass-joint.json` (61,988 B) | Team (from Zenodo 4773599) | Before 2026-12-12 | Pre-event research | Tier 1 | CC BY 4.0 (Fonseca et al. 2021) | `2c0b1ff7c526065c009cbc9e8520e86a6719d5f5c2e87265b90cff69847cd7e9` | Joint-table enclosures, Hall-cut supply and tails. |
| `mass-tails.json` (12,935 B) | Team (from Zenodo 4773599) | Before 2026-12-12 | Pre-event research | Tier 1 | CC BY 4.0 (Fonseca et al. 2021) | `1cd3333337fb42cbd27bf6f5297295d0ecf3d242ccda5e3c5c6e3d003a998d06` | Direct tail enclosures (56 values). |
| `lensing-research.json` (205,049 B) | Team (from COWLS data) | 2026-12-11 | Pre-event research | Tier 1 | Derived from COWLS (MIT); confirm redistribution scope | `e90fbb7d50dc5769e8074258db54202ce30d89949b1c4e63ea242961e7d31f3d` | JWST lens exclusion and fit bounds. |
| `lensing-localization.json` (18,248 B) | Team (from COWLS data) | 2026-12-11 | Pre-event research | Tier 1 | Derived from COWLS (MIT); confirm redistribution scope | `add96b8ac925c09f6a6c18942c5eb91502618fb31ee6808411ee6fb8bc01e111` | Three-cell localization bounds. |
| `transverse-response.json` (1,618,540 B) | Team | Before 2026-12-12 | Pre-event research | Tier 2 | Team | `4c866dc8f7600ef0d3f61af35950df60d4297fa5fd0add9f6bdbd43303ef9e09` | Survey-response score intervals. |
| `mean-40000-0.checked.json` (5,015 B) | Team | Before 2026-12-12 | Pre-event research | Tier 2 | Team | `f1dd74b31455a144ad15f0a18bed937287173bfd0b1925cc3bb4a8ea5b41c9a6` | Fixed-mean score interval. |
| `range.checked.json` (940 B) | Team | Before 2026-12-12 | Pre-event research | Tier 2 | Team | `d695a138e76d10c192dd814e79acde4c6eadf8f5a64c6cd7373d3c32835d5b10` | Outer score enclosure. |

## 4. Third-party data sources

| Source | Licence | Attribution |
|---|---|---|
| [Zenodo 4773599](https://zenodo.org/records/4773599) | CC BY 4.0 | E. Fonseca et al. (2021). Refined Mass and Geometric Measurements of the High-Mass PSR J0740+6620. Version 1, published 19 May 2021. We extract fields and compute exact bounds; we do not change the archive. |
| [COWLS](https://github.com/Jammy2211/COWLS_COSMOS_Web_Lens_Survey) | MIT | COSMOS-Web lens survey and JWST credits. |
| DESI DR2, Pantheon+SH0ES | See each release | Inputs to our own derived bound (Case 3). |
