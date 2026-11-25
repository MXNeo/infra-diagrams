// Stacked levels (Ebenen / Stockwerke), opt-in. A "level" node is a floor slab; nodes with "on": "<level id>"
// stand on it (z local to the floor surface, x/y global as with platforms). A level node with "riser" is a
// vertical shaft between levels. Beam path points may name a level as height ([x, y, "eg"]); a vertical step
// (same x/y, other height) runs the beam up or down, e.g. inside a riser.
// Draw order: every level is a band of its own (glow, floor, shadow, object, overlay), bands are drawn from the
// lowest level up, so an upper slab covers everything below it while zones, lines and floor beams stay with their
// level. Nodes without a level belong to the lowest one. Registers the kinds "level" and "riser" on the engine.
import { Iso, KINDS, color } from './iso.mjs';

KINDS.push('level', 'riser');

const BAND = 5;   // layers per band: glow, floor, shadow, object, overlay
const EPS = 1e-6;
const f2 = v => +v.toFixed(2);

// Vertical shaft piece from z0 to z1. style 'tray': open graphite channel with rungs, the cables inside stay
// visible; 'glass': translucent shaft with lit edges. Back walls and front are added just below and above
// "depth", so vertical beam pieces inside the shaft (same depth) are drawn in between.
Iso.prototype.riser = function ({ at, size = [1.4, 1.4], z0 = 0, z1 = 4, style = 'glass', color: c = '$cyan', fill = '#1E252E', fillOpacity = 1, glassOpacity = 0.14, glow = 0.6, rungs = 1, title, depth }) {
  const [x, y] = at, [w, d] = size, col = this.col(c), u = this.u;
  // corners: 0 back (x, y), 1 right (x + w, y), 2 front (x + w, y + d), 3 left (x, y + d); [bottom, top]
  const XY = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], K = XY.map(([a, b]) => [this.P(a, b, z0), this.P(a, b, z1)]);
  const wall = (i, j) => [K[i][0], K[j][0], K[j][1], K[i][1]];
  const pg = (pts, a) => `<polygon points="${this.pts(pts)}" ${a}/>`;
  const ln = (p, q, a) => `<line x1="${f2(p[0])}" y1="${f2(p[1])}" x2="${f2(q[0])}" y2="${f2(q[1])}" ${a}/>`;
  const lit = (svg, b = 3) => (glow ? `<g opacity="${glow}" filter="url(#${this.blur(b)})">${svg}</g>` : '') + svg;
  const D = depth ?? x + w / 2 + y + d / 2 + z0;
  const top = [0, 1, 2, 3].map(i => K[i][1]), dark = color.shade(this.col(fill), -0.35);
  let back = '', front = '';
  if (style === 'tray') {
    back += pg(wall(3, 0), `fill="${this.lin(K[3][1], K[0][1], this.col(fill), dark)}" opacity="${fillOpacity}"`);
    back += pg(wall(0, 1), `fill="${this.lin(K[0][1], K[1][1], dark, this.col(fill))}" opacity="${fillOpacity}"`);
    back += ln(K[0][0], K[0][1], `stroke="#ffffff" stroke-width="1" opacity="0.18"`);
    // rungs across the open front, "rungs" grid units apart
    for (let z = z0 + rungs / 2; rungs && z < z1 - 0.05; z += rungs) {
      front += `<polyline points="${this.pts([3, 2, 1].map(i => this.P(XY[i][0], XY[i][1], z)))}" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.22"/>`;
    }
    front += lit(`<g stroke="${col}" stroke-width="1.6" stroke-linecap="round">${ln(K[3][0], K[3][1], '')}${ln(K[2][0], K[2][1], '')}${ln(K[1][0], K[1][1], '')}</g>`);
    front += pg(top, `fill="none" stroke="${col}" stroke-width="1.2" opacity="0.7"`);
  } else {
    back += pg(wall(3, 0), `fill="${col}" fill-opacity="${glassOpacity * 0.5}"`) + pg(wall(0, 1), `fill="${col}" fill-opacity="${glassOpacity * 0.35}"`);
    back += `<g stroke="${col}" stroke-width="1" opacity="0.35">${ln(K[0][0], K[0][1], '')}${ln(K[0][0], K[3][0], '')}${ln(K[0][0], K[1][0], '')}</g>`;
    front += pg(wall(3, 2), `fill="${this.lin(K[3][1], K[3][0], col, this.col('$navyDeep'))}" fill-opacity="${glassOpacity}"`);
    front += pg(wall(2, 1), `fill="${this.lin(K[2][1], K[2][0], col, this.col('$navyDeep'))}" fill-opacity="${glassOpacity * 0.7}"`);
    front += lit(`<g stroke="${col}" stroke-width="1.5" stroke-linecap="round" fill="none">${ln(K[3][0], K[3][1], '')}${ln(K[2][0], K[2][1], '')}${ln(K[1][0], K[1][1], '')}${pg(top, '')}</g>`);
  }
  if (title) {
    // runs up beside the front left edge, reading bottom to top
    const t = { size: 0.5, color: col, spacing: 0.1, ...(typeof title === 'string' ? { value: title } : title) }, h = (z1 - z0) * u;
    front += `<g transform="${this.matrix(K[3][1], 'x', '-z')}"><g transform="translate(${f2(-t.size * u * 0.85)} ${f2(h / 2)}) rotate(-90)">${this.textEl(t, 0, 0)}</g></g>`;
  }
  this.add('object', D - 0.05, `<g>${back}</g>`);
  this.add('object', D + 0.05, `<g>${front}</g>`);
};

