# Blind Spot 2026 submission

## Key phrase connection

The theme is *After the headlines.* The submission has two sentences on one line. It contains 219 ASCII characters.

```text
PSR J0740+6620 made headlines in 2019 as the heaviest known neutron star. After the headlines, Starcream finds at least 4.16% unmatched probability in two 2021 Zenodo tables, with no evidence against the published mass.
```

## Description

The description has 11 lines and 1,956 ASCII characters with CRLF line endings. It has 1,946 characters with LF line endings. Both counts include the blank lines and exclude a final line ending.

```text
Scientific claims often rest on archived data tables. Few readers check whether two tables in one archive agree. Starcream checks them with exact integers in your browser.

Pulsar. PSR J0740+6620 is among the heaviest known neutron stars. Its 2021 Zenodo archive (Fonseca et al.) gives the mass twice, as a 1D table and as a 2D table. Even if every value moves anywhere inside its grid cell, at least 4.16% of the probability cannot match. Above 2.08 M_sun, the tables differ by at least 3.92 percentage points. Two repairs explain the mismatch. Restoring the omitted bins leaves 0.72%, and a transfer that keeps all the weight leaves 0%. The finding concerns the tables. It gives no evidence against the published mass.

Why it matters. statcheck found at least one inconsistent reported test in 49.6% of 16,695 psychology papers, and a decision-changing one in 12.9%. It reads printed test statistics, not archived tables. Starcream applies the same idea to released probability grids. Journal referees, archive editors and replication teams can check a table before they rely on it.

Before and during the event. The 4.16% cut, the 3.92-point gap and the dense-matter interval code came from earlier research. The event work added the two-step reconstruction, the common-mixture bound, a fresh Zenodo extraction, all three engines, the 3D Browser Observatory and the Journey.

Your tables. Drop a local CSV or JSON file with one grid and two weight columns. It stays on your device. Galton's 1886 heights show an expected 57/464 difference.

Two engines. TypeScript BigInt and a 54.8 kB Rust WebAssembly module check each result independently. The Brass Proof Wheel changes one digit, and both engines catch it. Exported proofs recheck in Python. All three engines agreed byte for byte on 43 comparisons. The dark energy and dense-matter chambers add live checks and stored offline bounds. LEDGER.md credits the data sources and AI assistants.
```

## Sources for the submission

| Claim | Record |
|---|---|
| 2019 headline | The Green Bank Observatory press release of 16 September 2019 reported 2.17 M☉. The published paper by Cromartie et al. in *Nature Astronomy* reported 2.14 M☉. [References](../REFERENCES.md) gives both. |
| Pulsar | The three live checks use the May 2021 archive by Fonseca et al., Zenodo 4773599. The results are 4.1623859519%, 0.7207405137% and 0%. |
| Weight above 2.08 M☉ | The 1D mass table allows 49.74–50.65%. The marginal from the 2D table allows 54.57–55.71%. The difference is at least 3.91886 percentage points. [Scientific limits](../HONESTY.md) gives the scope. |
| statcheck | Nuijten et al. (2016), *Behavior Research Methods*. The 49.6% and 12.9% shares refer to 16,695 papers with reported significance tests. They do not refer to archived tables. |
| Before and during the event | The [provenance ledger](../LEDGER.md) separates the earlier research from the work done during the event. |
| Pantheon+ | Claude Opus 5.5 checked the bounds with separate code in the [offline audit](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md). It confirmed 1412.471918 − 1412.312120 = 0.159798. The audit did not include external peer review. The CPL parameter ranges are w₀ ∈ [−3, 1] and wₐ ∈ [−8, 4]. The point-redshift assumption matters at z = 0.295. |
| Neutron star | `event-qcd-brackets` checks the stored bounds. [Scientific limits](../HONESTY.md) gives the assumptions and both intervals. |
| Galton | `event-galton-heights` checks 928 pairs. The incompatible share is 57/464. |
| Local CSV | The three-row example in the [README](../README.md) leaves 2 of 4 units unmatched, which is 50%. |
| Engines | The Rust module contains 54,826 bytes. The [worker tests](../tests/worker/three-way.test.ts) compare 43 results across the three engines. The separate `pnpm parity` run compares 49 TypeScript and Python results. |

## Demo sequence

The sequence lasts 118 seconds.

| Time | Screen | Narration |
|---|---|---|
| 0–10 s | The 2019 headline, the 2021 Zenodo archive, then the 3D Browser Observatory opens | In 2019, PSR J0740+6620 made headlines as the heaviest known neutron star. Two years later, its mass tables went into a public archive. |
| 10–29 s | The legend shows **1D mass table** and **From 2D table**. The result reads 4.16%. The proof view shows the gap above 2.08 M☉. | Blue is the 1D mass table. Gold is the same mass from the 2D table. Even if every value moves inside its grid cell, at least 4.16 percent cannot match. Above 2.08 solar masses, the tables differ by at least 3.92 percentage points. |
| 29–45 s | The repair lever moves from 4.16% to 0.72% to 0%. The scientific limit appears. | Restoring the missing bins leaves 0.72 percent. A transfer that keeps all the weight brings it to zero. The archives cannot identify the production code. The mismatch gives no evidence against the published mass. |
| 45–57 s | The Brass Proof Wheel turns. The glass cracks. The loupe shows both integers and both engine marks. | Change one digit of the proof. TypeScript BigInt and Rust WebAssembly both catch it, and the values differ by exactly one unit. |
| 57–70 s | The statcheck figures. The dome shutters change from Darkroom to Daylight in the background. | statcheck found inconsistent reported tests in 49.6 percent of 16,695 psychology papers, and decision-changing ones in 12.9 percent. Starcream applies that idea to archived tables. |
| 70–94 s | **Your tables** reads the three-row CSV with every input on screen. The result reads 50%. The workbench exports the proof, and Python checks it. | Here is a table small enough to check by hand. Half the weight cannot match. The proof file goes to Python, which gets the same answer. |
| 94–104 s | Dark energy and dense matter. Labels mark the live checks and the stored offline bounds. | The same workbench checks a dark energy bound and a neutron-star bracket. Some checks run live, and others verify stored offline results. |
| 104–118 s | The camera returns to the Observatory | Journal referees, archive editors and replication teams can run this before they rely on a table. After the headlines, anyone can reproduce the arithmetic. |
