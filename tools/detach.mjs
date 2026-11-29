// Escape hatch from the environment model for a one-off 3D picture (docs/iso-layer.md "Detach"): generate the iso scene
// once, refine it freely as a plain scene, and re-apply later model changes as a diff instead of regenerating.
// Skill command: "infra-diagrams.mjs model detach|diff|apply …" (tools/model-cmd.mjs).
//
//   node tools/detach.mjs detach <model.json> --out <file.iso.json> [--json]
//        the iso scene of the model (tools/model.mjs generate: the 3D layout layer, decorations and annotations
//        included) as a plain scene with a link back to the model: every generated node carries "model": "<ref>"
//        (dev:<id>, tag:<id>, site:<id>, link:<from>><to>#<type>, rel:…, note:<id>, deco:<id>, step), and "source"
//        holds a snapshot of the model. From here on the file is art: move, resize, restyle, add any engine node.
//        Nodes without "model" are the artist's own and are never touched.
//   node tools/detach.mjs diff <file.iso.json> [<model.json>] [--json]
//        what changed in the model since the snapshot: devices added / removed / renamed (id) / relabelled / resized
//        (members), sites added / removed / renamed, links and relations added / removed. Changes nothing.
//   node tools/detach.mjs apply <file.iso.json> [<model.json>] [--out <file>] [--json]
//        applies that diff to the art: removed things go (with the links and own nodes that point at them, listed),
//        renames rewrite ids and refs, relabels update tags whose text was still generated (edited ones stay), added
//        devices are placed where the generator would put them, shifted and scaled like their site's devices in the
//        art and pushed aside from the art's boxes ("check its place"); added links get a simple floor route. The
//        snapshot is updated, so a second apply changes nothing.
// <model.json> defaults to source.model (relative to the scene file). The detached scene renders byte-identically to
// the generated one; it is a second source of truth for 3D, so use it only for a picture that will not change much.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, MODEL_REFS, MODEL_SITES } from './model.mjs';
import { component } from '../engine/scene.mjs';
import { SHAPES } from '../engine/generic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r2 = v => Math.round(v * 100) / 100;
const ends = l => [l.fromMember ?? l.from, l.toMember ?? l.to];   // the ends as the model names them (a cluster member)
const linkKey = l => `${ends(l).join('>')}#${l.type}`;

// ---------- detach: the scene with model refs and a snapshot ----------
function snapshotOf(M, scene) {
  const tagOf = {};
  for (const n of scene.nodes) if (n.model?.startsWith('tag:')) tagOf[n.model.slice(4)] = { title: n.title, sub: n.sub };
  return {
    sites: Object.fromEntries(M.sites.map(s => [s.id, { name: s.name, ...(s.sub ? { sub: s.sub } : {}) }])),
    devices: Object.fromEntries(M.devices.filter(d => d.views.includes('iso') || d.docked).map(d => [d.id, { type: d.type, site: d.site, label: d.label ?? d.id, ...(d.sub ? { sub: d.sub } : {}), ...(d.group ? { group: d.group } : {}),
      members: d.members.map(m => m.id), ...(tagOf[d.id] ? { tag: tagOf[d.id] } : {}) }])),
    links: Object.fromEntries([...M.links.map(l => [linkKey(l), { kind: 'link', from: ends(l)[0], to: ends(l)[1], type: l.type, ...(l.label ? { label: l.label } : {}) }]),
      ...M.relations.map(l => [linkKey(l), { kind: 'relation', from: l.from, to: l.to, type: l.type, ...(l.label ? { label: l.label } : {}) }])]),
  };
}
// the iso scene of a model with "model" refs on every generated node
export function detachedScene(input) {
  const g = generate(input), M = g.M, scene = g.scenes.iso, devOf = {};
  if (!scene) throw new Error('the model has no 3D view ("views" leaves out "iso")');
  for (const d of M.devices) for (const m of d.members) devOf[m.id] = d.id;
  const levelSite = {};
  for (const n of scene.nodes) {
    const ref = MODEL_REFS.get(n), site = MODEL_SITES.get(n);
    if (ref) n.model = `${ref.kind === 'relation' ? 'rel' : 'link'}:${linkKey(ref)}`;
    else if (site) n.model = `site:${site}`;
    else if (typeof n.id === 'string' && (n.id.startsWith('note:') || n.id.startsWith('deco:'))) n.model = n.id.split(':').slice(0, 2).join(':');
    else if (n.use === 'tag' && devOf[n.for]) n.model = `tag:${devOf[n.for]}`;
    else if (n.use === 'platform' || (n.use === 'level' && !n.riser && n.id !== 'ground')) { const on = scene.nodes.find(x => x.on === n.id && devOf[x.id]); const s = on ? M.byId[devOf[on.id]].site : ''; levelSite[n.id] = s; n.model = `site:${s}`; }
    else if (n.use === 'level') n.model = n.riser ? `site:${levelSite[n.riser.to] ?? ''}` : 'ground';
    else if (n.use === 'glow' || n.use === 'vm-layer') { const id = [].concat(n.under ?? n.on ?? [])[0]; if (devOf[id]) n.model = `dev:${devOf[id]}`; }
    else if (n.use === 'badge') n.model = 'step';   // the layer's step markers: generated, re-made on apply only when their link goes
    else if (n.id && devOf[n.id]) n.model = `dev:${devOf[n.id]}`;
  }
  return { M, scene };
}
export function detachModel(file, out) {
  const input = JSON.parse(fs.readFileSync(file, 'utf8')), { M, scene } = detachedScene(input);
  scene.source = { kind: 'detached-iso', model: path.relative(path.dirname(path.resolve(out)), path.resolve(file)).replace(/\\/g, '/'), snapshot: snapshotOf(M, scene) };
  writeScene(out, scene);
  return { out: path.resolve(out), nodes: scene.nodes.length, devices: Object.keys(scene.source.snapshot.devices).length };
}
const writeScene = (f, s) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); fs.writeFileSync(f, JSON.stringify(s, null, 1) + '\n'); };

