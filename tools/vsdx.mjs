// Microsoft Visio export (.vsdx) of a scene, without dependencies.
//   node tools/vsdx.mjs export <scene.json> [<scene2.json> ...] [--out file.vsdx] [--audience intern|extern]
//        [--images auto|on|off] [--background on|off] [--font "<face>"] [--json]
//   node tools/vsdx.mjs check <file.vsdx> [--json]        structural check + read-back (tools/vsdx-check.mjs)
//   (skill bundle: node infra-diagrams.mjs vsdx export|check …, tools/vsdx-cmd.mjs)
// Several scenes give one document with one page per scene. Default audience: extern (no internal brand images).
//
// What becomes what (the goal: a drawing someone keeps editing in Visio):
//   2d   (engine/flat.mjs, build(scene, { geometry: true })): native shapes. Zones = dashed rounded rectangles with
//        their label, groups = Visio groups (body, head band, accent strip; title/sub as the group's text), devices =
//        rectangles (or picture shapes with the drawn front as PNG, --images) with their caption below, hubs =
//        ellipses (switch style: rectangle with a label box), clouds = cloud outline, text = text shapes, links =
//        routable dynamic connectors (ObjType 2, right-angle) GLUED to connection points at the engine's anchors
//        (PAR(PNT(Sheet.N!Connections.Xk, ...)) + Connects), colour/dash/width/arrows/label from the link type,
//        relation arcs = 1-D shapes with a bow geometry that scales with their length, glued at both ends, legend =
//        one Visio group (panel, title, swatches, texts). Generic components (look "generic") = their shape in a tint of
//        their colour (rounded rectangle, pill, tower, drum) with shape / icon as shape data; annotations (marks) = one
//        group each (leader, numbered circle / icon circle / chip / plate / callout box with its text).
//   rack (engine/rack.mjs, flat style): per rack a cabinet group (frame, interior, U numbers, title) and per item a
//        rectangle / picture at its unit position with label and sub as text beside the rack; blanking panels are
//        left out (free units stay visible). Shape data: id, u, height, device type. Generic items get their colour bar,
//        annotations left of the cabinet as in 2D, their legend rows under the racks. Racks from the rear ("side"): the
//        drawn rears as pictures, vertical PDUs as shapes at their posts, the port groups of a device as shape data.
//   iso  (and the iso rack style): the drawn SVG (build(scene, { ids: true })) converted shape by shape: faces as
//        polygons, lines as polylines, texts as text shapes, one Visio group per scene node (data-id), glows and
//        shadows (blur filters) left out.
// Pictures on the iso faces (brand fronts, logos, own images; skewed) are rendered to PNG like the 2D fronts, each over
// its bounding box with a transparent surround, and placed in the order of the drawing.
// Coordinates: 96 px = 1 inch, origin bottom left (y flipped), page = the SVG's viewBox; the rendered background
// colour is the lowest shape of each page, on its own layer "Background" (selectable, deletable; --background off: none
// on light designs). Output is deterministic (fixed timestamps, stable order); with images it also
// depends on the local browser's rasteriser.
//
// Editor: tools/edit.mjs exportAll() writes one document with a page per view (diagram-<audience>.vsdx).
// Browser (whiteboard page, Export › Visio): the same module in the page's engine bundle (tools/browser-build.mjs);
// vsdxInBrowser() rasterises the fronts with a canvas and deflates with CompressionStream, everything else is this
// code, so the pages are the CLI's pages (only the PNG bytes of the fronts come from another rasteriser).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build, readJSON, theme, styleParams } from '../engine/scene.mjs';
import { tr, languageOf } from '../engine/i18n.mjs';
import { portText, wattText } from '../engine/ports.mjs';

import { svgToPng, pngBackend } from '../engine/shot.mjs';

export const PX = 96;   // px per inch
export const NS = 'http://schemas.microsoft.com/office/visio/2012/main';
export const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const REL = {
  document: 'http://schemas.microsoft.com/visio/2010/relationships/document',
  pages: 'http://schemas.microsoft.com/visio/2010/relationships/pages',
  page: 'http://schemas.microsoft.com/visio/2010/relationships/page',
  windows: 'http://schemas.microsoft.com/visio/2010/relationships/windows',
  image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
  core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  app: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties',
};
export const CT = {
  rels: 'application/vnd.openxmlformats-package.relationships+xml',
  xml: 'application/xml',
  png: 'image/png',
  main: 'application/vnd.ms-visio.drawing.main+xml',
  pages: 'application/vnd.ms-visio.pages+xml',
  page: 'application/vnd.ms-visio.page+xml',
  windows: 'application/vnd.ms-visio.windows+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml',
  app: 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
};
const FIXED_TIME = '2000-01-01T00:00:00Z';

// ---------- ZIP writer (deflate, UTF-8 names, DOS date 1980-01-01, entries in the given order) ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// bytes of a string (UTF-8) or of a Buffer / Uint8Array; a Buffer in Node, a Uint8Array in the browser
export const utf8 = s => new TextEncoder().encode(s);
const bytesOf = d => (d instanceof Uint8Array ? d : utf8(String(d)));
const asBuffer = u8 => (typeof Buffer !== 'undefined' ? Buffer.from(u8.buffer, u8.byteOffset, u8.length) : u8);
const concat = parts => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const zlibDeflate = data => zlib.deflateRawSync(data, { level: 9 });
// entries [{ name, data }]; deflate(data, name) -> raw deflate bytes (default node:zlib level 9; the browser passes
// bytes it compressed before with CompressionStream)
export function writeZip(entries, { deflate = zlibDeflate } = {}) {
  const local = [], central = [];
  let off = 0;
  for (const { name, data: d0 } of entries) {
    const data = bytesOf(d0), n = utf8(name), crc = crc32(data);
    const def = deflate(data, name), stored = def.length >= data.length, body = stored ? data : def, method = stored ? 0 : 8;
    const h = new Uint8Array(30), hv = new DataView(h.buffer);
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, 0x800, true); hv.setUint16(8, method, true);
    hv.setUint16(10, 0, true); hv.setUint16(12, 0x21, true);
    hv.setUint32(14, crc, true); hv.setUint32(18, body.length, true); hv.setUint32(22, data.length, true); hv.setUint16(26, n.length, true);
    local.push(h, n, body);
    const c = new Uint8Array(46), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true);
    cv.setUint16(10, method, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, body.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, off, true);
    central.push(c, n);
    off += 30 + n.length + body.length;
  }
  const cd = concat(central), e = new Uint8Array(22), ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, cd.length, true); ev.setUint32(16, off, true);
  return asBuffer(concat([...local, cd, e]));
}

