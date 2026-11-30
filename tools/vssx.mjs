// Visio stencils (.vssx, OPC/ZIP) without dependencies: masters, their media, the device body.
//   visio/masters/masters.xml (NameU, r:id) -> masters.xml.rels -> masterN.xml -> masterN.xml.rels -> visio/media/*.emf
// A .zip may hold several .vssx (nested ZIP), stencils() opens both.
// Some masters carry a photo (JPEG, PNG, BMP, GIF, WebP) instead of an EMF as their body: rasterToSvg wraps it in an
// SVG; bodyFormat names the format per master for the catalogue (emf, jpeg, …, tiff, wmf, geometry).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { openZip } from './zip.mjs';
import { rasterOf } from '../engine/iso.mjs';

export const RACK_ASPECT = 10.86;   // 19" front incl. ears / 1 U: 482.6 mm / 44.45 mm

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}=(?:'([^']*)'|"([^"]*)")`));
  return m ? unxml(m[1] ?? m[2]) : undefined;
};
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// front / rear / other, from the master name; a bezel (front cover, e.g. "2U 16G Bezel") is a front
export const viewOf = name => (/\b(front|bezel)\b/i.test(name) ? 'front' : /\brear\b/i.test(name) ? 'rear' : 'other');

// what a front shows, from its name: "bezel" (the closed front cover), "bays" (drive bays: "24D 2.5", "8SFF", "no bezel"),
// "front" (the name does not say); null for other views. A diagram shows the bezel unless the bays are asked for
const NO_BEZEL = /\b(?:no|without|w\/o|less)\s+(?:front\s+)?bezel\b/i, BEZEL = /\b(?:bezel|front\s?cover|frontblende|blende)\b/i;
const BAYS = /\b\d+\s*x?\s*(?:d|sff|lff|edsff|e[13]\.?[sl]|nvme|bays?|drives?|disks?|hdds?|ssds?)\b|(?<![\d.])[23]\.5(?!\d|\s?G)|\bE[13]\.?[SL]\b|\b(?:drive|disk)\s*bays?\b/i;
export const frontKind = (name, view = viewOf(name)) => (view !== 'front' ? null : NO_BEZEL.test(name) ? 'bays' : BEZEL.test(name) ? 'bezel' : BAYS.test(name) ? 'bays' : 'front');
// does a search ask for the drive bays (or against the bezel)? Then the bezel is not preferred
export const wantsBays = query => NO_BEZEL.test(query) || BAYS.test(query) || /\b(?:bays?|drives?|disks?|sff|lff)\b/i.test(query);

// rack units of a front/rear: from the name when it says so ("1U" … "4U", e.g. "2U 16G Bezel"), otherwise
// from the aspect ratio of a 19" front (482.6 mm / 44.45 mm per U, ears included); null for other views
export const stencilUnits = (name, view, aspect) => {
  if (view === 'other') return null;
  const m = name.match(/(?:^|[^\w.])([1-4])\s?U\b/i);
  if (m) return +m[1];
  return aspect > 1.5 ? Math.max(1, Math.round(RACK_ASPECT / aspect)) : null;
};

function rels(z, p) {
  if (!z.has(p)) return {};
  const out = {};
  for (const tag of z.text(p).match(/<Relationship\b[^>]*>/g) ?? []) out[attr(tag, 'Id')] = attr(tag, 'Target');
  return out;
}

// resolve an OPC relationship target relative to the part's folder
const join = (dir, t) => path.posix.normalize(t.startsWith('/') ? t.slice(1) : `${dir}/${t}`);

// masters of one opened stencil: [{ id, name, file }], media only on demand (media(z, m))
export function masters(z) {
  const xml = z.text('visio/masters/masters.xml'), mr = rels(z, 'visio/masters/_rels/masters.xml.rels');
  const out = [];
  for (const block of xml.match(/<Master\b[\s\S]*?<\/Master>/g) ?? []) {
    const tag = block.match(/<Master\b[^>]*>/)[0], rel = block.match(/<Rel\b[^>]*>/)?.[0] ?? '';
    const rid = attr(rel, 'r:id'), name = attr(tag, 'NameU') ?? attr(tag, 'Name');
    if (!name || !rid || !mr[rid] || attr(tag, 'Hidden') === '1') continue;
    out.push({ id: attr(tag, 'ID'), name, file: join('visio/masters', mr[rid]) });
  }
  return out;
}

