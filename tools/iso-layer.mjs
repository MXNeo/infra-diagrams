// The 3D layout layer of an environment model (docs/iso-layer.md): the optional keys tools/model.mjs toIso honours,
// read in one place, plus the free decorations and the checks. A model without any of them renders exactly as before.
//   layout.iso[id]        per device (or cluster; a member id means its cluster): place, size, emphasis, tag
//   layout.sites[id].iso  per site: move, zone outline, label, platforms, levels
//   layout.isoLinks[key]  per link or relation ("<from>><to>#<type>", or "<from>><to>"): style, route, step marker
//   layout.isoStyle       the whole picture: device scale, gaps, margins, legend corner, framing
//   decorations.iso       free engine nodes (text, caption, span, air gap, line, arrow, zone, legend rows, badge, node, glow),
//                         optionally anchored to model ids like annotations
// Directions are scene axes, the same in every site (mirrored ones too): "right" = +x (to the lower right on screen),
// "left" = -x, "front" = +y (to the lower left), "back" = -y; z is up. Units are floor grid units.

import { podKeyOf } from './iso-arrange.mjs';

export const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v);
const r2 = v => Math.round(v * 100) / 100;
const num = v => typeof v === 'number' && Number.isFinite(v);
const pt = v => Array.isArray(v) && v.length >= 2 && num(v[0]) && num(v[1]);

// compact sizes relative to the component's own box [w, d, h]
export const ISO_SIZES = { full: [1, 1, 1], small: [0.6, 0.6, 0.75], slim: [1, 0.55, 0.6], large: [1.25, 1.25, 1.25] };
// the side keys of "near" and their short forms
export const ISO_SIDES = ['right', 'left', 'front', 'back'];
const SIDE_KEYS = { rightOf: 'right', leftOf: 'left', frontOf: 'front', behind: 'back' };
const DIR = { right: [1, 0], left: [-1, 0], front: [0, 1], back: [0, -1] };

// the keys a link or relation may be styled under (either direction, with or without its type)
// the ends of a link as the model names them: a cluster member where one is named ("fromMember" / "toMember", model.mjs)
export const linkEnds = l => [l.fromMember ?? l.from, l.toMember ?? l.to];
const keysOf = (a, b, t) => [`${a}>${b}#${t}`, `${b}>${a}#${t}`, `${a}>${b}`, `${b}>${a}`];
// the keys a link is found under; a link to a cluster member also under its cluster (not a link inside a cluster)
export const isoLinkKeys = l => [...keysOf(...linkEnds(l), l.type), ...((l.fromMember || l.toMember) && l.from !== l.to ? keysOf(l.from, l.to, l.type) : [])];

// the layer of a normalised model (tools/model.mjs normalise): accessors with the short forms expanded
export function isoLayer(M) {
  const lay = M.layout ?? {}, over = lay.iso ?? {}, sites = lay.sites ?? {}, links = lay.isoLinks ?? {};
  // a member id stands for its cluster
  const memberOf = {};
  for (const d of M.devices) if (d.members.length > 1) for (const m of d.members) memberOf[m.id] = d.id;
  const byDev = {};
  for (const [k, v] of Object.entries(over)) { const id = M.byId[k] ? k : memberOf[k]; if (id && !(id in byDev && M.byId[k] === undefined)) byDev[id] = v; }
  const opt = id => {
    const v = byDev[id];
    if (Array.isArray(v)) return { at: v };
    if (!isObj(v)) return {};
    const o = { ...v };
    for (const [k, side] of Object.entries(SIDE_KEYS)) if (typeof o[k] === 'string' && o.near == null) { o.near = o[k]; o.side = side; }
    return o;
  };
  const pos = id => { const a = opt(id).at; return pt(a) ? a : null; };
  const site = id => {
    const v = sites[id]?.iso;
    if (!isObj(v)) return {};
    const zone = Array.isArray(v.zone) && v.zone.length >= 3 && v.zone.every(pt) ? v.zone : null;
    return { ...v, zone, grow: isObj(v.zone) ? v.zone.grow : v.grow };
  };
  const siteMove = id => { const v = sites[id]?.iso; return pt(v) ? v : isObj(v) && pt(v.move) ? v.move : [0, 0]; };
  const link = l => { for (const k of isoLinkKeys(l)) if (isObj(links[k])) return links[k]; return {}; };
  return { opt, pos, site, siteMove, link, memberOf, style: isObj(lay.isoStyle) ? lay.isoStyle : {}, decorations: Array.isArray(M.decorations?.iso) ? M.decorations.iso : [] };
}

