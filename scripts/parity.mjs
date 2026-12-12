#!/usr/bin/env node
// Runs every parity fixture through the TypeScript CLI and the Python verifier.
// The two canonical outputs must be byte-identical. Exit code 1 on any difference.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = join(root, "tests", "fixtures", "parity");
const cases = JSON.parse(readFileSync(join(folder, "cases.json"), "utf8"));
const python = process.env.PYTHON ?? "python3";

function assumeArgs(assume) {
  return Object.entries(assume ?? {}).flatMap(([k, v]) => ["--assume", `${k}=${v}`]);
}

function run(command, args) {
  try {
    return execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (error) {
    // The CLI exits 1 for check-failed. Its stdout is still the result.
    if (typeof error.stdout === "string" && error.stdout.trim() !== "") return error.stdout.trim();
    throw error;
  }
}

export function runParity() {
  const rows = [];
  for (const c of cases) {
    const file = join(folder, c.file);
    const extra = assumeArgs(c.assume);
    const ts = run(process.execPath, ["--disable-warning=ExperimentalWarning", "src/cli/verify.ts", "--parity", ...extra, file]);
    const py = run(python, [join(root, "python", "verify_parity.py"), file, ...extra]);
    rows.push({ case: c, ts, py, same: ts === py });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = runParity();
  let bad = 0;
  for (const row of rows) {
    const label = row.case.file + Object.entries(row.case.assume ?? {}).map(([k, v]) => ` ${k}=${v}`).join("");
    const verdict = JSON.parse(row.ts).verdict;
    console.log(`${row.same ? "same" : "DIFF"}  ${label.padEnd(58)} ${verdict}`);
    if (!row.same) {
      bad += 1;
      console.log(`  ts: ${row.ts}\n  py: ${row.py}`);
    }
  }
  console.log(`${rows.length - bad}/${rows.length} cases identical`);
  process.exit(bad === 0 ? 0 : 1);
}