// ---------- diff: the snapshot against the current model ----------
export function detachedDiff(scene, input) {
  if (scene.source?.kind !== 'detached-iso') throw new Error('not a detached iso scene (no "source": { "kind": "detached-iso" }); make one with "detach"');
  const was = scene.source.snapshot, { M } = detachedScene(input), now = snapshotOf(M, { nodes: [] });
  const out = { added: [], removed: [], renamed: [], relabelled: [], resized: [], sitesAdded: [], sitesRemoved: [], sitesRenamed: [], linksAdded: [], linksRemoved: [] };
  const gone = Object.keys(was.devices).filter(id => !now.devices[id]), fresh = Object.keys(now.devices).filter(id => !was.devices[id]);
  // an id that went and an id that came with the same type, site and member count (and the same links, ends mapped)
  // count as a rename; the rest are removals and additions
  const linksOf = (snap, id) => Object.values(snap.links).filter(l => l.from === id || l.to === id).map(l => `${l.type}:${l.from === id ? l.to : l.from}`).sort().join('|');
  for (const a of [...gone]) {
    const A = was.devices[a];
    const cands = fresh.filter(b => { const B = now.devices[b]; return B.type === A.type && B.site === A.site && B.members.length === A.members.length; });
    const b = cands.length === 1 ? cands[0] : cands.find(x => linksOf(now, x) === linksOf(was, a));
    if (!b) continue;
    out.renamed.push({ from: a, to: b, members: Object.fromEntries(A.members.map((m, i) => [m, now.devices[b].members[i]])) });
    gone.splice(gone.indexOf(a), 1); fresh.splice(fresh.indexOf(b), 1);
  }
  out.removed = gone.map(id => ({ id, ...was.devices[id] }));
  out.added = fresh.map(id => ({ id, ...now.devices[id] }));
  const ren = Object.assign({}, ...out.renamed.map(r => ({ ...r.members, [r.from]: r.to })));
  for (const [id, A] of Object.entries(was.devices)) {
    const B = now.devices[ren[id] ?? id]; if (!B) continue;
    const ch = ['label', 'sub', 'group'].filter(k => (A[k] ?? '') !== (B[k] ?? ''));
    if (ch.length) out.relabelled.push({ id: ren[id] ?? id, changes: Object.fromEntries(ch.map(k => [k, [A[k] ?? '', B[k] ?? '']])) });
    if (A.members.length !== B.members.length) out.resized.push({ id: ren[id] ?? id, from: A.members.length, to: B.members.length });
  }
  for (const [id, s] of Object.entries(now.sites)) { if (!was.sites[id]) out.sitesAdded.push({ id, ...s }); else if (was.sites[id].name !== s.name || (was.sites[id].sub ?? '') !== (s.sub ?? '')) out.sitesRenamed.push({ id, from: was.sites[id], to: s }); }
  for (const id of Object.keys(was.sites)) if (!now.sites[id]) out.sitesRemoved.push({ id, ...was.sites[id] });
  // links: compared with the old ends renamed
  const mapKey = l => `${ren[l.from] ?? l.from}>${ren[l.to] ?? l.to}#${l.type}`;
  const oldKeys = new Set(Object.values(was.links).map(mapKey));
  for (const [k, l] of Object.entries(now.links)) if (!oldKeys.has(k)) out.linksAdded.push({ key: k, ...l });
  for (const [k, l] of Object.entries(was.links)) if (!now.links[mapKey(l)]) out.linksRemoved.push({ key: k, ...l });
  out.total = out.added.length + out.removed.length + out.renamed.length + out.relabelled.length + out.resized.length + out.sitesAdded.length + out.sitesRemoved.length + out.sitesRenamed.length + out.linksAdded.length + out.linksRemoved.length;
  return { M, now, out };
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function detachSummary(o) {
  const parts = [];
  if (o.added.length) parts.push(`${plural(o.added.length, 'device')} added`);
  if (o.removed.length) parts.push(`${o.removed.length} removed`);
  if (o.renamed.length) parts.push(`${o.renamed.length} renamed`);
  if (o.relabelled.length) parts.push(`${o.relabelled.length} relabelled`);
  if (o.resized.length) parts.push(`${o.resized.length} resized`);
  if (o.sitesAdded.length + o.sitesRemoved.length + o.sitesRenamed.length) parts.push(`sites: +${o.sitesAdded.length} −${o.sitesRemoved.length} ~${o.sitesRenamed.length}`);
  if (o.linksAdded.length + o.linksRemoved.length) parts.push(`links: +${o.linksAdded.length} −${o.linksRemoved.length}`);
  return o.total ? parts.join(', ') : 'no model changes';
}
export function detachDetails(o) {
  const L = [];
  for (const d of o.added) L.push(`  + ${d.id} (${d.type}${d.site ? `, site ${d.site}` : ''})`);
  for (const d of o.removed) L.push(`  − ${d.id} (${d.type}${d.site ? `, site ${d.site}` : ''})`);
  for (const r of o.renamed) L.push(`  ~ ${r.from} → ${r.to} (id renamed)`);
  for (const r of o.relabelled) L.push(`  ~ ${r.id}: ${Object.entries(r.changes).map(([k, [a, b]]) => `${k} "${a}" → "${b}"`).join(', ')}`);
  for (const r of o.resized) L.push(`  ~ ${r.id}: ${r.from} → ${r.to} members`);
  for (const s of o.sitesAdded) L.push(`  + site ${s.id} (${s.name})`);
  for (const s of o.sitesRemoved) L.push(`  − site ${s.id} (${s.name})`);
  for (const s of o.sitesRenamed) L.push(`  ~ site ${s.id}: "${s.from.name}" → "${s.to.name}"`);
  for (const l of o.linksAdded) L.push(`  + ${l.kind} ${l.from} → ${l.to} (${l.type})`);
  for (const l of o.linksRemoved) L.push(`  − ${l.kind} ${l.from} → ${l.to} (${l.type})`);
  return L;
}

// ---------- apply ----------
// footprint of a scene node on the floor: [w, d, h] (boxes by size or their component's size, shapes)
const sizeCache = {};
function sizeOf(n) {
  if (Array.isArray(n.size)) return n.size;
  if (n.use) { if (!(n.use in sizeCache)) { try { sizeCache[n.use] = component(n.use).params?.size ?? null; } catch { sizeCache[n.use] = null; } } const s = sizeCache[n.use]; if (Array.isArray(s)) return n.facing === 'x' ? [s[1], s[0], s[2]] : s; }
  if (n.kind === 'shape') { const s = SHAPES[n.shape ?? 'box']?.size ?? SHAPES.box.size; return n.facing === 'x' ? [s[1], s[0], s[2]] : s; }
  return null;
}
const rectOf = n => { const s = sizeOf(n); return n.at && s ? { x: n.at[0], y: n.at[1], w: s[0], d: s[1] } : null; };
const overlaps = (a, b, m = 0.6) => a.x < b.x + b.w + m && a.x + a.w > b.x - m && a.y < b.y + b.d + m && a.y + a.d > b.y - m;
function freeSpot(r, rects) {
  for (const j of [0, 1, 2, 3, 4, 6, 8, 10, 13]) for (const i of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const q = { ...r, x: r2(r.x + i * 1.5), y: r2(r.y + j * 1.5) };
    if (!rects.some(o => overlaps(q, o))) return q;
  }
  return r;
}
// a point on the edge of R facing q, then an L-shaped floor route
function edgeToward(R, q) {
  const cx = R.x + R.w / 2, cy = R.y + R.d / 2, dx = q[0] - cx, dy = q[1] - cy;
  if (Math.abs(dx) * R.d > Math.abs(dy) * R.w) return [r2(dx > 0 ? R.x + R.w : R.x), r2(cy)];
  return [r2(cx), r2(dy > 0 ? R.y + R.d : R.y)];
}
function lRoute(A, B) {
  const ca = [A.x + A.w / 2, A.y + A.d / 2], cb = [B.x + B.w / 2, B.y + B.d / 2];
  const horiz = Math.abs(cb[0] - ca[0]) >= Math.abs(cb[1] - ca[1]);
  const a = edgeToward(A, horiz ? [cb[0], ca[1]] : [ca[0], cb[1]]);
  const b = edgeToward(B, horiz ? [a[0], cb[1]] : [cb[0], a[1]]);
  const mid = horiz ? [b[0], a[1]] : [a[0], b[1]];
  return [a, mid, b].filter((p, i, arr) => !i || Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) > 1e-6);
}
export function detachedApply(scene, input) {
  const { M, out: o } = detachedDiff(scene, input), log = [];
  const nodes = scene.nodes.map(n => ({ ...n }));
  const refId = r => (r && r.includes(':') ? r.slice(r.indexOf(':') + 1) : null);
  // 1. renames: every id, ref and path anchor of the device and its members
  const map = {};
  for (const r of o.renamed) { map[r.from] = r.to; Object.assign(map, r.members); }
  const sw = v => (typeof v === 'string' ? (map[v] ?? v.replace(/^([^:]+)(:.*)$/, (m, a, b) => (map[a] ? map[a] + b : m))) : v);
  const swKey = k => k.replace(/^(link|rel):([^>]+)>([^#]+)#(.*)$/, (m, p, a, b, t) => `${p}:${map[a] ?? a}>${map[b] ?? b}#${t}`);
  if (o.renamed.length) for (const n of nodes) {
    for (const k of ['id', 'for', 'from', 'to']) if (typeof n[k] === 'string') n[k] = sw(n[k]);
    for (const k of ['under', 'on']) if (n[k] != null) n[k] = Array.isArray(n[k]) ? n[k].map(sw) : sw(n[k]);
    if (Array.isArray(n.path)) n.path = n.path.map(p => (typeof p === 'string' ? sw(p) : p));
    if (n.model) n.model = n.model.startsWith('link:') || n.model.startsWith('rel:') ? swKey(n.model) : n.model.replace(/^(dev|tag):(.*)$/, (m, p, id) => `${p}:${map[id] ?? id}`);
  }
  for (const r of o.renamed) log.push(`renamed ${r.from} → ${r.to}`);
  // 2. removals: devices (their nodes, links to them, own nodes that point at them), links, sites
  const removedIds = new Set(o.removed.flatMap(d => [d.id, ...d.members]));
  const deadLinks = new Set(o.linksRemoved.map(l => swKey(`${l.kind === 'relation' ? 'rel' : 'link'}:${l.key}`)));
  const deadSites = new Set(o.sitesRemoved.map(s => s.id));
  const pointsAt = n => [n.for, n.from, n.to, ...[].concat(n.under ?? []), ...[].concat(Array.isArray(n.on) ? n.on : []), ...(Array.isArray(n.path) ? n.path.filter(p => typeof p === 'string').map(p => p.split(':')[0]) : [])].some(v => removedIds.has(v));
  const keep = [];
  let ownGone = 0;
  for (const n of nodes) {
    const kind = n.model?.split(':')[0], id = refId(n.model);
    if ((kind === 'dev' || kind === 'tag') && o.removed.some(d => d.id === id)) continue;
    if ((kind === 'link' || kind === 'rel') && deadLinks.has(n.model)) continue;
    if (kind === 'site' && deadSites.has(id)) continue;
    if ((!n.model || kind === 'note' || kind === 'deco') && pointsAt(n)) { ownGone++; log.push(`removed ${n.model ? 'the annotation' : 'your node'} ${n.use ?? n.kind}${n.id ? ` "${n.id}"` : ''}: it points at a removed device`); continue; }
    keep.push(n);
  }
  for (const d of o.removed) log.push(`removed ${d.id} and its nodes`);
  for (const l of o.linksRemoved) log.push(`removed ${l.kind} ${l.from} → ${l.to}`);
  // 3. relabels: tags whose text is still the generated one follow the model; edited tags are kept
  const fresh = detachedScene(input).scene, freshTag = {};
  for (const n of fresh.nodes) if (n.model?.startsWith('tag:')) freshTag[n.model.slice(4)] = n;
  for (const r of o.relabelled) {
    const t = keep.find(n => n.model === `tag:${r.id}`), oldTag = scene.source.snapshot.devices[Object.keys(map).find(k => map[k] === r.id) ?? r.id]?.tag, ft = freshTag[r.id];
    if (!t || !ft) continue;
    if (oldTag && (t.title !== oldTag.title || t.sub !== oldTag.sub)) { log.push(`kept your tag text on ${r.id} (the model's label changed: ${JSON.stringify(r.changes)})`); continue; }
    t.title = ft.title; t.sub = ft.sub; log.push(`relabelled ${r.id}`);
  }
  for (const s of o.sitesRenamed) {
    const z = keep.find(n => n.model === `site:${s.id}` && n.use === 'zone');
    if (z && Array.isArray(z.label)) z.label = z.label.map((l, i) => (i === 0 && l.text === s.from.name ? { ...l, text: s.to.name } : i === 1 && l.text === s.from.sub ? { ...l, text: s.to.sub ?? '' } : l));
    log.push(`site ${s.id} renamed`);
  }
  // 4. additions: devices where the generator puts them, shifted like their site's devices in the art, pushed aside
  const at = {}, freshAt = {};
  for (const n of keep) if (n.model?.startsWith('dev:') && n.at && n.id) (at[refId(n.model)] ??= []).push(n);
  for (const n of fresh.nodes) if (n.model?.startsWith('dev:') && n.at && n.id) (freshAt[refId(n.model)] ??= []).push(n);
  const corner = list => [Math.min(...list.map(n => n.at[0])), Math.min(...list.map(n => n.at[1]))];
  const shiftOf = site => {
    const ds = Object.keys(at).filter(id => freshAt[id] && M.byId[id]?.site === site), all = Object.keys(at).filter(id => freshAt[id]);
    const use = ds.length ? ds : all; if (!use.length) return [0, 0];
    const d = use.map(id => { const a = corner(at[id]), f = corner(freshAt[id]); return [a[0] - f[0], a[1] - f[1]]; });
    return [r2(d.reduce((s, v) => s + v[0], 0) / d.length), r2(d.reduce((s, v) => s + v[1], 0) / d.length)];
  };
  // the art's scale: how much smaller or larger its boxes are than the generator's (median over the kept devices), so
  // an added device matches its neighbours
  const ratios = Object.keys(at).filter(id => freshAt[id]).map(id => { const a = sizeOf(at[id][0]), f = sizeOf(freshAt[id][0]); return a && f ? a[0] / f[0] : null; }).filter(Boolean).sort((p, q) => p - q);
  const k = ratios.length ? r2(ratios[Math.floor(ratios.length / 2)]) : 1;
  const scaled = n => { if (k === 1 || !n.at || n.use === 'glow' || n.use === 'vm-layer') return n; const sz = sizeOf(n); return { ...n, ...(sz && n.use !== 'cloud' ? { size: sz.map(v => r2(v * k)) } : {}), ...(n.at[2] ? { at: [n.at[0], n.at[1], r2(n.at[2] * k)] } : {}) }; };
  const rects = () => keep.filter(n => n.at && (n.use || n.kind === 'shape') && !['tag', 'glow', 'badge', 'zone', 'cloud', 'platform', 'level'].includes(n.use)).map(rectOf).filter(Boolean);
  const insertAt = keep.findIndex(n => n.use === 'tag');
  const addNodes = [], addTags = [];
  const resized = new Set(o.resized.map(r => r.id));
  for (const d of [...o.added.map(a => a.id), ...resized]) {
    const fn = fresh.nodes.filter(n => n.model === `dev:${d}`).map(scaled), ft = fresh.nodes.filter(n => n.model === `tag:${d}`);
    if (!fn.length) continue;
    let dx, dy;
    if (resized.has(d) && at[d]) {   // the same place in the art, the new member count
      const a = corner(at[d]), f = corner(fn.filter(n => n.at)); [dx, dy] = [a[0] - f[0], a[1] - f[1]];
      for (let i = keep.length - 1; i >= 0; i--) if (keep[i].model === `dev:${d}` || keep[i].model === `tag:${d}`) keep.splice(i, 1);
    } else {
      const sh = shiftOf(M.byId[d].site), boxes = fn.filter(n => n.at && n.id), r0 = boxes.map(rectOf).filter(Boolean);
      const bb = r0.length ? { x: Math.min(...r0.map(r => r.x)) + sh[0], y: Math.min(...r0.map(r => r.y)) + sh[1], w: Math.max(...r0.map(r => r.x + r.w)) - Math.min(...r0.map(r => r.x)), d: Math.max(...r0.map(r => r.y + r.d)) - Math.min(...r0.map(r => r.y)) } : null;
      const q = bb ? freeSpot(bb, [...rects(), ...addNodes.map(rectOf).filter(Boolean)]) : null;
      dx = q ? q.x - (bb.x - sh[0]) : sh[0]; dy = q ? q.y - (bb.y - sh[1]) : sh[1];
    }
    for (const n of fn) addNodes.push(n.at ? { ...n, at: [r2(n.at[0] + dx), r2(n.at[1] + dy), ...n.at.slice(2)] } : { ...n });
    addTags.push(...ft.map(n => ({ ...n })));
    const p0 = addNodes.find(n => n.model === `dev:${d}` && n.at);
    log.push(resized.has(d) ? `${d}: redrawn with its new member count at its place` : `added ${d} at [${r2(p0?.at[0])}, ${r2(p0?.at[1])}] (check its place)`);
  }
  keep.splice(insertAt < 0 ? keep.length : insertAt, 0, ...addNodes);
  keep.push(...addTags);
  // new sites: the generator's zone, shifted like the art overall
  for (const s of o.sitesAdded) { const z = fresh.nodes.find(n => n.model === `site:${s.id}` && n.use === 'zone'); if (z) { const [sx, sy] = shiftOf(null); keep.unshift({ ...z, poly: z.poly.map(p => [r2(p[0] + sx), r2(p[1] + sy)]) }); log.push(`added site ${s.id} (zone)`); } }
  // added links: lines on a floor route between the art's boxes (relation arcs connect by id)
  const boxOf = id => {
    if (!M.byId[id]) { const n = keep.find(x => x.id === id && x.at); return n ? rectOf(n) : null; }   // a cluster member
    const ns = keep.filter(n => n.model === `dev:${id}` && n.at && n.id && n.use !== 'glow'), c = ns.find(n => n.use === 'cloud');
    if (c) return { x: c.at[0] - 0.5, y: c.at[1] - 0.5, w: 1, d: 1 };
    const rs = ns.map(rectOf).filter(Boolean);
    return rs.length ? { x: Math.min(...rs.map(r => r.x)), y: Math.min(...rs.map(r => r.y)), w: Math.max(...rs.map(r => r.x + r.w)) - Math.min(...rs.map(r => r.x)), d: Math.max(...rs.map(r => r.y + r.d)) - Math.min(...rs.map(r => r.y)) } : null;
  };
  const lineAt = keep.findIndex(n => n.model?.startsWith('link:') || n.model?.startsWith('rel:'));
  const newLinks = [];
  for (const l of o.linksAdded) {
    const ref = `${l.kind === 'relation' ? 'rel' : 'link'}:${l.key}`, fl = fresh.nodes.filter(n => n.model === ref && n.use !== 'tunnel' && n.use !== 'badge');
    if (!fl.length) continue;
    const A = boxOf(l.from), B = boxOf(l.to);
    for (const n of fl) {
      if (n.use === 'arc') { newLinks.push({ ...n }); continue; }
      if (!A || !B) continue;
      newLinks.push({ ...n, path: lRoute(A, B) });
      break;
    }
    log.push(`added ${l.kind} ${l.from} → ${l.to}`);
  }
  if (newLinks.some(n => n.use === 'arc')) keep.push(...newLinks.filter(n => n.use === 'arc'));
  keep.splice(lineAt < 0 ? 0 : lineAt, 0, ...newLinks.filter(n => n.use !== 'arc'));
  // link types used by new links
  const links = { ...(scene.links ?? {}) };
  for (const l of o.linksAdded) if (!links[l.type] && M.linkTypes[l.type]) links[l.type] = M.linkTypes[l.type];
  const own = keep.filter(n => !n.model).length;
  const res = { ...scene, links, nodes: keep, source: { ...scene.source, snapshot: snapshotOf(M, { nodes: keep }) } };
  return { scene: res, diff: o, log, own, ownGone };
}

// one JSON-able result per command (CLI here and the skill's "model detach|diff|apply")
export function detachCommand(cmd, a, b, { out } = {}) {
  if (cmd === 'detach') { if (!a || !out) throw new Error('usage: detach <model.json> --out <file.iso.json>'); return { ok: true, ...detachModel(a, out) }; }
  if (cmd !== 'diff' && cmd !== 'apply') throw new Error('usage: detach <model.json> --out <file.iso.json> | diff <file.iso.json> [<model.json>] | apply <file.iso.json> [<model.json>] [--out <file>]');
  if (!a) throw new Error(`usage: ${cmd} <file.iso.json> [<model.json>]`);
  const scene = JSON.parse(fs.readFileSync(a, 'utf8'));
  if (scene.source?.kind !== 'detached-iso') throw new Error(`${a}: not a detached iso scene (no "source"); make one with "detach"`);
  const mf = b ?? path.resolve(path.dirname(path.resolve(a)), scene.source.model), input = JSON.parse(fs.readFileSync(mf, 'utf8'));
  if (cmd === 'diff') { const { out: o } = detachedDiff(scene, input); return { ok: true, summary: detachSummary(o), details: detachDetails(o).map(l => l.trim()), changes: o }; }
  const r = detachedApply(scene, input), dest = path.resolve(out ?? a);
  writeScene(dest, r.scene);
  return { ok: true, out: dest, summary: detachSummary(r.diff), log: r.log, ownNodes: r.own, ownRemoved: r.ownGone };
}

// ---------- CLI ----------
if (process.argv?.[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'tools', 'detach.mjs')) {
  const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; }, json = argv.includes('--json');
  const [cmd, a, b] = argv.filter((x, i) => !x.startsWith('--') && argv[i - 1] !== '--out');
  try {
    const r = detachCommand(cmd, a, b, { out: opt('--out') });
    if (json) console.log(JSON.stringify(r));
    else if (cmd === 'detach') console.log(`detached ${a} -> ${r.out}: ${r.nodes} nodes, ${r.devices} devices linked to the model`);
    else if (cmd === 'diff') { console.log(`${r.summary}${r.changes.total ? ' — apply?' : ''}`); for (const l of r.details) console.log('  ' + l); if (r.changes.total) console.log(`apply with: node tools/detach.mjs apply ${a}${b ? ' ' + b : ''}`); }
    else { console.log(`${r.summary} -> applied to ${r.out}`); for (const l of r.log) console.log('  ' + l); console.log(`  your own nodes: ${r.ownNodes} kept${r.ownRemoved ? `, ${r.ownRemoved} removed (they pointed at removed devices)` : ''}`); }
  } catch (e) {
    if (json) console.log(JSON.stringify({ ok: false, error: e.message })); else console.error(e.message);
    process.exitCode = 1;
  }
}
