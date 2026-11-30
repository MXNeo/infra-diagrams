// What the pages say and the German tables do not cover (and the other way round):
//   node tools/i18n-check.mjs [--strict] [--all]
// Per source file: texts that look like something a person reads and have no entry in its table, entries no source uses
// any more, entries whose German text asks for a value the English one does not have. Also: translated with an empty
// table every page must come out byte for byte as it was (the lexer), translated with its table it must still parse.
// --strict: exit code 1 when something is missing (the parse and identity checks always fail the run). --all: every text.
// Run it after a change to tools/whiteboard.html, tools/interactive.html or a module that writes page texts.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { translateJs, translateHtml } from './page-i18n.mjs';
import { WHITEBOARD_DE, ENGINE_DE } from './i18n-whiteboard.mjs';
import { ENGINE_TEXTS_DE } from '../engine/i18n.mjs';
import { INTERACTIVE_DE, INTERACTIVE_TEXTS_DE } from './i18n-interactive.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), STRICT = argv.includes('--strict'), ALL = argv.includes('--all');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const scripts = html => [...html.matchAll(/<script(?: id="[\w-]+")?>([\s\S]*?)<\/script>/g)].map(m => m[1]);
// texts that stay as they are in both languages, or that nobody reads (file formats, ids, CSS, console messages)
const KEEP = new Set(['LAN', 'SAN', 'VPN', 'VLAN', 'VLAN {0}', 'OS', 'MTU', 'MTU {0}', 'VM', 'VMs', 'VLANs', 'GB', 'KB', 'MB', 'Backup', 'Firewall', 'Router', 'Switch', 'Server', 'Hypervisor', 'Storage', 'Internet', 'WAN',
  'Ctrl+O', 'Ctrl+S', 'Ctrl+Shift+S', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Shift+V', 'Ctrl+Shift+G', 'Ctrl+Shift+]', 'Ctrl+Shift+[', 'Esc', 'Enter', 'AIR GAP', 'Pasted image', 'Rack {0}', 'Rack 1', 'ID', 'ID {0}', 'ID {0}{1}', 'Visio', 'Orange',
  'Engine:', 'Marker {0}', 'NFD', 'NFKD', 'DEFAULT', 'Bahnschrift', 'Hostname', 'Visio (.vsdx)', 'Iso', 'Cluster', 'Text', 'Trunk {0}', 'untagged', 'cluster ×{0}', 'Iso {0}', 'Compute', 'Name', 'Racks', 'Rack', 'Schuko', 'Schuko (CEE 7/3)', 'Position', 'Auto', 'Design', 'Modern', 'Virtual switch', 'disabled hidden', 'Whiteboard', 'tagged frame', 'no model type', 'tagged shape', 'group "{0}" (one device of its kind)', ', own type: colour and dash kept',
  'checked disabled', 'xMidYMid meet', 'Management', 'VMs · {0}', '{0} VLANs']);
