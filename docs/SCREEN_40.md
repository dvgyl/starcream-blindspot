# 40-Record Zenodo Prevalence Screen

Starcream screened **40 public Zenodo records** across astronomy, cosmology, dense matter, and neutrino physics:

- **21 pinned records** in `public/evidence/observations.json` (SHA-256 verified in the browser's `Sweep` tab):
  - `1` material finding: [Zenodo 4773599](https://zenodo.org/records/4773599) (Fonseca et al. 2021, PSR J0740+6620, `3.01–5.61%` unmatched weight in `pdf2D_M2M1` across all 8 files; all 8 files reproduce directly via `pnpm verify --audit-npz`).
  - `9` records marked `PASS` checked 1D KDE grids, quantile tables, sample weights, or population curves (none release paired 1D+2D probability grids).
  - `1` record marked `PASS (structure only)`, `9` with no comparable grids, and `1` excluded for missing licence.
- **19 follow-up CC BY 4.0 records** (table below), searched via the Zenodo API (records larger than 50 MB were screened from their README only).

Across all **40 records**, only **K = 3** release directly comparable paired 1D and 2D probability tables (`4773599`, `12702685`, and `23129899`). The two follow-up comparable records (`12702685` ROOT histograms and `23129899` two-grid CSVs: 200-bin 1D vs 80×80 long-format 2D) were checked offline using an exact two-grid solver outside the browser's single-grid UI (these two offline results are not re-executed inside the browser app).

## 19 Follow-Up Zenodo Records (All CC BY 4.0)

| Zenodo ID | Content | Screen Status |
|---|---|---|
| [12702685](https://zenodo.org/records/12702685) | Super-Kamiokande + T2K joint neutrino oscillation fit (`DataRelease_JointFit.zip`, ROOT `TH1D/TH2D` and `TH1F/TH2F`, 120 1D-vs-2D MCMC posterior histogram pairs) | **Comparable (offline): certified small systematic residue `≤ 0.0161%`** (confirmed by greedy + Hall cut and Dinic max-flow, 187× smaller than PSR J0740, cause unknown) |
| [23129899](https://zenodo.org/records/23129899) | Zhao, Junjie (2026), *"A conformal scalar-tensor unified dark sector: from dark matter solitons to dark energy dynamics"* — 200-bin 1D CSVs and 80×80 (6,400-row) long-format 2D weighted CSVs of Planck 2018 `w–wa` chains | **Comparable (offline): pass (`≤ 5.1 × 10⁻¹³`)**, below 9-digit CSV rounding |
| [2612268](https://zenodo.org/records/2612268) | Fermi-LAT dwarf galaxies: 2D posterior maps and 1D limit curves (not paired probability tables) | Not comparable |
| [7741399](https://zenodo.org/records/7741399) | T2K 2023 oscillation release: 1D posteriors, 2D contours stored as `TGraph` only | Not comparable |
| [21284589](https://zenodo.org/records/21284589) | NOvA 2024: frequentist contours; `TH2D` objects are empty plot frames (sum `0`) | Not comparable |
| [22678622](https://zenodo.org/records/22678622) | NOvA 2026 sterile neutrino release: response/covariance matrices and contours | Not comparable |
| [23934639](https://zenodo.org/records/23934639) | Super-Kamiokande atmospheric 2023: `Δχ²` tables | Not comparable |
| [7929975](https://zenodo.org/records/7929975) | T2K `ν_μ` disappearance: `TGraph` contours only | Not comparable |
| [17596802](https://zenodo.org/records/17596802) | PSR J1231−1411: MCMC posterior samples | Not comparable |
| [24514665](https://zenodo.org/records/24514665) | PSR J0030+0451 combined `M–R`: posterior samples only | Not comparable |
| [24796111](https://zenodo.org/records/24796111) | NewAthena forecasts: samples and contour curves | Not comparable |
| [25002120](https://zenodo.org/records/25002120) | Gaia DR4 pulsar masses: thinned samples and summary tables | Not comparable |
| [18899347](https://zenodo.org/records/18899347) | Relativistic mean-field (RMF) equation of state: equal-weight samples | Not comparable |
| [4678703](https://zenodo.org/records/4678703) | Nonparametric neutron-star equation of state: CSV posterior samples | Not comparable |
| [5784510](https://zenodo.org/records/5784510) | r-process equation of state: HDF5 MCMC posterior samples | Not comparable |
| [16731688](https://zenodo.org/records/16731688) | Lyman-α figure data and pickled chains (pickled chains not opened) | Not comparable |
| [23317747](https://zenodo.org/records/23317747) | No public files in record | Not comparable |
| [4696232](https://zenodo.org/records/4696232) | Raaijmakers et al. (2021): 375 MB (> 50 MB screen cap); README lists samples and credible bands | Screened via README only |
| [12714032](https://zenodo.org/records/12714032) | Rutherford et al. (2024): 726 MB (> 50 MB screen cap); README only | Screened via README only |

## Limits

- The Zenodo search is non-exhaustive (keyword-based), and records larger than 50 MB were screened from their README only.
- With only `K = 3` directly comparable paired 1D+2D archives, this screen does **not** claim to measure how frequently table inconsistencies occur across all scientific archives.
