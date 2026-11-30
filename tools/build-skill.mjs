// node tools/build-skill.mjs [--out dist/skill] [--verify] [--lib <asset-library>] [--stencils <folder|file>]
//
// Packs the runtime of this library into one flat folder for a Custom Skill (Microsoft 365 Copilot Cowork, Claude, …)
// within the Cowork limits (20 extra files, 5 MB per file, 10 MB in total, SKILL.md at most 1 MB):
//   SKILL.md                    skills/infra-diagrams/SKILL.md
//   infra-diagrams.mjs          engine + runtime tools in ONE ES module, CLI: render | stencil | asset | init | status | editor | model | vsdx | interactive | check
//   infra-diagrams-data.json    components, designs, tokens.json, brands.json and the brand images (base64), plus the
//                               standalone editor's page (tools/edit.html) and browser engine (editor/runtime.js),
//                               the whiteboard page (tools/whiteboard.html) and its stencil reader (editor/stencil-kit.js),
//                               the interactive export's page (tools/interactive.html), its virtual-layer script
//                               (tools/interactive-virtual.js) and its Visio download (tools/interactive-visio.js)
//   *.md                        reference: scene format, catalogue, designs, stencils, rules, examples, Cowork workflow
//   LICENSE, NOTICE             from the project root when present (the public repository has them)
// Relative links in the bundled documents point to the flat file names; links to files that are not in the
// package (examples/, tools/, …) become plain text, so the skill folder has no dead links.
// The source modules stay as they are: the bundler only rewrites import/export lines (every module becomes a block,
// its exports outer variables, so circular imports keep working) and serves the project files from the data bundle
// through a small read-only fs overlay. Development parts (review, promote, gallery, catalog, staging, archives,
// example renders, Python tools) are not included.
//
// --verify: copies the build to a temp folder outside the project and checks that it renders byte-identical SVGs:
//   all scenes and component demos (as tools/snapshot.mjs), the CLI for every scene and example (intern + extern),
//   with --lib also the scenes using "lib:" images, with --stencils also search/extract against tools/stencil.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseModule } from './bundler.mjs';
import { browserRuntime } from './browser-build.mjs';
import { stencilKitSource } from './stencil-kit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
const OUT = path.resolve(opt('--out') ?? path.join(ROOT, 'dist', 'skill'));
const verify = argv.includes('--verify');
const LIMITS = { files: 20, file: 5 * 1024 * 1024, total: 10 * 1024 * 1024, skill: 1024 * 1024 };

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const posix = p => p.split(path.sep).join('/');
const die = m => { console.error(`build-skill: ${m}`); process.exit(1); };

// ---------- bundler ----------
// Supported (and checked): `import x from 'node:…'`, `import { a, b } from 'node:…' | './local.mjs'`,
// `import * as ns from 'node:…'`, `export const|let|function|async function|class name`, `await import('./x.mjs')`.
// Entry modules (CLIs) become async functions, all others blocks evaluated in ESM order at load time.

const ENTRIES = { render: 'engine/render.mjs', stencil: 'tools/stencil.mjs', workspace: 'tools/workspace.mjs', asset: 'tools/asset.mjs', editor: 'tools/editor-cmd.mjs', model: 'tools/model-cmd.mjs', vsdx: 'tools/vsdx-cmd.mjs', interactive: 'tools/interactive-cmd.mjs' };
const parse = rel => parseModule(rel, { read, die });

function bundle() {
  const mods = new Map(), order = [];
  const visit = rel => {
    if (mods.has(rel)) return;
    const m = parse(rel);
    mods.set(rel, m);
    for (const im of m.imports) if (!im.spec.startsWith('node:')) visit(im.spec);
    for (const d of m.dyn) visit(d);
    order.push(rel);
  };
  for (const e of Object.values(ENTRIES)) visit(e);
  const entries = new Set(Object.values(ENTRIES));
  const libs = order.filter(r => !entries.has(r));

  // exported names live in the outer scope: must be unique and must not hide a global
  const owner = new Map();
  for (const r of libs) for (const n of mods.get(r).exports) {
    if (owner.has(n)) die(`export "${n}" in ${r} and ${owner.get(n)}`);
    if (n in globalThis) die(`export "${n}" (${r}) hides a global object`);
    owner.set(n, r);
  }
  // spec provides n: exports it, or passes on (export { n }) what it imported from a module providing n
  const provides = (spec, n) => owner.get(n) === spec ||
    (mods.get(spec).reexports.includes(n) && mods.get(spec).imports.some(i => i.named.includes(n) && provides(i.spec, n)));
  for (const m of mods.values()) for (const im of m.imports) {
    if (im.spec.startsWith('node:')) continue;
    for (const n of im.named) if (!provides(im.spec, n)) die(`${m.rel}: "${n}" is not exported by ${im.spec}`);
  }
  const builtins = [...new Set(['node:fs', 'node:path', 'node:url', ...[...mods.values()].flatMap(m => m.imports.filter(i => i.spec.startsWith('node:')).map(i => i.spec))])].sort();
  const bid = s => `__n_${s.slice(5).replace(/\W/g, '_')}`;
  const prologue = m => m.imports.filter(i => i.spec.startsWith('node:')).map(i => [
    i.def ? `const ${i.def} = ${i.spec === 'node:fs' ? '__vfs' : `${bid(i.spec)}.default`};` : '',
    i.ns ? `const ${i.ns} = ${i.spec === 'node:fs' ? '__vfs' : bid(i.spec)};` : '',
    i.named.length ? `const { ${i.named.join(', ')} } = ${i.spec === 'node:fs' ? '__vfs' : bid(i.spec)};` : '',
  ].filter(Boolean).join('\n')).join('\n');

  const all = [...owner.keys()];
  let out = `#!/usr/bin/env node
// infra-diagrams: scene (JSON) -> SVG/PNG, Visio stencils -> asset library. Built by tools/build-skill.mjs, do not edit.
// Source: ${order.join(', ')}
//   node infra-diagrams.mjs render <scene.json> [--audience intern|extern] [--out <dir>] [--lib <library>] [--png auto|on|off] [--json]
//   node infra-diagrams.mjs stencil search|extract|lib|index|reindex|catalog …
//   node infra-diagrams.mjs asset add <image> --brand <id> --role <role> [--crop x0,y0,x1,y1] [--workspace <folder-B>] [--json]
//   node infra-diagrams.mjs init|status --workspace <folder-B> [--json]
//   node infra-diagrams.mjs editor <model.json | file.editor.html | file.whiteboard.html> [--out <file>] [--audience intern|extern] [--whiteboard] [--extract]
//   node infra-diagrams.mjs model <model.json | file.editor.html> [--out <dir>]
//   node infra-diagrams.mjs vsdx export <scene.json> [<scene2.json> ...] [--out file.vsdx] [--audience intern|extern] [--images auto|on|off] [--json] | vsdx check <file.vsdx>
//   node infra-diagrams.mjs interactive <model.json> [--out <file>.html] [--audience intern|extern] [--details on|off|masked] [--appendix csv|md|csv,md] [--visio on|off]
//   node infra-diagrams.mjs check
// Project files (components/, designs/, tokens.json, brands.json, assets/) come from infra-diagrams-data.json next to
// this file; everything else (scenes, library, own images, output) is read and written on the real file system.
${builtins.map(s => `import * as ${bid(s)} from '${s}';`).join('\n')}

const __ROOT = __n_path.default.dirname(__n_url.fileURLToPath(import.meta.url));
const __DATA_FILE = __n_path.default.join(__ROOT, 'infra-diagrams-data.json');
const __realFs = __n_fs.default;
let __files = null, __dirs = null;
function __data() {
  if (__files) return __files;
  let d;
  try { d = JSON.parse(__realFs.readFileSync(__DATA_FILE, 'utf8')); }
  catch (e) { throw new Error(\`infra-diagrams-data.json missing or unreadable (\${__DATA_FILE}): \${e.message}. The file belongs next to infra-diagrams.mjs.\`); }
  if (d.format !== 'infra-diagrams/skill-data@1') throw new Error(\`infra-diagrams-data.json: unknown format \${d.format}\`);
  __files = new Map(); __dirs = new Set();
  for (const [k, v] of Object.entries(d.text)) __files.set(k, Buffer.from(v, 'utf8'));
  for (const [k, v] of Object.entries(d.base64)) __files.set(k, Buffer.from(v, 'base64'));
  for (const k of __files.keys()) { const p = k.split('/'); for (let i = 1; i < p.length; i++) __dirs.add(p.slice(0, i).join('/')); }
  return __files;
}
// project-relative key of a path below __ROOT, else null
function __key(p) {
  if (typeof p !== 'string') return null;
  const r = __n_path.default.relative(__ROOT, __n_path.default.resolve(p));
  if (!r || r.startsWith('..') || __n_path.default.isAbsolute(r)) return null;
  return r.split(__n_path.default.sep).join('/');
}
const __stat = (size, dir) => ({ size, mtimeMs: 0, mtime: new Date(0), isFile: () => !dir, isDirectory: () => dir, isSymbolicLink: () => false });
// read-only overlay: project files from the data bundle, everything else from the real file system
const __vfs = Object.assign(Object.create(__realFs), {
  readFileSync(p, o) {
    const k = __key(p), b = k && __data().get(k);
    if (!b) return __realFs.readFileSync(p, o);
    const enc = typeof o === 'string' ? o : o?.encoding;
    return enc ? b.toString(enc) : Buffer.from(b);
  },
  existsSync(p) { const k = __key(p); return (k != null && (__data().has(k) || __dirs.has(k))) || __realFs.existsSync(p); },
  statSync(p, o) {
    const k = __key(p);
    if (k != null && __data().has(k)) return __stat(__files.get(k).length, false);
    if (k != null && __dirs.has(k)) return __stat(0, true);
    return __realFs.statSync(p, o);
  },
  readdirSync(p, o) {
    const k = __key(p);
    if (k == null || !(__data(), __dirs.has(k)) || o?.withFileTypes || o?.recursive) return __realFs.readdirSync(p, o);
    const pre = k + '/', names = new Set();
    for (const f of [...__files.keys(), ...__dirs]) if (f.startsWith(pre)) names.add(f.slice(pre.length).split('/')[0]);
    return [...names].sort();
  },
});

let ${all.join(', ')};
const __ns = {
${[...new Set([...mods.values()].flatMap(m => m.dyn))].map(t => `  ${JSON.stringify(t)}: { ${mods.get(t).exports.map(n => `get ${n}() { return ${n}; }`).join(', ')} },`).join('\n')}
};
`;
  for (const r of libs) {
    const m = mods.get(r), id = `__x_${r.replace(/\W/g, '_')}`;
    out += `\n// ======== ${r} ========\nfunction ${id}(o) { ({ ${m.exports.join(', ')} } = o); }\n{\n${prologue(m)}\n${m.src.trim()}\n${id}({ ${m.exports.join(', ')} });\n}\n`;
  }
  for (const [cmd, r] of Object.entries(ENTRIES)) {
    const m = mods.get(r);
    out += `\n// ======== ${r} (CLI: ${cmd}) ========\nasync function __main_${cmd}() {\n${prologue(m)}\n${m.src.trim()}\n}\n`;
  }
  out += `
// ======== CLI ========
export { ${all.join(', ')} };
const __self = __n_url.fileURLToPath(import.meta.url);
const __same = (a, b) => { try { a = __realFs.realpathSync(a); b = __realFs.realpathSync(b); } catch { /* as given */ } return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; };
if (process.argv[1] && __same(__n_path.default.resolve(process.argv[1]), __self)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const USAGE = \`usage: node infra-diagrams.mjs render <scene.json> [--audience intern|extern] [--language en|de] [--out <dir>] [--lib <library>] [--png auto|on|off] [--json]
       node infra-diagrams.mjs stencil search|extract|lib|index|reindex|catalog …   (without arguments: help)
       node infra-diagrams.mjs asset add <image> --brand <id> --role <role> [--crop x0,y0,x1,y1] [--workspace <folder-B>] [--json]
       node infra-diagrams.mjs init|status --workspace <folder-B> [--stencils <listing of A>] [--json]
       node infra-diagrams.mjs editor <model.json | file.editor.html | file.whiteboard.html> [--out <file>] [--audience intern|extern] [--language en|de] [--whiteboard [--library <vendors>] [--embed <vendors|folder>]] [--extract [--stencils <folder>]]
       node infra-diagrams.mjs model <model.json | file.editor.html> [--out <dir>] [--language en|de] [--workspace <folder-B>]
       node infra-diagrams.mjs vsdx export <scene.json> [<scene2.json> ...] [--out file.vsdx] [--audience intern|extern] [--images auto|on|off] [--json]
       node infra-diagrams.mjs vsdx check <file.vsdx> [--json]
       node infra-diagrams.mjs interactive <model.json> [--out <file>.html] [--audience intern|extern] [--language en|de] [--details on|off|masked] [--appendix csv|md|csv,md] [--title "…"] [--arrangements all|flow,hub,…] [--visio on|off] [--visio-images auto|on|off]
       node infra-diagrams.mjs check [--json]\`;
  if (cmd === 'render') {
    // default output: ./out in the working directory (the skill folder itself may be read-only)
    if (!rest.includes('--out') && !rest.includes('--workspace')) rest.push('--out', __n_path.default.join(process.cwd(), 'out'));
    process.argv = [process.argv[0], __self, ...rest];
    await __main_render();
  } else if (cmd === 'stencil') {
    process.argv = [process.argv[0], __self, ...rest];
    await __main_stencil();
  } else if (cmd === 'asset') {
    process.argv = [process.argv[0], __self, ...rest];
    await __main_asset();
  } else if (cmd === 'init' || cmd === 'status') {
    process.argv = [process.argv[0], __self, cmd, ...rest];
    await __main_workspace();
  } else if (cmd === 'editor') {
    // standalone editor file for a model (one JSON line { ok, file, bytes }), or --extract its model again
    process.argv = [process.argv[0], __self, ...rest];
    await __main_editor();
  } else if (cmd === 'model') {
    // the scenes of an environment model (or of a saved editor file), to render one by one
    process.argv = [process.argv[0], __self, ...rest];
    await __main_model();
  } else if (cmd === 'vsdx') {
    // Visio export (.vsdx) of one or more scenes, one page each, or the structural check of a .vsdx
    process.argv = [process.argv[0], __self, ...rest];
    await __main_vsdx();
  } else if (cmd === 'interactive') {
    // one offline HTML page with all views of a model, side panel and device details (level on | off | masked), leak check
    process.argv = [process.argv[0], __self, ...rest];
    await __main_interactive();
  } else if (cmd === 'check') {
    // the PNG route as render uses it: backend, the browser found (incl. Playwright roots such as /opt/<folder>/chromium-*)
    // and whether --no-sandbox is added (Linux container or root, or INFRA_DIAGRAMS_CHROME_NO_SANDBOX)
    const files = __data(), b = pngBackend(), png = pngReport(), major = +process.versions.node.split('.')[0];
    const info = { node: process.versions.node, nodeOk: major >= 18, platform: \`\${process.platform}-\${process.arch}\`, bundle: __self,
      data: { file: __DATA_FILE, files: files.size }, png,
      version: INFRA_DIAGRAMS_VERSION, workspaceSchema: WS_SCHEMA, library: envVar('ASSET_LIBRARY') ?? null, brandsLocal: brandsLocalFile() };
    if (rest.includes('--json')) console.log(JSON.stringify(info, null, 1));
    else {
      console.log(\`infra-diagrams \${info.version} · Node \${info.node} \${info.nodeOk ? 'ok' : '(too old, at least 18)'} · \${info.platform}\`);
      console.log(\`Data: \${info.data.files} files from \${info.data.file}\`);
      console.log(b.name ? \`PNG: \${b.name} (\${b.cmd})\${b.note ? ' · ' + b.note : ''}\` : \`PNG: not available – \${b.reason}\`);
      if (png.browser) console.log(\`Browser: \${png.browser} · --no-sandbox: \${png.noSandbox ? \`on (\${png.noSandboxReason})\` : 'off'}\`);
      console.log(\`Asset-Library (INFRA_DIAGRAMS_ASSET_LIBRARY): \${info.library ?? '–'} · brands.local.json: \${info.brandsLocal ?? '–'}\`);
    }
  } else { console.error(USAGE); process.exit(cmd ? 1 : 0); }
}
`;
  return { code: out, order, exports: all };
}

