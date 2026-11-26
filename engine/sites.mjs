// Site templates: describe a site once and place it again as a mirror image or a copy, so that several sites always
// have the same structure (iso and 2D).
//   { "kind": "site", "id": "A", "nodes": [ ... ] }                       the template, drawn as it is
//   { "kind": "site", "id": "B", "from": "A", "mode": "mirror" }          next to it, layout mirrored (default)
//   { "kind": "site", "id": "B", "from": "A", "mode": "symmetric" }       iso: strictly symmetric picture (2 sites)
//   { "kind": "site", "id": "C", "from": "A", "mode": "copy" }            same orientation, shifted
// Options of a placed site: "gap" (grid units between the two halves; iso 8, 2D 12), "axis" (iso mirror: the line
// x = axis; iso symmetric: the line x - y = axis; 2D: the vertical line x = axis), "offset": [dx, dy] (copy),
// "rename": { "A": "B" } (default: the site ids, upper and lower case), "omit": [ids of the template left out],
// "add": [nodes for this site only, as they are],
// "keepOrder": true (2D mirror: devices in a row keep their order).
// Ids of the copy: the renamed id when renaming changes it (fw-A -> fw-B, esx-a-01 -> esx-b-01), else "<id>-<site>".
// References (for, under, on, from, to, via, path anchors, "id" coordinates) follow the new ids; titles, labels and
// texts get the renaming as whole words ("Site A" -> "Site B").
// Iso "mirror" (default): the sites stand side by side along x as in any iso scene; the layout of the placed site is
// mirrored across the line between them, so every part has the same place (inner stays inner). Iso "symmetric": a
// true mirror image of the picture around a vertical screen line, boxes turn ("facing"). Chains work: C from B with
// "mirror" gives A's orientation again, next to B. 2D ("mirror" and "symmetric" alike): left <-> right, link sides and zone label
// corners swap; devices side by side in a group ("layout": "row") are reversed so that their links mirror as well
// ("keepOrder": true keeps them).

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const clone = v => JSON.parse(JSON.stringify(v));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// whole-word replacement: "A" in "Site A", "fw-A", "esx-a-01" (lower-case key), not in "Area"
function renamer(map) {
  const keys = Object.keys(map).filter(k => k !== map[k]).sort((a, b) => b.length - a.length);
  if (!keys.length) return s => s;
  const re = new RegExp(`(?<![A-Za-z0-9])(${keys.map(esc).join('|')})(?![A-Za-z0-9])`, 'g');
  return s => (typeof s === 'string' ? s.replace(re, k => map[k]) : s);
}

const TEXT_KEYS = ['title', 'sub', 'label', 'text', 'bondLabel'];

export function expandSites(scene, info) {
  if (!Array.isArray(scene.nodes) || !scene.nodes.some(n => n?.kind === 'site')) return scene;
  const flat = scene.view === '2d';
  const sites = {};
  const out = [];
  for (const n of scene.nodes) {
    if (n?.kind !== 'site') { out.push(n); continue; }
    if (n.id == null) throw new Error('site: needs an "id" (e.g. "A")');
    if (sites[n.id]) throw new Error(`site "${n.id}" is defined twice`);
    if (n.from == null) {
      if (!Array.isArray(n.nodes)) throw new Error(`site "${n.id}": needs "nodes" (the template) or "from" (the site it repeats)`);
      sites[n.id] = n.nodes;
      out.push(...n.nodes);
      continue;
    }
    const src = sites[n.from];
    if (!src) throw new Error(`site "${n.id}": "from": "${n.from}" is not a site defined before it (${Object.keys(sites).join(', ') || 'none'})`);
    const mode = n.mode ?? 'mirror';
    if (!['mirror', 'symmetric', 'copy'].includes(mode)) throw new Error(`site "${n.id}": "mode": "mirror", "symmetric" or "copy", not "${mode}"`);
    const omit = new Set(n.omit ?? []);
    const base = src.filter(m => !(m?.id != null && omit.has(m.id)));
    const placed = (flat ? place2d : placeIso)(base, { ...n, mode }, info, String(n.from), String(n.id));
    sites[n.id] = placed;
    out.push(...placed, ...(n.add ?? []));
  }
  return { ...scene, nodes: out };
}