// ---------- XML and value helpers ----------
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]))
  // characters XML 1.0 does not allow
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const num = v => {
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) throw new Error(`vsdx: not a finite number (${v})`);
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};
const k6 = v => num(v);   // factor in a formula
const NAMED = { white: '#FFFFFF', black: '#000000', none: null, transparent: null };
// '#rgb' | '#rrggbb' | rgb(r,g,b) | name -> '#RRGGBB' (null: no colour)
export function hex(c, warn) {
  if (c == null) return null;
  const s = String(c).trim();
  if (s in NAMED) return NAMED[s];
  let m = s.match(/^#([0-9a-f]{3})$/i);
  if (m) return '#' + m[1].split('').map(x => x + x).join('').toUpperCase();
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) return '#' + m[1].toUpperCase();
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) return '#' + [m[1], m[2], m[3]].map(v => Math.max(0, Math.min(255, Math.round(+v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  warn?.(`colour "${s}" not understood, grey used`);
  return '#808080';
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixHex = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
const clamp01 = v => Math.max(0, Math.min(1, v));

// the row name of a shape data label: a Visio row name is part of cell references (Prop.<name>), so letters, digits and
// "_" only (Visio refuses to open a file with e.g. "Height (U)"); the label keeps the text as it is
const rowName = label => { const n = String(label).normalize('NFD').replace(/[\u0300-\u036f]+/g, '').replace(/[^\w ]+/g, ' ').trim().replace(/\s+(\w)/g, (_, c) => c.toUpperCase()); return /^[A-Za-z]\w+$/.test(n) ? n : `Data${n}`; };

// ---------- page model ----------
// A Sheet is one <Shape>: cells (name -> [V, F]), sections (XML), text, picture, sub-shapes.
class Sheet {
  constructor(page, { name, type = 'Shape' } = {}) {
    this.page = page; this.id = page.nextId++; this.type = type;
    this.name = page.unique(name ?? `Sheet.${this.id}`);
    this.cells = new Map(); this.sections = []; this.text = null; this.foreign = null; this.children = [];
    this.conns = [];   // connection points [{ x, y }] relative 0..1 (x from left, y from bottom)
    this.data = [];    // shape data [[name, value]]
  }
  set(n, v, f) { this.cells.set(n, [v, f]); return this; }
  // connection point at (rx, ry) relative to the shape's box (y from the bottom); returns its 1-based row number
  conn(rx, ry) {
    const i = this.conns.findIndex(c => Math.abs(c.x - rx) < 1e-4 && Math.abs(c.y - ry) < 1e-4);
    if (i >= 0) return i + 1;
    this.conns.push({ x: rx, y: ry });
    return this.conns.length;
  }
  xml() {
    let s = `<Shape ID="${this.id}" NameU="${esc(this.name)}" Name="${esc(this.name)}" Type="${this.type}" LineStyle="0" FillStyle="0" TextStyle="0">`;
    for (const [n, [v, f]] of this.cells) s += `<Cell N="${n}" V="${esc(num(v))}"${f != null ? ` F="${esc(f)}"` : ''}/>`;
    if (this.data.length) {
      s += '<Section N="Property">' + this.data.map(([n, v]) => `<Row N="${rowName(n)}"><Cell N="Value" V="${esc(v)}" U="STR"/><Cell N="Label" V="${esc(tr(this.page.lang)(n))}"/><Cell N="Type" V="0"/></Row>`).join('') + '</Section>';
    }
    s += this.sections.join('');
    if (this.conns.length) {
      s += '<Section N="Connection">' + this.conns.map((c, i) => `<Row T="Connection" IX="${i}"><Cell N="X" V="${num(c.x * this.w)}" F="Width*${k6(c.x)}"/>` +
        `<Cell N="Y" V="${num(c.y * this.h)}" F="Height*${k6(c.y)}"/><Cell N="DirX" V="0"/><Cell N="DirY" V="0"/><Cell N="Type" V="0"/><Cell N="AutoGen" V="0"/></Row>`).join('') + '</Section>';
    }
    if (this.text != null) s += `<Text>${this.text}</Text>`;
    if (this.foreign) s += `<ForeignData ForeignType="Bitmap" CompressionType="PNG"><Rel r:id="${this.foreign}"/></ForeignData>`;
    if (this.children.length) s += `<Shapes>${this.children.map(c => c.xml()).join('')}</Shapes>`;
    return s + '</Shape>';
  }
}

class Page {
  constructor(name, view, { W, H, X0, Y0, fw = 1, font, warn }) {
    Object.assign(this, { name, view, W, H, X0, Y0, fw, font, warn });
    this.nextId = 1; this.names = new Set(); this.shapes = []; this.connects = []; this.images = []; this.imageIds = new Map();
  }
  unique(n) {
    let name = String(n).replace(/[\r\n]+/g, ' ').slice(0, 60) || 'Shape', k = 1;
    while (this.names.has(name.toLowerCase())) name = `${String(n).slice(0, 56)}.${++k}`;
    this.names.add(name.toLowerCase());
    return name;
  }
  // px (SVG) -> inch (Visio page)
  ix(x) { return (x - this.X0) / PX; }
  iy(y) { return (this.Y0 + this.H - y) / PX; }
  add(sh, parent) { (parent ? parent.children : this.shapes).push(sh); return sh; }
  image(png) {
    let key = '';   // the bytes as a string: equal images share one part (no node:crypto, so it also runs in the browser)
    for (let i = 0; i < png.length; i += 0x8000) key += String.fromCharCode.apply(null, png.subarray(i, i + 0x8000));
    if (!this.imageIds.has(key)) { this.images.push(png); this.imageIds.set(key, `rId${this.images.length}`); }
    return this.imageIds.get(key);
  }
}

// a 2-D sheet over the px box (x, y top left); parent: a group sheet (coordinates then relative to its box)
function box(page, sh, x, y, w, h, parent) {
  const W = Math.max(w / PX, 1e-4), H = Math.max(h / PX, 1e-4);
  const ox = parent ? parent.x0 : 0, oy = parent ? parent.y0 : 0;
  sh.x0 = page.ix(x); sh.y0 = page.iy(y + h); sh.w = W; sh.h = H;
  sh.set('PinX', sh.x0 + W / 2 - ox).set('PinY', sh.y0 + H / 2 - oy).set('Width', W).set('Height', H)
    .set('LocPinX', W / 2, 'Width*0.5').set('LocPinY', H / 2, 'Height*0.5').set('Angle', 0);
  return sh;
}

// fill / line formatting; colours '#RRGGBB', opacities 0..1, widths px
function look(page, sh, { fill, fillOpacity = 1, line, lineWidth = 1, strokeOpacity = 1, dash, rounding, shadow = false } = {}) {
  const f = hex(fill, page.warn), l = hex(line, page.warn);
  if (f) {
    sh.set('FillForegnd', f).set('FillBkgnd', f).set('FillPattern', 1);
    if (fillOpacity < 1) sh.set('FillForegndTrans', 1 - clamp01(fillOpacity)).set('FillBkgndTrans', 1 - clamp01(fillOpacity));
  } else sh.set('FillPattern', 0);
  if (l && lineWidth > 0) {
    sh.set('LineColor', l).set('LinePattern', dash ? (dash[0] <= 2.5 ? 3 : 2) : 1).set('LineWeight', lineWidth / PX);
    if (strokeOpacity < 1) sh.set('LineColorTrans', 1 - clamp01(strokeOpacity));
  } else sh.set('LinePattern', 0);
  if (rounding) sh.set('Rounding', rounding / PX);
  if (!shadow) sh.set('ShdwPattern', 0);
  return sh;
}

// geometry sections
const geoHead = (ix, { noFill = 0, noLine = 0 } = {}) => `<Section N="Geometry" IX="${ix}"><Cell N="NoFill" V="${noFill ? 1 : 0}"/><Cell N="NoLine" V="${noLine ? 1 : 0}"/><Cell N="NoShow" V="0"/><Cell N="NoSnap" V="0"/>`;
const rowXY = (t, i, x, y, fx, fy) => `<Row T="${t}" IX="${i}"><Cell N="X" V="${num(x)}"${fx ? ` F="${fx}"` : ''}/><Cell N="Y" V="${num(y)}"${fy ? ` F="${fy}"` : ''}/></Row>`;
// rectangle over the whole shape (relative, scales with it)
const geoRect = (o = {}) => geoHead(0, o) + [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([x, y], i) => rowXY(i ? 'RelLineTo' : 'RelMoveTo', i + 1, x, y)).join('') + '</Section>';
// polygon / polyline in relative coordinates (0..1 of width/height, y from the bottom)
function geoRel(rel, { closed = true, ...o } = {}, ix = 0) {
  const pts = closed && rel.length > 2 ? [...rel, rel[0]] : rel;
  return geoHead(ix, { noFill: !closed || o.noFill, noLine: o.noLine }) + pts.map(([x, y], i) => rowXY(i ? 'RelLineTo' : 'RelMoveTo', i + 1, x, y)).join('') + '</Section>';
}
// ellipse filling the shape's box
const geoEllipse = (w, h, o = {}) => geoHead(0, o) + `<Row T="Ellipse" IX="1"><Cell N="X" V="${num(w / 2)}" F="Width*0.5"/><Cell N="Y" V="${num(h / 2)}" F="Height*0.5"/>` +
  `<Cell N="A" V="${num(w)}" F="Width*1"/><Cell N="B" V="${num(h / 2)}" F="Height*0.5"/><Cell N="C" V="${num(w / 2)}" F="Width*0.5"/><Cell N="D" V="${num(h)}" F="Height*1"/></Row></Section>`;
// rectangle with only the top corners rounded (radius r inch), corners as short polylines; scales with the shape
function geoTopRounded(r, w, h, o = {}) {
  r = Math.min(r, w / 2, h);
  const pts = [[0, 0, '0', '0'], [w, 0, 'Width', '0']];
  const arc = (cx, a0, a1) => { for (let k = 0; k <= 6; k++) { const a = a0 + (a1 - a0) * k / 6, dx = r * Math.cos(a), dy = r * Math.sin(a);
    pts.push([cx + dx, h - r + dy, cx > w / 2 ? `Width-${k6(r - dx)}` : k6(r + dx), `Height-${k6(r - dy)}`]); } };
  arc(w - r, 0, Math.PI / 2); arc(r, Math.PI / 2, Math.PI);
  pts.push([0, 0, '0', '0']);
  return geoHead(0, o) + pts.map(([x, y, fx, fy], i) => rowXY(i ? 'LineTo' : 'MoveTo', i + 1, x, y, fx, fy)).join('') + '</Section>';
}

// text: runs [{ text, size (px), color, bold, italic }] in paragraphs (para: true starts a new line before the run)
// block: { x, y, w, h } in px relative to the shape's top left (default: the shape's box); align left|center|right;
// valign top|middle|bottom; bg: text background colour
function text(page, sh, runs, { block, align = 'center', valign = 'middle', bg, bgOpacity = 1, margin = 2, angle } = {}) {
  runs = runs.filter(r => r && r.text != null && r.text !== '');
  if (!runs.length) return sh;
  const font = page.font, fmts = [], idx = runs.map(r => {
    const f = [hex(r.color ?? '#000000', page.warn), num((r.size ?? 12) / PX), (r.bold ? 1 : 0) | (r.italic ? 2 : 0), r.opacity ?? 1];
    let i = fmts.findIndex(g => g.join('|') === f.join('|'));
    if (i < 0) { fmts.push(f); i = fmts.length - 1; }
    return i;
  });
  sh.sections.push('<Section N="Character">' + fmts.map(([c, s, st, op], i) => `<Row IX="${i}"><Cell N="Font" V="${esc(font)}"/><Cell N="Color" V="${c}"/>` +
    (op < 1 ? `<Cell N="ColorTrans" V="${num(1 - op)}"/>` : '') + `<Cell N="Size" V="${s}"/><Cell N="Style" V="${st}"/></Row>`).join('') + '</Section>');
  sh.sections.push(`<Section N="Paragraph"><Row IX="0"><Cell N="IndFirst" V="0"/><Cell N="IndLeft" V="0"/><Cell N="IndRight" V="0"/><Cell N="SpLine" V="-1.2"/>` +
    `<Cell N="HorzAlign" V="${{ left: 0, center: 1, right: 2 }[align]}"/></Row></Section>`);
  let t = '<pp IX="0"/>';
  runs.forEach((r, i) => { t += (i && r.para ? '\n' : '') + `<cp IX="${idx[i]}"/>${esc(r.text)}`; });
  sh.text = t;
  sh.set('VerticalAlign', { top: 0, middle: 1, bottom: 2 }[valign]);
  const m = margin / PX;
  sh.set('LeftMargin', m).set('RightMargin', m).set('TopMargin', m).set('BottomMargin', m);
  if (block) {
    const bw = Math.max(block.w / PX, 0.01), bh = Math.max(block.h / PX, 0.01);
    sh.set('TxtPinX', (block.x + block.w / 2) / PX).set('TxtPinY', sh.h - (block.y + block.h / 2) / PX).set('TxtWidth', bw).set('TxtHeight', bh)
      .set('TxtLocPinX', bw / 2, 'TxtWidth*0.5').set('TxtLocPinY', bh / 2, 'TxtHeight*0.5').set('TxtAngle', angle ?? 0);
  }
  if (bg) { sh.set('TextBkgnd', hex(bg, page.warn)); if (bgOpacity < 1) sh.set('TextBkgndTrans', 1 - clamp01(bgOpacity)); }
  return sh;
}
const textW = (page, s, px) => String(s ?? '').length * px * 0.5 * page.fw + px * 0.8;

// a free text shape (no fill, no line) centred at (cx, cy) px; anchor start|middle|end of the SVG text
function label(page, s, x, y, { size = 12, color = '#FFFFFF', bold = false, anchor = 'middle', name, opacity, parent, angle = 0 } = {}) {
  const w = textW(page, s, size) + 6, h = size * 1.5;
  const x0 = anchor === 'start' ? x - 3 : anchor === 'end' ? x - w + 3 : x - w / 2;
  const sh = box(page, new Sheet(page, { name: name ?? `Text ${String(s).slice(0, 24)}` }), x0, y - h / 2, w, h, parent);
  if (angle) sh.set('Angle', angle);
  look(page, sh, {});
  text(page, sh, [{ text: s, size, color, bold, opacity }], { align: anchor === 'start' ? 'left' : anchor === 'end' ? 'right' : 'center', margin: 1 });
  return page.add(sh, parent);
}

// relative connection point of a px point on a sheet placed with box()
function connAt(page, sh, [px, py]) {
  return sh.conn((page.ix(px) - sh.x0) / sh.w, (page.iy(py) - sh.y0) / sh.h);
}

// ---------- connectors ----------
const ARROW = 4;   // filled arrowhead (index into Visio's line-end list)
// glue end E ({ sheet, row } or null) of connector c at page inch point p: cell formulas + <Connect>
function glueEnd(page, c, which, p, E) {
  const [cx, cy] = which === 'begin' ? ['BeginX', 'BeginY'] : ['EndX', 'EndY'];
  if (E) {
    const ref = `PAR(PNT(Sheet.${E.sheet.id}!Connections.X${E.row},Sheet.${E.sheet.id}!Connections.Y${E.row}))`;
    c.set(cx, p[0], ref).set(cy, p[1], ref);
    c.set(which === 'begin' ? 'BegTrigger' : 'EndTrigger', 2, `_XFTRIGGER(Sheet.${E.sheet.id}!EventXFMod)`);
    page.connects.push(`<Connect FromSheet="${c.id}" FromCell="${cx}" FromPart="${which === 'begin' ? 9 : 12}" ToSheet="${E.sheet.id}" ToCell="Connections.X${E.row}" ToPart="${100 + E.row - 1}"/>`);
  } else c.set(cx, p[0]).set(cy, p[1]);
}

// routable dynamic connector through px points (orthogonal), glued at A / B ({ sheet, row } or null)
function connector(page, pts, A, B, st) {
  const c = new Sheet(page, { name: st.name ?? 'Dynamic connector' });
  const P = pts.map(([x, y]) => [page.ix(x), page.iy(y)]), b = P[0], e = P.at(-1);
  const w = e[0] - b[0], h = e[1] - b[1];
  c.set('PinX', (b[0] + e[0]) / 2, 'GUARD((BeginX+EndX)/2)').set('PinY', (b[1] + e[1]) / 2, 'GUARD((BeginY+EndY)/2)')
    .set('Width', w, 'GUARD(EndX-BeginX)').set('Height', h, 'GUARD(EndY-BeginY)')
    .set('LocPinX', w / 2, 'GUARD(Width*0.5)').set('LocPinY', h / 2, 'GUARD(Height*0.5)').set('Angle', 0, 'GUARD(0DA)')
    .set('FlipX', 0, 'GUARD(FALSE)').set('FlipY', 0, 'GUARD(FALSE)');
  glueEnd(page, c, 'begin', b, A); glueEnd(page, c, 'end', e, B);
  c.w = w; c.h = h;
  look(page, c, { line: st.color, lineWidth: st.width ?? 2, dash: st.dash, rounding: st.rounding });
  c.set('BeginArrow', st.begin ? ARROW : 0).set('EndArrow', st.end ? ARROW : 0).set('BeginArrowSize', 2).set('EndArrowSize', 2);
  c.set('ObjType', 2).set('ShapeRouteStyle', st.route ?? 1).set('ConLineRouteExt', 1).set('ConFixedCode', 0).set('ShapePlowCode', 0).set('LockHeight', 1);
  c.sections.push(geoHead(0, { noFill: 1 }) + P.map((p, i) => rowXY(i ? 'LineTo' : 'MoveTo', i + 1, p[0] - b[0], p[1] - b[1])).join('') + '</Section>');
  return c;
}

// non-routable 1-D shape with a bow (relation arc): geometry in the begin->end frame, scales with the length
function bowLine(page, pts, A, B, st) {
  const c = new Sheet(page, { name: st.name ?? 'Relation' });
  const P = pts.map(([x, y]) => [page.ix(x), page.iy(y)]), b = P[0], e = P.at(-1);
  const L = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1e-4, ang = Math.atan2(e[1] - b[1], e[0] - b[0]), co = Math.cos(ang), si = Math.sin(ang);
  c.set('PinX', (b[0] + e[0]) / 2, 'GUARD((BeginX+EndX)/2)').set('PinY', (b[1] + e[1]) / 2, 'GUARD((BeginY+EndY)/2)')
    .set('Width', L, 'GUARD(SQRT((EndX-BeginX)^2+(EndY-BeginY)^2))').set('Height', 0)
    .set('LocPinX', L / 2, 'GUARD(Width*0.5)').set('LocPinY', 0, 'GUARD(Height*0.5)').set('Angle', ang, 'GUARD(ATAN2(EndY-BeginY,EndX-BeginX))');
  glueEnd(page, c, 'begin', b, A); glueEnd(page, c, 'end', e, B);
  c.w = L; c.h = 0;
  const loc = p => { const dx = p[0] - b[0], dy = p[1] - b[1]; return [dx * co + dy * si, -dx * si + dy * co]; };
  const rows = P.map(p => loc(p)).map(([lx, ly], i) => rowXY(i ? 'LineTo' : 'MoveTo', i + 1, lx, ly, `Width*${k6(lx / L)}`, `Width*${k6(ly / L)}`));
  c.sections.push(geoHead(0, { noFill: 1 }) + rows.join('') + '</Section>');
  look(page, c, { line: st.color, lineWidth: st.width ?? 2, dash: st.dash });
  c.set('BeginArrow', st.begin ? ARROW : 0).set('EndArrow', st.end ? ARROW : 0).set('BeginArrowSize', 2).set('EndArrowSize', 2).set('ObjType', 4);
  c.mid = loc(P[Math.round((P.length - 1) / 2)]);
  return c;
}

// ---------- 2D view ----------
export function cloudOutline(it) {
  // union of the puff circles and the base capsule, sampled in polar coordinates around the cloud's centre
  const k = it.k, circles = it.puffs.map(([x, y, r]) => [x * k, y * k, r * k]);
  for (let i = 0; i <= 8; i++) circles.push([(-1.05 + 0.275 + i / 8 * (2.1 - 0.55)) * k, (0.05 + 0.275) * k, 0.275 * k]);
  const out = [];
  for (let s = 0; s < 120; s++) {
    const a = s / 120 * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)];
    let best = 0;
    for (const [cx, cy, r] of circles) {
      const b = d[0] * cx + d[1] * cy, q = b * b - (cx * cx + cy * cy - r * r);
      if (q >= 0) best = Math.max(best, b + Math.sqrt(q));
    }
    out.push([it.cx + d[0] * best, it.cy + d[1] * best]);
  }
  return out;
}

// sheet over a px polygon: box = bounding box, geometry relative
function polySheet(page, pts, name, { closed = true, parent } = {}) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const sh = box(page, new Sheet(page, { name }), x0, y0, w, h, parent);
  const rel = pts.map(([x, y]) => [w > 1e-6 ? (x - x0) / w : 0, h > 1e-6 ? 1 - (y - y0) / h : 0]);
  sh.sections.push(geoRel(rel, { closed }));
  return sh;
}

// ---------- generic components and annotations (engine/generic.mjs, engine/marks.mjs) ----------
const lumaOf = h => { const c = hex(h); if (!c) return 0; const [r, g, b] = rgb(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
// body colour of a generic component like the engine: a dark tint on dark pages, a light one on light pages
const genericFill = (c, light) => mixHex(hex(c) ?? '#8A94A3', light ? '#EEF1F5' : '#1E252D', light ? 0.8 : 0.74);
// geometry of a generic shape over the device box (relative 0..1, y from the bottom, scales with the sheet); returns
// the rounding (px)
function genericGeo(sh, shape, w, h) {
  if (shape === 'cylinder') {
    const bw = Math.min(1, (h * 1.5) / w), x0 = (1 - bw) / 2, ry = 0.13, pts = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; pts.push([x0 + bw / 2 - Math.cos(a) * bw / 2, ry - Math.sin(a) * ry]); }
    for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; pts.push([x0 + bw / 2 + Math.cos(a) * bw / 2, 1 - ry + Math.sin(a) * ry]); }
    sh.sections.push(geoRel(pts));
    const top = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * 2 * i / 24; top.push([x0 + bw / 2 + Math.cos(a) * bw / 2, 1 - ry + Math.sin(a) * ry]); }
    sh.sections.push(geoRel(top, { closed: true, noFill: true }, 1));
    return 0;
  }
  if (shape === 'tower') { const tw = Math.min(1, (h * 0.78) / w), x0 = (1 - tw) / 2; sh.sections.push(geoRel([[x0, 0], [x0 + tw, 0], [x0 + tw, 1], [x0, 1]])); return 4; }
  sh.sections.push(geoRect());
  return shape === 'pill' ? h / 2 : Math.min(8, h * 0.22);
}
// an annotation (2D / rack geometry record "mark"): leader, label body and text as one Visio group
function markSheets(page, it, light) {
  const b = it.box, c = hex(it.color) ?? '#49C3F0', dark = light ? '#FFFFFF' : '#11161C', ink = light ? '#1B2430' : '#FFFFFF', F = it.font, lead = it.lead;
  const xs = [b.x, b.x + b.w, ...(lead ? [lead.from[0], lead.to[0]] : [])], ys = [b.y, b.y + b.h, ...(lead ? [lead.from[1], lead.to[1]] : [])];
  const x0 = Math.min(...xs) - 3, y0 = Math.min(...ys) - 3, x1 = Math.max(...xs) + 3, y1 = Math.max(...ys) + 3;
  const name = `Annotation ${String(it.id ?? it.style).replace(/^note:/, '')}`;
  const g = box(page, new Sheet(page, { name, type: 'Group' }), x0, y0, x1 - x0, y1 - y0);
  g.set('SelectMode', 1).set('DisplayMode', 2);
  if (lead) {
    const l = polySheet(page, [lead.from, lead.to], `${name} leader`, { closed: false, parent: g });
    look(page, l, { line: c, lineWidth: 1.4 }); page.add(l, g);
    const r = Math.max(2.5, F * 0.2), d = box(page, new Sheet(page, { name: `${name} anchor` }), lead.from[0] - r, lead.from[1] - r, 2 * r, 2 * r, g);
    d.sections.push(geoEllipse(d.w, d.h)); look(page, d, { fill: c }); page.add(d, g);
  }
  if (it.style === 'marker' || it.style === 'icon') {
    const r = b.h / 2, e = box(page, new Sheet(page, { name: `${name} ${it.style}` }), b.x, b.y, 2 * r, 2 * r, g);
    e.sections.push(geoEllipse(e.w, e.h));
    if (it.style === 'marker') {
      look(page, e, { fill: c, line: '#FFFFFF', lineWidth: Math.max(1.6, F * 0.16) });
      text(page, e, [{ text: String(it.n ?? '?'), size: r * 1.15, color: '#FFFFFF', bold: true }], { margin: 0 });
    } else {
      // the line icon has no Visio counterpart: a sign in the circle, the icon name in the shape data
      look(page, e, { fill: dark, line: c, lineWidth: 1.4 });
      text(page, e, [{ text: 'i', size: r * 1.1, color: c, bold: true }], { margin: 0 });
      if (it.icon) e.data.push(['Icon', it.icon]);
      if (it.text) label(page, it.text, b.x + 2 * r + F * 0.4, b.y + r, { size: F * 0.9, color: ink, anchor: 'start', parent: g, name: `${name} text` });
    }
    page.add(e, g);
  } else {
    const big = it.style === 'plate', chip = it.style === 'chip', px = (big ? 1.45 : 1) * F;
    const sh = box(page, new Sheet(page, { name: `${name} ${it.style}` }), b.x, b.y, b.w, b.h, g);
    sh.sections.push(geoRect());
    look(page, sh, chip ? { fill: c, rounding: b.h / 2 } : { fill: dark, fillOpacity: 0.94, line: c, lineWidth: big ? 1.8 : 1.4, rounding: px * 0.3 });
    text(page, sh, [{ text: it.text ?? '', size: px, color: chip ? (lumaOf(c) > 0.55 ? '#0B1016' : '#FFFFFF') : ink, bold: big || chip },
      it.sub && { text: it.sub, size: px * 0.66, color: light ? '#5F6A76' : '#9FB3CC', para: true }], { align: chip ? 'center' : 'left', margin: chip ? 1 : px * 0.6 });
    page.add(sh, g);
  }
  g.data.push(['Kind', 'annotation'], ['Style', it.style]);
  if (it.id != null) g.data.push(['SceneId', it.id]);
  if (it.n != null) g.data.push(['Number', String(it.n)]);
  return page.add(g);
}

