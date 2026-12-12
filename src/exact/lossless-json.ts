import { fail } from "./errors.ts";

/**
 * A JSON number kept as its raw lexeme. Proof integers never pass through
 * binary64 before BigInt conversion.
 * kind "integer": no fraction and no exponent (for example "42", "-0").
 * kind "decimal": has a fraction or an exponent (for example "1.5", "1e3").
 */
export class JsonNumber {
  readonly kind: "integer" | "decimal";
  readonly raw: string;

  constructor(kind: "integer" | "decimal", raw: string) {
    this.kind = kind;
    this.raw = raw;
    Object.freeze(this);
  }
}

export type JsonValue = null | boolean | string | JsonNumber | JsonArray | JsonObject;
export type JsonArray = readonly JsonValue[];
/** Null-prototype, frozen object. Key order is the source order. */
export type JsonObject = { readonly [key: string]: JsonValue };

export interface ParseOptions {
  /** Largest accepted input, in bytes (UTF-8). Default 32 MiB. */
  readonly maxBytes?: number;
  /** Deepest accepted nesting. Default 128. */
  readonly maxDepth?: number;
}

const DEFAULT_MAX_BYTES = 32 * 1024 * 1024;
const DEFAULT_MAX_DEPTH = 128;
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/y;

export function isJsonObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof JsonNumber);
}

export function isJsonArray(v: JsonValue | undefined): v is JsonArray {
  return Array.isArray(v);
}

/** Strict UTF-8 decode: invalid sequences and a leading byte-order mark are rejected. */
export function decodeUtf8Strict(bytes: Uint8Array, maxBytes = DEFAULT_MAX_BYTES): string {
  if (bytes.length > maxBytes) fail("too-large", `input has ${bytes.length} bytes; the limit is ${maxBytes}`);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    fail("byte-order-mark", "input starts with a UTF-8 byte-order mark");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return fail("invalid-utf8", "input is not valid UTF-8");
  }
}

/**
 * Parse JSON text strictly. Rejects duplicate keys at any depth, trailing
 * tokens, invalid escapes, lone surrogates, raw control characters in strings
 * and nesting deeper than maxDepth.
 */
export function parseLosslessJson(input: string | Uint8Array, options: ParseOptions = {}): JsonValue {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const text = typeof input === "string" ? input : decodeUtf8Strict(input, maxBytes);
  if (typeof input === "string") {
    if (input.length > maxBytes) fail("too-large", `input is longer than the limit of ${maxBytes}`);
    if (input.charCodeAt(0) === 0xfeff) fail("byte-order-mark", "input starts with a byte-order mark");
    assertWellFormed(input);
  }
  const parser = new Parser(text, options.maxDepth ?? DEFAULT_MAX_DEPTH);
  parser.skipWhitespace();
  const value = parser.value(0, "$");
  parser.skipWhitespace();
  if (parser.pos !== text.length) fail("trailing-token", `unexpected text at offset ${parser.pos}`);
  return value;
}

class Parser {
  readonly text: string;
  readonly maxDepth: number;
  pos = 0;

  constructor(text: string, maxDepth: number) {
    this.text = text;
    this.maxDepth = maxDepth;
  }

  skipWhitespace(): void {
    const t = this.text;
    while (this.pos < t.length) {
      const c = t.charCodeAt(this.pos);
      if (c !== 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) break;
      this.pos++;
    }
  }

  value(depth: number, path: string): JsonValue {
    if (depth > this.maxDepth) fail("too-deep", `nesting is deeper than ${this.maxDepth}`, path);
    const c = this.text[this.pos];
    switch (c) {
      case "{":
        return this.object(depth, path);
      case "[":
        return this.array(depth, path);
      case '"':
        return this.string(path);
      case "t":
        return this.literal("true", true, path);
      case "f":
        return this.literal("false", false, path);
      case "n":
        return this.literal("null", null, path);
      default:
        return this.number(path);
    }
  }

  literal<T>(word: string, result: T, path: string): T {
    if (!this.text.startsWith(word, this.pos)) fail("bad-token", `unexpected text at offset ${this.pos}`, path);
    this.pos += word.length;
    return result;
  }

  number(path: string): JsonNumber {
    NUMBER.lastIndex = this.pos;
    const m = NUMBER.exec(this.text);
    if (m === null) fail("bad-token", `unexpected text at offset ${this.pos}`, path);
    const raw = m[0];
    this.pos += raw.length;
    const next = this.text[this.pos];
    if (next !== undefined && /[0-9A-Za-z.+\-_]/.test(next)) fail("bad-number", `malformed number near offset ${this.pos}`, path);
    if (raw.length > 2048) fail("bad-number", "number lexeme is longer than 2048 characters", path);
    return new JsonNumber(m[1] === undefined && m[2] === undefined ? "integer" : "decimal", raw);
  }

