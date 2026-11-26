// Environment model: one model -> the three existing scene formats (skill command "model": tools/model-cmd.mjs).
//   node tools/model.mjs <model.json> [--out <dir>] [--render] [--scale N] [--audience intern|extern]
// Writes <out>/2d.json, <out>/iso.json, <out>/rack-<site>.json (one rack per site) and <out>/racks.json (all sites),
// and with --render runs engine/render.mjs on each of them (PNG/SVG into <out>/render/).
//
// Model ("model" key, see examples/13-environment-model/two-site.model.json):
//   sites:     [{ id, name, sub?, rack?: { units, title } }]               order = left to right
//   devices:   [{ id, type, site?, label?, sub?, count?, group?, u?, rack?: false, views?: ["2d","iso","rack"] }]
//              site "*" repeats the device for every site ({site} / {SITE} in id, label, sub, group)
//              count n = n identical devices <id>1..<id>n, drawn as a cluster (2D group card, iso stack)
//   links:     [{ from, to, type, label? }]          physical connections (lines in all views; not in the rack)
//   relations: [{ from, to, type, label?, both?, dash? }]   logical states (replication, copy jobs): relation arcs (arc) in 2D and iso
//   layout:    { "2d": { id: [x, y] }, "iso": { id: [x, y] }, "rack": { id: u } }   optional per-view overrides
//   isoMode:   "mirror" (default: sites in rows of two going into the depth, the second of a row mirrored) |
//              "symmetric" (two sites, strictly symmetric picture)
//   layout.sites: { "<siteId>": { "iso": [dx, dy], "2d": [dx, dy] } }   moves a whole site (editor), grid units
// Everything not overridden is computed from the device types (TYPES): tier (3-tier rule), look per view, rack units.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r2 = v => Math.round(v * 100) / 100;

// ---------- device types ----------
// tier: row in 2D/iso (top -> bottom), rack: device front + rack zone ("top" packs from the top, "bottom" from U1),
// order: position inside the rack zone and inside a 2D/iso row (lower = further inside, towards the other site)
const TIERS = ['outside', 'edge', 'network', 'compute', 'storage'];
const TYPES = {
  internet: { tier: 'outside', views: ['2d', 'iso'], role: 'Internet' },
  wan: { tier: 'outside', views: ['2d', 'iso'], role: 'WAN' },
  patch: { tier: 'network', views: ['rack'], rack: 'patch-24', zone: 'top', order: 0, role: 'Patch panel' },
  firewall: { tier: 'edge', rack: 'firewall-1u', look: 'firewall-1u', iso: 'firewall', zone: 'top', order: 1, color: '#F04A4A', role: 'Firewall' },
  router: { tier: 'edge', rack: 'switch-24', look: 'switch-24', iso: 'switch-1u', zone: 'top', order: 1, color: '#F29A3A', role: 'Router' },
  switch: { tier: 'network', rack: 'switch-1u', look: 'switch-1u', iso: 'switch-1u', zone: 'top', order: 2, card: false, role: 'Switch' },
  server: { tier: 'compute', rack: 'server-2u', look: 'server-2u', iso: 'server-2u', zone: 'top', order: 3, color: '#3CC98A', role: 'Server' },
  hypervisor: { tier: 'compute', rack: 'server-2u', look: 'server-2u', iso: 'server-2u', zone: 'top', order: 3, color: '#3CC98A', role: 'Hypervisor host', plural: 'Hypervisor hosts' },
  storage: { tier: 'storage', rack: 'storage-2u', look: 'storage-2u', iso: 'storage-2u', zone: 'bottom', order: 4, side: 0, color: '#3CC98A', role: 'Storage' },
  backup: { tier: 'storage', rack: 'backup-server', look: 'backup-server', iso: 'backup-server', zone: 'bottom', order: 5, side: 1, color: '#8E6CF0', role: 'Backup server' },
  tape: { tier: 'storage', rack: 'tape-library', look: 'tape-library', iso: 'tape-library', zone: 'bottom', order: 6, side: 2, color: '#F06BA8', role: 'Tape library' },
  ups: { tier: 'storage', views: ['rack'], rack: 'ups-2u', zone: 'bottom', order: 9, role: 'UPS' },
};
// rack units of the drawn fronts (engine/fronts.mjs DEVICES), so the generator needs no engine import
const UNITS = { 'patch-24': 1, 'firewall-1u': 1, 'switch-24': 1, 'switch-1u': 1, 'server-2u': 2, 'storage-2u': 2, 'backup-server': 4, 'tape-library': 4, 'ups-2u': 2, 'ups-3u': 3 };
// iso footprints (components/*.json "size")
const ISO_SIZE = { firewall: [5.6, 4.2, 0.8], 'switch-1u': [9, 7, 0.8], 'server-2u': [9, 7, 1.6], 'storage-2u': [9, 7, 1.6], 'backup-server': [9, 7, 3.2], 'tape-library': [9, 7.5, 3.2] };
// link types the design does not have (hypermodern has lan, wan, san, vpn, backup, replication …); English legends
const LINK_TYPES = {
  lan: { color: '$accent', legend: 'LAN' }, san: { color: '#3CC98A', legend: 'SAN / storage' }, wan: { color: '#F29A3A', legend: 'WAN / internet' },
  vpn: { color: '#F06BA8', dash: [8, 5], legend: 'Site-to-site VPN' }, backup: { color: '#8E6CF0', dash: [10, 6], legend: 'Backup' },
  replication: { color: '#F04A4A', dash: [3, 4], legend: 'Replication' }, copy: { color: '#C77DFF', dash: [10, 6], legend: 'Backup copy' },
  tape: { color: '#F06BA8', dash: [4, 4], legend: 'Tape-out' },
};

