// Environment model: one model -> the three existing scene formats (skill command "model": tools/model-cmd.mjs).
//   node tools/model.mjs <model.json> [--out <dir>] [--render] [--scale N] [--audience intern|extern] [--language en|de]
// Writes <out>/2d.json, <out>/iso.json, <out>/rack-<site>.json (one rack per site) and <out>/racks.json (all sites),
// and with --render runs engine/render.mjs on each of them (PNG/SVG into <out>/render/).
//
// Model ("model" key, see examples/13-environment-model/two-site.model.json):
//   sites:     [{ id, name, sub?, rack?: { units, title, fill }, racks?: n | [{ name?, units?, title?, default?, fill? }] }]   order = left to right
//              racks: the site's cabinets in order (default one, "Rack 1"); n = n unnamed racks "Rack 1" … "Rack n".
//              name: shown in the rack title ("<site name> · <name>", unless title is given) and used by device "rack";
//              default: true = the rack devices without a rack choice go into (else the first); when it is full they
//              overflow into the next rack of the site. fill: "empty" = no blanking panels in the empty units (the rails
//              show), "blank" (default) = with them; in "rack" it counts for every rack of the site
//   devices:   [{ id, type, site?, label?, sub?, count?, members?, group?, u?, rack?: false | n, views?: ["2d","iso","rack"],
//                 tier?, brand?, asset? }]
//              site "*" repeats the device for every site ({site} / {SITE} in id, label, sub, group)
//              count n = n identical devices <id>1..<id>n, drawn as a device group (2D group card, iso stack)
//              members: ["hv-a1", { id: "hv-a3", label: "…" }] = the group's devices by id (instead of count)
//              rack: n (1-based) | "name" = the site rack the device is pinned to (else the default rack); false = not
//              in the rack view; tier overrides the type's row (outside, edge, network, compute, storage, backend). A
//              switch linked to storages only (and to switches like it) is in the backend row below them by itself;
//              "tier": "network" keeps it in the network row
//              brand / asset: vendor front (brands.json role such as "front-2u", or "lib:<vendor>/<slug>") in all views
//              ports: { "nic1": "2x25G SFP28", "eth1/1-48": "25G SFP28", "{a,b}.fc": "4x32G FC", "psu": 2 }   the I/O ports,
//              by group (engine/ports.mjs): drawn at the rear of the racks and returned by devicePorts; without them a preset
//              of the type, drawn pale (assumed, never checked). A member of a group inherits them and adds, replaces or
//              takes away (null) single groups: "members": [{ "id": "hv-a3", "ports": { "nic3": "2x100G QSFP28" } }]
//              mount: "rear" = built in the other way round (the ports of a switch at the rear of the rack)
//              type "pdu": feed: "A" | "B", u: 0 (default: vertical at the rear posts) | 1 | 2, ports = its outlets; short
//              form in a rack of a site (or in "rack", for all its racks): "pdus": 2 = one A and one B, vertical
//              power: { max: 7400 } of a pdu or ups = its maximum load in W, beside the rack and in the exports; its inlet is
//              the port group "in" ("in": "CEE 32A 3P"); the plugs of power supplies: "psu": "2xC14"
//              power: { psu: 1100, redundancy: "1+1" } of a device = the rated W of one supply, n needed + m spare ones
//              watts: 980 (= max) | { typ: 620, max: 980 } = the consumption of ONE device in W; source: "…" | { watts: "…",
//              "ports.nic1": "…" } = where values come from ("manual": by hand; never in anything made for outside). Members
//              override single values. Totals per rack and site, findings, the inventory: engine/power.mjs, docs/bom.md
//   rackShow:  { "pdus": false, "feeds": false, "totals": true, "watts": true, "assumed": false }   what the rack pictures show: all PDUs (the
//              ones in rack units keep their units, drawn like empty ones) and the marks A / B on the power supplies (both
//              true without it); a box with the totals of each rack, the consumption beside each device (both false)
//   rackSides: "front" (default) | "rear" (also rack-<site>-rear, racks-rear) | "both" (also rack-<site>-both, racks-both:
//              every rack from the front and the rear side by side)
//   links:     [{ from, to, type, label?, count? }]  physical connections (lines in all views; not in the rack). An end is a
//              device, a device group or one of its members ("sw-a1"). Two members of one group: a link inside the group
//              (ISL, vPC / VSX peer link, HA link), drawn between them in 2D and 3D; "count" (with a member as an end):
//              that many parallel lines
//   relations: [{ from, to, type, label?, both?, dash? }]   logical states (replication, copy jobs): relation arcs (arc) in 2D and iso
//   layout:    { "2d": { id: [x, y] }, "iso": { id: [x, y] }, "rack": { id: u | [rack, u] | { rack, u? } } }   optional per-view overrides
//              (rack: n or a rack name, as on the device)
//   library:   "<folder>"   asset library of the model's "lib:" fronts, relative to the model file (the extract step of a
//              whiteboard page writes its own images there); the CLIs pass it to every scene
//   isoMode:   "mirror" (default: sites in rows of two going into the depth, the second of a row mirrored) |
//              "symmetric" (two sites, strictly symmetric picture)
//   layout.sites: { "<siteId>": { "iso": [dx, dy], "2d": [dx, dy] } }   moves a whole site (editor), grid units
//   3D layout layer (all optional, see isoLayer; untouched models render exactly as before):
//   layout.iso[id]:   [x, y] | { at?: [x, y, z?], stack?: "up" | "row", scale?, size?: [w, d, h], glow?, hero?, tag?: false | {…},
//                     platform?: "<platform id>" | false }   (a pod id, an own platform id of its site, or on no platform)
//   layout.sites[id].iso: [dx, dy] | { move?: [dx, dy], zone?: [[x, y], …], label?: { edge?, at? }, platforms?: [{ id, title?, members, pad? }] }
//                     (an entry whose id is a pod id, "<site>-pod-compute" …, holds that generated pod's title, pad, height, glow)
//   layout.isoLinks:  { "<from>><to>[#type]": { style?: "line" | "beam" | "hidden", via?: [[x, y], …], ends?: { id: [x, y] }, step?: n | { n, text }, label?, width?, height? } }
//   layout.isoStyle:  { scale?, gap?: [x, y], margin?, pad?, legend?: "<corner>" | false, glow?: { strength?, scale? } }
//                     + arrangement?, hub?, routing? (arrangement styles and straight routing: tools/iso-arrange.mjs)
//   language:  "en" (default) | "de"   the language of every fixed text of the pictures (legends, roles, titles, rack units;
//              engine/i18n.mjs), carried into every generated scene; labels, titles and names of the model stay as given
//   design:    "hypermodern" (default) | "classic" (alias "klassisch")   the design of every generated scene (2D, 3D, racks)
//   colors:    { accent, accentStrong, accentSoft, textMuted, edge, … }   company palette (colour roles, docs/designs.md),
//              carried into every generated scene as its "colors"; without both keys the scenes are exactly as before
// Everything not overridden is computed from the device types (TYPES): tier (3-tier rule), look per view, rack units.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHAPES, SHAPE_NAMES, GENERIC_COLOR } from '../engine/generic.mjs';
import { theme, build } from '../engine/scene.mjs';
import { check2d, throughLines } from '../engine/check2d.mjs';
import { iconPath, ICON_NAMES } from '../engine/icons.mjs';
import { tr, pluralOf, linkTexts, languageOf } from '../engine/i18n.mjs';
import { DEVICES, GENERIC_DEVICE, PDU_DEVICE } from '../engine/fronts.mjs';
import { mergePorts, parsePorts, itemPorts, portPreset, rackShowOf, rackShowSet, rackShowOption } from '../engine/ports.mjs';
import { itemPower, mergePower, mergeSource, mergeWatts, parsePower, parseSource, parseWatts, rackFindings, rackLoad, redundancyIssue, sumLoads, loadLines, inventoryCsv, inventoryMd } from '../engine/power.mjs';
import { applyMarks, renderScope, scopeLines, withIncluded } from './marks.mjs';
import { arrangedLayer, arrangementOf, arrangementUsed, arrangeSite, straightRouting, straightRouter } from './iso-arrange.mjs';
import { isObj, isoLayer, isoLayoutIssues, linkEnds, glowSpec, isoGlowStyle, beamColors, isoBoxSize, sideEdge, outsideOffset, decorationNodes, arcHeight, legendCorners, ISO_SIDES, ISO_SIZES } from './iso-layer.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r2 = v => Math.round(v * 100) / 100;

// ---------- device types ----------
// tier: row in 2D/iso (top -> bottom), rack: device front + rack zone ("top" packs from the top, "bottom" from U1),
// order: position inside the rack zone and inside a 2D/iso row (lower = further inside, towards the other site)
// backend: the row below the storage, for the networks behind it (cluster interconnect, MetroCluster IP, disk shelves);
// a switch whose links all go to storages or to other such switches stands there by itself (backendSwitches)
const TIERS = ['outside', 'edge', 'network', 'compute', 'storage', 'backend'];
// a row of network devices: their lines fan out to every member of a cluster
const netRow = d => d.t.tier === 'network' || d.t.tier === 'backend';
const TYPES = {
  internet: { tier: 'outside', views: ['2d', 'iso'], role: 'Internet' },
  wan: { tier: 'outside', views: ['2d', 'iso'], role: 'WAN' },
  patch: { tier: 'network', views: ['rack'], rack: 'patch-24', zone: 'top', order: 0, role: 'Patch panel' },
  firewall: { tier: 'edge', rack: 'firewall-1u', look: 'firewall-1u', iso: 'firewall', zone: 'top', order: 1, color: '#F04A4A', role: 'Firewall' },
  router: { tier: 'edge', rack: 'switch-24', look: 'switch-24', iso: 'switch-1u', zone: 'top', order: 1, color: '#F29A3A', role: 'Router' },
  switch: { tier: 'network', rack: 'switch-1u', look: 'switch-1u', iso: 'switch-1u', zone: 'top', order: 2, card: false, role: 'Switch' },
  server: { tier: 'compute', rack: 'server-2u', look: 'server-2u', iso: 'server-2u', zone: 'top', order: 3, color: '#3CC98A', role: 'Server' },
  hypervisor: { tier: 'compute', rack: 'server-2u', look: 'server-2u', iso: 'server-2u', zone: 'top', order: 3, color: '#3CC98A', role: 'Hypervisor host' },
  storage: { tier: 'storage', rack: 'storage-2u', look: 'storage-2u', iso: 'storage-2u', zone: 'bottom', order: 4, side: 0, color: '#3CC98A', role: 'Storage' },
  backup: { tier: 'storage', rack: 'backup-server', look: 'backup-server', iso: 'backup-server', zone: 'bottom', order: 5, side: 1, color: '#8E6CF0', role: 'Backup server' },
  tape: { tier: 'storage', rack: 'tape-library', look: 'tape-library', iso: 'tape-library', zone: 'bottom', order: 6, side: 2, color: '#F06BA8', role: 'Tape library' },
  ups: { tier: 'storage', views: ['rack'], rack: 'ups-2u', zone: 'bottom', order: 9, role: 'UPS' },
  pdu: { tier: 'storage', views: ['rack'], rack: 'pdu', zone: 'bottom', order: 8, role: 'PDU' },
  // generic components (engine/generic.mjs): a neutral block of a small shape vocabulary in any tier row; in the rack
  // only with a height "u". "vm" is the shape "chip" with the VM icon; with "on" it is docked to a host (no block)
  generic: { tier: 'compute', views: ['2d', 'iso'], rack: 'generic', look: 'generic', iso: 'generic', zone: 'top', order: 3.5, color: GENERIC_COLOR, role: 'Component', generic: true },
  vm: { tier: 'compute', views: ['2d', 'iso'], look: 'generic', iso: 'generic', order: 3.6, color: '$accent', role: 'Virtual machine', generic: true, shape: 'chip', icon: 'vm' },
};
// rack units of the drawn fronts (engine/fronts.mjs DEVICES), so the generator needs no engine import
const UNITS = { 'patch-24': 1, 'firewall-1u': 1, 'switch-24': 1, 'switch-1u': 1, 'server-1u': 1, 'server-2u': 2, 'storage-2u': 2, 'backup-server': 4, 'tape-library': 4, 'ups-2u': 2, 'ups-3u': 3, pdu: 1 };
// iso footprints (components/*.json "size")
const ISO_SIZE = { firewall: [5.6, 4.2, 0.8], 'switch-1u': [9, 7, 0.8], 'server-1u': [9, 7, 0.8], 'server-2u': [9, 7, 1.6], 'storage-2u': [9, 7, 1.6], 'backup-server': [9, 7, 3.2], 'tape-library': [9, 7.5, 3.2] };
// the tables for editors (tools/editor-core.mjs, the whiteboard prototype)
export const MODEL_TYPES = TYPES;
export const MODEL_TIERS = TIERS;
export const MODEL_UNITS = UNITS;
// the model link / relation a generated scene node draws ({ kind: "link" | "relation", from, to, type, label? }), so an
// editor or the interactive export (tools/interactive.mjs) can map a drawn line (data-n with "ids") back to its devices;
// a WeakMap keyed by the scene node, so the scene JSON stays exactly as it is
export const MODEL_REFS = new WeakMap();
// the site a generated iso zone node outlines (an editor shapes it), keyed by the scene node like MODEL_REFS
export const MODEL_SITES = new WeakMap();
const ref = (node, l, kind) => (MODEL_REFS.set(node, { kind, from: l.from, to: l.to, type: l.type, ...(l.label ? { label: l.label } : {}), ...memberEnds(l) }), node);
// the group members a link names as its ends (only when it does): { fromMember?, toMember? }
export const memberEnds = l => ({ ...(l.fromMember ? { fromMember: l.fromMember } : {}), ...(l.toMember ? { toMember: l.toMember } : {}) });
// a link between two members of one cluster
export const insideCluster = l => l.from === l.to && !!l.fromMember && !!l.toMember;
// the parallel lines of a link that names a member
const cables = l => ((l.fromMember || l.toMember) && Number.isInteger(l.count) && l.count > 1 ? Math.min(l.count, 8) : 1);
// a 1U server / hypervisor ("u": 1, e.g. a 1U library front): the 1U base device in rack, iso and 2D
const sized = (name, u) => (u === 1 && name === 'server-2u' ? 'server-1u' : name);
const libRef = v => typeof v === 'string' && v.startsWith('lib:');
// vendor front of a device for 2D devices and rack items ({ brand?, asset? }) and for iso boxes (faces.front.brand)
const frontOf = d => ({ ...(d.brand ? { brand: d.brand } : {}), ...(d.asset ? { asset: d.asset } : {}) });
// iso box of a device: the component's footprint; an explicit height "u" (other than the component's own) sets the box
// height to u × 0.8 (one rack unit), so a 4U library front is a 4U box ("size" on the iso node)
const isoSize = d => {
  if (d.t.generic) return SHAPES[d.shape]?.size ?? SHAPES.box.size;   // generic component: the shape's size
  const s = ISO_SIZE[d.t.iso] ?? [9, 7, 1.6];
  return d.u && ISO_SIZE[d.t.iso] && !String(d.t.rack).startsWith('ups') && Math.abs(d.u * 0.8 - s[2]) > 1e-9 ? [s[0], s[1], r2(d.u * 0.8)] : s;
};
const isoFront = d => (d.brand || libRef(d.asset) ? { faces: { front: { brand: libRef(d.asset) ? { asset: d.asset } : { id: d.brand, ...(d.asset ? { asset: d.asset } : {}) } } } } : {});
// link types the design does not have (hypermodern has lan, wan, san, vpn, backup, replication …); English legends
// (another "language": engine/i18n.mjs)
const LINK_TYPES = {
  lan: { color: '$accent', legend: 'LAN' }, san: { color: '#3CC98A', legend: 'SAN / storage' }, wan: { color: '#F29A3A', legend: 'WAN / internet' },
  vpn: { color: '#F06BA8', dash: [8, 5], legend: 'Site-to-site VPN' }, backup: { color: '#8E6CF0', dash: [10, 6], legend: 'Backup' },
  replication: { color: '#F04A4A', dash: [3, 4], legend: 'Replication' }, copy: { color: '#C77DFF', dash: [10, 6], legend: 'Backup copy' },
  tape: { color: '#F06BA8', dash: [4, 4], legend: 'Tape-out' },
};

