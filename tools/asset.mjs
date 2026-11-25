// Own device images (e.g. a photo or front view a user attached in chat) as a brand role, Node only, no dependencies.
//
//   node tools/asset.mjs add <image> --brand <id> --role <role> [--name "<brand name>"] [--category <text>]
//        [--crop x0,y0,x1,y1] [--workspace <B> | --brands-local <file>] [--json]
//   In the skill: node infra-diagrams.mjs asset add …
//
// Copies the image unchanged (PNG, JPEG, WebP or SVG) to the private assets folder and records it as role <role> of
// brand <id> in brands.local.json (brand entry created when missing: "extern": false, status "uploaded by user").
//   --workspace <B>      <B>/assets/<brand>-<role>.<ext>, <B>/brands.local.json (folder B, upload what "upload" lists)
//   --brands-local <f>   <dir of f>/assets/…, <f>
//   neither              project: assets/local/… and brands.local.json (both gitignored);
//                        skill bundle: ./assets/… and ./brands.local.json in the working directory (render with
//                        --brands-local brands.local.json)
// --crop: the front area in pixels of the image (SVG: viewBox units), x0,y0 top left, x1,y1 bottom right. The file
// stays as it is; brands.local.json stores { "file", "crop" } and the engine crops at render time (engine/iso.mjs).
// Height follows the image: 2D devices and boxes with "fitFront" take its aspect ratio, rack devices with "fit" their
// rack units (19" front: about 10.86 : 1 per unit).
// Images stay private: only internal renders show them (--audience intern) until the brand is cleared ("extern": true).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON } from '../engine/scene.mjs';
import { rasterInfo, svgSize } from '../engine/iso.mjs';
import { manifest } from '../engine/files.mjs';
import { wsOpen, wsTargets } from '../engine/workspace.mjs';

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv.splice(i, 2)[1]; };
const flag = k => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true; };
const json = flag('--json');
const o = { brand: opt('--brand'), role: opt('--role'), name: opt('--name'), category: opt('--category'), crop: opt('--crop'),
  workspace: opt('--workspace'), brandsLocal: opt('--brands-local') };
const [cmd, image] = argv;

const USAGE = `usage: node tools/asset.mjs add <image> --brand <id> --role <role> [--name "<brand name>"] [--category <text>] [--crop x0,y0,x1,y1] [--workspace <B> | --brands-local <file>] [--json]
  roles: front-1u, front-2u (servers), front-storage-2u, front-backup-server, front-tape-library, front-switch-1u,
         front-switch-2u, front-ups-2u, front-patch-24, front (2D default), mark (logo)`;
const die = msg => {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 1));
  else console.error(msg);
  process.exit(1);
};
if (cmd !== 'add' || !image) die(USAGE);
if (!o.brand || !/^[a-z0-9][a-z0-9-]*$/.test(o.brand)) die('--brand <id>: lower-case letters, digits and "-" (e.g. "acme")');
if (!o.role || !/^[a-z0-9][a-z0-9-]*$/.test(o.role)) die('--role <role>: e.g. front-2u, front-1u, front, mark');
if (!fs.existsSync(image) || !fs.statSync(image).isFile()) die(`image not found: ${image}`);

// type by content: PNG, JPEG, WebP, or SVG (text with an <svg> element)
const buf = fs.readFileSync(image);
let type, size;
const head = buf.subarray(0, 4096).toString('utf8');
if (/<svg[\s>]/i.test(head) && !/^\x89PNG/.test(head)) {
  type = 'svg';
  try { size = svgSize(image); } catch (e) { die(e.message); }
} else {
  try { ({ type, size } = rasterInfo(image)); } catch (e) { die(e.message); }
}
const ext = { png: 'png', jpeg: 'jpg', webp: 'webp', svg: 'svg' }[type];

let crop = null;
if (o.crop) {
  crop = o.crop.split(/[\s,;]+/).filter(Boolean).map(Number);
  if (crop.length !== 4 || crop.some(v => !Number.isFinite(v))) die('--crop x0,y0,x1,y1: four numbers (top left, bottom right)');
  crop = crop.map(v => Math.round(v * 100) / 100);
  const [x0, y0, x1, y1] = crop;
  if (!(x1 > x0 && y1 > y0)) die(`--crop ${o.crop}: x1 must be greater than x0 and y1 greater than y0`);
  if (x0 < 0 || y0 < 0 || x1 > size[0] || y1 > size[1]) die(`--crop ${o.crop}: outside the image (${size[0]} x ${size[1]})`);
  if (crop.join() === `0,0,${size[0]},${size[1]}`) crop = null;   // whole image
}

// where brands.local.json and the image go
const bundle = fs.existsSync(path.join(ROOT, 'infra-diagrams-data.json'));
let ws = null, brandsFile, assetsDir;
if (o.workspace) {
  try { ws = wsOpen(o.workspace); } catch (e) { die(e.message); }
  brandsFile = ws.paths.brandsLocal;
  assetsDir = path.join(ws.dir, 'assets');
} else if (o.brandsLocal) {
  brandsFile = path.resolve(o.brandsLocal);
  assetsDir = path.join(path.dirname(brandsFile), path.dirname(brandsFile) === ROOT ? 'assets/local' : 'assets');
} else if (bundle) {
  brandsFile = path.resolve('brands.local.json');
  assetsDir = path.resolve('assets');
} else {
  brandsFile = path.join(ROOT, 'brands.local.json');
  assetsDir = path.join(ROOT, 'assets', 'local');
}
const inSkill = p => { const r = path.relative(ROOT, p); return !r.startsWith('..') && !path.isAbsolute(r); };
if (bundle && (inSkill(brandsFile) || inSkill(assetsDir))) {
  die(`not writing into the skill folder (${ROOT}): run from a working folder or use --workspace / --brands-local`);
}