function export2d(page, geo, opts) {
  const items = geo.items, byId = new Map(), sheets = new Map(), warn = page.warn;
  const rank = { zone: 0, group: 1, link: 2, device: 3, hub: 3, cloud: 3, arc: 4, text: 5, mark: 5.5, legend: 6 };
  const light = lumaOf(geo.background) > 0.6;
  const order = items.map((it, i) => [it, i]).sort((a, b) => (rank[a[0].kind] ?? 3) - (rank[b[0].kind] ?? 3) || a[1] - b[1]).map(([it]) => it);
  for (const it of items) if (it.id != null && it.kind !== 'link' && it.kind !== 'arc') byId.set(it.id, it);
  const ends = [];   // glue requests are resolved after all node sheets exist
  const data = (sh, it) => { if (it.id != null) sh.data.push(['SceneId', it.id]); sh.data.push(['Kind', it.kind]); };
  for (const it of order) {
    const nm = it.id ?? it.title ?? it.label ?? it.kind;
    if (it.kind === 'zone') {
      const sh = box(page, new Sheet(page, { name: `Zone ${nm}` }), it.x, it.y, it.w, it.h);
      sh.sections.push(geoRect({ noFill: !it.fill }));
      look(page, sh, { fill: it.fill, fillOpacity: it.fillOpacity, line: it.color, lineWidth: it.width, strokeOpacity: it.opacity, dash: it.dash, rounding: it.radius });
      if (it.title) {
        const s = it.size, left = it.labelAt.endsWith('left'), top = it.labelAt.startsWith('top');
        if (it.label === 'box') {
          const tw = textW(page, it.title, s) + s, bh = s * 1.7, inset = 12;
          text(page, sh, [{ text: it.title, size: s, color: it.labelColor, bold: true }], { block: { x: left ? inset : it.w - inset - tw, y: top ? inset : it.h - inset - bh, w: tw, h: bh }, bg: it.labelFill });
        } else {
          const tw = textW(page, it.title, s) * 1.15 + 8, bh = s * 1.6;
          text(page, sh, [{ text: it.title, size: s, color: it.labelColor, bold: true }], { block: { x: left ? 10 : it.w - 10 - tw, y: top ? s * 1.2 - bh / 2 : it.h - s * 1.2 - bh / 2, w: tw, h: bh }, align: left ? 'left' : 'right' });
        }
      }
      data(sh, it); page.add(sh); if (it.id != null) sheets.set(it.id, sh);
    } else if (it.kind === 'group') {
      const g = box(page, new Sheet(page, { name: `Group ${nm}`, type: 'Group' }), it.x, it.y, it.w, it.h);
      g.set('SelectMode', 1).set('DisplayMode', 2);
      const ref = `Sheet.${g.id}!`, W = it.w / PX, H = it.h / PX;
      const part = (name, y, h, inset = 0) => {
        const sh = box(page, new Sheet(page, { name: `${g.name} ${name}` }), it.x + inset, it.y + y, it.w - 2 * inset, h, g);
        sh.set('Width', W - 2 * inset / PX, `${ref}Width-${k6(2 * inset / PX)}`).set('PinX', W / 2, `${ref}Width*0.5`);
        sh.set('PinY', H - (y + h / 2) / PX, `${ref}Height-${k6((y + h / 2) / PX)}`);
        sh.set('LockSelect', 1);
        return page.add(sh, g);
      };
      const body = part('body', 0, it.h);
      body.set('Height', H, `${ref}Height`).set('PinY', H / 2, `${ref}Height*0.5`);
      body.sections.push(geoRect());
      if (it.style === 'classic') look(page, body, { fill: it.fill, line: it.stroke, lineWidth: 1, rounding: it.radius });
      else if (it.style === 'glass') look(page, body, { fill: it.fill, fillOpacity: 0.92, line: it.stroke, lineWidth: 1.4, strokeOpacity: it.strokeOpacity, rounding: it.radius });
      else look(page, body, { fill: it.fill, line: it.stroke, lineWidth: 1, strokeOpacity: it.strokeOpacity, rounding: it.radius });
      if (it.style === 'card' && it.head) {
        const band = part('head', 0, it.head);
        band.sections.push(geoTopRounded(it.radius / PX, W, it.head / PX));
        look(page, band, { fill: mixHex(hex(it.fill), hex(it.color), it.tint) });
      }
      if (it.style === 'card' && it.strip) {
        const strip = part('strip', 0, it.strip, it.radius * 0.6);
        strip.sections.push(geoRect());
        look(page, strip, { fill: it.color });
      }
      if (it.style === 'glass' && it.head) {
        const rule = part('rule', it.head - 0.5, 1, it.pad);
        rule.sections.push(geoRect());
        look(page, rule, { fill: it.color, fillOpacity: 0.3 });
      }
      if (it.title) {
        const runs = [{ text: it.title, size: it.titleSize, color: it.titleColor, bold: true }, it.sub && { text: it.sub, size: it.subSize, color: it.subColor, para: true }];
        const head = it.head || (it.titleSize + (it.sub ? it.subSize : 0)) * 1.8;
        if (it.titleAt === 'bottom') text(page, g, runs, { block: { x: it.pad, y: it.h - head, w: it.w - 2 * it.pad, h: head } });
        else text(page, g, runs, { block: { x: it.pad - 2, y: (it.strip ?? 0), w: it.w - 2 * it.pad, h: head - (it.strip ?? 0) }, align: 'left' });
      }
      data(g, it); page.add(g); if (it.id != null) sheets.set(it.id, g);
    } else if (it.kind === 'device') {
      const png = opts.images?.get(it);
      const sh = box(page, new Sheet(page, { name: `Device ${nm}`, type: png ? 'Foreign' : 'Shape' }), it.x, it.y, it.w, it.h);
      if (png) {
        sh.foreign = page.image(png);
        sh.set('ImgOffsetX', 0, 'ImgWidth*0').set('ImgOffsetY', 0, 'ImgHeight*0').set('ImgWidth', sh.w, 'Width*1').set('ImgHeight', sh.h, 'Height*1');
        sh.sections.push(geoRect({ noFill: 1 }));
        look(page, sh, it.generic ? {} : { line: '#000000', lineWidth: 1, strokeOpacity: 0.55 });
      } else if (it.generic) {   // generic component: its shape in a tint of its colour, the colour on the rim
        const G = it.generic, rounding = genericGeo(sh, G.shape, it.w, it.h);
        look(page, sh, { fill: genericFill(G.color, light), line: G.color, lineWidth: 1.4, rounding });
      } else {
        sh.sections.push(geoRect());
        look(page, sh, { fill: it.fill, line: '#000000', lineWidth: 1, strokeOpacity: 0.55 });
      }
      if (it.generic) { sh.data.push(['Shape', it.generic.shape]); if (it.generic.icon) sh.data.push(['Icon', it.generic.icon]); }
      const T = it.text;
      if (it.label != null || it.sub != null) {
        if (it.caption === 'box') {
          text(page, sh, [{ text: it.label, size: T.size, color: T.boxText, bold: true }, it.sub != null && { text: it.sub, size: T.subSize, color: T.sub, para: it.label != null }],
            { block: { x: 0, y: it.h + 3, w: it.w, h: it.capH - 3 }, bg: T.boxFill });
        } else {
          text(page, sh, [{ text: it.label, size: T.size, color: T.color, bold: true }, it.sub != null && { text: (it.label != null ? '   ' : '') + it.sub, size: T.subSize, color: T.sub }],
            { block: { x: -2, y: it.h, w: it.w + 4, h: it.capH }, align: 'left', margin: 1 });
        }
      }
      data(sh, it); page.add(sh); if (it.id != null) sheets.set(it.id, sh);
    } else if (it.kind === 'hub') {
      const sh = box(page, new Sheet(page, { name: `Hub ${nm}` }), it.x, it.y, it.w, it.h);
      if (it.style === 'switch') {
        sh.sections.push(geoRect());
        look(page, sh, { fill: it.fill, line: '#000000', lineWidth: 1, strokeOpacity: 0.6, rounding: 2 });
        const fs_ = it.size * 0.62, fs2 = it.size * 0.5, tw = Math.max(textW(page, it.title, fs_), textW(page, it.sub, fs2)) + fs_, bh = fs_ * 1.5 + (it.sub ? fs2 * 1.3 : 0);
        text(page, sh, [{ text: it.title, size: fs_, color: it.textColor, bold: true }, it.sub && { text: it.sub, size: fs2, color: it.subColor, para: true }],
          { block: { x: it.w / 2 - tw / 2, y: -bh - 4, w: tw, h: bh }, bg: it.labelFill });
      } else {
        sh.sections.push(geoEllipse(sh.w, sh.h));
        look(page, sh, { fill: it.fill, line: it.stroke, lineWidth: it.ring });
        text(page, sh, [{ text: it.title, size: it.size, color: it.textColor, bold: true }, it.sub && { text: it.sub, size: it.size * 0.5, color: it.subColor, para: true }]);
      }
      data(sh, it); page.add(sh); if (it.id != null) sheets.set(it.id, sh);
    } else if (it.kind === 'cloud') {
      const sh = polySheet(page, cloudOutline(it), `Cloud ${nm}`);
      look(page, sh, { fill: it.fill, fillOpacity: it.fillOpacity, line: it.color, lineWidth: it.line });
      text(page, sh, [{ text: it.title, size: it.size, color: it.textColor, bold: true }, it.sub && { text: it.sub, size: it.size * 0.7, color: it.subColor, para: true }]);
      data(sh, it); page.add(sh); if (it.id != null) sheets.set(it.id, sh);
    } else if (it.kind === 'text') {
      const sh = label(page, it.text, it.x, it.y, { size: it.size, color: it.color, bold: it.weight >= 600, anchor: it.anchor, opacity: it.opacity, name: `Text ${String(it.text).slice(0, 30)}` });
      if (it.id != null) sh.data.push(['SceneId', it.id]);
    } else if (it.kind === 'link' || it.kind === 'arc') {
      ends.push(it);
      // placeholder keeps the z-order: replaced below once every node sheet (and its connection points) exists
      page.shapes.push(it);
    } else if (it.kind === 'legend') {
      legend2d(page, it);
    } else if (it.kind === 'mark') markSheets(page, it, light);
  }
  // links and arcs: connection points on the node sheets at the engine's anchors, then glued connectors
  const endOf = E => {
    const sh = E.id != null ? sheets.get(E.id) : null;
    if (E.id != null && !sh) warn(`link end "${E.id}": no shape, end left unglued`);
    return sh ? { sheet: sh, row: connAt(page, sh, E.pt) } : null;
  };
  for (const it of ends) {
    const A = endOf(it.from), B = endOf(it.to);
    let c;
    if (it.kind === 'link') {
      c = connector(page, it.pts, A, B, { name: `Link ${it.from.id ?? 'point'} - ${it.to.id ?? 'point'}`, color: it.color, width: it.bond ? it.width + (it.bond - 1) * 1.2 : it.width,
        dash: it.dash, rounding: it.radius, begin: it.arrow === 'start' || it.arrow === 'both', end: it.arrow === 'end' || it.arrow === 'both' });
      const txt = [it.label?.text, it.bondLabel?.text ?? (it.bond > 1 && !it.label ? `${it.bond}x` : null)].filter(Boolean).join(' · ');
      if (txt) {
        const at = it.label?.at ?? it.bondLabel?.at ?? it.pts[Math.floor(it.pts.length / 2)], s = it.labelSize, w = textW(page, txt, s) + s * 0.6, h = s * 1.7;
        const bx = page.ix(at[0]) - page.ix(it.pts[0][0]), by = page.iy(at[1]) - page.iy(it.pts[0][1]);
        text(page, c, [{ text: txt, size: s, color: it.labelColor, bold: true }], { bg: it.labelFill });
        c.set('TxtPinX', bx).set('TxtPinY', by).set('TxtWidth', w / PX).set('TxtHeight', h / PX).set('TxtLocPinX', w / PX / 2, 'TxtWidth*0.5').set('TxtLocPinY', h / PX / 2, 'TxtHeight*0.5').set('TxtAngle', 0);
      }
      c.data.push(['Kind', 'link'], ['Type', it.type]);
      if (it.bond > 1) c.data.push(['Bond', String(it.bond)]);
      if (it.fromPort != null) c.data.push(['FromPort', String(it.fromPort)]);
      if (it.toPort != null) c.data.push(['ToPort', String(it.toPort)]);
    } else {
      const sw = it.width ?? Math.max(2, it.labelSize * 0.16);
      c = bowLine(page, it.pts, A, B, { name: `Relation ${it.from.id ?? 'point'} - ${it.to.id ?? 'point'}`, color: it.color, width: it.style === 'bold' ? Math.max(sw, it.labelSize * 0.9) : sw, dash: it.dash,
        begin: it.heads === 'both' || it.heads === 'start', end: it.heads === 'both' || it.heads === 'end' });
      if (it.label) {
        const s = it.labelSize, w = textW(page, it.label, s) + s, h = s * 1.75;
        text(page, c, [{ text: it.label, size: s, color: it.labelColor, bold: true }], { bg: it.labelFill, bgOpacity: 0.94 });
        c.set('TxtPinX', c.mid[0], `Width*${k6(c.mid[0] / c.w)}`).set('TxtPinY', c.mid[1], `Width*${k6(c.mid[1] / c.w)}`).set('TxtWidth', w / PX).set('TxtHeight', h / PX)
          .set('TxtLocPinX', w / PX / 2, 'TxtWidth*0.5').set('TxtLocPinY', h / PX / 2, 'TxtHeight*0.5').set('TxtAngle', 0, '-Angle');
      }
      c.data.push(['Kind', 'relation']);
      if (it.type != null) c.data.push(['Type', it.type]);
    }
    page.shapes[page.shapes.indexOf(it)] = c;
    // port labels: small free texts next to the ends
    for (const [E, s] of [[it.from, it.fromPort], [it.to, it.toPort]]) {
      if (s == null || s === '' || !E.side) continue;
      const n = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[E.side], d = 10;
      label(page, s, E.pt[0] + n[0] * d + (n[0] ? 0 : 6), E.pt[1] + n[1] * d - (n[0] ? 8 : 0), { size: 9, color: '#9FB3CC', bold: true, anchor: n[0] < 0 ? 'end' : 'start', name: `Port ${s}` });
    }
  }
  // sides of every node sheet: four connection points for connectors drawn later in Visio
  for (const sh of sheets.values()) for (const [x, y] of [[0.5, 1], [1, 0.5], [0.5, 0], [0, 0.5]]) sh.conn(x, y);
}

