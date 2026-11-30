// Anchored annotations and the render scope of an environment model.
//
// Annotations ("annotations.shared" in the model): ONE list for all views, each entry anchored to a model element so it
// follows the element when the layout changes; per view it can be switched off or moved:
//     "annotations": { "shared": [
//       { "id": "m1", "type": "marker", "on": "link:sto-a>sto-b", "legend": "Synchronous replication" },
//       { "id": "t1", "type": "tag", "on": "hv-a", "text": "PROD", "views": { "2d": false, "iso": { "offset": [1, -2] }, "racks": true } } ] }
// Entry fields: id, type marker | tag | plate | icon | callout, on (anchor, below) or pos [x, y] (free: iso floor grid /
// 2D grid), anchor (top | corner | front | right | left | back | center | edge), t (0..1 along a link), offset [dx, dy]
// (view units on screen, negative dy = up), n (marker number; missing = the next free number), text, sub, color, icon
// (engine/icons.mjs), legend (marker / icon: a legend row "n · text").
// views: { "2d" | "iso" | "racks": true | false | { offset?, anchor? } }; default: 2D and 3D on, racks off (a rack view
// draws the annotations of its rack items when "racks" is on).
// Anchors ("on"): "<device id>" (also a device group or one of its members), "site:<id>", "link:<a>><b>[:type]",
// "rel:<a>><b>[:type]" (order of a and b does not matter).
// Older files: anchored entries in "annotations.iso" (the 3D-only format of an earlier prototype) are read as shared
// entries with "views": { "2d": false } (the free notes there, text / arrow / rect, stay free notes).
// Compatibility: models without annotations generate exactly the same scenes (nothing is added). Unknown types and
// anchors that are not in a view are skipped with a warning and listed in the render scope, never an error.
//
// renderScope(): what each view leaves out and why (hidden by the user, not representable, outside any site, anchor not
// in the view, unknown type), for the Export summary of the editors and the CLI result ("leftOut").
import { markerStops, markAnchor } from '../engine/marks.mjs';
import { iconPath, ICON_NAMES } from '../engine/icons.mjs';

export const NOTE_TYPES = ['marker', 'tag', 'plate', 'icon', 'callout'];
const FREE_TYPES = ['text', 'arrow', 'rect'];   // the free notes of tools/model.mjs annotate()
const STYLE = { marker: 'marker', tag: 'chip', plate: 'plate', icon: 'icon', callout: 'callout' };
export const VIEW_NAMES = { '2d': '2D', iso: '3D', racks: 'Racks' };

// "on" -> { kind: device | site | link | rel, id | a, b, type }
export function parseRef(on) {
  if (typeof on !== 'string' || !on) return null;
  const m = on.match(/^(link|rel):([^>]+)>([^:]+)(?::(.+))?$/);
  if (m) return { kind: m[1], a: m[2], b: m[3], type: m[4] };
  if (on.startsWith('site:')) return { kind: 'site', id: on.slice(5) };
  return { kind: 'device', id: on };
}
export const refText = r => (!r ? '?' : r.kind === 'device' ? r.id : r.kind === 'site' ? `site ${r.id}` : `${r.kind === 'rel' ? 'relation' : 'link'} ${r.a} → ${r.b}`);

// an anchored entry of the older 3D-only list as a shared entry (3D only, its offset kept)
export const fromIsoEntry = ({ offset, ...x }) => ({ ...x, views: { '2d': false, ...(offset ? { iso: { offset } } : {}) } });
// the annotation list of a model: annotations.shared, then the anchored entries of annotations.iso (older files)
export function markList(model) {
  const an = model?.annotations ?? {};
  return [...(Array.isArray(an.shared) ? an.shared : []), ...(an.iso ?? []).filter(x => x && !FREE_TYPES.includes(x.type)).map(fromIsoEntry)];
}
// marker numbers: an explicit n stays, the others get the next free number in list order
export function numbered(list) {
  const used = new Set(list.filter(x => x.type === 'marker' && x.n != null).map(x => String(x.n)));
  let k = 1;
  return list.map(x => {
    if (x.type !== 'marker' || x.n != null) return x;
    while (used.has(String(k))) k++;
    used.add(String(k));
    return { ...x, n: k };
  });
}
// is the entry shown in a view; its per-view override object
export const markInView = (x, v) => { const o = x.views?.[v]; return o == null ? v !== 'racks' : !!o; };
const viewOpts = (x, v) => (x.views?.[v] && typeof x.views[v] === 'object' ? x.views[v] : {});

