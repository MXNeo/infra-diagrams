// Structural check of a .vsdx package, without Visio.
//   node tools/vsdx-check.mjs <file.vsdx> [...]      (also: node tools/vsdx.mjs check <file.vsdx>)
// Reads the package back with the repository's own ZIP reader (tools/zip.mjs) and media sniffing (tools/vssx.mjs)
// and checks the OPC / VSDX rules a reader relies on:
//   ZIP: every entry inflates, no duplicates, [Content_Types].xml first
//   XML: every .xml / .rels part well-formed (own strict tokenizer, independent of the writer), roots + namespaces
//   OPC: content type for every part (Default by extension or Override), every Override exists, relationship ids
//        unique, every internal target exists, relationship types fit their source part
//   VSDX ([MS-VSDX] 2.3): package -> document (drawing.main+xml) -> windows (Visio refuses a file without) and pages (pages+xml) -> page (page+xml) -> image;
//        Page ids unique, BackPage points to a Background page, page size > 0
//   shapes: ids unique per page, Type Shape|Group|Foreign|Guide, Group with sub-shapes, Foreign with ForeignData ->
//        image part (PNG/JPEG/... by content), numeric cells finite, Geometry rows numbered 1.. with known row
//        types, text runs (cp/pp) pointing at existing Character/Paragraph rows, styles and fonts defined
//   sections: names unique (but Geometry), rows of named sections (Property, User, Actions, Control, Hyperlink) with a
//        unique N that is a plain identifier and no IX, connection points with T="Connection", every cell once
//   glue: every <Connect> from a 1-D shape (BeginX/EndX, part 9/12) to an existing shape and connection point
//        (Connections.Xn, part 99+n), matching the connector's PAR(PNT(Sheet.N!Connections.Xn,...)) formula, and
//        every glue formula backed by a <Connect>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openZip } from './zip.mjs';
import { mediaFormat } from './vssx.mjs';

