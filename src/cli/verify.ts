/**
 * Node CLI. It calls the same runRequest() and verify() as the browser worker.
 *
 *   node src/cli/verify.ts [options] <evidence.json>
 *   node src/cli/verify.ts [options] --recipe <name> --dir <folder with pinned files>
 *
 *   node src/cli/verify.ts --audit-npz <file.npz> [--json | --markdown] [--fail-on-excluded | --fail-above PERCENT]
 *
 * Options:
 *   --assume key=value   kind-specific assumption (repeatable), for example d=1/10 or t=1/2
 *   --places N           decimal places for display strings (default 10)
 *   --tamper a.b.0       add --delta (default -1) to the integer at this payload path
 *   --delta N            tamper delta, a canonical integer
 *   --parity             print only {kind, verdict, values} (the Python parity view)
 *   --export FILE        write the canonical StarcreamEvidence/v1 document to FILE
 *
 * Output: Markdown for NPZ audits by default. Other commands write canonical JSON on stdout. Exit code 0 for a verdict, 1 for "check-failed", 2 for usage errors.
 */
import { auditNpz } from "./audit-npz.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { canonicalJson } from "../exact/digest.ts";
import type { CanonicalValue } from "../exact/digest.ts";
import { SITE_MANIFEST, findByName } from "../evidence/manifest.ts";
import { parityView } from "../evidence/result.ts";
import { isRecipeName, RECIPES } from "../adapters/recipes.ts";
import { runRequest } from "../worker/protocol.ts";
import type { TamperRequest, VerifySource } from "../worker/protocol.ts";

function usage(message: string): never {
  process.stderr.write(`${message}\nusage: node src/cli/verify.ts [--assume k=v] [--places N] [--tamper path] [--delta N] [--parity] [--export FILE] (<file.json> | --recipe NAME --dir DIR)\n       node src/cli/verify.ts --audit-npz FILE [--markdown | --json] [--fail-on-excluded | --fail-above PERCENT]\n`);
  process.exit(2);
}

function parsePath(text: string): (string | number)[] {
  return text.split(".").map((part) => (/^(0|[1-9][0-9]*)$/.test(part) ? Number(part) : part));
}

export function main(argv: readonly string[]): number {
  const assumptions: Record<string, string> = {};
  let places: number | undefined;
  let tamperPath: string | undefined;
  let delta = "-1";
  let parity = false;
  let exportFile: string | undefined;
  let recipe: string | undefined;
  let dir: string | undefined;
  let file: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const next = (): string => argv[++i] ?? usage(`missing value after ${arg}`);
    switch (arg) {
      case "--assume": {
        const kv = next();
        const eq = kv.indexOf("=");
        if (eq <= 0) usage(`--assume needs key=value, got ${kv}`);
        assumptions[kv.slice(0, eq)] = kv.slice(eq + 1);
        break;
      }
      case "--places":
        places = Number(next());
        break;
      case "--tamper":
        tamperPath = next();
        break;
      case "--delta":
        delta = next();
        break;
      case "--parity":
        parity = true;
        break;
      case "--export":
        exportFile = next();
        break;
      case "--recipe":
        recipe = next();
        break;
      case "--dir":
        dir = next();
        break;
      default:
        if (arg.startsWith("--")) usage(`unknown option ${arg}`);
        if (file !== undefined) usage("give one evidence file");
        file = arg;
    }
  }

  let source: VerifySource;
  if (recipe !== undefined) {
    if (!isRecipeName(recipe)) usage(`unknown recipe ${recipe}; known: ${Object.keys(RECIPES).join(", ")}`);
    if (dir === undefined) usage("--recipe needs --dir");
    const files: Record<string, Uint8Array> = {};
    for (const name of RECIPES[recipe].files) {
      const entry = findByName(SITE_MANIFEST, name);
      if (entry === undefined) usage(`file ${name} is not in the manifest`);
      files[name] = new Uint8Array(readFileSync(join(dir, basename(entry.path))));
    }
    source = { type: "recipe", recipe, files };
  } else {
    if (file === undefined) usage("give an evidence file or --recipe");
    source = { type: "document", bytes: new Uint8Array(readFileSync(file)) };
  }

  const settings = places === undefined ? { assumptions } : { assumptions, places };
  const tamper: TamperRequest | undefined = tamperPath === undefined ? undefined : { path: parsePath(tamperPath), delta };
  const { result, document } = runRequest(tamper === undefined ? { source, settings } : { source, settings, tamper });
  if (exportFile !== undefined && document !== undefined) writeFileSync(exportFile, document);
  const output: CanonicalValue = parity ? parityView(result) : (result as unknown as CanonicalValue);
  process.stdout.write(`${canonicalJson(output)}\n`);
  return result.verdict === "check-failed" ? 1 : 0;
}

const args = process.argv.slice(2);
if (args.includes("--audit-npz")) {
  let file: string | undefined;
  let json = false;
  let markdown = false;
  let failOnExcluded = false;
  let failAbovePercent: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--audit-npz") {
      if (file !== undefined) usage("give one NPZ file");
      file = args[++i];
      if (!file || file.startsWith("--")) usage("give one NPZ file after --audit-npz");
    } else if (arg === "--json") json = true;
    else if (arg === "--markdown") markdown = true;
    else if (arg === "--fail-on-excluded") failOnExcluded = true;
    else if (arg === "--fail-above") {
      failAbovePercent = args[++i];
      if (!failAbovePercent || failAbovePercent.startsWith("--")) usage("--fail-above needs a percentage");
    } else usage(`unknown option ${arg}`);
  }
  if (!file || (json && markdown)) usage("give one NPZ file and at most one output format");
  try {
    const out = await auditNpz(file, { json, failOnExcluded, failAbovePercent });
    process.stdout.write(out.text + "\n");
    if (out.failedGate) process.exitCode = 1;
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error))+"\n");
    process.exitCode = 1;
  }
} else process.exitCode = main(args);
