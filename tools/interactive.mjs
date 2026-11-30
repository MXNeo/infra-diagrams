// Interactive export: ONE self-contained offline HTML page per environment model with the rendered views (2D, iso,
// one rack elevation per site), hover highlight of a device and its links, a side panel (search, site / role /
// network filters, device list, inventory check, detail view) and the device details kept next to the model.
//   node tools/interactive.mjs <model.json> [--out <file>.html] [--audience intern|extern] [--details on|off|masked]
//        [--appendix csv|md|csv,md] [--title "…"] [--arrangements all|flow,hub,…] [--visio on|off] [--visio-images auto|on|off]
//   node infra-diagrams.mjs interactive …                                   (skill bundle, tools/interactive-cmd.mjs)
// --details  on      everything in the details file (default for audience intern)
//            off     no details at all, only what the drawing shows anyway (default and forced for audience extern)
//            masked  role, OS family, interface names, network names, VLANs and prefix lengths; no hostnames,
//                    addresses, notes, documents or source (explicit choice, e.g. a customer copy that should still
//                    explain the network layout)
// --appendix the device / address list next to the page as <page>.devices.csv (one row per interface) and/or
//            <page>.devices.md (one row per device), with exactly the columns the details level lets through
// Details: model.details = "<file>.details.json" (relative to the model) or an inline object; format and checks in
// docs/details.md (detailsCheck below: unknown ids / fields / networks, invalid or duplicate addresses, address
// outside its network; warnings in the result line, the "on" page lists them as the inventory check).
// The views are rendered here in Node (engine build with "ids"), so the page carries no engine, no model and no
// details beyond what --details lets through; it loads nothing from the network.
// Virtual layer: details.virtual (tools/virtual.mjs, docs/details.md "Virtual layer") adds the panel tabs VMs / VLANs /
// Checks with the layer-2 path of every VM adapter (page part tools/interactive-virtual.js, only at level on or masked);
// its checks (error / warning / undocumented) are in the result line under "virtual" at every level.
// Leak check (every build): the page and the appendix files are searched for every value of the details file and of
// the virtual layer the level must not show; a hit fails the build and nothing is written.
// --arrangements  the 3D arrangement styles (tools/iso-arrange.mjs) the iso view offers in a dropdown, each rendered
//            here as a variant of the iso view and switched in the page without a reload ("all": every offered
//            style); the first entry is the model's own (its style, or "Automatic (Pods)" without one); without the
//            option the page is as before (one iso view, as the model says)
// --visio on  a "Visio (.vsdx)" button in the header that downloads the views as a Visio drawing: built here as
//            "vsdx export" builds it (one page per view: 2D and racks as native shapes with glued connectors and the
//            drawn fronts as pictures, iso as the drawing converted; same audience, design and colours) and embedded
//            (base64, page part tools/interactive-visio.js; no engine in the page). With --arrangements the 3D page
//            follows the arrangement on screen (only the parts that differ are stored again). Checked on every build:
//            vsdx check, the leak check over its text, and for extern no vendor name or image the drawings do not show;
//            a failure writes nothing. --visio-images as --images of "vsdx export" (auto: pictures when Chrome / Edge
//            is found, else plain rectangles with a warning; off: none, smaller and independent of the browser).
//            Default off: the page is as before.
// Output: <model dir>/<stem>.<audience>[-masked].html unless --out. One JSON line on stdout:
//   { ok, file, bytes, audience, details, views, devices, withDetails, appendix, leakCheck, visio?, warnings, virtual?, notes? }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { editorRender, editorMeta } from './editor-core.mjs';
import { MODEL_REFS, MODEL_TYPES, normalise, modelLook, devicePorts, hasPower, modelInventory, modelLoads } from './model.mjs';
import { loadLines, sourceLeaks, sourceText, sourceTexts, stripSources, suppliesText } from '../engine/power.mjs';
import { tr, fixedTexts } from '../engine/i18n.mjs';
import { applyLanguage } from '../engine/workspace.mjs';
import { T, inLanguage, INTERACTIVE_DE, INTERACTIVE_TEXTS_DE } from './i18n-interactive.mjs';
import { translateJs, translateHtml } from './page-i18n.mjs';
import { portText, wattText } from '../engine/ports.mjs';
import { ARRANGEMENT_OFFER, arrangementOf, arrangementUsed } from './iso-arrange.mjs';
import { build, theme, brands, brandName } from '../engine/scene.mjs';
import { readVirtual, virtualModel, virtualSummary, virtualPage, virtualSecrets } from './virtual.mjs';
import { scenePage, packageEntries, writeZip, pageBuild, pageFronts } from './vsdx.mjs';
import { checkVsdx } from './vsdx-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARK_DATA = '<!--interactive-data-->', MARK_APPENDIX = '<!--interactive-appendix-->', MARK_LEVELS = '<!--interactive-levels-->', MARK_VISIO = '<!--interactive-visio-->', MARK_PORTS = '  /*ix-ports*/\n', MARK_BOXES = '    /*ix-boxes*/\n', MARK_LOADS = '    /*ix-loads*/\n';
const jsonInHtml = v => JSON.stringify(v).replace(/</g, '\\u003c');
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// the page chrome in the model's design and company colours ("design", "colors"): a light page for a light design
// (classic), the accent colour of the palette; nothing for a model without them (the page stays as it was)
function lookStyle(look) {
  if (!Object.keys(look).length) return '';
  const c = theme(look).tokens.color, hex = v => /^#[0-9a-f]{6}$/i.test(v) ? v : null;
  const luma = v => { const n = parseInt(v.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
  const light = hex(c.bg) && luma(c.bg) > 0.6;
  const vars = light
    ? { '--bg': c.bg, '--chrome': '#FFFFFF', '--chrome2': '#EEF1F5', '--line': '#D5DBE2', '--text': c.text, '--soft': c.textMuted, '--mute': '#8A939C', '--accent': c.accent }
    : { '--accent': c.accent };
  return `<style id="ix-look">:root { ${Object.entries(vars).filter(([, v]) => hex(v)).map(([k, v]) => `${k}: ${v};`).join(' ')} }${light ? ' #tip { background: rgba(255, 255, 255, .97); box-shadow: 0 8px 28px rgba(0, 0, 0, .18); }' : ''}</style>
`;
}

// ---------- addresses ----------
const ip4 = s => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s ?? '').trim());
  return m && m.slice(1).every(x => +x < 256) ? m.slice(1).reduce((a, x) => a * 256 + +x, 0) : null;
};
const ip6 = s => /^[0-9a-f:]+$/i.test(s) && s.includes(':') && (s.match(/::/g) ?? []).length <= 1 && s.split(':').every(g => g.length <= 4);
const isIp = s => typeof s === 'string' && (ip4(s) != null || ip6(s));
const cidr4 = c => { const [b, l, x] = String(c ?? '').split('/'); return x == null && ip4(b) != null && /^\d{1,2}$/.test(l ?? '') && +l <= 32 ? { base: ip4(b), len: +l } : null; };
const cidr6 = c => { const [b, l, x] = String(c ?? '').split('/'); return x == null && ip6(b ?? '') && /^\d{1,3}$/.test(l ?? '') && +l <= 128; };
// true / false for IPv4 in an IPv4 network, null when it cannot be decided (IPv6, invalid)
const inCidr = (ip, c) => { const a = ip4(ip), n = cidr4(c); if (a == null || !n) return null; const size = 2 ** (32 - n.len); return Math.floor(a / size) === Math.floor(n.base / size); };
const prefixOf = c => (String(c ?? '').includes('/') ? '/' + String(c).split('/')[1] : '');
const osFamily = os => String(os ?? '').replace(/\s*v?[\d.]+[\w.-]*\s*$/i, '').trim() || undefined;

