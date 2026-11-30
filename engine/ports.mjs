// I/O ports of a device, as text: what a model device gives as "ports" and a rack item (scene) as "io".
//   { "<group>": n | "n x speed connector" | "speed connector" | { spec, face, card, slot } | null }
//     "nic1": "2x25G SFP28"       2 ports nic1/1, nic1/2 (a group name that ends in a digit)
//     "lom": "4x1G"               lom1 … lom4 (n = 1: the group name itself)
//     "eth1/1-48": "25G SFP28"    a range: the names as written, the notation of the device details
//     "{a,b}.fc": "4x32G FC"      once per alternative: a.fc1 … b.fc4 (storage controllers)
//     "psu": 2                    a plain number: the count only (power supplies, "bmc": 1, "con": 1)
//     null                        none (a cluster member takes a group of its cluster away)
//   face: "front" | "rear"        the side of the device the group is on (default: portFace below)
//   card: "…", slot: "…" | n      which card the ports are on; groups with the same slot are one card
// Power plugs are the connectors of the power groups: "psu": "2xC14", "in": "CEE 32A 3P" (the inlet of a UPS or a PDU).
// What else a rack picture says about power: loadMax (the load limit of a PDU), rackShowOf (what is switched off).
// Only names and text, no drawing: shared by the generator (tools/model.mjs), the drawing (engine/rear.mjs), the Visio
// and interactive exports and the pages. Presets (nothing given) are assumptions: drawn pale, never checked.

const MAX = 512;   // ports of one device
const obj = v => v != null && typeof v === 'object' && !Array.isArray(v);
// an error about one group; "group" and "why" for pages that show it beside the group (in any language)
const fail = (where, group, why) => { throw Object.assign(new Error(`${where}: port group "${group}": ${why}`), { group, why }); };

// "{a,b}.fc" -> ["a.fc", "b.fc"]
export function portGroups(key, where = 'ports') {
  const bad = why => fail(where, key, why);
  if (!key.trim()) bad('a group needs a name, e.g. "nic1"');
  const m = /^([^{}]*)\{([^{}]*)\}([^{}]*)$/.exec(key);
  if (!m) return /[{}]/.test(key) ? bad('write alternatives as "{a,b}.fc" (one pair of braces)') : [key.trim()];
  const alt = m[2].split(',').map(a => a.trim());
  if (alt.length < 2 || alt.some(a => !a)) bad('write alternatives as "{a,b}.fc"');
  if (new Set(alt).size < alt.length) bad('the same alternative twice');
  return alt.map(a => `${m[1]}${a}${m[3]}`.trim());
}

// the value of a group -> { n (null: not said), speed?, type?, face? }
function readSpec(v, group, where) {
  const bad = why => fail(where, group, why);
  if (obj(v)) {
    const extra = Object.keys(v).filter(k => !['spec', 'face', 'card', 'slot'].includes(k));
    if (extra.length) bad(`unknown key "${extra[0]}" (spec, face, card, slot)`);
    if (v.card != null && typeof v.card !== 'string') bad(`"card" is a text, not ${JSON.stringify(v.card)}`);
    if (v.slot != null && typeof v.slot !== 'string' && !Number.isFinite(v.slot)) bad(`"slot" is a text or a number, not ${JSON.stringify(v.slot)}`);
    if (v.face != null && !['front', 'rear'].includes(v.face)) bad(`"face" is "front" or "rear", not ${JSON.stringify(v.face)}`);
    if (v.spec == null || obj(v.spec)) bad('"spec" is missing, e.g. { "spec": "2x25G SFP28", "face": "front" }');
    return { ...readSpec(v.spec, group, where), ...(v.face ? { face: v.face } : {}), ...(v.card ? { card: v.card } : {}), ...(v.slot != null && v.slot !== '' ? { slot: String(v.slot) } : {}) };
  }
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 ? { n: v } : bad(`${v} is no number of ports`);
  if (typeof v !== 'string' || !v.trim()) bad(`${JSON.stringify(v)} is not understood; give a number or a text such as "2x25G SFP28"`);
  let t = v.trim(), n = null;
  if (/^\d+$/.test(t)) return { n: +t };
  const c = /^(\d+)\s*[x×]\s*(?=\S)/i.exec(t);
  if (c) { n = +c[1]; t = t.slice(c[0].length); }
  const base = /^(\d+(?:\.\d+)?[MGT])BASE-([\w-]+)$/i.exec(t);   // "10GBASE-T"
  if (base) return { n, speed: base[1].toUpperCase(), type: `BASE-${base[2].toUpperCase()}` };
  const sp = /^(\d+(?:\.\d+)?)\s?([MGT])(?:b(?:it)?(?:\/s|ps|E)?|bE)?(?=\s|$)\s*/i.exec(t);
  let speed;
  if (sp) { speed = `${sp[1]}${sp[2].toUpperCase()}`; t = t.slice(sp[0].length); }
  if (t && !/^[A-Za-z][\w+.\/ -]*$/.test(t)) bad(`"${v}" is not understood; write "<count>x<speed> <connector>", e.g. "2x25G SFP28", "4x1G" or "8xC13"`);
  return { n, ...(speed ? { speed } : {}), ...(t ? { type: t } : {}) };
}

