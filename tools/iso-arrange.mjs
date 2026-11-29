// Arrangement styles and straight routing for the 3D (iso) view of an environment model (tools/model.mjs toIso).
// Only the 3D picture changes; the model stays the same, and the per-device entries of the 3D layout layer
// (layout.iso[id]: at, near, row, move, …) still win over the arrangement.
//   layout.isoStyle.arrangement  "pods" (default) | "flow" | "hub" | "pipeline" | "compact" | "levels" (experimental)
//                                no key = "pods" (what the editors call "Automatic"); "flow" = the tier rows of before
//   layout.isoStyle.hub          the centre device of "hub": "<device id>" | { "<siteId>": "<device id>" } | a device
//                                type ("switch", "firewall"); default: the device with the most links in the site
//   layout.isoStyle.routing      "straight" (default) | "classic": links leave from the face that points to the other
//                                device, straight where the two are aligned, else one bend (two at most), parallel
//                                links side by side; "classic" is the face-scoring router of before.
// "arrangement": "flow" with "routing": "classic" gives the picture of before (byte-identical).
import { tr } from '../engine/i18n.mjs';

const r2 = v => Math.round(v * 100) / 100;
const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v);

// the styles in the order the dropdowns offer them
export const ARRANGEMENTS = [
  { id: 'flow', label: 'Flow', text: 'Tier rows from the back: perimeter, network, servers, storage' },
  { id: 'hub', label: 'Hub', text: 'One device in the centre (the most linked one, or layout.isoStyle.hub), the rest around it' },
  { id: 'pods', label: 'Pods', text: 'Network, compute and storage as labelled pods, linked devices aligned' },
  { id: 'pipeline', label: 'Pipeline', text: 'Tiers as columns from the outside in: storage, servers, network, perimeter' },
  { id: 'levels', label: 'Levels', text: 'Stacked floors like a rack: storage and perimeter on the floor, servers and switches floating above', offer: false },
  { id: 'compact', label: 'Compact', text: 'Devices side by side in a near-square block, linked devices next to each other' },
];
export const ARRANGEMENT_IDS = ARRANGEMENTS.map(a => a.id);
// the styles the whiteboard and the interactive page offer (levels: experimental, see docs/iso-layer.md)
export const ARRANGEMENT_OFFER = ARRANGEMENTS.filter(a => a.offer !== false);
// the style a model without layout.isoStyle.arrangement gets ("Automatic" in the whiteboard and the interactive page)
export const DEFAULT_ARRANGEMENT = 'pods';
// the arrangement a layout.isoStyle asks for (null: none set, i.e. automatic)
export const arrangementOf = style => (isObj(style) && ARRANGEMENT_IDS.includes(style.arrangement) ? style.arrangement : null);
// the arrangement toIso uses: the one asked for, else the default
export const arrangementUsed = style => arrangementOf(style) ?? DEFAULT_ARRANGEMENT;
// straight routing on? (the default; "routing": "classic" switches back to the face-scoring router of before)
export const straightRouting = style => !(isObj(style) && style.routing === 'classic');

const RANK = { outside: 0, edge: 1, network: 2, compute: 3, storage: 4, backend: 5 };
const POD = { edge: 'net', network: 'net', outside: 'net', compute: 'compute', storage: 'storage', backend: 'storage' };
// (English; the language of the model: engine/i18n.mjs)
const POD_TITLE = { net: 'NETWORK', compute: 'COMPUTE', storage: 'STORAGE' };

// the pods of the "pods" arrangement: generated at render time (never in the layer), one platform per pod and site,
// id "<site>-pod-net" | "-compute" | "-storage"
export const POD_KEYS = ['net', 'compute', 'storage'];
export const podPlatforms = siteId => POD_KEYS.map(k => ({ id: `${siteId}-pod-${k}`, key: k, title: POD_TITLE[k] }));
// the pod key ("net" | "compute" | "storage") of a platform id of that site, else null
export const podKeyOf = (siteId, id) => (typeof id === 'string' && siteId != null ? POD_KEYS.find(k => id === `${siteId}-pod-${k}`) ?? null : null);

