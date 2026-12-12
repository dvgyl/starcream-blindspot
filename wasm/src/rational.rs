//! Exact decimals, fractions and column normalization.
use crate::integer::Z;
use alloc::{borrow::ToOwned, string::String, vec::Vec};
use core::cmp::Ordering;

#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Q {
    pub n: Z,
    pub d: Z,
}

impl Ord for Q {
    fn cmp(&self, b: &Self) -> Ordering {
        self.n.mul(&b.d).cmp(&b.n.mul(&self.d))
    }
}

impl PartialOrd for Q {
    fn partial_cmp(&self, b: &Self) -> Option<Ordering> {
        Some(self.cmp(b))
    }
}

impl Q {
    pub fn new(n: Z, d: Z) -> Self {
        assert!(!d.is_zero());
        if n.is_zero() {
            return Self::small(0);
        }
        let g = n.gcd(&d);
        let num = n.exact_div(&g);
        Self {
            n: if d.negative() { num.negated() } else { num },
            d: d.abs().exact_div(&g),
        }
    }

    pub fn small(n: u32) -> Self {
        Self {
            n: Z::small(n),
            d: Z::small(1),
        }
    }

    pub fn parse(s: &str) -> Self {
        if let Some((n, d)) = s.split_once('/') {
            return Self::new(Z::parse(n), Z::parse(d));
        }
        let (mantissa, exponent) = match s.split_once(['e', 'E']) {
            Some((m, e)) => (m, e.parse::<i32>().unwrap()),
            None => (s, 0),
        };
        let (n, e) = match mantissa.split_once('.') {
            Some((whole, frac)) => (
                Z::parse(&(whole.to_owned() + frac)),
                exponent - frac.len() as i32,
            ),
            None => (Z::parse(mantissa), exponent),
        };
        assert!(e.unsigned_abs() <= 4096);
        if e < 0 {
            return Self::new(n, Z::pow10((-e) as usize));
        }
        Self {
            n: if e == 0 {
                n
            } else {
                n.mul(&Z::pow10(e as usize))
            },
            d: Z::small(1),
        }
    }

    pub fn text(&self) -> String {
        let mut text = self.n.decimal();
        if self.d != Z::small(1) {
            text.push('/');
            text.push_str(&self.d.decimal());
        }
        text
    }
    pub fn scaled(&self, scale: &Z, up: bool) -> Z {
        self.n.mul(scale).rounded_div(&self.d, up)
    }
    pub fn add(&self, b: &Self) -> Self {
        Self::new(self.n.mul(&b.d).add(&b.n.mul(&self.d)), self.d.mul(&b.d))
    }
    pub fn sub(&self, b: &Self) -> Self {
        Self::new(self.n.mul(&b.d).sub(&b.n.mul(&self.d)), self.d.mul(&b.d))
    }
    pub fn mul(&self, b: &Self) -> Self {
        Self::new(self.n.mul(&b.n), self.d.mul(&b.d))
    }
    pub fn div(&self, b: &Self) -> Self {
        Self::new(self.n.mul(&b.d), self.d.mul(&b.n))
    }
}

pub fn clear(column: &[Q]) -> Vec<Z> {
    let mut lcm = Z::small(1);
    for v in column {
        if v.d != lcm {
            let gcd = lcm.gcd(&v.d);
            lcm = lcm.exact_div(&gcd).mul(&v.d);
        }
    }
    column
        .iter()
        .map(|v| v.n.mul(&lcm.exact_div(&v.d)))
        .collect()
}

pub fn sum(values: &[Z]) -> Z {
    values.iter().fold(Z::zero(), |a, b| a.add(b))
}