// legend: one group (panel, title, swatch + text per entry), layout as in engine/iso.mjs legendSvg
function legend2d(page, it) {
  const F = it.font, entries = it.entries ?? [];
  if (!entries.length) return;
  const rowH = F * 1.9, sw = F * 2.6, padX = F * 1.1, titleH = it.title ? F * 2.2 : F * 0.6;
  const w = padX * 2 + sw + F * 0.8 + Math.max(0, ...entries.map(e => String(e.text).length)) * F * 0.5 * page.fw, h = titleH + entries.length * rowH + F * 0.6;
  const X = page.X0, Y = page.Y0, pos = it.position ?? 'top-left', m = it.margin ?? 24;
  const x = it.at ? it.at[0] : pos.endsWith('left') ? X + m : X + page.W - m - w, y = it.at ? it.at[1] : pos.startsWith('top') ? Y + m : Y + page.H - m - h;
  const g = box(page, new Sheet(page, { name: 'Legend', type: 'Group' }), x, y, w, h);
  g.set('SelectMode', 0).set('DisplayMode', 2);
  if (it.panel !== false) {
    const p = box(page, new Sheet(page, { name: 'Legend panel' }), x, y, w, h, g);
    p.sections.push(geoRect());
    look(page, p, { fill: it.fill, fillOpacity: it.fillOpacity, line: it.stroke, strokeOpacity: it.strokeOpacity, lineWidth: 1.2, rounding: F * 0.8 });
    page.add(p, g);
  }
  if (it.title) label(page, it.title, x + padX, y + titleH * 0.55, { size: F * 0.78, color: it.titleColor, bold: true, anchor: 'start', parent: g, name: 'Legend title' });
  entries.forEach((e, i) => {
    const cy = y + titleH + rowH * (i + 0.5), sx = x + padX, c = e.color ?? '#FFFFFF';
    let s;
    if (e.swatch === 'dot') { s = box(page, new Sheet(page, { name: `Legend swatch ${i + 1}` }), sx + sw / 2 - F * 0.3, cy - F * 0.3, F * 0.6, F * 0.6, g); s.sections.push(geoEllipse(s.w, s.h)); look(page, s, { fill: c }); }
    else if (e.swatch === 'badge' || e.swatch === 'icon') {   // numbered marker / icon annotation: a small circle
      s = box(page, new Sheet(page, { name: `Legend swatch ${i + 1}` }), sx + sw / 2 - F * 0.62, cy - F * 0.62, F * 1.24, F * 1.24, g); s.sections.push(geoEllipse(s.w, s.h));
      if (e.swatch === 'badge') { look(page, s, { fill: /^#/.test(e.colors?.at?.(-1) ?? '') ? e.colors.at(-1) : '#22C4EE', line: '#FFFFFF', lineWidth: 1.6 }); text(page, s, [{ text: String(e.n ?? ''), size: F * 0.75, color: '#FFFFFF', bold: true }], { margin: 0 }); }
      else { look(page, s, { fill: it.fill, line: c, lineWidth: 1.4 }); if (e.icon) s.data.push(['Icon', e.icon]); }
    }
    else if (e.swatch === 'line' || !e.swatch) { s = box(page, new Sheet(page, { name: `Legend swatch ${i + 1}` }), sx, cy - 1, sw, 2, g); s.sections.push(geoRel([[0, 0.5], [1, 0.5]], { closed: false })); look(page, s, { line: c, lineWidth: 2.5, dash: e.dash }); }
    else { s = box(page, new Sheet(page, { name: `Legend swatch ${i + 1}` }), sx, cy - F * 0.28, sw, F * 0.56, g); s.sections.push(geoRect()); look(page, s, { fill: /^#/.test(e.colors?.at?.(-1) ?? '') ? e.colors.at(-1) : c, rounding: F * 0.12 }); }
    page.add(s, g);
    label(page, e.text, sx + sw + F * 0.8, cy, { size: F, color: it.text, anchor: 'start', parent: g, name: `Legend text ${i + 1}` });
  });
  page.add(g);
}

// ---------- rack view (flat) ----------
function exportRack(page, geo, opts) {
  const racks = geo.items.filter(i => i.kind === 'rack'), items = geo.items.filter(i => i.kind === 'item');
  for (const r of racks) {
    const g = box(page, new Sheet(page, { name: `Rack ${r.title ?? r.rack + 1}`, type: 'Group' }), r.x, r.y, r.w, r.h);
    g.set('SelectMode', 1).set('DisplayMode', 2);
    const frame = box(page, new Sheet(page, { name: `${g.name} frame` }), r.x, r.y, r.w, r.h, g);
    frame.sections.push(geoRect()); look(page, frame, { fill: r.frame, line: r.frameStroke, lineWidth: 1, rounding: 3 }); page.add(frame, g);
    const ih = r.units * r.U + 2 * r.m;
    const inner = box(page, new Sheet(page, { name: `${g.name} interior` }), r.x + r.f, r.y + r.cap, r.w - 2 * r.f, ih, g);
    inner.sections.push(geoRect()); look(page, inner, { fill: r.interior }); inner.set('LockSelect', 1); page.add(inner, g);
    if (r.bay) for (const bx of [r.f - r.bay, r.w - r.f]) {   // the open side bays of a rack with vertical PDUs
      const b = box(page, new Sheet(page, { name: `${g.name} bay ${bx < r.f ? 'left' : 'right'}` }), r.x + bx, r.y + r.cap, r.bay, ih, g);
      b.sections.push(geoRect()); look(page, b, { fill: r.interior }); b.set('LockSelect', 1); page.add(b, g);
    }
    // number strips with one small locked text shape per unit, centred on the unit
    for (const sx of [r.f, r.w - r.f - r.n]) {
      const st = box(page, new Sheet(page, { name: `${g.name} strip ${sx === r.f ? 'left' : 'right'}` }), r.x + sx, r.y + r.cap, r.n, ih, g);
      st.sections.push(geoRect()); look(page, st, { fill: r.strip }); st.set('LockSelect', 1);
      page.add(st, g);
      for (let u = 1; u <= r.units; u++) {
        const t = label(page, String(u), r.x + sx + r.n / 2, r.y + r.cap + r.m + (r.units - u + 0.5) * r.U, { size: 0.36 * r.U, color: r.number, parent: g, name: `${g.name} U ${u} ${sx === r.f ? 'L' : 'R'}` });
        t.set('LockSelect', 1);
      }
    }
    text(page, g, [{ text: String(r.title ?? '').toUpperCase(), size: 0.56 * r.U, color: r.text, bold: true }, { text: `   ${r.units} U`, size: 0.42 * r.U, color: r.muted }],
      { block: { x: r.f - (r.bay ?? 0), y: 0, w: r.w - 2 * (r.f - (r.bay ?? 0)), h: r.cap }, align: 'left' });
    g.data.push(['Kind', 'rack'], ['Units', String(r.units)]);
    if (r.side) g.data.push(['Side', r.side]);
    if (r.power?.length) g.data.push(['Power and ports', r.power.filter(l => l.text).map(l => l.text).join('; ')]);
    page.add(g);
  }
  // the port groups of a device as shape data ("Ports nic1": "2× 25G SFP28"); their row names must be unique
  const portData = (sh, it) => {
    const seen = new Set();
    for (const q of it.groups ?? []) {
      let n = `Ports ${q.group}`;
      for (let i = 2; seen.has(rowName(n).toLowerCase()); i++) n = `Ports ${q.group} (${i})`;
      seen.add(rowName(n).toLowerCase());
      sh.data.push([n, `${portText(q)}${it.assumed ? ` ${tr(page.lang)('(assumed)')}` : ''}`]);
    }
    // the plug of an inlet (UPS, PDU) and the maximum load of a PDU
    const inlet = (it.groups ?? []).filter(q => q.kind === 'power' && q.type && !/psu|pwr|power/i.test(q.group)).map(portText);
    if (inlet.length) sh.data.push(['Inlet', inlet.join(', ')]);
    if (it.max) sh.data.push(['Maximum load', wattText(it.max, page.lang)]);
    if (it.watts) for (const [k, t] of [['typ', 'Typical power'], ['max', 'Maximum power']]) if (it.watts[k] != null) sh.data.push([t, `${it.watts[k]} W`]);
    if (it.supplies) sh.data.push(['Power supplies', it.supplies]);
    if (it.psu) sh.data.push(['Power of a supply', `${it.psu} W`]);
    if (it.redundancy) sh.data.push(['Redundancy', it.redundancy]);
  };
  // vertical PDUs: a picture each, their names above the first device
  for (const it of geo.items.filter(i => i.kind === 'pdu')) {
    const r = racks.find(q => q.rack === it.rack), png = opts.images?.get(it), sh = box(page, new Sheet(page, { name: `${it.label ?? 'PDU'}`, type: png ? 'Foreign' : 'Shape' }), it.x, it.y, it.w, it.hpx);
    if (png) { sh.foreign = page.image(png); sh.set('ImgOffsetX', 0, 'ImgWidth*0').set('ImgOffsetY', 0, 'ImgHeight*0').set('ImgWidth', sh.w, 'Width*1').set('ImgHeight', sh.h, 'Height*1'); sh.sections.push(geoRect({ noFill: 1 })); look(page, sh, { line: it.color, lineWidth: 1.2 }); }
    else { sh.sections.push(geoRect()); look(page, sh, { fill: '#1E242C', line: it.color, lineWidth: 1.6 }); text(page, sh, [{ text: it.feed, size: 0.8 * r.U, color: it.color, bold: true }], { valign: 'top' }); }
    if (it.id != null) sh.data.push(['SceneId', it.id]);
    sh.data.push(['Kind', 'PDU'], ['Rack', r.title ?? String(it.rack + 1)], ['Feed', it.feed], ['Height (U)', '0']);
    portData(sh, it); page.add(sh);
  }
  for (const r of racks.filter(q => q.labels === 'side' && q.side)) {
    const mine = geo.items.filter(i => i.kind === 'pdu' && i.rack === r.rack), feeds = ['A', 'B'].map(f => mine.filter(i => i.feed === f)).filter(l => l.length), said = geo.items.find(i => i.kind === 'callouts' && i.rack === r.rack)?.feeds;
    feeds.forEach((l, i) => {
      const y = r.y + (0.42 + i * 0.92) * r.U, x = r.x + r.w + 1.4 * r.U, sq = box(page, new Sheet(page, { name: `Feed ${l[0].feed} ${r.rack + 1}` }), x, y - 0.17 * r.U, 0.34 * r.U, 0.34 * r.U);
      sq.sections.push(geoRect()); look(page, sq, { fill: l[0].color }); page.add(sq);
      label(page, said ? said[i].map(t => t.filter(Boolean).join('   ')).join('      ') : `${l.map(q => q.label).join(', ')}${l.length === 1 && l[0].sub ? `   ${l[0].sub}` : ''}`, x + 0.47 * r.U, y, { size: 0.45 * r.U, color: r.text, anchor: 'start', name: `Label feed ${l[0].feed} ${r.rack + 1}` });
    });
  }
  for (const it of items) {
    if (it.blank) continue;
    const r = racks.find(q => q.rack === it.rack), png = opts.images?.get(it);
    const sh = box(page, new Sheet(page, { name: `${it.label ?? it.use ?? 'item'} (U ${it.u})`, type: png ? 'Foreign' : 'Shape' }), it.x, it.y, it.w, it.hpx);
    if (png) {
      sh.foreign = page.image(png);
      sh.set('ImgOffsetX', 0, 'ImgWidth*0').set('ImgOffsetY', 0, 'ImgHeight*0').set('ImgWidth', sh.w, 'Width*1').set('ImgHeight', sh.h, 'Height*1');
      sh.sections.push(geoRect({ noFill: 1 })); look(page, sh, { line: '#000000', lineWidth: 0.8, strokeOpacity: 0.5 });
    } else { sh.sections.push(geoRect()); look(page, sh, { fill: '#1E242C', line: '#3A4450', lineWidth: 0.8 }); }
    if (!png && it.use === 'generic' && it.color) {   // generic component: its colour bar on the plain panel
      const bar = box(page, new Sheet(page, { name: `${sh.name} colour` }), it.x + 0.9 * r.U, it.y + 0.2 * r.U, 0.16 * r.U, it.hpx - 0.4 * r.U);
      bar.sections.push(geoRect()); look(page, bar, { fill: it.color }); page.add(bar);
    }
    if (r.labels !== 'off' && (it.label != null || it.sub != null)) {
      const runs = [{ text: it.label, size: 0.52 * r.U, color: r.text, bold: true }, it.sub != null && { text: (it.label != null ? '   ' : '') + it.sub, size: 0.42 * r.U, color: r.muted }, it.beside && { text: `   ${it.beside.text}`, size: 0.5 * r.U, color: it.beside.color, bold: true }];
      if (r.labels === 'side') {
        const off = r.x + r.w - it.x + 0.9 * r.U, tw = textW(page, `${it.label ?? ''}   ${it.sub ?? ''}${it.beside ? `   ${it.beside.text}` : ''}`, 0.5 * r.U) + 20;
        text(page, sh, runs, { block: { x: off, y: 0, w: tw, h: it.hpx }, align: 'left' });
      } else text(page, sh, runs, { bg: '#0B1016', bgOpacity: 0.7 });
    }
    if (it.id != null) sh.data.push(['SceneId', it.id]);
    sh.data.push(['Kind', 'rack item'], ['Rack', r.title ?? String(it.rack + 1)], ['U', String(it.u)], ['Height (U)', String(it.h)]);
    if (it.use) sh.data.push(['Device', it.use]);
    if (it.status) sh.data.push(['Status', it.status]);
    portData(sh, it);
    page.add(sh);
  }
  // the totals of a rack: a box with its lines
  for (const t of geo.items.filter(i => i.kind === 'totals')) {
    const sh = box(page, new Sheet(page, { name: `Totals ${t.name}` }), t.x, t.y, t.w, t.h), U = racks[0].U;
    sh.sections.push(geoRect()); look(page, sh, { fill: t.fill, line: t.stroke, lineWidth: 1, rounding: 0.35 * U }); page.add(sh);
    t.rules.forEach((y, i) => { const l = box(page, new Sheet(page, { name: `Totals ${t.name} rule ${i + 1}` }), t.x + 0.6 * U, y - 0.5, t.w - 1.2 * U, 1); l.sections.push(geoRect()); look(page, l, { fill: t.stroke }); page.add(l); });
    t.lines.forEach((l, i) => label(page, l.text, l.x, l.y, { size: l.size, color: l.color, bold: l.bold, anchor: 'start', name: `Totals ${t.name} ${i + 1}` }));
  }
  for (const key of geo.items.filter(i => i.kind === 'key')) key.entries.forEach((e, i) => {
    const sw = box(page, new Sheet(page, { name: `Port colour ${i + 1}` }), e.x, key.y - 0.14 * key.U, 0.6 * key.U, 0.28 * key.U);
    sw.sections.push(geoRect()); look(page, sw, { fill: e.color, rounding: 2 }); page.add(sw);
    label(page, e.text, e.x + 0.78 * key.U, key.y, { size: 0.48 * key.U, color: racks[0].text, anchor: 'start', name: `Port colour text ${i + 1}` });
  });
  const light = lumaOf(geo.background) > 0.6;
  for (const m of geo.items.filter(i => i.kind === 'mark')) markSheets(page, m, light);
  if (opts.legend) legend2d(page, opts.legend);
}

// ---------- SVG -> shapes (iso view, iso racks) ----------
// minimal XML tree of the engine's own SVG (well-formed, no CDATA, no comments)
export function parseXml(s) {
  const root = { tag: '#root', attrs: {}, kids: [] }, stack = [root];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|([^<]+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[5] != null) { if (m[5].trim()) stack.at(-1).kids.push({ tag: '#text', text: unxml(m[5]) }); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (stack.at(-1).tag !== m[2]) throw new Error(`XML: </${m[2]}> closes <${stack.at(-1).tag}>`); stack.pop(); continue; }
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unxml(a[2] ?? a[3]);
    const el = { tag: m[2], attrs, kids: [] };
    stack.at(-1).kids.push(el);
    if (!m[4]) stack.push(el);
  }
  if (stack.length !== 1) throw new Error(`XML: <${stack.at(-1).tag}> not closed`);
  return root;
}
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

// a parsed element back to XML (attribute values and text escaped again)
const xmlOf = el => (el.tag === '#text' ? esc(el.text) : `<${el.tag}${Object.entries(el.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}` + (el.kids.length ? `>${el.kids.map(xmlOf).join('')}</${el.tag}>` : '/>'));

const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const app = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function transformOf(s) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, fn, args] of String(s).matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number);
    let t = [1, 0, 0, 1, 0, 0];
    if (fn === 'matrix') t = a;
    else if (fn === 'translate') t = [1, 0, 0, 1, a[0], a[1] ?? 0];
    else if (fn === 'scale') t = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (fn === 'rotate') {
      const r = a[0] * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
      t = [c, sn, -sn, c, 0, 0];
      if (a.length > 2) t = mul(mul([1, 0, 0, 1, a[1], a[2]], t), [1, 0, 0, 1, -a[1], -a[2]]);
    } else if (fn === 'skewX') t = [1, 0, Math.tan(a[0] * Math.PI / 180), 1, 0, 0];
    else if (fn === 'skewY') t = [1, Math.tan(a[0] * Math.PI / 180), 0, 1, 0, 0];
    m = mul(m, t);
  }
  return m;
}
// path data -> list of [points, closed] (curves flattened)
function flattenPath(d) {
  const toks = String(d).match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const out = [];
  let i = 0, cmd = '', cur = [0, 0], start = [0, 0], pts = null, last = null;
  const nx = () => +toks[i++];
  const begin = p => { if (pts && pts.length > 1) out.push([pts, false]); pts = [p]; start = p; };
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), o = rel ? cur : [0, 0];
    if (C === 'Z') { if (pts) { out.push([pts, true]); pts = null; } cur = start; continue; }
    if (C === 'M') { cur = [o[0] + nx(), o[1] + nx()]; begin(cur); cmd = rel ? 'l' : 'L'; continue; }
    if (!pts) begin(cur);
    if (C === 'L') cur = [o[0] + nx(), o[1] + nx()];
    else if (C === 'H') cur = [(rel ? cur[0] : 0) + nx(), cur[1]];
    else if (C === 'V') cur = [cur[0], (rel ? cur[1] : 0) + nx()];
    else if (C === 'Q' || C === 'T') {
      const c1 = C === 'Q' ? [o[0] + nx(), o[1] + nx()] : last && /[QT]/.test(last.c) ? [2 * cur[0] - last.p[0], 2 * cur[1] - last.p[1]] : cur, e = [o[0] + nx(), o[1] + nx()];
      for (let k = 1; k <= 6; k++) { const t = k / 6, u = 1 - t; pts.push([u * u * cur[0] + 2 * u * t * c1[0] + t * t * e[0], u * u * cur[1] + 2 * u * t * c1[1] + t * t * e[1]]); }
      last = { c: C, p: c1 }; cur = e; continue;
    } else if (C === 'C' || C === 'S') {
      const c1 = C === 'C' ? [o[0] + nx(), o[1] + nx()] : last && /[CS]/.test(last.c) ? [2 * cur[0] - last.p[0], 2 * cur[1] - last.p[1]] : cur;
      const c2 = [o[0] + nx(), o[1] + nx()], e = [o[0] + nx(), o[1] + nx()];
      for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; pts.push([0, 1].map(j => u * u * u * cur[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * e[j])); }
      last = { c: C, p: c2 }; cur = e; continue;
    } else if (C === 'A') { nx(); nx(); nx(); nx(); nx(); cur = [o[0] + nx(), o[1] + nx()]; }
    else { i++; continue; }
    last = null;
    pts.push(cur);
  }
  if (pts && pts.length > 1) out.push([pts, false]);
  return out;
}

