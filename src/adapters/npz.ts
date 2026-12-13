import { MAX_TRANSPORT_NODES } from "../checks/transport.ts";
import { binary64ToRational } from "../exact/ieee754.ts";
import { add, div, fromInteger, sum, toFractionString, ZERO } from "../exact/rational.ts";

export const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

function requireData(ok: unknown, message = "Invalid or incomplete NPZ archive."): asserts ok {
  if (!ok) throw new Error(message);
}

class Reader {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  pos = 0;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  }
  take(length: number) {
    requireData(this.pos + length <= this.bytes.length);
    const start = this.pos;
    this.pos += length;
    return this.bytes.subarray(start, this.pos);
  }
  byte() { return this.take(1)[0]!; }
  u16() { this.take(2); return this.view.getUint16(this.pos - 2, true); }
  u32() { this.take(4); return this.view.getUint32(this.pos - 4, true); }
  text(n: number) { return decoder.decode(this.take(n)); }
  line() {
    const end = this.bytes.indexOf(10, this.pos);
    requireData(end >= this.pos && end - this.pos < 100);
    return this.text(end - this.pos + 1).slice(0, -1);
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; ++bit) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

async function inflate(bytes: Uint8Array, size: number) {
  const stream = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const out = new Uint8Array(size);
  let pos = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      requireData(pos + value.length <= size);
      out.set(value, pos);
      pos += value.length;
    }
    requireData(pos === size);
    return out;
  } finally { await reader.cancel(); }
}

// Read central sizes. NumPy can use ZIP64 placeholders in small local headers.
async function* members(bytes: Uint8Array) {
  requireData(bytes.length <= MAX_ARCHIVE_BYTES && bytes.length >= 22);
  const r = new Reader(bytes);
  let end = bytes.length - 22;
  while (end >= 0 && bytes.length - end <= 65557 && r.view.getUint32(end,true) !== 0x06054b50) end--;
  requireData(end >= 0 && end + 22 + r.view.getUint16(end + 20,true) === bytes.length);
  r.pos = end + 4;
  requireData(r.u32() === 0);
  const count = r.u16();
  requireData(count > 0 && count <= 128 && r.u16() === count);
  const size = r.u32(), central = r.u32();
  requireData(central + size === end);
  r.pos = central;
  let total = 0;
  for (let i = 0; i < count; i++) {
    requireData(r.u32() === 0x02014b50);
    r.take(4);
    const flags = r.u16(), method = r.u16();
    requireData(!(flags & 1) && (method === 0 || method === 8), "Use unencrypted stored or deflated arrays.");
    r.take(4);
    const crc = r.u32(), compressed = r.u32(), length = r.u32();
    total += length;
    requireData(total <= MAX_ARCHIVE_BYTES, "The arrays exceed 32 MiB.");
    const n = r.u16(), extra = r.u16(), comment = r.u16();
    r.take(8);
    const local = r.u32(), name = r.text(n);
    requireData(n <= 512);
    r.take(extra + comment);
    const file = new Reader(bytes);
    file.pos = local;
    requireData(file.u32() === 0x04034b50);
    file.take(2);
    requireData(file.u16() === flags && file.u16() === method);
    file.take(16);
    const namesize = file.u16(), skip = file.u16();
    requireData(file.text(namesize) === name);
    file.take(skip);
    requireData(file.pos + compressed <= central);
    const raw = file.take(compressed);
    const data = method === 8 ? await inflate(raw, length) : raw;
    requireData(data.length === length);
    let check = -1;
    for (const byte of data) check = (check >>> 8) ^ crcTable[(check ^ byte) & 255]!;
    requireData((~check >>> 0) === crc, "The archive checksum failed.");
    if (name.endsWith(".npy")) yield { name: name.slice(0,-4), data };
  }
  requireData(r.pos === end);
}

interface ArrayData {
  shape: number[];
  fortran: boolean;
  values: Float64Array | BigInt64Array | BigUint64Array;
}

