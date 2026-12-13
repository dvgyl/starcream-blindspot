import type { MatrixAxis, NpzPair } from "../adapters/npz.ts";
import { MAX_USER_TABLE_BYTES, numericColumns, parseCsv, userTablesPayload } from "../adapters/user-tables.ts";
import type { UserTablesOptions } from "../adapters/user-tables.ts";
import { readTransport } from "../checks/transport.ts";
import { object } from "../evidence/normalize.ts";
import { EVIDENCE_SCHEMA } from "../evidence/schema.ts";
import { canonicalJson, utf8 } from "../exact/digest.ts";
import type { CanonicalValue } from "../exact/digest.ts";
import { decodeUtf8Strict, parseLosslessJson } from "../exact/lossless-json.ts";
import { userTablesView } from "./views.ts";
import type { TablesView } from "./views.ts";

export interface FileOptions {
  file: File;
  matrix?: File;
  matrixMode?: boolean;
  pair?: number;
  axis?: MatrixAxis;
  columns?: number[];
  thresholds?: string[];
}

export interface TableInfo {
  npz?: { file: File; pairs: NpzPair[]; index: number; axis?: MatrixAxis };
  columns?: ReturnType<typeof numericColumns>;
  digests?: string[];
  matrixFirst?: boolean;
  needsMatrix?: boolean;
}

export type PreparedTable = TableInfo & (
  | { readonly status: "loaded"; readonly name: string; readonly document: Uint8Array; readonly view: TablesView }
  | { readonly status: "choose"; readonly name: string }
  | { readonly status: "error"; readonly name: string; readonly message: string }
);

export function preparePayload(name: string, payload: CanonicalValue) {
  const document = utf8(canonicalJson({ schema: EVIDENCE_SCHEMA, kind: "transport", payload }));
  readTransport(object(object(parseLosslessJson(document),"$").payload,"payload"));
  return { status: "loaded" as const, name, document, view: userTablesView(document, name) };
}

export function prepareTable(name: string, bytes: Uint8Array, format: "csv" | "json", thresholds?: readonly string[]): PreparedTable {
  try {
    return preparePayload(name,userTablesPayload(bytes,format,thresholds === undefined ? {} : { thresholds }));
  } catch (error) {
    return { status: "error", name, message: error instanceof Error ? error.message : String(error) };
  }
}

export function prepareCsv(name: string, bytes: Uint8Array, options: UserTablesOptions, info: TableInfo, matrixMode = false) {
  const data = parseCsv(decodeUtf8Strict(bytes,MAX_USER_TABLE_BYTES));
  const numericHeader = data.header.slice(1).every(h => h && Number.isFinite(Number(h)));
  const yCorner = !data.header[0] || /^(y|row|rows|y[_ -]?axis|y[_ -]?grid)$/i.test(data.header[0].trim());
  if (options.matrix === undefined && (matrixMode && data.header.length > 2 || numericHeader && yCorner)) {
    info.matrixFirst = true;
    throw new Error("Add the matching 1D table with X and weight columns.");
  }
  if (data.header.length === 2 && options.matrix === undefined) {
    info.needsMatrix = true;
    throw new Error("Add a joint matrix to compare its column sums with this 1D table.");
  }
  if (data.header.length > 3 && options.matrix === undefined) {
    info.columns = numericColumns(data);
    if (info.columns.length < 3) throw new Error("Select a file with at least three numeric columns.");
    options = { ...options, columns: options.columns ?? info.columns.slice(0,3).map(c => c.index) };
  }
  return preparePayload(name,userTablesPayload(bytes,"csv",options));
}
