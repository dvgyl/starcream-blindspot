import { fail } from "../exact/errors.ts";
import { CANONICAL_INTEGER } from "../exact/integer.ts";
import { isJsonArray, isJsonObject, JsonNumber } from "../exact/lossless-json.ts";
import type { JsonObject, JsonValue } from "../exact/lossless-json.ts";

export type TamperPath = readonly (string | number)[];

/** A deterministic edit: add `delta` to the integer at `path`. */
export interface TamperSpec {
  readonly path: TamperPath;
  readonly delta: bigint;
}

/**
 * Return a copy of the tree with one integer changed by `delta`. The value
 * keeps its form: a JSON integer stays a JSON integer, a string stays a string.
 */
export function applyTamper(root: JsonValue, spec: TamperSpec): JsonValue {
  return edit(root, spec.path, 0, spec.delta);
}

function edit(node: JsonValue, path: TamperPath, depth: number, delta: bigint): JsonValue {
  if (depth === path.length) return bump(node, delta, path);
  const key = path[depth]!;
  if (isJsonArray(node)) {
    if (typeof key !== "number" || key < 0 || key >= node.length) fail("bad-tamper-path", `no array index ${String(key)}`);
    const copy = node.slice();
    copy[key] = edit(node[key] as JsonValue, path, depth + 1, delta);
    return Object.freeze(copy);
  }
  if (isJsonObject(node)) {
    const name = String(key);
    if (!Object.prototype.hasOwnProperty.call(node, name)) fail("bad-tamper-path", `no object key ${name}`);
    const copy: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
    for (const k of Object.keys(node)) {
      Object.defineProperty(copy, k, { value: k === name ? edit(node[k] as JsonValue, path, depth + 1, delta) : node[k], enumerable: true });
    }
    return Object.freeze(copy) as JsonObject;
  }
  return fail("bad-tamper-path", "path goes through a non-container value");
}

function bump(node: JsonValue, delta: bigint, path: TamperPath): JsonValue {
  const raw = node instanceof JsonNumber && node.kind === "integer" ? node.raw : typeof node === "string" ? node : null;
  if (raw === null || !CANONICAL_INTEGER.test(raw)) fail("bad-tamper-path", `value at ${path.join(".")} is not an integer`);
  const next = (BigInt(raw) + delta).toString();
  return node instanceof JsonNumber ? new JsonNumber("integer", next) : next;
}

/** Read the integer at a path, for display ("593863457888 → 593863457887"). */
export function readIntegerAt(root: JsonValue, path: TamperPath): bigint {
  let node: JsonValue | undefined = root;
  for (const key of path) {
    if (isJsonArray(node) && typeof key === "number") node = node[key];
    else if (isJsonObject(node)) node = node[String(key)];
    else node = undefined;
  }
  const raw = node instanceof JsonNumber ? node.raw : typeof node === "string" ? node : "";
  if (!CANONICAL_INTEGER.test(raw)) fail("bad-tamper-path", `value at ${path.join(".")} is not an integer`);
  return BigInt(raw);
}