// the scene node index of a model link / relation in a generated scene (MODEL_REFS); several (fan): the middle one
function linkIndex(scene, refs, r, M) {
  const ends = m => [m.fromMember ?? m.from, m.toMember ?? m.to];
  const pair = (a, b) => scan(scene, refs, r, m => { const [x, y] = ends(m); return (x === a && y === b) || (x === b && y === a); });
  // the ends as named; else their clusters (a link to a member, 3D draws the links of one cluster pair as a bundle)
  const i = pair(r.a, r.b);
  if (i != null) return i;
  const up = id => (M.byId[id] ? id : M.devices.find(d => d.members.some(m => m.id === id))?.id ?? id), a = up(r.a), b = up(r.b);
  return a === b ? null : scan(scene, refs, r, m => (m.from === a && m.to === b) || (m.from === b && m.to === a));
}
function scan(scene, refs, r, fits) {
  const hits = [];
  scene.nodes.forEach((n, i) => {
    const m = refs.get(n);
    if (!m || m.kind !== (r.kind === 'rel' ? 'relation' : 'link')) return;
    if (!fits(m)) return;
    if (r.type && m.type !== r.type) return;
    if (scene.nodes[i].use === 'tunnel') return;   // the VPN's tube: the beam carries the mark
    hits.push(i);
  });
  return hits.length ? hits[Math.floor((hits.length - 1) / 2)] : null;
}