// ---------- normalise: expand "*" sites and counts ----------
export function normalise(input) {
  const m = input.model ?? input;
  const sites = m.sites ?? [];
  const sub = (s, site) => typeof s === 'string' && site ? s.replaceAll('{site}', site.id).replaceAll('{SITE}', site.id.toUpperCase()) : s;
  const devices = [], byId = {};
  for (const raw of m.devices ?? []) {
    const list = raw.site === '*' ? sites : [sites.find(s => s.id === raw.site) ?? null];
    for (const site of list) {
      const t = TYPES[raw.type];
      if (!t) throw new Error(`model: unknown device type "${raw.type}" (${Object.keys(TYPES).join(', ')})`);
      const d = { ...raw, site: site?.id ?? null, id: sub(raw.id, site), label: sub(raw.label, site), sub: sub(raw.sub, site), group: sub(raw.group, site), t };
      d.views = raw.views ?? t.views ?? ['2d', 'iso', 'rack'];
      if (raw.rack === false) d.views = d.views.filter(v => v !== 'rack');
      const n = raw.count ?? 1;
      d.members = n > 1 ? Array.from({ length: n }, (_, i) => ({ id: `${d.id}${i + 1}`, label: `${d.label ?? d.id}${i + 1}` })) : [{ id: d.id, label: d.label ?? d.id }];
      if (byId[d.id]) throw new Error(`model: duplicate device id "${d.id}"`);
      byId[d.id] = d; devices.push(d);
    }
  }
  const expand = (list = []) => list.flatMap(l => (String(l.from).includes('{site}') || String(l.to).includes('{site}')
    ? sites.map(s => ({ ...l, from: sub(l.from, s), to: sub(l.to, s) })) : [l]).filter(l => {
      if (!byId[l.from] || !byId[l.to]) throw new Error(`model: link ${l.from} -> ${l.to}: unknown device`);
      return true;
    }));
  return { title: m.title, isoMode: m.isoMode ?? 'mirror', sites, devices, byId, links: expand(m.links), relations: expand(m.relations), layout: m.layout ?? {}, linkTypes: { ...LINK_TYPES, ...(m.linkTypes ?? {}) } };
}

// side order inside a row: lower t.side = closer to the other site (inner); left site reversed
const rowOrder = (M, list, siteIdx) => {
  const s = [...list].sort((a, b) => (a.t.side ?? 0) - (b.t.side ?? 0) || M.devices.indexOf(a) - M.devices.indexOf(b));
  return siteIdx === 0 ? s.reverse() : s;
};
const usedTypes = (M, list) => Object.fromEntries([...new Set(list.map(l => l.type))].filter(t => M.linkTypes[t]).map(t => [t, M.linkTypes[t]]));