// ---------- details: format ----------
export const DETAILS_FIELDS = {
  top: ['_about', 'source', 'networks', 'devices', 'virtual'],
  network: ['id', 'name', 'site', 'cidr', 'vlan', 'gateway', 'notes'],
  device: ['hostname', 'role', 'os', 'mgmt', 'interfaces', 'notes', 'docs', 'ai'],
  interface: ['name', 'net', 'ip', 'vlan', 'vlans', 'mode', 'speed', 'mtu', 'note', 'pg', 'peer'],
  doc: ['title', 'href'],
  ai: ['hostname', 'role', 'os', 'mgmt', 'interfaces', 'notes', 'docs'],
};
const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v);
const vlanOk = v => Number.isInteger(v) && v >= 1 && v <= 4094;

function readDetails(raw, modelFile) {
  if (raw == null) return { det: null };
  let det, file = null;
  if (typeof raw === 'string') {
    file = path.resolve(path.dirname(modelFile), raw);
    if (!fs.existsSync(file)) return { det: null, file, missing: true };
    try { det = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`details ${raw}: ${e.message}`); }
  } else det = raw;
  if (!isObj(det)) throw new Error('model.details must be a file name or an object { networks, devices }');
  if (det.devices != null && !isObj(det.devices)) throw new Error('details.devices must be an object keyed by device or member id');
  if (det.networks != null && !Array.isArray(det.networks)) throw new Error('details.networks must be a list');
  return { det, file };
}

// Checks of a details object against the model; ctx: { ids: Set of device and member ids, sites: Set of site ids }.
// Returns warnings (strings); nothing here stops a build.
export function detailsCheck(det, { ids, sites }) {
  const w = [], unknown = (where, o, allowed) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) w.push(T`${where}: unknown field "${k}" (ignored)`); };
  unknown('details', det, DETAILS_FIELDS.top);
  if (det.virtual != null && typeof det.virtual !== 'string' && !isObj(det.virtual)) w.push(T('details: "virtual" must be a file name or an object'));
  if (det.source != null && !isObj(det.source)) w.push(T('details: "source" must be an object (kind, file, date …)'));
  const nets = {};
  (det.networks ?? []).forEach((n, i) => {
    const where = T`network ${n?.id ?? `#${i + 1}`}`;
    if (!isObj(n)) return w.push(T`network #${i + 1}: not an object`);
    unknown(where, n, DETAILS_FIELDS.network);
    if (typeof n.id !== 'string' || !n.id) w.push(T`network #${i + 1}: "id" missing`);
    else if (nets[n.id]) w.push(T`${where}: duplicate network id`);
    else nets[n.id] = n;
    if (n.site != null && !sites.has(n.site)) w.push(T`${where}: unknown site "${n.site}"`);
    if (n.cidr == null) w.push(T`${where}: "cidr" missing`);
    else if (!cidr4(n.cidr) && !cidr6(n.cidr)) w.push(T`${where}: "${n.cidr}" is no network in CIDR notation`);
    else if (cidr4(n.cidr) && cidr4(n.cidr).base % 2 ** (32 - cidr4(n.cidr).len)) w.push(T`${where}: ${n.cidr} has host bits set`);
    if (n.vlan != null && !vlanOk(n.vlan)) w.push(T`${where}: VLAN ${JSON.stringify(n.vlan)} is not 1–4094`);
    if (n.gateway != null) {
      if (!isIp(n.gateway)) w.push(T`${where}: gateway "${n.gateway}" is no IP address`);
      else if (inCidr(n.gateway, n.cidr) === false) w.push(T`${where}: gateway ${n.gateway} is outside ${n.cidr}`);
    }
  });
  const seenIp = new Map(), seenHost = new Map();
  for (const [id, d] of Object.entries(det.devices ?? {})) {
    if (!ids.has(id)) w.push(T`details: "${id}" is no device or group member of the model`);
    if (!isObj(d)) { w.push(T`${id}: not an object`); continue; }
    unknown(id, d, DETAILS_FIELDS.device);
    for (const k of ['hostname', 'role', 'os', 'mgmt', 'notes']) if (d[k] != null && typeof d[k] !== 'string') w.push(T`${id}: "${k}" must be text`);
    if (typeof d.hostname === 'string') {
      const h = d.hostname.toLowerCase(), prev = seenHost.get(h);
      if (prev) w.push(T`${id}: hostname ${d.hostname} also used by ${prev}`); else seenHost.set(h, id);
    }
    if (d.ai != null) {
      if (!Array.isArray(d.ai)) w.push(T`${id}: "ai" must be a list of field names`);
      else for (const f of d.ai) if (!DETAILS_FIELDS.ai.includes(f)) w.push(T`${id}: "ai" names unknown field "${f}"`);
    }
    if (d.docs != null) {
      if (!Array.isArray(d.docs)) w.push(T`${id}: "docs" must be a list`);
      else d.docs.forEach((x, i) => {
        if (!isObj(x)) return w.push(T`${id} docs #${i + 1}: not an object`);
        unknown(`${id} docs #${i + 1}`, x, DETAILS_FIELDS.doc);
        if (x.href != null && !/^https?:\/\//i.test(x.href)) w.push(T`${id} docs #${i + 1}: only http(s) links become links in the page ("${x.href}" is shown as text)`);
      });
    }
    if (d.interfaces != null && !Array.isArray(d.interfaces)) { w.push(T`${id}: "interfaces" must be a list`); continue; }
    const ifNames = new Set();
    const addrs = [['mgmt', d.mgmt, null]];
    (d.interfaces ?? []).forEach((f, i) => {
      if (!isObj(f)) return w.push(T`${id} interface #${i + 1}: not an object`);
      const where = `${id} ${f.name ?? T`interface #${i + 1}`}`;
      unknown(where, f, DETAILS_FIELDS.interface);
      if (typeof f.name !== 'string' || !f.name) w.push(T`${id} interface #${i + 1}: "name" missing`);
      else if (ifNames.has(f.name)) w.push(T`${where}: duplicate interface name`);
      else ifNames.add(f.name);
      if (f.net != null && !nets[f.net]) w.push(T`${where}: unknown network "${f.net}"`);
      if (f.vlan != null && !vlanOk(f.vlan)) w.push(T`${where}: VLAN ${JSON.stringify(f.vlan)} is not 1–4094`);
      if (f.vlans != null && !(Array.isArray(f.vlans) && f.vlans.every(vlanOk))) w.push(T`${where}: "vlans" must be a list of VLAN ids 1–4094`);
      if (f.mode != null && !['access', 'trunk'].includes(f.mode)) w.push(T`${where}: mode "${f.mode}" is neither access nor trunk`);
      if (f.vlan != null && f.net != null && nets[f.net]?.vlan != null && nets[f.net].vlan !== f.vlan) w.push(T`${where}: VLAN ${f.vlan} differs from network ${f.net} (VLAN ${nets[f.net].vlan})`);
      if (f.mtu != null && !(Number.isInteger(f.mtu) && f.mtu >= 576 && f.mtu <= 65535)) w.push(T`${where}: MTU ${JSON.stringify(f.mtu)} is no number 576–65535`);
      if (f.pg != null && typeof f.pg !== 'string') w.push(T`${where}: "pg" must be a port group id of the virtual layer`);
      if (f.peer != null) {
        if (!isObj(f.peer) || typeof f.peer.device !== 'string') w.push(T`${where}: "peer" must be { "device", "port"? }`);
        else {
          unknown(`${where} peer`, f.peer, ['device', 'port']);
          if (!ids.has(f.peer.device)) w.push(T`${where}: peer "${f.peer.device}" is no device or group member of the model`);
        }
      }
      addrs.push([f.name ?? T`interface #${i + 1}`, f.ip, f.net]);
    });
    for (const [where, ip, net] of addrs) {
      if (ip == null) continue;
      if (!isIp(ip)) { w.push(T`${id} ${where}: "${ip}" is no IP address`); continue; }
      const key = String(ip).toLowerCase(), prev = seenIp.get(key);   // the same address twice on one device (management = an interface) is fine
      if (prev && prev.id !== id) w.push(T`${id} ${where}: ${ip} also used by ${prev.id} ${prev.where}`); else if (!prev) seenIp.set(key, { id, where });
      if (net != null && nets[net] && inCidr(ip, nets[net].cidr) === false) w.push(T`${id} ${where}: ${ip} is outside ${nets[net].name ?? net} (${nets[net].cidr})`);
      if (net != null && nets[net] && ip4(ip) != null && ip4(ip) === cidr4(nets[net].cidr)?.base && cidr4(nets[net].cidr).len < 31) w.push(T`${id} ${where}: ${ip} is the network address of ${nets[net].cidr}`);
    }
  }
  return w;
}

