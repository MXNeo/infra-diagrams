// Minimal ZIP reader (no dependencies): central directory + stored/deflated entries via node:zlib.
// Enough for OPC packages (.vssx, .docx, ...) and plain .zip files, also nested (open(buffer)).
//   const z = openZip(fs.readFileSync('x.vssx')); z.names(); z.text('visio/masters/masters.xml'); z.read(name)
import zlib from 'node:zlib';

export function openZip(buf) {
  // End of central directory: last 22 bytes + comment (max 64 KiB)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a ZIP file (no end of central directory)');
  let count = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  // ZIP64: locator 20 bytes before the EOCD
  if ((cdOff === 0xffffffff || count === 0xffff) && eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) {
    const z64 = Number(buf.readBigUInt64LE(eocd - 12));
    count = Number(buf.readBigUInt64LE(z64 + 32));
    cdOff = Number(buf.readBigUInt64LE(z64 + 48));
  }
  const entries = new Map();
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP: broken central directory');
    const method = buf.readUInt16LE(p + 10), flags = buf.readUInt16LE(p + 8);
    let csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), off = buf.readUInt32LE(p + 42);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nl);
    // ZIP64 extra field: sizes/offset that do not fit 32 bits
    for (let x = p + 46 + nl; x < p + 46 + nl + xl - 4;) {
      const id = buf.readUInt16LE(x), len = buf.readUInt16LE(x + 2);
      if (id === 1) {
        let q = x + 4;
        if (usize === 0xffffffff) { usize = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (csize === 0xffffffff) { csize = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (off === 0xffffffff) { off = Number(buf.readBigUInt64LE(q)); }
      }
      x += 4 + len;
    }
    entries.set(name, { name, method, csize, usize, off });
    p += 46 + nl + xl + cl;
  }
  const read = name => {
    const e = entries.get(name);
    if (!e) throw new Error(`ZIP: no entry "${name}"`);
    if (buf.readUInt32LE(e.off) !== 0x04034b50) throw new Error(`ZIP: bad local header for "${name}"`);
    const start = e.off + 30 + buf.readUInt16LE(e.off + 26) + buf.readUInt16LE(e.off + 28);
    const data = buf.subarray(start, start + e.csize);
    if (e.method === 0) return Buffer.from(data);
    if (e.method === 8) return zlib.inflateRawSync(data);
    throw new Error(`ZIP: compression method ${e.method} not supported ("${name}")`);
  };
  return {
    names: () => [...entries.keys()],
    has: name => entries.has(name),
    size: name => entries.get(name)?.usize,
    read,
    text: name => read(name).toString('utf8').replace(/^﻿/, ''),
  };
}
