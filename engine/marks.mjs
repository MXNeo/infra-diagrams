// Marks: annotations anchored to the drawing ("kind": "mark" in iso and 2D scenes, "marks" in rack scenes).
// One screen-space look for every view (numbered marker, chip, name plate, icon, callout); the views only differ in how
// the anchor point is found:
//   iso   (engine/iso.mjs mark, engine/scene.mjs):  "for": "<box id>" + "anchor", "link": <scene node index> + "t",
//         "around": [box ids] (a site), or "at": [x, y, z] on the floor grid
//   2D    (engine/flat.mjs):  "for": "<element id>" + "anchor", "link": <scene node index> + "t", "around": [ids], "at"
//   rack  (engine/rack.mjs):  scene "marks": [{ "for": "<rack item id>", ... }]: left of the cabinet, a short leader to
//         the device front
// Params: style marker | chip | plate | icon | callout, n (marker), text, sub, color, icon (engine/icons.mjs), offset:
// [dx, dy] in the view's units on screen (iso: tokens.unit, 2D: grid units; negative dy = up), anchor (box: top |
// corner | front | right | left | back | center | edge; site: back | front | center | left), t (0..1 along a link).
// Without "offset" a mark takes its default place (MARK_OFFSETS) and moves aside when it would cover a device tag, a
// zone title or another mark (a simple collision nudge). Unknown styles and icons are drawn as a plain chip / a dot
// (never an error): a newer file stays readable.
import { iconPath } from './icons.mjs';

const f2 = v => +v.toFixed(2);

export const MARK_STYLES = ['marker', 'chip', 'plate', 'icon', 'callout'];
// default offsets (screen units) by view and anchor kind; an editor shows a mark's place from the same table
export const MARK_OFFSETS = {
  iso: { box: { marker: [0, -0.6], icon: [0, -0.6], chip: [0, 0], plate: [0, -0.9], callout: [3.5, -3.2] }, around: { plate: [0.3, -0.9], other: [0.5, -0.9] }, point: { callout: [2, -2] } },
  '2d': { box: { plate: [0, -1.1], callout: [3, -3] }, around: { plate: [0, 1.3], other: [0, -1.1] }, point: { callout: [3, -3] } },
  rack: { box: { other: [-1.6, 0] } },
};
export const markOffset = (view, style, where) => {
  const T = MARK_OFFSETS[view];
  if (where === 'box') return T.box[style] ?? T.box.other ?? (view === 'iso' ? [0, -0.6] : [0, 0]);
  if (where === 'around') return T.around[style] ?? T.around.other;
  return T.point?.[style] ?? [0, 0];
};
// the default anchor of a style: per anchor kind and view
export const markAnchor = (view, style, where) => (where === 'around' ? (style === 'plate' ? (view === 'iso' ? 'back' : 'bottom') : view === 'iso' ? 'left' : 'top')
  : view === 'iso' ? ({ marker: 'corner', icon: 'corner', chip: 'front', plate: 'edge' }[style] ?? 'top') : ({ marker: 'top', icon: 'top', chip: 'front', plate: 'edge' }[style] ?? 'top'));

