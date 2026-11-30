// Standalone editor file: ONE self-contained HTML page per diagram that runs completely in the browser (double-click,
// no server, no Node, no network). It holds the editor UI (tools/edit.html), the engine for the browser
// (tools/browser-build.mjs), the project data (components, designs, tokens, brands) plus only the images this model
// actually uses (as found by a trial render with the chosen audience), and the model itself.
//   node tools/edit.mjs --standalone <model.json> [--out <file>.editor.html] [--audience intern|extern]
//   node infra-diagrams.mjs editor <model.json> [--out …] [--audience …]            (skill bundle)
// Output: <model dir>/<name>.editor.html by default; one JSON line on stdout: { ok, file, bytes, audience, images }.
// Deterministic: the same model, project data and audience give the same file.
// In the page, "Save" writes a new copy of the page with the edited model embedded (File System Access API in
// Chrome/Edge, else a download), "Save model" the model JSON; "SVG" / "PNG" export the current view.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brands } from '../engine/scene.mjs';
import { libraryDir } from '../engine/library.mjs';
import { editorRender } from './editor-core.mjs';
import { slug } from './vssx.mjs';
import { applyLanguage } from '../engine/workspace.mjs';
import { stripSources } from '../engine/power.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toPosix = p => p.split(path.sep).join('/');
const inside = (dir, f) => { const r = path.relative(dir, f); return r && !r.startsWith('..') && !path.isAbsolute(r) ? toPosix(r) : null; };
const jsonInHtml = v => JSON.stringify(v).replace(/</g, '\\u003c');   // never "</script>" inside a script element
const MARK = '<!--infra-standalone-->';

// runtime: the browser engine source, or a function returning it; default: editor/runtime.js of the skill data
function runtimeSource(runtime) {
  if (typeof runtime === 'function') return runtime();
  if (typeof runtime === 'string') return runtime;
  const f = path.join(ROOT, 'editor', 'runtime.js');
  if (!fs.existsSync(f)) throw new Error('editor/runtime.js missing: in the project use node tools/edit.mjs --standalone, the skill bundle has it built in');
  return fs.readFileSync(f, 'utf8');
}

// a JSON script block of a page, or null
const jsonBlock = (html, id) => {
  const all = [...html.matchAll(new RegExp(`<script type="application\\/json" id="${id}">([\\s\\S]*?)<\\/script>`, 'g'))];
  for (const m of all) { try { return JSON.parse(m[1]); } catch { /* a block opening quoted inside page code */ } }
  if (all.length) JSON.parse(all[0][1]);   // none is JSON: report the first one's error
  return null;
};
// the model inside an editor file saved from the browser: { file, editorFile, audience, doc }. A whiteboard page
// (tools/make-whiteboard.mjs) holds the drawing ("wb-doc") and the environment model derived from it
// ("wb-model", written on every save): { whiteboard: true, doc: { model } }
export function editorBoot(html) {
  const m = html.match(/<script id="infra-model" type="application\/json">([\s\S]*?)<\/script>/);
  if (m) return JSON.parse(m[1]);
  const wb = jsonBlock(html, 'wb-model');
  if (wb) {
    if (!wb.model) throw new Error('whiteboard page without a derived model yet: open it in the browser and save it once');
    return { whiteboard: true, doc: wb };
  }
  throw new Error('not a standalone editor file (no embedded model)');
}
// read a model file, or the model embedded in an editor file or whiteboard page (.html)
function readModel(file) {
  const s = fs.readFileSync(file, 'utf8');
  if (!/\.html?$/i.test(file)) return { doc: JSON.parse(s), name: path.basename(file) };
  const b = editorBoot(s);
  return { doc: b.doc, name: b.file ?? path.basename(file).replace(/(\.editor|\.whiteboard)?\.html?$/i, '.model.json'), audience: b.audience, whiteboard: !!b.whiteboard, html: s };
}