const looks = k => {
  if (KEEP.has(k) || /[<>]/.test(k)) return false;
  const t = k.replace(/\{\d\}/g, '').replace(/&#?\w+;/g, '');
  if (!/[A-Za-z]{3}/.test(t) || /[<>;]|^data:|^http|^[\w-]+\.[\w-]+$|^--|^[.#]|=\\?"|px|^[a-zA-Z0-9-]+:|^use strict$|rgb|\.svg|^xMid|^\[|^type="/.test(t) && !/[a-z] [a-z]/.test(t)) return false;
  if (/^(use strict|"Segoe UI|\.vx-|#tip|#vsdx|b-undo|b-redo|translate\(|viewBox=|display:|margin|xlink:)/.test(k)) return false;
  return (/[A-Z][a-z]/.test(t) && !/^[a-z]+[A-Z]\w*$/.test(t.trim())) || /[a-z]{3,} [a-z]{2,}/i.test(t) || /^[A-Z]{4,}$/.test(t) || /…/.test(t);
};
// console messages: never shown
const CONSOLE = /console\.(info|warn|log|error)\(\s*$/;

let missing = 0, failed = 0;
function page(name, sources, dict, emit, { html = null, quiet = /^$/ } = {}) {
  const used = new Set(), open = new Map();
  for (const js of sources) {
    const same = translateJs(js, {}, emit);
    if (same !== js) { failed++; console.log(`${name}: not the same text after reading it`); }
    const out = translateJs(js, dict, emit, (k, L, known) => { if (!known && looks(k.trim()) && !quiet.test(k) && !CONSOLE.test(js.slice(Math.max(0, L.start - 30), L.start))) open.set(k.trim(), js.slice(0, L.start).split('\n').length); }, k => used.add(k));
    if (!/^\s*(?:import|export)\b/m.test(js)) { try { new vm.Script(out); } catch (e) { failed++; console.log(`${name}: does not parse after translation: ${e.message}`); } }
  }
  if (html != null) translateHtml(html, dict, k => { if (Object.hasOwn(dict, k)) used.add(k); else if (looks(k)) open.set(k, 'html'); });
  const gone = Object.keys(dict).filter(k => !used.has(k));
  const values = Object.entries(dict).filter(([k, v]) => [...v.matchAll(/\{(\d)/g)].some(m => !k.includes(`{${m[1]}}`)));
  console.log(`${name}: ${used.size} of ${Object.keys(dict).length} entries used, ${open.size} texts without German, ${values.length} with a wrong value`);
  for (const [k, l] of open) console.log(`  missing (line ${l}): ${JSON.stringify(k)}`);
  for (const [k] of values) console.log(`  value: ${JSON.stringify(k)}`);
  if (ALL) for (const k of gone) console.log(`  unused: ${JSON.stringify(k)}`);
  missing += open.size; failed += values.length;
  return gone;
}
const wb = read('tools/whiteboard.html');
page('tools/whiteboard.html', scripts(wb), WHITEBOARD_DE, 'runtime', { html: wb });
page('engine in the whiteboard', ['tools/iso-arrange.mjs', 'tools/iso-layer.mjs', 'tools/model.mjs', 'tools/marks.mjs', 'engine/ports.mjs', 'engine/power.mjs'].map(read), { ...ENGINE_DE, ...ENGINE_TEXTS_DE }, 'runtime', { quiet: /./ });
const ix = read('tools/interactive.html');
page('interactive page', [...scripts(ix), read('tools/interactive-virtual.js'), read('tools/interactive-visio.js')], INTERACTIVE_DE, 'static', { html: ix });
// the texts the interactive page gets from the build: T`…` / T('…') in these modules
{
  const marked = new Set();
  for (const f of ['tools/virtual.mjs', 'tools/interactive.mjs']) {
    for (const m of read(f).matchAll(/\bT(`(?:[^`\\]|\\.|\$\{[^`]*?\})*`|\('(?:[^'\\]|\\.)*'\))/g)) marked.add(m[1].slice(0, 30));
  }
  const texts = new Set();
  const { literals } = await import('./page-i18n.mjs');
  const walk = (js, from, to) => { for (const L of literals(js, from, to)) { if (L.prev === 'T' || (L.prev === '(' && L.prev2 === 'T')) texts.add(L.parts.map((p, i) => p + (i < L.exprs.length ? `{${i}}` : '')).join('')); for (const [a, b] of L.exprs) walk(js, a, b); } };
  for (const f of ['tools/virtual.mjs', 'tools/interactive.mjs']) { const js = read(f); walk(js, 0, js.length); }
  const open = [...texts].filter(k => !Object.hasOwn(INTERACTIVE_TEXTS_DE, k) && looks(k)), gone = Object.keys(INTERACTIVE_TEXTS_DE).filter(k => !texts.has(k));
  console.log(`interactive build: ${texts.size} marked texts, ${open.length} without German`);
  for (const k of open) console.log(`  missing: ${JSON.stringify(k)}`);
  if (ALL) for (const k of gone) console.log(`  unused: ${JSON.stringify(k)}`);
  missing += open.length;
}
process.exitCode = failed || (STRICT && missing) ? 1 : 0;
