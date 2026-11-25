// node tools/build-skill.mjs [--out dist/skill] [--verify] [--lib <asset-library>] [--stencils <folder|file>]
//
// Packs the runtime of this library into one flat folder for a Custom Skill (Microsoft 365 Copilot Cowork, Claude, …)
// within the Cowork limits (20 extra files, 5 MB per file, 10 MB in total, SKILL.md at most 1 MB):
//   SKILL.md                    skills/infra-diagrams/SKILL.md
//   infra-diagrams.mjs          engine + runtime tools in ONE ES module, CLI: render | stencil | asset | init | status | check
//   infra-diagrams-data.json    components, designs, tokens.json, brands.json and the brand images (base64)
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

const ENTRIES = { render: 'engine/render.mjs', stencil: 'tools/stencil.mjs', workspace: 'tools/workspace.mjs', asset: 'tools/asset.mjs' };
const ROOT_EXPR = "path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')";
const IMPORT = /^import\s+(.+?)\s+from\s+'([^']+)';?[ \t]*$/;

function parse(rel) {
  let src = read(rel);
  const imports = [], dyn = [];
  const lines = src.split('\n').map(line => {
    const m = line.match(IMPORT);
    if (!m) { if (/^import\b/.test(line)) die(`${rel}: unsupported import form: ${line}`); return line; }
    const [, clause, spec] = m, c = clause.trim();
    const im = { spec, def: null, named: [], ns: null };
    const d = c.match(/^([A-Za-z_$][\w$]*)\s*(?:,\s*(.*))?$/);
    let rest = c;
    if (d && !c.startsWith('{') && !c.startsWith('*')) { im.def = d[1]; rest = d[2] ?? ''; }
    if (/^\*\s+as\s+([\w$]+)$/.test(rest)) im.ns = rest.match(/^\*\s+as\s+([\w$]+)$/)[1];
    else if (rest.startsWith('{')) {
      for (const n of rest.replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(Boolean)) {
        if (/\sas\s/.test(n)) die(`${rel}: alias in import not supported: ${n}`);
        im.named.push(n);
      }
    } else if (rest) die(`${rel}: unsupported import form: ${line}`);
    if (!spec.startsWith('node:') && (im.def || im.ns)) die(`${rel}: local modules only with named imports: ${line}`);
    if (!spec.startsWith('node:')) im.spec = posix(path.join(path.dirname(rel), spec));
    imports.push(im);
    return '';
  });
  src = lines.join('\n').replace(/^#!.*\n/, '');
  src = src.split(ROOT_EXPR).join('__ROOT');
  if (/import\.meta/.test(src)) die(`${rel}: import.meta only supported as project root (${ROOT_EXPR})`);
  src = src.replace(/\bimport\((['"])([^'"]+)\1\)/g, (_, q, s) => {
    const t = posix(path.join(path.dirname(rel), s));
    dyn.push(t);
    return `__ns[${JSON.stringify(t)}]`;
  });
  if (/\bimport\(/.test(src)) die(`${rel}: dynamic import only with a fixed path`);
  const exports = [], reexports = [];
  src = src.replace(/^export\s+(const|let|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm, (_, k, n) => { exports.push(n); return `${k} ${n}`; });
  // export { a, b }: names imported from a local module are passed on (the outer variable exists already), own names exported
  src = src.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, list) => {
    for (const n of list.split(',').map(x => x.trim()).filter(Boolean)) {
      if (/\sas\s/.test(n)) die(`${rel}: alias in export not supported: ${n}`);
      (imports.some(im => !im.spec.startsWith('node:') && im.named.includes(n)) ? reexports : exports).push(n);
    }
    return '';
  });
  if (/^export\b/m.test(src)) die(`${rel}: unsupported export form (only export const|let|function|class <name>, export { name })`);
  return { rel, src, imports, dyn, exports, reexports };
}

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
  const USAGE = \`usage: node infra-diagrams.mjs render <scene.json> [--audience intern|extern] [--out <dir>] [--lib <library>] [--png auto|on|off] [--json]
       node infra-diagrams.mjs stencil search|extract|lib|index|reindex|catalog …   (without arguments: help)
       node infra-diagrams.mjs asset add <image> --brand <id> --role <role> [--crop x0,y0,x1,y1] [--workspace <folder-B>] [--json]
       node infra-diagrams.mjs init|status --workspace <folder-B> [--stencils <listing of A>] [--json]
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
  } else if (cmd === 'asset') {
    process.argv = [process.argv[0], __self, ...rest];
    await __main_asset();
  } else if (cmd === 'init' || cmd === 'status') {
    process.argv = [process.argv[0], __self, cmd, ...rest];
    await __main_workspace();
  } else if (cmd === 'check') {
    const files = __data(), b = pngBackend(), major = +process.versions.node.split('.')[0];
    const info = { node: process.versions.node, nodeOk: major >= 18, platform: \`\${process.platform}-\${process.arch}\`, bundle: __self,
      data: { file: __DATA_FILE, files: files.size }, png: b.name ? { backend: b.name, exact: b.exact, cmd: b.cmd, note: b.note } : { backend: null, reason: b.reason },
      version: INFRA_DIAGRAMS_VERSION, workspaceSchema: WS_SCHEMA, library: envVar('ASSET_LIBRARY') ?? null, brandsLocal: brandsLocalFile() };
    if (rest.includes('--json')) console.log(JSON.stringify(info, null, 1));
    else {
      console.log(\`infra-diagrams \${info.version} · Node \${info.node} \${info.nodeOk ? 'ok' : '(too old, at least 18)'} · \${info.platform}\`);
      console.log(\`Data: \${info.data.files} files from \${info.data.file}\`);
      console.log(b.name ? \`PNG: \${b.name} (\${b.cmd})\${b.note ? ' · ' + b.note : ''}\` : \`PNG: not available – \${b.reason}\`);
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
  out['README.md'] = flatLinks(read('README.md').replace(/<table>[\s\S]*?<\/table>\n*/, ''));
  out['LESSONS.md'] = flatLinks(read('LESSONS.md'));
  for (const f of ['designs.md', 'catalog.md', 'building-components.md', 'stencils.md', 'logo-usage.md', 'cowork.md', 'custom-images.md']) {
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

function verifyBuild() {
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
    ...walk(path.join(ROOT, 'examples')).filter(f => f.endsWith('.json')).map(f => `examples/${f}`),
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
  report(j1 && j2 && j1.created.length === 5 && !j2.upload.length && j2.unchanged.length === 5,
    `workspace init: ${j1 ? j1.created.length : '?'} files created, second run ${j2 ? `${j2.upload.length} to upload` : `error ${i2.err.trim()}`}`);
  const s1 = run([B, 'status', '--workspace', wsDir, '--json']), js = s1.status === 0 && JSON.parse(s1.out);
  report(js && js.initialised && !js.missing.length && !js.needsInit, `workspace status: ${js ? (js.initialised ? 'set up' : 'not set up') : s1.err.trim()}`);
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

  const c = run([B, 'check']);
  report(c.status === 0, `check: ${c.out.trim().split('\n').join(' · ')}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) die(`${fails} check(s) failed`);
  console.log('Bundle verified: identical output.');
}

build();
if (verify) verifyBuild();
