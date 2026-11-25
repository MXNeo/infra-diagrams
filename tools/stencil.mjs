// Visio stencils -> asset library, on demand and platform independent (Node only, no dependencies).
//
//   node tools/stencil.mjs search <stencil-ordner | stencil-index.json | Datei> "<suche>" [--view front|rear|other] [--json]
//   node tools/stencil.mjs extract <stencil-ordner | Datei> "<master>" [--lib <library>] [--vendor <hersteller>] [--slug x] [--png] [--stencil <name>] [--no-source] [--json]
//   node tools/stencil.mjs lib "<suche>" [--lib <library>] [--json]
//   node tools/stencil.mjs index <stencil-ordner> [--out <datei>] [--json]
//   node tools/stencil.mjs reindex [--lib <library>] [--rebuild] [--prune] [--json]
//   node tools/stencil.mjs catalog [<listing | ordner>] --workspace <B> [--partial] [--json]
// --workspace <B> (folder B, engine/workspace.mjs): library <B>/library, catalogue <B>/stencils/stencil-index.json,
// no source copy (unless --source or "keepSources"); search "<suche>" and extract "<master>" --stencils <A-kopie>
// then need no source argument. --stencils <dir>: local copies of files from folder A (same relative paths).
// The catalogue of a read-only folder A grows incrementally (tools/stencil-index.mjs): catalog records a listing
// (names, sizes, dates) as pending, search suggests pending files by name, index/extract read their masters.
//
// search reads only visio/masters/masters.xml of each stencil, or nothing at all when the folder has a
// stencil-index.json (index: the catalogue of all masters, built once; an agent downloads only that file, searches it
// and then downloads the one stencil it needs). Stencils are recognised by content: .vssx, a .vssx renamed to .zip
// (or anything else), ZIPs with stencils inside, also nested (tools/vssx.mjs).
// extract copies the stencil once to <library>/sources/<vendor>/ ("Visio-Source", not with --no-source), converts
// the master's device body (the largest EMF) with engine/emf.mjs to <library>/<vendor>/<slug>.svg, writes the entry
// next to it (<slug>.json, sidecar) and merges it into <library>/index.json (lock, re-read, temp file + rename).
// Same input -> same bytes: unchanged files are not rewritten; --json lists every file with created | updated |
// unchanged and "upload" (the files to copy back). In scenes the result is "lib:<vendor>/<slug>".
// Library: --lib, else env INFRA_DIAGRAMS_ASSET_LIBRARY (former name ISO_ASSET_LIBRARY), else <project>/asset-library.
//
// Licence: vendor stencils are licensed for creating diagrams only. Keep stencils, library and extracted images
// internal (SharePoint/OneDrive), never in a public repository.
import fs from 'node:fs';
import path from 'node:path';
import { stencils, stencilFiles, masters, body, viewOf, stencilUnits, slug } from './vssx.mjs';
import { emfToSvg } from '../engine/emf.mjs';
import { libraryDir, readIndex } from '../engine/library.mjs';
import { manifest, sha256 } from '../engine/files.mjs';
import { CAT_NAME, CAT_NOTE, CAT_SIDECARS, catRead, catEmpty, catText, catSidecarName, catListing, catSidecars, catMerge, catCounts } from './stencil-index.mjs';
import { wsOpen, wsTargets } from '../engine/workspace.mjs';

const LICENCE = 'Herstellermaterial aus einem Visio-Stencil: es gilt die Lizenz des Herstellers (häufig nur zum Erstellen von Diagrammen, keine Weitergabe, keine öffentliche Nutzung). Nicht in öffentliche Repositories.';
const INDEX_NAME = CAT_NAME;

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv.splice(i, 2)[1]; };
const flag = k => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true; };
const json = flag('--json'), png = flag('--png'), noSourceFlag = flag('--no-source'), rebuild = flag('--rebuild'), prune = flag('--prune');
const partial = flag('--partial'), sourceFlag = flag('--source');
const libOpt = opt('--lib'), vendorOpt = opt('--vendor'), slugOpt = opt('--slug'), viewOpt = opt('--view'), stencilOpt = opt('--stencil'), outOpt = opt('--out');
const wsOpt = opt('--workspace'), stencilsOpt = opt('--stencils'), catalogOpt = opt('--catalog'), maxOpt = opt('--max');
const [cmd, ...rest] = argv;