// ---------- colours ----------
const hexOk = c => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c);
const rgb = c => { let s = c.slice(1); if (s.length === 3) s = [...s].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); };
function shade(c, f) {
  if (!hexOk(c)) return c;
  const v = rgb(c).map(x => (f < 0 ? x * (1 + f) : x + (255 - x) * f));
  return '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
}
const luma = c => { if (!hexOk(c)) return 0.5; const [r, g, b] = rgb(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
// gradient stops of a marker (also its legend swatch): the badge colours for the default accent, else the colour
// darkened -> itself
export const markerStops = c => (c == null || c === '$accent' ? ['$accentDeep', '$accentBright'] : [shade(c, -0.45), c]);
export const markerColors = (iso, c) => markerStops(c == null || c === '$accent' ? c : iso.col(c));
// a light design (white background): light plates with dark text, else dark plates with white text
const isLight = iso => { try { return luma(iso.col('$bg')) > 0.6; } catch { return false; } };

// an icon glyph centred at (cx, cy), s px tall, as SVG (unknown name: a dot)
export function iconSvg(name, cx, cy, s, stroke, width = 1.9) {
  const d = iconPath(name);
  if (!d) return `<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(s * 0.18)}" fill="${stroke}"/>`;
  const k = s / 24;
  return `<path d="${d}" transform="translate(${f2(cx - 12 * k)} ${f2(cy - 12 * k)}) scale(${f2(k)})" fill="none" stroke="${stroke}" stroke-width="${f2(width / k)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// text width estimate (condensed default font, ~0.52 em per character, times the font's width factor)
const tw = (iso, s, px) => String(s ?? '').length * px * 0.52 * iso.fw;

// the label box of a mark at L (screen px) without drawing it: { x, y, w, h, round? }
function labelBox(iso, o, style, L, F) {
  if (style === 'marker' || style === 'icon') {
    const r = (style === 'marker' ? 1.3 : 1.2) * F * (o.scale ?? 1);
    const extra = style === 'icon' && o.text ? F * 0.4 + tw(iso, o.text, F * 0.9) : 0;
    return { x: L[0] - r, y: L[1] - r, w: 2 * r + extra, h: 2 * r, r, round: true };
  }
  const big = style === 'plate', px = (big ? 1.45 : 1) * F, sub = o.sub ? px * 0.66 : 0;
  const padX = px * (big ? 0.75 : 0.65), bar = big ? px * 0.28 : 0;
  const w = padX * 2 + bar + Math.max(tw(iso, o.text, px), tw(iso, o.sub, sub)), h = px * (big ? 1.7 : 1.6) + (sub ? sub * 1.3 : 0);
  return { x: style === 'chip' ? L[0] - w / 2 : L[0], y: L[1] - h / 2, w, h, px, sub, padX, bar, big };
}

// width and height (px) of a mark's label at base font size F, e.g. to reserve a column for it
export const markSize = (iso, o, F) => { const b = labelBox(iso, o, MARK_STYLES.includes(o.style) ? o.style : 'chip', [0, 0], F); return { w: b.w, h: b.h }; };

// ---------- collision nudge: occupied screen rectangles of a drawing (device tags, zone titles, marks) ----------
export function occupy(iso, r) { (iso.taken ??= []).push(r); }
const hits = (iso, b, m = 2) => (iso.taken ?? []).some(r => b.x < r.x + r.w + m && b.x + b.w > r.x - m && b.y < r.y + r.h + m && b.y + b.h > r.y - m);
// the first free place near L (steps up, then sideways, then down), as a screen offset from L
function nudge(iso, o, style, L, F) {
  const b0 = labelBox(iso, o, style, L, F);
  if (!hits(iso, b0)) return [0, 0];
  const sy = b0.h + 3, sx = Math.max(b0.w * 0.6, F * 2);
  const tries = [[0, -1], [1, 0], [-1, 0], [1, -1], [-1, -1], [0, -2], [2, 0], [-2, 0], [0, 1], [2, -1], [-2, -1], [0, -3], [1, 1], [-1, 1]];
  for (const [i, j] of tries) {
    const d = [i * sx, j * sy], b = labelBox(iso, o, style, [L[0] + d[0], L[1] + d[1]], F);
    if (!hits(iso, b)) return d;
  }
  return [0, 0];
}

// The mark in screen space: A = anchor point, L = where the label sits (A + offset), F = base font size in px.
// auto: true = L is the default place, nudged when it covers something. Returns { svg, box, at } (box: the label's
// screen rectangle, at: the label point used); grows the drawing bounds over everything drawn and occupies the box.
export function markSvg(iso, o, A, L0, F, { auto = false } = {}) {
  const light = isLight(iso);
  const c = iso.col(o.color ?? '$accent'), fill = iso.col(o.fill ?? (light ? '#FFFFFF' : '#11161C')), txt = iso.col(o.textColor ?? (light ? '$text' : '#ffffff'));
  const style = MARK_STYLES.includes(o.style) ? o.style : 'chip';
  const d = auto ? nudge(iso, o, style, L0, F) : [0, 0], L = [L0[0] + d[0], L0[1] + d[1]];
  const grow = (x, y, pad = 2) => iso.grow([x, y], pad);
  const text = (value, px, x, y, anchor = 'middle', weight = 700, color = txt) => iso.textEl({ value, size: px / iso.u, color, anchor, weight }, x, y);
  const box = labelBox(iso, o, style, L, F);
  let out = '';
  if (style === 'marker' || style === 'icon') {
    const r = box.r;
    if (style === 'marker') {
      const cs = markerColors(iso, o.color);
      out += `<circle cx="${f2(L[0])}" cy="${f2(L[1])}" r="${f2(r)}" fill="${iso.paint({ from: cs[0], to: cs[1], dir: 'diag' })}" stroke="#ffffff" stroke-width="${f2(Math.max(1.6, F * 0.16))}"/>`;
      out += text(o.n ?? '?', r * 1.15, L[0], L[1], 'middle', 700, '#ffffff');
    } else {
      out += `<circle cx="${f2(L[0])}" cy="${f2(L[1])}" r="${f2(r)}" fill="${fill}" stroke="${c}" stroke-width="${f2(Math.max(1.4, F * 0.1))}"/>`;
      out += iconSvg(o.icon, L[0], L[1], r * 1.15, c, Math.max(1.4, F * 0.11));
      if (o.text) { out += text(o.text, F * 0.9, L[0] + r + F * 0.4, L[1], 'start', 600, iso.col('$textSoft')); grow(L[0] + r + F * 0.4 + tw(iso, o.text, F * 0.9), L[1]); }
    }
    grow(L[0] - r, L[1] - r, 3); grow(L[0] + r, L[1] + r, 3);
  } else {
    // chip: small pill in the colour; callout: box with a leader; plate: bigger name plate with a colour bar
    const { x, y, w, h, px, sub, padX, bar, big } = box, rx = style === 'chip' ? h / 2 : px * 0.3;
    if (style === 'chip') out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(rx)}" fill="${c}" stroke="${light ? '#FFFFFF' : '#11161C'}" stroke-opacity="0.6" stroke-width="1.2"/>`;
    else out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(rx)}" fill="${fill}" fill-opacity="0.94" stroke="${c}" stroke-width="${big ? 1.8 : 1.4}"/>`;
    if (big) out += `<rect x="${f2(x + px * 0.22)}" y="${f2(y + px * 0.25)}" width="${f2(bar * 0.6)}" height="${f2(h - px * 0.5)}" rx="${f2(bar * 0.3)}" fill="${c}"/>`;
    const tx = x + padX + bar, ty = sub ? y + px * 0.85 : y + h / 2;
    const chipText = o.textColor ? txt : luma(c) > 0.55 ? '#0B1016' : '#ffffff';
    out += text(o.text ?? '', px, style === 'chip' ? x + w / 2 : tx, ty, style === 'chip' ? 'middle' : 'start', big || style === 'chip' ? 700 : 600, style === 'chip' ? chipText : txt);
    if (sub) out += text(o.sub, sub, tx, ty + px * 0.55 + sub * 0.55, 'start', 500, iso.col('$textMuted'));
    grow(x, y, 3); grow(x + w, y + h, 3);
  }
  // leader: from the anchor to the nearest point of the label (always for a callout, else when it was moved away)
  const near = box.round ? (() => { const cx = L[0], cy = L[1], dd = Math.hypot(A[0] - cx, A[1] - cy) || 1; return [cx + (A[0] - cx) / dd * box.r, cy + (A[1] - cy) / dd * box.r]; })()
    : [Math.max(box.x, Math.min(A[0], box.x + box.w)), Math.max(box.y, Math.min(A[1], box.y + box.h))];
  const far = Math.hypot(near[0] - A[0], near[1] - A[1]);
  let lead = '';
  if (style === 'callout' ? far > 1 : far > F * 0.9) {
    lead = `<line x1="${f2(A[0])}" y1="${f2(A[1])}" x2="${f2(near[0])}" y2="${f2(near[1])}" stroke="${c}" stroke-width="1.4" opacity="0.9"/>` +
      `<circle cx="${f2(A[0])}" cy="${f2(A[1])}" r="${f2(Math.max(2.5, F * 0.2))}" fill="${c}"/>`;
    grow(A[0], A[1], 4);
  }
  occupy(iso, box);
  // the label in its own group (editors outline it without the leader); a nudged mark says by how much (screen px)
  const moved = d[0] || d[1] ? ` data-nudge="${f2(d[0])} ${f2(d[1])}"` : '';
  return { svg: lead + `<g data-mark="label"${moved}>${out}</g>`, box, at: L, lead: lead ? { from: A, to: near } : null };
}

