# Prior Work

Starcream uses standard mathematics: linear-programming and Farkas duality, Hall's theorem, interval arithmetic and proof-carrying code. We claim no new mathematics. This table credits the work that we build on and states the narrow part that we add.

| Prior work | What it does | What Starcream adds (claim only this) |
|---|---|---|
| [statcheck](https://cran.r-project.org/package=statcheck) (Nuijten et al. 2016, *Behavior Research Methods*, `doi:10.3758/s13428-015-0664-2`) | Checks printed p-values against the reported test statistics in text. | Exact closed-cell consistency checks for released probability tables and inverse-problem models under explicit assumption changes. |
| [GetDist](https://getdist.readthedocs.io/en/latest/intro.html) | Plots and marginalizes posterior samples. | A portable exact-integer discrepancy proof across separately released tables, when each value can move inside its closed cell. |
| [Python Optimal Transport (POT)](https://pythonot.github.io/) | Numerical optimal-transport solvers. | A solver-free, kilobyte-scale Hall-cut proof that a reader can verify and tamper-test in a browser. |
| [Stanley et al. 2022](https://arxiv.org/abs/2111.01091), [Batlle et al. 2023](https://arxiv.org/abs/2310.02461) | Optimization bounds for inverse problems. **This is the closest methodological precedent. We credit it first.** | Packaging such bounds as interactive, downloadable, browser-verifiable witnesses attached to real public observations. |
| [PyAutoLens](https://pyautolens.readthedocs.io/), [PixeLens](https://academic.oup.com/mnras/article/383/3/857/1033793), [Caustica](https://cianmroche.github.io/assets/caustica/) | Pixelized lens reconstruction, model ensembles and an interactive toy. | Real JWST pixel measurements, a whole-range exclusion, an explicit fit, a single-border flip and a browser tamper check. |
| [COWLS](https://github.com/Jammy2211/COWLS_COSMOS_Web_Lens_Survey) | Public JWST COSMOS-Web lens survey data (MIT). | Credited data source. |
| [Fonseca et al. 2021](https://arxiv.org/abs/2104.00880) / [Zenodo 4773599](https://zenodo.org/records/4773599) | Refined mass and geometry of PSR J0740+6620; released probability tables (CC BY 4.0). | Credited data source. We check the consistency of two of its released tables. |
| [DESI DR2](https://arxiv.org/abs/2503.14738) | Baryon acoustic oscillation measurements. | Credited data source for our own derived bound. |
| Bedaque & Steiner (2015, *Physical Review Letters*, "Sound velocity bound and neutron stars") | Shows tension between the conformal sound-speed bound and two-solar-mass neutron stars. | Credited context for pre-event nuclear-matter research. Not part of the event build. |
| Koehn et al. 2024 (arXiv:2402.04172) | Multi-messenger constraints on the dense-matter equation of state. | Credited context for pre-event nuclear-matter research. Not part of the event build. |

See [`PRIOR_ART_SEARCH.md`](PRIOR_ART_SEARCH.md) for the dated search log.
