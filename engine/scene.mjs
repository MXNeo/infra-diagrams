// Scene JSON -> SVG. Nodes either use a library component ("use") or a raw primitive ("kind").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Iso, KINDS, color, imageSize } from './iso.mjs';
import { expandSites } from './sites.mjs';
import { rack } from './rack.mjs';
import { build2d } from './flat.mjs';
import { levels } from './levels.mjs';
import { isLib, libVendor, libItem, libraryDir } from './library.mjs';
import { isoMarkAnchor } from './marks.mjs';
import { shapeSize } from './generic.mjs';
import { tr, linkTexts, languageOf } from './i18n.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));

export const tokens = () => readJSON(path.join(ROOT, 'tokens.json'));

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// objects merge recursively, arrays and scalars replace
export function merge(a, b) {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = merge(a[k], v);
  return out;
}

// "extends": a component inherits kind and params from another one. th: theme with per-scene component overrides
// (design "components" + scene "components"), applied to the base too, so "client" also reaches "client-windows"
export function resolve(comp, th) {
  if (!comp.extends) return comp;
  const base = component(comp.extends, th);
  return { ...comp, kind: base.kind, params: merge(base.params, comp.params ?? {}) };
}

const override = (comp, th, name) => (th?.components?.[name] ? { ...comp, params: merge(comp.params, th.components[name]) } : comp);

// ---------- error messages: name the close matches ----------
function editDistance(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
}
// up to five names of list close to name (typo distance, or one contains the other), closest first
export function closeMatches(name, list, max = 5) {
  const n = String(name).toLowerCase();
  return [...new Set(list)].map(x => ({ x, d: editDistance(n, x.toLowerCase()) - (x.toLowerCase().includes(n) || n.includes(x.toLowerCase()) ? 2 : 0) }))
    .filter(({ x, d }) => d <= Math.max(2, Math.floor(x.length / 3))).sort((a, b) => a.d - b.d || a.x.localeCompare(b.x)).slice(0, max).map(({ x }) => x);
}
export const similar = (name, list) => { const c = closeMatches(name, list); return c.length ? ` Did you mean: ${c.map(x => `"${x}"`).join(', ')}?` : ''; };
// a node in error messages: its id, else its position in the scene, plus what it uses
export const nodeLabel = (n, i) => `${n.id != null ? `"${n.id}"` : `#${i + 1}`}${n.use ? ` ("use": "${n.use}")` : n.kind ? ` ("kind": "${n.kind}")` : ''}`;

