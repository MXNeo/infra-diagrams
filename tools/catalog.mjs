// node tools/catalog.mjs [--renders]  ->  docs/catalog.md (every approved component, every primitive kind,
// rack devices and 2D kinds) and the primitive table in docs/building-components.md (between the markers).
// --renders also writes docs/catalog/<name>.png from each component demo (needs Chrome/Edge, audience as in
// tools/gallery.mjs: the demo's "audience", otherwise extern) and links it. --scale N: pixel ratio of those
// PNGs (default 1; e.g. 0.5 for smaller files).
// Primitive parameters are read from the method signatures in engine/iso.mjs and engine/levels.mjs, so the
// catalog follows the engine without hand edits; only the one-line descriptions below are maintained here.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON, component, build } from '../engine/scene.mjs';
import { KINDS } from '../engine/iso.mjs';
import { DEVICES } from '../engine/fronts.mjs';
import { shot, page } from '../engine/shot.mjs';
import { KIND_DEMOS } from './catalog-demos.mjs';

// committed output never depends on a company's private brands.local.json (set BRANDS_LOCAL=<file> to use one)
process.env.BRANDS_LOCAL ??= 'off';

const renders = process.argv.includes('--renders');
const scaleAt = process.argv.indexOf('--scale');
const scale = scaleAt < 0 ? 1 : Number(process.argv[scaleAt + 1]);
if (!(scale > 0 && scale <= 4)) { console.error('--scale: number > 0 and <= 4'); process.exit(1); }

// one line per primitive kind (for the docs)
const DESC = {
  box: 'Cuboid with three visible faces (top/front/side): fill, gradient, image, brand, panel, text. Basis of all devices',
  beam: 'Flat band (data flow) along a path, gradient, arrowhead, label on the floor',
  zone: 'Dashed floor area (polygon) with a label on one edge',
  glow: 'Soft light under an element, only on request; shorthand: "glow" on the element',
  badge: 'Number plaque (coin/flat), entries in the legend',
  line: 'Thin network line on the floor, optional end points',
  chevrons: 'Arrow chevrons (direction hint)',
  text: 'Free text on the floor in direction dir; plus value, size, color, weight, italic, anchor, spacing',
  tunnel: 'Glass tube (e.g. VPN), beams run visibly through it',
  tag: 'Sign/callout above a device, status dot',
  cloud: 'Floating cloud (internet, S3, SaaS)',
  bundle: 'Cable bundle of several coloured strands (LACP, VLANs)',
  span: 'Double arrow across an area, flat on the floor',
  arc: 'Relation arc for a logical state (active-active, replication, failover) over the scene, apart from the cables; from/to = box id or [x, y, z]; plus label, style (line | bold), heads, dash, color, type, legend',
  vms: 'VM layer: glass slab with flat VM tiles on the top of a host stack ("on": host ids; one layer for a stack, a lane per host for side-by-side hosts with "on" per VM); vms, title, accent tiles',
  shape: 'Generic component: a neutral block (box | slab | tower | cylinder | pill | chip) in its colour with a line icon, for things without a device front (appliance, database, service, workstation, VM); "facing": "x" turns it. Model device types "generic" / "vm"',
  mark: 'Annotation anchored to the drawing: style marker (number n) | chip | plate | icon | callout, text, sub, color, icon; anchor "for" (box id + anchor), "link" (scene node index + t), "around" (ids of a site) or "at"; offset [dx, dy] on screen, else the default place (moved aside when it covers a tag). Model "annotations.shared"',
  level: 'Level/floor (slab), content stands on it with "on"; with "riser" a riser',
  riser: 'Riser between levels (created from level.riser, do not use directly)',
};

// kinds of approved components that are styles, not drawable primitives
const STYLE_KINDS = {
  'brand-text': 'Font for vendor names when no logo is shown (extern)',
  crossing: 'How crossing floor beams are drawn (bridge)',
  fronts: 'Style of the drawn device fronts (rack, iso, 2D)',
  legend: 'Look of the legend (iso and 2D)',
  rack: 'Look of the rack view (`"view": "rack"`), changeable in the scene with `"rackStyle"`',
  'diagram-2d': 'Look of the 2D diagram (`"view": "2d"`), changeable in the scene with `"style"`',
};

