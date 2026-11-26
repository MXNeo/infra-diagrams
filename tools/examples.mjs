// node tools/examples.mjs [NN-slug ...] [--scale N] [--force]
//   renders every examples/*/scene.json with engine/render.mjs and copies the PNGs from out/ next to the scene:
//   render.png (audience intern) and render-extern.png when the extern picture differs (logos replaced by text).
//   A folder without scene.json but with several scenes (e.g. iso.json, 2d.json, rack.json) renders each of them:
//   render-<name>.png and render-<name>-extern.png. Environment models (*.model.json) and their device details
//   (*.details.json) are skipped: not scenes.
//   Scenes that fail are skipped with a message; the others still render.
//   Scenes that use keys of the design system ("design", "colors", "components", "bond" on a connection) wait for
//   its merge (recognised by docs/designs.md) and are skipped until then; --force renders them anyway.
//   --scale: PNG pixel ratio (default 1, keeps the committed images small).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build, readJSON, ROOT } from '../engine/scene.mjs';

// committed output never depends on a company's private brands.local.json (set BRANDS_LOCAL=<file> to use one)
process.env.BRANDS_LOCAL ??= 'off';

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv.splice(i, 2)[1]; };
const scale = opt('--scale') ?? '1';
const force = argv.includes('--force');
const only = argv.filter(a => !a.startsWith('--'));

const EX = path.join(ROOT, 'examples');
// scenes of a folder: scene.json, else every *.json in it (one picture per view); *.model.json are environment
// models (tools/model.mjs), the source of the scenes next to them, not scenes themselves; *.details.json their device
// details (docs/details.md)
const scenesOf = d => fs.existsSync(path.join(EX, d, 'scene.json')) ? ['scene.json']
  : fs.statSync(path.join(EX, d)).isDirectory() ? fs.readdirSync(path.join(EX, d)).filter(f => f.endsWith('.json') && !/\.(model|details|virtual)\.json$/.test(f)).sort() : [];
const dirs = fs.readdirSync(EX).filter(d => scenesOf(d).length && (!only.length || only.includes(d))).sort();
if (!dirs.length) { console.error('no scenes found in examples/*/'); process.exit(1); }

const designSystem = fs.existsSync(path.join(ROOT, 'docs', 'designs.md'));
const DS_KEYS = ['design', 'colors', 'components'];
const needsDesignSystem = s => DS_KEYS.filter(k => k in s).concat((s.nodes ?? []).some(n => n.bond != null) ? ['bond'] : []);

// render one audience with engine/render.mjs and copy out/<name>-<audience>.png to target
function render(file, audience, target) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'render.mjs'), file, '--audience', audience, '--scale', scale], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | '));
  fs.copyFileSync(path.join(ROOT, 'out', `${path.basename(file, '.json')}-${audience}.png`), target);
}

let ok = 0;
const skipped = [];
for (const d of dirs) for (const f of scenesOf(d)) {
  const file = path.join(EX, d, f), name = f === 'scene.json' ? '' : `-${path.basename(f, '.json')}`, id = `${d}${name ? `/${f}` : ''}`;
  try {
    const scene = readJSON(file);
    const keys = needsDesignSystem(scene);
    if (keys.length && !designSystem && !force) {
      skipped.push(`${id}: waiting for the design system merge (uses ${keys.map(k => `"${k}"`).join(', ')}; docs/designs.md missing). Use --force to render anyway.`);
      continue;
    }
    // intern and extern differ only where a logo is replaced by text; compare the SVGs before rendering
    const differ = build(scene, { audience: 'intern' }).svg !== build(scene, { audience: 'extern' }).svg;
    render(file, 'intern', path.join(EX, d, `render${name}.png`));
    const ext = path.join(EX, d, `render${name}-extern.png`);
    if (differ) render(file, 'extern', ext);
    else if (fs.existsSync(ext)) fs.rmSync(ext);
    console.log(`${id}: render${name}.png${differ ? ` + render${name}-extern.png` : ''}`);
    ok++;
  } catch (e) {
    skipped.push(`${id}: error, skipped: ${e.message}`);
  }
}
for (const s of skipped) console.log(`  skipped  ${s}`);
console.log(`${ok} rendered, ${skipped.length} skipped`);