const NS = 'http://schemas.microsoft.com/office/visio/2012/main';
const NS_OLD = 'http://schemas.microsoft.com/office/visio/2011/1/core';   // [MS-VSDX] examples
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const VREL = 'http://schemas.microsoft.com/visio/2010/relationships/';
const CT = {
  main: 'application/vnd.ms-visio.drawing.main+xml', pages: 'application/vnd.ms-visio.pages+xml', page: 'application/vnd.ms-visio.page+xml',
  masters: 'application/vnd.ms-visio.masters+xml', master: 'application/vnd.ms-visio.master+xml', windows: 'application/vnd.ms-visio.windows+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml', app: 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
  rels: 'application/vnd.openxmlformats-package.relationships+xml',
};
const IMAGE_CT = ['image/png', 'image/jpeg', 'image/gif', 'image/bmp', 'image/tiff', 'image/x-emf'];
// relationship types a source part may have ([MS-VSDX] 2.3.3)
const ALLOWED = {
  '': [VREL + 'document', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties',
    'http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail'],
  'visio/document.xml': [VREL + 'pages', VREL + 'masters', VREL + 'windows', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme', VREL + 'connections', VREL + 'recordsets', VREL + 'comments', VREL + 'extensions', VREL + 'validation'],
  pages: [VREL + 'page'],
  page: ['http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', VREL + 'master'],
};
const GEOMETRY_ROWS = ['MoveTo', 'LineTo', 'ArcTo', 'EllipticalArcTo', 'Ellipse', 'InfiniteLine', 'NURBSTo', 'PolylineTo', 'SplineStart', 'SplineKnot',
  'RelMoveTo', 'RelLineTo', 'RelCubBezTo', 'RelQuadBezTo', 'RelEllipticalArcTo'];
const NAMED_SECTIONS = ['Property', 'User', 'Actions', 'Control', 'Hyperlink', 'ActionTag'];
const NUMERIC = new Set(['PinX', 'PinY', 'Width', 'Height', 'LocPinX', 'LocPinY', 'Angle', 'BeginX', 'BeginY', 'EndX', 'EndY', 'LineWeight', 'Rounding',
  'TxtPinX', 'TxtPinY', 'TxtWidth', 'TxtHeight', 'TxtLocPinX', 'TxtLocPinY', 'TxtAngle', 'FillForegndTrans', 'LineColorTrans', 'ImgWidth', 'ImgHeight', 'X', 'Y', 'A', 'B', 'C', 'D', 'Size']);

// ---------- strict XML well-formedness (independent of tools/vsdx.mjs) ----------
export function xmlTree(s, name) {
  const errs = [];
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  let i = 0;
  const root = { tag: '#doc', attrs: {}, kids: [] }, stack = [root];
  const fail = m => { errs.push(`${name}: ${m} (offset ${i})`); };
  if (s.startsWith('<?xml')) { const e = s.indexOf('?>'); if (e < 0) { fail('broken XML declaration'); return { errs }; } i = e + 2; }
  const ent = t => { for (const m of t.matchAll(/&([^;\s]*);?/g)) if (!/^(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+)$/.test(m[1]) || !m[0].endsWith(';')) return m[0]; return null; };
  const un = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
  let roots = 0;
  while (i < s.length && errs.length < 5) {
    const lt = s.indexOf('<', i);
    const textEnd = lt < 0 ? s.length : lt, txt = s.slice(i, textEnd);
    if (txt) {
      if (stack.length === 1 && txt.trim()) fail('text outside the root element');
      const bad = ent(txt); if (bad) fail(`bad entity ${bad}`);
      if (/>/.test(txt) && false) fail('');
      if (stack.length > 1) stack.at(-1).kids.push({ tag: '#text', text: un(txt) });
    }
    if (lt < 0) break;
    i = lt;
    if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i); if (e < 0) { fail('open comment'); break; } i = e + 3; continue; }
    if (s.startsWith('<![CDATA[', i)) { const e = s.indexOf(']]>', i); if (e < 0) { fail('open CDATA'); break; } stack.at(-1).kids.push({ tag: '#text', text: s.slice(i + 9, e) }); i = e + 3; continue; }
    if (s.startsWith('<?', i) || s.startsWith('<!', i)) { fail('processing instruction / DTD inside the document'); break; }
    const m = /^<(\/?)([A-Za-z_][\w.:-]*)/.exec(s.slice(i, i + 200));
    if (!m) { fail('"<" that starts no tag'); break; }
    let j = i + m[0].length;
    const attrs = {};
    for (;;) {
      const ws = /^\s*/.exec(s.slice(j, j + 50))[0]; j += ws.length;
      if (s[j] === '>' || s.startsWith('/>', j)) break;
      const am = /^([A-Za-z_][\w.:-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/.exec(s.slice(j, j + 100000));
      if (!am || !ws) { fail(`bad attribute in <${m[2]}>`); return { errs }; }
      if (am[1] in attrs) fail(`duplicate attribute ${am[1]} in <${m[2]}>`);
      const v = am[3] ?? am[4], bad = ent(v); if (bad) fail(`bad entity ${bad} in attribute ${am[1]}`);
      attrs[am[1]] = un(v);
      j += am[0].length;
    }
    const selfClose = s.startsWith('/>', j);
    i = j + (selfClose ? 2 : 1);
    if (m[1]) {
      if (Object.keys(attrs).length || selfClose) fail(`bad end tag </${m[2]}>`);
      if (stack.at(-1).tag !== m[2]) { fail(`</${m[2]}> closes <${stack.at(-1).tag}>`); break; }
      stack.pop();
      continue;
    }
    if (stack.length === 1 && ++roots > 1) fail('more than one root element');
    const el = { tag: m[2], attrs, kids: [] };
    stack.at(-1).kids.push(el);
    if (!selfClose) stack.push(el);
  }
  if (stack.length > 1 && !errs.length) errs.push(`${name}: <${stack.at(-1).tag}> not closed`);
  return { root: root.kids.find(k => k.tag !== '#text'), errs };
}
const kids = (el, tag) => (el?.kids ?? []).filter(k => k.tag === tag);
const kid = (el, tag) => kids(el, tag)[0];
const all = (el, tag, out = []) => { for (const k of el?.kids ?? []) { if (k.tag === tag) out.push(k); all(k, tag, out); } return out; };
const textOf = el => (el?.kids ?? []).map(k => (k.tag === '#text' ? k.text : textOf(k))).join('');

// part name -> its .rels part, relative target -> part name
const relsOf = p => { const d = path.posix.dirname(p), b = path.posix.basename(p); return p === '' ? '_rels/.rels' : `${d === '.' ? '' : d + '/'}_rels/${b}.rels`; };
const resolve = (src, t) => (t.startsWith('/') ? t.slice(1) : path.posix.normalize(path.posix.join(src === '' ? '' : path.posix.dirname(src), t)));

export function checkVsdx(buf) {
  const errors = [], notes = [], err = m => errors.push(m), note = m => notes.push(m);
  const stats = { pages: 0, background: 0, shapes: 0, groups: 0, pictures: 0, connectors: 0, glued: 0, images: 0 };
  let z;
  try { z = openZip(buf); } catch (e) { return { errors: [`not a ZIP: ${e.message}`], notes, summary: 'unreadable', stats }; }
  const names = z.names();
  if (new Set(names).size !== names.length) err('ZIP: duplicate entry names');
  if (names[0] !== '[Content_Types].xml') note(`[Content_Types].xml is not the first ZIP entry (first: ${names[0]})`);
  const parts = names.filter(n => !n.endsWith('/'));
  const data = {};
  for (const n of parts) { try { data[n] = z.read(n); } catch (e) { err(`ZIP: ${n}: ${e.message}`); } }
  const xml = {};
  for (const n of parts.filter(n => /\.(xml|rels)$/.test(n))) {
    const r = xmlTree(data[n]?.toString('utf8') ?? '', n);
    r.errs.forEach(err);
    if (r.root) xml[n] = r.root;
  }
  // content types
  const types = xml['[Content_Types].xml'];
  if (!types) return { errors: [...errors, 'missing [Content_Types].xml'], notes, summary: 'no content types', stats };
  const def = Object.fromEntries(kids(types, 'Default').map(d => [d.attrs.Extension.toLowerCase(), d.attrs.ContentType]));
  const ovr = Object.fromEntries(kids(types, 'Override').map(o => [o.attrs.PartName.replace(/^\//, ''), o.attrs.ContentType]));
  for (const p of Object.keys(ovr)) if (!parts.includes(p)) err(`content types: Override for missing part /${p}`);
  const ctOf = p => ovr[p] ?? def[(p.match(/\.([^./]+)$/)?.[1] ?? '').toLowerCase()];
  for (const p of parts) if (p !== '[Content_Types].xml' && !ctOf(p)) err(`content types: no content type for ${p}`);
  if (def.rels !== CT.rels) err('content types: Default for .rels missing or wrong');
  // relationships
  const relCache = {};
  const relsFor = src => {
    if (relCache[src]) return relCache[src];
    const rp = relsOf(src), r = xml[rp], out = {};
    if (r) {
      if (r.tag !== 'Relationships') err(`${rp}: root is <${r.tag}>`);
      for (const x of kids(r, 'Relationship')) {
        const { Id, Type, Target, TargetMode } = x.attrs;
        if (!Id || !Type || !Target) { err(`${rp}: Relationship without Id/Type/Target`); continue; }
        if (out[Id]) err(`${rp}: duplicate relationship id ${Id}`);
        const target = TargetMode === 'External' ? null : resolve(src, Target);
        if (target != null && !parts.includes(target)) err(`${rp}: ${Id} -> ${Target}: part missing`);
        out[Id] = { type: Type, target };
      }
    }
    return (relCache[src] = out);
  };
  for (const rp of parts.filter(p => p.endsWith('.rels'))) {
    const src = rp === '_rels/.rels' ? '' : rp.replace(/(^|\/)_rels\/([^/]+)\.rels$/, '$1$2');
    if (src !== '' && !parts.includes(src)) err(`${rp}: relationships of a missing part ${src}`);
    const kind = src === '' ? '' : src === 'visio/document.xml' ? src : ctOf(src) === CT.pages ? 'pages' : ctOf(src) === CT.page ? 'page' : null;
    for (const [id, r] of Object.entries(relsFor(src))) if (kind != null && ALLOWED[kind] && !ALLOWED[kind].includes(r.type)) err(`${rp}: ${id} has type ${r.type}, not allowed from ${src || 'the package'}`);
  }
  const one = (src, type) => Object.values(relsFor(src)).filter(r => r.type === type);
  const docRel = one('', VREL + 'document');
  if (docRel.length !== 1) { err(`package: ${docRel.length} document relationships (need 1)`); return { errors, notes, summary: 'no document', stats }; }
  const docPart = docRel[0].target;
  if (ctOf(docPart) !== CT.main) err(`${docPart}: content type ${ctOf(docPart)} (need ${CT.main})`);
  for (const [type, ct, label] of [['http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', CT.core, 'core properties'],
    ['http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties', CT.app, 'extended properties']]) {
    const r = one('', type);
    if (!r.length) note(`package: no ${label} part`);
    else if (ctOf(r[0].target) !== ct) err(`${r[0].target}: content type ${ctOf(r[0].target)} (need ${ct})`);
  }
  const doc = xml[docPart];
  const nsOk = el => el && (el.attrs.xmlns === NS || el.attrs.xmlns === NS_OLD);
  if (!doc || doc.tag !== 'VisioDocument' || !nsOk(doc)) err(`${docPart}: root must be <VisioDocument xmlns="${NS}">`);
  if (doc?.attrs.xmlns === NS_OLD) note(`${docPart}: namespace of the [MS-VSDX] examples (${NS_OLD}); Visio itself writes ${NS}`);
  // Visio opens no file without a windows part (found in Visio itself, the schema does not ask for it)
  const winRel = one(docPart, VREL + 'windows');
  if (winRel.length !== 1) err(`${docPart}: ${winRel.length} windows relationships (need 1): Visio refuses a file without visio/windows.xml`);
  else if (ctOf(winRel[0].target) !== CT.windows || xml[winRel[0].target]?.tag !== 'Windows' || !nsOk(xml[winRel[0].target])) err(`${winRel[0].target}: content type or root wrong (need <Windows>, ${CT.windows})`);
  const styles = new Set(all(doc, 'StyleSheet').map(s => s.attrs.ID));
  if (!styles.has('0')) err(`${docPart}: no StyleSheet ID="0"`);
  const fonts = new Set(all(doc, 'FaceName').map(f => f.attrs.NameU));
  // pages
  const pagesRel = one(docPart, VREL + 'pages');
  if (pagesRel.length !== 1) { err(`${docPart}: ${pagesRel.length} pages relationships (need 1)`); return { errors, notes, summary: 'no pages', stats }; }
  const pagesPart = pagesRel[0].target, pagesEl = xml[pagesPart];
  if (ctOf(pagesPart) !== CT.pages) err(`${pagesPart}: content type ${ctOf(pagesPart)}`);
  if (!pagesEl || pagesEl.tag !== 'Pages' || !nsOk(pagesEl)) err(`${pagesPart}: root must be <Pages>`);
  const pageEls = kids(pagesEl, 'Page'), pids = new Set(), bgIds = new Set(pageEls.filter(p => p.attrs.Background === '1').map(p => p.attrs.ID));
  for (const P of pageEls) {
    const id = P.attrs.ID, nm = P.attrs.NameU ?? P.attrs.Name ?? id;
    if (id == null || pids.has(id)) err(`${pagesPart}: page "${nm}": missing or duplicate ID`);
    pids.add(id);
    if (P.attrs.BackPage != null && !bgIds.has(P.attrs.BackPage)) err(`${pagesPart}: page "${nm}": BackPage ${P.attrs.BackPage} is no background page`);
    const ps = kid(P, 'PageSheet'), cell = n => kids(ps, 'Cell').find(c => c.attrs.N === n)?.attrs.V;
    if (!(+cell('PageWidth') > 0 && +cell('PageHeight') > 0)) err(`${pagesPart}: page "${nm}": PageWidth/PageHeight missing`);
    const rid = kid(P, 'Rel')?.attrs['r:id'], rel = relsFor(pagesPart)[rid];
    if (!rel) { err(`${pagesPart}: page "${nm}": Rel r:id "${rid}" not in ${relsOf(pagesPart)}`); continue; }
    if (rel.type !== VREL + 'page' || ctOf(rel.target) !== CT.page) err(`${pagesPart}: page "${nm}": relationship/content type of ${rel.target} wrong`);
    stats.pages++; if (P.attrs.Background === '1') stats.background++;
    checkPage(rel.target, nm, { ps: { w: +cell('PageWidth'), h: +cell('PageHeight') } });
  }
  function checkPage(part, nm, { ps }) {
    const root = xml[part];
    if (!root) return;
    if (root.tag !== 'PageContents' || !nsOk(root)) err(`${part}: root must be <PageContents>`);
    const where = `page "${nm}"`, rels = relsFor(part), sheets = new Map();
    const walk = (list, depth) => { for (const sh of list) {
      const id = sh.attrs.ID;
      if (!/^\d+$/.test(id ?? '')) { err(`${where}: shape without numeric ID`); continue; }
      if (sheets.has(id)) err(`${where}: duplicate shape ID ${id}`);
      sheets.set(id, sh);
      stats.shapes++;
      const type = sh.attrs.Type ?? 'Shape';
      if (!['Shape', 'Group', 'Foreign', 'Guide'].includes(type)) err(`${where}: shape ${id}: Type "${type}"`);
      for (const a of ['LineStyle', 'FillStyle', 'TextStyle']) if (sh.attrs[a] != null && !styles.has(sh.attrs[a])) err(`${where}: shape ${id}: ${a} ${sh.attrs[a]} not defined`);
      for (const c of kids(sh, 'Cell')) if (NUMERIC.has(c.attrs.N) && !Number.isFinite(+c.attrs.V)) err(`${where}: shape ${id}: cell ${c.attrs.N} = "${c.attrs.V}"`);
      const sub = kid(sh, 'Shapes');
      if (type === 'Group') { stats.groups++; if (!sub || !kids(sub, 'Shape').length) err(`${where}: group ${id} without sub-shapes`); }
      else if (sub) err(`${where}: shape ${id} has sub-shapes but Type "${type}" (needs Group)`);
      if (type === 'Foreign') {
        stats.pictures++;
        const fd = kid(sh, 'ForeignData'), rid = kid(fd, 'Rel')?.attrs['r:id'], r = rels[rid];
        if (!fd) err(`${where}: picture ${id} without ForeignData`);
        else if (!r) err(`${where}: picture ${id}: Rel ${rid} not in ${relsOf(part)}`);
        else {
          if (!IMAGE_CT.includes(ctOf(r.target))) err(`${where}: picture ${id}: ${r.target} has content type ${ctOf(r.target)}`);
          const fmt = mediaFormat(data[r.target]), want = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/x-emf': 'emf', 'image/tiff': 'tiff' }[ctOf(r.target)];
          if (fmt !== want) err(`${where}: picture ${id}: ${r.target} is ${fmt}, content type says ${want}`);
          for (const n of ['ImgWidth', 'ImgHeight']) if (!kids(sh, 'Cell').some(c => c.attrs.N === n)) note(`${where}: picture ${id} without ${n}`);
        }
      }
      const secs = kids(sh, 'Section');
      const twice = (list, what) => { const seen = new Set(); for (const n of list) { if (seen.has(n)) err(`${where}: shape ${id}: ${what} "${n}" twice`); seen.add(n); } };
      twice(kids(sh, 'Cell').map(c => c.attrs.N), 'cell');
      twice(secs.filter(s => s.attrs.N !== 'Geometry').map(s => s.attrs.N), 'section');
      for (const s of secs) {
        const rows = kids(s, 'Row'), N = s.attrs.N;
        for (const r of rows) twice(kids(r, 'Cell').map(c => c.attrs.N), `cell of a ${N} row`);
        if (NAMED_SECTIONS.includes(N)) {
          twice(rows.map(r => r.attrs.N), `${N} row`);
          for (const r of rows) if (!/^[A-Za-z_]\w*$/.test(r.attrs.N ?? '') || r.attrs.IX != null) err(`${where}: shape ${id}: ${N} row name "${r.attrs.N}" is no identifier (letters, digits, _)`);
        } else if (N === 'Connection') {
          for (const r of rows) if (r.attrs.T !== 'Connection' && r.attrs.T !== 'ConnectionABCD') err(`${where}: shape ${id}: connection point ${r.attrs.IX} without T="Connection"`);
        }
        if (N !== 'Geometry') twice(rows.map(r => r.attrs.IX).filter(x => x != null), `${N} row`);
      }
      for (const g of secs.filter(s => s.attrs.N === 'Geometry')) {
        kids(g, 'Row').forEach((r, k) => {
          if (+r.attrs.IX !== k + 1) err(`${where}: shape ${id}: Geometry row IX ${r.attrs.IX} (expected ${k + 1})`);
          if (!GEOMETRY_ROWS.includes(r.attrs.T)) err(`${where}: shape ${id}: Geometry row type "${r.attrs.T}"`);
          for (const c of kids(r, 'Cell')) if (!Number.isFinite(+c.attrs.V)) err(`${where}: shape ${id}: geometry cell ${c.attrs.N} = "${c.attrs.V}"`);
        });
        if (kids(g, 'Row')[0] && !/MoveTo|Ellipse|InfiniteLine/.test(kids(g, 'Row')[0].attrs.T)) err(`${where}: shape ${id}: geometry does not start with a MoveTo`);
      }
      const nChar = kids(secs.find(s => s.attrs.N === 'Character'), 'Row').length, nPara = kids(secs.find(s => s.attrs.N === 'Paragraph'), 'Row').length;
      for (const r of kids(secs.find(s => s.attrs.N === 'Character'), 'Row')) {
        const f = kids(r, 'Cell').find(c => c.attrs.N === 'Font')?.attrs.V;
        if (f && !/^\d+$/.test(f) && !fonts.has(f)) note(`${where}: shape ${id}: font "${f}" not in FaceNames`);
      }
      const T = kid(sh, 'Text');
      if (T) for (const x of [...kids(T, 'cp'), ...kids(T, 'pp')]) {
        const n = x.tag === 'cp' ? nChar : nPara;
        if (+x.attrs.IX >= n) err(`${where}: shape ${id}: <${x.tag} IX="${x.attrs.IX}"> but ${n} ${x.tag === 'cp' ? 'Character' : 'Paragraph'} rows`);
      }
      if (depth === 0) {
        const c = n => +(kids(sh, 'Cell').find(q => q.attrs.N === n)?.attrs.V ?? NaN);
        const px = c('PinX'), py = c('PinY');
        if (Number.isFinite(px) && (px < -1 || py < -1 || px > ps.w + 1 || py > ps.h + 1)) note(`${where}: shape ${id} (${sh.attrs.NameU}) lies off the page`);
      }
      if (sub) walk(kids(sub, 'Shape'), depth + 1);
    } };
    walk(kids(kid(root, 'Shapes'), 'Shape'), 0);
    // glue
    const frames = frameMap(kids(kid(root, 'Shapes'), 'Shape'));
    const cellOf = (sh, n) => kids(sh, 'Cell').find(c => c.attrs.N === n);
    const connRows = sh => kids(kids(sh, 'Section').find(s => s.attrs.N === 'Connection'), 'Row').length;
    const seen = new Set();
    for (const c of all(kid(root, 'Connects'), 'Connect')) {
      const { FromSheet, FromCell, FromPart, ToSheet, ToCell, ToPart } = c.attrs, from = sheets.get(FromSheet), to = sheets.get(ToSheet);
      const tag = `${where}: Connect ${FromSheet}.${FromCell} -> ${ToSheet}.${ToCell}`;
      if (!from || !to) { err(`${tag}: shape missing`); continue; }
      if (!cellOf(from, 'BeginX') || !cellOf(from, 'EndX')) err(`${tag}: FromSheet is not a 1-D shape`);
      if (!['BeginX', 'EndX'].includes(FromCell) || +FromPart !== (FromCell === 'BeginX' ? 9 : 12)) err(`${tag}: FromCell/FromPart ${FromCell}/${FromPart}`);
      const m = /^Connections\.X(\d+)$/.exec(ToCell ?? '');
      if (m) {
        if (+m[1] > connRows(to)) err(`${tag}: shape ${ToSheet} has ${connRows(to)} connection points`);
        if (+ToPart !== 99 + +m[1]) err(`${tag}: ToPart ${ToPart} (expected ${99 + +m[1]})`);
        const f = cellOf(from, FromCell)?.attrs.F ?? '';
        if (!f.includes(`Sheet.${ToSheet}!Connections.X${m[1]}`)) err(`${tag}: ${FromCell} formula "${f}" does not point at it`);
        // where Visio will put the end once it evaluates the glue formula: the connection point on the page
        const row = kids(kids(to, 'Section').find(s => s.attrs.N === 'Connection'), 'Row')[+m[1] - 1];
        if (row && frames.has(ToSheet) && frames.has(FromSheet)) {
          const v = n => +(kids(row, 'Cell').find(q => q.attrs.N === n)?.attrs.V ?? NaN);
          const p = apply(frames.get(ToSheet), [v('X'), v('Y')]), parent = frames.get(FromSheet).parent;
          const q = apply(parent, [+cellOf(from, FromCell === 'BeginX' ? 'BeginX' : 'EndX').attrs.V, +cellOf(from, FromCell === 'BeginX' ? 'BeginY' : 'EndY').attrs.V]);
          const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (!(d < 0.002)) err(`${tag}: stored end is ${d.toFixed(4)} in away from the connection point (would jump when Visio recalculates)`);
          stats.maxGlueOffset = Math.max(stats.maxGlueOffset ?? 0, d);
        }
      } else if (!(ToCell === 'PinX' && +ToPart === 3)) err(`${tag}: ToCell/ToPart ${ToCell}/${ToPart}`);
      seen.add(`${FromSheet}|${FromCell}`);
      stats.glued++;
    }
    for (const [id, sh] of sheets) {
      if (!cellOf(sh, 'BeginX')) continue;
      stats.connectors++;
      for (const n of ['BeginX', 'EndX']) {
        const f = cellOf(sh, n)?.attrs.F ?? '';
        if (/Sheet\.\d+!/.test(f) && !seen.has(`${id}|${n}`)) err(`${where}: shape ${id}: ${n} glued by formula but no <Connect>`);
        const s = /Sheet\.(\d+)!/.exec(f);
        if (s && !sheets.has(s[1])) err(`${where}: shape ${id}: ${n} formula refers to missing Sheet.${s[1]}`);
      }
    }
    for (const r of Object.values(rels)) if (r.target && IMAGE_CT.includes(ctOf(r.target))) stats.images++;
  }
  const core = Object.values(relsFor('')).find(r => /core-properties$/.test(r.type));
  if (core && xml[core.target] && !all(xml[core.target], 'dcterms:created').length) note('core properties without dcterms:created');
  const summary = `${stats.pages} pages (${stats.background} background), ${stats.shapes} shapes, ${stats.groups} groups, ${stats.pictures} pictures, ` +
    `${stats.connectors} 1-D shapes, ${stats.glued} glued ends, ${stats.images} image links, ${parts.length} parts`;
  return { errors, notes, summary, stats, parts };
}

// ---------- shape frames: local (inch) -> page (inch), from the stored cell values ----------
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
export const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const cellV = (sh, n, d = 0) => { const c = kids(sh, 'Cell').find(q => q.attrs.N === n); return c ? +c.attrs.V : d; };
// id -> matrix (with .parent = the parent's matrix) for every shape, sub-shapes included
export function frameMap(list, parent = [1, 0, 0, 1, 0, 0], out = new Map()) {
  for (const sh of list) {
    const a = cellV(sh, 'Angle'), c = Math.cos(a), s = Math.sin(a);
    let m = mul(parent, [1, 0, 0, 1, cellV(sh, 'PinX'), cellV(sh, 'PinY')]);
    m = mul(m, [c, s, -s, c, 0, 0]);
    m = mul(m, [cellV(sh, 'FlipX') ? -1 : 1, 0, 0, cellV(sh, 'FlipY') ? -1 : 1, 0, 0]);
    m = mul(m, [1, 0, 0, 1, -cellV(sh, 'LocPinX'), -cellV(sh, 'LocPinY')]);
    m.parent = parent;
    out.set(sh.attrs.ID, m);
    const sub = kid(sh, 'Shapes');
    if (sub) frameMap(kids(sub, 'Shape'), m, out);
  }
  return out;
}

// ---------- preview: the pages drawn from the stored values (what a reader sees before recalculating) ----------
// SVG per foreground page (its background page first), 96 px per inch; text placed at the text block, one line per
// paragraph; enough to compare against the engine's own render, not a Visio renderer.
export function previewVsdx(buf) {
  const z = openZip(buf), X = n => xmlTree(z.text(n), n).root;
  const rels = src => { const r = X(relsOf(src)), o = {}; for (const x of kids(r, 'Relationship')) o[x.attrs.Id] = resolve(src, x.attrs.Target); return o; };
  const docRel = Object.values(rels(''))[0], pagesPart = rels(docRel)['rId1'] ?? Object.values(rels(docRel))[0];
  const pagesEl = X(pagesPart), pr = rels(pagesPart), pages = kids(pagesEl, 'Page');
  const out = [];
  const draw = (part, W, H) => {
    const root = X(part), prel = z.has(relsOf(part)) ? rels(part) : {}, frames = frameMap(kids(kid(root, 'Shapes'), 'Shape'));
    const P = ([x, y]) => `${(x * 96).toFixed(2)},${((H - y) * 96).toFixed(2)}`;
    let s = '';
    const shape = sh => {
      const m = frames.get(sh.attrs.ID), w = cellV(sh, 'Width'), h = cellV(sh, 'Height'), cv = n => kids(sh, 'Cell').find(q => q.attrs.N === n)?.attrs.V;
      const fillOn = cv('FillPattern') !== '0' && cv('FillForegnd'), strokeOn = cv('LinePattern') !== '0';
      const fill = fillOn ? cv('FillForegnd') : 'none', fo = 1 - +(cv('FillForegndTrans') ?? 0);
      const stroke = strokeOn ? cv('LineColor') ?? '#000000' : 'none', so = 1 - +(cv('LineColorTrans') ?? 0), lw = +(cv('LineWeight') ?? 0.0104) * 96;
      const dash = { 2: ' stroke-dasharray="8 5"', 3: ' stroke-dasharray="2 3"' }[cv('LinePattern')] ?? '';
      if (sh.attrs.Type === 'Foreign') {
        const rid = kid(kid(sh, 'ForeignData'), 'Rel')?.attrs['r:id'], f = prel[rid];
        if (f) { const [x0, y1] = apply(m, [0, h]); s += `<image x="${(x0 * 96).toFixed(2)}" y="${((H - y1) * 96).toFixed(2)}" width="${(w * 96).toFixed(2)}" height="${(h * 96).toFixed(2)}" preserveAspectRatio="none" href="data:image/png;base64,${z.read(f).toString('base64')}"/>`; }
      }
      for (const g of kids(sh, 'Section').filter(q => q.attrs.N === 'Geometry')) {
        const gc = n => kids(g, 'Cell').find(q => q.attrs.N === n)?.attrs.V;
        let d = '';
        for (const r of kids(g, 'Row')) {
          const v = n => +(kids(r, 'Cell').find(q => q.attrs.N === n)?.attrs.V ?? 0), T = r.attrs.T;
          if (T === 'Ellipse') {
            const c = apply(m, [v('X'), v('Y')]), a = apply(m, [v('A'), v('B')]), b = apply(m, [v('C'), v('D')]);
            const rx = Math.hypot(a[0] - c[0], a[1] - c[1]) * 96, ry = Math.hypot(b[0] - c[0], b[1] - c[1]) * 96;
            s += `<ellipse cx="${(c[0] * 96).toFixed(2)}" cy="${((H - c[1]) * 96).toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${gc('NoFill') === '1' ? 'none' : fill}" fill-opacity="${fo}" stroke="${stroke}" stroke-opacity="${so}" stroke-width="${lw.toFixed(2)}"${dash}/>`;
            continue;
          }
          const rel = T.startsWith('Rel'), p = apply(m, rel ? [v('X') * w, v('Y') * h] : [v('X'), v('Y')]);
          d += (/MoveTo$/.test(T) ? 'M' : 'L') + P(p) + ' ';
        }
        if (d) s += `<path d="${d}" fill="${gc('NoFill') === '1' ? 'none' : fill}" fill-opacity="${fo}" stroke="${stroke}" stroke-opacity="${so}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"${dash}/>`;
      }
      const sub = kid(sh, 'Shapes');
      if (sub) for (const k of kids(sub, 'Shape')) shape(k);
      const T = kid(sh, 'Text');
      if (T) {
        const chars = kids(kids(sh, 'Section').find(q => q.attrs.N === 'Character'), 'Row'), para = kids(kids(sh, 'Section').find(q => q.attrs.N === 'Paragraph'), 'Row')[0];
        const ha = +(kids(para, 'Cell').find(q => q.attrs.N === 'HorzAlign')?.attrs.V ?? 1), va = +(cv('VerticalAlign') ?? 1);
        const tw = +(cv('TxtWidth') ?? w), th = +(cv('TxtHeight') ?? h), tpx = +(cv('TxtPinX') ?? w / 2), tpy = +(cv('TxtPinY') ?? h / 2);
        const lines = [[]];
        let ci = 0;
        for (const k of T.kids) {
          if (k.tag === 'cp') ci = +k.attrs.IX;
          else if (k.tag === '#text') k.text.split('\n').forEach((t, i) => { if (i) lines.push([]); if (t) lines.at(-1).push([t, ci]); });
        }
        const fmt = i => { const r = chars[i], g = n => kids(r, 'Cell').find(q => q.attrs.N === n)?.attrs.V; return { size: +(g('Size') ?? 0.1667) * 96, color: g('Color') ?? '#000000', bold: +(g('Style') ?? 0) & 1 }; };
        const lh = lines.map(l => Math.max(...l.map(([, i]) => fmt(i).size), 8) * 1.2), total = lh.reduce((a, b) => a + b, 0) / 96;
        let y = va === 0 ? tpy + th / 2 : va === 2 ? tpy - th / 2 + total : tpy + total / 2;
        const xa = ha === 0 ? tpx - tw / 2 + 0.03 : ha === 2 ? tpx + tw / 2 - 0.03 : tpx;
        lines.forEach((l, i) => {
          y -= lh[i] / 96;
          if (!l.length) return;
          const p = apply(m, [xa, y + lh[i] / 96 * 0.25]);
          s += `<text x="${(p[0] * 96).toFixed(2)}" y="${((H - p[1]) * 96).toFixed(2)}" text-anchor="${['start', 'middle', 'end'][ha]}" font-family="Bahnschrift, sans-serif" font-stretch="75%">` +
            l.map(([t, k]) => { const f = fmt(k); return `<tspan font-size="${f.size.toFixed(2)}" fill="${f.color}" font-weight="${f.bold ? 700 : 400}">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</tspan>`; }).join('') + '</text>';
        });
      }
    };
    for (const sh of kids(kid(root, 'Shapes'), 'Shape')) shape(sh);
    return s;
  };
  for (const P of pages.filter(p => p.attrs.Background !== '1')) {
    const ps = kid(P, 'PageSheet'), W = cellV(ps, 'PageWidth'), H = cellV(ps, 'PageHeight');
    const bg = pages.find(q => q.attrs.ID === P.attrs.BackPage);
    let body = bg ? draw(pr[kid(bg, 'Rel').attrs['r:id']], W, H) : '';
    body += draw(pr[kid(P, 'Rel').attrs['r:id']], W, H);
    out.push({ name: P.attrs.NameU, width: Math.round(W * 96), height: Math.round(H * 96), svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * 96} ${H * 96}" width="${Math.round(W * 96)}" height="${Math.round(H * 96)}"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>` });
  }
  return out;
}

// compared with ROOT, not the module URL, so the module also goes into the skill bundle (tools/bundler.mjs)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isMain = !!process.argv?.[1] && path.resolve(process.argv[1]).toLowerCase() === path.join(ROOT, 'tools', 'vsdx-check.mjs').toLowerCase();
// (an async block, no top-level await: the module also goes into the browser bundle of the whiteboard page)
if (isMain) (async () => {
  const pi = process.argv.indexOf('--preview');
  if (pi > 0) {
    // node tools/vsdx-check.mjs --preview <dir> <file.vsdx> ...: SVG (and PNG if a renderer exists) per page
    const dir = process.argv[pi + 1], { svgToPng, pngBackend } = await import('../engine/shot.mjs');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of process.argv.slice(2).filter((a, i, A) => !a.startsWith('--') && A[i - 1] !== '--preview')) {
      for (const p of previewVsdx(fs.readFileSync(f))) {
        const base = path.join(dir, `${path.basename(f, '.vsdx')}-${p.name}`.replace(/[^\w.-]+/g, '_'));
        fs.writeFileSync(base + '.svg', p.svg);
        if (pngBackend().name) svgToPng(p.svg, base + '.png', p.width, p.height);
        console.log(base + '.svg');
      }
    }
    process.exit(0);
  }
  const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
  if (!files.length) { console.error('usage: node tools/vsdx-check.mjs <file.vsdx> [...]'); process.exit(1); }
  let bad = 0;
  for (const f of files) {
    const r = checkVsdx(fs.readFileSync(f));
    console.log(`${f}: ${r.errors.length ? 'ERRORS' : 'ok'}  (${r.summary})`);
    for (const e of r.errors) console.log(`  error: ${e}`);
    for (const n of r.notes) console.log(`  note:  ${n}`);
    bad += r.errors.length;
  }
  process.exit(bad ? 1 : 0);
})();
