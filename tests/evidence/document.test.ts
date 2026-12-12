import { describe, expect, it } from "vitest";
import { verify } from "../../src/checks/index.ts";
import { sha256Hex, utf8 } from "../../src/exact/digest.ts";
import { ExactError } from "../../src/exact/errors.ts";
import { compareClaims, exportEvidenceDocument, loadEvidenceDocument } from "../../src/evidence/document.ts";
import { createManifest } from "../../src/evidence/manifest.ts";
import { parityView } from "../../src/evidence/result.ts";
import { documentBytes, fixtureText } from "../helpers.ts";

const transport = { x: ["0", "1", "2", "3"], a: ["2", "1", "0", "0"], b: ["0", "0", "1", "2"], scope: "posterior weights" };

describe("evidence documents: the file never sets trusted fields", () => {
  it("ignores a forged origin, scope, verdict and provenance", () => {
    const bytes = documentBytes("transport", transport, {
      origin: "event",
      scope: "posterior weights",
      verdict: "fits",
      provenance: { origin: "computed at the event" },
    });
    const loaded = loadEvidenceDocument(bytes);
    expect(loaded.evidence.origin).toBe("unpinned");
    expect([...loaded.ignored].sort()).toEqual(["origin", "provenance", "scope", "verdict"]);
    const r = verify(loaded.evidence);
    expect(r.verdict).toBe("excluded");
    expect(r.provenance.origin).toBe("unpinned file");
    // An unpinned file cannot claim posterior weights.
    expect(r.provenance.scope).toBe("weights as given");
  });

  it("takes the origin from the manifest digest", () => {
    const bytes = documentBytes("transport", transport);
    const manifest = createManifest([
      { name: "event-transport", path: "evidence/event-transport.json", bytes: bytes.length, sha256: sha256Hex(bytes), origin: "event", tier: "event", licence: "test", source: "test" },
    ]);
    const r = verify(loadEvidenceDocument(bytes, manifest).evidence);
    expect(r.provenance.origin).toBe("computed at the event");
    expect(r.provenance.scope).toBe("posterior weights");
  });

  it("round-trips through export and re-import with identical results", () => {
    const first = verify(loadEvidenceDocument(fixtureText("lens-fit.json")).evidence);
    const exported = exportEvidenceDocument(loadEvidenceDocument(fixtureText("lens-fit.json")).evidence, first);
    const again = loadEvidenceDocument(exported);
    const second = verify(again.evidence);
    expect(parityView(second)).toEqual(parityView(first));
    expect(second.payloadDigest).toBe(first.payloadDigest);
    expect(compareClaims(again.claimed, second)).toEqual({ claimedVerdict: "fits", verdictMatches: true, differingValues: [] });
  });

  it("reports a forged claim but keeps the recomputed verdict", () => {
    const evidence = loadEvidenceDocument(fixtureText("lens-fit-cap-exceeded.json")).evidence;
    const honest = verify(evidence);
    const exported = JSON.parse(exportEvidenceDocument(evidence, honest)) as { claimed: { verdict: string; values: Record<string, string> } };
    exported.claimed.verdict = "fits";
    exported.claimed.values.max_stat = "0";
    const loaded = loadEvidenceDocument(JSON.stringify(exported));
    const r = verify(loaded.evidence);
    expect(r.verdict).toBe("check-failed");
    const cmp = compareClaims(loaded.claimed, r);
    expect(cmp.verdictMatches).toBe(false);
    expect(cmp.differingValues).toContain("max_stat");
  });

  it.each([
    ["an unknown top-level key", documentBytes("transport", transport, { note: "x" }), "unknown-field"],
    ["a wrong schema", utf8(JSON.stringify({ schema: "StarcreamEvidence/v2", kind: "transport", payload: transport })), "bad-schema"],
    ["an unknown kind", documentBytes("magic", transport), "unknown-kind"],
    ["a byte-order mark", new Uint8Array([0xef, 0xbb, 0xbf, ...documentBytes("transport", transport)]), "byte-order-mark"],
  ])("rejects %s", (_name, bytes, code) => {
    try {
      loadEvidenceDocument(bytes);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ExactError);
      expect((error as ExactError).code).toBe(code);
    }
  });

  it("freezes the loaded evidence", () => {
    const e = loadEvidenceDocument(documentBytes("transport", transport)).evidence;
    expect(Object.isFrozen(e)).toBe(true);
    expect(Object.isFrozen(e.payload)).toBe(true);
  });
});
