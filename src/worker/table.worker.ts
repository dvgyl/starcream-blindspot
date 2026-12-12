import { MAX_USER_TABLE_BYTES } from "../adapters/user-tables.ts";
import { prepareTable } from "../app/table-file.ts";
import type { PreparedTable } from "../app/table-file.ts";

const scope = self as unknown as {
  onmessage: (event: MessageEvent<File>) => void;
  postMessage(result: PreparedTable): void;
};

scope.onmessage = async ({ data: file }) => {
  const name = file.name;
  if (file.size > MAX_USER_TABLE_BYTES) {
    scope.postMessage({ status: "error", name, message: "Choose a table of 2 MiB or less." });
    return;
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const json = name.toLowerCase().endsWith(".json") || file.type === "application/json";
    scope.postMessage(prepareTable(name, bytes, json ? "json" : "csv"));
  } catch {
    scope.postMessage({ status: "error", name, message: "Cannot read this file." });
  }
};