const USAGE = `usage:
  node tools/stencil.mjs search <stencil-ordner | stencil-index.json | datei> "<suche>" [--view front|rear|other] [--json]
  node tools/stencil.mjs extract <stencil-ordner | datei> "<master>" [--lib <library>] [--vendor <id>] [--slug <name>] [--stencil <name>] [--no-source] [--png] [--json]
  node tools/stencil.mjs lib "<suche>" [--lib <library>] [--json]
  node tools/stencil.mjs index <stencil-ordner> [--out <datei>] [--json]
  node tools/stencil.mjs reindex [--lib <library>] [--rebuild] [--prune] [--json]
  node tools/stencil.mjs catalog [<listing.json|.txt | ordner>] --workspace <B> | --catalog <datei> [--partial] [--json]
Workspace (Ordner B): --workspace <B> statt --lib; search "<suche>", extract "<master>" --stencils <lokale Kopie von A>,
  index <datei|ordner> --workspace <B> (Master geholter Stencils in den Katalog)`;
const die = msg => {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 1));
  else console.error(msg);
  process.exit(1);
};
const warnings = [];
const warn = m => { warnings.push(m); if (!json) console.error(`Hinweis: ${m}`); };
const mb = n => `${(n / 1048576).toFixed(1)} MB`;

// --workspace <B>: library, stencil catalogue and defaults from <B>/infra-diagrams.json (engine/workspace.mjs)
let ws = null;
if (wsOpt) { try { ws = wsOpen(wsOpt); } catch (e) { die(e.message); } }
const lib = libOpt ? path.resolve(libOpt) : ws ? ws.paths.library : libraryDir();
// catalogue of folder A kept elsewhere (workspace): merged incrementally instead of rebuilt from one folder
const catPath = catalogOpt ? path.resolve(catalogOpt) : ws ? ws.paths.stencilIndex : null;
// local copies of files from folder A (same relative paths as in A)
const stencilsRoot = stencilsOpt ? path.resolve(stencilsOpt) : null;
const noSource = noSourceFlag || (ws && !sourceFlag && !ws.config.defaults?.keepSources);
const withTo = list => wsTargets(ws, list);

// query words: all must occur in "<stencil> <master>"; whole-word hits rank first
const norm = s => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
function match(query, ...fields) {
  const words = norm(query).split(' ').filter(w => w && w !== '*');
  const hay = ` ${norm(fields.join(' '))} `;
  if (!words.every(w => hay.includes(w))) return 0;
  return 1 + words.filter(w => hay.includes(` ${w} `)).length;
}

const vendorOf = name => vendorOpt ?? slug(name.split(/[-_ ]/)[0]);
const rel = (dir, f) => path.relative(dir, f).replace(/\\/g, '/');

// ---------- stencil catalogue (stencil-index.json) ----------
// { format, note, files: [{ file, bytes, mtimeMs, sha256, stencils: [{ inner, name, bytes, masters: ["<NameU>", …] }] }] }
// file: path relative to the stencil folder. Deterministic (no timestamps of its own): rebuilt without changes it
// stays byte-identical. Views and vendors are derived from the names when read.
// With --workspace (or --catalog <datei>) the catalogue lives in folder B and grows incrementally
// (tools/stencil-index.mjs): "catalog <listing>" records folder A as pending, "index"/"extract" add the masters.

const readCatalogue = catRead;

// catalogue records of the stencils of one file: [{ inner?, name, bytes?, masters }]
const stencilRecords = list => list.map(s => ({ ...(s.inner ? { inner: s.inner } : {}), name: s.name, ...(s.inner ? { bytes: s.bytes().length } : {}), masters: masters(s.zip).map(m => m.name) }));

// one catalogue record of a stencil file (reads the file)
function catalogueEntry(dir, r) {
  const f = path.join(dir, r), st = fs.statSync(f), buf = fs.readFileSync(f);
  const list = stencils(f, warn);
  return { file: r, bytes: st.size, mtimeMs: Math.round(st.mtimeMs), sha256: sha256(buf), stencils: stencilRecords(list) };
}

