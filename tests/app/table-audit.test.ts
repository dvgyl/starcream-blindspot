import { readFileSync } from "node:fs";
import { join } from "node:path";
import { npy, zip } from "../npz-fixture.ts";
import { describe, expect, it } from "vitest";
import { npzPayload, readNpz } from "../../src/adapters/npz.ts";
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
  it("keeps the numeric series names in three- and four-column CSVs", () => {
    const text = utf8("x,2020,2021\n1,3,0\n2,0,1\n3,1,3");
    const result = prepareCsv("years.csv",text,{},{});
    expect(result.view.labels).toEqual(["2020","2021"]);
    const four = utf8("x,2020,2021,2022\n1,3,0,1\n2,0,1,2\n3,1,3,0");
    const multi = prepareCsv("years4.csv",four,{},{});
    expect(multi.view.labels).toEqual(["2020","2021"]);
    expect(()=>prepareCsv("years.csv",text,{}, {},true)).toThrow(/matching 1D/);
    expect(()=>prepareCsv("mat.csv",utf8(",1,2,3\n0,1,0,0\n1,0,1,0"),{},{})).toThrow(/matching 1D/);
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
    for (const expected of ["50%","X ≥ 2: a allows","b allows","git clone https://github.com/dvgyl/starcream-blindspot","minimum gap ≥ 50.00 pp",sha256Hex(text),result.result.payloadDigest,
      "TS BigInt + Rust WASM agree","cannot identify production code","python3 python/verify_parity.py starcream-transport.json"]) {
      expect(report).toContain(expected);
    }
  });
});

