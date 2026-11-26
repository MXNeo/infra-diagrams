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

// the model inside an editor file saved from the browser: { file, editorFile, audience, doc }
export function editorBoot(html) {
  const m = html.match(/<script id="infra-model" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('not a standalone editor file (no embedded model)');
  return JSON.parse(m[1]);
}
// read a model file, or the model embedded in an editor file (.html)
function readModel(file) {
  const s = fs.readFileSync(file, 'utf8');
  if (!/\.html?$/i.test(file)) return { doc: JSON.parse(s), name: path.basename(file) };
  const b = editorBoot(s);
  return { doc: b.doc, name: b.file ?? path.basename(file).replace(/(\.editor)?\.html?$/i, '.model.json'), audience: b.audience };
}

// <file>.editor.html (or --out) -> the model as JSON (pretty, as the local editor saves it): the next session renders from it
export function extractModel(htmlFile, { out } = {}) {
  const file = path.resolve(htmlFile), { doc, name } = readModel(file);
  const target = path.resolve(out ?? path.join(path.dirname(file), name));
  const text = JSON.stringify(doc, null, 1) + '\n';
  fs.writeFileSync(target, text);
  return { ok: true, file: target, bytes: Buffer.byteLength(text) };
}

export function editorFile(modelFile, { audience: audience0, out, runtime } = {}) {
  const file = path.resolve(modelFile), { doc, name, audience: embedded } = readModel(file);
  const audience = audience0 ?? embedded ?? 'extern';
  if (!['intern', 'extern'].includes(audience)) throw new Error('--audience must be intern or extern');
  const stem = name.replace(/(\.model)?\.json$/i, '');
  // an editor file given as input is rebuilt in place (current engine and data, same model) unless --out says otherwise
  const target = path.resolve(out ?? (/\.html?$/i.test(file) ? file : path.join(path.dirname(file), `${stem}.editor.html`)));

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

// CLI: <model.json | file.editor.html> [--out <file>] [--audience intern|extern] [--extract]; one JSON line; returns the exit code
//   --extract: the model of an editor file saved from the browser -> JSON (default <dir>/<model name>.model.json)
export async function editorCli(argv, { runtime } = {}) {
  const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
  const model = argv.find((a, i) => !a.startsWith('--') && !['--out', '--audience'].includes(argv[i - 1]));
  try {
    if (!model) throw new Error('usage: editor <model.json | file.editor.html> [--out <file>] [--audience intern|extern] [--extract]');
    if (argv.includes('--extract')) { console.log(JSON.stringify(extractModel(model, { out: opt('--out') }))); return 0; }
    console.log(JSON.stringify(editorFile(model, { audience: opt('--audience'), out: opt('--out'), runtime })));
    return 0;
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
}
