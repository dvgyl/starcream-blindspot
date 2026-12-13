import { MAX_ARCHIVE_BYTES, readNpz } from "../adapters/npz.ts";
import { MAX_USER_TABLE_BYTES } from "../adapters/user-tables.ts";
import { prepareCsv, preparePayload, prepareTable } from "../app/table-file.ts";
import type { FileOptions, PreparedTable, TableInfo } from "../app/table-file.ts";
import { sha256Hex, sha256HexWebCrypto } from "../exact/digest.ts";
import { decodeUtf8Strict } from "../exact/lossless-json.ts";

const scope = self as unknown as {
  onmessage: (event: MessageEvent<FileOptions>) => void;
  postMessage(result: PreparedTable): void;
};

async function read(file: File, info: TableInfo, archive = false) {
  if (file.size > (archive ? MAX_ARCHIVE_BYTES : MAX_USER_TABLE_BYTES)) throw new Error("Use up to 2 MiB per text file or 32 MiB per NPZ.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  (info.digests ??= []).push(crypto.subtle ? await sha256HexWebCrypto(bytes) : sha256Hex(bytes));
  return bytes;
}

scope.onmessage = async ({ data: { file, columns, matrix, thresholds, matrixMode, pair = 0, axis } }) => {
  const name = file.name;
  const info: TableInfo = {};
  try {
    const archive = /\.npz$/i.test(name);
    const bytes = await read(file,info,archive);
    const json = /\.json$/i.test(name) || file.type === "application/json";
    if (matrix && (archive || json)) throw new Error("Use a two-column text file with a joint matrix.");
    if (archive) {
      const {pairs,payload} = await readNpz(bytes);
      if (!pairs[pair]) throw new Error("Choose a pair.");
      info.npz = {file,pairs,index:pair,...(axis && {axis})};
      if (pairs[pair]?.axis === "choose" && !axis) {
        scope.postMessage({status:"choose",name,...info});
      } else {
        scope.postMessage({...preparePayload(name,payload(pair,axis,thresholds)),...info});
      }
      return;
    }
    const prepared = json ? prepareTable(name,bytes,"json",thresholds)
      : prepareCsv(name,bytes,{
          ...(columns && {columns}), ...(thresholds && {thresholds}),
          ...(matrix && {matrix:decodeUtf8Strict(await read(matrix,info),MAX_USER_TABLE_BYTES)}),
        },info,matrixMode);
    scope.postMessage({ ...prepared,...info });
  } catch (error) {
    scope.postMessage({ status: "error", name, message: error instanceof Error ? error.message : "Cannot read this file.", ...info });
  }
};
