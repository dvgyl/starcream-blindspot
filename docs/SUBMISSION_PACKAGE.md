# Blind Spot 2026 submission

## Key phrase connection

The theme is *After the headlines.* The submission has two sentences on one line. It contains 380 ASCII characters.

```text
PSR J0740+6620 made headlines in 2019 as the heaviest known neutron star, yet a half-open np.arange bug in its 2021 archive left its 1D and 2D mass tables disagreeing by 50% vs 55% above 2.08 solar masses for 5.5 years. After the headlines, archived scientific tables almost never get checked, so Starcream puts an exact browser verifier and referee report tool in anyone's hands.
```

## Description

The description has 7 lines and 1,948 ASCII characters with CRLF line endings. It has 1,942 characters with LF line endings. Both counts include the blank lines and exclude a final line ending.

```text
The problem and inspiration (Research infrastructure). Big findings make headlines, then their data land in open archives where almost nobody checks whether released tables agree. Inspired by statcheck (inconsistent printed tests in 49.6% of 16,695 psychology papers; 12.9% decision-changing) and journal desks like the AEA Data Editor and cascad, Starcream brings exact checks to archived data tables.

The finding and code cause. PSR J0740+6620 made headlines in 2019 as the heaviest known neutron star. Its 2021 Zenodo archive (Fonseca et al., 4773599; 1 version since July 2021, no erratum, 1,637 unique downloads) gives the pulsar mass twice. Above 2.08 solar masses, the 1D table gives 49.73-50.66% (~50%) while the 2D table gives 54.57-55.71% (~55%), a gap >=3.91 pp, with >=4.16% unmatched under closed-cell movement (3.01-5.61% across all 8 files; 67/96 archive pairs are exact 0%). Public PSRpy code (compute_Shapiro_pdfs.py:943) uses half-open np.arange, dropping each row's highest occupied bin and replaying the GLS planes within 5.7e-17 (restoring bins leaves 0.72%; conserving weight gives 0%). Four NICER radius papers examined used consistent tables or separate priors: a latent archive defect, not evidence against the published mass.

Screen and your tables. Screening 40 Zenodo records found 3 comparable 1D+2D grid archives: 4773599 (3.0-5.6% defect), SK+T2K 12702685 (<=0.0161% residue), and Planck 23129899 (pass). Drop any CSV, TSV, JSON or raw NumPy .npz locally, test a threshold (X >= 2.08), copy a Markdown referee report, and recheck in Python.

How it works and provenance. TypeScript BigInt and a 54.8 kB Rust WASM module verify exact integer bounds in 3D (43 three-way byte-for-byte matches with Python); change the certified claim by one unit and both engines catch it. Earlier work found the 4.16% cut; event work built the code cause, matrix, 40-record screen, 3D app, referee tool and MIT repo (LEDGER.md).
```

## Sources for the submission