export const componentNames = () => fs.readdirSync(path.join(ROOT, 'components')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
// primitives of the 2D view (engine/flat.mjs), for the hint on "use": "<primitive>"
export const KINDS_2D = ['group', 'device', 'hub', 'cloud', 'zone', 'text', 'link', 'glow', 'arc', 'mark'];

// "name" = approved component, "staging:name/A" = candidate still in review.
// self = false leaves out the override for the component's own name (the caller merges it after the kind override)
// kinds: primitives of the calling view; "use" with one of them (and no component of that name) gets the hint "kind"
export function component(name, th, self = true, kinds = KINDS) {
  const staged = name.match(/^staging:([\w-]+)\/([A-Z])$/);
  if (staged) {
    const c = resolve(readJSON(path.join(ROOT, 'staging', staged[1], `${staged[2]}.json`)), th);
    return self ? override(c, th, staged[1]) : c;
  }
  const f = path.join(ROOT, 'components', `${name}.json`);
  if (!fs.existsSync(f)) {
    if (kinds.includes(name)) throw new Error(`"${name}" is a primitive, not a component: write "kind": "${name}" instead of "use": "${name}" (parameters: catalog.md, primitives).`);
    throw new Error(`component "${name}" not in library (components/${name}.json).${similar(name, [...componentNames(), ...kinds])} All components: catalog.md.`);
  }
  const c = resolve(readJSON(f), th);
  return self ? override(c, th, name) : c;
}

// params of a style component (legend, crossing, brand-text, diagram-2d, rack): the candidate under review if it has
// that kind, else the approved one ({} before approval), then the theme's override for that name
export function styleParams(name, th, candidate) {
  const f = path.join(ROOT, 'components', `${name}.json`);
  const p = candidate?.kind === name ? candidate.params : fs.existsSync(f) ? component(name).params : {};
  return th?.components?.[name] ? merge(p, th.components[name]) : p;
}

// style of the drawn device fronts (engine/fronts.mjs) for all views: a family candidate's "fronts" (review), a
// "fronts" candidate, the approved components/fronts.json, then the theme's "fronts" override. palette: the design's
// rack palette (chassis colours) plus the fronts' own; own: only the fronts' palette (the rack merges its own first)
export function frontStyle(th, candidate) {
  const p = candidate?.kind === 'family' ? merge(styleParams('fronts', th), candidate.fronts ?? {}) : styleParams('fronts', th, candidate);
  return { ...p, own: p.palette, palette: merge(th?.components?.rack?.palette ?? {}, p.palette ?? {}) };
}

// "fitFront": true on a box: its height follows the aspect ratio of the front's brand image (role in brands.json or
// "lib:" reference), in whole rack units of 0.8, for every audience (also when extern shows the drawn fallback)
function fitFront(p, ctx) {
  const b = p.faces?.front?.brand;
  if (!b) return;
  const { id: id0, asset = 'mark' } = typeof b === 'string' ? { id: b } : b, id = id0 ?? (isLib(asset) ? libVendor(asset) : null);
  const src = isLib(asset) ? asset : id != null ? ctx.brands[id]?.assets?.[asset] : null;
  if (!src) return;
  const [w, d] = p.size, aspect = isLib(src) ? libItem(src, ctx.library).aspect : (([iw, ih]) => iw / ih)(imageSize(path.resolve(ROOT, src)));
  p.size = [w, d, Math.max(1, Math.round(w / aspect / 0.8)) * 0.8];
}

// ---------- designs ----------
// designs/<name>.json: { name, label, note, tokens, links, components }; "staging:<name>/A" = design candidate
// English names of designs whose file keeps its original name ("design": "classic" = designs/klassisch.json)
export const DESIGN_ALIASES = { classic: 'klassisch' };

export function design(name0) {
  const name = DESIGN_ALIASES[name0] ?? name0;
  const staged = name.match(/^staging:([\w-]+)\/([A-Z])$/);
  const f = staged ? path.join(ROOT, 'staging', staged[1], `${staged[2]}.json`) : path.join(ROOT, 'designs', `${name}.json`);
  if (!fs.existsSync(f)) {
    const review = fs.existsSync(path.join(ROOT, 'staging', name)) ? ` - still in review, candidate with "design": "staging:${name}/A"` : '';
    const names = [...fs.readdirSync(path.join(ROOT, 'designs')).filter(x => x.endsWith('.json')).map(x => x.slice(0, -5)), ...Object.keys(DESIGN_ALIASES)].sort();
    throw new Error(`design "${name}" not found (designs/${name}.json)${review}.${similar(name, names)} Designs: ${names.join(', ')}.`);
  }
  return readJSON(f);
}

// colour tokens may name other tokens ("accent": "$navy"); resolved once, so every engine sees plain values
function aliases(col) {
  const out = {};
  for (const [k, v0] of Object.entries(col)) {
    let v = v0;
    for (let i = 0; typeof v === 'string' && v.startsWith('$'); i++) {
      if (i > 9 || col[v.slice(1)] == null) throw new Error(`colour token "${k}": unknown or circular ${v}`);
      v = col[v.slice(1)];
    }
    out[k] = v;
  }
  return out;
}

// colour tokens with the scene's palette ("colors") on top. Derived tokens (tokens.json "derive": the old names
// cyan/navy/..., badge and chevron colours, the grey-blue of zones) keep their own value, but follow their base role
// when the scene palette sets that role and not the derived token itself: "cyan": "accent" takes the value of accent,
// { "mix": ["accent", "#ffffff", 0.9] } a mix of it. Designs do not trigger this, so their pictures stay as they are.
function palette(t, sc) {
  const rules = Object.entries(t.derive ?? {}).filter(([k, r]) => !(k in sc) && (typeof r === 'string' ? r : r.mix[0]) in sc);
  const raw = { ...t.color, ...sc };
  for (const [k, r] of rules) if (typeof r === 'string') raw[k] = `$${r}`;
  const col = aliases(raw);
  for (const [k, r] of rules) if (typeof r !== 'string') {
    const [base, other, f] = r.mix, o = typeof other === 'string' && other.startsWith('$') ? col[other.slice(1)] : other;
    col[k] = color.mix(col[base], o, f);
  }
  return col;
}

// theme of a scene, precedence tokens.json < design < scene:
//   tokens: tokens.json, design "tokens", then scene "colors" (colour tokens, last)
//   links: hypermodern's table < design "links" < scene "links";  components: design < scene "components"
// The design is scene "design" (default hypermodern) or a design candidate under review. Hypermodern has no token
// or component overrides, so scenes without "design" render exactly as before.
export function theme(scene = {}, { candidate } = {}) {
  const base = design('hypermodern');
  const d = candidate?.kind === 'design' ? candidate : scene.design && scene.design !== 'hypermodern' ? design(scene.design) : base;
  const t = merge(tokens(), d.tokens ?? {}), lang = languageOf(scene.language) ?? 'en';   // "language": the engine's own texts (engine/i18n.mjs)
  t.color = palette(t, scene.colors ?? {});
  return {
    name: d.name ?? scene.design,
    tokens: t,
    links: merge(linkTexts(merge(base.links ?? {}, d === base ? {} : d.links ?? {}), lang), scene.links ?? {}),
    components: lang === 'en' ? merge(d.components ?? {}, scene.components ?? {})
      // the design's fixed texts in the language (legend title, VM band), the scene's own on top
      : merge(merge(d.components ?? {}, { legend: { title: tr(lang)(d.components?.legend?.title ?? 'LEGEND') }, 'diagram-2d': { vm: { title: tr(lang)(d.components?.['diagram-2d']?.vm?.title ?? 'Virtual machines') } } }), scene.components ?? {}),
    lang,
  };
}

// colour, dash and width of a connection "type" from the theme's link table (unknown types: {})
export const linkType = (th, type) => (type == null ? null : th.links[type] ?? {});

// brands.json (public, nothing cleared) deep-merged with the private, gitignored brands.local.json of a company
// (own clearances "extern": true, status notes, extra assets; template: brands.local.example.json).
// BRANDS_LOCAL=<file> reads another override file, BRANDS_LOCAL=off ignores it (e.g. for public renders).
export const brandsLocalFile = () => {
  const env = process.env.BRANDS_LOCAL;
  if (env && /^(off|0|false|none)$/i.test(env)) return null;
  const f = env ? path.resolve(env) : path.join(ROOT, 'brands.local.json');
  return fs.existsSync(f) ? f : null;
};
// Image files named in brands.local.json are relative to that file's folder (a workspace keeps its own images in
// <B>/assets/), falling back to the project root (older files with "assets/local/…" next to another override file).
// A role may be { "file": "<path>", "crop": [x0, y0, x1, y1] } (written by "asset add"): the engine crops at render
// time ("<path>#crop=…", engine/iso.mjs imageRef). "lib:" references stay as they are.
export function localAssets(local, dir) {
  const out = {};
  for (const [id, b] of Object.entries(local)) {
    if (!isObj(b) || !isObj(b.assets)) { out[id] = b; continue; }
    const assets = {};
    for (const [role, v] of Object.entries(b.assets)) {
      const { file, crop } = isObj(v) ? v : { file: v };
      if (typeof file !== 'string' || !file || isLib(file)) { assets[role] = isObj(v) ? file : v; continue; }
      const own = path.resolve(dir, file), root = path.resolve(ROOT, file);
      const abs = path.isAbsolute(file) || fs.existsSync(own) || !fs.existsSync(root) ? own : root;
      assets[role] = Array.isArray(crop) && crop.length === 4 ? `${abs}#crop=${crop.join(',')}` : abs;
    }
    out[id] = { ...b, assets };
  }
  return out;
}
export const brands = () => {
  const base = readJSON(path.join(ROOT, 'brands.json')), local = brandsLocalFile();
  return local ? merge(base, localAssets(readJSON(local), path.dirname(local))) : base;
};

// text style for brands rendered without logo, until a "brand-text" component is approved
const BRAND_TEXT = { show: 'name', size: 0.5, fit: 0.8, color: '#ffffff', opacity: 0.7 };

// a brand for a library vendor that brands.json does not know (never cleared for extern)
const libBrand = id => ({ name: id.charAt(0).toUpperCase() + id.slice(1), category: '', extern: false, assets: {} });

// display name of a brand id that no register knows: as given when it has capitals ("NetApp"), else title case
// ("cisco" -> "Cisco", "example-networks" -> "Example Networks")
export const brandName = id => (/[A-Z]/.test(id) ? id : String(id).split(/[-_\s]+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));

// A brand id that is neither in brands.json, brands.local.json nor the scene's "brands" never stops the render: it is
// shown as text (its name, no logo, not cleared) with a warning, in every view. Library vendors are not reported
// (libBrand). Registered once per scene in ctx.brands, so every later lookup sees the same entry.
export function unknownBrand(ctx, id) {
  const b = { name: brandName(String(id)), category: '', extern: false, assets: {} };
  ctx.brands[id] = b;
  ctx.warnings?.add(`brand "${id}" is not in brands.json or brands.local.json: shown as text "${b.name}" (no logo). ` +
    'For another name or a logo add it to brands.local.json (or to "brands" in the scene).');
  return b;
}

// "brand" on a face: the logo for audience "intern" (or a brand cleared with "extern": true), otherwise text.
// "asset" is a role in brands.json or a library reference ("lib:<hersteller>/<slug>", engine/library.mjs; the brand
// then defaults to its vendor); a role in brands.json may point into the library as well.
function brandFace({ brand: ref, ...rest }, ctx) {
  const { id: id0, asset = 'mark', fallback = 'text', text, ...image } = typeof ref === 'string' ? { id: ref } : ref;
  const id = id0 ?? (isLib(asset) ? libVendor(asset) : undefined);
  // a brand slot without a brand ("id": null, generic base devices): the neutral fallback face, nothing reported
  if (id == null) return isObj(fallback) ? merge(rest, fallback) : rest;
  const b = ctx.brands[id] ?? (isLib(asset) || ctx.libVendors?.has(id) ? libBrand(id) : unknownBrand(ctx, id));
  let src = isLib(asset) ? asset : b.assets?.[asset];
  if (isLib(src)) {
    const item = libItem(src, ctx.library);
    ctx.libVendors?.add(item.vendor);
    src = item.src;
  }
  if (src && (ctx.audience === 'intern' || b.extern === true)) return { ...rest, image: { ...image, src } };
  ctx.report.add(`${b.name} (${asset}): ${src ? 'not cleared for extern' : 'no logo on file'}`);
  if (fallback === 'none') return rest;
  if (isObj(fallback)) return merge(rest, fallback);   // a neutral face, e.g. a generic device front
  const st = merge(ctx.text, text ?? {});
  const value = st.show === 'category' ? b.category : b.name;
  return { ...rest, text: { ...st, value: st.upper ? value.toUpperCase() : value } };
}

export function brandify(v, ctx) {
  if (Array.isArray(v)) return v.map(x => brandify(x, ctx));
  if (!isObj(v)) return v;
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, brandify(x, ctx)]));
  // a face image straight from the library ("image": { "src": "lib:…" }) is vendor material: same rules as a brand
  // (its vendor); a brand already on the face (from the component) keeps its fallback
  if (isLib(o.image?.src)) {
    const { image: { src, ...im }, brand, ...rest } = o;
    const b = typeof brand === 'string' ? {} : brand ?? { fallback: 'none' };
    return brandFace({ ...rest, brand: { ...b, ...im, id: libVendor(src), asset: src } }, ctx);
  }
  return o.brand ? brandFace(o, ctx) : o;
}

