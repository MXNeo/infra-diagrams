// The engine for the browser: tools/editor-core.mjs and everything it imports (engine/scene.mjs, tools/model.mjs, …)
// as ONE classic script, for the standalone editor file (tools/standalone.mjs). Same module rewriting as the skill
// bundle (tools/bundler.mjs); the Node built-ins are replaced by small browser stand-ins:
//   node:fs     read-only virtual file system over the data embedded in the page (InfraEngine.load(data))
//   node:path   POSIX path functions; the project root is "/infra"
//   node:url    fileURLToPath / pathToFileURL on plain strings
//   others      stubs that throw when used (child_process, os, crypto, zlib: not reached by the editor; the Visio export
//               of the whiteboard, tools/vsdx.mjs vsdxInBrowser, brings its own deflate and rasteriser)
// The source modules stay as they are, so Node renders exactly as before. Used by tools/edit.mjs --standalone and by
// tools/build-skill.mjs (stored as editor/runtime.js in the skill data, read by "infra-diagrams.mjs editor").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectModules } from './bundler.mjs';
import { translateJs } from './page-i18n.mjs';
import { ENGINE_DE } from './i18n-whiteboard.mjs';
import { ENGINE_TEXTS_DE } from '../engine/i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// browser stand-ins, evaluated before the modules (inside the bundle's function scope)
const PRELUDE = String.raw`
const __ROOT = '/infra';
// the language of the page (tools/page-i18n.mjs, whiteboard); without it English
const __t = (typeof window !== 'undefined' && window.__t) || ((k, ...a) => k.replace(/\{(\d)\}/g, (_, i) => a[i]));
const process = { env: { BRANDS_LOCAL: 'off' }, argv: [], platform: 'browser', versions: {}, cwd: () => '/', execPath: '' };
// ---- node:path (POSIX) ----
const __norm = p => {
  p = String(p);
  const abs = p.startsWith('/'), out = [];
  for (const s of p.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(s);
  }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
};
const __path = {
  sep: '/', delimiter: ':', normalize: __norm,
  isAbsolute: p => String(p).startsWith('/'),
  join: (...a) => __norm(a.filter(x => x !== '').join('/')),
  resolve: (...a) => { let r = ''; for (let i = a.length - 1; i >= 0 && !r.startsWith('/'); i--) if (a[i] !== '') r = a[i] + (r ? '/' + r : ''); return __norm(r.startsWith('/') ? r : '/' + r); },
  dirname: p => { const n = __norm(p), i = n.lastIndexOf('/'); return i < 0 ? '.' : i === 0 ? '/' : n.slice(0, i); },
  basename: (p, ext) => { let b = __norm(p).split('/').pop(); if (ext && b.endsWith(ext)) b = b.slice(0, -ext.length); return b; },
  extname: p => { const b = __path.basename(p), i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
  relative: (from, to) => {
    const f = __path.resolve(from).split('/').filter(Boolean), t = __path.resolve(to).split('/').filter(Boolean);
    let i = 0;
    while (i < f.length && i < t.length && f[i] === t[i]) i++;
    return [...Array(f.length - i).fill('..'), ...t.slice(i)].join('/');
  },
};
__path.posix = __path;
// ---- Buffer-like byte array (what the engine reads from image files) ----
class __Buf extends Uint8Array {
  static of8(u8) { const b = new __Buf(u8.length); b.set(u8); return b; }
  readUInt8(o) { return this[o]; }
  readUInt16BE(o) { return (this[o] << 8) | this[o + 1]; }
  readUInt16LE(o) { return this[o] | (this[o + 1] << 8); }
  readUInt32BE(o) { return this[o] * 0x1000000 + ((this[o + 1] << 16) | (this[o + 2] << 8) | this[o + 3]); }
  readUInt32LE(o) { return this[o + 3] * 0x1000000 + ((this[o + 2] << 16) | (this[o + 1] << 8) | this[o]); }
  readUIntLE(o, n) { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + this[o + i]; return v; }
  readUIntBE(o, n) { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + this[o + i]; return v; }
  toString(enc = 'utf8', s = 0, e = this.length) {
    const sub = Uint8Array.prototype.subarray.call(this, s, e);
    if (enc === 'base64') { let bin = ''; for (let i = 0; i < sub.length; i += 0x8000) bin += String.fromCharCode.apply(null, sub.subarray(i, i + 0x8000)); return btoa(bin); }
    if (/^(ascii|latin1|binary)$/.test(enc)) { let t = ''; for (let i = 0; i < sub.length; i++) t += String.fromCharCode(enc === 'ascii' ? sub[i] & 0x7f : sub[i]); return t; }
    return new TextDecoder().decode(sub);
  }
}
// ---- node:fs: read-only, over the embedded data { text: { key: string }, base64: { key: string } } ----
const __files = new Map(), __dirs = new Set();
// every load is a new generation: caches keyed by mtimeMs (engine/library.mjs readIndex) read the new data
let __gen = 0;
function __load(data) {
  __gen++;
  __files.clear(); __dirs.clear();
  for (const [k, v] of Object.entries(data.text ?? {})) __files.set(k, { text: v });
  for (const [k, v] of Object.entries(data.base64 ?? {})) __files.set(k, { b64: v });
  for (const k of __files.keys()) { const p = k.split('/'); for (let i = 1; i < p.length; i++) __dirs.add(p.slice(0, i).join('/')); }
}
const __key = p => { const r = __path.relative(__ROOT, __path.resolve(String(p).split('#')[0])); return r && !r.startsWith('..') ? r : r === '' ? '' : null; };
const __enoent = p => Object.assign(new Error('ENOENT: no such file or directory (not embedded in this editor file): ' + p), { code: 'ENOENT' });
const __bytes = f => f.bytes || (f.bytes = f.text != null ? __Buf.of8(new TextEncoder().encode(f.text)) : __Buf.of8(Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))));
const __stat = (size, dir) => ({ size, mtimeMs: __gen, mtime: new Date(__gen), isFile: () => !dir, isDirectory: () => dir, isSymbolicLink: () => false });
const __ro = name => () => { throw new Error('fs.' + name + ': no file system in the browser'); };
const __vfs = {
  readFileSync(p, o) {
    const k = __key(p), f = k != null && __files.get(k);
    if (!f) throw __enoent(p);
    const enc = typeof o === 'string' ? o : o && o.encoding;
    if (!enc) return __bytes(f);
    return f.text != null && /^utf-?8$/i.test(enc) ? f.text : __bytes(f).toString(enc);
  },
  existsSync(p) { const k = __key(p); return k != null && (k === '' || __files.has(k) || __dirs.has(k)); },
  statSync(p) {
    const k = __key(p);
    if (k != null && __files.has(k)) return __stat(__bytes(__files.get(k)).length, false);
    if (k != null && (k === '' || __dirs.has(k))) return __stat(0, true);
    throw __enoent(p);
  },
  readdirSync(p) {
    const k = __key(p);
    if (k == null || !(k === '' || __dirs.has(k))) throw __enoent(p);
    const pre = k ? k + '/' : '', names = new Set();
    for (const f of [...__files.keys(), ...__dirs]) if (f.startsWith(pre) && f.length > pre.length) names.add(f.slice(pre.length).split('/')[0]);
    return [...names].sort();
  },
  writeFileSync: __ro('writeFileSync'), mkdirSync: __ro('mkdirSync'), rmSync: __ro('rmSync'), renameSync: __ro('renameSync'),
};
// ---- node:url and the rest ----
const __url = { fileURLToPath: u => String(u && u.href || u).replace(/^file:\/\//, ''), pathToFileURL: p => new URL('file://' + p) };
const __stub = name => new Proxy({}, { get: (t, k) => (k === 'default' ? __stub(name) : () => { throw new Error(name + ' is not available in the browser'); }) });
`;

