// Stencil kit for the whiteboard page: the unchanged Node modules tools/zip.mjs, tools/vssx.mjs and engine/emf.mjs
// (plus engine/iso.mjs for rasterOf) as ONE classic script that defines window.StencilKit, so an internal whiteboard
// page reads Visio stencils (.vssx, also inside .zip) itself, offline, without a server (tools/whiteboard.html,
// tools/whiteboard.mjs). Same module rewriting as the editor engine (tools/bundler.mjs). Node built-ins are stand-ins:
//   Buffer      a Uint8Array subclass with the read/write/toString methods the modules use
//   LazyBuffer  a Buffer of a file's size that is filled on demand from the File (File.slice): opening a stencil reads
//               the end of the ZIP (central directory) and the few XML parts that list the masters; a master's media
//               is read when its thumbnail is shown or it is used. A read of a range not loaded yet throws a marker,
//               run() loads it (async) and calls the synchronous function again.
//   node:zlib   inflateRawSync answers from a cache that run() fills with DecompressionStream('deflate-raw') (same
//               marker scheme); deflateSync (PNG bitmaps inside an EMF) writes stored deflate blocks, which convert()
//               then recompresses with CompressionStream('deflate'), so the SVG is about as small as the Node one.
//   node:path   POSIX functions; node:fs: stubs that throw (the page passes files or bytes, never paths)
// API (all async): StencilKit.open(file | bytes, fileName) -> [{ name, inner, masters: [{ name, view, format }] }]
//                  StencilKit.convert(stencil, masterName) -> { svg, width, height, aspect, view, u, format, converter, media, warnings }
//                  StencilKit.stats() -> { read: bytes read from files, fetches }
// node tools/stencil-kit.mjs [<out.js>]  writes the script (the skill data holds it as editor/stencil-kit.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectModules } from './bundler.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PRELUDE = String.raw`
const __ROOT = '/infra';
const process = { env: {}, argv: [], platform: 'browser', versions: {}, cwd: () => '/' };
class Buffer extends Uint8Array {
  static alloc(n, fill) { const b = new Buffer(n); if (fill) b.fill(fill); return b; }
  static allocUnsafe(n) { return new Buffer(n); }
  static isBuffer(b) { return b instanceof Buffer; }
  static byteLength(s) { return new TextEncoder().encode(String(s)).length; }
  static from(x, enc) {
    if (typeof x === 'string') {
      if (enc === 'base64') { const bin = atob(x), b = new Buffer(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; }
      if (/^(latin1|binary|ascii)$/.test(enc || '')) { const b = new Buffer(x.length); for (let i = 0; i < x.length; i++) b[i] = x.charCodeAt(i) & 255; return b; }
      const u = new TextEncoder().encode(x), b = new Buffer(u.length); b.set(u); return b;
    }
    if (x instanceof ArrayBuffer) return new Buffer(x);   // shares the memory, like Node
    const b = new Buffer(x.length); b.set(x); return b;
  }
  static concat(list, total) {
    if (total == null) total = list.reduce((s, b) => s + b.length, 0);
    const out = new Buffer(total); let o = 0;
    for (const b of list) { out.set(b, o); o += b.length; }
    return out;
  }
  readUInt8(o) { return this[o]; }
  readInt8(o) { return (this[o] << 24) >> 24; }
  readUInt16LE(o) { return this[o] | (this[o + 1] << 8); }
  readInt16LE(o) { return ((this[o] | (this[o + 1] << 8)) << 16) >> 16; }
  readUInt16BE(o) { return (this[o] << 8) | this[o + 1]; }
  readInt32LE(o) { return this[o] | (this[o + 1] << 8) | (this[o + 2] << 16) | (this[o + 3] << 24); }
  readUInt32LE(o) { return (this[o] | (this[o + 1] << 8) | (this[o + 2] << 16) | (this[o + 3] << 24)) >>> 0; }
  readUInt32BE(o) { return ((this[o] << 24) | (this[o + 1] << 16) | (this[o + 2] << 8) | this[o + 3]) >>> 0; }
  readInt32BE(o) { return (this[o] << 24) | (this[o + 1] << 16) | (this[o + 2] << 8) | this[o + 3]; }
  readUIntLE(o, n) { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + this[o + i]; return v; }
  readUIntBE(o, n) { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + this[o + i]; return v; }
  readFloatLE(o) { return new DataView(this.buffer, this.byteOffset + o, 4).getFloat32(0, true); }
  readDoubleLE(o) { return new DataView(this.buffer, this.byteOffset + o, 8).getFloat64(0, true); }
  readBigUInt64LE(o) { return new DataView(this.buffer, this.byteOffset + o, 8).getBigUint64(0, true); }
  writeUInt8(v, o = 0) { this[o] = v; return o + 1; }
  writeUInt16LE(v, o = 0) { this[o] = v; this[o + 1] = v >>> 8; return o + 2; }
  writeUInt16BE(v, o = 0) { this[o] = v >>> 8; this[o + 1] = v; return o + 2; }
  writeUInt32LE(v, o = 0) { this[o] = v; this[o + 1] = v >>> 8; this[o + 2] = v >>> 16; this[o + 3] = v >>> 24; return o + 4; }
  writeInt32LE(v, o = 0) { return this.writeUInt32LE(v >>> 0, o); }
  writeUInt32BE(v, o = 0) { this[o] = v >>> 24; this[o + 1] = v >>> 16; this[o + 2] = v >>> 8; this[o + 3] = v; return o + 4; }
  write(s, o = 0) { for (let i = 0; i < s.length; i++) this[o + i] = s.charCodeAt(i) & 255; return s.length; }   // latin1 (PNG chunk types)
  copy(t, ts = 0, s = 0, e = this.length) { t.set(this.subarray(s, e), ts); return e - s; }
  slice(s, e) { return this.subarray(s, e); }   // Node: a view, not a copy
  equals(b) { if (b.length !== this.length) return false; for (let i = 0; i < b.length; i++) if (b[i] !== this[i]) return false; return true; }
  toString(enc = 'utf8', s = 0, e = this.length) {
    if (typeof enc === 'number') return Object.prototype.toString.call(this);
    const sub = Uint8Array.prototype.subarray.call(this, Math.max(0, s), Math.min(this.length, e));
    const chunked = f => { let t = ''; for (let i = 0; i < sub.length; i += 0x8000) t += f(sub.subarray(i, i + 0x8000)); return t; };
    if (enc === 'base64') return btoa(chunked(c => String.fromCharCode.apply(null, c)));
    if (/^(latin1|binary)$/.test(enc)) return chunked(c => String.fromCharCode.apply(null, c));
    if (enc === 'ascii') return chunked(c => String.fromCharCode.apply(null, c.map(x => x & 0x7f)));
    if (/^(utf-?16le|ucs-?2)$/i.test(enc)) { let t = ''; for (let i = 0; i + 1 < sub.length; i += 2) t += String.fromCharCode(sub[i] | (sub[i + 1] << 8)); return t; }
    if (enc === 'hex') { let t = ''; for (const x of sub) t += x.toString(16).padStart(2, '0'); return t; }
    return new TextDecoder().decode(sub);
  }
}
// a file read on demand: the ranges loaded so far are kept as sorted [start, end) pairs; the ZIP reader only uses
// readUInt16LE / readUInt32LE / readBigUInt64LE / toString / subarray and reading the first bytes (zipMagic)
const __io = { read: 0, fetches: 0 };
class LazyBuffer extends Buffer {
  static get [Symbol.species]() { return Buffer; }
  constructor(file) { super(file.size); this.__file = file; this.__have = []; }
  __has(s, e) { for (const [a, b] of this.__have) if (a <= s && e <= b) return true; return e <= s; }
  __need(s, e) { e = Math.min(e, this.length); if (!this.__has(s, e)) throw Object.assign(new Error('read pending'), { __fetch: { buf: this, s, e } }); }
  async __load(s, e) {
    // at least 16 KB; a read right after a loaded range (the central directory) doubles the step, up to 1 MB
    const prev = this.__have.find(([, b]) => b === s), step = Math.min(1 << 20, Math.max(16384, prev ? (prev[1] - prev[0]) : 0));
    s = Math.max(0, s); e = Math.min(this.length, Math.max(e, s + step));
    const bytes = new Uint8Array(await this.__file.slice(s, e).arrayBuffer());
    Uint8Array.prototype.set.call(this, bytes, s); __io.read += bytes.length; __io.fetches++;
    const list = [...this.__have, [s, s + bytes.length]].sort((x, y) => x[0] - y[0]), out = [];
    for (const r of list) { const l = out[out.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else out.push([r[0], r[1]]); }
    this.__have = out;
  }
  readUInt8(o) { this.__need(o, o + 1); return super.readUInt8(o); }
  readUInt16LE(o) { this.__need(o, o + 2); return super.readUInt16LE(o); }
  readUInt32LE(o) { this.__need(o, o + 4); return super.readUInt32LE(o); }
  readInt32LE(o) { this.__need(o, o + 4); return super.readInt32LE(o); }
  readBigUInt64LE(o) { this.__need(o, o + 8); return super.readBigUInt64LE(o); }
  toString(enc, s = 0, e = this.length) { if (typeof enc !== 'number') this.__need(s, e); return super.toString(enc, s, e); }
  subarray(s = 0, e = this.length) { this.__need(s, e); return super.subarray(s, e); }
}
// ---- node:zlib: inflate from a cache filled asynchronously (see run), deflate as stored blocks ----
const __abId = new WeakMap(); let __abN = 0;
const __ikey = d => { let id = __abId.get(d.buffer); if (id == null) __abId.set(d.buffer, id = ++__abN); return id + ':' + d.byteOffset + ':' + d.length; };
const __inflated = new Map();
const __adler = d => { let a = 1, b = 0; for (let i = 0; i < d.length;) { const n = Math.min(d.length, i + 5552); for (; i < n; i++) { a += d[i]; b += a; } a %= 65521; b %= 65521; } return ((b << 16) | a) >>> 0; };
const __zlib = {
  inflateRawSync(d) { const k = __ikey(d), r = __inflated.get(k); if (r) return r; throw Object.assign(new Error('inflate pending'), { __inflate: d, __key: k }); },
  deflateSync(raw) {
    const n = raw.length, blocks = Math.max(1, Math.ceil(n / 65535)), out = new Buffer(2 + n + blocks * 5 + 4);
    let o = 0; out[o++] = 0x78; out[o++] = 0x01;
    for (let i = 0; i < blocks; i++) {
      const s = i * 65535, len = Math.min(65535, n - s);
      out[o++] = i === blocks - 1 ? 1 : 0; out[o++] = len & 255; out[o++] = len >>> 8; out[o++] = ~len & 255; out[o++] = (~len >>> 8) & 255;
      out.set(raw.subarray(s, s + len), o); o += len;
    }
    out.writeUInt32BE(__adler(raw), o);
    return out;
  },
};
const __posixNorm = p => { const abs = String(p).startsWith('/'), out = []; for (const s of String(p).split('/')) { if (!s || s === '.') continue; if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(s); } return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.'); };
const __path = { sep: '/', normalize: __posixNorm, join: (...a) => __posixNorm(a.filter(x => x !== '').join('/')),
  resolve: (...a) => __posixNorm('/' + a.join('/')), isAbsolute: p => String(p).startsWith('/'),
  dirname: p => { const n = __posixNorm(p), i = n.lastIndexOf('/'); return i < 0 ? '.' : i === 0 ? '/' : n.slice(0, i); },
  basename: (p, ext) => { let b = __posixNorm(p).split('/').pop(); if (ext && b.endsWith(ext)) b = b.slice(0, -ext.length); return b; },
  extname: p => { const b = __path.basename(p), i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
  relative: (f, t) => t };
__path.posix = __path;
const __stub = name => new Proxy({}, { get: (t, k) => (k === 'default' ? __stub(name) : () => { throw new Error(name + ' is not available in the browser'); }) });
`;

// the page-side API, appended after the modules (uses their exported names)
const API = String.raw`
async function __bytesOf(stream) { return new Buffer(await new Response(stream).arrayBuffer()); }
async function run(fn) {
  for (let i = 0; i < 100000; i++) {
    try { return fn(); } catch (e) {
      if (e && e.__fetch) { await e.__fetch.buf.__load(e.__fetch.s, e.__fetch.e); continue; }
      if (!e || !e.__inflate) throw e;
      __inflated.set(e.__key, await __bytesOf(new Blob([e.__inflate]).stream().pipeThrough(new DecompressionStream('deflate-raw'))));
    }
  }
  throw new Error('StencilKit: too many entries');
}
// forget inflated media (large); the XML parts stay cached while the stencil is open
function trim() { for (const [k, v] of __inflated) if (v.length > 65536) __inflated.delete(k); }
// PNGs written by the stored deflate above -> real deflate (CompressionStream), so embedded bitmaps stay small
async function repng(svg) {
  const re = /data:image\/png;base64,([A-Za-z0-9+/=]+)/g, parts = []; let last = 0, m;
  while ((m = re.exec(svg))) {
    parts.push(svg.slice(last, m.index)); last = m.index + m[0].length;
    const png = Buffer.from(m[1], 'base64');
    let o = 8, idat = [], ok = true, ihdr = null;
    while (o + 8 <= png.length) {
      const len = png.readUInt32BE(o), type = png.toString('latin1', o + 4, o + 8), data = png.subarray(o + 8, o + 8 + len);
      if (type === 'IDAT') idat.push(data); else if (type === 'IHDR') ihdr = png.subarray(o, o + 12 + len); else if (type !== 'IEND') { ok = false; break; }
      o += 12 + len;
    }
    const z = idat.length ? Buffer.concat(idat) : null;
    if (!ok || !ihdr || !z || z[0] !== 0x78 || z[1] !== 0x01) { parts.push(m[0]); continue; }   // not ours: keep
    const raw = await __bytesOf(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate')));
    const def = await __bytesOf(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')));
    const chunk = (type, data) => { const b = new Buffer(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); b.set(data, 8); b.writeUInt32BE(__crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
    parts.push('data:image/png;base64,' + Buffer.concat([png.subarray(0, 8), ihdr, chunk('IDAT', def), chunk('IEND', new Buffer(0))]).toString('base64'));
  }
  parts.push(svg.slice(last));
  return parts.join('');
}
let __crcT;
function __crc(b) { if (!__crcT) __crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = __crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const __stem = f => String(f).split('/').pop().replace(/\.[^.]+$/, '');
// stencils in a file: a .vssx (also renamed), or a ZIP with stencils inside (nested, up to 4 levels). A File / Blob is
// read on demand (head and tail first); bytes are used as they are.
async function open(src, fileName) {
  let buf;
  if (typeof Blob !== 'undefined' && src instanceof Blob) {
    buf = new LazyBuffer(src);
    if (buf.length) { await buf.__load(0, Math.min(buf.length, 4)); await buf.__load(Math.max(0, buf.length - 131072), buf.length); }
  } else buf = src instanceof Buffer ? src : new Buffer(src.buffer || src, src.byteOffset || 0, src.byteLength);
  if (!(buf.length >= 4 && zipMagic(Uint8Array.prototype.subarray.call(buf, 0, 4)))) throw new Error(fileName + ': neither a stencil (.vssx) nor a ZIP' + (/\.vss$/i.test(fileName) ? ' (old binary .vss: save it as .vssx in Visio)' : ''));
  const out = [];
  async function collect(z, chain, depth) {
    if (await run(() => isStencil(z))) {
      const ms = await run(() => masters(z));
      const list = [];
      for (const m of ms) list.push({ name: m.name, view: viewOf(m.name), format: await run(() => bodyFormat(z, m)) });
      trim();
      const inner = chain.length ? chain.join('!') : null;
      out.push({ name: inner ? __stem(chain[chain.length - 1]) : __stem(fileName), inner, zip: z, masters: list, _m: ms });
      return;
    }
    if (depth >= 4) return;
    for (const n of z.names().filter(n => !n.endsWith('/') && /\.(vssx|vssm|vstx|zip)$/i.test(n)).sort()) {
      const b = await run(() => z.read(n));
      if (zipMagic(b)) await collect(await run(() => openZip(b)), [...chain, n], depth + 1);
    }
  }
  await collect(await run(() => openZip(buf)), [], 0);
  return out;
}
// one master's device body -> SVG, exactly the steps of "stencil extract" (tools/stencil.mjs)
async function convert(s, name) {
  const m = s._m.find(x => x.name === name);
  if (!m) throw new Error('master not found: ' + name);
  const p = await run(() => body(s.zip, m));
  if (!p) throw new Error(name + ': geometry-only master (Visio shapes, no image): not supported');
  const buf = await run(() => s.zip.read(p)), fmt = mediaFormat(buf);
  if (fmt === 'tiff') throw new Error(name + ': the front is a TIFF image, which browsers cannot show');
  if (!BODY_FORMATS.includes(fmt)) throw new Error(name + ': image format ' + fmt + ' is not supported');
  const r = fmt === 'emf' ? emfToSvg(buf) : rasterToSvg(buf);
  trim();
  const svg = fmt === 'emf' ? await repng(r.svg) : r.svg;
  const view = viewOf(m.name), aspect = +(r.width / r.height).toFixed(4);
  return { svg, width: r.width, height: r.height, aspect, view, u: stencilUnits(m.name, view, aspect), format: fmt, converter: fmt === 'emf' ? 'emf' : 'raster', media: p, warnings: r.warnings || [] };
}
window.StencilKit = { open, convert, viewOf, stencilUnits, slug, RACK_ASPECT, stats: () => ({ ...__io }), version: 2 };
`;

export function stencilKitSource() {
  const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
  const die = m => { throw new Error(`stencil-kit: ${m}`); };
  const { mods, order } = collectModules(['tools/vssx.mjs', 'engine/emf.mjs'], { read, die });
  const names = new Set();
  for (const r of order) for (const n of mods.get(r).exports) { if (names.has(n)) die(`export ${n} twice`); names.add(n); }
  const shim = { 'node:zlib': '__zlib', 'node:path': '__path' };
  const src = spec => shim[spec] ?? `__stub(${JSON.stringify(spec)})`;
  const prologue = m => m.imports.filter(i => i.spec.startsWith('node:')).map(i => [
    i.def ? `const ${i.def} = ${src(i.spec)};` : '', i.ns ? `const ${i.ns} = ${src(i.spec)};` : '',
    i.named.length ? `const { ${i.named.join(', ')} } = ${src(i.spec)};` : ''].filter(Boolean).join('\n')).join('\n');
  let out = `// Stencil kit for the browser (tools/stencil-kit.mjs) from ${order.join(', ')}.\n(function () {\n'use strict';\n${PRELUDE}\nlet ${[...names].join(', ')};\nconst __ns = {};\n`;
  for (const r of order) {
    const m = mods.get(r), id = `__x_${r.replace(/\W/g, '_')}`;
    out += `\n// ======== ${r} ========\nfunction ${id}(o) { ({ ${m.exports.join(', ')} } = o); }\n{\n${prologue(m)}\n${m.src.trim()}\n${id}({ ${m.exports.join(', ')} });\n}\n`;
  }
  return out + API + '})();\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = stencilKitSource();
  if (process.argv[2]) fs.writeFileSync(process.argv[2], s);
  console.log(JSON.stringify({ ok: true, bytes: Buffer.byteLength(s) }));
}
