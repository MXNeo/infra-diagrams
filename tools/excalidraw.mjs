// PROTOTYPE (branch proto/excalidraw): Excalidraw export (.excalidraw) of a scene, without dependencies.
//   node tools/excalidraw.mjs export <scene.json> [--out f.excalidraw] [--audience intern|extern] [--images auto|on|off]
//        [--devices image|vector|box] [--groups frame|group|none] [--arrows elbow|sharp|round] [--font helvetica|hand|nunito] [--json]
//   node tools/excalidraw.mjs library [--out f.excalidrawlib]     device fronts (neutral, vector) as an Excalidraw library
//   node tools/excalidraw.mjs check <file.excalidraw|.excalidrawlib> ...   structural check against the documented format
//   node tools/excalidraw.mjs read <file.excalidraw> [--scene scene.json] [--json]     round-trip probe: what was moved, re-grouped, re-linked, edited
// The agent only writes the scene (or the model); this file is a translation layer like tools/vsdx.mjs: the engine's
// geometry (build(scene, { geometry: true }), 2d and rack) becomes native Excalidraw elements, the iso view is converted
// from the drawn SVG (tools/vsdx.mjs svgPrims). Default audience: extern (no internal brand images).
//
// What becomes what (2d):
//   group  -> a frame (the cluster: moves its members along, a member dragged out of it leaves it) holding the card
//             (rectangle, head band, colour strip, title and sub texts) and its devices; --groups group: nested groupIds
//             instead (click selects the cluster, double click one device), --groups none: loose elements
//   device -> image (the drawn front as PNG, rendered once per scene by the engine's PNG path, embedded in "files")
//             or, without a browser / --devices box, a rectangle; --devices vector: the front as line/rectangle
//             elements. The caption (label, sub) is grouped with the device, so it moves along.
//   zone   -> dashed rounded rectangle with its label (grouped); hub -> ellipse / rectangle with bound text;
//   cloud  -> cloud outline (closed line) grouped with a transparent ellipse that carries the label and the bindings
//   link   -> arrow BOUND at both ends (startBinding / endBinding + boundElements on both shapes), elbow arrow by default,
//             colour / dash / width / heads from the link type, label as bound text, bonds as wider stroke + "n x"
//   arc    -> curved arrow (3 points, roundness) bound at both ends, label as bound text
//   legend -> one group (panel, title, swatches, texts), moves freely; text -> text
//   generic device (look "generic") -> its shape as a rectangle / pill / narrow tower / drum in a tint of its colour
//   mark   -> one group: leader line, numbered circle (bound number), icon circle, chip / plate / callout box (bound text)
// Rack: one frame per cabinet (frame, interior, unit numbers as one locked text per strip, title) with the items as
// images / rectangles, each grouped with its label. Iso: one group per scene node of polygons (closed lines), ellipses,
// texts and images.
// Every element carries customData.infra = { id, kind, part, x, y, w, h } (the engine's ids and the exported box), which
// Excalidraw keeps through edit and save: "read" compares an edited file with it (the basis of a later round trip).
// Bindings are written in the legacy form { elementId, focus, gap } that @excalidraw/excalidraw 0.18 reads, plus
// { fixedPoint, mode } of the newer schema that excalidraw.com uses (its restore also migrates the legacy form).
// Deterministic: ids from the scene ids, seed / versionNonce from a hash of the id, fixed timestamps; with images the
// PNG bytes depend on the local browser's rasteriser (as in tools/vsdx.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, readJSON } from '../engine/scene.mjs';
import { pngBackend } from '../engine/shot.mjs';
import { DEVICES } from '../engine/fronts.mjs';
import { hex, svgPrims, renderFronts, cloudOutline, rackLegend } from './vsdx.mjs';

const FIXED = 946684800000;   // 2000-01-01T00:00:00Z, "updated" / "created" of every element and file
export const FONTS = { helvetica: 2, hand: 5, nunito: 6, code: 3 };
const CHAR = { 2: 0.55, 5: 0.58, 6: 0.57, 3: 0.6 };      // mean glyph width / font size (estimate, Excalidraw re-measures on edit)
const LINE = { 2: 1.15, 5: 1.25, 6: 1.35, 3: 1.2 };      // Excalidraw's default line heights per family
const r2 = v => Math.round(v * 100) / 100;
// one element / library item / file per line: small, still diff-able
const NL = String.fromCharCode(10);
export const serialise = x => `{${NL}` + Object.entries(x).map(([k, v]) => `"${k}": ` + (Array.isArray(v) && v.length ? `[${NL}${v.map(e => JSON.stringify(e)).join(`,${NL}`)}${NL}]`
  : v && typeof v === 'object' && k === 'files' ? `{${Object.entries(v).map(([i, f]) => `${NL}${JSON.stringify(i)}: ${JSON.stringify(f)}`).join(',')}${NL}}` : JSON.stringify(v))).join(`,${NL}`) + `${NL}}${NL}`;