// device fronts of a whiteboard model that live inside the page: images pasted and used as devices ("lib:own/<id>",
// "lib:own-internal/<id>", data in the drawing's assets) and library fronts embedded in the page's engine data.
// They are written as a small asset library <dir> (index.json + files) that the model then names ("library"), so the
// CLI renders the same fronts (tools/model.mjs passes it to the scenes).
function whiteboardAssets(html, model, dir) {
  const refs = [...new Set((model.devices ?? []).map(d => d.asset).filter(a => typeof a === 'string' && /^lib:[\w.-]+\/[\w.-]+$/.test(a)))].sort();
  if (!refs.length) return 0;
  const drawing = jsonBlock(html, 'wb-doc') ?? {}, eng = jsonBlock(html, 'wb-engine-data') ?? { text: {}, base64: {} };
  const engIndex = eng.text?.['asset-library/index.json'] ? JSON.parse(eng.text['asset-library/index.json']) : {};
  const index = {}, files = [];
  for (const ref of refs) {
    const key = ref.slice(4), [vendor, id] = key.split('/');
    if (vendor === 'own' || vendor === 'own-internal') {
      const m = /^data:image\/([\w.+-]+)(;base64)?,(.*)$/s.exec(drawing.assets?.[id] ?? '');
      if (!m) continue;
      const ext = m[1] === 'svg+xml' ? 'svg' : m[1] === 'jpeg' ? 'jpg' : m[1];
      const buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
      const el = [...(drawing.elements ?? []), ...(drawing.pdus ?? [])].find(e => e.img === id) ?? {};
      const [w, h] = [el.nw ?? el.w ?? 3, el.nh ?? el.h ?? 1];
      files.push([`${vendor}/${id}.${ext}`, buf]);
      index[key] = { vendor, name: String(el.label ?? id).trim(), view: 'front', u: el.sem?.uh ?? Math.max(1, Math.min(8, Math.round(10.86 / (w / h)))), file: `${vendor}/${id}.${ext}`, size: [w, h], aspect: w / h };
    } else if (engIndex[key]) {
      const e = engIndex[key], k = `asset-library/${e.file}`;
      const buf = eng.text[k] != null ? Buffer.from(eng.text[k], 'utf8') : eng.base64[k] != null ? Buffer.from(eng.base64[k], 'base64') : null;
      if (!buf) continue;
      files.push([e.file, buf]); index[key] = e;
    }
  }
  if (!files.length) return 0;
  for (const [f, buf] of files) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), buf); }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  return files.length;
}

// <file>.editor.html (or --out) -> the model as JSON (pretty, as the local editor saves it): the next session renders from it.
// A whiteboard page gives its derived model; fronts that live only in the page go to <model stem>.assets/ (see above).
export function extractModel(htmlFile, { out, stencils, lib } = {}) {
  const file = path.resolve(htmlFile), { doc, name, whiteboard, html } = readModel(file);
  const target = path.resolve(out ?? path.join(path.dirname(file), name));
  let assets = 0, dir = null, fronts = null;
  if (whiteboard) {
    dir = target.replace(/(\.model)?\.json$/i, '') + '.assets';
    fs.rmSync(dir, { recursive: true, force: true });
    assets = whiteboardAssets(html, doc.model, dir);
    fronts = stencilFronts(html, doc.model, { stencils, lib });
    if (assets) doc.model = { ...doc.model, library: path.basename(dir) }; else dir = null;
  }
  const text = JSON.stringify(doc, null, 1) + '\n';
  fs.writeFileSync(target, text);
  const missing = fronts ? fronts.filter(f => !f.inLibrary) : [];
  return { ok: true, file: target, bytes: Buffer.byteLength(text), ...(dir ? { assets: dir, images: assets } : {}),
    ...(fronts && fronts.length ? { fronts, ...(missing.length ? { note: `${missing.length} front${missing.length === 1 ? ' is' : 's are'} not in the asset library yet (renders use ${path.basename(dir ?? '<stem>.assets')}); to add ${missing.length === 1 ? 'it' : 'them'} with the same key, run the "extract" command${missing.length === 1 ? '' : 's'}${stencils ? '' : ' (with the stencil folder in place of <stencil folder>, or pass --stencils <folder>)'}` } : {}) } : {}) };
}

