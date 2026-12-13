import { crc32, deflateRawSync } from "node:zlib";

export function npy(shape: string, values: (number | bigint)[], fortran = false, type = "<f8") {
  const header = Buffer.from("{'descr': '"+type+"', 'fortran_order': "+(fortran ? "True" : "False")+", 'shape': ("+shape+"), }\n");
  const prefix = Buffer.from([147,78,85,77,80,89,1,0,header.length,0]);
  const width = Number(type[2]) || 1;
  const data = Buffer.alloc(values.length*width);
  const view = new DataView(data.buffer,data.byteOffset,data.length);
  const le = type[0] === "<";
  values.forEach((n,i) => {
    const pos = i*width;
    switch (type.slice(1)) {
      case "f8": view.setFloat64(pos,Number(n),le); break;
      case "f4": view.setFloat32(pos,Number(n),le); break;
      case "u8": view.setBigUint64(pos,BigInt(n),le); break;
      case "i8": view.setBigInt64(pos,BigInt(n),le); break;
      case "u4": view.setUint32(pos,Number(n),le); break;
      case "i4": view.setInt32(pos,Number(n),le); break;
    }
  });
  return Buffer.concat([prefix,header,data]);
}

export function zip(entries: Record<string,Buffer>, compress = false) {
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
