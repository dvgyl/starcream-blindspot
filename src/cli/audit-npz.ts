import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { MAX_ARCHIVE_BYTES, readNpz } from "../adapters/npz.ts";
import { EVIDENCE_SCHEMA } from "../evidence/schema.ts";
import { canonicalJson, sha256Hex, utf8 } from "../exact/digest.ts";
import { runRequest } from "../worker/protocol.ts";

function cell(value: string) {
  return value.replace(/[\r\n]/g," ").replace(/[\\|`*<>[\]]/g,"\\$&");
}

export async function auditNpz(path: string, json: boolean) {
  if (statSync(path).size > MAX_ARCHIVE_BYTES) throw new Error("Use an NPZ file of 32 MiB or less.");
  const bytes = readFileSync(path);
  const sha256 = sha256Hex(bytes);
  const archive = await readNpz(bytes);
  const pairs = [];
  for (const [index,pair] of archive.pairs.entries()) {
    if (pair.axis === "vector") continue;
    const axes = pair.axis === "choose" ? ["rows","columns"] as const : [pair.axis];
    for (const axis of axes) {
      const payload = archive.payload(index,axis,[]);
      const document = utf8(canonicalJson({schema:EVIDENCE_SCHEMA,kind:"transport",payload}));
      const {result} = runRequest({source:{type:"document",bytes:document},settings:{places:10}});
      if (result.verdict === "check-failed") throw new Error(pair.a+" / "+pair.b+": "+result.headline);
      pairs.push({
        grid:pair.x || "index", vector:pair.a, matrix:pair.b, axis,
        ambiguous:pair.axis === "choose", verdict:result.verdict,
        unmatched_fraction:result.values.unmatched_fraction!,
        unmatched_percent_lower:result.display.unmatched_percent_lower!,
      });
    }
  }
  if (!pairs.length) throw new Error("The archive has no compatible 1D and 2D pairs.");
  const file = basename(path);
  if (json) return canonicalJson({file,sha256,pairs});
  const lines = [
    "## NPZ consistency matrix · "+cell(file),
    "", "File SHA-256 `"+sha256+"`", "",
    "| Grid | 1D weights | 2D weights | Grid axis | Verdict | Unmatched (lower bound) |",
    "| --- | --- | --- | --- | --- | ---: |",
  ];
  for (const p of pairs) {
    const percent = p.unmatched_fraction === "0" ? "0" : p.unmatched_percent_lower;
    lines.push("| "+[p.grid,p.vector,p.matrix,p.axis+(p.ambiguous ? " (possible)" : ""),p.verdict,percent+"%"].map(cell).join(" | ")+" |");
  }
  if (pairs.some(p => p.ambiguous)) lines.push("", "For square matrices with no axis labels, each result assumes the indicated axis. Check the archive convention.");
  return lines.join("\n");
}