// the details as the page gets them: only the documented fields; "masked" keeps role, OS family, interface names,
// networks (name, site, VLAN, prefix length) and VLANs; with ids only the devices and members of the model. "off" never
// reaches this.
export function detailsReduce(det, mode, ids = null) {
  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] != null).map(k => [k, o[k]]));
  const nets = (det.networks ?? []).filter(isObj);
  const byId = Object.fromEntries(nets.map(n => [n.id, n]));
  const devices = {};
  for (const [id, d] of Object.entries(det.devices ?? {})) {
    if (!isObj(d) || (ids && !ids.has(id))) continue;
    let o;
    if (mode === 'on') {
      o = pick(d, ['hostname', 'role', 'os', 'mgmt', 'notes']);
      if (Array.isArray(d.interfaces) && d.interfaces.length) o.interfaces = d.interfaces.filter(isObj).map(i => pick(i, DETAILS_FIELDS.interface));
      if (Array.isArray(d.docs) && d.docs.length) o.docs = d.docs.filter(isObj).map(x => pick(x, DETAILS_FIELDS.doc));
    } else {
      o = pick(d, ['role']);
      if (osFamily(d.os)) o.os = osFamily(d.os);
      if (Array.isArray(d.interfaces) && d.interfaces.length) o.interfaces = d.interfaces.filter(isObj).map(i => {
        const vlan = i.vlan ?? byId[i.net]?.vlan;
        return { ...pick(i, ['name', 'net']), ...(vlan != null ? { vlan } : {}), ...pick(i, ['vlans', 'mode', 'speed', 'mtu', 'pg']), ...(isObj(i.peer) ? { peer: pick(i.peer, ['device', 'port']) } : {}) };
      });
    }
    const ai = Array.isArray(d.ai) ? d.ai.filter(f => f in o) : [];
    if (ai.length) o.ai = ai;
    if (Object.keys(o).length) devices[id] = o;
  }
  if (mode === 'on') return { networks: nets.map(n => pick(n, DETAILS_FIELDS.network)), devices, source: isObj(det.source) ? det.source : null };
  return { networks: nets.map(n => ({ ...pick(n, ['id', 'name', 'site', 'vlan']), prefix: prefixOf(n.cidr) })), devices, source: null, masked: true };
}