// the anchor of an entry in one view: params for the mark, or { miss: why }
function anchorOf(x, view, scene, M, refs) {
  const name = VIEW_NAMES[view];
  if (!x.on && Array.isArray(x.pos)) return view === 'racks' ? { miss: 'a free annotation (no anchor) has no place in a rack view' } : { at: view === 'iso' ? [x.pos[0], x.pos[1], 0] : [x.pos[0], x.pos[1]] };
  const r = parseRef(x.on);
  if (!r) return { miss: 'no anchor ("on" or "pos")' };
  if (r.kind === 'device') {
    const d = M.byId[r.id] ?? M.devices.find(q => q.members.some(m => m.id === r.id));
    if (!d) return { miss: `anchor ${r.id} is not in the model` };
    if (view === 'racks') {
      // the rack item of the device (a cluster: its first member in the racks; a docked VM: its host)
      const off = scene.rackShow?.pdus === false, items = new Set(scene.racks.flatMap(k => (k.items ?? []).filter(it => !(off && it.use === 'pdu')).map(it => it.id)));
      const host = d.docked ? M.byId[d.docked] : d, ids = host.id === r.id || d.docked ? host.members.map(m => m.id) : [r.id];
      const id = ids.find(i => items.has(i));
      if (!id && off && host.type === 'pdu') return { miss: `anchor ${r.id}: the PDUs are switched off in the rack pictures` };
      if (!id) return { miss: host.views.includes('rack') ? `anchor ${r.id} is in another site's rack view` : `anchor ${r.id} is not in the rack view` };
      return { for: id };
    }
    const v = view === 'iso' ? 'iso' : '2d';
    const has = id => scene.nodes.some(n => n.id === id || (Array.isArray(n.devices) && n.devices.some(q => q.id === id)));
    if (d.docked) {   // a docked VM: on its host
      const h = M.byId[d.docked], n = h.members.length;
      const id = view === 'iso' ? (n > 1 && n <= 4 ? h.members.at(-1).id : h.members[0].id) : h.id;
      return has(id) ? { for: id } : { miss: `anchor ${r.id} (docked to ${h.id}) is not drawn in ${name}` };
    }
    if (!d.views.includes(v)) return { miss: `anchor ${r.id} is not in ${name}` };
    let id = r.id;
    if (view === 'iso' && d.id === r.id) { const n = d.members.length; id = n > 1 && n <= 4 ? d.members.at(-1).id : d.members[Math.floor((n - 1) / 2)].id; }
    if (view === '2d' && d.id !== r.id && d.members.length === 1) id = d.id;
    if (!has(id)) return { miss: `anchor ${r.id} is not drawn in ${name}` };
    return { for: id };
  }
  if (view === 'racks') return { miss: `${r.kind === 'site' ? 'sites' : r.kind === 'rel' ? 'relations' : 'links'} are not drawn in rack views` };
  if (r.kind === 'site') {
    const site = M.sites.find(s => s.id === r.id);
    if (!site) return { miss: `site ${r.id} is not in the model` };
    // the site's zone (its frame): the anchor on its corner or edge, so a plate sits next to the frame, not on devices
    const a = x.anchor ?? viewOpts(x, view).anchor ?? markAnchor(view === 'iso' ? 'iso' : '2d', STYLE[x.type] ?? 'marker', 'around');
    const zn = view === 'iso' ? scene.nodes.find(n => n.use === 'zone' && Array.isArray(n.poly) && Array.isArray(n.label) && n.label[0]?.text === site.name)
      : scene.nodes.find(n => n.kind === 'zone' && Array.isArray(n.at) && Array.isArray(n.size) && String(n.title ?? '').startsWith(site.name));
    if (zn) {
      const [x0, y0, x1, y1] = view === 'iso' ? [Math.min(...zn.poly.map(q => q[0])), Math.min(...zn.poly.map(q => q[1])), Math.max(...zn.poly.map(q => q[0])), Math.max(...zn.poly.map(q => q[1]))]
        : [zn.at[0], zn.at[1], zn.at[0] + zn.size[0], zn.at[1] + zn.size[1]];
      const P = view === 'iso' ? { back: [x0, y0], left: [x0, y1], front: [(x0 + x1) / 2, y1], center: [(x0 + x1) / 2, (y0 + y1) / 2] }
        : { top: [x1, y0], corner: [x0, y0], bottom: [x0, y1], front: [(x0 + x1) / 2, y1], center: [(x0 + x1) / 2, (y0 + y1) / 2], left: [x0, (y0 + y1) / 2], right: [x1, (y0 + y1) / 2] };
      const q = P[a] ?? Object.values(P)[0];
      return { at: view === 'iso' ? [q[0], q[1], 0] : [q[0], q[1]], where: 'around' };
    }
    const has = id => scene.nodes.some(n => n.id === id || (Array.isArray(n.devices) && n.devices.some(q => q.id === id)));
    const ids = view === 'iso' ? M.devices.filter(d => d.site === r.id && d.views.includes('iso')).flatMap(d => d.members.map(m => m.id))
      : M.devices.filter(d => d.site === r.id && d.views.includes('2d')).map(d => d.id);
    const drawn = ids.filter(has);
    return drawn.length ? { around: drawn } : { miss: `site ${r.id} has nothing drawn in ${name}` };
  }
  const i = linkIndex(scene, refs, r, M);
  // relations and labelled links: a little way along by default, clear of their own label in the middle
  return i == null ? { miss: `${refText(r)} is not drawn in ${name}` } : { link: i, ...(x.t == null && (r.kind === 'rel' || M.links.some(l => { const [p, q] = [l.fromMember ?? l.from, l.toMember ?? l.to]; return l.label && ((p === r.a && q === r.b) || (p === r.b && q === r.a) || (l.from !== l.to && ((l.from === r.a && l.to === r.b) || (l.from === r.b && l.to === r.a)))); })) ? { t: 0.3 } : {}) };
}

