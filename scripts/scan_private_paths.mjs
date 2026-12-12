#!/usr/bin/env node
// Scans tracked files, untracked files that git does not ignore, dist/ and every
// commit message for private paths and sealed dataset names.
// Exit code 1 when a finding exists.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const PATTERNS = [
  { name: "home path", regex: /\/Users\// },
  { name: "file URL", regex: /file:\/\// },
  { name: "temp path", regex: /\/tmp\// },
  { name: "sealed filter", regex: new RegExp("F410" + "M") },
  { name: "sealed tile", regex: new RegExp("S" + "07") },
];

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

export function scanText(label, text) {
  const findings = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const p of PATTERNS) {
      if (!p.regex.test(line)) continue;
      findings.push({ where: `${label}:${i + 1}`, pattern: p.name });
    }
  }
  return findings;
}

export function scanRepository() {
  const files = git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
  const dist = join(root, "dist");
  if (existsSync(dist)) files.push(...walk(dist).map((f) => relative(root, f)));
  const findings = [];
  let scanned = 0;
  for (const file of files) {
    const full = join(root, file);
    if (!existsSync(full)) continue;
    const bytes = readFileSync(full);
    findings.push(...scanText(file, bytes.toString("utf8")));
    scanned += 1;
  }
  const messages = git(["log", "--all", "--format=%H%n%B"]);
  findings.push(...scanText("git log", messages));
  return { scanned, findings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { scanned, findings } = scanRepository();
  for (const f of findings) console.log(`${f.where}  ${f.pattern}`);
  console.log(`${scanned} files and the commit messages scanned, ${findings.length} findings`);
  process.exit(findings.length === 0 ? 0 : 1);
}
