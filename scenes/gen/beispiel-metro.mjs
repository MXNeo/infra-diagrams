// Example 10 (fictitious): metro storage cluster across two data centres and a quorum site,
// per data centre one vSphere cluster (3 × Dell), firewall, Veeam repository; tape library in DC 2 only.
// node scenes/gen/beispiel-metro.mjs  ->  examples/10-metro-storage-cluster/iso.json, 2d.json, rack.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'examples', '10-metro-storage-cluster');

// link types of the scene (in addition to the design's lan, wan, san, backup, replication)
const LINKS = {
  quorum: { color: '#F2C94C', dash: [12, 7], legend: 'Quorum (witness)' },
  copy: { color: '#C77DFF', dash: [10, 6], legend: 'Backup copy (Veeam Backup Copy)' },
  tape: { color: '#F06BA8', dash: [4, 4], legend: 'Tape-out' },
};

// the flow as the badges number it (iso: badges, 2D: pills + legend)
const FLOWS = {
  1: 'Synchronous replication DC 1 ↔ DC 2',
  2: 'Quorum: witness ↔ both storage nodes',
  3: 'Backup to disk at the same site',
  4: 'Nightly backup copy DC 1 → DC 2 (changed blocks)',
  5: 'Nightly backup copy DC 2 → DC 1 (changed blocks)',
  6: 'Weekly tape-out, all backup data (DC 2 only)',
};

// vendor brands set explicitly (the base devices are neutral): Dell servers, FortiGate firewalls
const BRAND = { 'server-2u': 'dell', 'server-1u': 'dell', firewall: 'fortinet', 'firewall-1u': 'fortinet' };
const brands = (...names) => Object.fromEntries(names.map(n => [n, { faces: { top: { brand: { id: BRAND[n] } }, front: { brand: { id: BRAND[n] } } } }]));

// ---------------------------------------------------------------- iso
const LABEL = { size: 0.7, color: '#ffffff', opacity: 0.85 };
const text = (at, value, dir = [1, 0], kw = {}) => ({ kind: 'text', at, dir, value, ...LABEL, ...kw });
const zone = (x0, y0, x1, y1, label, { edge = 3, at = 0.08, offset = 0.9, size = 1.2, sub, front } = {}) => {
  // front: edge 0 is the front edge (runs in +x), so that the text there reads the right way
  const poly = front ? [[x0, y1], [x1, y1], [x1, y0], [x0, y0]] : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const z = { use: 'zone', poly, fill: null, stroke: '#ffffff', width: 3, dash: [16, 10],
    label: [{ text: label, edge, at, offset, size, color: '#ffffff', opacity: 0.9, italic: true }] };
  if (sub) z.label.push({ text: sub, edge, at, offset: offset + (offset < 0 ? -1.2 : 1.2), size: 0.55, color: '#9FB3CC' });
  return z;
};
const beam = (type, path, n, extra = {}) => ({ use: 'beam', type, path, z: 0.05, legend: false, label: [], ...extra });
const line = (type, path, extra = {}) => ({ use: 'line', type, path, width: 2.5, ...extra });
const badge = (at, n) => ({ use: 'badge', at, n: String(n), legend: FLOWS[n] });
const add = ([x, y], [ox, oy]) => [x + ox, y + oy];
const P = (o, pts) => pts.map(p => add(p, o));

// 3 × Dell server-2u stacked, the top one with VMware on its top face
function cluster(id, [x, y]) {
  return [0, 1, 2].map(i => ({ use: 'server-2u', ...(i === 0 ? { id } : {}), ...(i === 2 ? { id: `${id}-top`, faces: { top: { brand: { id: 'vmware', text: { size: 1.3 } } } } } : {}), at: [x, y, 1.6 * i] }));
}

