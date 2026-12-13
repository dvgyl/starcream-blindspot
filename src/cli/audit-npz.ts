import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { MAX_ARCHIVE_BYTES, readNpz } from "../adapters/npz.ts";
import { EVIDENCE_SCHEMA } from "../evidence/schema.ts";
import { canonicalJson, sha256Hex, utf8 } from "../exact/digest.ts";
import { cmp, fromInteger, mul, parseDecimalLexeme, parseFractionString, ZERO } from "../exact/rational.ts";
import { runRequest } from "../worker/protocol.ts";

function cell(value: string) {
  return value.replace(/[\r\n]/g," ").replace(/[\\|`*<>[\]]/g,"\\$&");
}

export interface AuditNpzOptions {
  json?: boolean | undefined;
  failOnExcluded?: boolean | undefined;
  failAbovePercent?: string | undefined;
}

export async function auditNpz(path: string, options: boolean | AuditNpzOptions = false) {
  const opts: AuditNpzOptions = typeof options === "boolean" ? { json: options } : options;
  const threshold = opts.failAbovePercent !== undefined
    ? parseDecimalLexeme(opts.failAbovePercent, "--fail-above")
    : opts.failOnExcluded ? ZERO : undefined;
  if (threshold !== undefined && cmp(threshold, ZERO) < 0) {
    throw new Error("--fail-above expects a nonnegative percentage.");
  }
  if (statSync(path).size > MAX_ARCHIVE_BYTES) throw new Error("Use an NPZ file of 32 MiB or less.");
  const bytes = readFileSync(path);
  const sha256 = sha256Hex(bytes);
  const archive = await readNpz(bytes);
  const hasMatrix = archive.pairs.some(p => p.axis !== "vector");
  const pairs = [];
  let failedGate = false;
  for (const [index,pair] of archive.pairs.entries()) {
    if (hasMatrix && pair.axis === "vector") continue;
    const axes = pair.axis === "choose" ? ["rows","columns"] as const : [pair.axis];
    for (const axis of axes) {
      const payload = archive.payload(index, axis === "vector" ? undefined : axis, []);
      const document = utf8(canonicalJson({schema:EVIDENCE_SCHEMA,kind:"transport",payload}));
      const {result} = runRequest({source:{type:"document",bytes:document},settings:{places:10}});
      if (result.verdict === "check-failed") throw new Error(pair.a+" / "+pair.b+": "+result.headline);
      const ambiguous = pair.axis === "choose";
      const fraction = result.values.unmatched_fraction!;
      if (threshold !== undefined && !ambiguous && result.verdict === "excluded") {
        const pct = mul(parseFractionString(fraction), fromInteger(100n));
        if (cmp(pct, threshold) > 0) failedGate = true;
      }
      pairs.push({
        grid:pair.x || "index", vector:pair.a, matrix:pair.b, axis,
        ambiguous, verdict:result.verdict,
        unmatched_fraction:fraction,
        unmatched_percent_lower:result.display.unmatched_percent_lower!,
      });
    }
  }
  if (!pairs.length) throw new Error("The archive has no compatible table pairs.");
  const file = basename(path);
  let text: string;
  if (opts.json) {
    text = canonicalJson({file,sha256,pairs});
  } else {
    const lines = [
      "## NPZ consistency matrix · "+cell(file),
      "", "File SHA-256 `"+sha256+"`", "",
      "| Grid | 1D weights | 2D / second table | Grid axis | Verdict | Unmatched (lower bound) |",
      "| --- | --- | --- | --- | --- | ---: |",
    ];
    for (const p of pairs) {
      const percent = p.unmatched_fraction === "0" ? "0%"
        : p.unmatched_percent_lower === "0.0000000000" ? "> 0 (< 10^-10%)"
        : p.unmatched_percent_lower+"%";
      const axisLabel = p.axis === "vector" ? "1D vector" : p.axis+(p.ambiguous ? " (possible)" : "");
      lines.push("| "+[cell(p.grid),cell(p.vector),cell(p.matrix),axisLabel,p.verdict,percent].join(" | ")+" |");
    }
    if (pairs.some(p => p.ambiguous)) lines.push("", "For square matrices with no axis labels, each result assumes the indicated axis. Check the archive convention.");
    text = lines.join("\n");
  }
  return { text, failedGate };
}