// ---------- normalise: expand "*" sites and counts ----------
export function normalise(input) {
  const m = input.model ?? input, language = languageOf(m.language, 'model: "language"') ?? 'en';
  const sites = m.sites ?? [];
  const sub = (s, site) => typeof s === 'string' && site ? s.replaceAll('{site}', site.id).replaceAll('{SITE}', site.id.toUpperCase()) : s;
  const devices = [], byId = {};
  for (const raw of [...(m.devices ?? []), ...rackPdus(sites)]) {
    const list = raw.site === '*' ? sites : [sites.find(s => s.id === raw.site) ?? null];
    for (const site of list) {
      const t0 = localType(TYPES[raw.type], language);
      if (!t0) throw new Error(`model: unknown device type "${raw.type}" (${Object.keys(TYPES).join(', ')})`);
      if (raw.tier != null && !TIERS.includes(raw.tier)) throw new Error(`model: device "${raw.id}": unknown tier "${raw.tier}" (${TIERS.join(', ')})`);
      const t = raw.tier || raw.u === 1 && t0.rack === 'server-2u'
        ? { ...t0, ...(raw.tier ? { tier: raw.tier } : {}), ...(raw.u === 1 ? { rack: sized(t0.rack, 1), look: sized(t0.look, 1), iso: sized(t0.iso, 1) } : {}) } : t0;
      const d = { ...raw, site: site?.id ?? null, id: sub(raw.id, site), label: sub(raw.label, site), sub: sub(raw.sub, site), group: sub(raw.group, site), ...(raw.on != null ? { on: sub(raw.on, site) } : {}), t };
      // a generic component with a height ("u") also goes into the rack
      d.views = raw.views ?? (t.generic && t.rack && raw.u ? ['2d', 'iso', 'rack'] : t.views) ?? ['2d', 'iso', 'rack'];
      if (raw.rack === false) d.views = d.views.filter(v => v !== 'rack');
      const n = raw.count ?? 1;
      d.members = Array.isArray(raw.members) && raw.members.length
        ? raw.members.map(x => { const o = typeof x === 'string' ? { id: x } : x; return { id: sub(o.id, site), label: sub(o.label, site) ?? sub(o.id, site), ...Object.fromEntries(MEMBER_KEYS.filter(k => o[k] !== undefined).map(k => [k, o[k]])) }; })
        : n > 1 ? Array.from({ length: n }, (_, i) => ({ id: `${d.id}${i + 1}`, label: `${d.label ?? d.id}${i + 1}` })) : [{ id: d.id, label: d.label ?? d.id }];
      if (byId[d.id]) throw new Error(`model: duplicate device id "${d.id}"`);
      checkHardware(d);
      byId[d.id] = d; devices.push(d);
    }
  }
  const G = genericDevices(devices, byId);   // generic components: checks, docked VMs
  const memberOf = {};
  for (const d of devices) for (const x of d.members) if (!byId[x.id]) memberOf[x.id] = d;
  // an end that names a cluster member: the cluster, and the member beside it
  const ends = (l, kind) => {
    const what = `model: ${kind} ${l.from} -> ${l.to}`, out = { ...l };
    for (const k of ['from', 'to']) {
      const d = memberOf[l[k]];
      if (!d) continue;
      out[k] = d.id;
      if (d.members.length > 1 && kind === 'link') out[`${k}Member`] = l[k];
    }
    if (out.from === out.to && !(out.fromMember && out.toMember && l.from !== l.to)) {
      const c = byId[out.from], n = c.members.length;
      throw new Error(n < 2 ? `${what}: both ends are the same device`
        : kind === 'relation' ? `${what}: a relation inside one device group is not drawn; use a link between the two members`
          : `${what}: both ends are ${l.from === l.to && memberOf[l.from] ? 'the same member' : 'in the same device group'}; name two of its members (${c.members.slice(0, 4).map(x => x.id).join(', ')}${n > 4 ? ', …' : ''})`);
    }
    return out;
  };
  const expand = (list = [], kind = 'link') => list.flatMap(l => (String(l.from).includes('{site}') || String(l.to).includes('{site}')
    ? sites.map(s => ({ ...l, from: sub(l.from, s), to: sub(l.to, s) })) : [l]).filter(l => {
      for (const id of [l.from, l.to]) if (!byId[id] && !memberOf[id]) throw new Error(`model: link ${l.from} -> ${l.to}: unknown device${byId[l.from] || memberOf[l.from] || byId[l.to] || memberOf[l.to] ? ` "${id}"` : ''} (a device, a device group or a group member)`);
      return true;
    }).map(l => G.relink(ends(l, kind))));
  const look = modelLook(m);
  const out = { title: m.title, language, look, isoMode: m.isoMode ?? 'mirror', sites, devices, byId, links: expand(m.links), relations: expand(m.relations, 'relation'), layout: m.layout ?? {}, linkTypes: { ...linkTexts(lookLinkTypes(look), language), ...(m.linkTypes ?? {}) } };
  backendSwitches(out);
  if (m.rackSides != null && !RACK_SIDES.includes(m.rackSides)) throw new Error(`model: "rackSides" is ${RACK_SIDES.map(x => `"${x}"`).join(', ')}, not ${JSON.stringify(m.rackSides)}`);
  if (m.rackSides != null) out.rackSides = m.rackSides;
  const show = rackShowSet(rackShowOf(m.rackShow));
  if (show) out.rackShow = show;
  // the legend rows of the annotations (engine/marks.mjs adds them to the finished 3D scene): the automatic corner counts them
  const notes = [...(Array.isArray(m.annotations?.shared) ? m.annotations.shared.filter(x => x?.views?.iso !== false) : []), ...(Array.isArray(m.annotations?.iso) ? m.annotations.iso : [])].filter(x => x?.legend && (x.type === 'marker' || x.type === 'icon'));
  if (notes.length) out.legendNotes = notes.map(x => String(x.legend));
  if (m.decorations != null) out.decorations = m.decorations;   // decorations.iso: free 3D nodes of the layout layer (tools/iso-layer.mjs)
  if (G.docks.size) out.docks = G.docks;
  return out;
}

// ---------- hardware: ports, mount, PDUs ----------
export const RACK_SIDES = ['front', 'rear', 'both'];
// what one member of a cluster may have of its own
const MEMBER_KEYS = ['ports', 'mount', 'feed', 'power', 'watts', 'source'];
// "pdus": n of a rack (or of "rack", for all racks of the site): n vertical PDUs, feed A and B in turn, as devices
const rackPdus = sites => sites.flatMap(site => {
  const given = Array.isArray(site.racks) && site.racks.length ? site.racks : null, n = given ? given.length : Math.max(1, Math.min(8, Math.round(+site.racks || 1)));
  return Array.from({ length: n }, (_, i) => given?.[i]?.pdus ?? site.rack?.pdus ?? 0).flatMap((k, i) => {
    if (!Number.isInteger(k) || k < 0 || k > 4) throw new Error(`rack ${site.id}: "pdus" of rack ${i + 1} is the number of vertical PDUs (0 to 4), not ${JSON.stringify(k)}; other PDUs are devices of type "pdu"`);
    return Array.from({ length: k }, (_, j) => { const f = 'AB'[j % 2], no = k > 2 ? Math.floor(j / 2) + 1 : ''; return { id: `pdu-${site.id}${i + 1}-${f.toLowerCase()}${no}`, type: 'pdu', site: site.id, label: `PDU ${f}${no}`, u: 0, feed: f, rack: i + 1, generated: true }; });
  });
});
// the drawn device type of a model device (engine/fronts.mjs), as a rack item has it
const baseOf = d => { const use = d.u && d.t.rack === 'ups-2u' ? `ups-${d.u}u` : d.t.rack, b = use === 'pdu' ? PDU_DEVICE : use === 'generic' ? GENERIC_DEVICE : DEVICES[use] ?? {}; return { ...b, use, h: d.type === 'pdu' ? d.u ?? 0 : d.u || b.h }; };
// the ports drawn for a device that has none of its own, as a "ports" text (an editor takes them over)
export const presetOf = d => portPreset(baseOf(d).draw, baseOf(d));
// errors of "ports", "mount", "feed", "watts", "power", "source" (and the height of a PDU), by device or member
function checkHardware(d) {
  const draw = baseOf(d).draw;
  for (const x of [d, ...d.members]) {
    const where = `model: device "${x.id}"`, own = x !== d;
    if (x.ports !== undefined && (!own || x.ports !== d.ports)) parsePorts(own ? mergePorts(d.ports, x.ports, where) ?? {} : x.ports, where, draw);
    if (x.mount != null && !['front', 'rear'].includes(x.mount)) throw new Error(`${where}: "mount" is "front" or "rear", not ${JSON.stringify(x.mount)}`);
    parseWatts(x.watts, where); parsePower(x.power, where, d.type); parseSource(x.source, where);
    if (x.feed != null && !['A', 'B'].includes(x.feed)) throw new Error(`${where}: "feed" is "A" or "B", not ${JSON.stringify(x.feed)}`);
  }
  // the values of a member together with those of its cluster
  for (const m of d.members) {
    if (d.watts != null || m.watts != null) wattsOf(d, m);
    const power = powerOf(d, m), bad = power?.redundancy && redundancyIssue(itemPower({ ...baseOf(d), io: ioOf(d, m), power }));
    if (bad) throw new Error(`model: device "${m.id}": "power": ${bad}`);
  }
  if (d.type === 'pdu' && d.u != null && ![0, 1, 2].includes(d.u)) throw new Error(`model: device "${d.id}": "u" of a PDU is 0 (vertical at the rear posts), 1 or 2, not ${JSON.stringify(d.u)}`);
}
// what is wrong with "watts", "power" and "source" of a device of a model: [{ id, member?, key, why }]. For an editor that
// keeps what it cannot use instead of refusing the model
export function hardwareIssues(raw) {
  const t = TYPES[raw.type], out = [], members = Array.isArray(raw.members) && raw.members.length ? raw.members.map(x => (typeof x === 'string' ? { id: x } : x)) : [{ id: raw.id }];
  if (!t) return out;
  const d = { ...raw, t }, at = (x, member, key, f) => { try { const why = f(); if (why) out.push({ id: x.id, ...(member ? { member } : {}), key, why }); } catch (e) { out.push({ id: x.id, ...(member ? { member } : {}), key, why: e.message.replace(/^: /, '') }); } };
  for (const x of [raw, ...members.filter(m => m !== raw)]) {
    const member = x !== raw;
    if (member && !MEMBER_KEYS.some(k => x[k] !== undefined)) continue;
    at(x, member, 'watts', () => void parseWatts(x.watts, '')); at(x, member, 'power', () => void parsePower(x.power, '', raw.type)); at(x, member, 'source', () => void parseSource(x.source, ''));
  }
  if (out.length) return out;
  for (const m of members) {   // together with the cluster's values; the member's own value gives way first
    const single = m.id === raw.id, has = k => !single && m[k] != null, put = (key, why) => out.push({ id: has(key) ? m.id : raw.id, ...(has(key) ? { member: true } : {}), key, why });
    try { parseWatts(mergeWatts(d.watts, m.watts), ''); } catch (e) { put('watts', e.message.replace(/^: /, '')); }
    try { const p = parsePower(mergePower(d.power, m.power), '', d.type), bad = p?.redundancy && redundancyIssue(itemPower({ ...baseOf(d), io: ioOf(d, m), power: p })); if (bad) put('power', bad); } catch (e) { put('power', e.message.replace(/^: /, '')); }
    if (out.length) return out;
  }
  return out;
}
// a model without the values that cannot be used: { model, dropped: [{ id, key, why }] } (the model itself when there are none)
export function usableModel(m) {
  const dropped = [], devices = (Array.isArray(m?.devices) ? m.devices : []).map(d => {
    if (!d || typeof d !== 'object') return d;
    for (let i = 0, x; i < 500 && (x = hardwareIssues(d)[0]); i++) {
      dropped.push({ id: x.id, key: x.key, why: x.why });
      const cut = ({ [x.key]: _, ...o }) => o;
      d = x.member ? { ...d, members: d.members.map(y => (y?.id === x.id ? cut(y) : y)) } : cut(d);
    }
    return d;
  });
  return { model: dropped.length ? { ...m, devices } : m, dropped };
}
// the port text of one member ("io" of its rack item): undefined without "ports"
const ioOf = (d, m) => (m.ports === undefined || m.ports === null && d.ports != null ? d.ports : mergePorts(d.ports, m.ports, `model: device "${m.id}"`)) ?? undefined;
// watts, power and source of one member: its own values on top of its cluster's
const wattsOf = (d, m) => parseWatts(mergeWatts(d.watts, m.watts), `model: device "${m.id}"`);
const powerOf = (d, m) => parsePower(mergePower(d.power, m.power), `model: device "${m.id}"`, d.type);
const sourceOfMember = (d, m) => parseSource(mergeSource(d.source, m.source), `model: device "${m.id}"`);
// the maximum load of a PDU or a UPS (a member's own one, else its cluster's)
const maxOf = (d, m) => powerOf(d, m)?.max;
// the resolved ports of every device and member that is in a rack (or has ports): { "<id>": { type, given, assumed,
// mount?, feed?, max? (load limit of a PDU or UPS in W), watts?, power?, groups: [{ group, names, n, kind, speed?, type?, face,
// card?, slot? }] } }; given: from "ports", assumed: the preset
export function devicePorts(M) {
  const out = {};
  for (const d of M.devices) for (const m of d.members) {
    const io = ioOf(d, m);
    if (!d.t.rack && io === undefined) continue;
    out[m.id] = { type: d.type, ...itemPorts({ ...baseOf(d), io, assume: M.rackShow?.assumed }, `model: device "${m.id}"`), ...(m.mount ?? d.mount ? { mount: m.mount ?? d.mount } : {}), ...(m.feed ?? d.feed ? { feed: m.feed ?? d.feed } : {}), ...(maxOf(d, m) ? { max: maxOf(d, m) } : {}),
      ...(wattsOf(d, m) ? { watts: wattsOf(d, m) } : {}), ...(powerOf(d, m) ? { power: powerOf(d, m) } : {}) };
  }
  return out;
}

// ---------- power and connections (engine/power.mjs) ----------
// whether a model says anything about power
export const hasPower = M => M.devices.some(d => [d, ...d.members].some(x => x.watts != null || x.power != null));
// a rack item as engine/power.mjs reads it (with the drawn type of its device)
const rackDev = it => ({ ...(DEVICES[it.use] ?? (it.use === 'pdu' ? PDU_DEVICE : GENERIC_DEVICE)), ...it, ...(it.height ? { h: it.height } : {}) });
const rackDevs = (r, pdus = true) => [r.items.map(rackDev).filter(x => pdus || x.draw !== 'pdu'), pdus ? r.pdus ?? [] : []];
// the totals per site and rack: [{ site, name, …rackLoad, racks: [{ rack (1-based), name, title, …rackLoad }] }]; pdus false:
// as if there were none (PDUs that are switched off in a picture for outside)
export function modelLoads(M, per = toSiteRacks(M), { pdus = true } = {}) {
  return M.sites.map((s, i) => {
    const defs = siteRacks(s), racks = per[i].map((r, k) => ({ rack: k + 1, name: defs[k].name, title: r.title, ...rackLoad(...rackDevs(r, pdus)) }));
    return { site: s.id, name: s.name ?? s.id, ...sumLoads(racks), racks };
  });
}
// what does not fit together (engine/power.mjs rackFindings): [{ kind, ids, text, site, rack }]
export const modelFindings = (M, per = toSiteRacks(M), lang = 'en') => M.sites.flatMap((s, i) => {
  const defs = siteRacks(s);
  return per[i].flatMap((r, k) => rackFindings(...rackDevs(r), { name: r.title, lang }).map(f => ({ ...f, site: s.id, rack: defs[k].name })));
});
// every device with what is known about it, in the order of the racks (from the top), then what stands in no rack. per: the
// placed racks, or null when they cannot be placed (no racks, no sums)
export function modelInventory(M, per = toSiteRacks(M)) {
  const at = new Map(), rows = [];
  for (const [i, s] of M.sites.entries()) for (const [k, r] of (per?.[i] ?? []).entries()) for (const it of [...r.items, ...(r.pdus ?? [])]) at.set(it.id, { no: at.size, rack: k + 1, rackName: siteRacks(s)[k].name, u: it.u ?? 0, feed: it.feed, ...(it.u ? { h: rackDev(it).h } : {}) });
  for (const d of M.devices) {
    if (d.docked || d.type === 'vm') continue;
    for (const m of d.members) {
      const io = ioOf(d, m), watts = wattsOf(d, m), power = powerOf(d, m), p = at.get(m.id), b = baseOf(d);
      if (!p && io === undefined && !watts && !power && (!d.t.rack || !d.site || d.t.generic)) continue;   // clouds, plain boxes
      const i = itemPower({ ...b, id: m.id, label: m.label, io, watts, power });
      rows.push({ site: d.site, siteName: M.sites.find(s => s.id === d.site)?.name ?? d.site ?? '', rack: p?.rack ?? null, rackName: p?.rackName ?? null, u: p?.u ?? null, id: m.id, label: m.label,
        device: d.id, cluster: d.members.length > 1 ? d.group ?? d.id : null, type: d.type, role: (d.t.generic ? d.role : null) ?? d.t.role, h: p?.h ?? (d.t.rack ? b.h : null), consumer: i.consumer, given: i.given,
        lan: i.lan, san: i.san, sas: i.sas, mgmt: i.mgmt, outlets: i.outlets, supplies: i.supplies, psu: power?.psu ?? null, redundancy: power?.redundancy ?? null, limit: power?.max ?? null,
        ...(d.type === 'pdu' ? { feed: p?.feed ?? m.feed ?? d.feed ?? null } : {}), typ: watts?.typ ?? null, max: watts?.max ?? null, source: sourceOfMember(d, m) });
    }
  }
  const no = r => at.get(r.id)?.no ?? at.size;
  rows.sort((a, b) => no(a) - no(b));
  const loads = per ? modelLoads(M, per) : null;
  return { rows, sites: M.sites.map((s, i) => ({ id: s.id, name: s.name ?? s.id, ...(loads ? { load: totals(loads[i]) } : {}), racks: loads ? loads[i].racks.map(r => ({ name: r.name, load: totals(r) })) : [] })) };
}
const totals = ({ site, name, rack, title, racks, ...load }) => load;
// --inventory csv|md|csv,md: <base>.csv, <base>.md; source: with where the values come from (only for inside) -> the files
export function writeInventory(g, kinds, base, { source = false } = {}) {
  const list = String(kinds ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean), bad = list.find(x => x !== 'csv' && x !== 'md');
  if (bad || !list.length) throw new Error('--inventory must be csv, md or csv,md');
  const inv = modelInventory(g.M, g.per), opt = { lang: g.M.language, source };
  return list.map(k => { const f = `${base}.${k}`; fs.writeFileSync(f, k === 'csv' ? inventoryCsv(inv, opt) : inventoryMd(inv, opt)); return f; });
}

// The network behind the storages (cluster interconnect, MetroCluster IP): switches without a "tier" whose links all go
// to storages or to other such switches, when one of these storages also has a link elsewhere (its front side; the only
// switch of a small site stays in the network row). They stand in the row below the storages.
function backendSwitches(M) {
  // a relation of a switch counts like a link (a whiteboard draws "replication" as a relation)
  const ties = [...M.links, ...M.relations.filter(l => [l.from, l.to].some(id => M.byId[id].type === 'switch'))].filter(l => !toPdu(M, l));
  const set = new Set(M.devices.filter(d => d.type === 'switch' && d.site != null && d.tier == null && ties.some(l => l.from !== l.to && (l.from === d.id || l.to === d.id))).map(d => d.id));
  const store = id => M.byId[id]?.t.tier === 'storage' && M.byId[id].type !== 'backup' && M.byId[id].type !== 'tape';
  const nb = id => ties.filter(l => l.from !== l.to && (l.from === id || l.to === id)).map(l => (l.from === id ? l.to : l.from));
  for (let n = -1; n !== set.size;) { n = set.size; for (const id of [...set]) if (!nb(id).every(x => store(x) || set.has(x))) set.delete(id); }
  // per group of connected switches: a storage with a front side
  for (const id of [...set]) {
    const group = new Set([id]);
    for (const g of group) for (const x of nb(g)) if (set.has(x)) group.add(x);
    const stores = [...group].flatMap(nb).filter(store);
    if (stores.some(s => nb(s).some(x => !set.has(x) && !store(x)))) M.byId[id].t = { ...M.byId[id].t, tier: 'backend' };
  }
}

// a device type in the language of the model: its role and the title of a device group of it without a name
const localType = (t, lang) => t && { ...t, plural: pluralOf(lang, t.role), ...(lang !== 'en' ? { roleEn: t.role, role: tr(lang)(t.role) } : {}) };
// the title for an editor; role: the own kind of a generic component
export const groupPlural = (type, lang, role) => pluralOf(lang, (TYPES[type]?.generic ? role : null) || (TYPES[type]?.role ?? 'Component'));

