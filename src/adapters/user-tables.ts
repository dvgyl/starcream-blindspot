/**
 * Check Your Own Tables: local CSV or JSON import, never uploaded.
 *
 * Limits: at most 2 MB and at most 5,000 grid nodes.
 * CSV: optional first line "# unit: <text>", then a header "x,<label A>,<label B>",
 *      then one row per node with three exact decimals. No quotes, no empty cells.
 * JSON: { "unit": "<text>", "x": [...], "a": [...], "b": [...], "labels"?: ["A", "B"] }
 *       Numbers may be JSON numbers or decimal strings; they are read as exact decimals.
 * The grid must be strictly increasing; weights must be >= 0 with positive totals.
 * The transport reader repeats all of these checks.
 */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { decodeUtf8Strict, JsonNumber, parseLosslessJson } from "../exact/lossless-json.ts";
import { parseDecimalLexeme } from "../exact/rational.ts";
import { MAX_TRANSPORT_NODES, readTransport } from "../checks/transport.ts";
import * as N from "../evidence/normalize.ts";

export const MAX_USER_TABLE_BYTES = 2 * 1024 * 1024;

export interface UserTablesOptions {
  readonly thresholds?: readonly string[];
}

export function userTablesPayload(bytes: Uint8Array, format: "csv" | "json", options: UserTablesOptions = {}): CanonicalValue {
  if (bytes.length > MAX_USER_TABLE_BYTES) fail("too-large", `file has ${bytes.length} bytes; the limit is ${MAX_USER_TABLE_BYTES}`);
  const payload = format === "csv" ? fromCsv(decodeUtf8Strict(bytes, MAX_USER_TABLE_BYTES)) : fromJson(bytes);
  const withThresholds = options.thresholds === undefined ? payload : { ...payload, thresholds: options.thresholds };
  // Same strict reader as verify(): reject bad files before they reach the worker.
  readTransport(N.object(parseLosslessJson(JSON.stringify(withThresholds)), "payload"));
  return withThresholds;
}

type TablePayload = {
  x: string[];
  a: string[];
  b: string[];
  unit: string;
  labels: [string, string];
  scope: "weights as given";
};

function exactDecimalText(text: string, path: string): string {
  parseDecimalLexeme(text, path);
  return text;
}

function fromCsv(text: string): TablePayload {
  const lines = text.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  let unit = "";
  let k = 0;
  const unitLine = /^# unit: (.+)$/.exec(lines[0] ?? "");
  if (unitLine !== null) {
    unit = unitLine[1]!.trim();
    k = 1;
  }
  const header = (lines[k] ?? "").split(",");
  if (header.length !== 3 || header.some((h) => h.trim() === "")) fail("bad-header", "the header must be: x,<label A>,<label B>", `line ${k + 1}`);
  const rows = lines.slice(k + 1);
  if (rows.length < 1 || rows.length > MAX_TRANSPORT_NODES) fail("bad-size", `need 1..${MAX_TRANSPORT_NODES} rows, got ${rows.length}`);
  const x: string[] = [];
  const a: string[] = [];
  const b: string[] = [];
  rows.forEach((line, i) => {
    const where = `line ${k + 2 + i}`;
    if (line.includes('"')) fail("bad-csv", "quoted fields are not supported", where);
    const cells = line.split(",");
    if (cells.length !== 3) fail("bad-csv", `expected 3 cells, got ${cells.length}`, where);
    x.push(exactDecimalText(cells[0]!.trim(), `${where} x`));
    a.push(exactDecimalText(cells[1]!.trim(), `${where} ${header[1]!.trim()}`));
    b.push(exactDecimalText(cells[2]!.trim(), `${where} ${header[2]!.trim()}`));
  });
  return { x, a, b, unit, labels: [header[1]!.trim(), header[2]!.trim()], scope: "weights as given" };
}

function fromJson(bytes: Uint8Array): TablePayload {
  const o = N.object(parseLosslessJson(bytes, { maxBytes: MAX_USER_TABLE_BYTES }), "$");
  N.onlyKeys(o, ["unit", "x", "a", "b", "labels"], "$");
  const column = (key: string): string[] =>
    N.array(N.field(o, key, "$"), `$.${key}`).map((v, i) => {
      const raw = v instanceof JsonNumber ? v.raw : N.string(v, `$.${key}[${i}]`);
      return exactDecimalText(raw, `$.${key}[${i}]`);
    });
  const labelsValue = N.optional(o, "labels");
  const labels = labelsValue === undefined ? (["Table A", "Table B"] as [string, string]) : (N.array(labelsValue, "$.labels", 2).map((v, i) => N.string(v, `$.labels[${i}]`)) as [string, string]);
  return { x: column("x"), a: column("a"), b: column("b"), unit: N.string(N.field(o, "unit", "$"), "$.unit"), labels, scope: "weights as given" };
}
