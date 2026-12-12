//! Fixed-scale interval proof on the trilinear ruler grid. Every endpoint
//! is an integer in units of 10^-36. No binary floating point enters the proof.
use crate::{
    integer::Z,
    wire::{BOUND, FAILED, Node, Values, Verdict},
};
use alloc::{string::ToString, vec::Vec};

#[derive(Clone)]
struct I(Z, Z);

fn fixed(node: Node) -> Z {
    let r = node.rational();
    r.n.mul(&Z::pow10(36)).exact_div(&r.d)
}

impl I {
    fn at(n: Z) -> Self {
        Self(n.clone(), n)
    }
    fn whole(n: u32) -> Self {
        Self::at(Z::pow10(36).times(n))
    }
    fn from(v: Node) -> Self {
        Self::at(fixed(v))
    }
    fn unit(v: Node) -> Self {
        Self::at(v.integer().mul(&Z::pow10(24)))
    }
    fn add(&self, b: &Self) -> Self {
        Self(self.0.add(&b.0), self.1.add(&b.1))
    }
    fn sub(&self, b: &Self) -> Self {
        Self(self.0.sub(&b.1), self.1.sub(&b.0))
    }
    fn neg(&self) -> Self {
        Self(self.1.negated(), self.0.negated())
    }
    fn mul(&self, b: &Self) -> Self {
        let (lo, hi) = if !self.0.negative() {
            (
                b.0.mul(if b.0.negative() { &self.1 } else { &self.0 }),
                b.1.mul(if b.1.negative() { &self.0 } else { &self.1 }),
            )
        } else if self.1.negative() {
            (
                b.1.mul(if b.1.negative() { &self.1 } else { &self.0 }),
                b.0.mul(if b.0.negative() { &self.0 } else { &self.1 }),
            )
        } else {
            (
                self.0.mul(&b.1).min(self.1.mul(&b.0)),
                self.0.mul(&b.0).max(self.1.mul(&b.1)),
            )
        };
        Self(lo.unscale(false), hi.unscale(true))
    }
    fn div(&self, b: &Self) -> Self {
        assert!(b.0 > Z::zero());
        let s2 = Z::pow10(72);
        self.mul(&Self(
            s2.rounded_div(&b.1, false),
            s2.rounded_div(&b.0, true),
        ))
    }
    fn sqrt(&self) -> Self {
        let s = Z::pow10(36);
        Self(
            self.0.mul(&s).sqrt(),
            self.1.mul(&s).sqrt().add(&Z::small(1)),
        )
    }
}

struct Corner {
    coords: [Z; 5],
    lower: Z,
}

struct Proof {
    mean: [I; 3],
    nu: I,
    theta: I,
    light: I,
    q: I,
    j: I,
    k: I,
    u: I,
    v: I,
    linear: I,
    lambda: I,
    cost: I,
    tail: [I; 3],
    slopes: Vec<(I, I)>,
    curvature: [Z; 3],
    target: Z,
}

impl Proof {
    fn new(p: Node, case: Node) -> Self {
        let pl = p.field("planck");
        let mean = |name| I::from(pl.field("mean").field(name));
        let cov = |name| I::from(pl.field("covariance").field(name));
        let (a, b, d) = (cov("bb"), cov("bc"), cov("cc"));
        let det = a.mul(&d).sub(&b.mul(&b));
        let (q, j, k) = (d.div(&det), b.neg().div(&det), a.div(&det));
        let (rb, rc) = (cov("tb"), cov("tc"));
        let u = rb.mul(&q).add(&rc.mul(&j));
        let v = rb.mul(&j).add(&rc.mul(&k));
        let cond = cov("tt").sub(&rb.mul(&u).add(&rc.mul(&v)));
        let theta = mean("theta");
        let lambda = I::unit(case.field("lambda_1e12"));
        let t = I::whole(2).mul(&lambda);
        let mut slopes = Vec::new();
        for node in pl.field("ruler_ratio_slopes").items() {
            let slope = t.mul(&I::from(node)).div(&theta.mul(&theta));
            let adj = cond.mul(&slope.mul(&slope)).div(&I::whole(4));
            slopes.push((slope, adj));
        }
        let mut allowances = pl
            .field("second_derivative_allowances")
            .items()
            .map(|n| n.integer().mul(&Z::pow10(36)));
        let curvature = [
            q.1.times(2).add(&allowances.next().unwrap()),
            k.1.times(2).add(&allowances.next().unwrap()),
            allowances.next().unwrap(),
        ];
        let mut tails = case.field("tail_upper_1e12").items().map(I::unit);
        Self {
            mean: [mean("omega_b"), mean("omega_c"), mean("m_nu")],
            nu: I::from(p.field("grid").field("nu")),
            theta,
            light: I::from(pl.field("c100_mpc")),
            q,
            j,
            k,
            u,
            v,
            linear: I::unit(case.field("linear_1e12")),
            lambda,
            cost: I::unit(case.field("constant_1e12")),
            tail: core::array::from_fn(|_| tails.next().unwrap()),
            slopes,
            curvature,
            target: case.field("lower_1e6").integer().mul(&Z::pow10(30)),
        }
    }