// Only walk protocol 3 literal buffers in the grid_PDF_data layout. Nothing
// on the pickle stack is constructed, imported, invoked or deserialized.
function gridLiterals(r: Reader, save: (name: string, a: ArrayData) => void) {
  requireData(r.byte() === 0x80 && r.byte() === 3, "Unsupported pickle protocol.");
  const allowed = new Set(["numpy ndarray","numpy dtype"]);
  for (const mod of ["numpy.core.multiarray","numpy._core.multiarray"]) {
    allowed.add(mod+" _reconstruct");
    allowed.add(mod+" scalar");
  }
  let key = "", order: boolean | undefined;
  let dimensions: number[] = [];
  let float64 = false;
  const readUnicode = (name: string) => {
    if (name === "f8") float64 = true;
    else if (!["O8","|","<"].includes(name)) {
      requireData(name.length <= 64 && /^[A-Za-z0-9_.+-]+$/.test(name));
      // Metadata keys like 'PSR' are followed by a string value (e.g. 'J0740+6620'), not an array.
      if (key === "PSR") {
        key = "";
        dimensions = [];
        order = undefined;
      } else {
        key = name;
        dimensions = [];
        order = undefined;
      }
    }
  };
  for (let count = 0; count < 10000; count++) {
    const op = r.byte();
    switch (op) {
      case 0x63: requireData(allowed.has(r.line()+" "+r.line()), "Unsupported pickle global."); break;
      case 0x58: readUnicode(r.text(r.u32())); break;
      case 0x8c: readUnicode(r.text(r.byte())); break;
      case 0x4d: dimensions.push(r.u16()); break;
      case 0x88: case 0x89: order = op === 0x88; break;
      case 0x42: {
        const raw = r.take(r.u32());
        if (!key || !float64 || order === undefined || !dimensions.length) break;
        requireData(dimensions.length >= 1 && dimensions.length <= 2);
        requireData(dimensions.every(n => n === 500), "Unexpected pulsar grid dimensions.");
        requireData(raw.length === 8 * 500 ** dimensions.length);
        save(key, { shape: dimensions, fortran: order, values: numbers(raw, "<f8") });
        key = "";
        break;
      }
      case 0x43: r.take(r.byte()); break;
      case 0x47: r.take(8); break;
      case 0x4a: case 0x72: case 0x6a: r.take(4); break;
      case 0x4b: case 0x71: case 0x68: r.take(1); break;
      case 0x28: case 0x29: case 0x4e: case 0x52: case 0x5d: case 0x61: case 0x62:
      case 0x65: case 0x74: case 0x75: case 0x7d: case 0x85: case 0x86: case 0x87: break;
      case 0x2e: requireData(r.pos === r.bytes.length); return;
      default: throw new Error("Unsupported pickle opcode.");
    }
  }
  throw new Error("The pickle stream is too long.");
}

function numbers(raw: Uint8Array, type: string) {
  const view = new DataView(raw.buffer,raw.byteOffset,raw.length);
  const little = type[0] === "<";
  const length = raw.length / Number(type[2]);
  // Keep every bit of 64-bit counts. Float32 and 32-bit integers widen exactly.
  switch (type.slice(1)) {
    case "i8": return BigInt64Array.from({length},(_,i) => view.getBigInt64(8*i,little));
    case "u8": return BigUint64Array.from({length},(_,i) => view.getBigUint64(8*i,little));
    case "i4": return Float64Array.from({length},(_,i) => view.getInt32(4*i,little));
    case "u4": return Float64Array.from({length},(_,i) => view.getUint32(4*i,little));
    case "f4": return Float64Array.from({length},(_,i) => view.getFloat32(4*i,little));
    case "f8": return Float64Array.from({length},(_,i) => view.getFloat64(8*i,little));
    default: throw new Error("Unsupported numeric type.");
  }
}

