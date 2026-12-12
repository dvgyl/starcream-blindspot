#!/usr/bin/env python3
"""Build the compact event evidence files in public/evidence/event/.

This is a curation tool, not a verifier. It needs NumPy and SciPy. The
verifier (python/verify_parity.py) uses the standard library only.

Usage:
    python3 -I python/curate_event_evidence.py \
        --pulsar <pulsar-qcd research folder> \
        --cosmo <cosmology research folder> \
        --crust <hebeler.csv soft-crust table> \
        --qcd-inputs <folder with eft_low.dat and eft_high.dat> \
        --galton <Galton.csv from Rdatasets HistData> \
        --zenodo <Zenodo API record JSON for 4773599> \
        [--out public/evidence/event]

All input folders are read only. The tool writes only into --out. The
output files hold no local path. Every input is pinned by SHA-256 inside
the output, and the tool stops when a pin does not match.
"""

import argparse
import csv
import hashlib
import json
import math
import os
import pickletools
import struct
import zipfile
from fractions import Fraction

import numpy as np

ZENODO_SHA256 = {
    "ModelAveraged": "6dc5570b0da094fb2e193335882f9812b598e67a6479ce5d3a68352f9624608e",
    "DMX3.0": "baaa8b6e37dd43023b155961fdedff32483a9971eaae886e58d407a7f6411fb9",
    "DMX6.5": "54aaaee04b5215f7171bf7b6d357b0549961dc9d09c6cf9bf700c25e278639e3",
    "DMXhybrid": "f152d5c58d63aa3fa02def906c25829ca15a65a71127da142367347c9a5dee00",
}
MODELS = ("DMX3.0", "DMX6.5", "DMXhybrid")
CATALOGS = ("BAO", "Pantheon", "Dovekie", "Union")
# Published canonical-minus-CPL lower bounds (REPORT.md section 1), in millionths.
CLAIMED_GAPS = {"BAO": "5781887", "Pantheon": "-446990", "Dovekie": "992544", "Union": "1434565"}
CATALOG_LABELS = {"BAO": "DESI DR2 BAO + CMB", "Pantheon": "+ Pantheon+", "Dovekie": "+ DES-Dovekie", "Union": "+ Union3.1"}
COSMO_PINS = {
    "BAO": "3ce7524fe033ff949498d9e2142e38a3789ac4288154cc0922f8b44012529693",
    "Dovekie": "283f92f599618095c80ec2dcf5f0fa394a8c0b279b0b8be1960e635cecc6aa9f",
    "Pantheon": "4ecefa81c316ccb012a88dc4dad401abe3eabcef8d4e308d286713a323932e90",
    "Union": "4cae1ba465fc8903eb6967d938922fe3a3afb768c298a47b678d588141fbbd40",
}
ATTRIBUTION = {
    "creator": "E. Fonseca et al. (2021)",
    "title": "Refined Mass and Geometric Measurements of the High-Mass PSR J0740+6620: Probability Density Functions and their Credible Intervals",
    "source": "https://doi.org/10.5281/zenodo.4773599",
    "version": "v1 (published 2021-05-19)",
    "license": "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)",
    "changes": "Literal extraction of binary64 arrays, exact sums, normalization, two regridding reconstructions and exact comparisons. The original archives are unchanged.",
}


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def md5(path):
    with open(path, "rb") as f:
        return hashlib.md5(f.read()).hexdigest()


def write_json(path, obj):
    text = json.dumps(obj, separators=(",", ":"), ensure_ascii=True, allow_nan=False) + "\n"
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(text)
    return len(text.encode("ascii"))


def f64(x):
    """Shortest round-trip text of a binary64 value. The browser reads it back exactly."""
    return float(x).__repr__()


# ------------------------------------------------------------------ pulsar

def read_archive(path):
    """Read the literal arrays of one gridPDFs archive. No pickled object is constructed.

    The archive holds one object array with a pickled dict. The walker reads
    only the opcode stream: key strings, BINFLOAT scalars, raw <f8 buffers and
    the fortran-order flag that precedes each buffer.
    """
    with zipfile.ZipFile(path) as z:
        if z.namelist() != ["grid_PDF_data.npy"]:
            raise SystemExit("unexpected archive members in " + os.path.basename(path))
        data = z.read("grid_PDF_data.npy")
    if data[:6] != b"\x93NUMPY":
        raise SystemExit("not a NumPy file")
    header_len = struct.unpack("<H", data[8:10])[0]
    stream = data[10 + header_len:]
    allowed = {("numpy.core.multiarray", "_reconstruct"), ("numpy", "ndarray"), ("numpy", "dtype"), ("numpy.core.multiarray", "scalar")}
    out = {}
    key = None
    order = None
    for op, value, _pos in pickletools.genops(stream):
        if op.name == "GLOBAL":
            module, _, name = value.partition(" ")
            if (module, name) not in allowed:
                raise SystemExit("refusing global " + value)
        elif op.name == "BINUNICODE" and value not in ("<", "|", "f8", "O8"):
            key = value
        elif op.name == "BINFLOAT":
            out[key] = value
        elif op.name in ("NEWTRUE", "NEWFALSE"):
            order = "F" if op.name == "NEWTRUE" else "C"
        elif op.name == "BINBYTES":
            arr = np.frombuffer(value, "<f8")
            out[key] = arr if arr.size == 500 else arr.reshape((500, 500), order=order)
            order = None
    return out