let local = {};
if (fs.existsSync(brandsFile)) {
  try { local = JSON.parse(fs.readFileSync(brandsFile, 'utf8')); } catch (e) { die(`${brandsFile}: not valid JSON (${e.message})`); }
}
let known = {};
try { known = readJSON(path.join(ROOT, 'brands.json')); } catch { /* no brand list */ }

const target = path.join(assetsDir, `${o.brand}-${o.role}.${ext}`);
const rel = path.relative(path.dirname(brandsFile), target).split(path.sep).join('/');
const warnings = [];
const files = manifest();
// another file type for the same role: the old file stays (nothing is deleted), brands.local.json points to the new one
for (const e of ['png', 'jpg', 'webp', 'svg']) {
  const other = path.join(assetsDir, `${o.brand}-${o.role}.${e}`);
  if (e !== ext && fs.existsSync(other)) warnings.push(`${path.basename(other)} is no longer used (now ${path.basename(target)}); it can be removed by hand`);
}
files.write(target, buf, { role: 'image' });

const created = !local[o.brand];
const entry = { ...(local[o.brand] ?? {}) };
if (created) {
  if (!known[o.brand] || o.name) entry.name = o.name ?? o.brand.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  if (!known[o.brand]) entry.category = o.category ?? '';
  entry.extern = false;
  entry.status = 'uploaded by user';
} else {
  if (o.name) entry.name = o.name;
  if (o.category) entry.category = o.category;
}
entry.assets = { ...(entry.assets ?? {}), [o.role]: crop ? { file: rel, crop } : rel };
local[o.brand] = entry;
files.write(brandsFile, JSON.stringify(local, null, 1) + '\n', { role: 'brands-local' });

// what the image means for the drawing: aspect ratio of the used part, rack units of a 19" front
const [w, h] = crop ? [crop[2] - crop[0], crop[3] - crop[1]] : size;
const aspect = Math.round(w / h * 1000) / 1000, units = Math.max(1, Math.round(10.86 / aspect));
const want = o.role.match(/-(\d+)u$/)?.[1];
if (want && +want !== units) warnings.push(`role ${o.role} expects ${want} rack unit(s), the ${crop ? 'crop' : 'image'} looks like ${units} (aspect ${aspect}; a 19" front is about ${(10.86 / +want).toFixed(1)} : 1)`);
if (/^front/.test(o.role) && aspect < 1) warnings.push(`aspect ${aspect} is taller than wide: is the crop the device front?`);
if (buf.length > 2 * 1024 * 1024) warnings.push(`large image (${(buf.length / 1048576).toFixed(1)} MB): it is embedded in every SVG that uses it; a smaller export keeps the SVGs light`);
const effective = { ...(known[o.brand] ?? {}), ...entry };
if (effective.extern !== true) warnings.push(`brand "${o.brand}" is not cleared for extern: the image appears only with --audience intern (external renders show the name on a neutral front)`);

const next = ws ? `render <scene.json> --workspace ${JSON.stringify(o.workspace)} --audience intern --json`
  : o.brandsLocal ? `render <scene.json> --brands-local ${JSON.stringify(o.brandsLocal)} --audience intern --json`
  : bundle ? 'render <scene.json> --brands-local brands.local.json --audience intern --json'
  : 'node engine/render.mjs <scene.json> --audience intern';
// the device type whose front this role is: front-1u/front-2u = server-1u/-2u, front-<type> = <type>
const dev = o.role === 'front-1u' ? 'server-1u' : o.role === 'front-2u' ? 'server-2u'
  : fs.existsSync(path.join(ROOT, 'components', `${o.role.replace(/^front-/, '')}.json`)) ? o.role.replace(/^front-/, '') : 'server-2u';
const use = {
  rack: `{ "u": <unit>, "use": "${dev}", "brand": "${o.brand}", "label": "…" }`,
  '2d': `{ "brand": "${o.brand}", "asset": "${o.role}", "label": "…" }`,
  iso: `"components": { "${dev}": { "faces": { "front": { "brand": { "id": "${o.brand}"${o.role === `front-${dev}` || /^front-[12]u$/.test(o.role) ? '' : `, "asset": "${o.role}"`} } } } } }`,
};
const result = { ok: true, brand: o.brand, role: o.role, created, type, size, crop, aspect, units, file: target, ref: rel,
  brandsLocal: brandsFile, warnings, use, next, files: wsTargets(ws, files.list), upload: files.changed().map(f => f.path) };
if (json) console.log(JSON.stringify(result, null, 1));
else {
  for (const f of files.list) console.log(`${f.status.padEnd(9)} ${f.path}`);
  console.log(`${o.brand} / ${o.role}: ${type} ${size[0]} x ${size[1]}${crop ? `, crop ${crop.join(',')}` : ''} · aspect ${aspect} · about ${units} rack unit(s)`);
  for (const wn of warnings) console.log(`  note: ${wn}`);
  console.log(`  next: ${next}`);
}