// the engine's SVG as primitives, grouped per scene node (data-id / data-n) in drawing order:
// [{ key, name, prims: [{ pts, closed, st } | { ell, st } | { text, x, y, size, color, opacity, bold, anchor, angle } | { image, x, y, w, h }] }]
// (shared with tools/excalidraw.mjs)
// rasters (an array): pictures a Visio picture cannot show as they are (an <image> on a skewed face, a non-PNG <image>,
// <use> of a defined image, a nested <svg> crop) are collected there as { item, svg, x, y, w, h } (the element in its
// place, bounding box in px of the drawing; the form of pageFronts, so renderFronts draws them) and stand in the
// primitives as { raster, x, y, w, h }; without it they are left out
export function svgPrims(svg, { minSize = 1.2, warn = () => {}, rasters } = {}) {
  const root = parseXml(svg), svgEl = root.kids.find(k => k.tag === 'svg');
  const grads = {}, skipped = {}, ids = {};
  const walkDefs = n => { for (const k of n.kids ?? []) {
    if (k.attrs?.id) ids[k.attrs.id] = k;
    if (/Gradient$/.test(k.tag) && k.attrs.id) {
      const stops = k.kids.filter(s => s.tag === 'stop').map(s => hex(s.attrs['stop-color'] ?? '#000000'));
      if (stops.length) grads[k.attrs.id] = stops.length === 1 ? stops[0] : mixHex(stops[0], stops.at(-1), 0.5);
    }
    walkDefs(k);
  } };
  walkDefs(svgEl);
  const paint = v => { if (v == null || v === 'none') return null; const m = String(v).match(/^url\(#([^)]+)\)$/); return m ? grads[m[1]] ?? null : hex(v, warn); };
  const styleOf = a => { const o = {}; for (const [, k, v] of String(a.style ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) o[k] = v.trim(); return o; };
  const vb = svgEl.attrs.viewBox.split(/[\s,]+/).map(Number);
  const groups = [];   // [{ key, name, prims: [...] }] in drawing order
  let cur = null;
  const emit = (inNode, p) => {
    if (!inNode && (!cur || cur.key !== null)) { if (cur) groups.push(cur); cur = null; }
    (cur ??= { key: null, name: null, prims: [] }).prims.push(p);
  };
  function walk(n, st) {
    for (const k of n.kids) {
      if (k.tag === '#text') continue;
      if (['defs', 'clipPath', 'filter', 'mask', 'symbol', 'linearGradient', 'radialGradient', 'style', 'title'].includes(k.tag)) continue;
      const a = k.attrs, css = styleOf(a), get = p => css[p] ?? a[p];
      if (get('filter')) { skipped.filter = (skipped.filter ?? 0) + 1; continue; }   // glows, shadows, blur
      if (get('display') === 'none' || get('visibility') === 'hidden') continue;
      const m = a.transform ? mul(st.m, transformOf(a.transform)) : st.m;
      const s = {
        m, opacity: st.opacity * (get('opacity') != null ? +get('opacity') : 1),
        fill: get('fill') !== undefined ? get('fill') : st.fill, stroke: get('stroke') !== undefined ? get('stroke') : st.stroke,
        sw: get('stroke-width') != null ? +get('stroke-width') : st.sw, fo: get('fill-opacity') != null ? +get('fill-opacity') : st.fo,
        so: get('stroke-opacity') != null ? +get('stroke-opacity') : st.so, dash: get('stroke-dasharray') !== undefined ? get('stroke-dasharray') : st.dash,
        anchor: get('text-anchor') ?? st.anchor, weight: get('font-weight') ?? st.weight, size: get('font-size') != null ? parseFloat(get('font-size')) : st.size, inNode: st.inNode,
      };
      // a node of the scene (data-id / data-n, build(scene, { ids: true })): its parts become one Visio group
      const key = a['data-id'] != null || a['data-n'] != null ? `${a['data-n'] ?? ''}|${a['data-id'] ?? ''}` : null;
      if (key && !st.inNode) {
        if (!cur || cur.key !== key) { if (cur) groups.push(cur); cur = { key, name: a['data-id'] ?? `node ${a['data-n']}`, prims: [] }; }
        walk(k, { ...s, inNode: true });
        continue;
      }
      if (k.tag === 'g' || k.tag === 'a') { walk(k, s); continue; }
      if (rasters && raster(k, st, s)) continue;
      prim(k, s);
    }
  }
  // a picture as a raster (see rasters above): true when taken
  function raster(k, st, s) {
    const a = k.attrs, n = v => +(v ?? 0), m = s.m;
    let box = null;
    if (k.tag === 'image') {
      const png = /^data:image\/png;base64,/.test(a.href ?? a['xlink:href'] ?? '');
      if (png && Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9) return false;   // a plain picture (prim)
      box = [n(a.x), n(a.y), n(a.width), n(a.height)];
    } else if (k.tag === 'svg') box = [n(a.x), n(a.y), n(a.width), n(a.height)];
    else if (k.tag === 'use') {
      const ref = ids[String(a.href ?? a['xlink:href'] ?? '').replace(/^#/, '')];
      if (!ref || ref.tag !== 'image') return false;
      box = [n(a.x) + n(ref.attrs.x), n(a.y) + n(ref.attrs.y), n(ref.attrs.width), n(ref.attrs.height)];
    } else return false;
    if (s.opacity < 0.04 || !(box[2] > 0 && box[3] > 0)) return true;
    const c = [[box[0], box[1]], [box[0] + box[2], box[1]], [box[0] + box[2], box[1] + box[3]], [box[0], box[1] + box[3]]].map(p => app(m, p));
    const x0 = Math.min(...c.map(p => p[0])), y0 = Math.min(...c.map(p => p[1])), x1 = Math.max(...c.map(p => p[0])), y1 = Math.max(...c.map(p => p[1]));
    if (Math.max(x1 - x0, y1 - y0) < minSize) return true;
    // the element as it is (its own transform and opacity), inside the transform and opacity of its parents
    const op = st.opacity < 1 ? ` opacity="${num(st.opacity)}"` : '';
    const r = { item: rasters.length, svg: `<g transform="matrix(${st.m.map(num).join(' ')})"${op}>${xmlOf(k)}</g>`, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    rasters.push(r);
    emit(s.inNode, { raster: r, x: r.x, y: r.y, w: r.w, h: r.h });
    return true;
  }
  function prim(k, s) {
    const a = k.attrs, n = v => +(v ?? 0), m = s.m;
    const det = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    const fillC = paint(s.fill === undefined ? '#000000' : s.fill), strokeC = paint(s.stroke);
    const st = { fill: fillC, fillOpacity: s.opacity * (s.fo ?? 1), line: strokeC, strokeOpacity: s.opacity * (s.so ?? 1), lineWidth: (s.sw ?? 1) * det,
      dash: s.dash && s.dash !== 'none' ? String(s.dash).split(/[\s,]+/).map(Number) : null };
    if (s.opacity < 0.04) return;
    let polys = null, ell = null;
    if (k.tag === 'rect') {
      const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height);
      if (x === vb[0] && y === vb[1] && w === vb[2] && h === vb[3] && m.join() === '1,0,0,1,0,0') return;   // page background
      polys = [[[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => app(m, p)), true]];
      if (a.rx && m[1] === 0 && m[2] === 0) st.rounding = n(a.rx) * det;
    } else if (k.tag === 'circle' || k.tag === 'ellipse') {
      const cx = n(a.cx), cy = n(a.cy), rx = k.tag === 'circle' ? n(a.r) : n(a.rx), ry = k.tag === 'circle' ? n(a.r) : n(a.ry);
      if (Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9) { const c = app(m, [cx, cy]); ell = { cx: c[0], cy: c[1], rx: rx * Math.abs(m[0]), ry: ry * Math.abs(m[3]) }; }
      else polys = [[Array.from({ length: 32 }, (_, i) => app(m, [cx + rx * Math.cos(i / 16 * Math.PI), cy + ry * Math.sin(i / 16 * Math.PI)])), true]];
    } else if (k.tag === 'line') polys = [[[[n(a.x1), n(a.y1)], [n(a.x2), n(a.y2)]].map(p => app(m, p)), false]];
    else if (k.tag === 'polyline' || k.tag === 'polygon') {
      const v = String(a.points ?? '').trim().split(/[\s,]+/).map(Number), pts = [];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push(app(m, [v[i], v[i + 1]]));
      polys = [[pts, k.tag === 'polygon']];
    } else if (k.tag === 'path') polys = flattenPath(a.d).map(([pts, closed]) => [pts.map(p => app(m, p)), closed || (fillC && s.fill !== 'none' && pts.length > 2 && !strokeC)]);
    else if (k.tag === 'text') {
      const txt = k.kids.map(c => c.tag === '#text' ? c.text : c.kids?.map(cc => cc.text ?? '').join('') ?? '').join('').trim();
      if (!txt) return;
      if (k.kids.some(c => c.tag === 'textPath')) { skipped.textPath = (skipped.textPath ?? 0) + 1; return; }
      const p = app(m, [n(a.x), n(a.y)]), ang = Math.atan2(m[1], m[0]), css = styleOf(a);
      emit(s.inNode, { text: txt, x: p[0], y: p[1], size: (s.size ?? 16) * Math.hypot(m[2], m[3]), color: fillC ?? '#FFFFFF', opacity: s.opacity * (s.fo ?? 1),
        bold: +(css['font-weight'] ?? s.weight ?? 400) >= 600, anchor: s.anchor ?? 'start', angle: -ang });
      return;
    } else if (k.tag === 'image') {
      const href = a.href ?? a['xlink:href'] ?? '';
      const mm = href.match(/^data:image\/png;base64,(.*)$/);
      if (!mm || Math.abs(m[1]) > 1e-9 || Math.abs(m[2]) > 1e-9) { skipped.image = (skipped.image ?? 0) + 1; return; }
      const p0 = app(m, [n(a.x), n(a.y)]), p1 = app(m, [n(a.x) + n(a.width), n(a.y) + n(a.height)]);
      emit(s.inNode, { image: typeof Buffer !== 'undefined' ? Buffer.from(mm[1], 'base64') : Uint8Array.from(atob(mm[1]), ch => ch.charCodeAt(0)), x: Math.min(p0[0], p1[0]), y: Math.min(p0[1], p1[1]), w: Math.abs(p1[0] - p0[0]), h: Math.abs(p1[1] - p0[1]) });
      return;
    } else { skipped[k.tag] = (skipped[k.tag] ?? 0) + 1; return; }
    if (ell) { if (2 * Math.max(ell.rx, ell.ry) >= minSize && (st.fill || st.line)) emit(s.inNode, { ell, st }); return; }
    for (const [pts, closed] of polys) {
      if (pts.length < 2) continue;
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < minSize) continue;
      if (!closed && !st.line) continue;
      if (closed && !st.fill && !st.line) continue;
      emit(s.inNode, { pts, closed, st: closed ? st : { ...st, fill: null } });
    }
  }
  walk(svgEl, { m: [1, 0, 0, 1, 0, 0], opacity: 1, fill: undefined, stroke: undefined, sw: 1, inNode: false });
  if (cur) groups.push(cur);
  for (const [k, v] of Object.entries(skipped)) warn(`converted drawing: ${v} ${k === 'filter' ? 'blurred / filtered elements (glows, shadows, outlines)' : k === 'textPath' ? 'texts along a path' : `<${k}> elements`} left out`);
  return groups;
}

// groups: svgPrims(…) of the drawing; images: Map(raster item -> PNG bytes) for its rasters
function svgToSheets(page, groups0, { images } = {}) {
  const groups = groups0.map(g => ({ ...g, prims: g.prims.filter(p => !p.raster || images?.get(p.raster.item)) }));

  // primitives -> sheets; one Visio group per scene node with more than one part
  const bboxOf = p => p.pts ? [Math.min(...p.pts.map(q => q[0])), Math.min(...p.pts.map(q => q[1])), Math.max(...p.pts.map(q => q[0])), Math.max(...p.pts.map(q => q[1]))]
    : p.ell ? [p.ell.cx - p.ell.rx, p.ell.cy - p.ell.ry, p.ell.cx + p.ell.rx, p.ell.cy + p.ell.ry]
    : p.image || p.raster ? [p.x, p.y, p.x + p.w, p.y + p.h]
    : (() => { const w = textW(page, p.text, p.size) + 6, h = p.size * 1.5, x0 = p.anchor === 'start' ? p.x : p.anchor === 'end' ? p.x - w : p.x - w / 2; return [x0, p.y - h / 2, x0 + w, p.y + h / 2]; })();
  const sheetOf = (p, i, parent, base) => {
    if (p.text != null) return label(page, p.text, p.x, p.y, { size: p.size, color: p.color, bold: p.bold, anchor: p.anchor, opacity: p.opacity < 1 ? p.opacity : undefined, parent, angle: p.angle, name: `${base} text` });
    let sh;
    if (p.image || p.raster) {
      const png = p.image ?? images?.get(p.raster.item);
      if (!png) return null;
      sh = box(page, new Sheet(page, { name: `${base} image`, type: 'Foreign' }), p.x, p.y, p.w, p.h, parent);
      sh.foreign = page.image(png);
      sh.set('ImgOffsetX', 0, 'ImgWidth*0').set('ImgOffsetY', 0, 'ImgHeight*0').set('ImgWidth', sh.w, 'Width*1').set('ImgHeight', sh.h, 'Height*1');
      look(page, sh, {});
    } else if (p.ell) {
      sh = box(page, new Sheet(page, { name: `${base} ${i + 1}` }), p.ell.cx - p.ell.rx, p.ell.cy - p.ell.ry, 2 * p.ell.rx, 2 * p.ell.ry, parent);
      sh.sections.push(geoEllipse(sh.w, sh.h, { noFill: !p.st.fill }));
      look(page, sh, p.st);
    } else {
      sh = polySheet(page, p.pts, `${base} ${i + 1}`, { closed: p.closed, parent });
      look(page, sh, p.st);
    }
    return page.add(sh, parent);
  };
  let anon = 0;
  for (const g of groups) {
    const base = g.name ?? `Shape ${++anon}`;
    if (!g.prims.length) continue;
    if (g.prims.length === 1 || !g.key) { g.prims.forEach((p, i) => sheetOf(p, i, null, base)); continue; }
    const bb = g.prims.map(bboxOf).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const G = box(page, new Sheet(page, { name: base, type: 'Group' }), bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]);
    G.set('SelectMode', 1).set('DisplayMode', 2);
    if (g.key.split('|')[1]) G.data.push(['SceneId', g.key.split('|')[1]]);
    g.prims.forEach((p, i) => sheetOf(p, i, G, base));
    page.add(G);
  }
}

// ---------- images: drawn fronts as PNG (one browser run per page, cropped here) ----------
function pngDecode(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w, h, bd, ct, il;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || ![2, 6].includes(ct) || il) throw new Error(`PNG: only 8-bit RGB/RGBA, not interlaced (got depth ${bd}, type ${ct})`);
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[dst - stride + x] : 0, c = x >= bpp && y ? out[dst - stride + x - bpp] : 0, v = raw[src + x];
      let r;
      if (f === 0) r = v; else if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1);
      else { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[dst + x] = r & 255;
    }
  }
  return { w, h, bpp, data: out };
}
const pngChunk = (type, data) => {
  const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'latin1'), data]), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function pngCrop(img, x0, y0, w, h) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); w = Math.min(w, img.w - x0); h = Math.min(h, img.h - y0);
  if (w <= 0 || h <= 0) return null;
  const raw = Buffer.alloc(h * (w * img.bpp + 1));
  for (let y = 0; y < h; y++) img.data.copy(raw, y * (w * img.bpp + 1) + 1, ((y0 + y) * img.w + x0) * img.bpp, ((y0 + y) * img.w + x0 + w) * img.bpp);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = img.bpp === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}
