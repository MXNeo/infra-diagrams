// node tools/snapshot.mjs <outDir>  ->  SVG of every scene (scenes/**/*.json) and component demo, intern + extern.
// Regression check: snapshot before and after a change into two folders, then: diff -rq <before> <after>
import fs from 'node:fs';
import path from 'node:path';
import { build, readJSON, ROOT } from '../engine/scene.mjs';

// committed output never depends on a company's private brands.local.json (set BRANDS_LOCAL=<file> to use one)
process.env.BRANDS_LOCAL ??= 'off';

const out = process.argv[2];
if (!out) { console.error('usage: node tools/snapshot.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const files = [
  ...fs.readdirSync(path.join(ROOT, 'scenes'), { recursive: true }).map(f => f.replace(/\\/g, '/'))
    .filter(f => f.endsWith('.json') && !f.startsWith('gen/')).map(f => ['scene-' + f.replace(/\//g, '_'), path.join(ROOT, 'scenes', f)]),
  ...fs.readdirSync(path.join(ROOT, 'components/demos')).map(f => ['demo-' + f, path.join(ROOT, 'components/demos', f)]),
];
for (const [name, f] of files) for (const audience of ['intern', 'extern']) {
  const scene = readJSON(f);
  const comp = name.startsWith('demo-') ? readJSON(path.join(ROOT, 'components', name.slice(5))) : null;
  try {
    fs.writeFileSync(path.join(out, `${name}.${audience}.svg`), build(scene, { candidate: comp, audience }).svg);
  } catch (e) { fs.writeFileSync(path.join(out, `${name}.${audience}.err`), String(e.message)); }
}
console.log(`${fs.readdirSync(out).length} files -> ${out}`);
