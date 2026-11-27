// Generic components: a neutral block of a small shape vocabulary for things that have no device front of their own
// (a load balancer appliance, a database, a service, a workstation, a VM). Shared by the iso primitive "shape"
// (engine/iso.mjs), the 2D look "generic" (engine/flat.mjs), the rack front "generic" (engine/fronts.mjs) and the
// environment model's device types "generic" and "vm" (tools/model.mjs).
// A generic component is drawn in the engine's look: a body in a tint of its colour (dark on dark designs, light on
// light ones), the colour on the rim and a line icon (engine/icons.mjs). No vendor shapes.
// Scenes without "shape" nodes or "generic" looks never reach this module, so they render as before.
import { ICON_NAMES, iconPath } from './icons.mjs';

//   shape     iso size [w, d, h] (grid units)   2D aspect (front width : height)   round   icon placement
export const SHAPES = {
  box: { size: [6, 5, 2.4], aspect: 3.4, r: 0.18, icon: 'top', note: 'appliance, generic box' },
  slab: { size: [8, 6, 0.8], aspect: 7, r: 0.25, icon: 'top', note: 'flat unit, platform, shelf' },
  tower: { size: [3.6, 4.4, 5.2], aspect: 2.1, r: 0.14, icon: 'front', note: 'tall tower, standalone server, PC' },
  cylinder: { size: [4.6, 4.6, 3], aspect: 2.5, round: true, icon: 'top', note: 'database, disk, data store' },
  pill: { size: [7.5, 3.2, 1.3], aspect: 4.6, pill: true, icon: 'top', note: 'service, function, endpoint' },
  chip: { size: [3.2, 2.4, 0.5], aspect: 5.2, r: 0.4, icon: 'top', note: 'small item: VM, container, agent' },
};
export const SHAPE_NAMES = Object.keys(SHAPES);
export const GENERIC_COLOR = '#8A94A3';   // neutral slate (model type "generic")

