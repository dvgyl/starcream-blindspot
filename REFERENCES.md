# References and Related Work

Starcream combines standard mathematical tools — linear-programming and Farkas duality, Hall's marriage theorem, interval arithmetic, and proof-carrying verification — with browser-runnable exact integer certificates attached to public scientific data. This file cites the datasets, press coverage, papers, and related tools that our work builds on or compares against.

## Public Datasets and Scientific Papers

- **Baker, M. (2016).** *1,500 scientists lift the lid on reproducibility.* Nature 533, 452–454. `doi:10.1038/533452a`. Reports that more than 70% of surveyed researchers had tried and failed to reproduce another scientist's experiments.
- **Cromartie, H. T., Fonseca, E., Ransom, S. M., et al. (2020; published online Sept 2019).** *Relativistic Shapiro delay measurements of an extremely massive millisecond pulsar.* Nature Astronomy 4, 72–76. Reported a mass of `2.14 M☉` for PSR J0740+6620, covered by the Green Bank Observatory press release *"Most Massive Neutron Star Ever Detected, Almost Too Massive to Exist"* (16 September 2019).
- **Fonseca, E., Cromartie, H. T., Pennucci, T. T., et al. (2021).** *Refined Mass and Geometric Measurements of the High-Mass PSR J0740+6620.* ApJL 915, L12 (`arXiv:2104.00880`). Data release: [Zenodo 4773599](https://zenodo.org/records/4773599) (Version 1, published 19 May 2021, CC BY 4.0). Source of the `pdf_M1` and `pdf2D_M2M1` tables audited in Chamber 1.
- **DESI Collaboration (2025).** *DESI DR2 Results II: Measurements of Baryon Acoustic Oscillations and Cosmological Constraints.* (`arXiv:2503.14738`). Source of the 13 BAO distance measurements and covariance matrix used in Chamber 2.
- **Brout, D., Scolnic, D., Popovic, B., et al. (2022).** *The Pantheon+ Analysis: Cosmological Constraints.* ApJ 938, 110. Unbinned Type Ia supernova dataset and `STAT+SYS` covariance (`Pantheon+`).
- **DES Collaboration (2024/2025).** *DES-Dovekie* unbinned Type Ia supernova distance moduli and precision matrix (`1,820` supernovae).
- **Rubin, D., Aldering, G., Betoule, M., et al. (2023/2025).** *Union3.1* spline-compressed supernova distance nodes and inverse covariance (`22` nodes).
- **Lemos, P., & Lewis, A. (2023) / Planck Collaboration (PR3).** Early-`ΛCDM` compressed Planck Gaussian prior in `(θ*, ω_b, ω_c)`.
- **Bedaque, P., & Steiner, A. W. (2015).** *Sound velocity bound and neutron stars.* Physical Review Letters 114, 031103. Establishes the tension between the conformal sound-speed limit `c_s² ≤ 1/3` and two-solar-mass neutron stars.
- **Koehn, H., Rose, H., Pang, P. T. H., et al. (2024).** *From existing and new nuclear and astrophysical constraints on dense matter to a unified picture.* (`arXiv:2402.04172`). Source of the chiral-EFT pressure band used in Chamber 3.
- **Hebeler, K., Lattimer, J. M., Pethick, C. J., & Schwenk, A. (2013).** *Equation of state and neutron star properties constrained by nuclear physics and observation.* ApJ 773, 11. Source of the soft low-density crust model used for the fixed-crust bracket in Chamber 3.
- **Komoltsev, O., & Kurkela, A. (2022).** *How perturbative QCD constrains the equation of state at neutron-star densities.* Physical Review Letters 128, 202701. Source of the high-density pQCD endpoint constraint enforced on the Chamber 3 examples.
- **Galton, F. (1886).** *Regression Towards Mediocrity in Hereditary Stature.* Journal of the Anthropological Institute 15, 246–263. Source of the 928 child and mid-parent height pairs used as the built-in non-astronomy example in Chamber 4 (digital copy via [Rdatasets / HistData](https://vincentarelbundock.github.io/Rdatasets/doc/HistData/Galton.html)).

## Related Tools and Methods

| Tool or Paper | Focus | Relationship to Starcream |
|---|---|---|
| [statcheck](https://cran.r-project.org/package=statcheck) (Nuijten et al. 2016, *Behavior Research Methods*, `doi:10.3758/s13428-015-0664-2`) | Automated consistency checking of printed test statistics against reported p-values in published text (found inconsistencies in 49.6% of 16,695 papers with extracted NHST results, 12.9% decision-relevant). | Same spirit of automated post-publication verification, extended here to exact-integer compatibility proofs for released probability tables and inverse-problem bounds. |
| [Stanley et al. (2022)](https://arxiv.org/abs/2111.01091) and [Batlle et al. (2023)](https://arxiv.org/abs/2310.02461) | Optimization-based functional bounds for scientific inverse problems. | Closest methodological precedent for optimization bounds on physical models. Starcream packages such bounds as SHA-256-pinned, tamper-testable certificates that run in a browser. |
| [GetDist](https://getdist.readthedocs.io/en/latest/intro.html) | Marginalizing and plotting posterior samples from cosmological and astrophysical chains. | Standard downstream plotting tool. Starcream checks whether separately released marginal tables are mutually compatible across closed grid cells. |
| [Python Optimal Transport (POT)](https://pythonot.github.io/) | Numerical optimal-transport solvers in floating point. | Starcream replaces floating-point solver output with an exact-integer Hall-cut witness that anyone can verify and tamper-test in a browser without installing a solver. |
| [PrSAT](https://fitelson.org/PrSAT/) | Exact decision procedure for symbolic probability satisfiability. | Operates on symbolic probability constraints rather than released numerical tables with closed-cell movement. |
| [AlchemQ](https://arxiv.org/abs/2609.19160) and [Hall / min-cut evidence allocation](https://arxiv.org/abs/2610.37982) | Proof-carrying verification and Hall-cut certificates in other domains. | Related proof-carrying architectures outside browser-verified scientific data tables. |
