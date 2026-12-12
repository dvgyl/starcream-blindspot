# Verification Scope and Scientific Boundaries

Every number in Starcream carries an explicit scope statement describing what the browser verifies live, what runs offline in Python or C++, and what the math does and does not establish. An arithmetic check proves consistency or a bound under a stated model. It never proves that the underlying physical model or instrument calibration is true, and a deterministic bound is not a statistical significance level.

## 1. What Each Chamber Verifies

### Chamber 1 — PSR J0740+6620 Mass Tables
- **Verified live in the browser:** Exact-integer closed-cell optimal transport and Hall-cut verification across all 500 `M1` nodes for the official released tables (`≥ 4.1623859519%` unmatched), Step 1 keeping the dropped top bin (`≥ 0.7207405137%`), Step 2 using mass-conserving transfer (`0.0000000000%`), the common-mixture floor across arbitrary timing-model weightings (`≥ 3.6250014050%`, attained by `DMX3.0` alone), and the isolated Hall-cut tamper check.
- **Attribution and chronology:** The 16 September 2019 press release *"Most Massive Neutron Star Ever Detected, Almost Too Massive to Exist"* was issued by the Green Bank Observatory for Cromartie et al. (`2.14 M☉`, *Nature Astronomy*). Zenodo record `4773599` (`2.08 M☉`) is the separate May 2021 follow-up release by Fonseca et al. (*ApJL*, CC BY 4.0).
- **Scientific boundaries:** The public archives establish the two-step regridding mechanism to below `8 × 10⁻¹⁴` in total variation (`7.58 × 10⁻¹⁴` on the model average), but they cannot uniquely identify the production code or author intent. The table discrepancy gives no evidence that the published pulsar mass is wrong, and the `pdf_M1` closed-cell mass above `2.08 M☉` (`49.74%–50.65%`) crosses 50%.

### Chamber 2 — Canonical Dark Energy Against DESI DR2
- **Verified live in the browser:** `BigInt` interval branch-and-bound (`10³⁶` fixed scale) over the nuisance space `(ω_b, ω_c, θ*, Σm_ν ∈ [0.06, 0.30] eV)` using SHA-256-pinned physics constants for all four catalogues (DESI DR2 + CMB alone, plus Pantheon+, DES-Dovekie, and Union3.1).
- **Verified offline:** Full distance-likelihood replay from raw public files runs in Python (`admit.py`), independently cross-checked with `scipy.integrate.quad` to `< 4 × 10⁻⁸` in `χ²` and exact CAMB 2.0.5 (`≤ 0.0026` grid interpolation difference).
- **Scientific boundaries:**
  - The comparison is strictly against the best two-parameter `CPL (w0–wa)` fit, not against arbitrary unconstrained crossing histories (an unrestricted crossing history reaches `χ² = 1395.58` on Pantheon+).
  - On Pantheon+, the explicit canonical witness (`1412.3117`) beats the best CPL fit found (`1412.6359`) by `Δχ² = −0.324`, while the certified interval lower bound is `−0.447`, leaving the sign against an uncertified global CPL minimum open.
  - The optimal canonical witnesses are extremal non-phantom histories (`−1 < w < 1, V > 0`) with sharp transitions (`~2 × 10⁻⁶` in `ln(1+z)`) aligned with DESI effective redshifts (`z = 0.510` and `z = 0.295`), not physically smooth slow-roll potentials.
  - All differences are raw `χ²` comparisons without degrees-of-freedom penalties, so no `σ` level or `p`-value follows. Pantheon+, DES-Dovekie, and Union3.1 share supernovae and cannot be combined. The canonical witnesses give `H0 = 65.6–68.0 km/s/Mpc` and do not ease the Hubble tension.

### Chamber 3 — Dense-Matter Sound-Speed Bracket
- **Verified live in the browser:** Exact-integer consistency of the stored brackets (`[1.584125910098, 1.588]` fixed soft crust and `[1.62278007155, 1.638]` variable outer layers), width reductions (`66.62%` and `86.95%`), chiral-EFT band exit, mass and tidal enclosures, cover continuity, and interval counts (`26,375` core intervals and `74` mass intervals).
- **Verified offline:** The `2⁻²⁵⁶` interval TOV+Love ODE enclosures and upper-bound partition proofs ran offline in Python and C++, cross-checked against an independent SciPy `DOP853` integrator and numerical counterexample search.
- **Scientific boundaries:** Both brackets are conditional mathematical intervals under the stated Koehn et al. chiral-EFT band, `c_s² ≤ 1/3` above `n⋆`, `M ≥ 2.08 M☉`, and `Λ₁.₄ ≤ 580`, with no observational confidence level. The variable-outer-layer lower example (`1.62278 n_sat`) is a mathematical feasibility point permitted by those assumptions rather than a physical iron-crust neutron star, because it has a finite self-bound surface density (`ε = 159.462 MeV/fm³` at `P = 0`, roughly `937 MeV/baryon`). Displayed EOS curves and radial profiles are visualization samples, not proof inputs.

### Chamber 4 — Check Your Own Tables
- **Verified live in the browser:** Exact closed-cell optimal transport and Hall-cut certification on any user-loaded CSV or JSON pair (up to 2 MiB) or the built-in Galton (1886) and pulsar examples. Files stay strictly on the user's device.
- **Scientific boundaries:** The check computes the exact minimum incompatible weight under closed midpoint cells for the weights as supplied. It is a deterministic accounting bound, not a statistical hypothesis test.

## 2. Tamper Testing and Trust Boundaries

Starcream separates two independent integrity checks:

- **Input integrity (SHA-256 manifest):** Every bundled event file in `public/evidence/event/` is pinned by byte length and SHA-256 digest in `src/evidence/event-pins.ts`. Modifying a single byte causes the loader to reject the file before decoding.
- **Arithmetic integrity ("Change this proof digit"):** Editing a stored proof integer by 1 unit causes the exact-integer check to fail by exactly 1 unit. Imported proofs are always recomputed from scratch; any verdict, origin, or scope string embedded in an imported file is ignored.

As displayed in the interface under *What this check cannot catch*:

> Someone who edits both a witness and its stored bounds can pass the arithmetic check alone; our pinned SHA-256 manifest catches altered files. Neither check proves that the underlying physics model or instrument calibration is true.

## 3. Clean-Room and Blinding Boundary

- Held-out JWST lens datasets (`PRIMER F410M` and `S07` / `COSJ100041+022807`) remain strictly sealed and are neither opened nor included anywhere in this repository.
- This repository contains only the clean-room TypeScript verification engine, independent Python parity verifier, tests, documentation, and four curated event JSON records. Pre-event code and research archives live in the separate research repository and are not copied here.