    fn corner(&self, coords: [Z; 5]) -> Corner {
        let [b, c, m, rd, rs] = coords.clone().map(I::at);
        let dx = b.sub(&self.mean[0]);
        let dy = c.sub(&self.mean[1]);
        let om = b.add(&c).add(&self.nu.mul(&m));
        let scale = self.light.div(&rd.mul(&om.sqrt()));
        let [h0, h1, hm] = &self.tail;
        let h = h0.add(&h1.div(&om).add(&hm.mul(&m.sub(&self.mean[2]))));
        let lin = self.linear.add(&self.lambda.mul(&h));
        let two = I::whole(2);
        let geom = two
            .mul(&scale)
            .mul(&lin)
            .sub(&two.mul(&self.lambda).mul(&rs).div(&rd.mul(&self.theta)));
        let reg = dx.mul(&self.u).add(&dy.mul(&self.v));
        let chi = dx
            .mul(&self.q.mul(&dx).add(&self.j.mul(&dy)))
            .add(&dy.mul(&self.j.mul(&dx).add(&self.k.mul(&dy))));
        let best = self
            .slopes
            .iter()
            .map(|(s, adj)| s.mul(&reg).0.sub(&adj.1))
            .min()
            .unwrap();
        let lower = self.cost.0.add(&chi.0).add(&geom.0).add(&best);
        Corner { coords, lower }
    }

    fn visit(&self, corners: [&Corner; 8], depth: usize, counts: &mut [usize; 2]) -> bool {
        let min = corners.iter().map(|c| &c.lower).min().unwrap();
        let mut lower = min.clone();
        let mut axis = 0;
        let mut largest = Z::zero();
        for i in 0..3 {
            let width = corners[1 << i].coords[i].sub(&corners[0].coords[i]);
            let err = self.curvature[i]
                .mul(&width)
                .mul(&width)
                .rounded_div(&Z::pow10(72).times(8), true);
            lower = lower.sub(&err);
            if err > largest {
                axis = i;
                largest = err;
            }
        }
        if lower >= self.target {
            counts[0] += 1;
            counts[1] = counts[1].max(depth);
            return true;
        }
        if depth >= 32 {
            return false;
        }
        let step = 1 << axis;
        let mut midpoints = Vec::with_capacity(4);
        for i in 0..8 {
            if i & step != 0 {
                continue;
            }
            let mut mid =
                core::array::from_fn(|j| corners[i].coords[j].add(&corners[i + step].coords[j]));
            for x in &mut mid {
                if x.odd() {
                    return false;
                }
                *x = x.half();
            }
            midpoints.push((i, self.corner(mid)));
        }
        let mut left = corners;
        let mut right = corners;
        for (i, mid) in &midpoints {
            left[i + step] = mid;
            right[*i] = mid;
        }
        self.visit(left, depth + 1, counts) && self.visit(right, depth + 1, counts)
    }

    fn prove(&self, grid: Node, counts: &mut [usize; 2]) -> bool {
        if !self.lambda.1.negative() {
            return false;
        }
        let axis = |name| grid.field(name).items().map(fixed).collect::<Vec<_>>();
        let (b, c, m) = (axis("b"), axis("c"), axis("mass"));
        let mut bank = Vec::new();
        for (mass, plane) in m.iter().zip(grid.field("rulers").items()) {
            for (bv, row) in b.iter().zip(plane.items()) {
                for (cv, cell) in c.iter().zip(row.items()) {
                    let [rd, rs] = cell.pair().map(fixed);
                    bank.push(self.corner([bv.clone(), cv.clone(), mass.clone(), rd, rs]));
                }
            }
        }
        for i in 0..m.len() - 1 {
            for j in 0..b.len() - 1 {
                for k in 0..c.len() - 1 {
                    let corners = core::array::from_fn(|a| {
                        let plane = i + (a >> 2);
                        let row = j + (a & 1);
                        let col = k + ((a >> 1) & 1);
                        &bank[(plane * b.len() + row) * c.len() + col]
                    });
                    if !self.visit(corners, 0, counts) {
                        return false;
                    }
                }
            }
        }
        true
    }
}

pub fn run(p: Node, out: &mut Values) -> Verdict {
    out.put("catalog", p.field("catalog").text().into());
    let mut valid = true;
    let mut intervals = Vec::new();
    for case in p.field("cases").items() {
        let kind = case.field("kind").text();
        let lower = case.field("lower_1e6").integer();
        let upper = case.field("upper_1e6").integer();
        let mut counts = [0; 2];
        let ok = Proof::new(p, case).prove(p.field("grid"), &mut counts);
        valid &= ok && lower < upper;
        let show = |n: usize| if ok { n.to_string() } else { "failed".into() };
        out.tagged("leaves", kind, show(counts[0]));
        out.tagged("deepest", kind, show(counts[1]));
        out.tagged("lower_1e6", kind, lower.decimal());
        out.tagged("upper_1e6", kind, upper.decimal());
        intervals.push([lower, upper]);
    }
    let [lo, hi] = &intervals[0];
    let [l0, l1] = &intervals[1];
    let cpl = p.field("cpl_upper_1e6").integer();
    let claimed = p.field("claimed_gap_lower_1e6").integer();
    let gap = lo.sub(&cpl);
    out.put("cpl_upper_1e6", cpl.decimal());
    out.put("width_1e6", hi.sub(lo).decimal());
    out.put("gap_lower_1e6", gap.decimal());
    out.put(
        "lcdm_improvement_1e6",
        l0.sub(hi).decimal() + ".." + &l1.sub(lo).decimal(),
    );
    out.put("claimed_gap_lower_1e6", claimed.decimal());
    if valid && gap >= claimed {
        BOUND
    } else {
        FAILED
    }
}
