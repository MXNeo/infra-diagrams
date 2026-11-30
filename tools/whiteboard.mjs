// Whiteboard page builder: ONE self-contained HTML page (no server, no network, works from file://) that holds the
// whiteboard UI (tools/whiteboard.html), the drawing, the environment model derived from it and, unless
// noEngine, the engine for the browser with the project data it reads (tools/standalone.mjs editorData): components,
// designs, tokens, only the brands used (safe fields only) and only the images used.
//   project:  node tools/make-whiteboard.mjs <input> [options]
//             node tools/edit.mjs --standalone <input> --whiteboard [options]
//   skill:    node infra-diagrams.mjs editor <input> --whiteboard [options]
//   <input>   model.json (opens as a drawing) | whiteboard.json ("Save whiteboard JSON") | a saved .whiteboard.html
//             (its drawing, model and the device fronts it uses go into a fresh page with the current engine)
//   --audience extern (default): no vendor material at all: no library fronts, no stencil reader, no stencil library;
//             references to library / stencil fronts and their names are removed from the drawing and the model
//             (an intern page rebuilt as extern is safe to pass on). intern: the library fronts the drawing uses, the
//             stencil reader (Add tab > Stencils: open the stencil folder, browse, drag, replace fronts) and the
//             INTERNAL badge (licensed stencil material: keep such files internal, never in git)
//   --library <vendor,...|all>  intern: also the asset library's fronts of these vendors as built-in fronts
//   --embed <vendor,...|all|folder>  intern, optional (variant A): a whole stencil catalogue IN the page (folder tree,
//             fronts as gzip + Base64): an asset library's vendors, or a folder (asset library with index.json, or
//             stencils .vssx/.zip and loose SVG/PNG/JPEG, converted here). Large (≈ 45-70 KB per master, 27 MB for
//             one 380-master stencil) and a forwardable copy of licensed material: prefer opening the folder in the
//             page. --views front,rear,other (default all) and --budget-mb N (default 64) limit it.
//   --language en | de   the language the page opens in and of every picture made from it, stored in the drawing (the
//             page's menu switches it); without it the drawing's or model's "language", else the default of the workspace
//   --no-engine  the plain whiteboard (no engine fronts, no Iso / Racks); check list and model still work
//   --lib <library> | --workspace <B>  the asset library of the fronts the model uses ("lib:<vendor>/<slug>"): that
//             folder, or the workspace's library/; without them the model's "library" (relative to the model file), else
//             INFRA_DIAGRAMS_ASSET_LIBRARY or <project>/asset-library
// Output: <input stem>.whiteboard.html next to the input (an .html input is rebuilt in place) unless out;
// one JSON line { ok, file, bytes, audience, images, palette, engine, stencils, warnings }.
// Deterministic: the same input, project data, asset library and options give the same file.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { editorData } from './standalone.mjs';
import { usableModel } from './model.mjs';
import { libraryDir, readIndex } from '../engine/library.mjs';
import { stencils, stencilFiles, masters, body, mediaFormat, BODY_FORMATS, viewOf, stencilUnits, slug, rasterToSvg } from './vssx.mjs';
import { emfToSvg } from '../engine/emf.mjs';
import { languageOf } from '../engine/i18n.mjs';
import { sourceLeaks, sourceTexts, stripSources } from '../engine/power.mjs';
import { applyLanguage } from '../engine/workspace.mjs';
import { translateJs, runtimeSource } from './page-i18n.mjs';
import { WHITEBOARD_DE, ENGINE_DE } from './i18n-whiteboard.mjs';
import { ENGINE_TEXTS_DE } from '../engine/i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = 'tools/whiteboard.html';
const jsonInHtml = v => JSON.stringify(v).replace(/</g, '\\u003c');   // never "</script>" inside a script element
const scriptSafe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const blockRe = id => new RegExp(`(<script type="application\\/json" id="${id}">)[\\s\\S]*?(<\\/script>)`);
// the first block of that id whose content is JSON (a block opening quoted inside page code is skipped)
const jsonOf = (html, id) => { for (const m of html.matchAll(new RegExp(`<script type="application\\/json" id="${id}">([\\s\\S]*?)<\\/script>`, 'g'))) { try { return JSON.parse(m[1]); } catch { /* not this one */ } } return null; };
const textOf = (html, id) => { const a = html.indexOf(`<script type="text/plain" id="${id}">`); if (a < 0) return ''; const s = html.indexOf('>', a) + 1; return html.slice(s, html.indexOf('</script>', s)); };
const LIBREF = /^lib:[\w.-]+\/[\w.-]+$/;
const isOwn = k => /^own(-internal)?\//.test(k);

