//! Signed integers with little-endian base 10^9 digits. Four digits give
//! the exact scaling factor for the cosmology intervals.
use alloc::{string::String, string::ToString, vec::Vec};
use core::cmp::Ordering::{self, Equal, Less};

const BASE: u64 = 1_000_000_000;

#[derive(Clone, Default, Eq, PartialEq, Debug)]
pub struct Z {
    neg: bool,
    digits: Vec<u32>,
}

impl Ord for Z {
    fn cmp(&self, other: &Self) -> Ordering {
        if self.neg != other.neg {
            return other.neg.cmp(&self.neg);
        }
        let order = self.magnitude(other);
        if self.neg { order.reverse() } else { order }
    }
}

impl PartialOrd for Z {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Z {
    fn make(neg: bool, mut digits: Vec<u32>) -> Self {
        while digits.last() == Some(&0) {
            digits.pop();
        }
        Self {
            neg: neg && !digits.is_empty(),
            digits,
        }
    }

    pub fn zero() -> Self {
        Self::default()
    }
    pub fn small(n: u32) -> Self {
        if n == 0 {
            return Self::zero();
        }
        assert!((n as u64) < BASE);
        Self {
            neg: false,
            digits: vec![n],
        }
    }
    pub fn is_zero(&self) -> bool {
        self.digits.is_empty()
    }
    pub fn negative(&self) -> bool {
        self.neg
    }
    pub fn odd(&self) -> bool {
        self.digits.first().is_some_and(|d| d & 1 != 0)
    }
    pub fn abs(&self) -> Self {
        let mut r = self.clone();
        r.neg = false;
        r
    }
    pub fn negated(&self) -> Self {
        let mut r = self.clone();
        r.neg = !self.neg && !self.is_zero();
        r
    }

    pub fn parse(text: &str) -> Self {
        let body = text.strip_prefix('-').unwrap_or(text);
        assert!(!body.is_empty());
        let mut digits = Vec::with_capacity(body.len().div_ceil(9));
        for chunk in body.as_bytes().rchunks(9) {
            let mut n = 0;
            for &b in chunk {
                assert!(b.is_ascii_digit());
                n = n * 10 + u32::from(b - b'0');
            }
            digits.push(n);
        }
        Self::make(text.starts_with('-'), digits)
    }

    pub fn decimal(&self) -> String {
        if self.is_zero() {
            return "0".into();
        }
        let mut out = String::new();
        if self.neg {
            out.push('-');
        }
        for (i, n) in self.digits.iter().rev().enumerate() {
            let s = n.to_string();
            if i != 0 {
                out.push_str(&"000000000"[s.len()..]);
            }
            out.push_str(&s);
        }
        out
    }

    pub fn pow10(power: usize) -> Self {
        let mut digits = vec![0; power / 9 + 1];
        digits[power / 9] = 10_u32.pow((power % 9) as u32);
        Self::make(false, digits)
    }

    fn magnitude(&self, other: &Self) -> Ordering {
        self.digits
            .len()
            .cmp(&other.digits.len())
            .then_with(|| self.digits.iter().rev().cmp(other.digits.iter().rev()))
    }

    fn combine(&self, b: &Self, subtract: bool) -> Self {
        let reverse = b.neg ^ subtract;
        let add = self.neg == reverse;
        let (x, y, sign) = match self.magnitude(b) {
            Less => (b, self, reverse),
            Equal if !add => return Self::zero(),
            _ => (self, b, self.neg),
        };
        let mut out = Vec::with_capacity(x.digits.len() + 1);
        let mut carry = 0_i64;
        for (i, &d) in x.digits.iter().enumerate() {
            let rhs = i64::from(*y.digits.get(i).unwrap_or(&0));
            let v = i64::from(d) + carry + if add { rhs } else { -rhs };
            carry = if v < 0 {
                -1
            } else if v >= BASE as i64 {
                1
            } else {
                0
            };
            out.push((v - carry * BASE as i64) as u32);
        }
        if carry > 0 {
            out.push(1);
        }
        Self::make(sign, out)
    }

