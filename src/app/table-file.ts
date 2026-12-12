import { userTablesPayload } from "../adapters/user-tables.ts";
import { EVIDENCE_SCHEMA } from "../evidence/schema.ts";
import { canonicalJson, utf8 } from "../exact/digest.ts";
import { ExactError } from "../exact/errors.ts";
import { userTablesView } from "./views.ts";
import type { TablesView } from "./views.ts";

export type PreparedTable =
  | { readonly status: "loaded"; readonly name: string; readonly document: Uint8Array; readonly view: TablesView }
  | { readonly status: "error"; readonly name: string; readonly message: string };

export function prepareTable(name: string, bytes: Uint8Array, format: "csv" | "json", thresholds?: readonly string[]): PreparedTable {
  try {
    const payload = userTablesPayload(bytes, format, thresholds === undefined ? {} : { thresholds });
    const document = utf8(canonicalJson({ schema: EVIDENCE_SCHEMA, kind: "transport", payload }));
    return { status: "loaded", name, document, view: userTablesView(document, name) };
  } catch (error) {
    const message = error instanceof ExactError ? error.message : String(error);
    return { status: "error", name, message };
  }
}