// the point on a polyline at share t of its length
export function along(pts, t = 0.5) {
  const seg = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(l); total += l; }
  let s = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (s <= seg[i] || i === seg.length - 1) { const k = seg[i] ? s / seg[i] : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k, ...(pts[i].length > 2 ? [pts[i][2] + ((pts[i + 1][2] ?? 0) - pts[i][2]) * k] : [])]; }
    s -= seg[i];
  }
  return pts[0] ?? [0, 0];
}

// iso anchor point of a box footprint ({ at, size }) by name
export function boxAnchor(b, name = 'top') {
  const [x, y, z = 0] = b.at ?? [0, 0, 0], [w, d, h] = b.size ?? [1, 1, 1];
  const P = { top: [x + w / 2, y + d / 2, z + h], corner: [x, y + d, z + h], edge: [x + 0.25, y + d, z + h], front: [x + w / 2, y + d, z + h / 2],
    right: [x + w, y + d / 2, z + h / 2], left: [x, y + d / 2, z + h / 2], back: [x + w / 2, y, z + h], center: [x + w / 2, y + d / 2, z + h / 2] };
  return P[name] ?? P.top;
}

// iso (engine/scene.mjs, before drawing): "link" (scene node index) and "around" (ids) to "at"; "for" is resolved
// by the scene like a tag's (params.box). nodes: the built nodes, k0: index of scene node 0 among them.
export function isoMarkAnchor(params, { nodes, k0, byId, footprint, similar }) {
  if (params.link != null) {
    const t = nodes[k0 + params.link];
    if (!t) throw new Error(`mark "link": no scene node #${params.link}`);
    const p = t.params, z = p.z ?? 0;
    if (Array.isArray(p.path)) { const q = along(p.path, params.t ?? 0.5); params.at = [q[0], q[1], z]; }
    else if (t.kind === 'tunnel') { const q = along([p.from, p.to], params.t ?? 0.5); params.at = [q[0], q[1], z]; }
    else if (t.kind === 'arc' && Array.isArray(p.from) && Array.isArray(p.to)) {
      // the point at share t along the bow (the same height rule as Iso.arc)
      const [x0, y0, z0 = 0] = p.from, [x1, y1, z1 = 0] = p.to, len = Math.hypot(x1 - x0, y1 - y0), tt = params.t ?? 0.5;
      const H = p.height ?? Math.max(z0, z1) + Math.min(20, Math.max(4, len * 0.45));
      params.at = [x0 + (x1 - x0) * tt, y0 + (y1 - y0) * tt, z0 + (z1 - z0) * tt + (H - (z0 + z1) / 2) * Math.sin(Math.PI * tt)];
    } else throw new Error(`mark "link": scene node #${params.link} is a ${t.kind}, not a line, beam, tunnel or arc`);
  } else if (params.around) {
    const fs = [].concat(params.around).map(id => byId[id] ?? (() => { throw new Error(`mark "around": no node with id "${id}".${similar(id, Object.keys(byId))}`); })()).map(footprint);
    const x0 = Math.min(...fs.map(f => f[0])) - 3, y0 = Math.min(...fs.map(f => f[1])) - 3, x1 = Math.max(...fs.map(f => f[0] + f[2])) + 3, y1 = Math.max(...fs.map(f => f[1] + f[3])) + 3;
    const a = params.anchor ?? markAnchor('iso', params.style ?? 'marker', 'around');
    params.at = a === 'front' ? [(x0 + x1) / 2, y1, 0] : a === 'center' ? [(x0 + x1) / 2, (y0 + y1) / 2, 0] : a === 'back' ? [x0, y0, 0] : [x0, y1, 0];
    params.where = 'around';
  }
}