// design and company colours of the model ("design", "colors"): the keys every generated scene starts with. Hypermodern
// is the default design and is left out, so a model without them (or with "design": "hypermodern") gives the same scenes.
export function modelLook(m) {
  const out = {};
  if (m.design != null && m.design !== 'hypermodern') {
    if (typeof m.design !== 'string' || !m.design) throw new Error('model: "design" must be a design name: "hypermodern" or "classic"');
    out.design = m.design;
  }
  if (m.colors != null) {
    if (!isObj(m.colors)) throw new Error('model: "colors" must be an object of colour roles, e.g. { "accent": "#C8102E", "accentStrong": "#8A0B1F", "accentSoft": "#F9E3E6" }');
    const bad = Object.entries(m.colors).filter(([, v]) => typeof v !== 'string' || !/^(#[0-9a-f]{3}([0-9a-f]{3})?|\$\w+)$/i.test(v));
    if (bad.length) throw new Error(`model: "colors": ${bad.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')} - a colour is "#rrggbb" or a colour role ("$accent")`);
    if (Object.keys(m.colors).length) out.colors = { ...m.colors };
  }
  const language = languageOf(m.language, 'model: "language"');
  if (language && language !== 'en') out.language = language;
  return out;
}
// the generator's link types in the model's design: colour and dash of the types the design knows (lan, wan, san, vpn,
// backup, replication) come from its link table, a backup copy takes the design's backup colour; the English legends
// stay. Without a look the fixed table (the hypermodern colours), so those models are unchanged.
function lookLinkTypes({ language, ...look }) {
  if (!Object.keys(look).length) return LINK_TYPES;
  const L = theme(look).links, out = {};
  for (const [k, v] of Object.entries(LINK_TYPES)) {
    const d = L[k] ?? (k === 'copy' ? L.backup : null);
    out[k] = d ? { ...v, ...(d.color ? { color: d.color } : {}), ...(d.dash ? { dash: d.dash } : {}) } : v;
  }
  return out;
}
// the scenes (name -> scene) with the model's look in front ({ design?, colors?, language? }); in place, so the scene objects (and
// the WeakMaps keyed by them and their nodes) stay the same; errors (editor views that failed) are skipped
export function withLook(scenes, look) {
  if (!look || !Object.keys(look).length) return scenes;
  for (const s of Object.values(scenes)) {
    if (!s || s instanceof Error) continue;
    const own = { ...s };
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, look, own);
  }
  return scenes;
}

// ---------- generic components and virtual machines (device types "generic", "vm") ----------
//   { "id": "lb-a", "type": "generic", "site": "a", "label": "LB-01", "role": "Load balancer", "shape": "pill",
//     "color": "#8E6CF0", "icon": "service", "u": 1?, "tier": "edge"?, "place": [rx, ry]? }
//     shape: box (default) | slab | tower | cylinder | pill | chip; icon: engine/icons.mjs (false: none); role: the
//     kind (card title in 2D, tag line in 3D, rack label); u: a height = also a rack item (else 2D and 3D only);
//     place: its relative place in the site in 3D (0..1 from the left / back, e.g. taken from a drawing), instead of
//     a spot in its tier row
//   { "id": "vm-dc01", "type": "vm", "label": "DC-01", "on": "hv-a1" }   docked VM: drawn on its host (2D: the VM band
//     of the host card, 3D: the VM layer on top of the host / cluster stack, rack: "· n VMs" on the host), not a block
//     of its own; "on" names a device, a cluster (the VMs of the whole cluster) or a cluster member; links to a docked
//     VM attach to its host. A VM without "on" is a free chip-shaped block in its tier row, like any device.
const DOCK_MAX = { '2d': 9, iso: 7 };   // more docked VMs on one host: the first ones and a "+ n more" tile
function genericDevices(devices, byId) {
  const memberOf = {};
  for (const d of devices) if (d.members.length > 1) for (const m of d.members) memberOf[m.id] = d;
  const docks = new Map(), moved = {};
  for (const d of devices) {
    if (!d.t.generic) { if (d.on != null) throw new Error(`model: device "${d.id}": "on" (docking) is for type "vm"`); continue; }
    d.shape = d.shape ?? d.t.shape ?? 'box';
    if (!SHAPES[d.shape]) throw new Error(`model: device "${d.id}": unknown shape "${d.shape}" (${SHAPE_NAMES.join(', ')})`);
    d.icon = d.icon === false ? undefined : d.icon ?? d.t.icon;
    if (d.icon != null && !iconPath(d.icon)) throw new Error(`model: device "${d.id}": unknown icon "${d.icon}" (${ICON_NAMES.join(', ')})`);
    d.color = d.color ?? d.t.color;
    if (d.place != null && !(Array.isArray(d.place) && d.place.length === 2 && d.place.every(v => typeof v === 'number'))) throw new Error(`model: device "${d.id}": "place" is [rx, ry] (0..1)`);
    if (d.on == null) continue;
    if (d.type !== 'vm') throw new Error(`model: device "${d.id}": "on" (docking) is for type "vm"`);
    const host = memberOf[d.on] ?? byId[d.on];
    if (!host || host === d) throw new Error(`model: VM "${d.id}": "on": "${d.on}" is no device, device group or group member`);
    if (host.type === 'vm' || host.t.tier === 'outside' || host.t.card === false || (!host.views.includes('iso') && !host.views.includes('2d'))) throw new Error(`model: VM "${d.id}": "on": "${d.on}" cannot host VMs (a ${host.type})`);
    if (d.members.length > 1) throw new Error(`model: VM "${d.id}": a docked VM has no "count" / "members"`);
    d.site = host.site; d.docked = host.id; d.views = [];   // not a block of its own
    if (!docks.has(host.id)) docks.set(host.id, []);
    docks.get(host.id).push({ id: d.id, label: d.label ?? d.id, on: d.on === host.id ? null : d.on, ...(d.accent ? { accent: d.accent } : {}) });
    moved[d.id] = host.id;
  }
  return { docks, relink: l => (moved[l.from] || moved[l.to] ? { ...l, from: moved[l.from] ?? l.from, to: moved[l.to] ?? l.to } : l) };
}
// the docked VMs of a host as the engine takes them: "on" per VM only when every VM names a member of a cluster
// (else they all belong to the host / cluster); more than max: the first max - 1 and a "+ n more" tile
function dockList(M, d, max) {
  const list = M.docks?.get(d.id);
  if (!list?.length) return null;
  const perHost = d.members.length > 1 && list.every(v => v.on);
  const vm = v => ({ label: v.label, ...(perHost ? { on: v.on } : {}), ...(v.accent ? { accent: v.accent } : {}) });
  if (!perHost) return { vms: list.length > max ? [...list.slice(0, max - 1).map(vm), { label: tr(M.language)('+ {0} more', list.length - max + 1) }] : list.map(vm), n: list.length, perHost };
  const out = [];
  for (const m of d.members) {
    const mine = list.filter(v => v.on === m.id);
    out.push(...(mine.length > max ? [...mine.slice(0, max - 1).map(vm), { label: tr(M.language)('+ {0} more', mine.length - max + 1), on: m.id }] : mine.map(vm)));
  }
  return { vms: out, n: list.length, perHost };
}
// VM band of a 2D host card (engine/flat.mjs vmBand), in grid units, so the rows leave room for it
function bandH(dk, w, n, U) {
  if (!dk) return 0;
  const V = { chip: 20, gap: 5, pad: 7, minChip: 120 }, PAD = 14;
  let rows;
  if (dk.perHost) rows = Math.max(1, ...[...new Set(dk.vms.map(v => v.on))].map(on => dk.vms.filter(v => v.on === on).length));
  else { const inner = w * U - 2 * PAD - 2 * V.pad, most = Math.max(1, Math.min(dk.vms.length, Math.floor((inner + V.gap) / (V.minChip + V.gap)))); rows = Math.ceil(dk.vms.length / most); }
  return (12 + 22 + rows * V.chip + (rows - 1) * V.gap + V.pad) / U;
}
// the free place nearest to "want" for a w x d block among rects (iso floor), pushed sideways first, then forward
const FREE_STEP = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15].flatMap(j => [0, 1, -1, 2, -2, 3, -3].map(i => [i, j]));
function freePlace(want, w, d, rects) {
  const hit = (x, y) => rects.some(r => x < r.x + r.w + 0.5 && x + w > r.x - 0.5 && y < r.y + r.d + 0.5 && y + d > r.y - 0.5);
  for (const [i, j] of FREE_STEP) { const x = want[0] + i * 2, y = want[1] + j * 2; if (!hit(x, y)) return [r2(x), r2(y)]; }
  return want.map(r2);
}

// side order inside a row: lower t.side = closer to the other site (inner); left site reversed
const rowOrder = (M, list, siteIdx) => {
  const s = [...list].sort((a, b) => (a.t.side ?? 0) - (b.t.side ?? 0) || M.devices.indexOf(a) - M.devices.indexOf(b));
  return siteIdx === 0 ? s.reverse() : s;
};
// (a link to a PDU is in no picture: PDUs are in the racks only)
const toPdu = (M, l) => [l.from, l.to].some(id => M.byId[id]?.type === 'pdu');
const usedTypes = (M, list) => Object.fromEntries([...new Set(list.filter(l => !toPdu(M, l)).map(l => l.type))].filter(t => M.linkTypes[t]).map(t => [t, M.linkTypes[t]]));

