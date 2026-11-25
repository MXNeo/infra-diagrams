// Beispiel 10 (fiktiv): Metro-Storage-Cluster über zwei Rechenzentren und einen Quorum-Standort,
// je RZ ein vSphere-Cluster (3 × Dell), Firewall, Veeam-Repository; Tape-Library nur in RZ 2.
// node scenes/gen/beispiel-metro.mjs  ->  examples/10-metro-storage-cluster/iso.json, 2d.json, rack.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'examples', '10-metro-storage-cluster');

// Verbindungstypen der Szene (zusätzlich zu lan, wan, san, backup, replication des Designs)
const LINKS = {
  quorum: { color: '#F2C94C', dash: [12, 7], legend: 'Quorum (Witness)' },
  copy: { color: '#C77DFF', dash: [10, 6], legend: 'Backup-Kopie (Veeam Backup Copy)' },
  tape: { color: '#F06BA8', dash: [4, 4], legend: 'Tape-Out' },
};

// Ablauf, wie ihn die Badges nummerieren (Iso: Badges, 2D: Pillen + Legende)
const FLOWS = {
  1: 'Synchrone Replikation RZ 1 ↔ RZ 2',
  2: 'Quorum: Witness ↔ beide Storage-Knoten',
  3: 'Backup to Disk am eigenen Standort',
  4: 'Backup-Kopie nachts RZ 1 → RZ 2 (geänderte Blöcke)',
  5: 'Backup-Kopie nachts RZ 2 → RZ 1 (geänderte Blöcke)',
  6: 'Tape-Out wöchentlich, alle Backup-Daten (nur RZ 2)',
};

// Herstellermarken explizit (die Basisgeräte sind neutral): Dell-Server, FortiGate-Firewalls
const BRAND = { 'server-2u': 'dell', 'server-1u': 'dell', firewall: 'fortinet', 'firewall-1u': 'fortinet' };
const brands = (...names) => Object.fromEntries(names.map(n => [n, { faces: { top: { brand: { id: BRAND[n] } }, front: { brand: { id: BRAND[n] } } } }]));