// the mark of an entry (style, text, number, colour, icon, anchor, offset): a scene node (2d, iso) or a rack mark
function markNode(x, where, o, view) {
  return { ...(view === 'racks' ? {} : { kind: 'mark' }), id: `note:${x.id}`, style: STYLE[x.type], ...where,
    ...(x.n != null ? { n: String(x.n) } : {}), ...(x.text != null ? { text: String(x.text) } : {}), ...(x.sub ? { sub: String(x.sub) } : {}),
    ...(x.color ? { color: x.color } : {}), ...(x.icon ? { icon: x.icon } : {}),
    ...(view !== 'racks' && (o.anchor ?? x.anchor) ? { anchor: o.anchor ?? x.anchor } : {}), ...(x.t != null && view !== 'racks' ? { t: x.t } : {}),
    ...(o.offset ?? x.offset ? { offset: o.offset ?? x.offset } : {}) };
}
const legendItem = x => (x.type === 'marker' ? { swatch: 'badge', n: String(x.n), colors: markerStops(x.color), text: String(x.legend) }
  : { swatch: 'icon', icon: x.icon, color: x.color ?? '$accent', text: String(x.legend) });

// adds the annotations of one view ("2d", "iso" or "racks") to a generated scene (in place, only when there are any);
// returns { added, skipped: [{ id, why, code }], warnings }
export function marksFor(view, scene, M, model, refs) {
  const out = { added: 0, skipped: [], warnings: [] };
  const list = numbered(markList(model)).filter(x => markInView(x, view));
  if (!list.length || !(scene?.nodes || scene?.racks)) return out;
  const nodes = [], items = [];
  for (const x of list) {
    if (!NOTE_TYPES.includes(x.type)) { out.skipped.push({ id: x.id, code: 'unknown', why: `unknown annotation type "${x.type}" (a newer version?)` }); continue; }
    const w = anchorOf(x, view, scene, M, refs);
    if (w.miss) { out.skipped.push({ id: x.id, code: 'anchor', why: w.miss }); continue; }
    if (x.type === 'icon' && x.icon && !iconPath(x.icon)) out.warnings.push(`annotation ${x.id}: unknown icon "${x.icon}", drawn as a dot (icons: ${ICON_NAMES.join(', ')})`);
    nodes.push(markNode(x, w, viewOpts(x, view), view));
    if (x.legend && (x.type === 'marker' || x.type === 'icon')) items.push({ x, item: legendItem(x) });
  }
  for (const s of out.skipped) out.warnings.push(`annotation ${s.id} not in ${VIEW_NAMES[view]}: ${s.why}`);
  if (!nodes.length) return out;
  if (view === 'racks') scene.marks = [...(scene.marks ?? []), ...nodes];
  else scene.nodes.push(...nodes);
  out.added = nodes.length;
  if (items.length) {
    // markers by number, then icons, after the legend's own rows
    const ord = items.sort((p, q) => (p.x.type === q.x.type ? (p.x.type === 'marker' ? +p.x.n - +q.x.n || String(p.x.n).localeCompare(String(q.x.n)) : 0) : p.x.type === 'marker' ? -1 : 1));
    scene.legend = { ...(scene.legend && typeof scene.legend === 'object' ? scene.legend : {}), items: [...(scene.legend?.items ?? []), ...ord.map(i => i.item)] };
  }
  return out;
}