const OUTLET = /^(C13|C15|C19|C21|schuko|CEE|NEMA)/i;
// what a group is for: power (a supply, an inlet), outlet, mgmt, san, sas, lan. Decides colour, place and socket
export function portKind(group, type = '', draw) {
  const g = group.replace(/^[^.]*\./, ''), t = type ?? '';
  if (/^(psu|pwr|power)\d*$/i.test(g) || ((draw === 'ups' || draw === 'pdu') && /^(in|input)\d*$/i.test(g))) return 'power';
  if (/^(bmc|ipmi|mgmt|oob|con|console|serial|com|usb)\d*$/i.test(g) || ((draw === 'ups' || draw === 'pdu') && /^(net|lan|eth)\d*$/i.test(g))) return 'mgmt';
  if (draw === 'pdu' || (OUTLET.test(t) && !/^(psu)/i.test(g))) return 'outlet';
  if (/\bSAS\b/i.test(t) || /^sas\d*$/i.test(g)) return 'sas';
  if (/\bFC\b/i.test(t) || /^(fc|hba)\d*$/i.test(g)) return 'san';
  return 'lan';
}
// socket of a port: c13 | c19 | sas | lc | qsfp | sfp | rj45
export function portSocket(p) {
  const t = p.type ?? '', gbit = parseFloat(p.speed) * (/T$/.test(p.speed ?? '') ? 1000 : 1);
  if (p.kind === 'outlet') return /^C(19|21)/i.test(t) ? 'c19' : 'c13';
  if (p.kind === 'sas') return 'sas';
  if (/QSFP|OSFP/i.test(t)) return 'qsfp';
  if (/SFP/i.test(t)) return 'sfp';
  if (p.kind === 'san') return 'lc';
  if (/RJ-?45|BASE-T/i.test(t) || p.kind === 'mgmt' || /M$/.test(p.speed ?? '')) return 'rj45';
  return gbit >= 40 ? 'qsfp' : gbit >= 10 ? 'sfp' : 'rj45';
}
// the side of the device a group is on: the data ports of a switch, a firewall and a patch panel are at its front,
// the outlets of a PDU at its outlet side (its front), everything else at the rear
export function portFace(kind, draw) {
  if (draw === 'patch') return 'front';
  if (draw === 'switch' || draw === 'firewall') return ['lan', 'san', 'sas'].includes(kind) ? 'front' : 'rear';
  return draw === 'pdu' ? 'front' : 'rear';
}