function iso() {
  const o = [40, -24];   // DC 2 (local coordinates + o)
  const n = [{ use: 'glow', under: 'wit', tone: 'cyan' },
    zone(0, 0, 28, 24, 'DC 1', { front: true, edge: 0, at: 0.5, offset: 1.2, sub: 'Data centre 1 · active' }),
    zone(o[0], o[1], o[0] + 38, o[1] + 26, 'DC 2', { edge: 1, at: 0.5, offset: -1.2, sub: 'Data centre 2 · active · with tape' }),
    zone(16, -16, 32, -2.5, 'Quorum site', { edge: 0, at: 0.5, offset: -1.0, size: 0.9, sub: 'third site · witness only' })];

  // ---- DC 1: cluster at the back, storage node to its right, repository front left, firewall front right
  n.push(...cluster('esx1', [2, 2]),
    { use: 'storage-2u', id: 'sto1', at: [15, 2, 0] },
    { use: 'backup-server', id: 'bak1', at: [1, 14, 0], faces: { top: { brand: { id: 'veeam', text: { size: 1.0 } } } } },
    { use: 'firewall', id: 'fw1', at: [19, 17.7, 0] },
    line('san', [[11, 3.4], [15, 3.4]], { bond: 2 }),
    { use: 'bundle', path: [[11, 6.4], [14, 6.4], [14, 12], [21.8, 12], [21.8, 17.7]], lanes: [{ type: 'lan' }, { type: 'lan' }], label: { text: 'Frontend', seg: 2 }, legend: 'Front-end network (LAN)' },
    beam('backup', [[11, 8.4], [12.6, 8.4], [12.6, 16], [10, 16]]), badge([12.6, 12.6, 1.4], 3));

  // ---- DC 2: mirrored, storage node front left (towards DC 1), repository and tape at the back right
  const at = (p, z = 0) => [...add(p, o), z];
  n.push(...cluster('esx2', add([2, 2], o)),
    { use: 'storage-2u', id: 'sto2', at: at([2, 15]) },
    { use: 'backup-server', id: 'bak2', at: at([14, 1]), faces: { top: { brand: { id: 'veeam', text: { size: 1.0 } } } } },
    { use: 'tape-library', id: 'tape', at: at([27, 0.6]) },
    { use: 'firewall', id: 'fw2', at: at([17.7, 19]) },
    line('san', P(o, [[3.4, 9], [3.4, 15]]), { bond: 2 }),
    { use: 'bundle', path: P(o, [[6.4, 9], [6.4, 13.6], [12, 13.6], [12, 21.1], [17.7, 21.1]]), lanes: [{ type: 'lan' }, { type: 'lan' }], label: { text: 'Frontend', seg: 3 }, legend: 'Front-end network (LAN)' },
    beam('backup', P(o, [[8.4, 9], [8.4, 11.6], [16, 11.6], [16, 8]])), badge(at([11.6, 11.6], 1.4), 3),
    beam('tape', P(o, [[23, 7.7], [27, 7.7]])), badge(at([25, 7.7], 1.4), 6));

  // ---- synchronous replication between the storage nodes (both directions)
  const xs = o[0] + 6.5, ys = o[1] + 22;
  n.push(beam('replication', [[24, 5.0], [xs - 0.6, 5.0], [xs - 0.6, ys]]),
    beam('replication', [[xs + 0.6, ys], [xs + 0.6, 6.2], [24, 6.2]]), badge([33, 5.6, 1.4], 1));

  // ---- quorum site: witness, lines to both nodes
  n.push({ use: 'server-1u', id: 'wit', at: [19, -12, 0] },
    line('quorum', [[22, 2], [22, -5]], { legend: false, width: 3.5 }),
    line('quorum', [[o[0] + 2, -6], [28, -6]], { legend: false, width: 3.5 }),
    badge([22, -1.2, 1.2], 2), badge([35, -6, 1.2], 2));

  // ---- front end / WAN through the firewalls; the nightly backup copies take the same route
  const cx = o[0] + 19.8, cy = 19.8;
  n.push(line('wan', [[24.6, cy], [cx, cy], [cx, o[1] + 23.2]], { width: 3.5 }),
    beam('copy', [[10, 19.05], [cx - 0.75, 19.05], [cx - 0.75, o[1] + 8]]),
    beam('copy', [[cx + 0.75, o[1] + 8], [cx + 0.75, 20.55], [10, 20.55]]),
    badge([33, 19.05, 1.4], 4), badge([cx + 0.75, 7, 1.4], 5),
    { use: 'cloud', at: [cx + 0.4, cy + 0.4], title: 'WAN', size: 3.2 });

  // ---- tags
  const tag = (id, title, sub, extra = {}) => ({ use: 'tag', for: id, title, sub, status: 'active', size: 0.58, ...extra });
  n.push(tag('esx1-top', 'ESX-01 … 03', 'vSphere cluster DC 1 · Dell', { size: 0.62 }),
    tag('esx2-top', 'ESX-04 … 06', 'vSphere cluster DC 2 · Dell', { size: 0.62 }),
    tag('sto1', 'Storage node A', 'synchronously mirrored'),
    tag('sto2', 'Storage node B', 'synchronously mirrored'),
    tag('wit', 'Quorum witness', 'Witness for both nodes'),
    tag('bak1', 'Veeam repository', 'NAS workload · DC 1'),
    tag('bak2', 'Veeam repository', 'NAS workload · DC 2'),
    tag('tape', 'Tape library', 'Weekly tape-out'),
    tag('fw1', 'FW-DC1', 'Firewall · Frontend'),
    tag('fw2', 'FW-DC2', 'Firewall · Frontend'));

  return { links: LINKS, legend: { font: 24, position: 'bottom-left' }, components: brands('server-2u', 'firewall', 'server-1u'), nodes: n };
}

