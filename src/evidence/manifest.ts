import { SHA256_HEX, sha256Hex } from "../exact/digest.ts";
import { fail } from "../exact/errors.ts";
import type { Origin } from "./schema.ts";

/** A file whose exact bytes are pinned at compile time. */
export interface PinnedFile {
  /** Stable short name, for example "mass-grid". */
  readonly name: string;
  /** Path relative to the site root, for example "evidence/mass-grid.json". */
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly origin: Exclude<Origin, "unpinned">;
  readonly tier: "tier-1" | "tier-2" | "event";
  readonly licence: string;
  readonly source: string;
}

export type Manifest = readonly PinnedFile[];

/**
 * Validate and freeze a manifest. Names, paths and digests must be unique.
 * Event-derived artifacts from new research tracks are added here with origin "event".
 */
export function createManifest(entries: readonly PinnedFile[]): Manifest {
  const names = new Set<string>();
  const digests = new Set<string>();
  for (const e of entries) {
    if (!SHA256_HEX.test(e.sha256)) fail("bad-manifest", `digest of ${e.name} is not 64 lowercase hex digits`);
    if (!Number.isSafeInteger(e.bytes) || e.bytes <= 0) fail("bad-manifest", `byte length of ${e.name} is not a positive integer`);
    if (names.has(e.name)) fail("bad-manifest", `duplicate manifest name ${e.name}`);
    if (digests.has(e.sha256)) fail("bad-manifest", `duplicate manifest digest for ${e.name}`);
    names.add(e.name);
    digests.add(e.sha256);
  }
  return Object.freeze(entries.map((e) => Object.freeze({ ...e })));
}

const ZENODO = "CC BY 4.0 (Fonseca et al. 2021, Zenodo 4773599)";
const COWLS = "Derived from COWLS (MIT); redistribution scope to confirm";

/**
 * Declared pre-event inputs (STARCREAM_FINAL_SPEC §5.2). The files are not in
 * this repository until organizer permission arrives; when they are placed in
 * public/evidence/, the loader checks these exact lengths and digests.
 */
export const DECLARED_MANIFEST: Manifest = createManifest([
  { name: "mass-grid", path: "evidence/mass-grid.json", bytes: 58335, sha256: "3275a992915c4f3580022ac0202af47fbecdb4b0e48fbc59376044ea503f27b2", origin: "pre-event", tier: "tier-1", licence: ZENODO, source: "https://zenodo.org/records/4773599" },
  { name: "mass-joint", path: "evidence/mass-joint.json", bytes: 61988, sha256: "2c0b1ff7c526065c009cbc9e8520e86a6719d5f5c2e87265b90cff69847cd7e9", origin: "pre-event", tier: "tier-1", licence: ZENODO, source: "https://zenodo.org/records/4773599" },
  { name: "mass-tails", path: "evidence/mass-tails.json", bytes: 12935, sha256: "1cd3333337fb42cbd27bf6f5297295d0ecf3d242ccda5e3c5c6e3d003a998d06", origin: "pre-event", tier: "tier-1", licence: ZENODO, source: "https://zenodo.org/records/4773599" },
  { name: "lensing-research", path: "evidence/lensing-research.json", bytes: 205049, sha256: "e90fbb7d50dc5769e8074258db54202ce30d89949b1c4e63ea242961e7d31f3d", origin: "pre-event", tier: "tier-1", licence: COWLS, source: "https://github.com/Jammy2211/COWLS_COSMOS_Web_Lens_Survey" },
  { name: "lensing-localization", path: "evidence/lensing-localization.json", bytes: 18248, sha256: "add96b8ac925c09f6a6c18942c5eb91502618fb31ee6808411ee6fb8bc01e111", origin: "pre-event", tier: "tier-1", licence: COWLS, source: "https://github.com/Jammy2211/COWLS_COSMOS_Web_Lens_Survey" },
  { name: "transverse-response", path: "evidence/transverse-response.json", bytes: 1618540, sha256: "4c866dc8f7600ef0d3f61af35950df60d4297fa5fd0add9f6bdbd43303ef9e09", origin: "pre-event", tier: "tier-2", licence: "Team", source: "DESI DR2 + Pantheon+SH0ES (derived)" },
  { name: "survey-mean", path: "evidence/mean-40000-0.checked.json", bytes: 5015, sha256: "f1dd74b31455a144ad15f0a18bed937287173bfd0b1925cc3bb4a8ea5b41c9a6", origin: "pre-event", tier: "tier-2", licence: "Team", source: "DESI DR2 + Pantheon+SH0ES (derived)" },
  { name: "survey-range", path: "evidence/range.checked.json", bytes: 940, sha256: "d695a138e76d10c192dd814e79acde4c6eadf8f5a64c6cd7373d3c32835d5b10", origin: "pre-event", tier: "tier-2", licence: "Team", source: "DESI DR2 + Pantheon+SH0ES (derived)" },
]);

export function findByName(manifest: Manifest, name: string): PinnedFile | undefined {
  return manifest.find((e) => e.name === name);
}

export function findByDigest(manifest: Manifest, sha256: string): PinnedFile | undefined {
  return manifest.find((e) => e.sha256 === sha256);
}

/**
 * Group A check: the raw bytes must have the pinned length and SHA-256
 * digest. This runs before UTF-8 decoding. Returns the digest.
 */
export function verifyPinnedBytes(bytes: Uint8Array, entry: PinnedFile): string {
  if (bytes.length !== entry.bytes) {
    fail("pinned-length-mismatch", `${entry.name} has ${bytes.length} bytes; the manifest pins ${entry.bytes}`);
  }
  const digest = sha256Hex(bytes);
  if (digest !== entry.sha256) {
    fail("pinned-digest-mismatch", `${entry.name} has SHA-256 ${digest}; the manifest pins ${entry.sha256}`);
  }
  return digest;
}