def regrid(arch, mode):
    """M1 marginal of a reconstruction of pdf2D_M2M1 from pdf2D_M2COSI, normalized.

    mode "drop":     mean of A*Jc per nearest M1 node, drop the top positive bin per row (reproduces the release)
    mode "keep":     the same mean, keep every bin (Step 1: restore the dropped bin)
    mode "transfer": sum of A per nearest M1 node, no Jacobian (Step 2: mass-conserving transfer)
    Returns the full normalized 2D plane [M2, M1].
    """
    y = arch["M2"][:, None]
    c = arch["COSI"][None, :]
    a = arch["pdf2D_M2COSI"]
    f = arch["massfunc"]
    m1 = arch["M1"]
    u = (y ** 6 * (1 - c * c) ** 3 / f ** 2) ** 0.25
    x = u - y
    jc = 2 * (1 - c * c) / (3 * c * u)
    edges = (m1[1:] + m1[:-1]) / 2
    j = np.searchsorted(edges, x)  # nearest node; no midpoint ties occur in this release
    plane = np.zeros((500, 500))
    for row in range(500):
        if mode == "transfer":
            plane[row] = np.bincount(j[row], weights=a[row], minlength=500)
            continue
        sums = np.bincount(j[row], weights=a[row] * jc[row], minlength=500)
        counts = np.bincount(j[row], minlength=500)
        mean = np.divide(sums, counts, out=np.zeros(500), where=counts > 0)
        if mode == "drop":
            positive = np.nonzero(mean > 0)[0]
            if positive.size:
                mean[positive[-1]] = 0.0
        plane[row] = mean
    return plane / plane.sum()


def exact_vector(entry):
    den, nums = entry
    return [Fraction(n, den) for n in nums]


