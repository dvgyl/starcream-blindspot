import { MAX_TRANSPORT_NODES } from "../checks/transport.ts";
import { binary64ToRational } from "../exact/ieee754.ts";
import { sum, toFractionString } from "../exact/rational.ts";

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
    requireData(name.endsWith(".npy") && n <= 512, "Each archive member must be a NumPy array.");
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
    yield { name: name.slice(0,-4), data };
  }
  requireData(r.pos === end);
}

interface ArrayData {
  shape: number[];
  fortran: boolean;
  values: Float64Array;
}

// Only walk protocol 3 literal buffers in the grid_PDF_data layout. Nothing
// on the pickle stack is constructed, imported, invoked or deserialized.
function gridLiterals(r: Reader, save: (name: string, a: ArrayData) => void) {
  requireData(r.byte() === 0x80 && r.byte() === 3, "Unsupported pickle protocol.");
  const allowed = new Set(["numpy.core.multiarray _reconstruct","numpy ndarray","numpy dtype","numpy.core.multiarray scalar"]);
  let key = "", order: boolean | undefined;
  let dimensions: number[] = [];
  let float64 = false;
  for (let count = 0; count < 10000; count++) {
    const op = r.byte();
    switch (op) {
      case 0x63: requireData(allowed.has(r.line()+" "+r.line()), "Unsupported pickle global."); break;
      case 0x58: {
        const name = r.text(r.u32());
        if (name === "f8") float64 = true;
        else if (!["O8","|","<"].includes(name)) {
          requireData(/^[A-Za-z0-9_]+$/.test(name));
          key = name;
          dimensions = [];
          order = undefined;
        }
        break;
      }
      case 0x4d: dimensions.push(r.u16()); break;
      case 0x88: case 0x89: order = op === 0x88; break;
      case 0x42: {
        requireData(key && float64 && order !== undefined && dimensions.length >= 1 && dimensions.length <= 2);
        requireData(dimensions.every(n => n === 500), "Unexpected pulsar grid dimensions.");
        const raw = r.take(r.u32());
        requireData(raw.length === 8 * 500 ** dimensions.length);
        save(key, { shape: dimensions, fortran: order, values: floats(raw, true) });
        key = "";
        break;
      }
      case 0x43: r.take(r.byte()); break;
      case 0x47: r.take(8); break;
      case 0x4a: r.take(4); break;
      case 0x4b: case 0x71: case 0x68: r.take(1); break;
      case 0x28: case 0x29: case 0x4e: case 0x52: case 0x5d: case 0x61: case 0x62:
      case 0x65: case 0x74: case 0x75: case 0x7d: case 0x85: case 0x86: case 0x87: break;
      case 0x2e: requireData(r.pos === r.bytes.length); return;
      default: throw new Error("Unsupported pickle opcode.");
    }
  }
  throw new Error("The pickle stream is too long.");
}

function floats(raw: Uint8Array, little: boolean) {
  const view = new DataView(raw.buffer,raw.byteOffset,raw.length);
  return Float64Array.from({ length: raw.length / 8 }, (_,i) => view.getFloat64(8*i,little));
}

function numpy(name: string, data: Uint8Array, save: (name: string, a: ArrayData) => void) {
  const r = new Reader(data);
  requireData(r.byte() === 0x93 && r.text(5) === "NUMPY");
  const version = r.byte();
  requireData(version >= 1 && version <= 3 && r.byte() === 0);
  const length = version === 1 ? r.u16() : r.u32();
  requireData(length < 65536);
  const header = r.text(length);
  const match = /^\{\s*'descr':\s*'([^']+)',\s*'fortran_order':\s*(True|False),\s*'shape':\s*\(([\d, ]*)\),?\s*\}\s*$/.exec(header);
  requireData(match, "Unsupported NumPy array header.");
  const [,type,order,dims] = match;
  if (type === "|O" && name === "grid_PDF_data" && !dims) return gridLiterals(r,save);
  requireData(type === "<f8" || type === ">f8", "Use binary64 NumPy arrays.");
  const shape = dims!.replace(/,\s*$/,"").split(",").map(Number);
  requireData(shape.length <= 2 && shape.every(n => n > 0 && Number.isSafeInteger(n)));
  requireData(shape.reduce((n,d) => n*d,8) === data.length-r.pos);
  save(name, { shape, fortran: order === "True", values: floats(data.subarray(r.pos),type === "<f8") });
}

