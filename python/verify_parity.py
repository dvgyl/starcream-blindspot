#!/usr/bin/env python3
"""Independent StarcreamEvidence/v1 verifier (Python 3 standard library only).

This file shares no code with the TypeScript engine. It re-implements every
check with fractions.Fraction and prints the same canonical parity view as
`node src/cli/verify.ts --parity`:

    {"kind": ..., "values": {...}, "verdict": ...}

Usage:
    python3 python/verify_parity.py                      # run all parity fixtures
    python3 python/verify_parity.py FILE [--assume k=v]  # verify one evidence document
    python3 python/verify_parity.py --records DIR        # pulsar records: Hall cut + re-weighting proof
"""

import json
import os
import re
import sys
from fractions import Fraction

CANON_INT = re.compile(r"(?:0|-?[1-9][0-9]{0,1023})\Z")
DECIMAL = re.compile(r"(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?\Z")
SCHEMA = "StarcreamEvidence/v1"
KINDS = ("transport", "pulsar-cut", "pulsar-mixture", "lens-exclusion", "lens-fit", "lens-mixture", "score-difference", "lifted-linear",
         "pulsar-common-cut", "cosmo-nuisance", "qcd-bracket")
CONTRAST_BASE = 588
CONTRAST_COUNT = 8
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Reject(Exception):
    """Malformed input. The result is check-failed with no values."""


# ---------------------------------------------------------------- strict JSON

class Num:
    """A JSON number kept as its raw lexeme."""

    def __init__(self, kind, raw):
        self.kind = kind
        self.raw = raw


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise Reject("duplicate key " + key)
        out[key] = value
    return out


def _constant(name):
    raise Reject("invalid constant " + name)


def load_json(data):
    if data.startswith(b"\xef\xbb\xbf"):
        raise Reject("byte-order mark")
    text = data.decode("utf-8", errors="strict")
    return json.loads(
        text,
        object_pairs_hook=_pairs,
        parse_int=lambda s: Num("integer", s),
        parse_float=lambda s: Num("decimal", s),
        parse_constant=_constant,
    )


# ------------------------------------------------------------------- readers

def obj(v):
    if not isinstance(v, dict):
        raise Reject("expected object")
    return v


def arr(v, length=None):
    if not isinstance(v, list):
        raise Reject("expected array")
    if length is not None and len(v) != length:
        raise Reject("wrong length")
    return v


def need(o, key):
    if key not in o:
        raise Reject("missing " + key)
    return o[key]


def only(o, keys):
    for key in o:
        if key not in keys:
            raise Reject("unknown field " + key)


def text(v):
    if not isinstance(v, str):
        raise Reject("expected string")
    return v


def boolean(v):
    if not isinstance(v, bool):
        raise Reject("expected boolean")
    return v


def integer(v):
    if isinstance(v, Num):
        if v.kind != "integer":
            raise Reject("float in integer field")
        raw = v.raw
    elif isinstance(v, str):
        raw = v
    else:
        raise Reject("expected integer")
    if not CANON_INT.match(raw):
        raise Reject("non-canonical integer")
    return int(raw)


def nonneg(v):
    x = integer(v)
    if x < 0:
        raise Reject("negative")
    return x


def positive(v):
    x = integer(v)
    if x <= 0:
        raise Reject("not positive")
    return x


def index(v, limit):
    x = integer(v)
    if x < 0 or x >= limit:
        raise Reject("index out of range")
    return x


def ints(v, length=None):
    return [integer(x) for x in arr(v, length)]


def pair(v):
    lo, hi = ints(v, 2)
    if lo > hi:
        raise Reject("reversed interval")
    return lo, hi


def frac_text(s):
    num, slash, den = s.partition("/")
    if not slash:
        den = "1"
    if not CANON_INT.match(num) or not CANON_INT.match(den):
        raise Reject("non-canonical rational")
    d = int(den)
    if d <= 0:
        raise Reject("bad denominator")
    return Fraction(int(num), d)


def fraction(v):
    if isinstance(v, Num):
        if v.kind != "integer" or not CANON_INT.match(v.raw):
            raise Reject("non-canonical rational")
        return Fraction(int(v.raw))
    return frac_text(text(v))


def dec_text(s):
    m = DECIMAL.match(s)
    if m is None or len(s) > 2048:
        raise Reject("bad decimal")
    sign, whole, frac, exp = m.groups()
    frac = frac or ""
    e = int(exp or "0") - len(frac)
    if abs(e) > 4096:
        raise Reject("exponent out of range")
    n = int(whole + frac)
    if sign:
        n = -n
    return Fraction(n * 10 ** e) if e >= 0 else Fraction(n, 10 ** -e)


def decimal(v):
    if isinstance(v, Num):
        return dec_text(v.raw)
    return dec_text(text(v))


def exact(v):
    if isinstance(v, str) and "/" in v:
        return frac_text(v)
    return decimal(v)


def sparse(v, limit):
    out = []
    prev = -1
    for entry in arr(v):
        a, b = arr(entry, 2)
        i = index(a, limit)
        if i <= prev:
            raise Reject("sparse index not increasing")
        prev = i
        out.append((i, integer(b)))
    return out


def fs(q):
    return str(Fraction(q))


def floor_div(n, d):
    return n // d