| Claim | Record |
|---|---|
| 2019 headline | The Green Bank Observatory press release of 16 September 2019 reported 2.17 M☉. The published paper by Cromartie et al. in *Nature Astronomy* reported 2.14 M☉. [References](../REFERENCES.md) gives both. |
| Pulsar archive & 96-pair matrix | May 2021 archive by Fonseca et al., [Zenodo 4773599](https://zenodo.org/records/4773599) (1 version since 6 July 2021, no Crossref erratum, 1,637 unique downloads / 1,727 fetches as of 13 December 2026). Across all 8 files × 12 pairs, 67/96 pairs are exact `0%`; `pdf2D_M2M1` disagrees by `3.01–5.61%` across all 8 files (`4.1623859519%` on `ModelAveraged` `M1`, `4.5197351075%` on `M2`). Browser repair stages give `4.1623859519%`, `0.7207405137%` and `0%`. |
| Public `PSRpy` code cause | [`PSRpy/bin/compute_Shapiro_pdfs.py`](https://github.com/emmanuelfonseca/PSRpy/blob/346496dc81fd/PSRpy/bin/compute_Shapiro_pdfs.py) (lines 909, 943, 950; identical at commit `f75f22fd71bb`, 25 March 2021). Half-open `np.arange` leaves each row’s highest occupied `M1` bin at zero after density averaging, replaying the released GLS `pdf2D_M2M1` planes to `TV ≤ 5.64 × 10⁻¹⁷` (with peak `0.5`). Archive dictionary keys omit script metadata, so an unpublished post-processing step also ran. |
| NICER latent exposure | Four NICER radius papers examined (Riley 2021, Miller 2021, Salmi 2024, Dittmann 2024) did not use `pdf2D_M2M1`: Riley 2021 and Salmi 2024 match the moments of consistent `pdf2D_M1COSI` (`0%` unmatched), while Miller 2021 and Dittmann 2024 used independent Gaussian priors. [Scientific limits](../HONESTY.md) gives the scope. |
| Weight above 2.08 M☉ | Rounded outward, the 1D mass table allows 49.73–50.66% (`[49.7369%, 50.6531%]`) and the marginal from the 2D table allows 54.57–55.71% (`[54.5719%, 55.7059%]`). The difference is at least 3.91885 percentage points (`3.91` rounded downward to two decimal places). |
| 40-record Zenodo screen | 21 pinned records in `observations.json` + 19 follow-up CC BY 4.0 records = 40 records screened; `K = 3` release directly comparable 1D+2D probability grids: Zenodo 4773599 (`3.0–5.6%` material defect), [SK+T2K 12702685](https://zenodo.org/records/12702685) (`≤ 0.0161%` small residue across 120 pairs, cause unknown), and [Planck w–wa 23129899](https://zenodo.org/records/23129899) (`≤ 5.1 × 10⁻¹³`, pass). |
| statcheck & journal desks | Nuijten et al. (2016), *Behavior Research Methods* (49.6% and 12.9% refer to 16,695 papers with extracted printed NHST tests, not archived tables); AEA Data Editor (Vilhuber 2019, 2020), cascad (Pérignon et al. 2019, 2024), Odum Institute (Christian et al. 2018). See [References](../REFERENCES.md). |
| Before and during the event | The [provenance ledger](../LEDGER.md) separates the earlier research from the work done during the event. Application code is under the [MIT Licence](../LICENSE). |
| Pantheon+ | Claude Opus 5.5 checked the bounds with separate code in the [offline audit](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md). It confirmed `1412.471918 − 1412.312120 = 0.159798`. The audit did not include external peer review. The CPL parameter ranges are `w₀ ∈ [−3, 1]` and `wₐ ∈ [−8, 4]`. The point-redshift assumption matters at `z = 0.295`. |
| Neutron star & Galton | `event-qcd-brackets` checks the stored dense-matter bounds ([Scientific limits](../HONESTY.md)). `event-galton-heights` checks 928 parent-child pairs (`57/464`, expected regression to the mean). |
| Local NPZ / CSV & engines | Dropping raw `gridPDFs.J0740+6620.ModelAveraged.npz` reproduces `4.1623859519%` and `≥ 3.91 pp` live in the browser; the three-row CSV example in [README](../README.md) gives `50%`. The Rust module is `54,826` bytes; [worker tests](../tests/worker/three-way.test.ts) compare 43 three-way results across TS BigInt, Rust WASM and Python, and `pnpm parity` compares 49 TS/Python cases. |

## Demo sequence

The sequence lasts 104 seconds (16 seconds of margin before the 2:00 cutoff; 195 spoken words, 112 wpm overall, max 135 wpm per segment).

| Time | Screen (3D-first) | Narration |
|---|---|---|
| 0–12 s | 2019 headline flash, Zenodo 4773599 page (1 version since July 2021, 1,637 unique downloads), then the live 3D Observatory opens directly on the rotating 500-blade crystal with `Same star. Two archived tables. ~50% vs ~55% above 2.08 M☉.` | In 2019, this neutron star made headlines as the heaviest ever measured. Two years later, its mass entered a public Zenodo archive — twice. |
| 12–34 s | Click **Inspect pulsar audit →**. The 3D camera glides side-on to the 500 glass blades and translucent `2.08 M☉` threshold plane (`● ~50%` vs `♦ ~55%`, gold comb ridge across bins 233–457, `4.16%` unmatched and `✓ Engines agree`). | Ask both tables one question: heavier than 2.08 solar masses? The blue 1D table says about 50 percent. The gold 2D table says about 55 percent — a gap of at least 3.91 percentage points. Even inside every grid cell, 4.16 percent cannot match. |
| 34–58 s | Step the 3D repair lever (`4.16% → 0.72% → 0%`), watching the gold excess flatten and the `2.08 M☉` badge converge, then open **Proof → Sweep** showing the green/red 96-pair Archive Consistency Matrix and `PSRpy` line 943 (`np.arange`). | Public PSRpy code uses half-open np.arange, dropping each row's top mass bin and replaying the archive to 5.7 times 10 to the minus 17. Restoring those bins leaves 0.72 percent; conserving weight hits zero. 67 of 96 pairs match, and NICER papers used consistent tables — a latent archive defect, not a wrong mass. |
| 58–72 s | Click **Tamper 1 digit** on the 3D Brass Proof Wheel (`593863457888`). Glass fractures; the optical loupe shows the claimed vs computed integers side by side with **✓ Engines agree**. | Turn the Brass Proof Wheel to change the certified claim by one unit: the glass fractures, and TypeScript BigInt plus our 54.8 kilobyte Rust engine both catch the exact error. |
| 72–92 s | Click **Check CSV** in the top bar. Drop the raw Zenodo `ModelAveraged.npz` (or paste CSV), enter threshold `2.08`, see `4.1623859519%` and `≥ 3.91 pp` live, click **Copy referee report** and **Download proof**, then run `python3 python/verify_parity.py` in a terminal. | Drop a raw NumPy archive or any CSV locally, set a threshold like 2.08, copy a Markdown referee report, and recheck the proof in Python. |
| 92–104 s | Return to the 3D Observatory overview with `https://starcream-blindspot.dvgyl.workers.dev` and MIT repository visible. | After the headlines, referees and replication teams can verify archived tables in seconds — right in the browser. |
