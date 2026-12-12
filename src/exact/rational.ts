import { fail } from "./errors.ts";
import { absBigInt, ceilDiv, CANONICAL_INTEGER, floorDiv, gcd, pow10 } from "./integer.ts";

/** An exact rational number. Invariants: d > 0 and gcd(|n|, d) = 1. Values are frozen. */
export interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

export function rational(n: bigint, d: bigint = 1n): Rational {
  if (d === 0n) fail("zero-denominator", "rational denominator is zero");
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  if (g > 1n) {
    n /= g;
    d /= g;
  }
  return Object.freeze({ n, d });
}

export const ZERO: Rational = rational(0n);
export const ONE: Rational = rational(1n);

export function fromInteger(n: bigint): Rational {
  return rational(n, 1n);
}

export function add(a: Rational, b: Rational): Rational {
  return rational(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function sub(a: Rational, b: Rational): Rational {
  return rational(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function mul(a: Rational, b: Rational): Rational {
  return rational(a.n * b.n, a.d * b.d);
}

export function div(a: Rational, b: Rational): Rational {
  if (b.n === 0n) fail("division-by-zero", "rational division by zero");
  return rational(a.n * b.d, a.d * b.n);
}

export function neg(a: Rational): Rational {
  return rational(-a.n, a.d);
}

export function abs(a: Rational): Rational {
  return a.n < 0n ? neg(a) : a;
}

/** Compare by cross-multiplication. Returns -1, 0 or 1. */
export function cmp(a: Rational, b: Rational): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
}

export const eq = (a: Rational, b: Rational): boolean => cmp(a, b) === 0;
export const lt = (a: Rational, b: Rational): boolean => cmp(a, b) < 0;
export const le = (a: Rational, b: Rational): boolean => cmp(a, b) <= 0;
export const gt = (a: Rational, b: Rational): boolean => cmp(a, b) > 0;
export const ge = (a: Rational, b: Rational): boolean => cmp(a, b) >= 0;
export const min = (a: Rational, b: Rational): Rational => (le(a, b) ? a : b);
export const max = (a: Rational, b: Rational): Rational => (ge(a, b) ? a : b);

export function sign(a: Rational): -1 | 0 | 1 {
  return a.n < 0n ? -1 : a.n > 0n ? 1 : 0;
}

export function sum(values: readonly Rational[]): Rational {
  // Accumulate over a common denominator. When one denominator divides the
  // other (for example powers of two from binary64), keep the larger one.
  let n = 0n;
  let d = 1n;
  for (const v of values) {
    if (d % v.d === 0n) {
      n += v.n * (d / v.d);
    } else if (v.d % d === 0n) {
      n = n * (v.d / d) + v.n;
      d = v.d;
    } else {
      n = n * v.d + v.n * d;
      d *= v.d;
    }
  }
  return rational(n, d);
}

/** "n" when d = 1, else "n/d". This matches Python's str(Fraction). */
export function toFractionString(r: Rational): string {
  return r.d === 1n ? r.n.toString() : `${r.n}/${r.d}`;
}

/** Strict "n" or "n/d" with canonical integers and d > 0. Accepts non-reduced input, for example "2/4". */
export function parseFractionString(text: string, path = ""): Rational {
  const slash = text.indexOf("/");
  const nText = slash < 0 ? text : text.slice(0, slash);
  const dText = slash < 0 ? "1" : text.slice(slash + 1);
  if (!CANONICAL_INTEGER.test(nText) || !CANONICAL_INTEGER.test(dText)) {
    fail("non-canonical-rational", `expected "n" or "n/d" with canonical integers, got ${JSON.stringify(text)}`, path);
  }
  const d = BigInt(dText);
  if (d === 0n) fail("zero-denominator", "denominator is zero", path);
  if (d < 0n) fail("negative-denominator", "denominator is negative", path);
  return rational(BigInt(nText), d);
}

const DECIMAL = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/;

/** Exact value of a JSON number lexeme, read as a decimal (not as binary64). */
export function parseDecimalLexeme(text: string, path = ""): Rational {
  const m = DECIMAL.exec(text);
  if (m === null || text.length > 2048) fail("bad-decimal", `expected a decimal number, got ${JSON.stringify(text)}`, path);
  const [, minus, whole, frac = "", exp = "0"] = m;
  const e = Number(exp) - frac.length;
  if (!Number.isSafeInteger(e) || Math.abs(e) > 4096) fail("bad-decimal", "decimal exponent is out of range", path);
  let n = BigInt(`${whole}${frac}`);
  if (minus === "-") n = -n;
  return e >= 0 ? rational(n * pow10(e)) : rational(n, pow10(-e));
}

/** Decimal string rounded down (toward -infinity) to the given number of places. */
export function formatLower(r: Rational, places: number): string {
  return formatScaled(floorDiv(r.n * pow10(places), r.d), places);
}

/** Decimal string rounded up (toward +infinity) to the given number of places. */
export function formatUpper(r: Rational, places: number): string {
  return formatScaled(ceilDiv(r.n * pow10(places), r.d), places);
}

function formatScaled(scaled: bigint, places: number): string {
  const negative = scaled < 0n;
  const digits = absBigInt(scaled).toString().padStart(places + 1, "0");
  const whole = digits.slice(0, digits.length - places);
  const frac = digits.slice(digits.length - places);
  const body = places === 0 ? whole : `${whole}.${frac}`;
  return negative ? `-${body}` : body;
}
