// Virtual layer of the interactive export (tools/interactive.mjs puts this script into the page when the details name
// a virtual layer and the level is on or masked): panel tabs VMs / VLANs / Checks, the layer-2 path of a VM adapter as
// a hop card (VM -> vNIC -> port group -> virtual switch -> uplinks -> switch ports -> VLAN on the switch -> gateway),
// the overview lit along the path, a VLAN view, search ("vlan 30", a VM name, an address) and deep links
// (#level=virtual&vm=<id>&nic=<nic> | &vlan=<network id or VLAN> | &tab=checks). Data: D.levels.virtual, written by
// tools/virtual.mjs (paths and VLAN index precomputed, reduced for the level). Registers with window.__ix.addLevel.
(function () {
'use strict';
const IX = window.__ix;
if (!IX || !IX.D.levels || !IX.D.levels.virtual) return;
const D = IX.D, X = D.levels.virtual, C = IX.ctx, esc = C.esc;

const style = document.createElement('style');
style.textContent = `
.vx-vl { display: inline-block; font-size: 11px; font-weight: 650; padding: 0 6px; border-radius: 4px; color: #0b1016; white-space: nowrap; line-height: 17px; }
.row .r.vx-chips { display: flex; gap: 3px; flex-wrap: wrap; justify-content: flex-end; max-width: 150px; }
.vx-st { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-left: 6px; vertical-align: 1px; }
.vx-st.bad { background: var(--bad); } .vx-st.warn { background: var(--warn); } .vx-st.undoc { background: var(--soft); } .vx-st.ok { background: var(--ok); }
.vx-hint { margin: 6px 14px 2px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; font-size: 12.5px; color: var(--soft); }
.vx-link { border: 0; background: none; color: var(--accent); cursor: pointer; padding: 0; text-align: left; font: inherit; }
.vx-link:hover { text-decoration: underline; }
.vx-nics { display: flex; gap: 4px; margin: 8px 0 2px; flex-wrap: wrap; }
.vx-nics button { border: 1px solid var(--line); background: var(--chrome2); border-radius: 6px; padding: 1px 8px; cursor: pointer; font-size: 12.5px; }
.vx-nics button[aria-pressed="true"] { border-color: var(--hl); }
ol.vx-path { list-style: none; margin: 6px 0 0; padding: 0; }
ol.vx-path li { position: relative; padding: 4px 6px 10px 30px; border-radius: 6px; }
ol.vx-path li:hover { background: var(--chrome2); }
ol.vx-path li::before { content: ""; position: absolute; left: 13px; top: 20px; bottom: -4px; width: 2px; background: var(--line); }
ol.vx-path li:last-child::before { display: none; }
ol.vx-path .dot { position: absolute; left: 7px; top: 8px; width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--accent); background: var(--bg); }
ol.vx-path li.ok .dot { border-color: var(--ok); }
ol.vx-path li.warn .dot { border-color: var(--warn); background: rgba(242, 163, 58, .2); }
ol.vx-path li.bad .dot { border-color: var(--bad); background: rgba(255, 107, 107, .25); }
ol.vx-path li.undoc .dot { border-color: var(--mute); border-style: dashed; }
ol.vx-path .k { font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--mute); }
ol.vx-path .k b { font-weight: 600; margin-left: 6px; letter-spacing: 0; text-transform: none; }
ol.vx-path li.ok .k b { color: var(--ok); } ol.vx-path li.warn .k b { color: var(--warn); } ol.vx-path li.bad .k b { color: var(--bad); } ol.vx-path li.undoc .k b { color: var(--soft); }
ol.vx-path .tt { font-weight: 600; overflow-wrap: anywhere; }
ol.vx-path .ss { color: var(--soft); font-size: 12.5px; overflow-wrap: anywhere; }
ol.vx-path .nt { font-size: 12.5px; margin-top: 2px; color: var(--soft); }
ol.vx-path li.bad .nt { color: var(--bad); } ol.vx-path li.warn .nt { color: var(--warn); }
.vx-verdict { margin-top: 6px; padding: 6px 10px; border-radius: 6px; font-size: 13px; }
.vx-verdict.ok { background: rgba(60, 201, 138, .1); color: var(--ok); } .vx-verdict.bad { background: rgba(255, 107, 107, .1); color: var(--bad); }
.vx-verdict.warn { background: rgba(242, 163, 58, .1); color: var(--warn); }
.vx-f { padding: 7px 14px; border-left: 3px solid var(--warn); margin: 4px 0; cursor: pointer; font-size: 13px; color: var(--soft); }
.vx-f.error { border-left-color: var(--bad); } .vx-f.undocumented { border-left-color: var(--mute); }
.vx-f:hover, .vx-f.sel { background: var(--chrome2); color: var(--text); }
.vx-f .vx-link { font-size: 12.5px; margin-right: 8px; }
.vx-sw { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.vx-okc { color: var(--ok); } .vx-badc { color: var(--bad); } .vx-warnc { color: var(--warn); } .vx-undocc { color: var(--soft); }
.ifs td.vx-wrap { white-space: normal; overflow-wrap: anywhere; }
.vx-note { font-size: 12px; color: var(--mute); padding: 4px 14px 0; }
`;
document.head.appendChild(style);

// ---------- data ----------
const sites = Object.fromEntries(D.sites.map(s => [s.id, s.name]));
const nets = Object.fromEntries((D.networks || []).map(n => [n.id, n]));
const cluster = Object.fromEntries(X.clusters.map(c => [c.id, c]));
const hostOf = {};
for (const c of X.clusters) for (const h of c.hosts) hostOf[h] = c.id;
const pg = id => X.pgs[id] || { id, name: id || '?', vlan: null, vlans: null, net: null };
const swOf = id => { for (const c of X.clusters) for (const s of c.switches) if (s.id === id) return s; return null; };
const vms = X.clusters.flatMap(c => c.vms.map(id => X.vms[id]));
const pathOf = (vm, nic) => X.paths[vm.id + '/' + nic];
const RANK = { ok: 0, warn: 1, undoc: 1, bad: 2 };
const worst = list => list.reduce((a, x) => (RANK[x] > RANK[a] ? x : a), 'ok');
const vmVerdict = vm => worst(vm.nics.map(n => (pathOf(vm, n.name) || {}).verdict || 'ok'));
const vlanTxt = p => (p.vlan != null ? String(p.vlan) : p.vlans ? p.vlans.join(',') : 'untagged');
const chip = n => `<span class="vx-vl" style="background:${X.colors[n.pg] || '#93a4b8'}" title="${esc(pg(n.pg).name)}">${esc(vlanTxt(pg(n.pg)))}</span>`;
const mark = (st, title) => (st && st !== 'ok' ? `<span class="vx-st ${st}" title="${esc(title || '')}"></span>` : '');
const LEVELS = [['error', 'Errors'], ['warning', 'Warnings'], ['undocumented', 'Not documented']];
const count = l => X.findings.filter(f => f.level === l).length;
const STATUS = { ok: 'ok', warn: 'degraded', bad: 'broken', undoc: 'not documented' };
const KINDS = { vm: 'Virtual machine', vnic: 'vNIC', pg: 'Port group', vswitch: 'Virtual switch', uplink: 'Uplinks (physical NICs)', port: 'Switch ports', vlan: 'VLAN on the switch', gateway: 'Gateway' };
const sug = (o, f) => C.sug(o, f);
const vmsOn = id => (cluster[id] ? cluster[id].vms.map(x => X.vms[x]) : hostOf[id] ? cluster[hostOf[id]].vms.map(x => X.vms[x]).filter(v => v.host === id) : []);

// ---------- search: "vlan 30", words (name, role, host, port group, network), an address ----------
const ip4 = s => (/^\d+\.\d+\.\d+\.\d+$/.test(s) ? s.split('.').reduce((a, x) => a * 256 + +x, 0) : null);
const inRange = (ip, c) => { const [b, l] = String(c || '').split('/'), a = ip4(ip), n = ip4(b || ''); if (a == null || n == null || !/^\d+$/.test(l || '')) return false; const size = 2 ** (32 - +l); return Math.floor(a / size) === Math.floor(n / size); };
function parse(q) {
  const vlans = [], s = String(q || '').toLowerCase().replace(/\bvlan\s*(\d+)\b/g, (m, n) => { vlans.push(+n); return ' '; });
  return { vlans, words: s.split(/\s+/).filter(Boolean) };
}
const vmHay = vm => [vm.id, vm.name, vm.role, vm.os, vm.host, cluster[vm.cluster].label, sites[vm.site],
  ...vm.nics.flatMap(n => [n.name, n.ip, n.mac, pg(n.pg).name, pg(n.pg).net && nets[pg(n.pg).net] && nets[pg(n.pg).net].name])].filter(Boolean).join(' ').toLowerCase();
function vmMatch(vm, P) {
  if (P.vlans.length && !vm.nics.some(n => P.vlans.includes(pg(n.pg).vlan) || (pg(n.pg).vlans || []).some(x => P.vlans.includes(x)))) return false;
  const h = vmHay(vm);
  return P.words.every(w => h.includes(w));
}
function vlanMatch(x, P) {
  if (P.vlans.length && !P.vlans.includes(x.vlan)) return false;
  const h = [x.key, x.name, x.range, x.vlan != null ? 'vlan' + x.vlan : '', sites[x.site], ...x.pgs.map(p => pg(p).name), ...x.hosts.map(o => o.host)].filter(Boolean).join(' ').toLowerCase();
  return P.words.every(w => h.includes(w) || (ip4(w) != null && inRange(w, x.range)) || x.vms.some(v => vmHay(X.vms[v.id]).includes(w)));
}

// ---------- state ----------
let tab = 'vms', selVm = null, selNic = null, selVlan = null, selF = null, inTab = false;   // inTab: shown as a tab (not as a device's drill-down)
const reset = () => { selVm = null; selNic = null; selVlan = null; selF = null; };

// ---------- overview focus ----------
function pathFocus(vm, nic, hop) {
  const p = pathOf(vm, nic); if (!p) return null;
  // per device the worst status of the hops it carries: bad > warn > undoc > on
  const R = { bad: 3, warn: 2, undoc: 1 }, rank = {};
  p.hops.forEach((x, i) => { if (hop == null || i === hop) for (const r of x.refs) if (D.leaf[r]) rank[r] = Math.max(rank[r] || 0, R[x.status] || 0); });
  const all = Object.keys(rank), st = { on: [], undoc: [], warn: [], bad: [] };
  for (const id of all) st[['on', 'undoc', 'warn', 'bad'][rank[id]]].push(id);
  const links = [];
  if (hop == null) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) links.push(...C.linksBetween(all[i], all[j]));
  const n = vm.nics.find(x => x.name === nic), hosts = vm.host ? [vm.host] : cluster[vm.cluster].hosts;
  return { ...st, links, rects: X.rects,
    badges: hosts.slice(0, 1).map(h => ({ id: h, text: `${vm.name} · VLAN ${vlanTxt(pg(n.pg))}`, color: X.colors[n.pg] })) };
}
function vlanFocus(x) {
  const on = [], bad = [], warn = [], undoc = [], links = [];
  for (const o of x.hosts) (o.status === 'bad' ? bad : o.status === 'warn' ? warn : o.status === 'undoc' ? undoc : on).push(o.host);
  const sws = [...new Set(x.hosts.flatMap(o => o.ports.map(p => p.device)).filter(Boolean))];
  for (const s of sws) (x.hosts.some(o => o.ports.some(p => p.device === s && p.status === 'bad')) || x.uplinks.some(u => u.device === s && !u.ok) ? bad : on).push(s);
  if (x.gateway) on.push(x.gateway.device);
  for (const s of sws) { for (const c of new Set(x.hosts.map(o => o.cluster))) links.push(...C.linksBetween(s, c)); if (x.gateway) links.push(...C.linksBetween(s, x.gateway.device)); }
  const per = {};
  for (const v of x.vms) if (v.host) per[v.host] = (per[v.host] || 0) + 1;
  return { on, bad, warn, undoc, links, rects: X.rects, badges: Object.entries(per).map(([h, n]) => ({ id: h, text: `${n} VM${n > 1 ? 's' : ''} · VLAN ${x.vlan != null ? x.vlan : '–'}`, color: x.color })) };
}
function findingFocus(f) {
  const ids = [...f.devs, ...f.vms.map(id => X.vms[id] && X.vms[id].host).filter(Boolean)].filter(id => D.leaf[id]);
  const k = f.level === 'error' ? 'bad' : f.level === 'warning' ? 'warn' : 'undoc';
  return { [k]: [...new Set(ids)], rects: X.rects };
}

// a filtered list: the hosts of the matching VMs / the hosts carrying the matching VLANs
function searchFocus(id) {
  const P = parse(C.query());
  const ids = id === 'vms' ? vms.filter(v => vmMatch(v, P)).map(v => v.host || v.cluster) : X.vlans.filter(x => vlanMatch(x, P)).flatMap(x => x.hosts.map(o => o.host));
  return { on: [...new Set(ids)].filter(x => D.leaf[x]), rects: X.rects };
}

// ---------- panel ----------
function vmRow(vm) {
  const v = vmVerdict(vm);
  return `<div class="row${selVm === vm.id ? ' sel' : ''}" data-vx-vm="${esc(vm.id)}"><span class="n">${esc(vm.name)}${sug(vm, 'name')}${mark(v, v === 'bad' ? 'path broken' : 'degraded or not documented')}</span>`
    + `<span class="r vx-chips">${vm.nics.map(chip).join('')}</span><span class="h">${esc([vm.role, vm.host, vm.nics.map(n => n.ip).filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</span></div>`;
}
function vmList() {
  const P = parse(C.query());
  let h = '';
  for (const c of X.clusters) {
    const rows = c.vms.map(id => X.vms[id]).filter(vm => vmMatch(vm, P));
    if (!rows.length) continue;
    h += `<div class="grp">${esc((sites[c.site] ? sites[c.site] + ' · ' : '') + c.label)} · ${rows.length} VM${rows.length > 1 ? 's' : ''}</div>` + rows.map(vmRow).join('');
  }
  if (!vms.length) h += '<div class="detail none">No VMs recorded: the virtual layer describes switches and uplinks only.</div>';
  return h || '<div class="detail none">No VM matches.</div>';
}
function pathCard() {
  const vm = X.vms[selVm], nic = selNic && vm.nics.some(n => n.name === selNic) ? selNic : vm.nics[0] && vm.nics[0].name;
  const c = cluster[vm.cluster];
  const kv = [['OS', vm.os, 'os'], ['Size', vm.vcpu || vm.ram ? [vm.vcpu ? vm.vcpu + ' vCPU' : null, vm.ram ? vm.ram + ' GB' : null].filter(Boolean).join(' · ') : null, 'vcpu'],
    ['Host', vm.host ? vm.host + ' (last seen)' : 'any host of the cluster', 'host'], ['Notes', vm.notes, 'notes']].filter(x => x[1]);
  let h = `<div class="detail"><button class="vx-link" data-vx-back="1">← ${selVlan ? 'VLAN ' + esc(vlanEntry(selVlan).vlan) : tab === 'checks' ? 'Checks' : 'All VMs'}</button>`
    + `<p class="d-title" style="margin-top:8px">${esc(vm.name)}</p><p class="d-sub">${esc(vm.role || 'Virtual machine')}${sug(vm, 'role')} · ${esc(c.label)}</p>`
    + `<dl class="kv">${kv.map(([k, x, f]) => `<dt>${k}</dt><dd>${esc(x)}${sug(vm, f)}</dd>`).join('')}</dl>`;
  if (!nic) return h + '<div class="d-sec none">No network adapter recorded.</div></div>';
  if (vm.nics.length > 1) h += `<div class="vx-nics" role="group" aria-label="Adapters">${vm.nics.map(n => `<button data-vx-nic="${esc(n.name)}" aria-pressed="${n.name === nic}">${esc(n.name)} ${chip(n)}${mark((pathOf(vm, n.name) || {}).verdict)}</button>`).join('')}</div>`;
  const p = pathOf(vm, nic);
  h += `<div class="d-sec"><h4>Layer-2 path${sug(vm, 'nics')}</h4><ol class="vx-path">${p.hops.map((x, i) => `<li data-vx-hop="${i}" class="${x.status}">`
    + `<span class="dot"${x.kind === 'pg' && x.status !== 'bad' ? ` style="border-color:${X.colors[vm.nics.find(n => n.name === nic).pg]}"` : ''}></span>`
    + `<div class="k">${KINDS[x.kind] || x.kind}${x.status ? `<b>${STATUS[x.status]}</b>` : ''}</div><div class="tt">${esc(x.title)}</div>${x.sub ? `<div class="ss">${esc(x.sub)}</div>` : ''}${x.note ? `<div class="nt">${esc(x.note)}</div>` : ''}</li>`).join('')}</ol>`
    + `<div class="vx-verdict ${p.verdict}">${esc(p.text)}</div></div></div>`;
  return h;
}
const vlanEntry = key => X.vlans.find(v => v.key === key);
function vlanList() {
  const P = parse(C.query());
  let h = '';
  for (const [sid, sname] of [...D.sites.map(s => [s.id, s.name]), [null, 'Shared']]) {
    const rows = X.vlans.filter(x => (x.site || null) === sid && vlanMatch(x, P));
    if (!rows.length) continue;
    h += `<div class="grp">${esc(sname)}</div>` + rows.map(x => `<div class="row${selVlan === x.key ? ' sel' : ''}" data-vx-vlan="${esc(x.key)}"><span class="n"><span class="vx-sw" style="background:${x.color}"></span>VLAN ${esc(x.vlan != null ? x.vlan : 'untagged')} · ${esc(x.name)}${mark(x.status, x.status === 'bad' ? 'not carried everywhere' : 'not fully documented')}</span>`
      + `<span class="r">${x.vms.length} VM · ${x.hosts.filter(o => o.status === 'ok' || o.status === 'warn').length}/${x.hosts.length} hosts</span>`
      + `<span class="h">${esc([x.range, x.gateway ? 'gateway ' + x.gateway.device + ' ' + x.gateway.iface : 'not routed'].filter(Boolean).join(' · '))}</span></div>`).join('');
  }
  return h || '<div class="detail none">No VLAN matches.</div>';
}
function vlanCard() {
  const x = vlanEntry(selVlan);
  const hs = { ok: '<span class="vx-okc">carried</span>', warn: '<span class="vx-warnc">carried · an uplink not documented</span>', undoc: '<span class="vx-undocc">not documented</span>', bad: '<span class="vx-badc">missing</span>' };
  const ps = { ok: '', bad: 'vx-badc', undoc: 'vx-undocc' };
  let h = `<div class="detail"><button class="vx-link" data-vx-back="1">← All VLANs</button><p class="d-title" style="margin-top:8px"><span class="vx-sw" style="background:${x.color}"></span>VLAN ${esc(x.vlan != null ? x.vlan : 'untagged')} · ${esc(x.name)}</p>`
    + `<p class="d-sub">${esc([x.range, sites[x.site]].filter(Boolean).join(' · '))}<br>${x.pgs.map(p => esc(pg(p).name + ' on ' + (swOf(pg(p).switch) || { name: pg(p).switch }).name)).join(', ')}</p>`;
  h += `<div class="d-sec"><h4>Hosts · uplinks → switch port</h4><table class="ifs"><tr><th>Host</th><th>Uplinks</th><th></th></tr>${x.hosts.map(o => `<tr><td class="mono">${esc(o.host)}</td><td class="mono vx-wrap">${o.ports.length ? o.ports.map(p => `<span class="${ps[p.status] || ''}">${esc(p.nic)} → ${p.device ? esc(p.device + ' ' + (p.port || '?')) : 'not recorded'}</span>`).join('<br>') : '<span class="vx-badc">none</span>'}</td><td>${hs[o.status]}</td></tr>`).join('')}</table></div>`;
  h += `<div class="d-sec"><h4>VMs · ${x.vms.length}</h4>${x.vms.length ? x.vms.map(v => { const vm = X.vms[v.id]; return `<div><button class="vx-link" data-vx-vm="${esc(v.id)}" data-vx-nic="${esc(v.nic)}">${esc(vm.name)}</button>${mark((pathOf(vm, v.nic) || {}).verdict)} <span class="none" style="font-style:normal">${esc([v.nic, v.host].filter(Boolean).join(' · '))}</span></div>`; }).join('') : '<span class="none">none</span>'}</div>`;
  if (x.hifs.length) h += `<div class="d-sec"><h4>Host interfaces · ${x.hifs.length}</h4>${x.hifs.map(i => `<div class="mono">${esc([i.host, i.name, i.ip].filter(Boolean).join(' '))}</div>`).join('')}</div>`;
  h += `<div class="d-sec"><h4>Towards the gateway</h4>${x.gateway ? x.uplinks.map(u => `<div class="mono ${u.ok ? '' : 'vx-badc'}">${esc(u.device + ' ' + u.name)} · ${esc(u.mode || 'port')} ${esc(u.vlans.join(', '))}${u.ok ? '' : ' (VLAN missing)'}</div>`).join('')
    + x.noPort.map(s => `<div class="vx-undocc">${esc(s)}: no port towards ${esc(x.gateway.device)} recorded</div>`).join('')
    + `<div>${esc(x.gateway.device)} <span class="mono">${esc([x.gateway.iface, x.gateway.ip].filter(Boolean).join(' '))}</span></div>`
    : x.gatewayMissing ? '<span class="vx-undocc">the gateway address is on no device interface</span>' : '<span class="none">not routed (no gateway recorded)</span>'}</div></div>`;
  return h;
}
function checks() {
  if (!X.findings.length) return '<div class="detail none">No findings: every documented path is consistent.</div>';
  let h = '<div class="vx-note">Not documented means the data for a check is missing; nothing was checked there.</div>';
  X.findings.forEach((f, i) => { f.i = i; });
  for (const [l, t] of LEVELS) {
    const fs = X.findings.filter(f => f.level === l);
    if (!fs.length) continue;
    h += `<div class="grp">${t} · ${fs.length}</div>` + fs.map(f => `<div class="vx-f ${l}${selF === f.i ? ' sel' : ''}" data-vx-f="${f.i}">${esc(f.text)}${f.vms.length ? `<div>${f.vms.slice(0, 4).map(id => X.vms[id] ? `<button class="vx-link" data-vx-vm="${esc(id)}">path of ${esc(X.vms[id].name)}</button>` : '').join('')}</div>` : ''}</div>`).join('');
  }
  if (X.source && X.source.length) h += `<div class="src">Virtual layer from ${esc(X.source.map(s => [s.file || s.kind, s.date].filter(Boolean).join(', ')).join('; '))}</div>`;
  return h;
}

// ---------- drill-down from a device (cluster or host) ----------
function hostSummary(id) {
  const cid = cluster[id] ? id : hostOf[id], c = cluster[cid], hosts = cluster[id] ? c.hosts : [id];
  let h = `<p class="d-title">${esc(id)} · virtual layer</p><p class="d-sub">${esc(c.label)}${X.source && X.source.length ? ' · ' + esc(X.source.filter(s => !s.covers || s.covers.includes(cid)).map(s => s.date).filter(Boolean).join(', ')) : ''}</p>`;
  for (const s of c.switches.filter(s => hosts.some(x => s.hosts.includes(x)))) {
    h += `<div class="d-sec"><h4>${esc(s.name)} · ${esc([s.kind, s.mtu ? 'MTU ' + s.mtu : null, s.bond ? [s.bond.name, s.bond.mode && '(' + s.bond.mode + ')'].filter(Boolean).join(' ') : null].filter(Boolean).join(' · '))}</h4>`
      + `<div class="vx-chips" style="display:flex;gap:3px;flex-wrap:wrap;margin-bottom:4px">${s.pgs.map(p => `<span class="vx-vl" style="background:${X.colors[p]}" title="${esc(pg(p).name)}">${esc(pg(p).name === 'VLAN ' + pg(p).vlan ? vlanTxt(pg(p)) : pg(p).name + ' ' + vlanTxt(pg(p)))}</span>`).join('')}</div>`
      + `<table class="ifs"><tr><th>Host</th><th>Uplink → switch port</th></tr>${hosts.filter(x => s.hosts.includes(x)).map(x => `<tr><td class="mono">${esc(x)}</td><td class="mono vx-wrap">${(c.nics[x] || []).filter(n => n.switch === s.id).map(n => `<span class="${n.port ? '' : 'vx-undocc'}">${esc(n.name)} → ${n.peer ? esc(n.peer.device + ' ' + (n.peer.port || '?')) : 'not recorded'}${n.port ? ' · ' + esc((n.port.mode || 'port') + ' ' + n.port.vlans.join(', ')) : ''}</span>`).join('<br>') || '<span class="vx-badc">none</span>'}</td></tr>`).join('')}</table></div>`;
  }
  const list = vmsOn(id);
  h += `<div class="d-sec"><h4>VMs · ${list.length}${cluster[id] ? '' : ' (last seen here)'}</h4>${list.length ? list.map(vm => `<div><button class="vx-link" data-vx-vm="${esc(vm.id)}">${esc(vm.name)}</button>${mark(vmVerdict(vm))} <span class="none" style="font-style:normal">${esc([vm.role, cluster[id] ? vm.host : null].filter(Boolean).join(' · '))}</span> ${vm.nics.map(chip).join(' ')}</div>`).join('') : '<span class="none">none</span>'}</div>`;
  const fs = X.findings.filter(f => f.devs.some(d => hosts.includes(d) || d === cid));
  if (fs.length) h += `<div class="d-sec"><h4>Checks · ${fs.length}</h4>${fs.map(f => `<div class="vx-f ${f.level}" data-vx-fopen="${X.findings.indexOf(f)}">${esc(f.text)}</div>`).join('')}</div>`;
  return h;
}

// ---------- the level ----------
const openVm = (id, nic) => { const keepVlan = tab === 'vlans' ? selVlan : null; selVm = id; selNic = nic || null; selVlan = keepVlan; };
IX.addLevel({
  id: 'virtual', label: 'Virtual layer',
  tabs: [{ id: 'vms', label: 'VMs' }, { id: 'vlans', label: 'VLANs' }, { id: 'checks', label: 'Checks' }],
  placeholder: 'Search VM, role, host, IP, "vlan 30" …',
  tabLabel: id => (id === 'checks' ? `Checks${count('error') ? `<span class="n">${count('error')}</span>` : ''}` : id === 'vms' ? 'VMs' : 'VLANs'),
  meta: id => {
    if (id === 'vms') { const b = vms.filter(v => vmVerdict(v) === 'bad').length; return `${vms.length} VMs${b ? ` · ${b} with a broken path` : ''}${X.masked ? ' · reduced: no names or addresses' : ''}`; }
    if (id === 'vlans') return `${X.vlans.length} VLANs`;
    return `${count('error')} errors · ${count('warning')} warnings · ${count('undocumented')} not documented`;
  },
  tab: id => { tab = id; inTab = true; return selVm && X.vms[selVm] ? pathCard() : id === 'vms' ? vmList() : id === 'vlans' ? (selVlan && vlanEntry(selVlan) ? vlanCard() : vlanList()) : checks(); },
  focus: id => (selVm && X.vms[selVm] ? pathFocus(X.vms[selVm], selNic || X.vms[selVm].nics.map(n => n.name)[0]) : selVlan && vlanEntry(selVlan) ? vlanFocus(vlanEntry(selVlan))
    : selF != null && X.findings[selF] ? findingFocus(X.findings[selF]) : C.query() && id !== 'checks' ? searchFocus(id) : null),
  click(e) {
    const t = e.target;
    if (t.closest('[data-vx-back]')) { if (selVm) { selVm = null; selNic = null; } else { selVlan = null; } C.refresh(); return true; }
    const nb = t.closest('[data-vx-nic]:not([data-vx-vm])'); if (nb) { selNic = nb.dataset.vxNic; C.refresh(); return true; }
    const fo = t.closest('[data-vx-fopen]'); if (fo) { reset(); selF = +fo.dataset.vxFopen; C.open('virtual', 'checks'); return true; }   // from a device's drill-down
    const v = t.closest('[data-vx-vm]');
    if (v) { if (inTab) { openVm(v.dataset.vxVm, v.dataset.vxNic); C.refresh(); } else { reset(); selVm = v.dataset.vxVm; C.open('virtual', 'vms'); } return true; }
    const l = t.closest('[data-vx-vlan]'); if (l) { selVlan = l.dataset.vxVlan; selVm = null; C.refresh(); return true; }
    const f = t.closest('[data-vx-f]'); if (f) { selF = selF === +f.dataset.vxF ? null : +f.dataset.vxF; C.refresh(); return true; }
    return false;
  },
  over(e) {
    const hop = e.target.closest('[data-vx-hop]');
    if (hop && selVm) { const vm = X.vms[selVm], fx = pathFocus(vm, selNic || vm.nics[0].name, +hop.dataset.vxHop); fx.badges = pathFocus(vm, selNic || vm.nics[0].name).badges; C.focus(fx); return true; }
    const r = e.target.closest('[data-vx-vm],[data-vx-vlan]');
    if (r && !selVm && !(selVlan && r.dataset.vxVlan)) {
      if (r.dataset.vxVm) { const vm = X.vms[r.dataset.vxVm]; if (vm && vm.nics.length) C.focus(pathFocus(vm, r.dataset.vxNic || vm.nics[0].name)); }
      else C.focus(vlanFocus(vlanEntry(r.dataset.vxVlan)));
      return true;
    }
    C.focus(null);
    return true;
  },
  stage(t) {
    if (!t) { if (selVm || selVlan || selF != null) { reset(); C.refresh(); } return true; }
    const id = t.leaf || t.dev;
    if (t.link == null && (cluster[id] || hostOf[id])) { reset(); C.setQuery(cluster[id] ? '' : id); C.open('virtual', 'vms'); return true; }
    return false;
  },
  search: () => reset(),
  escape: () => { if (selVm) { selVm = null; selNic = null; } else if (selVlan || selF != null) { selVlan = null; selF = null; } else return false; C.refresh(); return true; },
  state: () => ({ tab: tab !== 'vms' && !(tab === 'vlans' && selVlan && !selVm) ? tab : null, vm: selVm, nic: selVm && selNic ? selNic : null, vlan: selVlan }),
  restore(P) {
    reset();
    const vm = P.get('vm'), vlan = P.get('vlan');
    if (vm) { const v = X.vms[vm] || vms.find(x => x.name.toLowerCase() === vm.toLowerCase()); if (v) { selVm = v.id; selNic = P.get('nic'); } }
    if (vlan) { const x = vlanEntry(vlan) || X.vlans.find(o => String(o.vlan) === vlan); if (x) selVlan = x.key; }
    tab = ['vms', 'vlans', 'checks'].includes(P.get('tab')) ? P.get('tab') : selVlan ? 'vlans' : 'vms';
    return tab;
  },
  hint(q) {
    const P = parse(q), nv = vms.filter(v => vmMatch(v, P)).length, nl = X.vlans.filter(x => vlanMatch(x, P)).length;
    if (!nv && !nl) return '';
    return `<div class="vx-hint">Virtual layer: ${[nv ? `<button class="vx-link" data-open="virtual|vms">${nv} VM${nv > 1 ? 's' : ''}</button>` : '', nl ? `<button class="vx-link" data-open="virtual|vlans">${nl} VLAN${nl > 1 ? 's' : ''}</button>` : ''].filter(Boolean).join(' · ')} match</div>`;
  },
  tip(t) {
    if (t.link != null) return '';
    const id = t.leaf || t.dev, list = vmsOn(id);
    if (!list.length) return '';
    const names = list.slice(0, 6).map(v => v.name).join(', ') + (list.length > 6 ? ' …' : '');
    return `<dl><dt>VMs</dt><dd>${list.length}: ${esc(names)}</dd></dl>`;
  },
  has: t => t.link == null && !!(cluster[t.leaf || t.dev] || hostOf[t.leaf || t.dev]),
  render: t => { inTab = false; return hostSummary(t.leaf || t.dev); },
});
})();
