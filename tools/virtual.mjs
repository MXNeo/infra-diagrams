// Virtual layer of the device details (docs/details.md, "Virtual layer"): what sits inside a hypervisor cluster or
// host — virtual switches, port groups, uplinks (physical NICs with their switch port), VMs — so that the layer-2 path
// VM -> vNIC -> port group / VLAN -> virtual switch -> uplinks -> switch ports -> VLAN on the switch -> gateway can be
// traced and checked. Used by tools/interactive.mjs; the page part is tools/interactive-virtual.js.
//   details.virtual = "<name>.virtual.json" (relative to the details file) or the object itself (inline)
//   { source?: [{ kind, file, date, covers?: [cluster ids], note? }],
//     clusters: [{ id: model device id of the cluster (or of a single host), hosts?: [member ids] (default: all members),
//       switches: [{ id (unique in the file), name?, kind: distributed | standard | bridge | external,
//                    scope?: cluster | host, hosts?: [subset], mtu?, vlanAware?, bond?: { name?, mode? },
//                    portGroups?: [{ id, name?, vlan? | vlans?: [..], net?: details network id, implicit? }] }],
//       nics: { "<host>": [{ name, speed?, switch, peer?: { device, port? }, mac? }] },     physical NICs = uplinks
//       vms?: [{ id, name?, role?, os?, vcpu?, ram?, host? (snapshot), notes?,
//                nics: [{ name, pg? | switch + vlan? (implicit port group), ip?, mac? }], ai?: [fields] }] }] }
//   Host interfaces (management, migration, storage) stay in details.devices[host].interfaces with "pg"; switch ports
//   stay in details.devices[switch].interfaces ("eth1/1-6" covers eth1/3) with "peer" for what is plugged in.
// Checks have three levels: error (contradiction in the data), warning (works, but fragile), undocumented (the data
// needed for a check is missing; never read as an error).
import fs from 'node:fs';
import path from 'node:path';
import { T } from './i18n-interactive.mjs';

const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const ip4 = s => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s ?? '').trim());
  return m && m.slice(1).every(x => +x < 256) ? m.slice(1).reduce((a, x) => a * 256 + +x, 0) : null;
};
const inCidr = (ip, c) => {
  const [b, l] = String(c ?? '').split('/'), a = ip4(ip), base = ip4(b), n = +l;
  if (a == null || base == null || !/^\d{1,2}$/.test(l ?? '') || n > 32) return null;
  const size = 2 ** (32 - n);
  return Math.floor(a / size) === Math.floor(base / size);
};
const prefixOf = c => (String(c ?? '').includes('/') ? '/' + String(c).split('/')[1] : '');
const osFamily = os => String(os ?? '').replace(/\s*v?[\d.]+[\w.-]*\s*$/i, '').trim() || null;
const vlanOk = v => Number.isInteger(v) && v >= 1 && v <= 4094;
const uniq = a => [...new Set(a)];

export const VIRTUAL_FIELDS = {
  top: ['_about', 'source', 'clusters'],
  source: ['kind', 'file', 'date', 'covers', 'note'],
  cluster: ['id', 'hosts', 'switches', 'nics', 'vms'],
  switch: ['id', 'name', 'kind', 'scope', 'hosts', 'mtu', 'vlanAware', 'bond', 'portGroups'],
  bond: ['name', 'mode'],
  portGroup: ['id', 'name', 'vlan', 'vlans', 'net', 'implicit'],
  nic: ['name', 'speed', 'switch', 'peer', 'mac'],
  peer: ['device', 'port'],
  vm: ['id', 'name', 'role', 'os', 'vcpu', 'ram', 'host', 'nics', 'notes', 'ai'],
  vnic: ['name', 'pg', 'switch', 'vlan', 'ip', 'mac'],
  ai: ['name', 'role', 'os', 'vcpu', 'ram', 'host', 'nics', 'notes'],
};
export const SWITCH_KINDS = ['distributed', 'standard', 'bridge', 'external'];
export const BOND_MODES = ['lacp', 'static', 'active-backup', 'load-based'];

// "eth1/1-6" covers "eth1/3"; "eth1/49" only itself
export function portMatches(pattern, port) {
  if (pattern === port) return true;
  const m = /^(.*?)(\d+)-(\d+)$/.exec(String(pattern ?? '')), p = /^(.*?)(\d+)$/.exec(String(port ?? ''));
  return !!(m && p && m[1] === p[1] && +p[2] >= +m[2] && +p[2] <= +m[3]);
}

// colour per VLAN (chips, badges); readable with dark text
const PALETTE = ['#4cc3ff', '#ffcf4a', '#3cc98a', '#ff8fa3', '#c49bff', '#f2a33a', '#7ee0d2', '#b8d86b', '#ff9e6b', '#9fb4ff'];
export const vlanColor = v => (v == null ? '#93a4b8' : PALETTE[(v * 7) % PALETTE.length]);

// ---------- read ----------
// -> { virt } | { virt: null } (none named) | { virt: null, file, missing: true }; base: the details file (or the
// model file for inline details)
export function readVirtual(det, base) {
  const raw = det?.virtual;
  if (raw == null) return { virt: null };
  if (typeof raw === 'string') {
    const file = path.resolve(path.dirname(base), raw);
    if (!fs.existsSync(file)) return { virt: null, file, missing: true };
    let virt;
    try { virt = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`virtual layer ${raw}: ${e.message}`); }
    if (!isObj(virt)) throw new Error(`virtual layer ${raw}: must be an object { clusters }`);
    return { virt, file };
  }
  if (!isObj(raw)) throw new Error('details.virtual must be a file name or an object { clusters }');
  return { virt: raw };
}