// ---------- data bundle ----------
function dataBundle() {
  const text = {}, base64 = {};
  const add = rel => {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    if (/\.(json|svg|md|txt)$/i.test(rel)) text[rel] = buf.toString('utf8');
    else base64[rel] = buf.toString('base64');
  };
  for (const dir of ['components', 'designs']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.json')).sort()) add(`${dir}/${f}`);
  }
  add('tokens.json');
  add('brands.json');
  // brand images: everything brands.json, components and designs refer to below assets/ (not raw/, not local/)
  const refs = new Set();
  const scan = s => { for (const m of s.matchAll(/"(assets\/[^"]+\.(?:png|svg|jpe?g))"/g)) refs.add(m[1]); };
  for (const f of Object.keys(text)) scan(text[f]);
  for (const r of [...refs].sort()) {
    if (!fs.existsSync(path.join(ROOT, r))) die(`asset ${r} missing`);
    add(r);
  }
  // standalone editor ("editor" command, tools/standalone.mjs): the page template and the engine built for the browser
  text['tools/edit.html'] = read('tools/edit.html');
  text['editor/runtime.js'] = browserRuntime();
  // whiteboard page ("editor --whiteboard", tools/whiteboard.mjs): its template and the stencil reader of internal pages
  text['tools/whiteboard.html'] = read('tools/whiteboard.html');
  text['editor/stencil-kit.js'] = stencilKitSource();
  // interactive export ("interactive" command, tools/interactive.mjs): the page template, its virtual-layer and Visio parts
  text['tools/interactive.html'] = read('tools/interactive.html');
  text['tools/interactive-virtual.js'] = read('tools/interactive-virtual.js');
  text['tools/interactive-visio.js'] = read('tools/interactive-visio.js');
  return { format: 'infra-diagrams/skill-data@1', note: 'Project files for infra-diagrams.mjs (tools/build-skill.mjs). Do not edit by hand.', text, base64 };
}

// ---------- reference documents ----------
const flatLinks = s => s.replace(/\]\((?:\.\.?\/)*(?:docs\/)?([\w.-]+\.md)(#[^)]*)?\)/g, '](./$1$2)');

// links to files outside the package -> plain text (images: alt text); code blocks and inline code stay as they are
function localLinks(s, names) {
  return s.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part.replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+)\)/g, (m, img, text, target) => {
    if (/^[a-z][\w+.-]*:/i.test(target) || target.startsWith('#')) return m;
    const file = decodeURIComponent(target.split('#')[0]).replace(/^\.\//, '');
    return names.has(file) ? m : text;
  }))).join('');
}

function docs() {
  const out = {};
  out['README.md'] = flatLinks(read('README.md').replace(/<table>[\s\S]*?<\/table>\n*/g, ''));
  out['LESSONS.md'] = flatLinks(read('LESSONS.md'));
  for (const f of ['designs.md', 'catalog.md', 'building-components.md', 'stencils.md', 'logo-usage.md', 'cowork.md', 'custom-images.md', 'details.md', 'bom.md', 'iso-layer.md']) {
    if (fs.existsSync(path.join(ROOT, 'docs', f))) out[f] = flatLinks(read(`docs/${f}`));
  }
  // own device images (asset add): the workflow the agent follows when a user attaches a device photo
  if (fs.existsSync(path.join(ROOT, 'docs', 'custom-images.md'))) out['custom-images.md'] = flatLinks(read('docs/custom-images.md'));
  // examples: prompt + scene(s), the best reference for writing scenes
  const ex = path.join(ROOT, 'examples');
  let md = '# Examples: prompt → scene\n\nFrom `examples/` (prompt and generated scene). Images are not included; render with\n`node infra-diagrams.mjs render <scene.json>`.\n';
  for (const d of fs.readdirSync(ex).filter(d => fs.statSync(path.join(ex, d)).isDirectory()).sort()) {
    const dir = path.join(ex, d);
    const scenes = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort((a, b) => (a === 'scene.json' ? -1 : b === 'scene.json' ? 1 : a.localeCompare(b)));
    if (!scenes.length) continue;
    md += `\n---\n\n## ${d}\n\n`;
    if (fs.existsSync(path.join(dir, 'prompt.md'))) md += flatLinks(read(`examples/${d}/prompt.md`)).replace(/^#+ /gm, m => `##${m}`).replace(/!\[[^\]]*\]\([^)]*\)\n?/g, '') + '\n';
    for (const s of scenes) md += `\n\`${s}\`:\n\n\`\`\`json\n${read(`examples/${d}/${s}`).trim()}\n\`\`\`\n`;
  }
  out['examples.md'] = md;
  return out;
}

// ---------- build ----------
function build() {
  const b = bundle();
  const files = {
    'SKILL.md': read('skills/infra-diagrams/SKILL.md'),
    'infra-diagrams.mjs': b.code,
    'infra-diagrams-data.json': JSON.stringify(dataBundle()) + '\n',
    ...docs(),
  };
  for (const f of ['LICENSE', 'NOTICE']) if (fs.existsSync(path.join(ROOT, f))) files[f] = read(f);
  const names = new Set(Object.keys(files));
  for (const f of Object.keys(files).filter(f => f.endsWith('.md'))) files[f] = localLinks(files[f], names);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), c);

  const sizes = Object.entries(files).map(([f, c]) => [f, Buffer.byteLength(c)]);
  const extra = sizes.filter(([f]) => f !== 'SKILL.md');
  const total = extra.reduce((a, [, n]) => a + n, 0);
  const kb = n => `${(n / 1024).toFixed(1)} KB`;
  for (const [f, n] of sizes) console.log(`${f.padEnd(24)} ${kb(n).padStart(10)}`);
  console.log(`${'-'.repeat(35)}\n${extra.length} extra files, ${kb(total)} (limits: ${LIMITS.files} files, ${kb(LIMITS.file)} per file, ${kb(LIMITS.total)} in total; SKILL.md ${kb(sizes[0][1])} of ${kb(LIMITS.skill)})`);
  console.log(`Modules: ${b.order.join(', ')}`);
  const errs = [];
  if (extra.length > LIMITS.files) errs.push(`${extra.length} extra files > ${LIMITS.files}`);
  for (const [f, n] of extra) if (n > LIMITS.file) errs.push(`${f}: ${kb(n)} > ${kb(LIMITS.file)}`);
  if (total > LIMITS.total) errs.push(`total ${kb(total)} > ${kb(LIMITS.total)}`);
  if (sizes[0][1] > LIMITS.skill) errs.push(`SKILL.md ${kb(sizes[0][1])} > ${kb(LIMITS.skill)}`);
  if (errs.length) die(`limits exceeded:\n  ${errs.join('\n  ')}`);
  console.log(`-> ${OUT}`);
}

