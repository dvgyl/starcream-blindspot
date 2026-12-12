import { createHash, webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalJson, digestCanonical, sha256Hex, sha256HexWebCrypto, utf8 } from "../../src/exact/digest.ts";
import { ExactError } from "../../src/exact/errors.ts";
import { binary64ToRational, lexemeToBinary64Rational } from "../../src/exact/ieee754.ts";
import { absBigInt, ceilDiv, floorDiv, gcd, isCanonicalInteger, parseCanonicalInteger } from "../../src/exact/integer.ts";
import * as I from "../../src/exact/interval.ts";
import * as Q from "../../src/exact/rational.ts";

const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ExactError) return e.code;
    throw e;
  }
  return "no-error";
};

describe("canonical integers", () => {
  it.each(["0", "1", "-1", "593863457888", `9${"0".repeat(1023)}`])("accepts %s", (s) => {
    expect(isCanonicalInteger(s)).toBe(true);
    expect(parseCanonicalInteger(s).toString()).toBe(s);
  });
  it.each(["-0", "+1", "007", "00", " 1", "1 ", "1_000", "1.0", "1e3", "", "-", "0x10", "１", `1${"0".repeat(1024)}`])("rejects %j", (s) => {
    expect(isCanonicalInteger(s)).toBe(false);
    expect(code(() => parseCanonicalInteger(s))).toBe("non-canonical-integer");
  });
});

describe("directed integer division", () => {
  it("rounds toward -infinity and +infinity, also for negative numerators", () => {
    expect(floorDiv(7n, 2n)).toBe(3n);
    expect(floorDiv(-7n, 2n)).toBe(-4n);
    expect(ceilDiv(7n, 2n)).toBe(4n);
    expect(ceilDiv(-7n, 2n)).toBe(-3n);
    expect(floorDiv(-6n, 3n)).toBe(-2n);
    expect(ceilDiv(-6n, 3n)).toBe(-2n);
    expect(floorDiv(0n, 5n)).toBe(0n);
  });
  it("rejects a zero or negative divisor", () => {
    expect(code(() => floorDiv(1n, 0n))).toBe("bad-denominator");
    expect(code(() => ceilDiv(1n, -2n))).toBe("bad-denominator");
  });
  it("computes abs and gcd", () => {
    expect(absBigInt(-5n)).toBe(5n);
    expect(gcd(-12n, 18n)).toBe(6n);
    expect(gcd(0n, 0n)).toBe(0n);
  });
});

describe("rationals", () => {
  it("normalizes sign and reduces", () => {
    const r = Q.rational(6n, -4n);
    expect([r.n, r.d]).toEqual([-3n, 2n]);
    expect(Object.isFrozen(r)).toBe(true);
  });
  it("rejects a zero denominator", () => {
    expect(code(() => Q.rational(1n, 0n))).toBe("zero-denominator");
    expect(code(() => Q.div(Q.ONE, Q.ZERO))).toBe("division-by-zero");
  });
  it("does exact arithmetic and cross-multiplied comparison", () => {
    const a = Q.rational(1n, 3n);
    const b = Q.rational(1n, 6n);
    expect(Q.toFractionString(Q.add(a, b))).toBe("1/2");
    expect(Q.toFractionString(Q.sub(b, a))).toBe("-1/6");
    expect(Q.toFractionString(Q.mul(a, b))).toBe("1/18");
    expect(Q.toFractionString(Q.div(a, b))).toBe("2");
    expect(Q.cmp(a, b)).toBe(1);
    expect(Q.cmp(Q.rational(2n, 6n), a)).toBe(0);
    expect(Q.toFractionString(Q.abs(Q.neg(a)))).toBe("1/3");
    expect(Q.toFractionString(Q.sum([a, b, Q.rational(1n, 4n), Q.rational(3n, 8n)]))).toBe("9/8");
  });
  it("parses strict fraction strings", () => {
    expect(Q.toFractionString(Q.parseFractionString("33013038340/155860612543"))).toBe("33013038340/155860612543");
    expect(Q.toFractionString(Q.parseFractionString("2/4"))).toBe("1/2");
    expect(code(() => Q.parseFractionString("1/0"))).toBe("zero-denominator");
    expect(code(() => Q.parseFractionString("1/-2"))).toBe("negative-denominator");
    expect(code(() => Q.parseFractionString("01/2"))).toBe("non-canonical-rational");
    expect(code(() => Q.parseFractionString("1.5/2"))).toBe("non-canonical-rational");
  });
  it("parses decimal lexemes exactly, not through binary64", () => {
    expect(Q.toFractionString(Q.parseDecimalLexeme("2.08"))).toBe("52/25");
    expect(Q.toFractionString(Q.parseDecimalLexeme("0.1"))).toBe("1/10");
    expect(Q.toFractionString(Q.parseDecimalLexeme("-1.5e2"))).toBe("-150");
    expect(Q.toFractionString(Q.parseDecimalLexeme("1E-3"))).toBe("1/1000");
    expect(code(() => Q.parseDecimalLexeme("01.5"))).toBe("bad-decimal");
    expect(code(() => Q.parseDecimalLexeme(".5"))).toBe("bad-decimal");
    expect(code(() => Q.parseDecimalLexeme("NaN"))).toBe("bad-decimal");
  });
  it("formats lower bounds down and upper bounds up", () => {
    const r = Q.rational(41623859519n, 1_000_000_000_000n);
    expect(Q.formatLower(Q.mul(r, Q.fromInteger(100n)), 10)).toBe("4.1623859519");
    expect(Q.formatLower(Q.rational(2n, 3n), 3)).toBe("0.666");
    expect(Q.formatUpper(Q.rational(2n, 3n), 3)).toBe("0.667");
    expect(Q.formatLower(Q.rational(-2n, 3n), 3)).toBe("-0.667");
    expect(Q.formatUpper(Q.rational(-2n, 3n), 3)).toBe("-0.666");
    expect(Q.formatLower(Q.rational(22197788092n, 10_000_000_000n), 2)).toBe("2.21");
    expect(Q.formatUpper(Q.rational(326105004961n, 10_000_000_000n), 2)).toBe("32.62");
    expect(Q.formatLower(Q.fromInteger(5n), 0)).toBe("5");
  });
});