// ---------- ids and texts ----------
function retag(nodes, n, from, to) {
  const rn = renamer(n.rename ?? { [from]: to, [from.toLowerCase()]: to.toLowerCase(), [from.toUpperCase()]: to.toUpperCase() });
  const ids = new Map();
  const collect = list => list.forEach(m => {
    if (!isObj(m)) return;
    if (m.id != null) { const r = rn(String(m.id)); ids.set(String(m.id), r !== String(m.id) ? r : `${m.id}-${to}`); }
    if (Array.isArray(m.devices)) collect(m.devices);
  });
  collect(nodes);
  const ref = v => (typeof v === 'string' ? (([id, ...rest]) => [ids.get(id) ?? id, ...rest].join(':'))(v.split(':')) : v);
  const text = v => (typeof v === 'string' ? rn(v) : Array.isArray(v) ? v.map(text) : isObj(v) ? { ...v, ...(v.text != null ? { text: rn(v.text) } : {}) } : v);
  const walk = m => {
    if (!isObj(m)) return m;
    const o = { ...m };
    if (o.id != null) o.id = ids.get(String(o.id));
    for (const k of ['for', 'on', 'from', 'to']) if (typeof o[k] === 'string') o[k] = ref(o[k]);
    if (o.under != null) o.under = Array.isArray(o.under) ? o.under.map(ref) : ref(o.under);
    if (Array.isArray(o.on)) o.on = o.on.map(ref);   // VM layer on several hosts, and the host of each VM
    if (Array.isArray(o.vms)) o.vms = o.vms.map(v => (typeof v === 'string' ? rn(v) : isObj(v) ? { ...v, ...(typeof v.label === 'string' ? { label: rn(v.label) } : {}), ...(typeof v.on === 'string' ? { on: ref(v.on) } : {}) } : v));
    if (Array.isArray(o.path)) o.path = o.path.map(ref);
    if (Array.isArray(o.at)) o.at = o.at.map(v => (typeof v === 'string' ? ref(v) : v));
    if (Array.isArray(o.via)) o.via = o.via.map(p => (Array.isArray(p) ? p.map(v => (typeof v === 'string' ? ref(v) : v)) : p));
    for (const k of TEXT_KEYS) if (o[k] != null) o[k] = text(o[k]);
    if (Array.isArray(o.devices)) o.devices = o.devices.map(walk);
    return o;
  };
  return nodes.map(walk);
}