// overrides that no longer apply (a device, site, platform or level member, link or anchor that is gone), so the CLI
// warns and an editor can offer to drop them. Never an error.
export function isoLayoutIssues(M) {
  const out = [], lay = M.layout ?? {}, memberOf = {};
  for (const d of M.devices) if (d.members.length > 1) for (const m of d.members) memberOf[m.id] = d.id;
  const dev = id => !!(M.byId[id] || memberOf[id]);
  const devOf = id => M.byId[id] ?? M.byId[memberOf[id]];
  for (const [id, v] of Object.entries(lay.iso ?? {})) {
    if (!dev(id)) { out.push({ kind: 'device', key: id, text: `3D layout of "${id}": no such device any more` }); continue; }
    if (!isObj(v)) continue;
    for (const k of ['near', ...Object.keys(SIDE_KEYS)]) if (typeof v[k] === 'string' && !dev(v[k])) out.push({ kind: 'ref', key: id, ref: k, text: `3D layout of "${id}": "${k}": "${v[k]}" is no device any more (automatic place used)` });
    for (const m of Array.isArray(v.row) ? v.row : []) if (!dev(m)) out.push({ kind: 'row', key: id, member: m, text: `3D layout of "${id}": row member "${m}" is no device any more` });
    // "platform": false, a pod id of its site (pods; quietly ignored in another arrangement) or an own platform id of its site
    if ('platform' in v && v.platform !== false && v.platform != null) {
      const s = devOf(id).site, so = isObj(lay.sites?.[s]?.iso) ? lay.sites[s].iso : {};
      const own = (Array.isArray(so.platforms) ? so.platforms : []).some(p => isObj(p) && p.id === v.platform && !podKeyOf(s, p.id));
      if (typeof v.platform !== 'string' || s == null || !(podKeyOf(s, v.platform) || own)) out.push({ kind: 'platform-ref', key: id, ref: 'platform',
        text: `3D layout of "${id}": "platform": ${JSON.stringify(v.platform)} is no platform of ${s == null ? 'a site' : `site "${s}"`} any more (ignored)` });
    }
  }
  for (const [id, v] of Object.entries(lay.sites ?? {})) {
    if (!M.sites.some(s => s.id === id)) { if (v?.iso != null) out.push({ kind: 'site', key: id, text: `3D layout of site "${id}": no such site any more` }); continue; }
    const so = isObj(v?.iso) ? v.iso : {};
    for (const [list, what] of [[so.platforms, 'platform'], [so.levels, 'level']]) {
      for (const pf of Array.isArray(list) ? list : []) for (const m of pf.members ?? []) {
        if (!dev(m) || devOf(m).site !== id) out.push({ kind: what, key: id, member: m, text: `3D ${what} "${pf.title ?? pf.id ?? ''}" of site "${id}": "${m}" is not a device of that site any more` });
      }
    }
  }
  const all = [...M.links, ...M.relations];
  for (const k of Object.keys(lay.isoLinks ?? {})) if (!all.some(l => isoLinkKeys(l).includes(k))) out.push({ kind: 'link', key: k, text: `3D style of link "${k}": no such link or relation any more` });
  const anchors = d => [d.on, d.near, ...(Array.isArray(d.between) ? d.between : []), ...(Array.isArray(d.around) ? d.around : []),
    ...[d.from, d.to].filter(v => typeof v === 'string')].filter(v => typeof v === 'string');
  for (const d of Array.isArray(M.decorations?.iso) ? M.decorations.iso : []) {
    for (const a of anchors(d)) {
      const id = a.split(':')[0] === 'site' ? a.split(':').slice(0, 2).join(':') : a.split(':')[0];
      const ok = id.startsWith('site:') ? M.sites.some(s => s.id === id.slice(5)) : dev(id);
      if (!ok) { out.push({ kind: 'decoration', key: String(d.id ?? ''), ref: a, text: `3D decoration "${d.id ?? d.type}": anchor "${a}" is not in the model any more (skipped)` }); break; }
    }
  }
  return out;
}

