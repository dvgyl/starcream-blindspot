//! Greedy transport and independent Hall certificates.
use crate::integer::Z;
use crate::rational::{Q, clear, sum};
use crate::wire::{EXCLUDED, FAILED, Node, UNRESOLVED, Values, Verdict};
use alloc::{string::ToString, vec::Vec};

type Range = [usize; 2];

fn neighbors([lo, hi]: Range, n: usize) -> Range {
    // On a strictly increasing grid only successive closed cells touch.
    [lo.saturating_sub(1), (hi + 1).min(n - 1)]
}

fn grid(x: &[Q]) -> bool {
    (1..=5000).contains(&x.len()) && x.windows(2).all(|p| p[0] < p[1])
}

fn column(v: Node, n: usize) -> Option<Vec<Z>> {
    let values = v.column();
    if values.len() != n
        || values.iter().any(|v| v.n.negative())
        || !values.iter().any(|v| !v.n.is_zero())
    {
        return None;
    }
    Some(clear(&values))
}

struct Solution {
    a: Z,
    b: Z,
    total: Z,
    matched: Z,
    deficit: Z,
    variation: Q,
    sources: usize,
    destinations: usize,
    supply: Z,
    capacity: Z,
}

fn solve(a: &[Z], b: &[Z]) -> Solution {
    let n = a.len();
    let (sa, sb) = (sum(a), sum(b));
    let total = sa.mul(&sb);
    let supply: Vec<_> = a.iter().map(|v| v.mul(&sb)).collect();
    let capacity: Vec<_> = b.iter().map(|v| v.mul(&sa)).collect();
    let mut left = capacity.clone();
    let mut in_s = vec![false; n];
    let mut in_n = vec![false; n];
    let mut stack = Vec::new();
    let mut incoming = vec![0_u8; n];
    let mut matched = Z::zero();
    let mut tv = Z::zero();

    for (i, available) in supply.iter().enumerate() {
        tv = tv.add(&available.sub(&capacity[i]).abs());
        let [lo, hi] = neighbors([i, i], n);
        let mut remaining = available.clone();
        for j in lo..=hi {
            if remaining.is_zero() {
                break;
            }
            if left[j].is_zero() {
                continue;
            }
            let take = (&remaining).min(&left[j]);
            matched = matched.add(take);
            incoming[j] |= 1 << (i + 1 - j);
            let unused = left[j].sub(take);
            remaining = remaining.sub(take);
            left[j] = unused;
        }
        if !remaining.is_zero() {
            in_s[i] = true;
            stack.push(i);
        }
    }

    // An alternating path follows a touching edge, then a positive flow
    // backwards. Each destination has at most three possible senders.
    while let Some(i) = stack.pop() {
        let [lo, hi] = neighbors([i, i], n);
        for j in lo..=hi {
            if in_n[j] {
                continue;
            }
            in_n[j] = true;
            let [from, to] = neighbors([j, j], n);
            for (k, reached) in in_s.iter_mut().enumerate().take(to + 1).skip(from) {
                if incoming[j] & (1 << (k + 1 - j)) != 0 && !*reached {
                    *reached = true;
                    stack.push(k);
                }
            }
        }
    }

    let cut = |inside: &[bool], weights: &[Z]| {
        let mut count = 0;
        let mut sum = Z::zero();
        for i in 0..n {
            if inside[i] {
                sum = sum.add(&weights[i]);
                count += 1;
            }
        }
        (count, sum)
    };
    let (sources, supply) = cut(&in_s, &supply);
    let (destinations, capacity) = cut(&in_n, &capacity);
    let deficit = supply.sub(&capacity);
    // A feasible flow and a cut of the same value certify optimality.
    assert!(matched.add(&deficit) == total && !deficit.negative());
    let variation = Q::new(tv, total.times(2));
    Solution {
        a: sa,
        b: sb,
        total,
        matched,
        deficit,
        variation,
        sources,
        destinations,
        supply,
        capacity,
    }
}