// catalogue of a folder: reuses records whose size and mtime (or, after a copy, sha256) are unchanged
function buildCatalogue(dir, old) {
  const prev = new Map((old?.files ?? []).map(e => [e.file, e]));
  const files = [];
  for (const r of stencilFiles(dir)) {
    const f = path.join(dir, r), st = fs.statSync(f), p = prev.get(r);
    if (p && p.bytes === st.size && p.mtimeMs === Math.round(st.mtimeMs)) { files.push(p); continue; }
    if (p && p.bytes === st.size && p.sha256 === sha256(fs.readFileSync(f))) { files.push({ ...p, mtimeMs: Math.round(st.mtimeMs) }); continue; }
    try {
      const e = catalogueEntry(dir, r);
      if (e.stencils.length) files.push(e);
    } catch (e) { warn(e.message); }
  }
  return { format: catEmpty().format, note: CAT_NOTE, files };
}

const readCat = () => {
  if (!fs.existsSync(catPath)) return catEmpty();
  try { return readCatalogue(catPath); } catch (e) { return die(`${e.message}; wird nicht überschrieben (Datei prüfen oder aus Ordner B neu holen)`); }
};

// path of a local stencil file relative to folder A: below --stencils (or root), else the catalogue entry with the
// same name (and size), else its name
function relInA(f, root) {
  const base = root ?? stencilsRoot;
  if (base) {
    const r = path.relative(base, f);
    if (r && !r.startsWith('..') && !path.isAbsolute(r)) return r.split(path.sep).join('/');
  }
  const name = path.basename(f), size = fs.statSync(f).size;
  const same = readCat().files.filter(e => path.posix.basename(e.file) === name);
  return (same.find(e => e.bytes === size) ?? same[0])?.file ?? name;
}

// fresh catalogue entry of a local stencil file (list: its stencils, already opened); date from the listing when
// the size matches (the local mtime is only the download time and stays out)
function freshEntry(f, list, r) {
  const buf = fs.readFileSync(f), known = readCat().files.find(e => e.file === r);
  const modified = known && known.bytes === buf.length ? known.modified : undefined;
  return { file: r, bytes: buf.length, ...(modified ? { modified } : {}), sha256: sha256(buf), stencils: stencilRecords(list) };
}

// merge listing and/or indexed entries into the catalogue: lock, re-read, sidecars, write only if changed
function updateCatalogue(files, { listing = null, indexed = [] } = {}) {
  const dir = path.dirname(catPath);
  let result;
  withLock(() => {
    const cat = readCat();
    for (const e of indexed) files.write(path.join(dir, CAT_SIDECARS, catSidecarName(e.file)), catText(e), { role: 'stencil-sidecar' });
    const sides = catSidecars(dir, warn).filter(x => !indexed.some(e => e.file === x.file));
    result = catMerge(cat, { listing, partial, indexed: [...sides, ...indexed.map(e => ({ ...e, fresh: true }))] });
    files.write(catPath, catText(result.cat), { role: 'stencil-index' });
  }, dir);
  return result;
}

function catalogReport(files, r, extra = {}) {
  const counts = catCounts(r.cat);
  if (json) return console.log(JSON.stringify({ ok: true, index: catPath, ...counts, changes: r.report, ...extra, files: withTo(files.list), upload: files.changed().map(f => f.path), warnings }, null, 1));
  console.log(`${catPath}: ${counts.files} Dateien (${counts.indexed} indiziert, ${counts.pending} offen, ${counts.stale} veraltet, ${counts.removed} entfernt), ${counts.masters} Master`);
  for (const [k, t] of [['added', 'neu (noch nicht indiziert)'], ['changed', 'geändert'], ['removed', 'nicht mehr in A'], ['indexed', 'indiziert'], ['restored', 'aus Sidecars übernommen']]) {
    if (r.report[k].length) console.log(`  ${t}: ${r.report[k].join(', ')}`);
  }
  const changed = files.changed();
  console.log(changed.length ? `  hochladen: ${changed.map(f => f.path).join(', ')}` : '  unverändert');
}