// ======================================================================================================
// 2D block diagram: one column per site (mirrored), rows by tier, internet above between the sites
// ======================================================================================================
export function to2d(M) {
  const U = 20, PAD = 14, HEAD = 50, CAP = 19, GAP_ROW = 4.5, GAP_COL = 2, MID = 14, ZPAD = 1.5;
  const over = M.layout['2d'] ?? {};
  // block size in grid units (card = group with title, bare = device only); heights as engine/flat.mjs computes them
  const ratioOf = look => 10.8 / (UNITS[look] ?? 1);
  const blockOf = d => {
    const n = d.members.length, look = d.t.look;
    if (d.t.card === false && n === 1) { const w = 11; return { w, h: (w * U / ratioOf(look) + CAP) / U, bare: true }; }
    const w = n > 1 ? n * 10 + (n - 1) + 1.4 : look === 'tape-library' ? 10.5 : look === 'firewall-1u' ? 11 : 10;
    const dw = n > 1 ? (w * U - 2 * PAD - U * (n - 1)) / n : w * U - 2 * PAD;
    return { w, h: (HEAD + PAD + dw / ratioOf(look) + CAP + PAD) / U };
  };
  const nodes = [], rects = {}, cols = [];
  nodes.push({ kind: 'text', at: [1, 1.2], text: M.title ?? 'Environment', size: 20 });
  const top = 12;   // first row; above it the outside world
  // per site: rows of blocks
  M.sites.forEach((site, si) => {
    const rows = TIERS.slice(1).map(tier => rowOrder(M, M.devices.filter(d => d.site === site.id && d.t.tier === tier && d.views.includes('2d')), si))
      .filter(r => r.length).map(r => r.map(d => ({ d, ...blockOf(d) })));
    const width = Math.max(...rows.map(r => r.reduce((a, b) => a + b.w, 0) + GAP_COL * (r.length - 1)));
    cols.push({ site, rows, width });
  });
  // column x positions: site 0 at the left, then MID gap; all columns the same width (mirror image)
  const colW = Math.max(...cols.map(c => c.width)) + 2 * ZPAD + 1;
  let y0 = top + 2.5;
  const rowY = [];   // shared row heights across sites, so the tiers line up
  const tierRows = TIERS.slice(1).filter(t => cols.some(c => c.rows.some(r => r[0].d.t.tier === t)));
  for (const tier of tierRows) {
    const h = Math.max(...cols.flatMap(c => c.rows.filter(r => r[0].d.t.tier === tier).flatMap(r => r.map(b => b.h))));
    rowY.push({ tier, y: y0, h });
    y0 += h + GAP_ROW;
  }
  const bottom = y0 - GAP_ROW + ZPAD;
  cols.forEach((c, si) => {
    // layout.sites[id]["2d"] = [dx, dy] moves the whole site (editor), relative to its automatic column
    const [ox, oy] = M.layout.sites?.[c.site.id]?.['2d'] ?? [0, 0];
    const x0 = 1 + si * (colW + MID) + ox, cx = x0 + colW / 2;
    c.x0 = x0; c.oy = oy;
    for (const row of c.rows) {
      const ry = rowY.find(r => r.tier === row[0].d.t.tier);
      const total = row.reduce((a, b) => a + b.w, 0) + GAP_COL * (row.length - 1);
      // single block: centred; several: centred, inner one pushed to the inner edge if there is room
      let x = cx - total / 2;
      for (const b of row) {
        const at = over[b.d.id] ?? [r2(x), r2(ry.y + oy)];
        b.at = at; rects[b.d.id] = { x: at[0], y: at[1], w: b.w, h: b.h };
        x += b.w + GAP_COL;
      }
    }
  });
  // zones around each site (bounding box of its blocks, so overrides stay inside)
  cols.forEach((c, si) => {
    const rs = c.rows.flat().map(b => rects[b.d.id]);
    // top edge through the middle of the edge tier: the firewall sits on the site perimeter
    const er = c.rows.flat().filter(b => b.d.t.tier === 'edge').map(b => rects[b.d.id]);
    const zx = Math.min(c.x0, ...rs.map(r => r.x - ZPAD)), zy = er.length ? r2(Math.min(...er.map(r => r.y + r.h * 0.35))) : top + c.oy, zr = Math.max(c.x0 + colW, ...rs.map(r => r.x + r.w + ZPAD)), zb = Math.max(bottom + c.oy, ...rs.map(r => r.y + r.h + ZPAD));
    nodes.push({ kind: 'zone', at: [r2(zx), zy], size: [r2(zr - zx), r2(zb - zy)], title: c.site.name + (c.site.sub ? ` · ${c.site.sub}` : ''), ...(si % 2 ? { labelAt: 'top-right' } : {}) });
    c.zone = { x: zx, y: zy, r: zr, b: zb };
  });
  // device blocks
  for (const c of cols) for (const b of c.rows.flat()) {
    const d = b.d;
    // card: role as title, the model's "sub" below it; device: name under the front, "model" (if given) on the right
    const dev = m => ({ id: m.id, look: d.t.look, label: m.label, ...(d.model ? { sub: d.model } : (d.members.length > 1 || b.bare) && d.sub ? { sub: d.sub } : {}) });
    if (b.bare) nodes.push({ kind: 'device', ...dev(d.members[0]), id: d.id, at: b.at, w: b.w });
    else nodes.push({
      kind: 'group', id: d.id, at: b.at, size: [b.w], title: d.group ?? (d.members.length > 1 ? d.t.plural ?? d.t.role + 's' : d.t.role),
      sub: d.members.length > 1 ? `${d.members.length} × ${d.t.role}` : d.sub ?? '', color: d.t.color ?? '$accent',
      ...(d.members.length > 1 ? { layout: 'row', gap: 1 } : {}),
      devices: d.members.map(m => d.members.length > 1 ? dev(m) : { ...dev(m), id: `${d.id}-front` }),
    });
  }
  // outside world: centred between the sites above the zones
  const outside = M.devices.filter(d => d.t.tier === 'outside' && d.views.includes('2d'));
  const midX = cols.length > 1 ? (cols[0].zone.r + cols[1].zone.x) / 2 : cols[0].x0 + colW / 2;
  outside.forEach((d, i) => {
    const at = over[d.id] ?? [r2(midX + (i - (outside.length - 1) / 2) * 12), 6];
    nodes.push({ kind: 'cloud', id: d.id, at, size: 8, title: d.label ?? d.t.role.toUpperCase() });
    rects[d.id] = { x: at[0] - 3.9, y: at[1] - 3, w: 7.8, h: 4.8, cloud: true };
  });
  // connections
  const siteIdx = id => M.sites.findIndex(s => s.id === M.byId[id]?.site);
  // the block is the last one of its row in the direction of the other site (nothing between it and the gap)
  const facing = (id, right) => { const d = M.byId[id], c = cols[siteIdx(id)], row = c?.rows.find(r => r.some(b => b.d === d)); return row && (right ? row.at(-1).d === d : row[0].d === d); };
  let lane = 0, laneTop = 0;
  const edge = (l, relation) => {
    const A = M.byId[l.from], B = M.byId[l.to];
    if (!A.views.includes('2d') || !B.views.includes('2d')) return [];
    const base = { type: l.type, ...(relation ? { arrow: l.both ? 'both' : 'end' } : { arrow: 'none' }), ...(l.label ? { label: l.label } : {}) };
    // fan out: a network device to every member of a cluster
    const fan = (a, b) => b.members.length > 1 && (a.t.tier === 'network' || a.t.tier === 'edge');
    if (fan(A, B)) return B.members.map(m => ({ ...base, from: `${A.id}:${tierIdx(A) < tierIdx(B) ? 'bottom' : 'top'}`, to: `${m.id}:${tierIdx(A) < tierIdx(B) ? 'top' : 'bottom'}` }));
    if (fan(B, A)) return A.members.map(m => ({ ...base, from: `${m.id}:${tierIdx(A) < tierIdx(B) ? 'bottom' : 'top'}`, to: `${B.id}:${tierIdx(A) < tierIdx(B) ? 'top' : 'bottom'}` }));
    const sa = siteIdx(A.id), sb = siteIdx(B.id);
    if (A.t.tier === 'outside' || B.t.tier === 'outside') {
      const [dev, out] = A.t.tier === 'outside' ? [B, A] : [A, B];
      const side = siteIdx(dev.id) === 0 ? 'left' : 'right';
      const e = { ...base, from: `${dev.id}:top`, to: `${out.id}:${side}`, via: [[r2(rects[dev.id].x + rects[dev.id].w / 2), rects[out.id].y + 2.4]] };
      return [e];
    }
    if (sa !== sb && sa >= 0 && sb >= 0) {
      // across sites: straight between the inner sides if both are the innermost block of the same tier, else a bus lane under the zones
      // (only neighbouring sites; further apart, the straight line would cross the site in between)
      if (A.t.tier === B.t.tier && Math.abs(sa - sb) === 1 && facing(A.id, sa < sb) && facing(B.id, sb < sa)) return [{ ...base, from: `${A.id}:${sa < sb ? 'right' : 'left'}`, to: `${B.id}:${sa < sb ? 'left' : 'right'}` }];
      const ra = rects[A.id], rb = rects[B.id];
      if (tierIdx(A) <= TIERS.indexOf('edge') && tierIdx(B) <= TIERS.indexOf('edge')) {
        // edge tier: a lane above the zones (between the zones and the outside world)
        const yt = Math.min(...cols.map(c => c.zone.y)) - 3 - 1.4 * laneTop++;
        const xa = ra.x + ra.w * (sa < sb ? 0.75 : 0.25), xb = rb.x + rb.w * (sa < sb ? 0.25 : 0.75);
        return [{ ...base, from: `${A.id}:top:${sa < sb ? 0.75 : 0.25}`, to: `${B.id}:top:${sa < sb ? 0.25 : 0.75}`, via: [[r2(xa), r2(yt)], [r2(xb), r2(yt)]] }];
      }
      const yl = Math.max(...cols.map(c => c.zone.b)) - 1.2 - 1.4 * lane++;
      const xa = ra.x + ra.w * (sa < sb ? 0.66 : 0.34), xb = rb.x + rb.w * (sa < sb ? 0.34 : 0.66);
      return [{ ...base, from: `${A.id}:bottom:${sa < sb ? 0.66 : 0.34}`, to: `${B.id}:bottom:${sa < sb ? 0.34 : 0.66}`, via: [[r2(xa), r2(yl)], [r2(xb), r2(yl)]] }];
    }
    return [{ ...base, from: A.id, to: B.id }];
  };
  const tierIdx = d => TIERS.indexOf(d.t.tier);
  const maxB = Math.max(...cols.map(c => c.zone.b));
  // relations (logical states): relation arcs. Facing blocks of neighbouring sites: a bow over the gap between them;
  // otherwise from the bottom of one block to the bottom of the other, bowing below the zones (never through blocks)
  const arcOf = rel => {
    const A = M.byId[rel.from], B = M.byId[rel.to];
    if (!A.views.includes('2d') || !B.views.includes('2d')) return [];
    const sa = siteIdx(A.id), sb = siteIdx(B.id);
    const base = { kind: 'arc', label: rel.label ?? rel.type, color: M.linkTypes[rel.type]?.color ?? '#3CC98A', heads: rel.both ? 'both' : 'end', ...(rel.dash ? { dash: rel.dash } : {}) };
    if (A.t.tier === B.t.tier && Math.abs(sa - sb) === 1 && facing(A.id, sa < sb) && facing(B.id, sb < sa)) return [{ ...base, from: A.id, to: B.id }];
    const ra = rects[A.id], rb = rects[B.id], yb = Math.max(ra.y + ra.h, rb.y + rb.h);
    return [{ ...base, from: `${A.id}:bottom`, to: `${B.id}:bottom`, bend: 'down', height: r2(maxB - yb + 3) }];
  };
  const conns = [...M.links.flatMap(l => edge(l, false)), ...M.relations.flatMap(arcOf)];
  return {
    view: '2d', unit: U, links: usedTypes(M, M.links),
    legend: { at: [r2(midX - 8), r2(maxB + 7)], title: 'LEGEND' },
    nodes: [...nodes, ...conns],
  };
}

