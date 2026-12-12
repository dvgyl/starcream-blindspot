//! Check stored interval summaries. The differential equations run offline.
use crate::{
    integer::Z,
    rational::Q,
    wire::{BOUND, FAILED, Node, Values, Verdict},
};
use alloc::{string::ToString, vec::Vec};

struct Group {
    lo: Q,
    hi: Q,
    parts: Vec<(Q, Option<Q>)>,
}

fn covers(groups: &[Group], from: &Q) -> bool {
    let mut reach = from;
    for g in groups {
        if g.lo > *reach {
            return false;
        }
        if g.hi > *reach {
            reach = &g.hi;
        }
    }
    *reach >= Q::small(2)
}

fn insert(groups: &mut Vec<Group>, lo: Q, hi: Q) -> &mut Group {
    let i = groups.partition_point(|g| g.lo < lo || (g.lo == lo && g.hi < hi));
    if i == groups.len() || groups[i].lo != lo || groups[i].hi != hi {
        groups.insert(
            i,
            Group {
                lo,
                hi,
                parts: Vec::new(),
            },
        );
    }
    &mut groups[i]
}

pub fn run(p: Node, out: &mut Values) -> Verdict {
    let target = p.field("target_mass").rational();
    let test = p.field("test_mass").rational();
    let cap = p.field("lambda_cap").rational();
    let scale = p.field("compactness_scale").integer();
    let mut valid = target >= test;
    let mut total = Z::zero();
    let mut smallest: Option<Z> = None;
    let mut exclusions: [Vec<Group>; 2] = [Vec::new(), Vec::new()];
    let third = Q::parse("1/3");
    for c in p.field("covers").items() {
        let excess = c.field("min_excess").integer();
        let [lo, hi] = c.field("compactness").pair().map(Node::integer);
        total = total.add(&c.field("rows").integer());
        valid &= excess > Z::zero()
            && c.field("codes_positive").text() == "true"
            && c.field("contiguous").text() == "true"
            && lo.times(8) <= scale
            && hi.times(2) >= scale;
        if smallest.as_ref().is_none_or(|v| *v > excess) {
            smallest = Some(excess);
        }
        let Some(part) = c.get("g") else { continue };
        if c.field("q").rational() != third || c.field("m").rational() != test {
            continue;
        }
        let class = usize::from(c.field("variable").text() == "true");
        let group = insert(
            &mut exclusions[class],
            c.field("a").rational(),
            c.field("b").rational(),
        );
        let [a, b] = part.pair();
        let begin = a.rational();
        let end = (b.text() != "open").then(|| b.rational());
        let i = group.parts.partition_point(|(v, _)| *v <= begin);
        group.parts.insert(i, (begin, end));
    }

    let star = Q::parse("7/5");
    for br in p.field("brackets").items() {
        let id = br.field("id").text();
        let [lo, hi] = br.field("bracket").pair().map(Node::rational);
        let [prev_lo, prev_hi] = br.field("previous").pair().map(Node::rational);
        valid &= lo < hi && prev_lo <= lo && hi <= prev_hi && prev_lo < prev_hi;
        let reduction = Q::small(1).sub(&hi.sub(&lo).div(&prev_hi.sub(&prev_lo)));
        out.tagged("reduction", id, reduction.text());
        let rounded = reduction
            .n
            .times(20000)
            .add(&reduction.d)
            .rounded_div(&reduction.d.times(2), false);
        let percent = br.field("claimed_reduction_percent").rational();
        valid &= percent.n.times(100) == rounded.mul(&percent.d)
            && lo == br.field("band_exit").pair()[0].rational();
        let witness = br.field("witness_scale").integer();
        let masses = |name| {
            br.field(name)
                .pair()
                .map(|v| Q::new(v.integer(), witness.clone()))
        };
        let [m0, m1] = masses("star_mass");
        let tidal = &masses("star_tidal")[1];
        valid &= masses("heavy_mass")[0] >= target && m0 <= star && m1 >= star && *tidal <= cap;
        out.tagged("bracket", id, lo.text() + ".." + &hi.text());
        out.tagged("lambda_upper", id, tidal.text());

        let groups = &exclusions[usize::from(br.field("variable").text() == "true")];
        valid &= !groups.is_empty() && covers(groups, &hi);
        for g in groups {
            let zero = Q::small(0);
            let mut end = Some(&zero);
            for (a, b) in &g.parts {
                valid &= end == Some(a);
                end = b.as_ref();
            }
            valid &= end.is_none();
        }
        out.tagged("exclusion_groups", id, groups.len().to_string());
    }
    out.put("core_rows", total.decimal());
    out.put("smallest_excess", smallest.unwrap_or_default().decimal());

    let mut mass = Z::zero();
    let mut bridge = Vec::new();
    for g in p.field("bridge").items() {
        mass = mass.add(&g.field("rows").integer());
        let [x, y] = g.field("mass_coordinate").pair().map(Node::rational);
        valid &= g.field("contiguous").text() == "true" && x.n.is_zero() && y >= Q::parse("1/2");
        insert(
            &mut bridge,
            g.field("low").rational(),
            g.field("high").rational(),
        );
    }
    out.put("mass_rows", mass.decimal());
    valid &= !bridge.is_empty() && covers(&bridge, &bridge[0].lo);
    if valid && total == p.field("core_total").integer() && mass == p.field("mass_total").integer()
    {
        BOUND
    } else {
        FAILED
    }
}
