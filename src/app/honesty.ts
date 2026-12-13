/**
 * Required scope and honesty text per chamber. The visual layer must show the
 * scope badge and every required line whenever the chamber is visible. It may
 * restyle them. It must not shorten, hide or reword them.
 *
 * The full caveat lists come from the event records (see views.ts).
 */
import type { ChamberId } from "./state.ts";

export interface ChamberHonesty {
  /** Short title of the chamber. */
  readonly title: string;
  /** What the browser checks, as a badge next to the verdict. */
  readonly scope: string;
  /** Lines that stay visible with the verdict. */
  readonly required: readonly string[];
}

export const HONESTY: Readonly<Record<ChamberId, ChamberHonesty>> = Object.freeze({
  pulsar: {
    title: "PSR J0740+6620 mass tables",
    scope: "Live exact transport on the released tables, checked in your browser",
    required: [
      "PSRpy derives pdf_M1 from pdf2D_M1COSI. The 0% mismatch follows by construction. It provides no independent confirmation.",
      "The replay averages Jacobian-weighted heights in each M1 bin. It then omits the highest occupied bin in each M2 row. This omission explains most of the 4.16% mismatch.",
      "The replay reproduces the released GLS planes within 5.7e-17 in total variation; all 6 per-model archives share PSRpy's 23 keys and 0.5 peak (the 3 GLS files in exact insertion order), while the two model-averaged files omit per-model metadata.",
      "The tables give no evidence against the published pulsar mass.",
      "Weights are posterior weights. The mismatch gives no probability that a published value is wrong.",
    ],
  },
  cosmology: {
    title: "Canonical dark energy against DESI DR2",
    scope: "Checked stored physics constants + browser BigInt nuisance bounds; full distance replay in Python admit.py",
    required: [
      "The witnesses are extremal non-phantom histories, not physically smooth potentials.",
      "The comparison is against the best CPL (w0-wa) fit only.",
      "These are chi2 comparisons. No sigma level and no p-value follow.",
      "Pantheon+, DES-Dovekie and Union3.1 share supernovae. Do not combine the rows.",
      "For Pantheon+ the original browser certificate leaves the sign of canonical minus CPL open. The separate offline bounds apply to a point-redshift distance model. The uncapped switch ends within a bin at z = 0.295.",
    ],
  },
  qcd: {
    title: "Dense-matter bracket for n*",
    scope: "Checked stored bounds; 26,375 core + 74 mass intervals and the 256-bit interval ODE enclosures were verified offline (Python and C++)",
    required: [
      "Conditional mathematical intervals. They have no observational confidence level.",
      "The upper endpoints bound suprema; the lower endpoints are feasible examples.",
      "The variable-outer-layer example is a feasibility point, not a realistic neutron star.",
      "EOS curves, band samples and radial profiles are display samples. They are not part of the proof.",
    ],
  },
  tables: {
    title: "Check your own tables",
    scope: "Live exact transport on the tables you give, checked in your browser; weights as given",
    required: [
      "Your file stays on this device. Nothing is uploaded.",
      "The check measures how much weight cannot match. It is not a statistical test.",
    ],
  },
});