// ---------------------------------------------------------------- 2d
// Tiers (LESSONS.md, 3-tier) per site column: firewall and front-end switch at the top, the vSphere cluster below
// (hosts side by side), storage node and backup at the bottom on one level (DC 2 also with tape). DC 1 on the left,
// DC 2 on the right, mirrored: storage node inside, repository next to it, tape outside. In between a column for the
// quorum site (witness at server level) and the WAN cloud at firewall level. Links between sites run horizontally at
// the level of their tier: WAN at the firewalls, replication between the storage nodes, backup copies below the
// storage tier. Legend at the bottom centre, outside the zones.
function flat() {
  const C = [19.5, 74];                 // centre of the site columns (DC 1, DC 2)
  const Q = 46.75;                      // centre of the quorum column
  const Y = { fw: 5, sw: 13.5, cl: 17.5, sto: 29 };   // tiers
  const n = [{ kind: 'text', at: [1, 1.2], text: 'Metro storage cluster · DC 1, DC 2 and quorum site', size: 20 },
    { kind: 'zone', at: [1, 3], size: [37, 39], title: 'DC 1' },
    { kind: 'zone', at: [55.5, 3], size: [37, 39], title: 'DC 2', labelAt: 'top-right' },
    { kind: 'zone', at: [39.5, 16.5], size: [14.5, 9], title: 'Quorum site' }];
  const esx = (k, from) => [0, 1, 2].map(i => ({ id: `esx${from + i}`, brand: 'dell', asset: 'front-2u', label: `esx-0${from + i}`, sub: 'ESXi · R760' }));
  // column k: storage node inside (towards the centre), repository next to it
  const site = (k, first) => {
    const c = C[k - 1], sx = k === 1 ? 26.5 : 57, bx = k === 1 ? 14.5 : 69;
    return [
      { kind: 'group', id: `cl${k}`, at: [c - 16.5, Y.cl], size: [33], layout: 'row', gap: 1, title: `vSphere cluster DC ${k}`, sub: '3 Hosts · VMware vSphere', color: '#3CC98A', devices: esx(k, first) },
      { kind: 'group', id: `sto${k}`, at: [sx, Y.sto], size: [10], title: `Storage node ${k === 1 ? 'A' : 'B'}`, sub: 'synchronous mirror', color: '#3CC98A',
        devices: [{ id: `s${k}`, look: 'storage-2u', label: `storage-${k === 1 ? 'a' : 'b'}`, sub: '12 × 3.5"' }] },
      { kind: 'device', id: `sw${k}`, at: [c - 5.5, Y.sw], w: 11, look: 'switch-1u', label: `frontend-sw-${k}`, sub: '2 × 48 × 25G' },
      { kind: 'group', id: `fw${k}`, at: [c - 5.5, Y.fw], size: [11], title: `Firewall DC ${k}`, sub: 'Frontend · WAN', color: '#F04A4A',
        devices: [{ id: `f${k}`, brand: 'fortinet', asset: 'front', label: `fw-dc${k}`, sub: 'FortiGate' }] },
      { kind: 'group', id: `bak${k}`, at: [bx, Y.sto], size: [10], title: 'Veeam repository', sub: 'NAS workload', color: '#8E6CF0',
        devices: [{ id: `b${k}`, look: 'backup-server', label: `repo-dc${k}`, sub: 'Backup to Disk' }] },
    ];
  };
  n.push(...site(1, 1), ...site(2, 4),
    { kind: 'group', id: 'tapeg', at: [81, Y.sto], size: [10.5], title: 'Tape library', sub: 'DC 2 only', color: '#F06BA8',
      devices: [{ id: 'tape', look: 'tape-library', label: 'tape-dc2', sub: 'LTO' }] },
    { kind: 'device', id: 'wit', at: [Q - 6, 20.2], w: 12, brand: 'dell', asset: 'front-1u', label: 'quorum-witness', sub: 'Witness' },
    { kind: 'cloud', id: 'wan', at: [Q, 'f1'], size: 8, title: 'WAN' },
    { kind: 'glow', under: 'wit', tone: 'cyan' });
  // Ports: devices in the groups of 10 are 8.6 wide (margin 0.7); from above to the right of the group title,
  // from below between name and sub-label. The cluster port is always directly above (straight line).
  const f3 = v => +v.toFixed(3);
  const dev = (gx, t) => gx + 0.7 + 8.6 * t;                      // x of a share t along a device
  const over = (k, x) => f3((x - (C[k - 1] - 16.5)) / 33);        // share of the cluster bottom edge above x
  const SX = [26.5, 57], BX = [14.5, 69], TOP = 0.78, BOT = [0.33, 0.53];
  for (const k of [1, 2]) {
    const e = (k - 1) * 3 + 1, sx = SX[k - 1], bx = BX[k - 1];
    // hosts from below to the switch (ports between name and sub-label, horizontal run above the cluster);
    // the left host next to the group title
    n.push({ from: `cl${k}:bottom:${over(k, dev(sx, TOP))}`, to: `s${k}:top:${TOP}`, type: 'san', arrow: 'none', bond: 2 },
      ...[0, 1, 2].map(i => ({ from: `esx${e + i}:top${i === 0 ? ':0.8' : ''}`, to: `sw${k}:bottom:${[0.38, 0.5, 0.62][i]}`, type: 'lan', arrow: 'none', ...(i !== 1 ? { mid: 0.7 } : {}) })),
      { from: `sw${k}:top`, to: `fw${k}:bottom`, type: 'lan', arrow: 'none' },
      { from: `cl${k}:bottom:${over(k, dev(bx, TOP))}`, to: `b${k}:top:${TOP}`, type: 'backup', label: { text: '3 · Backup to Disk', at: 0.3 } });
  }
  const yc = 27.8;   // lane between the cluster and the storage tier (tape-out)
  const [b1, b2] = BX.map(x => BOT.map(t => f3(dev(x, t))));
  n.push({ from: 's1:right', to: 's2:left', type: 'replication', arrow: 'both', label: '1 · synchronous replication' },
    { from: 'wit:bottom:0.42', to: 'sto1:right:0.25', type: 'quorum', arrow: 'none', label: { text: '2 · Quorum', seg: 1 } },
    { from: 'wit:bottom:0.7', to: 'sto2:left:0.25', type: 'quorum', arrow: 'none', label: { text: '2 · Quorum', seg: 1 } },
    { from: 'f1:right', to: 'wan', type: 'wan', arrow: 'none' },
    { from: 'wan', to: 'f2:left', type: 'wan', arrow: 'none' },
    // backup copies below the storage tier, nested (4 outside, 5 inside)
    { from: `b1:bottom:${BOT[0]}`, to: `b2:bottom:${BOT[1]}`, via: [[b1[0], 40], [b2[1], 40]], type: 'copy', label: { text: '4 · nightly, changed blocks', at: 0.3 } },
    { from: `b2:bottom:${BOT[0]}`, to: `b1:bottom:${BOT[1]}`, via: [[b2[0], 38.6], [b1[1], 38.6]], type: 'copy', label: { text: '5 · nightly, changed blocks', at: 0.3 } },
    { from: 'bak2:top:0.95', to: 'tape:top:0.7', via: [[f3(69 + 9.5), yc], [f3(81 + 0.7 + 9.1 * 0.7), yc]], type: 'tape', label: '6 · weekly' });
  return { view: '2d', unit: 20, links: LINKS, legend: { at: [38.5, 43] }, nodes: n };
}