function numpy(name: string, data: Uint8Array, save: (name: string, a: ArrayData) => void) {
  const r = new Reader(data);
  requireData(r.byte() === 0x93 && r.text(5) === "NUMPY");
  const version = r.byte();
  requireData(version >= 1 && version <= 3 && r.byte() === 0);
  const length = version === 1 ? r.u16() : r.u32();
  requireData(length < 65536);
  const header = r.text(length);
  if (/^\{\s*'descr':\s*\[/.test(header)) return; // Structured metadata.
  const match = /^\{\s*'descr':\s*'([^']+)',\s*'fortran_order':\s*(True|False),\s*'shape':\s*\(([\d, ]*)\),?\s*\}\s*$/.exec(header);
  requireData(match, "Unsupported NumPy array header.");
  const [,type,order,dims] = match;
  if (type === "|O" && name === "grid_PDF_data" && !dims) return gridLiterals(r,save);
  if (!dims?.trim() || !/^[<>][fiu][48]$/.test(type!)) return;
  const shape = dims.replace(/,\s*$/,"").split(",").map(Number);
  if (shape.length > 2 || shape.includes(0)) return;
  requireData(shape.every(Number.isSafeInteger));
  requireData(shape.reduce((n,d) => n*d,Number(type![2])) === data.length-r.pos);
  save(name, { shape, fortran: order === "True", values: numbers(data.subarray(r.pos),type!) });
}

export type MatrixAxis = "rows" | "columns";
export interface NpzPair {
  x: string;
  a: string;
  b: string;
  axis: MatrixAxis | "choose" | "vector";
  pulsar: boolean;
}

const COORD_NAME = /^(x|y|z|grid|axis(_?[xyz0-9]+)?|grid_?[xyz0-9]+|[xyz]_?(grid|bins|edges|centers?|centres?)|edges(_?[xyz0-9]+)?|bins(_?[xyz0-9]+)?|bin_edges(_?[xyz0-9]+)?)$/i;
const PRIMARY_GRID = /^(x|grid|axis_x|grid_x|x_grid|xedges|x_edges|xbins|x_bins|bin_edges|edges|edges_x)$/i;

function increasing(values: ArrayData["values"], limit = MAX_TRANSPORT_NODES) {
  if (values.length > limit) return false;
  for (let i = 0; i < values.length; ++i) {
    const n = values[i]!;
    if (typeof n === "number" && !Number.isFinite(n)) return false;
    if (i > 0 && n <= values[i-1]!) return false;
  }
  return true;
}

const TWO = fromInteger(2n);

function findPairs(arrays: Map<string,ArrayData>, midpoints: Map<string,string[]>) {
  const vectors = [...arrays.keys()].filter(k => arrays.get(k)!.shape.length === 1);
  const matrices = [...arrays.keys()].filter(k => arrays.get(k)!.shape.length === 2);
  const pairs: NpzPair[] = [];
  // In PSRpy the first variable names the rows and the second names the columns.
  for (const b of matrices) {
    const match = /^pdf2D_(M1|M2|COSI|DIST)(M1|M2|COSI|DIST)$/.exec(b);
    if (!match) continue;
    for (const [i,x] of match.slice(1).entries()) {
      const a = "pdf_"+x, size = arrays.get(b)!.shape[i]!;
      if (vectors.includes(x) && vectors.includes(a) && arrays.get(x)!.values.length === size &&
          arrays.get(a)!.values.length === size && increasing(arrays.get(x)!.values)) {
        const pair: NpzPair = {x,a,b,axis:i === 0 ? "rows" : "columns",pulsar:true};
        if (x === "M1" && b === "pdf2D_M2M1") pairs.unshift(pair);
        else pairs.push(pair);
      }
    }
  }
  if (pairs.length) return pairs;

  // Synthesize exact rational bin centers from strictly increasing (n + 1) edge vectors (e.g. np.histogram2d).
  const EDGE_NAME = /(^|_)(edges?|bins?)(_|$)|^[xyz](edges|bins)$/i;
  const targetSizes = new Set<number>();
  for (const b of matrices) for (const d of arrays.get(b)!.shape) targetSizes.add(d);
  for (const k of vectors) if (!COORD_NAME.test(k)) targetSizes.add(arrays.get(k)!.values.length);
  const edgeGrids = new Map<string,number>();
  for (const k of vectors) {
    const vals = arrays.get(k)!.values;
    const n = vals.length - 1;
    const matchesWeightLength = vectors.some(v => v !== k && !COORD_NAME.test(v) && arrays.get(v)!.values.length === vals.length);
    if (n >= 2 && targetSizes.has(n) && increasing(vals, MAX_TRANSPORT_NODES + 1) &&
        (EDGE_NAME.test(k) || !matchesWeightLength)) {
      edgeGrids.set(k, n);
      midpoints.set(k, Array.from({length:n}, (_,i) => toFractionString(div(add(exact(vals[i]!), exact(vals[i+1]!)), TWO))));
    }
  }

  // A single weight vector needs no explicit grid for an index comparison.
  const nonCoordVectors = vectors.filter(k => !COORD_NAME.test(k) && !edgeGrids.has(k));
  if (vectors.length === 1 && matrices.length) {
    const n = arrays.get(vectors[0]!)!.values.length;
    requireData(n <= MAX_TRANSPORT_NODES);
    arrays.set("",{shape:[n],fortran:false,values:Float64Array.from({length:n},(_,i)=>i)});
  }
  const gridLen = (k: string) => edgeGrids.get(k) ?? arrays.get(k)!.values.length;
  const centerGrids = vectors.length === 1 ? [""] : vectors.filter(k => !edgeGrids.has(k) && increasing(arrays.get(k)!.values));
  const grids = [...centerGrids, ...edgeGrids.keys()];
  const named = grids.filter(k => PRIMARY_GRID.test(k));
  const coordGrids = new Set(grids.filter(k => COORD_NAME.test(k) || edgeGrids.has(k)));
  const isWeight = (k: string) => !coordGrids.has(k) || nonCoordVectors.length === 0;
  for (const x of grids) {
    const n = gridLen(x);
    if (!named.includes(x) && !coordGrids.has(x) && named.some(k => gridLen(k) === n)) continue;
    const weights = vectors.filter(k => k !== x && isWeight(k) && arrays.get(k)!.values.length === n);
    for (const [i,a] of weights.entries()) {
      for (const b of matrices) {
        const [rows,cols] = arrays.get(b)!.shape;
        if (rows !== n && cols !== n) continue;
        pairs.push({x,a,b,axis:rows === cols ? "choose" : rows === n ? "rows" : "columns",pulsar:false});
      }
      for (const b of weights.slice(i+1)) pairs.push({x,a,b,axis:"vector",pulsar:false});
      requireData(pairs.length <= 8192, "Too many possible pairs. Keep only the arrays for this check.");
    }
  }
  requireData(pairs.length, "Use an increasing grid and two weights, or a weight vector and a matrix with a matching axis.");
  return pairs;
}

const exact = (n: number | bigint) => typeof n === "bigint" ? fromInteger(n) : binary64ToRational(n);
function weight(n: number | bigint) {
  requireData(n >= 0 && (typeof n === "bigint" || Number.isFinite(n)), "Weights must be finite and nonnegative.");
  return exact(n);
}

function marginal(joint: ArrayData, axis: MatrixAxis) {
  const [rows,cols] = joint.shape as [number,number];
  const across = axis === "columns";
  return Array.from({length:across ? cols : rows},(_,i) => {
    // Bound temporary storage even if the other dimension has millions of cells.
    let total = ZERO;
    const count = across ? rows : cols;
    for (let start = 0; start < count; start += 1024) {
      const chunk = [total];
      for (let j = start; j < Math.min(count,start+1024); ++j) {
        const row = across ? j : i, col = across ? i : j;
        const value = joint.values[joint.fortran ? col*rows+row : row*cols+col]!;
        if (value !== 0 && value !== 0n) chunk.push(weight(value));
      }
      total = sum(chunk);
    }
    return toFractionString(total);
  });
}

export async function readNpz(bytes: Uint8Array) {
  const arrays = new Map<string,ArrayData>();
  const midpoints = new Map<string,string[]>();
  for await (const {name,data} of members(bytes)) numpy(name,data,(key,a) => {
    requireData(key && !arrays.has(key), "Empty or duplicate array name.");
    arrays.set(key,a);
  });
  const pairs = findPairs(arrays, midpoints);
  // A multi-vector audit can reuse the same marginal for several comparisons.
  const sums = new Map<string,string[]>();
  function column(name: string, axis: MatrixAxis | "vector") {
    const key = axis+":"+name;
    let result = sums.get(key);
    if (!result) {
      const array = arrays.get(name)!;
      result = axis === "vector"
        ? Array.from({length:array.values.length},(_,i) => toFractionString(weight(array.values[i]!)))
        : marginal(array,axis);
      sums.set(key,result);
    }
    return result;
  }
  function payload(index: number, choice?: MatrixAxis, thresholds?: readonly string[]) {
    const pair = pairs[index];
    requireData(pair,"Choose a pair.");
    const axis = pair.axis === "choose" ? choice : pair.axis;
    requireData(axis, "Choose the matrix axis for X.");
    const {x,a,b,pulsar} = pair;
    const gridValues = midpoints.get(x) ?? (() => {
      const grid = arrays.get(x)!.values;
      return Array.from({length:grid.length},(_,i) => toFractionString(exact(grid[i]!)));
    })();
    const suffix = axis === "vector" ? "" : axis === "rows" ? " (row sums)" : " (column sums)";
    return {
      x: gridValues,
      a: column(a,"vector"), b: column(b,axis),
      labels: [a,b+suffix], scope: "weights as given",
      unit: !x ? "zero-based index" : pulsar && (x === "M1" || x === "M2") ? "solar mass" : "",
      thresholds: thresholds ?? (pulsar && x === "M1" ? ["2.08"] : []),
    };
  }
  return {pairs,payload};
}

export async function npzPayload(bytes: Uint8Array, thresholds?: readonly string[], axis?: MatrixAxis) {
  return (await readNpz(bytes)).payload(0,axis,thresholds);
}