// ---------- small helpers ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const hash31 = s => { let c = 0xffffffff; for (const b of Buffer.from(String(s), 'utf8')) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (((c ^ 0xffffffff) >>> 0) % 2147483646) + 1; };
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + rgbOf(a).map((v, i) => Math.round(v + (rgbOf(b)[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
const colour = (c, fb = 'transparent') => hex(c) ?? fb;
// a colour seen at an opacity over a background, as an opaque colour (Excalidraw has one opacity per element)
const over = (c, a, bg) => (c == null ? 'transparent' : a >= 0.999 ? colour(c) : mix(colour(bg, '#000000'), colour(c), Math.max(0, Math.min(1, a))));
const strokeStyle = dash => (!dash || !dash.length ? 'solid' : dash[0] <= 3 ? 'dotted' : 'dashed');

class Doc {
  constructor({ font = FONTS.helvetica, bg = '#FFFFFF', warn = () => {} } = {}) {
    Object.assign(this, { font, bg, warn });
    this.els = []; this.files = {}; this.used = new Set(); this.byKey = new Map();
  }
  id(key) {
    let base = String(key).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'el', id = base, k = 1;
    while (this.used.has(id)) id = `${base}_${++k}`;
    this.used.add(id);
    return id;
  }
  add(e) { this.els.push(e); return e; }
  file(png) {
    const id = crypto.createHash('sha1').update(png).digest('hex');
    this.files[id] ??= { mimeType: 'image/png', id, dataURL: `data:image/png;base64,${png.toString('base64')}`, created: FIXED, lastRetrieved: FIXED };
    return id;
  }
  textW(s, size) { return Math.max(...String(s).split('\n').map(l => l.length)) * size * CHAR[this.font] + 2; }
  textH(s, size, lh = LINE[this.font]) { return String(s).split('\n').length * size * lh; }
}

// element with all fields of the format (packages/element/src/types.ts); o: overrides
function el(doc, type, key, x, y, w, h, o = {}) {
  const id = doc.id(key);
  const e = {
    id, type, x: r2(x), y: r2(y), width: r2(Math.max(w, 0)), height: r2(Math.max(h, 0)), angle: o.angle ?? 0,
    strokeColor: o.stroke ?? 'transparent', backgroundColor: o.fill ?? 'transparent', fillStyle: 'solid',
    strokeWidth: o.sw ?? 1, strokeStyle: o.dash ?? 'solid', roughness: o.roughness ?? 0, opacity: Math.round((o.opacity ?? 1) * 100),
    groupIds: o.groups ?? [], frameId: o.frame ?? null, index: null, roundness: o.round ?? null,
    seed: hash31(id), version: 1, versionNonce: hash31(`${id}#nonce`), isDeleted: false, boundElements: null,
    updated: FIXED, link: null, locked: !!o.locked,
  };
  if (o.data) e.customData = { infra: { ...o.data, x: r2(x), y: r2(y), w: r2(w), h: r2(h) } };
  return e;
}
const rect = (doc, key, x, y, w, h, o = {}) => el(doc, 'rectangle', key, x, y, w, h, { ...o, round: o.radius > 0 ? { type: 3 } : null });
const ellipse = (doc, key, x, y, w, h, o = {}) => el(doc, 'ellipse', key, x, y, w, h, o);
// text: (x, y) is the anchor point on the baseline ("start" | "middle" | "end"), as in the engine's SVG
function text(doc, key, s, x, y, { size = 14, color = '#FFFFFF', anchor = 'start', angle = 0, lh, ...o } = {}) {
  s = String(s ?? '');
  const L = lh ?? LINE[doc.font], w = doc.textW(s, size), h = doc.textH(s, size, L);
  const d = [Math.cos(angle), Math.sin(angle)], n = [-Math.sin(angle), Math.cos(angle)];
  const along = anchor === 'middle' ? 0 : anchor === 'end' ? -w / 2 : w / 2, up = 0.35 * size;
  const cx = x + d[0] * along - n[0] * up, cy = y + d[1] * along - n[1] * up;
  const e = el(doc, 'text', key, cx - w / 2, cy - h / 2, w, h, { ...o, stroke: color, angle });
  if (e.customData) e.customData.infra.text = s;
  return Object.assign(e, { text: s, fontSize: r2(size), fontFamily: doc.font, textAlign: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left',
    verticalAlign: 'top', containerId: null, originalText: s, autoResize: true, lineHeight: L });
}
// text inside a container (rectangle, ellipse, arrow): centred by Excalidraw, moves and resizes with it
function boundText(doc, container, s, { size = 14, color = '#FFFFFF', groups, frame, data } = {}) {
  s = String(s ?? '');
  const w = doc.textW(s, size), h = doc.textH(s, size);
  let cx = container.x + container.width / 2, cy = container.y + container.height / 2;
  if (container.type === 'arrow') { const p = container.points[Math.floor((container.points.length - 1) / 2)], q = container.points[Math.ceil((container.points.length - 1) / 2)]; cx = container.x + (p[0] + q[0]) / 2; cy = container.y + (p[1] + q[1]) / 2; }
  const ci = container.customData?.infra, d = data ?? (ci ? { id: ci.id, kind: ci.kind, part: 'label' } : undefined);
  const t = el(doc, 'text', `${container.id}_label`, cx - w / 2, cy - h / 2, w, h, { stroke: color, groups: groups ?? container.groupIds, frame: frame ?? container.frameId, data: d });
  if (t.customData) t.customData.infra.text = s;
  Object.assign(t, { text: s, fontSize: r2(size), fontFamily: doc.font, textAlign: 'center', verticalAlign: 'middle', containerId: container.id, originalText: s, autoResize: true, lineHeight: LINE[doc.font] });
  (container.boundElements ??= []).push({ id: t.id, type: 'text' });
  return t;
}
function image(doc, key, png, x, y, w, h, o = {}) {
  const e = el(doc, 'image', key, x, y, w, h, { stroke: 'transparent', ...o });
  return Object.assign(e, { fileId: doc.file(png), status: 'saved', scale: [1, 1], crop: null });
}
// open or closed polyline in absolute px; closed: last point = first point, "polygon": true (filled like a shape)
function poly(doc, key, pts, { closed = false, type = 'line', ...o } = {}) {
  const p = closed ? [...pts, pts[0]] : pts, x0 = p[0][0], y0 = p[0][1];
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  const e = el(doc, type, key, x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), o);
  e.points = p.map(([x, y]) => [r2(x - x0), r2(y - y0)]);
  Object.assign(e, { lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null });
  if (type === 'line') e.polygon = closed;
  return e;
}

// ---------- generic components and annotations (engine/generic.mjs, engine/marks.mjs) ----------
const lumaOf = c => { const h = hex(c); if (!h) return 0; const [r, g, b] = rgbOf(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
// a generic component's body: its shape in a tint of its colour (dark pages: dark tint, light pages: light tint), the
// colour on the rim; returns the element that carries the bindings (plus the drum top of a cylinder in extra)
function genericBody(doc, key, it, o, light) {
  const G = it.generic, c = colour(G.color, '#8A94A3'), fill = mix(c, light ? '#EEF1F5' : '#1E252D', light ? 0.8 : 0.74), st = { ...o, fill, stroke: c, sw: 1.4 };
  if (G.shape === 'cylinder') {
    const bw = Math.min(it.w, it.h * 1.5), x0 = it.x + (it.w - bw) / 2, ry = it.h * 0.13;
    const body = rect(doc, key, x0, it.y + ry, bw, it.h - ry * 1.5, { ...st, radius: 1 });
    const top = ellipse(doc, `${key}_top`, x0, it.y, bw, ry * 2, { ...o, fill: mix(c, light ? '#FFFFFF' : '#2E3742', light ? 0.72 : 0.62), stroke: c, sw: 1.4 });
    return { body, extra: [top] };
  }
  if (G.shape === 'tower') { const tw = Math.min(it.w, it.h * 0.78); return { body: rect(doc, key, it.x + (it.w - tw) / 2, it.y, tw, it.h, { ...st, radius: 1 }), extra: [] }; }
  return { body: rect(doc, key, it.x, it.y, it.w, it.h, { ...st, radius: 1 }), extra: [] };
}
// an annotation (2D / rack geometry record "mark"): leader, label and text as one group
function markElements(doc, it, light) {
  const b = it.box, c = colour(it.color, '#49C3F0'), key = `mark_${String(it.id ?? it.style).replace(/^note:/, '')}`, g = [doc.id(`${key}_grp`)];
  const o = part => ({ groups: g, data: { id: it.id ?? null, kind: 'mark', part, style: it.style } }), F = it.font, out = [];
  const dark = light ? '#FFFFFF' : '#11161C', ink = light ? '#1B2430' : '#FFFFFF';
  if (it.lead) {
    out.push(poly(doc, `${key}_leader`, [it.lead.from, it.lead.to], { stroke: c, sw: 1.4, ...o('leader') }));
    const r = Math.max(2.5, F * 0.2);
    out.push(ellipse(doc, `${key}_anchor`, it.lead.from[0] - r, it.lead.from[1] - r, 2 * r, 2 * r, { fill: c, ...o('anchor') }));
  }
  if (it.style === 'marker' || it.style === 'icon') {
    const r = b.h / 2, e = ellipse(doc, key, b.x, b.y, 2 * r, 2 * r, it.style === 'marker' ? { fill: c, stroke: '#FFFFFF', sw: 1.6, ...o('body') } : { fill: dark, stroke: c, sw: 1.4, ...o('body') });
    out.push(e);
    if (it.style === 'marker') out.push(boundText(doc, e, String(it.n ?? '?'), { size: r * 1.1, color: '#FFFFFF' }));
    else {
      if (e.customData) e.customData.infra.icon = it.icon ?? null;   // the line icon itself has no Excalidraw counterpart
      if (it.text) out.push(text(doc, `${key}_text`, it.text, b.x + 2 * r + F * 0.4, b.y + r + F * 0.9 * 0.35, { size: F * 0.9, color: ink, ...o('text') }));
    }
  } else {
    const chip = it.style === 'chip', big = it.style === 'plate', px = (big ? 1.45 : 1) * F;
    const r0 = rect(doc, key, b.x, b.y, b.w, b.h, chip ? { fill: c, radius: 1, ...o('body') } : { fill: dark, stroke: c, sw: big ? 1.8 : 1.4, radius: 1, ...o('body') });
    out.push(r0, boundText(doc, r0, [it.text ?? '', it.sub].filter(v => v != null && v !== '').join('\n'), { size: px * (it.sub ? 0.8 : 1), color: chip ? (lumaOf(c) > 0.55 ? '#0B1016' : '#FFFFFF') : ink }));
  }
  return out;
}

// ---------- bindings ----------
// where on the shape an end sits: fixedPoint = position in the shape's box (0..1), gap = distance to its outline
function binding(target, [px, py], { gap = 0 } = {}) {
  const fx = target.width > 0 ? (px - target.x) / target.width : 0.5, fy = target.height > 0 ? (py - target.y) / target.height : 0.5;
  const c = v => r2(Math.max(-0.1, Math.min(1.1, v)));
  return { elementId: target.id, focus: 0, gap: r2(Math.max(gap, 0)), fixedPoint: [c(fx), c(fy)], mode: 'orbit' };
}
function bind(arrow, which, target, pt, opts) {
  if (!target) return;
  arrow[which === 'start' ? 'startBinding' : 'endBinding'] = binding(target, pt, opts);
  (target.boundElements ??= []).push({ id: arrow.id, type: 'arrow' });
}
const ARROWS = { end: [null, 'arrow'], start: ['arrow', null], both: ['arrow', 'arrow'], none: [null, null] };

// ---------- primitives (tools/vsdx.mjs svgPrims) -> elements ----------
function primsToElements(doc, groups, { keyBase = 'p', frame = null, outer = [], dataOf = () => null } = {}) {
  const out = [];
  let anon = 0;
  for (const g of groups) {
    if (!g.prims.length) continue;
    const name = g.name ?? `shape${++anon}`, id = g.key ? g.key.split('|')[1] || null : null;
    const gid = g.prims.length > 1 ? [doc.id(`${keyBase}_${name}_grp`)] : [];
    const groupsOf = [...gid, ...outer], data = dataOf(g, id);
    g.prims.forEach((p, i) => {
      const key = `${keyBase}_${name}_${i + 1}`, base = { groups: groupsOf, frame, data };
      if (p.text != null) { out.push(text(doc, key, p.text, p.x, p.y, { size: p.size, color: colour(p.color, '#FFFFFF'), anchor: p.anchor, angle: p.angle ?? 0, opacity: p.opacity, ...base })); return; }
      if (p.image) { out.push(image(doc, key, p.image, p.x, p.y, p.w, p.h, base)); return; }
      const st = p.st, sw = Math.max(0.5, r2(st.lineWidth ?? 1));
      const look = { ...base, stroke: st.line ? colour(st.line) : 'transparent', fill: st.fill ? colour(st.fill) : 'transparent', sw, dash: strokeStyle(st.dash),
        opacity: Math.min(1, Math.max(st.fill ? st.fillOpacity ?? 1 : 0, st.line ? st.strokeOpacity ?? 1 : 0)) };
      if (p.ell) { out.push(ellipse(doc, key, p.ell.cx - p.ell.rx, p.ell.cy - p.ell.ry, 2 * p.ell.rx, 2 * p.ell.ry, look)); return; }
      // axis-aligned rectangles stay rectangles (easier to edit), everything else a closed / open line
      const q = p.pts, axis = p.closed && q.length === 4 && [0, 1, 2, 3].every(k => { const a = q[k], b = q[(k + 1) % 4]; return Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6; });
      if (axis) {
        const xs = q.map(v => v[0]), ys = q.map(v => v[1]);
        out.push(rect(doc, key, Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), { ...look, radius: (st.rounding ?? 0) > 6 ? st.rounding : 0 }));
      } else out.push(poly(doc, key, q, { closed: p.closed, ...look, fill: p.closed ? look.fill : 'transparent' }));
    });
  }
  return out;
}

// ---------- 2d ----------
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;

function export2d(doc, geo, svg, { images, devices, groups: groupMode, arrows, vb }) {
  const items = geo.items, shapes = new Map(), bg = geo.background, defs = svg.match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? '', light = lumaOf(bg) > 0.6;
  const cards = items.filter(i => i.kind === 'group'), devs = items.filter(i => i.kind === 'device');
  // which card holds a device: the smallest card around it (the geometry has no parent ids)
  const parentOf = new Map();
  for (const d of devs) {
    const box = { x: d.x, y: d.y, w: d.w, h: d.h + (d.capH ?? 0) };
    const c = cards.filter(g => inside(box, g)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (c) parentOf.set(d, c);
  }
  const data = (it, part = 'body') => ({ id: it.id ?? null, kind: it.kind, part });
  const els = doc.els;

  // zones (bottom), then the cards with their devices, then free nodes, links, arcs, texts, legend
  for (const it of items.filter(i => i.kind === 'zone')) {
    const g = [doc.id(`zone_${it.id ?? it.title ?? 'z'}_grp`)];
    const z = rect(doc, `zone_${it.id ?? it.title ?? 'z'}`, it.x, it.y, it.w, it.h, { stroke: colour(it.color), fill: it.fill ? over(it.fill, it.fillOpacity, bg) : 'transparent', sw: it.width ?? 1.6,
      dash: strokeStyle(it.dash), radius: it.radius, opacity: it.opacity ?? 1, groups: g, data: data(it) });
    els.push(z);
    if (it.title) {
      const s = it.size, left = it.labelAt.endsWith('left'), top = it.labelAt.startsWith('top');
      if (it.label === 'box') {
        const tw = doc.textW(it.title, s) + s, bh = s * 1.7, inset = 12;
        const b = rect(doc, `${z.id}_labelbox`, left ? it.x + inset : it.x + it.w - inset - tw, top ? it.y + inset : it.y + it.h - inset - bh, tw, bh, { fill: colour(it.labelFill), stroke: colour(it.labelStroke), groups: g, data: data(it, 'label') });
        els.push(b, boundText(doc, b, it.title, { size: s, color: colour(it.labelColor) }));
      } else els.push(text(doc, `${z.id}_title`, it.title, left ? it.x + 12 : it.x + it.w - 12, top ? it.y + s * 1.2 + s * 0.35 : it.y + it.h - s * 1.2 + s * 0.35,
        { size: s, color: colour(it.labelColor), anchor: left ? 'start' : 'end', groups: g, data: data(it, 'label') }));
    }
  }

  // one device (front + caption); outer: groupIds of the cluster, frame: frameId
  const fronts = images;
  function device(it, { outer = [], frame = null } = {}) {
    const data = (i, part = 'body') => ({ id: i.id ?? null, kind: i.kind, part, parent: parentOf.get(i)?.id ?? null });
    const gid = [doc.id(`dev_${it.id ?? it.label ?? 'd'}_grp`), ...outer], key = `dev_${it.id ?? it.label ?? 'd'}`, o = { groups: gid, frame };
    let body;
    const png = devices === 'image' ? fronts?.get(it) : null;
    if (png) body = image(doc, key, png, it.x, it.y, it.w, it.h, { ...o, data: data(it) });
    else if (devices === 'vector' && it.front) {
      // the front as elements, under a transparent rectangle that carries the bindings
      const prims = svgPrims(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}"><defs>${defs}</defs>${it.front}</svg>`, { warn: () => {} });
      for (const g of prims) g.name = null, g.key = null;
      els.push(...primsToElements(doc, [{ key: null, name: `${key}_front`, prims: prims.flatMap(g => g.prims) }], { keyBase: key, frame, outer: gid }));
      body = rect(doc, key, it.x, it.y, it.w, it.h, { ...o, stroke: '#000000', opacity: 0.55, data: data(it) });
    } else if (it.generic) {   // generic component: a native shape in its colour
      const gb = genericBody(doc, key, it, { ...o, data: { ...data(it), shape: it.generic.shape, icon: it.generic.icon ?? null } }, light);
      body = gb.body; els.push(...gb.extra.map(e => (e.customData && (e.customData.infra.part = 'top'), e)));
    } else body = rect(doc, key, it.x, it.y, it.w, it.h, { ...o, fill: colour(it.fill, '#1E242B'), stroke: '#3A4450', data: data(it) });
    els.push(body);
    shapes.set(it.id, body);
    const T = it.text;
    if (it.caption === 'box' && (it.label != null || it.sub != null)) {
      const b = rect(doc, `${key}_caption`, it.x, it.y + it.h + 3, it.w, it.capH - 3, { ...o, fill: colour(T.boxFill), stroke: colour(T.boxStroke), sw: 0.8, data: data(it, 'caption') });
      els.push(b, boundText(doc, b, [it.label, it.sub].filter(v => v != null).join('\n'), { size: T.size, color: colour(T.boxText) }));
    } else {
      const by = it.y + it.h + it.capH * 0.55;
      if (it.label != null) els.push(text(doc, `${key}_caption`, it.label, it.x, by, { size: T.size, color: colour(T.color), ...o, data: data(it, 'caption') }));
      if (it.sub != null) els.push(text(doc, `${key}_sub`, it.sub, it.x + it.w, by, { size: T.subSize, color: colour(T.sub), anchor: 'end', ...o, data: data(it, 'sub') }));
    }
  }

  for (const it of cards) {
    const key = `grp_${it.id ?? it.title ?? 'g'}`, frameEl = groupMode === 'frame' ? { id: doc.id(`${key}_frame`) } : null;
    const outer = groupMode === 'group' ? [doc.id(`${key}_grp`)] : [];
    const cardG = groupMode === 'none' ? [] : [doc.id(`${key}_card`), ...outer];   // the card's parts move together
    const o = { groups: cardG, frame: frameEl?.id ?? null };
    const fill = it.style === 'glass' ? over(it.fill, 0.92, bg) : colour(it.fill);
    const stroke = over(it.stroke, it.strokeOpacity ?? 1, it.fill ?? bg);
    const body = rect(doc, key, it.x, it.y, it.w, it.h, { ...o, fill, stroke, sw: it.style === 'glass' ? 1.4 : 1, radius: it.radius, data: data(it) });
    els.push(body);
    shapes.set(it.id, body);
    if (it.style === 'card' && it.head) els.push(rect(doc, `${key}_head`, it.x + 0.5, it.y + 0.5, it.w - 1, it.head, { ...o, fill: mix(colour(it.fill), colour(it.color), it.tint ?? 0.14), radius: it.radius, data: data(it, 'head') }));
    if (it.style === 'card' && it.strip) els.push(rect(doc, `${key}_strip`, it.x + it.radius * 0.6, it.y, it.w - 1.2 * it.radius, it.strip, { ...o, fill: colour(it.color), data: data(it, 'strip') }));
    if (it.style === 'glass' && it.head) els.push(rect(doc, `${key}_rule`, it.x + it.pad, it.y + it.head - 0.5, it.w - 2 * it.pad, 1, { ...o, fill: over(it.color, 0.3, it.fill), data: data(it, 'rule') }));
    if (it.title) {
      const head = it.head || (it.titleSize + (it.sub ? it.subSize : 0)) * 1.8;
      const t1 = it.y + (it.titleAt === 'bottom' ? it.h - head : (it.strip ?? 0)) + head * (it.sub ? 0.42 : 0.5) + it.titleSize * 0.35;
      els.push(text(doc, `${key}_title`, it.title, it.x + it.pad, t1, { ...o, size: it.titleSize, color: colour(it.titleColor), data: data(it, 'title') }));
      if (it.sub) els.push(text(doc, `${key}_sub`, it.sub, it.x + it.pad, t1 + it.subSize * 1.45, { ...o, size: it.subSize, color: colour(it.subColor), data: data(it, 'sub') }));
    }
    for (const d of devs.filter(d => parentOf.get(d) === it)) device(d, { outer, frame: frameEl?.id ?? null });
    if (frameEl) {
      // frame on the card's box, a little larger so that the outline does not cover the card's edge
      const f = el(doc, 'frame', `${key}_frame_el`, it.x - 6, it.y - 6, it.w + 12, it.h + 12, { stroke: '#BBBBBB', data: data(it, 'frame') });
      doc.used.delete(f.id); f.id = frameEl.id;
      f.seed = hash31(f.id); f.versionNonce = hash31(`${f.id}#nonce`);
      f.name = it.title ?? it.id ?? null;
      els.push(f);
    }
  }
  for (const d of devs.filter(d => !parentOf.has(d))) device(d);

  for (const it of items.filter(i => i.kind === 'hub')) {
    const key = `hub_${it.id ?? it.title ?? 'h'}`;
    if (it.style === 'switch') {
      const g = [doc.id(`${key}_grp`)];
      const b = rect(doc, key, it.x, it.y, it.w, it.h, { fill: colour(it.fill), stroke: '#000000', groups: g, radius: 0, data: data(it) });
      const fs_ = it.size * 0.62, fs2 = it.size * 0.5, s = [it.title, it.sub].filter(Boolean).join('\n');
      const tw = Math.max(doc.textW(it.title ?? '', fs_), doc.textW(it.sub ?? '', fs2)) + fs_, bh = fs_ * 1.5 + (it.sub ? fs2 * 1.3 : 0);
      const lb = rect(doc, `${key}_labelbox`, it.x + it.w / 2 - tw / 2, it.y - bh - 4, tw, bh, { fill: colour(it.labelFill), stroke: 'transparent', groups: g, data: data(it, 'label') });
      els.push(b, lb, boundText(doc, lb, s, { size: fs_, color: colour(it.textColor) }));
      shapes.set(it.id, b);
    } else {
      const e = ellipse(doc, key, it.x, it.y, it.w, it.h, { fill: colour(it.fill), stroke: colour(it.stroke), sw: it.ring ?? 2, data: data(it) });
      els.push(e, boundText(doc, e, [it.title, it.sub].filter(Boolean).join('\n'), { size: it.size * 0.8, color: colour(it.textColor) }));
      shapes.set(it.id, e);
    }
  }
  for (const it of items.filter(i => i.kind === 'cloud')) {
    const key = `cloud_${it.id ?? it.title ?? 'c'}`, g = [doc.id(`${key}_grp`)];
    els.push(poly(doc, `${key}_outline`, cloudOutline(it), { closed: true, fill: over(it.fill, it.fillOpacity ?? 1, bg), stroke: colour(it.color), sw: it.line ?? 1.6, groups: g, data: data(it, 'outline') }));
    // the bindable part: a transparent ellipse inside the outline, with the label
    const e = ellipse(doc, key, it.cx - 1.2 * it.k, it.cy - 0.75 * it.k, 2.4 * it.k, 1.5 * it.k, { groups: g, data: data(it) });
    els.push(e, boundText(doc, e, [it.title, it.sub].filter(Boolean).join('\n'), { size: it.size, color: colour(it.textColor) }));
    shapes.set(it.id, e);
  }

  // links and arcs: arrows bound to the shapes found above
  for (const it of items.filter(i => i.kind === 'link' || i.kind === 'arc')) {
    const A = it.from.id != null ? shapes.get(it.from.id) : null, B = it.to.id != null ? shapes.get(it.to.id) : null;
    if (it.from.id != null && !A) doc.warn(`link end "${it.from.id}": no shape, end left unbound`);
    if (it.to.id != null && !B) doc.warn(`link end "${it.to.id}": no shape, end left unbound`);
    const name = `${it.kind}_${it.from.id ?? 'pt'}_${it.to.id ?? 'pt'}`;
    let a;
    if (it.kind === 'link') {
      const sw = it.bond > 1 ? it.width + (it.bond - 1) * 1.2 : it.width;
      const pts = it.pts.length === 2 && arrows === 'elbow' && Math.abs(it.pts[0][0] - it.pts[1][0]) > 0.5 && Math.abs(it.pts[0][1] - it.pts[1][1]) > 0.5
        ? [it.pts[0], [it.pts[1][0], it.pts[0][1]], it.pts[1]] : it.pts;
      a = poly(doc, name, pts, { type: 'arrow', stroke: colour(it.color), sw: r2(sw), dash: strokeStyle(it.dash),
        round: arrows === 'round' ? { type: 2 } : null, data: { id: null, kind: 'link', part: 'line', type: it.type, from: it.from.id ?? null, to: it.to.id ?? null } });
      [a.startArrowhead, a.endArrowhead] = ARROWS[it.arrow ?? 'none'] ?? ARROWS.none;
      if (arrows === 'elbow' && pts.every((p, i) => !i || Math.abs(p[0] - pts[i - 1][0]) < 0.5 || Math.abs(p[1] - pts[i - 1][1]) < 0.5)) {
        Object.assign(a, { elbowed: true, fixedSegments: null, startIsSpecial: null, endIsSpecial: null });
      } else a.elbowed = false;
      bind(a, 'start', A, it.pts[0]); bind(a, 'end', B, it.pts.at(-1));
      els.push(a);
      const txt = [it.label?.text, it.bondLabel?.text ?? (it.bond > 1 && !it.label ? `${it.bond}x` : null)].filter(Boolean).join(' · ');
      if (txt) els.push(boundText(doc, a, txt, { size: it.labelSize, color: colour(it.labelColor), data: { id: null, kind: 'link', part: 'label' } }));
      for (const [E, s, k] of [[it.from, it.fromPort, 'fromport'], [it.to, it.toPort, 'toport']]) {
        if (s == null || s === '' || !E.side) continue;
        const n = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[E.side], d = 10;
        els.push(text(doc, `${name}_${k}`, s, E.pt[0] + n[0] * d + (n[0] ? 0 : 6), E.pt[1] + n[1] * d - (n[0] ? 8 : 0), { size: 9, color: '#9FB3CC', anchor: n[0] < 0 ? 'end' : 'start', data: { id: null, kind: 'link', part: k } }));
      }
    } else {
      // relation arc: start, top of the bow, end; roundness makes Excalidraw draw a curve through them
      const P = it.pts, sw = it.width ?? Math.max(2, it.labelSize * 0.16);
      a = poly(doc, name, [P[0], P[Math.floor(P.length / 2)], P.at(-1)], { type: 'arrow', stroke: colour(it.color), sw: r2(it.style === 'bold' ? Math.min(Math.max(sw, it.labelSize * 0.9), 8) : sw),
        dash: strokeStyle(it.dash), round: { type: 2 }, data: { id: null, kind: 'arc', part: 'line', type: it.type ?? null, from: it.from.id ?? null, to: it.to.id ?? null } });
      a.elbowed = false;
      [a.startArrowhead, a.endArrowhead] = ARROWS[it.heads ?? 'both'] ?? ARROWS.both;
      bind(a, 'start', A, it.from.pt, { gap: it.gap }); bind(a, 'end', B, it.to.pt, { gap: it.gap });
      els.push(a);
      if (it.label) els.push(boundText(doc, a, it.label, { size: it.labelSize, color: colour(it.labelColor), data: { id: null, kind: 'arc', part: 'label' } }));
    }
  }
  for (const it of items.filter(i => i.kind === 'text')) {
    els.push(text(doc, `text_${it.id ?? String(it.text).slice(0, 20)}`, it.text, it.x, it.y, { size: it.size, color: colour(it.color), anchor: it.anchor, opacity: it.opacity, data: data(it) }));
  }
  for (const it of items.filter(i => i.kind === 'mark')) els.push(...markElements(doc, it, light));
  for (const it of items.filter(i => i.kind === 'legend')) legend(doc, it, { X0: vb[0], Y0: vb[1], W: vb[2], H: vb[3], bg });
}

// legend: one group (panel, title, swatch + text per entry), layout as tools/vsdx.mjs legend2d / engine/iso.mjs legendSvg
function legend(doc, it, page) {
  const F = it.font, entries = it.entries ?? [];
  if (!entries.length) return;
  const rowH = F * 1.9, sw = F * 2.6, padX = F * 1.1, titleH = it.title ? F * 2.2 : F * 0.6;
  const w = padX * 2 + sw + F * 0.8 + Math.max(...entries.map(e => doc.textW(e.text, F))), h = titleH + entries.length * rowH + F * 0.6;
  const pos = it.position ?? 'top-left', m = it.margin ?? 24;
  const x = it.at ? it.at[0] : pos.endsWith('left') ? page.X0 + m : page.X0 + page.W - m - w, y = it.at ? it.at[1] : pos.startsWith('top') ? page.Y0 + m : page.Y0 + page.H - m - h;
  const g = [doc.id('legend_grp')], o = k => ({ groups: g, data: { id: null, kind: 'legend', part: k } }), els = doc.els;
  if (it.panel !== false) els.push(rect(doc, 'legend_panel', x, y, w, h, { ...o('panel'), fill: over(it.fill, it.fillOpacity ?? 1, page.bg), stroke: over(it.stroke, it.strokeOpacity ?? 1, it.fill), sw: 1.2, radius: F * 0.8 }));
  if (it.title) els.push(text(doc, 'legend_title', it.title, x + padX, y + titleH * 0.55 + F * 0.78 * 0.35, { size: F * 0.78, color: colour(it.titleColor), ...o('title') }));
  entries.forEach((e, i) => {
    const cy = y + titleH + rowH * (i + 0.5), sx = x + padX, c = colour(e.color, '#FFFFFF');
    if (e.swatch === 'dot') els.push(ellipse(doc, `legend_swatch_${i + 1}`, sx + sw / 2 - F * 0.3, cy - F * 0.3, F * 0.6, F * 0.6, { fill: c, ...o('swatch') }));
    else if (e.swatch === 'badge' || e.swatch === 'icon') {   // numbered marker / icon annotation: a small circle
      const s = ellipse(doc, `legend_swatch_${i + 1}`, sx + sw / 2 - F * 0.62, cy - F * 0.62, F * 1.24, F * 1.24, e.swatch === 'badge'
        ? { fill: /^#/.test(e.colors?.at?.(-1) ?? '') ? colour(e.colors.at(-1)) : '#22C4EE', stroke: '#FFFFFF', sw: 1.6, ...o('swatch') } : { fill: over(it.fill, 1, page.bg), stroke: c, sw: 1.4, ...o('swatch') });
      els.push(s);
      if (e.swatch === 'badge') els.push(boundText(doc, s, String(e.n ?? ''), { size: F * 0.75, color: '#FFFFFF' }));
    }
    else if (e.swatch === 'line' || !e.swatch) els.push(poly(doc, `legend_swatch_${i + 1}`, [[sx, cy], [sx + sw, cy]], { stroke: c, sw: 2.5, dash: strokeStyle(e.dash), ...o('swatch') }));
    else els.push(rect(doc, `legend_swatch_${i + 1}`, sx, cy - F * 0.28, sw, F * 0.56, { fill: /^#/.test(e.colors?.at?.(-1) ?? '') ? colour(e.colors.at(-1)) : c, ...o('swatch') }));
    els.push(text(doc, `legend_text_${i + 1}`, e.text, sx + sw + F * 0.8, cy + F * 0.35, { size: F, color: colour(it.text), ...o('text') }));
  });
}

// ---------- rack (flat style) ----------
function exportRack(doc, geo, { images, legend: lg }) {
  const racks = geo.items.filter(i => i.kind === 'rack'), items = geo.items.filter(i => i.kind === 'item'), els = doc.els;
  for (const r of racks) {
    const key = `rack_${r.title ?? r.rack + 1}`, mine = items.filter(i => i.rack === r.rack && !i.blank);
    const side = r.labels === 'side', calloutW = side ? Math.max(0, ...mine.map(i => doc.textW(`${i.label ?? ''}   ${i.sub ?? ''}`, 0.5 * r.U))) + 1.4 * r.U : 0;
    const fid = doc.id(`${key}_frame`), cab = [doc.id(`${key}_cabinet`)], o = (k, extra = {}) => ({ groups: cab, frame: fid, data: { id: null, kind: 'rack', part: k, rack: r.title ?? null }, ...extra });
    els.push(rect(doc, `${key}_body`, r.x, r.y, r.w, r.h, o('frame', { fill: colour(r.frame), stroke: colour(r.frameStroke), radius: 0 })));
    const ih = r.units * r.U + 2 * r.m;
    els.push(rect(doc, `${key}_interior`, r.x + r.f, r.y + r.cap, r.w - 2 * r.f, ih, o('interior', { fill: colour(r.interior), locked: true })));
    for (const sx of [r.f, r.w - r.f - r.n]) {
      const nm = sx === r.f ? 'L' : 'R';
      els.push(rect(doc, `${key}_strip_${nm}`, r.x + sx, r.y + r.cap, r.n, ih, o('strip', { fill: colour(r.strip), locked: true })));
      // all unit numbers of a strip in one text, one line per unit (line height = 1 U)
      const size = 0.36 * r.U, lines = Array.from({ length: r.units }, (_, i) => String(r.units - i)).join('\n');
      const t = text(doc, `${key}_units_${nm}`, lines, r.x + sx + r.n / 2, r.y + r.cap + r.m + 0.5 * r.U + size * 0.35, { size, color: colour(r.number), anchor: 'middle', lh: r.U / size, ...o('units', { locked: true }) });
      t.y = r2(r.y + r.cap + r.m); t.height = r2(r.units * r.U);
      els.push(t);
    }
    els.push(text(doc, `${key}_title`, `${String(r.title ?? '').toUpperCase()}   ${r.units} HE`, r.x + r.f + 2, r.y + r.cap / 2 + 0.56 * r.U * 0.35, { size: 0.56 * r.U, color: colour(r.text), ...o('title') }));
    for (const it of mine) {
      const ik = `item_${it.id ?? `${r.title ?? r.rack}_${it.u}`}`, g = [doc.id(`${ik}_grp`)], png = images?.get(it);
      const od = (k, extra = {}) => ({ groups: g, frame: fid, data: { id: it.id ?? null, kind: 'item', part: k, rack: r.title ?? null, u: it.u, hu: it.h, use: it.use ?? null }, ...extra });
      els.push(png ? image(doc, ik, png, it.x, it.y, it.w, it.hpx, od('body')) : rect(doc, ik, it.x, it.y, it.w, it.hpx, od('body', { fill: '#1E242C', stroke: '#3A4450' })));
      if (!png && it.use === 'generic' && it.color) els.push(rect(doc, `${ik}_colour`, it.x + 0.9 * r.U, it.y + 0.2 * r.U, 0.16 * r.U, it.hpx - 0.4 * r.U, od('colour', { fill: colour(it.color) })));
      if (it.label != null || it.sub != null) {
        const s = [it.label, it.sub].filter(v => v != null).join('   ');
        if (side) els.push(text(doc, `${ik}_label`, s, r.x + r.w + 0.9 * r.U, it.y + it.hpx / 2 + 0.5 * r.U * 0.35, { size: 0.5 * r.U, color: colour(r.text), ...od('label') }));
        else els.push(text(doc, `${ik}_label`, s, it.x + it.w / 2, it.y + it.hpx / 2 + 0.5 * r.U * 0.35, { size: 0.5 * r.U, color: colour(r.text), anchor: 'middle', ...od('label') }));
      }
    }
    const f = el(doc, 'frame', `${key}_frame_el`, r.x - 8, r.y - 8, r.w + calloutW + 16, r.h + 16, { stroke: '#BBBBBB', data: { id: null, kind: 'rack', part: 'frame', rack: r.title ?? null } });
    doc.used.delete(f.id); f.id = fid; f.seed = hash31(fid); f.versionNonce = hash31(`${fid}#nonce`); f.name = r.title ?? `Rack ${r.rack + 1}`;
    els.push(f);
  }
  const light = lumaOf(geo.background) > 0.6;
  for (const m of geo.items.filter(i => i.kind === 'mark')) els.push(...markElements(doc, m, light));
  if (lg) legend(doc, lg, { X0: 0, Y0: 0, W: 0, H: 0, bg: geo.background });
}

// ---------- API ----------
function fileOf(doc, appState = {}) {
  // the file as Excalidraw writes it (data/json.ts serializeAsJSON): type, version, source, elements, appState, files
  return { type: 'excalidraw', version: 2, source: 'infra-diagrams', elements: doc.els,
    appState: { viewBackgroundColor: doc.bg, gridSize: 20, gridStep: 5, gridModeEnabled: false, currentItemFontFamily: doc.font, currentItemRoughness: 0, ...appState },
    files: doc.files };
}

export function toExcalidraw(scene, { audience = 'extern', images = 'auto', devices: devMode = 'image', groups = 'frame', arrows = 'elbow', font = 'helvetica', scale = 2, warn = () => {} } = {}) {
  const view = scene.view === '2d' ? '2d' : scene.view === 'rack' ? 'rack' : 'iso';
  let out = build(scene, view === 'iso' ? { audience, ids: true } : { audience, geometry: true });
  if (view === 'rack' && out.geometry?.style === 'iso') out = build(scene, { audience, ids: true });
  const vb = out.svg.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number), geo = out.geometry;
  const bgCol = geo?.background ?? out.svg.match(/^<svg[^>]*><rect x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*" fill="([^"]+)"/)?.[1];
  const doc = new Doc({ font: FONTS[font] ?? FONTS.helvetica, bg: colour(bgCol, '#FFFFFF'), warn });
  const stats = { view, mode: geo ? 'native' : 'svg', images: 0 };
  let imgs = null;
  if (geo && images !== 'off' && (devMode === 'image' || view === 'rack')) {
    const fronts = geo.items.filter(i => (i.kind === 'device' || (i.kind === 'item' && !i.blank)) && i.front).map(i => ({ item: i, svg: i.front, x: i.x, y: i.y, w: i.w, h: i.hpx ?? i.h }));
    if (fronts.length) {
      const b = pngBackend();
      if (b.name) {
        try { imgs = renderFronts(out.svg, fronts, { scale }); stats.images = imgs.size; }
        catch (e) { if (images === 'on') throw e; warn(`images left out: ${e.message.split('\n')[0]}`); }
      } else if (images === 'on') throw new Error(`--images on: ${b.reason}`);
      else warn(`images left out (no PNG renderer: ${b.reason.split(';')[0]}); devices are plain rectangles (or --devices vector)`);
    }
  }
  if (geo && view === '2d') export2d(doc, geo, out.svg, { images: imgs, devices: devMode, groups, arrows, vb });
  else if (geo) exportRack(doc, geo, { images: imgs, legend: rackLegend(scene, geo) });

  else primsToElements(doc, svgPrims(out.svg, { warn }), { keyBase: 'iso', dataOf: (g, id) => ({ id, kind: 'node', part: 'shape' }) }).forEach(e => doc.add(e));
  for (const w of out.warnings ?? []) warn(w);
  const file = fileOf(doc);
  stats.elements = doc.els.length;
  stats.arrows = doc.els.filter(e => e.type === 'arrow').length;
  stats.bound = doc.els.filter(e => e.type === 'arrow').reduce((a, e) => a + !!e.startBinding + !!e.endBinding, 0);
  stats.frames = doc.els.filter(e => e.type === 'frame').length;
  return { file, stats };
}

// library: every drawn device type as a vector front (neutral fronts only), one library item each
export function toLibrary({ warn = () => {} } = {}) {
  const looks = Object.keys(DEVICES).filter(k => !/^blank|^cable/.test(k));
  const scene = { view: '2d', unit: 20, nodes: looks.map((look, i) => ({ kind: 'group', id: `g-${look}`, at: [1 + (i % 4) * 14, 1 + Math.floor(i / 4) * 10], size: [12], title: look,
    devices: [{ id: look, look, label: look }] })) };
  const out = build(scene, { audience: 'extern', geometry: true }), vb = out.svg.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number);
  const defs = out.svg.match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? '';
  const items = [];
  for (const d of out.geometry.items.filter(i => i.kind === 'device')) {
    const doc = new Doc({ warn });
    const prims = svgPrims(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}"><defs>${defs}</defs>${d.front}</svg>`).flatMap(g => g.prims);
    const gid = [doc.id(`lib_${d.id}_grp`)];
    const els = primsToElements(doc, [{ key: null, name: d.id, prims }], { keyBase: `lib_${d.id}`, outer: gid });
    // shift to the origin, then a bindable outline rectangle with the device id
    for (const e of els) { e.x = r2(e.x - d.x); e.y = r2(e.y - d.y); if (e.customData) delete e.customData; }
    const body = rect(doc, `lib_${d.id}`, 0, 0, d.w, d.h, { groups: [...gid], stroke: '#000000', opacity: 0.55, data: { id: null, kind: 'device', part: 'body', look: d.id } });
    items.push({ id: `infra-${d.id}`, status: 'unpublished', created: FIXED, name: d.id, elements: [...els.filter(e => e.type !== 'text'), body] });
  }
  return { type: 'excalidrawlib', version: 2, source: 'infra-diagrams', libraryItems: items };
}

// ---------- structural check against the documented format (packages/element/src/types.ts, data/restore.ts) ----------
const COMMON = ['id', 'type', 'x', 'y', 'width', 'height', 'angle', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity',
  'groupIds', 'frameId', 'roundness', 'seed', 'version', 'versionNonce', 'isDeleted', 'boundElements', 'updated', 'link', 'locked'];
const BINDABLE = new Set(['rectangle', 'diamond', 'ellipse', 'text', 'image', 'frame', 'magicframe', 'iframe', 'embeddable']);
export function checkFile(x) {
  const errors = [], notes = [], E = m => errors.push(m);
  if (x.type !== 'excalidraw' && x.type !== 'excalidrawlib') E(`type "${x.type}" is neither excalidraw nor excalidrawlib`);
  if (x.version !== 2) E(`version ${x.version} (expected 2)`);
  const els = x.type === 'excalidrawlib' ? (x.libraryItems ?? []).flatMap(i => i.elements) : x.elements;
  if (!Array.isArray(els)) { E('elements is not an array'); return { errors, notes }; }
  if (x.type === 'excalidraw' && (typeof x.appState !== 'object' || x.appState == null)) E('appState missing');
  const byId = new Map();
  for (const e of els) { if (byId.has(e.id)) E(`duplicate id ${e.id}`); byId.set(e.id, e); }
  const count = {};
  for (const e of els) {
    count[e.type] = (count[e.type] ?? 0) + 1;
    for (const k of COMMON) if (!(k in e)) E(`${e.id}: field "${k}" missing`);
    for (const k of ['x', 'y', 'width', 'height', 'angle', 'strokeWidth', 'opacity']) if (!Number.isFinite(e[k])) E(`${e.id}: ${k} not a finite number`);
    if (!['solid', 'dashed', 'dotted'].includes(e.strokeStyle)) E(`${e.id}: strokeStyle "${e.strokeStyle}"`);
    if (e.opacity < 0 || e.opacity > 100) E(`${e.id}: opacity ${e.opacity}`);
    if (!Number.isInteger(e.seed) || !Number.isInteger(e.versionNonce)) E(`${e.id}: seed / versionNonce not integers`);
    if (e.frameId != null && byId.get(e.frameId)?.type !== 'frame') E(`${e.id}: frameId ${e.frameId} is not a frame`);
    for (const b of e.boundElements ?? []) {
      const t = byId.get(b.id);
      if (!t) E(`${e.id}: bound element ${b.id} missing`);
      else if (b.type === 'text' && t.containerId !== e.id) E(`${e.id}: text ${b.id} does not point back (containerId)`);
      else if (b.type === 'arrow' && t.startBinding?.elementId !== e.id && t.endBinding?.elementId !== e.id) E(`${e.id}: arrow ${b.id} not bound to it`);
    }
    if (e.type === 'text') {
      for (const k of ['text', 'originalText', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'lineHeight']) if (!(k in e)) E(`${e.id}: text field "${k}" missing`);
      if (e.containerId != null) { const c = byId.get(e.containerId); if (!c) E(`${e.id}: container ${e.containerId} missing`); else if (!(c.boundElements ?? []).some(b => b.id === e.id)) E(`${e.id}: container does not list it`); }
    }
    if (e.type === 'arrow' || e.type === 'line') {
      if (!Array.isArray(e.points) || e.points.length < 2) E(`${e.id}: fewer than 2 points`);
      else if (e.points[0][0] !== 0 || e.points[0][1] !== 0) E(`${e.id}: first point not [0, 0]`);
      for (const k of ['startBinding', 'endBinding']) {
        const b = e[k];
        if (!b) continue;
        const t = byId.get(b.elementId);
        if (!t) E(`${e.id}: ${k} to missing ${b.elementId}`);
        else if (!BINDABLE.has(t.type)) E(`${e.id}: ${k} to a ${t.type} (not bindable)`);
        else if (!(t.boundElements ?? []).some(q => q.id === e.id)) E(`${e.id}: ${k} target ${t.id} does not list the arrow`);
        if (!('focus' in b && 'gap' in b)) notes.push(`${e.id}: ${k} without focus / gap (0.18 package format)`);
        if (e.elbowed && !Array.isArray(b.fixedPoint)) E(`${e.id}: elbow arrow ${k} without fixedPoint`);
      }
      if (e.elbowed) for (let i = 1; i < e.points.length; i++) { const [a, c] = [e.points[i - 1], e.points[i]]; if (Math.abs(a[0] - c[0]) > 0.5 && Math.abs(a[1] - c[1]) > 0.5) E(`${e.id}: elbow arrow segment ${i} not orthogonal`); }
    }
    if (e.type === 'image') { if (!x.files?.[e.fileId] && x.type === 'excalidraw') E(`${e.id}: file ${e.fileId} missing`); else if (x.files?.[e.fileId] && !/^data:image\/(png|jpeg|svg\+xml|webp|gif);base64,/.test(x.files[e.fileId].dataURL)) E(`${e.id}: dataURL not an image data URL`); }
  }
  // groups that span frame boundaries (Excalidraw keeps a group in one frame)
  const gFrames = new Map();
  for (const e of els) for (const g of e.groupIds ?? []) { const s = gFrames.get(g) ?? new Set(); s.add(e.frameId ?? null); gFrames.set(g, s); }
  for (const [g, s] of gFrames) if (s.size > 1) E(`group ${g} spans frames ${[...s].join(', ')}`);
  return { errors, notes, summary: Object.entries(count).map(([k, v]) => `${v} ${k}`).join(', ') + (x.files ? `, ${Object.keys(x.files).length} files` : '') };
}

// ---------- read-back (round-trip probe) ----------
// file: the edited .excalidraw; scene (optional): the scene it was exported from, to find deleted nodes and links
export function readBack(file, scene) {
  const els = file.elements.filter(e => !e.isDeleted), byId = new Map(els.map(e => [e.id, e]));
  const nodes = els.filter(e => e.customData?.infra?.part === 'body' && e.customData.infra.id != null);
  const moved = [], resized = [], regrouped = [], links = [], edited = [], unknown = [];
  // a device that only moved along with its cluster is not reported (the cluster is)
  const delta = new Map(nodes.map(e => [e.customData.infra.id, [e.x - e.customData.infra.x, e.y - e.customData.infra.y]]));
  for (const e of nodes) {
    const m = e.customData.infra, dx = r2(e.x - m.x), dy = r2(e.y - m.y), pd = m.parent != null ? delta.get(m.parent) : null;
    const withParent = pd && Math.abs(pd[0] - dx) <= 0.5 && Math.abs(pd[1] - dy) <= 0.5;
    if ((Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) && !withParent) moved.push({ id: m.id, kind: m.kind, dx, dy });
    if (Math.abs(e.width - m.w) > 0.5 || Math.abs(e.height - m.h) > 0.5) resized.push({ id: m.id, kind: m.kind, w: r2(e.width), h: r2(e.height) });
    // cluster membership = the frame around the device (--groups frame)
    if (m.kind === 'device' && m.parent !== undefined && els.some(f => f.type === 'frame')) {
      const now = e.frameId ? byId.get(e.frameId)?.customData?.infra?.id ?? null : null;
      if (now !== m.parent) regrouped.push({ id: m.id, from: m.parent, to: now });
    }
  }
  const idOf = elId => byId.get(elId)?.customData?.infra?.id ?? null;
  for (const a of els.filter(e => e.type === 'arrow')) {
    const m = a.customData?.infra, from = a.startBinding ? idOf(a.startBinding.elementId) : null, to = a.endBinding ? idOf(a.endBinding.elementId) : null;
    if (!m) links.push({ change: 'new', from, to, colour: a.strokeColor, dash: a.strokeStyle });
    else if (m.from !== from || m.to !== to) links.push({ change: 'rewired', kind: m.kind, type: m.type, was: [m.from, m.to], now: [from, to] });
  }
  for (const t of els.filter(e => e.type === 'text' && e.customData?.infra)) {
    const src = t.customData.infra.text;
    if (src != null && src !== t.text) edited.push({ id: t.customData.infra.id, part: t.customData.infra.part, text: t.text });
  }
  for (const e of els) if (!e.customData?.infra) unknown.push({ id: e.id, type: e.type, text: e.text ?? undefined });
  const deleted = [];
  if (scene?.view === '2d') {
    const geo = build(scene, { audience: 'extern', geometry: true }).geometry.items;
    const have = new Set(nodes.map(e => e.customData.infra.id));
    for (const it of geo) if (it.id != null && ['device', 'group', 'hub', 'cloud', 'zone'].includes(it.kind) && !have.has(it.id)) deleted.push({ kind: it.kind, id: it.id });
    const arrows = els.filter(e => e.type === 'arrow' && e.customData?.infra).map(e => e.customData.infra);
    for (const it of geo.filter(i => i.kind === 'link' || i.kind === 'arc')) {
      const f = it.from.id ?? null, t = it.to.id ?? null;
      if (!arrows.some(a => a.kind === it.kind && a.from === f && a.to === t)) deleted.push({ kind: it.kind, id: `${f} -> ${t}`, type: it.type ?? null });
    }
  }
  return { moved, resized, regrouped, links, edited, deleted, added: unknown.filter(u => !(u.type === 'arrow')), elements: els.length };
}

// ---------- CLI ----------
const isMain = !!process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
  const VALUED = ['--out', '--audience', '--images', '--devices', '--groups', '--arrows', '--font', '--scale', '--scene'];
  const pos = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
  const USAGE = 'usage: node tools/excalidraw.mjs export <scene.json> [--out f.excalidraw] [--audience intern|extern] [--images auto|on|off]\n' +
    '         [--devices image|vector|box] [--groups frame|group|none] [--arrows elbow|sharp|round] [--font helvetica|hand|nunito] [--json]\n' +
    '       node tools/excalidraw.mjs library [--out f.excalidrawlib]\n       node tools/excalidraw.mjs check <file.excalidraw|.excalidrawlib> ...\n       node tools/excalidraw.mjs read <file.excalidraw> [--scene scene.json] [--json]';
  const [cmd, file] = pos;
  const choice = (k, list, d) => { const v = opt(k) ?? d; if (!list.includes(v)) { console.error(`${k} ${list.join('|')}`); process.exit(1); } return v; };
  try {
    if (cmd === 'export' && file) {
      const o = { audience: choice('--audience', ['intern', 'extern'], 'extern'), images: choice('--images', ['auto', 'on', 'off'], 'auto'), devices: choice('--devices', ['image', 'vector', 'box'], 'image'),
        groups: choice('--groups', ['frame', 'group', 'none'], 'frame'), arrows: choice('--arrows', ['elbow', 'sharp', 'round'], 'elbow'), font: choice('--font', Object.keys(FONTS), 'helvetica'), scale: +(opt('--scale') ?? 2) || 2 };
      const warnings = [], { file: x, stats } = toExcalidraw(readJSON(path.resolve(file)), { ...o, warn: m => warnings.push(m) });
      const out = path.resolve(opt('--out') ?? file.replace(/\.json$/i, '') + '.excalidraw'), body = serialise(x);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, body);
      if (args.includes('--json')) console.log(JSON.stringify({ file: out, bytes: body.length, ...stats, warnings }));
      else {
        console.log(`${out}  ${(body.length / 1024).toFixed(1)} KB  ${stats.view}: ${stats.elements} elements, ${stats.frames} frames, ${stats.arrows} arrows (${stats.bound} bound ends), ${stats.images} images`);
        for (const w of warnings) console.log(`  note: ${w}`);
      }
    } else if (cmd === 'library') {
      const lib = toLibrary(), out = path.resolve(opt('--out') ?? 'infra-devices.excalidrawlib'), body = serialise(lib);
      fs.writeFileSync(out, body);
      console.log(`${out}  ${(body.length / 1024).toFixed(1)} KB  ${lib.libraryItems.length} library items`);
    } else if (cmd === 'check' && file) {
      let bad = 0;
      for (const f of pos.slice(1)) {
        const r = checkFile(JSON.parse(fs.readFileSync(f, 'utf8')));
        console.log(`${f}: ${r.errors.length ? 'ERRORS' : 'ok'}  (${r.summary})`);
        for (const e of r.errors.slice(0, 30)) console.log(`  error: ${e}`);
        for (const n of [...new Set(r.notes)].slice(0, 5)) console.log(`  note:  ${n}`);
        bad += r.errors.length;
      }
      process.exit(bad ? 1 : 0);
    } else if (cmd === 'read' && file) {
      const sc = opt('--scene'), r = readBack(JSON.parse(fs.readFileSync(file, 'utf8')), sc ? readJSON(path.resolve(sc)) : null);
      if (args.includes('--json')) console.log(JSON.stringify(r));
      else {
        console.log(`${file}: ${r.elements} elements`);
        for (const m of r.moved) console.log(`  moved    ${m.kind} "${m.id}" by ${m.dx}, ${m.dy} px`);
        for (const m of r.resized) console.log(`  resized  ${m.kind} "${m.id}" to ${m.w} x ${m.h} px`);
        for (const m of r.regrouped) console.log(`  regroup  device "${m.id}": ${m.from ?? '(none)'} -> ${m.to ?? '(none)'}`);
        for (const m of r.links) console.log(`  link     ${m.change}: ${m.change === 'new' ? `${m.from ?? '?'} -> ${m.to ?? '?'} (${m.colour}, ${m.dash})` : `${m.was.join(' -> ')} now ${m.now.join(' -> ')}`}`);
        for (const m of r.edited) console.log(`  text     "${m.id}" ${m.part}: ${JSON.stringify(m.text)}`);
        for (const m of r.deleted) console.log(`  deleted  ${m.kind} "${m.id}"${m.type ? ` (${m.type})` : ''}`);
        for (const m of r.added) console.log(`  added    ${m.type}${m.text ? ` ${JSON.stringify(m.text)}` : ''} (no infra data)`);
      }
    } else { console.error(USAGE); process.exit(1); }
  } catch (e) { console.error(`excalidraw: ${e.message}`); process.exit(1); }
}
