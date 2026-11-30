// What the diagram editor needs from the engine, without any file access, so the same code runs in the local
// server (tools/edit.mjs) and in the browser (standalone editor file, tools/standalone.mjs):
//   editorScenes(doc)                  -> { "2d", iso, "rack-<site>"…, racks: scene | Error }   (each view on its own;
//                                         hidden: .scope = what each view leaves out, .markWarnings,
//                                         .isoReport = the 3D layout report: devices, sites with their platforms)
//   editorPorts(doc)                   -> the resolved ports per device (given or preset)
//   editorPresets(doc)                 -> the ports text that is assumed per device without "ports"
//   editorInventory(doc)               -> { rows, sites, error? }: every device with its ports, supplies, consumption and
//                                         source, the totals per rack and site (inventoryCsv / inventoryTable take it)
//   editorLoads(doc)                   -> { sites, findings }: the totals per site and rack, what does not fit together
//   rackPorts(scene, audience)         -> every drawn port of a rack scene with its rectangle
//   groupNames(type, n, lang)          -> names to offer for a device group of n devices of a type ([] = none), never set by
//                                         itself; "names" of the user's always win (engine/i18n.mjs, in the page's InfraEngine)
//   groupPlural(type, lang, role?)     -> the title of a device group without a name; role: the kind of a generic component
//   editorRacks(doc)                   -> the rack scenes alone (without annotations): a drop in the rack view tried out
//   editorRender(doc, audience, ids)   -> { <view>: { svg, width, height, scene, unit, warnings } | { error } }
//   editorMeta(doc)                    -> sites, devices (members, template), expanded links / relations with raw index
//   editorTheme(design?, colors?)      -> colour tokens, font, link table and glow settings of a design with a company palette on top
//                                         (editors draw in its look)
// doc: the model file's JSON ({ "model": {...} } or the model itself). ids: true tags drawn nodes (build "ids").
import { build, theme } from '../engine/scene.mjs';
import { normalise, to2d, toIso, toSiteRacks, rackScenes, devicePorts, presetOf, annotate, withLook, MODEL_REFS, ISO_INFO, memberEnds, modelInventory, modelLoads, modelFindings } from './model.mjs';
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

function rackViews(M, out) {
  let racks;
  try { racks = toSiteRacks(M); } catch (e) { racks = e; }
  if (!(racks instanceof Error)) return Object.assign(out, rackScenes(M, racks));
  for (const k of [...M.sites.map(s => `rack-${s.id}`), 'racks']) out[k] = racks;
  return out;
}
// the resolved ports of every device and member of a model (tools/model.mjs devicePorts)
export const editorPorts = doc => devicePorts(normalise(doc));
// { "<device or member id>": ports text of its type }: what is assumed (drawn pale) without "ports"
export const editorPresets = doc => Object.fromEntries(normalise(doc).devices.flatMap(d => d.members.map(m => [m.id, presetOf(d)])));
// the inventory and the totals (engine/power.mjs), texts in the model's language; racks that cannot be placed: the rows
// without their places and no totals, and why
export function editorInventory(doc) {
  const M = normalise(doc);
  let per = null, error = null;
  try { per = toSiteRacks(M); } catch (e) { error = e.message; }
  return { ...modelInventory(M, per), ...(error ? { error } : {}) };
}
export function editorLoads(doc) {
  const M = normalise(doc), per = toSiteRacks(M);
  return { sites: modelLoads(M, per), findings: modelFindings(M, per, M.language) };
}
// every drawn port of a rack scene: [{ device, rack, side, group, port, kind, speed?, type?, assumed, x, y, w, h }], in px
// of the picture (the viewBox of its SVG); rack: the index in scene.racks. Flat racks only. In "ids" mode the drawn ports
// carry data-port, data-group and data-kind inside the <g data-id> of their device
export function rackPorts(scene, audience) {
  const items = build(scene, { audience, geometry: true }).geometry?.items ?? [], racks = items.filter(i => i.kind === 'rack');
  return items.filter(i => i.ports).flatMap(i => i.ports.map(({ name, group, kind, speed, type, x, y, w, h }) => { const R = racks.find(r => r.rack === i.rack);
    return { device: i.id, rack: R.src ?? R.rack, side: R.side ?? 'front', group, port: name, kind, ...(speed ? { speed } : {}), ...(type ? { type } : {}), assumed: i.assumed, x, y, w, h }; }));
}
export function editorRacks(doc) {
  const M = normalise(doc), out = rackViews(M, {});
  withLook(out, M.look);
  return out;
}

// the scenes of tools/model.mjs generate(), each view on its own, so that an error in one (e.g. colliding rack
// overrides) leaves the others usable
export function editorScenes(doc) {
  const M = normalise(doc), notes = modelOf(doc).annotations ?? {}, out = {};
  const one = (name, f) => { try { out[name] = f(); } catch (e) { out[name] = e; } };
  one('2d', () => annotate(to2d(M), notes['2d'], '2d'));
  let isoReport = null;
  one('iso', () => { const s = toIso(M); isoReport = ISO_INFO.get(s)?.report ?? null; return annotate(s, notes.iso, 'iso'); });
  rackViews(M, out);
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