// ---------- verify ----------
function run(args, env = {}) {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, BRANDS_LOCAL: 'off', INFRA_DIAGRAMS_PNG: 'off', ISO_PNG: 'off', ...env }, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const hash = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function compareDirs(a, b) {
  const fa = fs.readdirSync(a).sort(), fb = fs.readdirSync(b).sort();
  const diff = [...new Set([...fa, ...fb])].filter(f => !fa.includes(f) || !fb.includes(f) || hash(path.join(a, f)) !== hash(path.join(b, f)));
  return { count: fa.length, diff };
}

// a small RGB PNG (grey body, dark bays) for the asset check, written without dependencies
function testPng(w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4), tc = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); len.writeUInt32BE(d.length); c.writeUInt32BE(crc(tc)); return Buffer.concat([len, tc, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bay = x % 30 > 4 && y > 8 && y < h - 8, v = bay ? 40 : 200, o = y * (w * 3 + 1) + 1 + x * 3;
    raw[o] = raw[o + 1] = raw[o + 2] = v;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// a minimal stencil (.vssx = OPC ZIP, entries stored) whose masters have no EMF body, like the tape library masters
// seen in the field: JPEG fronts (headers with their size only, enough for the extraction), a master with a small GIF
// plus a larger JPEG (the larger one is the body), a PNG rear, an uncompressed 24-bit BMP, a TIFF (not taken over)
// and a geometry-only master (no image). No vendor material.
const TEST_MASTERS = [
  ['Tape Library 4U Front', ['jpeg:480x177']],
  ['Switch 1U Front', ['bmp:6x2']],
  ['Tape Library Front', ['gif:10x10', 'jpeg:738x200']],
  ['Tape Library Rear', ['png:1200x357']],
  ['Scanner Front', ['tiff:100x30']],
  ['Rack 42U', []],
];
function testStencil() {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const image = spec => {
    const [type, size] = spec.split(':'), [w, h] = size.split('x').map(Number);
    if (type === 'jpeg') return Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
      0xFF, 0xC0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF, 0xD9]);
    if (type === 'gif') { const g = Buffer.alloc(14); g.write('GIF89a', 0, 'ascii'); g.writeUInt16LE(w, 6); g.writeUInt16LE(h, 8); g[13] = 0x3B; return g; }
    if (type === 'png') return testPng(w, h);
    if (type === 'tiff') {
      const t = Buffer.alloc(8 + 2 + 2 * 12 + 4);
      t.write('II*\0', 0, 'ascii'); t.writeUInt32LE(8, 4); t.writeUInt16LE(2, 8);
      [[256, w], [257, h]].forEach(([tag, v], i) => { const e = 10 + i * 12; t.writeUInt16LE(tag, e); t.writeUInt16LE(3, e + 2); t.writeUInt32LE(1, e + 4); t.writeUInt16LE(v, e + 8); });
      return t;
    }
    const stride = Math.ceil(w * 3 / 4) * 4, bmp = Buffer.alloc(54 + h * stride);   // 24 bit, bottom-up
    bmp.write('BM', 0, 'ascii'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
    bmp.writeInt32LE(w, 18); bmp.writeInt32LE(h, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bmp.set(x % 2 ? [40, 40, 40] : [200, 200, 200], 54 + y * stride + x * 3);
    return bmp;
  };
  const rel = (id, t) => `<Relationship Id='${id}' Type='http://schemas.microsoft.com/visio/2010/relationships/master' Target='${t}'/>`;
  const rels = r => `<?xml version='1.0' encoding='utf-8'?><Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'>${r}</Relationships>`;
  const master = (id, name, n) => `<Master ID='${id}' NameU='${name}' Name='${name}'><Rel r:id='rId${n}'/></Master>`;
  const entries = [
    ['visio/masters/masters.xml', `<?xml version='1.0' encoding='utf-8'?><Masters xmlns='http://schemas.microsoft.com/office/visio/2012/main' xmlns:r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'>${TEST_MASTERS.map(([name], i) => master(i + 2, name, i + 1)).join('')}</Masters>`],
    ['visio/masters/_rels/masters.xml.rels', rels(TEST_MASTERS.map((_, i) => rel(`rId${i + 1}`, `master${i + 1}.xml`)).join(''))],
  ];
  let k = 0;
  TEST_MASTERS.forEach(([, media], i) => {
    entries.push([`visio/masters/master${i + 1}.xml`, '<MasterContents/>']);
    if (!media.length) return;   // geometry only: no relationships to media
    const names = media.map(spec => `image${++k}.${spec.split(':')[0]}`);
    entries.push([`visio/masters/_rels/master${i + 1}.xml.rels`, rels(names.map((n, j) => rel(`rId${j + 1}`, `../media/${n}`)).join(''))]);
    media.forEach((spec, j) => entries.push([`visio/media/${names[j]}`, image(spec)]));
  });
  const parts = [], central = [];
  let off = 0;
  for (const [name, d0] of entries) {
    const data = Buffer.isBuffer(d0) ? d0 : Buffer.from(d0, 'utf8'), n = Buffer.from(name, 'utf8'), c = crc(data);
    const h = Buffer.alloc(30), e = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(20, 6); e.writeUInt32LE(c, 16); e.writeUInt32LE(data.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(n.length, 28); e.writeUInt32LE(off, 42);
    parts.push(h, n, data); central.push(e, n);
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

async function verifyBuild() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-diagrams-verify-'));
  const skill = path.join(tmp, 'skill');
  fs.cpSync(OUT, skill, { recursive: true });
  const B = path.join(skill, 'infra-diagrams.mjs');
  let fails = 0;
  const report = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'ok   ' : 'ERROR'}  ${msg}`); };

  // 1. engine API: snapshot of all scenes and component demos, source vs bundle
  const ref = path.join(tmp, 'snap-src'), bun = path.join(tmp, 'snap-bundle');
  run([path.join(ROOT, 'tools', 'snapshot.mjs'), ref]);
  const runner = path.join(tmp, 'snap-bundle.mjs');
  fs.writeFileSync(runner, `
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [bundle, project, out] = process.argv.slice(2);
const { build } = await import(pathToFileURL(bundle).href);
const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const walk = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d, r ? r + '/' + e.name : e.name) : [r ? r + '/' + e.name : e.name]);
fs.mkdirSync(out, { recursive: true });
const files = [
  ...walk(path.join(project, 'scenes')).filter(f => f.endsWith('.json') && !f.startsWith('gen/')).map(f => ['scene-' + f.replace(/\\//g, '_'), path.join(project, 'scenes', f)]),
  ...fs.readdirSync(path.join(project, 'components/demos')).map(f => ['demo-' + f, path.join(project, 'components/demos', f)]),
];
for (const [name, f] of files) for (const audience of ['intern', 'extern']) {
  const scene = readJSON(f);
  const comp = name.startsWith('demo-') ? readJSON(path.join(project, 'components', name.slice(5))) : null;
  try { fs.writeFileSync(path.join(out, name + '.' + audience + '.svg'), build(scene, { candidate: comp, audience }).svg); }
  catch (e) { fs.writeFileSync(path.join(out, name + '.' + audience + '.err'), String(e.message)); }
}
`);
  const r1 = run([runner, B, ROOT, bun]);
  if (r1.status !== 0) report(false, `bundle snapshot: ${r1.err.trim().split('\n').slice(-3).join(' | ')}`);
  else { const c = compareDirs(ref, bun); report(!c.diff.length, `engine API: ${c.count} scene/demo SVGs (snapshot) ${c.diff.length ? `differ: ${c.diff.join(', ')}` : 'byte-identical'}`); }

  // 2. CLI: every scene and example scene, intern + extern, engine/render.mjs vs infra-diagrams.mjs render
  const lib = opt('--lib') ? path.resolve(opt('--lib')) : null;
  const walk = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d, r ? `${r}/${e.name}` : e.name) : [r ? `${r}/${e.name}` : e.name]);
  const scenes = [
    ...walk(path.join(ROOT, 'scenes')).filter(f => f.endsWith('.json') && !f.startsWith('gen/')).map(f => `scenes/${f}`),
    ...walk(path.join(ROOT, 'examples')).filter(f => f.endsWith('.json') && !/\.(model|details|virtual)\.json$/.test(f)).map(f => `examples/${f}`),   // models, their details and virtual layers are not scenes
  ];
  let same = 0, skipped = [];
  const cliDiff = [];
  for (const s of scenes) {
    const usesLib = read(s).includes('"lib:');
    if (usesLib && !lib) { skipped.push(s); continue; }
    for (const audience of ['intern', 'extern']) {
      const name = s.replace(/\W+/g, '_'), extra = lib ? ['--lib', lib] : [];
      const a = run([path.join(ROOT, 'engine', 'render.mjs'), path.join(ROOT, s), '--audience', audience, '--out', path.join(tmp, 'cli-src'), '--name', name, '--png', 'off', ...extra]);
      const b = run([B, 'render', path.join(ROOT, s), '--audience', audience, '--out', path.join(tmp, 'cli-bundle'), '--name', name, '--png', 'off', ...extra], { INFRA_DIAGRAMS_ASSET_LIBRARY: '', ISO_ASSET_LIBRARY: '' });
      const fa = path.join(tmp, 'cli-src', `${name}-${audience}.svg`), fb = path.join(tmp, 'cli-bundle', `${name}-${audience}.svg`);
      if (a.status !== 0 && b.status !== 0) { skipped.push(`${s} (${audience}): both failed: ${a.err.trim().split('\n').pop()}`); continue; }
      if (a.status === 0 && b.status === 0 && hash(fa) === hash(fb)) same++;
      else cliDiff.push(`${s} ${audience}: ${a.status}/${b.status} ${b.err.trim().split('\n').slice(-2).join(' | ')}`);
    }
  }
  report(!cliDiff.length, `CLI render: ${same} SVGs byte-identical${cliDiff.length ? `, differ: ${cliDiff.join('; ')}` : ''}`);
  for (const s of skipped) console.log(`      skipped: ${s}${lib ? '' : ' (lib:, check with --lib <library>)'}`);

  // 3. stencils: search and extract, tools/stencil.mjs vs infra-diagrams.mjs stencil
  const st = opt('--stencils') ? path.resolve(opt('--stencils')) : null;
  if (st) {
    const sa = run([path.join(ROOT, 'tools', 'stencil.mjs'), 'search', st, 'front', '--json']), sb = run([B, 'stencil', 'search', st, 'front', '--json']);
    report(sa.status === 0 && sa.out === sb.out, `stencil search: ${sa.status === 0 ? JSON.parse(sa.out).length : '?'} hits, output ${sa.out === sb.out ? 'identical' : 'differs'}`);
    const hits = sa.status === 0 ? JSON.parse(sa.out).slice(0, 3) : [];
    for (const h of hits) {
      const la = path.join(tmp, 'lib-src'), lb = path.join(tmp, 'lib-bundle');
      const ea = run([path.join(ROOT, 'tools', 'stencil.mjs'), 'extract', st, h.master, '--lib', la, '--no-source', '--json']);
      const eb = run([B, 'stencil', 'extract', st, h.master, '--lib', lb, '--no-source', '--json']);
      const ja = ea.status === 0 && JSON.parse(ea.out), jb = eb.status === 0 && JSON.parse(eb.out);
      const ok = ja && jb && hash(path.join(la, ja.file)) === hash(path.join(lb, jb.file)) && hash(path.join(la, `${ja.ref.slice(4)}.json`)) === hash(path.join(lb, `${jb.ref.slice(4)}.json`));
      report(ok, `stencil extract "${h.master}": SVG and sidecar ${ok ? 'identical' : `differ (${ea.err || ''}${eb.err || ''})`.trim()}`);
    }
    if (hits.length) {
      const same = hash(path.join(tmp, 'lib-src', 'index.json')) === hash(path.join(tmp, 'lib-bundle', 'index.json'));
      report(same, `library index.json ${same ? 'identical' : 'differs'}`);
    }
  }

  // 4. workspace (folder B): init creates, a second init changes nothing, status sees it, render --workspace with
  //    an empty workspace config gives the same SVG as the plain CLI
  const wsDir = path.join(tmp, 'ws');
  const i1 = run([B, 'init', '--workspace', wsDir, '--json']), i2 = run([B, 'init', '--workspace', wsDir, '--json']);
  const j1 = i1.status === 0 && JSON.parse(i1.out), j2 = i2.status === 0 && JSON.parse(i2.out);
  const KN = ['README.md', 'sandbox.md', 'workflow.md', 'lessons.md', 'scenes.md', 'fronts.md', 'journal/TEMPLATE.md'].map(f => `knowledge/${f}`);
  report(j1 && j2 && j1.created.length === 5 + KN.length && KN.every(k => j1.created.includes(k)) && !j2.upload.length && j2.unchanged.length === 5 + KN.length,
    `workspace init: ${j1 ? j1.created.length : '?'} files created (${KN.length} of them in knowledge/), second run ${j2 ? `${j2.upload.length} to upload` : `error ${i2.err.trim()}`}`);
  const s1 = run([B, 'status', '--workspace', wsDir, '--json']), js = s1.status === 0 && JSON.parse(s1.out);
  report(js && js.initialised && !js.missing.length && !js.needsInit && js.knowledge?.local.length === KN.length, `workspace status: ${js ? `${js.initialised ? 'set up' : 'not set up'}, knowledge/ ${js.knowledge?.local.length} local` : s1.err.trim()}`);
  // knowledge/ is never replaced: a changed file stays, init uploads nothing; a workspace without knowledge/ and
  // without a listing of B gets nothing created (it may exist in B), with a listing that lacks it they are created
  {
    const kf = path.join(wsDir, 'knowledge', 'scenes.md');
    fs.writeFileSync(kf, '# Scenes\n\nedited by a session\n');
    const k1 = run([B, 'init', '--workspace', wsDir, '--json']), jk1 = k1.status === 0 && JSON.parse(k1.out);
    const kept = fs.readFileSync(kf, 'utf8') === '# Scenes\n\nedited by a session\n';
    const old = path.join(tmp, 'ws-old');
    run([B, 'init', '--workspace', old, '--json']);
    fs.rmSync(path.join(old, 'knowledge'), { recursive: true, force: true });
    const k2 = run([B, 'init', '--workspace', old, '--json']), jk2 = k2.status === 0 && JSON.parse(k2.out);
    const listing = path.join(tmp, 'listing-old.txt');
    fs.writeFileSync(listing, ['infra-diagrams.json', 'README.md', 'brands.local.json', 'library/index.json', 'stencils/stencil-index.json', 'scenes/a.json', 'out/a.svg'].map(f => `${f} | 10 | 2026-01-01`).join('\n') + '\n');
    const k3 = run([B, 'init', '--workspace', old, '--listing', listing, '--json']), jk3 = k3.status === 0 && JSON.parse(k3.out);
    const ok = jk1 && kept && !jk1.upload.length && jk2 && !jk2.created.length && KN.every(k => jk2.unknown.includes(k)) && jk3 && KN.every(k => jk3.created.includes(k)) && jk3.folders.includes('knowledge/journal');
    report(ok, `workspace knowledge/: edited file kept, ${jk2 ? `older workspace without listing: ${jk2.created.length} created` : k2.err.trim()}, ${jk3 ? `with listing: ${jk3.created.length} created` : k3.err.trim()}`);
  }
  const plain = scenes.find(s => !read(s).includes('"lib:'));
  if (plain) {
    const a = run([B, 'render', path.join(ROOT, plain), '--out', path.join(tmp, 'ws-plain'), '--name', 'w', '--png', 'off']);
    const b = run([B, 'render', path.join(ROOT, plain), '--workspace', wsDir, '--name', 'w', '--png', 'off', '--json']);
    const fa = path.join(tmp, 'ws-plain', 'w-extern.svg'), fb = path.join(wsDir, 'out', 'w-extern.svg');
    const ok = a.status === 0 && b.status === 0 && hash(fa) === hash(fb) && fs.existsSync(path.join(wsDir, 'scenes', 'w.json'));
    report(ok, `render --workspace (${plain}): SVG ${ok ? 'identical, scene saved in scenes/' : `differs ${b.err.trim()}`}`);
  }

  // 5. own image (asset add): a synthetic PNG with a crop box into the workspace, then a 2D scene that uses it
  const img = path.join(tmp, 'front.png');
  fs.writeFileSync(img, testPng(240, 40));
  const aa = run([B, 'asset', 'add', img, '--brand', 'testvendor', '--role', 'front-2u', '--crop', '20,0,240,40', '--workspace', wsDir, '--json']);
  const ja = aa.status === 0 && JSON.parse(aa.out);
  const scene2d = path.join(tmp, 'own-image.json');
  fs.writeFileSync(scene2d, JSON.stringify({ view: '2d', nodes: [{ kind: 'group', id: 'g', at: [1, 1], size: [12], title: 'Own image', devices: [{ id: 'd', brand: 'testvendor', asset: 'front-2u', label: 'srv-01' }] }] }));
  const ra = run([B, 'render', scene2d, '--workspace', wsDir, '--audience', 'intern', '--png', 'off', '--json']);
  const svgA = ra.status === 0 && fs.readFileSync(path.join(wsDir, 'out', 'own-image-intern.svg'), 'utf8');
  const okA = ja && ja.upload.length === 2 && ja.files.every(f => f.to) && svgA && svgA.includes('viewBox="20 0 220 40"') && svgA.includes('data:image/png;base64');
  report(okA, `asset add + render: ${okA ? `${ja.files.map(f => f.to).join(', ')}; cropped image in the SVG` : `${aa.err.trim()} ${ra.err?.trim() ?? ''}`}`);

  // 6. unknown brand ids never stop a render: iso, 2D and rack show the name as text and report a warning
  {
    const scenesU = {
      iso: { components: { 'server-2u': { faces: { top: { brand: { id: 'unknown-vendor' } } } } }, nodes: [{ use: 'server-2u', id: 's', at: [0, 0, 0] }] },
      '2d': { view: '2d', nodes: [{ kind: 'group', id: 'g', at: [1, 1], size: [12], title: 'G', devices: [{ id: 'd', brand: 'unknown-vendor', asset: 'front-2u', label: 'srv' }] }] },
      rack: { view: 'rack', racks: [{ title: 'R', units: 6, items: [{ u: 2, use: 'server-2u', brand: 'unknown-vendor', label: 'srv' }] }] },
    };
    const res = [];
    for (const [v, sc] of Object.entries(scenesU)) {
      const f = path.join(tmp, `unknown-${v}.json`);
      fs.writeFileSync(f, JSON.stringify(sc));
      const a = run([path.join(ROOT, 'engine', 'render.mjs'), f, '--out', path.join(tmp, 'u-src'), '--png', 'off']);
      const b = run([B, 'render', f, '--out', path.join(tmp, 'u-bundle'), '--png', 'off', '--json']), jb = b.status === 0 && JSON.parse(b.out);
      const fa = path.join(tmp, 'u-src', `unknown-${v}-extern.svg`), fb = path.join(tmp, 'u-bundle', `unknown-${v}-extern.svg`);
      const ok = a.status === 0 && jb && jb.warnings.some(w => w.includes('"unknown-vendor"')) && hash(fa) === hash(fb) && fs.readFileSync(fb, 'utf8').includes('>Unknown Vendor<');
      res.push(`${v} ${ok ? 'ok' : `failed ${a.err.trim()} ${b.err.trim()}`}`);
      if (!ok) fails++;
    }
    console.log(`${res.every(r => r.endsWith('ok')) ? 'ok   ' : 'ERROR'}  unknown brand as text with a warning: ${res.join(', ')}`);
  }

  // 7. stencil masters whose body is a raster image (JPEG, BMP) instead of an EMF: a synthetic .vssx, extracted with
  //    tools/stencil.mjs and the bundle (identical), the SVG embeds the image in its pixel size, a 2D scene uses it
  {
    const vssx = path.join(tmp, 'stencils', 'Example-Raster.vssx');
    fs.mkdirSync(path.dirname(vssx), { recursive: true });
    fs.writeFileSync(vssx, testStencil());
    const out = [];
    for (const [master, mime, size, u] of [['Tape Library 4U Front', 'image/jpeg', [480, 177], 4], ['Switch 1U Front', 'image/png', [6, 2], 1],
      ['Tape Library Front', 'image/jpeg', [738, 200], 3], ['Tape Library Rear', 'image/png', [1200, 357], 3]]) {
      const la = path.join(tmp, 'rlib-src'), lb = path.join(tmp, 'rlib-bundle');
      const ea = run([path.join(ROOT, 'tools', 'stencil.mjs'), 'extract', vssx, master, '--lib', la, '--no-source', '--json']);
      const eb = run([B, 'stencil', 'extract', vssx, master, '--lib', lb, '--no-source', '--json']);
      const ja2 = ea.status === 0 && JSON.parse(ea.out), jb2 = eb.status === 0 && JSON.parse(eb.out);
      const svg = jb2 && fs.readFileSync(path.join(lb, jb2.file), 'utf8');
      const ok = ja2 && jb2 && hash(path.join(la, ja2.file)) === hash(path.join(lb, jb2.file)) && svg.includes(`data:${mime};base64,`) &&
        svg.includes(`viewBox="0 0 ${size[0]} ${size[1]}"`) && jb2.converter === 'raster' && jb2.size.join('x') === size.join('x') && jb2.u === u;
      out.push(`${master} ${ok ? `${jb2.format} -> ${mime} ${size.join('x')} ${u} U` : `failed ${ea.err.trim()} ${eb.err.trim()} ${jb2 ? JSON.stringify([jb2.size, jb2.u, jb2.converter]) : ''}`}`);
      if (!ok) fails++;
    }
    // no front to take over: TIFF and geometry-only masters stop with a clear message (and exit code 1)
    for (const [master, want] of [['Scanner Front', /TIFF.*convert it to PNG/i], ['Rack 42U', /geometry-only master.*generic component/i]]) {
      const eb = run([B, 'stencil', 'extract', vssx, master, '--lib', path.join(tmp, 'rlib-bundle'), '--no-source', '--json']);
      const msg = (() => { try { return JSON.parse(eb.out).error; } catch { return eb.err; } })() ?? '';
      const ok = eb.status === 1 && want.test(msg);
      out.push(`${master} ${ok ? 'refused clearly' : `unexpected: ${eb.status} ${msg}`}`);
      if (!ok) fails++;
    }
    // the catalogue records the body format per master, search shows it (source and package identical)
    const catA = path.join(tmp, 'cat-src.json'), catB = path.join(tmp, 'cat-bundle.json');
    const ia = run([path.join(ROOT, 'tools', 'stencil.mjs'), 'index', path.dirname(vssx), '--out', catA, '--json']);
    const ib = run([B, 'stencil', 'index', path.dirname(vssx), '--out', catB, '--json']);
    const sa = run([path.join(ROOT, 'tools', 'stencil.mjs'), 'search', catA, 'front', '--json']), sb = run([B, 'stencil', 'search', catB, 'front', '--json']);
    const fm = ib.status === 0 && JSON.parse(fs.readFileSync(catB, 'utf8')).files[0]?.stencils[0]?.formats;
    const hitsF = sb.status === 0 && Object.fromEntries(JSON.parse(sb.out).map(h => [h.master, h.fmt]));
    const want = { 'Tape Library 4U Front': 'jpeg', 'Switch 1U Front': 'bmp', 'Tape Library Front': 'jpeg', 'Tape Library Rear': 'png', 'Scanner Front': 'tiff', 'Rack 42U': 'geometry' };
    const okF = ia.status === 0 && fm && Object.entries(want).every(([k, v]) => fm[k] === v) && hitsF && hitsF['Scanner Front'] === 'tiff' && hitsF['Tape Library Front'] === 'jpeg' &&
      hash(catA) === hash(catB) && sa.out === sb.out;
    out.push(`catalogue formats ${okF ? Object.values(want).join('/') : `failed ${ia.err.trim()} ${ib.err.trim()} ${JSON.stringify(fm)}`}`);
    if (!okF) fails++;
    const scR = path.join(tmp, 'raster-2d.json');
    fs.writeFileSync(scR, JSON.stringify({ view: '2d', nodes: [{ kind: 'device', id: 't', at: [1, 1], w: 12, asset: 'lib:example/tape-library-4u-front', label: 'tape' }] }));
    const rr = run([B, 'render', scR, '--lib', path.join(tmp, 'rlib-bundle'), '--audience', 'intern', '--out', path.join(tmp, 'r-out'), '--png', 'off']);
    const svgR = rr.status === 0 && fs.readFileSync(path.join(tmp, 'r-out', 'raster-2d-intern.svg'), 'utf8');
    const okR = svgR && svgR.includes('data:image/svg+xml;base64,');
    if (!okR) fails++;
    console.log(`${out.every(o => !o.includes('failed')) && okR ? 'ok   ' : 'ERROR'}  raster stencil media: ${out.join('; ')}; 2D render ${okR ? 'ok' : `failed ${rr.err.trim()}`}`);
  }

  // 8. PNG in Linux sandboxes without variables, simulated (this may run on Windows/macOS): Playwright roots incl.
  //    /opt/<folder>/chromium-*, --no-sandbox in containers and as root, the variable as override, Windows unchanged
  {
    const runner = path.join(tmp, 'detect.mjs');
    fs.writeFileSync(runner, `
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const m = await import(pathToFileURL(process.argv[2]).href);
const tree = { '/opt': ['docgen-browsers', 'other'], '/opt/docgen-browsers': ['chromium-1208', 'chromium_headless_shell-1208', 'ffmpeg-1011'], '/opt/other': ['bin'], '/pw': ['chromium-1100'] };
const list = d => tree[d.replace(/\\\\/g, '/')] ?? [];
const cand = m.downloadedBrowsers({ list, join: path.posix.join, env: {}, home: '/root', platform: 'linux' });
const pw = m.downloadedBrowsers({ list, join: path.posix.join, env: { PLAYWRIGHT_BROWSERS_PATH: '/pw' }, home: '/root', platform: 'linux' });
const files = new Set(['/.dockerenv']);
const sb = o => m.sandboxHints({ platform: 'linux', uid: 1000, env: {}, exists: p => files.has(p), read: () => null, ...o }).noSandbox;
const r = {
  opt: cand.indexOf('/opt/docgen-browsers/chromium-1208/chrome-linux64/chrome') >= 0 && cand.indexOf('/opt/docgen-browsers/chromium-1208/chrome-linux/chrome') < cand.indexOf('/opt/docgen-browsers/chromium_headless_shell-1208/chrome-linux/headless_shell'),
  playwrightPath: pw[0] === '/pw/chromium-1100/chrome-linux/chrome',
  container: sb() === true,
  root: sb({ exists: () => false, uid: 0 }) === true,
  cgroup: sb({ exists: () => false, read: f => (f === '/proc/1/cgroup' ? '0::/kubepods/besteffort/pod1' : null) }) === true,
  host: sb({ exists: () => false }) === false,
  overrideOff: sb({ env: { INFRA_DIAGRAMS_CHROME_NO_SANDBOX: '0' } }) === false,
  overrideOn: sb({ exists: () => false, env: { INFRA_DIAGRAMS_CHROME_NO_SANDBOX: '1' } }) === true,
  windows: m.sandboxHints({ platform: 'win32', uid: 0, env: { INFRA_DIAGRAMS_CHROME_NO_SANDBOX: '1' }, exists: () => true }).noSandbox === false,
  noLinuxRootsElsewhere: !m.browserRoots({ list, env: {}, home: 'D:/home', platform: 'win32' }).some(x => x.startsWith('/opt')),
  failureText: m.sandboxFailure('[0101/000000.0:FATAL:zygote_host_impl_linux.cc(127)] No usable sandbox!') && !m.sandboxFailure('net::ERR_FILE_NOT_FOUND'),
};
console.log(JSON.stringify(r));
`);
    const d = run([runner, B]);
    let r = null;
    try { r = JSON.parse(d.out); } catch { /* reported below */ }
    const bad = r ? Object.entries(r).filter(([, v]) => !v).map(([k]) => k) : ['runner failed'];
    report(!bad.length, `PNG detection (simulated Linux): ${r ? Object.keys(r).length - bad.length : 0}/${r ? Object.keys(r).length : '?'} cases${bad.length ? `, failed: ${bad.join(', ')} ${d.err.trim()}` : ''}`);
  }

  // 9. standalone editor: "editor" of the bundle gives the same file as tools/edit.mjs --standalone, and --extract
  //    returns the embedded model unchanged
  {
    const model = path.join(ROOT, 'examples', '13-environment-model', 'two-site.model.json');
    if (fs.existsSync(model)) {
      const fa = path.join(tmp, 'editor-src', 'two-site.editor.html'), fb = path.join(tmp, 'editor-bundle', 'two-site.editor.html'), fx = path.join(tmp, 'editor-bundle', 'x.json');
      const ea = run([path.join(ROOT, 'tools', 'edit.mjs'), '--standalone', model, '--out', fa]), eb = run([B, 'editor', model, '--out', fb]);
      const ex = run([B, 'editor', fb, '--extract', '--out', fx]);
      const jb = (() => { try { return JSON.parse(eb.out); } catch { return null; } })();
      const ok = ea.status === 0 && eb.status === 0 && ex.status === 0 && hash(fa) === hash(fb) &&
        JSON.stringify(JSON.parse(fs.readFileSync(fx, 'utf8'))) === JSON.stringify(JSON.parse(fs.readFileSync(model, 'utf8')));
      report(ok, `editor: standalone file ${ok ? `identical (${(jb.bytes / 1024).toFixed(0)} KB), --extract gives the model back` : `differs ${ea.out}${ea.err}${eb.out}${eb.err}${ex.out}`.trim()}`);
      // the whiteboard page: "editor --whiteboard" of the bundle = tools/make-whiteboard.mjs, intern with the
      // stencil library and its reader, extern without any of it; --extract of a whiteboard page gives its model
      const res = [];
      for (const audience of ['intern', 'extern']) {
        const wa = path.join(tmp, 'wb-src', `two-site.${audience}.html`), wb = path.join(tmp, 'wb-bundle', `two-site.${audience}.html`), env = { INFRA_DIAGRAMS_ASSET_LIBRARY: path.join(tmp, 'no-library') };
        const ra = run([path.join(ROOT, 'tools', 'make-whiteboard.mjs'), model, '--audience', audience, '--out', wa], env), rb = run([B, 'editor', model, '--whiteboard', '--audience', audience, '--out', wb], env);
        const same = ra.status === 0 && rb.status === 0 && hash(wa) === hash(wb), html = same ? fs.readFileSync(wb, 'utf8') : '';
        const marks = ['id="wb-stencil-kit"', 'window.StencilKit =', 'function wbStencilLibrary', 'Open stencil folder'], has = marks.filter(m => html.includes(m));
        const ok = same && (audience === 'intern' ? has.length === marks.length : !has.length);
        res.push(`${audience} ${ok ? `${(Buffer.byteLength(html) / 1024).toFixed(0)} KB, stencil library ${audience === 'intern' ? 'in' : 'absent'}` : `failed ${same ? `markers ${has.join(', ')}` : `${ra.out}${ra.err}${rb.out}${rb.err}`}`.trim()}`);
        if (!ok) fails++;
      }
      const wx = run([B, 'editor', path.join(tmp, 'wb-bundle', 'two-site.intern.html'), '--extract', '--out', path.join(tmp, 'wb-bundle', 'x.model.json')]);
      const okX = wx.status === 0 && JSON.parse(wx.out).ok;
      if (!okX) fails++;
      console.log(`${res.every(r => !r.includes('failed')) && okX ? 'ok   ' : 'ERROR'}  whiteboard: ${res.join('; ')}; --extract ${okX ? 'gives the model' : `failed ${wx.out}${wx.err}`}`);
    }
  }

  // 9b. 3D layout layer (examples/19-3d-layer): "model --layout" of the bundle writes the same iso scene and layout
  //     report as tools/model.mjs, the committed iso.json is that scene, and "model detach" gives a scene that renders
  //     the same SVG; "model diff" of it against the model reports no changes
  {
    const model = path.join(ROOT, 'examples', '19-3d-layer', 'two-site.model.json');
    if (fs.existsSync(model)) {
      const da = path.join(tmp, 'layer-src'), db = path.join(tmp, 'layer-bundle');
      const ra = run([path.join(ROOT, 'tools', 'model.mjs'), model, '--out', da, '--views', 'iso', '--layout', '--json']);
      const rb = run([B, 'model', model, '--out', db, '--views', 'iso', '--layout']);
      const jb = (() => { try { return JSON.parse(rb.out); } catch { return null; } })();
      const same = ra.status === 0 && jb?.ok && hash(path.join(da, 'iso.json')) === hash(path.join(db, 'two-site-iso.json')) && hash(path.join(da, 'iso-layout.json')) === hash(path.join(db, 'two-site-iso-layout.json'));
      const committed = path.join(ROOT, 'examples', '19-3d-layer', 'iso.json');
      const current = !fs.existsSync(committed) || JSON.stringify(JSON.parse(fs.readFileSync(committed, 'utf8'))) === JSON.stringify(JSON.parse(fs.readFileSync(path.join(da, 'iso.json'), 'utf8')));
      const art = path.join(tmp, 'layer-bundle', 'art.iso.json');
      const rd = run([B, 'model', 'detach', model, '--out', art]), rf = rd.status === 0 ? run([B, 'model', 'diff', art, model]) : { status: 1, out: '' };
      const sa = rd.status === 0 && run([B, 'render', art, '--out', path.join(tmp, 'layer-render'), '--name', 'art', '--png', 'off']).status === 0;
      const sb = run([B, 'render', path.join(db, 'two-site-iso.json'), '--out', path.join(tmp, 'layer-render'), '--name', 'gen', '--png', 'off']).status === 0;
      const detached = sa && sb && hash(path.join(tmp, 'layer-render', 'art-extern.svg')) === hash(path.join(tmp, 'layer-render', 'gen-extern.svg')) && /"total":0/.test(rf.out);
      report(same && current && detached, `3D layer: model --layout ${same ? 'identical (scene and report)' : `differs ${ra.err}${rb.out}${rb.err}`.trim()}, examples/19 iso.json ${current ? 'current' : 'out of date (node scenes/gen/beispiel-model-scenes.mjs)'}, detach ${detached ? 'renders the same SVG, diff: no changes' : `failed ${rd.out}${rd.err}${rf.out}`.trim()}`);
    }
  }

  // 9c. power and connections (examples/22-rack-power): "model --rack-show --inventory" of the bundle gives the scenes, the
  //     tables and the totals of tools/model.mjs; a source text is in the intern table and in nothing made for outside
  {
    const ex = path.join(ROOT, 'examples', '22-rack-power', 'server-room.model.json');
    if (fs.existsSync(ex)) {
      const da = path.join(tmp, 'power-src'), db = path.join(tmp, 'power-bundle'), model = path.join(tmp, 'power.model.json'), MARK = 'Planted source 7Q';
      const doc = JSON.parse(fs.readFileSync(ex, 'utf8'));
      for (const d of doc.model.devices) { d.source = { watts: `${MARK} <${d.id}> "a"` }; for (const m of d.members ?? []) if (typeof m === 'object') m.source = `${MARK} ${m.id}`; }
      fs.writeFileSync(model, JSON.stringify(doc));
      const args = a => [model, '--views', 'racks', '--rack-show', 'totals,watts', '--inventory', 'csv,md', '--language', 'de', '--audience', a];
      const ra = run([path.join(ROOT, 'tools', 'model.mjs'), ...args('extern'), '--out', da, '--json']), rb = run([B, 'model', ...args('extern'), '--out', db]), ri = run([B, 'model', ...args('intern'), '--out', path.join(tmp, 'power-intern')]);
      const json = r => { try { return JSON.parse(r.out); } catch { return null; } }, ja = json(ra), jb = json(rb), pairs = [['racks-rear.json', 'power-racks-rear.json'], ['inventory.csv', 'power-inventory.csv'], ['inventory.md', 'power-inventory.md']];
      const same = !!ja?.ok && !!jb?.ok && JSON.stringify(ja.loads) === JSON.stringify(jb.loads) && pairs.every(([a, b]) => hash(path.join(da, a)) === hash(path.join(db, b)));
      const has = f => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes(MARK), scene = path.join(db, 'power-racks-rear.json'), out = n => path.join(tmp, n);
      const made = [[[B, 'render', scene, '--out', out('power-r'), '--name', 'p', '--png', 'off'], path.join(out('power-r'), 'p-extern.svg')], [[B, 'interactive', model, '--audience', 'extern', '--visio', 'on', '--visio-images', 'off', '--out', out('power-ix.html')], out('power-ix.html')],
        [[B, 'editor', model, '--out', out('power-ed.html')], out('power-ed.html')], [[B, 'editor', model, '--whiteboard', '--out', out('power-wb.html')], out('power-wb.html')]].map(([c, f]) => [run(c), f]);
      const bad = [...made.filter(([r, f]) => r.status !== 0 || !fs.existsSync(f) || has(f)).map(([, f]) => path.basename(f)), ...(has(path.join(db, 'power-inventory.csv')) || has(scene) ? ['model'] : [])];
      const inside = has(path.join(tmp, 'power-intern', 'power-inventory.md'));
      report(same && !bad.length && inside, `power: scenes, totals and inventory ${same ? 'identical' : `differ ${ra.err}${rb.out}${rb.err}`.trim()}, sources ${inside ? 'in the intern table' : 'MISSING in the intern table'}, ${bad.length ? `LEAKED or failed: ${bad.join(', ')}` : `not in ${made.length + 2} outputs for outside`}`);
    }
  }

  // 10. Visio export: "vsdx export" of the bundle gives the same .vsdx as tools/vsdx.mjs (2D, iso and rack pages, without
  //     pictures so no browser is needed), and "vsdx check" of the bundle passes it
  {
    const ex = ['2d.json', 'iso.json', 'racks.json'].map(f => path.join(ROOT, 'examples', '13-environment-model', f));
    if (ex.every(f => fs.existsSync(f))) {
      const fa = path.join(tmp, 'vsdx-src', 'views.vsdx'), fb = path.join(tmp, 'vsdx-bundle', 'views.vsdx');
      const va = run([path.join(ROOT, 'tools', 'vsdx.mjs'), 'export', ...ex, '--out', fa, '--images', 'off', '--json']);
      const vb = run([B, 'vsdx', 'export', ...ex, '--out', fb, '--images', 'off', '--json']);
      const vc = vb.status === 0 ? run([B, 'vsdx', 'check', fb, '--json']) : { status: 1, out: '', err: '' };
      const jc = (() => { try { return JSON.parse(vc.out); } catch { return null; } })();
      const ok = va.status === 0 && vb.status === 0 && vc.status === 0 && hash(fa) === hash(fb);
      report(ok, `vsdx: ${ok ? `export identical (${(fs.statSync(fb).size / 1024).toFixed(0)} KB, ${jc?.summary ?? 'checked'})` : `differs ${va.err}${vb.err}${vc.out}${vc.err}`.trim()}`);
    }
  }

  // 10b. design and company colours of an environment model (example 13 with "design": "classic" and "colors"): the
  //      bundle's "model" writes the same scenes as tools/model.mjs, every scene starts with both keys, and the model
  //      without them gives scenes without them
  {
    const src = path.join(ROOT, 'examples', '13-environment-model', 'two-site.model.json');
    if (fs.existsSync(src)) {
      const doc = JSON.parse(fs.readFileSync(src, 'utf8')), m = doc.model ?? doc;
      m.design = 'classic'; m.colors = { accent: '#C8102E', accentStrong: '#8A0B1F', accentSoft: '#F9E3E6', textMuted: '#5B6B7F', edge: '#44546A' };
      const mf = path.join(tmp, 'look', 'red.model.json'); fs.mkdirSync(path.dirname(mf), { recursive: true }); fs.writeFileSync(mf, JSON.stringify(doc));
      const da = path.join(tmp, 'look-src'), db = path.join(tmp, 'look-bundle'), dc = path.join(tmp, 'look-plain');
      const ra = run([path.join(ROOT, 'tools', 'model.mjs'), mf, '--out', da, '--json']), rb = run([B, 'model', mf, '--out', db]), rc = run([path.join(ROOT, 'tools', 'model.mjs'), src, '--out', dc, '--json']);
      const names = ra.status === 0 ? fs.readdirSync(da).filter(f => f.endsWith('.json')) : [];
      const same = names.length > 0 && rb.status === 0 && names.every(f => fs.existsSync(path.join(db, `red-${f}`)) && hash(path.join(da, f)) === hash(path.join(db, `red-${f}`)));
      const keyed = names.every(f => { const s = JSON.parse(fs.readFileSync(path.join(da, f), 'utf8')); return Object.keys(s)[0] === 'design' && s.design === 'classic' && s.colors?.accent === '#C8102E'; });
      const plain = rc.status === 0 && fs.readdirSync(dc).filter(f => f.endsWith('.json')).every(f => { const s = JSON.parse(fs.readFileSync(path.join(dc, f), 'utf8')); return !('design' in s) && !('colors' in s); });
      report(same && keyed && plain, `model design/colors: ${same ? `${names.length} scenes identical` : `differ ${ra.err}${rb.out}${rb.err}`.trim()}, ${keyed ? 'every scene classic with the palette' : 'keys missing'}, ${plain ? 'without them unchanged' : 'model without them got keys'}`);
    }
  }

  // 10b1. language (engine/i18n.mjs, tools/page-i18n.mjs): example 13 with --language de: the bundle's scenes, interactive
  //       page and whiteboard are the project's, every text of the model is still there unchanged, the workspace default
  //       gives the same scenes as the flag, every script of the whiteboard parses, and tools/i18n-check.mjs passes
  {
    const src = path.join(ROOT, 'examples', '13-environment-model', 'two-site.model.json');
    if (fs.existsSync(src)) {
      const vm = await import('node:vm'), L = path.join(tmp, 'lang'), ws = path.join(L, 'B', 'scenes'), T = f => path.join(L, f);
      fs.mkdirSync(ws, { recursive: true });
      const mf = T('two-site.model.json'), wf = path.join(ws, 'two-site.model.json');
      fs.copyFileSync(src, mf); fs.copyFileSync(src, wf);
      fs.writeFileSync(path.join(L, 'B', 'infra-diagrams.json'), JSON.stringify({ format: 'infra-diagrams/workspace@1', schema: 1, defaults: { language: 'de' } }));
      const r = [run([path.join(ROOT, 'tools', 'model.mjs'), mf, '--language', 'de', '--out', T('src'), '--json']), run([B, 'model', mf, '--language', 'de', '--out', T('bundle')]), run([B, 'model', wf, '--out', T('ws')]),
        run([path.join(ROOT, 'tools', 'interactive.mjs'), mf, '--language', 'de', '--out', T('a.html')]), run([B, 'interactive', mf, '--language', 'de', '--out', T('b.html')]),
        run([path.join(ROOT, 'tools', 'make-whiteboard.mjs'), mf, '--language', 'de', '--out', T('wa.html')]), run([B, 'editor', mf, '--whiteboard', '--language', 'de', '--out', T('wb.html')]),
        run([path.join(ROOT, 'tools', 'i18n-check.mjs')])];
      const ran = r.every(x => x.status === 0), names = ran ? fs.readdirSync(T('src')).filter(f => f.endsWith('.json')) : [];
      const same = names.length > 0 && names.every(f => ['bundle', 'ws'].every(d => hash(path.join(T('src'), f)) === hash(path.join(T(d), `two-site-${f}`)))) && hash(T('a.html')) === hash(T('b.html')) && hash(T('wa.html')) === hash(T('wb.html'));
      const s = names.map(f => fs.readFileSync(path.join(T('src'), f), 'utf8')).join('\n'), page = ran ? fs.readFileSync(T('a.html'), 'utf8') : '', board = ran ? fs.readFileSync(T('wa.html'), 'utf8') : '';
      const german = ['"LEGENDE"', 'Bandbibliothek', 'Hypervisor-Host', 'NETZWERK', '"language": "de"'].every(x => s.includes(x)) && page.includes('<html lang="de"') && page.includes('Geräte suchen') && board.includes('Rückgängig') && board.includes('"language":"de"');
      // the model's own texts: as given, in every one of the scenes' texts
      const doc = JSON.parse(fs.readFileSync(src, 'utf8')), m = doc.model ?? doc, own = [m.title, ...m.sites.flatMap(x => [x.name, x.sub]), ...m.devices.map(d => d.sub), ...[...m.links, ...(m.relations ?? [])].map(l => l.label)].filter(x => x && !x.includes('{'));
      const kept = own.filter(x => !s.includes(JSON.stringify(x).slice(1, -1)));
      let parses = 0, bad = '';
      for (const x of board.matchAll(/<script(?: id="[\w-]+")?>([\s\S]*?)<\/script>/g)) { try { new vm.Script(x[1]); parses++; } catch (e) { bad = e.message; } }
      report(ran && same && german && !kept.length && !bad && parses >= 3, `language: ${same ? `${names.length} scenes (flag = workspace default), interactive page and whiteboard identical` : `differ ${r.map(x => x.status).join(' ')} ${r.map(x => x.err).join(' ').slice(0, 300)}`}, ${german ? 'German' : 'German texts missing'}, ${kept.length ? `changed: ${kept.join(', ')}` : `${own.length} texts of the model unchanged`}, ${bad || `${parses} scripts parse`}, check ${r.at(-1).status === 0 ? 'ok' : r.at(-1).out.slice(-400)}`);
    }
  }

  // 10b2. 3D arrangement (tools/iso-arrange.mjs): example 13 names none, so it gets the default (pods, straight links:
  //       labelled pod platforms, the layout report says so); the same model with "arrangement": "flow" and
  //       "routing": "classic" gets the tier rows of before (no pods). Both: the bundle's "model --layout" writes the
  //       same iso scene and report as tools/model.mjs
  {
    const src = path.join(ROOT, 'examples', '13-environment-model', 'two-site.model.json');
    if (fs.existsSync(src)) {
      const doc = JSON.parse(fs.readFileSync(src, 'utf8')), m = doc.model ?? doc;
      m.layout = { ...(m.layout ?? {}), isoStyle: { ...(m.layout?.isoStyle ?? {}), arrangement: 'flow', routing: 'classic' } };
      const ff = path.join(tmp, 'arr', 'flow.model.json'); fs.mkdirSync(path.dirname(ff), { recursive: true }); fs.writeFileSync(ff, JSON.stringify(doc));
      const res = [];
      for (const [name, file, want] of [['default', src, { style: 'pods', automatic: true, routing: 'straight', pods: true }], ['flow', ff, { style: 'flow', automatic: false, routing: 'classic', pods: false }]]) {
        const da = path.join(tmp, `arr-src-${name}`), db = path.join(tmp, `arr-bundle-${name}`);
        const ra = run([path.join(ROOT, 'tools', 'model.mjs'), file, '--out', da, '--views', 'iso', '--layout', '--json']);
        const rb = run([B, 'model', file, '--out', db, '--views', 'iso', '--layout']);
        const jb = (() => { try { return JSON.parse(rb.out); } catch { return null; } })();
        const stem = path.basename(file).replace(/(\.model)?\.json$/, '');
        const same = ra.status === 0 && jb?.ok && hash(path.join(da, 'iso.json')) === hash(path.join(db, `${stem}-iso.json`)) && hash(path.join(da, 'iso-layout.json')) === hash(path.join(db, `${stem}-iso-layout.json`));
        const rep = same ? JSON.parse(fs.readFileSync(path.join(da, 'iso-layout.json'), 'utf8')).arrangement : null;
        const pods = same && JSON.parse(fs.readFileSync(path.join(da, 'iso.json'), 'utf8')).nodes.some(n => n.use === 'platform' && /-pod-/.test(n.id ?? ''));
        const ok = same && rep && rep.style === want.style && rep.automatic === want.automatic && rep.routing === want.routing && pods === want.pods && jb.layoutSummary.includes(`(${want.style}`);
        res.push(`${name} ${ok ? `${rep.style}${rep.automatic ? ' (automatic)' : ''}, ${rep.routing} links, ${pods ? 'pod platforms' : 'no pods'}` : `failed ${same ? JSON.stringify(rep) : `${ra.err}${rb.out}${rb.err}`.trim()}`}`);
        if (!ok) fails++;
      }
      console.log(`${res.every(r => !r.includes('failed')) ? 'ok   ' : 'ERROR'}  3D arrangement: ${res.join('; ')}; bundle identical`);
    }
  }

  // 10c. Visio export in the browser (whiteboard Export › Visio): vsdxInBrowser of the page engine (tools/browser-build.mjs)
  //      run in Node with the page's data, without pictures (no canvas here): every part of the package equals the CLI's
  //      for the same scenes (only the deflate differs: CompressionStream instead of node:zlib level 9)
  {
    const ex = ['2d.json', 'iso.json', 'racks.json'].map(f => path.join(ROOT, 'examples', '13-environment-model', f));
    if (ex.every(f => fs.existsSync(f)) && typeof CompressionStream === 'function') {
      try {
        const vm = await import('node:vm'), { browserRuntime } = await import('./browser-build.mjs'), { editorData } = await import('./standalone.mjs'), { openZip } = await import('./zip.mjs');
        const win = {}, ctx = vm.createContext({ window: win, TextEncoder, TextDecoder, atob, btoa, Blob, Response, CompressionStream, URL, console });
        vm.runInContext(browserRuntime(), ctx);
        const model = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', '13-environment-model', 'two-site.model.json'), 'utf8'));
        const { text, base64 } = editorData(model, 'extern');
        win.InfraEngine.load({ text, base64 });
        const pages = ex.map(f => ({ name: path.basename(f, '.json'), scene: JSON.parse(fs.readFileSync(f, 'utf8')) }));
        const r = await win.InfraEngine.vsdxInBrowser(pages, { audience: 'extern', images: 'off' });
        const fb = path.join(tmp, 'vsdx-browser.vsdx'), fa = path.join(tmp, 'vsdx-src', 'views.vsdx');
        fs.writeFileSync(fb, r.buffer);
        const za = openZip(fs.readFileSync(fa)), zb = openZip(fs.readFileSync(fb));
        const partsSame = JSON.stringify(za.names()) === JSON.stringify(zb.names()) && za.names().every(n => za.read(n).equals(zb.read(n)));
        const vc = run([B, 'vsdx', 'check', fb, '--json']);
        report(partsSame && vc.status === 0, `vsdx in the browser: ${partsSame ? `${za.names().length} parts identical to the CLI` : 'parts differ from the CLI'}, ${vc.status === 0 ? 'check ok' : `check failed ${vc.out}`}`);
      } catch (e) { report(false, `vsdx in the browser: ${e.message}`); }
    }
  }

  // 11. interactive export: "interactive" of the bundle gives the same page and appendix files as tools/interactive.mjs
  //     for intern (details on), extern (off) and extern masked; no hostname or address of the details file in the extern
  //     and masked outputs; the leak check of the bundle catches a value planted into a page. Virtual layer (example 14):
  //     intern carries it with its checks, extern has none of it (no data, no script, no value of the virtual file),
  //     masked keeps the structure without VM names, addresses, MAC addresses or notes; planted VM values are caught
  {
    const model = path.join(ROOT, 'examples', '14-interactive', 'two-site.model.json');
    if (fs.existsSync(model)) {
      const doc = JSON.parse(fs.readFileSync(model, 'utf8')), m = doc.model ?? doc;
      const det = typeof m.details === 'string' ? JSON.parse(fs.readFileSync(path.resolve(path.dirname(model), m.details), 'utf8')) : m.details;
      const secret = [...Object.values(det.devices).flatMap(d => [d.hostname, d.mgmt, ...(d.interfaces ?? []).map(i => i.ip)]), ...det.networks.flatMap(n => [n.cidr, n.gateway])].filter(Boolean);
      const virtFile = typeof det.virtual === 'string' ? path.resolve(path.dirname(model), path.dirname(m.details), det.virtual) : null;
      const virt = virtFile ? JSON.parse(fs.readFileSync(virtFile, 'utf8')) : det.virtual ?? null;
      // VM values a masked page must not show; names of switches / port groups an extern page must not show
      const vmVals = virt ? virt.clusters.flatMap(c => [...(c.vms ?? []).flatMap(v => [v.id, v.notes, ...(v.nics ?? []).flatMap(n => [n.ip, n.mac])]),
        ...Object.values(c.nics ?? {}).flat().map(n => n.mac)]).filter(Boolean) : [];
      const virtVals = virt ? [...vmVals, ...virt.clusters.flatMap(c => (c.switches ?? []).flatMap(s => [s.name, ...(s.portGroups ?? []).map(p => p.name)]))].filter(v => typeof v === 'string' && v.length >= 4) : [];
      const out = [];
      for (const [name, args, want] of [['intern', ['--audience', 'intern'], 'on'], ['extern', ['--audience', 'extern'], 'off'], ['masked', ['--audience', 'extern', '--details', 'masked'], 'masked']]) {
        const fa = path.join(tmp, 'ix-src', `${name}.html`), fb = path.join(tmp, 'ix-bundle', `${name}.html`);
        const ia = run([path.join(ROOT, 'tools', 'interactive.mjs'), model, ...args, '--appendix', 'csv,md', '--out', fa]);
        const ib = run([B, 'interactive', model, ...args, '--appendix', 'csv,md', '--out', fb]);
        const ja = (() => { try { return JSON.parse(ia.out); } catch { return null; } })(), jb = (() => { try { return JSON.parse(ib.out); } catch { return null; } })();
        const sides = ['.devices.csv', '.devices.md'];
        const same = ja?.ok && jb?.ok && [fa, ...sides.map(s => fa.replace(/\.html$/, s))].every((f, i) => hash(f) === hash([fb, ...sides.map(s => fb.replace(/\.html$/, s))][i]));
        const texts = same ? [fb, ...sides.map(s => fb.replace(/\.html$/, s))].map(f => fs.readFileSync(f, 'utf8')) : [];
        const leaked = want === 'on' ? [] : secret.filter(v => texts.some(t => t.includes(v)));
        // virtual layer: in the page at on / masked only; masked without VM names, addresses, MAC addresses, notes
        const vx = virt ? (() => {
          const page = texts[0] ?? '', has = page.includes('"levels":{"virtual"'), script = page.includes("id: 'virtual', label: 'Virtual layer'");
          const priv = vmVals.filter(v => texts.some(t => t.includes(v)));
          if (want === 'off') return !has && !script && !virtVals.some(v => texts.some(t => t.includes(v))) && jb?.virtual?.inPage === false ? '' : 'virtual layer in the extern page';
          if (!has || !script || !jb?.virtual?.inPage) return 'virtual layer missing';
          if (want === 'masked') return !priv.length && page.includes('Web server 1') ? '' : `masked page shows ${priv.slice(0, 3).join(' ')}`;
          return priv.length === vmVals.length && jb.virtual.checks.error > 0 ? '' : 'intern page lacks VM values or checks';
        })() : '';
        const ok = same && jb.details === want && jb.leakCheck.leaks === 0 && !leaked.length && (want === 'on') === texts[0].includes(secret[0]) && !vx;
        out.push(`${name} ${ok ? `${(jb.bytes / 1024).toFixed(0)} KB, ${jb.details}, ${jb.leakCheck.checked} values checked${virt ? `, virtual ${jb.virtual.inPage ? 'in page' : 'absent'}` : ''}` : `failed ${vx} ${ia.out}${ia.err}${ib.out}${ib.err} ${leaked.slice(0, 3).join(' ')}`.trim()}`);
        if (!ok) fails++;
      }
      const runner = path.join(tmp, 'ix-leak.mjs');
      fs.writeFileSync(runner, `
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [bundle, detFile, page, maskedPage, virtFile] = process.argv.slice(2);
const m = await import(pathToFileURL(bundle).href);
const det = JSON.parse(fs.readFileSync(detFile, 'utf8')), html = fs.readFileSync(page, 'utf8');
const host = Object.values(det.devices).find(d => d.hostname).hostname;
const clean = m.detailsLeaks(m.detailsSecrets(det, 'off'), html).length, planted = m.detailsLeaks(m.detailsSecrets(det, 'off'), html.replace('</body>', host + '</body>')).length;
const masked = m.detailsLeaks(m.detailsSecrets(det, 'masked'), html.replace('</body>', JSON.stringify(det.devices)));
// virtual layer: a VM name, a VM address and a MAC address planted into the masked page, a port group name into the extern page
let vm = null;
if (virtFile && fs.existsSync(virtFile)) {
  const virt = JSON.parse(fs.readFileSync(virtFile, 'utf8')), mp = fs.readFileSync(maskedPage, 'utf8');
  const v = virt.clusters.flatMap(c => c.vms ?? []).find(x => x.nics?.some(n => n.mac)), pgName = virt.clusters.flatMap(c => (c.switches ?? []).flatMap(s => s.portGroups ?? []))[0]?.name;
  const leaks = (mode, text) => m.detailsLeaks(m.virtualSecrets(virt, mode), text).length;
  vm = { maskedClean: leaks('masked', mp), maskedPlanted: leaks('masked', mp.replace('</body>', [v.id, v.nics.find(n => n.mac).ip, v.nics.find(n => n.mac).mac].join(' ') + '</body>')),
    offClean: leaks('off', html), offPlanted: leaks('off', html.replace('</body>', pgName + '</body>')) };
}
console.log(JSON.stringify({ clean, planted, masked: masked.length, maskedRole: masked.some(f => /\\.role$/.test(f)), vm }));
`);
      const lr = run([runner, B, path.resolve(path.dirname(model), m.details), path.join(tmp, 'ix-bundle', 'extern.html'), path.join(tmp, 'ix-bundle', 'masked.html'), virtFile ?? '']);
      const jl = (() => { try { return JSON.parse(lr.out); } catch { return null; } })();
      const okV = !virt || (jl?.vm && jl.vm.maskedPlanted === jl.vm.maskedClean + 3 && jl.vm.offPlanted === jl.vm.offClean + 1);
      const okL = jl && jl.planted === jl.clean + 1 && jl.masked > 0 && !jl.maskedRole && okV;
      if (!okL) fails++;
      console.log(`${out.every(o => !o.includes('failed')) && okL ? 'ok   ' : 'ERROR'}  interactive: ${out.join('; ')}; leak check ${okL ? `catches a planted value${virt ? ' (details and virtual layer)' : ''}` : `failed ${lr.out}${lr.err}`}`);
    }
  }

  // 11b. interactive --visio on (extern, every arrangement, without pictures so no browser is needed): the bundle gives
  //      the same page as tools/interactive.mjs; the page's download (tools/interactive-visio.js run in node:vm) of every
  //      arrangement passes "vsdx check" of the bundle and has the 3D page of that arrangement; the vendor check is ok
  {
    const model = path.join(ROOT, 'examples', '14-interactive', 'two-site.model.json');
    if (fs.existsSync(model)) {
      const args = ['--audience', 'extern', '--arrangements', 'all', '--visio', 'on', '--visio-images', 'off'];
      const fa = path.join(tmp, 'ixv-src', 'visio.html'), fb = path.join(tmp, 'ixv-bundle', 'visio.html');
      const ia = run([path.join(ROOT, 'tools', 'interactive.mjs'), model, ...args, '--out', fa]), ib = run([B, 'interactive', model, ...args, '--out', fb]);
      const jb = (() => { try { return JSON.parse(ib.out); } catch { return null; } })();
      let msg;
      try {
        if (ia.status || ib.status || !jb?.ok || hash(fa) !== hash(fb)) throw new Error(`differs ${ia.out}${ia.err}${ib.out}${ib.err}`.trim());
        const html = fs.readFileSync(fb, 'utf8'), tag = '<script type="application/json" id="ix-visio">';
        const X = JSON.parse(html.slice(html.indexOf(tag) + tag.length, html.indexOf('</script>', html.indexOf(tag))));
        const D = JSON.parse(html.slice(html.indexOf('id="ix-data">') + 13, html.indexOf('</script>', html.indexOf('id="ix-data">'))));
        const vm = await import('node:vm'), V = D.views.map(v => ({ src: v, variant: 0 })), got = [];
        let btn = null;
        const ctx = vm.createContext({ window: { __ix: { V } }, atob, Uint8Array, DataView, setTimeout: () => {},
          Blob: class { constructor(p) { this.p = p; } }, URL: { createObjectURL: b => b, revokeObjectURL() {} },
          document: { getElementById: () => ({ textContent: JSON.stringify(X) }), head: { appendChild() {} }, body: { appendChild() {} },
            createElement: t => { const e = { click() { if (t === 'a') got.push([e.download, e.href.p[0]]); }, remove() {} }; if (t === 'button') btn = e; return e; },
            querySelector: () => ({ before() {} }) } });
        vm.runInContext(read('tools/interactive-visio.js'), ctx);
        const iso = V.find(v => v.src.variants), checked = [];
        for (const [k, a] of iso.src.variants.entries()) {
          iso.variant = k; got.length = 0; btn.onclick();
          const f = path.join(tmp, 'ixv-dl', got[0][0]); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, got[0][1]);
          const vc = run([B, 'vsdx', 'check', f, '--json']), jc = (() => { try { return JSON.parse(vc.out); } catch { return null; } })();
          if (vc.status || !jc) throw new Error(`${got[0][0]}: check failed ${vc.out}`);
          checked.push(a.id || 'model');
        }
        if (jb.visio.vendorCheck !== 'ok' || checked.length !== jb.visio.variants.length) throw new Error(`vendor check ${JSON.stringify(jb.visio.vendorCheck)}`);
        msg = `${checked.length} arrangements (${checked.join(', ')}), ${(jb.visio.embedded / 1024).toFixed(0)} KB embedded, check ok, vendor check ok`;
      } catch (e) { msg = `failed ${e.message}`; }
      report(!msg.startsWith('failed'), `interactive --visio: ${msg}`);
    }
  }

  const c = run([B, 'check']);
  report(c.status === 0, `check: ${c.out.trim().split('\n').join(' · ')}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) die(`${fails} check(s) failed`);
  console.log('Bundle verified: identical output.');
}

build();
if (verify) await verifyBuild();
