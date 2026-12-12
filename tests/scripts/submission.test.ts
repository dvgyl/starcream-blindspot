import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ROOT } from "../helpers.ts";

const copy = readFileSync(join(ROOT, "docs/SUBMISSION_PACKAGE.md"), "utf8").replaceAll("\r\n", "\n");
const blocks = [...copy.matchAll(/^```text\n([\s\S]*?)\n```$/gm)].map(match => match[1]!);

it("keeps the key phrase within two sentences and reports its ASCII length", () => {
  expect(blocks).toHaveLength(2);
  const phrase = blocks[0]!;
  expect(phrase).toMatch(/^[ -~]+$/);
  expect(phrase.match(/[.!?](?= |$)/g)).toHaveLength(2);
  expect(copy).toContain(phrase.length + " ASCII characters");
});

it("counts blank lines and both bytes of each CRLF in the submission", () => {
  const description = blocks[1]!;
  expect(description).toMatch(/^[\n -~]+$/);
  const lines = description.split("\n");
  const crlf = lines.join("\r\n").length;
  expect(crlf).toBeLessThan(2000);
  expect(copy).toContain(lines.length + " lines and " + crlf.toLocaleString("en-US") + " ASCII characters with CRLF");
  expect(copy).toContain(description.length.toLocaleString("en-US") + " characters with LF");
});
