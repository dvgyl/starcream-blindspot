import { fail } from "./errors.ts";

/**
 * Canonical base-10 integer: "0", or an optional "-" and 1 to 1024 digits
 * with no leading zero. This rejects "-0", "+1", "007", " 1", "1_000",
 * "1.0" and "1e3".
 */
export const CANONICAL_INTEGER = /^(?:0|-?[1-9][0-9]{0,1023})$/;

export function isCanonicalInteger(text: string): boolean {
  return CANONICAL_INTEGER.test(text);
}

export function parseCanonicalInteger(text: string, path = ""): bigint {
  if (!CANONICAL_INTEGER.test(text)) {
    fail("non-canonical-integer", `expected a canonical integer, got ${JSON.stringify(truncate(text))}`, path);
  }
  return BigInt(text);
}

/** Floor of n / d. JavaScript BigInt division truncates toward zero, so correct negative quotients. */
export function floorDiv(n: bigint, d: bigint): bigint {
  if (d <= 0n) fail("bad-denominator", "floorDiv needs a positive divisor");
  const q = n / d;
  return n % d !== 0n && n < 0n ? q - 1n : q;
}

/** Ceiling of n / d for d > 0. */
export function ceilDiv(n: bigint, d: bigint): bigint {
  return -floorDiv(-n, d);
}

export function absBigInt(x: bigint): bigint {
  return x < 0n ? -x : x;
}

/** Greatest common divisor. The result is never negative; gcd(0, 0) = 0. */
export function gcd(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

export function pow10(places: number): bigint {
  if (!Number.isSafeInteger(places) || places < 0 || places > 4096) {
    fail("bad-places", `decimal places must be an integer in 0..4096, got ${places}`);
  }
  return 10n ** BigInt(places);
}

function truncate(text: string): string {
  return text.length > 40 ? `${text.slice(0, 40)}...` : text;
}