// "glow" value -> glow node params (as engine/scene.mjs glowOf, without importing the engine)
// "strength" on one glow is its own factor against the picture's glow strength (engine "gain")
export const glowSpec = v => (v === true ? {} : typeof v === 'string' ? (/^[#$]/.test(v) ? { color: v } : { tone: v }) : isObj(v) ? ownGain(v) : {});
const ownGain = ({ strength, ...v }) => (num(strength) ? { ...v, gain: strength } : v);
// layout.isoStyle.glow: the glow settings of the whole 3D picture ({ strength, scale } or a number = strength), written
// into the scene as its "components": { "glow": … } (over the design's: classic 0.45, hypermodern 1); strength 0..1.5
export function isoGlowStyle(st) {
  const g = num(st) ? { strength: st } : isObj(st) ? st : null;
  if (!g) return null;
  const out = {};
  if (num(g.strength)) out.strength = Math.max(0, Math.min(1.5, g.strength));
  if (num(g.scale) && g.scale > 0) out.scale = g.scale;
  return Object.keys(out).length ? out : null;
}
// beam colours from a link type colour: a dark start, the colour at the end
export const beamColors = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? ['#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.45).toString(16).padStart(2, '0')).join(''), c] : ['$navy', c ?? '$cyan']);

// the box size of a device in 3D from its own size s ([w, d, h]) and its layer entry o (style: layout.isoStyle)
export function isoBoxSize(s, o, style) {
  if (Array.isArray(o.size) && o.size.length === 3 && o.size.every(num)) return o.size;
  let k = [1, 1, 1];
  if (typeof o.size === 'string' && ISO_SIZES[o.size]) k = ISO_SIZES[o.size];
  else if (num(o.scale)) k = [o.scale, o.scale, o.scale];
  else if (o.hero) k = ISO_SIZES.large;
  else if (num(style.scale)) k = [style.scale, style.scale, style.scale];
  let out = k.every(v => v === 1) ? s : s.map((v, i) => r2(v * k[i]));
  if (num(o.height) && o.height > 0) out = [out[0], out[1], o.height];
  return out;
}

// polygon edge facing a side ("front" | "back" | "left" | "right"): the edge whose outward normal points most that way
// (the longer one of two equally good ones); a number is the edge index itself
export function sideEdge(poly, side) {
  if (num(side)) return Math.max(0, Math.min(poly.length - 1, Math.round(side)));
  const want = DIR[side];
  if (!want) return null;
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
  let best = 0, bs = -Infinity;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if ((m[0] - cx) * n[0] + (m[1] - cy) * n[1] < 0) n = [-n[0], -n[1]];
    const s = n[0] * want[0] + n[1] * want[1] + len * 1e-4;
    if (s > bs + 1e-9) { bs = s; best = i; }
  });
  return best;
}
// the label "offset" sign of an edge: engine labels sit at the edge normal [-d1, d0] times offset; returns the offset
// that puts the label outside the polygon at distance k
export function outsideOffset(poly, i, k) {
  const a = poly[i], b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return (m[0] - cx) * n[0] + (m[1] - cy) * n[1] > 0 ? k : -k;
}

// ---------- decorations.iso: free nodes, anchored to model ids ----------
// ctx: { rect: { id: { x, y, w, d, h, z } } (blocks and clouds, clouds with point: true), zone: { siteId: poly },
//        memberOf, paths: [{ from, to, path }] (drawn links), warn(text) }
// A point is [x, y] | "<id>" (centre of its floor footprint) | "<id>:<side>[:t]" (a point on that edge, t 0..1) |
// "site:<id>[:<side>[:t]]" (the site zone's bounding box). "offset": [dx, dy] shifts the result.
export function decorationNodes(list, ctx) {
  const nodes = [], items = [];
  const box = id => {
    if (typeof id !== 'string') return null;
    if (id.startsWith('site:')) { const p = ctx.zone[id.slice(5)]; if (!p) return null; const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), h: 0, z: 0, site: true }; }
    return ctx.rect[id] ?? ctx.rect[ctx.memberOf[id]] ?? null;
  };
  const split = s => { const p = s.split(':'); return p[0] === 'site' ? [p.slice(0, 2).join(':'), p[2], p[3]] : [p[0], p[1], p[2]]; };
  const edgePoint = (R, side, t = 0.5) => ({ front: [R.x + R.w * t, R.y + R.d], back: [R.x + R.w * t, R.y], right: [R.x + R.w, R.y + R.d * t], left: [R.x, R.y + R.d * t], center: [R.x + R.w / 2, R.y + R.d / 2] }[side ?? 'center']);
  const point = v => {
    if (pt(v)) return [v[0], v[1]];
    if (typeof v !== 'string') return null;
    const [id, side, t] = split(v), R = box(id);
    if (!R) return null;
    const p = edgePoint(R, side, t == null ? 0.5 : +t);
    return p && p.every(num) ? p : null;
  };
  const shift = (p, o) => (pt(o) ? [p[0] + o[0], p[1] + o[1]] : p);
  const P = p => p.map(r2);
  // screen x of a floor direction: text reads left to right
  const readable = d => ((d[0] - d[1]) < -1e-9 ? [-d[0], -d[1]] : d);
  const dirOf = v => (v === 'y' ? [0, 1] : v === 'x' || v == null ? [1, 0] : pt(v) ? v : [1, 0]);
  for (const [i, a] of list.entries()) {
    if (!isObj(a)) continue;
    const id = `deco:${a.id ?? i + 1}`, skip = why => ctx.warn(`3D decoration "${a.id ?? a.type ?? i + 1}": ${why} (skipped)`);
    const anchorOf = (fallbackSide, t0 = 0.5) => {
      if (pt(a.at)) return shift(a.at, a.offset);
      if (a.on == null) return null;
      const R = box(a.on);
      if (!R) return null;
      const side = a.side ?? fallbackSide, k = a.gap ?? 1;
      const p = edgePoint(R, side === 'center' ? 'center' : side, typeof a.along === 'number' ? a.along : t0) ?? edgePoint(R, 'center');
      const out = side === 'center' || !DIR[side] ? p : [p[0] + DIR[side][0] * k, p[1] + DIR[side][1] * k];
      return shift(out, a.offset);
    };
    const type = a.type;
    if (type === 'text' || type === 'caption') {
      const p = anchorOf(type === 'caption' ? 'front' : 'center', type === 'caption' ? 0.3 : 0.5);
      if (!p) { skip(a.on != null ? `anchor "${a.on}" not in the 3D view` : 'needs "at" or "on"'); continue; }
      const z = num(a.at?.[2]) ? a.at[2] : num(a.z) ? a.z : 0;
      nodes.push({ kind: 'text', id, at: [...P(p), z], dir: readable(dirOf(a.dir)), value: String(a.text ?? ''), size: a.size ?? (type === 'caption' ? 0.6 : 0.75),
        color: a.color ?? (type === 'caption' ? '$textMuted' : '$text'), ...(a.opacity != null ? { opacity: a.opacity } : type === 'text' ? { opacity: 0.9 } : {}),
        ...(a.italic ?? type === 'caption' ? { italic: true } : {}), ...(a.weight ? { weight: a.weight } : {}), ...(a.spacing ? { spacing: a.spacing } : {}) });
    } else if (type === 'span') {
      let f = point(a.from), t = point(a.to);
      if (!f || !t) { skip('"from" / "to" not found'); continue; }
      f = shift(f, a.offset); t = shift(t, a.offset);
      if (Math.hypot(t[0] - f[0], t[1] - f[1]) < 1) { skip('"from" and "to" are less than 1 apart'); continue; }
      // width, label size, colours: the span primitive's own keys (catalog.md); a thinner one: "width": 0.6
      nodes.push({ use: 'span', id, from: P(f), to: P(t), ...(a.label != null ? { label: a.label } : {}), ...Object.fromEntries(['color', 'colors', 'width', 'size', 'glow', 'style'].filter(k => a[k] != null).map(k => [k, a[k]])) });
    } else if (type === 'airgap') {
      // two short bars across the connection between two blocks (or at "at" across "dir"), and its label
      let m, u;
      if (Array.isArray(a.between) && a.between.length === 2) {
        const A = box(a.between[0]), B = box(a.between[1]);
        if (!A || !B) { skip('"between" not found'); continue; }
        const hit = (ctx.paths ?? []).find(q => [q.from, q.to].sort().join('|') === [a.between[0], a.between[1]].map(x => ctx.memberOf[x] ?? x).sort().join('|'));
        if (hit && hit.path.length >= 2) {
          let b = 0;
          for (let j = 1; j < hit.path.length - 1; j++) if (Math.hypot(hit.path[j + 1][0] - hit.path[j][0], hit.path[j + 1][1] - hit.path[j][1]) > Math.hypot(hit.path[b + 1][0] - hit.path[b][0], hit.path[b + 1][1] - hit.path[b][1])) b = j;
          const p = hit.path[b], q = hit.path[b + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
        } else {
          const ca = [A.x + A.w / 2, A.y + A.d / 2], cb = [B.x + B.w / 2, B.y + B.d / 2], L = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) || 1;
          u = [(cb[0] - ca[0]) / L, (cb[1] - ca[1]) / L];
          // the middle of the gap between the two footprints along the centre line
          const exit = (R, c, s) => { let t = 0; while (t < L && c[0] + u[0] * s * t > R.x - 1e-9 && c[0] + u[0] * s * t < R.x + R.w + 1e-9 && c[1] + u[1] * s * t > R.y - 1e-9 && c[1] + u[1] * s * t < R.y + R.d + 1e-9) t += 0.05; return t; };
          const ta = exit(A, ca, 1), tb = L - exit(B, cb, -1);
          m = [ca[0] + u[0] * (ta + tb) / 2, ca[1] + u[1] * (ta + tb) / 2];
        }
      } else if (pt(a.at)) { m = [a.at[0], a.at[1]]; u = dirOf(a.dir); const L = Math.hypot(u[0], u[1]) || 1; u = [u[0] / L, u[1] / L]; }
      else { skip('needs "between": [a, b] or "at"'); continue; }
      m = shift(m, a.offset);
      const n = [-u[1], u[0]], len = a.length ?? 3, c = a.color ?? '#F04A4A', k = a.spacing ?? 0.45;
      for (const s of [-1, 1]) nodes.push({ kind: 'line', id: `${id}:${s < 0 ? 'a' : 'b'}`, path: [P([m[0] + u[0] * k * s + n[0] * len / 2, m[1] + u[1] * k * s + n[1] * len / 2]), P([m[0] + u[0] * k * s - n[0] * len / 2, m[1] + u[1] * k * s - n[1] * len / 2])], stroke: c, width: a.width ?? 3 });
      if (a.label !== false) {
        const nn = (n[0] - n[1]) * 1 >= 0 ? n : [-n[0], -n[1]], o = len / 2 + 1.2;
        nodes.push({ kind: 'text', id, at: [...P([m[0] + nn[0] * o, m[1] + nn[1] * o]), 0], dir: readable(n), value: String(a.label ?? 'AIR GAP'), size: a.size ?? 0.8, color: c, spacing: 0.08 });
      }
      if (a.legend) items.push({ swatch: 'line', color: c, text: String(a.legend) });
    } else if (type === 'line' || type === 'arrow') {
      const path = (Array.isArray(a.path) ? a.path : [a.from, a.to]).map(point);
      if (path.length < 2 || path.some(p => !p)) { skip('"path" (or "from" / "to") not found'); continue; }
      const q = path.map(p => P(shift(p, a.offset))), c = a.color ?? '$accent';
      if (type === 'arrow') {
        const p0 = q.at(-2), p1 = q.at(-1), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, d = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L], nn = [-d[1], d[0]], kk = Math.min(1.2, L / 3);
        const wing = s => P([p1[0] - d[0] * kk + nn[0] * kk * 0.6 * s, p1[1] - d[1] * kk + nn[1] * kk * 0.6 * s]);
        q.push(wing(1), p1, wing(-1));
      }
      nodes.push({ kind: 'line', id, path: q, stroke: c, width: a.width ?? 3, ...(a.dash ? { dash: a.dash } : {}) });
      if (a.legend) items.push({ swatch: 'line', color: c, ...(a.dash ? { dash: a.dash } : {}), text: String(a.legend) });
    } else if (type === 'zone') {
      let poly = Array.isArray(a.poly) && a.poly.length >= 3 && a.poly.every(pt) ? a.poly : null;
      if (!poly && Array.isArray(a.around) && a.around.length) {
        const rs = a.around.map(box);
        if (rs.some(r => !r)) { skip('"around" not found'); continue; }
        const pad = a.pad ?? 1.5, x0 = Math.min(...rs.map(r => r.x)) - pad, y0 = Math.min(...rs.map(r => r.y)) - pad, x1 = Math.max(...rs.map(r => r.x + r.w)) + pad, y1 = Math.max(...rs.map(r => r.y + r.d)) + pad;
        poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(P);
      }
      if (!poly) { skip('needs "poly" or "around"'); continue; }
      const c = a.color ?? '$accent', lab = a.label == null ? null : isObj(a.label) ? a.label : { text: String(a.label) };
      const edge = lab ? sideEdge(poly, lab.edge ?? 'front') : 0;
      nodes.push({ use: 'zone', id, poly, fill: a.fill ?? null, ...(a.fill ? { fillOpacity: a.fillOpacity ?? 0.08 } : {}), stroke: c, width: a.width ?? 2, dash: a.dash ?? [6, 6], ...(a.opacity != null ? { opacity: a.opacity } : { opacity: 0.85 }),
        label: lab ? [{ text: lab.text, edge, at: lab.at ?? 0.5, offset: lab.offset ?? outsideOffset(poly, edge, 0.7), size: lab.size ?? 0.5, color: lab.color ?? c }] : [] });
    } else if (type === 'legend') {
      for (const it of Array.isArray(a.items) ? a.items : []) if (isObj(it) && it.text != null) items.push(it);
    } else if (type === 'badge') {
      const p = anchorOf('center');
      if (!p) { skip(a.on != null ? `anchor "${a.on}" not in the 3D view` : 'needs "at" or "on"'); continue; }
      const R = a.on != null ? box(a.on) : null, z = num(a.z) ? a.z : R && !pt(a.at) ? (R.z ?? 0) + (R.h ?? 0) + 1 : 1.4;
      nodes.push({ use: 'badge', id, at: [...P(p), r2(z)], n: String(a.n ?? '1'), ...(a.legend ? { legend: String(a.legend) } : {}) });
    } else if (type === 'node') {
      if (!isObj(a.node) || !(a.node.use || a.node.kind)) { skip('"node" needs "use" or "kind"'); continue; }
      const n = { ...a.node, id: a.node.id ?? id };
      if (a.near != null) {
        const R = box(a.near);
        if (!R) { skip(`"near": "${a.near}" not in the 3D view`); continue; }
        const at = Array.isArray(n.at) ? n.at : [0, 0, 0];
        n.at = [r2(R.x + (at[0] ?? 0)), r2(R.y + (at[1] ?? 0)), ...(at.length > 2 ? [at[2]] : [])];
      }
      nodes.push(n);
    } else if (type === 'glow') {
      // a free soft light lying on the surface under it (the floor, or the platform there; under the objects, so it can
      // lie under a device) in every design: "at" [x, y], or "on" / "under" a device (the centre of its footprint, sized
      // to it; "offset" moves it from there); "rx" / "ry" (or "size": [w, d]) in grid units; "colors": one or two (tone
      // names, "#hex", "$role"; two = a gradient, the first on the left), "angle" (degrees, the direction of that
      // gradient on screen), "strength" (this glow against the others, 1 = the same), "blend", "opacity", "blur"
      const on = a.on ?? a.under, R = on != null ? box(on) : null;
      const p = pt(a.at) ? shift(a.at, a.offset) : R ? shift([R.x + R.w / 2, R.y + R.d / 2], a.offset) : null;
      if (!p) { skip(on != null ? `anchor "${on}" not in the 3D view` : 'needs "at" or "on"'); continue; }
      const sz = pt(a.size) ? [a.size[0] / 2, a.size[1] / 2] : num(a.size) ? [a.size / 2, a.size / 2] : null;
      const rx = num(a.rx) ? a.rx : sz ? sz[0] : R ? R.w * 1.1 : 3, ry = num(a.ry) ? a.ry : sz ? sz[1] : R ? R.d * 1.1 : 2;
      const cs = Array.isArray(a.colors) ? a.colors : [a.colors ?? a.color ?? a.tone].filter(v => typeof v === 'string');
      // height: the device's base right under it; otherwise the engine finds the platform under the point (or the floor)
      const z = num(a.z) ? a.z : R && !pt(a.at) && !pt(a.offset) ? R.z ?? 0 : null;
      nodes.push({ use: 'glow', id, at: P(p), ...(z != null ? { z: r2(z) } : {}), layer: 'floor', r: [r2(rx), r2(ry)], ...(cs.length ? { colors: cs } : {}),
        ...(num(a.strength) ? { gain: a.strength } : {}), ...Object.fromEntries(['angle', 'blend', 'opacity', 'blur'].filter(k => num(a[k])).map(k => [k, a[k]])) });
    } else skip(`unknown type "${type}" (text, caption, span, airgap, line, arrow, zone, legend, badge, node, glow)`);
  }
  return { nodes, items };
}