// ---------- glow on request ----------
// No element glows by default. "glow" on a node asks for the soft light under it, the same as a separate glow node
// with "under": "<id>": true = default tone of the glow component, "gold" = tone from tokens.json "glow" (designs
// change the tones in their "tokens"), "#F2C230" / "$accent" = colour, { "tone", "opacity", "spread", "blur" } =
// glow params. Numbers (and false) are not a glow request: some elements use "glow" for their own edge halo.
export function glowOf(v) {
  if (v === true) return {};
  if (typeof v === 'string') return /^[#$]/.test(v) ? { tone: null, color: v } : { tone: v };
  if (isObj(v)) return v.color != null && v.tone == null ? { ...v, tone: null } : v;
  return null;
}

// nodes with a glow request -> [glow nodes (first, like a hand-placed glow), nodes without the request]. A host
// without "id" gets one, the glow needs it. make(spec, id) builds the glow node of the view.
export function glowRequests(list, make, prefix = 'glow-host') {
  const glows = [];
  const strip = (n, i) => {
    const g = glowOf(n.glow);
    if (!g) return n;
    const { glow, ...rest } = n, id = n.id ?? `${prefix}-${i}`;
    glows.push(make(g, id));
    return { ...rest, id };
  };
  return { glows, nodes: list.map(strip), strip };
}

// footprint [x, y, w, d] of a node for "under": boxes (devices, platforms, levels) by at/size, zones by their
// polygon, clouds around their centre
function footprint(t) {
  const p = t.params;
  if (Array.isArray(p.poly)) {
    const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
  }
  if (t.kind === 'cloud') { const [x, y] = p.at ?? [0, 0], s = p.size ?? 3; return [x - s / 2, y - s * 0.35, s, s * 0.7]; }
  const [x, y] = p.at ?? [0, 0], [w, d] = p.size ?? [1, 1];
  return [x, y, w, d];
}

// how crossing floor beams are drawn, until a "crossing" component is approved
const CROSSING = { mode: 'bridge', height: 0.5, ramp: 0.8, clear: 0.2, gap: 0.2 };

// where two floor beams cross, the upper one (higher "level", on a tie the later node) either bridges
// over the lower one ("bridge") or the lower one gets a gap ("gap")
function crossBeams(nodes, style) {
  const floor = n => n.kind === 'beam' && (n.params.z ?? 0) - (n.params.base ?? 0) + (n.params.thick ?? 0.1) <= 0.25;
  const segs = p => {
    const out = [];
    let s = 0;
    for (let i = 0; i < p.path.length - 1; i++) {
      const a = p.path[i], b = p.path[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      out.push({ a, b, len, s0: s, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
      s += len;
    }
    return { out, L: s };
  };
  const beams = nodes.map((n, i) => ({ n, i })).filter(({ n }) => floor(n));
  for (let x = 0; x < beams.length; x++) for (let y = x + 1; y < beams.length; y++) {
    let [lo, hi] = [beams[x], beams[y]];
    if ((lo.n.params.level ?? 0) > (hi.n.params.level ?? 0)) [lo, hi] = [hi, lo];
    if ((lo.n.params.base ?? 0) !== (hi.n.params.base ?? 0)) continue;   // on different surfaces (platform, level)
    const H = segs(hi.n.params), Lo = segs(lo.n.params);
    for (const h of H.out) for (const l of Lo.out) {
      const den = h.d[0] * l.d[1] - h.d[1] * l.d[0];
      if (Math.abs(den) < 1e-6) continue;   // parallel
      const wx = l.a[0] - h.a[0], wy = l.a[1] - h.a[1];
      const th = (wx * l.d[1] - wy * l.d[0]) / den, tl = (wx * h.d[1] - wy * h.d[0]) / den;
      if (th <= 0 || th >= h.len || tl <= 0 || tl >= l.len) continue;
      const sin = Math.abs(den), sh = h.s0 + th, sl = l.s0 + tl;
      if (style.mode === 'bridge') {
        const f = (lo.n.params.width ?? 0.4) / 2 / sin + style.clear, r = style.ramp;
        if (sh - f - r < 0 || sh + f + r > H.L) continue;   // too close to an end to lift
        (hi.n.params.bridges ??= []).push({ s: sh, f, r, h: style.height });
      } else {
        const g = (hi.n.params.width ?? 0.4) / 2 / sin + style.gap;
        (lo.n.params.cuts ??= []).push([sl - g, sl + g]);
      }
    }
  }
}

// beams that run along a tube tunnel get lifted to its centre (short ramps outside the ends), and the part
// in front of the tube's near end is drawn again over the tube, so the beam visibly enters and leaves it
function throughTunnels(nodes) {
  const tubes = nodes.filter(n => n.kind === 'tunnel' && (n.params.style ?? 'tube') === 'tube');
  for (const t of tubes) {
    const { from, to, r = 0.8, z: tz = 0, ramp = 1.0 } = t.params;
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), d = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
    const depth = t.params.depth ?? (from[0] + to[0]) / 2 + (from[1] + to[1]) / 2 + tz + r;
    const nearEnd = from[0] + from[1] > to[0] + to[1] ? from : to;
    for (const b of nodes.filter(n => n.kind === 'beam')) {
      const p = b.params.path, thick = b.params.thick ?? 0.1;
      let s0 = 0;
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], q = p[i + 1], sl = Math.hypot(q[0] - a[0], q[1] - a[1]), e = [(q[0] - a[0]) / sl, (q[1] - a[1]) / sl];
        const along = v => (v[0] - a[0]) * e[0] + (v[1] - a[1]) * e[1];
        const side = (from[0] - a[0]) * -e[1] + (from[1] - a[1]) * e[0];
        if (Math.abs(e[0] * d[1] - e[1] * d[0]) < 0.05 && Math.abs(side) < r) {
          const [u, v] = [along(from), along(to)].sort((x, y) => x - y);
          if (u > ramp && v < sl - 0.01) {
            (b.params.bridges ??= []).push({ s: s0 + (u + v) / 2, f: (v - u) / 2, r: ramp, h: tz + r - thick / 2 - (b.params.z ?? 0) });
            const sn = s0 + along(nearEnd), forward = along(nearEnd) > (u + v) / 2;
            b.params.front = { s: sn, forward, depth: depth + 0.01 };
          }
        }
        s0 += sl;
      }
    }
  }
}

// "on": "<id>" puts a node on top of a platform (or any box): objects get its top as z, beams and lines lie on it
function placeOn(nodes) {
  const byId = Object.fromEntries(nodes.filter(n => n.id).map(n => [n.id, n]));
  for (const { kind, params } of nodes) {
    if (!params.on || kind === 'vms') continue;   // VM layers resolve their hosts after placement (vmHosts)
    const t = byId[params.on];
    if (!t) throw new Error(`"on": no node with id "${params.on}".${similar(params.on, Object.keys(byId))}`);
    const top = (t.params.at?.[2] ?? 0) + (t.params.size?.[2] ?? 0);
    if (kind === 'beam' || kind === 'line' || kind === 'zone' || kind === 'tunnel' || kind === 'bundle' || kind === 'span') {
      params.z = (params.z ?? 0) + top;
      if (kind === 'beam') params.base = top;
    } else {
      const [x = 0, y = 0, z = 0] = params.at ?? [];
      params.at = [x, y, z + top];
    }
  }
}

// VM layers ("kind": "vms", component vm-layer): "on" names one host box or a list of them; after placement the
// layer gets their final footprints as "boxes" (stacked boxes form one column, side-by-side boxes one lane each)
function vmHosts(nodes) {
  const byId = Object.fromEntries(nodes.filter(n => n.id).map(n => [n.id, n]));
  for (const { kind, params } of nodes) {
    if (kind !== 'vms' || params.on == null) continue;
    params.boxes = [].concat(params.on).map(id => {
      const t = byId[id];
      if (!t) throw new Error(`vm layer "on": no node with id "${id}".${similar(id, Object.keys(byId))}`);
      if (t.kind !== 'box' && t.kind !== 'shape') throw new Error(`vm layer "on": "${id}" is a ${t.kind}, VMs stand on a host box (server-2u …) or a generic shape`);
      return { id, at: t.params.at ?? [0, 0, 0], size: t.params.size ?? [1, 1, 1] };
    });
    delete params.on;
  }
}

// Iso path points may name a box edge instead of coordinates: "id:side:t" = the point at share t (default 0.5) along
// that edge of the box's footprint. Sides: "front" (y + d, t along x), "back" (y), "right" (x + w, t along y), "left" (x).
// Several separate lines from one device: one line per link, each starting at its own share of the edge.
function anchors(nodes) {
  const byId = Object.fromEntries(nodes.filter(n => n.id).map(n => [n.id, n]));
  const edge = s => {
    const [id, side = 'front', t0] = s.split(':'), n = byId[id], t = t0 == null ? 0.5 : +t0;
    if (!n) throw new Error(`path point "${s}": no node with id "${id}".${similar(id, Object.keys(byId))}`);
    const [x, y] = n.params.at ?? [0, 0], [w, d] = n.params.size ?? [1, 1];
    const p = { front: [x + w * t, y + d], back: [x + w * t, y], right: [x + w, y + d * t], left: [x, y + d * t] }[side];
    if (!p || Number.isNaN(t)) throw new Error(`path point "${s}": side front|back|left|right, share 0..1`);
    return p;
  };
  for (const { params } of nodes) if (Array.isArray(params.path) && params.path.some(q => typeof q === 'string')) params.path = params.path.map(q => (typeof q === 'string' ? edge(q) : q));
}

// legend entries from the scene: numbered badges with "legend", beams/tunnels/bundles by their label
// (or "legend" text; "legend": false leaves one out), tag states, then explicit extra items
// Connections with "type" (lines, beams, spans, tunnels) are listed once per type with the link table's "legend".
// states: legend texts of the tag states (legend option "states", e.g. { "active": "Active" }) over the defaults
function legendEntries(nodes, extra = [], th, states0) {
  const out = [], seen = new Set();
  const add = (key, e) => { if (e.text && !seen.has(key)) { seen.add(key); out.push(e); } };
  const lt = p => th.links[p.type] ?? {};
  const text = p => (p.legend === false ? null : p.legend ?? (p.type != null ? lt(p).legend ?? p.type : [].concat(p.label ?? [])[0]?.text));
  const key = (k, p) => (p.type != null && p.legend == null ? `type:${p.type}` : `${k}${text(p)}`);
  nodes.filter(n => n.kind === 'badge' && n.params.legend).sort((a, b) => String(a.params.n).localeCompare(String(b.params.n)))
    .forEach(({ params: p }) => add(`b${p.n}`, { swatch: 'badge', n: String(p.n), colors: p.colors, text: p.legend }));
  for (const { kind, params: p } of nodes) {
    if (kind === 'beam') add(key('beam', p), { swatch: 'beam', colors: p.colors, text: text(p) });
    if (kind === 'tunnel') add(key('tun', p), { swatch: 'tunnel', color: p.color, text: text(p) });
    if (kind === 'bundle') {
      // a bundle without its own text but with typed lanes lists each lane type
      const typed = (p.lanes ?? []).filter(l => l.type != null);
      if (p.legend == null && !text(p) && typed.length) for (const l of typed) add(`type:${l.type}`, { swatch: 'line', color: l.color, dash: l.dash, text: lt(l).legend ?? l.type });
      else add(`bun${text(p)}`, { swatch: 'bundle', lanes: p.lanes, text: text(p) });
    }
    if (kind === 'arc' && (p.type != null || typeof p.legend === 'string')) add(key(kind, p), { swatch: 'line', color: p.color, dash: p.dash, text: text(p) });
    if ((kind === 'line' || kind === 'span') && p.type != null) add(key(kind, p), { swatch: 'line', color: p.stroke ?? p.color, dash: p.dash, text: text(p) });
  }
  const T = tr(th.lang), states = { active: T('Active'), passive: T('Standby'), warn: T('Warning'), error: T('Fault'), ...(states0 ?? {}) };
  for (const { kind, params: p } of nodes) if (kind === 'tag' && states[p.status]) add(`tag${p.status}`, { swatch: 'dot', status: p.status, text: states[p.status] });
  return [...out, ...(extra ?? [])];
}

// brands, audience and brand-text style for brandify (shared with the 2D view)
export function brandContext(scene, { candidate, audience, th } = {}) {
  const style = styleParams('brand-text', th, candidate);
  return {
    // scene "brands" changes brands.json for this scene only, e.g. { "beispiel": { "assets": { "front-2u": "lib:beispiel/…" } } }
    brands: scene.brands ? merge(brands(), scene.brands) : brands(),
    audience: audience ?? scene.audience ?? 'extern',
    text: merge(merge(BRAND_TEXT, style), scene.brandText ?? {}),
    report: new Set(),
    warnings: new Set(),   // things the user should fix (unknown brand ids), rendered anyway
    library: libraryDir(scene),   // asset library for "lib:" references
    libVendors: new Set(),
  };
}

// candidate: a staged component that "@candidate" nodes resolve to (used for reviews);
// a "brand-text" or "crossing" candidate replaces that style instead.
// audience: "intern" shows all logos, "extern" (default) only brands cleared in brands.json
// "type" on a connection: colours from the theme's link table where the node itself sets none.
// beam: gradient from the darker link colour ("typeShade" of the beam style, 0 = flat) to the link colour, or "colors";
// line: stroke/dash/width; span: colours; tunnel: colour; bundle lanes: { "type": "san" } or the bare type name
function applyType(kind, own, params, th, iso) {
  const lt = t => th.links[t] ?? {};
  const grad = (t, shade = -0.45) => { const L = lt(t), c = iso.col(L.color ?? '$accent'); return L.colors ?? [shade ? color.shade(c, shade) : c, c]; };
  if (kind === 'bundle' && params.lanes) {
    params.lanes = params.lanes.map(l => {
      const t = typeof l === 'string' ? (th.links[l] && !/^[#$]/.test(l) ? l : null) : l.type;
      if (t == null) return l;
      const o = typeof l === 'string' ? {} : l, L = lt(t);
      return { ...o, type: t, color: o.color ?? L.color ?? '$accent', ...(o.dash ?? L.dash ? { dash: o.dash ?? L.dash } : {}) };
    });
  }
  if (own.type == null) return;
  const L = lt(own.type);
  if (kind === 'beam' && own.colors == null) params.colors = grad(own.type, params.typeShade);
  if (kind === 'line') {
    if (own.stroke == null) params.stroke = L.color ?? '$accent';
    if (own.dash == null && L.dash) params.dash = L.dash;
    if (own.width == null && L.width != null) params.width = L.width;
  }
  if (kind === 'span') { if (own.colors == null) params.colors = grad(own.type, params.typeShade); if (own.color == null) params.color = L.color ?? '$accent'; }
  if (kind === 'tunnel' && own.color == null) params.color = L.color ?? '$accent';
  if (kind === 'arc') { if (own.color == null && L.color) params.color = L.color; if (own.dash == null && L.dash) params.dash = L.dash; }
}

// "facing": "x" on a box turns it by 90 degrees: footprint w x d becomes d x w and the front (with its device front,
// brand image, text) moves to the right-hand visible face, the side face to the left. Mirrored sites use it so that
// the fronts of the mirrored half stay visible. "facing": "y" (default) leaves the box as it is.
function turn(p) {
  const f = p.facing;
  delete p.facing;
  if (f === 'y') return;
  if (f !== 'x') throw new Error(`"facing": "${f}" - use "y" (front to the lower left, default) or "x" (front to the lower right)`);
  const [w, d, h] = p.size ?? [1, 1, 1], faces = p.faces ?? {};
  p.size = [d, w, h];
  p.faces = { ...faces, front: faces.side, side: faces.front };
  if (p.titleFace === 'front') p.titleFace = 'side'; else if (p.titleFace === 'side') p.titleFace = 'front';
}

// "ids": true (opt-in, for editors): the drawn parts of every node are wrapped in <g data-n="<node index>"
// data-id="<id>">, so a click on the SVG maps back to the scene node. Without it the output stays byte-identical.
const xmlAttr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function tagSince(iso, from, { n, id, ...more } = {}) {
  const attrs = [n != null ? ` data-n="${n}"` : '', id != null ? ` data-id="${xmlAttr(id)}"` : '',
    ...Object.entries(more).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${xmlAttr(v)}"`)].join('');
  if (!attrs) return;
  for (let i = from; i < iso.items.length; i++) iso.items[i].svg = `<g${attrs}>${iso.items[i].svg}</g>`;
}

export function build(scene0, { candidate, audience, ids, geometry } = {}) {
  // site templates ("kind": "site", engine/sites.mjs) become plain nodes first; boxes are recognised by their component
  const scene = expandSites(scene0, node => {
    if (node.kind === 'box') return { box: true, size: node.size };
    if (!node.use || scene0.view === '2d') return { box: false };
    try { const c = component(node.use); return { box: c.kind === 'box', size: c.params?.size }; } catch { return { box: false }; }
  });
  if (scene.view === '2d') return build2d(scene, { candidate, audience, ids, geometry });   // flat block diagram, engine/flat.mjs
  const th = theme(scene, { candidate });
  const iso = new Iso(th.tokens, { unit: scene.unit, root: ROOT });
  const ctx = brandContext(scene, { candidate, audience, th });
  if (scene.view === 'rack') return rack(scene, { iso, ctx, candidate, th, ids, geometry });   // rack view: engine/rack.mjs
  iso.fronts = frontStyle(th, candidate);   // drawn device fronts on box faces ("device" layer)
  const ov = name => th.components[name] ?? {};
  // "glow" on a node (opt-in): a glow node under it, the same as { "use": "glow", "under": "<id>", ... }
  const req = glowRequests(scene.nodes, (g, id) => ({ use: 'glow', ...g, under: id }));
  const nodes = [...req.glows, ...req.nodes].map((node, i) => {
    try { const o = isoNode(node); if (ids && i >= req.glows.length) o.n = i - req.glows.length; return o; }
    catch (e) {
      // name the node (id, else its position in the scene) so it can be found in a long scene
      if (!/^node /.test(e.message)) e.message = `node ${nodeLabel(node, i)}: ${e.message}`;
      throw e;
    }
  });
  function isoNode(node) {
    const { use, kind: k, id, ...own } = node;
    let kind = k, params;
    if (use) {
      // component params < theme override by kind < theme override by component name < the node's own params
      // a family candidate ("kind": "family", several components in review) answers for its members' names
      const member = candidate?.kind === 'family' ? candidate.components?.[use] : null;
      const comp = use === '@candidate' ? resolve(candidate, th) : member ? resolve(member, th) : component(use, th, false);
      const name = use === '@candidate' ? candidate.name : use.replace(/^staging:([\w-]+)\/[A-Z]$/, '$1');
      kind = comp.kind;
      params = merge(merge(merge(comp.params, name === kind ? {} : ov(kind)), ov(name)), own);
    } else params = merge(ov(kind), own);
    if (kind == null) throw new Error(`needs "use": "<component>" (catalog.md) or "kind": "<primitive>" (${KINDS.join(', ')})`);
    if (!KINDS.includes(kind)) throw new Error(`unknown kind "${kind}".${similar(kind, KINDS)} Primitives: ${KINDS.join(', ')}; components go with "use" (catalog.md).`);
    applyType(kind, own, params, th, iso);
    if (kind === 'box' && params.fitFront) fitFront(params, ctx);
    if (kind === 'box' && params.facing != null) turn(params);
    if (kind === 'shape') params.size = shapeSize(params);   // the real footprint (turned by "facing"), for tags, VM layers, marks
    return { id, kind, params: brandify(params, ctx) };
  }
  const built = nodes.slice();   // the nodes in scene order (levels() splices risers in), for the scene node index of marks
  anchors(nodes);       // path points like "srv:front:0.3" (a point on a box's footprint edge)
  levels(nodes, iso);   // stacked levels (opt-in): slabs, risers, per-level draw order
  const crossing = styleParams('crossing', th, candidate);
  placeOn(nodes);
  vmHosts(nodes);
  crossBeams(nodes, merge(merge(CROSSING, crossing), scene.crossing ?? {}));
  throughTunnels(nodes);
  const byId = Object.fromEntries(nodes.filter(n => n.id).map(n => [n.id, n]));
  for (const node of nodes) {
    const { kind, params } = node, k0 = iso.items.length;
    // "under": "<id>" (or a list of ids) centres the node (e.g. a glow) on the footprint of other nodes
    if (params.under) {
      const ts = [].concat(params.under).map(u => byId[u] ?? (() => { throw new Error(`"under": no node with id "${u}".${similar(u, Object.keys(byId))}`); })());
      const fp = ts.map(footprint), x0 = Math.min(...fp.map(f => f[0])), y0 = Math.min(...fp.map(f => f[1]));
      const w = Math.max(...fp.map(f => f[0] + f[2])) - x0, d = Math.max(...fp.map(f => f[1] + f[3])) - y0;
      params.at = [x0 + w / 2, y0 + d / 2];
      params.footprint = [w, d];
      // a glow drawn on the floor layer (light designs) lies on the surface its element stands on (a platform's top)
      // in every design when all its elements stand on a platform ("on" a floor slab): under the slab only a rim
      // would show past its edge
      const onSlab = t => t.params.on != null && byId[t.params.on]?.kind === 'box' && byId[t.params.on].params.layer === 'floor';
      if (kind === 'glow' && params.layer !== 'floor' && params.z == null && ts.every(onSlab)) params.layer = 'floor';
      if (kind === 'glow' && params.layer === 'floor' && params.z == null) params.z = Math.min(...ts.map(t => t.params.at?.[2] ?? 0));
    }
    // a floor-layer glow at a free point lies on the platform (a floor slab) under that point, the highest one
    if (kind === 'glow' && params.layer === 'floor' && !params.under && params.z == null && Array.isArray(params.at)) {
      const [gx, gy] = params.at, top = n => (n.params.at?.[2] ?? 0) + (n.params.size?.[2] ?? 0);
      const slabs = nodes.filter(n => n.kind === 'box' && n.params.layer === 'floor' && Array.isArray(n.params.at) && Array.isArray(n.params.size)
        && gx >= n.params.at[0] && gx <= n.params.at[0] + n.params.size[0] && gy >= n.params.at[1] && gy <= n.params.at[1] + n.params.size[1]);
      if (slabs.length) params.z = Math.max(...slabs.map(top));
    }
    // arc ends given as a box id: the centre of its top face
    if (kind === 'arc') for (const k of ['from', 'to']) {
      if (typeof params[k] !== 'string') continue;
      const t = byId[params[k]];
      if (!t) throw new Error(`arc "${k}": no node with id "${params[k]}".${similar(params[k], Object.keys(byId))}`);
      const [x, y, z = 0] = t.params.at ?? [0, 0, 0];
      // a cloud has its middle at "at" and one number as its size; the arc ends at the cloud, where it hovers
      if (t.kind === 'cloud') { params[k] = [x, y, t.params.style === 'floor' ? 0 : t.params.lift ?? 1.6]; continue; }
      const [w, d, h] = t.params.size ?? [1, 1, 1];
      params[k] = [x + w / 2, y + d / 2, z + h];
    }
    // "for": "<id>" attaches a tag to a box (after "on", so it follows the box onto a platform)
    if (params.for) {
      const t = byId[params.for];
      if (!t) throw new Error(`"for": no node with id "${params.for}".${similar(params.for, Object.keys(byId))}`);
      params.box = { at: t.params.at ?? [0, 0, 0], size: t.params.size ?? [1, 1, 1] };
    }
    // marks (engine/marks.mjs): "link" (a scene node index) and "around" (ids of boxes, a site) become "at"
    if (kind === 'mark') isoMarkAnchor(params, { nodes: built, k0: req.glows.length, byId, footprint, similar });
    iso[kind](params);
    if (ids) tagSince(iso, k0, { n: node.n, id: node.id });
  }
  // legend: on when the scene asks for it ("legend": true or {...}) or a legend style is under review
  const legendStyle = styleParams('legend', th, candidate);
  const legendOn = scene.legend || candidate?.kind === 'legend';
  const lg = legendOn ? merge(legendStyle, isObj(scene.legend) ? scene.legend : {}) : null;
  const legend = lg ? { ...lg, entries: legendEntries(nodes, scene.legend?.items, th, lg.states) } : null;
  const crop = Array.isArray(scene.crop) && scene.crop.length >= 2 ? scene.crop : null;   // opt-in framing (iso.svg)
  const out = iso.svg({ background: scene.background ?? '$bg', pad: scene.pad ?? 24, scale: scene.scale ?? 1, legend, ...(crop ? { crop } : {}) });
  return { ...out, audience: ctx.audience, fallbacks: [...ctx.report], warnings: [...ctx.warnings] };
}