// catalog [<listing | ordner>]: record the files of folder A (pending, stale, removed) and merge the sidecars
function catalogCmd(src) {
  if (!catPath) die('catalog braucht --workspace <ordner-B> oder --catalog <stencil-index.json>');
  let listing = null, skipped = [];
  if (src) {
    if (!fs.existsSync(src)) die(`nicht gefunden: ${src}`);
    try { ({ items: listing, skipped } = catListing(src, warn)); } catch (e) { die(e.message); }
  }
  const files = manifest();
  const r = updateCatalogue(files, { listing });
  catalogReport(files, r, { listed: listing?.length ?? 0, skipped });
}

function indexCmd(dir) {
  if (catPath) return indexMerge(dir);
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) die(USAGE);
  const out = outOpt ? path.resolve(outOpt) : path.join(dir, INDEX_NAME);
  let old = null;
  try { if (fs.existsSync(out)) old = readCatalogue(out); } catch (e) { warn(`${e.message}; wird neu aufgebaut`); }
  const cat = buildCatalogue(dir, old);
  const files = manifest();
  files.write(out, JSON.stringify(cat, null, 1) + '\n', { role: 'stencil-index' });
  const n = cat.files.reduce((a, f) => a + f.stencils.reduce((b, s) => b + s.masters.length, 0), 0);
  if (json) return console.log(JSON.stringify({ ok: true, index: out, stencils: cat.files.reduce((a, f) => a + f.stencils.length, 0), masters: n, files: files.list, upload: files.changed().map(f => f.path), warnings }, null, 1));
  for (const f of cat.files) console.log(`${f.file}  (${mb(f.bytes)})  ${f.stencils.map(s => `${s.name}: ${s.masters.length} Master`).join(', ')}`);
  console.log(`\n${n} Master -> ${out} (${files.list[0].status})`);
}

// index <datei | ordner> --workspace: read the masters of the downloaded files into the catalogue of folder B
function indexMerge(src) {
  if (!src || !fs.existsSync(src)) die(src ? `nicht gefunden: ${src}` : USAGE);
  const root = fs.statSync(src).isDirectory() ? (stencilsRoot ?? path.resolve(src)) : stencilsRoot;
  const byFile = new Map();
  for (const s of stencils(src, warn)) { if (!byFile.has(s.file)) byFile.set(s.file, []); byFile.get(s.file).push(s); }
  if (!byFile.size) die(`keine Stencils in ${src}`);
  const indexed = [...byFile].map(([f, list]) => freshEntry(f, list, relInA(path.resolve(f), root)));
  const files = manifest();
  catalogReport(files, updateCatalogue(files, { indexed }));
}

// everything searchable at src: [{ name, file (relative to dir), inner, local, bytes, masters: [names], zip?, status? }]
// pendingFiles: catalogue files without masters yet (pending) or changed since (stale), matched by name
let pendingFiles = [];
function sources(src) {
  if (!src || !fs.existsSync(src)) die(src ? `nicht gefunden: ${src}` : USAGE);
  const st = fs.statSync(src);
  // a catalogue file: search without any stencil
  if (st.isFile() && /\.json$/i.test(src)) {
    const dir = stencilsRoot ?? path.dirname(src), cat = readCatalogue(src);
    const live = cat.files.filter(f => f.status !== 'removed');
    pendingFiles = live.filter(f => f.status === 'pending' || f.status === 'stale').map(f => ({ ...f, local: fs.existsSync(path.join(dir, f.file)) }));
    return live.flatMap(f => (f.stencils ?? []).map(s => ({ name: s.name, file: f.file, inner: s.inner, bytes: f.bytes, local: fs.existsSync(path.join(dir, f.file)), masters: s.masters, ...(f.status ? { status: f.status } : {}) })));
  }
  if (st.isFile()) {
    return stencils(src, warn).map(s => ({ name: s.name, file: path.basename(src), inner: s.inner, bytes: st.size, local: true, masters: masters(s.zip).map(m => m.name), zip: s.zip }));
  }
  // folder: catalogue for files it knows unchanged, the rest read live; catalogued files that are not here stay
  // searchable (the agent fetched only the catalogue)
  const idxFile = path.join(src, INDEX_NAME);
  let cat = null;
  if (fs.existsSync(idxFile)) { try { cat = readCatalogue(idxFile); } catch (e) { warn(e.message); } }
  const known = new Map((cat?.files ?? []).filter(f => f.stencils && f.status !== 'removed').map(f => [f.file, f]));
  const out = [], here = new Set(stencilFiles(src));
  for (const r of here) {
    const f = path.join(src, r), s0 = fs.statSync(f), k = known.get(r);
    if (k && k.bytes === s0.size && k.mtimeMs === Math.round(s0.mtimeMs)) {
      out.push(...k.stencils.map(s => ({ name: s.name, file: r, inner: s.inner, bytes: k.bytes, local: true, masters: s.masters })));
      continue;
    }
    if (k) warn(`${r} hat sich seit dem Katalog geändert (neu bauen: node tools/stencil.mjs index ${JSON.stringify(src)})`);
    try {
      out.push(...stencils(f, warn).map(s => ({ name: s.name, file: r, inner: s.inner, bytes: s0.size, local: true, masters: masters(s.zip).map(m => m.name), zip: s.zip })));
    } catch (e) { warn(e.message); }
  }
  for (const [r, k] of known) if (!here.has(r)) out.push(...k.stencils.map(s => ({ name: s.name, file: r, inner: s.inner, bytes: k.bytes, local: false, masters: s.masters })));
  return out;
}