// ---------------------------------------------------------------- rack
// one 42 U rack per data centre (same equipment, DC 2 also with the tape library), a wall cabinet at the quorum site
function rack() {
  const site = (k, extra = []) => ({
    title: `DC ${k} · Rack ${k === 1 ? 'A1' : 'B1'}`, units: 42,
    items: [
      { u: 42, use: 'patch-24', label: 'Fibre patch panel', sub: k === 1 ? 'to DC 2 and quorum' : 'to DC 1 and quorum' },
      { u: 41, use: 'cable-1u' },
      { u: 40, use: 'firewall-1u', brand: BRAND['firewall-1u'], label: `FW-DC${k}`, sub: 'Firewall · Frontend / WAN', status: 'active' },
      { u: 39, use: 'cable-1u' },
      { u: 38, use: 'switch-1u', label: `Frontend-SW-${k}A`, sub: '48 × 25G' },
      { u: 37, use: 'switch-1u', label: `Frontend-SW-${k}B`, sub: '48 × 25G' },
      ...[0, 1, 2].map(i => ({ u: 31 - 2 * i, use: 'server-2u', brand: BRAND['server-2u'], label: `ESX-0${(k - 1) * 3 + 1 + i}`, sub: 'vSphere · Dell R760', status: 'active' })),
      { u: 22, use: 'storage-2u', label: `Storage node ${k === 1 ? 'A' : 'B'}`, sub: 'synchronously mirrored', status: 'active' },
      { u: 14, use: 'backup-server', label: 'Veeam repository', sub: 'NAS workload', status: 'active' },
      ...extra,
      { u: 1, use: 'ups-3u', label: `UPS-DC${k}`, sub: '3 U' },
    ],
  });
  return { view: 'rack', racks: [
    site(1),
    site(2, [{ u: 7, use: 'tape-library', label: 'Tape library', sub: 'Weekly tape-out', status: 'active' }]),
    { title: 'Quorum site · wall cabinet', units: 12, items: [
      { u: 12, use: 'patch-24', label: 'Patch panel', sub: 'WAN uplink' },
      { u: 11, use: 'firewall-1u', brand: BRAND['firewall-1u'], label: 'FW-QS', sub: 'Firewall · VPN to DC 1 / DC 2', status: 'active' },
      { u: 10, use: 'switch-24', label: 'Access-SW', sub: '24 × 1G' },
      { u: 7, use: 'server-1u', brand: BRAND['server-1u'], label: 'Quorum witness', sub: 'Witness for storage A / B', status: 'active' },
      { u: 1, use: 'ups-2u', label: 'UPS-QS', sub: '2 U' },
    ] },
  ] };
}

fs.mkdirSync(OUT, { recursive: true });
const write = (name, scene) => fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(scene, null, 1) + '\n');
write('iso', iso());
write('2d', flat());
write('rack', rack());
console.log('ok');
