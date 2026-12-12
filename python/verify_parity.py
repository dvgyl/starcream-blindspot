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
KINDS = ("transport", "pulsar-cut", "pulsar-mixture", "lens-exclusion", "lens-fit", "lens-mixture", "score-difference", "lifted-linear")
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


CHECKS = {
    "transport": check_transport, "pulsar-cut": check_cut, "pulsar-mixture": check_mixture,
    "lens-exclusion": check_exclusion, "lens-fit": check_fit, "lens-mixture": check_lens_mixture,
    "score-difference": check_score, "lifted-linear": check_lifted,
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


def main(argv):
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
