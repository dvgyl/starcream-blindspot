import { describe, expect, it } from "vitest";
import { VerifyClient } from "../../src/worker/client.ts";
import type { VerdictState } from "../../src/worker/client.ts";
import { snapshotDigest } from "../../src/worker/protocol.ts";
import { fakeFactory } from "../fake-worker.ts";
import { fixtureText } from "../helpers.ts";

const doc = (name: string) => ({ type: "document" as const, bytes: new TextEncoder().encode(fixtureText(name)) });

function setup() {
  const factory = fakeFactory();
  const client = new VerifyClient(factory.make);
  const states: VerdictState[] = [];
  client.subscribe((s) => states.push(s));
  return { factory, client, states };
}

describe("VerifyClient: stale-verdict control", () => {
  it("shows checking at once and the verdict when the reply arrives", async () => {
    const { factory, client } = setup();
    client.submit(doc("lens-fit.json"));
    expect(client.state.status).toBe("checking");
    await factory.made[0]!.reply();
    expect(client.state.status).toBe("done");
    expect(client.state.status === "done" && client.state.result.verdict).toBe("fits");
  });

  it("drops a reply for an older request", async () => {
    const { factory, client } = setup();
    client.submit(doc("lens-fit.json"));
    client.submit(doc("lens-fit-cap-exceeded.json"));
    await factory.made[0]!.reply(0); // the first, now stale, request
    expect(client.state.status).toBe("checking");
    await factory.made[0]!.reply(0);
    expect(client.state.status === "done" && client.state.result.verdict).toBe("check-failed");
  });

  it("drops a reply whose digest does not match the current snapshot", async () => {
    const { factory, client } = setup();
    client.submit(doc("lens-fit.json"));
    await factory.made[0]!.reply(0, (r) => ({ ...r, digest: "0".repeat(64) }));
    expect(client.state.status).toBe("checking");
  });

  it("clear() removes the verdict and ignores the late reply", async () => {
    const { factory, client } = setup();
    client.submit(doc("lens-fit.json"));
    client.clear();
    expect(client.state.status).toBe("idle");
    await factory.made[0]!.reply();
    expect(client.state.status).toBe("idle");
  });

  it("a crash shows check failed and the next submit starts a fresh worker", async () => {
    const { factory, client } = setup();
    client.submit(doc("lens-fit.json"));
    factory.made[0]!.crash();
    expect(client.state.status).toBe("failed");
    expect(factory.made[0]!.terminated).toBe(true);
    client.submit(doc("lens-fit.json"));
    expect(factory.made).toHaveLength(2);
    await factory.made[1]!.reply();
    expect(client.state.status).toBe("done");
  });

  it("sequence numbers increase on every submit and clear", () => {
    const { client, states } = setup();
    client.submit(doc("lens-fit.json"));
    client.clear();
    client.submit(doc("lens-fit.json"));
    const sequences = states.map((s) => s.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
    expect(new Set(sequences.slice(1)).size).toBe(3);
  });
});

describe("snapshotDigest", () => {
  const source = doc("lens-mixture.json");
  it("changes with every input that decides a verdict", () => {
    const base = snapshotDigest({ source, settings: {} });
    expect(snapshotDigest({ source, settings: { assumptions: { t: "1/3" } } })).not.toBe(base);
    expect(snapshotDigest({ source, settings: { places: 5 } })).not.toBe(base);
    expect(snapshotDigest({ source, settings: {}, tamper: { path: ["cap"], delta: "-1" } })).not.toBe(base);
    expect(snapshotDigest({ source: doc("lens-fit.json"), settings: {} })).not.toBe(base);
    expect(snapshotDigest({ source, settings: {} })).toBe(base);
  });
});