// ---------- iso ----------
// info(node) -> { box: bool, size: [w, d, h] } for "use"/"kind" nodes (from the component library)
// mode "mirror" (default): the site stands next to the template along x and its layout is mirrored across the line
//   between them (grid x = axis): x -> 2 * axis - x, y stays. Fronts keep facing +y, the sites run diagonally
//   through the picture like any iso scene, and every part keeps its place (servers in the middle stay in the
//   middle, backup on the inner side is on the inner side of both). Edge anchors swap left <-> right.
// mode "symmetric": a true mirror image of the picture around a vertical screen line (grid x - y = axis): boxes turn
//   ("facing"), edge anchors swap front <-> right and back <-> left. Strictly symmetric, for two sites.
// mode "copy": shifted along x (or by "offset"), same orientation.
function placeIso(nodes, n, info, from, to) {
  const pts = [];
  const foot = (m, I) => { const [w, d] = I.box ? m.size ?? I.size ?? [1, 1] : [0, 0]; return m.facing === 'x' ? [d, w] : [w, d]; };
  for (const m of nodes) {
    if (!isObj(m)) continue;
    const I = info(m);
    if (Array.isArray(m.at) && typeof m.at[0] === 'number') {
      const [x, y] = m.at, [w, d] = foot(m, I);
      pts.push([x, y], [x + w, y], [x, y + d], [x + w, y + d]);
    }
    for (const k of ['poly', 'path']) if (Array.isArray(m[k])) for (const p of m[k]) if (Array.isArray(p)) pts.push(p);
    for (const k of ['from', 'to']) if (Array.isArray(m[k])) pts.push(m[k]);
  }
  if (!pts.length) throw new Error(`site "${to}": the template "${from}" has no positions to place`);
  // the site's zone (its outline) sets the extent when there is one; lines leaving the site (WAN) do not move the axis
  const zonePts = nodes.filter(m => isObj(m) && Array.isArray(m.poly)).flatMap(m => m.poly.filter(Array.isArray));
  if (zonePts.length) pts.splice(0, pts.length, ...zonePts);
  const gap = n.gap ?? 8;
  const xs = pts.map(p => p[0]), xmin = Math.min(...xs), xmax = Math.max(...xs);
  let map, box, SIDE = {}, tAlong = () => false, dirMap = d => d, flip = false;
  if (n.mode === 'symmetric') {
    const K = n.axis ?? Math.max(...pts.map(p => p[0] - p[1])) + gap / 2;
    map = ([x, y, ...r]) => [y + K, x - K, ...r];
    box = (m, I) => { const [x, y, z = 0] = m.at, [X, Y] = map([x, y]); return { at: [X, Y, z], facing: m.facing === 'x' ? 'y' : 'x' }; };
    SIDE = { front: 'right', right: 'front', back: 'left', left: 'back' };
    dirMap = d => [d[1], d[0]];
    flip = true;
  } else if (n.mode === 'mirror') {
    const a = n.axis ?? xmax + gap / 2;
    map = ([x, y, ...r]) => [2 * a - x, y, ...r];
    box = (m, I) => { const [x, y, z = 0] = m.at, [w] = foot(m, I); return { at: [2 * a - x - w, y, z] }; };
    SIDE = { left: 'right', right: 'left' };
    tAlong = side => side === 'front' || side === 'back';   // shares along x run the other way
    dirMap = d => [-d[0], d[1]];
    flip = true;
  } else {
    const [dx, dy] = n.offset ?? [xmax - xmin + gap, 0];
    map = ([x, y, ...r]) => [x + dx, y + dy, ...r];
    box = m => { const [x, y, z = 0] = m.at; return { at: [x + dx, y + dy, z] }; };
  }
  const anchor = v => {
    if (typeof v !== 'string' || !flip) return v;
    const [id, side = 'front', t] = v.split(':');
    const t2 = t != null && tAlong(side) ? String(+(1 - +t).toFixed(4)) : t;
    return [id, SIDE[side] ?? side, ...(t2 != null ? [t2] : [])].join(':');
  };
  const placed = nodes.map(m0 => {
    if (!isObj(m0)) return m0;
    const m = clone(m0), I = info(m0);
    if (Array.isArray(m.at) && typeof m.at[0] === 'number') {
      if (I.box) Object.assign(m, box(m0, I));   // explicit "size" stays as written ("facing" turns it in symmetric mode)
      else m.at = map(m.at);
    }
    if (Array.isArray(m.path)) m.path = m.path.map(p => (Array.isArray(p) ? map(p) : anchor(p)));
    for (const k of ['from', 'to']) if (Array.isArray(m[k])) m[k] = map(m[k]);
    if (Array.isArray(m.dir)) m.dir = dirMap(m.dir);
    if (Array.isArray(m.poly)) {
      m.poly = m.poly.map(map);
      if (flip) {
        m.poly.reverse();   // a reflection flips the winding; reversing keeps "outside" outside
        const k = m.poly.length;
        if (m.label) m.label = [].concat(m.label).map(l => (isObj(l) && l.edge != null ? { ...l, edge: (((k - 2 - l.edge) % k) + k) % k, ...(l.at != null ? { at: 1 - l.at } : {}) } : l));
      }
    }
    return m;
  });
  return retag(placed, n, from, to);
}