// 2D kinds are not exported by engine/flat.mjs; kept here by hand
const KINDS_2D = [
  ['group', 'at, size: [w, h?], title, sub, color, glow, devices: [...], vms, vmStyle (band | tray), vmTitle', 'Container card, height from the stacked devices; "vms": VM band under the devices (a column per host when every VM has "on")'],
  ['device', 'at, w, brand, asset, look (server/storage/switch), u, h, text, label, sub, glow', 'Device front: neutral without a brand (look); with brand + asset a front image you added yourself (internal, or external once cleared), otherwise a neutral front with the vendor name'],
  ['device (look generic)', 'look: "generic", shape (box | slab | tower | cylinder | pill | chip), color, icon, at, w, label, sub', 'Generic component: its shape as the front, in its colour with a line icon (no 19" front); model types "generic" / "vm"'],
  ['mark', 'style (marker | chip | plate | icon | callout), n, text, sub, color, icon, for + anchor | link + t | around | at, offset', 'Annotation anchored to an element, a connection (scene node index) or a site; the default place moves aside when it covers a title or another mark; legend rows via "legend.items"'],
  ['hub', 'at, r, title, sub, color, glow', 'Round network node (LAN, SAN, core)'],
  ['cloud', 'at, size, title, sub, color', 'Cloud (internet, WAN, S3)'],
  ['text', 'at, text, size, anchor, color, weight', 'Free text, e.g. a title'],
  ['arc', 'from, to (id, "id:side" or [x, y]), label, style (line | bold), bend (up/down/left/right), height, heads, dash, color, type, legend', 'Relation arc for a logical state (active-active, replication), a bow apart from the cables'],
  ['site', 'id, nodes | from, mode (mirror | symmetric | copy), gap, axis, offset, rename, omit, add, keepOrder', 'Site template (also iso): describe one site, place the others as mirror image or copy'],
  ['glow', 'under (id or list), tone, opacity, spread, blur', 'Light under an element, only on request; shorthand: "glow" on the element'],
  ['(connection)', 'from, to, via, type, arrow, mid, label, color, dash, width', 'Orthogonal line; a node without kind but with "from"'],
];

// ---------- primitive signatures: balanced-brace parse of "name({ ... })" in the engine sources ----------
function signature(src, name) {
  const re = new RegExp(`(?:^  ${name}\\(|Iso\\.prototype\\.${name} = function \\()\\{`, 'm');
  const m = re.exec(src);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 1, cur = '', parts = [];
  for (; i < src.length && depth; i++) {
    const c = src[i];
    if ('{[('.includes(c)) depth++;
    if ('}])'.includes(c)) depth--;
    if (!depth) break;
    if (c === ',' && depth === 1) { parts.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(p => !p.startsWith('...')).map(p => {
    const [k, ...v] = p.split('=');
    const key = k.split(':')[0].trim();
    return { key, def: v.length ? v.join('=').trim().replace(/\s+/g, ' ') : null };
  }).filter(p => !INTERNAL.includes(p.key) && !INTERNAL.includes(`${name}.${p.key}`));
}
// set by the engine (bridges, tunnels, "on", "under", "for"), not by scenes
const INTERNAL = ['depth', 'layer', 'mark.box', 'mark.where', 'beam.base', 'beam.bridges', 'beam.cuts', 'beam.front', 'beam.range', 'tag.box', 'glow.footprint'];

const src = ['iso.mjs', 'levels.mjs'].map(f => fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8')).join('\n');
const LEVEL_PARAMS = [
  { key: 'id', def: null }, { key: 'at', def: '[0, 0, 0]' }, { key: 'z', def: null }, { key: 'size', def: '[16, 9]' },
  { key: 'title', def: null }, { key: 'riser', def: '{ at, from, to, title, size, style }' },
];
const kinds = [...new Set([...KINDS, 'level', 'riser'])];
const prim = kinds.map(k => ({ kind: k, params: k === 'level' ? LEVEL_PARAMS : signature(src, k) ?? [] }));

const md = s => String(s ?? '').replace(/\|/g, '\\|');
const fmtParams = ps => ps.map(p => `\`${p.key}\`${p.def ? ` = ${md(p.def)}` : ''}`).join(', ');
const primTable = [
  '| Primitive (`kind`) | Purpose | Parameters (default) |',
  '|---|---|---|',
  ...prim.map(p => `| \`${p.kind}\` | ${md(DESC[p.kind] ?? '')} | ${fmtParams(p.params)} |`),
].join('\n');

// ---------- components ----------
const dir = path.join(ROOT, 'components');
const names = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
const shortVal = v => {
  const s = JSON.stringify(v);
  return s.length > 38 ? (Array.isArray(v) ? '[…]' : v && typeof v === 'object' ? '{…}' : s.slice(0, 36) + '…') : s;
};
const keyParams = (raw, resolved) => {
  const p = raw.params ?? {};
  // for a derived component show what it changes, for a base one its top-level keys
  const keys = Object.keys(p);
  if (raw.extends) {
    const brands = [];
    JSON.stringify(p, (k, v) => { if (k === 'brand') brands.push(typeof v === 'string' ? v : v?.id); return v; });
    return `changes ${keys.map(k => `\`${k}\``).join(', ')}${brands.length ? ` (brand ${[...new Set(brands)].map(b => `\`${b}\``).join(', ')})` : ''}`;
  }
  return keys.slice(0, 8).map(k => `\`${k}\`: ${md(shortVal(p[k]))}`).join(', ') + (keys.length > 8 ? ', …' : '');
};