fn cell_tail(x: &[Q], weights: &[Z], total: &Z, t: &Q) -> [Q; 2] {
    let twice = t.add(t);
    let mut lower = Z::zero();
    let mut upper = Z::zero();
    let mut at = x[0] >= *t;
    for (i, w) in weights.iter().enumerate() {
        if at {
            lower = lower.add(w);
        }
        at = if i + 1 == x.len() {
            x[i] >= *t
        } else {
            x[i].add(&x[i + 1]) >= twice
        };
        if at {
            upper = upper.add(w);
        }
    }
    [Q::new(lower, total.clone()), Q::new(upper, total.clone())]
}

pub fn run(p: Node, out: &mut Values) -> Verdict {
    let x = p.field("x").column();
    if !grid(&x) {
        return FAILED;
    }
    let Some(a) = column(p.field("a"), x.len()) else {
        return FAILED;
    };
    let Some(b) = column(p.field("b"), x.len()) else {
        return FAILED;
    };
    let s = solve(&a, &b);
    let fraction = Q::new(s.deficit.clone(), s.total.clone());
    out.put("nodes", x.len().to_string());
    out.put("A", s.a.decimal());
    out.put("B", s.b.decimal());
    out.put("total", s.total.decimal());
    out.put("matched", s.matched.decimal());
    out.put("deficit", s.deficit.decimal());
    out.put("hall_sources", s.sources.to_string());
    out.put("hall_destinations", s.destinations.to_string());
    out.put("hall_supply", s.supply.decimal());
    out.put("hall_capacity", s.capacity.decimal());
    out.put("unmatched_fraction", fraction.text());
    out.put("total_variation", s.variation.text());

    for threshold in p.get("thresholds").unwrap_or_default().items() {
        let tag = threshold.text();
        let t = threshold.rational();
        let [al, au] = cell_tail(&x, &a, &s.a, &t);
        let [bl, bu] = cell_tail(&x, &b, &s.b, &t);
        let gap = Q::small(0).max(al.sub(&bu)).max(bl.sub(&au));
        out.tagged("tail_a_lower", tag, al.text());
        out.tagged("tail_a_upper", tag, au.text());
        out.tagged("tail_b_lower", tag, bl.text());
        out.tagged("tail_b_upper", tag, bu.text());
        out.tagged("threshold_gap", tag, gap.text());
    }
    if let Some(c) = p.get("claimed_unmatched_lower") {
        let claim = c.rational();
        out.put("claimed_unmatched_lower", claim.text());
        if fraction < claim {
            return FAILED;
        }
    }
    if s.deficit.is_zero() {
        "fits"
    } else {
        EXCLUDED
    }
}

pub fn common(p: Node, out: &mut Values) -> Verdict {
    let x = p.field("x").column();
    if !grid(&x) || x.len() < 2 {
        return FAILED;
    }
    let src = p.field("source").pair().map(Node::index);
    let dst = neighbors(src, x.len());
    let stated = p.field("destination").pair().map(Node::index);
    let range = |[i, j]: Range| i.to_string() + ".." + &j.to_string();
    out.put("source", range(src));
    out.put("destination", range(dst));
    let mut min = None;
    let mut names: Vec<&str> = Vec::new();
    let mut optimal = None;
    for model in p.field("models").items() {
        let name = model.field("name").text();
        let a = column(model.field("a"), x.len()).unwrap();
        let b = column(model.field("b"), x.len()).unwrap();
        let part = |w: &[Z], [i, j]: Range| Q::new(sum(&w[i..=j]), sum(w));
        let d = part(&b, src).sub(&part(&a, dst));
        out.tagged("deficit", name, d.text());
        if min.as_ref().is_none_or(|v| d < *v) {
            min = Some(d.clone());
            names.clear();
        }
        if min.as_ref() == Some(&d) {
            names.push(name);
        }
        if name == p.field("attained_by").text() {
            let s = solve(&a, &b);
            optimal = Some(Q::new(s.deficit, s.total));
        }
    }
    let g = min.unwrap();
    let actual = optimal.unwrap();
    let attained = actual == g;
    out.put("common_minimum", g.text());
    out.put("minimizers", names.join(","));
    out.put("attained_unmatched", actual.text());
    out.put("attained", attained.to_string());
    if !attained || stated != dst {
        return FAILED;
    }
    let claim = p.field("claimed_minimum_1e12").integer();
    let lower = g.scaled(&Z::pow10(12), false);
    out.put("claimed_minimum_1e12", claim.decimal());
    out.put("minimum_floor_1e12", lower.decimal());
    if lower < claim {
        FAILED
    } else if g <= Q::small(0) {
        UNRESOLVED
    } else {
        EXCLUDED
    }
}