// the library / stencil fronts a whiteboard model uses: in the asset library already? where from (the stencil file in
// the user's stencil folder, the master) and the "stencil extract" command that adds it with the same key
const IN_BUNDLE = fs.existsSync(path.join(ROOT, 'infra-diagrams.mjs'));   // the skill bundle (its folder is ROOT there)
function stencilFronts(html, model, { stencils, lib } = {}) {
  const refs = [...new Set((model.devices ?? []).map(d => d.asset).filter(a => typeof a === 'string' && /^lib:[\w.-]+\/[\w.-]+$/.test(a) && !/^lib:own(-internal)?\//.test(a)))].sort();
  if (!refs.length) return [];
  const eng = jsonBlock(html, 'wb-engine-data') ?? { text: {} }, engIndex = eng.text?.['asset-library/index.json'] ? JSON.parse(eng.text['asset-library/index.json']) : {};
  const dir = path.resolve(lib ?? libraryDir({})), have = fs.existsSync(path.join(dir, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) : {};
  const idx = have.items ?? have, cli = IN_BUNDLE ? 'node infra-diagrams.mjs stencil' : 'node tools/stencil.mjs', q = JSON.stringify;
  return refs.map(ref => {
    const key = ref.slice(4), e = engIndex[key] ?? {}, src = e.source ?? {}, [vendor, sl] = key.split('/'), inLibrary = !!idx[key];
    const f = { ref, name: e.name ?? key, inFile: !!engIndex[key], inLibrary, ...(src.path ? { stencil: src.path } : {}), ...(src.master ? { master: src.master } : {}) };
    if (!inLibrary && src.path && src.master) {
      // the file inside the stencil folder ("a.zip!b.vssx": the .zip, --stencil picks the inner one); --stencil always,
      // --slug / --vendor when the page's key differs from what extract derives (same master name in two stencils)
      const file = src.path.split('!')[0], root = (stencils ?? '<stencil folder>').replace(/\\/g, '/').replace(/\/$/, '');
      const dv = slug(String(src.stencil ?? '').split(/[-_ ]/)[0]) || 'stencil';
      f.extract = `${cli} extract ${q(`${root}/${file}`)} ${q(src.master)}${src.stencil ? ` --stencil ${q(src.stencil)}` : ''}${vendor !== dv ? ` --vendor ${vendor}` : ''}${sl !== slug(src.master) ? ` --slug ${sl}` : ''} --lib ${q(dir)}`;
    }
    return f;
  });
}

// the data an editor page embeds for a model and audience: components, designs, tokens, the brands it uses (safe
// fields only) and every file the engine reads for it (found by a trial render). extraLib: "lib:" references to embed
// as well (a palette of library fronts the page offers although the model does not use them yet); the library index
// then holds only the embedded entries.
export function editorData(doc, audience, { extraLib = [] } = {}) {
  // trial render: every file the engine reads for this model and audience (brand and library images)
  const reads = new Set(), read0 = fs.readFileSync;
  fs.readFileSync = function (p, ...a) { if (typeof p === 'string') reads.add(path.resolve(p)); return read0.call(this, p, ...a); };
  let views;
  try { views = editorRender(doc, audience, false); } finally { fs.readFileSync = read0; }
  const failed = Object.entries(views).filter(([, v]) => v.error);
  if (failed.length === Object.keys(views).length) throw new Error(`model does not render: ${failed[0][1].error}`);

  const text = {}, base64 = {};
  const put = (key, buf) => { if (/\.(json|svg|txt)$/i.test(key)) text[key] = buf.toString('utf8'); else base64[key] = buf.toString('base64'); };
  for (const dir of ['components', 'designs']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.json')).sort()) put(`${dir}/${f}`, fs.readFileSync(path.join(ROOT, dir, f)));
  }
  put('tokens.json', fs.readFileSync(path.join(ROOT, 'tokens.json')));
  // other files read: below the project as they are, the asset library under asset-library/, anything else
  // (own images of brands.local.json) under __ext/<n><ext>; brands.local.json itself is merged into brands.json
  const lib = libraryDir({}), keys = new Map();
  let ext = 0;
  for (const f of [...reads].sort()) {
    const k = inside(ROOT, f) ?? (inside(lib, f) != null ? `asset-library/${inside(lib, f)}` : null) ?? `__ext/${ext++}${path.extname(f)}`;
    if (/^(components|designs)\/[^/]+\.json$|^(tokens|brands)\.json$|brands\.local\.json$/.test(k) || /brands\.local\.json$/i.test(f)) continue;
    keys.set(f, k);
    put(k, fs.readFileSync(f));
  }
  if (extraLib.length) {
    const raw = JSON.parse(fs.readFileSync(path.join(lib, 'index.json'), 'utf8')), own = raw.items ?? raw, keep = {};
    for (const ref of extraLib) if (!own[ref.slice(4)]) throw new Error(`library entry ${ref} not in ${path.join(lib, 'index.json')}`);
    for (const [k, e] of Object.entries(own).sort(([x], [y]) => (x < y ? -1 : 1))) {
      const f = path.resolve(lib, e.file ?? '-');
      if (!extraLib.includes(`lib:${k}`) && !keys.has(f)) continue;
      keep[k] = Object.fromEntries(['vendor', 'name', 'view', 'u', 'file', 'size', 'aspect'].filter(x => e[x] !== undefined).map(x => [x, e[x]]));
      if (!keys.has(f)) { keys.set(f, `asset-library/${toPosix(e.file)}`); put(`asset-library/${toPosix(e.file)}`, fs.readFileSync(f)); }
    }
    text['asset-library/index.json'] = JSON.stringify(keep, null, 1);
  }
  // brands as this machine renders them (brands.json + the private brands.local.json), but only the brands this
  // model uses and only the fields the engine needs: clearance notes and evidence ("status", "_doc", own keys) of a
  // company's brands.local.json never travel inside a file that may be passed on. Image paths -> the embedded keys.
  const used = new Set();
  const scan = v => {
    if (Array.isArray(v)) return v.forEach(scan);
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'brand' && typeof x === 'string') used.add(x);
      else if (k === 'brand' && x && typeof x === 'object' && typeof x.id === 'string') used.add(x.id);
      else if (typeof x === 'string' && x.startsWith('lib:')) used.add(x.slice(4).split('/')[0]);
      if (k === 'brands' && x && typeof x === 'object') Object.keys(x).forEach(id => used.add(id));
      scan(x);
    }
  };
  scan(Object.values(views).map(v => v.scene));
  for (const ref of extraLib) used.add(ref.slice(4).split('/')[0]);
  const all = brands(), b = {};
  for (const id of [...used].sort()) {
    const br = all[id];
    if (!br || typeof br !== 'object') continue;
    b[id] = Object.fromEntries(['name', 'category', 'extern', 'assets', 'color', 'text'].filter(k => br[k] !== undefined).map(k => [k, JSON.parse(JSON.stringify(br[k]))]));
  }
  for (const br of Object.values(b)) for (const [role, v] of Object.entries(br?.assets ?? {})) {
    if (typeof v !== 'string' || v.startsWith('lib:')) continue;
    const [f, crop] = v.split('#'), k = keys.get(path.resolve(ROOT, f));
    if (k) br.assets[role] = k + (crop ? `#${crop}` : '');
  }
  text['brands.json'] = JSON.stringify(b, null, 1);

  const images = [...keys.values()].filter(k => !k.endsWith('.json')).length;
  return { text, base64, images, failed };
}

export function editorFile(modelFile, { audience: audience0, out, runtime, language, workspace } = {}) {
  const file = path.resolve(modelFile), { doc: doc0, name, audience: embedded } = readModel(file);
  let doc = doc0;
  applyLanguage(doc.model ?? doc, { flag: language, workspace, file });   // the language of the pictures (the classic editor's own texts are English)
  const audience = audience0 ?? embedded ?? 'extern';
  if (!['intern', 'extern'].includes(audience)) throw new Error('--audience must be intern or extern');
  if (audience === 'extern') doc = stripSources(doc, true);   // where values come from stays inside
  const stem = name.replace(/(\.model)?\.json$/i, '');
  // an editor file given as input is rebuilt in place (current engine and data, same model) unless --out says otherwise
  const target = path.resolve(out ?? (/\.html?$/i.test(file) ? file : path.join(path.dirname(file), `${stem}.editor.html`)));

  const { text, base64, images, failed } = editorData(doc, audience);
  const template = fs.readFileSync(path.join(ROOT, 'tools', 'edit.html'), 'utf8').replace(/\r\n/g, '\n');
  if (!template.includes(MARK)) throw new Error(`tools/edit.html: marker ${MARK} missing`);
  // inside a script element "</script" ends it and "<!--" can change how the rest is parsed: escape both (they only
  // occur inside string literals, where "\/" and "\!" mean the same characters)
  const engine = runtimeSource(runtime).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const boot = { file: name, editorFile: path.basename(target), audience, doc };
  const html = template.replace(MARK, () => `${MARK}
<script id="infra-data" type="application/json">${jsonInHtml({ text, base64 })}</script>
<script id="infra-model" type="application/json">${jsonInHtml(boot)}</script>
<script>
${engine}</script>`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
  return { ok: true, file: target, bytes: Buffer.byteLength(html), audience, images, ...(failed.length ? { viewErrors: Object.fromEntries(failed.map(([k, v]) => [k, v.error])) } : {}) };
}

// CLI: <model.json | file.editor.html | file.whiteboard.html> [--out <file>] [--audience intern|extern] [--extract]
//      [--whiteboard [--library …] [--embed …]]; one JSON line; returns the exit code
//   --extract: the model of an editor file / whiteboard page saved from the browser -> JSON (default <dir>/<model
//              name>.model.json); a whiteboard page also gives its fronts (<stem>.assets/) and lists the stencil fronts
//              not yet in the asset library with the "stencil extract" command for each ([--stencils <folder>] fills
//              in the stencil folder, [--lib <library>] the asset library)
//   --whiteboard: the whiteboard page (tools/whiteboard.mjs) instead of the classic editor; a saved whiteboard page
//              as input is always rebuilt as a whiteboard page
export async function editorCli(argv, { runtime, kit } = {}) {
  const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
  const valued = ['--language', '--out', '--audience', '--library', '--embed', '--views', '--budget-mb', '--stencils', '--lib', '--workspace'];
  const model = argv.find((a, i) => !a.startsWith('--') && !valued.includes(argv[i - 1]));
  try {
    if (!model) throw new Error('usage: editor <model.json | file.editor.html | file.whiteboard.html> [--out <file>] [--audience intern|extern] [--language en|de] [--extract] [--whiteboard]');
    if (argv.includes('--extract')) { console.log(JSON.stringify(extractModel(model, { out: opt('--out'), stencils: opt('--stencils'), lib: opt('--lib') }))); return 0; }
    const wbInput = /\.html?$/i.test(model) && fs.existsSync(model) && /<script type="application\/json" id="wb-doc">/.test(fs.readFileSync(model, 'utf8'));
    if (argv.includes('--whiteboard') || wbInput) {
      const { whiteboardCli } = await import('./whiteboard.mjs');
      return whiteboardCli(argv.filter(a => a !== '--whiteboard'), { runtime, kit });
    }
    console.log(JSON.stringify(editorFile(model, { audience: opt('--audience'), out: opt('--out'), language: opt('--language'), workspace: opt('--workspace'), runtime })));
    return 0;
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
}