const imgDir = path.join(ROOT, 'docs', 'catalog');
if (renders) fs.mkdirSync(imgDir, { recursive: true });

// demo pictures of kinds without a component (tools/catalog-demos.mjs; tools/check-public.mjs checks them too)
const kindImg = {};
for (const [name, scene] of Object.entries(KIND_DEMOS)) {
  if (renders) { const r = build(scene, { audience: 'extern' }); shot(page(r.svg), path.join(imgDir, `${name}.png`), r.width, r.height, { scale }); }
  if (fs.existsSync(path.join(imgDir, `${name}.png`))) kindImg[name] = `[Demo](catalog/${name}.png)`;
}

const rows = [], styleRows = [];
for (const name of names) {
  const raw = readJSON(path.join(dir, `${name}.json`));
  const comp = component(name);
  let img = '';
  const demoFile = path.join(dir, 'demos', `${name}.json`);
  if (renders && fs.existsSync(demoFile)) {
    const demo = readJSON(demoFile);
    // like tools/gallery.mjs: the demo's own audience, otherwise extern (no vendor logos in published images)
    const r = build(demo, { candidate: comp });
    shot(page(r.svg), path.join(imgDir, `${name}.png`), r.width, r.height, { scale });
  }
  if (fs.existsSync(path.join(imgDir, `${name}.png`))) img = `[Demo](catalog/${name}.png)`;
  const row = { name, kind: comp.kind, version: raw.version, approved: raw.approved, note: raw.note, ext: raw.extends, params: keyParams(raw, comp), img };
  (STYLE_KINDS[comp.kind] ? styleRows : rows).push(row);
}

const compTable = list => [
  '| Name | kind | Version | extends | Note | Key parameters | Image |',
  '|---|---|---|---|---|---|---|',
  ...list.map(r => `| \`${r.name}\` | \`${r.kind}\` | v${r.version} (${r.approved}) | ${r.ext ? `\`${r.ext}\`` : ''} | ${md(r.note)} | ${r.params} | ${r.img} |`),
].join('\n');

const rackTable = [
  '| Device (`use`) | Height (U) | Front | Options / brand |',
  '|---|---|---|---|',
  ...Object.entries(DEVICES).map(([k, d]) => {
    const { h, draw, ...rest } = d;
    return `| \`${k}\` | ${h} | ${draw} | ${Object.entries(rest).map(([a, b]) => `\`${a}\`: ${md(JSON.stringify(b))}`).join(', ')} |`;
  }),
].join('\n');

const out = `# Catalogue