def ceil_div(n, d):
    return -((-n) // d)


# ----------------------------------------------------------------- transport

def cells(x):
    mids = [(x[i] + x[i + 1]) / 2 for i in range(len(x) - 1)]
    return [x[0]] + mids, mids + [x[-1]]


def clear(col):
    lcm = 1
    for v in col:
        g = _gcd(lcm, v.denominator)
        lcm = lcm // g * v.denominator
    return [int(v * lcm) for v in col]


def _gcd(a, b):
    while b:
        a, b = b, a % b
    return a


def check_transport(p, assume):
    only(p, ["x", "a", "b", "unit", "labels", "thresholds", "claimed_unmatched_lower", "scope"])
    xs = arr(need(p, "x"))
    if not 1 <= len(xs) <= 5000:
        raise Reject("bad size")
    x = [exact(v) for v in xs]
    for i in range(1, len(x)):
        if x[i] <= x[i - 1]:
            raise Reject("grid not increasing")
    n = len(x)

    def column(key):
        col = [exact(v) for v in arr(need(p, key), n)]
        if any(w < 0 for w in col):
            raise Reject("negative weight")
        return col

    a, b = column("a"), column("b")
    if sum(a) <= 0 or sum(b) <= 0:
        raise Reject("zero total")
    if "unit" in p:
        text(p["unit"])
    if "labels" in p:
        [text(v) for v in arr(p["labels"], 2)]
    thresholds = [(text(v), exact(text(v))) for v in arr(p["thresholds"])] if "thresholds" in p else []
    claimed = fraction(p["claimed_unmatched_lower"]) if "claimed_unmatched_lower" in p else None
    if "scope" in p and text(p["scope"]) not in ("weights as given", "posterior weights"):
        raise Reject("bad scope")

    ai, bi = clear(a), clear(b)
    A, B = sum(ai), sum(bi)
    supply = [v * B for v in ai]
    cap = [v * A for v in bi]
    lo_c, hi_c = cells(x)

    def touches(i, j):
        return hi_c[i] >= lo_c[j] and hi_c[j] >= lo_c[i]

    # Compatible destinations of source i: every j that touches i (found by scanning outward).
    ranges = []
    for i in range(n):
        lo = i
        while lo > 0 and touches(i, lo - 1):
            lo -= 1
        hi = i
        while hi < n - 1 and touches(i, hi + 1):
            hi += 1
        ranges.append((lo, hi))

    # Sources in order of right endpoint; each fills the leftmost destinations with room.
    left = cap[:]
    sent = [0] * n
    flows = {}
    for i in sorted(range(n), key=lambda k: (hi_c[k], k)):
        rest = supply[i]
        lo, hi = ranges[i]
        for j in range(lo, hi + 1):
            if rest == 0:
                break
            take = min(rest, left[j])
            if take > 0:
                left[j] -= take
                rest -= take
                sent[i] += take
                flows[(i, j)] = flows.get((i, j), 0) + take
    matched = sum(sent)

    in_s = {i for i in range(n) if sent[i] < supply[i]}
    in_n = set()
    frontier = list(in_s)
    while frontier:
        i = frontier.pop()
        lo, hi = ranges[i]
        for j in range(lo, hi + 1):
            if j in in_n:
                continue
            in_n.add(j)
            for (s, d), amount in flows.items():
                if d == j and amount > 0 and s not in in_s:
                    in_s.add(s)
                    frontier.append(s)
    hall_supply = sum(supply[i] for i in in_s)
    hall_cap = sum(cap[j] for j in in_n)
    deficit = hall_supply - hall_cap
    total = A * B
    if matched + deficit != total:
        raise AssertionError("optimality identity failed")

    unmatched = Fraction(deficit, total)
    tv = Fraction(sum(abs(ai[i] * B - bi[i] * A) for i in range(n)), 2 * total)
    values = {
        "nodes": str(n), "A": str(A), "B": str(B), "total": str(total), "matched": str(matched),
        "deficit": str(deficit), "hall_sources": str(len(in_s)), "hall_destinations": str(len(in_n)),
        "hall_supply": str(hall_supply), "hall_capacity": str(hall_cap),
        "unmatched_fraction": fs(unmatched), "total_variation": fs(tv),
    }
    for label, t in thresholds:
        ta = (Fraction(sum(w for k, w in enumerate(ai) if lo_c[k] >= t), A), Fraction(sum(w for k, w in enumerate(ai) if hi_c[k] >= t), A))
        tb = (Fraction(sum(w for k, w in enumerate(bi) if lo_c[k] >= t), B), Fraction(sum(w for k, w in enumerate(bi) if hi_c[k] >= t), B))
        gap = max(Fraction(0), tb[0] - ta[1], ta[0] - tb[1])
        values["tail_a_lower@" + label] = fs(ta[0])
        values["tail_a_upper@" + label] = fs(ta[1])
        values["tail_b_lower@" + label] = fs(tb[0])
        values["tail_b_upper@" + label] = fs(tb[1])
        values["threshold_gap@" + label] = fs(gap)
    if claimed is not None:
        values["claimed_unmatched_lower"] = fs(claimed)
        if unmatched < claimed:
            return "check-failed", values
    return ("excluded" if deficit > 0 else "fits"), values


# ------------------------------------------------------------ pulsar checks

def check_mixture(p, assume):
    only(p, ["denominator", "threshold", "models", "claimed_gap", "witness"])
    D = positive(need(p, "denominator"))
    models = []
    for m in arr(need(p, "models")):
        m = obj(m)
        only(m, ["name", "joint_lower", "direct_upper"])
        models.append((text(need(m, "name")), nonneg(need(m, "joint_lower")), nonneg(need(m, "direct_upper"))))
    if not models:
        raise Reject("no models")
    if len({m[0] for m in models}) != len(models):
        raise Reject("duplicate model")
    if any(a > D or b > D for _, a, b in models):
        raise Reject("tail above denominator")
    claimed = integer(p["claimed_gap"]) if "claimed_gap" in p else None
    witness = None
    if "witness" in p:
        w = obj(p["witness"])
        only(w, ["joint", "direct"])

        def weights(key):
            ws = [fraction(v) for v in arr(need(w, key), len(models))]
            if any(v < 0 for v in ws) or sum(ws) != 1:
                raise Reject("bad witness weights")
            return ws

        witness = (weights("joint"), weights("direct"))
    text(need(p, "threshold"))

    g = min(a - b for _, a, b in models)
    h = min(a for _, a, _ in models) - max(b for _, _, b in models)
    d_crit = None if g - h == 0 else Fraction(g, g - h)
    values = {
        "g": str(g), "h": str(h), "g_minus_h": str(g - h),
        "d_crit": "none" if d_crit is None else fs(d_crit),
        "common_lower": fs(Fraction(g, D)),
    }
    failed = False
    if claimed is not None:
        values["claimed_gap"] = str(claimed)
        failed = failed or claimed > g
    d = None
    if "d" in assume:
        d = exact(assume["d"])
        if d < 0 or d > 1:
            raise Reject("d out of range")
        values["d"] = fs(d)
        values["bound_at_d"] = fs((g - (g - h) * d) / D)
    if witness is not None:
        joint, direct = witness
        tv = sum(abs(joint[j] - direct[j]) for j in range(len(models))) / 2
        value = sum(joint[j] * models[j][1] - direct[j] * models[j][2] for j in range(len(models)))
        bound = g - (g - h) * tv
        values["witness_d"] = fs(tv)
        values["witness_value"] = fs(value)
        values["witness_attains"] = "true" if value == bound else "false"
        failed = failed or value < bound
    if failed:
        return "check-failed", values
    if g <= 0:
        return "unresolved", values
    if d is not None and d_crit is not None and d >= d_crit:
        return "unresolved", values
    return "excluded", values


def enclose(q, D):
    q = Fraction(q)
    return floor_div(q.numerator * D, q.denominator), ceil_div(q.numerator * D, q.denominator)


def tails_of(x, w, t):
    total = sum(w)
    lo_c, hi_c = cells(x)
    at = sum(w[i] for i in range(len(x)) if x[i] >= t) / total
    cell_lo = sum(w[i] for i in range(len(x)) if lo_c[i] >= t) / total
    cell_hi = sum(w[i] for i in range(len(x)) if hi_c[i] >= t) / total
    full = Fraction(0)
    tail = Fraction(0)
    for i in range(len(x) - 1):
        a, b, fa, fb = x[i], x[i + 1], w[i], w[i + 1]
        full += (fa + fb) * (b - a) / 2
        if b <= t:
            continue
        if a >= t:
            tail += (fa + fb) * (b - a) / 2
        else:
            ft = fa + (fb - fa) * (t - a) / (b - a)
            tail += (ft + fb) * (b - t) / 2
    if full <= 0:
        raise Reject("zero linear integral")
    return at, tail / full, cell_lo, cell_hi


def check_cut(p, assume):
    only(p, ["denominator", "cut_supply", "cut_capacity", "unmatched", "x", "expected_nodes", "models", "cut_model", "cut_ranks", "cut_nodes"])
    D = positive(need(p, "denominator"))
    supply = pair(need(p, "cut_supply"))
    capacity = pair(need(p, "cut_capacity"))
    unmatched = pair(need(p, "unmatched"))
    values = {}
    failed = False
    if "x" not in p:
        for key in ("expected_nodes", "models", "cut_model", "cut_ranks", "cut_nodes"):
            if key in p:
                raise Reject(key + " needs x")
    else:
        x = [exact(v) for v in arr(p["x"])]
        if "expected_nodes" in p and positive(p["expected_nodes"]) != len(x):
            raise Reject("wrong node count")
        for i in range(1, len(x)):
            if x[i] <= x[i - 1]:
                raise Reject("grid not increasing")
        n = len(x)
        models = []
        for m in arr(need(p, "models")):
            m = obj(m)
            only(m, ["name", "weights", "tails", "joint_at_nodes"])
            w = [exact(v) for v in arr(need(m, "weights"), n)]
            if any(v < 0 for v in w) or sum(w) <= 0:
                raise Reject("bad weights")
            tails = []
            for t in arr(m.get("tails", [])):
                t = obj(t)
                only(t, ["threshold", "at_nodes", "linear_density", "inside_cells"])
                label = text(need(t, "threshold"))
                tails.append((dec_text(label), pair(need(t, "at_nodes")), pair(need(t, "linear_density")), pair(need(t, "inside_cells"))))
            joint = []
            for j in arr(m.get("joint_at_nodes", [])):
                j = obj(j)
                only(j, ["threshold", "value"])
                joint.append((dec_text(text(need(j, "threshold"))), pair(need(j, "value"))))
            models.append((text(need(m, "name")), w, tails, joint))
        cut_model = text(need(p, "cut_model"))
        if cut_model not in [m[0] for m in models]:
            raise Reject("unknown cut model")
        ranks = []
        for r in arr(need(p, "cut_ranks")):
            lo, hi = pair(r)
            if lo < 0 or hi >= n:
                raise Reject("rank out of range")
            ranks.append((lo, hi))
        nodes = [index(v, n) for v in arr(need(p, "cut_nodes"))]
        if any(nodes[i] <= nodes[i - 1] for i in range(1, len(nodes))):
            raise Reject("cut nodes not increasing")

        checked = crossed = 0
        for _, w, tails, joint in models:
            for t, at_s, lin_s, cell_s in tails:
                at, lin, clo, chi = tails_of(x, w, t)
                cell = (enclose(clo, D)[0], enclose(chi, D)[1])
                if enclose(at, D) != at_s or enclose(lin, D) != lin_s or cell != cell_s:
                    failed = True
                checked += 1
            for t, value in joint:
                if enclose(tails_of(x, w, t)[0], D) != value:
                    failed = True
                crossed += 1
        values["tails_checked"] = str(checked)
        values["cross_checks"] = str(crossed)
        union = set()
        for lo, hi in ranks:
            union.update(range(lo, hi + 1))
        if union != set(nodes):
            failed = True
        w = [m for m in models if m[0] == cut_model][0][1]
        recomputed = enclose(sum(w[i] for i in nodes) / sum(w), D)
        values["capacity_lower"] = str(recomputed[0])
        values["capacity_upper"] = str(recomputed[1])
        if recomputed != capacity:
            failed = True
        capacity = recomputed
        values["nodes"] = str(n)
    lower = supply[0] - capacity[1]
    values["supply_lower"] = str(supply[0])
    values["unmatched_lower"] = str(lower)
    values["claimed_lower"] = str(unmatched[0])
    values["denominator"] = str(D)
    if failed or lower < unmatched[0]:
        return "check-failed", values
    if lower <= 0:
        return "unresolved", values
    return "excluded", values


# -------------------------------------------------------------- lens checks

def check_exclusion(p, assume):
    only(p, ["N", "cap", "n_pixels", "weights", "projection_upper", "max_projection", "projected_data", "stat", "systematic", "numerical", "sysmult", "net", "targets"])
    grid = positive(need(p, "N"))
    if grid > 256:
        raise Reject("N too large")
    npix = positive(need(p, "n_pixels"))
    if npix > CONTRAST_BASE:
        raise Reject("too many pixels")
    weights = sparse(need(p, "weights"), CONTRAST_BASE + CONTRAST_COUNT)
    if any(npix <= i < CONTRAST_BASE for i, _ in weights):
        raise Reject("weight index is not a pixel or contrast")
    proj = ints(p["projection_upper"], grid * grid + 13) if "projection_upper" in p else None
    stored_max = integer(p["max_projection"]) if "max_projection" in p else None
    targets = None
    if "targets" in p:
        t = obj(p["targets"])
        only(t, ["indices", "max_inside", "max_other", "divisor"])
        iv = need(t, "indices")
        if iv != "outermost ring":
            [index(v, grid * grid) for v in arr(iv)]
        targets = (integer(need(t, "max_inside")), integer(need(t, "max_other")), integer(need(t, "divisor")))
    if targets is None and stored_max is None and proj is None:
        raise Reject("no projection bound")
    cap = positive(need(p, "cap"))
    data = integer(need(p, "projected_data"))
    stat = nonneg(need(p, "stat"))
    syst = nonneg(need(p, "systematic"))
    num = nonneg(need(p, "numerical"))
    mult = nonneg(need(p, "sysmult"))
    net = integer(need(p, "net"))

    values = {"N": str(grid)}
    failed = False
    pix = sum(w for i, w in weights if i < CONTRAST_BASE)
    values["pixel_weight_sum"] = str(pix)
    failed = failed or pix != 0
    D = data - stat - mult * syst - num
    values["D"] = str(D)
    if targets is None:
        mp = stored_max
        if proj is not None:
            if mp is not None and mp != max(proj):
                failed = True
            mp = max(proj)
        c = max(0, mp)
        values["max_projection"] = str(mp)
    else:
        inside, other, divisor = targets
        c = max(0, other)
        values["max_inside"] = str(inside)
        values["max_other"] = str(other)
        values["divisor"] = str(inside - c)
        failed = failed or inside - c != divisor or inside - c <= 0
    M = cap * c
    gap = D - M
    values["M"] = str(M)
    values["gap"] = str(gap)
    failed = failed or gap != net
    if targets is not None and gap > 0 and targets[0] - c > 0:
        values["required_target_sum"] = fs(Fraction(gap, targets[0] - c))
    if failed:
        return "check-failed", values
    if gap <= 0:
        return "unresolved", values
    return "excluded", values


def read_shared(p):
    floor = ints(need(p, "sys_floor"))
    if not floor or any(s < 0 for s in floor):
        raise Reject("bad sys_floor")
    pixels = len(floor)
    pairs = []
    for v in arr(need(p, "pairs")):
        a, b = arr(v, 2)
        i, j = index(a, pixels), index(b, pixels)
        if i == j:
            raise Reject("bad pair")
        pairs.append((i, j))
    rows = pixels + len(pairs)
    d_lo = ints(need(p, "d_lo"), rows)
    d_hi = ints(need(p, "d_hi"), rows)
    if any(d_lo[r] > d_hi[r] for r in range(rows)):
        raise Reject("reversed data interval")
    radii = ints(need(p, "radii"), rows)
    if any(r < 0 for r in radii):
        raise Reject("negative radius")
    mult = fraction(need(p, "sysmult"))
    if mult < 0:
        raise Reject("negative sysmult")
    return {
        "cap": positive(need(p, "cap")), "xden": positive(need(p, "x_denominator")), "mult": mult,
        "pairs": pairs, "d_lo": d_lo, "d_hi": d_hi, "radii": radii, "floor": floor,
    }


def read_model(v, shared):
    m = obj(v)
    only(m, ["N", "x_nonzero", "prediction_lo", "prediction_hi", "systematic_h"])
    grid = positive(need(m, "N"))
    if grid > 256:
        raise Reject("N too large")
    rows = len(shared["d_lo"])
    lo = ints(need(m, "prediction_lo"), rows)
    hi = ints(need(m, "prediction_hi"), rows)
    if any(lo[r] > hi[r] for r in range(rows)):
        raise Reject("reversed prediction")
    return {
        "N": grid, "x": sparse(need(m, "x_nonzero"), grid * grid + 14), "lo": lo, "hi": hi,
        "h": ints(need(m, "systematic_h"), len(shared["floor"])),
    }


def fit_rows(shared, model, q):
    sky = model["N"] ** 2 + 13
    nonsky = sum(v for i, v in model["x"] if i != sky)
    sky_value = sum(v for i, v in model["x"] if i == sky)
    failed = any(v < 0 for i, v in model["x"] if i != sky)
    failed = failed or nonsky > shared["cap"] * shared["xden"] * q
    mult = shared["mult"]
    max_sys, max_sys_px = Fraction(0), 0
    for i, S in enumerate(shared["floor"]):
        a = abs(model["h"][i])
        if a * mult.denominator > 10 * mult.numerator * S * q:
            failed = True
        if S > 0:
            ratio = Fraction(a, 10 * S * q)
            if ratio > max_sys:
                max_sys, max_sys_px = ratio, i
        elif a > 0:
            failed = True
    pixels = len(shared["floor"])
    max_stat, max_row, min_slack = None, 0, None
    for r in range(len(shared["d_lo"])):
        if r < pixels:
            h = model["h"][r]
        else:
            i, j = shared["pairs"][r - pixels]
            h = model["h"][i] - model["h"][j]
        worst = max(10 * (model["hi"][r] - shared["d_lo"][r] * q) + h, 10 * (shared["d_hi"][r] * q - model["lo"][r]) - h)
        limit = 10 * shared["radii"][r] * q
        if worst > limit:
            failed = True
        if min_slack is None or limit - worst < min_slack:
            min_slack = limit - worst
        if limit > 0:
            ratio = Fraction(worst, limit)
            if max_stat is None or ratio > max_stat:
                max_stat, max_row = ratio, r
    values = {
        "N": str(model["N"]), "rows": str(len(shared["d_lo"])),
        "max_stat": fs(max_stat if max_stat is not None else 0), "max_stat_row": str(max_row),
        "max_sys": fs(max_sys), "max_sys_pixel": str(max_sys_px),
        "min_slack": fs(Fraction(min_slack or 0, q)),
        "non_sky_sum": fs(Fraction(nonsky, shared["xden"] * q)), "sky": fs(Fraction(sky_value, shared["xden"] * q)),
    }
    return failed, values


SHARED_KEYS = ["cap", "x_denominator", "sysmult", "pairs", "d_lo", "d_hi", "radii", "sys_floor"]


def check_fit(p, assume):
    only(p, SHARED_KEYS + ["model"])
    shared = read_shared(p)
    failed, values = fit_rows(shared, read_model(need(p, "model"), shared), 1)
    return ("check-failed" if failed else "fits"), values


def pad(i, inner):
    outer = inner + 2
    if i < inner * inner:
        return (i // inner + 1) * outer + (i % inner + 1)
    return i - inner * inner + outer * outer


def check_lens_mixture(p, assume):
    only(p, SHARED_KEYS + ["inner", "outer"])
    shared = read_shared(p)
    inner = read_model(need(p, "inner"), shared)
    outer = read_model(need(p, "outer"), shared)
    if outer["N"] != inner["N"] + 2:
        raise Reject("outer N must be inner N + 2")
    t = exact(assume.get("t", "1/2"))
    if t < 0 or t > 1:
        raise Reject("t out of range")
    pn, q = t.numerator, t.denominator
    coeff = {}
    for i, v in inner["x"]:
        coeff[pad(i, inner["N"])] = (q - pn) * v
    for i, v in outer["x"]:
        coeff[i] = coeff.get(i, 0) + pn * v

    def mix(a, b):
        return [(q - pn) * a[r] + pn * b[r] for r in range(len(a))]

    mixed = {
        "N": outer["N"], "x": sorted((i, v) for i, v in coeff.items() if v != 0),
        "lo": mix(inner["lo"], outer["lo"]), "hi": mix(inner["hi"], outer["hi"]), "h": mix(inner["h"], outer["h"]),
    }
    failed, values = fit_rows(shared, mixed, q)
    values["t"] = fs(t)
    return ("check-failed" if failed else "fits"), values


# --------------------------------------------------------- score difference

def check_score(p, assume):
    only(p, ["denominator", "mode", "label", "fixed", "free", "delta", "fixed_is_free", "free_is_free"])
    if text(need(p, "mode")) not in ("survey-response", "survey-mean", "survey-range"):
        raise Reject("bad mode")
    flags = {k: boolean(p[k]) for k in ("fixed_is_free", "free_is_free") if k in p}
    D = positive(need(p, "denominator"))
    text(need(p, "label"))
    fixed, free, delta = pair(need(p, "fixed")), pair(need(p, "free")), pair(need(p, "delta"))
    lo, hi = fixed[0] - free[1], fixed[1] - free[0]
    failed = (lo, hi) != delta or flags.get("fixed_is_free", False) is not False or flags.get("free_is_free", True) is not True
    values = {"delta_lower": str(lo), "delta_upper": str(hi), "denominator": str(D)}
    return ("check-failed" if failed else "bound-confirmed"), values


# ------------------------------------------------------------ lifted-linear

def terms(v, n):
    out = []
    prev = -1
    for entry in arr(v):
        a, b = arr(entry, 2)
        i = index(a, n)
        if i <= prev:
            raise Reject("variable index not increasing")
        prev = i
        out.append((i, exact(b)))
    return out


def ldl_ok(c):
    k = len(c)
    for i in range(k):
        for j in range(i + 1, k):
            if c[i][j] != c[j][i]:
                return False
    L = [[Fraction(0)] * k for _ in range(k)]
    D = []
    for j in range(k):
        dj = c[j][j] - sum(L[j][m] * L[j][m] * D[m] for m in range(j))
        if dj <= 0:
            return False
        D.append(dj)
        for i in range(j + 1, k):
            L[i][j] = (c[i][j] - sum(L[i][m] * L[j][m] * D[m] for m in range(j))) / dj
    return True


def check_lifted(p, assume):
    only(p, ["certificate", "variables", "rows", "witness", "multipliers", "objective", "claimed_lower", "observed", "mean", "covariance"])
    kind = text(need(p, "certificate"))
    if kind not in ("feasible", "infeasible", "lower", "distance"):
        raise Reject("bad certificate")
    n = positive(need(p, "variables"))
    if n > 10000:
        raise Reject("too many variables")
    rows = []
    raw_rows = arr(need(p, "rows"))
    if len(raw_rows) > 100000:
        raise Reject("too many rows")
    for r in raw_rows:
        r = obj(r)
        only(r, ["terms", "rhs", "sense"])
        sense = text(need(r, "sense"))
        if sense not in ("le", "eq"):
            raise Reject("bad sense")
        rows.append((terms(need(r, "terms"), n), exact(need(r, "rhs")), sense))
    allowed = {
        "feasible": ["witness"], "infeasible": ["multipliers"],
        "lower": ["multipliers", "objective", "claimed_lower"],
        "distance": ["multipliers", "claimed_lower", "observed", "mean", "covariance"],
    }[kind]
    for key in ("witness", "multipliers", "objective", "claimed_lower", "observed", "mean", "covariance"):
        if key in p and key not in allowed:
            raise Reject("field not allowed")
    y = None
    if "multipliers" in allowed:
        y = [exact(v) for v in arr(need(p, "multipliers"), len(rows))]
        if any(rows[i][2] == "le" and y[i] < 0 for i in range(len(rows))):
            raise Reject("negative multiplier")
    if kind == "distance":
        observed = [index(v, n) for v in arr(need(p, "observed"))]
        if not observed or len(set(observed)) != len(observed):
            raise Reject("bad observed")
        k = len(observed)
        mean = [exact(v) for v in arr(need(p, "mean"), k)]
        cov = [[exact(v) for v in arr(row, k)] for row in arr(need(p, "covariance"), k)]
    witness = [exact(v) for v in arr(need(p, "witness"), n)] if "witness" in allowed else None
    objective = terms(need(p, "objective"), n) if "objective" in allowed else None
    claimed = exact(need(p, "claimed_lower")) if "claimed_lower" in allowed else None

    values = {"certificate": kind, "variables": str(n), "rows": str(len(rows))}

    def combine():
        w = [Fraction(0)] * n
        for (ts, _, _), yr in zip(rows, y):
            for i, a in ts:
                w[i] += yr * a
        return w, sum(yr * rhs for (_, rhs, _), yr in zip(rows, y))

    if kind == "feasible":
        min_slack, bad = None, False
        for ts, rhs, sense in rows:
            slack = rhs - sum(a * witness[i] for i, a in ts)
            if (sense == "eq" and slack != 0) or (sense == "le" and slack < 0):
                bad = True
            if sense == "le" and (min_slack is None or slack < min_slack):
                min_slack = slack
        values["min_slack"] = "none" if min_slack is None else fs(min_slack)
        return ("check-failed" if bad else "fits"), values
    if kind == "infeasible":
        w, rhs = combine()
        values["combined_rhs"] = fs(rhs)
        return ("check-failed" if any(w) or rhs >= 0 else "excluded"), values
    if kind == "lower":
        w, rhs = combine()
        for i, c in objective:
            w[i] += c
        proven = -rhs
        values["proven_lower"] = fs(proven)
        values["claimed_lower"] = fs(claimed)
        return ("check-failed" if any(w) or claimed > proven else "bound-confirmed"), values
    w, beta = combine()
    failed = any(w[i] != 0 for i in range(n) if i not in observed)
    wo = [w[i] for i in observed]
    margin = sum(wo[j] * mean[j] for j in range(k)) - beta
    values["margin"] = fs(margin)
    if not ldl_ok(cov):
        return "check-failed", values
    quad = sum(wo[i] * cov[i][j] * wo[j] for i in range(k) for j in range(k))
    values["w_c_w"] = fs(quad)
    if failed or margin <= 0 or quad <= 0:
        return "check-failed", values
    proven = margin * margin / quad
    values["proven_lower"] = fs(proven)
    values["claimed_lower"] = fs(claimed)
    return ("check-failed" if claimed > proven else "bound-confirmed"), values


# ------------------------------------------------------------ event checks

def check_common_cut(p, assume):
    """Common-mixture Hall cut: one cut bounds every common mixture; the minimizing model attains it."""
    only(p, ["x", "models", "source", "destination", "claimed_minimum_1e12", "attained_by"])
    x = [exact(v) for v in arr(need(p, "x"))]
    if not 2 <= len(x) <= 5000:
        raise Reject("bad size")
    for i in range(1, len(x)):
        if x[i] <= x[i - 1]:
            raise Reject("grid not increasing")
    n = len(x)

    def column(v):
        col = [exact(w) for w in arr(v, n)]
        if any(w < 0 for w in col) or sum(col) <= 0:
            raise Reject("bad weights")
        return col

    models = []
    for m in arr(need(p, "models")):
        m = obj(m)
        only(m, ["name", "a", "b"])
        models.append((text(need(m, "name")), column(need(m, "a")), column(need(m, "b"))))
    if not models or len({m[0] for m in models}) != len(models):
        raise Reject("bad models")

    def span(key):
        lo, hi = pair(need(p, key))
        if lo < 0 or hi >= n:
            raise Reject("index out of range")
        return lo, hi

    source, destination = span("source"), span("destination")
    claimed = nonneg(need(p, "claimed_minimum_1e12"))
    attained_by = text(need(p, "attained_by"))
    if attained_by not in [m[0] for m in models]:
        raise Reject("unknown model")

    lo_c, hi_c = cells(x)

    def touches(i, j):
        return hi_c[i] >= lo_c[j] and hi_c[j] >= lo_c[i]

    nlo = source[0]
    while nlo > 0 and touches(source[0], nlo - 1):
        nlo -= 1
    nhi = source[1]
    while nhi + 1 < n and touches(source[1], nhi + 1):
        nhi += 1
    failed = (nlo, nhi) != destination
    values = {"source": "%d..%d" % source, "destination": "%d..%d" % (nlo, nhi)}
    deficits = []
    for name, a, b in models:
        d = sum(b[source[0]:source[1] + 1]) / sum(b) - sum(a[nlo:nhi + 1]) / sum(a)
        values["deficit@" + name] = fs(d)
        deficits.append(d)
    g = min(deficits)
    values["common_minimum"] = fs(g)
    values["minimizers"] = ",".join(m[0] for m, d in zip(models, deficits) if d == g)
    _, a, b = next(m for m in models if m[0] == attained_by)
    verdict, tv = check_transport({"x": [fs(v) for v in x], "a": [fs(v) for v in a], "b": [fs(v) for v in b]}, {})
    values["attained_unmatched"] = tv["unmatched_fraction"]
    attained = frac_text(tv["unmatched_fraction"]) == g
    values["attained"] = "true" if attained else "false"
    if failed or not attained:
        return "check-failed", values
    lower = floor_div(g.numerator * 10 ** 12, g.denominator)
    values["claimed_minimum_1e12"] = str(claimed)
    values["minimum_floor_1e12"] = str(lower)
    if lower < claimed:
        return "check-failed", values
    if g <= 0:
        return "unresolved", values
    return "excluded", values


FIXED = re.compile(r"(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?\Z")
NUIS_SCALE = 10 ** 36


def fixed36(v):
    s = text(v)
    m = FIXED.match(s)
    if m is None or len(s) > 80:
        raise Reject("bad decimal")
    sign, whole, frac, exp = m.groups()
    frac = frac or ""
    shift = 36 + int(exp or "0") - len(frac)
    if not 0 <= shift <= 80:
        raise Reject("decimal not exact at 10^36")
    value = int(whole + frac) * 10 ** shift
    return -value if sign else value


def _iv_mul(a, b):
    xs = (a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1])
    return (min(xs) // NUIS_SCALE, -((-max(xs)) // NUIS_SCALE))


def _iv_inv(a):
    if a[0] <= 0:
        raise Reject("interval division")
    s2 = NUIS_SCALE * NUIS_SCALE
    return (s2 // a[1], -((-s2) // a[0]))


def _iv_add(a, b):
    return (a[0] + b[0], a[1] + b[1])


def _iv_sub(a, b):
    return (a[0] - b[1], a[1] - b[0])


def _iv_div(a, b):
    return _iv_mul(a, _iv_inv(b))


def _iv_sqrt(a):
    import math
    return (math.isqrt(a[0] * NUIS_SCALE), math.isqrt(a[1] * NUIS_SCALE) + 1)


def prove_nuisance(planck, grid, case):
    """Branch-and-bound over the nuisance box. Returns (ok, leaves, deepest)."""
    S = NUIS_SCALE
    P = lambda v: (v, v)
    two = P(2 * S)
    A, B, D = P(planck["bb"]), P(planck["bc"]), P(planck["cc"])
    det = _iv_sub(_iv_mul(A, D), _iv_mul(B, B))
    q, j, k = _iv_div(D, det), _iv_div((-B[1], -B[0]), det), _iv_div(A, det)
    rb, rc = P(planck["tb"]), P(planck["tc"])
    u = _iv_add(_iv_mul(rb, q), _iv_mul(rc, j))
    v = _iv_add(_iv_mul(rb, j), _iv_mul(rc, k))
    cond = _iv_sub(P(planck["tt"]), _iv_add(_iv_mul(rb, u), _iv_mul(rc, v)))
    theta, b0, c0, m0 = P(planck["theta"]), P(planck["omega_b"]), P(planck["omega_c"]), P(planck["m_nu"])
    unit = lambda x: P(x * 10 ** 24)
    C, lam, cost = unit(case["linear"]), unit(case["lambda"]), unit(case["constant"])
    h0, h1, hm = (unit(x) for x in case["tail"])
    if lam[1] >= 0:
        return False, 0, 0
    t = _iv_mul(two, lam)
    light, nu = P(planck["light"]), P(grid["nu"])
    slopes = [_iv_div(_iv_mul(t, P(s)), _iv_mul(theta, theta)) for s in planck["slopes"]]
    adj = [_iv_div(_iv_mul(cond, _iv_mul(s, s)), P(4 * S)) for s in slopes]
    target = case["lower"] * 10 ** 30

    def corner(coords):
        b, c, m, rd, rs = (P(x) for x in coords)
        dx, dy = _iv_sub(b, b0), _iv_sub(c, c0)
        om = _iv_add(_iv_add(b, c), _iv_mul(nu, m))
        scale = _iv_div(light, _iv_mul(rd, _iv_sqrt(om)))
        h = _iv_add(h0, _iv_add(_iv_div(h1, om), _iv_mul(hm, _iv_sub(m, m0))))
        lin = _iv_add(C, _iv_mul(lam, h))
        geom = _iv_sub(_iv_mul(_iv_mul(two, scale), lin), _iv_div(_iv_mul(t, rs), _iv_mul(rd, theta)))
        reg = _iv_add(_iv_mul(dx, u), _iv_mul(dy, v))
        chi = _iv_add(_iv_mul(dx, _iv_add(_iv_mul(q, dx), _iv_mul(j, dy))), _iv_mul(dy, _iv_add(_iv_mul(j, dx), _iv_mul(k, dy))))
        z = _iv_add(_iv_add(cost, chi), geom)
        return (coords, z[0] + min(_iv_sub(_iv_mul(s, reg), a)[0] for s, a in zip(slopes, adj)))

    al = planck["allowances"]
    H = [2 * q[1] + al[0] * S, 2 * k[1] + al[1] * S, al[2] * S]
    stats = [0, 0]

    def visit(box, depth):
        err = []
        for i in range(3):
            h = box[1 << i][0][i] - box[0][0][i]
            err.append(-((-H[i] * h * h) // (8 * S * S)))
        if min(c[1] for c in box) - err[0] - err[1] - err[2] >= target:
            stats[0] += 1
            stats[1] = max(stats[1], depth)
            return True
        if depth >= 32:
            return False
        step = 1 << err.index(max(err))
        left, right = list(box), list(box)
        for i in range(8):
            if i & step:
                continue
            mid = []
            for a, b in zip(box[i][0], box[i + step][0]):
                if (a + b) % 2:
                    return False
                mid.append((a + b) // 2)
            left[i + step] = right[i] = corner(mid)
        return visit(left, depth + 1) and visit(right, depth + 1)

    bank = [[[corner([grid["b"][jj], grid["c"][kk], grid["mass"][ii], rd, rs]) for kk, (rd, rs) in enumerate(row)]
             for jj, row in enumerate(plane)] for ii, plane in enumerate(grid["rulers"])]
    for ii in range(len(grid["mass"]) - 1):
        for jj in range(len(grid["b"]) - 1):
            for kk in range(len(grid["c"]) - 1):
                box = [bank[ii + (a >> 2)][jj + (a & 1)][kk + ((a >> 1) & 1)] for a in range(8)]
                if not visit(box, 0):
                    return False, stats[0], stats[1]
    return True, stats[0], stats[1]


def check_nuisance(p, assume):
    only(p, ["catalog", "label", "planck", "grid", "cases", "cpl_upper_1e6", "claimed_gap_lower_1e6"])
    pl = obj(need(p, "planck"))
    only(pl, ["mean", "covariance", "c100_mpc", "ruler_ratio_slopes", "second_derivative_allowances"])
    mean, cov = obj(need(pl, "mean")), obj(need(pl, "covariance"))
    slopes = [fixed36(s) for s in arr(need(pl, "ruler_ratio_slopes"))]
    if not slopes:
        raise Reject("no slopes")
    planck = {"theta": fixed36(need(mean, "theta")), "omega_b": fixed36(need(mean, "omega_b")), "omega_c": fixed36(need(mean, "omega_c")),
              "m_nu": fixed36(need(mean, "m_nu")), "light": fixed36(need(pl, "c100_mpc")), "slopes": slopes,
              "allowances": [nonneg(x) for x in arr(need(pl, "second_derivative_allowances"), 3)]}
    for key in ("tt", "tb", "tc", "bb", "bc", "cc"):
        planck[key] = fixed36(need(cov, key))
    g = obj(need(p, "grid"))

    def axis(key):
        out = [fixed36(x) for x in arr(need(g, key))]
        if not 2 <= len(out) <= 64 or any(b <= a for a, b in zip(out, out[1:])):
            raise Reject("bad axis")
        return out

    grid = {"b": axis("b"), "c": axis("c"), "mass": axis("mass"), "nu": fixed36(need(g, "nu"))}
    rulers = []
    for plane in arr(need(g, "rulers"), len(grid["mass"])):
        rows = []
        for row in arr(plane, len(grid["b"])):
            cellsrow = []
            for cell in arr(row, len(grid["c"])):
                vals = arr(cell)
                if len(vals) < 2:
                    raise Reject("ruler cell")
                cellsrow.append((fixed36(vals[0]), fixed36(vals[1])))
            rows.append(cellsrow)
        rulers.append(rows)
    grid["rulers"] = rulers
    cases = []
    for c in arr(need(p, "cases")):
        c = obj(c)
        only(c, ["kind", "lower_1e6", "upper_1e6", "linear_1e12", "lambda_1e12", "constant_1e12", "tail_upper_1e12"])
        cases.append({"kind": text(need(c, "kind")), "lower": integer(need(c, "lower_1e6")), "upper": integer(need(c, "upper_1e6")),
                      "linear": integer(need(c, "linear_1e12")), "lambda": integer(need(c, "lambda_1e12")),
                      "constant": integer(need(c, "constant_1e12")), "tail": ints(need(c, "tail_upper_1e12"), 3)})
    if [c["kind"] for c in cases] != ["switch", "LCDM"]:
        raise Reject("cases must be switch, LCDM")
    text(need(p, "label"))
    cpl = integer(need(p, "cpl_upper_1e6"))
    claimed = integer(need(p, "claimed_gap_lower_1e6"))
    values = {"catalog": text(need(p, "catalog"))}
    failed = False
    for c in cases:
        ok, leaves, deepest = prove_nuisance(planck, grid, c)
        values["leaves@" + c["kind"]] = str(leaves) if ok else "failed"
        values["deepest@" + c["kind"]] = str(deepest) if ok else "failed"
        failed = failed or not ok or not c["lower"] < c["upper"]
        values["lower_1e6@" + c["kind"]] = str(c["lower"])
        values["upper_1e6@" + c["kind"]] = str(c["upper"])
    sw, lc = cases
    gap = sw["lower"] - cpl
    values["cpl_upper_1e6"] = str(cpl)
    values["width_1e6"] = str(sw["upper"] - sw["lower"])
    values["gap_lower_1e6"] = str(gap)
    values["lcdm_improvement_1e6"] = "%d..%d" % (lc["lower"] - sw["upper"], lc["upper"] - sw["lower"])
    values["claimed_gap_lower_1e6"] = str(claimed)
    if failed or gap < claimed:
        return "check-failed", values
    return "bound-confirmed", values


def covers_range(intervals, start, end):
    reach = start
    for a, b in sorted(intervals, key=lambda t: t[0]):
        if a > reach:
            return False
        reach = max(reach, b)
    return reach >= end


def percent2(x):
    n = floor_div((2 * x * 10000 + 1).numerator, 2 * (2 * x * 10000 + 1).denominator)
    t = str(n).rjust(3, "0")
    return t[:-2] + "." + t[-2:]


def check_qcd(p, assume):
    only(p, ["brackets", "target_mass", "test_mass", "lambda_cap", "compactness_scale", "covers", "core_total", "bridge", "mass_total"])

    def qpair(v, scale=None):
        a, b = arr(v, 2)
        lo, hi = (exact(a), exact(b)) if scale is None else (Fraction(integer(a), scale), Fraction(integer(b), scale))
        if lo > hi:
            raise Reject("reversed interval")
        return lo, hi

    brackets = []
    for b in arr(need(p, "brackets")):
        b = obj(b)
        only(b, ["id", "variable", "previous", "bracket", "claimed_reduction_percent", "band_exit", "witness_scale", "heavy_mass", "star_mass", "star_tidal"])
        scale = positive(need(b, "witness_scale"))
        reduction = text(need(b, "claimed_reduction_percent"))
        if not re.match(r"[0-9]{1,3}\.[0-9]{2}\Z", reduction):
            raise Reject("bad reduction")
        brackets.append({"id": text(need(b, "id")), "variable": boolean(need(b, "variable")), "previous": qpair(need(b, "previous")),
                         "bracket": qpair([text(t) for t in arr(need(b, "bracket"), 2)]), "reduction": reduction, "exit": qpair(need(b, "band_exit")),
                         "heavy": qpair(need(b, "heavy_mass"), scale), "star": qpair(need(b, "star_mass"), scale), "tidal": qpair(need(b, "star_tidal"), scale)})
    if not brackets:
        raise Reject("no brackets")
    target, test, cap = exact(need(p, "target_mass")), exact(need(p, "test_mass")), exact(need(p, "lambda_cap"))
    cscale = positive(need(p, "compactness_scale"))
    covers = []
    for c in arr(need(p, "covers")):
        c = obj(c)
        only(c, ["set", "a", "b", "m", "q", "variable", "g", "rows", "min_excess", "codes_positive", "contiguous", "compactness"])
        g = None
        if "g" in c:
            g0, g1 = arr(c["g"], 2)
            g1 = text(g1)
            g = (exact(g0), None if g1 == "open" else exact(g1))
        text(need(c, "set"))
        covers.append({"a": exact(need(c, "a")), "b": exact(need(c, "b")), "m": exact(need(c, "m")), "q": exact(need(c, "q")),
                       "variable": boolean(need(c, "variable")), "g": g, "rows": positive(need(c, "rows")), "min_excess": integer(need(c, "min_excess")),
                       "codes": boolean(need(c, "codes_positive")), "contiguous": boolean(need(c, "contiguous")), "compactness": pair(need(c, "compactness"))})
    core_total = positive(need(p, "core_total"))
    bridge = []
    for g in arr(need(p, "bridge")):
        g = obj(g)
        only(g, ["low", "high", "rows", "mass_coordinate", "contiguous"])
        bridge.append({"low": exact(need(g, "low")), "high": exact(need(g, "high")), "rows": positive(need(g, "rows")),
                       "mass": qpair(need(g, "mass_coordinate")), "contiguous": boolean(need(g, "contiguous"))})
    mass_total = positive(need(p, "mass_total"))

    values = {}
    failed = False
    for br in brackets:
        lo, hi = br["bracket"]
        plo, phi = br["previous"]
        failed |= not (lo < hi and plo <= lo and hi <= phi and plo < phi)
        reduction = 1 - (hi - lo) / (phi - plo)
        values["reduction@" + br["id"]] = fs(reduction)
        failed |= percent2(reduction) != br["reduction"]
        failed |= lo != br["exit"][0]
        failed |= not (br["heavy"][0] >= target and target >= test)
        failed |= not (br["star"][0] <= Fraction(7, 5) <= br["star"][1] and br["tidal"][1] <= cap)
        values["bracket@" + br["id"]] = fs(lo) + ".." + fs(hi)
        values["lambda_upper@" + br["id"]] = fs(br["tidal"][1])
        exclusion = [c for c in covers if c["variable"] == br["variable"] and c["q"] == Fraction(1, 3) and c["m"] == test and c["g"] is not None]
        groups = {}
        for c in exclusion:
            groups.setdefault((c["a"], c["b"]), []).append(c)
        parts_ok = len(groups) > 0
        for members in groups.values():
            reach = Fraction(0)
            for g0, g1 in sorted((c["g"] for c in members), key=lambda t: t[0]):
                if reach is None or g0 != reach:
                    parts_ok = False
                reach = g1
            if reach is not None:
                parts_ok = False
        values["exclusion_groups@" + br["id"]] = str(len(groups))
        failed |= not (parts_ok and covers_range([(c["a"], c["b"]) for c in exclusion], hi, Fraction(2)))
    total = sum(c["rows"] for c in covers)
    smallest = min((c["min_excess"] for c in covers), default=0)
    values["core_rows"] = str(total)
    values["smallest_excess"] = str(smallest)
    failed |= not all(c["codes"] and c["contiguous"] and c["min_excess"] > 0 and c["compactness"][0] * 8 <= cscale and c["compactness"][1] * 2 >= cscale for c in covers)
    bridge_total = sum(g["rows"] for g in bridge)
    bridge_ok = all(g["contiguous"] and g["mass"][0] == 0 and g["mass"][1] >= Fraction(1, 2) for g in bridge)
    bridge_ok = bridge_ok and len(bridge) > 0 and covers_range([(g["low"], g["high"]) for g in bridge], min(g["low"] for g in bridge), Fraction(2))
    values["mass_rows"] = str(bridge_total)
    failed |= not bridge_ok
    if failed or total != core_total or bridge_total != mass_total:
        return "check-failed", values
    return "bound-confirmed", values


CHECKS = {
    "transport": check_transport, "pulsar-cut": check_cut, "pulsar-mixture": check_mixture,
    "lens-exclusion": check_exclusion, "lens-fit": check_fit, "lens-mixture": check_lens_mixture,
    "score-difference": check_score, "lifted-linear": check_lifted,
    "pulsar-common-cut": check_common_cut, "cosmo-nuisance": check_nuisance, "qcd-bracket": check_qcd,
}


# ------------------------------------------------------------------ drivers

def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def verify_document(data, assume):
    try:
        root = obj(load_json(data))
        only(root, ["schema", "kind", "payload", "claimed", "origin", "scope", "provenance", "verdict"])
        if text(need(root, "schema")) != SCHEMA:
            raise Reject("bad schema")
        kind = text(need(root, "kind"))
        if kind not in KINDS:
            raise Reject("unknown kind")
        payload = obj(need(root, "payload"))
    except (Reject, UnicodeDecodeError, ValueError):
        return {"kind": "unknown", "verdict": "check-failed", "values": {}}
    try:
        verdict, values = CHECKS[kind](payload, assume)
    except Reject:
        verdict, values = "check-failed", {}
    return {"kind": kind, "verdict": verdict, "values": values}


def verify_records(folder):
    """Rebuild the pulsar checks from the raw records with independent readers (binary64 via float.as_integer_ratio)."""
    def load(name):
        with open(os.path.join(folder, name), "rb") as f:
            return json.loads(f.read().decode("utf-8"), object_pairs_hook=_pairs, parse_float=lambda s: Fraction(float(s)), parse_int=int)

    grid, joint, tails = load("mass-grid.json"), load("mass-joint.json"), load("mass-tails.json")
    x = [Fraction(v) for v in grid["M1"]]
    D = joint["denominator"]
    models = []
    for name, model in grid["models"].items():
        w = [Fraction(v) for v in model["pdf_M1"]]
        stored = [(dec_text(t), tuple(r["at_nodes"]), tuple(r["linear_density"]), tuple(r["inside_cells"])) for t, r in tails["models"][name].items()]
        cross = [(dec_text(t), tuple(v)) for t, v in joint["models"].get(name, {}).get("tails_M1", {}).items()]
        models.append((name, w, stored, cross))
    cut = joint["models"]["ModelAveraged"]["M2M1_vs_M1_cells"]
    payload = {
        "denominator": str(D), "x": [str(v) for v in x], "expected_nodes": Num("integer", "500"),
        "models": [{"name": name, "weights": [str(v) for v in w],
                    "tails": [{"threshold": label, "at_nodes": [str(a) for a in at], "linear_density": [str(a) for a in lin], "inside_cells": [str(a) for a in cell]}
                              for label, (_, at, lin, cell) in zip(tails["models"][name].keys(), stored)],
                    "joint_at_nodes": [{"threshold": label, "value": [str(a) for a in v]} for label, (_, v) in zip(joint["models"].get(name, {}).get("tails_M1", {}).keys(), cross)]}
                   for name, w, stored, cross in models],
        "cut_model": "ModelAveraged",
        "cut_ranks": [[str(a), str(b)] for a, b in cut["cut_ranks"]], "cut_nodes": [str(v) for v in cut["cut_nodes"]],
        "cut_supply": [str(v) for v in cut["cut_supply"]], "cut_capacity": [str(v) for v in cut["cut_capacity"]],
        "unmatched": [str(v) for v in cut["unmatched"]],
    }
    verdict, values = check_cut(payload, {})
    yield {"kind": "pulsar-cut", "verdict": verdict, "values": values}
    mixture = {
        "denominator": str(D), "threshold": "2.08", "claimed_gap": "33013038340",
        "models": [{"name": name, "joint_lower": str(joint["models"][name]["tails_M2M1"]["2.08"][0]),
                    "direct_upper": str(tails["models"][name]["2.08"]["inside_cells"][1])} for name in ("DMX3.0", "DMX6.5", "DMXhybrid")],
    }
    verdict, values = check_mixture(mixture, {})
    yield {"kind": "pulsar-mixture", "verdict": verdict, "values": values}


# ------------------------------------------------------------ event records

EVENT_TIMING_MODELS = ("DMX3.0", "DMX6.5", "DMXhybrid")
EVENT_STAGES = ("official", "keep-dropped-bin", "mass-transfer")
EVENT_FILES = {
    "pulsar": "pulsar-forensics.json", "cosmo": "cosmo-quintessence.json",
    "qcd": "qcd-phase-boundary.json", "table": "non-astro-example.json",
}


def _record(folder, key, schema):
    with open(os.path.join(folder, EVENT_FILES[key]), "rb") as f:
        root = obj(load_json(f.read()))
    if text(need(root, "schema")) != schema:
        raise Reject("bad record schema")
    return root


def _vector(v, length=None):
    """{denominator, numerators[]} -> exact "n/d" strings."""
    v = obj(v)
    d = positive(need(v, "denominator"))
    return [fs(Fraction(nonneg(x), d)) for x in arr(need(v, "numerators"), length)]


def _binary64(v, length):
    out = []
    for x in arr(v, length):
        q = Fraction(float(text(x)))
        if q < 0:
            raise Reject("negative weight")
        out.append(fs(q))
    return out


def _pulsar_payload(root, recipe):
    x = _vector(need(root, "grid"))
    n = len(x)
    models = obj(need(root, "models"))
    cols = {name: (_vector(need(obj(need(models, name)), "pdf_M1"), n), _vector(need(obj(need(models, name)), "pdf2D_M2M1_marginal"), n))
            for name in ("ModelAveraged",) + EVENT_TIMING_MODELS}
    if recipe == "event-pulsar-cut-arithmetic":
        cut = obj(need(root, "hall_cut"))
        return "pulsar-cut", {
            "denominator": str(positive(need(cut, "denominator"))),
            "cut_supply": [str(v) for v in pair(need(cut, "cut_supply"))],
            "cut_capacity": [str(v) for v in pair(need(cut, "cut_capacity"))],
            "unmatched": [str(v) for v in pair(need(cut, "unmatched"))],
        }
    if recipe == "event-pulsar-common-cut":
        common = obj(need(root, "common_cut"))
        return "pulsar-common-cut", {
            "x": x,
            "models": [{"name": name, "a": cols[name][0], "b": cols[name][1]} for name in EVENT_TIMING_MODELS],
            "source": [str(v) for v in pair(need(common, "source_nodes"))],
            "destination": [str(v) for v in pair(need(common, "destination_nodes"))],
            "claimed_minimum_1e12": str(nonneg(arr(need(common, "minimum_1e12"), 2)[0])),
            "attained_by": text(need(common, "attained_by")),
        }
    stage = recipe[len("event-pulsar-"):]
    repairs = obj(need(root, "repairs"))
    b = {"official": cols["ModelAveraged"][1],
         "keep-dropped-bin": _binary64(need(repairs, "keep_dropped_bin"), n),
         "mass-transfer": _binary64(need(repairs, "mass_transfer"), n)}[stage]
    stages = arr(need(root, "stages"), 3)
    for i, s in enumerate(stages):
        if text(need(obj(s), "id")) != EVENT_STAGES[i]:
            raise Reject("bad stage order")
    s = obj(stages[EVENT_STAGES.index(stage)])
    return "transport", {
        "x": x, "a": cols["ModelAveraged"][0], "b": b, "unit": "solar mass",
        "labels": ["pdf_M1 (released)", text(need(s, "label"))], "thresholds": ["2.08"],
        "claimed_unmatched_lower": fs(Fraction(nonneg(need(s, "unmatched_lower_1e12")), 10 ** 12)),
        "scope": "posterior weights",
    }


def _cosmo_payload(root, catalog):
    model = obj(need(root, "nuisance_model"))
    planck, grid = obj(need(model, "planck")), obj(need(model, "grid"))
    entry = next((c for c in arr(need(root, "catalogs")) if obj(c).get("id") == catalog), None)
    if entry is None:
        raise Reject("unknown catalogue")
    witness = obj(need(entry, "witness"))
    keys = ("lower_1e6", "upper_1e6", "linear_1e12", "lambda_1e12", "constant_1e12")
    return "cosmo-nuisance", {
        "catalog": catalog, "label": text(need(entry, "label")),
        "planck": {k: need(planck, k) for k in ("mean", "covariance", "c100_mpc", "ruler_ratio_slopes", "second_derivative_allowances")},
        "grid": {k: need(grid, k) for k in ("b", "c", "mass", "nu", "rulers")},
        "cases": [dict({"kind": kind}, **{k: text(need(obj(need(witness, kind)), k)) for k in keys},
                       tail_upper_1e12=[text(t) for t in arr(need(obj(need(witness, kind)), "tail_upper_1e12"), 3)])
                  for kind in ("switch", "LCDM")],
        "cpl_upper_1e6": text(need(entry, "cpl_upper_1e6")),
        "claimed_gap_lower_1e6": text(need(entry, "claimed_gap_lower_1e6")),
    }


def _qcd_payload(root):
    witnesses = obj(need(root, "witnesses"))
    brackets = []
    for b in arr(need(root, "brackets")):
        b = obj(b)
        bid = text(need(b, "id"))
        w = obj(need(witnesses, bid))
        star, heavy = obj(need(w, "star_1_4")), obj(need(w, "heavy"))
        brackets.append({
            "id": bid, "variable": bid == "variable", "previous": need(b, "previous"), "bracket": need(b, "bracket"),
            "claimed_reduction_percent": need(b, "claimed_reduction_percent"), "band_exit": need(w, "band_exit"),
            "witness_scale": need(w, "scale"), "heavy_mass": need(heavy, "mass"), "star_mass": need(star, "mass"), "star_tidal": need(star, "tidal"),
        })
    covers = []
    for c in arr(need(root, "covers")):
        c = obj(c)
        out = {k: need(c, k) for k in ("set", "a", "b", "m", "q", "variable", "min_excess", "codes_positive", "contiguous", "compactness")}
        out["rows"] = str(positive(need(c, "rows")))
        if need(c, "g") is not None:
            out["g"] = c["g"]
        covers.append(out)
    test, totals = obj(need(root, "test_mass")), obj(need(root, "cover_total"))
    bridge = [{"low": need(obj(g), "low"), "high": need(g, "high"), "rows": str(positive(need(g, "rows"))),
               "mass_coordinate": need(g, "mass_coordinate"), "contiguous": need(g, "contiguous")}
              for g in arr(need(obj(need(root, "bridge")), "groups"))]
    return "qcd-bracket", {
        "brackets": brackets, "target_mass": need(test, "target"), "test_mass": need(test, "used"), "lambda_cap": need(test, "lambda_cap"),
        "compactness_scale": need(root, "compactness_scale"), "covers": covers, "core_total": need(totals, "core_intervals"),
        "bridge": bridge, "mass_total": need(totals, "mass_intervals"),
    }


def _table_payload(root):
    strings = lambda key: [text(v) for v in arr(need(root, key))]
    return "transport", {"x": strings("x"), "a": strings("a"), "b": strings("b"), "unit": text(need(root, "unit")),
                         "labels": strings("labels"), "scope": "weights as given"}


EVENT_RECIPES = {
    "event-pulsar-official", "event-pulsar-keep-dropped-bin", "event-pulsar-mass-transfer", "event-pulsar-common-cut",
    "event-pulsar-cut-arithmetic", "event-cosmo-bao", "event-cosmo-pantheon", "event-cosmo-dovekie", "event-cosmo-union",
    "event-qcd-brackets", "event-galton-heights",
}
COSMO_IDS = {"bao": "BAO", "pantheon": "Pantheon", "dovekie": "Dovekie", "union": "Union"}


def event_payload(folder, recipe):
    if recipe.startswith("event-pulsar-"):
        return _pulsar_payload(_record(folder, "pulsar", "starcream-event/pulsar-forensics/1"), recipe)
    if recipe.startswith("event-cosmo-"):
        return _cosmo_payload(_record(folder, "cosmo", "starcream-event/cosmo-quintessence/1"), COSMO_IDS[recipe[len("event-cosmo-"):]])
    if recipe == "event-qcd-brackets":
        return _qcd_payload(_record(folder, "qcd", "starcream-event/qcd-phase-boundary/1"))
    return _table_payload(_record(folder, "table", "starcream-event/table-pair/1"))


def tamper(node, path, delta):
    """Add delta to the integer at path; a JSON integer stays an integer, a string stays a string."""
    if not path:
        raw = node.raw if isinstance(node, Num) and node.kind == "integer" else node if isinstance(node, str) else None
        if raw is None or not CANON_INT.match(raw):
            raise Reject("tamper target is not an integer")
        out = str(int(raw) + delta)
        return Num("integer", out) if isinstance(node, Num) else out
    key, rest = path[0], path[1:]
    if isinstance(node, list):
        i = int(key)
        copy = list(node)
        copy[i] = tamper(node[i], rest, delta)
        return copy
    copy = dict(obj(node))
    copy[key] = tamper(need(node, key), rest, delta)
    return copy


def verify_event(folder, recipe, path=None, delta=-1):
    if recipe not in EVENT_RECIPES:
        raise SystemExit("unknown event recipe " + recipe)
    kind, payload = event_payload(folder, recipe)
    if path is not None:
        payload = tamper(payload, path, delta)
    try:
        verdict, values = CHECKS[kind](payload, {})
    except Reject:
        verdict, values = "check-failed", {}
    return {"kind": kind, "verdict": verdict, "values": values}


def main(argv):
    if argv and argv[0] == "--event":
        # --event DIR RECIPE [--tamper a.b.0 [--delta N]]
        folder, recipe, rest = argv[1], argv[2], argv[3:]
        path, delta = None, -1
        while rest:
            if rest[0] == "--tamper":
                path = [int(k) if k.isdigit() else k for k in rest[1].split(".")]
            elif rest[0] == "--delta":
                delta = int(rest[1])
            else:
                print("usage: verify_parity.py --event DIR RECIPE [--tamper PATH] [--delta N]", file=sys.stderr)
                return 2
            rest = rest[2:]
        print(canonical(verify_event(folder, recipe, path, delta)))
        return 0
    if argv and argv[0] == "--records":
        for result in verify_records(argv[1]):
            print(canonical(result))
        return 0
    if argv:
        path, assume = argv[0], {}
        rest = argv[1:]
        while rest:
            if rest[0] != "--assume" or len(rest) < 2 or "=" not in rest[1]:
                print("usage: verify_parity.py FILE [--assume k=v]...", file=sys.stderr)
                return 2
            key, _, value = rest[1].partition("=")
            assume[key] = value
            rest = rest[2:]
        with open(path, "rb") as f:
            print(canonical(verify_document(f.read(), assume)))
        return 0
    folder = os.path.join(ROOT, "tests", "fixtures", "parity")
    with open(os.path.join(folder, "cases.json"), "rb") as f:
        cases = json.loads(f.read().decode("utf-8"))
    for case in cases:
        with open(os.path.join(folder, case["file"]), "rb") as f:
            result = verify_document(f.read(), case.get("assume", {}))
        label = case["file"] + "".join(" {}={}".format(k, v) for k, v in sorted(case.get("assume", {}).items()))
        print("{:<60} {}".format(label, result["verdict"]))
    print("{} parity fixtures verified".format(len(cases)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
