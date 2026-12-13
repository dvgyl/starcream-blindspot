# What Starcream checks

A proof file records a calculation and its assumptions. The browser can check the arithmetic. That check cannot establish that an instrument was calibrated correctly or that a physical model describes nature.

## Live checks and stored results

TypeScript BigInt and Rust WebAssembly (WASM) use exact integers. They share the input reader. Each engine computes its own result for the five observatory checks. The worker compares the complete canonical output, including the verdict and exact values. The workbench reports the time for each engine after input preparation. These times exclude file loading and drawing.

**✓ Engines agree** can appear beside **Check failed**. This means both engines found the same error. The Brass Proof Wheel changes one stored witness integer by one unit (Pulsar `cut_supply` `593863457888 → 593863457887`, Cosmology `cpl_upper_1e6` `+1`, Dense matter `covers[0].rows` `+1`). The loupe displays the witness edit above the claimed and recomputed values. Restoring the unit repeats the check. (Changing a different field — for example weakening a dual multiplier without making the witness fall short of the claim — would still confirm a valid lower bound rather than triggering a check failure.)

A difference between the engines, a damaged module or a WASM trap blocks proof export. If the browser lacks WebAssembly, the workbench identifies the TypeScript result with **TS only**. The same label applies to proof types outside the five Rust checks.

The site checks the byte length and SHA-256 digest of each bundled record. This detects changes relative to the published digest. A person who changes a witness and the bounds that describe it can still make the arithmetic agree. An imported file has no automatic claim to the origin of a bundled record. The workbench recomputes the result before it compares the saved claim.

The Star-Map Atlas, shutter settings, glass fracture and star surfaces illustrate the checks. They supply no evidence. Journey uses the same worker for the practice tables. Flat view preserves the verdict and its limits.

## Pulsar mass tables

