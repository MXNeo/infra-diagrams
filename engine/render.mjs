// node engine/render.mjs scenes/foo.json [--audience intern|extern] [--scale 2] [--transparent]
//   [--language en|de] [--out <dir>] [--lib <asset-library>] [--brands-local <file|off>] [--png auto|on|off] [--json]
//   ->  <out>/foo-<audience>.svg + .png   (out: --out, default <project>/out)
// --lib overrides the scene's "library" (asset library for "lib:" images). --png auto (default): PNG when a
// renderer exists (engine/shot.mjs), otherwise SVG only with a note; on: missing renderer is an error; off: SVG only.
// --json: one JSON object on stdout with every file written (status created | updated | unchanged), for agents that
// upload the results; 2D scenes: "checks" = elements on each other, lines through elements, labels on each other, texts
// that do not fit (engine/check2d.mjs). Files whose content did not change are not rewritten.
// --workspace <B> (engine/workspace.mjs): library, brands.local.json, out dir and PNG mode from <B>/infra-diagrams.json,
// its "defaults" (design, colors, links, legend, audience, background, language) for keys the scene does not set; the scene
// is kept in <B>/scenes/<name>.json (not with --no-save). Explicit flags win over the workspace.
import fs from 'node:fs';
import path from 'node:path';
import { build, readJSON, ROOT } from './scene.mjs';
import { check2d } from './check2d.mjs';
import { svgToPng, pngBackend } from './shot.mjs';
import { manifest, watch } from './files.mjs';
import { wsOpen, wsApplyDefaults, wsTargets } from './workspace.mjs';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const VALUED = ['--language', '--audience', '--scale', '--out', '--lib', '--brands-local', '--png', '--name', '--workspace'];
const file = args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
const USAGE = 'usage: node engine/render.mjs <scene.json> [--audience intern|extern] [--language en|de] [--scale N] [--transparent] [--out <dir>] [--lib <library>] [--brands-local <file|off>] [--png auto|on|off] [--workspace <B>] [--no-save] [--json]';
const json = args.includes('--json');
const fail = msg => {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 1));
  else console.error(msg);
  process.exit(1);
};
if (!file) fail(USAGE);
const scale = +(opt('--scale') || 0) || 2;
const audience = opt('--audience');
if (audience && !['intern', 'extern'].includes(audience)) fail('--audience must be intern or extern');
const transparent = args.includes('--transparent');
let ws = null;
if (opt('--workspace')) { try { ws = wsOpen(opt('--workspace')); } catch (e) { fail(e.message); } }
const pngMode = opt('--png') ?? ws?.config.defaults?.png ?? 'auto';
if (!['auto', 'on', 'off'].includes(pngMode)) fail('--png must be auto, on or off');
if (opt('--brands-local')) process.env.BRANDS_LOCAL = opt('--brands-local');
else if (ws) process.env.BRANDS_LOCAL = fs.existsSync(ws.paths.brandsLocal) ? ws.paths.brandsLocal : 'off';
const outDir = opt('--out') ? path.resolve(opt('--out')) : ws ? ws.paths.out : path.join(ROOT, 'out');
const name = opt('--name') ?? path.basename(file, '.json');

let scene, out;
try {
  scene = readJSON(file);
  if (ws) scene = wsApplyDefaults(scene, ws.config.defaults);
  if (transparent) scene.background = null;
  if (opt('--language')) scene.language = opt('--language');   // the engine's own texts (engine/i18n.mjs)
  if (opt('--lib')) scene.library = path.resolve(opt('--lib'));
  else if (ws) scene.library = ws.paths.library;
  out = build(scene, { audience, geometry: scene.view === '2d' });
} catch (e) { fail(json ? e.message : e.stack ?? String(e)); }

const checks = out.geometry ? check2d(out.geometry) : [];   // 2D: what is wrong in the picture (engine/check2d.mjs)
const base = path.join(outDir, `${name}-${out.audience}`);
const files = manifest();
// the scene itself next to the renders, so the diagram can be rendered and changed later
if (ws && !args.includes('--no-save')) {
  const saved = path.join(ws.paths.scenes, `${name}.json`);
  if (path.resolve(file) !== path.resolve(saved)) files.write(saved, fs.readFileSync(file), { role: 'scene' });
}
files.write(`${base}.svg`, out.svg, { role: 'svg' });

let png = null;
if (pngMode !== 'off') {
  const b = pngBackend();
  if (!b.name) {
    if (pngMode === 'on') fail(`PNG: ${b.reason}`);
    png = { backend: null, skipped: b.reason };
  } else {
    const done = watch(`${base}.png`);
    try {
      svgToPng(out.svg, `${base}.png`, out.width, out.height, { scale, transparent });
      const r = done();
      files.list.push({ path: path.resolve(`${base}.png`), role: 'png', ...r });
      png = { backend: b.name, exact: b.exact, ...(b.note ? { note: b.note } : {}) };
    } catch (e) {
      if (pngMode === 'on') fail(`PNG (${b.name}): ${e.message}`);
      png = { backend: b.name, error: e.message.split('\n')[0] };
    }
  }
}

if (json) {
  console.log(JSON.stringify({ ok: true, scene: path.resolve(file), audience: out.audience, width: out.width, height: out.height, scale,
    png, fallbacks: out.fallbacks, warnings: out.warnings ?? [], ...(out.geometry ? { checks } : {}), files: wsTargets(ws, files.list), upload: files.changed().map(f => f.path) }, null, 1));
} else {
  console.log(`${base}.svg`);
  if (png?.backend && !png.error) console.log(`${base}.png  (${out.width}x${out.height} @${scale}x, ${out.audience}${png.backend !== 'chrome' ? `, ${png.backend}` : ''})`);
  else if (pngMode !== 'off') console.log(`  no PNG: ${png.error ?? png.skipped}  (${out.width}x${out.height}, ${out.audience})`);
  if (png?.note) console.log(`  note: ${png.note}`);
  for (const f of out.fallbacks) console.log(`  text instead of logo: ${f}`);
  for (const w of out.warnings ?? []) console.log(`  warning: ${w}`);
  for (const c of checks) console.log(`  check: ${c.text}`);
}
