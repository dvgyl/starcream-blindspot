import { describe, expect, it } from "vitest";
import { ExactError } from "../../src/exact/errors.ts";
import { isJsonObject, JsonNumber, parseLosslessJson } from "../../src/exact/lossless-json.ts";
import * as N from "../../src/evidence/normalize.ts";

const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ExactError) return e.code;
    throw e;
  }
  return "no-error";
};

describe("lossless JSON parser", () => {
  it("keeps raw numeric lexemes; big integers never pass through binary64", () => {
    const v = parseLosslessJson('{"a": 12345678901234567890123, "b": 1.5e3, "c": -0}');
    if (!isJsonObject(v)) throw new Error("expected object");
    expect(v.a).toEqual(new JsonNumber("integer", "12345678901234567890123"));
    expect(v.b).toEqual(new JsonNumber("decimal", "1.5e3"));
    expect((v.c as JsonNumber).raw).toBe("-0");
    expect(N.integer(v.a, "a")).toBe(12345678901234567890123n);
  });

  it("rejects duplicate keys at any depth", () => {
    expect(code(() => parseLosslessJson('{"a":1,"a":2}'))).toBe("duplicate-key");
    expect(code(() => parseLosslessJson('{"x":[{"y":{"k":1,"k":1}}]}'))).toBe("duplicate-key");
    expect(code(() => parseLosslessJson('{"a":1,"\\u0061":2}'))).toBe("duplicate-key");
  });

  it.each([
    ['{"a":1} x', "trailing-token"],
    ["[1,]", "bad-token"],
    ["[01]", "bad-number"],
    ["[1.]", "bad-number"],
    ["[.5]", "bad-token"],
    ["[+1]", "bad-token"],
    ["[NaN]", "bad-token"],
    ['["\\x"]', "bad-escape"],
    ['["\\u12"]', "bad-escape"],
    ['["\\ud800"]', "lone-surrogate"],
    ['["\\udc00"]', "lone-surrogate"],
    ['["a\tb"]', "control-character"],
    ['"abc', "unterminated-string"],
    ["{'a':1}", "bad-token"],
    ["﻿{}", "byte-order-mark"],
  ])("rejects %j", (text, expected) => {
    expect(code(() => parseLosslessJson(text))).toBe(expected);
  });

  it("rejects invalid UTF-8 bytes and a UTF-8 byte-order mark", () => {
    expect(code(() => parseLosslessJson(new Uint8Array([0x22, 0xc3, 0x28, 0x22])))).toBe("invalid-utf8");
    expect(code(() => parseLosslessJson(new Uint8Array([0x22, 0xed, 0xa0, 0x80, 0x22])))).toBe("invalid-utf8");
    expect(code(() => parseLosslessJson(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d])))).toBe("byte-order-mark");
  });

  it("rejects deep nesting and oversized input", () => {
    expect(code(() => parseLosslessJson("[".repeat(200) + "]".repeat(200)))).toBe("too-deep");
    expect(code(() => parseLosslessJson("[1]", { maxBytes: 2 }))).toBe("too-large");
  });

  it("decodes escapes and surrogate pairs", () => {
    expect(parseLosslessJson('"\\ud83d\\ude00 \\n \\u00e9 \\/"')).toBe("😀 \n é /");
  });

  it("is safe against prototype keys", () => {
    const v = parseLosslessJson('{"__proto__": {"polluted": true}, "constructor": 1}');
    if (!isJsonObject(v)) throw new Error("expected object");
    expect(Object.keys(v)).toEqual(["__proto__", "constructor"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.isFrozen(v)).toBe(true);
  });
});

describe("strict field readers", () => {
  const parse = (text: string) => parseLosslessJson(text);
  it.each(['"-0"', '"007"', '" 1"', '"1_0"', '"1.0"', '"1e3"', "-0"])("rejects non-canonical integer %s", (text) => {
    expect(code(() => N.integer(parse(text), "x"))).toBe("non-canonical-integer");
  });
  it("rejects floats in integer fields", () => {
    expect(code(() => N.integer(parse("1.0"), "x"))).toBe("float-in-integer-field");
    expect(code(() => N.integer(parse("1e3"), "x"))).toBe("float-in-integer-field");
    expect(code(() => N.index(parse("2.0"), "x", 10))).toBe("float-in-integer-field");
  });
  it("rejects reversed intervals, out-of-range and duplicate sparse indices", () => {
    expect(code(() => N.integerInterval(parse("[5, 4]"), "x"))).toBe("reversed-interval");
    expect(code(() => N.sparseIntegers(parse("[[1, 5], [1, 6]]"), "x", 10))).toBe("duplicate-index");
    expect(code(() => N.sparseIntegers(parse("[[3, 5], [1, 6]]"), "x", 10))).toBe("unsorted-index");
    expect(code(() => N.sparseIntegers(parse("[[10, 5]]"), "x", 10))).toBe("index-out-of-range");
  });
  it("rejects zero and negative denominators in fractions", () => {
    expect(code(() => N.fraction(parse('"3/0"'), "x"))).toBe("zero-denominator");
    expect(code(() => N.fraction(parse('"3/-4"'), "x"))).toBe("negative-denominator");
  });
});