describe("NPZ literal arrays", () => {
  const x = npy("2,",[1,2]), a = npy("2,",[3,1]);
  it.each([true,false])("reads binary64 and preserves a sum beyond binary64 precision (deflate %s)",async compressed => {
    const joint = npy("2, 2",[2**53,1,0,1],true);
    const result = await npzPayload(zip({x,a,joint},compressed),undefined,"columns");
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
  it("requires the X axis for a square histogram and checks both orientations", async () => {
    const a = [1,2,3,0,0,0,0,0];
    const joint = a.flatMap(n => [0,0,0,0,0,0,0,n]);
    const bytes = zip({x:npy("8,",a.map((_,i)=>i)),a:npy("8,",a),joint:npy("8, 8",joint)});
    await expect(npzPayload(bytes)).rejects.toThrow(/matrix axis/);
    const archive = await readNpz(bytes);
    expect(archive.pairs[0]?.axis).toBe("choose");
    expect(check("transport",archive.payload(0,"rows"))).toMatchObject({verdict:"fits",values:{unmatched_fraction:"0"}});
    expect(check("transport",archive.payload(0,"columns")).values.unmatched_fraction).toBe("1");
  });
  it.each(["<",">"])("keeps exact float and integer values in %s byte order", async order => {
    for (const type of ["i8","u8","i4","u4","f4","f8"]) {
      const large = type === "u8" ? 2n**64n-1n : type === "i8" ? 2n**53n+1n : type === "u4" ? 2**32-1 : 4;
      const second = type === "f4" ? 0.1 : 1;
      const a = npy("2,",[large,second],false,order+type);
      const joint = npy("2, 3",[large,0,0,0,0,second],false,order+type);
      const result = await npzPayload(zip({x,a,joint}));
      expect(result.a).toEqual([String(large),type === "f4" ? "13421773/134217728" : "1"]);
      expect(result.b).toEqual(result.a);
    }
  });
  it.each([-1,NaN,Infinity,-Infinity])("rejects invalid weight %s", async n => {
    await expect(npzPayload(zip({x,a,b:npy("2,",[1,n])}))).rejects.toThrow(/finite and nonnegative/);
  });
  it("skips metadata and compares two vectors on the same grid", async () => {
    const result = await npzPayload(zip({x,a,b:a,scalar:npy("",[1]),text:npy("1,",[0],false,"|S1"),
      obj:npy("",[],false,"|O"),cube:npy("1, 1, 1",[2])}));
    expect(result.labels).toEqual(["a","b"]);
    expect(check("transport",result).verdict).toBe("fits");
  });
  it("accepts only the literal NumPy 2 globals in the protocol 3 grid member", async () => {
    const grid = Buffer.alloc(500*8);
    for (let i = 0; i < 500; ++i) grid.writeDoubleLE(i+1,i*8);
    const obj = Buffer.concat([npy("",[],false,"|O"),Buffer.from([128,3]),
      Buffer.from("cnumpy._core.multiarray\n_reconstruct\ncnumpy._core.multiarray\nscalar\n"),
      // BINUNICODE x, BININT2 500, BINUNICODE f8, NEWFALSE, BINBYTES 4000.
      Buffer.from([0x58,1,0,0,0,120,0x4d,244,1,0x58,2,0,0,0,102,56,0x89,0x42,160,15,0,0]),
      grid,Buffer.from(".")]);
    const weights = npy("500,",Array(500).fill(1));
    const result = await npzPayload(zip({grid_PDF_data:obj,a:weights,b:weights}));
    expect(result.x).toEqual(Array.from({length:500},(_,i)=>String(i+1)));
  });
  it("uses the two variable names to select the pulsar axis", async () => {
    const archive = await readNpz(zip({M1:x,M2:x,COSI:x,pdf_M1:a,pdf_M2:a,
      pdf2D_M2M1:npy("2, 2",[1,2,0,1]),pdf2D_M1COSI:npy("2, 2",[1,2,0,1])}));
    expect(archive.pairs.map(p=>[p.x,p.b,p.axis])).toEqual([
      ["M1","pdf2D_M2M1","columns"],["M2","pdf2D_M2M1","rows"],["M1","pdf2D_M1COSI","rows"]]);
    expect(archive.payload(0).b).toEqual(["1","3"]);
    expect(archive.payload(1).thresholds).toEqual([]);
    expect(archive.payload(2).b).toEqual(["3","1"]);
  });
  it("reads per-model pulsar pickle metadata (PSR string with +, BINFLOAT, LONG_BINPUT) without executing code", async () => {
    const grid = Buffer.alloc(500*8);
    for (let i = 0; i < 500; ++i) grid.writeDoubleLE(i+1,i*8);
    const binStr = (s: string) => {
      const b = Buffer.from(s,"utf8");
      const h = Buffer.alloc(5);
      h[0] = 0x58; h.writeUInt32LE(b.length,1);
      return Buffer.concat([h,b]);
    };
    const obj = Buffer.concat([npy("",[],false,"|O"),Buffer.from([128,3]),
      Buffer.from("cnumpy.core.multiarray\n_reconstruct\ncnumpy.core.multiarray\nscalar\n"),
      binStr("PSR"), binStr("J0740+6620"),
      binStr("massfunc"), Buffer.from([0x47,0,0,0,0,0,0,0,0]),
      Buffer.from([0x72,1,0,0,0,0x6a,1,0,0,0]),
      binStr("M1"), Buffer.from([0x4d,244,1]), binStr("f8"), Buffer.from([0x89,0x42,160,15,0,0]),
      grid, Buffer.from(".")]);
    const weights = npy("500,",Array(500).fill(1));
    const result = await npzPayload(zip({grid_PDF_data:obj,a:weights,b:weights}));
    expect(result.x[0]).toBe("1");
    expect(result.x[499]).toBe("500");
  });
  it("supports np.histogram2d n+1 bin-edge vectors and never treats coordinate grids as weights", async () => {
    const H = npy("4, 4",[1,0,0,0, 0,2,0,0, 0,0,3,0, 0,0,0,4]);
    const h1d = npy("4,",[1,2,3,4]);
    const xedges = npy("5,",[0,1,2,3,4]);
    const yedges = npy("5,",[10,20,30,40,50]);
    const edgeArchive = await readNpz(zip({H,h1d,xedges,yedges}));
    expect(edgeArchive.pairs.every(p => p.a === "h1d" && p.b === "H")).toBe(true);
    expect(edgeArchive.payload(0,"rows").x).toEqual(["1/2","3/2","5/2","7/2"]);
    expect(check("transport",edgeArchive.payload(0,"rows")).verdict).toBe("fits");

    const sq = await readNpz(zip({x:npy("4,",[0,1,2,3]),y:npy("4,",[10,20,30,40]),px:h1d,py:h1d,H}));
    expect(sq.pairs.some(p => p.a === "y" || p.b === "y" || p.a === "x" || p.b === "x")).toBe(false);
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
