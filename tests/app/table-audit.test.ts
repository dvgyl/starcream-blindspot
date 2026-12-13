import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { npzPayload } from "../../src/adapters/npz.ts";
import { numericColumns, parseCsv, userTablesPayload } from "../../src/adapters/user-tables.ts";
import { prepareCsv } from "../../src/app/table-file.ts";
import { sha256Hex, utf8 } from "../../src/exact/digest.ts";
import { refereeReport, thresholdSummary } from "../../src/ui/proof.ts";
import { runDual } from "../../src/worker/consensus.ts";
import { compileNative } from "../../src/worker/native.ts";
import { check, documentBytes, ROOT } from "../helpers.ts";

const csv = (text: string, options = {}) => userTablesPayload(utf8(text),"csv",options);

describe("local table audit", () => {
  it.each([",",";","\t"])("reads comments, quotes and embedded line breaks with %j", separator => {
    const text = '# note\r\n# unit: m\r\nx|"A, B"|"C ""quoted""\r\nrow"\r\n"1"|0.125|1\r\n# omitted\r\n2|1|2'.replaceAll("|",separator);
    expect(csv(text)).toMatchObject({unit:"m",labels:["A, B",'C "quoted"\r\nrow'],a:["0.125","1"]});
  });
  it.each(['"1,1,2','1,2,"3"more','1,2,3,4','1,"",3'])("rejects invalid fields in %s",line => {
    expect(()=>csv("x,A,B\n"+line)).toThrow();
  });
  it("offers numeric columns and uses each selected column exactly once", () => {
    const text = "id,other,X,A,B\nred,8,1,0,2\nblue,9,2,1,0";
    expect(numericColumns(parseCsv(text)).map(c=>c.index)).toEqual([1,2,3,4]);
    const selected = prepareCsv("file.csv",utf8(text),{ columns:[2,4,3] },{});
    expect(selected.status === "loaded" && selected.view.labels).toEqual(["B","A"]);
    expect(()=>csv(text,{columns:[2,3,3]})).toThrow();
  });
  it("sums joint columns as exact fractions and validates both axes and weights", () => {
    const first = "x,A\n1,3\n2,1";
    expect(csv(first,{matrix:",1,2\n0,0.1,0.1\n1,0.2,0"})).toMatchObject({b:["3/10","1/10"]});
    for (const matrix of [",2,1\n0,1,2",",1,2\n0,-1,2\n1,2,0",",1,2\n0,1,2\n0.0,2,1"]) {
      expect(()=>csv(first,{matrix})).toThrow();
    }
  });
  it("rounds the interval endpoints outwards and the minimum gap down", () => {
    const payload = csv("x,A,B\n1,2,1\n2,0,0\n3,1,2",{ thresholds:["2"] });
    expect(thresholdSummary(check("transport",payload).values)).toEqual([
      "X ≥ 2: Table A allows 33.33–33.34% · Table B allows 66.66–66.67% · minimum gap ≥ 33.33 pp",
    ]);
  });
  it("builds the Markdown for Copy referee report from the actual dual check",async () => {
    const text = "x,a,b\n1,3,0\n2,0,1\n3,1,3";
    const bytes = documentBytes("transport",csv(text,{thresholds:["2"]}));
    const result = await runDual({sequence:1,digest:"test",settings:{},source:{type:"document",bytes}},
      compileNative(readFileSync(join(ROOT,"src/worker/starcream.wasm"))));
    const report = refereeReport({...result,status:"done",document:result.document,engines:result.engines,diagram:result.diagram},[sha256Hex(text)]);
    for (const expected of ["50%","X ≥ 2","minimum gap ≥ 50.00 pp",sha256Hex(text),result.result.payloadDigest,
      "TS BigInt + Rust WASM agree","cannot identify production code","python3 python/verify_parity.py starcream-transport.json"]) {
      expect(report).toContain(expected);
    }
  });
});

function npy(shape: string, values: number[], fortran = false, type = "<f8") {
  const header = Buffer.from("{'descr': '"+type+"', 'fortran_order': "+(fortran ? "True" : "False")+", 'shape': ("+shape+"), }\n");
  const prefix = Buffer.from([147,78,85,77,80,89,1,0,header.length,0]);
  const data = Buffer.alloc(values.length*8);
  values.forEach((n,i) => data.writeDoubleLE(n,i*8));
  return Buffer.concat([prefix,header,data]);
}

function zip(entries: Record<string,Buffer>, compress = false) {
  const files: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [key,data] of Object.entries(entries)) {
    const name = Buffer.from(key+".npy");
    const raw = compress ? deflateRawSync(data) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(compress ? 8 : 0,8);
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(raw.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(name.length,26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    local.copy(central,6,4,30);
    central.writeUInt32LE(offset,42);
    directory.push(central,name);
    files.push(local,name,raw);
    offset += 30+name.length+raw.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length/3,8);
  end.writeUInt16LE(files.length/3,10);
  end.writeUInt32LE(Buffer.concat(directory).length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...files,...directory,end]);
}

describe("NPZ literal arrays", () => {
  const x = npy("2,",[1,2]), a = npy("2,",[3,1]);
  it.each([true,false])("reads binary64 and preserves a sum beyond binary64 precision (deflate %s)",async compressed => {
    const joint = npy("2, 2",[2**53,1,0,1],true);
    const result = await npzPayload(zip({x,a,joint},compressed));
    expect(result.b).toEqual(["9007199254740993","1"]);
    expect(check("transport",result).verdict).toBe("fits");
  });
  it("uses zero-based indices without a grid and sums along the matching axis",async () => {
    const result = await npzPayload(zip({a,joint:npy("2, 3",[1,1,1,0,1,0])}));
    expect(result).toMatchObject({x:["0","1"],unit:"zero-based index",b:["3","1"]});
  });
  it("selects the named pulsar arrays and respects row order",async () => {
    const result = await npzPayload(zip({M1:x,pdf_M1:a,pdf2D_M2M1:npy("2, 2",[1,1,2,0]),M2:x}));
    expect(result.b).toEqual(["3","1"]);
    expect(result.thresholds).toEqual(["2.08"]);
  });
  it("rejects a bad checksum and an incompatible shape",async () => {
    const archive = zip({x,a,joint:npy("3, 3",Array(9).fill(1))});
    await expect(npzPayload(archive)).rejects.toThrow(/matching axis/);
    archive[40] = 0;
    await expect(npzPayload(archive)).rejects.toThrow(/checksum/);
  });
  it.each([[255],[99,...Buffer.from("unknown\nconstruct\n")]])("rejects unknown pickle instructions and globals",async (...ops) => {
    const object = Buffer.concat([npy("",[],false,"|O"),Buffer.from([128,3,...ops,46])]);
    await expect(npzPayload(zip({grid_PDF_data:object}))).rejects.toThrow(/Unsupported pickle/);
  });
});
