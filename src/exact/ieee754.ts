import { fail } from "./errors.ts";
import { rational, ZERO } from "./rational.ts";
import type { Rational } from "./rational.ts";

/**
 * Exact value of an IEEE-754 binary64 number, read bit by bit with DataView.
 * Normal: (2^52 + mantissa) * 2^(exponent - 1075). Subnormal: mantissa * 2^-1074.
 * Signed zero becomes 0. NaN and infinities are rejected.
 */
export function binary64ToRational(x: number, path = ""): Rational {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const lo = view.getUint32(4);
  const negative = hi >>> 31 === 1;
  const exponent = (hi >>> 20) & 0x7ff;
  const mantissa = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (exponent === 0x7ff) fail("non-finite", "NaN and infinity have no exact value", path);
  if (exponent === 0 && mantissa === 0n) return ZERO;
  const significand = exponent === 0 ? mantissa : mantissa | (1n << 52n);
  const power = (exponent === 0 ? 1 : exponent) - 1075;
  const signed = negative ? -significand : significand;
  return power >= 0 ? rational(signed << BigInt(power)) : rational(signed, 1n << BigInt(-power));
}

/**
 * Exact binary64 value that a JSON number lexeme denotes. JavaScript Number()
 * rounds the decimal correctly to the nearest binary64, which is the value
 * the record writer stored.
 */
export function lexemeToBinary64Rational(lexeme: string, path = ""): Rational {
  const x = Number(lexeme);
  if (!Number.isFinite(x)) fail("non-finite", `number ${JSON.stringify(lexeme)} is out of binary64 range`, path);
  return binary64ToRational(x, path);
}
