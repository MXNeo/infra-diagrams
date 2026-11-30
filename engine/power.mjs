// Power and connections of devices and racks: what a model device (or a rack item of a scene) gives, and what follows.
//   watts:  980 | { "typ": 620, "max": 980 }    the consumption of ONE device in W (a number: max)
//   power:  { "psu": 1100, "redundancy": "1+1", "max": 7400 }   the rated W of one supply, n needed + m spare supplies,
//           the load limit of a PDU or a UPS; the plugs and the number of supplies are in the ports ("psu": "2xC14")
//   source: where the values come from: a text for all of them, or by value { "ports", "ports.<group>", "watts", "power" };
//           "manual" = entered by hand. Never in anything made for outside (stripSources, sourceLeaks)
// The load is the consumption of the devices, never the rated power of their supplies. What is not given is missing, it is
// never estimated; ports of a type that are only assumed (engine/ports.mjs portPreset) are not counted. W and kW only.
//   itemPower(dev)         what one placed device has; dev: { id, label, draw, h, io, watts, power, feed }
//   rackLoad(devs, pdus)   the totals of one rack (devs: in its units, pdus: the vertical ones); sumLoads(list): of a site
//   rackFindings(…)        what does not fit together, from given values only
//   loadLines(load, …)     the totals as lines of text (picture, pages); inventoryCsv, inventoryMd: the table of the devices
// Only values and text, no drawing and no files: shared by the generator (tools/model.mjs), the drawing (engine/rack.mjs),
// the exports and the pages.
import { itemPorts, mergePorts, portGroups, wattText } from './ports.mjs';
import { tr } from './i18n.mjs';

const obj = v => v != null && typeof v === 'object' && !Array.isArray(v);
const num = v => typeof v === 'number' && Number.isFinite(v);
const r2 = v => Math.round(v * 100) / 100;   // a sum without the noise of binary fractions