// catalogue files not indexed yet (or changed) whose path shares a word with the query (vendor, product family)
function fileCandidates(query) {
  const words = norm(query).split(' ').filter(w => w.length >= 3 || /\d/.test(w));
  const max = +(maxOpt ?? 5) || 5;
  return pendingFiles.map(f => ({ f, score: words.filter(w => norm(f.file.replace(/\.[^./]+$/, '')).includes(w)).length }))
    .filter(c => c.score).sort((a, b) => b.score - a.score || (a.f.file < b.f.file ? -1 : 1)).slice(0, max)
    .map(({ f }) => ({ master: null, view: null, stencil: path.posix.basename(f.file).replace(/\.[^.]+$/, ''), file: f.file, download: f.file, bytes: f.bytes, local: f.local, status: f.status }));
}

function search(src0, query0) {
  // with --workspace (or --catalog) the catalogue in folder B is the default source: search "<suche>"
  const [src, query] = query0 == null && catPath ? [catPath, src0] : [src0, query0];
  if (!src || query == null) die(USAGE);
  const hits = [];
  for (const s of sources(src)) for (const m of s.masters) {
    const score = match(query, s.name, m), view = viewOf(m);
    if (score && (!viewOpt || view === viewOpt)) {
      hits.push({ master: m, view, stencil: s.name, file: s.file + (s.inner ? `!${s.inner}` : ''), download: s.file, bytes: s.bytes, local: s.local, ...(s.status ? { status: s.status } : {}), score });
    }
  }
  hits.sort((a, b) => b.score - a.score || a.stencil.localeCompare(b.stencil) || a.master.localeCompare(b.master, 'en', { numeric: true }));
  // files of folder A without masters yet (or changed): download, index, search again; after the master hits
  const todo = fileCandidates(query);
  if (json) return console.log(JSON.stringify([...hits.map(({ score, ...h }) => h), ...todo], null, 1));
  if (!hits.length && !todo.length) {
    const open = pendingFiles.length ? ` ${pendingFiles.length} Dateien aus Ordner A sind noch nicht indiziert; mit Hersteller oder Produktfamilie im Suchtext (z. B. "<hersteller> <modell>") werden passende vorgeschlagen.` : '';
    return console.log(`keine Treffer für "${query}".${open}`);
  }
  if (hits.length) {
    const w = Math.max(...hits.map(h => h.master.length));
    for (const h of hits) console.log(`${h.master.padEnd(w)}  ${h.view.padEnd(5)}  ${h.file}${h.local ? '' : `  (nicht lokal, ${mb(h.bytes)})`}${h.status === 'stale' ? '  (veraltet: neu indizieren)' : ''}`);
  }
  for (const h of todo) console.log(`noch nicht indiziert: ${h.file}${h.bytes != null ? ` (${mb(h.bytes)})` : ''}${h.status === 'stale' ? ', geändert' : ''}${h.local ? '' : ', holen'}, dann: stencil index <datei> --workspace <B>`);
  if (!hits.length) return;
  const top = hits[0];
  console.log(`\n${hits.length} Treffer. Holen: node tools/stencil.mjs extract ${top.local ? JSON.stringify(src.endsWith('.json') ? (stencilsRoot ?? path.dirname(src)) : src) : `<${top.download}>`} "${top.master}" --lib <library>`);
  if (!top.local) console.log(`Vorher die Datei ${top.download} (${mb(top.bytes)}) aus dem Stencil-Ordner holen.`);
}