// spec -> [{ group, names, n, kind, speed?, type?, face, own?, card?, slot? }] (own: the face is given); where: what errors are about
// ('device "hv-a1"'); draw: the drawn device type (engine/fronts.mjs), decides kinds and faces
export function parsePorts(spec, where = 'ports', draw) {
  if (!obj(spec)) throw new Error(`${where}: "ports" is an object of port groups, e.g. { "nic1": "2x25G SFP28", "bmc": 1, "psu": 2 }`);
  const out = [], seen = new Map();
  let total = 0;
  for (const [key, v] of Object.entries(spec)) for (const g of portGroups(key, where)) {
    const bad = why => fail(where, g, why);
    if (v === null) continue;
    const s = readSpec(v, g, where), r = /^(.*?)(\d+)-(\d+)$/.exec(g);
    let names;
    if (r) {
      const a = +r[2], b = +r[3], n = b - a + 1;
      if (n < 1) bad(`the range ends before it starts (${a}-${b})`);
      if (s.n != null && s.n !== n) bad(`a range of ${n} port${n > 1 ? 's' : ''}, but the value says ${s.n}; give speed and connector only, e.g. "25G SFP28"`);
      if (n > MAX) bad(`${n} ports are too many (${MAX} per device)`);
      names = Array.from({ length: n }, (_, i) => `${r[1]}${a + i}`);
    } else {
      const n = s.n ?? 1;
      if (n > MAX) bad(`${n} ports are too many (${MAX} per device)`);
      names = n === 1 ? [g] : Array.from({ length: n }, (_, i) => (/\d$/.test(g) ? `${g}/${i + 1}` : `${g}${i + 1}`));
    }
    if (!names.length) continue;
    for (const nm of names) { if (seen.has(nm)) bad(`port "${nm}" is also in group "${seen.get(nm)}"`); seen.set(nm, g); }
    if ((total += names.length) > MAX) bad(`more than ${MAX} ports on one device`);
    const kind = portKind(g, s.type, draw);
    out.push({ group: g, names, n: names.length, kind, ...(s.speed ? { speed: s.speed } : {}), ...(s.type ? { type: s.type } : {}), face: s.face ?? portFace(kind, draw), ...(s.face ? { own: true } : {}), ...(s.card ? { card: s.card } : {}), ...(s.slot ? { slot: s.slot } : {}) });
  }
  return out;
}

// groups of a cluster with the ones of a member on top: added, replaced or taken away (null), single groups
export function mergePorts(base, own, where = 'ports') {
  for (const s of [base, own]) if (s != null && !obj(s)) parsePorts(s, where);
  if (own == null) return base;
  const out = {};
  for (const s of [base ?? {}, own]) for (const [key, v] of Object.entries(s)) for (const g of portGroups(key, where)) { if (v === null) delete out[g]; else out[g] = v; }
  return out;
}

// what a device type has when nothing is given (no speeds: nobody said them); item: the rack item with the options of
// its type (ports, sfp: the numbers of the drawn front; height)
export function portPreset(draw, item = {}) {
  const net = { ...(item.ports ? { [item.ports > 1 ? `port1-${item.ports}` : 'port1']: 'RJ45' } : {}), ...(item.sfp ? { [item.sfp > 1 ? `sfp1-${item.sfp}` : 'sfp1']: 'SFP' } : {}), mgmt: 1, con: 1, psu: 2 };
  switch (draw) {
    case 'switch': case 'firewall': return net;
    case 'server': return item.use === 'backup-server' ? { nic1: 2, lom: 2, bmc: 1, psu: 2 } : { lom: 4, bmc: 1, psu: 2 };
    case 'storage': return { '{a,b}.fe': 4, '{a,b}.mgmt': 1, psu: 2 };
    case 'tape': return { sas: 2, mgmt: 1, psu: 1 };
    case 'patch': return { [`1-${item.ports ?? 24}`]: 'RJ45' };
    case 'ups': return { out: '8xC13', hi: '2xC19', net: 1 };
    case 'pdu': return item.h >= 2 ? { '1-14': 'C13', '15-18': 'C19' } : item.h >= 1 ? { '1-8': 'C13' } : { '1-24': 'C13', '25-28': 'C19' };
    default: return {};
  }
}
// the ports of a rack item (or of a vertical PDU, h 0): its "io", else the preset of its type (assume false: nothing)
// -> { given, assumed, groups }; assumed: a preset (only when it has any ports)
export function itemPorts(item, where) {
  const given = item.io != null, groups = parsePorts(given ? item.io : item.assume === false ? {} : portPreset(item.draw, item), where ?? `rack item "${item.label ?? item.id ?? item.use}"`, item.draw);
  return { given, assumed: !given && groups.length > 0, groups };
}