// ---------- 2D ----------
function place2d(nodes, n, info, from, to) {
  const xs = [];
  for (const m of nodes) {
    if (!isObj(m) || !Array.isArray(m.at) || typeof m.at[0] !== 'number') continue;
    const [x] = m.at, w = width2d(m);
    xs.push(x - (center2d(m) ? w / 2 : 0), x + (center2d(m) ? w / 2 : w));
  }
  if (!xs.length) throw new Error(`site "${to}": the template "${from}" has no positions to place`);
  // the site's zone sets the extent when there is one
  const zones = nodes.filter(m => isObj(m) && m.kind === 'zone' && Array.isArray(m.at) && typeof m.at[0] === 'number');
  if (zones.length) xs.splice(0, xs.length, ...zones.flatMap(z => [z.at[0], z.at[0] + (z.size?.[0] ?? 0)]));
  const gap = n.gap ?? 12, xmin = Math.min(...xs), xmax = Math.max(...xs);
  const mirror = n.mode !== 'copy';   // 2D: "mirror" and "symmetric" are the same left/right mirror
  const a = n.axis ?? xmax + gap / 2;
  const [dx, dy] = n.offset ?? [xmax - xmin + gap, 0];
  const pt = p => (mirror ? [2 * a - p[0], p[1]] : [p[0] + dx, p[1] + dy]);
  const SIDE = { left: 'right', right: 'left' };
  const end = v => {
    if (typeof v !== 'string' || !mirror) return v;
    const [id, side, t] = v.split(':');
    if (!side) return v;
    const s = SIDE[side] ?? side, t2 = t != null && (side === 'top' || side === 'bottom') ? String(+(1 - +t).toFixed(4)) : t;
    return [id, s, ...(t2 != null ? [t2] : [])].join(':');
  };
  const corner = s => (typeof s === 'string' && mirror ? s.replace(/left|right/, k => SIDE[k]) : s);
  const placed = nodes.map(m0 => {
    if (!isObj(m0)) return m0;
    const m = clone(m0);
    if (Array.isArray(m.at)) {
      const [x, y] = m.at;
      const nx = typeof x !== 'number' ? x : mirror ? (center2d(m) ? 2 * a - x : 2 * a - x - width2d(m)) : x + dx;
      const ny = typeof y !== 'number' || mirror ? y : y + dy;
      m.at = [nx, ny, ...m.at.slice(2)];
      if (mirror && m.kind === 'text') m.anchor = { start: 'end', end: 'start' }[m.anchor ?? 'start'] ?? m.anchor;
    }
    if (Array.isArray(m.via)) m.via = m.via.map(p => (Array.isArray(p) && typeof p[0] === 'number' ? pt(p) : p));
    for (const k of ['from', 'to']) if (typeof m[k] === 'string') m[k] = end(m[k]); else if (Array.isArray(m[k])) m[k] = pt(m[k]);
    if (m.labelAt) m.labelAt = corner(m.labelAt);
    if (mirror && m.kind === 'zone' && !m.labelAt) m.labelAt = 'top-right';
    if (mirror && (m.bend === 'left' || m.bend === 'right')) m.bend = SIDE[m.bend];
    // devices side by side: reversed, so that their links mirror too ("keepOrder": true on the placed site keeps them)
    if (mirror && m.layout === 'row' && Array.isArray(m.devices) && !n.keepOrder) m.devices = [...m.devices].reverse();
    return m;
  });
  return retag(placed, n, from, to);
}

const center2d = m => m.kind === 'hub' || m.kind === 'cloud';
function width2d(m) {
  if (m.kind === 'group' || m.kind === 'zone') return m.size?.[0] ?? 0;
  if (m.kind === 'device') return m.w ?? 12;
  if (m.kind === 'hub') return 2 * (m.r ?? 2.5);
  if (m.kind === 'cloud') return 3 * (m.size ?? 8) / 3.1;
  return 0;
}
