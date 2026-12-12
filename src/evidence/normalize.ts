/**
 * Strict readers from the lossless JSON tree to exact typed values.
 * Every reader takes the JSON path for error messages.
 */
import { fail } from "../exact/errors.ts";
import { lexemeToBinary64Rational } from "../exact/ieee754.ts";
import { CANONICAL_INTEGER } from "../exact/integer.ts";
import { isJsonArray, isJsonObject, JsonNumber } from "../exact/lossless-json.ts";
import type { JsonArray, JsonObject, JsonValue } from "../exact/lossless-json.ts";
import { parseDecimalLexeme, parseFractionString } from "../exact/rational.ts";
import type { Rational } from "../exact/rational.ts";

export function object(v: JsonValue | undefined, path: string): JsonObject {
  if (!isJsonObject(v)) fail("wrong-type", "expected an object", path);
  return v;
}

export function array(v: JsonValue | undefined, path: string, length?: number): JsonArray {
  if (!isJsonArray(v)) fail("wrong-type", "expected an array", path);
  if (length !== undefined && v.length !== length) fail("wrong-length", `expected ${length} items, got ${v.length}`, path);
  return v;
}

export function field(o: JsonObject, key: string, path: string): JsonValue {
  if (!Object.prototype.hasOwnProperty.call(o, key)) fail("missing-field", `missing field ${JSON.stringify(key)}`, path);
  return o[key] as JsonValue;
}

export function optional(o: JsonObject, key: string): JsonValue | undefined {
  return Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined;
}

/** Reject any key outside the allowed set. Used for our own payloads, not for third-party records. */
export function onlyKeys(o: JsonObject, allowed: readonly string[], path: string): void {
  for (const key of Object.keys(o)) {
    if (!allowed.includes(key)) fail("unknown-field", `unknown field ${JSON.stringify(key)}`, path);
  }
}

export function string(v: JsonValue | undefined, path: string): string {
  if (typeof v !== "string") fail("wrong-type", "expected a string", path);
  return v;
}

export function boolean(v: JsonValue | undefined, path: string): boolean {
  if (typeof v !== "boolean") fail("wrong-type", "expected true or false", path);
  return v;
}

/**
 * A canonical integer, given as a JSON integer lexeme or as a JSON string.
 * Rejects "-0", leading zeros, signs other than "-", whitespace, underscores,
 * fractions and exponents (also "1.0" and "1e3").
 */
export function integer(v: JsonValue | undefined, path: string): bigint {
  let raw: string;
  if (v instanceof JsonNumber) {
    if (v.kind !== "integer") fail("float-in-integer-field", `expected an integer, got ${v.raw}`, path);
    raw = v.raw;
  } else if (typeof v === "string") {
    raw = v;
  } else {
    return fail("wrong-type", "expected an integer", path);
  }
  if (!CANONICAL_INTEGER.test(raw)) fail("non-canonical-integer", `expected a canonical integer, got ${JSON.stringify(raw)}`, path);
  return BigInt(raw);
}

export function nonNegativeInteger(v: JsonValue | undefined, path: string): bigint {
  const x = integer(v, path);
  if (x < 0n) fail("negative-value", `expected a value >= 0, got ${x}`, path);
  return x;
}

export function positiveInteger(v: JsonValue | undefined, path: string): bigint {
  const x = integer(v, path);
  if (x <= 0n) fail("non-positive-value", `expected a value > 0, got ${x}`, path);
  return x;
}

/** A small non-negative integer below `limit`, for array indices. */
export function index(v: JsonValue | undefined, path: string, limit: number): number {
  const x = integer(v, path);
  if (x < 0n || x >= BigInt(limit)) fail("index-out-of-range", `index ${x} is outside 0..${limit - 1}`, path);
  return Number(x);
}

export function integerArray(v: JsonValue | undefined, path: string, length?: number): bigint[] {
  return array(v, path, length).map((x, i) => integer(x, `${path}[${i}]`));
}

/** An ordered integer pair [lo, hi]; a reversed pair is rejected. */
export function integerInterval(v: JsonValue | undefined, path: string): readonly [bigint, bigint] {
  const [lo, hi] = integerArray(v, path, 2) as [bigint, bigint];
  if (lo > hi) fail("reversed-interval", `interval [${lo}, ${hi}] is reversed`, path);
  return [lo, hi];
}

/** A rational given as "n/d" (canonical integers, d > 0) or as an integer. */
export function fraction(v: JsonValue | undefined, path: string): Rational {
  if (v instanceof JsonNumber) {
    if (v.kind !== "integer" || !CANONICAL_INTEGER.test(v.raw)) fail("non-canonical-rational", `expected "n/d" or an integer, got ${v.raw}`, path);
    return parseFractionString(v.raw, path);
  }
  return parseFractionString(string(v, path), path);
}

/** An exact decimal, given as a JSON number or a decimal string, for example "2.08". Never rounded to binary64. */
export function decimal(v: JsonValue | undefined, path: string): Rational {
  if (v instanceof JsonNumber) return parseDecimalLexeme(v.raw, path);
  return parseDecimalLexeme(string(v, path), path);
}

/** A rational given as a decimal ("2.08") or a fraction ("52/25"). */
export function exactNumber(v: JsonValue | undefined, path: string): Rational {
  if (typeof v === "string" && v.includes("/")) return parseFractionString(v, path);
  return decimal(v, path);
}

/** The exact binary64 value of a JSON number lexeme. */
export function binary64(v: JsonValue | undefined, path: string): Rational {
  if (!(v instanceof JsonNumber)) fail("wrong-type", "expected a JSON number", path);
  return lexemeToBinary64Rational(v.raw, path);
}

/** Sparse [[index, integer], ...] pairs with strictly increasing, in-range indices. */
export function sparseIntegers(v: JsonValue | undefined, path: string, limit: number): Array<readonly [number, bigint]> {
  const out: Array<readonly [number, bigint]> = [];
  let previous = -1;
  array(v, path).forEach((entry, k) => {
    const p = `${path}[${k}]`;
    const pair = array(entry, p, 2);
    const i = index(pair[0], `${p}[0]`, limit);
    if (i === previous) fail("duplicate-index", `duplicate sparse index ${i}`, p);
    if (i < previous) fail("unsorted-index", `sparse index ${i} is not increasing`, p);
    previous = i;
    out.push([i, integer(pair[1], `${p}[1]`)]);
  });
  return out;
}