// ======================================================================================================
// 2D block diagram: one column per site (mirrored), rows by tier, internet above between the sites
// ======================================================================================================
// Drawn once to see where the lines really run (the engine places the ports); the ones that run through a card are led
// around it and the picture is checked again. A picture without such a line stays as it is.
export function to2d(M) {
  const force = new Map();
  let best = null;
  for (let pass = 0; pass < 6; pass++) {
    const scene = plan2d(M, force), lines = scene.nodes.filter(n => n.from && !n.kind), bad = hit2d(scene, M).map(i => lines[i]);
    if (!best || bad.length < best.n) best = { scene, n: bad.length };
    const before = force.size;
    for (const n of bad) { const k = LINE_KEY.get(n); if (k && !force.has(k)) force.set(k, pass); }
    if (!bad.length || force.size === before) break;
  }
  return best.scene;
}
const LINE_KEY = new WeakMap();   // scene node of a line -> "<index of the model link>:<line of it>"
function hit2d(scene, M) {
  const plain = n => { const { brand, asset, ...o } = n; return Array.isArray(n.devices) ? { ...o, devices: n.devices.map(plain) } : o; };
  for (const s of [scene, { ...scene, nodes: scene.nodes.map(plain) }]) {
    try { return throughLines(build({ ...s, ...M.look }, { geometry: true }).geometry); } catch { /* a front that is not here: without fronts */ }
  }
  return [];
}
function plan2d(M, force) {
  const U = 20, PAD = 14, HEAD = 50, CAP = 19, GAP_ROW = 4.5, GAP_COL = 2, MID = 14, ZPAD = 1.5;
  const over = M.layout['2d'] ?? {};
  // links between neighbouring members of a cluster run straight through the gap between them: it is as wide as their
  // longest label needs
  const insideOf = d => M.links.filter(l => insideCluster(l) && l.from === d.id);
  const gapOf = d => {
    const ls = insideOf(d);
    return ls.length ? Math.max(4, ...ls.map(l => Math.ceil((String(l.label ?? '').length * 6.4 + 60) / U))) : 1;
  };
  // block size in grid units (card = group with title, bare = device only); heights as engine/flat.mjs computes them
  const blockOf = d => {
    const n = d.members.length, look = d.t.look, ratioOf = l => (l === 'generic' ? SHAPES[d.shape]?.aspect ?? SHAPES.box.aspect : 10.8 / (UNITS[l] ?? 1));
    if (d.t.card === false && n === 1) { const w = 11; return { w, h: (w * U / ratioOf(look) + CAP) / U, bare: true }; }
    const g = gapOf(d), w = n > 1 ? n * 10 + (n - 1) * g + 1.4 : look === 'tape-library' ? 10.5 : look === 'firewall-1u' ? 11 : 10;
    const dw = n > 1 ? (w * U - 2 * PAD - U * (n - 1) * g) / n : w * U - 2 * PAD;
    return { w, h: (HEAD + PAD + dw / ratioOf(look) + CAP + PAD) / U + bandH(dockList(M, d, DOCK_MAX['2d']), w, n, U) };   // + the VM band of docked VMs
  };
  const nodes = [], rects = {}, cols = [];
  nodes.push({ kind: 'text', at: [1, 1.2], text: M.title ?? tr(M.language)('Environment'), size: 20 });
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
    const dev = m => ({ id: m.id, look: d.t.look, label: m.label, ...(d.t.generic ? { shape: d.shape, color: d.color, ...(d.icon ? { icon: d.icon } : {}) } : {}), ...frontOf(d), ...(d.model ? { sub: d.model } : (d.members.length > 1 || b.bare) && d.sub ? { sub: d.sub } : {}) });
    const role = (d.t.generic ? d.role : null) ?? d.t.role, dk = dockList(M, d, DOCK_MAX['2d']);   // docked VMs: the card's VM band
    if (b.bare) nodes.push({ kind: 'device', ...dev(d.members[0]), id: d.id, at: b.at, w: b.w });
    else nodes.push({
      kind: 'group', id: d.id, at: b.at, size: [b.w], title: d.group ?? (d.members.length > 1 ? (d.t.generic && d.role ? null : d.t.plural) ?? pluralOf(M.language, role) : role),
      sub: d.members.length > 1 ? `${d.members.length} × ${role}` : d.sub ?? '', color: (d.t.generic ? d.color : null) ?? d.t.color ?? '$accent',
      ...(dk ? { vms: dk.vms, vmTitle: tr(M.language)('Virtual machines · {0}', dk.n) } : {}),
      ...(d.members.length > 1 ? { layout: 'row', gap: gapOf(d) } : {}),
      devices: d.members.map(m => d.members.length > 1 ? dev(m) : { ...dev(m), id: `${d.id}-front` }),
    });
  }
  // outside world: centred between the sites above the zones
  const outside = M.devices.filter(d => d.t.tier === 'outside' && d.views.includes('2d'));
  const midX = cols.length > 1 ? (cols[0].zone.r + cols[1].zone.x) / 2 : cols.length ? cols[0].x0 + colW / 2 : 0;   // no site: nothing, or only what is outside
  outside.forEach((d, i) => {
    let at = over[d.id] ?? [r2(midX + (i - (outside.length - 1) / 2) * 12), 6];
    // one site: the cloud would sit right above the device it is linked to (the line from its top would run through
    // the cloud); it moves beside that device instead
    if (!over[d.id] && cols.length === 1) {
      const near = M.links.filter(l => l.from === d.id || l.to === d.id).map(l => rects[l.from === d.id ? l.to : l.from]).filter(r => r && !r.cloud);
      if (near.some(r => Math.abs(r.x + r.w / 2 - at[0]) < 4.9)) at = [r2(Math.max(...near.map(r => r.x + r.w)) + 5), at[1]];
    }
    nodes.push({ kind: 'cloud', id: d.id, at, size: 8, title: d.label ?? d.t.role.toUpperCase() });
    rects[d.id] = { x: at[0] - 3.9, y: at[1] - 3, w: 7.8, h: 4.8, cloud: true };
  });
  // connections
  const siteIdx = id => M.sites.findIndex(s => s.id === M.byId[id]?.site);
  // the block is the last one of its row in the direction of the other site (nothing between it and the gap)
  const facing = (id, right) => { const d = M.byId[id], c = cols[siteIdx(id)], row = c?.rows.find(r => r.some(b => b.d === d)); return row && (right ? row.at(-1).d === d : row[0].d === d); };
  let lane = 0, laneTop = 0, laneDown = 0;
  // where a line to one member leaves the cluster's card: under (over) that member, several lines of it side by side
  const memberX = (d, id, l, side) => {
    const i = d.members.findIndex(m => m.id === id), tier = x => TIERS.indexOf(x.t.tier);
    const same = M.links.filter(x => !insideCluster(x) && ((x.fromMember === id) || (x.toMember === id))
      && ((side === 'bottom') === (tier(d) < tier(M.byId[x.fromMember === id ? x.to : x.from]))));
    const k = Math.max(0, same.indexOf(l)), step = Math.min(1.6, 8 / Math.max(1, same.length - 1));
    return 0.7 + i * (10 + gapOf(d)) + 5 + (k - (same.length - 1) / 2) * step;
  };
  const memberPort = (d, id, l, side) => `${d.id}:${side}:${r2(memberX(d, id, l, side) / rects[d.id].w)}`;
  const memberEdge = (l, A, B, base) => {
    const sa = siteIdx(A.id), sb = siteIdx(B.id);
    if (A.t.tier === 'outside' || B.t.tier === 'outside') {
      const [d, out, id] = A.t.tier === 'outside' ? [B, A, l.toMember] : [A, B, l.fromMember];
      if (!id || !rects[out.id] || d.t.tier === 'outside') return null;
      const x = memberX(d, id, l, 'top'), k = M.links.filter(q => (q.from === d.id && q.to === out.id) || (q.to === d.id && q.from === out.id)).indexOf(l), R = rects[d.id];
      return [{ ...base, from: `${d.id}:top:${r2(x / R.w)}`, to: `${out.id}:${siteIdx(d.id) === 0 ? 'left' : 'right'}`, via: [[r2(R.x + x), r2(rects[out.id].y + 2.4 + 0.9 * Math.max(0, k))]] }];
    }
    if (sa !== sb || tierIdx(A) === tierIdx(B)) return null;   // between sites and beside each other: card to card
    const flip = tierIdx(A) > tierIdx(B), [U1, D1, um, dm] = flip ? [B, A, l.toMember, l.fromMember] : [A, B, l.fromMember, l.toMember];
    const many = !dm && D1.members.length > 1 && (netRow(U1) || U1.t.tier === 'edge');
    return (dm ? [dm] : many ? D1.members.map(m => m.id) : [D1.id]).map(t => {
      const u = um ? memberPort(U1, um, l, 'bottom') : `${U1.id}:bottom`, e = `${t}:top`;
      return { ...base, from: flip ? e : u, to: flip ? u : e };
    });
  };
  const edge = (l, relation, forced) => {
    const A = M.byId[l.from], B = M.byId[l.to];
    if (!A.views.includes('2d') || !B.views.includes('2d')) return [];
    const base = { type: l.type, ...(relation ? { arrow: l.both ? 'both' : 'end' } : { arrow: 'none' }), ...(l.label ? { label: l.label } : {}), ...(!relation && cables(l) > 1 ? { bond: cables(l) } : {}) };
    if (insideCluster(l)) {
      const at = id => A.members.findIndex(m => m.id === id), [i, j] = [at(l.fromMember), at(l.toMember)].sort((a, b) => a - b), [p, q] = [A.members[i].id, A.members[j].id];
      if (j - i === 1) return [{ ...base, from: `${p}:right`, to: `${q}:left`, ...(base.bond ? { bondFan: 1 } : {}) }];
      // not neighbours: over the devices between them, in the strip under the card's head
      const R = rects[A.id], y = r2(R.y + (HEAD + 5) / U), x = k => r2(R.x + 0.7 + k * (10 + gapOf(A)) + (k === i ? 8 : 2));
      return [{ ...base, from: `${p}:top:0.8`, to: `${q}:top:0.2`, via: [[x(i), y], [x(j), y]] }];
    }
    if ((l.fromMember || l.toMember) && !relation) { const own = memberEdge(l, A, B, base); if (own) return own; }
    // fan out: a network device to every member of a cluster
    // (not between two devices of one row or of two sites: those are linked card to card)
    const fan = (a, b) => b.members.length > 1 && (netRow(a) || a.t.tier === 'edge') && tierIdx(a) !== tierIdx(b) && (siteIdx(a.id) === siteIdx(b.id) || siteIdx(a.id) < 0 || siteIdx(b.id) < 0);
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
      if (!forced && A.t.tier === B.t.tier && Math.abs(sa - sb) === 1 && facing(A.id, sa < sb) && facing(B.id, sb < sa)) return [{ ...base, from: `${A.id}:${sa < sb ? 'right' : 'left'}`, to: `${B.id}:${sa < sb ? 'left' : 'right'}` }];
      const ra = rects[A.id], rb = rects[B.id];
      if (tierIdx(A) <= TIERS.indexOf('edge') && tierIdx(B) <= TIERS.indexOf('edge')) {
        // edge tier: a lane above the zones (between the zones and the outside world)
        const yt = Math.min(...cols.map(c => c.zone.y)) - 3 - 1.4 * laneTop++;
        const xa = ra.x + ra.w * (sa < sb ? 0.75 : 0.25), xb = rb.x + rb.w * (sa < sb ? 0.25 : 0.75);
        return [{ ...base, from: `${A.id}:top:${sa < sb ? 0.75 : 0.25}`, to: `${B.id}:top:${sa < sb ? 0.25 : 0.75}`, via: [[r2(xa), r2(yt)], [r2(xb), r2(yt)]] }];
      }
      // (a lane that would run through the lowest cards goes below the zones)
      const yl = r2(Math.max(...cols.map(c => c.zone.b)) + (forced ? 1.2 + 1.2 * laneDown++ : - 1.2 - 1.4 * lane++));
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
    const base = { kind: 'arc', label: rel.label ?? tr(M.language)(rel.type), color: M.linkTypes[rel.type]?.color ?? '#3CC98A', heads: rel.both ? 'both' : 'end', ...(rel.dash ? { dash: rel.dash } : {}) };
    if (A.t.tier === B.t.tier && Math.abs(sa - sb) === 1 && facing(A.id, sa < sb) && facing(B.id, sb < sa)) return [{ ...base, from: A.id, to: B.id }];
    const ra = rects[A.id], rb = rects[B.id], yb = Math.max(ra.y + ra.h, rb.y + rb.h);
    return [{ ...base, from: `${A.id}:bottom`, to: `${B.id}:bottom`, bend: 'down', height: r2(maxB - yb + 3) }];
  };
  // ---------- a line that would run through a card of its site goes around it ----------
  // ("force": the lines that did, see to2d.) Vertical runs (between rows, up to the outside world, down to a lane under the zones) move into a free lane beside the
  // cards in the way; a line inside a row with something between its ends runs below it. Lines that are free stay as they
  // are.
  const blocks = c => c.rows.flat().map(b => ({ id: b.d.id, ...rects[b.d.id] }));
  const across = (r, y0, y1) => Math.min(y1, r.y + r.h) - Math.max(y0, r.y) > 0.2;
  const inWay = (c, x, y0, y1, skip) => blocks(c).some(r => !skip.includes(r.id) && x > r.x + 0.1 && x < r.x + r.w - 0.1 && across(r, y0, y1));
  // an end "id:side:t" as { id of the card, rect, x, fixed }
  const endOf = e => {
    const [id, side, t] = String(e).split(':'), d = M.byId[id] ?? M.devices.find(x => x.members.some(m => m.id === id)), R = d && rects[d.id];
    if (!R || R.cloud || siteIdx(d.id) < 0) return null;
    const i = M.byId[id] ? -1 : d.members.findIndex(m => m.id === id), r = i < 0 ? R : { x: R.x + 0.7 + i * (10 + gapOf(d)), w: 10 };
    return { e: id, id: d.id, R, r, side, fixed: t != null, x: r.x + r.w * (t != null ? +t : 0.5) };
  };
  // the free lane for a vertical run between y0 and y1, as near as possible; the lines of one link share theirs
  const laneFor = (c, xs, y0, y1, skip, key) => {
    c.lanes ??= [];
    const mine = c.lanes.find(q => q.key === key && q.y0 === y0 && q.y1 === y1);
    if (mine) return mine.x;
    const taken = x => c.lanes.some(q => q.key !== key && Math.abs(q.x - x) < 0.7 && Math.min(y1, q.y1) - Math.max(y0, q.y0) > 0);
    const rs = blocks(c).filter(r => !skip.includes(r.id) && across(r, y0, y1)), out = c === cols[0] ? -1 : 1;
    let best = null;
    for (const x of xs.flatMap(v => [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map(k => v + k * 0.8))) if (!taken(x) && !inWay(c, x - 0.3, y0, y1, skip) && !inWay(c, x + 0.3, y0, y1, skip)) {
      const cost = xs.reduce((a, v) => a + Math.abs(v - x), 0);
      if (!best || cost < best.cost - 1e-9) best = { x: r2(x), cost };
    }
    for (const r of rs) for (const s of [-1, 1]) {
      let x = s < 0 ? r.x - 1 : r.x + r.w + 1;
      for (let k = 0; k < 12 && taken(x); k++) x += s * 0.8;
      if (inWay(c, x - 0.3, y0, y1, skip) || inWay(c, x + 0.3, y0, y1, skip)) continue;
      const cost = xs.reduce((a, v) => a + Math.abs(v - x), 0) + (s === out ? 0 : 0.5);
      if (!best || cost < best.cost - 1e-9) best = { x: r2(x), cost };
    }
    if (best) c.lanes.push({ key, x: best.x, y0, y1 });
    return best?.x ?? null;
  };
  // the height of a horizontal run just outside the row of a card, below (s = 1) or above it (s = -1)
  const runs = {};
  const runAt = (c, R, s, key, step = 0.8) => {
    const row = blocks(c).filter(r => across(r, R.y, R.y + R.h)), y = s > 0 ? Math.max(...row.map(r => r.y + r.h)) : Math.min(...row.map(r => r.y));
    const list = runs[`${cols.indexOf(c)}:${s}:${r2(y)}`] ??= [];
    if (!list.includes(key)) list.push(key);
    return r2(y + s * (1.1 + step * Math.min(3, list.indexOf(key))));
  };
  const ports = {};
  // a free end moves over to the lane, or to the side of its card next to it
  const portTo = (E, side, lane, key) => {
    if (E.fixed) return { end: E.side ? `${E.e}:${side}${String(E.t ?? '')}` : `${E.e}:${side}`, x: r2(E.x) };
    if (lane > E.r.x + 0.8 && lane < E.r.x + E.r.w - 0.8) return { end: `${E.e}:${side}:${r2((lane - E.r.x) / E.r.w)}`, x: lane };
    const left = lane < E.r.x + E.r.w / 2, list = ports[`${E.e}:${side}:${left}`] ??= [];
    if (!list.includes(key)) list.push(key);
    const t = r2(left ? 0.12 + 0.08 * Math.min(4, list.indexOf(key)) : 0.88 - 0.08 * Math.min(4, list.indexOf(key)));
    return { end: `${E.e}:${side}:${t}`, x: r2(E.r.x + E.r.w * t) };
  };
  // the label goes on a horizontal run (the one next to the lower end first), else on the line's lower end
  const relabel = (e, pts, last) => {
    if (!e.label) return e;
    const need = (String(e.label).length * 6 + 14) / U, hs = pts.slice(1).map((p, i) => ({ i, len: Math.abs(p[0] - pts[i][0]), v: Math.abs(p[1] - pts[i][1]) }));
    const order = last ? [...hs].reverse() : hs, seg = order.find(s => s.v < 0.01 && s.len >= need) ?? [...hs].filter(s => s.v < 0.01).sort((a, b) => b.len - a.len)[0];
    if (seg && seg.len >= need * 0.6) return { ...e, label: { text: e.label, seg: seg.i } };
    const i = last ? hs.length - 1 : 0, len = hs[i].v;
    return { ...e, label: { text: e.label, seg: i, at: r2(Math.max(0.1, Math.min(0.9, last ? 1 - 1.9 / len : 1.9 / len))) } };
  };
  const portOf = (e, side) => { const q = String(e).split(':'); return q[1] ? e : `${q[0]}:${side}`; };
  const around = (e, l, first, key) => {
    if (!force.has(key) || e.kind || insideCluster(l)) return e;
    const A = endOf(e.from), B = endOf(e.to);
    if (!e.via) {
      if (!A || !B || A.id === B.id || siteIdx(A.id) !== siteIdx(B.id)) return e;
      const c = cols[siteIdx(A.id)], skip = [A.id, B.id];
      const flip = A.R.y >= B.R.y + B.R.h - 0.01, down = B.R.y >= A.R.y + A.R.h - 0.01;
      if (!flip && !down) {
        // side by side, something between them: below the row
        const [L] = A.R.x < B.R.x ? [A] : [B], yb = runAt(c, L.R, 1, l), pa = portTo({ ...A, fixed: false }, 'bottom', A === L ? 1e6 : -1e6, l), pb = portTo({ ...B, fixed: false }, 'bottom', B === L ? 1e6 : -1e6, l);
        return relabel({ ...e, from: pa.end, to: pb.end, via: [[pa.x, yb], [pb.x, yb]] }, [[pa.x, 0], [pa.x, yb], [pb.x, yb], [pb.x, 0]], false);
      }
      const [Up, Dn] = flip ? [B, A] : [A, B], y0 = Up.R.y + Up.R.h, y1 = Dn.R.y;
      const xu = Up.x, xd = Dn.x;
      const lane = laneFor(c, [xu, xd], y0, y1, skip, l);
      if (lane == null) return e;
      const pu = portTo(Up, 'bottom', lane, l), pd = portTo(Dn, 'top', lane, l);
      const us = Up.fixed ? portOf(flip ? e.to : e.from, 'bottom') : pu.end, ds = Dn.fixed ? portOf(flip ? e.from : e.to, 'top') : pd.end;
      let via = [];
      if (pu.x !== lane) { const y = runAt(c, Up.R, 1, l); via.push([pu.x, y], [lane, y]); }
      if (pd.x !== lane) { const y = runAt(c, Dn.R, -1, l, 1.1); via.push([lane, y], [pd.x, y]); }
      const pts = [[pu.x, y0], ...via, [pd.x, y1]], o = { ...e, from: flip ? ds : us, to: flip ? us : ds, ...(via.length ? { via: flip ? [...via].reverse() : via } : {}) };
      if (!first) { delete o.label; return o; }
      return relabel(o, flip ? [...pts].reverse() : pts, !flip);
    }
    // with waypoints: the vertical runs at its ends
    let o = e, via = [...e.via], moved = false;
    for (const k of ['from', 'to']) {
      const E = k === 'from' ? A : B;
      if (!E) continue;
      const i = k === 'from' ? 0 : via.length - 1, [x, y] = via[i], up = y < E.R.y, c = cols[siteIdx(E.id)], y0 = up ? y : E.R.y + E.R.h, y1 = up ? E.R.y : y;
      if (Math.abs(x - E.x) > 0.2) continue;
      const lane = laneFor(c, [x], y0, y1, [E.id], l);
      if (lane == null) continue;
      const own = !E.fixed || /:0\.(66|34)$/.test(o[k]), p = portTo({ ...E, fixed: !own }, up ? 'top' : 'bottom', lane, l), yr = runAt(c, E.R, up ? -1 : 1, l);
      if (own) o = { ...o, [k]: p.end };
      const step = p.x === lane ? [[lane, y]] : [[p.x, yr], [lane, yr], [lane, y]];
      via = k === 'from' ? [...step, ...via.slice(1)] : [...via.slice(0, -1), ...step.reverse()];
      moved = true;
    }
    if (moved) o = relabel({ ...o, via }, [[via[0][0], A && B ? Math.min(A.R.y, B.R.y) : 0], ...via, via.at(-1)], false);
    // the outside world: a line from the other side of the cloud than its site suggests ends on that side
    const [ck, dev] = A ? ['to', A] : ['from', B], cl = rects[String(e[ck]).split(':')[0]];
    if (dev && cl?.cloud) {
      const [x, y] = ck === 'to' ? via.at(-1) : via[0], s = String(o[ck]).split(':')[1], id = String(o[ck]).split(':')[0];
      if (x > cl.x && x < cl.x + cl.w && y > cl.y && y < cl.y + cl.h && dev.R.y > cl.y) {
        // straight up from below
        o = { ...o, [ck]: `${id}:bottom:${r2((x - cl.x) / cl.w)}`, via: ck === 'to' ? via.slice(0, -1) : via.slice(1) };
        if (!o.via.length) delete o.via;
      } else if ((x >= cl.x + cl.w && s === 'left') || (x <= cl.x && s === 'right')) o = { ...o, [ck]: `${id}:${x <= cl.x ? 'left' : 'right'}` };
    }
    return o;
  };
  const edges = (l, n) => edge(l, false, force.has(`${n}:0`)).map((e0, i) => { const e = ref(around(e0, l, i === 0, `${n}:${i}`), l, 'link'); LINE_KEY.set(e, `${n}:${i}`); return e; });
  const conns = [...M.links.flatMap(edges), ...M.relations.flatMap(r => arcOf(r).map(e => ref(e, r, 'relation')))];
  // a lane beside the cards stays inside the zone
  cols.forEach((c, si) => {
    if (!c.lanes?.length) return;
    const x = Math.min(c.zone.x, ...c.lanes.map(q => q.x - 1)), r = Math.max(c.zone.r, ...c.lanes.map(q => q.x + 1)), z = nodes.filter(n => n.kind === 'zone')[si];
    z.at = [r2(x), z.at[1]]; z.size = [r2(r - x), z.size[1]];
  });
  return {
    view: '2d', unit: U, links: usedTypes(M, M.links),
    legend: { at: [r2(midX - 8), r2(maxB + 7 + 1.2 * Math.max(0, laneDown - 3))], title: tr(M.language)('LEGEND') },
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
// The 3D layout layer (tools/iso-layer.mjs, docs/iso-layer.md) changes places, sizes, zones, link styles and adds
// platforms, levels, step markers and decorations; without it the scene is exactly the automatic one.
// ======================================================================================================
// what toIso found for a scene (keyed by the scene object): the layout report and the layer's warnings
export const ISO_INFO = new WeakMap();
const num = v => typeof v === 'number' && Number.isFinite(v);
const pt2 = v => Array.isArray(v) && v.length >= 2 && num(v[0]) && num(v[1]);
export function toIso(M) {
  const L3 = arrangedLayer(isoLayer(M), M), { opt, style } = L3, ARR = arrangementUsed(style), warnings = [], warn = t => { if (!warnings.includes(t)) warnings.push(t); };
  const GAPX = num(style.gap?.[0]) ? style.gap[0] : 3, GAPY = num(style.gap?.[1]) ? style.gap[1] : 6, STACK = 4, GAPSITE = num(style.siteGap) ? style.siteGap : 10, ZM = num(style.margin) ? style.margin : 3;
  // the box of one device (member) in 3D: the component's size, changed by the layer (size, scale, hero, height)
  const sizeOf = d => isoBoxSize(isoSize(d), opt(d.id), style);
  // a cluster stacks up to STACK boxes (layer "stack": "up" always, "row" never)
  // a cluster with links between its members stands side by side (they would be hidden in a stack), further apart
  const linkedInside = new Set(M.links.filter(insideCluster).map(l => l.from)), MGAP = d => (linkedInside.has(d.id) ? 4 : 1.5);
  const stackedOf = d => { const n = d.members.length, st = opt(d.id).stack; return n > 1 && (st === 'up' ? true : st === 'row' ? false : !linkedInside.has(d.id) && n <= STACK); };
  const fp = d => {   // floor footprint of a block [w, d, h]
    const s = sizeOf(d), n = d.members.length;
    return stackedOf(d) ? [s[0], s[1], s[2] * n] : n > 1 ? [n * s[0] + (n - 1) * MGAP(d), s[1], s[2]] : s;
  };
  const devId = id => (M.byId[id] ? id : L3.memberOf[id]);
  // devices on an upper floor of their site (layer "levels"): not in the site's tier rows
  const levelOf = {};
  for (const s of M.sites) (Array.isArray(L3.site(s.id).levels) ? L3.site(s.id).levels : []).forEach((lv, li) => {
    for (const m of isObj(lv) && Array.isArray(lv.members) ? lv.members : []) { const id = devId(m); if (id && M.byId[id].site === s.id && M.byId[id].t.tier !== 'outside') levelOf[id] = li; }
  });
  // generic components with "place" stand at their relative place in the site, not in a tier row
  const placed = d => d.t.generic && d.place && !L3.pos(d.id);
  const inSite = (site, tier) => M.devices.filter(d => d.site === site.id && d.t.tier === tier && d.views.includes('iso') && !placed(d) && levelOf[d.id] == null);
  // shared tier rows (depth = deepest block of that tier in any site), so mirrored halves line up
  const tiers = TIERS.slice(1).filter(t => M.sites.some(s => inSite(s, t).length));
  const rowY = {};
  let y = 0;
  for (const t of tiers) { const depth = Math.max(...M.sites.flatMap(s => inSite(s, t).map(d => fp(d)[1]))); rowY[t] = { y, depth }; y += depth + GAPY; }
  const rowsOf = site => tiers.map(t => rowOrder(M, inSite(site, t), 0)).filter(r => r.length);   // inner block last (+x end)
  const rowW = r => r.reduce((a, d) => a + fp(d)[0], 0) + GAPX * (r.length - 1);
  const W0 = Math.max(...M.sites.flatMap(s => rowsOf(s).map(rowW))), W = Number.isFinite(W0) ? W0 : 12;
  // "mirror" (default): sites side by side along x, every second site's layout mirrored across the line between them
  // (fronts keep facing +y); "symmetric" (two sites): a true mirror image of the picture around a vertical screen line
  const symmetric = M.isoMode === 'symmetric' && M.sites.length === 2;
  const mirror = symmetric;

  // ---- local layout per site: blocks and zone ----
  // an arrangement style (tools/iso-arrange.mjs) places the blocks of a site instead of the tier rows
  const outIds = new Set(M.links.flatMap(l => (M.byId[l.from].site !== M.byId[l.to].site ? [l.from, l.to] : []))), siteLinks = M.links.map(l => [l.from, l.to]);
  const local = M.sites.map(site => {
    const rect = {}, boxes = [];
    const arr = ARR && arrangeSite(ARR, { site, devs: M.devices.filter(d => d.site === site.id && d.t.tier !== 'outside' && d.views.includes('iso') && !placed(d) && levelOf[d.id] == null), fp, links: siteLinks, out: outIds, hub: style.hub, pod: L3.podOf });
    const Ws = arr ? arr.W : W;
    if (arr) { for (const d of M.devices) if (arr.rect[d.id]) { rect[d.id] = arr.rect[d.id]; boxes.push(d); } }
    else for (const r of rowsOf(site)) {
      const w = rowW(r), { y: ry, depth } = rowY[r[0].t.tier];
      let x = r.length === 1 ? (W - w) / 2 : W - w;
      for (const d of r) {
        const f = fp(d), at = [r2(x), r2(ry + (depth - f[1]) / 2)];
        x += f[0] + GAPX;
        rect[d.id] = { x: at[0], y: at[1], w: f[0], d: f[1], h: f[2] };
        boxes.push(d);
      }
    }
    // placed generic components: their relative place in the area of the site's rows (a mirrored site: as drawn),
    // moved aside when something is in the way
    const flipX = !(M.isoMode === 'symmetric' && M.sites.length === 2) && M.sites.indexOf(site) % 2 === 1;
    const rows0 = Object.values(rect), ay0 = rows0.length ? Math.min(...rows0.map(r => r.y)) : 0, ay1 = rows0.length ? Math.max(...rows0.map(r => r.y + r.d)) : 8;
    for (const d of M.devices.filter(x => x.site === site.id && x.views.includes('iso') && placed(x) && levelOf[x.id] == null)) {
      const f = fp(d), rx = Math.max(0, Math.min(1, flipX ? 1 - d.place[0] : d.place[0])), ry = Math.max(0, Math.min(1, d.place[1]));
      const at = freePlace([rx * Math.max(0, Ws - f[0]), ay0 + ry * Math.max(0, ay1 - ay0 - f[1])], f[0], f[1], Object.values(rect));
      rect[d.id] = { x: at[0], y: at[1], w: f[0], d: f[1], h: f[2] };
      boxes.push(d);
    }
    const rs = Object.values(rect), edge = arr && !arr.perimeter ? [] : M.devices.filter(d => d.site === site.id && d.t.tier === 'edge' && rect[d.id]).map(d => rect[d.id]);
    const zm = ZM + (arr?.pad ?? 0);
    const zone = { x0: Math.min(0, ...rs.map(r => r.x)) - zm, x1: Math.max(Ws, ...rs.map(r => r.x + r.w)) + zm, y1: Math.max(...rs.map(r => r.y + r.d)) + zm,
      y0: edge.length ? Math.min(...edge.map(r => r.y + r.d / 2)) : Math.min(...rs.map(r => r.y)) - zm };
    if (!rs.length) Object.assign(zone, { x0: -ZM, x1: Ws + ZM, y0: -ZM, y1: 8 + ZM });   // a site with nothing on its floor
    return { site, rect, boxes, zone };
  });
  // ---- placement of each site: as it is, mirror image (site 2 of 2) or shifted copy ----
  const smax = Math.max(...local.map(L => L.zone.x1 - L.zone.y0));
  const K = r2(smax + GAPSITE / 2);
  const span = Math.max(...local.map(L => L.zone.x1 - L.zone.x0)) + GAPSITE;
  // sites in rows of two going into the depth (A B / C D / ...), so more sites do not stretch the picture sideways;
  // the second site of a row is mirrored across the line between the two. layout.sites[id].iso = [dx, dy] (or
  // { move }) moves a whole site on the floor, relative to this automatic place.
  const depthSpan = Math.max(...local.map(L => L.zone.y1 - L.zone.y0)) + GAPSITE;
  const moved = si => L3.siteMove(M.sites[si].id);
  const place = M.sites.map((s, si) => {
    const [ox, oy] = moved(si);
    if (symmetric && si === 1) return { pt: ([x, y]) => [r2(y + K + ox), r2(x - K + oy)], rect: r => ({ x: r2(r.y + K + ox), y: r2(r.x - K + oy), w: r.d, d: r.w, h: r.h }), turn: true };
    const z = local[si].zone, c = z.x0 + z.x1, dx = (si % 2) * span + ox, dy = Math.floor(si / 2) * depthSpan + oy;
    if (si % 2) return { pt: ([x, y]) => [r2(c - x + dx), r2(y + dy)], rect: r => ({ ...r, x: r2(c - r.x - r.w + dx), y: r2(r.y + dy) }), turn: false, flipX: true };
    return { pt: ([x, y]) => [r2(x + dx), r2(y + dy)], rect: r => ({ ...r, x: r2(r.x + dx), y: r2(r.y + dy) }), turn: false };
  });

  // ---- the layer's places: absolute "at", "near" / "rightOf" … another block, "row" after a lead block, "move" ----
  const auto = {};
  local.forEach((L, si) => { for (const d of L.boxes) auto[d.id] = place[si].rect(L.rect[d.id]); });
  const rowOf = {};   // follower -> { lead, prev, dir, gap }
  for (const id of Object.keys(auto)) {
    const o = opt(id);
    if (!Array.isArray(o.row)) continue;
    let prev = id;
    for (const f0 of o.row) { const f = devId(f0); if (f && auto[f] && f !== id && !rowOf[f]) { rowOf[f] = { lead: id, prev, dir: o.rowDir === 'y' ? 'y' : 'x', gap: num(o.rowGap) ? o.rowGap : 1.5 }; prev = f; } }
  }
  const rect = {}, busy = new Set();
  const resolve = id => {
    if (rect[id]) return rect[id];
    const A = auto[id];
    if (busy.has(id)) { warn(`3D layout of "${id}": "near" / "row" refer to each other in a circle; its automatic place is used`); return { ...A }; }
    busy.add(id);
    const o = opt(id), R = { ...A }, at = L3.pos(id);
    if (at) { R.x = at[0]; R.y = at[1]; }
    else if (typeof o.near === 'string') {
      const t = devId(o.near), T = t && t !== id && auto[t] ? resolve(t) : null;
      if (T) {
        const side = ISO_SIDES.includes(o.side) ? o.side : 'right', g = num(o.gap) ? o.gap : 1.5, al = o.align;
        const along = (p, ps, s) => (al === 'start' ? p : al === 'end' ? p + ps - s : p + (ps - s) / 2);
        if (side === 'right' || side === 'left') { R.x = side === 'right' ? T.x + T.w + g : T.x - g - R.w; R.y = along(T.y, T.d, R.d); }
        else { R.y = side === 'front' ? T.y + T.d + g : T.y - g - R.d; R.x = along(T.x, T.w, R.w); }
      }
    } else if (rowOf[id]) {
      const { prev, lead, dir, gap } = rowOf[id], Pv = resolve(prev), Ld = resolve(lead);
      if (dir === 'x') { R.x = Pv.x + Pv.w + gap; R.y = Ld.y; } else { R.y = Pv.y + Pv.d + gap; R.x = Ld.x; }
    }
    if (pt2(o.move)) { R.x += o.move[0]; R.y += o.move[1]; }
    R.x = r2(R.x); R.y = r2(R.y);
    R.z = r2((at && num(at[2]) ? at[2] : num(o.lift) ? o.lift : 0) + (pt2(o.move) && num(o.move[2]) ? o.move[2] : 0));
    busy.delete(id);
    return (rect[id] = R);
  };
  for (const id of Object.keys(auto)) resolve(id);
  const shifted = id => !!L3.pos(id) || (!!auto[id] && (rect[id].x !== auto[id].x || rect[id].y !== auto[id].y));

  // ---- boxes, tags and zones in scene coordinates ----
  const nodes = [], tags = [], onPlat = {}, platPad = {}, platH = {}, floorOf = {}, boxOf = {}, zones = {}, levelNodes = [], rep = { devices: {}, sites: {} };
  const showTag = o => o.tag !== false && (style.tags !== false || isObj(o.tag) || o.tag === true || o.hero);
  // the nodes of one block (its member boxes, glow, tag, VM layer) at R; P: the site placement (turned or flipped)
  const blockNodes = (d, R, P, extra = {}) => {
    const o = opt(d.id), s = sizeOf(d), own = !!ISO_SIZE[d.t.iso] && s !== ISO_SIZE[d.t.iso], n = d.members.length, stacked = stackedOf(d);
    const z0 = R.z ?? 0, resized = s !== isoSize(d);
    d.members.forEach((m, i) => {
      const off = stacked ? [0, 0] : P.turn ? [0, i * (s[0] + MGAP(d))] : P.flipX ? [R.w - s[0] - i * (s[0] + MGAP(d)), 0] : [i * (s[0] + MGAP(d)), 0];
      const at = [r2(R.x + off[0]), r2(R.y + off[1]), stacked ? r2(z0 + i * s[2]) : z0];
      boxOf[m.id] = { x: at[0], y: at[1], w: P.turn ? s[1] : s[0], d: P.turn ? s[0] : s[1], h: s[2], z: at[2], floor: extra.on ?? null };
      // generic component: the "shape" primitive, its footprint turned with the site
      if (d.t.generic) nodes.push({ kind: 'shape', id: m.id, at, shape: d.shape, ...(P.turn ? { facing: 'x' } : {}), ...(resized ? { size: s } : {}), color: d.color, ...(d.icon ? { icon: d.icon } : {}), ...extra });
      else nodes.push({ use: d.t.iso, id: m.id, at, ...(P.turn ? { facing: 'x' } : {}), ...(own ? { size: s } : {}), ...isoFront(d), ...extra });
    });
    // light under the block (only on request: layer "glow", or a hero without "glow": false)
    const gl = o.glow ?? (o.hero ? true : null);
    if (gl != null && gl !== false) nodes.unshift({ use: 'glow', under: n > 1 && !stacked ? d.members.map(m => m.id) : d.members[0].id, ...glowSpec(gl) });
    // docked VMs: the VM layer on the host or the cluster (a stack: on its top box); the tag floats above it
    const dk = dockList(M, d, DOCK_MAX.iso);
    const tagFor = stacked ? d.members.at(-1).id : d.members[0].id;
    if (showTag(o)) {
      const tg = isObj(o.tag) ? o.tag : {}, lift = tg.lift ?? (dk ? 3.6 : null);
      tags.push({ use: 'tag', for: tagFor, title: tg.title ?? (n > 1 ? `${d.members[0].label} … ${d.members.at(-1).label}` : d.label ?? d.id), sub: tg.sub ?? d.group ?? d.sub ?? (d.t.generic ? d.role : null) ?? d.t.role, size: tg.size ?? (o.hero ? 0.7 : 0.58),
        ...(tg.status ? { status: tg.status } : {}), ...(lift != null ? { lift } : {}) });
    }
    if (dk) nodes.push({ use: 'vm-layer', on: d.members.map(m => m.id), vms: dk.vms, title: `VMs · ${dk.n}`, ...(n > 1 && !stacked && !dk.perHost ? { lanes: false } : {}) });
    rep.devices[d.id] = { site: d.site, at: [R.x, R.y, z0], size: s, block: [R.w, R.d, R.h].map(r2), box: [R.x, R.y, r2(R.x + R.w), r2(R.y + R.d)], top: r2(z0 + R.h),
      ...(n > 1 ? { members: d.members.map(m => m.id), stacked } : {}), auto: !(L3.pos(d.id) || shifted(d.id)), tag: tagFor };
  };
  local.forEach((L, si) => {
    const P = place[si];
    for (const d of L.boxes) blockNodes(d, rect[d.id], P);
    // zone in scene coordinates (the local rectangle mapped, grown around moved blocks); label outside the front
    // edge (edge 2); the mirrored half like engine/sites.mjs (corner order reversed, label on edge 0, at 1-at)
    const z = L.zone, c = [[z.x0, z.y0], [z.x1, z.y1]].map(p => P.pt(p));
    let X0 = Math.min(c[0][0], c[1][0]), X1 = Math.max(c[0][0], c[1][0]), Y0 = Math.min(c[0][1], c[1][1]), Y1 = Math.max(c[0][1], c[1][1]);
    const so = L3.site(L.site.id);
    // "fit": the zone hugs this site's own blocks (the automatic one is as wide and deep as the largest site, so that
    // mirrored sites line up); the back edge still runs through the middle of the edge tier (perimeter)
    if (so.fit === true && L.boxes.length) {
      const rs = L.boxes.map(d => rect[d.id]), eg = L.boxes.filter(d => d.t.tier === 'edge').map(d => rect[d.id]);
      X0 = Math.min(...rs.map(r => r.x)) - ZM; X1 = Math.max(...rs.map(r => r.x + r.w)) + ZM; Y1 = Math.max(...rs.map(r => r.y + r.d)) + ZM;
      Y0 = eg.length ? Math.min(...eg.map(r => r.y + r.d / 2)) : Math.min(...rs.map(r => r.y)) - ZM;
    }
    for (const d of L.boxes) if (shifted(d.id)) { const R = rect[d.id]; X0 = Math.min(X0, R.x - ZM); X1 = Math.max(X1, R.x + R.w + ZM); Y0 = Math.min(Y0, R.y - ZM); Y1 = Math.max(Y1, R.y + R.d + ZM); }
    const g = num(so.grow) ? [so.grow, so.grow, so.grow, so.grow] : Array.isArray(so.grow) && so.grow.length === 4 && so.grow.every(num) ? so.grow : null;
    if (g) { X0 -= g[0]; Y0 -= g[1]; X1 += g[2]; Y1 += g[3]; }
    [X0, X1, Y0, Y1] = [X0, X1, Y0, Y1].map(r2);
    // the layer's own zone outline (scene coordinates, any polygon) replaces the computed rectangle
    const poly = so.zone ?? (P.turn ? [[X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]] : [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]]);
    let label = [{ text: L.site.name, edge: 2, at: 0.5, offset: -1.3, size: 1.2, color: '$text', opacity: 0.9, italic: true },
      ...(L.site.sub ? [{ text: L.site.sub, edge: 2, at: 0.5, offset: -2.5, size: 0.55, color: '$textMuted' }] : [])];
    if (P.turn) label = label.map(l => ({ ...l, edge: 0, at: 1 - l.at }));
    // label of the layer: the edge (front | back | left | right or an index), the place along it, size, distance, text
    if (isObj(so.label)) {
      const sl = so.label, k = num(sl.size) ? sl.size / 1.2 : 1, e = sl.edge != null ? sideEdge(poly, sl.edge) : null;
      label = label.map((l, i) => {
        const size = k !== 1 ? r2(l.size * (l.size > 1 ? k : Math.max(1, k))) : l.size, dist = Math.abs(l.offset) * k + (num(sl.offset) ? sl.offset : 0);
        const edge = e ?? l.edge;
        return { ...l, ...(i === 0 && sl.text != null ? { text: String(sl.text) } : {}), ...(i === 1 && sl.sub != null ? { text: String(sl.sub) } : {}), edge, ...(num(sl.at) ? { at: sl.at } : {}),
          ...(k !== 1 || e != null || num(sl.offset) ? { size, offset: r2(outsideOffset(poly, edge, dist)) } : {}) };
      });
    }
    const zn = { use: 'zone', poly, fill: '$siteFloor', stroke: '$edge', width: 3, dash: [16, 10], label };
    MODEL_SITES.set(zn, L.site.id);
    nodes.unshift(zn);
    zones[L.site.id] = poly;
    rep.sites[L.site.id] = { zone: poly, box: [Math.min(...poly.map(p => p[0])), Math.min(...poly.map(p => p[1])), Math.max(...poly.map(p => p[0])), Math.max(...poly.map(p => p[1]))].map(r2),
      label: { edge: label[0].edge, at: label[0].at }, move: L3.siteMove(L.site.id), auto: !so.zone && !g };
    // platforms of the layer: a graphite step under the named devices (their boxes stand on it); the pods of the pods
    // arrangement come in here as generated platforms (tools/iso-arrange.mjs arrangedLayer), a device's layer key
    // "platform" is already applied to the member lists. The report lists them per site.
    rep.sites[L.site.id].platforms = [];
    for (const pf of Array.isArray(so.platforms) ? so.platforms : []) {
      if (!isObj(pf)) continue;
      const ms = (pf.members ?? []).map(devId).filter(id => id && rect[id] && L.boxes.some(b => b.id === id));
      if (!ms.length) continue;
      const pad = num(pf.pad) ? pf.pad : 1, ph = num(pf.height) ? pf.height : 0.6, rs = ms.map(id => rect[id]), x0 = Math.min(...rs.map(r => r.x)) - pad, y0 = Math.min(...rs.map(r => r.y)) - pad;
      const pid = pf.id ?? `${L.site.id}-platform`, w = Math.max(...rs.map(r => r.x + r.w)) + pad - x0, dd = Math.max(...rs.map(r => r.y + r.d)) + pad - y0;
      nodes.splice(1, 0, { use: 'platform', id: pid, at: [r2(x0), r2(y0), 0], size: [r2(w), r2(dd), ph], title: pf.title ?? '', ...(pf.glow ? { glow: pf.glow } : {}) });
      const mem = new Set(ms.flatMap(id => M.byId[id].members.map(m => m.id)));
      for (const nd of nodes) if (mem.has(nd.id)) nd.on = pid;
      for (const id of ms) { onPlat[id] = pid; rep.devices[id].on = pid; rep.devices[id].top = r2(rep.devices[id].top + ph); }
      for (const m of mem) if (boxOf[m]) boxOf[m].z = r2(boxOf[m].z + ph);
      platPad[pid] = pad; platH[pid] = ph;
      rep.sites[L.site.id].platforms.push({ id: pid, title: pf.title ?? '', members: ms, box: [x0, y0, x0 + w, y0 + dd].map(r2), height: ph, ...(pf.generated ? { generated: true } : {}) });
    }
    // levels of the layer: an upper floor above the back of the site with its devices in a row
    let floorTop = Math.max(0, ...L.boxes.map(d => (rect[d.id].z ?? 0) + rect[d.id].h)) + (Object.values(platH).length ? 0.6 : 0);
    let stair = Y0;   // generated levels (arrangement "levels") step back one behind the other
    (Array.isArray(so.levels) ? so.levels : []).forEach((lv, li) => {
      if (!isObj(lv)) return;
      const ms = M.devices.filter(d => levelOf[d.id] === li && d.site === L.site.id && d.views.includes('iso'));
      const lid = lv.id ?? `${L.site.id}-level-${li + 1}`, pad = 1.5;
      const fs = ms.map(fp), tw = fs.reduce((a, f) => a + f[0], 0) + GAPX * Math.max(0, ms.length - 1), dmax = Math.max(4, ...fs.map(f => f[1]));
      const w = Math.max(10, tw + 2 * pad), dd = dmax + 2 * pad + 1;
      // default: above the strip behind the site's back edge, so it covers none of the floor's devices
      const at = pt2(lv.at) ? lv.at : [r2(X0 + Math.max(0, (X1 - X0 - w) / 2)), r2((lv.arranged ? stair : Y0) - dd - 1)];
      if (lv.arranged) stair = at[1];
      const zl = num(lv.z) ? lv.z : r2(floorTop + 3.5);
      levelNodes.push({ use: 'level', id: lid, at: [r2(at[0]), r2(at[1])], z: zl, size: [r2(pt2(lv.size) ? lv.size[0] : w), r2(pt2(lv.size) ? lv.size[1] : dd)], title: lv.title ?? tr(M.language)('LEVEL {0}', li + 1) });
      let x = at[0] + ((pt2(lv.size) ? lv.size[0] : w) - tw) / 2;
      ms.forEach((d, i) => {
        const R = { x: r2(x), y: r2(at[1] + pad), w: fs[i][0], d: fs[i][1], h: fs[i][2], z: 0, floor: lid };
        x += fs[i][0] + GAPX;
        const o = opt(d.id);
        if (pt2(o.move)) { R.x = r2(R.x + o.move[0]); R.y = r2(R.y + o.move[1]); }
        rect[d.id] = R; floorOf[d.id] = lid;
        blockNodes(d, R, { turn: false }, { on: lid });
        rep.devices[d.id].on = lid; rep.devices[d.id].level = { id: lid, z: zl };
      });
      floorTop = zl + 0.6 + Math.max(0, ...fs.map(f => f[2]));
    });
  });
  // levels need a floor for everything else (an invisible ground level spanning the whole picture)
  if (levelNodes.length) {
    const all = Object.values(rect), zs = Object.values(zones).flat(), xs = [...all.flatMap(r => [r.x, r.x + r.w]), ...zs.map(p => p[0])], ys = [...all.flatMap(r => [r.y, r.y + r.d]), ...zs.map(p => p[1])];
    nodes.unshift({ use: 'level', id: 'ground', at: [r2(Math.min(...xs) - 2), r2(Math.min(...ys) - 2), 0], size: [r2(Math.max(...xs) - Math.min(...xs) + 4), r2(Math.max(...ys) - Math.min(...ys) + 4), 0.01],
      slab: { faces: { top: { fill: 'none' }, front: { fill: 'none' }, side: { fill: 'none' } }, edges: { opacity: 0 }, shadow: false } }, ...levelNodes);
  }

  // ---- outside world: behind the edge tier, on the mirror axis (or centred) ----
  const outside = M.devices.filter(d => d.t.tier === 'outside' && d.views.includes('iso'));
  const edges = M.devices.filter(d => d.t.tier === 'edge' && rect[d.id] && !floorOf[d.id]);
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
    const o = opt(d.id), auto0 = at;
    if (L3.pos(d.id)) at = L3.pos(d.id).slice(0, 2);
    else if (typeof o.near === 'string' && rect[devId(o.near)]) {
      const T = rect[devId(o.near)], side = ISO_SIDES.includes(o.side) ? o.side : 'back', g = (num(o.gap) ? o.gap : 4) + 1.6;
      at = side === 'back' ? [T.x + T.w / 2, T.y - g] : side === 'front' ? [T.x + T.w / 2, T.y + T.d + g] : side === 'left' ? [T.x - g, T.y + T.d / 2] : [T.x + T.w + g, T.y + T.d / 2];
    }
    if (pt2(o.move)) at = [at[0] + o.move[0], at[1] + o.move[1]];
    at = at.map(r2);
    const size = num(o.scale) ? r2(3.2 * o.scale) : typeof o.size === 'string' && ISO_SIZES[o.size] ? r2(3.2 * ISO_SIZES[o.size][0]) : 3.2;
    nodes.push({ use: 'cloud', id: d.id, at, title: d.label ?? d.t.role.toUpperCase(), size });
    rect[d.id] = { x: at[0] - 0.5, y: at[1] - 0.5, w: 1, d: 1, point: true };
    rep.devices[d.id] = { site: null, at, size: [size], box: [r2(at[0] - size / 2), r2(at[1] - size / 2), r2(at[0] + size / 2), r2(at[1] + size / 2)], cloud: true, auto: at[0] === auto0[0] && at[1] === auto0[1] };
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
  // the zones of the sites as boxes: a route between two sites must not run through a third one
  const zoneBox = Object.fromEntries(Object.entries(zones).map(([id, p]) => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [id, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys) }]; }));
  const siteOf = id => M.byId[id]?.site ?? null;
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
  // hits: boxes on the way (other boxes with a margin, the two end boxes only when a segment runs through their
  // inside) and zones of sites the route does not belong to; boxes on another floor (level) do not count
  const hits = (pts, skip) => {
    const fl = floorOf[skip[0]] ?? null, own = new Set(skip.map(siteOf));
    let c = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      for (const [id, r] of Object.entries(rect)) if (!r.point && (floorOf[id] ?? null) === fl && (skip.includes(id) ? segInside(pts[i], pts[i + 1], r) : segHits(pts[i], pts[i + 1], r))) c += 100;
      for (const [sid, z] of Object.entries(zoneBox)) if (!own.has(sid) && segInside(pts[i], pts[i + 1], z)) c += 50;
    }
    return c;
  };
  const cost = (pts, skip, hidden) => {
    let c = hidden + hits(pts, skip);
    for (let i = 0; i < pts.length - 1; i++) c += Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]) + overlap(pts[i], pts[i + 1]);
    return c + pts.length * 2;
  };
  // the middle of a face and its outward normal; back and left faces are hidden behind the box (penalty grows with its height)
  const FACES = { front: [[0.5, 1], [0, 1]], right: [[1, 0.5], [1, 0]], back: [[0.5, 0], [0, -1]], left: [[0, 0.5], [-1, 0]] };
  const face = (R, f, t = null) => { const [[u, v], n] = FACES[f], uu = t != null && n[0] === 0 ? t : u, vv = t != null && n[1] === 0 ? t : v; return { p: [R.x + R.w * uu, R.y + R.d * vv], n }; };
  const simplify = pts => pts.filter((p, i, arr) => i === 0 || Math.abs(p[0] - arr[i - 1][0]) > 1e-6 || Math.abs(p[1] - arr[i - 1][1]) > 1e-6)
    .filter((p, i, arr) => {
      if (i === 0 || i === arr.length - 1) return true;
      const a = arr[i - 1], b = arr[i + 1];
      return !((Math.abs(a[0] - p[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) || (Math.abs(a[1] - p[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6));
    });
  // a face given by the layer: "front" | "back" | "left" | "right", optionally with a share ("front:0.3")
  const faceOpt = v => { if (typeof v !== 'string') return null; const [f, t] = v.split(':'); return FACES[f] ? { f, t: t == null ? null : Math.max(0, Math.min(1, +t)) } : null; };
  // straight routing (tools/iso-arrange.mjs): planned for all links at once (ports side by side), classic as fallback
  const SR = straightRouting(style) ? straightRouter(rect, (p, s) => hits(p, s)) : null;
  const route = (ia, ib, ends = {}) => {
    const A = rect[ia], B = rect[ib];
    let best = SR && !ends.start && !ends.end ? SR.route(ia, ib) : null;
    if (best) { for (let i = 0; i < best.length - 1; i++) drawn.push([best[i], best[i + 1]]); return best; }
    if (B.point) {   // outside world: out at the back, then across
      const cxA = A.x + A.w / 2, cyB = B.y + 0.5, cxB = B.x + 0.5;
      best = [[cxA, A.y], [cxA, cyB], [cxB, cyB]].map(q => q.map(r2));
      // when that runs through another site (a site of a second row in front of the first): across first, or along a
      // corridor beside the sites in the way, whichever hits least
      if (hits(best, [ia, ib])) {
        const cyA = A.y + A.d / 2, side = cxB >= cxA ? A.x + A.w : A.x, cands = [[[side, cyA], [cxB, cyA], [cxB, cyB]]];
        for (const z of Object.values(zoneBox)) for (const cx of [z.x - 1.5, z.x + z.w + 1.5]) {
          const sx = cx >= cxA ? A.x + A.w : A.x;
          cands.push([[sx, cyA], [cx, cyA], [cx, cyB], [cxB, cyB]]);
        }
        const all = [best, ...cands.map(c => simplify(c.map(q => q.map(r2))))].map(p => ({ p, c: cost(p, [ia, ib], 0) }));
        best = all.sort((p, q) => p.c - q.c)[0].p;
      }
    } else {
      const cands = [], fa0 = faceOpt(ends.start), fb0 = faceOpt(ends.end);
      for (const fa of fa0 ? [fa0.f] : Object.keys(FACES)) for (const fb of fb0 ? [fb0.f] : Object.keys(FACES)) {
        const a = face(A, fa, fa0?.t), b = face(B, fb, fb0?.t), o = 1.2;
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
    label: { text: l.label ?? 'VPN', size: 0.6 }, legend: l.label ?? tr(M.language)('Site-to-site VPN') });
  // the layer's route hints: the ends on the faces of the two boxes nearest to the first / last via point
  const edgePt = (R, q) => {
    if (R.point) return [r2(R.x + 0.5), r2(R.y + 0.5)];
    const inX = q[0] >= R.x && q[0] <= R.x + R.w, inY = q[1] >= R.y && q[1] <= R.y + R.d;
    if (inX && !inY) return [r2(q[0]), r2(q[1] < R.y ? R.y : R.y + R.d)];
    if (inY && !inX) return [r2(q[0] < R.x ? R.x : R.x + R.w), r2(q[1])];
    return Object.keys(FACES).map(f => face(R, f).p).sort((a, b) => Math.hypot(a[0] - q[0], a[1] - q[1]) - Math.hypot(b[0] - q[0], b[1] - q[1]))[0].map(r2);
  };
  const viaPath = (ia, ib, via) => { const v = via.map(q => q.map(r2)); return [edgePt(rect[ia], v[0]), ...v, edgePt(rect[ib], v.at(-1))].filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 1e-6); };
  // A route of the layer (via, start, end) belongs to the places its two ends had when it was set ("ends", written by
  // the whiteboard). Both ends moved by the same way: the route points go along. Otherwise the points next to the ends
  // follow them while the route stays right-angled, free and no big detour; else the link is routed automatically, as
  // is a route without "ends" whose first or last piece runs diagonally (its ends are no longer where it was drawn for).
  const midOf = id => { const R = rect[id]; return R.point ? [R.x + 0.5, R.y + 0.5] : [R.x + R.w / 2, R.y + R.d / 2]; };
  const skew = (a, b) => Math.abs(a[0] - b[0]) > 0.3 && Math.abs(a[1] - b[1]) > 0.3;
  const fitted = new Map();
  const fitLink = l => {
    if (fitted.has(l)) return fitted.get(l);
    const lo = L3.link(l), [ia, ib] = rect[l.from]?.point ? [l.to, l.from] : [l.from, l.to];
    let out = lo;
    const via = Array.isArray(lo.via) && lo.via.length && lo.via.every(pt2) ? lo.via : null, E = isObj(lo.ends) ? lo.ends : {};
    if ((via || lo.start || lo.end) && rect[ia] && rect[ib]) {
      const plain = () => { const o = { ...lo }; for (const k of ['via', 'start', 'end', 'ends']) delete o[k]; warn(`link "${l.from}>${l.to}": its 3D route belongs to an earlier place of its ends, routed automatically`); return { ...o, stale: true }; };
      const was = [ia, ib].map(id => (pt2(E[id]) ? E[id] : null)), now = [ia, ib].map(midOf);
      if (was[0] && was[1]) {
        const d = [0, 1].map(k => [now[k][0] - was[k][0], now[k][1] - was[k][1]]), far = v => Math.max(Math.abs(v[0]), Math.abs(v[1]));
        if (far(d[0]) > 1.01 || far(d[1]) > 1.01) {
          if (far([d[0][0] - d[1][0], d[0][1] - d[1][1]]) < 0.02) { if (via) out = { ...lo, via: via.map(q => [r2(q[0] + d[0][0]), r2(q[1] + d[0][1])]) }; }
          else if (!via) {   // faces only: as long as the other end lies in about the same direction
            const a0 = Math.atan2(was[1][1] - was[0][1], was[1][0] - was[0][0]), a1 = Math.atan2(now[1][1] - now[0][1], now[1][0] - now[0][0]);
            if (Math.cos(a1 - a0) < 0.75) out = plain();
          } else {
            const v = via.map(q => [...q]), P0 = [was[0], ...via, was[1]];
            for (const [k, i, n] of [[0, 0, 1], [1, v.length - 1, P0.length - 2]]) {
              // the end piece was horizontal (vertical): its point keeps the height (the side) of the end
              const a = k ? P0.at(-1) : P0[0], q = P0[n], ax = Math.abs(a[1] - q[1]) <= Math.abs(a[0] - q[0]) ? 1 : 0;
              v[i][ax] = r2(v[i][ax] + d[k][ax]);
            }
            const p = viaPath(ia, ib, v), len = p.slice(1).reduce((s, q, i) => s + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0);
            const direct = Math.abs(now[0][0] - now[1][0]) + Math.abs(now[0][1] - now[1][1]);
            const bad = p.slice(1).some((q, i) => skew(q, p[i])) || hits(p, [ia, ib]) > 0 || len > direct * 1.5 + 6;
            out = bad ? plain() : { ...lo, via: v };
          }
        }
      } else if (via) {
        const p = viaPath(ia, ib, via);
        if (p.length > 2 && (skew(p[0], p[1]) || skew(p.at(-2), p.at(-1)))) out = plain();
      }
    }
    if (out.ends) { out = { ...out }; delete out.ends; }
    fitted.set(l, out);
    return out;
  };
  const longest = p => { let b = 0; for (let i = 1; i < p.length - 1; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > Math.hypot(p[b + 1][0] - p[b][0], p[b + 1][1] - p[b][1])) b = i; return b; };
  const steps = [];
  // a numbered step marker (badge) on the longest segment of a drawn path (z: above the floor, or the given height)
  const stepOn = (p, lo, text, z = 1.4) => {
    if (lo.step == null || lo.step === false) return;
    const st = isObj(lo.step) ? lo.step : { n: lo.step }, b = longest(p), a = p[b], c = p[b + 1], k = num(st.at) ? st.at : 0.5;
    steps.push({ use: 'badge', at: [r2(a[0] + (c[0] - a[0]) * k), r2(a[1] + (c[1] - a[1]) * k), z], n: String(st.n ?? steps.length + 1), legend: st.text ?? text });
  };
  // a line between two devices on the same platform (or level) lies on it; a line from the floor to a device on a
  // platform stops at the platform's edge, a beam climbs onto it with a short ramp (beams take heights per point)
  const onOf = (a, b) => (onPlat[a] && onPlat[a] === onPlat[b] ? { on: onPlat[a] } : floorOf[a] && floorOf[a] === floorOf[b] ? { on: floorOf[a] } : {});
  const platEnds = (p, a, b, beam) => {
    if (onOf(a, b).on || !(onPlat[a] || onPlat[b]) || p.length < 2) return p;
    let q = p.map(v => [v[0], v[1], v[2] ?? 0]);
    const end = (pts, id) => {
      if (!onPlat[id]) return pts;
      const k = platPad[onPlat[id]], hh = platH[onPlat[id]], [e, n] = pts, L = Math.hypot(n[0] - e[0], n[1] - e[1]);
      if (L < k + (beam ? 0.8 : 0.1)) return pts;
      const at = t => [r2(e[0] + (n[0] - e[0]) * t / L), r2(e[1] + (n[1] - e[1]) * t / L)];
      return beam ? [[e[0], e[1], hh], [...at(k), hh], [...at(k + 0.7), 0], ...pts.slice(1)] : [[...at(k), 0], ...pts.slice(1)];
    };
    q = end(q, a); q = end(q.reverse(), b).reverse();
    return beam ? q : q.map(v => [v[0], v[1]]);
  };
  const beamOf = (type, p, lo, text, ends = []) => ({ use: 'beam', path: p, z: 0.05, ...onOf(...ends), colors: beamColors(M.linkTypes[type]?.color), label: lo.label ? { text: lo.label, at: num(lo.labelAt) ? lo.labelAt : 0.5 } : [],
    legend: lo.step != null && lo.step !== false ? false : lo.legend ?? text ?? false, ...(num(lo.width) ? { width: lo.width } : {}) });
  // a link between two floors: on the floor to the riser of the upper level, up, and on to the device there
  const risers = {};
  const levelPath = (ia, ib) => {
    const [lo, hi] = floorOf[ib] ? [ia, ib] : [ib, ia], lid = floorOf[hi], lv = levelNodes.find(n => n.id === lid);
    if (!risers[lid]) { risers[lid] = [r2(lv.at[0] + lv.size[0] - 2.4), r2(lv.at[1] + lv.size[1] - 2.2)]; nodes.push({ use: 'level', riser: { at: risers[lid], from: floorOf[lo] ?? 'ground', to: lid } }); }
    const rc = [risers[lid][0] + 0.7, risers[lid][1] + 0.7], A = rect[lo], B = rect[hi], lvA = floorOf[lo] ?? 0;
    const a = edgePt(A, rc), b = edgePt(B, rc);
    const p = [[...a, lvA], [rc[0], a[1], lvA], [...rc, lvA], [...rc, lid], [rc[0], b[1], lid], [...b, lid]].filter((q, i, s) => !i || q[0] !== s[i - 1][0] || q[1] !== s[i - 1][1] || q[2] !== s[i - 1][2]);
    return lo === ia ? p : p.reverse();
  };
  const lines = [], linkPaths = [], linkRep = {};
  const keyOf = l => { const [a, b] = linkEnds(l); return `${a}>${b}#${l.type}`; };
  // links to single members of the same clusters (one type) are one bundle in 3D: the first one is drawn with as many lines
  const bundleKey = l => `${[l.from, l.to].sort().join('|')}#${l.type}`, bundle = {};
  for (const l of M.links) if ((l.fromMember || l.toMember) && !insideCluster(l)) (bundle[bundleKey(l)] ??= []).push(l);
  // a link between two members of a cluster: a short line between the boxes (not neighbours: round their front)
  const insideLine = l => {
    const lo = L3.link(l), text = lo.label ?? l.label ?? M.linkTypes[l.type]?.legend, n = cables(l);
    if (lo.style === 'hidden') { linkRep[keyOf(l)] = { kind: 'link', style: 'hidden' }; return; }
    if (stackedOf(M.byId[l.from])) { linkRep[keyOf(l)] = { kind: 'link', style: 'hidden' }; warn(`the link ${linkEnds(l).join(' - ')} is not drawn in 3D: its device group is stacked ("stack": "up"); take that out or use "row"`); return; }
    const A = boxOf[l.fromMember], B = boxOf[l.toMember], ms = M.byId[l.from].members, near = Math.abs(ms.findIndex(m => m.id === l.fromMember) - ms.findIndex(m => m.id === l.toMember)) === 1;
    const alongX = Math.abs(A.x - B.x) > Math.abs(A.y - B.y), [p, q] = (alongX ? A.x < B.x : A.y < B.y) ? [A, B] : [B, A];
    // several links of the same pair lie side by side
    const same = M.links.filter(x => insideCluster(x) && x.from === l.from && [x.fromMember, x.toMember].sort().join() === [l.fromMember, l.toMember].sort().join()), off = (same.indexOf(l) - (same.length - 1) / 2) * 1.4;
    const path = (alongX
      ? near ? [[p.x + p.w, p.y + p.d / 2 + off], [q.x, p.y + p.d / 2 + off]] : [[p.x + p.w / 2, p.y + p.d], [p.x + p.w / 2, p.y + p.d + 1.2], [q.x + q.w / 2, q.y + q.d + 1.2], [q.x + q.w / 2, q.y + q.d]]
      : near ? [[p.x + p.w / 2 + off, p.y + p.d], [p.x + p.w / 2 + off, q.y]] : [[p.x + p.w, p.y + p.d / 2], [p.x + p.w + 1.2, p.y + p.d / 2], [q.x + q.w + 1.2, q.y + q.d / 2], [q.x + q.w, q.y + q.d / 2]]).map(v => v.map(r2));
    const on = onPlat[l.from] ? { on: onPlat[l.from] } : floorOf[l.from] ? { on: floorOf[l.from] } : {};
    if (lo.style === 'beam') lines.push(ref({ ...beamOf(l.type, path, lo, text), ...on }, l, 'link'));
    else for (let i = 0; i < (near ? n : 1); i++) {   // parallel lines straight beside each other
      const d = r2((i - (n - 1) / 2) * 0.6);
      lines.push(ref({ use: 'line', type: l.type, path: near ? path.map(([x, y]) => (alongX ? [x, r2(y + d)] : [r2(x + d), y])) : path, width: num(lo.width) ? lo.width : 3, ...on }, l, 'link'));
    }
    stepOn(path, lo, text, 1.4);
    linkPaths.push({ from: l.from, to: l.to, path }); linkRep[keyOf(l)] = { kind: 'link', style: lo.style === 'beam' ? 'beam' : 'line', path };
  };
  // (relations drawn as a beam or a line are planned with the links, so they get ports of their own and keep off them)
  const planned = l => { const lo = fitLink(l), b = bundle[bundleKey(l)]; return !insideCluster(l) && !((l.fromMember || l.toMember) && b && b[0] !== l) && rect[l.from] && rect[l.to] && !lo.via && !lo.start && !lo.end && (rect[l.from].point || rect[l.to].point || (floorOf[l.from] ?? null) === (floorOf[l.to] ?? null)); };
  if (SR) SR.plan([...M.links.filter(l => L3.link(l).style !== 'hidden'), ...M.relations.filter(r => ['beam', 'line'].includes(L3.link(r).style))].filter(planned)
    .map(l => (rect[l.from].point ? { a: l.to, b: l.from } : { a: l.from, b: l.to })));
  for (const l of M.links) {
    if (!rect[l.from] || !rect[l.to]) continue;
    if (insideCluster(l)) { insideLine(l); continue; }
    const set = l.fromMember || l.toMember ? bundle[bundleKey(l)] : null;
    if (set && set[0] !== l) { linkRep[keyOf(l)] = { kind: 'link', style: 'bundle', with: keyOf(set[0]) }; continue; }
    const A = M.byId[l.from], B = M.byId[l.to], lo = fitLink(l);
    if (lo.style === 'hidden') { linkRep[keyOf(l)] = { kind: 'link', style: 'hidden' }; continue; }
    const n = set ? Math.min(6, set.reduce((a, x) => a + cables(x), 0)) : Math.max(A.members.length, B.members.length);
    const fan = n > 1 && (set || netRow(A) || netRow(B));
    const [ia, ib] = rect[l.from].point ? [l.to, l.from] : [l.from, l.to];
    const text = lo.label ?? l.label ?? M.linkTypes[l.type]?.legend;
    if ((floorOf[ia] ?? null) !== (floorOf[ib] ?? null) && !rect[ib].point) {
      const p = levelPath(ia, ib);
      lines.push(ref(beamOf(l.type, p, { legend: false, ...lo }, text), l, 'link'));
      linkPaths.push({ from: l.from, to: l.to, path: p }); linkRep[keyOf(l)] = { kind: 'link', style: 'beam', path: p };
      stepOn(p, lo, text, r2((floorOf[ib] ? levelNodes.find(x => x.id === floorOf[ib]).z : 0) + 1.4));
      continue;
    }
    if (lo.via || lo.style || lo.step != null || lo.start || lo.end) {
      const p = Array.isArray(lo.via) && lo.via.length && lo.via.every(pt2) ? viaPath(ia, ib, lo.via) : route(ia, ib, lo);
      if (lo.via) for (let i = 0; i < p.length - 1; i++) drawn.push([p[i], p[i + 1]]);
      const asBeam = lo.style === 'beam' || (l.type === 'vpn' && lo.style !== 'line');
      lines.push(ref(asBeam ? beamOf(l.type, platEnds(p, ia, ib, true), { ...lo, ...(l.type === 'vpn' && lo.style !== 'beam' ? { legend: false } : {}) }, text, [ia, ib]) : { use: 'line', type: l.type, path: platEnds(p, ia, ib, false), width: num(lo.width) ? lo.width : 3, ...(fan ? { bond: n } : {}), ...onOf(ia, ib) }, l, 'link'));
      if (l.type === 'vpn' && lo.style !== 'line') lines.push(ref(tube(p[longest(p)], p[longest(p) + 1], l, 0.22), l, 'link'));
      stepOn(p, lo, text, floorOf[ia] ? r2(levelNodes.find(x => x.id === floorOf[ia]).z + 1.4) : 1.4);
      linkPaths.push({ from: l.from, to: l.to, path: p }); linkRep[keyOf(l)] = { kind: 'link', style: asBeam ? 'beam' : 'line', path: p };
      continue;
    }
    if (l.type === 'vpn') {
      let p;
      const sa = M.sites.findIndex(s => s.id === A.site), sb = M.sites.findIndex(s => s.id === B.site);
      if (mirror && sa >= 0 && sb >= 0 && sa !== sb) {
        // between the mirrored halves: right face of the left one to the front face of the right one, a horizontal
        // line on screen across the middle
        const [Lr, Rr] = sa === 0 ? [rect[ia], rect[ib]] : [rect[ib], rect[ia]];
        p = [[r2(Lr.x + Lr.w), r2(Lr.y + Lr.d / 2)], [r2(Rr.x + Rr.w / 2), r2(Rr.y + Rr.d)]];
      } else if (rect[ia] && rect[ib] && !rect[ib].point && Math.abs((rect[ia].y + rect[ia].d / 2) - (rect[ib].y + rect[ib].d / 2)) < 0.01
        && !(SR && hits([[Math.min(rect[ia].x, rect[ib].x) + 0.5, rect[ia].y + rect[ia].d / 2], [Math.max(rect[ia].x, rect[ib].x) + 0.5, rect[ia].y + rect[ia].d / 2]], [ia, ib]) >= 100)) {
        // same row (firewalls of neighbouring sites on the back edge): straight between the facing sides
        const [Lr, Rr] = rect[ia].x < rect[ib].x ? [rect[ia], rect[ib]] : [rect[ib], rect[ia]], cy = r2(Lr.y + Lr.d / 2);
        p = [[r2(Lr.x + Lr.w), cy], [r2(Rr.x), cy]];
      } else p = route(ia, ib);
      // the VPN is a beam (thin lines are not lifted into a tube) running through a glass tube on its longest segment
      lines.push(ref({ use: 'beam', type: 'vpn', path: p, legend: false, label: [] }, l, 'link'));
      let best = 0;
      for (let i = 1; i < p.length - 1; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > Math.hypot(p[best + 1][0] - p[best][0], p[best + 1][1] - p[best][1])) best = i;
      lines.push(ref(tube(p[best], p[best + 1], l, 0.22), l, 'link'));
      linkPaths.push({ from: l.from, to: l.to, path: p }); linkRep[keyOf(l)] = { kind: 'link', style: 'beam', path: p };
      continue;
    }
    const p = route(ia, ib);
    lines.push(ref({ use: 'line', type: l.type, path: platEnds(p, ia, ib, false), width: 3, ...(fan ? { bond: n } : {}), ...onOf(ia, ib) }, l, 'link'));
    linkPaths.push({ from: l.from, to: l.to, path: p }); linkRep[keyOf(l)] = { kind: 'link', style: 'line', path: p };
  }
  // relations: relation arcs between the blocks (label at the apex), in the colour of the relation type; an arc that
  // would cross a device on screen gets a height that crosses fewer
  const top = id => { const d = M.byId[id]; return stackedOf(d) ? d.members.at(-1).id : d.members[0].id; };
  const arcs = [], arcLabels = [], relPaths = [];   // relPaths: relations drawn as beam / line, for decorations (an air gap on the copy)
  for (const rel of M.relations.filter(r => rect[r.from] && rect[r.to])) {
    const lo = fitLink(rel), text = lo.label ?? rel.label ?? tr(M.language)(rel.type);
    if (lo.style === 'hidden') { linkRep[keyOf(rel)] = { kind: 'relation', style: 'hidden' }; continue; }
    if (lo.style === 'beam' || lo.style === 'line') {
      const p = Array.isArray(lo.via) && lo.via.length && lo.via.every(pt2) ? viaPath(rel.from, rel.to, lo.via) : route(rel.from, rel.to, lo);
      if (lo.style === 'beam') lines.push(ref(beamOf(rel.type, platEnds(p, rel.from, rel.to, true), lo, text, [rel.from, rel.to]), rel, 'relation'));
      else lines.push(ref({ use: 'line', path: platEnds(p, rel.from, rel.to, false), stroke: M.linkTypes[rel.type]?.color ?? '#3CC98A', width: num(lo.width) ? lo.width : 3, ...(rel.dash ? { dash: rel.dash } : {}), ...onOf(rel.from, rel.to) }, rel, 'relation'));
      relPaths.push({ from: rel.from, to: rel.to, path: p });
      stepOn(p, lo, text);
      linkRep[keyOf(rel)] = { kind: 'relation', style: lo.style, path: p };
      continue;
    }
    const ta = boxOf[top(rel.from)], tb = boxOf[top(rel.to)], ends = [ta, tb].map(b => b && [b.x + b.w / 2, b.y + b.d / 2, b.z + b.h]);
    const skip = new Set([...M.byId[rel.from].members, ...M.byId[rel.to].members].map(m => m.id));
    const ah = ends[0] && ends[1] ? arcHeight(ends[0], ends[1], Object.entries(boxOf).filter(([id]) => !skip.has(id)).map(([, b]) => b), arcLabels, text) : null;
    if (ah) arcLabels.push(ah.label);
    const H = lo.height ?? ah?.height ?? null;
    arcs.push(ref({ use: 'arc', from: top(rel.from), to: top(rel.to), label: text,
      color: M.linkTypes[rel.type]?.color ?? '#3CC98A', heads: rel.both ? 'both' : 'end', ...(rel.dash ? { dash: rel.dash } : {}), ...(H != null ? { height: H } : {}) }, rel, 'relation'));
    stepOn([rect[rel.from], rect[rel.to]].map(r => [r.x + r.w / 2, r.y + r.d / 2]), lo, text);
    linkRep[keyOf(rel)] = { kind: 'relation', style: 'arc', ...(H != null ? { height: H } : {}) };
  }
  // decorations: free nodes of the layer, anchored to the blocks and site zones placed above
  const rects = {};
  for (const [id, r] of Object.entries(rect)) rects[id] = { ...r, ...(rep.devices[id]?.on && !floorOf[id] ? { z: (r.z ?? 0) + (platH[rep.devices[id].on] ?? 0) } : {}) };
  const deco = decorationNodes(L3.decorations, { rect: rects, zone: zones, memberOf: L3.memberOf, paths: [...linkPaths, ...relPaths], warn });
  // a block standing outside its site's zone (an own "zone" that no longer fits, a moved site whose zone stayed)
  const inPoly = (poly, q) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (const [id, v] of Object.entries(rep.devices)) if (v.site && zones[v.site] && !v.level && !inPoly(zones[v.site], [(v.box[0] + v.box[2]) / 2, (v.box[1] + v.box[3]) / 2]))
    warn(`3D layout: "${id}" stands outside the zone of site "${v.site}" (move it back, or fix the site's "zone": a site's "move" does not shift an own "zone")`);
  // the legend corners, best first (an estimate of how much of the card would cover zones or devices); "auto" takes the best
  const lg = style.legend, longText = Math.max(10, ...Object.values(usedTypes(M, M.links)).map(t => String(t.legend ?? '').length), ...steps.map(b => String(b.legend ?? '').length), ...deco.items.map(i => String(i.text).length));
  const rows = Object.keys(usedTypes(M, M.links)).length + steps.length + deco.items.length + new Set(tags.map(t => t.status).filter(Boolean)).size + lines.filter(n => n.use === 'tunnel' || (n.use === 'beam' && n.legend)).length;
  const corners = legendCorners(Object.values(zones), Object.values(boxOf), Math.max(1, rows), { longest: Math.min(40, longText), paths: linkPaths.map(l => l.path) });
  const pos0 = typeof lg === 'string' ? lg : isObj(lg) && lg.position ? lg.position : 'bottom-left', notes = M.legendNotes ?? [];
  // "auto" with the rows of the annotations (the report lists the corners without them, as they are placed afterwards)
  const best = () => (notes.length ? legendCorners(Object.values(zones), Object.values(boxOf), rows + notes.length, { longest: Math.min(40, Math.max(longText, ...notes.map(t => t.length))), paths: linkPaths.map(l => l.path) }) : corners)[0]?.corner ?? 'bottom-left';
  const position = pos0 === 'auto' ? best() : pos0;
  const legend = lg === false ? null : { font: 24, position, title: tr(M.language)('LEGEND'),
    ...(isObj(lg) ? Object.fromEntries(Object.entries(lg).filter(([k]) => k !== 'position')) : {}), ...(deco.items.length ? { items: [...(isObj(lg) && Array.isArray(lg.items) ? lg.items : []), ...deco.items] } : {}) };
  const crop = Array.isArray(style.crop) && style.crop.length === 2 && style.crop.every(pt2) ? { crop: style.crop } : {};
  // the glow strength of the whole picture (isoStyle.glow) over the design's (classic 0.45, hypermodern 1)
  const glowStyle = isoGlowStyle(style.glow);
  const scene = { links: usedTypes(M, M.links), ...(legend ? { legend } : {}), ...(num(style.pad) ? { pad: style.pad } : {}), ...crop, ...(glowStyle ? { components: { glow: glowStyle } } : {}),
    nodes: [...nodes.filter(n => n.use === 'zone' || n.use === 'level'), ...lines, ...nodes.filter(n => n.use !== 'zone' && n.use !== 'level'), ...tags, ...arcs, ...steps, ...deco.nodes] };
  for (const [l, o] of fitted) if (o.stale && linkRep[keyOf(l)]) linkRep[keyOf(l)].stale = true;   // its own route no longer fits
  // the layout report (tools/model.mjs --layout): where everything stands, so a second pass can adjust it
  const devs = Object.entries(rep.devices).filter(([, v]) => !v.cloud);
  const overlaps = [];
  for (let i = 0; i < devs.length; i++) for (let j = i + 1; j < devs.length; j++) {
    const [a, A] = devs[i], [b, B] = devs[j];
    if ((A.on ?? '') !== (B.on ?? '') && (A.level || B.level)) continue;
    if (A.box[0] < B.box[2] - 0.01 && B.box[0] < A.box[2] - 0.01 && A.box[1] < B.box[3] - 0.01 && B.box[1] < A.box[3] - 0.01 && A.at[2] < B.top - 0.01 && B.at[2] < A.top - 0.01) overlaps.push([a, b]);
  }
  const allBoxes = [...Object.values(rep.devices).map(v => v.box), ...Object.values(rep.sites).map(v => v.box)];
  const report = { unit: 40, axes: 'x: right (to the lower right), y: front (to the lower left), z: up; grid units',
    // the arrangement style used (automatic: the model names none, so the default) and the link routing
    arrangement: { style: ARR, automatic: !arrangementOf(style), routing: SR ? 'straight' : 'classic' },
    picture: { box: allBoxes.length ? [Math.min(...allBoxes.map(b => b[0])), Math.min(...allBoxes.map(b => b[1])), Math.max(...allBoxes.map(b => b[2])), Math.max(...allBoxes.map(b => b[3]))].map(r2) : null, legend: legend?.position ?? null, legendCorners: Object.fromEntries(corners.map(c => [c.corner, c.covered])) },
    devices: rep.devices, sites: rep.sites, links: linkRep, overlaps, warnings };
  ISO_INFO.set(scene, { report, warnings });
  return scene;
}

// ======================================================================================================
// Rack: one or more cabinets per site ("racks": n or a list of named racks). Zone "top" packs downwards from the top
// unit (patch, firewall, switch, servers), zone "bottom" upwards from U1 (UPS, tape, backup, storage: heavy at the
// bottom); free units stay in the middle. A device goes into the rack it is pinned to ("rack": n | "name" on the
// device, or { rack } in layout.rack), else the site's default rack; when that is full, into the next one.
// layout.rack: { id: u | [rack, u] | { rack, u? } } fixes a unit.
// ======================================================================================================
// the racks of a site in order: { name, units, title, default, fill? }; an empty list counts as one rack
const RACK_FILL = ['blank', 'empty'];
export const siteRacks = site => {
  const units = site.rack?.units ?? 42, given = Array.isArray(site.racks) && site.racks.length ? site.racks : null;
  const list = given ?? Array.from({ length: Math.max(1, Math.min(8, Math.round(+site.racks || 1))) }, () => ({}));
  const def = Math.max(0, list.findIndex(r => r && r.default));
  return list.map((r, i) => {
    const name = r?.name != null && String(r.name).trim() ? String(r.name).trim() : `Rack ${i + 1}`;
    const fill = r?.fill ?? site.rack?.fill;
    if (fill != null && !RACK_FILL.includes(fill)) throw new Error(`rack ${site.id}: ${name} has the unknown fill "${fill}" (${RACK_FILL.join(', ')})`);
    return { name, units: r?.units ?? units, title: r?.title ?? (i === 0 ? site.rack?.title : undefined) ?? `${site.name} · ${name}`, default: i === def, ...(fill != null ? { fill } : {}) };
  });
};
// a rack reference (device "rack", layout.rack) -> index into siteRacks(site): a 1-based number or a rack name
// (exact, then ignoring case; a name that is a number counts as the index when no rack has that name)
export const rackIndex = (defs, v) => {
  if (v == null || v === '' || v === true) return defs.findIndex(r => r.default);
  if (typeof v === 'number') return Number.isInteger(v) && v >= 1 && v <= defs.length ? v - 1 : -1;
  const s = String(v).trim(), low = s.toLowerCase();
  let i = defs.findIndex(r => r.name === s);
  if (i < 0) i = defs.findIndex(r => r.name.toLowerCase() === low);
  if (i < 0 && /^\d+$/.test(s)) i = +s >= 1 && +s <= defs.length ? +s - 1 : -1;
  return i;
};
// layout.rack entry -> { rack (1-based) | undefined, u | undefined }
const rackOver = v => (v == null ? {} : typeof v === 'number' ? { u: v } : Array.isArray(v) ? { rack: v[0], u: v[1] } : { rack: v.rack, u: v.u });
export function toSiteRacks(M) {
  const over = M.layout.rack ?? {};
  return M.sites.map(site => {
    const defs = siteRacks(site), n = defs.length;
    const dup = defs.find((r, i) => defs.findIndex(q => q.name.toLowerCase() === r.name.toLowerCase()) !== i);
    if (dup) throw new Error(`rack ${site.id}: two racks named "${dup.name}"`);
    const racks = defs.map(d => ({ ...d, used: new Array(d.units + 2).fill(false), items: [], cur: { top: d.units, bottom: 1 }, prev: { top: null, bottom: null } }));
    const take = (R, u, h) => { for (let k = u; k < u + h; k++) { if (k < 1 || k > R.units || R.used[k]) return false; } for (let k = u; k < u + h; k++) R.used[k] = true; return true; };
    const devs = M.devices.filter(d => d.site === site.id && d.views.includes('rack') && d.t.rack)
      .flatMap(d => d.members.map(m => ({ d, m, use: d.u && d.t.rack === 'ups-2u' ? `ups-${d.u}u` : d.t.rack, ...rackOver(over[m.id]) })));
    const pdus = defs.map(() => []);   // the vertical PDUs of each rack
    const feedOf = list => (list.filter(f => f === 'A').length > list.filter(f => f === 'B').length ? 'B' : 'A');
    for (const x of devs) {
      x.h = x.d.u && !String(x.use).startsWith('ups') ? x.d.u : UNITS[x.use] ?? 1;
      const ref = x.rack ?? (typeof x.d.rack === 'number' || typeof x.d.rack === 'string' ? x.d.rack : undefined), want = rackIndex(defs, ref);
      if (want < 0) throw new Error(`rack ${site.id}: ${x.m.id} wants rack ${typeof ref === 'string' ? `"${ref}"` : ref}, the site has ${n === 1 ? 'one' : n} (${defs.map(r => r.name).join(', ')})`);
      x.want = want;
      if (x.d.type === 'pdu') x.feed = x.m.feed ?? x.d.feed;
    }
    const power = x => { const p = powerOf(x.d, x.m), w = wattsOf(x.d, x.m); return { ...(w ? { watts: w } : {}), ...(p ? { power: p } : {}) }; };
    // PDUs: the feed that is given, else the one the rack has fewer of; a vertical one takes no unit
    for (const x of devs) {
      const want = x.want;
      if (x.d.type === 'pdu') { x.feed ??= feedOf(devs.filter(y => y !== x && y.feed && y.want === want).map(y => y.feed)); x.done = !x.d.u; if (x.done) { x.u = null; const io = ioOf(x.d, x.m); pdus[want].push({ id: x.m.id, label: x.m.label, feed: x.feed, ...(io !== undefined ? { io } : {}), ...power(x) }); } }
    }
    // docked VMs on a rack item: "· n VMs" after its sub (the VMs of a cluster: on its first member)
    const vmsOn = x => (M.docks?.get(x.d.id) ?? []).filter(v => (v.on ?? x.d.members[0].id) === x.m.id).length;
    const subOf = x => { const s0 = x.d.sub || ((x.d.t.generic ? x.d.role : null) ?? x.d.t.role), k = vmsOn(x); return k ? `${s0} · ${k} VM${k === 1 ? '' : 's'}` : s0; };
    const hardware = x => { const io = ioOf(x.d, x.m), mount = x.m.mount ?? x.d.mount; return { ...(io !== undefined ? { io } : {}), ...(mount ? { mount } : {}), ...(x.feed ? { feed: x.feed } : {}), ...power(x) }; };
    const item = (x, u) => ({ id: x.m.id, u, use: x.use, label: x.m.label, sub: subOf(x), ...(x.h !== UNITS[x.use] ? { height: x.h } : {}),
      ...(x.d.t.generic ? { color: x.d.color, ...(x.d.icon ? { icon: x.d.icon } : {}) } : {}),
      ...hardware(x),
      ...(['patch', 'ups', 'pdu'].includes(x.d.type) ? {} : { status: 'active' }), ...frontOf(x.d.asset && !libRef(x.d.asset) ? { brand: x.d.brand } : x.d) });
    // fixed units first
    for (const x of devs) if (x.u != null && !x.done) {
      const R = racks[x.want];
      if (!take(R, x.u, x.h)) throw new Error(`rack ${site.id}${n > 1 ? `/${x.want + 1}` : ''}: ${x.m.id} at U${x.u} collides or overhangs`);
      R.items.push(item(x, x.u)); x.done = true;
    }
    const sorted = devs.filter(x => !x.done).sort((a, b) => a.d.t.order - b.d.t.order);
    // top zone: from the top, one free unit between different tiers (cable management); bottom zone: from U1 upwards,
    // reversed order (UPS lowest). The preferred cabinet first, then the following ones, then the ones before.
    const place = (x, zone) => {
      for (const ri of [...Array(n).keys()].map(i => (x.want + i) % n)) {
        const R = racks[ri], h = x.h;
        let cur = R.cur[zone];
        if (R.prev[zone] != null && R.prev[zone] !== x.d.t.order) cur += zone === 'top' ? -1 : 1;
        let u = zone === 'top' ? cur - h + 1 : cur;
        if (zone === 'top') while (u >= 1 && !take(R, u, h)) u--;
        else while (u + h - 1 <= R.units && !take(R, u, h)) u++;
        if (zone === 'top' ? u < 1 : u + h - 1 > R.units) continue;
        R.items.push(item(x, u)); R.cur[zone] = zone === 'top' ? u - 1 : u + h; R.prev[zone] = x.d.t.order;
        return;
      }
      throw new Error(`rack ${site.id}: no room for ${x.m.id}`);
    };
    for (const x of sorted.filter(x => x.d.t.zone === 'top')) place(x, 'top');
    for (const x of sorted.filter(x => x.d.t.zone === 'bottom').reverse()) place(x, 'bottom');
    return racks.map((R, ri) => ({ title: R.title, units: R.units, ...(R.fill != null ? { fill: R.fill } : {}), ...(pdus[ri].length ? { pdus: pdus[ri] } : {}), items: R.items.sort((a, b) => b.u - a.u) }));
  });
}
// all cabinets side by side, site after site
export const toRacks = M => toSiteRacks(M).flat();
// the rack scenes of a model: one per site (rack-<site>) and all of them (racks); "rackSides" adds the rears (-rear) or
// front beside rear (-both). per: toSiteRacks(M)
export function rackScenes(M, per) {
  const show = M.rackShow ? { rackShow: M.rackShow } : {};
  if (M.rackShow?.totals) per = per.map((l, i) => { const defs = siteRacks(M.sites[i]); return l.map((r, k) => ({ ...r, name: defs[k].name })); });   // the heading of the box
  const out = {}, add = (end, side) => {
    per.forEach((r, i) => { out[`rack-${M.sites[i].id}${end}`] = { view: 'rack', ...side, ...show, racks: r }; });
    out[`racks${end}`] = { view: 'rack', ...side, ...show, racks: per.flat() };
  };
  add('', {});
  if (M.rackSides && M.rackSides !== 'front') add(`-${M.rackSides}`, { side: M.rackSides });
  return out;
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
      if (a.type === 'text') nodes.push({ kind: 'text', id: id(a), at: [a.at[0], a.at[1], 0], dir: [1, -1], mode: 'upright', value: a.text ?? '', size: a.size ?? 0.6, color: a.color ?? '$text', weight: 600 });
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

// all scenes of a model: 2d and iso (with annotations), one rack scene per site (its cabinets) and all racks side by
// side; marks: the anchored annotations placed per view (tools/marks.mjs), scope: what each view leaves out and why
// "views" on the model: the views to generate ("2d", "iso", "racks"; default all three), e.g. ["iso"] for a model that
// is drawn in 3D only. layoutIssues: overrides of the 3D layer that no longer apply; iso: the 3D layout report and the
// layer's warnings (tools/iso-layer.mjs, ISO_INFO)
export const MODEL_VIEWS = ['2d', 'iso', 'racks'];
export function generate(input) {
  const M = normalise(input), m = input.model ?? input, notes = m.annotations ?? {};
  const views = Array.isArray(m.views) && m.views.some(v => MODEL_VIEWS.includes(v)) ? m.views : MODEL_VIEWS;
  const iso0 = views.includes('iso') ? toIso(M) : null, info = iso0 ? ISO_INFO.get(iso0) : null;
  const per = views.includes('racks') ? toSiteRacks(M) : null;
  const scenes = {
    ...(views.includes('2d') ? { '2d': annotate(to2d(M), notes['2d'], '2d') } : {}), ...(iso0 ? { iso: annotate(iso0, notes.iso, 'iso') } : {}),
    ...(per ? rackScenes(M, per) : {}),
  };
  // anchored annotations: nothing is added to a model without "annotations.shared" (or anchored "annotations.iso" entries)
  const marks = applyMarks(scenes, M, m, MODEL_REFS);
  withLook(scenes, M.look);
  // the totals of the racks (engine/power.mjs), only for a model that says anything about power
  const racks = per ?? attempt(() => toSiteRacks(M)), bad = racks instanceof Error, power = hasPower(M);
  return { M, scenes, marks, scope: renderScope(input, M, marks), layoutIssues: isoLayoutIssues(M), iso: info ?? { report: null, warnings: [] }, per: bad ? null : racks,
    ...(power && !bad ? { loads: modelLoads(M, racks) } : {}), ...(power && bad ? { loadsError: racks.message } : {}) };
}
const attempt = f => { try { return f(); } catch (e) { return e; } };

// the warnings of the 3D layer for the CLIs: overrides that no longer apply, then what toIso skipped (a decoration
// whose anchor is gone is named once)
export function layerWarnings(g) {
  const gone = new Set(g.layoutIssues.filter(i => i.kind === 'decoration').map(i => `3D decoration "${i.key}":`));
  return [...g.layoutIssues.map(i => i.text), ...(g.iso?.warnings ?? []).filter(w => ![...gone].some(p => w.startsWith(p))), ...(g.loadsError ? [`no totals of power: ${g.loadsError}`] : [])];
}
// what a person would see in the pictures of a model, for agents that cannot look at them: { "2d": [...], iso: [...] }
// (only views with findings; engine/check2d.mjs; 3D: overlapping blocks and lines through a block they do not end at);
// power: what does not fit together in the racks (supplies, limits of PDUs and UPS, outlets), from given values only
export function layoutChecks(g) {
  const out = {}, s = g.scenes['2d'], R = g.iso?.report;
  if (s) { try { const r = check2d(build(s, { geometry: true }).geometry); if (r.length) out['2d'] = r; } catch { /* a front that is not here: render says so */ } }
  if (R) {
    const r = R.overlaps.map(([a, b]) => ({ kind: 'overlap', ids: [a, b], text: `"${a}" and "${b}" lie on each other`, at: R.devices[a].at.slice(0, 2) }));
    const top = id => (R.devices[id] ? id : g.M.devices.find(d => d.members.some(m => m.id === id))?.id), done = new Set();
    for (const [k, l] of Object.entries(R.links)) {
      if (l.kind !== 'link' || l.style !== 'line' || !l.path) continue;
      const ends = k.replace(/#.*$/, '').split('>').map(top);
      for (const [id, d] of Object.entries(R.devices)) {
        if (d.cloud || d.level || ends.includes(id) || d.at[2] > 0.5 || ends.some(e => R.devices[e]?.level)) continue;
        const [x0, y0, x1, y1] = d.box;
        const hit = l.path.slice(1).some((p, i) => { const q = l.path[i], w = Math.min(Math.max(p[0], q[0]), x1 - 0.2) - Math.max(Math.min(p[0], q[0]), x0 + 0.2), h = Math.min(Math.max(p[1], q[1]), y1 - 0.2) - Math.max(Math.min(p[1], q[1]), y0 + 0.2); return w >= 0 && h >= 0 && w + h > 1; });
        const text = `the line ${ends.join(' -> ')} runs under "${id}"`;
        if (hit && !done.has(text)) { done.add(text); r.push({ kind: 'through', ids: [...ends, id], text, at: d.at.slice(0, 2) }); }
      }
    }
    if (r.length) out.iso = r;
  }
  if (g.loads) { const r = modelFindings(g.M, g.per); if (r.length) out.power = r; }
  return out;
}
// the layout report as a file: one line per device, site and link
export const layoutJSON = r => `{\n${Object.entries(r).map(([k, v]) => (['devices', 'sites', 'links'].includes(k) && Object.keys(v).length
  ? ` "${k}": {\n${Object.entries(v).map(([id, x]) => `  ${JSON.stringify(id)}: ${JSON.stringify(x)}`).join(',\n')}\n }` : ` "${k}": ${JSON.stringify(v)}`)).join(',\n')}\n}\n`;
// a short line about the layout report: arrangement and routing, devices, sites, overlapping blocks
export const layoutSummary = r => `3D layout (${r.arrangement ? `${r.arrangement.style}${r.arrangement.automatic ? ', automatic' : ''}, ${r.arrangement.routing} links` : 'flow'}): ${Object.keys(r.devices).length} devices, ${Object.keys(r.sites).length} sites${r.overlaps.length ? `, overlapping: ${r.overlaps.map(p => p.join(' + ')).join(', ')}` : ', no overlaps'}`;

// "library" in a model (a folder relative to the model file, e.g. the <stem>.assets/ that the extract step of a
// whiteboard page writes for its own images): every scene gets it as its asset library (absolute path)
export function withLibrary(scenes, input, file) {
  const lib = (input.model ?? input).library;
  if (typeof lib === 'string' && lib) for (const s of Object.values(scenes)) s.library = path.resolve(path.dirname(path.resolve(file)), lib);
  return scenes;
}

// ---------- CLI ----------
// (compared with ROOT, not the module URL, so the module also goes into the bundles of tools/bundler.mjs, where the
// CLI never runs; process may be a stand-in without argv there)
//   --json: one JSON line { ok, out, scenes, leftOut: { "2d", iso, racks }, warnings, checks } instead of the text lines
//           (checks: overlaps, lines through devices, labels on each other: layoutChecks)
//           (leftOut: what each view leaves out and why, tools/marks.mjs renderScope)
//   --layout: also the 3D layout report (<out>/iso-layout.json, and "layout" in the JSON line): per device its place,
//             box size, footprint and top; per site its zone; per link its path; overlapping blocks (docs/iso-layer.md)
//   --views 2d,iso,racks: only these views (as "views" in the model)
//   --rack-sides front|rear|both: also the racks from the rear, or front beside rear (as "rackSides" in the model)
//   --rack-show totals,watts,no-pdus,no-feeds: what the rack pictures show (on top of "rackShow" in the model)
//   --inventory csv|md|csv,md: the table of the devices as <out>/inventory.csv, .md; with --audience intern also where the
//           values come from. "loads" in the JSON line: the totals per site and rack (a model with power data)
//   --include <ref,…>: "include anyway" (device ids switched on in every view, note:<id> annotations in every view)
if (process.argv?.[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'tools', 'model.mjs')) {
  const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
  const file = args.find((a, i) => !a.startsWith('--') && !['--out', '--scale', '--audience', '--include', '--views', '--rack-sides', '--rack-show', '--inventory', '--language'].includes(args[i - 1]));
  if (!file) { console.error('usage: node tools/model.mjs <model.json> [--out <dir>] [--render] [--scale N] [--audience intern|extern] [--language en|de] [--include <ref,…>] [--views 2d,iso,racks] [--rack-sides front|rear|both] [--rack-show totals,watts] [--inventory csv|md] [--layout] [--json]'); process.exit(1); }
  const json = args.includes('--json'), log = json ? () => {} : console.log;
  const inc = withIncluded(JSON.parse(fs.readFileSync(file, 'utf8')), opt('--include') ? opt('--include').split(',').filter(Boolean) : []);
  const input = inc.input;
  if (opt('--views')) (input.model ?? input).views = opt('--views').split(',').filter(Boolean);
  if (opt('--language')) (input.model ?? input).language = opt('--language');
  if (opt('--rack-sides')) (input.model ?? input).rackSides = opt('--rack-sides');
  if (opt('--rack-show')) (input.model ?? input).rackShow = rackShowOption(opt('--rack-show'), (input.model ?? input).rackShow);
  const g = generate(input), { scenes, marks, scope } = g;
  withLibrary(scenes, input, file);
  const out = path.resolve(opt('--out') ?? path.join(path.dirname(file), 'out', path.basename(file).replace(/(\.model)?\.json$/, '')));
  fs.mkdirSync(out, { recursive: true });
  for (const [name, s] of Object.entries(scenes)) fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(s, null, 1) + '\n');
  log(`scenes -> ${out}: ${Object.keys(scenes).join(', ')}`);
  const result = {};
  if (args.includes('--render')) for (const name of Object.keys(scenes)) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'engine/render.mjs'), path.join(out, `${name}.json`), '--out', path.join(out, 'render'), '--scale', opt('--scale') ?? '1', '--json', ...(opt('--audience') ? ['--audience', opt('--audience')] : [])], { encoding: 'utf8' });
    const j = (() => { try { return JSON.parse(r.stdout); } catch { return null; } })();
    result[name] = j?.ok === false ? 'ERROR ' + j.error : r.status ? 'ERROR ' + (r.stderr || r.stdout) : 'ok';
    log(`${name}: ${result[name]}`);
  }
  const warnings = [...new Set(Object.values(marks).flatMap(m => m.warnings)), ...inc.unknown.map(r => `--include ${r}: not in the model`), ...layerWarnings(g)];
  // --layout: the 3D layout report (where every device, site and link stands) as iso-layout.json and in the JSON line
  const report = args.includes('--layout') && g.iso.report;
  if (report) { fs.writeFileSync(path.join(out, 'iso-layout.json'), layoutJSON(report)); log(`${layoutSummary(report)} -> ${path.join(out, 'iso-layout.json')}`); }
  for (const l of scopeLines(scope)) log(l);
  for (const w of warnings) log(`warning: ${w}`);
  const inventory = args.includes('--inventory') ? writeInventory(g, opt('--inventory'), path.join(out, 'inventory'), { source: opt('--audience') === 'intern' }) : null;
  if (inventory) log(`inventory -> ${inventory.join(', ')}`);
  for (const s of g.loads ?? []) for (const [t, l] of [...s.racks.map(r => [r.title, r]), [s.name, s]]) log(`power ${t}: ${loadLines(l).filter(x => x.text).map(x => x.text).join('; ') || 'nothing given'}`);
  const checks = layoutChecks(g);
  for (const [v, list] of Object.entries(checks)) for (const c of list) log(`check ${v}: ${c.text}${c.fix ? ` (free place for "${c.fix.id}": ${JSON.stringify(c.fix.at)})` : ''}`);
  if (json) console.log(JSON.stringify({ ok: !Object.values(result).some(v => v !== 'ok'), out, scenes: args.includes('--render') ? result : Object.keys(scenes), leftOut: scope, warnings, checks, ...(g.loads ? { loads: g.loads } : {}), ...(inventory ? { inventory } : {}), ...(report ? { layout: report } : {}) }));
}