// media parts (EMF/WMF/PNG/JPG) a master refers to
export function media(z, m) {
  const dir = path.posix.dirname(m.file), base = path.posix.basename(m.file);
  return Object.values(rels(z, `${dir}/_rels/${base}.rels`)).filter(t => /\/media\//.test(t)).map(t => join(dir, t));
}

const isEmf = buf => buf.length >= 44 && buf.readUInt32LE(0) === 1 && buf.toString('latin1', 40, 44) === ' EMF';

// format of a medium by content: emf | wmf | png | jpeg | gif | bmp | webp | tiff | unknown
export function mediaFormat(buf) {
  if (isEmf(buf)) return 'emf';
  if (buf.length >= 4 && (buf.readUInt32LE(0) === 0x9AC6CDD7 || (buf.readUInt16LE(0) <= 2 && buf.readUInt16LE(2) === 9))) return 'wmf';
  return rasterOf(buf)?.type ?? 'unknown';
}
// formats the library takes: EMF (converted to vector) and the rasters a browser shows (embedded as they are)
export const BODY_FORMATS = ['emf', 'png', 'jpeg', 'gif', 'bmp', 'webp'];

// native frame of an EMF (0.01 mm) or a raster image (px at 96 dpi, in 0.01 mm): used to pick the body
export function frameArea(buf) {
  if (isEmf(buf)) {
    const w = buf.readInt32LE(32) - buf.readInt32LE(24), h = buf.readInt32LE(36) - buf.readInt32LE(28);
    return Math.abs(w * h);
  }
  const r = rasterOf(buf);
  return r ? r.size[0] * r.size[1] * 26.5 ** 2 : 0;
}

// the device body: the medium with the largest native frame (others are LED strips, watermark text). Media the
// library can take win over others (TIFF, WMF); only a master with nothing else returns those (extract names them).
export function body(z, m) {
  let best = null;
  for (const p of media(z, m)) {
    const buf = z.read(p), a = frameArea(buf), ok = BODY_FORMATS.includes(mediaFormat(buf));
    if (!best || (ok && !best.ok) || (ok === best.ok && a > best.area)) best = { path: p, area: a, ok };
  }
  return best?.path ?? null;
}

// body format of a master for the catalogue, cheap: by file extension when all its media share one, else by the
// content of the body. "geometry" = no image at all (only Visio shapes, not supported)
const EXT_FORMAT = { emf: 'emf', wmf: 'wmf', png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', bmp: 'bmp', dib: 'bmp', tif: 'tiff', tiff: 'tiff', webp: 'webp' };
export function bodyFormat(z, m) {
  const ps = media(z, m);
  if (!ps.length) return 'geometry';
  const exts = new Set(ps.map(p => EXT_FORMAT[path.posix.extname(p).slice(1).toLowerCase()] ?? '?'));
  if (exts.size === 1 && !exts.has('?')) return [...exts][0];
  return mediaFormat(z.read(body(z, m)));
}

// ---------- raster bodies ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function pngChunk(type, data) {
  const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'ascii'), data]), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// uncompressed Windows bitmap (1/4/8 bit with palette, 24/32 bit) -> PNG (RGB), so every SVG viewer shows it;
