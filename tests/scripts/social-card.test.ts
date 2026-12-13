import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ROOT } from "../helpers.ts";

const page = readFileSync(join(ROOT, "index.html"), "utf8");
const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(page)?.[1];

it("points the social card tags at the 1200 by 630 image in the site", () => {
  const site = "https://starcream-blindspot.dvgyl.workers.dev/";
  expect(meta("og:url")).toBe(site);
  expect(meta("og:image")).toBe(site + "og-card.png");
  expect(meta("twitter:image")).toBe(meta("og:image"));
  expect(meta("twitter:card")).toBe("summary_large_image");
  expect(meta("twitter:title")).toBe(meta("og:title"));
  expect(meta("twitter:description")).toBe(meta("og:description"));
  const png = readFileSync(join(ROOT, "public", "og-card.png"));
  expect(png.subarray(12, 16).toString("latin1")).toBe("IHDR");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(meta("og:image:width")), Number(meta("og:image:height"))]);
  expect([meta("og:image:width"), meta("og:image:height")]).toEqual(["1200", "630"]);
});