  string(path: string): string {
    const t = this.text;
    this.pos++; // opening quote
    let out = "";
    let start = this.pos;
    for (;;) {
      if (this.pos >= t.length) fail("unterminated-string", "string has no closing quote", path);
      const c = t.charCodeAt(this.pos);
      if (c === 0x22) {
        out += t.slice(start, this.pos);
        this.pos++;
        return out;
      }
      if (c < 0x20) fail("control-character", `raw control character in string at offset ${this.pos}`, path);
      if (c !== 0x5c) {
        this.pos++;
        continue;
      }
      out += t.slice(start, this.pos);
      const e = t[this.pos + 1];
      this.pos += 2;
      switch (e) {
        case '"':
          out += '"';
          break;
        case "\\":
          out += "\\";
          break;
        case "/":
          out += "/";
          break;
        case "b":
          out += "\b";
          break;
        case "f":
          out += "\f";
          break;
        case "n":
          out += "\n";
          break;
        case "r":
          out += "\r";
          break;
        case "t":
          out += "\t";
          break;
        case "u": {
          const unit = this.hex4(path);
          if (unit >= 0xd800 && unit <= 0xdbff) {
            if (t[this.pos] !== "\\" || t[this.pos + 1] !== "u") fail("lone-surrogate", "high surrogate without a low surrogate", path);
            this.pos += 2;
            const low = this.hex4(path);
            if (low < 0xdc00 || low > 0xdfff) fail("lone-surrogate", "high surrogate without a low surrogate", path);
            out += String.fromCharCode(unit, low);
          } else if (unit >= 0xdc00 && unit <= 0xdfff) {
            fail("lone-surrogate", "low surrogate without a high surrogate", path);
          } else {
            out += String.fromCharCode(unit);
          }
          break;
        }
        default:
          fail("bad-escape", `invalid escape sequence at offset ${this.pos - 2}`, path);
      }
      start = this.pos;
    }
  }

  hex4(path: string): number {
    const h = this.text.slice(this.pos, this.pos + 4);
    if (!/^[0-9A-Fa-f]{4}$/.test(h)) fail("bad-escape", `invalid \\u escape at offset ${this.pos - 2}`, path);
    this.pos += 4;
    return parseInt(h, 16);
  }

  array(depth: number, path: string): JsonArray {
    this.pos++;
    const items: JsonValue[] = [];
    this.skipWhitespace();
    if (this.text[this.pos] === "]") {
      this.pos++;
      return Object.freeze(items);
    }
    for (;;) {
      this.skipWhitespace();
      items.push(this.value(depth + 1, `${path}[${items.length}]`));
      this.skipWhitespace();
      const c = this.text[this.pos++];
      if (c === "]") return Object.freeze(items);
      if (c !== ",") fail("bad-token", `expected "," or "]" at offset ${this.pos - 1}`, path);
    }
  }

  object(depth: number, path: string): JsonObject {
    this.pos++;
    const obj: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
    const seen = new Set<string>();
    this.skipWhitespace();
    if (this.text[this.pos] === "}") {
      this.pos++;
      return Object.freeze(obj);
    }
    for (;;) {
      this.skipWhitespace();
      if (this.text[this.pos] !== '"') fail("bad-token", `expected a key string at offset ${this.pos}`, path);
      const key = this.string(path);
      const childPath = `${path}.${key}`;
      if (seen.has(key)) fail("duplicate-key", `duplicate object key ${JSON.stringify(key)}`, path);
      seen.add(key);
      this.skipWhitespace();
      if (this.text[this.pos++] !== ":") fail("bad-token", `expected ":" at offset ${this.pos - 1}`, childPath);
      this.skipWhitespace();
      Object.defineProperty(obj, key, { value: this.value(depth + 1, childPath), enumerable: true });
      this.skipWhitespace();
      const c = this.text[this.pos++];
      if (c === "}") return Object.freeze(obj);
      if (c !== ",") fail("bad-token", `expected "," or "}" at offset ${this.pos - 1}`, path);
    }
  }
}

function assertWellFormed(text: string): void {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = text.charCodeAt(i + 1);
      if (!(d >= 0xdc00 && d <= 0xdfff)) fail("lone-surrogate", `lone surrogate at offset ${i}`);
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      fail("lone-surrogate", `lone surrogate at offset ${i}`);
    }
  }
}