// ---------- leak check ----------
// fields that a masked page must never show; an OS string only when it differs from its family ("Linux 6.1" -> "Linux")
const SENSITIVE = new Set(['hostname', 'mgmt', 'ip', 'cidr', 'gateway', 'notes', 'note', 'href', 'title']);
// values of the details file the given level must not show: [value, field path]
export function detailsSecrets(det, mode) {
  if (mode === 'on' || !det) return [];
  const out = [];
  const walk = (v, p, top) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`, top));
    else if (isObj(v)) { for (const [k, x] of Object.entries(v)) if (k !== '_about' && k !== 'ai') walk(x, p ? `${p}.${k}` : k, top ?? k); }
    else if (typeof v === 'string' && v.trim().length >= 4) {
      const f = p.split('.').at(-1).replace(/\[\d+\]$/, '');
      const sensitive = top === 'source' || SENSITIVE.has(f) || (f === 'os' && osFamily(v) !== v.trim()) || (f !== 'role' && f !== 'os' && f !== 'name' && f !== 'net' && f !== 'site' && f !== 'mode' && f !== 'speed' && isIp(v.trim()));
      if (mode === 'off' || sensitive) out.push([v.trim(), p]);
    }
  };
  walk({ source: det.source, networks: det.networks, devices: det.devices }, '');
  return out;
}
// values of `secrets` found in `text` that the public part of the page (baseline: template, model, drawings) does not
// explain; checked raw, JSON-escaped and HTML-escaped
export function detailsLeaks(secrets, text, baseline = '') {
  const forms = v => [...new Set([v, JSON.stringify(v).slice(1, -1), escHtml(v), escHtml(JSON.stringify(v).slice(1, -1))])];
  const has = (s, v) => forms(v).some(f => s.includes(f));
  return secrets.filter(([v]) => has(text, v) && !has(baseline, v)).map(([, field]) => field);
}

// ---------- appendix (print section of the page, CSV, Markdown) ----------
const ifaceFacts = (i, nets, masked) => {
  const n = nets[i.net], vlan = i.vlans ? i.vlans.join(', ') : i.vlan ?? n?.vlan;
  return { name: i.name ?? '', address: i.ip ?? '', prefix: masked ? n?.prefix ?? '' : prefixOf(n?.cidr), network: n?.name ?? i.net ?? '', vlan: vlan ?? '', mode: i.mode ?? '', speed: i.speed ?? '', note: i.note ?? '' };
};
const ifaceText = f => [`${f.name}${f.address ? ' ' + f.address + f.prefix : f.prefix ? ' ' + f.prefix : ''}`, f.network, f.vlan !== '' ? `VLAN ${f.vlan}` : '', f.mode, f.speed].filter(Boolean).join(' · ');

// one entry per device and per cluster member (members after their cluster), grouped by site, shared ones last
function appendixRows(D) {
  const info = D.info ?? {}, nets = Object.fromEntries((D.networks ?? []).map(n => [n.id, n])), rows = [];
  for (const [sid, sname] of [...D.sites.map(s => [s.id, s.name]), [null, T('Shared')]]) {
    for (const d of D.devices.filter(x => (x.site ?? null) === sid)) {
      for (const id of d.members.length > 1 ? [d.id, ...d.members] : [d.id]) {
        const i = info[id] ?? {}, member = id !== d.id;
        rows.push({ siteId: sid, site: sname, id, cluster: member ? d.id : '', type: d.type, label: member ? '' : d.label ?? '', sub: member ? '' : d.sub ?? '',
          role: i.role ?? d.role, hostname: i.hostname ?? '', mgmt: i.mgmt ?? '', os: i.os ?? '', ai: i.ai ?? [],
          interfaces: (i.interfaces ?? []).map(f => ifaceFacts(f, nets, D.masked)) });
      }
    }
  }
  return rows;
}
const COLS = {
  off: [['Device', 'id'], ['Label', 'label'], ['Role', 'role'], ['Description', 'sub']],
  masked: [['Device', 'id'], ['Role', 'role'], ['OS', 'os'], ['Interfaces', 'interfaces']],
  on: [['Device', 'id'], ['Role', 'role'], ['Hostname', 'hostname'], ['Management', 'mgmt'], ['OS', 'os'], ['Interfaces', 'interfaces'], ['Suggested', 'ai']],
};
const cell = (r, k) => (k === 'interfaces' ? r.interfaces.map(ifaceText) : k === 'ai' ? [r.ai.join(', ')] : [String(r[k] ?? '')]);

// the virtual layer in the print appendix: per cluster switches, uplinks, VMs with their adapters and path; the checks
function virtualAppendix(X, D) {
  const e = escHtml, sites = Object.fromEntries(D.sites.map(s => [s.id, s.name])), pgName = id => X.pgs[id]?.name ?? id ?? '?';
  const vl = id => { const p = X.pgs[id]; return p ? (p.vlan != null ? `VLAN ${p.vlan}` : p.vlans ? `VLANs ${p.vlans.join(', ')}` : T('untagged')) : ''; };
  const VERDICT = { ok: T('consistent'), warn: T('degraded / not documented'), bad: T('broken') };
  let h = `<h2 id="virtual">${T('Virtual layer')}</h2><p class="a-note">${X.masked ? T('reduced: VM names replaced by their role, no addresses') : T('internal: contains VM names and addresses')}${X.source.length ? ` · ${T('from')} ` + e(X.source.map(s => [s.file ?? s.kind, s.date].filter(Boolean).join(', ')).join('; ')) : ''}</p>`;
  for (const c of X.clusters) {
    h += `<h3>${e((sites[c.site] ? sites[c.site] + ' · ' : '') + c.label)}</h3><table><thead><tr><th>${T('Virtual switch')}</th><th>${T('Kind')}</th><th>${T('Port groups')}</th><th>${T('Uplinks → switch port')}</th></tr></thead><tbody>`;
    for (const s of c.switches) h += `<tr><td>${e(s.name)}</td><td>${e([s.kind, s.mtu ? `MTU ${s.mtu}` : null, s.bond ? [s.bond.name, s.bond.mode].filter(Boolean).join(' ') : null].filter(Boolean).join(' · '))}</td>`
      + `<td>${s.pgs.map(p => e(pgName(p) === vl(p) ? vl(p) : `${pgName(p)} (${vl(p)})`)).join('<br>')}</td>`
      + `<td>${s.hosts.map(x => e(`${x}: ${(c.nics[x] ?? []).filter(n => n.switch === s.id).map(n => `${n.name} → ${n.peer ? `${n.peer.device} ${n.peer.port ?? '?'}` : T('not recorded')}`).join(', ') || T('none')}`)).join('<br>')}</td></tr>`;
    h += '</tbody></table>';
    if (c.vms.length) {
      h += `<table><thead><tr><th>VM</th><th>${T('Role')}</th><th>${T('Host (last seen)')}</th><th>${T('Adapters')}</th><th>${T('Layer-2 path')}</th></tr></thead><tbody>`;
      for (const id of c.vms) {
        const v = X.vms[id];
        h += `<tr><td>${e(v.name)}</td><td>${e(v.role ?? '')}</td><td>${e(v.host ?? '')}</td><td>${v.nics.map(n => e([n.name, pgName(n.pg), vl(n.pg), n.ip].filter(Boolean).join(' · '))).join('<br>')}</td>`
          + `<td>${v.nics.map(n => e(`${n.name}: ${VERDICT[X.paths[`${id}/${n.name}`]?.verdict] ?? ''}`)).join('<br>')}</td></tr>`;
      }
      h += '</tbody></table>';
    }
  }
  if (X.findings.length) h += `<h3>${T('Checks')}</h3><table><thead><tr><th>${T('Level')}</th><th>${T('Finding')}</th></tr></thead><tbody>${X.findings.map(f => `<tr><td>${f.level === 'undocumented' ? T('not documented') : T(f.level)}</td><td>${e(f.text)}</td></tr>`).join('')}</tbody></table>`;
  return h;
}

function appendixHtml(D, rows) {
  const cols = COLS[D.details];
  let h = `<h2 id="devices">${T('Devices')}</h2><p class="a-note">${escHtml(D.title)} · ${D.details === 'on' ? T('internal: contains hostnames and addresses') : D.details === 'masked' ? T('reduced details: no hostnames or addresses') : T('no device details')}</p>`;
  for (const s of [...new Set(rows.map(r => r.site))]) {
    h += `<h3>${escHtml(s)}</h3><table><thead><tr>${cols.map(([t]) => `<th>${T(t)}</th>`).join('')}</tr></thead><tbody>`;
    for (const r of rows.filter(x => x.site === s)) {
      h += `<tr id="dev-${escHtml(r.id)}"${r.cluster ? ' class="member"' : ''}>${cols.map(([, k]) => `<td${k === 'id' && r.cluster ? ` title="${T`member of ${escHtml(r.cluster)}`}"` : ''}>${cell(r, k).map(escHtml).join('<br>')}</td>`).join('')}</tr>`;
    }
    h += '</tbody></table>';
  }
  if (D.levels?.virtual) h += virtualAppendix(D.levels.virtual, D);
  return h;
}

// CSV (RFC 4180, UTF-8 with BOM for spreadsheet programs, CRLF): one row per interface, devices without interfaces
// one row; values that a spreadsheet would read as a formula get a leading apostrophe
function appendixCsv(D, rows) {
  const head = D.details === 'off' ? ['site', 'device', 'cluster', 'type', 'role', 'label', 'description']
    : D.details === 'masked' ? ['site', 'device', 'cluster', 'role', 'os', 'interface', 'prefix', 'network', 'vlan', 'mode', 'speed']
      : ['site', 'device', 'cluster', 'role', 'hostname', 'mgmt', 'os', 'interface', 'address', 'prefix', 'network', 'vlan', 'mode', 'speed', 'note', 'suggested'];
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [head.join(',')];
  for (const r of rows) {
    if (D.details === 'off') { lines.push([r.site, r.id, r.cluster, r.type, r.role, r.label, r.sub].map(q).join(',')); continue; }
    for (const f of r.interfaces.length ? r.interfaces : [null]) {
      const v = D.details === 'masked' ? [r.site, r.id, r.cluster, r.role, r.os, f?.name, f?.prefix, f?.network, f?.vlan, f?.mode, f?.speed]
        : [r.site, r.id, r.cluster, r.role, r.hostname, r.mgmt, r.os, f?.name, f?.address, f?.prefix, f?.network, f?.vlan, f?.mode, f?.speed, f?.note, r.ai.join(' ')];
      lines.push(v.map(q).join(','));
    }
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

function appendixMd(D, rows) {
  const cols = COLS[D.details], c = s => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  let md = `# ${c(D.title)} · ${T('Devices')}\n\n${D.details === 'on' ? T('Internal: contains hostnames and addresses.') : D.details === 'masked' ? T('Reduced details: no hostnames or addresses.') : T('No device details.')}\n`;
  for (const s of [...new Set(rows.map(r => r.site))]) {
    md += `\n## ${c(s)}\n\n| ${cols.map(([t]) => T(t)).join(' | ')} |\n|${cols.map(() => '---').join('|')}|\n`;
    for (const r of rows.filter(x => x.site === s)) md += `| ${cols.map(([, k]) => (k === 'id' && r.cluster ? '↳ ' : '') + c(cell(r, k).join('; '))).join(' | ')} |\n`;
  }
  return md;
}

