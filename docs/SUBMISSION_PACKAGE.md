# Submission package

This file holds the text for the Blind Spot 2026 submission form. Copy each text block exactly. The counts below were measured with Python (`len()` on the text, with every line end as CRLF).

## 1. Key Phrase Connection

Key phrase: "After the headlines." Tagline: "Build for a problem that left the news but never got solved."

Limit: 2 sentences. Measured: 2 sentences, 280 ASCII characters, 1 line.

```text
A 2016 Nature survey found that more than 70% of researchers had failed to reproduce another scientist's experiments; the news moved on, and the problem stayed. Starcream gives a published number a small proof file, so any browser can repeat its arithmetic in exact whole numbers.
```

## 2. Submission Description

Limit: 2,000 ASCII characters including CRLF line ends. Measured: 1881 characters with CRLF (1869 with LF), 13 lines, ASCII only.

```text
Starcream is a proof checker for published scientific numbers. Each result comes with a small proof file. Your browser repeats the arithmetic in exact whole numbers inside a Web Worker, with no server. Change one proof digit and the check fails by 1 unit.

Four chambers:

1. Pulsar PSR J0740+6620 (Fonseca et al. 2021, Zenodo 4773599). Two released mass tables disagree: at least 4.16% of the weight cannot match. Inspecting the released archives recovers a two-step regridding mechanism (TV below 8e-14). Restore the dropped top bin: 0.72%. Add a mass-conserving transfer: 0.00%. One cut bounds every common timing-model mixture at 3.625%. The archives do not identify the production code, and the tables give no evidence against the published mass.

2. Dark energy. Extremal non-phantom histories against DESI DR2 with CMB and three supernova catalogues. The browser re-proves the nuisance-stage chi2 bounds with BigInt interval arithmetic; the full distance replay runs in Python. With BAO + CMB, canonical chi2 minus the best CPL (w0-wa) fit is at least 5.78. On Pantheon+, the explicit canonical witness beats the best CPL fit found by -0.32, while the certified lower bound (-0.45) leaves the sign against the global CPL minimum open. These are chi2 comparisons, not sigma levels.

3. Dense matter. A conditional bracket for the density where c_s^2 <= 1/3 must fail under the Koehn et al. chiral-EFT band: 1.58412 to 1.588 n_sat with a fixed crust. The browser verifies the stored bounds; the 26,375 interval proofs ran offline in Python and C++.

4. Your own tables. Load a CSV or JSON file, or try Galton's 1886 heights. Nothing is uploaded.

An independent Python verifier gives byte-identical results on 49 parity cases. Every event file is pinned by SHA-256. Built at the event with AI assistance (Claude Opus 5.5, GPT 6.3 Astra); LEDGER.md lists each item.
```

Sources of each number:

| Number in the text | Source |
|---|---|
| 4.16%, 0.72%, 0.00%, 3.625% | Live checks `event-pulsar-official`, `event-pulsar-keep-dropped-bin`, `event-pulsar-mass-transfer`, `event-pulsar-common-cut` (4.1623859519%, 0.7207405137%, 0.0000000000%, 3.6250014050%). |
| 5.78 and the Pantheon+ sign | Live checks `event-cosmo-bao` (gap lower bound 5.781887) and `event-cosmo-pantheon` (gap lower bound -0.446990). |
| 1.58412 to 1.588 n_sat, 26,375 | Live check `event-qcd-brackets` (stored bracket [1.584125910098, 1.588]; 26,375 core intervals). |
| 49 parity cases | `node scripts/parity.mjs` (49/49 cases identical). |
| More than 70% of researchers | Baker, M. (2016). 1,500 scientists lift the lid on reproducibility. *Nature* 533, 452-454. |

## 3. Demo video shot list

Target: under 120 seconds. Measured: 226 words in the shot list, 153 spoken words (about 80 words per minute).

| Time | Screen | Voice-over |
|---|---|---|
| 0-10 s | Title card, then the app loads | "Published numbers rarely come with a check you can run. Starcream gives each one a proof file, and your browser repeats the arithmetic in exact whole numbers." |
| 10-40 s | Chamber 1: the pulsar tables. Select official, then step 1, then step 2 | "Two released mass tables for pulsar J0740 disagree: 4.16 percent of the weight cannot match. A two-step regridding rule explains it. Restore the dropped bin: 0.72 percent. Add a mass-conserving transfer: zero." |
| 40-52 s | Press "Change this proof digit" | "Change one proof digit and the check fails by one unit." |
| 52-72 s | Chamber 2: dark energy. Select BAO, then Pantheon | "Extremal non-phantom histories against DESI data. The browser re-proves the nuisance bounds; Python replays the distances. These are chi-squared comparisons with the best CPL fit, not sigma levels." |
| 72-88 s | Chamber 3: dense matter. Show the bracket and the star profiles | "Under a chiral-EFT pressure band, the sound-speed limit must fail between 1.584 and 1.588 times saturation density. The browser checks the stored bounds." |
| 88-108 s | Chamber 4: load a CSV file, then the Galton example | "Load your own two tables. Nothing leaves your device. Galton's 1886 heights: 12.3 percent cannot match." |
| 108-118 s | Download a proof, then re-import it | "Download the proof. Anyone can check it again, in a browser or with our Python verifier." |

Rules for the recording:

- Record the real app. Do not speed up a check. Keep the measured "ms" text on screen.
- Keep the scope badge and the required lines visible in every chamber shot.
- Give no sigma level or p-value, and stay within the verified scope in `HONESTY.md`.