// ======================================================================================================
// Iso: every site is laid out in its own local grid (tiers along +y = back to front, row members along x, the inner
// side = +x end, the edge tier on the back edge of the zone). Two sites: the second is the mirror image of its own
// local layout around the vertical picture axis (grid x - y = K, the same mapping as "kind": "site" mirror in
// engine/sites.mjs): (x, y) -> (y + K, x - K), boxes turn ("facing": "x") so that their fronts stay visible.
// More sites: shifted copies along x. Lines enter boxes on visible faces (front +y, right +x) where possible;
// relations are relation arcs (arc), the VPN is a beam that runs through a glass tube.
// ======================================================================================================
export function toIso(M) {
  const over = M.layout.iso ?? {};
  const GAPX = 3, GAPY = 6, STACK = 4, GAPSITE = 10, ZM = 3;
  const fp = d => {   // floor footprint of a block [w, d, h]; clusters of <= STACK stack up
    const s = ISO_SIZE[d.t.iso] ?? [9, 7, 1.6], n = d.members.length;
    return n > 1 && n <= STACK ? [s[0], s[1], s[2] * n] : n > 1 ? [n * s[0] + (n - 1) * 1.5, s[1], s[2]] : s;
  };
  const inSite = (site, tier) => M.devices.filter(d => d.site === site.id && d.t.tier === tier && d.views.includes('iso'));
  // shared tier rows (depth = deepest block of that tier in any site), so mirrored halves line up
  const tiers = TIERS.slice(1).filter(t => M.sites.some(s => inSite(s, t).length));
  const rowY = {};
  let y = 0;
  for (const t of tiers) { const depth = Math.max(...M.sites.flatMap(s => inSite(s, t).map(d => fp(d)[1]))); rowY[t] = { y, depth }; y += depth + GAPY; }
  const rowsOf = site => tiers.map(t => rowOrder(M, inSite(site, t), 0)).filter(r => r.length);   // inner block last (+x end)
  const rowW = r => r.reduce((a, d) => a + fp(d)[0], 0) + GAPX * (r.length - 1);
  const W = Math.max(...M.sites.flatMap(s => rowsOf(s).map(rowW)));
  // "mirror" (default): sites side by side along x, every second site's layout mirrored across the line between them
  // (fronts keep facing +y); "symmetric" (two sites): a true mirror image of the picture around a vertical screen line
  const symmetric = M.isoMode === 'symmetric' && M.sites.length === 2;
  const mirror = symmetric;

  // ---- local layout per site: blocks and zone ----
  const local = M.sites.map(site => {
    const rect = {}, boxes = [];
    for (const r of rowsOf(site)) {
      const w = rowW(r), { y: ry, depth } = rowY[r[0].t.tier];
      let x = r.length === 1 ? (W - w) / 2 : W - w;
      for (const d of r) {
        const f = fp(d), at = [r2(x), r2(ry + (depth - f[1]) / 2)];
        x += f[0] + GAPX;
        rect[d.id] = { x: at[0], y: at[1], w: f[0], d: f[1], h: f[2] };
        boxes.push(d);
      }
    }
    const rs = Object.values(rect), edge = M.devices.filter(d => d.site === site.id && d.t.tier === 'edge' && rect[d.id]).map(d => rect[d.id]);
    const zone = { x0: Math.min(0, ...rs.map(r => r.x)) - ZM, x1: Math.max(W, ...rs.map(r => r.x + r.w)) + ZM, y1: Math.max(...rs.map(r => r.y + r.d)) + ZM,
      y0: edge.length ? Math.min(...edge.map(r => r.y + r.d / 2)) : Math.min(...rs.map(r => r.y)) - ZM };
    return { site, rect, boxes, zone };
  });
  // ---- placement of each site: as it is, mirror image (site 2 of 2) or shifted copy ----
  const smax = Math.max(...local.map(L => L.zone.x1 - L.zone.y0));
  const K = r2(smax + GAPSITE / 2);
  const span = Math.max(...local.map(L => L.zone.x1 - L.zone.x0)) + GAPSITE;
  // sites in rows of two going into the depth (A B / C D / ...), so more sites do not stretch the picture sideways;
  // the second site of a row is mirrored across the line between the two. layout.sites[id].iso = [dx, dy] moves a
  // whole site on the floor (editor), relative to this automatic place.
  const depthSpan = Math.max(...local.map(L => L.zone.y1 - L.zone.y0)) + GAPSITE;
  const moved = si => M.layout.sites?.[M.sites[si].id]?.iso ?? [0, 0];
  const place = M.sites.map((s, si) => {
    const [ox, oy] = moved(si);
    if (symmetric && si === 1) return { pt: ([x, y]) => [r2(y + K + ox), r2(x - K + oy)], rect: r => ({ x: r2(r.y + K + ox), y: r2(r.x - K + oy), w: r.d, d: r.w, h: r.h }), turn: true };
    const z = local[si].zone, c = z.x0 + z.x1, dx = (si % 2) * span + ox, dy = Math.floor(si / 2) * depthSpan + oy;
    if (si % 2) return { pt: ([x, y]) => [r2(c - x + dx), r2(y + dy)], rect: r => ({ ...r, x: r2(c - r.x - r.w + dx), y: r2(r.y + dy) }), turn: false, flipX: true };
    return { pt: ([x, y]) => [r2(x + dx), r2(y + dy)], rect: r => ({ ...r, x: r2(r.x + dx), y: r2(r.y + dy) }), turn: false };
  });

  // ---- boxes, tags and zones in scene coordinates ----
  const rect = {}, nodes = [], tags = [];
  local.forEach((L, si) => {
    const P = place[si];
    for (const d of L.boxes) {
      const R = P.rect(L.rect[d.id]);
      if (over[d.id]) { R.x = over[d.id][0]; R.y = over[d.id][1]; }   // override: scene coordinates of the block
      rect[d.id] = R;
      const s = ISO_SIZE[d.t.iso] ?? [9, 7, 1.6], n = d.members.length, stacked = n > 1 && n <= STACK;
      d.members.forEach((m, i) => {
        const off = stacked ? [0, 0] : P.turn ? [0, i * (s[0] + 1.5)] : P.flipX ? [R.w - s[0] - i * (s[0] + 1.5), 0] : [i * (s[0] + 1.5), 0];
        nodes.push({ use: d.t.iso, id: m.id, at: [r2(R.x + off[0]), r2(R.y + off[1]), stacked ? r2(i * s[2]) : 0], ...(P.turn ? { facing: 'x' } : {}) });
      });
      tags.push({ use: 'tag', for: stacked ? d.members.at(-1).id : d.members[0].id, title: n > 1 ? `${d.members[0].label} … ${d.members.at(-1).label}` : d.label ?? d.id, sub: d.group ?? d.sub ?? d.t.role, size: 0.58 });
    }
    // zone in scene coordinates (the local rectangle mapped, grown around moved blocks); label outside the front
    // edge (edge 2); the mirrored half like engine/sites.mjs (corner order reversed, label on edge 0, at 1-at)
    const z = L.zone, c = [[z.x0, z.y0], [z.x1, z.y1]].map(p => P.pt(p));
    let X0 = Math.min(c[0][0], c[1][0]), X1 = Math.max(c[0][0], c[1][0]), Y0 = Math.min(c[0][1], c[1][1]), Y1 = Math.max(c[0][1], c[1][1]);
    for (const d of L.boxes) if (over[d.id]) { const R = rect[d.id]; X0 = Math.min(X0, R.x - ZM); X1 = Math.max(X1, R.x + R.w + ZM); Y0 = Math.min(Y0, R.y - ZM); Y1 = Math.max(Y1, R.y + R.d + ZM); }
    [X0, X1, Y0, Y1] = [X0, X1, Y0, Y1].map(r2);
    let poly = P.turn ? [[X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]] : [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]];
    let label = [{ text: L.site.name, edge: 2, at: 0.5, offset: -1.3, size: 1.2, color: '#ffffff', opacity: 0.9, italic: true },
      ...(L.site.sub ? [{ text: L.site.sub, edge: 2, at: 0.5, offset: -2.5, size: 0.55, color: '#9FB3CC' }] : [])];
    if (P.turn) label = label.map(l => ({ ...l, edge: 0, at: 1 - l.at }));
    nodes.unshift({ use: 'zone', poly, fill: null, stroke: '#ffffff', width: 3, dash: [16, 10], label });
  });

  // ---- outside world: behind the edge tier, on the mirror axis (or centred) ----
  const outside = M.devices.filter(d => d.t.tier === 'outside' && d.views.includes('iso'));
  const edges = M.devices.filter(d => d.t.tier === 'edge' && rect[d.id]);
  outside.forEach((d, i) => {
    let at;
    if (mirror) {
      const depth = Math.min(...(edges.length ? edges : M.devices.filter(e => rect[e.id])).map(e => rect[e.id].x + rect[e.id].y)) - 14;
      at = [r2((depth + K) / 2 + i * 6), r2((depth - K) / 2 + i * 6)];   // on the axis x - y = K, depth x + y
    } else {
      // behind the edge tier, between the first two sites (on the mirror line) or centred over one site
      const cs = (edges.length ? edges : M.devices.filter(e => rect[e.id])).map(e => rect[e.id]);
      // between the first two sites (in the gap between their zones, moved sites included) or centred over one site
      const zx = si => { const P = place[si], a = P.pt([local[si].zone.x0, local[si].zone.y0])[0], b = P.pt([local[si].zone.x1, local[si].zone.y0])[0]; return [Math.min(a, b), Math.max(a, b)]; };
      const mid = M.sites.length > 1 ? (zx(0)[1] + zx(1)[0]) / 2 : cs.reduce((a, r) => a + r.x + r.w / 2, 0) / Math.max(cs.length, 1);
      at = [r2(mid + i * 10), r2(Math.min(...cs.map(r => r.y)) - 10)];
    }
    at = over[d.id] ?? at;
    nodes.push({ use: 'cloud', id: d.id, at, title: d.label ?? d.t.role.toUpperCase(), size: 3.2 });
    rect[d.id] = { x: at[0] - 0.5, y: at[1] - 0.5, w: 1, d: 1, point: true };
  });

  // ---- routing: orthogonal floor routes; visible faces (front = y + d, right = x + w) preferred ----
  const segHits = (a, b, r) => {
    const m = 0.4, x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    return x1 > r.x - m && x0 < r.x + r.w + m && y1 > r.y - m && y0 < r.y + r.d + m;
  };
  const segInside = (a, b, r) => {
    const m = 0.05, x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    return x1 > r.x + m && x0 < r.x + r.w - m && y1 > r.y + m && y0 < r.y + r.d - m;
  };
  const drawn = [];
  const overlap = (p, q) => {
    let c = 0;
    for (const [a, b] of drawn) {
      const hz = Math.abs(p[1] - q[1]) < 0.01;
      if (hz && Math.abs(a[1] - b[1]) < 0.01 && Math.abs(a[1] - p[1]) < 0.5 && Math.min(Math.max(p[0], q[0]), Math.max(a[0], b[0])) - Math.max(Math.min(p[0], q[0]), Math.min(a[0], b[0])) > 0.5) c += 60;
      if (!hz && Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[0] - p[0]) < 0.5 && Math.min(Math.max(p[1], q[1]), Math.max(a[1], b[1])) - Math.max(Math.min(p[1], q[1]), Math.min(a[1], b[1])) > 0.5) c += 60;
    }
    return c;
  };
  const cost = (pts, skip, hidden) => {
    let c = hidden;
    for (let i = 0; i < pts.length - 1; i++) {
      // other boxes with a margin; the two end boxes only when a segment runs through their inside
      for (const [id, r] of Object.entries(rect)) if (!r.point && (skip.includes(id) ? segInside(pts[i], pts[i + 1], r) : segHits(pts[i], pts[i + 1], r))) c += 100;
      c += Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]) + overlap(pts[i], pts[i + 1]);
    }
    return c + pts.length * 2;
  };
  // the middle of a face and its outward normal; back and left faces are hidden behind the box (penalty grows with its height)
  const FACES = { front: [[0.5, 1], [0, 1]], right: [[1, 0.5], [1, 0]], back: [[0.5, 0], [0, -1]], left: [[0, 0.5], [-1, 0]] };
  const face = (R, f) => { const [[u, v], n] = FACES[f]; return { p: [R.x + R.w * u, R.y + R.d * v], n }; };
  const simplify = pts => pts.filter((p, i, arr) => i === 0 || Math.abs(p[0] - arr[i - 1][0]) > 1e-6 || Math.abs(p[1] - arr[i - 1][1]) > 1e-6)
    .filter((p, i, arr) => {
      if (i === 0 || i === arr.length - 1) return true;
      const a = arr[i - 1], b = arr[i + 1];
      return !((Math.abs(a[0] - p[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) || (Math.abs(a[1] - p[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6));
    });
  const route = (ia, ib) => {
    const A = rect[ia], B = rect[ib];
    let best;
    if (B.point) {   // outside world: out at the back, then across
      const cxA = A.x + A.w / 2, cyB = B.y + 0.5, cxB = B.x + 0.5;
      best = [[cxA, A.y], [cxA, cyB], [cxB, cyB]].map(q => q.map(r2));
    } else {
      const cands = [];
      for (const fa of Object.keys(FACES)) for (const fb of Object.keys(FACES)) {
        const a = face(A, fa), b = face(B, fb), o = 1.2;
        const a1 = [a.p[0] + a.n[0] * o, a.p[1] + a.n[1] * o], b1 = [b.p[0] + b.n[0] * o, b.p[1] + b.n[1] * o];
        const hidden = (/back|left/.test(fa) ? 40 + 15 * (A.h ?? 1) : 0) + (/back|left/.test(fb) ? 40 + 15 * (B.h ?? 1) : 0);
        for (const mid of [[b1[0], a1[1]], [a1[0], b1[1]]]) cands.push({ p: simplify([a.p, a1, mid, b1, b.p].map(q => q.map(r2))), hidden });
      }
      best = cands.map(c => ({ ...c, c: cost(c.p, [ia, ib], c.hidden) })).sort((p, q) => p.c - q.c)[0].p;
    }
    for (let i = 0; i < best.length - 1; i++) drawn.push([best[i], best[i + 1]]);
    return best;
  };
  const tube = (a, b, l, k) => ({ use: 'tunnel', from: [r2(a[0] + (b[0] - a[0]) * k), r2(a[1] + (b[1] - a[1]) * k)], to: [r2(b[0] - (b[0] - a[0]) * k), r2(b[1] - (b[1] - a[1]) * k)],
    label: { text: l.label ?? 'VPN', size: 0.6 }, legend: l.label ?? 'Site-to-site VPN' });
  const lines = [];
  for (const l of M.links) {
    if (!rect[l.from] || !rect[l.to]) continue;
    const A = M.byId[l.from], B = M.byId[l.to];
    const n = Math.max(A.members.length, B.members.length);
    const fan = n > 1 && (A.t.tier === 'network' || B.t.tier === 'network');
    const [ia, ib] = rect[l.from].point ? [l.to, l.from] : [l.from, l.to];
    if (l.type === 'vpn') {
      let p;
      const sa = M.sites.findIndex(s => s.id === A.site), sb = M.sites.findIndex(s => s.id === B.site);
      if (mirror && sa >= 0 && sb >= 0 && sa !== sb) {
        // between the mirrored halves: right face of the left one to the front face of the right one, a horizontal
        // line on screen across the middle
        const [Lr, Rr] = sa === 0 ? [rect[ia], rect[ib]] : [rect[ib], rect[ia]];
        p = [[r2(Lr.x + Lr.w), r2(Lr.y + Lr.d / 2)], [r2(Rr.x + Rr.w / 2), r2(Rr.y + Rr.d)]];
      } else if (rect[ia] && rect[ib] && !rect[ib].point && Math.abs((rect[ia].y + rect[ia].d / 2) - (rect[ib].y + rect[ib].d / 2)) < 0.01) {
        // same row (firewalls of neighbouring sites on the back edge): straight between the facing sides
        const [Lr, Rr] = rect[ia].x < rect[ib].x ? [rect[ia], rect[ib]] : [rect[ib], rect[ia]], cy = r2(Lr.y + Lr.d / 2);
        p = [[r2(Lr.x + Lr.w), cy], [r2(Rr.x), cy]];
      } else p = route(ia, ib);
      // the VPN is a beam (thin lines are not lifted into a tube) running through a glass tube on its longest segment
      lines.push({ use: 'beam', type: 'vpn', path: p, legend: false, label: [] });
      let best = 0;
      for (let i = 1; i < p.length - 1; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > Math.hypot(p[best + 1][0] - p[best][0], p[best + 1][1] - p[best][1])) best = i;
      lines.push(tube(p[best], p[best + 1], l, 0.22));
      continue;
    }
    lines.push({ use: 'line', type: l.type, path: route(ia, ib), width: 3, ...(fan ? { bond: n } : {}) });
  }
  // relations: relation arcs between the blocks (label at the apex), in the colour of the relation type
  const top = id => { const d = M.byId[id]; return d.members.length > 1 && d.members.length <= STACK ? d.members.at(-1).id : d.members[0].id; };
  const arcs = M.relations.filter(r => rect[r.from] && rect[r.to]).map(rel => ({ use: 'arc', from: top(rel.from), to: top(rel.to), label: rel.label ?? rel.type,
    color: M.linkTypes[rel.type]?.color ?? '#3CC98A', heads: rel.both ? 'both' : 'end', ...(rel.dash ? { dash: rel.dash } : {}) }));
  return { links: usedTypes(M, M.links), legend: { font: 24, position: 'bottom-left', title: 'LEGEND' }, nodes: [...nodes.filter(n => n.use === 'zone'), ...lines, ...nodes.filter(n => n.use !== 'zone'), ...tags, ...arcs] };
}

// ======================================================================================================
// Rack: one cabinet per site. Zone "top" packs downwards from the top unit (patch, firewall, switch, servers),
// zone "bottom" upwards from U1 (UPS, tape, backup, storage: heavy at the bottom); free units stay in the middle
// ======================================================================================================
export function toRacks(M) {
  const over = M.layout.rack ?? {};
  return M.sites.map(site => {
    const units = site.rack?.units ?? 42;
    const used = new Array(units + 2).fill(false);
    const items = [];
    const take = (u, h) => { for (let k = u; k < u + h; k++) { if (k < 1 || k > units || used[k]) return false; } for (let k = u; k < u + h; k++) used[k] = true; return true; };
    const devs = M.devices.filter(d => d.site === site.id && d.views.includes('rack') && d.t.rack)
      .flatMap(d => d.members.map(m => ({ d, m, use: d.u && d.t.rack === 'ups-2u' ? `ups-${d.u}u` : d.t.rack })));
    for (const x of devs) x.h = x.d.u && !String(x.use).startsWith('ups') ? x.d.u : UNITS[x.use] ?? 1;
    const item = (x, u) => ({ id: x.m.id, u, use: x.use, label: x.m.label, ...(x.d.sub ? { sub: x.d.sub } : { sub: x.d.t.role }), ...(x.h !== UNITS[x.use] ? { height: x.h } : {}), ...(['patch', 'ups'].includes(x.d.type) ? {} : { status: 'active' }) });
    // overrides first
    for (const x of devs) if (over[x.m.id] != null) {
      if (!take(over[x.m.id], x.h)) throw new Error(`rack ${site.id}: ${x.m.id} at U${over[x.m.id]} collides or overhangs`);
      items.push(item(x, over[x.m.id])); x.done = true;
    }
    const sorted = devs.filter(x => !x.done).sort((a, b) => a.d.t.order - b.d.t.order);
    // top zone: from the top, one free unit between different tiers (cable management)
    let cur = units, prevOrder = null;
    for (const x of sorted.filter(x => x.d.t.zone === 'top')) {
      if (prevOrder != null && prevOrder !== x.d.t.order) cur -= 1;
      let u = cur - x.h + 1;
      while (u >= 1 && !take(u, x.h)) u--;
      if (u < 1) throw new Error(`rack ${site.id}: no room for ${x.m.id}`);
      items.push(item(x, u)); cur = u - 1; prevOrder = x.d.t.order;
    }
    // bottom zone: from U1 upwards, reversed order (UPS lowest)
    cur = 1; prevOrder = null;
    for (const x of sorted.filter(x => x.d.t.zone === 'bottom').reverse()) {
      if (prevOrder != null && prevOrder !== x.d.t.order) cur += 1;
      let u = cur;
      while (u + x.h - 1 <= units && !take(u, x.h)) u++;
      if (u + x.h - 1 > units) throw new Error(`rack ${site.id}: no room for ${x.m.id}`);
      items.push(item(x, u)); cur = u + x.h; prevOrder = x.d.t.order;
    }
    items.sort((a, b) => b.u - a.u);
    return { title: site.rack?.title ?? `${site.name} · Rack 1`, units, items };
  });
}

// ======================================================================================================
// Free annotations (tools/edit.mjs): model "annotations": { "2d": [...], "iso": [...] }, appended to the generated
// scene as plain nodes (drawn on top, part of every export). A separate step after to2d / toIso.
//   { id, type: "text",  at: [x, y], text, size?, color? }
//   { id, type: "arrow", from: [x, y], to: [x, y], color? }
//   { id, type: "rect",  at: [x, y], size: [w, h], text?, color? }
// 2D: grid units (arrow = an orthogonal connector with an arrow head); iso: floor grid units (z = 0).
// Node ids are "note:<id>" (a colon never occurs in device ids, which link anchors split on).
// ======================================================================================================
export const NOTE_COLOR = '#F2C230';
export function annotate(scene, list = [], view = scene.view === '2d' ? '2d' : 'iso') {
  if (!list?.length) return scene;
  const nodes = [], id = a => `note:${a.id}`;
  for (const a of list) {
    const c = a.color ?? NOTE_COLOR;
    if (view === '2d') {
      if (a.type === 'text') nodes.push({ kind: 'text', id: id(a), at: a.at, text: a.text ?? '', size: a.size ?? 16, color: a.color ?? '$text', weight: 600 });
      else if (a.type === 'arrow') nodes.push({ kind: 'link', id: id(a), from: a.from, to: a.to, type: 'annotation', color: c, arrow: 'end' });
      else if (a.type === 'rect') nodes.push({ kind: 'zone', id: id(a), at: a.at, size: a.size, color: c, ...(a.text ? { title: a.text } : {}) });
    } else {
      if (a.type === 'text') nodes.push({ kind: 'text', id: id(a), at: [a.at[0], a.at[1], 0], dir: [1, -1], mode: 'upright', value: a.text ?? '', size: a.size ?? 0.6, color: a.color ?? '#ffffff', weight: 600 });
      else if (a.type === 'arrow') {
        // shaft plus a V-shaped head at "to", one polyline on the floor
        const [x0, y0] = a.from, [x1, y1] = a.to, L = Math.hypot(x1 - x0, y1 - y0) || 1, d = [(x1 - x0) / L, (y1 - y0) / L], n = [-d[1], d[0]], k = Math.min(1.2, L / 3);
        const wing = s => [r2(x1 - d[0] * k + n[0] * k * 0.6 * s), r2(y1 - d[1] * k + n[1] * k * 0.6 * s)];
        nodes.push({ kind: 'line', id: id(a), path: [a.from, a.to, wing(1), a.to, wing(-1)], stroke: c, width: 3 });
      } else if (a.type === 'rect') {
        const [x, y] = a.at, [w, h] = a.size;
        nodes.push({ kind: 'zone', id: id(a), poly: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], stroke: c, width: 2.5, dash: [8, 6], fill: c, fillOpacity: 0.08,
          label: a.text ? [{ text: a.text, edge: 0, at: 0.5, offset: 0.8, size: 0.7, color: c }] : [] });
      }
    }
  }
  const arrow2d = view === '2d' && nodes.some(n => n.type === 'annotation');
  return { ...scene, ...(arrow2d ? { links: { ...(scene.links ?? {}), annotation: { color: NOTE_COLOR, legend: false } } } : {}), nodes: [...scene.nodes, ...nodes] };
}

// all scenes of a model: 2d and iso (with annotations), one rack scene per site and all racks side by side
export function generate(input) {
  const M = normalise(input), notes = (input.model ?? input).annotations ?? {};
  const racks = toRacks(M);
  return {
    M,
    scenes: {
      '2d': annotate(to2d(M), notes['2d'], '2d'), iso: annotate(toIso(M), notes.iso, 'iso'),
      ...Object.fromEntries(racks.map((r, i) => [`rack-${M.sites[i].id}`, { view: 'rack', racks: [r] }])), racks: { view: 'rack', racks },
    },
  };
}

// ---------- CLI ----------
// (compared with ROOT, not the module URL, so the module also goes into the bundles of tools/bundler.mjs, where the
// CLI never runs; process may be a stand-in without argv there)
if (process.argv?.[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'tools', 'model.mjs')) {
  const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
  const file = args.find((a, i) => !a.startsWith('--') && !['--out', '--scale', '--audience'].includes(args[i - 1]));
  if (!file) { console.error('usage: node tools/model.mjs <model.json> [--out <dir>] [--render] [--scale N] [--audience intern|extern]'); process.exit(1); }
  const { scenes } = generate(JSON.parse(fs.readFileSync(file, 'utf8')));
  const out = path.resolve(opt('--out') ?? path.join(path.dirname(file), 'out', path.basename(file).replace(/(\.model)?\.json$/, '')));
  fs.mkdirSync(out, { recursive: true });
  for (const [name, s] of Object.entries(scenes)) fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(s, null, 1) + '\n');
  console.log(`scenes -> ${out}: ${Object.keys(scenes).join(', ')}`);
  if (args.includes('--render')) for (const name of Object.keys(scenes)) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'engine/render.mjs'), path.join(out, `${name}.json`), '--out', path.join(out, 'render'), '--scale', opt('--scale') ?? '1', '--json', ...(opt('--audience') ? ['--audience', opt('--audience')] : [])], { encoding: 'utf8' });
    const j = (() => { try { return JSON.parse(r.stdout); } catch { return null; } })();
    console.log(`${name}: ${j?.ok === false ? 'ERROR ' + j.error : r.status ? 'ERROR ' + (r.stderr || r.stdout) : 'ok'}`);
  }
}