Generated by \`node tools/catalog.mjs\` from \`components/*.json\`, \`engine/iso.mjs\`, \`engine/levels.mjs\`
and \`engine/fronts.mjs\`. Do not edit by hand; run the script again instead.

Regenerate the demo images (column "Image", audience as in \`tools/gallery.mjs\`) with \`node tools/catalog.mjs --renders\`
(needs Chrome/Edge).

How to build new components: [building-components.md](building-components.md).

## Approved components (${rows.length})

Use them in a scene with \`{ "use": "<name>", ... }\`. Your own values on the node override the component's
parameters (objects are merged, lists and values replaced).

${compTable(rows)}

## Style components (${styleRows.length})

Not placed in a scene; they define how the engine draws something.

${compTable(styleRows.map(r => ({ ...r, note: `${r.note}. ${STYLE_KINDS[r.kind]}` })))}

## Primitives (iso)

Raw basic shapes of the isometric engine, used in a scene with \`{ "kind": "<primitive>", ... }\` or as the
\`kind\` of a component. Coordinates in grid units (\`"unit"\`, default from \`tokens.json\`).

${primTable}

Demo pictures: \`shape\` ${kindImg['kind-shape'] ?? '(run with --renders)'}, \`mark\` ${kindImg['kind-mark'] ?? '(run with --renders)'}.

Common to placed nodes: \`id\`, \`on\` (stands on a platform/level), \`under\` (centred under a node, e.g. a glow;
also a list of ids), \`for\` (tag on a device), \`depth\` (force the drawing order).

**Glow only on request:** no element glows by itself. If the prompt asks for a glow, it goes on the object:
\`"glow": "gold"\` (tone from \`tokens.json\` \`glow\`: red, blue, purple, cyan, orange, green, gold, white, accent),
\`"glow": true\` (default tone) or \`"glow": { "tone": "gold", "opacity": 0.8, "spread": 1.6 }\`. This gives the same
glow as a separate node \`{ "use": "glow", "under": "<id>", ... }\`, in all three views (iso: devices, platforms,
levels, zones, clouds; 2D: groups, devices, nodes, clouds, zones; rack: per rack and per entry).
In 3D a glow under elements that stand on a platform (\`"on"\`) lies on the platform's top, in every design (under the
plate only a rim would show past its edge); on the ground it lies under everything (light designs: on the floor layer).
Numbers for \`glow\` (cloud, tunnel, bundle, span, tag, riser) are instead the strength of the element's own glowing rim.

## Rack devices (\`"view": "rack"\`)

${rackTable}
| \`generic\` | 1 (or \`height\`) | generic | \`color\`, \`icon\`: a generic component with a height (model type \`generic\` with \`u\`): plain vented panel, colour bar, icon |
| \`pdu\` | 1 (or \`height\` 2) | pdu | \`feed\`: "A" or "B", \`io\`: its outlets (\`"1-8": "C13"\`): a horizontal PDU, outlets at the rear (\`mount\`: "front") |

From the rear: scene \`"side": "rear"\` (or \`"both"\`, also per rack). An item takes \`io\` (its ports: \`{ "nic1": "2x25G SFP28", "psu": 2 }\`,
else a preset, pale) and \`mount\` ("front" | "rear"), a rack \`pdus\` (vertical PDUs: \`[{ "id", "label", "feed", "io" }]\`). README "Rack from the rear".

Annotations in a rack view: scene \`"marks": [{ "for": "<item id>", "style": "marker", "n": "1" }]\` (marker | chip | plate | icon |
callout, text, sub, color, icon), drawn left of the cabinet with a short leader to the device; their legend rows with
\`"legend": { "items": [...] }\` under the racks. ${kindImg['rack-generic'] ?? ''}

Without \`brand\` every device is vendor-neutral. Every option can be overridden per entry, e.g.
\`{ "u": 10, "use": "server-2u", "brand": "dell" }\` for the vendor name on the front (with your own front image for the
role \`front-2u\` in \`brands.local.json\`, the image internally).
Glow only on request: \`"glow": "gold"\` on an entry (light behind the device), on a rack (light on the floor) or
\`"rackStyle": { "glow": "cyan" }\` (one light under all racks).

## 2D elements (\`"view": "2d"\`)

| kind | Parameters | Purpose |
|---|---|---|
${KINDS_2D.map(([k, p, d]) => `| \`${k}\` | ${md(p)} | ${md(d)} |`).join('\n')}

Generic components in 2D: ${kindImg['look-generic-2d'] ?? '(run with --renders)'}
`;


fs.writeFileSync(path.join(ROOT, 'docs', 'catalog.md'), out);

// primitive table in building-components.md, between the markers
const guide = path.join(ROOT, 'docs', 'building-components.md');
if (fs.existsSync(guide)) {
  const g = fs.readFileSync(guide, 'utf8');
  const re = /(<!-- primitive:start -->)[\s\S]*?(<!-- primitive:end -->)/;
  if (re.test(g)) fs.writeFileSync(guide, g.replace(re, (_, a, b) => `${a}\n${primTable}\n${b}`));
}
console.log(`docs/catalog.md: ${rows.length} components, ${styleRows.length} styles, ${prim.length} primitives${renders ? `, images in docs/catalog/` : ''}`);
