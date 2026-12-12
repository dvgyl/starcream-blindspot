#!/usr/bin/env node
// Runs every parity fixture through the TypeScript CLI and the Python verifier.
// It also rebuilds every event recipe from public/evidence/event/ in both languages,
// with and without a 1-unit tamper. The two canonical outputs must be byte-identical.
// Exit code 1 on any difference.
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

const eventDir = join(root, "public", "evidence", "event");

// [recipe, tamper path, delta]. A tamper row tests the failure path of the same check.
export const EVENT_CASES = [
  ["event-pulsar-official"],
  ["event-pulsar-keep-dropped-bin"],
  ["event-pulsar-mass-transfer"],
  ["event-pulsar-common-cut"],
  ["event-pulsar-common-cut", "claimed_minimum_1e12", "1"],
  ["event-pulsar-cut-arithmetic"],
  ["event-pulsar-cut-arithmetic", "cut_supply.0", "-1"],
  ["event-cosmo-bao"],
  ["event-cosmo-pantheon"],
  ["event-cosmo-dovekie"],
  ["event-cosmo-union"],
  ["event-cosmo-pantheon", "cpl_upper_1e6", "1"],
  ["event-cosmo-bao", "cases.0.lower_1e6", "3000"],
  ["event-cosmo-union", "cases.1.lambda_1e12", "-1"],
  ["event-qcd-brackets"],
  ["event-qcd-brackets", "covers.0.rows", "1"],
  ["event-qcd-brackets", "covers.0.min_excess", "-370312"],
  ["event-galton-heights"],
];

function tamperArgs(path, delta) {
  return path === undefined ? [] : ["--tamper", path, "--delta", delta];
}

export function runEventParity() {
  return EVENT_CASES.map(([recipe, path, delta]) => {
    const extra = tamperArgs(path, delta);
    const ts = run(process.execPath, ["--disable-warning=ExperimentalWarning", "src/cli/verify.ts", "--parity", "--recipe", recipe, "--dir", eventDir, ...extra]);
    const py = run(python, [join(root, "python", "verify_parity.py"), "--event", eventDir, recipe, ...extra]);
    return { label: recipe + (path === undefined ? "" : ` ${path}${delta.startsWith("-") ? "" : "+"}${delta}`), ts, py, same: ts === py };
  });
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
  const rows = [
    ...runParity().map((row) => ({ ...row, label: row.case.file + Object.entries(row.case.assume ?? {}).map(([k, v]) => ` ${k}=${v}`).join("") })),
    ...runEventParity(),
  ];
  let bad = 0;
  for (const row of rows) {
    const label = row.label;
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
