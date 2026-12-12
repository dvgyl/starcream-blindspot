# Starcream

**Blind Spot 2026 key phrase:** "After the headlines." — *"Build for a problem that left the news but never got solved."*
The phrase dropped at `2026-12-12T17:17:00Z`. This repository starts after that time. No commit is backdated.

In 2016, *Nature* reported that more than 70% of researchers had tried and failed to reproduce another scientist's experiments. The story left the news. The problem stayed: a published number still comes with no check that a reader can run. Starcream is a small proof checker for published numbers. Each result comes with a proof file, and your browser repeats the arithmetic in exact whole numbers.

| Link | Status |
|---|---|
| Live app | _Placeholder: add the HTTPS URL after the first deploy._ |
| Demo video (< 120 s) | _Placeholder: add the public video link after recording._ |
| Release revision | _Placeholder: add the tagged commit SHA at feature freeze._ |

## Quick start

```sh
pnpm i && pnpm test
```

Other commands:

| Command | What it does |
|---|---|
| `pnpm test` | Runs the full Vitest suite, including the live Node CLI vs Python parity test. |
| `pnpm build` | Type-checks the code and builds the static site into `dist/`. |
| `pnpm verify <file.json>` | Verifies one `StarcreamEvidence/v1` file with the Node CLI. Exit code 0: verdict. Exit code 1: check failed. Exit code 2: usage error. |
| `pnpm verify --recipe <name> --dir <folder>` | Builds and verifies a recipe from the pinned files in `<folder>`. |
| `pnpm parity` | Runs every parity fixture through the Node CLI and the Python verifier and compares the bytes. |
| `python3 python/verify_parity.py` | Runs the independent Python verifier (standard library only) on the parity fixtures. |
| `python3 python/verify_parity.py <file.json> [--assume k=v]` | Verifies one file with the Python verifier. |
| `python3 python/verify_parity.py --records <folder>` | Rebuilds the two pulsar proofs from the raw pinned records with Python readers. |
| `pnpm scan` | Scans tracked files, commit messages and `dist/` for private paths and sealed names. |

CLI options: `--assume k=v` (for example `d=1/10` or `t=1/2`), `--places N`, `--tamper a.b.0` with `--delta N`, `--parity`, `--export FILE`.

### Golden vectors on the pinned files

The pinned pre-event files are not in this repository (see `LEDGER.md`). To run the golden-vector suite, put the files in one folder and set `STARCREAM_EVIDENCE_DIR`:

```sh
STARCREAM_EVIDENCE_DIR=<folder> pnpm test
```

Without the variable, the suite `tests/golden-real.test.ts` is skipped.

## Architecture

```text
src/
  exact/      Exact integers, rationals, intervals, IEEE-754 decoding, strict JSON, SHA-256
  evidence/   StarcreamEvidence/v1 schema, pinned manifest, strict readers, results, trace
  checks/     Pure verifiers and the single verify() dispatcher
  adapters/   Readers that turn declared records and user tables into evidence
  worker/     Web Worker and main-thread client with stale-verdict protection
  cli/        Node CLI that calls the same verify() function
  app/        Framework-agnostic application store (the visual layer plugs in here)
python/       Independent Python verifier (fractions.Fraction, standard library only)
scripts/      Private-path scanner and parity runner
tests/        Vitest suites, synthetic fixtures, tamper tests, parity tests
```

One pure function does all verification:

```ts
verify(input: ImmutableEvidence, settings: ExactSettings): VerificationResult
```

The Web Worker and the Node CLI call this same function. It makes no DOM, WebGL, clock or network calls. It never trusts a verdict, origin or scope that an imported file claims about itself.

## Integration points

| Need | Where |
|---|---|
| Add an event-derived artifact | Add an entry with `origin: "event"` to a manifest made with `createManifest()` in `src/evidence/manifest.ts`. Put the file in `public/evidence/`. The loader checks its byte length and SHA-256 digest before it reads the JSON. |
| Check a new linear certificate | Write a `lifted-linear/v1` file (`src/adapters/lifted-linear.ts`). The `lifted-linear` check accepts `feasible`, `infeasible`, `lower` and `distance` certificates. |
| Add a check of pinned records | Add a recipe to `RECIPES` in `src/adapters/recipes.ts`: required files, a payload builder and an optional 1-unit tamper path. |
| Build the visual layer | Use `createAppStore()` in `src/app/state.ts` with `VerifyClient` and `browserWorkerFactory()` from `src/worker/client.ts`. The visual layer reads `AppState` and calls the store actions. It never calls `verify()`. |
| Re-check a downloaded proof | Call `store.importProof(name, bytes)`. The recomputed verdict replaces the verdict that the file claims. |

## Event work vs pre-event work

_Placeholder: complete this table at feature freeze._

| Item | Made at the event | Pre-event research |
|---|---|---|
| Verification engine, adapters, worker, CLI, Python verifier, tests | Yes | No |
| Timing-model re-weighting proof (`>= 3.30` percentage points at `2.08` solar masses) | Yes (fresh TypeScript and Python implementations) | Arithmetic checked during spec finalization (see `LEDGER.md`) |
| Declared data records (JSON bounds) | No | Yes (not copied into this repository until organizer permission arrives) |

## Documents

- [`HONESTY.md`](HONESTY.md): the honesty charter and banned phrases.
- [`LEDGER.md`](LEDGER.md): provenance of every item, tool, licence and digest, and all AI assistance.
- [`PRIOR_WORK.md`](PRIOR_WORK.md): the work that this project builds on.
- [`PRIOR_ART_SEARCH.md`](PRIOR_ART_SEARCH.md): the dated kickoff search log.