// ---------- colours ----------
const hex = c => { const s = String(c).replace('#', ''); const v = s.length === 3 ? s.split('').map(x => x + x).join('') : s; return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) || 0); };
const fmt = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const p = hex(a), q = hex(b); return fmt(p.map((v, i) => v + (q[i] - v) * t)); };
const luma = c => { const [r, g, b] = hex(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
// a light design (classic: white background) gets light bodies, the dark designs dark ones like the device fronts
export const lightBg = iso => { try { return /^#/.test(iso.col('$bg')) && luma(iso.col('$bg')) > 0.6; } catch { return false; } };
// the faces of a generic body, tinted with the component colour
// a design can tone the light bodies: components.shape.light = { top, front, side } (how far each face is mixed towards its light grey)
export const bodyColors = (c, light = false, L = {}) => (light
  ? { top: mix(c, L.topTo ?? '#FFFFFF', L.top ?? 0.72), front: mix(c, L.frontTo ?? '#EEF1F5', L.front ?? 0.8), side: mix(c, L.sideTo ?? '#D9DEE5', L.side ?? 0.78), rim: c, glyph: mix(c, '#000000', 0.15) }
  : { top: mix(c, '#2E3742', 0.62), front: mix(c, '#1E252D', 0.74), side: mix(c, '#161B21', 0.8), rim: c, glyph: mix(c, '#ffffff', 0.35) });
// a colour token or #rgb as #rrggbb (tokens resolved by the drawing's palette)
const solid = (iso, c) => { const v = iso.col(c); return /^#([0-9a-f]{3}){1,2}$/i.test(v) ? v : GENERIC_COLOR; };

const f2 = v => +v.toFixed(2);
// footprint outline of a shape in grid units, rounded corners sampled
export function footprint(name, [x, y, w, d]) {
  const S = SHAPES[name] ?? SHAPES.box, pts = [];
  if (S.round) {
    const cx = x + w / 2, cy = y + d / 2;
    for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * Math.PI; pts.push([cx + (w / 2) * Math.cos(a), cy + (d / 2) * Math.sin(a)]); }
    return pts;
  }
  // rounded rectangle; a pill has semicircular ends on its long axis
  const r = S.pill ? Math.min(w, d) / 2 : Math.min(S.r ?? 0, w / 2, d / 2);
  const corner = (cx, cy, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 + (i / 6) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  if (r <= 1e-6) return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
  corner(x + w - r, y + r, -Math.PI / 2); corner(x + w - r, y + d - r, 0); corner(x + r, y + d - r, Math.PI / 2); corner(x + r, y + r, Math.PI);
  return pts;
}
const glyphPath = (name, stroke, width) => `<path d="${iconPath(name)}" fill="none" stroke="${stroke}" stroke-width="${f2(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const checkIcon = (icon, where) => {
  if (icon != null && icon !== false && !iconPath(icon)) throw new Error(`${where}: unknown "icon": "${icon}" (${ICON_NAMES.join(', ')})`);
};

// footprint [w, d, h] of a shape node: its "size" or the shape's own, turned by "facing": "x" (engine/scene.mjs sets
// it on the node before placement, so tags, VM layers and marks see the real footprint)
export const shapeSize = ({ shape = 'box', size, facing }) => { const s = size ?? (SHAPES[shape] ?? SHAPES.box).size; return facing === 'x' ? [s[1], s[0], s[2]] : [...s]; };

// ---------- iso: the "shape" primitive (called from Iso.shape) ----------
// { at, size?, shape, color, icon?, edges?, facing?, depth? }: the walls facing the viewer shaded between the front and
// the side colour by their direction, the top, the rim in the component colour and the icon (upright on the front of a
// tower, lying on the top otherwise). "facing": "x" (the mirrored site of a two-site picture) turns the footprint.
export function isoShape(iso, { at = [0, 0, 0], size, shape = 'box', color = GENERIC_COLOR, icon, edges = true, facing, depth, light }) {
  const S = SHAPES[shape];
  if (!S) throw new Error(`shape: unknown "shape": "${shape}" (${SHAPE_NAMES.join(', ')})`);
  checkIcon(icon, 'shape');
  const [x, y, z = 0] = at, [w, d, h] = size ?? shapeSize({ shape, facing }), u = iso.u, c = solid(iso, color), C = bodyColors(c, lightBg(iso), light ?? {});
  const fp = footprint(shape, [x, y, w, d]);
  let walls = '';
  const n = fp.length;
  for (let i = 0; i < n; i++) {
    const p = fp[i], q = fp[(i + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], L = Math.hypot(ex, ey) || 1;
    const nx = ey / L, ny = -ex / L;   // outward normal (x right, y towards the viewer on the floor)
    if (nx + ny <= 1e-6) continue;
    const t = Math.max(0, Math.min(1, nx / (nx + ny))), fill = mix(C.front, C.side, t);
    walls += `<polygon points="${iso.pts([iso.P(p[0], p[1], z + h), iso.P(q[0], q[1], z + h), iso.P(q[0], q[1], z), iso.P(p[0], p[1], z)])}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`;
  }
  const top = fp.map(p => iso.P(p[0], p[1], z + h));
  let out = walls + `<polygon points="${iso.pts(top)}" fill="${C.top}"/>`;
  if (S.round) {   // drum rings: a data store
    for (const k of [1 / 3, 2 / 3]) {
      const ring = fp.filter(p => p[0] + p[1] >= x + w / 2 + y + d / 2 - 1e-6).sort((a, b) => (a[0] - a[1]) - (b[0] - b[1])).map(p => iso.P(p[0], p[1], z + h * k));
      out += `<polyline points="${iso.pts(ring)}" fill="none" stroke="${C.rim}" stroke-width="1.2" opacity="0.45"/>`;
    }
  }
  if (edges) out += `<polygon points="${iso.pts(top)}" fill="none" stroke="${C.rim}" stroke-width="1.6" stroke-linejoin="round" opacity="0.9"/>`;
  if (icon) {
    if (S.icon === 'front' && facing !== 'x') {
      const s = Math.min(w * 0.55, h * 0.4), O = iso.P(x + (w - s) / 2, y + d, z + h * 0.62 + s / 2);
      out += `<g transform="${iso.matrix(O, 'x', '-z')} scale(${f2(s * u / 24)})">${glyphPath(icon, C.glyph, 1.7)}</g>`;
    } else {
      const s = Math.min(w, d) * (S.pill ? 0.62 : 0.5), O = iso.P(x + (w - s) / 2, y + (d - s) / 2, z + h);
      out += `<g transform="${iso.matrix(O, 'x', 'y')} scale(${f2(s * u / 24)})">${glyphPath(icon, C.glyph, 1.7)}</g>`;
    }
  }
  for (const X of [x, x + w]) for (const Y of [y, y + d]) for (const Z of [z, z + h]) iso.P(X, Y, Z);   // picture bounds
  iso.add('object', depth ?? x + w / 2 + y + d / 2 + z, `<g>${out}</g>`);
}

// ---------- 2D: the front of a "generic" device (engine/flat.mjs), W x H px, transparent around the silhouette ----------
export function flatShape(iso, { shape = 'box', color = GENERIC_COLOR, icon }, W, H) {
  checkIcon(icon, '2d: generic device');
  const S = SHAPES[shape] ?? SHAPES.box, c = solid(iso, color), C = bodyColors(c, lightBg(iso));
  const glyph = (cx, cy, s) => (icon ? `<g transform="translate(${f2(cx - s / 2)} ${f2(cy - s / 2)}) scale(${f2(s / 24)})">${glyphPath(icon, C.glyph, 1.8 * 24 / s * 0.9)}</g>` : '');
  const rim = `stroke="${C.rim}" stroke-width="1.4" stroke-opacity="0.9"`;
  if (S.round) {   // drum: elliptic top, body, two rings
    const bw = Math.min(W, H * 1.5), x0 = (W - bw) / 2, ry = H * 0.13;
    const body = `M${f2(x0)},${f2(ry)} L${f2(x0)},${f2(H - ry)} A${f2(bw / 2)},${f2(ry)} 0 0 0 ${f2(x0 + bw)},${f2(H - ry)} L${f2(x0 + bw)},${f2(ry)}`;
    return `<path d="${body}" fill="${C.front}" ${rim}/><ellipse cx="${f2(W / 2)}" cy="${f2(ry)}" rx="${f2(bw / 2)}" ry="${f2(ry)}" fill="${C.top}" ${rim}/>` +
      [0.42, 0.68].map(k => `<path d="M${f2(x0)},${f2(H * k)} A${f2(bw / 2)},${f2(ry)} 0 0 0 ${f2(x0 + bw)},${f2(H * k)}" fill="none" stroke="${C.rim}" stroke-opacity="0.45" stroke-width="1.1"/>`).join('') +
      glyph(W / 2, H * 0.55, H * 0.36);
  }
  let x = 0, w = W, rx = Math.min(8, H * 0.22);
  if (shape === 'tower') { w = Math.min(W, H * 0.78); x = (W - w) / 2; rx = 4; }
  if (S.pill) rx = H / 2;
  const s = Math.min(H * 0.56, w * 0.4);
  const gx = shape === 'tower' ? x + w / 2 : S.pill ? x + H * 0.62 : x + Math.max(rx, 6) + s * 0.62;
  return `<rect x="${f2(x)}" y="0" width="${f2(w)}" height="${f2(H)}" rx="${f2(rx)}" fill="${C.front}" ${rim}/>` +
    (S.pill ? '' : `<rect x="${f2(x + rx * 0.6)}" y="1.5" width="${f2(Math.max(1, w - rx * 1.2))}" height="${f2(Math.max(2, H * 0.08))}" fill="${C.rim}" opacity="0.85"/>`) +
    glyph(gx, shape === 'tower' ? H * 0.42 : H / 2, s);
}
// front width : height of the 2D front of a generic device
export const flatAspect = shape => (SHAPES[shape] ?? SHAPES.box).aspect;

// ---------- rack: the front of a generic component with a height (engine/fronts.mjs, rack item "use": "generic") ----------
// a plain vented panel, a colour bar in the component colour and its icon
export function rackFront(dev, H, U, k, x1, area) {
  const c = k.col(dev.color ?? GENERIC_COLOR);
  let s = k.rect(area, 0.2 * U, 0.16 * U, H - 0.4 * U, c, 0.06 * U);
  const icon = dev.icon && iconPath(dev.icon) ? dev.icon : 'box', is = Math.min(H - 0.36 * U, 0.8 * U);
  s += `<g transform="translate(${f2(area + 0.45 * U)} ${f2((H - is) / 2)}) scale(${f2(is / 24)})">${glyphPath(icon, c, 1.6 * 24 / is * 0.6 + 1).replace('/>', ' opacity="0.9"/>')}</g>`;
  for (let x = area + 1.6 * U; x < x1 - 0.4 * U; x += 0.28 * U) s += k.rect(x, 0.24 * U, 0.1 * U, H - 0.48 * U, '#07090C', 0.05 * U);
  return s;
}