// default look until a "level" component is approved: graphite slab like a platform, glass riser
const STYLE = {
  slab: { layer: 'floor', size: [16, 9, 0.5], faces: { top: { fill: '#262B32' }, front: { fill: '#181B20' }, side: { fill: '#101215' } }, edges: { color: '#ffffff', opacity: 0.3, outline: true } },
  riser: { size: [1.4, 1.4], cap: 1.4, style: 'glass' },
};

// Converts level and riser nodes, splits beams with vertical steps and hooks the per-level draw order into iso.
export function levels(nodes, iso) {
  if (!nodes.some(n => n.kind === 'level')) return;
  const isRiser = n => n.kind === 'level' && n.params.riser?.at;
  // ---- slabs: at/size default to the previous level, "z" sets only the height
  const L = [];
  let prev;
  for (const n of nodes.filter(n => n.kind === 'level' && !isRiser(n))) {
    const p = n.params, s = p.slab ?? STYLE.slab;
    const at = [...(p.at ?? prev?.at ?? [0, 0, 0])];
    if (p.z != null) at[2] = p.z;
    at[2] ??= 0;
    const sz = p.size ?? prev?.size ?? s.size, size = [sz[0], sz[1], sz[2] ?? s.size?.[2] ?? 0.5];
    prev = { at, size };
    L.push({ n, id: n.id, x: at[0], y: at[1], w: size[0], d: size[1], bottom: at[2], top: at[2] + size[2], p, s });
  }
  L.sort((a, b) => a.bottom - b.bottom);
  L.forEach((l, i) => { l.band = i; });
  const lvl = Object.fromEntries(L.filter(l => l.id).map(l => [l.id, l]));
  const inside = (l, x, y) => l && x > l.x + EPS && x < l.x + l.w - EPS && y > l.y + EPS && y < l.y + l.d - EPS;
  const band = new Map();   // node -> band
  const insert = [];        // [node, replacement nodes]
  for (const l of L) {
    const { n, p, s } = l, plate = p.plate;
    n.kind = 'box';
    n.params = { ...s, layer: 'floor', at: [l.x, l.y, l.bottom], size: [l.w, l.d, l.top - l.bottom], ...(plate ? {} : { title: p.title }) };
    band.set(n, l.band);
    if (plate && p.title != null) {
      // name plate standing upright on the front left of the floor
      const [ix, iy] = plate.inset ?? [0.6, 0.5], h = plate.height ?? 0.95, t = plate.thick ?? 0.25, fs = plate.font ?? 0.5;
      const len = plate.length ?? String(p.title).length * fs * 0.62 + fs * 1.6;
      const box = { faces: plate.faces, edges: plate.edges, at: [l.x + ix, l.y + l.d - iy - t, l.top], size: [len, t, h], title: p.title, titleFace: 'front' };
      box.faces = { ...box.faces, front: { ...box.faces?.front, text: { size: fs, ...box.faces?.front?.text } } };
      const pn = { kind: 'box', params: box };
      band.set(pn, l.band);
      insert.push([n, [n, pn]]);
    }
  }
  // ---- risers: one piece per level band; through a slab only where the shaft lies outside it
  const shafts = [];
  for (const n of nodes.filter(isRiser)) {
    const { riser: r } = n.params, size = r.size ?? STYLE.riser.size, [x, y] = r.at, cx = x + size[0] / 2, cy = y + size[1] / 2;
    const i0 = r.from ? lvl[r.from].band : 0, i1 = r.to ? lvl[r.to].band : L.length - 1;
    const pieces = [];
    for (let i = i0; i <= i1; i++) {
      const z0 = i === i0 || inside(L[i], cx, cy) ? L[i].top : L[i].bottom;
      const z1 = i === i1 ? L[i].top + (r.cap ?? STYLE.riser.cap) : L[i + 1].bottom;
      const { at, from, to, cap, title, ...style } = r;
      const pn = { kind: 'riser', params: { ...style, at: [x, y], size, z0, z1, title: i === i0 ? title : undefined, depth: cx + cy + L[i].top } };
      band.set(pn, i);
      pieces.push(pn);
    }
    shafts.push({ x, y, size, cx, cy });
    insert.push([n, pieces]);
  }
  // ---- beams: level names as heights, vertical steps become upright strips, one piece per band
  const surf = v => (typeof v === 'string' ? (lvl[v] ?? (() => { throw new Error(`beam point: no level "${v}"`); })()).top : v);
  const bandAt = z => L.reduce((b, l, i) => (l.bottom <= z + EPS ? i : b), 0);
  for (const n of nodes.filter(n => n.kind === 'beam')) {
    const p = n.params, path = p.path;
    const vertical = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) < EPS && Math.abs(surf(a[2] ?? 0) - surf(b[2] ?? 0)) > EPS;
    const named = path.some(q => typeof q[2] === 'string'), steps = path.some((q, i) => i && vertical(path[i - 1], q));
    if (!named && !steps) continue;
    if (p.on && !lvl[p.on]) throw new Error('beam with level heights must stand on a level or the ground');
    const base = (p.on ? lvl[p.on].top : 0) + (p.z ?? 0);
    const abs = path.map(q => [q[0], q[1], typeof q[2] === 'string' ? surf(q[2]) : base + (q[2] ?? 0)]);
    // runs of non-vertical segments, separated by vertical ones
    const runs = [[abs[0]]];
    for (let i = 1; i < abs.length; i++) {
      if (vertical(abs[i - 1], abs[i])) runs.push({ v: [abs[i - 1], abs[i]] }, [abs[i]]);
      else runs.at(-1).push(abs[i]);
    }
    const parts = runs.filter(r => r.v || r.length > 1);
    const xy = r => r.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) : 0), 0);
    const len = r => (r.v ? Math.abs(r.v[1][2] - r.v[0][2]) : xy(r)), total = parts.reduce((s, r) => s + len(r), 0) || 1;
    const Lh = parts.filter(r => !r.v).reduce((s, r) => s + xy(r), 0) || 1;
    const stops = (p.colors ?? ['$navy', '$cyan']).map(c => iso.col(c)), [r0, r1] = p.range ?? [0, 1];
    const cAt = t => color.at(stops, r0 + (r1 - r0) * t);
    const labels = [].concat(p.label ?? []), thick = p.thick ?? 0.1, width = p.width ?? 0.4;
    const out = [];
    let s = 0, h = 0;
    parts.forEach((r, k) => {
      const l0 = len(r);
      if (!r.v) {
        // flat piece on the level whose surface it lies on
        const zmin = Math.min(...r.map(q => q[2])), on = [...L].reverse().find(l => l.top <= zmin + EPS);
        const hl = xy(r), own = labels.filter(t => { const at = (t.at ?? 0.5) * Lh; return at >= h - EPS && at < h + hl - EPS; })
          .map(t => ({ ...t, at: ((t.at ?? 0.5) * Lh - h) / hl }));
        const pn = { kind: 'beam', params: { ...p, on: on?.id, z: 0, path: r.map(q => [q[0], q[1], q[2] - (on?.top ?? 0)]), range: [s / total, (s + l0) / total].map(t => r0 + (r1 - r0) * t), arrow: k === parts.length - 1 ? p.arrow : null, label: own } };
        if (!own.length) delete pn.params.label;
        band.set(pn, on?.band ?? 0);
        out.push(pn);
        h += hl;
      } else {
        // upright strip: thin along the direction it came from, beam width across
        const [a, b] = r.v, near = parts[k - 1] ?? parts[k + 1], q0 = near.v ? null : near === parts[k - 1] ? near.at(-2) : near[1];
        const along = q0 && Math.abs(a[0] - q0[0]) >= Math.abs(a[1] - q0[1]);
        const [sx, sy] = along === false ? [width, thick] : [thick, width];
        const lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2]) + thick;
        // cut out slabs the strip passes inside, split the rest at level bottoms
        let segs = [[lo, hi]];
        for (const l of L) if (inside(l, a[0], a[1])) segs = segs.flatMap(([u, v]) => [[u, Math.min(v, l.bottom)], [Math.max(u, l.top), v]]).filter(([u, v]) => v - u > EPS);
        segs = segs.flatMap(([u, v]) => {
          const cuts = L.map(l => l.bottom).filter(z => z > u + EPS && z < v - EPS);
          return [u, ...cuts, v].slice(0, -1).map((z, i, all) => [z, [...all, v][i + 1]]);
        });
        const tz = z => (s + l0 * (b[2] >= a[2] ? (z - a[2]) : (a[2] - z)) / (Math.abs(b[2] - a[2]) || 1)) / total;
        for (const [u, v] of segs) {
          const bi = bandAt(u), cu = cAt(tz(u)), cv = cAt(tz(v)), sh = p.side ?? -0.35;
          const shaft = shafts.find(t => a[0] >= t.x && a[0] <= t.x + t.size[0] && a[1] >= t.y && a[1] <= t.y + t.size[1]);
          // the broad face is the ribbon's top surface turned upright: full colour, the narrow face shaded
          const broad = { fill: { from: cv, to: cu } }, narrow = { fill: { from: color.shade(cv, sh), to: color.shade(cu, sh) } };
          const pn = { kind: 'box', params: {
            at: [a[0] - sx / 2, a[1] - sy / 2, u], size: [sx, sy, v - u],
            faces: { top: { fill: cv }, front: sx < sy ? narrow : broad, side: sx < sy ? broad : narrow },
            ...(shaft ? { depth: shaft.cx + shaft.cy + L[bi].top + (a[0] + a[1] - shaft.cx - shaft.cy) * 0.02 } : {}),
          } };
          band.set(pn, bi);
          out.push(pn);
        }
      }
      s += l0;
    });
    insert.push([n, out]);
  }
  for (const [n, list] of insert) nodes.splice(nodes.indexOf(n), 1, ...list);
  // ---- every other node: band of the node it stands on / belongs to, else the lowest level
  const byId = Object.fromEntries(nodes.filter(n => n.id).map(n => [n.id, n]));
  const bandOf = (n, k = 0) => {
    if (band.has(n)) return band.get(n);
    const t = byId[n.params.on ?? n.params.for ?? n.params.under];
    const b = t && k < 20 ? bandOf(t, k + 1) : 0;
    band.set(n, b);
    // a glow on a level lies on its floor surface
    if (n.kind === 'glow' && t) n.params.z ??= L[b].top;
    return b;
  };
  const byParams = new Map(nodes.map(n => [n.params, bandOf(n)]));
  // iso hook: remember the band of each drawn item, sort bands before layers
  let cur = 0;
  for (const k of KINDS) if (iso[k]) { const f = iso[k].bind(iso); iso[k] = q => { cur = byParams.get(q) ?? cur; f(q); }; }
  const add = iso.add.bind(iso), svg = iso.svg.bind(iso);
  iso.add = (layer, depth, el) => { add(layer, depth, el); iso.items.at(-1).band = cur; };
  iso.svg = o => {
    for (const it of iso.items) {
      if (it.l === 0) { it.l = 1; it.depth = -0.5; }   // glow: on the slab, under zones and lines
      it.l += it.band * BAND;
    }
    return svg(o);
  };
}