// ---------------------------------------------------------------- iso
const LABEL = { size: 0.7, color: '#ffffff', opacity: 0.85 };
const text = (at, value, dir = [1, 0], kw = {}) => ({ kind: 'text', at, dir, value, ...LABEL, ...kw });
const zone = (x0, y0, x1, y1, label, { edge = 3, at = 0.08, offset = 0.9, size = 1.2, sub, front } = {}) => {
  // front: Kante 0 ist die Vorderkante (läuft in +x), damit die Schrift dort lesbar steht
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

// 3 × Dell server-2u gestapelt, oberster mit VMware auf der Oberseite
function cluster(id, [x, y]) {
  return [0, 1, 2].map(i => ({ use: 'server-2u', ...(i === 0 ? { id } : {}), ...(i === 2 ? { id: `${id}-top`, faces: { top: { brand: { id: 'vmware', text: { size: 1.3 } } } } } : {}), at: [x, y, 1.6 * i] }));
}

function iso() {
  const o = [40, -24];   // RZ 2 (lokale Koordinaten + o)
  const n = [{ use: 'glow', under: 'wit', tone: 'cyan' },
    zone(0, 0, 28, 24, 'RZ 1', { front: true, edge: 0, at: 0.5, offset: 1.2, sub: 'Rechenzentrum 1 · aktiv' }),
    zone(o[0], o[1], o[0] + 38, o[1] + 26, 'RZ 2', { edge: 1, at: 0.5, offset: -1.2, sub: 'Rechenzentrum 2 · aktiv · mit Tape' }),
    zone(16, -16, 32, -2.5, 'Quorum-Standort', { edge: 0, at: 0.5, offset: -1.0, size: 0.9, sub: 'dritter Standort · nur Witness' })];

  // ---- RZ 1: Cluster hinten, Storage-Knoten rechts daneben, Repository vorn links, Firewall vorn rechts
  n.push(...cluster('esx1', [2, 2]),
    { use: 'storage-2u', id: 'sto1', at: [15, 2, 0] },
    { use: 'backup-server', id: 'bak1', at: [1, 14, 0], faces: { top: { brand: { id: 'veeam', text: { size: 1.0 } } } } },
    { use: 'firewall', id: 'fw1', at: [19, 17.7, 0] },
    line('san', [[11, 3.4], [15, 3.4]], { bond: 2 }),
    { use: 'bundle', path: [[11, 6.4], [14, 6.4], [14, 12], [21.8, 12], [21.8, 17.7]], lanes: [{ type: 'lan' }, { type: 'lan' }], label: { text: 'Frontend', seg: 2 }, legend: 'Frontend-Netz (LAN)' },
    beam('backup', [[11, 8.4], [12.6, 8.4], [12.6, 16], [10, 16]]), badge([12.6, 12.6, 1.4], 3));

  // ---- RZ 2: gespiegelt, Storage-Knoten vorn links (zu RZ 1), Repository und Tape hinten rechts
  const at = (p, z = 0) => [...add(p, o), z];
  n.push(...cluster('esx2', add([2, 2], o)),
    { use: 'storage-2u', id: 'sto2', at: at([2, 15]) },
    { use: 'backup-server', id: 'bak2', at: at([14, 1]), faces: { top: { brand: { id: 'veeam', text: { size: 1.0 } } } } },
    { use: 'tape-library', id: 'tape', at: at([27, 0.6]) },
    { use: 'firewall', id: 'fw2', at: at([17.7, 19]) },
    line('san', P(o, [[3.4, 9], [3.4, 15]]), { bond: 2 }),
    { use: 'bundle', path: P(o, [[6.4, 9], [6.4, 13.6], [12, 13.6], [12, 21.1], [17.7, 21.1]]), lanes: [{ type: 'lan' }, { type: 'lan' }], label: { text: 'Frontend', seg: 3 }, legend: 'Frontend-Netz (LAN)' },
    beam('backup', P(o, [[8.4, 9], [8.4, 11.6], [16, 11.6], [16, 8]])), badge(at([11.6, 11.6], 1.4), 3),
    beam('tape', P(o, [[23, 7.7], [27, 7.7]])), badge(at([25, 7.7], 1.4), 6));

  // ---- Synchrone Replikation zwischen den Storage-Knoten (beide Richtungen)
  const xs = o[0] + 6.5, ys = o[1] + 22;
  n.push(beam('replication', [[24, 5.0], [xs - 0.6, 5.0], [xs - 0.6, ys]]),
    beam('replication', [[xs + 0.6, ys], [xs + 0.6, 6.2], [24, 6.2]]), badge([33, 5.6, 1.4], 1));

  // ---- Quorum-Standort: Witness, Leitungen zu beiden Knoten
  n.push({ use: 'server-1u', id: 'wit', at: [19, -12, 0] },
    line('quorum', [[22, 2], [22, -5]], { legend: false, width: 3.5 }),
    line('quorum', [[o[0] + 2, -6], [28, -6]], { legend: false, width: 3.5 }),
    badge([22, -1.2, 1.2], 2), badge([35, -6, 1.2], 2));

  // ---- Frontend / WAN über die Firewalls; die Backup-Kopien laufen nachts durch dieselbe Strecke
  const cx = o[0] + 19.8, cy = 19.8;
  n.push(line('wan', [[24.6, cy], [cx, cy], [cx, o[1] + 23.2]], { width: 3.5 }),
    beam('copy', [[10, 19.05], [cx - 0.75, 19.05], [cx - 0.75, o[1] + 8]]),
    beam('copy', [[cx + 0.75, o[1] + 8], [cx + 0.75, 20.55], [10, 20.55]]),
    badge([33, 19.05, 1.4], 4), badge([cx + 0.75, 7, 1.4], 5),
    { use: 'cloud', at: [cx + 0.4, cy + 0.4], title: 'WAN', size: 3.2 });

  // ---- Schilder
  const tag = (id, title, sub, extra = {}) => ({ use: 'tag', for: id, title, sub, status: 'active', size: 0.58, ...extra });
  n.push(tag('esx1-top', 'ESX-01 … 03', 'vSphere-Cluster RZ 1 · Dell', { size: 0.62 }),
    tag('esx2-top', 'ESX-04 … 06', 'vSphere-Cluster RZ 2 · Dell', { size: 0.62 }),
    tag('sto1', 'Storage-Knoten A', 'synchron gespiegelt'),
    tag('sto2', 'Storage-Knoten B', 'synchron gespiegelt'),
    tag('wit', 'Quorum-Witness', 'Zeuge für beide Knoten'),
    tag('bak1', 'Veeam-Repository', 'NAS-Workload · RZ 1'),
    tag('bak2', 'Veeam-Repository', 'NAS-Workload · RZ 2'),
    tag('tape', 'Tape-Library', 'Tape-Out wöchentlich'),
    tag('fw1', 'FW-RZ1', 'Firewall · Frontend'),
    tag('fw2', 'FW-RZ2', 'Firewall · Frontend'));

  return { links: LINKS, legend: { font: 24, position: 'bottom-left' }, components: brands('server-2u', 'firewall', 'server-1u'), nodes: n };
}

// ---------------------------------------------------------------- 2d
// Schichten (LESSONS.md, 3-Tier) je Standort-Spalte: oben Firewall und Frontend-Switch, darunter der vSphere-Cluster
// (Hosts nebeneinander), unten Storage-Knoten und Backup auf einer Höhe (RZ 2 zusätzlich mit Tape). Links RZ 1, rechts
// RZ 2, gespiegelt: Storage-Knoten innen, Repository daneben, Tape außen. Dazwischen eine Spalte für den Quorum-Standort
// (Witness auf Server-Höhe) und die WAN-Wolke auf Firewall-Höhe. Standortübergreifend waagerecht auf der Höhe ihrer
// Schicht: WAN bei den Firewalls, Replikation zwischen den Storage-Knoten, Backup-Kopien unter der Storage-Schicht.
// Legende unten mittig, außerhalb der Zonen.
function flat() {
  const C = [19.5, 74];                 // Mitte der Standort-Spalten (RZ 1, RZ 2)
  const Q = 46.75;                      // Mitte der Quorum-Spalte
  const Y = { fw: 5, sw: 13.5, cl: 17.5, sto: 29 };   // Schichten
  const n = [{ kind: 'text', at: [1, 1.2], text: 'Metro-Storage-Cluster · RZ 1, RZ 2 und Quorum-Standort', size: 20 },
    { kind: 'zone', at: [1, 3], size: [37, 39], title: 'RZ 1' },
    { kind: 'zone', at: [55.5, 3], size: [37, 39], title: 'RZ 2', labelAt: 'top-right' },
    { kind: 'zone', at: [39.5, 16.5], size: [14.5, 9], title: 'Quorum-Standort' }];
  const esx = (k, from) => [0, 1, 2].map(i => ({ id: `esx${from + i}`, brand: 'dell', asset: 'front-2u', label: `esx-0${from + i}`, sub: 'ESXi · R760' }));
  // Spalte k: Storage-Knoten innen (zur Mitte), Repository daneben
  const site = (k, first) => {
    const c = C[k - 1], sx = k === 1 ? 26.5 : 57, bx = k === 1 ? 14.5 : 69;
    return [
      { kind: 'group', id: `cl${k}`, at: [c - 16.5, Y.cl], size: [33], layout: 'row', gap: 1, title: `vSphere-Cluster RZ ${k}`, sub: '3 Hosts · VMware vSphere', color: '#3CC98A', devices: esx(k, first) },
      { kind: 'group', id: `sto${k}`, at: [sx, Y.sto], size: [10], title: `Storage-Knoten ${k === 1 ? 'A' : 'B'}`, sub: 'synchroner Spiegel', color: '#3CC98A',
        devices: [{ id: `s${k}`, look: 'storage-2u', label: `storage-${k === 1 ? 'a' : 'b'}`, sub: '12 × 3,5"' }] },
      { kind: 'device', id: `sw${k}`, at: [c - 5.5, Y.sw], w: 11, look: 'switch-1u', label: `frontend-sw-${k}`, sub: '2 × 48 × 25G' },
      { kind: 'group', id: `fw${k}`, at: [c - 5.5, Y.fw], size: [11], title: `Firewall RZ ${k}`, sub: 'Frontend · WAN', color: '#F04A4A',
        devices: [{ id: `f${k}`, brand: 'fortinet', asset: 'front', label: `fw-rz${k}`, sub: 'FortiGate' }] },
      { kind: 'group', id: `bak${k}`, at: [bx, Y.sto], size: [10], title: 'Veeam-Repository', sub: 'NAS-Workload', color: '#8E6CF0',
        devices: [{ id: `b${k}`, look: 'backup-server', label: `repo-rz${k}`, sub: 'Backup to Disk' }] },
    ];
  };
  n.push(...site(1, 1), ...site(2, 4),
    { kind: 'group', id: 'tapeg', at: [81, Y.sto], size: [10.5], title: 'Tape-Library', sub: 'nur RZ 2', color: '#F06BA8',
      devices: [{ id: 'tape', look: 'tape-library', label: 'tape-rz2', sub: 'LTO' }] },
    { kind: 'device', id: 'wit', at: [Q - 6, 20.2], w: 12, brand: 'dell', asset: 'front-1u', label: 'quorum-witness', sub: 'Witness' },
    { kind: 'cloud', id: 'wan', at: [Q, 'f1'], size: 8, title: 'WAN' },
    { kind: 'glow', under: 'wit', tone: 'cyan' });
  // Anschlüsse: Geräte in den 10er-Gruppen sind 8.6 breit (Rand 0.7); von oben rechts neben dem Gruppentitel,
  // von unten zwischen Name und Zusatz. Der Cluster-Anschluss liegt jeweils genau darüber (gerade Linie).
  const f3 = v => +v.toFixed(3);
  const dev = (gx, t) => gx + 0.7 + 8.6 * t;                      // x eines Anteils t entlang eines Geräts
  const over = (k, x) => f3((x - (C[k - 1] - 16.5)) / 33);        // Anteil der Cluster-Unterkante über x
  const SX = [26.5, 57], BX = [14.5, 69], TOP = 0.78, BOT = [0.33, 0.53];
  for (const k of [1, 2]) {
    const e = (k - 1) * 3 + 1, sx = SX[k - 1], bx = BX[k - 1];
    // Hosts von unten an den Switch (Anschlüsse zwischen Name und Zusatz, Waagerechte über dem Cluster);
    // der linke Host neben dem Gruppentitel
    n.push({ from: `cl${k}:bottom:${over(k, dev(sx, TOP))}`, to: `s${k}:top:${TOP}`, type: 'san', arrow: 'none', bond: 2 },
      ...[0, 1, 2].map(i => ({ from: `esx${e + i}:top${i === 0 ? ':0.8' : ''}`, to: `sw${k}:bottom:${[0.38, 0.5, 0.62][i]}`, type: 'lan', arrow: 'none', ...(i !== 1 ? { mid: 0.7 } : {}) })),
      { from: `sw${k}:top`, to: `fw${k}:bottom`, type: 'lan', arrow: 'none' },
      { from: `cl${k}:bottom:${over(k, dev(bx, TOP))}`, to: `b${k}:top:${TOP}`, type: 'backup', label: { text: '3 · Backup to Disk', at: 0.3 } });
  }
  const yc = 27.8;   // Gasse zwischen Cluster und Storage-Schicht (Tape-Out)
  const [b1, b2] = BX.map(x => BOT.map(t => f3(dev(x, t))));
  n.push({ from: 's1:right', to: 's2:left', type: 'replication', arrow: 'both', label: '1 · synchrone Replikation' },
    { from: 'wit:bottom:0.42', to: 'sto1:right:0.25', type: 'quorum', arrow: 'none', label: { text: '2 · Quorum', seg: 1 } },
    { from: 'wit:bottom:0.7', to: 'sto2:left:0.25', type: 'quorum', arrow: 'none', label: { text: '2 · Quorum', seg: 1 } },
    { from: 'f1:right', to: 'wan', type: 'wan', arrow: 'none' },
    { from: 'wan', to: 'f2:left', type: 'wan', arrow: 'none' },
    // Backup-Kopien unter der Storage-Schicht, ineinander geschachtelt (4 außen, 5 innen)
    { from: `b1:bottom:${BOT[0]}`, to: `b2:bottom:${BOT[1]}`, via: [[b1[0], 40], [b2[1], 40]], type: 'copy', label: { text: '4 · nachts, geänderte Blöcke', at: 0.3 } },
    { from: `b2:bottom:${BOT[0]}`, to: `b1:bottom:${BOT[1]}`, via: [[b2[0], 38.6], [b1[1], 38.6]], type: 'copy', label: { text: '5 · nachts, geänderte Blöcke', at: 0.3 } },
    { from: 'bak2:top:0.95', to: 'tape:top:0.7', via: [[f3(69 + 9.5), yc], [f3(81 + 0.7 + 9.1 * 0.7), yc]], type: 'tape', label: '6 · wöchentlich' });
  return { view: '2d', unit: 20, links: LINKS, legend: { at: [38.5, 43] }, nodes: n };
}

// ---------------------------------------------------------------- rack
// je RZ ein 42-HE-Rack (gleich bestückt, RZ 2 zusätzlich mit Tape-Library), am Quorum-Standort ein Wandschrank
function rack() {
  const site = (k, extra = []) => ({
    title: `RZ ${k} · Rack ${k === 1 ? 'A1' : 'B1'}`, units: 42,
    items: [
      { u: 42, use: 'patch-24', label: 'Patchfeld LWL', sub: k === 1 ? 'zu RZ 2 und Quorum' : 'zu RZ 1 und Quorum' },
      { u: 41, use: 'cable-1u' },
      { u: 40, use: 'firewall-1u', brand: BRAND['firewall-1u'], label: `FW-RZ${k}`, sub: 'Firewall · Frontend / WAN', status: 'active' },
      { u: 39, use: 'cable-1u' },
      { u: 38, use: 'switch-1u', label: `Frontend-SW-${k}A`, sub: '48 × 25G' },
      { u: 37, use: 'switch-1u', label: `Frontend-SW-${k}B`, sub: '48 × 25G' },
      ...[0, 1, 2].map(i => ({ u: 31 - 2 * i, use: 'server-2u', brand: BRAND['server-2u'], label: `ESX-0${(k - 1) * 3 + 1 + i}`, sub: 'vSphere · Dell R760', status: 'active' })),
      { u: 22, use: 'storage-2u', label: `Storage-Knoten ${k === 1 ? 'A' : 'B'}`, sub: 'synchron gespiegelt', status: 'active' },
      { u: 14, use: 'backup-server', label: 'Veeam-Repository', sub: 'NAS-Workload', status: 'active' },
      ...extra,
      { u: 1, use: 'ups-3u', label: `USV-RZ${k}`, sub: '3 HE' },
    ],
  });
  return { view: 'rack', racks: [
    site(1),
    site(2, [{ u: 7, use: 'tape-library', label: 'Tape-Library', sub: 'Tape-Out wöchentlich', status: 'active' }]),
    { title: 'Quorum-Standort · Wandschrank', units: 12, items: [
      { u: 12, use: 'patch-24', label: 'Patchfeld', sub: 'WAN-Anbindung' },
      { u: 11, use: 'firewall-1u', brand: BRAND['firewall-1u'], label: 'FW-QS', sub: 'Firewall · VPN zu RZ 1 / RZ 2', status: 'active' },
      { u: 10, use: 'switch-24', label: 'Access-SW', sub: '24 × 1G' },
      { u: 7, use: 'server-1u', brand: BRAND['server-1u'], label: 'Quorum-Witness', sub: 'Witness für Storage A / B', status: 'active' },
      { u: 1, use: 'ups-2u', label: 'USV-QS', sub: '2 HE' },
    ] },
  ] };
}

fs.mkdirSync(OUT, { recursive: true });
const write = (name, scene) => fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(scene, null, 1) + '\n');
write('iso', iso());
write('2d', flat());
write('rack', rack());
console.log('ok');