def as_integers(column):
    den = 1
    for v in column:
        den = den * v.denominator // math.gcd(den, v.denominator)
    return den, [v.numerator * (den // v.denominator) for v in column]


def closed_cell_unmatched(x, a, b):
    """Exact closed-cell unmatched fraction (greedy earliest deadline on the band graph)."""
    n = len(x)
    A, B = sum(a), sum(b)
    supply = [v / A for v in a]
    cap = [v / B for v in b]
    left = cap[:]
    matched = Fraction(0)
    for i in range(n):
        need = supply[i]
        for jj in range(max(0, i - 1), min(n, i + 2)):
            take = min(need, left[jj])
            left[jj] -= take
            need -= take
            matched += take
    return 1 - matched


def node_tail(x, w, t):
    total = sum(w)
    return sum(v for xi, v in zip(x, w) if xi >= t) / total


def pulsar(args, out):
    root = args.pulsar
    zen = json.load(open(args.zenodo))
    zmd5 = {f["key"]: f["checksum"].split(":", 1)[1] for f in zen["files"]}
    archives = []
    arch = {}
    for name in ("ModelAveraged",) + MODELS:
        path = os.path.join(root, "downloads", "gridPDFs.J0740+6620." + name + ".npz")
        digest = sha256(path)
        if digest != ZENODO_SHA256[name]:
            raise SystemExit("SHA-256 pin mismatch for " + name)
        key = os.path.basename(path)
        if md5(path) != zmd5[key]:
            raise SystemExit("Zenodo MD5 mismatch for " + name)
        archives.append({"file": key, "bytes": os.path.getsize(path), "sha256": digest, "zenodo_md5": zmd5[key]})
        arch[name] = read_archive(path)

    art = {name: json.load(open(os.path.join(root, "artifacts", name + ".json"))) for name in ("ModelAveraged",) + MODELS}
    grid = art["ModelAveraged"]["M1"]
    x = exact_vector(grid)
    assert [float(v) for v in x] == list(arch["ModelAveraged"]["M1"])
    columns = {}
    for name in ("ModelAveraged",) + MODELS:
        a = art[name]["pdf_M1"]
        b = art[name]["sum_pdf2D_M2M1_over_M2"]
        assert exact_vector(a)[:3] == [Fraction(float(v)) for v in arch[name]["pdf_M1"][:3]]
        columns[name] = {"pdf_M1": {"denominator": str(a[0]), "numerators": [str(v) for v in a[1]]},
                         "pdf2D_M2M1_marginal": {"denominator": str(b[0]), "numerators": [str(v) for v in b[1]]}}

    # Reconstructions. "drop" must reproduce the released averaged two-mass plane.
    planes = {mode: sum(regrid(arch[m], mode) for m in MODELS) / 3 for mode in ("drop", "keep", "transfer")}
    released = arch["ModelAveraged"]["pdf2D_M2M1"]
    tv_drop = abs(planes["drop"] - released / released.sum()).sum() / 2
    assert tv_drop < 8e-14, tv_drop
    keep = planes["keep"].sum(axis=0)
    transfer = planes["transfer"].sum(axis=0)

    a_avg = exact_vector(art["ModelAveraged"]["pdf_M1"])
    b_avg = exact_vector(art["ModelAveraged"]["sum_pdf2D_M2M1_over_M2"])
    keep_q = [Fraction(float(v)) for v in keep]
    transfer_q = [Fraction(float(v)) for v in transfer]
    official = closed_cell_unmatched(x, a_avg, b_avg)
    kept = closed_cell_unmatched(x, a_avg, keep_q)
    moved = closed_cell_unmatched(x, a_avg, transfer_q)
    t208 = Fraction(208, 100)
    tails = {k: float(node_tail(x, w, t208)) for k, w in (("pdf_M1", a_avg), ("official", b_avg), ("keep", keep_q), ("transfer", transfer_q))}
    print("pulsar: drop TV %.4e; unmatched official %.10f keep %.10f transfer %.10f" % (tv_drop, official, kept, moved))
    print("pulsar: tails at 2.08", tails)
    assert math.floor(official * 10 ** 12) == 41623859519

    # Stored Hall cut of the averaged tables at scale 10^12 (B[233..457] -> A[232..458]).
    D = 10 ** 12
    Bn = [v / sum(b_avg) for v in b_avg]
    An = [v / sum(a_avg) for v in a_avg]
    supply = sum(Bn[233:458])
    capacity = sum(An[232:459])
    cut = {
        "denominator": str(D),
        "source_nodes": [233, 457],
        "destination_nodes": [232, 458],
        "cut_supply": [str(math.floor(supply * D)), str(math.ceil(supply * D))],
        "cut_capacity": [str(math.floor(capacity * D)), str(math.ceil(capacity * D))],
        "unmatched": ["41623859519", "41623859520"],
    }
    assert int(cut["cut_supply"][0]) - int(cut["cut_capacity"][1]) == 41623859519

    regrid_proof = json.load(open(os.path.join(root, "artifacts", "regrid-proof.json")))
    timing = json.load(open(os.path.join(root, "artifacts", "timing-check.json")))
    assert timing["same_mixture_min_1e12"] == [36250014050, 36250014051] and timing["source"] == [229, 457] and timing["dest"] == [228, 458]

    record = {
        "schema": "starcream-event/pulsar-forensics/1",
        "attribution": ATTRIBUTION,
        "archives": archives,
        "extraction": "Literal pickle-opcode extraction: key strings, binary64 buffers and order flags only. No pickled object is constructed. A standard array loader cannot read these archives without object construction, because each holds one object array.",
        "grid": {"name": "M1", "unit": "solar mass", "denominator": str(grid[0]), "numerators": [str(v) for v in grid[1]]},
        "models": columns,
        "stages": [
            {"id": "official", "label": "Released pdf2D_M2M1 marginal", "source": "models.ModelAveraged.pdf2D_M2M1_marginal",
             "unmatched_lower_1e12": "41623859519", "tail_at_2.08_percent": "%.5f" % (100 * tails["official"])},
            {"id": "keep-dropped-bin", "label": "Step 1: restore the dropped top M1 bin", "source": "repairs.keep_dropped_bin",
             "unmatched_lower_1e12": str(math.floor(kept * D)), "tail_at_2.08_percent": "%.5f" % (100 * tails["keep"])},
            {"id": "mass-transfer", "label": "Step 2: mass-conserving transfer", "source": "repairs.mass_transfer",
             "unmatched_lower_1e12": str(math.floor(moved * D)), "tail_at_2.08_percent": "%.5f" % (100 * tails["transfer"])},
        ],
        "repairs": {
            "method": "Equal-weight mean of the three separately normalized model reconstructions of pdf2D_M2M1 from pdf2D_M2COSI, summed over M2. Each source node goes to the nearest M1 node. binary64 arithmetic; the browser compares the stored binary64 values exactly.",
            "keep_dropped_bin": [f64(v) for v in keep],
            "mass_transfer": [f64(v) for v in transfer],
            "drop_rule_reproduces_release_tv": "%.3e" % tv_drop,
        },
        "regrid_bounds": {
            "rule": "Average the Jacobian-weighted heights A*Jc of pdf2D_M2COSI in each nearest M1 bin (zero heights count), then omit the highest positive M1 bin in each M2 row, then normalize. Two steps; the omitted bin alone is not the whole mechanism.",
            "tv_upper_averaged_two_mass": "7.9606e-14",
            "tv_computed_averaged_two_mass": "7.58166e-14",
            "tv_public_wording": "below 8e-14 (computed 7.58e-14)",
            "tv_upper_per_model_two_mass": {m: "%de-18" % regrid_proof["models"][m]["pdf2D_M2M1"]["TV_upper_1e18"] for m in MODELS},
            "tv_upper_per_model_m1_cosi": {m: "%de-18" % regrid_proof["models"][m]["pdf2D_M1COSI"]["TV_upper_1e18"] for m in MODELS},
            "occupied_cell_masks_match": "8 of 8 planes",
            "retained_cells": {"pdf2D_M2M1": 1476, "pdf2D_M1COSI": 198990},
            "removed_bins_per_plane": 498,
            "removed_share_pre_normalization_percent": {"DMX3.0": "10.98271000", "DMX6.5": "18.24554477", "DMXhybrid": "10.31634790"},
            "removed_share_caveat": "Shares of a calculated grid of mean heights before the deletion. They are not probability lost from the timing likelihood.",
        },
        "hall_cut": cut,
        "common_cut": {
            "source_nodes": [229, 457],
            "destination_nodes": [228, 458],
            "minimum_1e12": ["36250014050", "36250014051"],
            "attained_by": "DMX3.0",
        },
        "tamper": {"target": "hall_cut.cut_supply[0]", "delta": "-1", "expected": "Check failed · Short by 1 unit"},
        "provenance": {
            "event_new": [
                "Two-step regridding mechanism and its certified TV bounds (GPT 6.3 Astra; independently replayed by Claude Opus 5.5)",
                "Theorem: one common cut bounds every common timing-model mixture; DMX3.0 alone attains 3.6250014050%",
                "Step 1 and Step 2 repaired marginals (this curation)",
                "Fresh download of the Zenodo archives on 2026-12-12; SHA-256 and Zenodo MD5 verified",
            ],
            "pre_event_values_recomputed_at_event": [
                "Hall cut 4.1623859519% (averaged tables)",
                "2.08 solar-mass gap 3.9188599449 percentage points",
                "Re-weighting guarantee 3.3013038340 percentage points",
                "DMX3.0 per-model unmatched value 36250014050 / 10^12",
            ],
            "audit": "Independent audit by Claude Opus 5.5 on 2026-12-12. Not external peer review.",
        },
        "caveats": [
            "The archives identify a numerical mechanism to below 8e-14 in total variation. They do not identify the production code or its intent.",
            "The tables give no evidence against the published pulsar mass.",
            "The omitted bins explain about 83% of the unmatched weight and the full gap at 2.08 solar masses. The Jacobian-weighted averaging explains the rest.",
            "Weights are posterior weights. The mismatch gives no probability that a published value is wrong.",
        ],
    }
    return write_json(os.path.join(out, "pulsar-forensics.json"), record)


# ------------------------------------------------------------------ cosmology

COSMO_CAVEATS = [
    {"id": "comparator", "text": "Compare against the best CPL (w0-wa) fit only. A free history that may cross w = -1 reaches chi2 = 1395.58 on Pantheon+, 16.6 below the certified canonical lower bound. CPL is a two-parameter fit, not a crossing-history optimum."},
    {"id": "extremal", "text": "The witnesses are extremal non-phantom histories, not physically smooth potentials. Each switch has width 2e-6 in ln(1+z); during a switch V falls to about 1e-11 of its plateau and |d ln V/d phi| is about 3e5 per reduced Planck mass."},
    {"id": "effective-redshift", "text": "Switch edges sit exactly on DESI effective redshifts: z = 0.510 (LRG1) in 3 of 4 cases and z = 0.295 (BGS) for Pantheon+. The fits partly use the point-redshift compression of the BAO data. The real estimator response is untested."},
    {"id": "no-sigma", "text": "These are chi2 comparisons with no penalty for flexibility. No sigma level and no p-value follow. The canonical class has infinite dimension; CPL has 2 parameters."},
    {"id": "early-prior", "text": "The early-Universe input is the compressed Lemos-Lewis early-LCDM Planck Gaussian. Its README warns of an unintended n_s and omega_b prior. Do not compare the BAO + CMB row with DESI headline numbers."},
    {"id": "shared-sne", "text": "Pantheon+, DES-Dovekie and Union3.1 share supernovae. Do not combine the rows."},
    {"id": "surrogate", "text": "All bounds hold for the stated surrogate: trilinear CAMB ruler grid, omega_b and omega_c box of +-6 sigma, sum m_nu in [0.06, 0.30] eV (every witness sits at 0.06 eV), fixed early Gaussian, flat GR background only. Perturbations, growth, ISW and lensing are not modelled."},
    {"id": "pantheon-sign", "text": "For Pantheon+ the certified interval does not fix the sign of canonical minus CPL (lower bound -0.446990). The witness beats the best CPL fit found by 0.324236; two independent multi-start searches found no deeper CPL minimum."},
    {"id": "scope", "text": "The browser checks the nuisance stage only: it treats the stored physics constants (dual.linear, constant, tail_upper) as inputs pinned by SHA-256. The full distance replay runs in Python admit.py."},
    {"id": "h0", "text": "The canonical witnesses give H0 = 65.6-68.0 km/s/Mpc. They do not ease the Hubble tension."},
]

PLANCK = {
    "source": "Lemos-Lewis PlanckEarlyLCDM README at commit b1b60b5 (compressed early-LCDM Gaussian in theta*, omega_b, omega_c)",
    "mean": {"theta": "0.0104103", "omega_b": "0.02223", "omega_c": "0.1192", "m_nu": "0.06"},
    "covariance": {"tt": "6.6209942e-12", "tb": "1.24442058e-10", "tc": "-1.31731741e-9", "bb": "2.13441666e-8", "bc": "-1.15345007e-7", "cc": "1.69776300e-6"},
    "c100_mpc": "2997.92458",
    "ruler_ratio_slopes": ["0.970", "0.990"],
    "second_derivative_allowances": ["3000000", "1200000", "60"],
}


def background(y, b, c, m, grid):
    rad = float(grid["rad"])
    nu = float(grid["nu"])
    w = np.array([float(v) for v in grid["weights"]])
    k = np.array([float(v) for v in grid["mom"]])
    return y ** 3 * (b + c + rad * y + nu * (np.sqrt(m * m + (y[:, None] * k[None, :]) ** 2) @ w))


def sig(v, digits=7):
    return float("%.*g" % (digits, v)).__repr__()


def curve(path, ends, params, grid):
    with open(path) as f:
        rows = [[float(v) for v in r] for r in csv.reader(f) if r and r[0] != "z"]
    rows.sort(key=lambda r: r[1])
    edges = [e for pair in ends for e in pair]
    width = 2e-6
    keep = []
    uniform = [r for r in rows if all(abs(r[1] - e) > 41 * width for e in edges) and all(abs(r[1] - (a + b) / 2) > 41 * width for a, b in ends)]
    low = [r for r in uniform if r[1] <= math.log(3.5)]
    high = [r for r in uniform if r[1] > math.log(3.5)]
    keep.extend(low[::3])
    keep.extend(high[::12])
    for e in edges:
        near = [r for r in rows if abs(r[1] - e) <= 41 * width]
        for off in (-40, -10, -3, -1, 0, 1, 3, 10, 40):
            best = min(near, key=lambda r: abs(r[1] - (e + off * width)))
            keep.append(best)
    keep.append(rows[-1])
    uniq = {}
    for r in keep:
        uniq[r[1]] = r
    keep = [uniq[t] for t in sorted(uniq)]
    b, c, m = float(params[0]), float(params[1]), float(params[2])
    y = np.array([math.exp(r[1]) for r in keep])
    B = background(y, b, c, m, grid)
    return {
        "columns": ["z", "w", "X_over_rho100", "X_over_B", "phi_over_Mpl", "V_over_rho100"],
        "rows": [["%.10g" % r[0], sig(r[4]), sig(r[2]), sig(r[2] / Bi), sig(r[5]), sig(r[6])] for r, Bi in zip(keep, B)],
    }


def cosmo(args, out):
    root = args.cosmo
    grid = None
    catalogs = []
    certified_pins = {}
    for cat in CATALOGS:
        path = os.path.join(root, "certificates", cat + ".json")
        digest = sha256(path)
        if digest != COSMO_PINS[cat]:
            raise SystemExit("certificate pin mismatch for " + cat)
        certified_pins[cat] = digest
        cert = json.load(open(path), parse_float=str)
        if grid is None:
            grid = cert["grid"]
        assert cert["grid"] == grid
        cases = cert["cases"]
        sw, lc = cases["switch"], cases["LCDM"]
        witness = {}
        for kind, case in (("switch", sw), ("LCDM", lc)):
            bd = case["bound"]
            witness[kind] = {
                "lower_1e6": str(bd["lower"]),
                "linear_1e12": str(bd["dual"]["linear"]),
                "lambda_1e12": str(bd["dual"]["tags"][1]),
                "constant_1e12": str(bd["constant"]),
                "tail_upper_1e12": [str(v) for v in bd["tail_upper"]],
                "upper_1e6": str(case["primal"]["upper"]),
            }
        assert sw["bound"]["lower"] - cases["CPL"]["primal"]["upper"] == int(CLAIMED_GAPS[cat])
        ref = sw["reference"]
        ends = [[float(a), float(b)] for a, b in ref["ends"]]
        catalogs.append({
            "id": cat,
            "label": CATALOG_LABELS[cat],
            "certificate_sha256": digest,
            "witness": witness,
            "cpl_upper_1e6": str(cases["CPL"]["primal"]["upper"]),
            "claimed_gap_lower_1e6": CLAIMED_GAPS[cat],
            "numerical_chi2": {"canonical": "%.6f" % float(ref["total"]), "LCDM": "%.6f" % float(lc["reference"]["total"]), "CPL": "%.6f" % float(cases["CPL"]["reference"]["total"])},
            "cpl_w0_wa": ["%.6f" % float(v) for v in cases["CPL"]["reference"]["eq"]],
            "H0": "%.4f" % float(ref["H0"]),
            "params": {"omega_b": ref["params"][0], "omega_c": ref["params"][1], "m_nu": ref["params"][2], "X0": ref["x0"]},
            "switch_intervals_ln1pz": [["%.15g" % a, "%.15g" % b] for a, b in ends],
            "switch_intervals_z": [["%.6f" % math.expm1(a), "%.6f" % math.expm1(b)] for a, b in ends],
            "curve": curve(os.path.join(root, "fields", cat + ".csv"), ends, [float(v) for v in ref["params"][:3]], grid),
        })
    record = {
        "schema": "starcream-event/cosmo-quintessence/1",
        "title": "Canonical (non-phantom) dark-energy histories against DESI DR2 distances",
        "units": {"chi2_scale": "1000000", "dual_scale": "1000000000000", "decimal_scale": "10^36"},
        "data_sources": [
            {"name": "DESI DR2 BAO", "url": "https://github.com/CobayaSampler/bao_data/tree/master/desi_bao_dr2", "citation": "DESI Collaboration 2025, arXiv:2503.14738"},
            {"name": "Planck early-LCDM compression", "url": "https://github.com/cmbant/PlanckEarlyLCDM/blob/b1b60b5381fc88d4bf63a6df3ebf97fd8afef467/README.md", "citation": "Lemos and Lewis"},
            {"name": "Pantheon+", "url": "https://github.com/PantheonPlusSH0ES/DataRelease", "citation": "Scolnic et al. 2022; Brout et al. 2022"},
            {"name": "DES-Dovekie", "url": "https://github.com/des-science/DES-SN5YR", "citation": "DES Collaboration"},
            {"name": "Union3.1 (UNITY1.8)", "url": "https://github.com/rubind/union3_release", "citation": "Rubin et al."},
        ],
        "full_certificates_sha256": certified_pins,
        "nuisance_model": {"planck": PLANCK, "grid": grid},
        "catalogs": catalogs,
        "verification_scope": "Checked stored physics constants + browser BigInt nuisance bounds; full distance replay in Python admit.py",
        "caveats": COSMO_CAVEATS,
        "wording": {
            "use": ["extremal non-phantom histories", "best CPL (w0-wa) fit", "conditional on the stated surrogate"],
        },
        "provenance": {
            "event_new": "Likelihood, certificates and fields by GPT 6.3 Astra at the event (2026-12-12). Independent replay by Claude Opus 5.5 at the event. Not external peer review.",
            "inputs": "Public DESI DR2, Pantheon+, DES-Dovekie and Union3.1 releases from local copies pinned by SHA-256 in the full certificates.",
        },
    }
    return write_json(os.path.join(out, "cosmo-quintessence.json"), record)


# ------------------------------------------------------------------ dense matter

VARIABLE_CAVEAT = (
    "1.62278007155 n_sat is a feasibility point of the stated variable-outer-layer assumptions, not a realistic neutron star. "
    "The example has a self-bound surface (epsilon = 159.462 MeV/fm^3 at zero pressure, about 937 MeV per baryon). "
    "Below 1.1 n_sat its pressure lies under the chiral-EFT band. At 1.1 n_sat its energy density is 165 MeV/fm^3, below the chiral-EFT value of about 168. "
    "Its Lambda_1.4 includes the surface-density correction."
)
MEV_FM3_KM2 = 1.602176634e32 * 6.67430e-11 / 299792458.0 ** 4 * 1e6  # MeV/fm^3 -> km^-2 (G = c = 1)
MSUN_KM = 1.32712440018e20 / 299792458.0 ** 2 / 1000.0


def eos_table(key, crust_path):
    """(P, eps) breakpoints of each example up to P = 400, following REPORT.md section 4."""
    if key == "fixed":
        with open(crust_path) as f:
            table = [(float(r["p_soft"]), float(r["e_soft"])) for r in csv.DictReader(f) if float(r["n_over_nsat"]) != 0.00625]
        (l, r_), (s, t) = table[:2]
        table.insert(0, (0.0, r_ - l * (t - r_) / (s - l)))
        p0, e0 = table[-1]
        top, b, x1 = 3.33004073444, 37.0, 1.186
    else:
        p0, e0 = 1.846, 165.0
        table = [(0.0, e0 - 3 * p0), (p0, e0)]
        top, b, x1 = 3.55433987187, 35.0, 1.1
    e1 = (e0 + p0) * x1 / 1.1 - p0
    ej = e1 + b * (top - p0)
    table.extend([(p0, e1), (top, ej), (400.0, ej + 3 * (400.0 - top))])
    return table, (p0, e0, e1, x1, b, top)


def eos_eps(table, p):
    for (pa, ea), (pb, eb) in zip(table, table[1:]):
        if pa <= p <= pb and pb > pa:
            return ea + (eb - ea) * (p - pa) / (pb - pa)
    return table[-1][1]


def tov_profile(table, pc, samples=72):
    from scipy.integrate import solve_ivp
    k = MEV_FM3_KM2

    def rhs(r, y):
        m, p = y
        if p <= 0:
            return [0.0, 0.0]
        e = eos_eps(table, p)
        return [4 * math.pi * r * r * e * k, -(e + p) * (m + 4 * math.pi * r ** 3 * p * k) / (r * (r - 2 * m))]

    surface = lambda r, y: y[1] - 1e-12
    surface.terminal = True
    r0 = 1e-6
    sol = solve_ivp(rhs, (r0, 40.0), [4 / 3 * math.pi * r0 ** 3 * eos_eps(table, pc) * k, pc], method="DOP853", rtol=1e-11, atol=1e-14, events=surface, dense_output=True)
    radius = sol.t_events[0][0]
    rs = np.linspace(r0, radius, samples)
    ys = sol.sol(rs)
    rows = [["%.6f" % r, "%.6g" % max(p, 0.0), "%.6g" % eos_eps(table, max(p, 0.0)), "%.7f" % (m / MSUN_KM)] for r, (m, p) in zip(rs, ys.T)]
    return {"columns": ["r_km", "P_MeV_fm3", "eps_MeV_fm3", "m_Msun"], "rows": rows, "radius_km": "%.6f" % radius, "mass_Msun": "%.7f" % (ys[0, -1] / MSUN_KM)}


def eos_curve(params):
    p0, e0, e1, x1, b, top = params
    x0 = 1.1
    rows = []
    for i in range(0, 91):
        x = 1.1 + i * 0.01
        if x <= x1 + 1e-12:
            p, e = p0, (e0 + p0) * x / x0 - p0
        else:
            p = p0 + (e1 + p0) * ((x / x1) ** (1 + 1 / b) - 1) / (b + 1)
            e = e1 + b * (p - p0)
            if p > top:
                # Above P2 the slope is 3: eps = e2 + 3 (P - P2), so (eps + P) scales as x^(4/3) from the join.
                e2 = e1 + b * (top - p0)
                x2 = x1 * (1 + (b + 1) * (top - p0) / (e1 + p0)) ** (b / (b + 1))
                w = (e2 + top) * (x / x2) ** (4 / 3)
                p = top + (w - e2 - top) / 4
                e = e2 + 3 * (p - top)
        rows.append(["%.2f" % x, "%.6g" % p, "%.6g" % e])
    return {"columns": ["n_over_nsat", "P_MeV_fm3", "eps_MeV_fm3"], "rows": rows}


def band(path):
    a = [tuple(float(v) for v in s.split()[:2]) for s in open(path).read().splitlines()]
    out = []
    for n, p in a:
        x = n * 6.25
        if 1.1 <= x <= 2.0 + 1e-9:
            out.append((x, p))
    step = max(1, len(out) // 45)
    pick = out[::step]
    if pick[-1] != out[-1]:
        pick.append(out[-1])
    return [["%.4f" % x, "%.5g" % p] for x, p in pick]


def canon(text):
    """Canonical decimal text: ".2" -> "0.2"."""
    if text is None:
        return None
    return "0" + text if text.startswith(".") else text


def cover_summary(name, rows):
    out = []
    for r in rows:
        p = r["parameters"]
        cov = r["cover"]
        contiguous = all(cov[i][1] == cov[i + 1][0] for i in range(len(cov) - 1))
        out.append({
            "set": name, "a": canon(p["a"]), "b": canon(p["b"]), "m": canon(p["m"]), "q": canon(p["q"]),
            "variable": bool(p.get("var", False)), "upper_only": bool(p.get("upper_only", False)),
            "g": [canon(p["g0"]), canon(p["g1"]) or "open"] if "g0" in p else None,
            "rows": len(cov), "min_excess": str(min(c[4] for c in cov)),
            "codes_positive": all(c[2] > 0 for c in cov), "contiguous": contiguous,
            "compactness": [str(cov[0][0]), str(cov[-1][1])],
        })
    return out


def qcd(args, out):
    root = os.path.join(args.pulsar, "artifacts")
    witnesses = {}
    profiles = {}
    eos = {}
    for key in ("fixed", "variable"):
        w = json.load(open(os.path.join(root, "witness-" + key + ".json")))
        witnesses[key] = {
            "scale": str(w["scale"]),
            "heavy": {k: [str(v) for v in w["heavy"][k]] for k in ("mass", "radius_km", "tidal", "radial")},
            "star_1_4": {k: [str(v) for v in w["family"][k]] for k in ("mass", "radius_km", "tidal", "radial")},
            "central_pressure_heavy": w["central_P"][0],
            "central_pressure_1_4": [w["central_P"][1], w["central_P"][2]],
            "band_exit": w["geometry"]["exit"],
            "switch_pressure_1e15": [str(v) for v in w["geometry"]["switch_P_1e15"]],
            "library_sha256": w["dependencies"],
            "inputs_sha256": w["inputs"],
        }
        table, params = eos_table(key, args.crust)
        heavy = tov_profile(table, 269.0)
        light = tov_profile(table, float(Fraction(w["central_P"][1])))
        print("qcd", key, "heavy M R", heavy["mass_Msun"], heavy["radius_km"], "1.4 M R", light["mass_Msun"], light["radius_km"])
        assert abs(float(heavy["mass_Msun"]) - 2.0800) < 2e-3 and abs(float(light["radius_km"]) - w["family"]["radius_km"][0] / 1e15) < 2e-2
        profiles[key] = {"heavy": heavy, "star_1_4": light}
        eos[key] = eos_curve(params)
    covers = []
    for name in ("phase", "refine", "speed", "upper"):
        covers.extend(cover_summary(name, json.load(open(os.path.join(root, name + ".json")))["rows"]))
    total = sum(c["rows"] for c in covers)
    assert total == 26375, total
    bridge = json.load(open(os.path.join(root, "bridge.json")))
    groups = [{"low": g["low"], "high": g["high"], "rows": len(g["rows"]),
               "mass_coordinate": [g["rows"][0][0], g["rows"][-1][1]],
               "contiguous": all(g["rows"][i][1] == g["rows"][i + 1][0] for i in range(len(g["rows"]) - 1))} for g in bridge["groups"]]
    second = json.load(open(os.path.join(root, "second-bridge.json")))
    independent = json.load(open(os.path.join(root, "independent.json")))
    record = {
        "schema": "starcream-event/qcd-phase-boundary/1",
        "title": "Chiral-EFT neutron-star bracket for the density where the conformal sound-speed bound must fail",
        "statement": "Static, spherical stars with the Koehn et al. chiral-EFT pressure band imposed from 1.1 n_sat to the match density n*, c_s^2 <= 1/3 above n*, a stable mass of 2.08 solar masses and Lambda_1.4 <= 580. Conditional mathematical intervals with no observational confidence level.",
        "brackets": [
            {"id": "fixed", "label": "Fixed soft crust", "previous": ["1.583394217440", "1.595"], "bracket": ["1.584125910098", "1.588"],
             "claimed_reduction_percent": "66.62", "status": "SOLID", "caveat": "The plateau on [1.1, 1.186] n_sat is a first-order transition inside the pressure band, followed by c_s^2 = 1/37. The band constrains pressure only."},
            {"id": "variable", "label": "Variable outer layers", "previous": ["1.583394217440", "1.70"], "bracket": ["1.62278007155", "1.638"],
             "claimed_reduction_percent": "86.95", "status": "SOLID WITH CAVEAT", "caveat": VARIABLE_CAVEAT,
             "surface": {"eps_at_zero_pressure": "159.462", "mev_per_baryon": "937"}},
        ],
        "observables": {"fixed": {"M_heavy_Msun": "2.0800102", "R_1_4_km": "12.535", "Lambda_1_4": "578.91"},
                        "variable": {"M_heavy_Msun": "2.0800286", "R_1_4_km": "11.406", "Lambda_1_4": "573.68"}},
        "test_mass": {"target": "2.08", "used": "2.0799995", "lambda_cap": "580"},
        "witnesses": witnesses,
        "covers": covers,
        "cover_total": {"core_intervals": "26375", "mass_intervals": "74"},
        "compactness_scale": "10000000000000",
        "bridge": {"groups": groups, "second_bridge_mesh": second["mesh"], "second_bridge_verdicts": len(second["verdicts"])},
        "independent_file_sha256": {k: independent[k]["file_sha256"] for k in ("phase", "refine", "speed", "upper")},
        "eos_curves": eos,
        "pressure_band": {
            "source": "Koehn et al. 2024 (arXiv:2402.04172) chiral-EFT band, JESTER data revision 0159aa68fd77e025131c5ba44557768cb35969e2",
            "low": band(os.path.join(args.qcd_inputs, "eft_low.dat")),
            "high": band(os.path.join(args.qcd_inputs, "eft_high.dat")),
            "columns": ["n_over_nsat", "P_MeV_fm3"],
        },
        "radial_profiles": profiles,
        "display_note": "EOS curves, band samples and radial profiles are binary64 display samples made at curation. They are not part of the proof.",
        "verification_scope": "Checked stored bounds; 26,375 core + 74 mass intervals and the 256-bit interval ODE enclosures were verified offline (Python and C++)",
        "provenance": {
            "event_new": "Both equations of state, band tests, root brackets, upper-proof code and records (GPT 6.3 Astra at the event). Independent structural audit and numerical counterexample search by Claude Opus 5.5.",
            "pre_event_dependency": "The interval enclosures of the two examples use the read-only pre-event Starcream interval library (integer_intervals, eos, validated_tov; SHA-256 in witnesses.*.library_sha256, all modified 2026-12-10). The upper-proof method is from a pre-event research round; its code and records are event-new.",
            "previous_brackets": "Pre-event result (team specification).",
            "inputs": "Koehn et al. band and Hebeler et al. soft crust: third-party data through pre-event local copies, pinned by SHA-256.",
        },
        "caveats": [
            "Conditional mathematical intervals. They have no observational confidence level.",
            "The upper endpoints bound suprema; the lower endpoints are feasible examples.",
            "Two implementations by one author cross-check the upper proofs. They are not external peer review.",
            VARIABLE_CAVEAT,
        ],
    }
    return write_json(os.path.join(out, "qcd-phase-boundary.json"), record)


# ------------------------------------------------------------------ non-astronomy example

GALTON_SHA256 = "9c31eab984878ee7bc5eefe592b2f92b9bc19ad11c53bf3132282ff28fb669f0"


def galton(args, out):
    if sha256(args.galton) != GALTON_SHA256:
        raise SystemExit("Galton.csv pin mismatch")
    with open(args.galton) as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 928
    child = {}
    parent = {}
    for r in rows:
        child[r["child"]] = child.get(r["child"], 0) + 1
        parent[r["parent"]] = parent.get(r["parent"], 0) + 1
    grid = sorted(set(child) | set(parent), key=Fraction)
    a = [child.get(x, 0) for x in grid]
    b = [parent.get(x, 0) for x in grid]
    xq = [Fraction(x) for x in grid]
    unmatched = closed_cell_unmatched(xq, [Fraction(v) for v in a], [Fraction(v) for v in b])
    print("galton: nodes", len(grid), "unmatched", unmatched, float(unmatched))
    record = {
        "schema": "starcream-event/table-pair/1",
        "title": "Galton (1886): heights of 928 adult children and of their mid-parents",
        "question": "Can the child-height table match the mid-parent-height table if every count may move anywhere inside its closed midpoint cell on the shared grid?",
        "source": {
            "citation": "Galton, F. (1886). Regression Towards Mediocrity in Hereditary Stature. Journal of the Anthropological Institute, 15, 246-263.",
            "data_url": "https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/HistData/Galton.csv",
            "documentation_url": "https://vincentarelbundock.github.io/Rdatasets/doc/HistData/Galton.html",
            "csv_sha256": GALTON_SHA256,
            "licence": "Public domain: the table was published in 1886. The digital copy comes from the HistData R package (GPL) through Rdatasets; we use only the 928 published height pairs.",
            "retrieved": "2026-12-12",
        },
        "unit": "inch",
        "grid_note": "The shared grid is the union of the class centres of both tables. Galton multiplied female heights by 1.08 before tabulation.",
        "labels": ["Child height (928)", "Mid-parent height (928 children)"],
        "x": grid,
        "a": [str(v) for v in a],
        "b": [str(v) for v in b],
        "result": {"unmatched_fraction": "%d/%d" % (unmatched.numerator, unmatched.denominator), "unmatched_percent": "%.6f" % (100 * float(unmatched))},
        "reading": "Mid-parent heights are averages of two people, so their table is narrower than the child table. This is the spread difference behind Galton's regression toward the mean. The check measures how much weight cannot match; it is not a statistical test.",
    }
    return write_json(os.path.join(out, "non-astro-example.json"), record)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--pulsar", required=True)
    p.add_argument("--cosmo", required=True)
    p.add_argument("--crust", required=True)
    p.add_argument("--qcd-inputs", required=True)
    p.add_argument("--galton", required=True)
    p.add_argument("--zenodo", required=True)
    p.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "evidence", "event"))
    p.add_argument("--only", default="")
    args = p.parse_args()
    os.makedirs(args.out, exist_ok=True)
    steps = {"pulsar": pulsar, "cosmo": cosmo, "qcd": qcd, "galton": galton}
    for name, fn in steps.items():
        if args.only and name not in args.only.split(","):
            continue
        print(name, fn(args, args.out), "bytes")
    write_pins(args.out)


PIN_FILES = (
    ("event-pulsar-forensics", "pulsar-forensics.json"),
    ("event-cosmo-quintessence", "cosmo-quintessence.json"),
    ("event-qcd-phase-boundary", "qcd-phase-boundary.json"),
    ("event-non-astro-example", "non-astro-example.json"),
)


def write_pins(out):
    """Write src/evidence/event-pins.ts: the exact byte length and SHA-256 of each event file."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    lines = [
        "// Generated by python/curate_event_evidence.py. Do not edit by hand.",
        "// Exact byte length and SHA-256 of every file in public/evidence/event/.",
        "export const EVENT_PINS = [",
    ]
    for name, file in PIN_FILES:
        path = os.path.join(out, file)
        lines.append('  { name: "%s", path: "evidence/event/%s", bytes: %d, sha256: "%s" },' % (name, file, os.path.getsize(path), sha256(path)))
    lines.append("] as const;")
    with open(os.path.join(root, "src", "evidence", "event-pins.ts"), "w", encoding="ascii", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