The Green Bank Observatory press release of 16 September 2019 reported 2.17 M☉. The published paper by Cromartie and colleagues in *Nature Astronomy* reported 2.14 M☉. Starcream checks the May 2021 follow-up archive by Fonseca and colleagues, which gives 2.08 M☉, [Zenodo 4773599](https://zenodo.org/records/4773599).

The archive gives the pulsar mass in two tables. The blue series, **1D mass table**, is `pdf_M1`. The gold series, **From 2D table**, is the M1 marginal of `pdf2D_M2M1`. After a repair step, the gold series is the **Reconstructed table**.

The browser checks all 500 mass bins. Each value can move to either edge of its midpoint cell. A group of bins has more weight than all the cells it can reach. This excess gives a lower bound on unmatched weight, called a Hall cut.

| Mass table | Unmatched weight |
|---|---:|
| Released tables | ≥ 4.1623859519% |
| Highest occupied bin restored in each row | ≥ 0.7207405137% |
| Transfer that also preserves weight | 0% |
| Minimum over common mixtures of three timing models | ≥ 3.6250014050% |

DMX3.0 alone reaches the common minimum (`3.6250014050%` on `M1`). Across all 8 files × 12 1D-vs-2D pairs (`96` pairs total) in Zenodo 4773599, `67` pairs have exact `0%` unmatched weight. Only `pdf2D_M2M1` exhibits the `3.0–5.6%` defect (`3.6250–5.1586%` on `M1` and `3.9411–5.6124%` on `M2` across the 4 GLS archives; `3.0128–4.3323%` on `M1` and `3.2018–4.6397%` on `M2` across the 4 exploratory `noGLS` archives). A small unexplained residue (`≤ 0.0444%`) also appears in `pdf2D_DISTM1`, and smaller `6.2 × 10⁻⁸%–1.8 × 10⁻⁵%` residues appear in `pdf_COSI` vs `pdf2D_DISTCOSI` across `DMXhybrid` and all 4 `noGLS` files. Separately, the Zenodo 4773599 README instructs users to run `read_data.py`, which is missing from all 17 archived files.

**Public code mechanism, author choice disclosure, and caveat.** The nearest-node reconstruction in the browser matches the released planes within `8 × 10⁻¹⁴` in total variation. Separately, inspecting the public [PSRpy](https://github.com/emmanuelfonseca/PSRpy/blob/f75f22fd71bb/PSRpy/bin/compute_Shapiro_pdfs.py#L881-L922) script `compute_Shapiro_pdfs.py` at pre-release commit `f75f22fd71bb` (25 March 2021, before the 19 May 2021 Zenodo release; the same `pdf2D_M2M1` code block appears at lines `895–960` of commit `346496dc81fd`, 6 June 2025, though the full files differ in imports and total lines) reveals two key facts:

1. **Author choice for `pdf_M1`:** Line `1080` at `f75f22fd71bb` (line `1109` at `346496dc81fd`) sets `SDpdfs['pdf_M1'] = pdf_M1_m1cosi`, with an explicit author comment at lines `883–884` (`911–912` in 2025) that the `M1` probability is *"less smeared out in this space"*, and the plot of the `M2–M1`-derived `M1` marginal is commented out (line `1037`). Therefore, `pdf_M1` vs `pdf2D_M1COSI = 0%` (`TV ≤ 3.42 × 10⁻¹⁶`) holds **by construction**, not as independent confirmation, and the author likely saw a difference between the two marginals. However, `pdf2D_M2M1` remained in the public archive with no README warning.
2. **Half-open `np.arange` off-by-one defect (not smearing):** Line `881` at `f75f22fd71bb` (line `909` at `346496dc81fd`) takes the mean of Jacobian-weighted densities in each `M1` bin, and line `915` (line `943` at `346496dc81fd`) resamples each `M2` row with half-open `np.arange(min_m1_slice, max_m1_slice, m1_bin_halfstep*2)`, leaving the highest occupied `M1` bin at zero (`n_steps` on line `914` / `942` is unused; `10.3–18.3%` of pre-normalization grid weight is omitted — not probability lost directly, because each model is renormalized). Replaying this public code path on `pdf2D_M2COSI` reproduces the released GLS `pdf2D_M2M1` planes to `TV ≤ 5.64 × 10⁻¹⁷` (`4.84 × 10⁻¹⁷` on `ModelAveraged`; restoring the omitted bins drops the mismatch from `4.16%` to `0.72%`, and conserving weight brings it to `0%`). All 6 per-model Zenodo archives share the script's 23 metadata and PDF keys (`PSR`, `massfunc`, `bestfit_*`) and exact `0.5` peak (line `922`): the 3 finalized GLS per-model files match `compute_Shapiro_pdfs.py` lines `1079–1133` in exact insertion order, while the 3 earlier `noGLS` files hold the same 23 keys in non-sequential dict order; only the two `ModelAveraged` archives omit per-model keys because they were produced by Bayesian model averaging. The replay confirms the numerical rule to float64 rounding, not authors’ intent.

The mismatch has a measurable consequence on threshold queries. Above 2.08 M☉, the 1D mass table allows 49.73–50.66% of the weight. The marginal from the 2D table allows 54.57–55.71%. The two released tables differ there by at least 3.91885 percentage points (3.91 percentage points rounded downward to two decimal places). On summary moments, `pdf_M1` gives `2.0822 ± 0.0703 M☉` (matching the published `2.08 ± 0.07 M☉`), while the `pdf2D_M2M1` marginal gives `2.0901 ± 0.0680 M☉` (`+0.0079 M☉`, about `0.11 σ`).

**NICER exposure and prevalence limits.** The Zenodo 4773599 README states the finalized GLS grids were *"supplied to external collaborators for use in their radius analysis"*, and the record has had 1 version since 6 July 2021, no Crossref erratum, and 1,637 unique downloads (1,727 file fetches as of 13 December 2026; downloads count fetches, not unique analyses). Checking four NICER radius papers shows none used `pdf2D_M2M1`: Riley et al. (2021) and Salmi et al. (2024) used bivariate Gaussian moments matching the consistent `pdf2D_M1COSI` plane (`0%` unmatched; note Riley’s `CustomPrior_GLS.py` inside an 8 GB archive was not downloaded, so the moment match is indirect), while Miller et al. (2021) and Dittmann et al. (2024) used independent Gaussian priors. Therefore, the discrepancy is a property of the released tables and a **latent risk** for future reuse — it gives no evidence against the published mass or published NICER radius results.

In our wider screen of 40 public Zenodo records (21 pinned in `observations.json` + 19 follow-up CC BY 4.0 records listed in full in [docs/SCREEN_40.md](docs/SCREEN_40.md); records over 50 MB screened from README only), 9 pinned records passed 1D KDE, quantile, sample-weight or population-curve checks without releasing paired 1D+2D grids; only **3 of 40** release directly comparable paired 1D + 2D probability grids: Zenodo 4773599 (material `3.0–5.6%` defect; all 8 files reproducible via `pnpm verify --audit-npz`), Zenodo 12702685 (SK+T2K joint neutrino oscillation ROOT histograms inside `DataRelease_JointFit.zip`, offline two-grid audit: certified small systematic residue `≤ 0.0161%` across 120 pairs verified by two independent solvers, cause unknown, `187×` smaller than J0740), and Zenodo 23129899 (Zhao, Junjie 2026 conformal scalar-tensor dark-sector release containing 200-bin 1D and 80×80 long-format 2D Planck 2018 `w–wa` CSVs; offline two-grid audit: pass `≤ 5.1 × 10⁻¹³`). The two follow-up comparable records use ROOT / two-grid long-format layouts and are not re-executed inside the browser's single-grid UI. With `K = 3` comparable archives and a non-exhaustive search, these results do not claim that table inconsistencies are common across all repositories.

## Dark energy

The browser uses stored physics constants and exact intervals at scale 10³⁶. It bounds the effect of the nuisance parameters ω_b, ω_c, θ* and Σm_ν. These quantities affect the fit. The original Python program `admit.py` also recomputes the distances from the source data.

The comparison uses the best Chevallier–Polarski–Linder (CPL) fit. The difference Δχ² is the canonical score minus the CPL score. A lower score means a closer fit. The original browser certificate gives lower bounds of 5.781887 for BAO plus the cosmic microwave background, 0.992544 for DES-Dovekie and 1.434565 for Union3.1. BAO means baryon acoustic oscillations.

For Pantheon+, the original example scored 0.324236 below the best CPL fit found. The original lower bound of −0.446990 alone leaves the sign open. A separate offline calculation bounds the global CPL fit for w₀ ∈ [−3, 1] and wₐ ∈ [−8, 4]. The browser verifies the digest of this additional record. It does not repeat the global optimization.

| Pantheon+ slope cap in reduced Planck units | Offline result for Δχ² |
|---|---:|
| None | ≤ −0.159798 |
| λ ≤ 2 | ≥ +1.864994 |
| λ ≤ 1 | ≥ +2.646034 |

The uncapped result follows from the CPL lower bound and the upper bound for one canonical field. Their difference is `1412.471918 − 1412.312120 = 0.159798`. The dial shows +2.01 and +2.78 for the two caps. These reference values lie inside the certified intervals.

The reversal holds for a distance surrogate. This model samples BAO at one effective redshift per bin. The uncapped examples are extremal non-phantom histories with sharp transitions. One short episode ends at exactly `z = 0.295`, inside a survey bin. DESI averages over a finite redshift range. The calculation does not establish the same reversal for that estimator.

The surrogate uses a trilinear ruler grid and a fixed early cosmic microwave background Gaussian constraint. The ruler grid assumes standard physics before recombination. The slope proof limits the scalar density ratio to 10⁻⁷ at recombination. That condition alone gives no such limit at earlier times.

Claude Opus 5.5 checked these bounds with separate code. The audit did not include external peer review. The [audit report](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md) confirmed the slope bounds with these caveats and confirmed the global CPL bounds. These results give no statistical significance level or p-value. The three supernova catalogues share objects. Combining their rows would count some supernovae more than once. The fields give H₀ values of 65.6–68.0 km/s/Mpc and do not resolve the Hubble tension.

## Dense matter

The conditional bracket bounds the largest matching density n⋆. The model follows the Koehn et al. chiral effective field theory band from 1.1 n_sat to n⋆. Above n⋆, the squared sound speed satisfies cₛ² ≤ 1/3. The model also requires M ≥ 2.08 M☉ and Λ₁.₄ ≤ 580.

| Outer layers | Stored n⋆ / n_sat | Reduction in bracket width |
|---|---|---:|
| Fixed soft crust | [1.584125910098, 1.588] | 66.62% |
| Variable layers | [1.62278007155, 1.638] | 86.95% |

Here n_sat is nuclear saturation density. The lower endpoints describe feasible examples. The upper endpoints bound the supremum. Neither bracket has an observational confidence level.

The browser checks the stored bounds, pressure band exit, mass and tidal enclosures, cover continuity and interval counts. The offline Python and C++ calculations used 256-bit interval arithmetic for the stellar structure and tidal equations. They covered 26,375 core intervals and 74 mass intervals. The cutaway and calipers use display samples.

The variable-layer example has a self-bound surface. Its energy density is 159.462 MeV/fm³ at zero pressure, about 937 MeV per baryon. This establishes feasibility under the assumptions. It does not describe a realistic iron crust.

## Your tables

The browser checks the supplied weights on one increasing grid (CSV, TSV, JSON or raw NumPy `.npz`, including `<f8`/`>f8`/`<f4`/`>f4`/`<i8`/`>i8`/`<i4`/`>i4`/`<u8`/`>u8`/`<u4`/`>u4`, `np.histogram2d` `n+1` bin-edge vectors, 1D+1D `.npz`, 2D matrix marginalization with explicit axis selection on generic square matrices to prevent orientation false positives, and optional threshold queries `X ≥ T`). Each column must have a positive total. Standard numeric `.npz` files work generally across supported dtypes (skipping auxiliary non-numeric/0-D/3D members); for pickled object arrays, the non-executing opcode walker specifically supports Zenodo’s `grid_PDF_data` protocol-3 500-bin dictionary layout (NumPy 1.x and 2.x `numpy._core.multiarray`) across all 8 Zenodo 4773599 archives, and rejects any unsupported opcodes or globals. The result gives the smallest share that cannot match under the closed-cell rule. It has no statistical confidence level. Galton’s 1886 table gives 57/464. This difference is expected. Averages of two parents vary less than individual heights. The browser still reports the mathematical verdict **✕ Excluded / Disagrees** and shows it in neutral colours (preserved even when entering a threshold query). The same calculation checks each move in the weight puzzles.

Local files stay on the device, enforced in production by `public/_headers` (`Content-Security-Policy` with `connect-src 'self'`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`). Journey saves completion flags in browser storage; Flat view uses session storage so fresh visits always open in 3D.