describe("intervals", () => {
  const q = (n: bigint, d = 1n) => Q.rational(n, d);
  it("rejects reversed intervals", () => {
    expect(code(() => I.interval(q(2n), q(1n)))).toBe("reversed-interval");
  });
  it("adds, subtracts, multiplies and scales", () => {
    const a = I.interval(q(-1n), q(2n));
    const b = I.interval(q(3n), q(5n));
    const show = (x: I.Interval) => `[${Q.toFractionString(x.lo)}, ${Q.toFractionString(x.hi)}]`;
    expect(show(I.add(a, b))).toBe("[2, 7]");
    expect(show(I.sub(a, b))).toBe("[-6, -1]");
    expect(show(I.mul(a, b))).toBe("[-5, 10]");
    expect(show(I.scale(a, q(-2n)))).toBe("[-4, 2]");
    expect(I.overlaps(I.interval(q(0n), q(1n)), I.interval(q(1n), q(2n)))).toBe(true);
    expect(Q.toFractionString(I.separation(I.interval(q(0n), q(1n)), I.interval(q(3n), q(4n))))).toBe("2");
  });
});

describe("IEEE-754 binary64 decoding", () => {
  it("decodes normals exactly", () => {
    expect(Q.toFractionString(binary64ToRational(0.1))).toBe("3602879701896397/36028797018963968");
    expect(Q.toFractionString(binary64ToRational(1.7))).toBe("7656119366529843/4503599627370496");
    expect(Q.toFractionString(binary64ToRational(-2))).toBe("-2");
    expect(Q.toFractionString(binary64ToRational(2 ** 60))).toBe((2n ** 60n).toString());
  });
  it("decodes subnormals and zero", () => {
    expect(Q.toFractionString(binary64ToRational(5e-324))).toBe(`1/${2n ** 1074n}`);
    expect(Q.toFractionString(binary64ToRational(-0))).toBe("0");
    expect(Q.toFractionString(binary64ToRational(Number.MIN_VALUE * 3))).toBe(`3/${2n ** 1074n}`);
  });
  it("rejects NaN and infinity", () => {
    expect(code(() => binary64ToRational(Number.NaN))).toBe("non-finite");
    expect(code(() => binary64ToRational(Number.POSITIVE_INFINITY))).toBe("non-finite");
    expect(code(() => lexemeToBinary64Rational("1e400"))).toBe("non-finite");
  });
  it("round-trips: the rational converts back to the same double", () => {
    for (const x of [1.7016032064128257, 2.079959919839679, 284143.02358725027, 1e-200, 123456789.123]) {
      const r = binary64ToRational(x);
      expect(Number(r.n) / Number(r.d)).toBe(x);
    }
  });
});

describe("SHA-256 and canonical JSON", () => {
  it("matches node:crypto and Web Crypto on many lengths", async () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_000]) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 0xff);
      const expected = createHash("sha256").update(bytes).digest("hex");
      expect(sha256Hex(bytes)).toBe(expected);
      expect(await sha256HexWebCrypto(bytes)).toBe(expected);
    }
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(typeof webcrypto.subtle.digest).toBe("function");
  });
  it("sorts keys, writes bigints as strings and omits undefined members", () => {
    expect(canonicalJson({ b: 1, a: [true, null, 2n], c: undefined, "é": "x\n" })).toBe('{"a":[true,null,"2"],"b":1,"é":"x\\n"}');
    expect(() => canonicalJson({ x: 1.5 })).toThrow(ExactError);
    expect(digestCanonical({ a: 1 })).toBe(sha256Hex(utf8('{"a":1}')));
  });
});
