/**
 * Headless smoke entry. It wires the store to the worker and prints verdicts
 * as text. The visual layer replaces the contents of #observatory and reads
 * the same store.
 */
import { createAppStore } from "./app/state.ts";
import type { SlotName } from "./app/state.ts";
import { DECLARED_MANIFEST } from "./evidence/manifest.ts";
import { browserWorkerFactory, VerifyClient } from "./worker/client.ts";

const store = createAppStore({ clientFactory: () => new VerifyClient(browserWorkerFactory) });
const status = document.getElementById("status");

store.subscribe(() => {
  if (status === null) return;
  const lines: string[] = [];
  for (const slot of ["primary", "detail", "fixture"] as SlotName[]) {
    const label = store.verdictLabel(slot);
    if (label === undefined) continue;
    const v = store.getState().verdicts[slot];
    const headline = v?.status === "done" ? ` — ${v.result.headline} · ${v.elapsedMs.toFixed(0)} ms` : "";
    lines.push(`${slot}: ${label}${headline}`);
    const meta = store.metadata(slot);
    if (meta !== undefined) lines.push(`  ${meta}`);
  }
  status.textContent = lines.length > 0 ? lines.join("\n") : "Evidence files are not installed yet (public/evidence/).";
});

async function loadPinnedFiles(): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  await Promise.all(
    DECLARED_MANIFEST.filter((e) => e.tier === "tier-1").map(async (entry) => {
      try {
        const response = await fetch(entry.path);
        if (response.ok) files[entry.name] = new Uint8Array(await response.arrayBuffer());
      } catch {
        // A missing file leaves its slot without a verdict.
      }
    }),
  );
  store.loadFiles(files);
}

void loadPinnedFiles();
