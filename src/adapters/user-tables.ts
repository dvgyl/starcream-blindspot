/** Local tables retain the decimal values from the source text. */
import type { CanonicalValue } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import { decodeUtf8Strict, JsonNumber, parseLosslessJson } from "../exact/lossless-json.ts";
import { eq, parseDecimalLexeme, sum, toFractionString } from "../exact/rational.ts";
import { MAX_TRANSPORT_NODES, readTransport } from "../checks/transport.ts";
import * as N from "../evidence/normalize.ts";

export const MAX_USER_TABLE_BYTES = 2 * 1024 * 1024;

export interface UserTablesOptions {
  readonly columns?: readonly number[];
  readonly matrix?: string;
  readonly thresholds?: readonly string[];
}

export function userTablesPayload(bytes: Uint8Array, format: "csv" | "json", options: UserTablesOptions = {}): CanonicalValue {
  if (bytes.length > MAX_USER_TABLE_BYTES) fail("too-large", `file has ${bytes.length} bytes; the limit is ${MAX_USER_TABLE_BYTES}`);
  const payload = format === "csv" ? fromCsv(parseCsv(decodeUtf8Strict(bytes, MAX_USER_TABLE_BYTES)), options) : fromJson(bytes);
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

/** Delimiters and line breaks inside a quoted field are data. */
export function parseCsv(text: string) {
  const rows: string[][] = [];
  let unit = "", separator = "", i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const newline = () => {
    if (text[i] === "\r") i++;
    if (text[i] === "\n") i++;
  };
  while (i < text.length) {
    if (text[i] === "#") {
      const start = i;
      while (i < text.length && !/[\r\n]/.test(text[i]!)) i++;
      unit = /^#\s*unit:\s*(.+)$/i.exec(text.slice(start,i))?.[1]?.trim() ?? unit;
      newline();
      continue;
    }
    if (/[\r\n]/.test(text[i]!)) { newline(); continue; }
    const row: string[] = [];
    const boundary = () => i === text.length || /[\r\n]/.test(text[i]!) ||
      (separator ? text[i] === separator : /[,;\t]/.test(text[i]!));
    while (true) {
      let value = "";
      if (text[i] === '"') {
        i++;
        while (true) {
          const end = text.indexOf('"',i);
          if (end < 0) fail("bad-csv","A quoted field has no closing quote.");
          value += text.slice(i,end);
          i = end + 1;
          if (text[i] !== '"') break;
          value += '"';
          i++;
        }
        if (!boundary()) fail("bad-csv","Unexpected text after a closing quote.");
      } else {
        const start = i;
        while (!boundary()) {
          if (text[i] === '"') fail("bad-csv","Unexpected quote in an unquoted field.");
          i++;
        }
        value = text.slice(start,i);
      }
      row.push(value.trim());
      if (row.length > MAX_TRANSPORT_NODES + 1) fail("bad-size","Too many columns.");
      if (i === text.length || /[\r\n]/.test(text[i]!)) { newline(); break; }
      separator ||= text[i]!;
      i++;
    }
    if (rows.length && row.length !== rows[0]!.length) fail("bad-csv","The row length differs from the header.", "row " + (rows.length+1));
    rows.push(row);
    if (rows.length > MAX_TRANSPORT_NODES+1) fail("bad-size","Use at most 5,000 rows.");
  }
  if (rows.length < 2) fail("bad-size","Include a header and at least one row.");
  return { header: rows[0]!, rows: rows.slice(1), unit };
}

export function numericColumns({ header, rows }: ReturnType<typeof parseCsv>) {
  return header.flatMap((name,index) => {
    try {
      for (const row of rows) parseDecimalLexeme(row[index]!);
      return [{name,index}];
    } catch { return []; }
  });
}

function fromCsv({ header, rows, unit }: ReturnType<typeof parseCsv>, options: UserTablesOptions): TablePayload {
  const indices = options.columns ?? (options.matrix === undefined ? [0,1,2] : [0,1]);
  if (indices.length !== (options.matrix === undefined ? 3 : 2) || new Set(indices).size !== indices.length ||
    indices.some(i => !Number.isInteger(i) || !header[i])) fail("bad-header","Select distinct columns for the grid and weights.");
  const column = (i: number) => rows.map((row,j) => exactDecimalText(row[i]!, "row " + (j+2) + " " + header[i]));
  const x = column(indices[0]!), a = column(indices[1]!);
  const first = header[indices[1]!]!;
  if (options.matrix === undefined) {
    return { x,a,b:column(indices[2]!),unit,labels:[first,header[indices[2]!]!],scope:"weights as given" };
  }
  const matrix = parseCsv(options.matrix);
  if (matrix.header.length !== x.length+1 || x.some((v,i) => !eq(parseDecimalLexeme(v),parseDecimalLexeme(matrix.header[i+1]!)))) {
    fail("bad-grid","Matrix X headers must match the 1D grid in order.");
  }
  const seen = new Set<string>();
  for (const row of matrix.rows) {
    const y = toFractionString(parseDecimalLexeme(row[0]!));
    if (seen.has(y)) fail("bad-grid","Duplicate matrix Y value.");
    seen.add(y);
  }
  const b = x.map((_,i) => toFractionString(sum(matrix.rows.map(row => {
    const w = parseDecimalLexeme(row[i+1]!);
    if (w.n < 0n) fail("negative-weight","Matrix weights must be nonnegative.");
    return w;
  }))));
  return { x,a,b,unit,labels:[first,"2D column sums"],scope:"weights as given" };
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