// the browser engine / stencil kit: given (source or function), else prebuilt in the skill data
function prebuilt(v, rel, what) {
  if (typeof v === 'function') return v();
  if (typeof v === 'string') return v;
  const f = path.join(ROOT, rel);
  if (!fs.existsSync(f)) throw new Error(`${rel} missing (${what}): in the project use tools/make-whiteboard.mjs or tools/edit.mjs --standalone, the skill bundle has it built in`);
  return fs.readFileSync(f, 'utf8');
}

// ---------- variant A: a stencil catalogue embedded at build time ----------
function fromLibrary(dir, vendors, views) {
  const index = readIndex(dir); if (!index) throw new Error(`asset library not found (${path.join(dir, 'index.json')}); set INFRA_DIAGRAMS_ASSET_LIBRARY`);
  const out = [];
  for (const [k, e] of Object.entries(index).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const v = e.vendor ?? k.split('/')[0];
    if (vendors && !vendors.includes('all') && !vendors.includes(v)) continue;
    if (!views.includes(e.view ?? 'other')) continue;
    const f = path.join(dir, e.file ?? '-'); if (!fs.existsSync(f) || !/\.svg$/i.test(f)) continue;
    const origin = String(e.source?.origin ?? '').split('!').pop() || '(asset library)';
    out.push({ k, v, n: e.name ?? k, view: e.view ?? 'other', u: e.u ?? null, a: e.aspect, s: e.size, p: [v.charAt(0).toUpperCase() + v.slice(1), origin],
      st: origin.replace(/\.[^.]+$/, ''), m: e.source?.master ?? e.name, svg: () => fs.readFileSync(f, 'utf8') });
  }
  return out;
}
function fromFolder(dir, views, skipped) {
  if (fs.existsSync(path.join(dir, 'index.json'))) return fromLibrary(dir, null, views);
  const out = [], imgs = [];
  const walk = (d, rel) => { for (const n of fs.readdirSync(d).sort()) { if (n.startsWith('.')) continue; const f = path.join(d, n), r = rel ? `${rel}/${n}` : n; if (fs.statSync(f).isDirectory()) walk(f, r); else if (/\.(svg|png|jpe?g|webp)$/i.test(n)) imgs.push(r); } };
  walk(dir, '');
  const root = path.basename(dir);
  for (const r of stencilFiles(dir)) {
    let list; try { list = stencils(path.join(dir, r), m => skipped.push(m)); } catch (e) { skipped.push(`${r}: ${e.message}`); continue; }
    for (const s of list) {
      const p = [root, ...r.split(/[\\/]/), ...(s.inner ? [s.inner] : [])], v = slug(String(s.name).split(/[-_ ]/)[0]) || 'stencil';
      for (const m of masters(s.zip)) {
        const view = viewOf(m.name); if (!views.includes(view)) continue;
        out.push({ k: `${v}/${slug(m.name)}`, v, n: m.name, view, u: null, p, root, st: s.name, m: m.name, svg: () => {
          const b = body(s.zip, m); if (!b) throw new Error('geometry-only master');
          const buf = s.zip.read(b), fmt = mediaFormat(buf); if (!BODY_FORMATS.includes(fmt)) throw new Error(`${fmt} body`);
          return (fmt === 'emf' ? emfToSvg(buf) : rasterToSvg(buf)).svg;
        } });
      }
    }
  }
  for (const r of imgs) {   // loose front images: an entry each, under their folder (the first folder is the "vendor")
    const seg = r.split('/'), stem = seg[seg.length - 1].replace(/\.[^.]+$/, ''), v = slug(seg.length > 1 ? seg[0] : 'images'), view = viewOf(stem.replace(/[-_]/g, ' '));
    if (!views.includes(view)) continue;
    out.push({ k: `${v}/${slug(stem)}`, v, n: stem.replace(/[-_]+/g, ' '), view, u: null, p: [root, ...seg.slice(0, -1)], root, st: null, m: null, svg: () => {
      const buf = fs.readFileSync(path.join(dir, r));
      return /\.svg$/i.test(r) ? buf.toString('utf8') : rasterToSvg(buf).svg;
    } });
  }
  return out;
}
const svgSize = svg => { const m = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg); return m ? [+m[1], +m[2]] : null; };
const gz64 = svg => zlib.gzipSync(Buffer.from(svg, 'utf8'), { level: 9 }).toString('base64');

