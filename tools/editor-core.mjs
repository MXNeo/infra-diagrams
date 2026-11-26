// What the diagram editor needs from the engine, without any file access, so the same code runs in the local
// server (tools/edit.mjs) and in the browser (standalone editor file, tools/standalone.mjs):
//   editorScenes(doc)                  -> { "2d", iso, "rack-<site>"…, racks: scene | Error }   (each view on its own)
//   editorRender(doc, audience, ids)   -> { <view>: { svg, width, height, scene, unit, warnings } | { error } }
//   editorMeta(doc)                    -> sites, devices (members, template), expanded links / relations with raw index
// doc: the model file's JSON ({ "model": {...} } or the model itself). ids: true tags drawn nodes (build "ids").
import { build, theme } from '../engine/scene.mjs';
import { normalise, to2d, toIso, toRacks, annotate } from './model.mjs';

const modelOf = doc => doc.model ?? doc;

export function editorMeta(doc) {
  const raw = modelOf(doc);
  const tagged = { ...raw, links: (raw.links ?? []).map((l, i) => ({ ...l, _src: i })), relations: (raw.relations ?? []).map((l, i) => ({ ...l, _src: i })) };
  const M = normalise(tagged);
  return {
    sites: M.sites.map(s => ({ id: s.id, name: s.name, sub: s.sub })),
    devices: M.devices.map(d => ({ id: d.id, site: d.site, type: d.type, tier: d.t.tier, label: d.label, sub: d.sub, group: d.group, views: d.views,
      members: d.members.map(m => m.id), template: !(raw.devices ?? []).some(r => r.id === d.id) })),
    links: M.links.map(l => ({ from: l.from, to: l.to, type: l.type, src: l._src })),
    relations: M.relations.map(l => ({ from: l.from, to: l.to, type: l.type, src: l._src })),
    linkTypes: Object.keys(M.linkTypes),
  };
}

// the scenes of tools/model.mjs generate(), each view on its own, so that an error in one (e.g. colliding rack
// overrides) leaves the others usable
export function editorScenes(doc) {
  const M = normalise(doc), notes = modelOf(doc).annotations ?? {}, out = {};
  const one = (name, f) => { try { out[name] = f(); } catch (e) { out[name] = e; } };
  one('2d', () => annotate(to2d(M), notes['2d'], '2d'));
  one('iso', () => annotate(toIso(M), notes.iso, 'iso'));
  let racks;
  try { racks = toRacks(M); } catch (e) { racks = e; }
  M.sites.forEach((s, i) => { out[`rack-${s.id}`] = racks instanceof Error ? racks : { view: 'rack', racks: [racks[i]] }; });
  out.racks = racks instanceof Error ? racks : { view: 'rack', racks };
  return out;
}

export function editorRender(doc, audience, ids) {
  const views = {};
  for (const [name, scene] of Object.entries(editorScenes(doc))) {
    try {
      if (scene instanceof Error) throw scene;
      const out = build(scene, { audience, ids });
      const unit = scene.view === '2d' ? scene.unit ?? 20 : scene.view === 'rack' ? null : scene.unit ?? theme(scene).tokens.unit ?? 40;
      views[name] = { svg: out.svg, width: out.width, height: out.height, scene, unit, warnings: out.warnings };
    } catch (e) { views[name] = { error: e.message }; }
  }
  return views;
}