// ---------- the layer as the arrangement sees it: generated levels ("levels") and pod platforms ("pods") ----------
// L3: tools/iso-layer.mjs isoLayer(M). Returns L3 itself when the style adds nothing to the site entries.
// layout.iso[id].platform (per device): the platform it stands on, whatever its place: a pod id (pods only; with another
// style it is ignored, so a switch back to pods finds it again), the id of an own platform of its site
// (layout.sites[site].iso.platforms) or false (on no platform). An entry of layout.sites[site].iso.platforms whose id is
// a pod id is no platform of its own but the pod's settings (title, pad, height, glow); it draws nothing in other styles.
export function arrangedLayer(L3, M) {
  const a = arrangementUsed(L3.style);
  const keyed = {};
  for (const d of M.devices) { const v = L3.opt(d.id).platform; if (d.site != null && (v === false || typeof v === 'string')) keyed[d.id] = v; }
  if (a !== 'levels' && a !== 'pods' && !Object.keys(keyed).length) return L3;
  const site0 = L3.site;
  const devsOf = id => M.devices.filter(d => d.site === id && d.views.includes('iso') && d.t.tier !== 'outside' && !(d.t.generic && d.place));
  // the site's own platforms with the "platform" keys applied (a keyed device is only on the platform it names), the pod
  // settings apart; w: the key of each keyed device of the site that applies here (undefined: stale, or a pod id of
  // another style, ignored)
  const own = (so, sid) => {
    const all = Array.isArray(so.platforms) ? so.platforms : [], over = {}, list = [];
    for (const p of all) { const k = isObj(p) ? podKeyOf(sid, p.id) : null; if (k) over[k] = p; else list.push(p); }
    const ids = new Set(list.filter(p => isObj(p) && typeof p.id === 'string').map(p => p.id)), w = {};
    for (const d of M.devices) if (d.site === sid && d.id in keyed) {
      const v = keyed[d.id];
      w[d.id] = v === false ? false : podKeyOf(sid, v) ? (a === 'pods' ? v : undefined) : ids.has(v) ? v : undefined;
    }
    if (!Object.keys(w).length) return { list, over, w, changed: Object.keys(over).length > 0 };
    const top = m => L3.memberOf[m] ?? m;
    const out = list.map(p => {
      if (!isObj(p)) return p;
      const ms = (Array.isArray(p.members) ? p.members : []).filter(m => w[top(m)] === undefined || w[top(m)] === p.id);
      for (const [dv, v] of Object.entries(w)) if (v === p.id && !ms.some(m => top(m) === dv)) ms.push(dv);
      return { ...p, members: ms };
    });
    return { list: out, over, w, changed: true };
  };
  const site = id => {
    const so = site0(id), ds = devsOf(id), { list, over, w, changed } = own(so, id);
    const base = changed ? { ...so, platforms: list } : so;
    if (a === 'levels') {
      if (Array.isArray(so.levels) && so.levels.length) return base;   // the site's own levels win
      // the perimeter stays on the floor (uplink, VPN between the sites), the switches float on top
      const lv = [['compute', 'SERVERS', d => d.t.tier === 'compute'], ['network', 'NETWORK', d => d.t.tier === 'network']]
        .map(([k, title, f]) => ({ id: `${id}-${k}`, title: tr(M.language)(title), members: ds.filter(f).map(d => d.id), arranged: true })).filter(l => l.members.length);
      // a site whose devices would all float: the lowest group stays on the floor
      if (lv.length && lv.reduce((s, l) => s + l.members.length, 0) === ds.length) lv.shift();
      return lv.length ? { ...base, levels: lv } : base;
    }
    if (a !== 'pods') return base;
    const taken = new Set(list.flatMap(p => (isObj(p) && Array.isArray(p.members) ? p.members : [])));
    // a device with a place of its own (layer "at", "near", or a follower in a "row") may stand anywhere: not in a pod,
    // unless its "platform" names the pod; a device keyed to an own platform or to false is in no pod either
    for (const d of ds) { const o = L3.opt(d.id); if (L3.pos(d.id) || typeof o.near === 'string') taken.add(d.id); if (Array.isArray(o.row)) for (const f of o.row) taken.add(L3.memberOf[f] ?? f); }
    const num = v => typeof v === 'number' && Number.isFinite(v);
    const pods = POD_KEYS.map(k => {
      const pid = `${id}-pod-${k}`, ov = isObj(over[k]) ? over[k] : {};
      const members = ds.filter(d => (w[d.id] === undefined ? POD[d.t.tier] === k && !taken.has(d.id) : w[d.id] === pid)).map(d => d.id);
      return { id: pid, title: typeof ov.title === 'string' ? ov.title : tr(M.language)(POD_TITLE[k]), pad: num(ov.pad) ? ov.pad : 1, height: num(ov.height) ? ov.height : 0.4, ...(ov.glow ? { glow: ov.glow } : {}), members, generated: true };
    }).filter(p => p.members.length);
    return { ...so, platforms: [...pods, ...list] };
  };
  // the pod a device is packed in when its "platform" names another pod than its tier's (pods only; a device with a
  // place of its own keeps its automatic slot)
  const podOf = id => {
    const d = M.byId[id], k = a === 'pods' && d ? podKeyOf(d.site, keyed[id]) : null, o = k ? L3.opt(id) : {};
    return k && !L3.pos(id) && typeof o.near !== 'string' ? k : null;
  };
  return { ...L3, site, podOf };
}

// ---------- grid packing: integer cells -> floor rectangles (columns as wide as their widest block) ----------
function pack(cells, size, gx, gy) {
  const ids = Object.keys(cells);
  const xs = [...new Set(ids.map(id => cells[id][0]))].sort((a, b) => a - b), ys = [...new Set(ids.map(id => cells[id][1]))].sort((a, b) => a - b);
  const colW = {}, rowD = {}, colX = {}, rowY = {};
  for (const id of ids) { const [c, r] = cells[id], [w, d] = size[id]; colW[c] = Math.max(colW[c] ?? 0, w); rowD[r] = Math.max(rowD[r] ?? 0, d); }
  let x = 0, y = 0;
  for (const c of xs) { colX[c] = x; x += colW[c] + gx; }
  for (const r of ys) { rowY[r] = y; y += rowD[r] + gy; }
  const rect = {};
  for (const id of ids) { const [c, r] = cells[id], [w, d, h] = size[id]; rect[id] = { x: r2(colX[c] + (colW[c] - w) / 2), y: r2(rowY[r] + (rowD[r] - d) / 2), w, d, h }; }
  return { rect, W: r2(Math.max(0, x - gx)), D: r2(Math.max(0, y - gy)) };
}
const bbox = rect => { const rs = Object.values(rect); return rs.length ? { x0: Math.min(...rs.map(r => r.x)), y0: Math.min(...rs.map(r => r.y)), x1: Math.max(...rs.map(r => r.x + r.w)), y1: Math.max(...rs.map(r => r.y + r.d)) } : { x0: 0, y0: 0, x1: 0, y1: 0 }; };
const shift = (rect, dx, dy) => { for (const r of Object.values(rect)) { r.x = r2(r.x + dx); r.y = r2(r.y + dy); } return rect; };