// ---------- the values: reading, inheriting ----------
// "watts" -> { typ?, max? } or null (nothing said)
export function parseWatts(v, where = 'watts') {
  const bad = why => { throw new Error(`${where}: "watts": ${why}`); };
  if (v == null) return null;
  if (num(v) && v >= 0) return { max: v };
  if (!obj(v)) bad(`a number (the maximum in W) or { "typ": 620, "max": 980 }, not ${JSON.stringify(v)}`);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k !== 'typ' && k !== 'max') bad(`unknown key "${k}" (typ, max)`);
    if (x == null) continue;
    if (!num(x) || x < 0) bad(`"${k}" is a number of W, not ${JSON.stringify(x)}`);
    out[k] = x;
  }
  if (out.typ != null && out.max != null && out.typ > out.max) bad(`the typical value (${out.typ} W) is above the maximum (${out.max} W)`);
  return out.typ != null || out.max != null ? out : null;
}
// "1+1" -> { n, m }: n supplies are needed, m are spare
export function redundancyOf(v) { const m = /^\s*(\d+)\s*\+\s*(\d+)\s*$/.exec(String(v ?? '')); return m && +m[1] > 0 ? { n: +m[1], m: +m[2] } : null; }
// "power" -> { psu?, redundancy?, max? } or null; type: the device type, when the limit is to be checked against it
export function parsePower(v, where = 'power', type) {
  const bad = why => { throw new Error(`${where}: "power": ${why}`); };
  if (v == null) return null;
  if (!obj(v)) bad(`an object such as { "psu": 1100, "redundancy": "1+1" }, not ${JSON.stringify(v)}`);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!['psu', 'redundancy', 'max'].includes(k)) bad(`unknown key "${k}" (psu, redundancy, max)`);
    if (x == null) continue;
    if (k === 'redundancy') { const r = redundancyOf(x); if (!r) bad(`"redundancy" is "n+m" (n needed, m spare supplies), e.g. "1+1", not ${JSON.stringify(x)}`); out[k] = `${r.n}+${r.m}`; continue; }
    if (k === 'max') { if (!num(x) || x <= 0) throw new Error(`${where}: "power": "max" is the maximum load in W, a number greater than 0, not ${JSON.stringify(x)}`); } else if (!num(x) || x <= 0) bad(`"psu" is the rated power of one supply in W, a number greater than 0, not ${JSON.stringify(x)}`);
    if (k === 'max' && type && type !== 'pdu' && type !== 'ups') bad('"max" is the load limit of a PDU or a UPS; what a device consumes is "watts"');
    out[k] = x;
  }
  return Object.keys(out).length ? out : null;
}
const SOURCE = /^(ports(\..+)?|watts|power)$/;
// "source" -> a text, { key: text } or null
export function parseSource(v, where = 'source') {
  const bad = why => { throw new Error(`${where}: "source": ${why}`); };
  if (v == null || v === '') return null;
  if (typeof v === 'string') return v;
  if (!obj(v)) bad(`a text, or an object such as { "watts": "power report p. 2", "ports": "BoM line 14" }, not ${JSON.stringify(v)}`);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!SOURCE.test(k)) bad(`unknown key "${k}" (ports, ports.<group>, watts, power)`);
    if (x == null || x === '') continue;
    if (typeof x !== 'string') bad(`"${k}" is a text, not ${JSON.stringify(x)}`);
    out[k] = x;
  }
  return Object.keys(out).length ? out : null;
}
// a member's value on top of its cluster's: single keys override (null takes one away), nothing said inherits all. The
// values themselves stay unchecked here
const asWatts = v => (num(v) ? { max: v } : v);
const over = (base, own) => {
  if (own === undefined) return base;
  if (own === null || !obj(own) || !obj(base)) return own;
  return Object.fromEntries(Object.entries({ ...base, ...own }).filter(([, x]) => x !== null));
};
export const mergeWatts = (base, own) => (own === undefined ? base : over(asWatts(base), asWatts(own)));
export const mergePower = (base, own) => over(base, own);
const VALUES = ['ports', 'watts', 'power'];
export function mergeSource(base, own) {
  if (own == null || own === '') return base;
  if (base == null || base === '' || typeof own === 'string' || !obj(own)) return own;
  const b = { ...(typeof base === 'string' ? Object.fromEntries(VALUES.map(k => [k, base])) : base) };
  if (own.ports != null) for (const k of Object.keys(b)) if (k.startsWith('ports.')) delete b[k];
  return Object.fromEntries(Object.entries({ ...b, ...own }).filter(([, x]) => x != null && x !== ''));
}
// the source of one value ("watts", "ports.nic1"): its own one, else the one of all ports, else the text for all
export const sourceOf = (src, key) => (src == null ? undefined : typeof src === 'string' ? src : src[key] ?? (key.startsWith('ports.') ? src.ports : undefined));
// the hardware values of a device with the ones of a member (or an edit) on top: ports, watts, power, source
export function mergeHardware(base, own) {
  const out = { ...base, ...own };
  if (base?.ports != null && own?.ports != null) out.ports = mergePorts(base.ports, own.ports);
  for (const [k, f] of [['watts', mergeWatts], ['power', mergePower], ['source', mergeSource]]) { const v = f(base?.[k], own?.[k]); if (v == null) delete out[k]; else out[k] = v; }
  return out;
}
// what was entered by hand stays when the values are read again from a document: old and fresh hardware -> the new one
export function keepManual(old, fresh) {
  const out = { ...fresh }, marks = {};
  for (const k of VALUES) if (old?.[k] != null && sourceOf(old.source, k) === 'manual') { out[k] = old[k]; marks[k] = 'manual'; }
  if (!marks.ports && obj(old?.ports)) for (const [key, v] of Object.entries(old.ports)) {
    const mine = portGroups(key).filter(g => sourceOf(old.source, `ports.${g}`) === 'manual');
    // (in its place; alternatives that hold it are written out)
    for (const g of mine) { out.ports = { ...Object.fromEntries(Object.entries(out.ports ?? {}).flatMap(([k, x]) => { const l = portGroups(k); return k !== g && l.includes(g) ? l.map(y => [y, x]) : [[k, x]]; })), [g]: v }; marks[`ports.${g}`] = 'manual'; }
  }
  const add = Object.entries(marks).filter(([k]) => sourceOf(out.source, k) !== 'manual');
  if (add.length) out.source = old.source === 'manual' && out.source == null && VALUES.every(k => out[k] == null || marks[k]) ? 'manual' : mergeSource(out.source, Object.fromEntries(add));
  return out;
}