// ---------- library ----------

const INDEX = () => path.join(lib, 'index.json');

// index.json as it is on disk now (no cache): flat map, also from tools/stencil_import.py ({ items })
function readFresh() {
  if (!fs.existsSync(INDEX())) return {};
  const raw = JSON.parse(fs.readFileSync(INDEX(), 'utf8'));
  return raw.items ?? raw;
}

const sortKeys = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const indexText = index => JSON.stringify(sortKeys(index), null, 1) + '\n';
const entryText = e => JSON.stringify(e, null, 1) + '\n';

// sidecar entries <lib>/<vendor>/<slug>.json (sources/ left out)
function sidecars() {
  const out = {};
  if (!fs.existsSync(lib)) return out;
  for (const d of fs.readdirSync(lib, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name === 'sources' || d.name.startsWith('.')) continue;
    for (const f of fs.readdirSync(path.join(lib, d.name))) {
      if (!f.endsWith('.json')) continue;
      try {
        const e = JSON.parse(fs.readFileSync(path.join(lib, d.name, f), 'utf8'));
        if (e && typeof e.file === 'string') out[`${d.name}/${f.slice(0, -5)}`] = e;
      } catch (e) { warn(`${d.name}/${f}: ${e.message}`); }
    }
  }
  return out;
}

// one writer at a time for index.json in this folder (a lock directory, stale after 60 s)
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function withLock(fn, dir = lib) {
  fs.mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, '.index.lock'), t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 60000) { fs.rmSync(lock, { recursive: true, force: true }); continue; } } catch { continue; }
      if (Date.now() - t0 > 20000) die(`${path.basename(dir)}: Index ist gesperrt (${lock}). Läuft noch ein extract? Sonst den Ordner löschen.`);
      sleep(100);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