// the bundle source (a classic script that defines window.InfraEngine)
export function browserRuntime() {
  const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
  const die = m => { throw new Error(`browser-build: ${m}`); };
  const { mods, order } = collectModules(['tools/editor-core.mjs', 'tools/vsdx.mjs'], { read, die });   // vsdx: Export › Visio in the whiteboard page
  const names = new Map();
  for (const r of order) for (const n of mods.get(r).exports) {
    if (names.has(n)) die(`export "${n}" in ${r} and ${names.get(n)}`);
    names.set(n, r);
  }
  const shim = { 'node:fs': '__vfs', 'node:path': '__path', 'node:url': '__url' };
  const src = spec => shim[spec] ?? `__stub(${JSON.stringify(spec)})`;
  const prologue = m => m.imports.filter(i => i.spec.startsWith('node:')).map(i => [
    i.def ? `const ${i.def} = ${src(i.spec)};` : '',
    i.ns ? `const ${i.ns} = ${src(i.spec)};` : '',
    i.named.length ? `const { ${i.named.join(', ')} } = ${src(i.spec)};` : '',
  ].filter(Boolean).join('\n')).join('\n');
  const dyn = [...new Set([...mods.values()].flatMap(m => m.dyn))];
  let out = `// infra-diagrams engine for the browser (standalone editor). Built by tools/browser-build.mjs from ${order.join(', ')}.
(function () {
'use strict';
${PRELUDE}
let ${[...names.keys()].join(', ')};
const __ns = {
${dyn.map(t => `  ${JSON.stringify(t)}: { ${mods.get(t).exports.map(n => `get ${n}() { return ${n}; }`).join(', ')} },`).join('\n')}
};
`;
  for (const r of order) {
    const m = mods.get(r), id = `__x_${r.replace(/\W/g, '_')}`;
    out += `\n// ======== ${r} ========\nfunction ${id}(o) { ({ ${m.exports.join(', ')} } = o); }\n{\n${prologue(m)}\n${(r === 'engine/i18n.mjs' ? m.src : translateJs(m.src, { ...ENGINE_DE, ...ENGINE_TEXTS_DE }, 'runtime')).trim()}\n${id}({ ${m.exports.join(', ')} });\n}\n`;
  }
  out += `\nwindow.InfraEngine = { load: __load, editorRender, editorMeta, editorScenes, editorRacks, editorPorts, editorPresets, editorInventory, editorLoads, groupNames, groupPlural, rackPorts, parsePorts, mergePorts, portGroups, portSummary, portText, editorTheme, build, normalise, to2d, MODEL_TYPES, MODEL_TIERS, MODEL_UNITS,\n  MODEL_REFS, withIncluded, fromIsoEntry, NOTE_TYPES, ICONS, ICON_NAMES, MARK_OFFSETS, markAnchor, SHAPES, isoLayoutIssues, MODEL_SITES, vsdxInBrowser, ARRANGEMENT_OFFER, DEFAULT_ARRANGEMENT, podPlatforms, podKeyOf,\n  parseWatts, parsePower, parseSource, mergeHardware, keepManual, sourceOf, sourceText, redundancyOf, wattsText, powerText, countText, outletText, sumText, suppliesText, loadLines, inventoryTable, inventoryCsv, inventoryMd, RACK_SHOW, rackShowOf, rackShowSet, hardwareIssues, usableModel };\n})();\n`;
  return out;
}
