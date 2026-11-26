// node tools/audience.mjs scenes/foo.json  ->  out/foo-audience.png, intern and extern side by side
import path from 'node:path';
import { build, readJSON, ROOT } from '../engine/scene.mjs';
import { board } from './board.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node tools/audience.mjs <scene.json>'); process.exit(1); }
const scene = readJSON(file);
const cells = ['intern', 'extern'].map(audience => {
  const r = build(scene, { audience });
  return { label: audience, note: r.fallbacks.length ? `${r.fallbacks.length}x text instead of logo` : 'all logos', svg: r.svg };
});
const out = path.join(ROOT, 'out', `${path.basename(file, '.json')}-audience.png`);
board([{ title: path.basename(file, '.json'), cells }], out, { title: 'Intern vs. extern' });
console.log(out);