async function extract(src1, name1) {
  // with --stencils (local copy of folder A) the source may be left out: extract "<master>" --stencils <dir>
  const [src0, name] = name1 == null && (stencilsRoot || catPath) ? [stencilsRoot, src1] : [src1, name1];
  if (!name) die(USAGE);
  // in the catalogue, but the stencil file is not here: name the file to fetch
  const notLocal = idx => {
    if (!idx || !fs.existsSync(idx)) return;
    const root = stencilsRoot ?? (src0 && fs.existsSync(src0) && fs.statSync(src0).isDirectory() ? src0 : path.dirname(idx));
    for (const f of readCatalogue(idx).files) for (const s of f.stencils ?? []) {
      if (f.status !== 'removed' && s.masters.some(x => x.toLowerCase() === name.toLowerCase()) && !fs.existsSync(path.join(root, f.file))) {
        die(`Master "${name}" steht in ${f.file}${s.inner ? `!${s.inner}` : ''} (${mb(f.bytes)}), die Datei ist nicht lokal. ` +
          (catPath ? `Aus Ordner A nach <A-kopie>/${f.file} holen, dann: node tools/stencil.mjs extract "${name}" --stencils <A-kopie> --workspace <B>`
            : `Holen und dann: node tools/stencil.mjs extract <ordner>/${f.file} "${name}" --lib <library>`));
      }
    }
  };
  if (!src0 || !fs.existsSync(src0)) {
    notLocal(catPath);
    die(src0 ? `nicht gefunden: ${src0}` : catPath ? `Master "${name}" steht in keinem indizierten Stencil des Katalogs (${catPath}). Suchen: node tools/stencil.mjs search "${name}" --workspace <B>` : USAGE);
  }
  // a catalogue as source: its folder
  const src = fs.statSync(src0).isFile() && /\.json$/i.test(src0) ? path.dirname(src0) : src0;
  const found = [];
  const srcIsDir = fs.statSync(src).isDirectory();
  const all = stencils(src, warn);
  for (const s of all) {
    if (stencilOpt && s.name !== stencilOpt) continue;
    const ms = masters(s.zip);
    const m = ms.find(x => x.name === name) ?? ms.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (m) found.push({ s, m });
  }
  if (!found.length) {
    notLocal(catPath ?? (srcIsDir && path.join(src, INDEX_NAME)));
    die(`Master "${name}" nicht gefunden. Suchen: node tools/stencil.mjs search ${JSON.stringify(src)} "${name}"`);
  }
  if (found.length > 1) warn(`"${name}" steht in ${found.length} Stencils (${found.map(f => f.s.name).join(', ')}), genommen: ${found[0].s.name} (anderer mit --stencil <name>)`);
  const { s, m } = found[0];
  const vendor = vendorOf(s.name), key = `${vendor}/${slugOpt ?? slug(m.name)}`;
  const p = body(s.zip, m);
  if (!p) die(`Master "${m.name}" hat kein Bild (nur Text/Geometrie in Visio-Shapes, nicht unterstützt)`);
  if (!/\.emf$/i.test(p)) die(`Master "${m.name}": Bildformat ${path.extname(p)} wird noch nicht umgewandelt (nur EMF)`);
  const files = manifest();
  const bytes = s.bytes();
  const origin = path.basename(s.file) + (s.inner ? `!${s.inner}` : '');

  // 1. source stencil once to <library>/sources/<vendor>/ (the stencil itself, also when it came inside a .zip)
  let stencilRef = null;
  if (!noSource) {
    const srcFile = path.join(lib, 'sources', vendor, `${s.name}.vssx`);
    files.write(srcFile, bytes, { role: 'source' });
    stencilRef = rel(lib, srcFile);
  }

  // 2. convert the device body
  const r = emfToSvg(s.zip.read(p));
  const file = `${key}.svg`;
  files.write(path.join(lib, file), r.svg, { role: 'svg' });
  const view = viewOf(m.name), aspect = +(r.width / r.height).toFixed(4);
  // rack units: from the name ("2U … Bezel"), else from the aspect ratio of a 19" front/rear (vssx.mjs stencilUnits)
  const u = stencilUnits(m.name, view, aspect);
  const entry = {
    vendor, name: m.name, view, u, file, size: [r.width, r.height], aspect, sha256: sha256(r.svg),
    source: { stencil: stencilRef, origin, master: m.name, media: p, sha256: sha256(bytes) },
    licence: LICENCE,
    ...(r.warnings.length ? { warnings: r.warnings } : {}),
  };

  // 3. optional PNG for consumers without SVG support (headless Chrome/Edge, else rsvg-convert/cairosvg)
  if (png) {
    const { shot, page, svgToPng, pngBackend } = await import('../engine/shot.mjs');
    const { watch } = await import('../engine/files.mjs');
    const W = 1600, H = Math.round(W / aspect), out = path.join(lib, `${key}.png`), done = watch(out);
    const b = pngBackend();
    if (!b.name) warn(`kein PNG: ${b.reason}`);
    else {
      if (b.name === 'chrome') shot(page(`<img src="data:image/svg+xml;base64,${Buffer.from(r.svg).toString('base64')}" width="${W}" height="${H}" style="display:block">`), out, W, H, { transparent: true });
      else svgToPng(r.svg, out, W, H, { scale: W / r.width, transparent: true });
      files.list.push({ path: path.resolve(out), role: 'png', ...done() });
      entry.png = `${key}.png`;
    }
  }

  // 4. the entry next to the image (sidecar) and merged into index.json: lock, re-read, write only if changed
  files.write(path.join(lib, `${key}.json`), entryText(entry), { role: 'sidecar' });
  withLock(() => {
    const index = readFresh();
    index[key] = entry;
    files.write(INDEX(), indexText(index), { role: 'index' });
  });

  // 5. workspace: the stencil file was read anyway, its masters go into the catalogue of folder A
  let catalogue = null;
  if (catPath) {
    const f = path.resolve(s.file), r = updateCatalogue(files, { indexed: [freshEntry(f, all.filter(x => x.file === s.file), relInA(f, srcIsDir ? (stencilsRoot ?? path.resolve(src)) : null))] });
    catalogue = { index: catPath, ...catCounts(r.cat) };
  }

  if (json) return console.log(JSON.stringify({ ok: true, ref: `lib:${key}`, ...entry, ...(catalogue ? { catalogue } : {}), files: withTo(files.list), upload: files.changed().map(f => f.path), warnings }, null, 1));
  console.log(`lib:${key}\n  ${m.name} (${view}${u ? `, ${u} HE` : ''}, ${r.width} x ${r.height}, ${Math.round(r.svg.length / 1024)} KB)\n  -> ${path.join(lib, file)}`);
  if (entry.png) console.log(`  -> ${path.join(lib, entry.png)}`);
  console.log(`  Quelle: ${stencilRef ? path.join(lib, stencilRef) : origin}`);
  for (const w of r.warnings) console.log(`  Warnung: ${w}`);
  const changed = files.changed();
  console.log(changed.length ? `  geändert: ${changed.map(f => rel(lib, f.path)).join(', ')}` : '  unverändert (alles schon in der Library)');
}