// ---------- SVG: unique ids per view (several inline SVGs in one page share one id space) ----------
const prefixIds = (svg, p) => svg
  .replace(/(\s)id="([^"]+)"/g, `$1id="${p}$2"`)
  .replace(/url\(#([^)]+)\)/g, `url(#${p}$1)`)
  .replace(/(href)="#([^"]+)"/g, `$1="#${p}$2"`)
  .replace(/^<svg([^>]*?) width="[\d.]+" height="[\d.]+"/, '<svg$1');   // size comes from the page (fit / zoom)

// ---------- Visio (.vsdx) in the page (--visio on) ----------
// The local records of a ZIP written by writeZip (tools/vsdx.mjs): header, name and body of each part, in order
function zipRecords(buf) {
  const out = [];
  for (let p = 0; p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50;) {
    const len = 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28) + buf.readUInt32LE(p + 18);
    out.push(buf.subarray(p, p + len)); p += len;
  }
  return out;
}
// The document "vsdx export" would write for the page's views (one page per view, its label as the page name; 2D and
// racks native shapes with glued connectors and the drawn fronts as pictures, iso the drawing converted), in the same
// audience, design and colours. Arrangement variants differ only in the iso page (and the page list), so every ZIP
// part is stored once (its local record, base64) and each variant lists its parts in ZIP order; the page rebuilds the
// central directory (tools/interactive-visio.js), byte for byte the file writeZip writes.
//   pages: [{ id, name, scene }] (iso: id "iso"), isoScenes: [{ id, scene }] other arrangements
//   -> { data (for the page), docs: [{ id, buffer, entries }], pages: [stats], warnings }
export function visioBuild(pages, isoScenes, { audience, images = 'auto', title, file }) {
  const warnings = [], stats = [];
  const one = (name, scene) => {
    const r = scenePage(name, scene, { audience, images, warn: m => warnings.push(`visio ${name}: ${m}`) });
    stats.push({ name, ...r.stats });
    return r.page;
  };
  const built = pages.map(p => one(p.name, p.scene)), iso = pages.findIndex(p => p.id === 'iso');
  const variants = [{ id: '', pages: built }, ...(iso < 0 ? [] : isoScenes.map(v => ({ id: v.id, pages: built.map((b, i) => (i === iso ? one(pages[iso].name, v.scene) : b)) })))];
  const parts = [], index = new Map(), docs = [];
  const out = variants.map(v => {
    const entries = packageEntries(v.pages, { title }), buffer = writeZip(entries);
    docs.push({ id: v.id, buffer, entries });
    return { id: v.id, parts: zipRecords(buffer).map(r => {
      const k = r.toString('base64');
      if (!index.has(k)) { index.set(k, parts.length); parts.push(k); }
      return index.get(k);
    }) };
  });
  return { data: { file, pages: pages.map(p => p.name), parts, variants: out }, docs, pages: stats, warnings };
}
// Extern pages: the .vsdx shows no vendor material the page's own drawings do not show. Vendor names (brands.json /
// brands.local.json not cleared for extern, the scenes' own brands, library vendors of "lib:" references) in its text
// parts, and images (<image> in the drawn fronts that became pictures) other than those of the drawings. Returns the
// findings (strings); empty for intern.
const FRAME = ['visio/windows.xml', '[Content_Types].xml'];
export function visioVendorCheck(docs, pages, drawings, audience) {
  if (audience !== 'extern') return [];
  const known = brands(), names = new Set();
  for (const b of Object.values(known)) if (b && typeof b === 'object' && b.extern !== true && typeof b.name === 'string' && b.name.trim().length >= 3) names.add(b.name.trim());
  for (const p of pages) {
    const s = JSON.stringify(p.scene);
    for (const m of s.matchAll(/"lib:([\w.-]+)\//g)) names.add(brandName(m[1]));
    for (const b of Object.values(p.scene.brands ?? {})) if (b?.extern !== true && typeof b?.name === 'string' && b.name.trim().length >= 3) names.add(b.name.trim());
  }
  const word = n => new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu');
  const hits = [];
  for (const d of docs) {
    // (the package frame holds no text of the user's, and its windows part is called <Windows>)
    const text = d.entries.filter(e => typeof e.data === 'string' && !FRAME.includes(e.name) && !e.name.endsWith('.rels')).map(e => e.data).join('\n');
    for (const n of names) if (word(n).test(text) && !word(n).test(drawings)) hits.push(`${d.id || 'model'}: vendor name "${n}" in the .vsdx, not in the extern drawings`);
  }
  // images of a front: its own <image> elements and those of the drawing it uses (<use href="#im…">)
  const hrefs = s => [...s.matchAll(/<image\b[^>]*?\bhref="([^"#][^"]*)"/g)].map(m => m[1]);
  const shown = new Set(hrefs(drawings));
  for (const p of pages) {
    const { out } = pageBuild(p.scene, audience);
    if (!out.geometry) continue;
    const defs = Object.fromEntries([...out.svg.matchAll(/<image\b[^>]*?\bid="([^"]+)"[^>]*?\bhref="([^"]+)"/g)].map(m => [m[1], m[2]]));
    for (const f of pageFronts(out.geometry)) {
      const used = [...hrefs(f.svg), ...[...f.svg.matchAll(/\bhref="#([^"]+)"/g)].map(m => defs[m[1]]).filter(Boolean)];
      for (const h of used) if (!shown.has(h)) hits.push(`${p.name}: a front picture with an image the extern drawings do not show (${h.slice(0, 40)}…)`);
    }
  }
  return [...new Set(hits)];
}

// ---------- I/O ports (only for a model that asks for rears, "rackSides") ----------
// what the detail view of a device lists: { "<id>": { assumed?, mount?, max? (text: the maximum load of a PDU), g: [[group, "2× 25G SFP28", first port, last port]] } }
const portList = M => Object.fromEntries(Object.entries(devicePorts(M)).filter(([, p]) => p.groups.length || p.max).map(([id, p]) => [id, { ...(p.max ? { max: wattText(p.max, M.language) } : {}), ...(p.assumed ? { assumed: true } : {}), ...(p.mount === 'rear' ? { mount: 'rear' } : {}),
  g: p.groups.map(g => [g.group, portText(g), ...(g.n > 1 ? [g.names[0], g.names.at(-1)] : [])]) }]));
// the line of the page's detailHTML that shows them (the page of a model without rears has no such line)
const PORTS_JS = "  { const pt = (D.ports || {})[id]; if (pt) h += `<div class=\"d-sec\"><h4>Ports${pt.assumed ? ' <span class=\"none\">(assumed)</span>' : ''}</h4><table class=\"ifs\">${pt.g.map(g => `<tr><td class=\"mono\">${esc(g[0])}</td><td>${esc(g[1])}</td><td class=\"mono none\">${g[2] ? esc(g[2] + ' … ' + g[3]) : ''}</td></tr>`).join('')}</table></div>`; }\n";

// the maximum load of a PDU below its outlets (only in a page that has one)
const MAX_JS = "  { const pt = (D.ports || {})[id]; if (pt && pt.max) h += `<div class=\"d-sec\"><h4>Maximum load</h4>${esc(pt.max)}</div>`; }\n";

// ---------- power and connections (only for a model that says anything about power; engine/power.mjs) ----------
// what the detail view of a device lists: { "<id>": [[label, text]] }; source: where the values come from (inside only)
const powerList = (M, lang, source) => {
  const L = tr(lang), out = {}, W = w => `${lang === 'de' ? String(w).replace('.', ',') : w} W`;
  for (const r of modelInventory(M, null).rows) {
    const list = [[L('Typical power'), r.typ != null && W(r.typ)], [L('Maximum power'), r.max != null && W(r.max)], [L('Power supplies'), suppliesText(r, lang) || (r.psu && W(r.psu))], [L('Redundancy'), r.redundancy], [L('Maximum load'), r.type === 'ups' && r.limit && wattText(r.limit, lang)],
      [L('Source'), source && r.source && sourceText(r.source, lang)]].filter(x => x[1]);
    if ((r.typ ?? r.max ?? r.psu ?? r.redundancy ?? r.limit) != null && list.length) out[r.id] = list;
  }
  return out;
};
// the totals per site: { "<site>": { lines: [[kind, text]], racks: [{ name, lines }] } }, in the device list under the site
const loadList = (M, lang, pdus) => {
  try { return Object.fromEntries(modelLoads(M, undefined, { pdus }).map(s => [s.site, { lines: loadLines(s, { lang }).filter(l => l.text).map(l => [l.kind, l.text]), racks: s.racks.filter(r => r.devices).map(r => ({ name: r.name, lines: loadLines(r, { lang }).filter(l => l.text).map(l => [l.kind, l.text]) })) }])); } catch { return {}; }
};
const POWER_JS = "  { const pw = (D.power || {})[id]; if (pw) h += `<div class=\"d-sec\"><h4>Power</h4><table class=\"ifs\">${pw.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></div>`; }\n";
const LOADS_JS = "    { const ld = (D.loads || {})[sid]; if (ld) { const li = a => a.map(l => `<div${l[0] === 'warn' ? ' style=\"color:var(--warn)\"' : ''}>${l[0] === 'big' ? `<b>${esc(l[1])}</b>` : esc(l[1])}</div>`).join(''); h += `<details class=\"loads\" data-loads=\"${esc(sid)}\"${[...pbody.querySelectorAll('details.loads[open]')].some(x => x.dataset.loads === sid) ? ' open' : ''} style=\"margin:0 14px 6px;font-size:12.5px;color:var(--soft)\"><summary>Power and ports: ${esc(ld.lines.length ? ld.lines[0][1] : '–')}</summary>${li(ld.lines)}${ld.racks.map(r => `<h4 style=\"margin:6px 0 0\">${esc(r.name)}</h4>${li(r.lines)}`).join('')}</details>`; } }\n";

// and the frame around a selected device in the rack views: one per drawing of it (front, rear), in the place of its cabinet
const BOXES_JS = "    if (/^rack-/.test(v.id)) { const S = v.svg.getScreenCTM().inverse(); for (const el of els) { const b = el.getBBox(), m = S.multiply(el.getScreenCTM()), q = document.createElementNS(SVGNS, 'rect'); Object.entries({ x: m.e + b.x - 4, y: m.f + b.y - 4, width: b.width + 8, height: b.height + 8, rx: 6, class: 'ix-box ' + cls }).forEach(([k, x]) => q.setAttribute(k, x)); v.boxes.appendChild(q); } return; }\n";

// ---------- build ----------
// interactiveBuild(modelFile, opts) -> { html, files: { csv?, md? }, result } without writing anything
export function interactiveBuild(modelFile, opts = {}) {
  const file = path.resolve(modelFile), input = JSON.parse(fs.readFileSync(file, 'utf8')), raw = input.model ?? input;
  // the language of the page, its pictures and its Visio file: --language, the model's "language", the workspace's default
  const lang = applyLanguage(raw, { flag: opts.language, workspace: opts.workspace, file }) ?? 'en';
  return inLanguage(lang, () => buildPage(file, raw, lang, opts));
}
function buildPage(file, raw, lang, { out, audience = 'intern', details, appendix = [], title, arrangements = [], visio = 'off', visioImages = 'auto' }) {
  const L = tr(lang), inPage = js => (lang === 'en' ? js : translateJs(js, INTERACTIVE_DE, 'static'));
  if (!['intern', 'extern'].includes(audience)) throw new Error('--audience must be intern or extern');
  if (!['on', 'off'].includes(visio)) throw new Error('--visio must be on or off');
  if (!['auto', 'on', 'off'].includes(visioImages)) throw new Error('--visio-images must be auto, on or off');
  let mode = details ?? (audience === 'intern' ? 'on' : 'off');
  if (!['on', 'off', 'masked'].includes(mode)) throw new Error('--details must be on, off or masked');
  const extra = (Array.isArray(appendix) ? appendix : String(appendix).split(',')).map(s => String(s).trim().toLowerCase()).filter(Boolean);
  for (const a of extra) if (!['csv', 'md'].includes(a)) throw new Error('--appendix must be csv, md or csv,md');
  const ids0 = ARRANGEMENT_OFFER.map(a => a.id), arr0 = (Array.isArray(arrangements) ? arrangements : String(arrangements).split(',')).map(x => String(x).trim().toLowerCase()).filter(Boolean);
  const arrs = arr0.includes('all') ? ids0 : arr0;
  for (const a of arrs) if (!ids0.includes(a)) throw new Error(`--arrangements: unknown style "${a}" (${ids0.join(', ')}, all)`);
  const notes = [];
  if (audience === 'extern' && mode === 'on') { mode = 'off'; notes.push('audience extern: full details are never exported (--details masked gives a reduced set on explicit request)'); }

  const { details: _drop, ...plain0 } = raw;   // the engine never sees the details
  const plain = stripSources(plain0);   // nor where values come from (only the panel of an intern page shows it)
  const doc = { model: plain };
  const meta = editorMeta(doc), views = editorRender(doc, audience, true);
  // generic components carry their own kind ("role"); a docked VM names its host ("on": the host, cluster or member)
  const M = normalise(doc), norm = Object.fromEntries(M.devices.map(d => [d.id, d])), rears = M.rackSides && M.rackSides !== 'front' ? M.rackSides : null;
  const devices = meta.devices.map(d => {
    const n = norm[d.id], gen = MODEL_TYPES[d.type]?.generic, on = n?.docked ? n.on ?? n.docked : null;
    return { id: d.id, site: d.site ?? null, type: d.type, role: (gen ? n?.role : null) ?? L(MODEL_TYPES[d.type]?.role ?? d.type), label: d.label ?? null,
      sub: d.sub ?? (on ? T`on ${on}` : null), group: d.group ?? null, members: d.members, views: d.views, ...(on ? { on } : {}) };
  });
  const leaf = {};
  for (const d of devices) { leaf[d.id] = d.id; for (const m of d.members) leaf[m] = d.id; }
  // PDUs switched off ("rackShow"): not in a page for outside at all (the details are still checked against them)
  const leafAll = { ...leaf };
  if (audience === 'extern' && M.rackShow?.pdus === false) for (const d of devices.filter(x => x.type === 'pdu')) { devices.splice(devices.indexOf(d), 1); for (const id of [d.id, ...d.members]) delete leaf[id]; }

  // details: always read when the model names them (the leak check needs their values), passed on per level
  const rd = readDetails(raw.details, file);
  if (rd.missing) {
    if (mode !== 'off') throw new Error(`details file ${path.basename(rd.file)} not found (next to the model)`);
    notes.push(`details file ${path.basename(rd.file)} not found: leak check without its values`);
  }
  const det0 = rd.det;
  const warnings = [];
  let issues = [];
  if (det0) { const check = () => detailsCheck(det0, { ids: new Set(Object.keys(leafAll)), sites: new Set(meta.sites.map(s => s.id)) }); warnings.push(...inLanguage('en', check)); issues = check(); }   // the result line stays English
  if (mode !== 'off' && !det0) { notes.push('the model names no details: built without details (format: docs/details.md)'); mode = 'off'; }

  // virtual layer (details.virtual): checked at every level, in the page only at on / masked
  let virt = null, virtual;
  if (det0) {
    const rv = readVirtual(det0, rd.file ?? file);
    if (rv.missing) {
      if (mode !== 'off') throw new Error(`virtual layer file ${path.basename(rv.file)} not found (next to the details)`);
      notes.push(`virtual layer file ${path.basename(rv.file)} not found: leak check without its values`);
    }
    virt = rv.virt;
    if (virt) virtual = inLanguage('en', () => virtualSummary(virtualModel(virt, det0, meta)));
  }

  // links of the model, one entry per expanded link / relation; views refer to them by index
  const links = [], key = l => `${l.kind}|${l.fromMember ?? l.from}|${l.toMember ?? l.to}|${l.type}`, idx = new Map();
  for (const [kind, list] of [['link', meta.links], ['relation', meta.relations]]) for (const l of list) {
    if ([l.from, l.to].some(id => id in leafAll && !(id in leaf))) continue;
    const r = (kind === 'link' ? plain.links : plain.relations)?.[l.src] ?? {};
    const e = { kind, from: l.from, to: l.to, type: l.type, ...(l.fromMember ? { fromMember: l.fromMember } : {}), ...(l.toMember ? { toMember: l.toMember } : {}), ...(r.label ? { label: r.label } : {}) };
    idx.set(key(e), links.length); links.push(e);
  }
  const order = ['2d', 'iso', ...meta.sites.flatMap(s => [`rack-${s.id}`, ...(rears ? [`rack-${s.id}-${rears}`] : [])])];
  const outViews = [], isoScenes = [];   // isoScenes: the arrangement variants' iso scenes (--visio)
  // data-n (scene node index) -> link index or the device a label belongs to
  const nodesOf = v => {
    const nodes = {};
    (v.scene.nodes ?? []).forEach((n, i) => {
      const r = MODEL_REFS.get(n);
      if (r) { const k = idx.get(key(r)); if (k != null) nodes[i] = ['L', k]; }
      else if (n.use === 'tag' && leaf[n.for]) nodes[i] = ['T', n.for];
    });
    return nodes;
  };
  for (const name of order) {
    const v = views[name];
    if (!v) continue;
    if (v.error) { warnings.push(`view ${name}: ${v.error}`); continue; }
    const back = rears && meta.sites.find(s => `rack-${s.id}-${rears}` === name), site = back || (name.startsWith('rack-') ? meta.sites.find(s => `rack-${s.id}` === name) : null);
    const vi = outViews.length;
    outViews.push({ id: name, label: name === '2d' ? '2D' : name === 'iso' ? L('Iso') : `Rack ${site?.name ?? name.slice(5)}${back ? ` ${L(rears === 'both' ? 'front + rear' : 'rear')}` : ''}`, width: v.width, height: v.height,
      svg: prefixIds(v.svg, `v${vi}-`), nodes: nodesOf(v) });
    warnings.push(...(v.warnings ?? []).map(x => `view ${name}: ${x}`));
    // --arrangements: the same model with another layout.isoStyle.arrangement, one iso SVG per style (variants[0] is
    // the iso view above, as the model says)
    if (name === 'iso' && arrs.length) {
      // the model's own style: the one it names, else the default ("Automatic", pods); not rendered twice
      const asked = arrangementOf(plain.layout?.isoStyle), own = arrangementUsed(plain.layout?.isoStyle), label = id => L(ARRANGEMENT_OFFER.find(a => a.id === id)?.label ?? id);
      const variants = [{ id: '', label: asked ? T`${label(own)} (model)` : T`Automatic (${label(own)})` }];
      for (const a of arrs.filter(x => x !== own)) {
        const m = { ...plain, views: ['iso'], layout: { ...(plain.layout ?? {}), isoStyle: { ...(plain.layout?.isoStyle ?? {}), arrangement: a } } };
        const w = editorRender({ model: m }, audience, true).iso;
        if (!w || w.error) { warnings.push(`view iso (${a}): ${w?.error ?? 'not rendered'}`); continue; }
        variants.push({ id: a, label: label(a), text: L(ARRANGEMENT_OFFER.find(x => x.id === a).text), width: w.width, height: w.height, svg: prefixIds(w.svg, `v${vi}${a}-`), nodes: nodesOf(w) });
        isoScenes.push({ id: a, scene: w.scene });
      }
      outViews[vi].variants = variants;
    }
  }

  const det = det0 && mode !== 'off' ? detailsReduce(det0, mode, new Set(Object.keys(leaf))) : null;
  const withDetails = det ? Object.keys(det.devices).length : 0;
  const pageTitle = title ?? raw.title ?? path.basename(file).replace(/(\.model)?\.json$/i, '');
  const base = {
    title: pageTitle, audience, details: det ? mode : 'off',
    sites: meta.sites, devices, leaf, links, views: outViews,
    ...(rears ? { ports: Object.fromEntries(Object.entries(portList(M)).filter(([id]) => !(id in leafAll) || id in leaf)) } : {}),
    ...(hasPower(M) ? { power: Object.fromEntries(Object.entries(powerList(audience === 'intern' ? normalise({ model: plain0 }) : M, lang, audience === 'intern')).filter(([id]) => !(id in leafAll) || id in leaf)), loads: loadList(M, lang, !(audience === 'extern' && M.rackShow?.pdus === false)) } : {}),
    linkTypes: { ...Object.fromEntries(Object.entries(views['2d']?.scene?.links ?? {}).map(([k, t]) => [k, { legend: t.legend ?? k }])),
      // a relation is named by its type: in another language by that type's name
      ...(lang === 'en' ? {} : Object.fromEntries(meta.relations.filter(r => r.type && !views['2d']?.scene?.links?.[r.type]).map(r => [r.type, { legend: plain.linkTypes?.[r.type]?.legend ?? L(r.type) }]))) },
  };
  const data = det ? { ...base, networks: det.networks, info: det.devices, source: det.source, masked: !!det.masked, issues: mode === 'on' ? issues : [] } : base;
  let levelJs = '';
  if (det && virt) {
    // hit areas of cluster members in the 2D overview (the cluster card is one element there)
    const rects = {}, v2 = views['2d'];
    if (v2 && !v2.error) {
      const members = new Set(devices.filter(d => d.members.length > 1).flatMap(d => d.members));
      const geo = build(v2.scene, { audience, ids: true, geometry: true }).geometry?.items ?? [];
      const r = Object.fromEntries(geo.filter(g => g.kind === 'device' && members.has(g.id)).map(g => [g.id, [g.x, g.y, g.w, g.h + (g.capH ?? 0)].map(x => +x.toFixed(1))]));
      if (Object.keys(r).length) rects['2d'] = r;
    }
    data.levels = { virtual: virtualPage(virt, det0, meta, { masked: mode === 'masked', pageNets: det.networks, rects }) };
    levelJs = inPage(fs.readFileSync(path.join(ROOT, 'tools', 'interactive-virtual.js'), 'utf8').replace(/\r\n/g, '\n'));
    if (/<\/script|<!--/i.test(levelJs)) throw new Error('tools/interactive-virtual.js must not contain "</script" or "<!--"');
  }

  const stem = path.basename(file).replace(/(\.model)?\.json$/i, '');
  const target = path.resolve(out ?? path.join(path.dirname(file), `${stem}.${audience}${data.details === 'masked' ? '-masked' : ''}.html`));

  // --visio on: the .vsdx of the page's views (and of every offered 3D arrangement), built here and embedded
  let visioHtml = '', vx = null;
  if (visio === 'on') {
    const pages = outViews.map(v => ({ id: v.id, name: v.label, scene: views[v.id].scene }));
    const r = visioBuild(pages, isoScenes, { audience, images: visioImages, title: pageTitle, file: path.basename(target).replace(/\.html?$/i, '') + '.vsdx' });
    warnings.push(...r.warnings);
    const checks = r.docs.map(d => ({ id: d.id, ...checkVsdx(d.buffer) }));
    const drawings = outViews.flatMap(v => [v.svg, ...(v.variants ?? []).map(x => x.svg ?? '')]).join('\n');
    const vendor = visioVendorCheck(r.docs, [...pages, ...isoScenes.map(v => ({ name: `Iso ${v.id}`, scene: v.scene }))], drawings, audience);
    let js = inPage(fs.readFileSync(path.join(ROOT, 'tools', 'interactive-visio.js'), 'utf8').replace(/\r\n/g, '\n'));
    if (/<\/script|<!--/i.test(js)) throw new Error('tools/interactive-visio.js must not contain "</script" or "<!--"');
    const json = jsonInHtml(r.data);
    visioHtml = `<script type="application/json" id="ix-visio">${json}</script>\n<script>\n${js}</script>`;
    vx = { r, checks, vendor, embedded: Buffer.byteLength(visioHtml),
      text: r.docs.flatMap(d => d.entries.filter(e => typeof e.data === 'string').map(e => e.data)).join('\n') };
  }

  // another language: the page's own source with its texts replaced, before any data goes in (tools/page-i18n.mjs)
  const template0 = fs.readFileSync(path.join(ROOT, 'tools', 'interactive.html'), 'utf8').replace(/\r\n/g, '\n');
  const template = lang === 'en' ? template0 : translateHtml(template0, INTERACTIVE_DE).replace(/(<script>)([\s\S]*?)(<\/script>)/g, (m, a, js, b) => a + inPage(js) + b);
  for (const m of [MARK_DATA, MARK_APPENDIX, MARK_LEVELS, MARK_VISIO, MARK_PORTS, MARK_BOXES, MARK_LOADS]) if (!template.includes(m)) throw new Error(`tools/interactive.html: marker ${m} missing`);
  const rows = appendixRows(data);
  const html = template.replace(MARK_PORTS, () => (rears ? inPage(PORTS_JS + (Object.values(data.ports).some(p => p.max) ? MAX_JS : '')) : '') + (hasPower(M) ? inPage(POWER_JS) : '')).replace(MARK_LOADS, () => (hasPower(M) ? inPage(LOADS_JS) : '')).replace(MARK_BOXES, () => (rears ? BOXES_JS : '')).replace(MARK_APPENDIX, () => appendixHtml(data, rows))
    .replace(MARK_DATA, () => `<script type="application/json" id="ix-data">${jsonInHtml(data)}</script>`)
    .replace(MARK_LEVELS, () => (levelJs ? `<script>\n${levelJs}</script>` : ''))
    .replace(MARK_VISIO, () => visioHtml)
    .replace('<html lang="en">', `<html lang="${lang}" data-audience="${audience}" data-details="${data.details}">`)
    .replace('</head>', () => `${lookStyle(modelLook(plain))}</head>`);
  const files = {};
  if (extra.includes('csv')) files.csv = appendixCsv(data, rows);
  if (extra.includes('md')) files.md = appendixMd(data, rows);

  // leak check: what the level must not show, against the public part (template, model without details, drawings)
  const secrets = [...detailsSecrets(det0, data.details), ...virtualSecrets(virt, data.details)];
  const baseline = [template, levelJs, JSON.stringify(plain), jsonInHtml(base), appendixHtml(base, appendixRows(base))].join('\n');
  // (the .vsdx is base64 in the page: its text parts are searched as such)
  const leaks = [...new Set([html, ...Object.values(files), ...(vx ? [vx.text] : [])].flatMap(t => detailsLeaks(secrets, t, baseline)))];

  // a page for outside: no text that says where a value comes from (without base64 pictures and the .vsdx, searched as text)
  const told = audience === 'extern' ? sourceTexts(plain0).filter(t => t.length >= 4) : [];
  const own = told.length ? [template, levelJs, POWER_JS, LOADS_JS, JSON.stringify(plain), fixedTexts(), JSON.stringify([INTERACTIVE_DE, INTERACTIVE_TEXTS_DE])].join('\n') : '';
  const srcLeaks = [...new Set([html.replace(visioHtml, ''), ...Object.values(files), ...(vx ? [vx.text] : [])].flatMap(t => sourceLeaks(told, t.replace(/base64,[A-Za-z0-9+/=]+/g, ''), own)))];

  const side = Object.fromEntries(Object.keys(files).map(k => [k, target.replace(/\.html?$/i, '') + `.devices.${k}`]));
  const vBad = vx ? vx.checks.filter(c => c.errors.length) : [];
  const result = { ok: !leaks.length && !srcLeaks.length && !vBad.length && !vx?.vendor.length, file: target, bytes: Buffer.byteLength(html), audience, details: data.details, views: outViews.map(v => v.id),
    ...(arrs.length ? { arrangements: outViews.find(v => v.variants)?.variants.map(v => v.id || 'model') ?? [] } : {}),
    devices: Object.keys(leaf).length, withDetails, appendix: Object.values(side), leakCheck: { checked: secrets.length, leaks: leaks.length },
    ...(vx ? { visio: { file: vx.r.data.file, embedded: vx.embedded, pages: vx.r.data.pages, images: vx.r.pages.slice(0, outViews.length).reduce((a, p) => a + p.images, 0),
      variants: vx.r.docs.map((d, i) => ({ arrangement: d.id || 'model', bytes: d.buffer.length, check: vx.checks[i].errors.length ? vx.checks[i].errors : vx.checks[i].summary })),
      parts: vx.r.data.parts.length, vendorCheck: audience === 'extern' ? (vx.vendor.length ? vx.vendor : 'ok') : 'intern' } } : {}),
    warnings, ...(virtual ? { virtual: { ...virtual, inPage: !!data.levels } } : {}), ...(notes.length ? { notes } : {}) };
  if (leaks.length) Object.assign(result, { error: `leak check failed: ${leaks.length} value(s) of the details or the virtual layer that the level "${data.details}" must not show (nothing written)`, leaks });
  else if (srcLeaks.length) result.error = `leak check failed: ${srcLeaks.length} source text(s) of values in a page for outside (nothing written)`;
  else if (vBad.length) result.error = `the embedded .vsdx failed its check (${vBad.map(c => `${c.id || 'model'}: ${c.errors[0]}`).join('; ')}; nothing written)`;
  else if (vx?.vendor.length) result.error = `vendor check of the extern .vsdx failed: ${vx.vendor.length} finding(s) (nothing written)`;
  return { html, files, side, result };
}

// builds and writes the page (and the appendix files); on a leak nothing is written and ok is false
export function interactiveFile(modelFile, opts = {}) {
  const { html, files, side, result } = interactiveBuild(modelFile, opts);
  if (!result.ok) return result;
  fs.mkdirSync(path.dirname(result.file), { recursive: true });
  fs.writeFileSync(result.file, html);
  for (const [k, f] of Object.entries(side)) fs.writeFileSync(f, files[k]);
  return result;
}

// ---------- CLI ----------
const USAGE = 'usage: interactive <model.json> [--out <file>.html] [--audience intern|extern] [--language en|de] [--workspace <B>] [--details on|off|masked] [--appendix csv|md|csv,md] [--title "…"] [--arrangements all|flow,hub,…] [--visio on|off] [--visio-images auto|on|off]';
// interactiveCli(args) -> exit code; also the "interactive" command of the skill bundle (tools/interactive-cmd.mjs)
export function interactiveCli(args) {
  const valued = ['--language', '--workspace', '--out', '--audience', '--details', '--appendix', '--title', '--arrangements', '--visio', '--visio-images'];
  const opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
  const model = args.find((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]));
  try {
    if (!model) throw new Error(USAGE);
    const bad = args.filter(a => a.startsWith('--') && !valued.includes(a));
    if (bad.length) throw new Error(`unknown option ${bad.join(', ')}; ${USAGE}`);
    const r = interactiveFile(model, { language: opt('--language'), workspace: opt('--workspace'), out: opt('--out'), audience: opt('--audience')?.toLowerCase(), details: opt('--details')?.toLowerCase(), appendix: opt('--appendix') ?? [], title: opt('--title'), arrangements: opt('--arrangements') ?? [],
      visio: opt('--visio')?.toLowerCase() ?? 'off', visioImages: opt('--visio-images')?.toLowerCase() ?? 'auto' });
    console.log(JSON.stringify(r));
    return r.ok ? 0 : 1;
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
}

if (process.argv?.[1] && path.resolve(process.argv[1]).toLowerCase() === path.join(ROOT, 'tools', 'interactive.mjs').toLowerCase()) process.exitCode = interactiveCli(process.argv.slice(2));