// fronts: [{ item, svg, x, y, w, h }] in px of the diagram; one sheet with all fronts at their places, rendered once
export function frontSheet(svgFull, fronts) {
  const vb = svgFull.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number), defs = svgFull.match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? '';
  return { vb, sheet: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${vb[2]}" height="${vb[3]}"><defs>${defs}</defs>${fronts.map(f => f.svg).join('')}</svg>` };
}
// the crop box of each front on the sheet in px of the PNG (x0, y0, w, h)
export const frontBox = (vb, f, scale) => [Math.round((f.x - vb[0]) * scale), Math.round((f.y - vb[1]) * scale), Math.max(1, Math.round(f.w * scale)), Math.max(1, Math.round(f.h * scale))];
export function renderFronts(svgFull, fronts, { scale = 2 } = {}) {
  const { vb, sheet } = frontSheet(svgFull, fronts);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-diagrams-vsdx-'));
  try {
    const file = path.join(tmp, 'fronts.png');
    svgToPng(sheet, file, vb[2], vb[3], { scale, transparent: true });
    const img = pngDecode(fs.readFileSync(file)), out = new Map();
    for (const f of fronts) {
      const png = pngCrop(img, ...frontBox(vb, f, scale));
      if (png) out.set(f.item, png);
    }
    return out;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- package ----------
const xmlHead = '<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n';
function pageSheet(p, extra = '') {
  return `<PageSheet LineStyle="0" FillStyle="0" TextStyle="0"><Cell N="PageWidth" V="${num(p.W / PX)}"/><Cell N="PageHeight" V="${num(p.H / PX)}"/>` +
    `<Cell N="ShdwOffsetX" V="0.125"/><Cell N="ShdwOffsetY" V="-0.125"/><Cell N="PageScale" V="1" U="IN"/><Cell N="DrawingScale" V="1" U="IN"/>` +
    `<Cell N="DrawingSizeType" V="0"/><Cell N="DrawingScaleType" V="0"/><Cell N="InhibitSnap" V="0"/><Cell N="UIVisibility" V="0"/>` +
    `<Cell N="PageLockReplace" V="0"/><Cell N="PageLockDuplicate" V="0"/><Cell N="RouteStyle" V="1"/>${extra}</PageSheet>`;
}
// the page's layers (Layer section of its PageSheet): [{ name, nameU }]; a shape joins one with LayerMember = its index
const layerSection = p => (p.layers?.length ? '<Section N="Layer">' + p.layers.map((l, i) => `<Row IX="${i}"><Cell N="Name" V="${esc(l.name)}"/><Cell N="Color" V="255"/>` +
  `<Cell N="Status" V="0"/><Cell N="Visible" V="1"/><Cell N="Print" V="1"/><Cell N="Active" V="0"/><Cell N="Lock" V="0"/><Cell N="Snap" V="1"/><Cell N="Glue" V="1"/>` +
  `<Cell N="NameUniv" V="${esc(l.nameU)}"/><Cell N="ColorTrans" V="0"/></Row>`).join('') + '</Section>' : '');
function pageXml(p) {
  const shapes = p.shapes.map(s => s.xml()).join('');
  return xmlHead + `<PageContents xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">` + (shapes ? `<Shapes>${shapes}</Shapes>` : '') +
    (p.connects.length ? `<Connects>${p.connects.join('')}</Connects>` : '') + '</PageContents>';
}
const relsXml = rels => xmlHead + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  rels.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${esc(target)}"/>`).join('') + '</Relationships>';

function documentXml(fonts) {
  // style 0 = "No Style" (as in [MS-VSDX] 3.1.1); every shape carries its own formatting
  return xmlHead + `<VisioDocument xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">` +
    `<Colors><ColorEntry IX="0" RGB="#000000"/><ColorEntry IX="1" RGB="#FFFFFF"/></Colors>` +
    `<FaceNames>${fonts.map(f => `<FaceName NameU="${esc(f)}"/>`).join('')}</FaceNames>` +
    `<StyleSheets><StyleSheet ID="0" NameU="No Style" Name="No Style"><Cell N="EnableLineProps" V="1"/><Cell N="EnableFillProps" V="1"/><Cell N="EnableTextProps" V="1"/>` +
    `<Cell N="HideForApply" V="0"/><Cell N="LineWeight" V="0.01041666666666667"/><Cell N="LineColor" V="0"/><Cell N="LinePattern" V="1"/><Cell N="Rounding" V="0"/>` +
    `<Cell N="BeginArrow" V="0"/><Cell N="EndArrow" V="0"/><Cell N="LineCap" V="0"/><Cell N="BeginArrowSize" V="2"/><Cell N="EndArrowSize" V="2"/>` +
    `<Cell N="FillForegnd" V="1"/><Cell N="FillBkgnd" V="0"/><Cell N="FillPattern" V="1"/><Cell N="ShdwForegnd" V="0"/><Cell N="ShdwPattern" V="0"/>` +
    `<Cell N="LeftMargin" V="0.05555555555555555"/><Cell N="RightMargin" V="0.05555555555555555"/><Cell N="TopMargin" V="0.05555555555555555"/><Cell N="BottomMargin" V="0.05555555555555555"/>` +
    `<Cell N="VerticalAlign" V="1"/><Cell N="TextBkgnd" V="0"/>` +
    `<Section N="Character"><Row IX="0"><Cell N="Font" V="${esc(fonts[0])}"/><Cell N="Color" V="0"/><Cell N="Style" V="0"/><Cell N="Case" V="0"/><Cell N="Pos" V="0"/><Cell N="FontScale" V="1"/><Cell N="Size" V="0.1666666666666667"/></Row></Section>` +
    `<Section N="Paragraph"><Row IX="0"><Cell N="IndFirst" V="0"/><Cell N="IndLeft" V="0"/><Cell N="IndRight" V="0"/><Cell N="SpLine" V="-1.2"/><Cell N="SpBefore" V="0"/><Cell N="SpAfter" V="0"/>` +
    `<Cell N="HorzAlign" V="1"/><Cell N="Bullet" V="0"/><Cell N="BulletStr" V=""/><Cell N="BulletFont" V="0"/><Cell N="BulletFontSize" V="-1"/><Cell N="TextPosAfterBullet" V="0"/><Cell N="Flags" V="0"/></Row></Section>` +
    `<Section N="Tabs"><Row IX="0"/></Section></StyleSheet></StyleSheets>` +
    `<DocumentSheet NameU="TheDoc" Name="TheDoc" LineStyle="0" FillStyle="0" TextStyle="0"><Cell N="DocLangID" V="en-US"/></DocumentSheet>` +
    '</VisioDocument>';
}

export function packageEntries(pages, { title = 'infra-diagrams export' } = {}) {
  const files = [], over = [['/visio/document.xml', CT.main], ['/visio/pages/pages.xml', CT.pages], ['/visio/windows.xml', CT.windows], ['/docProps/core.xml', CT.core], ['/docProps/app.xml', CT.app]];
  const pageEntries = [], pageRels = [];
  let n = 0, img = 0, pid = 0;
  const fonts = [...new Set(pages.map(p => p.font))];
  for (const p of pages) {
    const fg = ++n, fgId = pid++;
    const rels = p.images.map((png, i) => { const name = `image${++img}.png`; files.push([`visio/media/${name}`, png]); return [`rId${i + 1}`, REL.image, `../media/${name}`]; });
    files.push([`visio/pages/page${fg}.xml`, pageXml(p)]);
    if (rels.length) files.push([`visio/pages/_rels/page${fg}.xml.rels`, relsXml(rels)]);
    over.push([`/visio/pages/page${fg}.xml`, CT.page]);
    pageRels.push([`rId${fg}`, REL.page, `page${fg}.xml`]);
    pageEntries.push(`<Page ID="${fgId}" NameU="${esc(p.name)}" Name="${esc(p.name)}" ViewScale="-1" ViewCenterX="${num(p.W / PX / 2)}" ViewCenterY="${num(p.H / PX / 2)}">` +
      `${pageSheet(p, layerSection(p))}<Rel r:id="rId${fg}"/></Page>`);
  }
  const pagesXml = xmlHead + `<Pages xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">${pageEntries.join('')}</Pages>`;
  const core = xmlHead + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(title)}</dc:title><dc:creator>infra-diagrams</dc:creator><cp:lastModifiedBy>infra-diagrams</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${FIXED_TIME}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${FIXED_TIME}</dcterms:modified></cp:coreProperties>`;
  const appXml = xmlHead + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
    `<Application>infra-diagrams</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><Company></Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc>` +
    `<HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0000</AppVersion></Properties>`;
  const ctXml = xmlHead + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    `<Default Extension="rels" ContentType="${CT.rels}"/><Default Extension="xml" ContentType="${CT.xml}"/>` + (img ? `<Default Extension="png" ContentType="${CT.png}"/>` : '') +
    over.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('') + '</Types>';
  const entries = [
    ['[Content_Types].xml', ctXml],
    ['_rels/.rels', relsXml([['rId1', REL.document, 'visio/document.xml'], ['rId2', REL.core, 'docProps/core.xml'], ['rId3', REL.app, 'docProps/app.xml']])],
    ['docProps/app.xml', appXml], ['docProps/core.xml', core],
    ['visio/document.xml', documentXml(fonts)],
    ['visio/_rels/document.xml.rels', relsXml([['rId1', REL.pages, 'pages/pages.xml'], ['rId2', REL.windows, 'windows.xml']])],
    // Visio refuses a file without its windows part ("parts are missing or invalid"), although the schema does not ask
    // for it; an empty one is enough (tested in Visio)
    ['visio/windows.xml', xmlHead + `<Windows ClientWidth="0" ClientHeight="0" xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve"/>`],
    ['visio/pages/pages.xml', pagesXml], ['visio/pages/_rels/pages.xml.rels', relsXml(pageRels)],
    ...files.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  ];
  return entries.map(([name, data]) => ({ name, data }));
}
const packagePages = (pages, meta, zip) => writeZip(packageEntries(pages, meta), zip);