    pub fn add(&self, other: &Self) -> Self {
        self.combine(other, false)
    }
    pub fn sub(&self, other: &Self) -> Self {
        self.combine(other, true)
    }

    pub fn mul(&self, b: &Self) -> Self {
        if self.is_zero() || b.is_zero() {
            return Self::zero();
        }
        let mut out = vec![0; self.digits.len() + b.digits.len()];
        for (i, &x) in self.digits.iter().enumerate() {
            if x == 0 {
                continue;
            }
            let mut carry = 0_u64;
            for (j, &y) in b.digits.iter().enumerate() {
                let v = u64::from(x) * u64::from(y) + u64::from(out[i + j]) + carry;
                out[i + j] = (v % BASE) as u32;
                carry = v / BASE;
            }
            out[i + b.digits.len()] = carry as u32;
        }
        Self::make(self.neg ^ b.neg, out)
    }

    pub fn times(&self, factor: u32) -> Self {
        let mut out = Vec::with_capacity(self.digits.len() + 1);
        let mut carry = 0;
        for &d in &self.digits {
            let v = u64::from(d) * u64::from(factor) + carry;
            out.push((v % BASE) as u32);
            carry = v / BASE;
        }
        if carry != 0 {
            out.push(carry as u32);
        }
        Self::make(self.neg, out)
    }

    fn divide_small(&self, v: u32) -> (Self, u32) {
        let v = u64::from(v);
        let mut r = 0;
        let mut quotient = self.digits.clone();
        for d in quotient.iter_mut().rev() {
            r = r * BASE + u64::from(*d);
            *d = (r / v) as u32;
            r %= v;
        }
        (Self::make(self.neg, quotient), r as u32)
    }

    /// Divide magnitudes by long division. Normalize the divisor so its
    /// leading digit is at least half the base. Refine each quotient digit
    /// against the exact product before subtracting it.
    fn div_rem(&self, b: &Self) -> (Self, Self) {
        assert!(!b.is_zero());
        if self.magnitude(b) == Less {
            return (Self::zero(), self.abs());
        }
        let n = b.digits.len();
        if n == 1 {
            let (mut q, r) = self.divide_small(b.digits[0]);
            q.neg = false;
            return (q, Self::small(r));
        }
        let scale = (BASE / (1 + u64::from(b.digits[n - 1]))) as u32;
        let v = b.times(scale).digits;
        let mut u = self.times(scale).digits;
        u.resize(self.digits.len() + 1, 0);
        let mut q = vec![0; u.len() - n];
        for j in (0..q.len()).rev() {
            let head = u64::from(u[j + n]) * BASE + u64::from(u[j + n - 1]);
            let top = u64::from(v[n - 1]);
            let mut digit = (head / top).min(BASE - 1);
            let mut remainder = head - digit * top;
            while remainder < BASE
                && digit * u64::from(v[n - 2]) > remainder * BASE + u64::from(u[j + n - 2])
            {
                digit -= 1;
                remainder += top;
            }
            let mut borrow = 0_u64;
            for i in 0..n {
                let product = digit * u64::from(v[i]) + borrow;
                let available = u64::from(u[i + j]) + BASE - product % BASE;
                borrow = product / BASE + u64::from(available < BASE);
                u[i + j] = (available % BASE) as u32;
            }
            let high = i64::from(u[j + n]) - borrow as i64;
            if high < 0 {
                digit -= 1;
                let mut carry = 0;
                for i in 0..n {
                    let sum = u64::from(u[i + j]) + u64::from(v[i]) + carry;
                    u[i + j] = (sum % BASE) as u32;
                    carry = sum / BASE;
                }
            }
            q[j] = digit as u32;
        }
        u.truncate(n);
        let r = Self::make(false, u).divide_small(scale).0;
        (Self::make(false, q), r)
    }