// ---------- one site: the blocks of the site in local coordinates (+x = towards the neighbouring site) ----------
// ctx: { site, devs (normalised devices of the site in their model order), fp(d) -> [w, d, h], links: [[a, b]] (device
// ids; links of other sites are ignored), out: Set of ids linked to another site or the outside world, hub, pod(id) ->
// the pod a device is packed in instead of its tier's (pods; arrangedLayer podOf) }
// Returns { rect: { id: { x, y, w, d, h } }, W, perimeter, pad? } or null (the flow rows of toIso). perimeter: the
// edge devices stand in the back row, so the zone's back edge runs through them as in "flow"; pad: extra zone margin
// (room for the pod platforms).
export function arrangeSite(kind, ctx) {
  if (!['hub', 'pipeline', 'compact', 'pods'].includes(kind) || !ctx.devs.length) return null;
  const size = Object.fromEntries(ctx.devs.map(d => [d.id, ctx.fp(d)]));
  const byId = Object.fromEntries(ctx.devs.map(d => [d.id, d]));
  const nb = Object.fromEntries(ctx.devs.map(d => [d.id, []]));
  for (const [a, b] of ctx.links) if (nb[a] && nb[b] && a !== b && !nb[a].includes(b)) { nb[a].push(b); nb[b].push(a); }
  const rank = id => RANK[byId[id].t.tier] ?? 3, idx = id => ctx.devs.indexOf(byId[id]);
  const out = kind === 'hub' ? hub(ctx, size, nb, rank, idx) : kind === 'pipeline' ? pipeline(ctx, size, nb, rank, idx) : kind === 'compact' ? compact(ctx, size, nb, rank, idx) : pods(ctx, size, nb, rank, idx);
  const b = bbox(out.rect);
  shift(out.rect, -b.x0, -b.y0);
  // the zone's back edge runs through the perimeter devices (as in "flow") when nothing else stands behind their middle
  const edge = ctx.devs.filter(d => d.t.tier === 'edge').map(d => out.rect[d.id]), mid = edge.length ? Math.min(...edge.map(r => r.y + r.d / 2)) : 0;
  const rest = ctx.devs.filter(d => d.t.tier !== 'edge').map(d => out.rect[d.id]);
  return { rect: out.rect, W: r2(b.x1 - b.x0), perimeter: kind !== 'pods' && edge.length > 0 && rest.every(r => r.y >= mid + 0.5), ...(kind === 'pods' ? { pad: 1.5 } : {}) };
}

// the device the hub style puts in the centre
function hubOf(ctx, nb, rank, idx) {
  const h = ctx.hub, ids = ctx.devs.map(d => d.id);
  const want = typeof h === 'string' ? h : isObj(h) ? h[ctx.site.id] : null;
  if (typeof want === 'string') {
    if (nb[want]) return want;
    const t = ctx.devs.filter(d => d.type === want).sort((a, b) => nb[b.id].length - nb[a.id].length || idx(a.id) - idx(b.id))[0];
    if (t) return t.id;
  }
  // the most linked device of the site (an uplink counts half); on a tie a switch, then the lower tier
  const deg = id => nb[id].length + (ctx.out.has(id) ? 0.5 : 0), sw = id => (byType(ctx, id) === 'switch' ? 0 : 1);
  return [...ids].sort((a, b) => deg(b) - deg(a) || sw(a) - sw(b) || rank(a) - rank(b) || idx(a) - idx(b))[0];
}
const byType = (ctx, id) => ctx.devs.find(d => d.id === id)?.type;
const byGen = (ctx, id) => ctx.devs.find(d => d.id === id)?.t.generic;