// ---------- API ----------
const fontOf = (tokens, override) => {
  if (override) return override;
  const f = String(tokens?.family ?? 'Segoe UI').split(',')[0].replace(/['"]/g, '').trim();
  return /bahnschrift/i.test(f) && /^(75|62\.5|50)%$/.test(String(tokens?.stretch ?? '')) ? 'Bahnschrift Condensed' : f;
};

// the legend rows of a rack scene (annotations: "legend": { items }), placed where engine/rack.mjs draws them (under the
// racks, left), in the colours of the scene's design
export function rackLegend(scene, geo) {
  const items = scene.legend?.items ?? [];
  if (!items.length) return null;
  const th = theme(scene), st = { ...styleParams('legend', th), font: 13, ...scene.legend }, col = c => (typeof c === 'string' && c.startsWith('$') ? th.tokens.color[c.slice(1)] ?? c : c);
  const racks = geo.items.filter(i => i.kind === 'rack'), U = racks[0]?.U ?? 26, floor = Math.max(...racks.map(r => r.y + r.h));
  const H = Math.max(floor, ...geo.items.filter(i => i.kind === 'totals' && i.below).map(t => t.y + t.h - 0.8 * U));   // (a row of boxes below the racks)
  return { kind: 'legend', at: [0, H + (geo.items.some(i => i.kind === 'key') ? 2.8 : 1.6) * U], position: 'top-left', margin: 0, font: st.font, title: st.title ?? 'LEGEND', panel: st.panel ?? true,
    fill: col(st.fill ?? '$surfaceAlt'), fillOpacity: st.fillOpacity ?? 0.85, stroke: col(st.stroke ?? '$accent'), strokeOpacity: st.strokeOpacity ?? 0.45, text: col(st.text ?? '$textSoft'),
    titleColor: col(st.titleColor ?? st.stroke ?? '$accent'), entries: items.map(e => ({ ...e, color: e.color != null ? col(e.color) : undefined, colors: e.colors?.map(col) })) };
}

// one page of a scene: { page, stats }
// the drawing of a scene as a page uses it: 2D and flat racks with geometry (native shapes), iso and iso racks drawn
export function pageBuild(scene, audience) {
  const view = scene.view === '2d' ? '2d' : scene.view === 'rack' ? 'rack' : 'iso';
  let out = build(scene, view === 'iso' ? { audience, ids: true } : { audience, geometry: true });
  // racks in the iso style: no native geometry, converted from the drawing like the iso view
  if (view === 'rack' && out.geometry?.style === 'iso') out = build(scene, { audience, ids: true });
  return { view, out };
}
// the device fronts of a native page that become pictures: [{ item, svg, x, y, w, h }] in px of the drawing
export const pageFronts = geo => geo.items.filter(i => (i.kind === 'device' || i.kind === 'pdu' || (i.kind === 'item' && !i.blank)) && i.front).map(i => ({ item: i, svg: i.front, x: i.x, y: i.y, w: i.w, h: i.hpx ?? i.h }));
// what of a page's drawing becomes pictures, in the same form: native pages their device fronts, drawn pages (iso, iso
// racks) the pictures on the box faces (brand fronts, logos, own images: skewed, so no plain Visio picture; svgPrims)
export const pageRasters = out => {
  if (out.geometry) return pageFronts(out.geometry);
  const rasters = [];
  svgPrims(out.svg, { rasters });
  return rasters;
};
// the background of a page: an ordinary rectangle at the very bottom of the page, on its own layer "Background"
// ("Hintergrund"), so it can be selected and deleted or recoloured (or hidden / locked in the layer dialog); only its
// position and size are locked, so it does not shift by accident
function backgroundSheet(page, colour) {
  const name = page.lang === 'de' ? 'Hintergrund' : 'Background';
  page.layers = [{ name, nameU: 'Background' }];
  const r = box(page, new Sheet(page, { name }), page.X0, page.Y0, page.W, page.H);
  r.sections.push(geoRect()); look(page, r, { fill: colour });
  r.set('LockMoveX', 1).set('LockMoveY', 1).set('LockWidth', 1).set('LockHeight', 1).set('LockRotate', 1).set('LayerMember', '0');
  return page.add(r);
}
// frontImages (the browser): (page name, fronts) -> Map(item -> PNG bytes), instead of the local PNG renderer
// background false: a white page (no background shape), except where the design draws light text on a dark page
export function scenePage(name, scene, { audience = 'extern', images = 'auto', background = true, font, warn = () => {}, frontImages } = {}) {
  const { view, out } = pageBuild(scene, audience);
  const vb = out.svg.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number);
  const geo = out.geometry, native2 = !!geo;
  const bgCol = out.svg.match(/^<svg[^>]*><rect x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*" fill="([^"]+)"/)?.[1];
  // the language of the scene: page name of a view, labels of the shape data (their row names stay), background shape
  const lang = languageOf(scene.language) ?? 'en', pageName = lang === 'en' ? name : { '2d': '2D', iso: '3D', racks: 'Racks' }[name] ?? name;
  const page = new Page(pageName, view, { X0: vb[0], Y0: vb[1], W: vb[2], H: vb[3], fw: geo?.fw ?? 1, font: fontOf(geo?.font ?? { family: 'Bahnschrift', stretch: '75%' }, font), warn });
  page.lang = lang;
  const bg = hex(geo?.background ?? bgCol ?? null);
  // (light text on a white page cannot be read: the dark background stays; it can still be deleted in Visio)
  if (bg && !background && lumaOf(bg) <= 0.6) warn('background kept: this design draws light text on a dark page (a white page needs a light design, e.g. classic)');
  page.background = bg && (background || lumaOf(bg) <= 0.6) ? bg : null;
  if (page.background) backgroundSheet(page, page.background);
  const stats = { view, mode: native2 ? 'native' : 'svg', images: 0 };
  // pictures: the device fronts (native pages) or the pictures on the faces (drawn pages), rendered to PNG
  const rasters = native2 ? pageFronts(geo) : [];
  const groups = native2 ? null : svgPrims(out.svg, { minSize: 1.2, warn, rasters });
  let imgs = null;
  if (rasters.length && images === 'off') { if (!native2) warn(`${rasters.length} pictures on the faces left out (--images off)`); }
  else if (rasters.length && frontImages) { imgs = frontImages(name, rasters); stats.images = imgs.size; }
  else if (rasters.length) {
    const b = pngBackend();
    if (b.name) {
      try { imgs = renderFronts(out.svg, rasters); stats.images = imgs.size; }
      catch (e) { if (images === 'on') throw e; warn(`images left out: ${e.message.split('\n')[0]}`); }
    } else if (images === 'on') throw new Error(`--images on: ${b.reason}`);
    else warn(`images left out (no PNG renderer: ${b.reason.split(';')[0]}); ${native2 ? 'devices are plain rectangles' : 'the faces show no pictures'}`);
  }
  if (native2 && view === '2d') export2d(page, geo, { images: imgs });
  else if (native2) exportRack(page, geo, { images: imgs, legend: rackLegend(scene, geo) });
  else svgToSheets(page, groups, { images: imgs });
  for (const w of out.warnings ?? []) warn(w);
  const count = list => list.reduce((a, s) => a + 1 + (s.children ? count(s.children) : 0), 0);
  stats.shapes = count(page.shapes); stats.connectors = page.connects.length;
  return { page, stats };
}

// scenes: [{ name, scene }] -> { buffer, pages: [stats], warnings }; opts: audience, images, background, font,
// frontImages (see scenePage), deflate (see writeZip), title
export function toVsdx(scenes, opts = {}) {
  const warnings = [], pages = [];
  const list = scenes.map(({ name, scene }, i) => {
    const warn = m => warnings.push(`${name}: ${m}`);
    const r = scenePage(name ?? `Page-${i + 1}`, scene, { ...opts, warn });
    pages.push({ name, ...r.stats });
    return r.page;
  });
  return { buffer: packagePages(list, { title: opts.title ?? scenes.map(s => s.name).join(', ') }, opts.deflate ? { deflate: opts.deflate } : {}), pages, warnings };
}

// ---------- browser ----------
// the whole document built in the page (whiteboard Export › Visio): fronts rasterised by the browser (one canvas per
// page, cropped like renderFronts), parts deflated with CompressionStream('deflate-raw'). Async; returns the bytes.
//   scenes: [{ name, scene }], opts: { audience, images: 'auto' | 'off', background (default true), title }
export async function vsdxInBrowser(scenes, opts = {}) {
  const scale = 2, pre = new Map(), warnings = [];
  if (opts.images !== 'off') for (const { name, scene } of scenes) {
    const { out } = pageBuild(scene, opts.audience ?? 'extern'), fronts = pageRasters(out);
    if (!fronts.length) continue;
    try {
      const { vb, sheet } = frontSheet(out.svg, fronts), url = URL.createObjectURL(new Blob([sheet], { type: 'image/svg+xml' }));
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('the fronts could not be drawn')); im.src = url; });
      const W = Math.round(vb[2] * scale), H = Math.round(vb[3] * scale), cv = document.createElement('canvas');
      cv.width = W; cv.height = H; cv.getContext('2d').drawImage(img, 0, 0, W, H); URL.revokeObjectURL(url);
      const list = [];
      for (const f of fronts) {
        let [x0, y0, w, h] = frontBox(vb, f, scale);
        x0 = Math.max(0, x0); y0 = Math.max(0, y0); w = Math.min(w, W - x0); h = Math.min(h, H - y0);
        if (w <= 0 || h <= 0) { list.push(null); continue; }
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, x0, y0, w, h, 0, 0, w, h);
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        list.push(blob ? new Uint8Array(await blob.arrayBuffer()) : null);
      }
      pre.set(name, list);
    } catch (e) { warnings.push(`${name}: images left out: ${e.message}`); }
  }
  const frontImages = (name, fronts) => new Map(fronts.map((f, i) => [f.item, (pre.get(name) ?? [])[i]]).filter(([, p]) => p));
  const pages = [], list = scenes.map(({ name, scene }, i) => {
    const r = scenePage(name ?? `Page-${i + 1}`, scene, { audience: opts.audience ?? 'extern', images: opts.images ?? 'auto', background: opts.background ?? true, frontImages, warn: m => warnings.push(`${name}: ${m}`) });
    pages.push({ name, ...r.stats });
    return r.page;
  });
  const entries = packageEntries(list, { title: opts.title ?? scenes.map(s => s.name).join(', ') }), packed = new Map();
  for (const e of entries) {
    const data = bytesOf(e.data), cs = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    packed.set(e.name, new Uint8Array(await new Response(cs).arrayBuffer()));
  }
  return { buffer: writeZip(entries, { deflate: (d, name) => packed.get(name) }), pages, warnings };
}