// ---------- sources never go outside ----------
// the devices of a model or of a whiteboard document (its elements, and the model it came from), as [object, key of its values]
function* sourced(doc) {
  const m = doc?.model ?? doc;
  for (const d of Array.isArray(m?.devices) ? m.devices : []) if (obj(d)) { yield d; for (const x of Array.isArray(d.members) ? d.members : []) if (obj(x)) yield x; }
  for (const list of [doc?.elements, doc?.pdus]) for (const e of Array.isArray(list) ? list : []) if (obj(e?.sem)) yield e.sem;   // pdus: the whiteboard's PDUs, outside of its drawing
  if (obj(doc?.source?.model)) yield* sourced(doc.source.model);
}
const texts = v => (typeof v === 'string' ? [v] : obj(v) ? Object.values(v).filter(x => typeof x === 'string') : []);
// every source text of a model or a whiteboard document ("manual" says nothing and may stay)
export const sourceTexts = doc => [...new Set([...sourced(doc)].flatMap(o => texts(o.source)).map(t => t.trim()).filter(t => t && t !== 'manual'))];
// a copy without the sources; "manual" marks stay when manual is true (an editable page needs them: what was entered by
// hand is kept when a document is read again)
export function stripSources(doc, manual = false) {
  const out = JSON.parse(JSON.stringify(doc ?? null));
  for (const o of sourced(out)) {
    if (o.source == null) continue;
    const keep = !manual ? null : o.source === 'manual' ? 'manual' : obj(o.source) ? Object.fromEntries(Object.entries(o.source).filter(([, x]) => x === 'manual')) : null;
    if (keep === 'manual' || keep && Object.keys(keep).length) o.source = keep; else delete o.source;
  }
  return out;
}
// the source texts found in a text that its baseline (the same without sources: names, the page itself) does not explain
export function sourceLeaks(list, text, baseline = '') {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), q = s => esc(s).replace(/"/g, '&quot;'), js = s => JSON.stringify(s).slice(1, -1);
  const forms = v => [...new Set([v, js(v), esc(v), q(v), q(v).replace(/'/g, '&#39;'), js(v).replace(/</g, '\\u003c'), js(v).replace(/</g, '\\u003C')])];
  return list.filter(v => forms(v).some(f => text.includes(f)) && !forms(v).some(f => baseline.includes(f)));
}

// ---------- one device ----------
const PLUG = { 14: 'C13', 20: 'C19', 16: 'C15', 22: 'C21' };
// the outlet a plug needs ("C14" -> "C13"), else the plug itself
export const outletFor = plug => { const m = /\bC(14|20|16|22)\b/i.exec(plug ?? ''); return m ? PLUG[m[1]] : plug; };
const isSupply = g => g.kind === 'power' && /^(psu|pwr|power)/i.test(g.group.replace(/^[^.]*\./, ''));
const SERIAL = /^(con|console|serial|com|usb)\d*$/i;   // no network connection
const END = ['server', 'storage', 'tape', 'generic'], SUPPLYING = ['pdu', 'ups', 'patch'], NONE = ['blank', 'cable'];
const add = (o, k, n) => { o[k] = (o[k] ?? 0) + n; };
const labelOf = d => d.label ?? d.id ?? d.use ?? '?';
// { watts, power, given (ports), consumer, supplies: { n, A, B, plugs }, lan, san, sas, mgmt, outlets }: numbers by kind.
// Only given ports are counted; supplies alternate A / B as they are drawn (engine/rear.mjs: per side of the device)
export function itemPower(dev) {
  const where = `rack item "${labelOf(dev)}"`, P = itemPorts(dev), watts = parseWatts(dev.watts, where), power = parsePower(dev.power, where);
  const out = { id: dev.id, label: labelOf(dev), draw: dev.draw, feed: dev.feed, watts, power, given: P.given, consumer: !NONE.includes(dev.draw) && (!SUPPLYING.includes(dev.draw) || !!watts), end: END.includes(dev.draw),
    supplies: { n: 0, A: 0, B: 0, plugs: {} }, lan: {}, san: {}, sas: {}, mgmt: 0, outlets: {} }, at = { front: 0, rear: 0 };
  if (P.given) for (const g of P.groups) {
    if (isSupply(g)) {
      out.supplies.n += g.n; add(out.supplies.plugs, g.type ?? '', g.n);
      for (let i = 0; i < g.n; i++) out.supplies['AB'[at[g.face]++ % 2]]++;
    } else if (g.kind === 'mgmt') { if (!SERIAL.test(g.group.replace(/^[^.]*\./, ''))) out.mgmt += g.n; }
    else if (g.kind === 'outlet') add(out.outlets, g.type ?? '', g.n);
    else if (g.kind === 'lan') add(out.lan, g.speed ?? g.type ?? '', g.n);
    else if (g.kind === 'san') add(out.san, [g.speed, 'FC'].filter(Boolean).join(' '), g.n);
    else if (g.kind === 'sas') add(out.sas, [g.speed, 'SAS'].filter(Boolean).join(' '), g.n);
  }
  return out;
}
// how many supplies a device needs to run: n of its redundancy, else one
const needed = i => redundancyOf(i.power?.redundancy)?.n ?? 1;
// "n+m" against the supplies that are given; the text of what is wrong, or null
export function redundancyIssue(i) {
  const r = redundancyOf(i.power?.redundancy);
  return r && i.supplies.n && r.n + r.m !== i.supplies.n ? `"redundancy" ${r.n}+${r.m} does not match the ${i.supplies.n} supplies of its ports` : null;
}

// ---------- totals ----------
const speedOf = k => { const m = /^(\d+(?:\.\d+)?)([MGT])/.exec(k); return m ? parseFloat(m[1]) * { M: 1e-3, G: 1, T: 1e3 }[m[2]] : -1; };
// counts by kind in a fixed order: the fastest first, then by name, what is not said last
const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a === '') - (b === '') || speedOf(b) - speedOf(a) || (a < b ? -1 : 1)));
const EMPTY = () => ({ devices: 0, missing: [], noPorts: [], typ: { w: 0, n: 0 }, max: { w: 0, n: 0 }, outlets: {}, noPlug: 0, lan: {}, san: {}, sas: {}, mgmt: 0 });
// -> { devices (consumers), missing: [ids without any value], noPorts: [ids whose ports are not given],
//      typ / max: { w, n (devices that give it) }, outlets: { C13: n }, noPlug, lan / san / sas: { speed: n }, mgmt,
//      feeds?: { A, B: { to, load, n, min?, down: [ids], names, limit? } } }   feeds.A: when feed A is lost
export function rackLoad(devs, pdus = []) {
  const L = EMPTY(), all = [...devs].sort((a, b) => (b.u ?? 0) - (a.u ?? 0)).map(itemPower), vert = pdus.map(p => itemPower({ ...p, draw: 'pdu', h: 0 })), list = [...all, ...vert];
  for (const i of list) {
    if (NONE.includes(i.draw)) continue;
    L.mgmt += i.mgmt;
    if (!i.consumer) continue;
    L.devices++;
    if (!i.watts) L.missing.push(i.id ?? i.label);
    for (const k of ['typ', 'max']) if (i.watts?.[k] != null) { L[k].w += i.watts[k]; L[k].n++; }
    if (!i.given) { L.noPorts.push(i.id ?? i.label); continue; }
    for (const [p, n] of Object.entries(i.supplies.plugs)) { if (p) add(L.outlets, outletFor(p), n); else L.noPlug += n; }
    if (i.end) for (const k of ['lan', 'san', 'sas']) for (const [s, n] of Object.entries(i[k])) add(L[k], s, n);
  }
  const supplying = list.filter(i => i.draw === 'pdu');
  if (['A', 'B'].every(f => supplying.some(p => p.feed === f))) {
    L.feeds = {};
    for (const [lost, to] of [['A', 'B'], ['B', 'A']]) {
      const on = supplying.filter(p => p.feed === to), limit = on.every(p => p.power?.max) ? r2(on.reduce((a, p) => a + p.power.max, 0)) : null;
      const f = { to, load: 0, n: 0, sure: 0, down: [], names: [] };
      for (const i of list) {
        if (!i.consumer || SUPPLYING.includes(i.draw)) continue;
        const known = i.given && i.supplies.n > 0;
        if (known && i.supplies[to] < needed(i)) { f.down.push(i.id ?? i.label); f.names.push(i.label); continue; }
        if (i.watts?.max == null) { f.min = true; continue; }
        f.load += i.watts.max; f.n++;
        if (known) f.sure += i.watts.max;   // supplies that are not given: counted (the worst case), but nothing is found from them
      }
      f.load = r2(f.load); f.sure = r2(f.sure);
      if (limit != null) f.limit = limit;
      L.feeds[lost] = f;
    }
  }
  return done(L);
}
const done = L => { for (const k of ['typ', 'max']) L[k].w = r2(L[k].w); for (const k of ['outlets', 'lan', 'san', 'sas']) L[k] = sorted(L[k]); return L; };
// the totals of several racks (no feeds: they belong to a rack)
export function sumLoads(list) {
  const S = EMPTY();
  for (const L of list) {
    for (const k of ['devices', 'noPlug', 'mgmt']) S[k] += L[k];
    for (const k of ['missing', 'noPorts']) S[k].push(...L[k]);
    for (const k of ['typ', 'max']) { S[k].w += L[k].w; S[k].n += L[k].n; }
    for (const k of ['outlets', 'lan', 'san', 'sas']) for (const [s, n] of Object.entries(L[k])) add(S[k], s, n);
  }
  return done(S);
}

// ---------- texts ----------
const comma = (s, lang) => (lang === 'de' ? s.replace('.', ',') : s);
// "6.5 kW", below 1 kW in W: rounded for totals (wattText of engine/ports.mjs is exact, for limits)
export const powerText = (w, lang) => comma(w >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${Math.round(w)} W`, lang);
const plain = (v, lang) => comma(String(+v.toFixed(1)), lang);
// "620 / 980 W" (typical / maximum), "max 980 W", "typ 620 W" of one device, null without a value
export function wattsText(watts, lang) {
  const w = parseWatts(watts), T = tr(lang);
  if (!w) return null;
  if (w.typ != null && w.max != null) return `${plain(w.typ, lang)} / ${plain(w.max, lang)} W`;
  return w.max != null ? T('max {0}', `${plain(w.max, lang)} W`) : T('typ {0}', `${plain(w.typ, lang)} W`);
}
// "14× 25G · 2× 100G"; none: what stands for a kind that is not said
export const countText = (o, none = '') => Object.entries(o).map(([k, n]) => [`${n}×`, k || none].filter(Boolean).join(' ')).join(' · ');
// a sum as text: "6.5 kW", "≥ 6.5 kW" when devices do not give it, null when none does
export const sumText = (L, k, lang) => (L[k].n ? `${L[k].n < L.devices ? '≥ ' : ''}${powerText(L[k].w, lang)}` : null);
// the power connections: "16× C13 · 6× C19 · 2× plug not given"
export const outletText = (L, lang) => [countText(L.outlets), L.noPlug ? `${L.noPlug}× ${tr(lang)('plug not given')}` : ''].filter(Boolean).join(' · ');
// the loss of a feed, as sentences: [{ text, warn }]
function feedLines(L, lang) {
  const T = tr(lang), F = L.feeds;
  if (!F) return [];
  const load = f => (f.n ? `${f.min ? '≥ ' : ''}${powerText(f.load, lang)}` : null), lim = f => (f.limit != null ? ` (${T('limit {0}', wattText(f.limit, lang))})` : ''), over = f => f.limit != null && f.sure > f.limit;
  const { A, B } = F, out = [];
  if (load(A) && !A.down.length && !B.down.length && load(A) === load(B) && lim(A) === lim(B)) return [{ text: T('Loss of feed A or B: {0} on the other', load(A)) + lim(A), warn: over(A) || over(B) }];
  for (const [x, f] of [['A', A], ['B', B]]) {
    if (load(f)) out.push({ text: T('Loss of feed {0}: {1} on {2}', x, load(f), f.to) + lim(f), warn: over(f) });
    if (f.down.length) out.push({ text: `${load(f) ? '' : `${T('Loss of feed {0}', x)}: `}${T('then without power: {0}', f.names.slice(0, 3).join(', '))}${f.names.length > 3 ? ` ${T('+ {0} more', f.names.length - 3).replace(/ /g, ' ')}` : ''}`, warn: true });
  }
  return out;
}
// the totals as lines (feed: the loss of a feed): [{ kind: "head" | "big" | "strong" | "rule" | "text" | "warn" | "note", text }]; wrap them at " · "
export function loadLines(L, { name, lang, sas = true } = {}) {
  const T = tr(lang), max = sumText(L, 'max', lang), typ = sumText(L, 'typ', lang), out = [];
  const rule = () => { if (out.length && out.at(-1).kind !== 'rule') out.push({ kind: 'rule' }); };
  if (name) out.push({ kind: 'head', text: String(name) });
  if (max) out.push({ kind: 'big', text: T('{0} max', max) });
  if (typ) out.push({ kind: max ? 'strong' : 'big', text: T('{0} typical', typ) });
  rule();
  const line = (label, text) => { if (text) out.push({ kind: 'text', text: `${T(label)}: ${text}` }); };
  line('Power connections', outletText(L, lang));
  line('LAN ports', countText(L.lan, T('speed not given')));
  line('SAN ports', countText(L.san));
  if (sas) line('SAS ports', countText(L.sas));
  line('Management ports', L.mgmt ? String(L.mgmt) : '');
  rule();
  for (const f of feedLines(L, lang)) out.push({ kind: f.warn ? 'warn' : 'text', text: f.text, feed: true });
  // what is not known: never shown as if it were complete
  if (L.missing.length) out.push({ kind: 'warn', text: T('{0} of {1} devices without power data', L.missing.length, L.devices) });
  for (const [k, t] of [['max', '{0} of {1} devices without a maximum'], ['typ', '{0} of {1} devices without a typical value']]) { const n = L.devices - L[k].n; if (L[k].n && n > L.missing.length) out.push({ kind: 'note', text: T(t, n, L.devices) }); }
  if (L.noPorts.length) out.push({ kind: 'note', text: T('{0} of {1} devices without port data', L.noPorts.length, L.devices) });
  while (out.at(-1)?.kind === 'rule') out.pop();
  return out;
}

// ---------- findings ----------
// what does not fit together in a rack, from given values only: [{ kind, ids, text }] (text in the language)
export function rackFindings(devs, pdus = [], { name = '', lang } = {}) {
  const T = tr(lang), W = w => wattText(w, lang), L = rackLoad(devs, pdus), all = devs.map(itemPower), out = [];
  for (const i of all) {
    const max = i.watts?.max, psu = i.power?.psu, n = i.supplies.n, r = redundancyOf(i.power?.redundancy);
    if (max == null || !psu) continue;
    if (n && max > n * psu) out.push({ kind: 'odd', ids: [i.id], text: T('"{0}": its maximum of {1} is above all its supplies together ({2})', i.label, W(max), `${n} × ${W(psu)}`) });
    else if (r && max > r.n * psu) out.push({ kind: 'supply', ids: [i.id], text: T('"{0}": with redundancy {1} its supplies carry {2}, its maximum is {3}', i.label, `${r.n}+${r.m}`, W(r2(r.n * psu)), W(max)) });
  }
  for (const [lost, f] of Object.entries(L.feeds ?? {})) if (f.limit != null && f.sure > f.limit) out.push({ kind: 'feed', ids: [...all, ...pdus.map(p => ({ ...p, draw: 'pdu' }))].filter(p => p.draw === 'pdu' && p.feed === f.to).map(p => p.id),
    text: T('{0}: when feed {1} is lost, feed {2} has to carry {3}, the limit of its PDUs is {4}', name, lost, f.to, W(f.sure), W(f.limit)) });
  const load = r2(all.reduce((a, i) => a + (i.consumer && !SUPPLYING.includes(i.draw) ? i.watts?.max ?? 0 : 0), 0));
  for (const i of all) if (i.draw === 'ups' && i.power?.max && load > i.power.max) out.push({ kind: 'ups', ids: [i.id], text: T('{0}: the maximum of {1} is above the limit of "{2}" ({3})', name, W(load), i.label, W(i.power.max)) });
  const P = [...all.filter(i => i.draw === 'pdu'), ...pdus.map(p => itemPower({ ...p, draw: 'pdu', h: 0 }))];
  if (P.length && P.every(p => p.given)) for (const [t, n] of Object.entries(L.outlets)) {
    // (an outlet for several plugs, "C13/C19", counts for each of them)
    const have = P.reduce((a, p) => a + Object.entries(p.outlets).reduce((b, [x, k]) => b + (x.toUpperCase().split(/[^A-Z0-9-]+/).includes(t.toUpperCase()) || x.toUpperCase() === t.toUpperCase() ? k : 0), 0), 0);
    if (n > have) out.push({ kind: 'outlets', ids: P.map(p => p.id), text: T('{0}: {1} needed, its PDUs have {2}', name, `${n}× ${t}`, have) });
  }
  return out;
}

// ---------- inventory ----------
// inv: { rows, sites: [{ id, name, load, racks: [{ name, load }] }] } (tools/model.mjs modelInventory); a row:
// { site, siteName, rack (1-based or null), rackName, u, id, label, cluster, type, role, h, consumer, given, lan, san, sas,
//   mgmt, outlets, supplies: { n, plugs }, psu, redundancy, limit, typ, max, source }
export const suppliesText = (r, lang) => (!r.supplies?.n ? '' : Object.entries(r.supplies.plugs).map(([p, n]) => [`${n}×`, r.psu ? `${plain(r.psu, lang)} W` : '', p].filter(Boolean).join(' ')).join(' · '));
// the source as one text: "BoM line 14", "ports: BoM line 14; watts: power report"
export const sourceText = (src, lang) => { const t = v => (v === 'manual' ? tr(lang)('by hand') : v); return src == null ? '' : typeof src === 'string' ? t(src) : Object.entries(src).map(([k, v]) => `${k}: ${t(v)}`).join('; '); };
const HEAD = ['Site', 'Rack', 'U', 'Device', 'ID', 'Device group', 'Type', 'Height (U)', 'LAN', 'SAN', 'SAS', 'Management ports', 'Supplies', 'Redundancy', 'Typical W', 'Maximum W'];
// the table: { head, rows: [{ sum?, cells }] }; source (only for inside): with the column "Source"
export function inventoryTable(inv, { lang, source = false } = {}) {
  const T = tr(lang), n = v => (v == null ? '' : v), miss = r => (r.consumer ? T('missing') : '');
  const ports = (r, k) => (r.given ? countText(r[k], k === 'lan' ? T('speed not given') : '') : r.consumer && k === 'lan' ? T('missing') : '');
  const row = r => ({ cells: [r.siteName, r.rackName ?? T('no rack'), n(r.u), r.label, r.id, r.cluster ?? '', r.role, n(r.h), ports(r, 'lan'), ports(r, 'san'), ports(r, 'sas'), r.given ? r.mgmt : '', r.given ? suppliesText(r, lang) : miss(r), r.redundancy ?? '', r.typ ?? miss(r), r.max ?? miss(r), ...(source ? [sourceText(r.source, lang)] : [])] });
  const total = (L, k) => (!L[k].n ? '' : L[k].n < L.devices ? `≥ ${plain(L[k].w, lang)}` : L[k].w);
  const sum = (site, rack, L) => ({ sum: true, cells: [site, rack, '', T('Sum'), '', '', L.missing.length ? T('{0} of {1} devices without power data', L.missing.length, L.devices) : T('{0} devices', L.devices), '', countText(L.lan, T('speed not given')), countText(L.san), countText(L.sas), L.mgmt, outletText(L, lang), '', total(L, 'typ'), total(L, 'max'), ...(source ? [''] : [])] });
  const rows = [];
  for (const s of inv.sites) {
    const mine = inv.rows.filter(r => r.site === s.id);
    for (const [i, k] of s.racks.entries()) { rows.push(...mine.filter(r => r.rack === i + 1).map(row)); if (k.load) rows.push(sum(s.name, k.name, k.load)); }
    rows.push(...mine.filter(r => r.rack == null).map(row));
    if (s.load) rows.push(sum(s.name, '', s.load));
  }
  rows.push(...inv.rows.filter(r => !inv.sites.some(s => s.id === r.site)).map(row));
  return { head: [...HEAD, ...(source ? ['Source'] : [])].map(h => T(h)), rows };
}
// CSV (UTF-8 with BOM, CRLF; ";" and a decimal comma in German, as spreadsheets there expect): a text a spreadsheet would
// read as a formula gets a leading apostrophe, also after blanks and for the full-width signs
export function inventoryCsv(inv, opt = {}) {
  const t = inventoryTable(inv, opt), sep = opt.lang === 'de' ? ';' : ',';
  const q = v => { let s = typeof v === 'number' ? comma(String(v), opt.lang) : String(v ?? ''); if (typeof v !== 'number' && /^[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r]/.test(s)) s = `'${s}`; return /[",;\r\n\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [t.head, ...t.rows.map(r => r.cells)].map(r => r.map(q).join(sep)).join('\r\n') + '\r\n';
}
export function inventoryMd(inv, opt = {}) {
  const t = inventoryTable(inv, opt), c = v => (typeof v === 'number' ? comma(String(v), opt.lang) : String(v ?? '')).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\r?\n/g, ' ');
  const line = (r, b) => `| ${r.map(v => (b && v !== '' ? `**${c(v)}**` : c(v))).join(' | ')} |`;
  return [line(t.head), `|${t.head.map(() => '---').join('|')}|`, ...t.rows.map(r => line(r.cells, r.sum))].join('\n') + '\n';
}
