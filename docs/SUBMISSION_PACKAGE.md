# Blind Spot 2026 submission

## Key phrase connection

The theme is *After the headlines.* The submission has two sentences on one line. It contains 281 ASCII characters.

```text
PSR J0740+6620 made headlines in 2019 as the heaviest known neutron star. After the headlines, its two archived mass tables disagree on the chance that it exceeds 2.08 solar masses (about 50% vs 55%), and Starcream proves this table gap with exact arithmetic that anyone can rerun.
```

## Description

The description has 11 lines and 1,950 ASCII characters with CRLF line endings. It has 1,940 characters with LF line endings. Both counts include the blank lines and exclude a final line ending.

```text
The problem (Research infrastructure). Big results make headlines, and then their data go into public archives. Few readers check whether two tables in one archive agree. statcheck found at least one inconsistent reported test in 49.6% of 16,695 psychology papers, and a decision-changing one in 12.9%. It reads printed statistics, not archived tables. Starcream checks the tables.

The finding. PSR J0740+6620 made headlines in 2019 as the heaviest known neutron star. Its 2021 Zenodo archive (Fonseca et al., 1,637 unique downloads) gives the mass twice, as a 1D table and a 2D table. Ask both tables: what is the chance that the star is heavier than 2.08 solar masses? The 1D table says about 50% (49.73-50.66%). The 2D table says about 55% (54.57-55.71%), a gap of at least 3.91 percentage points. Even if every value moves anywhere inside its grid cell, at least 4.16% of the probability cannot match.

The likely cause. A regridding that omits the highest occupied mass bin in each row matches the release within 8e-14. Restoring those bins leaves 0.72% unmatched; a mass-conserving transfer leaves 0%. The archive cannot show the original code. The finding concerns the tables, not the published mass.

How it works. Starcream uses exact integers in your browser, so rounding cannot create or hide a gap. TypeScript BigInt and a 54.8 kB Rust WebAssembly module compute each result; exported proofs recheck in Python. All three agreed byte for byte on 43 comparisons. Change one proof digit and both browser engines catch it.

Your tables. Drop any CSV or JSON file with one grid and two weight columns; it stays on your device. Referees, archive editors and replication teams can verify a table before relying on it.

Provenance. The 4.16% cut and 50% vs 55% gap came from earlier research; event work added the reconstruction, three engines, 3D observatory and proof workbench. LEDGER.md lists prior work, sources and AI assistants.
```

## Sources for the submission

| Claim | Record |
|---|---|
| 2019 headline | The Green Bank Observatory press release of 16 September 2019 reported 2.17 M☉. The published paper by Cromartie et al. in *Nature Astronomy* reported 2.14 M☉. [References](../REFERENCES.md) gives both. |
| Pulsar | The three live checks use the May 2021 archive by Fonseca et al., Zenodo 4773599 (1,637 unique downloads as of 13 December 2026). The results are 4.1623859519%, 0.7207405137% and 0%. |
| Weight above 2.08 M☉ | Rounded outward, the 1D mass table allows 49.73–50.66% (`[49.7369%, 50.6531%]`) and the marginal from the 2D table allows 54.57–55.71% (`[54.5719%, 55.7059%]`). The difference is at least 3.91885 percentage points (`3.91` rounded downward to two decimal places). [Scientific limits](../HONESTY.md) gives the scope. |
| statcheck | Nuijten et al. (2016), *Behavior Research Methods*. The 49.6% and 12.9% shares refer to 16,695 papers with reported significance tests. They do not refer to archived tables. |
| Before and during the event | The [provenance ledger](../LEDGER.md) separates the earlier research from the work done during the event. |
| Pantheon+ | Claude Opus 5.5 checked the bounds with separate code in the [offline audit](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md). It confirmed 1412.471918 − 1412.312120 = 0.159798. The audit did not include external peer review. The CPL parameter ranges are w₀ ∈ [−3, 1] and wₐ ∈ [−8, 4]. The point-redshift assumption matters at z = 0.295. |
| Neutron star | `event-qcd-brackets` checks the stored bounds. [Scientific limits](../HONESTY.md) gives the assumptions and both intervals. |
| Galton | `event-galton-heights` checks 928 pairs. The incompatible share is 57/464. |
| Local CSV | The three-row example in the [README](../README.md) leaves 2 of 4 units unmatched, which is 50%. |
| Engines | The Rust module contains 54,826 bytes. The [worker tests](../tests/worker/three-way.test.ts) compare 43 results across the three engines. The separate `pnpm parity` run compares 49 TypeScript and Python results. |

## Demo sequence

The sequence lasts 105 seconds (15 seconds of margin before the 2:00 cutoff).

| Time | Screen | Narration |
|---|---|---|
| 0–11 s | The 2019 headline, the Zenodo 4773599 page (1,637 unique downloads), then the Observatory opens | In 2019, this neutron star made headlines as the heaviest ever measured. Two years later, its mass went into a public archive. Twice. |
| 11–33 s | **Flat view**, showing the gold comb against the smooth blue 1D curve, then opening Proof → Result | Ask both tables one question: heavier than 2.08 solar masses? The 1D blue table says about 50 percent. The 2D gold table says about 55 percent — a gap of at least 3.91 percentage points. Even if every point moves anywhere inside its grid cell, at least 4.16 percent cannot match. |
| 33–49 s | The repair lever steps from 4.16% → 0.72% → 0% | Leaving out the highest occupied mass bin in each row reproduces the release within 8 times 10 to the minus 14. Restoring those bins drops the gap to 0.72 percent; keeping all the weight brings it to zero. The archive cannot show the original code. This is about the tables, not the published mass. |
| 49–58 s | Back in 3D: turn the **Brass Proof Wheel**. Glass cracks; the loupe displays both integers and **✓ Engines agree**. | Change one proof digit. TypeScript BigInt and our 54.8 kilobyte Rust WebAssembly engine both catch the exact one-unit error. |
| 58–70 s | statcheck figures while the dome shutters shift in the background | statcheck found inconsistent reported tests in 49.6 percent of 16,695 psychology papers. Archived tables get far fewer checks. Starcream brings exact verification to the tables. |
| 70–90 s | **Your tables** loads the three-row CSV (all inputs visible, result 50%), exports the proof JSON, and Python verifies it in a terminal | Drop your own CSV — it stays on your device. Half the weight cannot match. Export the proof and recheck it independently in Python. |
| 90–105 s | Return to the Observatory overview with the live URL visible | Referees, archive editors and replication teams can verify a table before relying on it. After the headlines, anyone can rerun the arithmetic. |
