# What Starcream checks

A proof file records a calculation and its assumptions. The browser can check the arithmetic. That check cannot establish that an instrument was calibrated correctly or that a physical model describes nature.

## Live checks and stored results

TypeScript BigInt and Rust WebAssembly (WASM) use exact integers. They share the input reader. Each engine computes its own result for the five observatory checks. The worker compares the complete canonical output, including the verdict and exact values. The workbench reports the time for each engine after input preparation. These times exclude file loading and drawing.

**✓ Engines agree** can appear beside **Check failed**. This means both engines found the same error. The Brass Proof Wheel changes one stored integer by one unit. The loupe displays the claimed and computed values. Restoring the digit repeats the check.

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

DMX3.0 alone reaches the common minimum. The reconstruction averages Jacobian-weighted heights in each M1 bin. It then omits the highest occupied M1 bin in each M2 row. The resulting distributions differ from the releases by less than 8 × 10⁻¹⁴ in total variation. The archives cannot identify the production code or its authors’ intent.

The mismatch has a measurable consequence. Above 2.08 M☉, the 1D mass table allows 49.74–50.65% of the weight. The marginal from the 2D table allows 54.57–55.71%. The two released tables differ there by at least 3.91886 percentage points.

The weights describe a posterior distribution. The discrepancy is a property of the released tables. It gives no evidence against the published mass. Starcream makes no claim about later papers that used these tables.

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

The browser checks the supplied weights on one increasing grid. Each column must have a positive total. The result gives the smallest share that cannot match under the closed-cell rule. It has no statistical confidence level. Galton’s 1886 table gives 57/464. This difference is expected. Averages of two parents vary less than individual heights. The browser still reports the mathematical verdict **✕ Excluded / Disagrees** and shows it in neutral colours. The same calculation checks each move in the weight puzzles.

Local files stay on the device. Journey saves completion flags in browser storage. The held-out lens data remain sealed and outside this repository.
