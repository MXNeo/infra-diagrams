// node tools/catalog.mjs [--renders]  ->  docs/katalog.md (every approved component, every primitive kind,
// rack devices and 2D kinds) and the primitive table in docs/komponenten-bauen.md (between the markers).
// --renders also writes docs/katalog/<name>.png from each component demo (needs Chrome/Edge, audience as in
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

// committed output never depends on a company's private brands.local.json (set BRANDS_LOCAL=<file> to use one)
process.env.BRANDS_LOCAL ??= 'off';

const renders = process.argv.includes('--renders');
const scaleAt = process.argv.indexOf('--scale');
const scale = scaleAt < 0 ? 1 : Number(process.argv[scaleAt + 1]);
if (!(scale > 0 && scale <= 4)) { console.error('--scale: Zahl > 0 und ≤ 4'); process.exit(1); }

// one line per primitive kind (German, for the docs)
const DESC = {
  box: 'Quader mit drei sichtbaren Flächen (top/front/side): Füllung, Verlauf, Bild, Marke, Panel, Text. Basis aller Geräte',
  beam: 'Flaches Band (Datenfluss) entlang eines Pfads, Verlauf, Pfeilspitze, Beschriftung am Boden',
  zone: 'Gestrichelte Bodenfläche (Polygon) mit Beschriftung an einer Kante',
  glow: 'Weiches Licht unter einem Element, nur auf Wunsch; kürzer als "glow" am Element',
  badge: 'Nummern-Plakette (Münze/flach), Einträge in der Legende',
  line: 'Dünne Netzwerkleitung am Boden, optional mit Endpunkten',
  chevrons: 'Pfeil-Winkel (Richtungshinweis)',
  text: 'Freier Text am Boden in Richtung dir; dazu value, size, color, weight, italic, anchor, spacing',
  tunnel: 'Glasröhre (z. B. VPN), Strahlen laufen sichtbar hindurch',
  tag: 'Schild/Callout über einem Gerät, Status-Punkt',
  cloud: 'Schwebende Wolke (Internet, S3, SaaS)',
  bundle: 'Leitungsbündel aus mehreren farbigen Adern (LACP, VLANs)',
  span: 'Doppelpfeil über einen Bereich, flach am Boden',
  level: 'Ebene/Stockwerk (Decke), Inhalte stehen mit "on" darauf; mit "riser" eine Steigtrasse',
  riser: 'Steigtrasse zwischen Ebenen (wird aus level.riser erzeugt, nicht direkt benutzen)',
};

// kinds of approved components that are styles, not drawable primitives
const STYLE_KINDS = {
  'brand-text': 'Schrift für Herstellernamen, wenn kein Logo gezeigt wird (extern)',
  crossing: 'Wie sich kreuzende Boden-Strahlen gezeichnet werden (Brücke)',
  fronts: 'Stil der gezeichneten Gerätefronten (Rack, Iso, 2D)',
  legend: 'Aussehen der Legende (iso und 2D)',
  rack: 'Aussehen der Rack-Ansicht (`"view": "rack"`), in der Szene änderbar mit `"rackStyle"`',
  'diagram-2d': 'Aussehen des 2D-Diagramms (`"view": "2d"`), in der Szene änderbar mit `"style"`',
};

// 2D kinds are not exported by engine/flat.mjs; kept here by hand
const KINDS_2D = [
  ['group', 'at, size: [w, h?], title, sub, color, glow, devices: [...]', 'Container-Karte, Höhe aus den gestapelten Geräten'],
  ['device', 'at, w, brand, asset, look (server/storage/switch), u, h, text, label, sub, glow', 'Gerätefront: ohne Marke neutral (look), mit brand + asset ein selbst hinterlegtes Frontbild (intern bzw. freigegeben), sonst neutrale Front mit Herstellername'],
  ['hub', 'at, r, title, sub, color, glow', 'Runder Netzknoten (LAN, SAN, Core)'],
  ['cloud', 'at, size, title, sub, color', 'Wolke (Internet, WAN, S3)'],
  ['text', 'at, text, size, anchor, color, weight', 'Freier Text, z. B. Titel'],
  ['glow', 'under (id oder Liste), tone, opacity, spread, blur', 'Licht unter einem Element, nur auf Wunsch; kürzer als "glow" am Element'],
  ['(Verbindung)', 'from, to, via, type, arrow, mid, label, color, dash, width', 'Orthogonale Leitung; Knoten ohne kind mit "from"'],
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
const INTERNAL = ['depth', 'layer', 'beam.base', 'beam.bridges', 'beam.cuts', 'beam.front', 'beam.range', 'tag.box', 'glow.footprint'];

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
  '| Primitiv (`kind`) | Zweck | Parameter (Standardwert) |',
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
    return `ändert ${keys.map(k => `\`${k}\``).join(', ')}${brands.length ? ` (Marke ${[...new Set(brands)].map(b => `\`${b}\``).join(', ')})` : ''}`;
  }
  return keys.slice(0, 8).map(k => `\`${k}\`: ${md(shortVal(p[k]))}`).join(', ') + (keys.length > 8 ? ', …' : '');
};

const imgDir = path.join(ROOT, 'docs', 'katalog');
if (renders) fs.mkdirSync(imgDir, { recursive: true });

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
  if (fs.existsSync(path.join(imgDir, `${name}.png`))) img = `[Demo](katalog/${name}.png)`;
  const row = { name, kind: comp.kind, version: raw.version, approved: raw.approved, note: raw.note, ext: raw.extends, params: keyParams(raw, comp), img };
  (STYLE_KINDS[comp.kind] ? styleRows : rows).push(row);
}

