// What the diagram editor needs from the engine, without any file access, so the same code runs in the local
// server (tools/edit.mjs) and in the browser (standalone editor file, tools/standalone.mjs):
//   editorScenes(doc)                  -> { "2d", iso, "rack-<site>"…, racks: scene | Error }   (each view on its own;
//                                         hidden: .scope = what each view leaves out, .markWarnings,
//                                         .isoReport = the 3D layout report: devices, sites with their platforms)
//   editorRender(doc, audience, ids)   -> { <view>: { svg, width, height, scene, unit, warnings } | { error } }
//   editorMeta(doc)                    -> sites, devices (members, template), expanded links / relations with raw index
//   editorTheme(design?, colors?)      -> colour tokens, font, link table and glow settings of a design with a company palette on top
//                                         (editors draw in its look)
// doc: the model file's JSON ({ "model": {...} } or the model itself). ids: true tags drawn nodes (build "ids").
import { build, theme } from '../engine/scene.mjs';
import { normalise, to2d, toIso, toSiteRacks, annotate, withLook, MODEL_REFS, ISO_INFO, memberEnds } from './model.mjs';
import { applyMarks, renderScope } from './marks.mjs';

const modelOf = doc => doc.model ?? doc;

export function editorMeta(doc) {
  const raw = modelOf(doc);
  const tagged = { ...raw, links: (raw.links ?? []).map((l, i) => ({ ...l, _src: i })), relations: (raw.relations ?? []).map((l, i) => ({ ...l, _src: i })) };
  const M = normalise(tagged);
  return {
    sites: M.sites.map(s => ({ id: s.id, name: s.name, sub: s.sub })),
    devices: M.devices.map(d => ({ id: d.id, site: d.site, type: d.type, tier: d.t.tier, label: d.label, sub: d.sub, group: d.group, views: d.views,
      members: d.members.map(m => m.id), template: !(raw.devices ?? []).some(r => r.id === d.id) })),
    links: M.links.map(l => ({ from: l.from, to: l.to, type: l.type, src: l._src, ...memberEnds(l) })),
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
  let isoReport = null;
  one('iso', () => { const s = toIso(M); isoReport = ISO_INFO.get(s)?.report ?? null; return annotate(s, notes.iso, 'iso'); });
  let racks;
  try { racks = toSiteRacks(M); } catch (e) { racks = e; }
  M.sites.forEach((s, i) => { out[`rack-${s.id}`] = racks instanceof Error ? racks : { view: 'rack', racks: racks[i] }; });
  out.racks = racks instanceof Error ? racks : { view: 'rack', racks: racks.flat() };
  // anchored annotations (tools/marks.mjs); the render scope and the annotation warnings as hidden properties (the
  // scenes stay the only enumerable keys)
  const marks = applyMarks(out, M, modelOf(doc), MODEL_REFS);
  withLook(out, M.look);   // the model's design and company colours ("design", "colors") in every scene
  Object.defineProperty(out, 'scope', { value: renderScope(doc, M, marks), enumerable: false });
  Object.defineProperty(out, 'isoReport', { value: isoReport, enumerable: false });
  Object.defineProperty(out, 'markWarnings', { value: [...new Set(Object.values(marks).flatMap(m => m.warnings))], enumerable: false });
  return out;
}

export function editorTheme(design, colors) {
  const th = theme({ ...(design ? { design } : {}), ...(colors ? { colors } : {}) });
  return { name: th.name, color: th.tokens.color, font: th.tokens.font, links: th.links, glow: th.components.glow ?? null };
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
