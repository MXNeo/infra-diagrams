// Visio stencils (.vssx, OPC/ZIP) without dependencies: masters, their media, the device body.
//   visio/masters/masters.xml (NameU, r:id) -> masters.xml.rels -> masterN.xml -> masterN.xml.rels -> visio/media/*.emf
// A .zip may hold several .vssx (nested ZIP), stencils() opens both.
import fs from 'node:fs';
import path from 'node:path';
import { openZip } from './zip.mjs';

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

// native frame of an EMF (0.01 mm), PNG (px) or other image: used to pick the body
export function frameArea(buf) {
  if (buf.readUInt32LE(0) === 1 && buf.toString('latin1', 40, 44) === ' EMF') {
    const w = buf.readInt32LE(32) - buf.readInt32LE(24), h = buf.readInt32LE(36) - buf.readInt32LE(28);
    return Math.abs(w * h);
  }
  if (buf.toString('latin1', 1, 4) === 'PNG') return buf.readUInt32BE(16) * buf.readUInt32BE(20) * 26.5 ** 2;
  return 0;
}

// the device body: the medium with the largest native frame (others are LED strips, watermark text)
export function body(z, m) {
  let best = null;
  for (const p of media(z, m)) {
    const a = frameArea(z.read(p));
    if (!best || a > best.area) best = { path: p, area: a };
  }
  return best?.path ?? null;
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
    throw new Error(/\.vss$/i.test(file) ? `${path.basename(file)}: altes Visio-Format .vss (binär) wird nicht gelesen; in Visio als .vssx speichern`
      : `${path.basename(file)}: weder Stencil (.vssx) noch ZIP`);
  }
  const out = [];
  collect(openZip(buf), () => buf, [], out, warn);
  for (const s of out) { s.file = file; if (!s.inner) s.name = stem(file); }
  return out;
}

// all stencils in a file or folder: [{ file, inner, name, zip, bytes }] (.vssx directly, ZIPs with stencils inside)
export function stencils(src, warn = m => console.error(`Hinweis: ${m}`)) {
  if (!fs.statSync(src).isDirectory()) return stencilsOf(src, warn);
  const out = [];
  for (const r of stencilFiles(src)) {
    try { out.push(...stencilsOf(path.join(src, r), warn)); } catch (e) { warn(e.message); }
  }
  return out;
}
