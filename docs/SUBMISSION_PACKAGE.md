# Blind Spot 2026 submission

## Key phrase connection

The theme is *After the headlines.* The submission has two sentences on one line. It contains 243 ASCII characters.

```text
In a 2016 Nature survey, more than 70% of respondents had tried and failed to reproduce another scientist's experiments. After the headlines, Starcream gives readers a way to check the arithmetic behind a published number in their own browser.
```

## Description

The description has 13 lines and 1,882 ASCII characters with CRLF line endings. It has 1,870 characters with LF line endings. Both counts include the blank lines and exclude a final line ending.

```text
Two public tables describe the mass of the same pulsar. At least 4.16% of their weight cannot match. Starcream lets you see where the excess starts and check the arithmetic yourself.

The 3D Browser Observatory opens in Space. Dome shutters switch the brass and obsidian bench between Darkroom and Daylight. The star map offers 16 tasks, including three weight puzzles. Flat view works without WebGL.

Pulsar. Glass blades show 500 mass bins for PSR J0740+6620 (Fonseca et al., 2021). Restoring omitted bins leaves 0.72% unmatched. Preserving weight during transfer brings it to zero. The archives cannot identify the production code. The mismatch gives no evidence against the published mass.

Dark energy. A lever limits the slope of a field's potential. In the Pantheon+ distance model, an uncapped field beats every CPL (w0-wa) fit in the tested range by at least 0.159798 in chi-squared. Caps of 2 and 1 reverse the result. One brief episode ends at z = 0.295. The model samples one point in a survey bin. The browser checks nuisance bounds. The global bounds passed an independent computational audit without external peer review.

Dense matter. A neutron-star cutaway shows pressure by radius. Calipers show a conditional density bracket. The browser checks stored bounds from offline calculations.

Your tables. Galton's 1886 heights leave 57/464 unmatched. You can drop a local CSV or JSON file. It stays on your device.

The Brass Proof Wheel changes one integer by one unit. The glass cracks and a loupe shows the exact difference. TypeScript BigInt and Rust WebAssembly (54.8 kB, about 22 kB with gzip) check the integers independently. The glass-and-brass workbench shows both times, exports proof files and checks them again. All three engines, including Python, agreed byte for byte on 43 comparisons. LEDGER.md credits the data sources and AI assistants.
```

## Sources for the submission

| Claim | Record |
|---|---|
| Reproducibility survey | Baker (2016), *Nature* 533, 452–454. [References](../REFERENCES.md) gives the citation. |
| Pulsar | The three live checks use Zenodo 4773599. The results are 4.1623859519%, 0.7207405137% and 0%. |
| Pantheon+ | The [offline audit](https://github.com/dvgyl/starcream/blob/ca4784a3b4077e00c2918fa8b13d08c555e9ede0/research/2026-12-12-cosmo-theorem/OPUS_AUDIT.md) confirmed 1412.471918 − 1412.312120 = 0.159798. The CPL parameter ranges are w₀ ∈ [−3, 1] and wₐ ∈ [−8, 4]. The point-redshift assumption matters at z = 0.295. |
| Neutron star | `event-qcd-brackets` checks the stored bounds. [Scientific limits](../HONESTY.md) gives the assumptions and both intervals. |
| Galton | `event-galton-heights` checks 928 pairs. The incompatible share is 57/464. |
| Engines | The Rust module contains 54,826 bytes. The [worker tests](../tests/worker/three-way.test.ts) compare 43 results across the three engines. The separate `pnpm parity` run compares 49 TypeScript and Python results. |

## Demo sequence

The sequence lasts 118 seconds.

| Time | Screen | Narration |
|---|---|---|
| 0–12 s | Space view, then the first verdict and both engine times | Two public tables describe one pulsar. How closely can the numbers agree, even if we allow for rounding? |
| 12–33 s | The magnifier at bin 233, followed by both repair steps | More than four percent of the weight has nowhere to go. Restoring the missing bins brings that below one percent. A transfer that preserves weight removes the rest. The discrepancy concerns the tables. |
| 33–47 s | The wheel turns. The loupe shows the two integers. | One digit changed. Both engines found the same error. The two values differ by exactly one unit. |
| 47–60 s | The map opens. Darkroom gives way to Daylight. | Each destination has four tasks. The dome shutters change the light. The numbers stay the same. |
| 60–80 s | Pantheon+ at z = 0.295, followed by both slope caps | The uncapped field fits better in this distance model. Limiting the slope reverses the result. This switch lands exactly where the model samples a whole redshift bin. |
| 80–94 s | The neutron-star cutaway moves from the centre to the surface | Pressure falls as we move out. The calipers show the allowed density interval under these assumptions. The browser checks the stored bounds. |
| 94–106 s | Galton’s heights, the first weight puzzle and a local CSV file | Moving one gold unit solves this puzzle. The same arithmetic can check two columns from your own file. |
| 106–118 s | The workbench exports a proof and rechecks it in Flat view | Here is the proof file. Another reader can repeat the calculation and compare every exact value with the claim. |