const compTable = list => [
  '| Name | kind | Version | erbt von | Notiz | wichtige Parameter | Bild |',
  '|---|---|---|---|---|---|---|',
  ...list.map(r => `| \`${r.name}\` | \`${r.kind}\` | v${r.version} (${r.approved}) | ${r.ext ? `\`${r.ext}\`` : ''} | ${md(r.note)} | ${r.params} | ${r.img} |`),
].join('\n');

const rackTable = [
  '| Gerät (`use`) | Höhe (HE) | Front | Optionen / Marke |',
  '|---|---|---|---|',
  ...Object.entries(DEVICES).map(([k, d]) => {
    const { h, draw, ...rest } = d;
    return `| \`${k}\` | ${h} | ${draw} | ${Object.entries(rest).map(([a, b]) => `\`${a}\`: ${md(JSON.stringify(b))}`).join(', ')} |`;
  }),
].join('\n');

const out = `# Katalog

Automatisch erzeugt mit \`node tools/catalog.mjs\` aus \`components/*.json\`, \`engine/iso.mjs\`, \`engine/levels.mjs\`
und \`engine/fronts.mjs\`. Nicht von Hand ändern, sondern das Skript erneut laufen lassen.

Demo-Bilder (Spalte „Bild“, Publikum wie in \`tools/gallery.mjs\`) neu erzeugen mit \`node tools/catalog.mjs --renders\`
(braucht Chrome/Edge).

Wie man neue Komponenten baut: [komponenten-bauen.md](komponenten-bauen.md).

## Freigegebene Komponenten (${rows.length})

In einer Szene mit \`{ "use": "<name>", ... }\` benutzen. Eigene Werte im Knoten überschreiben die Parameter
der Komponente (Objekte werden zusammengeführt, Listen und Werte ersetzt).

${compTable(rows)}

## Stil-Komponenten (${styleRows.length})

Werden nicht platziert, sondern bestimmen, wie die Engine etwas zeichnet.

${compTable(styleRows.map(r => ({ ...r, note: `${r.note}. ${STYLE_KINDS[r.kind]}` })))}

## Primitive (iso)

Rohe Grundformen der isometrischen Engine, in einer Szene mit \`{ "kind": "<primitiv>", ... }\` oder als
\`kind\` einer Komponente. Koordinaten in Rastereinheiten (\`"unit"\`, Standard aus \`tokens.json\`).

${primTable}

Gemeinsam für platzierte Knoten: \`id\`, \`on\` (steht auf Plattform/Ebene), \`under\` (zentriert unter einem
Knoten, z. B. Glow; auch eine Liste von ids), \`for\` (Schild an einem Gerät), \`depth\` (Zeichenreihenfolge erzwingen).

**Glow nur auf Wunsch:** kein Element leuchtet von sich aus. Verlangt der Prompt einen Glow, steht er am Objekt:
\`"glow": "gold"\` (Ton aus \`tokens.json\` \`glow\`: red, blue, purple, cyan, orange, green, gold, white, accent),
\`"glow": true\` (Standardton) oder \`"glow": { "tone": "gold", "opacity": 0.8, "spread": 1.6 }\`. Das ergibt denselben
Glow wie ein eigener Knoten \`{ "use": "glow", "under": "<id>", ... }\`, in allen drei Ansichten (iso: Geräte,
Plattformen, Ebenen, Zonen, Wolken; 2D: Gruppen, Geräte, Knoten, Wolken, Zonen; Rack: je Rack und je Eintrag).
Zahlen bei \`glow\` (Wolke, Tunnel, Bündel, Span, Schild, Steigtrasse) sind dagegen die Stärke des eigenen Leuchtrands.

## Rack-Geräte (\`"view": "rack"\`)

${rackTable}

Alle Geräte sind ohne \`brand\` herstellerneutral. Jede Option ist pro Eintrag überschreibbar, z. B.
\`{ "u": 10, "use": "server-2u", "brand": "dell" }\` für den Herstellernamen auf der Front (mit eigenem Frontbild der Rolle
\`front-2u\` in \`brands.local.json\` intern das Bild).
Glow nur auf Wunsch: \`"glow": "gold"\` an einem Eintrag (Licht hinter dem Gerät), an einem Rack (Licht am Boden) oder
\`"rackStyle": { "glow": "cyan" }\` (ein Licht unter allen Racks).

## 2D-Elemente (\`"view": "2d"\`)

| kind | Parameter | Zweck |
|---|---|---|
${KINDS_2D.map(([k, p, d]) => `| \`${k}\` | ${md(p)} | ${md(d)} |`).join('\n')}
`;

fs.writeFileSync(path.join(ROOT, 'docs', 'katalog.md'), out);

// primitive table in komponenten-bauen.md, between the markers
const guide = path.join(ROOT, 'docs', 'komponenten-bauen.md');
if (fs.existsSync(guide)) {
  const g = fs.readFileSync(guide, 'utf8');
  const re = /(<!-- primitive:start -->)[\s\S]*?(<!-- primitive:end -->)/;
  if (re.test(g)) fs.writeFileSync(guide, g.replace(re, (_, a, b) => `${a}\n${primTable}\n${b}`));
}
console.log(`docs/katalog.md: ${rows.length} Komponenten, ${styleRows.length} Stile, ${prim.length} Primitive${renders ? `, Bilder in docs/katalog/` : ''}`);