// ---------- relation arcs that would cross a device on screen ----------
// The engine draws an arc in the vertical plane over the floor line between its two ends (engine/iso.mjs arc). Picks
// the height among a few candidates whose screen curve crosses the fewest box silhouettes (the two end boxes excluded);
// null keeps the engine's default height (also when nothing is crossed).
const C = Math.cos(Math.PI / 6), S = 0.5;
const scr = (x, y, z) => [(x - y) * C, (x + y) * S - z];
function silhouette(R) {
  const z0 = R.z ?? 0, z1 = z0 + (R.h ?? 1), c = [[R.x, R.y], [R.x + R.w, R.y], [R.x + R.w, R.y + R.d], [R.x, R.y + R.d]];
  const pts = [...c.map(([x, y]) => scr(x, y, z0)), ...c.map(([x, y]) => scr(x, y, z1))];
  // convex hull (monotone chain)
  const p = pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = l => { const h = []; for (const q of l) { while (h.length >= 2 && cross(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } return h.slice(0, -1); };
  return [...half(p), ...half([...p].reverse())];
}
const inside = (poly, q) => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], c = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); if (c < 0) return false; s++; }
  return s > 0;
};
// labels: the label boxes of the arcs placed before ({ x0, y0, x1, y1 } in screen grid units); a candidate whose apex
// label would cover one counts as two crossings. Returns { height: null | H, label: its label box }.
export function arcHeight(from, to, boxes, labels = [], text = '') {
  const [x0, y0, z0] = from, [x1, y1, z1] = to, len = Math.hypot(x1 - x0, y1 - y0);
  const H0 = Math.max(z0, z1) + Math.min(20, Math.max(4, len * 0.45));
  const hulls = boxes.map(silhouette), lw = String(text).length * 0.23 + 0.7;
  const labelAt = H => { const c = scr((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2 + (H - (z0 + z1) / 2)); return { x0: c[0] - lw / 2, x1: c[0] + lw / 2, y0: c[1] - 0.55, y1: c[1] + 0.55 }; };
  const crossings = H => {
    let n = 0;
    for (const h of hulls) {
      let hit = false;
      for (let i = 4; i <= 60 && !hit; i++) {
        const t = i / 64, zb = z0 + (z1 - z0) * t;
        if (inside(h, scr(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, zb + (H - (z0 + z1) / 2) * Math.sin(Math.PI * t)))) hit = true;
      }
      if (hit) n++;
    }
    const L = labelAt(H);
    for (const o of labels) if (L.x0 < o.x1 && o.x0 < L.x1 && L.y0 < o.y1 && o.y0 < L.y1) n += 2;
    return n;
  };
  const c0 = crossings(H0);
  let best = { H: H0, c: c0 };
  if (c0) for (const k of [0.85, 1.15, 0.7, 1.3, 0.55]) {
    const H = r2(Math.max(Math.max(z0, z1) + 2.5, H0 * k)), c = crossings(H);
    if (c < best.c) best = { H, c };
  }
  return { height: best.H === H0 ? null : best.H, label: labelAt(best.H) };
}

// ---------- legend corner ----------
// How much of a legend card would cover the drawing in each corner of the picture: zones (their inside) count once,
// boxes twice. zones: polygons, boxes: { x, y, w, d, h, z }, rows: legend rows (estimated), unit: px per grid unit.
// paths: drawn floor paths (links), a card on one counts like a box. Returns the corners best first with the share of the card that covers something (0 = free).
export function legendCorners(zones, boxes, rows, { unit = 40, font = 24, pad = 24, margin = 24, longest = 22, paths = [] } = {}) {
  const segs = paths.flatMap(p => p.slice(1).map((q, i) => [scr(p[i][0], p[i][1], 0).map(v => v * unit), scr(q[0], q[1], 0).map(v => v * unit)]));
  const nearSeg = q => segs.some(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)); return Math.hypot(a[0] + dx * k - q[0], a[1] + dy * k - q[1]) < font * 0.8; });
  const polys = [...zones.map(p => ({ p: p.map(([x, y]) => scr(x, y, 0).map(v => v * unit)), k: 1 })), ...boxes.map(b => ({ p: silhouette(b).map(q => q.map(v => v * unit)), k: 2 }))];
  if (!polys.length) return [];
  const all = polys.flatMap(o => o.p), X0 = Math.min(...all.map(q => q[0])) - pad, X1 = Math.max(...all.map(q => q[0])) + pad, Y0 = Math.min(...all.map(q => q[1])) - pad, Y1 = Math.max(...all.map(q => q[1])) + pad;
  const h = font * 2.2 + rows * font * 1.9 + font * 0.6, w = font * 2.2 + font * 2.6 + font * 0.8 + longest * font * 0.5 * 0.62;
  const inPoly = (poly, q) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const out = [];
  for (const corner of ['bottom-left', 'top-left', 'top-right', 'bottom-right']) {
    const left = corner.endsWith('left') ? X0 + margin : X1 - margin - w, top = corner.startsWith('top') ? Y0 + margin : Y1 - margin - h;
    let hit = 0, n = 0;
    for (let i = 0; i <= 11; i++) for (let j = 0; j <= 7; j++) {
      const q = [left + w * i / 11, top + h * j / 7];
      n += 2; hit += Math.min(2, polys.reduce((s, o) => s + (inPoly(o.p, q) ? o.k : 0), 0) + (nearSeg(q) ? 2 : 0));
    }
    out.push({ corner, covered: r2(hit / n) });
  }
  return out.sort((a, b) => a.covered - b.covered);
}