// ---------- extern: the drawing and the model without library / stencil fronts and their names ----------
function scrub(v, names, n) {
  if (Array.isArray(v)) return v.map(x => scrub(x, names, n));
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string' && LIBREF.test(x) && !isOwn(x.slice(4))) { n.refs++; continue; }
    if (typeof x === 'string' && ['sub', 'name', 'title', 'label', 'text'].includes(k) && names.has(x.trim().toLowerCase())) { n.names++; continue; }
    o[k] = scrub(x, names, n);
  }
  return o;
}

// the asset library of the page: --lib, the workspace's library/, the model's "library" (relative to the model file);
// set as INFRA_DIAGRAMS_ASSET_LIBRARY while the page is built, so every lookup (trial render, index, names) uses it
export function whiteboardFile(src, opts = {}) {
  let model = null;
  if (!opts.lib && !/\.html?$/i.test(src)) { try { const o = JSON.parse(fs.readFileSync(src, 'utf8')); model = o.model ?? o; } catch { /* reported below */ } }
  const dir = opts.lib ? path.resolve(opts.lib) : typeof model?.library === 'string' && model.library ? path.resolve(path.dirname(path.resolve(src)), model.library) : null;
  const KEY = 'INFRA_DIAGRAMS_ASSET_LIBRARY', before = process.env[KEY];
  if (dir) process.env[KEY] = dir;
  try { return whiteboardPage(src, opts); } finally { if (dir) { if (before === undefined) delete process.env[KEY]; else process.env[KEY] = before; } }
}
// the texts of the page's own scripts as __t("…") calls and the script that defines them in front (tools/page-i18n.mjs):
// the German table holds only what this page uses, so a page without the stencil library carries none of its texts
function withLanguages(tpl, engine) {
  const used = new Set(), hit = k => used.add(k);
  const html = tpl.replace(/(<script(?: id="wb-stencils")?>)([\s\S]*?)(<\/script>)/g, (m, a, js, b) => a + translateJs(js, WHITEBOARD_DE, 'runtime', undefined, hit) + b);
  const dict = { ...(engine ? { ...ENGINE_DE, ...ENGINE_TEXTS_DE } : {}), ...Object.fromEntries(Object.entries(WHITEBOARD_DE).filter(([k]) => used.has(k) || k === 'Architecture Whiteboard' || runtimeTexts.includes(k))) };
  const MODEL_BLOCK = /(<script type="application\/json" id="wb-model">[\s\S]*?<\/script>\n)/;
  if (!MODEL_BLOCK.test(html)) throw new Error(`${TEMPLATE}: wb-model block missing`);
  return html.replace(MODEL_BLOCK, (m, a) => `${a}<script id="wb-i18n">\n${scriptSafe(runtimeSource(dict))}\n</script>\n`);
}
// what tools/page-i18n.mjs itself says in the page
const runtimeTexts = Object.keys(WHITEBOARD_DE).filter(k => k.startsWith('The page is now') || k.startsWith('The drawing is too large') || k.endsWith(' (link type)'));