// rebuild index.json: current index.json (unless --rebuild) + every sidecar; sidecars win
function reindex() {
  if (prune && ws) die('--prune ist im Workspace abgeschaltet: lokal liegen nur die geholten Library-Dateien, in Ordner B wird nichts gelöscht.');
  const files = manifest();
  let report;
  withLock(() => {
    let index = {};
    if (!rebuild) { try { index = readFresh(); } catch (e) { warn(`index.json unlesbar (${e.message}), wird aus den Sidecars neu aufgebaut`); } }
    const side = sidecars();
    const added = Object.keys(side).filter(k => !index[k]);
    const merged = { ...index, ...side };
    const missing = Object.keys(merged).filter(k => !fs.existsSync(path.resolve(lib, merged[k].file)));
    if (prune) for (const k of missing) delete merged[k];
    files.write(INDEX(), indexText(merged), { role: 'index' });
    report = { entries: Object.keys(merged).length, sidecars: Object.keys(side).length, added, missing, pruned: prune ? missing : [] };
  });
  if (json) return console.log(JSON.stringify({ ok: true, index: INDEX(), ...report, files: withTo(files.list), upload: files.changed().map(f => f.path), warnings }, null, 1));
  console.log(`${INDEX()}: ${report.entries} Einträge (${report.sidecars} Sidecars), ${files.list[0].status}`);
  if (report.added.length) console.log(`  ergänzt: ${report.added.join(', ')}`);
  if (report.missing.length) console.log(`  ${prune ? 'entfernt' : 'Datei fehlt (mit --prune entfernen)'}: ${report.missing.join(', ')}`);
}

function libSearch(query) {
  if (query == null) die(USAGE);
  const index = readIndex(lib), side = sidecars();
  if (!index && !Object.keys(side).length) die(`keine Library in ${lib} (index.json fehlt). Anlegen mit: node tools/stencil.mjs extract <stencil> "<master>" --lib ${JSON.stringify(lib)}`);
  const all = { ...side, ...(index ?? {}) };
  const hits = Object.entries(all).map(([k, e]) => ({ ref: `lib:${k}`, ...e, score: match(query, k, e.vendor ?? '', e.name ?? '', e.view ?? '') }))
    .filter(h => h.score).sort((a, b) => b.score - a.score || a.ref.localeCompare(b.ref, 'en', { numeric: true }));
  if (json) return console.log(JSON.stringify(hits.map(({ score, ...h }) => h), null, 1));
  if (!hits.length) return console.log(`keine Treffer für "${query}" in ${lib}. Aus den Stencils holen: node tools/stencil.mjs search <stencil-ordner> "${query}"`);
  const w = Math.max(...hits.map(h => h.ref.length));
  for (const h of hits) console.log(`${h.ref.padEnd(w)}  ${String(h.view ?? '').padEnd(5)}  ${h.u ? `${h.u} HE` : '    '}  ${h.name}`);
}

if (cmd === 'search') search(rest[0], rest[1]);
else if (cmd === 'extract') await extract(rest[0], rest[1]);
else if (cmd === 'lib') libSearch(rest[0]);
else if (cmd === 'index') indexCmd(rest[0]);
else if (cmd === 'reindex') reindex();
else if (cmd === 'catalog') catalogCmd(rest[0]);
else die(USAGE);