    pub fn exact_div(&self, b: &Self) -> Self {
        let (mut q, r) = self.div_rem(b);
        assert!(r.is_zero());
        q.neg = (self.neg ^ b.neg) && !q.is_zero();
        q
    }

    fn round(mut q: Self, neg: bool, has_remainder: bool, up: bool) -> Self {
        if has_remainder && neg != up {
            q = q.add(&Self::small(1));
        }
        q.neg = neg && !q.is_zero();
        q
    }

    pub fn rounded_div(&self, d: &Self, up: bool) -> Self {
        let (q, r) = self.div_rem(d);
        Self::round(q, self.neg ^ d.neg, !r.is_zero(), up)
    }

    /// Divide by 10^36 with directed rounding.
    pub fn unscale(&self, up: bool) -> Self {
        let k = self.digits.len().min(4);
        let remainder = self.digits[..k].iter().any(|&v| v != 0);
        let q = Self::make(false, self.digits[k..].to_vec());
        Self::round(q, self.neg, remainder, up)
    }

    pub fn gcd(&self, b: &Self) -> Self {
        let (mut x, mut y) = (self.abs(), b.abs());
        while !y.is_zero() {
            if x.digits.len() <= 2 && y.digits.len() <= 2 {
                let short = |z: &Z| {
                    z.digits
                        .iter()
                        .rev()
                        .fold(0_u64, |n, &d| n * BASE + u64::from(d))
                };
                let (mut a, mut b) = (short(&x), short(&y));
                while b != 0 {
                    (a, b) = (b, a % b);
                }
                return Self::make(false, vec![(a % BASE) as u32, (a / BASE) as u32]);
            }
            let r = x.div_rem(&y).1;
            x = y;
            y = r;
        }
        x
    }

    pub fn half(&self) -> Self {
        self.divide_small(2).0
    }

    pub fn sqrt(&self) -> Self {
        assert!(!self.neg);
        if self.is_zero() {
            return Self::zero();
        }
        let decimals =
            (self.digits.len() - 1) * 9 + self.digits.last().unwrap().ilog10() as usize + 1;
        let mut x = Self::pow10(decimals.div_ceil(2));
        loop {
            let next = x.add(&self.div_rem(&x).0).half();
            if next >= x {
                return x;
            }
            x = next;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Z;
    fn integer(x: i128) -> Z {
        Z::parse(&x.to_string())
    }

    #[test]
    fn long_division_and_directed_rounding() {
        let mut seed = 17_u128;
        for i in 0..12000 {
            seed = seed
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            let a = (seed >> 2) as i128;
            let b = (seed >> (2 + i % 126)) as i128 + 1;
            let (x, y) = (integer(a), integer(b));
            let (q, r) = x.div_rem(&y);
            assert_eq!(q, integer(a / b));
            assert_eq!(r, integer(a % b));
            assert_eq!(
                x.negated().rounded_div(&y, false),
                integer((-a).div_euclid(b))
            );
            assert_eq!(x.mul(&y).exact_div(&y), x);
            assert_eq!(x.sub(&y), integer(a - b));
        }
    }

    #[test]
    fn roots_and_signed_edges() {
        for n in [
            0,
            1,
            2,
            999_999_999,
            1_000_000_000,
            9_223_372_036_854_775_807_i128,
        ] {
            let a = integer(n);
            let sq = a.mul(&a);
            assert_eq!(sq.sqrt(), a);
            if n > 0 {
                assert_eq!(sq.sub(&integer(1)).sqrt(), integer(n - 1));
            }
            let scaled = a.mul(&Z::pow10(36));
            for dir in [true, false] {
                assert_eq!(scaled.unscale(dir), a);
                let near = scaled.add(&integer(1)).negated();
                assert_eq!(near.unscale(dir), near.rounded_div(&Z::pow10(36), dir));
            }
        }
    }
}