function whiteboardPage(src, { audience: audience0, language, workspace, library, embed, views: views0, budgetMb, out, runtime, kit, noEngine = false, keepLibrary = false } = {}) {
  const text0 = fs.readFileSync(src, 'utf8'), isHtml = /\.html?$/i.test(src);
  let docData, model = null;
  if (isHtml) {
    docData = jsonOf(text0, 'wb-doc');
    if (!docData) throw new Error(`${src}: no embedded whiteboard document`);
    const mj = jsonOf(text0, 'wb-model') ?? {};
    model = mj.model ?? (docData.format === 'wb-1' ? null : docData.model ?? null);
  } else {
    const o = JSON.parse(text0);
    if (o.format === 'wb-1') docData = o;
    else { model = o.model ?? o; if (!model.sites && !model.devices) throw new Error(`${src}: neither an environment model nor a whiteboard`); docData = { model }; }
  }
  const savedEng = isHtml ? jsonOf(text0, 'wb-engine-data') : null, savedLib = isHtml ? jsonOf(text0, 'wb-stencil-lib') : null;
  // language: the flag, the drawing's own, its model's, the workspace's default
  const was = languageOf(docData.language ?? model?.language, '"language"'), holder = { language: was ?? undefined };
  const lang = applyLanguage(holder, { flag: language, workspace, file: src });
  if (lang && lang !== (was ?? null)) {
    if (model) model = { ...model, language: lang };
    if (docData.format === 'wb-1') docData = { ...docData, language: lang, ...((was ?? 'en') !== lang ? { relabel: was ?? 'en' } : {}) }; else docData = { ...docData, model };
  }
  const audience = audience0 ?? savedEng?.audience ?? (library || embed ? 'intern' : 'extern');
  if (!['intern', 'extern'].includes(audience)) throw new Error('--audience must be intern or extern');
  if (library && audience !== 'intern') throw new Error('--library needs --audience intern (vendor stencil images are licensed for internal use)');
  if (embed && audience !== 'intern') throw new Error('--embed needs --audience intern (vendor stencil fronts are licensed for internal diagrams only)');
  const warnings = [];

  // extern: no library / stencil fronts, not even their names (a saved intern page rebuilt as extern drops all of it)
  let scrubbed = null;
  const sources = audience === 'extern' ? [...new Set([...sourceTexts(docData), ...sourceTexts(model)])] : [];
  if (audience === 'extern') {
    // where values come from stays inside; only the marks of what was entered by hand stay (a later import keeps it)
    docData = stripSources(docData, true); if (model) model = stripSources(model, true);
    const names = new Set(), add = s => { if (typeof s === 'string' && s.trim().length > 2) names.add(s.trim().toLowerCase()); };
    const engIdx = savedEng?.text?.['asset-library/index.json'] ? JSON.parse(savedEng.text['asset-library/index.json']) : {};
    for (const [k, e] of Object.entries(engIdx)) if (!isOwn(k)) { add(e.name); add(e.source?.master); }
    for (const e of savedLib?.entries ?? []) { add(e.n); add(e.m); }
    for (const c of savedEng?.catalogue ?? []) add(c.name);
    const realIdx = readIndex(libraryDir({})) ?? {}, refs = new Set();
    const scan = v => { if (Array.isArray(v)) return v.forEach(scan); if (!v || typeof v !== 'object') return; for (const x of Object.values(v)) { if (typeof x === 'string' && LIBREF.test(x)) refs.add(x.slice(4)); else scan(x); } };
    scan(docData); scan(model);
    for (const k of refs) if (realIdx[k]) { add(realIdx[k].name); add(realIdx[k].source?.master); }
    const n = { refs: 0, names: 0 };
    docData = scrub(docData, names, n); if (model) model = scrub(model, names, n);
    if (n.refs || n.names || sources.length) scrubbed = { ...n, ...(sources.length ? { sources: sources.length } : {}) };
  }

  let tpl = fs.readFileSync(path.join(ROOT, TEMPLATE), 'utf8').replace(/\r\n/g, '\n');
  for (const id of ['wb-doc', 'wb-model']) if (!blockRe(id).test(tpl)) throw new Error(`${TEMPLATE}: ${id} block missing`);
  const STL_RE = /<script id="wb-stencils">[\s\S]*?<\/script>\n?/;
  if (!STL_RE.test(tpl)) throw new Error(`${TEMPLATE}: stencil library script (wb-stencils) missing`);
  let info = { engine: false }, stencilInfo = { kit: false };
  const intern = audience === 'intern' && !noEngine;
  if (!noEngine) {
    const MARK = '<!--wb-engine-->';
    if (!tpl.includes(MARK)) throw new Error(`${TEMPLATE}: marker ${MARK} missing`);
    const lib = libraryDir({}), index = readIndex(lib) ?? {};
    // library fronts the drawing uses (Add tab, stencils), palette of --library
    const libRefs = new Set();
    const scan = v => { if (Array.isArray(v)) return v.forEach(scan); if (!v || typeof v !== 'object') return;
      for (const x of Object.values(v)) { if (typeof x === 'string' && LIBREF.test(x) && !isOwn(x.slice(4))) libRefs.add(x); else scan(x); } };
    scan(docData.elements ?? []); scan(docData.pdus ?? []); scan(model?.devices ?? []);
    let palette = [];
    if (library) {
      if (!readIndex(lib)) throw new Error(`asset library not found (${path.join(lib, 'index.json')}); set INFRA_DIAGRAMS_ASSET_LIBRARY`);
      const want = String(library).split(',').map(s => s.trim()).filter(Boolean);
      palette = Object.entries(index).filter(([k, e]) => e.view === 'front' && e.u && (want.includes('all') || want.includes(e.vendor ?? k.split('/')[0]))).map(([k]) => `lib:${k}`).sort();
      if (!palette.length) throw new Error(`no library fronts match --library ${library}`);
    }
    // fronts a saved page carries itself (picked from the stencil folder): they win over the asset library's
    const pageIdx = savedEng?.text?.['asset-library/index.json'] ? JSON.parse(savedEng.text['asset-library/index.json']) : {};
    const pageHas = k => { const e = pageIdx[k]; return !!e && (savedEng.text[`asset-library/${e.file}`] != null || savedEng.base64?.[`asset-library/${e.file}`] != null); };
    const extraLib = intern ? [...new Set([...[...libRefs].filter(r => index[r.slice(4)] && !pageHas(r.slice(4))), ...palette])].sort() : [];
    // trial render of the model (images it reads are embedded); own images and fronts not in the library are left out
    const own = a => typeof a === 'string' && /^lib:own(-internal)?\//.test(a), missing = a => typeof a === 'string' && a.startsWith('lib:') && (!index[a.slice(4)] || pageHas(a.slice(4)));
    // consumption, supplies or sources that cannot be used stay in the drawing and are named there (Issues)
    const usable = usableModel(model ?? {});
    for (const x of usable.dropped) warnings.push(`${x.id}: "${x.key}" is kept in the drawing, but not used (${x.why})`);
    const trial = model && (model.devices ?? []).length ? { ...model, devices: usable.model.devices.map(d => (own(d.asset) || missing(d.asset) ? (({ asset, ...r }) => r)(d) : d)) }
      : { title: 'empty', sites: [{ id: 'a', name: 'A' }], devices: [{ id: 'x', type: 'server', site: 'a' }] };
    const { text, base64 } = editorData({ model: trial }, audience, { extraLib });
    // the library index holds only what is embedded (never the whole catalogue of the asset library)
    const embedded = k => text[k] != null || base64[k] != null;
    const idx0 = text['asset-library/index.json'] ? JSON.parse(text['asset-library/index.json']) : {};
    const keep = Object.fromEntries(Object.entries(idx0).filter(([, e]) => e.file && embedded(`asset-library/${e.file}`)));
    for (const k of Object.keys(base64)) if (k.startsWith('asset-library/') && !Object.values(keep).some(e => `asset-library/${e.file}` === k)) delete base64[k];
    for (const k of Object.keys(text)) if (k.startsWith('asset-library/') && k !== 'asset-library/index.json' && !Object.values(keep).some(e => `asset-library/${e.file}` === k)) delete text[k];
    if (intern) for (const r of libRefs) {
      const k = r.slice(4); if (!pageHas(k)) continue;
      const e = pageIdx[k], f = `asset-library/${e.file}`;
      if (savedEng.text[f] != null) text[f] = savedEng.text[f]; else base64[f] = savedEng.base64[f];
      keep[k] = e;
    }
    const sorted = Object.fromEntries(Object.entries(keep).sort(([a], [b]) => (a < b ? -1 : 1)));
    if (Object.keys(sorted).length) text['asset-library/index.json'] = JSON.stringify(sorted, null, 1); else delete text['asset-library/index.json'];
    // images pasted into the page and used as device fronts: "own" (own drawing, may go outside), "own-internal"
    const brands = JSON.parse(text['brands.json'] ?? '{}');
    brands.own = { name: 'Own image', category: '', extern: true, assets: {} };
    brands['own-internal'] = { name: 'Own image (internal)', category: '', extern: false, assets: {} };
    text['brands.json'] = JSON.stringify(brands, null, 1);
    const catalogue = Object.entries(sorted).filter(([k, e]) => e.view === 'front' && (palette.includes(`lib:${k}`) || libRefs.has(`lib:${k}`)) && !e.source?.path)
      .map(([k, e]) => ({ key: k, vendor: e.vendor ?? k.split('/')[0], name: e.name ?? k, u: e.u ?? null, aspect: e.aspect ?? null }));
    const engine = scriptSafe(prebuilt(runtime, 'editor/runtime.js', 'browser engine'));
    const data = { text, base64, audience, catalogue };
    tpl = tpl.replace(MARK, () => `${MARK}\n<script type="application/json" id="wb-engine-data">${jsonInHtml(data)}</script>\n<script id="wb-engine">\n${engine}</script>`);
    const notShown = audience === 'extern' ? [...libRefs] : [];
    info = { engine: true, images: Object.keys(sorted).length, palette: catalogue.length, ...(notShown.length ? { notEmbedded: notShown, note: 'library fronts need --audience intern; the extern page shows neutral fronts' } : {}) };
  }

  if (intern) {
    // the stencil library (Add tab > Stencils): the reader (kit), and with --embed a whole catalogue (variant A)
    const entries = [], lines = [], skipped = [];
    let embeddedBytes = 0;
    if (embed) {
      const views = String(views0 ?? 'front,rear,other').split(',').map(s => s.trim()), budget = +(budgetMb ?? 64) * 1e6;
      const asDir = fs.existsSync(embed) && fs.statSync(embed).isDirectory();
      const list = asDir ? fromFolder(path.resolve(embed), views, skipped) : fromLibrary(libraryDir({}), String(embed).split(',').map(s => s.trim()), views);
      const seen = new Set();
      for (const e of list) {
        let k = e.k, i = 2; while (seen.has(k)) k = `${e.k}-${i++}`; seen.add(k);
        let svg; try { svg = e.svg(); } catch (err) { skipped.push(`${e.n}: ${err.message}`); continue; }
        const line = `${k}\tg:${gz64(svg)}`;
        if (embeddedBytes + line.length > budget) { skipped.push(`${e.n}: over the --budget-mb`); continue; }
        const size = e.s ?? svgSize(svg) ?? [3, 1], aspect = e.a ?? +(size[0] / size[1]).toFixed(4);
        entries.push({ k, v: e.v, n: e.n, view: e.view, u: e.u ?? stencilUnits(e.n, e.view, aspect), a: aspect, s: size, p: e.p, ...(e.root ? { root: e.root } : {}), ...(e.st ? { st: e.st } : {}), ...(e.m ? { m: e.m } : {}) });
        lines.push(line); embeddedBytes += line.length + 1;
      }
      const mb = (embeddedBytes / 1e6).toFixed(1);
      warnings.push(`--embed: ${entries.length} stencil fronts (${mb} MB) are IN this page: a copy of licensed material that is easy to forward; internal use only. Prefer "Open stencil folder…" in the page (nothing embedded).`);
      if (embeddedBytes > 10e6) warnings.push(`--embed: the page is large (${mb} MB of fronts); every save rewrites it. Limit it with --views front, a vendor, a smaller folder or --budget-mb.`);
    }
    // a saved page that kept its embedded library
    if (savedLib?.keepAll && savedLib.entries?.length) {
      const have = new Set(entries.map(e => e.k)), bl = new Map(textOf(text0, 'wb-stencil-blobs').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('\t')), l]));
      for (const e of savedLib.entries) if (!have.has(e.k) && bl.has(e.k)) { entries.push(e); lines.push(bl.get(e.k)); embeddedBytes += bl.get(e.k).length + 1; }
    }
    const kitSrc = scriptSafe(prebuilt(kit, 'editor/stencil-kit.js', 'stencil reader'));
    const lib = { format: 'wb-stencils@1', origin: embed ? `--embed ${embed}` : savedLib?.origin ?? null, keepAll: !!(keepLibrary || savedLib?.keepAll), entries };
    const inject = (entries.length ? `<script type="application/json" id="wb-stencil-lib">${jsonInHtml(lib)}</script>\n<script type="text/plain" id="wb-stencil-blobs">${lines.join('\n')}</script>\n` : '')
      + `<script id="wb-stencil-kit">\n${kitSrc}</script>\n`;
    tpl = tpl.replace('<script id="wb-stencils">', () => inject + '<script id="wb-stencils">');
    stencilInfo = { kit: true, kitBytes: Buffer.byteLength(kitSrc), ...(embed || entries.length ? { embedded: entries.length, embeddedBytes, ...(skipped.length ? { skipped: skipped.length, skippedFirst: skipped.slice(0, 5) } : {}) } : {}) };
  } else tpl = tpl.replace(STL_RE, '');   // extern (or no engine): no stencil library code at all
  tpl = withLanguages(tpl, !noEngine);

  const html = tpl.replace(blockRe('wb-doc'), (m, a, b) => a + jsonInHtml(docData) + b).replace(blockRe('wb-model'), (m, a, b) => a + jsonInHtml(model ? { model } : {}) + b);
  // leak check: no source text that the page without any "source" does not have anyway
  if (sources.length) {
    const bare = v => (Array.isArray(v) ? v.map(bare) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== 'source' || x?.model || x?.kind).map(([k, x]) => [k, bare(x)])) : v);
    const n = sourceLeaks(sources, html, [tpl, JSON.stringify(bare(docData)), JSON.stringify(bare(model))].join('\n')).length;
    if (n) throw new Error(`leak check failed: ${n} source text(s) of values in an extern page (nothing written)`);
  }
  const target = path.resolve(out ?? (isHtml ? src : src.replace(/(\.model|\.whiteboard)?\.json$/i, '') + '.whiteboard.html'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
  return { ok: true, file: target, bytes: Buffer.byteLength(html), audience, ...info, stencils: stencilInfo, ...(scrubbed ? { scrubbed } : {}), ...(warnings.length ? { warnings } : {}) };
}

// CLI: <input> [--out <file>] [--audience intern|extern] [--library <vendors>] [--embed <vendors|folder>] [--views …]
//      [--budget-mb N] [--keep-library] [--no-engine]; one JSON line; returns the exit code
export const WB_VALUED = ['--language', '--out', '--audience', '--library', '--embed', '--views', '--budget-mb', '--lib', '--workspace'];
export function whiteboardCli(argv, { runtime, kit } = {}) {
  const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
  const src = argv.find((a, i) => !a.startsWith('--') && !WB_VALUED.includes(argv[i - 1]));
  try {
    if (!src) throw new Error('usage: <model.json | whiteboard.json | file.whiteboard.html> [--out <file>] [--audience intern|extern] [--language en|de] [--lib <library> | --workspace <B>] [--library <vendor,...|all>] [--embed <vendor,...|all|folder>] [--views front,rear,other] [--budget-mb N] [--no-engine]');
    const lib = opt('--lib') ?? (opt('--workspace') ? path.join(opt('--workspace'), 'library') : undefined);
    console.log(JSON.stringify(whiteboardFile(src, { lib, language: opt('--language'), workspace: opt('--workspace'), audience: opt('--audience'), library: opt('--library'), embed: opt('--embed'), views: opt('--views'), budgetMb: opt('--budget-mb'),
      out: opt('--out'), noEngine: argv.includes('--no-engine'), keepLibrary: argv.includes('--keep-library'), runtime, kit })));
    return 0;
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
}