// "2× 25G SFP28" of one group (its ports without the name)
export const portText = g => (!g.speed && !g.type ? String(g.n) : [g.n > 1 ? `${g.n}×` : '', g.speed ?? '', g.type ?? ''].filter(Boolean).join(' '));
// one line for beside the rack: "4× 25G · 2× 32G FC · 2× PSU C14 · in: CEE 32A 3P" (management ports left out, an inlet
// only when its plug is given); max: that many entries
export function portSummary(groups, { max = 6, psu = 'PSU', more = '+ {0}', inlet = 'in: {0}' } = {}) {
  const n = new Map(), sup = new Map(), inlets = [];
  for (const g of groups) {
    if (g.kind === 'power') {
      if (!/psu|pwr|power/i.test(g.group)) { if (g.type) inlets.push(inlet.replace('{0}', portText(g))); }
      else { const t = [psu, g.type].filter(Boolean).join(' '); sup.set(t, (sup.get(t) ?? 0) + g.n); }
      continue;
    }
    const t = g.kind === 'mgmt' ? null
      : g.kind === 'outlet' ? g.type ?? 'C13' : g.kind === 'san' ? [g.speed, 'FC'].filter(Boolean).join(' ') : g.kind === 'sas' ? [g.speed, 'SAS'].filter(Boolean).join(' ') : g.speed ?? g.type ?? 'LAN';
    if (t) n.set(t, (n.get(t) ?? 0) + g.n);
  }
  const all = [...n], room = Math.max(1, max - sup.size), list = all.slice(0, room).map(([t, c]) => `${c}× ${t}`);
  if (all.length > room) list.push(more.replace('{0}', all.length - room));
  return [...list, ...[...sup].map(([t, c]) => `${c}× ${t}`), ...inlets].join(' · ');
}

// ---------- power ----------
// the load limit of a PDU or a UPS in W: "power": { "max": 7400 } (undefined: not said; the rest of "power": engine/power.mjs)
export function loadMax(power, where = 'power') {
  if (!obj(power) || power.max == null) return undefined;
  if (typeof power.max !== 'number' || !Number.isFinite(power.max) || power.max <= 0) throw new Error(`${where}: "power": "max" is the maximum load in W, a number greater than 0, not ${JSON.stringify(power.max)}`);
  return power.max;
}
// 7400 -> "7.4 kW" (de: "7,4 kW"), below 1 kW in W
export function wattText(w, lang) {
  const t = w >= 1000 ? `${+(w / 1000).toFixed(2)} kW` : `${+w.toFixed(1)} W`;
  return lang === 'de' ? t.replace('.', ',') : t;
}
// "rackShow" of a model or a rack scene -> { pdus, feeds, totals, watts, assumed }: whether the rack pictures have PDUs (the vertical
// ones and the ones in units), the marks A / B on the power supplies, a box with the totals of each rack (power and
// connections) and the consumption of each device beside the rack (engine/power.mjs); assumed false: nothing that nobody
// gave (the ports and supplies that are usual for a type), in no picture and no page
export const RACK_SHOW = { pdus: true, feeds: true, totals: false, watts: false, assumed: true };
export function rackShowOf(v, where = 'model') {
  const out = { ...RACK_SHOW };
  if (v == null) return out;
  if (!obj(v)) throw new Error(`${where}: "rackShow" is an object such as { "pdus": false, "totals": true }, not ${JSON.stringify(v)}`);
  for (const [k, x] of Object.entries(v)) {
    if (!Object.hasOwn(out, k)) throw new Error(`${where}: "rackShow": unknown key "${k}" (pdus, feeds, totals, watts, assumed)`);
    if (typeof x !== 'boolean') throw new Error(`${where}: "rackShow": "${k}" is true or false, not ${JSON.stringify(x)}`);
    out[k] = x;
  }
  return out;
}
// what a "rackShow" says other than usual (what a model or a scene carries), or null
export const rackShowSet = show => { const d = Object.entries(show).filter(([k, x]) => x !== RACK_SHOW[k]); return d.length ? Object.fromEntries(d) : null; };
// the command line's "--rack-show totals,watts,no-pdus,no-feeds" on top of a model's "rackShow"
export function rackShowOption(text, given) {
  const out = { ...(obj(given) ? given : {}) };
  for (const w of String(text ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)) {
    const k = w.replace(/^no-/, '');
    if (!Object.hasOwn(RACK_SHOW, k)) throw new Error(`--rack-show: unknown word "${w}" (totals, watts, pdus, feeds, assumed; "no-" in front switches one off)`);
    out[k] = k === w;
  }
  return out;
}