// annotations of all generated scenes (tools/model.mjs generate, tools/editor-core.mjs editorScenes): 2d, iso and
// every rack scene; { "2d", iso, racks } with the rack results merged (an entry counts as skipped in the racks only
// when no rack scene of its site has its anchor)
export function applyMarks(scenes, M, model, refs) {
  const res = {};
  for (const v of ['2d', 'iso']) if (scenes[v] && !(scenes[v] instanceof Error)) res[v] = marksFor(v, scenes[v], M, model, refs);
  const rackScenes = Object.entries(scenes).filter(([k, s]) => k.startsWith('rack-') && s && !(s instanceof Error));
  if (rackScenes.length) {
    const per = rackScenes.map(([, s]) => marksFor('racks', s, M, model, refs));
    for (const k of ['racks', 'racks-rear', 'racks-both']) if (scenes[k] && !(scenes[k] instanceof Error)) marksFor('racks', scenes[k], M, model, refs);
    const placedIds = new Set();
    per.forEach((p, i) => { for (const n of rackScenes[i][1].marks ?? []) placedIds.add(n.id.slice(5)); });
    const skipped = per.flatMap(p => p.skipped).filter((s, i, a) => !placedIds.has(s.id) && a.findIndex(q => q.id === s.id) === i)
      .map(s => (/another site's rack view/.test(s.why) ? { ...s, why: s.why.replace("is in another site's rack view", 'is not in the rack view') } : s));
    res.racks = { added: placedIds.size, skipped, warnings: [...new Set(per.flatMap(p => p.warnings.filter(w => !/ not in Racks: /.test(w)))), ...skipped.map(s => `annotation ${s.id} not in Racks: ${s.why}`)] };
  }
  return res;
}

// ---------- render scope: what each view leaves out ----------
// { "2d": [item], iso: [item], racks: [item] }, item: { ref, what, why, code, include }
//   code: hidden (the user: device "views" / rack: false, annotation views) | type (the device type has no picture in
//   this view) | nosite (outside any site) | link (an end is not in the view) | view (not drawn in this view at all) |
//   anchor | unknown; include: true = "include anyway" can switch it on (withIncluded)
export function renderScope(input, M, marks = {}) {
  const raw = input.model ?? input, out = { '2d': [], iso: [], racks: [] }, V = { '2d': '2d', iso: 'iso', racks: 'rack' };
  const rawOf = d => (raw.devices ?? []).find(r => r.id === d.id || (r.site === '*' && M.sites.some(s => String(r.id).replaceAll('{site}', s.id).replaceAll('{SITE}', s.id.toUpperCase()) === d.id)));
  const typeName = d => { const r = (d.t.generic ? d.role : null) ?? d.t.roleEn ?? d.t.role ?? d.type; return r === r.toUpperCase() ? r : r.toLowerCase(); };
  for (const d of M.devices) {
    if (d.docked) continue;   // a docked VM: drawn on its host in every view
    const r = rawOf(d), user = !!(r && (r.views || r.rack === false));
    const typeViews = d.t.generic && d.t.rack && d.u ? ['2d', 'iso', 'rack'] : d.t.views ?? ['2d', 'iso', 'rack'];
    for (const v of ['2d', 'iso', 'racks']) {
      const what = d.members.length > 1 ? `${d.id} (${d.members.length} devices)` : d.label && d.label !== d.id ? `${d.label} (${d.id})` : d.id;
      if (!d.views.includes(V[v])) {
        if (!typeViews.includes(V[v])) out[v].push({ ref: d.id, what, code: 'type', include: false,
          why: v !== 'racks' ? `${typeName(d)}: drawn in the rack view only` : d.t.generic && d.t.rack ? `${typeName(d)}: no height, not a rack item` : `${typeName(d)}: not a rack device` });
        else if (user) out[v].push({ ref: d.id, what, code: 'hidden', why: `hidden by the user (${r.rack === false && v === 'racks' ? 'rack: false' : 'views'})`, include: true });
        continue;
      }
      if (!d.site && d.t.tier !== 'outside') out[v].push({ ref: d.id, what, code: 'nosite', why: 'outside any site', include: false });
      else if (!d.site && v === 'racks' && d.t.rack) out[v].push({ ref: d.id, what, code: 'nosite', why: 'outside any site: no rack', include: false });
    }
  }
  const inView = (id, v) => { const d = M.byId[id]; return d && d.views.includes(V[v]) && (d.site || d.t.tier === 'outside'); };
  for (const [list, kind] of [[M.links, 'link'], [M.relations, 'relation']]) for (const l of list) for (const v of ['2d', 'iso']) {
    const miss = [l.from, l.to].filter(id => !inView(id, v));
    if (miss.length) out[v].push({ ref: `${kind === 'link' ? 'link' : 'rel'}:${l.from}>${l.to}`, what: `${kind} ${l.from} → ${l.to}`, code: 'link', why: `${miss.join(' and ')} not in ${VIEW_NAMES[v]}`, include: false });
  }
  if (M.links.length || M.relations.length) out.racks.push({ ref: 'links', what: `${M.links.length} link${M.links.length === 1 ? '' : 's'}${M.relations.length ? `, ${M.relations.length} relation${M.relations.length === 1 ? '' : 's'}` : ''}`, code: 'view', why: 'connections are not drawn in rack views', include: false });
  // PDUs switched off ("rackShow": { "pdus": false })
  const pdus = M.rackShow?.pdus === false ? M.devices.filter(d => d.type === 'pdu' && d.site && d.views.includes('rack')).reduce((n, d) => n + d.members.length, 0) : 0;
  if (pdus) out.racks.push({ ref: 'rackShow:pdus', what: `${pdus} PDU${pdus === 1 ? '' : 's'}`, code: 'off', why: 'PDUs are switched off in the rack pictures', include: true });
  // annotations: skipped while placing (anchor, unknown type), switched off per view
  const what = x => `${x.type} ${x.n ?? x.text ?? x.id}`;
  for (const v of ['2d', 'iso', 'racks']) for (const s of marks[v]?.skipped ?? []) out[v].push({ ref: `note:${s.id}`, what: `annotation ${s.id}`, code: s.code, why: s.why, include: false });
  for (const x of numbered(markList(raw))) for (const v of ['2d', 'iso', 'racks']) {
    if (markInView(x, v)) continue;
    const off = x.views?.[v] === false;
    out[v].push({ ref: `note:${x.id}`, what: what(x), code: 'hidden', why: off ? `annotation switched off in ${VIEW_NAMES[v]}` : `annotation not shown in ${VIEW_NAMES[v]} (Show in: ${VIEW_NAMES[v]} unticked)`, include: true });
  }
  return out;
}
// "left out of 3D: 2 (patch-a: …; …)" lines for a console
export function scopeLines(scope) {
  return Object.entries(scope).filter(([, l]) => l.length).map(([v, l]) => `left out of ${VIEW_NAMES[v]}: ${l.length} (${l.slice(0, 6).map(i => `${i.what}: ${i.why}`).join('; ')}${l.length > 6 ? `; +${l.length - 6} more` : ''})`);
}

// "include anyway": a copy of the model input with the given refs switched on (device ids: every view; "note:<id>": the
// annotation in the given views, default all three; "rackShow:pdus": the PDUs of the racks). Unknown refs are returned in "unknown".
export function withIncluded(input, refs = [], views = ['2d', 'iso', 'racks']) {
  const copy = JSON.parse(JSON.stringify(input)), m = copy.model ?? copy, unknown = [];
  for (const ref of refs) {
    if (ref === 'rackShow:pdus') { if (m.rackShow) delete m.rackShow.pdus; continue; }
    if (ref.startsWith('note:')) {
      const id = ref.slice(5), an = (m.annotations ??= {});
      let x = (an.shared ?? []).find(q => q.id === id);
      if (!x) {   // an entry of the older 3D-only list: moved into the shared list first
        const i = (an.iso ?? []).findIndex(q => q && q.id === id && !FREE_TYPES.includes(q.type));
        if (i >= 0) { x = fromIsoEntry(an.iso[i]); an.iso.splice(i, 1); (an.shared ??= []).push(x); }
      }
      if (!x) { unknown.push(ref); continue; }
      x.views = { ...(x.views ?? {}) };
      for (const v of views) if (!x.views[v]) x.views[v] = true;
      continue;
    }
    const sites = m.sites ?? [], ds = (m.devices ?? []).filter(r => r.id === ref || (r.site === '*' && sites.some(s => String(r.id).replaceAll('{site}', s.id).replaceAll('{SITE}', s.id.toUpperCase()) === ref)));
    if (!ds.length) { unknown.push(ref); continue; }
    for (const r of ds) { delete r.views; if (r.rack === false) delete r.rack; }
  }
  return { input: copy, unknown };
}