// Trapezoid integration on a piecewise linear density. The factor 1/2
// cancels in the ratio. The crossing interval uses the exact value at t.
fn linear(x: &[Q], w: &[Q], t: &Q) -> Q {
    let mut full = Q::small(0);
    let mut tail = Q::small(0);
    for i in 1..x.len() {
        let (a, b, fa, fb) = (&x[i - 1], &x[i], &w[i - 1], &w[i]);
        let area = fa.add(fb).mul(&b.sub(a));
        full = full.add(&area);
        if a >= t {
            tail = tail.add(&area);
        } else if b > t {
            let ft = fa.add(&fb.sub(fa).mul(&t.sub(a)).div(&b.sub(a)));
            tail = tail.add(&ft.add(fb).mul(&b.sub(t)));
        }
    }
    tail.div(&full)
}

pub fn stored(p: Node, out: &mut Values) -> Verdict {
    let scale = p.field("denominator").integer();
    let mut cap = p.field("cut_capacity").pair().map(Node::integer);
    let supply = p.field("cut_supply").pair()[0].integer();
    let claimed = p.field("unmatched").pair()[0].integer();
    let mut valid = true;
    if let Some(xs) = p.get("x") {
        let x = xs.column();
        if !grid(&x) {
            return FAILED;
        }
        let mut ranks = vec![false; x.len()];
        for pair in p.field("cut_ranks").items() {
            let [lo, hi] = pair.pair().map(Node::index);
            ranks[lo..=hi].fill(true);
        }
        let nodes: Vec<_> = p.field("cut_nodes").items().map(Node::index).collect();
        valid &=
            nodes.len() == ranks.iter().filter(|&&v| v).count() && nodes.iter().all(|&i| ranks[i]);
        let mut tails = 0;
        let mut cross = 0;
        let enclose = |v: &Q| [v.scaled(&scale, false), v.scaled(&scale, true)];
        for m in p.field("models").items() {
            let weights = m.field("weights").column();
            let w = clear(&weights);
            let total = sum(&w);
            let nodes_at = |t: &Q| {
                enclose(&Q::new(
                    sum(&w[x.partition_point(|v| v < t)..]),
                    total.clone(),
                ))
            };
            for v in m.get("tails").unwrap_or_default().items() {
                let t = v.field("threshold").rational();
                let cells = cell_tail(&x, &w, &total, &t);
                valid &= nodes_at(&t) == v.field("at_nodes").pair().map(Node::integer)
                    && enclose(&linear(&x, &weights, &t))
                        == v.field("linear_density").pair().map(Node::integer)
                    && [
                        cells[0].scaled(&scale, false),
                        cells[1].scaled(&scale, true),
                    ] == v.field("inside_cells").pair().map(Node::integer);
                tails += 1;
            }
            for v in m.get("joint_at_nodes").unwrap_or_default().items() {
                valid &= nodes_at(&v.field("threshold").rational())
                    == v.field("value").pair().map(Node::integer);
                cross += 1;
            }
            if m.field("name").text() == p.field("cut_model").text() {
                let weight = nodes.iter().fold(Z::zero(), |v, &i| v.add(&w[i]));
                let actual = enclose(&Q::new(weight, total));
                valid &= actual == cap;
                cap = actual;
            }
        }
        out.put("nodes", x.len().to_string());
        out.put("tails_checked", tails.to_string());
        out.put("cross_checks", cross.to_string());
        out.put("capacity_lower", cap[0].decimal());
        out.put("capacity_upper", cap[1].decimal());
    }
    let lower = supply.sub(&cap[1]);
    out.put("supply_lower", supply.decimal());
    out.put("unmatched_lower", lower.decimal());
    out.put("claimed_lower", claimed.decimal());
    out.put("denominator", scale.decimal());
    if !valid || lower < claimed {
        FAILED
    } else if lower <= Z::zero() {
        UNRESOLVED
    } else {
        EXCLUDED
    }
}