// ---------- CLI ----------
// vsdxCli(args) -> exit code; also the "vsdx" command of the skill bundle (tools/vsdx-cmd.mjs, tools/build-skill.mjs)
export async function vsdxCli(args) {
  const opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
  const VALUED = ['--out', '--audience', '--images', '--background', '--font'];
  const pos = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
  const USAGE = 'usage: node tools/vsdx.mjs export <scene.json> [<scene2.json> ...] [--out file.vsdx] [--audience intern|extern] [--images auto|on|off] [--background on|off] [--font "<face>"] [--json]\n' +
    '       node tools/vsdx.mjs check <file.vsdx> [--json]';
  const [cmd, ...files] = pos;
  if (cmd === 'check') {
    const { checkVsdx } = await import('./vsdx-check.mjs');
    if (!files.length) { console.error(USAGE); return 1; }
    let bad = 0;
    for (const f of files) {
      const r = checkVsdx(fs.readFileSync(f));
      if (args.includes('--json')) console.log(JSON.stringify({ file: f, ...r }));
      else {
        console.log(`${f}: ${r.errors.length ? 'ERRORS' : 'ok'}  (${r.summary})`);
        for (const e of r.errors) console.log(`  error: ${e}`);
        for (const w of r.notes) console.log(`  note:  ${w}`);
      }
      bad += r.errors.length;
    }
    return bad ? 1 : 0;
  }
  if (cmd !== 'export' || !files.length) { console.error(USAGE); return 1; }
  const audience = opt('--audience') ?? 'extern';
  if (!['intern', 'extern'].includes(audience)) { console.error('--audience intern|extern'); return 1; }
  const images = opt('--images') ?? 'auto';
  if (!['auto', 'on', 'off'].includes(images)) { console.error('--images auto|on|off'); return 1; }
  try {
    const scenes = files.map(f => ({ name: path.basename(f).replace(/\.json$/i, ''), scene: readJSON(path.resolve(f)) }));
    // page names from scenes with the same file name (e.g. examples/x/scene.json): add the folder
    if (new Set(scenes.map(s => s.name)).size < scenes.length || scenes.length === 1 && scenes[0].name === 'scene') scenes.forEach((s, i) => { s.name = `${path.basename(path.dirname(path.resolve(files[i])))}-${s.name}`; });
    const out = path.resolve(opt('--out') ?? files[0].replace(/\.json$/i, '') + '.vsdx');
    const r = toVsdx(scenes, { audience, images, background: (opt('--background') ?? 'on') !== 'off', font: opt('--font') });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, r.buffer);
    if (args.includes('--json')) console.log(JSON.stringify({ file: out, bytes: r.buffer.length, pages: r.pages, warnings: r.warnings }));
    else {
      console.log(`${out}  ${(r.buffer.length / 1024).toFixed(1)} KB`);
      for (const p of r.pages) console.log(`  page "${p.name}": ${p.view}, ${p.mode === 'native' ? 'native shapes' : 'converted SVG'}, ${p.shapes} shapes, ${p.connectors} glued ends, ${p.images} images`);
      for (const w of r.warnings) console.log(`  note: ${w}`);
    }
    return 0;
  } catch (e) { console.error(`vsdx: ${e.message}`); return 1; }
}

// compared with ROOT, not the module URL, so the module also goes into the skill bundle (tools/bundler.mjs), where
// this never runs
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv?.[1] && path.resolve(process.argv[1]).toLowerCase() === path.join(ROOT, 'tools', 'vsdx.mjs').toLowerCase()) vsdxCli(process.argv.slice(2)).then(code => { process.exitCode = code; });   // no top-level await: the module also runs in the browser bundle
