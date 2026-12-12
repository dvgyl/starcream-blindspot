import { fail } from "./errors.ts";
import * as Q from "./rational.ts";
import type { Rational } from "./rational.ts";

/** A closed exact interval [lo, hi] with lo <= hi. */
export interface Interval {
  readonly lo: Rational;
  readonly hi: Rational;
}

export function interval(lo: Rational, hi: Rational, path = ""): Interval {
  if (Q.gt(lo, hi)) {
    fail("reversed-interval", `interval lower end ${Q.toFractionString(lo)} is above upper end ${Q.toFractionString(hi)}`, path);
  }
  return Object.freeze({ lo, hi });
}

export function point(x: Rational): Interval {
  return interval(x, x);
}

export function add(a: Interval, b: Interval): Interval {
  return interval(Q.add(a.lo, b.lo), Q.add(a.hi, b.hi));
}

export function sub(a: Interval, b: Interval): Interval {
  return interval(Q.sub(a.lo, b.hi), Q.sub(a.hi, b.lo));
}

export function mul(a: Interval, b: Interval): Interval {
  const products = [Q.mul(a.lo, b.lo), Q.mul(a.lo, b.hi), Q.mul(a.hi, b.lo), Q.mul(a.hi, b.hi)];
  return interval(products.reduce(Q.min), products.reduce(Q.max));
}

export function scale(a: Interval, k: Rational): Interval {
  const x = Q.mul(a.lo, k);
  const y = Q.mul(a.hi, k);
  return Q.sign(k) >= 0 ? interval(x, y) : interval(y, x);
}

export function contains(a: Interval, x: Rational): boolean {
  return Q.le(a.lo, x) && Q.le(x, a.hi);
}

/** Closed intervals overlap when they share at least one point (endpoint contact counts). */
export function overlaps(a: Interval, b: Interval): boolean {
  return Q.ge(a.hi, b.lo) && Q.ge(b.hi, a.lo);
}

/** Distance between two closed intervals; zero when they overlap. */
export function separation(a: Interval, b: Interval): Rational {
  return Q.max(Q.ZERO, Q.max(Q.sub(b.lo, a.hi), Q.sub(a.lo, b.hi)));
}