export async function npzPayload(bytes: Uint8Array, thresholds?: readonly string[]) {
  const arrays = new Map<string,ArrayData>();
  for await (const {name,data} of members(bytes)) numpy(name,data,(key,a) => {
    requireData(!arrays.has(key), "Duplicate array name.");
    arrays.set(key,a);
  });
  const names = [...arrays.keys()];
  const vectors = names.filter(k => arrays.get(k)!.shape.length === 1);
  const matrices = names.filter(k => arrays.get(k)!.shape.length === 2);
  const increasing = (k: string) => arrays.get(k)!.values.every((x,i,v) => Number.isFinite(x) && (!i || x > v[i-1]!));
  const pulsar = vectors.includes("M1") && vectors.includes("pdf_M1") && matrices.includes("pdf2D_M2M1");
  const indexed = vectors.length === 1 && matrices.length === 1;
  if (indexed) {
    const n = arrays.get(vectors[0]!)!.values.length;
    requireData(n <= MAX_TRANSPORT_NODES);
    arrays.set("",{shape:[n], fortran:false, values:Float64Array.from({length:n},(_,i)=>i)});
  }
  const grids = indexed ? [""] : vectors.filter(increasing);
  const preferred = grids.filter(k => /^(x|grid|m1|axis_x|grid_x|x_grid)$/i.test(k));
  const candidates = [];
  for (const x of preferred.length ? preferred : grids) {
    const grid = arrays.get(x)!.values;
    if (grid.length > MAX_TRANSPORT_NODES) continue;
    for (const a of vectors) {
      if (pulsar && (x !== "M1" || a !== "pdf_M1")) continue;
      if (x === a || arrays.get(a)!.values.length !== grid.length) continue;
      for (const b of matrices) {
        if (arrays.get(b)!.shape.includes(grid.length)) candidates.push({x,a,b});
      }
    }
  }
  const pair = pulsar ? candidates.find(c => c.x === "M1" && c.a === "pdf_M1" && c.b === "pdf2D_M2M1")
    : candidates.length === 1 ? candidates[0] : undefined;
  requireData(pair,"Use one increasing grid (x), a 1D weight array and a 2D array with a matching axis.");
  const grid = arrays.get(pair.x)!.values, joint = arrays.get(pair.b)!;
  const [rows,cols] = joint.shape as [number,number];
  const across = cols === grid.length;
  const weight = (x: number) => {
    requireData(x >= 0 && Number.isFinite(x),"Weights must be finite and nonnegative.");
    return binary64ToRational(x);
  };
  const b = Array.from(grid,(_,i) => {
    // Bound temporary storage even if a matrix has millions of rows.
    let total = binary64ToRational(0);
    const count = across ? rows : cols;
    for (let start = 0; start < count; start += 1024) {
      const chunk = [total];
      for (let j = start; j < Math.min(count, start+1024); ++j) {
        const row = across ? j : i, col = across ? i : j;
        chunk.push(weight(joint.values[joint.fortran ? col*rows+row : row*cols+col]!));
      }
      total = sum(chunk);
    }
    return toFractionString(total);
  });
  return {
    x: Array.from(grid,x => toFractionString(binary64ToRational(x))),
    a: Array.from(arrays.get(pair.a)!.values,x => toFractionString(weight(x))), b,
    labels: [pair.a, pair.b + (across ? " (column sums)" : " (row sums)")],
    unit: pulsar ? "solar mass" : indexed ? "zero-based index" : "", scope: "weights as given", thresholds: thresholds ?? (pulsar ? ["2.08"] : []),
  };
}
