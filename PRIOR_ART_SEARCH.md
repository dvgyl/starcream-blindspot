# Prior-Art Search Log

- **Date:** 2026-12-12 (searches run at about 18:35 UTC, after the 17:17 UTC phrase drop)
- **Method:** web search through the AI assistant's search tool (Claude Opus 5.5 session). A human did not yet repeat these searches.
- **Limit:** A search that finds nothing does not prove that nothing exists. These results support only the narrow statement "in our kickoff search we found no ...".

## Search 1: public report of the PSR J0740+6620 table mismatch

| Query | Result summary |
|---|---|
| `PSR J0740+6620 Zenodo 4773599 pdf_M1 pdf2D_M2M1 inconsistency` | Found the dataset record ([Zenodo 4773599](https://zenodo.org/record/4773599), CC BY 4.0, published 19 May 2021), the paper ([arXiv:2104.00880](https://arxiv.org/abs/2104.00880)) and related NICER work ([arXiv:2105.06980](https://arxiv.org/abs/2105.06980), [Zenodo 4697625](https://zenodo.org/records/4697625), [arXiv:2406.14467](https://arxiv.org/abs/2406.14467)). No result discusses a mismatch between `pdf_M1` and `pdf2D_M2M1`. |
| `Fonseca 2021 J0740+6620 mass posterior tables mismatch marginal` | Found papers that cite the `2.08` solar-mass result ([OSTI 1864772](https://www.osti.gov/biblio/1864772), [arXiv:2105.06981](https://arxiv.org/abs/2105.06981), [arXiv:2112.10824](https://arxiv.org/pdf/2112.10824)). They discuss the effect of the mass on equation-of-state results. No result reports a disagreement between the released tables. |

**Finding:** In this search we found no public report of the `>= 4.16%` full-grid mismatch.

**To do before submission:** search the Zenodo record comments, the NANOGrav issue trackers and the paper errata by hand. Record the result here.

## Search 2: tools for exact consistency checks on released tables

| Query | Result summary |
|---|---|
| `browser tool exact integer verification released probability tables consistency check` | Closest match: [PrSAT](https://fitelson.org/PrSAT/), a tool that decides whether a set of probability constraints is satisfiable and returns an exact model. PrSAT works on symbolic probability constraints, not on released numerical tables with closed-cell movement. Other results were unrelated exact-arithmetic papers. |
| `proof-carrying scientific results browser verifier optimal transport Hall cut certificate` | Found proof-carrying work in other fields, for example [AlchemQ (arXiv:2609.19160)](https://arxiv.org/pdf/2609.19160) (quantum circuits; Python and NumPy verifier) and a paper on Hall and min-cut certificates for evidence allocation ([arXiv:2610.37982](https://arxiv.org/pdf/2610.37982)). No result is a browser verifier for closed-cell table compatibility. |

**Finding:** In this search we found no zero-setup browser tool that checks closed-cell compatibility of released probability tables in exact integer arithmetic.

**Counterexamples and near matches to keep in mind:** PrSAT (exact probability satisfiability), statcheck (p-value consistency in text), POT (numerical transport), and proof-carrying verifiers in other fields. See [`PRIOR_WORK.md`](PRIOR_WORK.md).

## Features checked

For each near match we checked these features:

1. Does it accept two released 1D probability tables on a common grid?
2. Does it let each value move inside its closed midpoint cell?
3. Does it compute in exact integer or rational arithmetic?
4. Does it emit a certificate (Hall cut) that a third party can re-check?
5. Does it run in a browser with no installation?

No near match that we found has all five features.