// ---------- normalise + check ----------
// meta: editorMeta() of the model; det: the details sidecar. masked: names in findings become "<role> <n>", no
// addresses. -> { clusters, pgIndex, vmIndex, upstream, findings, source }
export function virtualModel(virt, det, meta, { masked = false } = {}) {
  const findings = [];
  const add = (level, text, devs = [], vms = []) => findings.push({ level, text, devs: uniq(devs.filter(Boolean)), vms: uniq(vms.filter(Boolean)) });
  const unknown = (where, o, allowed) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) add('warning', T`${where}: unknown field "${k}" (ignored)`); };
  const nets = Object.fromEntries(arr(det?.networks).filter(isObj).map(n => [n.id, n]));
  const devInfo = isObj(det?.devices) ? det.devices : {};
  const devById = Object.fromEntries(meta.devices.map(d => [d.id, d]));
  const clusterOf = {};
  for (const d of meta.devices) for (const m of d.members) clusterOf[m] = d.id;
  const isDev = id => typeof id === 'string' && (id in clusterOf || id in devById);
  const top = id => clusterOf[id] ?? id;

  // masked: VM names in texts become "<role> <n>", their ids vm-<n>
  const alias = {}, vmid = {}, count = {};
  let nVm = 0;
  for (const c of arr(virt.clusters)) for (const v of arr(c?.vms)) if (isObj(v) && str(v.id) && !(v.id in alias)) {
    const r = str(v.role) ?? 'VM';
    count[r] = (count[r] ?? 0) + 1; alias[v.id] = `${r} ${count[r]}`; vmid[v.id] = `vm-${++nVm}`;
  }
  const vmT = id => (masked ? alias[id] ?? T('a VM') : id);
  const vmR = id => (masked ? vmid[id] ?? null : id);
  const ipT = ip => (masked ? T('its address') : ip);
  const netT = n => `${n.name ?? n.id} (${masked ? prefixOf(n.cidr) : n.cidr})`;

  unknown('virtual', virt, VIRTUAL_FIELDS.top);
  if (virt.source != null && !Array.isArray(virt.source)) add('warning', T('virtual: "source" must be a list of { kind, file, date }'));
  arr(virt.source).forEach((s, i) => { if (isObj(s)) unknown(`virtual source #${i + 1}`, s, VIRTUAL_FIELDS.source); });

  // gateways: the device interface that holds a network's gateway address
  const gateways = {};
  for (const n of Object.values(nets)) {
    if (!n.gateway) continue;
    for (const [id, d] of Object.entries(devInfo)) for (const i of arr(d?.interfaces)) if (isObj(i) && i.ip === n.gateway && !gateways[n.id]) gateways[n.id] = { device: id, iface: i.name, ip: i.ip };
  }
  const portVlans = i => (i.vlans ?? (i.vlan != null ? [i.vlan] : nets[i.net]?.vlan != null ? [nets[i.net].vlan] : []));
  const portRec = (device, port) => arr(devInfo[device]?.interfaces).find(i => isObj(i) && portMatches(i.name, port)) ?? null;
  const portTowards = (sw, device) => arr(devInfo[sw]?.interfaces).find(i => isObj(i) && isObj(i.peer) && (i.peer.device === device || i.peer.device === top(device))) ?? null;
  const portFacts = i => ({ name: i.name, mode: i.mode ?? null, vlans: portVlans(i), mtu: i.mtu ?? null, speed: i.speed ?? null });

  const clusters = [], pgIndex = {}, vmIndex = {}, swSeen = new Set();
  arr(virt.clusters).forEach((c0, ci) => {
    if (!isObj(c0)) return add('warning', T`virtual cluster #${ci + 1}: not an object`);
    unknown(`virtual ${c0.id ?? `cluster #${ci + 1}`}`, c0, VIRTUAL_FIELDS.cluster);
    const d = devById[c0.id];
    if (!d) return add('error', T`virtual: "${c0.id}" is no device of the model (cluster ignored)`);
    const hosts = Array.isArray(c0.hosts) ? c0.hosts.filter(h => typeof h === 'string') : d.members;
    for (const h of hosts) if (!d.members.includes(h)) add('error', T`${c0.id}: host "${h}" is no member of ${c0.id}`, [c0.id]);
    const label = d.group ?? d.label ?? d.id;

    // switches and their port groups
    const switches = [];
    arr(c0.switches).forEach((s, si) => {
      if (!isObj(s) || !str(s.id)) return add('error', T`${c0.id}: switch #${si + 1} without "id"`, [c0.id]);
      unknown(`${c0.id} switch ${s.id}`, s, VIRTUAL_FIELDS.switch);
      if (swSeen.has(s.id)) return add('error', T`${c0.id}: switch id "${s.id}" used twice (ids must be unique in the file)`, [c0.id]);
      swSeen.add(s.id);
      let kind = s.kind ?? 'standard';
      if (!SWITCH_KINDS.includes(kind)) { add('warning', T`${s.id}: kind "${kind}" is none of ${SWITCH_KINDS.join(', ')} (read as standard)`, [c0.id]); kind = 'standard'; }
      if (isObj(s.bond)) { unknown(`${s.id} bond`, s.bond, VIRTUAL_FIELDS.bond); if (s.bond.mode != null && !BOND_MODES.includes(s.bond.mode)) add('warning', T`${s.id}: bond mode "${s.bond.mode}" is none of ${BOND_MODES.join(', ')}`, [c0.id]); }
      const swHosts = Array.isArray(s.hosts) ? s.hosts.filter(h => hosts.includes(h)) : hosts;
      if (Array.isArray(s.hosts)) for (const h of s.hosts) if (!hosts.includes(h)) add('error', T`${s.id}: host "${h}" is not in ${c0.id}`, [c0.id]);
      const sw = { id: s.id, name: str(s.name) ?? s.id, kind, scope: s.scope ?? (kind === 'distributed' ? 'cluster' : 'host'), hosts: swHosts,
        mtu: Number.isInteger(s.mtu) ? s.mtu : null, vlanAware: !!s.vlanAware, bond: isObj(s.bond) ? { name: s.bond.name ?? null, mode: s.bond.mode ?? null } : null, pgs: [], cluster: c0.id };
      switches.push(sw);
      arr(s.portGroups).forEach((p, pi) => {
        if (!isObj(p) || !str(p.id)) return add('error', T`${s.id}: port group #${pi + 1} without "id"`, [c0.id]);
        unknown(`${s.id} port group ${p.id}`, p, VIRTUAL_FIELDS.portGroup);
        addPg(sw, c0, d, { id: p.id, name: str(p.name), vlan: p.vlan ?? null, vlans: Array.isArray(p.vlans) ? p.vlans : null, net: p.net ?? null, implicit: !!p.implicit });
      });
    });
    const swById = id => switches.find(s => s.id === id) ?? switches.find(s => s.name === id) ?? null;
    // implicit port group per (switch, VLAN): bridges and Hyper-V-style switches tag on the VM adapter
    const implicitPg = (sw, vlan) => {
      const id = `${sw.id}.${vlan ?? 'untagged'}`;
      return pgIndex[id] ?? addPg(sw, c0, d, { id, name: null, vlan: vlan ?? null, vlans: null, net: null, implicit: true });
    };
    // a pg reference of a host interface or VM adapter: a port group id, or "<switch>.<vlan>" of an implicit one
    const resolvePg = ref => {
      if (pgIndex[ref] && pgIndex[ref].cluster === c0.id) return pgIndex[ref];
      const m = /^(.+)\.(\d+)$/.exec(String(ref ?? '')), sw = m && swById(m[1]);
      return sw ? implicitPg(sw, +m[2]) : null;
    };

    // physical NICs (uplinks) with their switch port
    const nics = {};
    if (c0.nics != null && !isObj(c0.nics)) add('error', T`${c0.id}: "nics" must be an object keyed by host`, [c0.id]);
    for (const h of Object.keys(isObj(c0.nics) ? c0.nics : {})) if (!hosts.includes(h)) add('error', T`${c0.id}: nics for "${h}", which is not a host of ${c0.id}`, [c0.id]);
    for (const h of hosts) {
      nics[h] = arr(c0.nics?.[h]).filter(isObj).map(n => {
        unknown(`${h} ${n.name ?? 'nic'}`, n, VIRTUAL_FIELDS.nic);
        const sw = swById(n.switch);
        if (!sw) add('error', T`${h} ${n.name}: unknown virtual switch "${n.switch}"`, [h]);
        let port = null;
        if (!isObj(n.peer) || !n.peer.device) add('undocumented', T`${h} ${n.name}: uplink without a switch port`, [h]);
        else {
          unknown(`${h} ${n.name} peer`, n.peer, VIRTUAL_FIELDS.peer);
          if (!isDev(n.peer.device)) add('error', T`${h} ${n.name}: "${n.peer.device}" is no device of the model`, [h]);
          else if (!n.peer.port) add('undocumented', T`${h} ${n.name}: port on ${n.peer.device} not named`, [h, n.peer.device]);
          else if (!arr(devInfo[n.peer.device]?.interfaces).length) add('undocumented', T`${h} ${n.name}: ${n.peer.device} has no port records in the details`, [h, n.peer.device]);
          else if (!(port = portRec(n.peer.device, n.peer.port))) add('undocumented', T`${h} ${n.name}: no port record for ${n.peer.device} ${n.peer.port}`, [h, n.peer.device]);
        }
        return { name: str(n.name) ?? '?', speed: n.speed ?? port?.speed ?? null, switch: sw?.id ?? null, peer: isObj(n.peer) && n.peer.device ? { device: n.peer.device, port: n.peer.port ?? null } : null,
          mac: str(n.mac), port: port ? portFacts(port) : null };
      });
    }
    for (const s of switches) for (const h of s.hosts) {
      const ups = nics[h].filter(n => n.switch === s.id);
      if (!ups.length) add('undocumented', T`${h}: no physical NIC recorded for ${s.name}`, [h]);
      else if (ups.length === 1) add('warning', T`${h}: ${s.name} has a single uplink (${ups[0].name}), no redundancy`, [h]);
      else if (uniq(ups.map(u => u.speed).filter(Boolean)).length > 1) add('warning', T`${h}: uplinks of ${s.name} differ in speed (${ups.map(u => `${u.name} ${u.speed ?? '?'}`).join(', ')})`, [h]);
    }

    // host interfaces (management, migration, storage) from the device details, with their port group
    const hostIfs = {};
    for (const h of hosts) hostIfs[h] = arr(devInfo[h]?.interfaces).filter(i => isObj(i) && i.pg != null).map(i => {
      const pg = resolvePg(i.pg);
      if (!pg) add('error', T`${h} ${i.name}: unknown port group "${i.pg}"`, [h]);
      return { name: i.name, ip: i.ip ?? null, pg: pg?.id ?? null };
    });

    // VMs
    const vms = [];
    arr(c0.vms).forEach((v, vi) => {
      if (!isObj(v) || !str(v.id)) return add('error', T`${c0.id}: VM #${vi + 1} without "id"`, [c0.id]);
      unknown(`VM ${vmT(v.id)}`, v, VIRTUAL_FIELDS.vm);
      if (vmIndex[v.id]) return add('error', T`VM ${vmT(v.id)}: id used twice`, [c0.id], [vmR(v.id)]);
      if (v.ai != null && !Array.isArray(v.ai)) add('warning', T`VM ${vmT(v.id)}: "ai" must be a list of field names`, [], [vmR(v.id)]);
      for (const f of arr(v.ai)) if (!VIRTUAL_FIELDS.ai.includes(f)) add('warning', T`VM ${vmT(v.id)}: "ai" names unknown field "${f}"`, [], [vmR(v.id)]);
      const hostBad = v.host != null && !hosts.includes(v.host);
      if (hostBad) add('error', T`VM ${vmT(v.id)}: host "${v.host}" is not a host of ${c0.id}`, [c0.id], [vmR(v.id)]);
      if (!arr(v.nics).length) add('warning', T`VM ${vmT(v.id)}: no network adapter recorded`, [c0.id], [vmR(v.id)]);
      const vnics = arr(v.nics).filter(isObj).map((n, ni) => {
        const nn = str(n.name) ?? `nic${ni}`;
        unknown(`VM ${vmT(v.id)} ${nn}`, n, VIRTUAL_FIELDS.vnic);
        let pg = null;
        if (n.pg != null) {
          pg = resolvePg(n.pg);
          if (!pg) add('error', T`VM ${vmT(v.id)} ${nn}: unknown port group "${n.pg}"`, [c0.id], [vmR(v.id)]);
          else if (n.vlan != null && pg.vlan != null && n.vlan !== pg.vlan) add('error', T`VM ${vmT(v.id)} ${nn}: VLAN tag ${n.vlan} differs from ${pg.name} (VLAN ${pg.vlan})`, [c0.id], [vmR(v.id)]);
        } else if (n.switch != null) {
          const sw = swById(n.switch);
          if (!sw) add('error', T`VM ${vmT(v.id)} ${nn}: unknown virtual switch "${n.switch}"`, [c0.id], [vmR(v.id)]);
          else if (n.vlan != null && !vlanOk(n.vlan)) add('error', T`VM ${vmT(v.id)} ${nn}: VLAN ${JSON.stringify(n.vlan)} is not 1–4094`, [c0.id], [vmR(v.id)]);
          else pg = implicitPg(sw, n.vlan ?? null);
        } else add('error', T`VM ${vmT(v.id)} ${nn}: neither "pg" nor "switch" given`, [c0.id], [vmR(v.id)]);
        let addr = null;
        const net = pg?.net ? nets[pg.net] : null;
        if (n.ip != null && ip4(n.ip) == null && !String(n.ip).includes(':')) { addr = 'invalid'; add('error', T`VM ${vmT(v.id)} ${nn}: "${masked ? T('address') : n.ip}" is no IP address`, [c0.id], [vmR(v.id)]); }
        else if (n.ip && net?.cidr && inCidr(n.ip, net.cidr) === false) { addr = 'outside'; add('error', T`VM ${vmT(v.id)} ${nn}: ${ipT(n.ip)} is outside ${netT(net)} of ${pg.name}`, [c0.id], [vmR(v.id)]); }
        return { name: nn, pg: pg?.id ?? null, ip: str(n.ip), mac: str(n.mac), addr };
      });
      const o = { id: v.id, name: str(v.name) ?? v.id, role: str(v.role), os: str(v.os), vcpu: Number.isFinite(v.vcpu) ? v.vcpu : null, ram: Number.isFinite(v.ram) ? v.ram : null,
        host: str(v.host), hostBad, notes: str(v.notes), ai: arr(v.ai).filter(f => VIRTUAL_FIELDS.ai.includes(f)), cluster: c0.id, site: d.site ?? null, nics: vnics };
      vmIndex[v.id] = o; vms.push(v.id);
    });
    clusters.push({ id: c0.id, site: d.site ?? null, label, hosts, switches, nics, hostIfs, vms });
  });

  function addPg(sw, c0, d, p) {
    if (pgIndex[p.id]) { add('error', T`port group id "${p.id}" used twice`, [c0.id]); return pgIndex[p.id]; }
    if (p.vlan != null && !vlanOk(p.vlan)) add('error', T`${p.id}: VLAN ${JSON.stringify(p.vlan)} is not 1–4094`, [c0.id]);
    if (p.vlans != null && !p.vlans.every(vlanOk)) add('error', T`${p.id}: "vlans" must be a list of VLAN ids 1–4094`, [c0.id]);
    let net = p.net, inferred = false;
    if (net != null && !nets[net]) { add('error', T`${p.name ?? p.id}: unknown network "${net}"`, [c0.id]); net = null; }
    if (net == null && p.vlan != null) {
      // no network named: the one network of the site with this VLAN
      const cand = Object.values(nets).filter(n => n.vlan === p.vlan && (!n.site || n.site === d.site));
      if (cand.length === 1) { net = cand[0].id; inferred = true; }
    }
    const vlan = p.vlan ?? (net ? nets[net].vlan ?? null : null);
    const vlanBad = net != null && p.vlan != null && nets[net].vlan != null && p.vlan !== nets[net].vlan;
    if (vlanBad) add('error', T`${p.name ?? p.id}: VLAN ${p.vlan}, but network ${nets[net].name ?? net} is VLAN ${nets[net].vlan}`, [c0.id]);
    const o = { id: p.id, name: p.name ?? (vlan != null ? `VLAN ${vlan}` : p.vlans ? `Trunk ${p.vlans.join(', ')}` : T('untagged')), vlan, vlans: p.vlans, net, netInferred: inferred,
      implicit: p.implicit, vlanBad, switch: sw.id, cluster: c0.id };
    pgIndex[p.id] = o; sw.pgs.push(p.id);
    return o;
  }

  for (const s of clusters.flatMap(c => c.switches)) if (s.kind === 'bridge' && !s.vlanAware && s.pgs.some(p => pgIndex[p].vlan != null || pgIndex[p].vlans))
    add('warning', T`${s.name}: a bridge that is not VLAN-aware carries tagged port groups`, [s.cluster]);
  for (const p of Object.values(pgIndex)) if (!p.net && !p.vlans && isUsed(p.id)) add('undocumented', T`${p.name}: no network recorded (VLAN ${p.vlan ?? T('untagged')}), addresses and gateway not checked`, [p.cluster]);
  function isUsed(pg) { return Object.values(vmIndex).some(v => v.nics.some(n => n.pg === pg)) || clusters.some(c => Object.values(c.hostIfs).some(l => l.some(i => i.pg === pg))); }

  // every VLAN of a switch's port groups must be allowed on every switch port of that switch's uplinks, on every host
  // the switch spans (VMs move): one finding per (switch port record, VLAN), naming hosts and dependent VMs
  const missing = new Map(), mtuLow = new Map();
  for (const c of clusters) for (const s of c.switches) for (const h of s.hosts) for (const n of c.nics[h].filter(x => x.switch === s.id && x.port)) {
    if (s.mtu && n.port.mtu && n.port.mtu < s.mtu) {
      const k = `${n.peer.device}|${n.port.name}|${s.id}`;
      if (!mtuLow.has(k)) mtuLow.set(k, { sw: s, dev: n.peer.device, port: n.port, hosts: new Set() });
      mtuLow.get(k).hosts.add(h);
    }
    for (const pid of s.pgs) {
      const p = pgIndex[pid];
      for (const vl of p.vlans ?? (p.vlan != null ? [p.vlan] : [])) if (!n.port.vlans.includes(vl)) {
        const k = `${n.peer.device}|${n.port.name}|${vl}`;
        if (!missing.has(k)) missing.set(k, { dev: n.peer.device, port: n.port, vlan: vl, pgs: new Set(), hosts: new Set(), vms: new Set() });
        const e = missing.get(k);
        e.hosts.add(h); e.pgs.add(p.name);
        for (const id of c.vms) if (vmIndex[id].nics.some(x => x.pg === pid)) e.vms.add(id);
      }
    }
  }
  for (const e of missing.values()) {
    const users = e.vms.size ? T` (used by ${[...e.vms].map(vmT).join(', ')})` : '';
    const named = [...e.pgs].filter(x => x !== `VLAN ${e.vlan}`);
    add('error', T`VLAN ${e.vlan}${named.length ? ` (${named.join(', ')})` : ''}${users} is not allowed on ${e.dev} ${e.port.name} (${e.port.mode ?? 'port'} ${e.port.vlans.join(', ') || T('no VLANs')}), uplink of ${[...e.hosts].join(', ')}`,
      [e.dev, ...e.hosts], [...e.vms].map(vmR));
  }
  for (const e of mtuLow.values()) add('warning', T`${e.sw.name} uses MTU ${e.sw.mtu}, ${e.dev} ${e.port.name} only ${e.port.mtu} (uplink of ${[...e.hosts].join(', ')}): large frames are dropped`, [e.dev, ...e.hosts]);

  // routed networks: the VLAN must reach the gateway (the switch port towards the gateway device carries it)
  const usedNets = uniq(Object.values(pgIndex).filter(p => isUsed(p.id)).map(p => p.net).filter(Boolean));
  const swOfSite = {};
  for (const c of clusters) for (const h of c.hosts) for (const n of c.nics[h]) if (n.peer && isDev(n.peer.device)) (swOfSite[c.site] ??= new Set()).add(n.peer.device);
  const upstream = {};
  for (const nid of usedNets) {
    const n = nets[nid], g = gateways[nid] ?? null;
    const site = n.site ?? clusters.find(c => c.switches.some(s => s.pgs.some(p => pgIndex[p].net === nid)))?.site;
    const u = { gateway: g, gatewayMissing: !!(n.gateway && !g), uplinks: [], noPort: [] };
    if (u.gatewayMissing) add('undocumented', T`${n.name ?? nid}: gateway ${masked ? T('address') : n.gateway} is on no device interface in the details`);
    if (g) for (const sw of swOfSite[site] ?? []) {
      if (sw === g.device || top(sw) === top(g.device)) continue;
      const up = portTowards(sw, g.device);
      if (!up) { u.noPort.push(sw); add('undocumented', T`${n.name ?? nid}: no port of ${sw} records the link to its gateway ${g.device}`, [sw, g.device]); continue; }
      const f = portFacts(up);
      u.uplinks.push({ device: sw, ...f, ok: n.vlan == null || f.vlans.includes(n.vlan) });
      if (n.vlan != null && !f.vlans.includes(n.vlan)) add('error', T`${n.name ?? nid} (VLAN ${n.vlan}) does not reach its gateway ${g.device} ${g.iface}: ${sw} ${up.name} carries ${f.vlans.join(', ') || T('no VLANs')}`, [sw, g.device]);
    }
    upstream[nid] = u;
  }

  // the same address twice: VMs, host interfaces, every interface and management address of the details
  const seen = new Map();
  for (const [id, d] of Object.entries(devInfo)) {
    if (!isObj(d)) continue;
    if (d.mgmt) seen.set(d.mgmt, { who: T`${id} management`, dev: id });
    for (const i of arr(d.interfaces)) if (isObj(i) && i.ip && !seen.has(i.ip)) seen.set(i.ip, { who: `${id} ${i.name}`, dev: id });
  }
  for (const v of Object.values(vmIndex)) for (const n of v.nics) {
    if (!n.ip) continue;
    const p = seen.get(n.ip);
    if (p) { n.addr = n.addr ?? 'duplicate'; add('error', T`VM ${vmT(v.id)} ${n.name}: ${ipT(n.ip)} is also used by ${p.vm ? `VM ${vmT(p.vm)} ${p.nic}` : p.who}`, [v.cluster, p.dev], [vmR(v.id), p.vm ? vmR(p.vm) : null]); }
    else seen.set(n.ip, { vm: v.id, nic: n.name });
  }

  const order = { error: 0, warning: 1, undocumented: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  return { source: arr(virt.source).filter(isObj), clusters, pgIndex, vmIndex, upstream, findings };
}

// one line per check level for the build's result line
export function virtualSummary(V) {
  const n = l => V.findings.filter(f => f.level === l).length;
  const paths = virtualPaths(V, null);
  return { clusters: V.clusters.length, switches: V.clusters.reduce((a, c) => a + c.switches.length, 0), portGroups: Object.keys(V.pgIndex).length,
    vms: Object.keys(V.vmIndex).length, paths: Object.keys(paths).length, broken: Object.values(paths).filter(p => p.verdict === 'bad').length,
    checks: { error: n('error'), warning: n('warning'), undocumented: n('undocumented') }, findings: V.findings.map(f => `${f.level}: ${f.text}`) };
}

// ---------- reduce for the page ----------
// masked: VM ids vm-<n>, names "<role> <n>", no addresses, MAC addresses, notes or source, OS family only
function maskModel(V) {
  const count = {}, map = {};
  let k = 0;
  for (const c of V.clusters) for (const id of c.vms) { const v = V.vmIndex[id], r = v.role ?? 'VM'; count[r] = (count[r] ?? 0) + 1; map[id] = { id: `vm-${++k}`, name: `${r} ${count[r]}` }; }
  const vmIndex = {};
  for (const [id, v] of Object.entries(V.vmIndex)) {
    const o = { ...v, id: map[id].id, name: map[id].name, os: osFamily(v.os), notes: null, nics: v.nics.map(n => ({ ...n, ip: null, mac: null })) };
    o.ai = v.ai.filter(f => f !== 'name' && f !== 'notes' && o[f] != null);
    vmIndex[o.id] = o;
  }
  return {
    ...V, source: [], vmIndex,
    clusters: V.clusters.map(c => ({ ...c, vms: c.vms.map(id => map[id].id),
      nics: Object.fromEntries(Object.entries(c.nics).map(([h, l]) => [h, l.map(n => ({ ...n, mac: null }))])),
      hostIfs: Object.fromEntries(Object.entries(c.hostIfs).map(([h, l]) => [h, l.map(i => ({ ...i, ip: null }))])) })),
    upstream: Object.fromEntries(Object.entries(V.upstream).map(([k2, u]) => [k2, { ...u, gateway: u.gateway ? { ...u.gateway, ip: null } : null }])),
  };
}

// ---------- layer-2 path of every VM adapter ----------
// hop status: ok | warn (works, degraded) | bad (broken) | undoc (not documented, not checked) | '' (information)
// nets: the networks as the page has them (null: the model's own, for the summary)
export function virtualPaths(V, nets0) {
  const out = {};
  for (const v of Object.values(V.vmIndex)) for (const n of v.nics) out[`${v.id}/${n.name}`] = tracePath(V, nets0, v, n);
  return out;
}
function tracePath(V, nets0, v, nic) {
  const c = V.clusters.find(x => x.id === v.cluster), pg = nic.pg ? V.pgIndex[nic.pg] : null;
  const s = pg ? c.switches.find(x => x.id === pg.switch) : null;
  const nets = nets0 ?? {};
  const net = pg?.net ? nets[pg.net] ?? { id: pg.net, name: pg.net } : null;
  const vl = pg?.vlan ?? null, need = pg?.vlans ?? (vl != null ? [vl] : []);
  const range = n => (n?.cidr ?? n?.prefix ?? '');
  const hops = [];
  let up = null;
  const hop = (kind, title, sub, status, note, refs) => hops.push({ kind, title, sub: sub || '', status: status || '', note: note || '', refs: (refs || []).filter(Boolean) });
  const hosts = v.host && !v.hostBad ? [v.host] : s ? s.hosts : c.hosts;
  hop('vm', v.name, [v.role, v.host ? T`on ${v.host} (last seen)` : T`any host of ${c.label}`].filter(Boolean).join(' · '),
    v.hostBad ? 'bad' : '', v.hostBad ? T`${v.host} is not a host of ${c.label}` : '', hosts);
  hop('vnic', nic.name, [nic.ip ? nic.ip + (net?.cidr ? prefixOf(net.cidr) : '') : net?.prefix ?? '', nic.mac].filter(Boolean).join(' · '),
    !pg || nic.addr ? 'bad' : '', !pg ? T('unknown port group') : nic.addr === 'outside' ? T`address outside ${net?.name ?? T('its network')}` : nic.addr === 'duplicate' ? T('address used twice') : nic.addr === 'invalid' ? T('not an IP address') : '', hosts);
  if (!pg) return finish();
  hop('pg', pg.name, [vl != null ? `VLAN ${vl}` : pg.vlans ? `VLANs ${pg.vlans.join(', ')}` : T('untagged'), net ? [net.name, range(net)].filter(Boolean).join(' · ') : null, pg.implicit ? T('implicit (VLAN tag on the adapter)') : null].filter(Boolean).join(' · '),
    pg.vlanBad ? 'bad' : !net && !pg.vlans ? 'undoc' : 'ok', pg.vlanBad ? T`VLAN differs from network ${net?.name}` : !net && !pg.vlans ? T('no network recorded') : pg.netInferred ? T('network matched by VLAN') : '', hosts);
  hop('vswitch', s.name, [s.kind, s.scope === 'cluster' ? T('one for the cluster') : T('per host'), s.mtu ? `MTU ${s.mtu}` : null, s.bond ? [s.bond.name, s.bond.mode && `(${s.bond.mode})`].filter(Boolean).join(' ') : null].filter(Boolean).join(' · '), 'ok', '', hosts);
  const ups = hosts.flatMap(h => c.nics[h].filter(n => n.switch === s.id).map(n => ({ host: h, ...n })));
  const unpatched = ups.filter(u => !u.port);
  {
    const names = uniq(ups.map(u => u.name)).join(' + ') || T('none');
    const single = hosts.filter(h => ups.filter(u => u.host === h).length === 1);
    const st = !ups.length ? 'bad' : unpatched.length === ups.length ? 'undoc' : unpatched.length || single.length ? 'warn' : 'ok';
    const note = !ups.length ? T('no physical NIC on this virtual switch')
      : unpatched.length ? T`${unpatched.map(u => `${u.host} ${u.name}`).join(', ')}: switch port not documented${unpatched.length < ups.length ? T(' (redundancy not confirmed)') : ''}`
        : single.length ? T`single uplink on ${single.join(', ')}` : '';
    hop('uplink', names, [uniq(ups.map(u => u.host)).join(', '), ups[0]?.speed ? T`${ups[0].speed} each` : null].filter(Boolean).join(' · '), st, note, hosts);
  }
  const ports = ups.filter(u => u.port);
  const swDev = uniq(ports.map(u => u.peer.device));
  {
    const bad = ports.filter(u => need.some(x => !u.port.vlans.includes(x)));
    const lowMtu = ports.filter(u => s.mtu && u.port.mtu && u.port.mtu < s.mtu);
    // other hosts of the switch the VM can move to (placement is a snapshot)
    const others = v.host ? s.hosts.filter(h => !hosts.includes(h)) : [];
    const away = others.filter(h => c.nics[h].some(n => n.switch === s.id && n.port && need.some(x => !n.port.vlans.includes(x))));
    const recs = uniq(ports.map(u => `${u.peer.device} ${u.port.name}`));
    const title = swDev.map(dv => `${dv} ${uniq(ports.filter(u => u.peer.device === dv).map(u => u.peer.port)).join(', ')}`).join(' · ') || T('not documented');
    const sub = uniq(ports.map(u => `${u.port.name}: ${u.port.mode ?? 'port'} ${u.port.vlans.join(', ') || '–'}${u.port.mtu ? ` · MTU ${u.port.mtu}` : ''}`)).join(' · ');
    const st = !ports.length ? 'undoc' : bad.length ? 'bad' : !need.length ? 'undoc' : lowMtu.length || away.length ? 'warn' : 'ok';
    const note = !ports.length ? T('switch port not documented')
      : bad.length ? T`VLAN ${need.join(', ')} not allowed on ${uniq(bad.map(u => `${u.peer.device} ${u.port.name}`)).join(', ')}`
        : !need.length ? T('untagged: native VLAN not checked')
          : lowMtu.length ? T`MTU ${uniq(lowMtu.map(u => u.port.mtu)).join(', ')} on the switch, ${s.mtu} on ${s.name}`
            : away.length ? T`VLAN ${need.join(', ')} missing towards ${away.join(', ')} (the VM can move there)` : '';
    hop('port', title, sub || recs.join(', '), st, note, swDev);
  }
  up = net ? V.upstream[net.id] ?? null : null;
  if (up && up.gateway) {
    const lost = up.uplinks.filter(u => !u.ok);
    const t = up.uplinks.length ? T`VLAN ${vl ?? '–'} on ${uniq(up.uplinks.map(u => u.device)).join(', ')}` : T`VLAN ${vl ?? '–'} towards ${up.gateway.device}`;
    hop('vlan', t, up.uplinks.map(u => `${u.name} → ${up.gateway.device}: ${u.mode ?? 'port'} ${u.vlans.join(', ') || '–'}`).join(' · '),
      lost.length ? 'bad' : up.noPort.length || !up.uplinks.length ? 'undoc' : 'ok',
      lost.length ? T`not carried towards ${up.gateway.device}` : up.noPort.length || !up.uplinks.length ? T`no switch port towards ${up.gateway.device} recorded` : '', [...up.uplinks.map(u => u.device), ...up.noPort]);
    hop('gateway', `${up.gateway.device} ${up.gateway.iface}`, up.gateway.ip ? T`gateway ${up.gateway.ip}` : T('gateway'), 'ok', '', [up.gateway.device]);
  } else if (up && up.gatewayMissing) hop('gateway', T('not found'), T('the gateway address is on no device interface'), 'undoc', T('gateway device not documented'), swDev);
  else hop('vlan', vl != null ? `VLAN ${vl}` : T('untagged'), net ? T('not routed here (no gateway recorded)') : '', '', '', swDev);
  return finish();
  function finish() {
    const bad = hops.filter(h => h.status === 'bad'), soft = hops.filter(h => h.status === 'warn' || h.status === 'undoc');
    const verdict = bad.length ? 'bad' : soft.length ? 'warn' : 'ok';
    const KIND = { vm: T('the VM'), vnic: T('the adapter'), pg: T('the port group'), vswitch: T('the virtual switch'), uplink: T('the uplinks'), port: T('the switch ports'), vlan: T('the way to the gateway'), gateway: T('the gateway') };
    const text = verdict === 'bad' ? T`Path broken at ${uniq(bad.map(h => KIND[h.kind])).join(', ')}.`
      : verdict === 'warn' ? T`Consistent as far as documented: ${uniq(soft.map(h => KIND[h.kind])).join(', ')} ${soft.length > 1 ? 'are' : 'is'} degraded or not documented.`
        : vl != null ? T`Path consistent: VLAN ${vl} is carried from the VM to ${up?.gateway ? T('its gateway') : T('the switch')}.` : T('Path consistent.');
    return { vm: v.id, nic: nic.name, hops, verdict, text };
  }
}

// ---------- VLAN index: one entry per network (or per VLAN without a network) ----------
function vlanIndex(V, nets) {
  const out = new Map();
  for (const p of Object.values(V.pgIndex)) {
    const key = p.net ?? `${p.cluster}/${p.vlan ?? 'untagged'}`;
    if (!out.has(key)) {
      const n = p.net ? nets[p.net] ?? {} : {};
      out.set(key, { key, net: p.net, name: n.name ?? (p.vlan != null ? `VLAN ${p.vlan}` : T('untagged')), site: n.site ?? V.clusters.find(c => c.id === p.cluster)?.site ?? null,
        vlan: p.vlan ?? n.vlan ?? null, range: n.cidr ?? n.prefix ?? '', color: vlanColor(p.vlan ?? n.vlan), pgs: [], hosts: [], vms: [], hifs: [], gateway: null, uplinks: [], noPort: [] });
    }
    out.get(key).pgs.push(p.id);
  }
  for (const e of out.values()) {
    const vl = e.vlan;
    for (const c of V.clusters) {
      const sws = c.switches.filter(s => s.pgs.some(p => e.pgs.includes(p)));
      for (const h of uniq(sws.flatMap(s => s.hosts))) {
        const ports = c.nics[h].filter(n => sws.some(s => s.id === n.switch)).map(n => ({ nic: n.name, device: n.peer?.device ?? null, port: n.peer?.port ?? null,
          status: !n.port ? 'undoc' : vl == null ? 'undoc' : n.port.vlans.includes(vl) ? 'ok' : 'bad' }));
        const st = !ports.length ? 'bad' : ports.some(x => x.status === 'bad') ? 'bad' : ports.every(x => x.status === 'undoc') ? 'undoc' : ports.some(x => x.status === 'undoc') ? 'warn' : 'ok';
        e.hosts.push({ host: h, cluster: c.id, status: st, ports });
      }
      for (const id of c.vms) for (const n of V.vmIndex[id].nics) if (e.pgs.includes(n.pg)) e.vms.push({ id, nic: n.name, host: V.vmIndex[id].host });
      for (const h of c.hosts) for (const i of c.hostIfs[h]) if (e.pgs.includes(i.pg)) e.hifs.push({ host: h, name: i.name, ip: i.ip });
    }
    const up = e.net ? V.upstream[e.net] : null;
    if (up) { e.gateway = up.gateway; e.uplinks = up.uplinks; e.noPort = up.noPort; e.gatewayMissing = up.gatewayMissing; }
    e.status = e.hosts.some(h => h.status === 'bad') || e.uplinks.some(u => !u.ok) ? 'bad' : e.hosts.some(h => h.status !== 'ok') || e.noPort.length || e.gatewayMissing ? 'warn' : 'ok';
  }
  return [...out.values()];
}

// the level's data in the page (D.levels.virtual): reduced for the level, paths and VLAN index precomputed.
// det: the details as the page has them (networks reduced); rects: { <view id>: { <member id>: [x, y, w, h] } }
export function virtualPage(virt, det0, meta, { masked = false, pageNets = [], rects = {} } = {}) {
  const V0 = virtualModel(virt, det0, meta, { masked });
  const V = masked ? maskModel(V0) : V0;
  const nets = Object.fromEntries(pageNets.map(n => [n.id, n]));
  return {
    masked, source: masked ? [] : V.source.map(s => Object.fromEntries(['kind', 'file', 'date', 'covers', 'note'].filter(k => s[k] != null).map(k => [k, s[k]]))),
    clusters: V.clusters, pgs: V.pgIndex, vms: V.vmIndex,
    paths: virtualPaths(V, nets), vlans: vlanIndex(V, nets),
    colors: Object.fromEntries(Object.values(V.pgIndex).map(p => [p.id, vlanColor(p.vlan)])),
    findings: V.findings, rects,
  };
}

// ---------- leak check values ----------
// values of the virtual layer the level must not show: [value, field path]. off: every text value (vocabulary such
// as kind / scope / bond mode excepted); masked: VM ids, names, notes, addresses, MAC addresses, OS strings with a
// version, the source; on: none
const VOCAB = new Set(['kind', 'scope', 'mode', 'ai', '_about']);
export function virtualSecrets(virt, mode) {
  if (mode === 'on' || !isObj(virt)) return [];
  const out = [];
  const put = (v, p) => { if (typeof v === 'string' && v.trim().length >= 4) out.push([v.trim(), p]); };
  if (mode === 'off') {
    const walk = (v, p) => {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
      else if (isObj(v)) { for (const [k, x] of Object.entries(v)) if (!VOCAB.has(k)) walk(x, p ? `${p}.${k}` : k); }
      else put(v, p);
    };
    walk(virt, 'virtual');
    return out;
  }
  const walkAll = (v, p) => { if (Array.isArray(v)) v.forEach((x, i) => walkAll(x, `${p}[${i}]`)); else if (isObj(v)) for (const [k, x] of Object.entries(v)) walkAll(x, `${p}.${k}`); else put(v, p); };
  walkAll(virt.source, 'virtual.source');
  arr(virt.clusters).forEach((c, ci) => {
    if (!isObj(c)) return;
    for (const [h, l] of Object.entries(isObj(c.nics) ? c.nics : {})) arr(l).forEach((n, ni) => put(n?.mac, `virtual.clusters[${ci}].nics.${h}[${ni}].mac`));
    arr(c.vms).forEach((v, vi) => {
      if (!isObj(v)) return;
      const p = `virtual.clusters[${ci}].vms[${vi}]`;
      put(v.id, `${p}.id`); put(v.name, `${p}.name`); put(v.notes, `${p}.notes`);
      if (typeof v.os === 'string' && osFamily(v.os) !== v.os.trim()) put(v.os, `${p}.os`);
      arr(v.nics).forEach((n, ni) => { put(n?.ip, `${p}.nics[${ni}].ip`); put(n?.mac, `${p}.nics[${ni}].mac`); });
    });
  });
  return out;
}