// null for compressed or unusual bitmaps (then embedded as image/bmp)
export function bmpToPng(b) {
  const off = b.readUInt32LE(10), hs = b.readUInt32LE(14);
  if (hs < 40) return null;
  const w = b.readInt32LE(18), h0 = b.readInt32LE(22), bpp = b.readUInt16LE(28), comp = b.readUInt32LE(30);
  const h = Math.abs(h0), masks = comp === 3 && bpp === 32 && b.length >= 66 ? [b.readUInt32LE(54), b.readUInt32LE(58), b.readUInt32LE(62)] : null;
  if (!(comp === 0 || (masks && masks[0] === 0xFF0000 && masks[1] === 0xFF00 && masks[2] === 0xFF)) || ![1, 4, 8, 24, 32].includes(bpp) || w <= 0 || !h) return null;
  const stride = Math.ceil(w * bpp / 32) * 4;
  if (off + stride * h > b.length) return null;
  const ncol = bpp <= 8 ? (b.readUInt32LE(46) || 1 << bpp) : 0, pal = 14 + hs;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = off + stride * (h0 > 0 ? h - 1 - y : y), o = y * (w * 3 + 1) + 1;
    for (let x = 0; x < w; x++) {
      let p;
      if (bpp >= 24) p = row + x * (bpp / 8);
      else {
        const i = bpp === 8 ? b[row + x] : bpp === 4 ? (b[row + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15 : (b[row + (x >> 3)] >> (7 - (x & 7))) & 1;
        p = pal + Math.min(i, ncol - 1) * 4;
      }
      raw[o + x * 3] = b[p + 2]; raw[o + x * 3 + 1] = b[p + 1]; raw[o + x * 3 + 2] = b[p];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

// raster medium (JPEG, PNG, GIF, WebP, BMP) -> { svg, width, height, type, warnings }: an SVG in the image's pixel
// size that embeds it as a data URI, so the library keeps one file type and the engine places it like an EMF front.
// Deterministic (same bytes in -> same SVG); throws for anything that is not a known raster image.
export function rasterToSvg(buf) {
  const r = rasterOf(buf);
  if (r?.type === 'tiff') throw new Error('TIFF image: browsers and SVG viewers cannot show TIFF, so it is not taken over; convert the image to PNG (e.g. in Visio or an image editor) or use a generic component');
  if (!r || !(r.size[0] > 0 && r.size[1] > 0)) throw new Error('not a raster image (JPEG, PNG, GIF, WebP, BMP)');
  const warnings = [];
  let data = buf, mime = r.mime;
  if (r.type === 'bmp') {
    const png = bmpToPng(buf);
    if (png) { data = png; mime = 'image/png'; } else warnings.push('compressed bitmap embedded as image/bmp (browsers show it, some SVG viewers do not)');
  }
  const [W, H] = r.size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<image width="${W}" height="${H}" preserveAspectRatio="none" href="data:${mime};base64,${data.toString('base64')}"/></svg>\n`;
  return { svg, width: W, height: H, type: r.type, warnings };
}

// ---------- finding stencils ----------
// A stencil is recognised by its content (visio/masters/masters.xml), not by its extension: a .vssx renamed to .zip
// (or .bin, .download …) works, and so do ZIPs holding stencils, also nested (a .zip inside a .zip). In folders,
// files with a stencil/ZIP extension are read, other files only when they start with the ZIP signature; Office
// documents (.docx, .xlsx, .pptx …) and the usual text/image files are skipped.
const STENCIL_EXT = /\.(vssx|vssm|vstx|vstm|vsdx|vsdm|zip)$/i;
const SKIP_EXT = /\.(docx|docm|dotx|dotm|xlsx|xlsm|xltx|xltm|pptx|pptm|potx|potm|odt|ods|odp|jar|apk|epub|nupkg|json|md|txt|svg|png|jpe?g|emf|tmp)$/i;
const MAX_DEPTH = 4;

export const isStencil = z => z.has('visio/masters/masters.xml');

// first bytes are a ZIP local header ("PK\3\4") or an empty archive ("PK\5\6")
export function zipMagic(bufOrFile) {
  let b = bufOrFile;
  if (!Buffer.isBuffer(b)) {
    const fd = fs.openSync(b, 'r');
    try { b = Buffer.alloc(4); b = b.subarray(0, fs.readSync(fd, b, 0, 4, 0)); } finally { fs.closeSync(fd); }
  }
  return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));
}

// all files below a folder, sorted, as paths relative to it with "/" (own walk: readdirSync recursive needs Node 18.17)
export function walk(dir, rel = '') {
  const out = [];
  for (const d of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...walk(dir, r));
    else if (d.isFile()) out.push(r);
  }
  return out.sort();
}

// candidate stencil files of a folder (relative paths); stencil-index.json and other non-ZIPs are left out
export function stencilFiles(dir) {
  // .vss is listed so that the scan reports it (old binary format) instead of skipping it silently
  return walk(dir).filter(r => STENCIL_EXT.test(r) || /\.vss$/i.test(r) || (!SKIP_EXT.test(r) && zipMagic(path.join(dir, r))));
}

const stem = p => path.posix.basename(p.replace(/\\/g, '/')).replace(/\.[^.]+$/, '');

// stencils inside one opened ZIP: the ZIP itself, or the stencils in its (nested) entries.
// inner: chain of entry names below the file ("a.zip!b.vssx"); bytes(): the stencil's own bytes
function collect(z, bytes, chain, out, warn, depth = 0) {
  if (isStencil(z)) { out.push({ inner: chain.length ? chain.join('!') : undefined, name: stem(chain.at(-1) ?? ''), zip: z, bytes }); return; }
  if (depth >= MAX_DEPTH) return;
  for (const n of z.names().filter(n => !n.endsWith('/') && STENCIL_EXT.test(n)).sort()) {
    let buf, inner;
    try { buf = z.read(n); if (!zipMagic(buf)) continue; inner = openZip(buf); }
    catch (e) { warn?.(`${[...chain, n].join('!')}: ${e.message}`); continue; }
    collect(inner, () => buf, [...chain, n], out, warn, depth + 1);
  }
}

// stencils of one file: [{ file, inner, name, zip, bytes }]; throws when the file is not a ZIP at all
export function stencilsOf(file, warn) {
  const buf = fs.readFileSync(file);
  if (!zipMagic(buf)) {
    throw new Error(/\.vss$/i.test(file) ? `${path.basename(file)}: old Visio format .vss (binary) is not read; save it as .vssx in Visio`
      : `${path.basename(file)}: neither a stencil (.vssx) nor a ZIP`);
  }
  const out = [];
  collect(openZip(buf), () => buf, [], out, warn);
  for (const s of out) { s.file = file; if (!s.inner) s.name = stem(file); }
  return out;
}

// all stencils in a file or folder: [{ file, inner, name, zip, bytes }] (.vssx directly, ZIPs with stencils inside)
export function stencils(src, warn = m => console.error(`Note: ${m}`)) {
  if (!fs.statSync(src).isDirectory()) return stencilsOf(src, warn);
  const out = [];
  for (const r of stencilFiles(src)) {
    try { out.push(...stencilsOf(path.join(src, r), warn)); } catch (e) { warn(e.message); }
  }
  return out;
}