// hub / star: the hub in the centre, its neighbours on its four sides (perimeter behind, servers on the outer side,
// storage in front, its peers towards the neighbouring site), their own neighbours further out in the same direction
function hub(ctx, size, nb, rank, idx) {
  const H = hubOf(ctx, nb, rank, idx), cells = { [H]: [0, 0] }, used = new Set(['0,0']), dir = { [H]: [0, 0] };
  const D = { back: [0, -1], right: [1, 0], front: [0, 1], left: [-1, 0] };
  const FALL = { back: ['back', 'right', 'left', 'front'], right: ['right', 'back', 'front', 'left'], left: ['left', 'front', 'back', 'right'], front: ['front', 'left', 'right', 'back'] };
  const pref = (id, ref) => { const r = rank(id) - rank(ref); return r < 0 || (ctx.out.has(id) && !ctx.out.has(ref)) ? 'back' : r === 0 ? 'right' : r === 1 ? 'left' : 'front'; };
  const free = c => !used.has(c.join(','));
  const put = (id, c, dv) => { cells[id] = c; used.add(c.join(',')); dir[id] = dv; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const ring = c0 => { for (let k = 1; k < 9; k++) for (let j = -k; j <= k; j++) for (const c of [[c0[0] + j, c0[1] - k], [c0[0] + k, c0[1] + j], [c0[0] - j, c0[1] + k], [c0[0] - k, c0[1] - j]]) if (free(c)) return c; return [c0[0] + 9, c0[1]]; };
  const order = ids => [...ids].sort((a, b) => rank(a) - rank(b) || nb[b].length - nb[a].length || idx(a) - idx(b));
  const queue = [];
  for (const id of order(nb[H])) {
    const opts = FALL[pref(id, H)].map(k => D[k]);
    let c = opts.find(free), dv = c;
    if (!c) { c = [[1, -1], [1, 1], [-1, 1], [-1, -1]].find(free); dv = c ? [c[0], 0] : null; }
    if (!c) { c = ring([0, 0]); dv = [Math.sign(c[0]) || 1, 0]; }
    put(id, c, dv); queue.push(id);
  }
  while (queue.length) {
    const p = queue.shift(), dp = dir[p];
    for (const id of order(nb[p].filter(x => !cells[x]))) {
      const perp = [[dp[1], dp[0]], [-dp[1], -dp[0]]].sort((a, b) => (rank(id) > rank(p) ? b[1] - a[1] : a[1] - b[1]) || b[0] - a[0]);
      // around the hub first (beside a neighbour of the hub, so the ring closes), then further out in the same
      // direction; beside it also when the parent has an uplink (its back stays free for the internet)
      const out = add(cells[p], dp), cand = [...(ctx.out.has(p) || Math.abs(cells[p][0]) + Math.abs(cells[p][1]) === 1 ? [add(cells[p], perp[0]), add(cells[p], perp[1]), out] : [out, add(cells[p], perp[0]), add(cells[p], perp[1])]), add(out, perp[0]), add(out, perp[1]), add(out, dp)];
      const c = cand.find(free) ?? ring(cells[p]);
      put(id, c, dp); queue.push(id);
    }
  }
  // devices without links: around the hub on their tier's side
  for (const d of ctx.devs) if (!cells[d.id]) { const c0 = D[pref(d.id, H)].map(v => v * 2); put(d.id, free(c0) ? c0 : ring(c0), D[pref(d.id, H)]); }
  return pack(cells, size, 4, 4.5);
}

// pipeline: the tiers as columns from the outer side in (storage, servers, network, perimeter next to the neighbouring
// site and the internet); rows by the barycentre of the linked devices, so a chain runs straight across
function pipeline(ctx, size, nb, rank, idx) {
  const colOf = id => ({ 1: 3, 0: 3, 2: 2, 3: 1, 4: 0, 5: -1 })[rank(id)];
  const cols = {};
  for (const d of ctx.devs) (cols[colOf(d.id)] ??= []).push(d.id);
  // from the perimeter in: a device takes the row of its linked devices placed before (rounded towards row 0), else
  // the nearest free row (front first); real devices before generic ones, then the most linked
  const row = {};
  for (const c of Object.keys(cols).map(Number).sort((a, b) => b - a)) {
    const taken = new Set(), ids = [...cols[c]].sort((a, b) => !!byGen(ctx, a) - !!byGen(ctx, b) || nb[b].length - nb[a].length || idx(a) - idx(b));
    const want = id => { const ns = nb[id].filter(n => row[n] != null); return ns.length ? Math.trunc(ns.reduce((s, n) => s + row[n], 0) / ns.length) : 0; };
    for (const id of [...ids].sort((a, b) => (nb[a].some(n => row[n] != null) ? 0 : 1) - (nb[b].some(n => row[n] != null) ? 0 : 1))) {
      const w = want(id), r = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map(k => w + k).find(v => !taken.has(v));
      taken.add(r); row[id] = r;
    }
  }
  return pack(Object.fromEntries(ctx.devs.map(d => [d.id, [colOf(d.id), row[d.id]]])), size, 4.5, 4);
}

// compact: a near-square block, perimeter at the back on the inner side, storage at the front; cells swapped until
// linked devices stand next to each other (straight links) as far as possible
function compact(ctx, size, nb, rank, idx) {
  const ids = [...ctx.devs.map(d => d.id)].sort((a, b) => rank(a) - rank(b) || idx(a) - idx(b));
  const n = ids.length, C = Math.max(1, Math.ceil(Math.sqrt(n))), R = Math.ceil(n / C);
  const cells = {};
  ids.forEach((id, i) => { cells[id] = [C - 1 - (i % C), Math.floor(i / C)]; });
  const at = new Map(Object.entries(cells).map(([id, c]) => [c.join(','), id]));
  const links = ctx.links.filter(([a, b]) => cells[a] && cells[b] && a !== b);
  const lcost = (a, b) => {
    const [ax, ay] = cells[a], [bx, by] = cells[b], dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
    if (dx && dy) return dx + dy + 1.5;
    let block = 0;
    for (let k = 1; k < dx + dy; k++) if (at.has([dx ? Math.min(ax, bx) + k : ax, dy ? Math.min(ay, by) + k : ay].join(','))) block += 3;
    return dx + dy - 1 + block;
  };
  const tierCost = id => { const want = Math.min(1, rank(id) / 4) * (R - 1); return 1.2 * (cells[id][1] - want) ** 2 + (ctx.out.has(id) ? 0.8 * (C - 1 - cells[id][0]) + 0.8 * cells[id][1] : 0); };
  const total = () => links.reduce((s, [a, b]) => s + lcost(a, b), 0) + ids.reduce((s, id) => s + tierCost(id), 0);
  // steepest descent: per round the one swap (or move into an empty cell) that lowers the cost most
  const swap = (a, x, y) => {
    const ca = cells[a], key = `${x},${y}`, b = at.get(key);
    cells[a] = [x, y]; if (b) cells[b] = ca;
    at.set(key, a); if (b) at.set(ca.join(','), b); else at.delete(ca.join(','));
    return () => { cells[a] = ca; if (b) cells[b] = [x, y]; at.set(ca.join(','), a); if (b) at.set(key, b); else at.delete(key); };
  };
  let cur = total();
  for (let it = 0; it < 60; it++) {
    let best = null;
    for (const a of ids) for (let x = 0; x < C; x++) for (let y = 0; y < R; y++) {
      if (cells[a][0] === x && cells[a][1] === y) continue;
      const undo = swap(a, x, y), c = total();
      undo();
      if (c < cur - 1e-9 && (!best || c < best.c - 1e-9)) best = { a, x, y, c };
    }
    if (!best) break;
    swap(best.a, best.x, best.y); cur = best.c;
  }
  return pack(cells, size, 4, 4.5);
}

// pods: network (perimeter and switches), compute and storage each as a block of its own (tier rows inside, side by
// side), compute at the outer back, network beside it towards the neighbouring site, storage in front of compute;
// the pods shifted so that the devices linked across two pods stand in line (straight links). toIso puts a labelled
// platform under every pod (arrangedLayer).
function pods(ctx, size, nb, rank, idx) {
  const PG = 5.5, groups = {};
  for (const d of ctx.devs) (groups[ctx.pod?.(d.id) ?? POD[d.t.tier] ?? 'compute'] ??= []).push(d.id);   // ctx.pod: arrangedLayer podOf
  const block = {};
  for (const [k, ids] of Object.entries(groups)) {
    const rows = [...new Set(ids.map(rank))].sort((a, b) => a - b), cells = {};
    for (const r of rows) { const inRow = ids.filter(id => rank(id) === r); inRow.forEach((id, i) => { cells[id] = [k === 'net' ? -i : i, rows.indexOf(r)]; }); }
    const p = pack(cells, size, 3, 3.5);
    block[k] = { rect: p.rect, W: p.W, D: p.D, x: 0, y: 0 };
  }
  const centre = (k, id) => { const r = block[k].rect[id]; return [block[k].x + r.x + r.w / 2, block[k].y + r.y + r.d / 2]; };
  // the best linked pair between two pods (most links, then the first in model order)
  const pair = (k1, k2) => { let best = null; for (const a of groups[k1] ?? []) for (const b of nb[a]) if ((groups[k2] ?? []).includes(b) && (!best || nb[a].length + nb[b].length > best.s)) best = { a, b, s: nb[a].length + nb[b].length }; return best; };
  const has = k => !!block[k];
  const order = [];
  if (has('compute')) order.push('compute');
  if (has('net')) {
    if (has('compute')) { const c = block.compute, n = block.net; n.x = c.x + c.W + PG; const p = pair('net', 'compute'); n.y = p ? centre('compute', p.b)[1] - (centre('net', p.a)[1] - n.y) : c.y; }
    order.push('net');
  }
  if (has('storage') && !order.length) order.push('storage');   // a site with storage only
  else if (has('storage')) {
    const s = block.storage, anchor = has('compute') ? 'compute' : 'net', A = block[anchor], p = pair('storage', anchor);
    s.y = Math.max(...order.map(k => block[k].y + block[k].D)) + PG;
    s.x = p ? centre(anchor, p.b)[0] - (centre('storage', p.a)[0] - s.x) : A.x;
    // no further out (or in) than the pods behind it when it fits under them: a wider storage row runs on under the
    // network pod instead of leaving an empty corner in the site zone (the linked pair may then bend once)
    const x0 = Math.min(...order.map(k => block[k].x)), x1 = Math.max(...order.map(k => block[k].x + block[k].W));
    s.x = s.W <= x1 - x0 ? Math.max(x0, Math.min(x1 - s.W, s.x)) : x0;
    order.push('storage');
  }
  const rect = {};
  for (const k of order) for (const [id, r] of Object.entries(block[k].rect)) rect[id] = { ...r, x: r2(r.x + block[k].x), y: r2(r.y + block[k].y) };
  return { rect };
}

// ---------- straight routing ----------
// rect: { id: { x, y, w, d, point? } } (floor footprints; a cloud is a point), cost(pts, [a, b]) -> the hits of a path
// (boxes in the way, zones of other sites) as toIso counts them. plan(pairs) assigns faces and ports for all links at
// once (parallel links on one face side by side, sorted so they do not cross); route(a, b) returns the planned path,
// or a single one, or null when no straight / one-bend / two-bend path is free (toIso then uses its classic router).
export function straightRouter(rect, cost) {
  const M = 0.6, planned = new Map();
  const box = R => (R.point ? { x0: R.x + 0.5, x1: R.x + 0.5, y0: R.y + 0.5, y1: R.y + 0.5, cx: R.x + 0.5, cy: R.y + 0.5, point: true } : { x0: R.x, x1: R.x + R.w, y0: R.y, y1: R.y + R.d, cx: R.x + R.w / 2, cy: R.y + R.d / 2 });
  const faceLine = (b, f) => ({ front: b.y1, back: b.y0, right: b.x1, left: b.x0 }[f]);
  const axisOf = f => (f === 'front' || f === 'back' ? 'x' : 'y');   // the coordinate that runs along the face
  const span = (b, f) => (axisOf(f) === 'x' ? [b.x0 + M, b.x1 - M] : [b.y0 + M, b.y1 - M]);
  const clamp = (v, [lo, hi]) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  // the shapes from A to B: I (straight), L (one bend), Z (two bends); each with its faces and a builder (pa, pb, ch)
  const shapes = (A, B, rA, rB) => {
    const out = [], gapY = B.point ? 0 : 1, gapX = gapY;
    const front = B.y0 >= A.y1 + gapY && B.cy > A.y1, behind = B.y1 <= A.y0 - gapY && B.cy < A.y0;
    const right = B.x0 >= A.x1 + gapX && B.cx > A.x1, left = B.x1 <= A.x0 - gapX && B.cx < A.x0;
    const end = (f, p) => (B.point ? [B.cx, B.cy] : axisOf(f) === 'x' ? [p, faceLine(B, f)] : [faceLine(B, f), p]);
    if (front || behind) {
      const fa = front ? 'front' : 'back', fb = B.point ? null : front ? 'back' : 'front', lo = Math.max(A.x0, B.x0) + (B.point ? 0 : M), hi = Math.min(A.x1, B.x1) - (B.point ? 0 : M);
      if (B.point ? B.cx >= A.x0 + M && B.cx <= A.x1 - M : hi >= lo) out.push({ k: 'I', fa, fb, range: B.point ? [B.cx, B.cx] : [lo, hi], build: c => [[c, faceLine(A, fa)], B.point ? [B.cx, B.cy] : [c, faceLine(B, fb)]] });
      // Z: out of A's front / back, across in the gap, into B's back / front
      const ch = front ? (A.y1 + B.y0) / 2 : (A.y0 + B.y1) / 2, room = front ? B.y0 - A.y1 : A.y0 - B.y1;
      if (room >= 2.4 || B.point) out.push({ k: 'Z', fa, fb, ch, chAxis: 'y', lim: front ? [A.y1 + 0.8, B.y0 - 0.8] : [B.y1 + 0.8, A.y0 - 0.8], build: (pa, pb, c) => [[pa, faceLine(A, fa)], [pa, c], [B.point ? B.cx : pb, c], B.point ? [B.cx, B.cy] : [pb, faceLine(B, fb)]] });
    }
    if (right || left) {
      const fa = right ? 'right' : 'left', fb = B.point ? null : right ? 'left' : 'right', lo = Math.max(A.y0, B.y0) + (B.point ? 0 : M), hi = Math.min(A.y1, B.y1) - (B.point ? 0 : M);
      if (B.point ? B.cy >= A.y0 + M && B.cy <= A.y1 - M : hi >= lo) out.push({ k: 'I', fa, fb, range: B.point ? [B.cy, B.cy] : [lo, hi], build: c => [[faceLine(A, fa), c], B.point ? [B.cx, B.cy] : [faceLine(B, fb), c]] });
      const ch = right ? (A.x1 + B.x0) / 2 : (A.x0 + B.x1) / 2, room = right ? B.x0 - A.x1 : A.x0 - B.x1;
      if (room >= 2.4 || B.point) out.push({ k: 'Z', fa, fb, ch, chAxis: 'x', lim: right ? [A.x1 + 0.8, B.x0 - 0.8] : [B.x1 + 0.8, A.x0 - 0.8], build: (pa, pb, c) => [[faceLine(A, fa), pa], [c, pa], [c, B.point ? B.cy : pb], B.point ? [B.cx, B.cy] : [faceLine(B, fb), pb]] });
    }
    // U: out of both on the same side, around what stands between them, in a channel beyond it (two bends)
    if (!B.point) {
      const others = Object.entries(rect).filter(([, R]) => !R.point && R !== rA && R !== rB).map(([, R]) => box(R));
      for (const f of ['front', 'back', 'right', 'left']) {
        const ax = axisOf(f) === 'x', sgn = f === 'front' || f === 'right' ? 1 : -1;
        const lo = Math.min(ax ? A.cx : A.cy, ax ? B.cx : B.cy), hi = Math.max(ax ? A.cx : A.cy, ax ? B.cx : B.cy);
        if (hi - lo < 1) continue;
        let ch = sgn > 0 ? Math.max(faceLine(A, f), faceLine(B, f)) + 1.2 : Math.min(faceLine(A, f), faceLine(B, f)) - 1.2;
        for (let k = 0; k < 8; k++) {
          const hit = others.find(o => (ax ? o.x1 > lo - 0.5 && o.x0 < hi + 0.5 && o.y0 < ch + 0.5 && o.y1 > ch - 0.5 : o.y1 > lo - 0.5 && o.y0 < hi + 0.5 && o.x0 < ch + 0.5 && o.x1 > ch - 0.5));
          if (!hit) break;
          ch = sgn > 0 ? faceLine(hit, f) + 1.2 : faceLine(hit, f) - 1.2;
        }
        out.push({ k: 'U', fa: f, fb: f, ch, lim: sgn > 0 ? [ch, ch + 2.4] : [ch - 2.4, ch],
          build: (pa, pb, c) => (ax ? [[pa, faceLine(A, f)], [pa, c], [pb, c], [pb, faceLine(B, f)]] : [[faceLine(A, f), pa], [c, pa], [c, pb], [faceLine(B, f), pb]]) });
      }
    }
    // L: out of A along y, into B's left / right side (or B's centre for a cloud)
    for (const fa of ['front', 'back']) {
      if (fa === 'front' ? !(B.cy > A.y1 + M) : !(B.cy < A.y0 - M)) continue;
      const fb = B.point ? null : A.cx < B.x0 - M ? 'left' : A.cx > B.x1 + M ? 'right' : null;
      if (!B.point && !fb) continue;
      out.push({ k: 'L', fa, fb, build: (pa, pb) => [[pa, faceLine(A, fa)], [pa, B.point ? B.cy : pb], end(fb, pb)] , okA: pa => B.point || pa < B.x0 - M || pa > B.x1 + M });
    }
    for (const fa of ['right', 'left']) {
      if (fa === 'right' ? !(B.cx > A.x1 + M) : !(B.cx < A.x0 - M)) continue;
      const fb = B.point ? null : A.cy < B.y0 - M ? 'back' : A.cy > B.y1 + M ? 'front' : null;
      if (!B.point && !fb) continue;
      out.push({ k: 'L', fa, fb, build: (pa, pb) => [[faceLine(A, fa), pa], [B.point ? B.cx : pb, pa], end(fb, pb)], okA: pa => B.point || pa < B.y0 - M || pa > B.y1 + M });
    }
    return out;
  };
  const centreOn = (b, f) => (axisOf(f) === 'x' ? b.cx : b.cy);
  const defaults = (s, A, B) => (s.k === 'I' ? [(s.range[0] + s.range[1]) / 2] : [centreOn(A, s.fa), s.fb ? centreOn(B, s.fb) : null, s.ch]);
  const len = p => p.slice(1).reduce((s, q, i) => s + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0);
  // hidden faces (back, left) cost a little: a line that ends there disappears behind the box for its last stretch
  // what the blocks hide of a floor path: a floor point (x, y) lies behind a block when the line of sight towards the
  // viewer, (x + t, y + t) at height t (the iso projection: screen y = (x + y) / 2 - z), passes through the block. A link
  // between two neighbours on a row, from one side face to the other, is hidden by the taller one of them, so a route
  // in front of them wins once most of the line would not be seen
  const solids = Object.values(rect).filter(R => !R.point && R.h > 0).map(R => ({ x0: R.x, x1: R.x + R.w, y0: R.y, y1: R.y + R.d, z0: R.z ?? 0, z1: (R.z ?? 0) + R.h }));
  const behind = (x, y) => solids.some(o => Math.max(o.x0 - x, o.y0 - y, o.z0, 0.05) <= Math.min(o.x1 - x, o.y1 - y, o.z1));
  const hiddenLen = p => {
    let h = 0, all = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const L = Math.abs(p[i + 1][0] - p[i][0]) + Math.abs(p[i + 1][1] - p[i][1]), n = Math.max(1, Math.ceil(L / 0.5));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; if (behind(p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t)) h += L / n; }
      all += L;
    }
    return { h, all };
  };
  const unseen = p => { const { h, all } = hiddenLen(p); return 4 * h + (all > 0 && h / all > 0.8 ? 12 : 0); };
  const score = (s, p, a, b) => len(p) + cost(p, [a, b]) + { I: 0, L: 4, Z: 7, U: 9 }[s.k] + (/back|left/.test(s.fa) ? 1.5 : 0) + (/back|left/.test(s.fb ?? '') ? 1.5 : 0) + unseen(p);
  // a path running along one chosen before (parallel, closer than 1.2, overlapping more than 1): two lines read as one
  const chosen = [];
  const along = p => {
    let c = 0;
    for (let i = 0; i < p.length - 1; i++) for (const [u, v] of chosen) {
      const [q0, q1] = [p[i], p[i + 1]], hz = Math.abs(q0[1] - q1[1]) < 1e-6, uz = Math.abs(u[1] - v[1]) < 1e-6;
      if (hz !== uz) continue;
      const o = hz ? Math.min(Math.max(q0[0], q1[0]), Math.max(u[0], v[0])) - Math.max(Math.min(q0[0], q1[0]), Math.min(u[0], v[0])) : Math.min(Math.max(q0[1], q1[1]), Math.max(u[1], v[1])) - Math.max(Math.min(q0[1], q1[1]), Math.min(u[1], v[1]));
      if (o > 1 && Math.abs(hz ? q0[1] - u[1] : q0[0] - u[0]) < 1.6) c += 25;
    }
    return c;
  };
  const choose = (a, b) => {
    const A = box(rect[a]), B = box(rect[b]);
    if (!A.point && !B.point && A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1) return null;   // overlapping blocks
    const all = shapes(A, B, rect[a], rect[b]).map(s => { const p = s.build(...defaults(s, A, B)).map(q => q.map(r2)); return { s, p, c: score(s, p, a, b) + along(p) }; }).sort((x, y) => x.c - y.c);
    if (all.length) for (let i = 0; i < all[0].p.length - 1; i++) chosen.push([all[0].p[i], all[0].p[i + 1]]);
    return all.length && cost(all[0].p, [a, b]) < 100 ? { ...all[0], A, B } : null;
  };
  const simplify = p => p.filter((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) > 1e-6 || Math.abs(q[1] - p[i - 1][1]) > 1e-6);
  const plan = pairs => {
    const ch = [];
    // short links first (they have the fewest good choices), long ones (another site) after them, the links to a cloud
    // (the most freedom) last; a later path avoids running along an earlier one
    const far = p => { if (!rect[p.a] || !rect[p.b]) return 0; const A = box(rect[p.a]), B = box(rect[p.b]); return (B.point ? 1e6 : 0) + Math.abs(A.cx - B.cx) + Math.abs(A.cy - B.cy); };
    pairs = pairs.map((p, i) => [p, far(p), i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map(x => x[0]);
    for (const { a, b } of pairs) { const k = `${a}>${b}`; if (planned.has(k) || !rect[a] || !rect[b] || rect[a].point) continue; const c = choose(a, b); if (c) { planned.set(k, c); ch.push([k, c]); } }
    // ports: the links on one face of a block side by side, in the order of their other ends (no crossings)
    const groups = new Map();
    const want = (c, end) => {
      const me = end === 'a' ? c.A : c.B, other = end === 'a' ? c.B : c.A, f = end === 'a' ? c.s.fa : c.s.fb;
      if (c.s.k === 'I') return (c.s.range[0] + c.s.range[1]) / 2;
      // lines that leave one face and turn the same way are nested: the one that turns first stands furthest out in
      // that direction, so the two do not cross (e.g. a short tape-out and a long copy out of one front face)
      const ax = axisOf(f) === 'x', mc = ax ? me.cx : me.cy, oc = ax ? other.cx : other.cy, sg = Math.sign(oc - mc);
      const turn = c.s.k === 'L' ? (end === 'a' ? (ax ? other.cy : other.cx) : null) : c.s.ch;
      if (!sg || turn == null) return oc + (mc - oc) * 0.01;
      return mc + sg * (100 - Math.min(99, Math.abs(turn - faceLine(me, f))));
    };
    for (const [k, c] of ch) for (const end of ['a', 'b']) {
      const f = end === 'a' ? c.s.fa : c.s.fb;
      if (!f) continue;
      const id = end === 'a' ? k.split('>')[0] : k.slice(k.indexOf('>') + 1), g = `${id}|${f}`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push({ k, c, end, w: want(c, end) });
    }
    for (const list of groups.values()) {
      const { c: c0, end: e0 } = list[0], b = e0 === 'a' ? c0.A : c0.B, f = e0 === 'a' ? c0.s.fa : c0.s.fb, [lo, hi] = span(b, f), mid = centreOn(b, f);
      list.sort((x, y) => x.w - y.w || x.k.localeCompare(y.k));
      const n = list.length, sp = n > 1 ? Math.min(1.5, Math.max(0.6, (hi - lo) / (n - 1))) : 0;
      list.forEach((e, i) => { e.c[e.end === 'a' ? 'pa' : 'pb'] = n > 1 ? clamp(mid + (i - (n - 1) / 2) * sp, [lo, hi]) : null; });
    }
    // the final paths; a Z keeps its middle leg off the legs drawn before (parallel within half a unit)
    const legs = [];
    const clash = (p, q) => {
      for (const [u, v] of legs) {
        const hz = Math.abs(p[1] - q[1]) < 1e-6, uz = Math.abs(u[1] - v[1]) < 1e-6;
        if (hz && uz && Math.abs(p[1] - u[1]) < 0.55 && Math.min(Math.max(p[0], q[0]), Math.max(u[0], v[0])) - Math.max(Math.min(p[0], q[0]), Math.min(u[0], v[0])) > 0.3) return true;
        if (!hz && !uz && Math.abs(p[0] - u[0]) < 0.55 && Math.min(Math.max(p[1], q[1]), Math.max(u[1], v[1])) - Math.max(Math.min(p[1], q[1]), Math.min(u[1], v[1])) > 0.3) return true;
      }
      return false;
    };
    for (const [k, c] of ch) {
      const { s, A, B } = c, [a, b] = [k.split('>')[0], k.slice(k.indexOf('>') + 1)];
      let p;
      if (s.k === 'I') {
        const pick = [c.pa, c.pb].find(v => v != null && v >= s.range[0] - 1e-6 && v <= s.range[1] + 1e-6);
        p = s.build(pick ?? (s.range[0] + s.range[1]) / 2);
      } else {
        let pa = c.pa ?? centreOn(A, s.fa), pb = c.pb ?? (s.fb ? centreOn(B, s.fb) : null);
        if (s.k === 'L' && !s.okA(pa)) pa = centreOn(A, s.fa);
        if (s.k === 'Z' || s.k === 'U') {
          let best = s.ch;
          for (const d of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
            const v = s.ch + d;
            if (v < s.lim[0] - 1e-6 || v > s.lim[1] + 1e-6) continue;
            const q = s.build(pa, pb, v);
            if (!clash(q[1], q[2])) { best = v; break; }
          }
          p = s.build(pa, pb, best);
        } else p = s.build(pa, pb);
      }
      p = simplify(p.map(q => q.map(r2)));
      if (cost(p, [a, b]) >= 100) p = simplify(c.p);   // the spread port hits something: back to the default path
      for (let i = 0; i < p.length - 1; i++) legs.push([p[i], p[i + 1]]);
      c.path = p;
    }
  };
  const route = (a, b) => {
    const k = `${a}>${b}`;
    if (!planned.has(k)) plan([{ a, b }]);
    return planned.get(k)?.path ?? null;
  };
  return { plan, route };
}
