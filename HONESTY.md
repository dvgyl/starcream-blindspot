# Honesty Charter

This charter is non-negotiable. It applies to the code, the user interface, the README, the submission text and the video.

## 1. Exact attribution and chronology

- Attribute the press release *"Most Massive Neutron Star Ever Detected, Almost Too Massive to Exist"* to the **Green Bank Observatory (16 September 2019)**. It reports Cromartie et al. 2019 (*Nature Astronomy*, `2.14` solar masses). Do not call it a "*Nature Astronomy* headline".
- Attribute Zenodo record `4773599` (`2.08` solar masses) to **Fonseca et al. (May 2021)**. Describe it as "2021 follow-up data for the pulsar in the 2019 headline". The two are different analyses.
- Do not claim that the pulsar is still the most massive known neutron star.
- Do not write "one table says below 2.08 is more likely". The `pdf_M1` cell range `49.74%–50.65%` crosses 50%.
- Do not say that the published mass is wrong.

## 2. Exact citations and no unprovable claims

- For `statcheck` (Nuijten et al. 2016), use the exact figures: **49.6% of 16,695 papers** with extracted significance tests had at least one inconsistency, and in **12.9%** an inconsistency could have changed the statistical decision.
- For Euclid DR1, write **15,072 high-confidence strong-lens candidates**.
- Use no quotation that we did not verify. (We use no Perlmutter quote.)

## 3. Origin and scope on every verdict

- Every verdict shows a 4-field metadata line: arithmetic, origin, scope and calibration.
- Case 1 (pulsar) uses `posterior weights · cause unknown`. The tables contain probability weights. The discrepancy gives no probability that the published mass is wrong.
- Cases 2 and 3 use `not a probability`. The expanded view shows `Coverage unknown`.
- Do not claim a `p`-value or a sigma level from a deterministic bound.
- The software computes origin and scope. An imported file cannot set its own origin, scope or verdict.

## 4. Two-group tamper honesty

- **Group A:** a 1-byte edit to a pinned file changes its SHA-256 digest. The loader rejects the file.
- **Group B:** a 1-unit edit to an isolated arithmetic fixture fails the mathematical check. Example: `cut_supply[0]` changes from `593863457888` to `593863457887` against the claimed lower bound `41623859519`. The result is `⚠ Check failed · Short by 1 unit`.
- Say "Change this proof digit and the check fails."
- Show this text inside `Open proof` under "What this check cannot catch":

  > Someone who edits both a witness and its stored bounds can pass the arithmetic check alone; our pinned SHA-256 manifest catches altered files. Neither check proves that the underlying physics model or instrument calibration is true.

## 5. Sealed data and clean room

- The `PRIMER F410M` data and the `S07` (`COSJ100041+022807`) data stay sealed for the full event. We do not list, open, hash or use them.
- This repository contains no code from the pre-event code base. It contains no pre-event sandbox page, no pre-event verifier script, no `research-only` material and no private file paths.
- The pre-event master plan is superseded. We do not use its unseal plan, numbers or probability claims.
- We copy no pre-event data record into this repository until the organizers give permission. `LEDGER.md` records the status of each declared input.

## 6. Banned phrases

Do not use these phrases anywhere in this project:

`Nature Astronomy headline`, `nobody checked`, `almost nobody does it`, `nobody is paid`, `billions`, `warned`, `already proved they change a field`, `widely used`, `proven true`, `certified science`, `breakthrough`, `first ever`, `zero-assumption`, `external audit`, `100%`, `browser-verified masses`, `dark matter detected`, `published pulsar mass is wrong`, `Hubble tension solved`, `244 new event proofs`.

## 7. Scope rules

- A check proves arithmetic under a stated model. It does not prove physics, and it does not give a probability.
- Three audited cases in one field do not measure a base rate across science.
- We do not know the cause of the pulsar table mismatch.
- Case 2 is a stress test at about 3 times the published lens strength. It is not the Euclid ring and not Abell S1063.
- Case 3 audits our own DESI DR2 + Pantheon+SH0ES bound. It does not audit the DESI clustering pipeline.
- Report measured timings only. Do not publish a target as a measurement.
- Add "Reported to the authors" only if the email was actually sent.
