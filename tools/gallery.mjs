// node tools/gallery.mjs  ->  out/gallery.png with every approved component in its demo scene
import fs from 'node:fs';
import path from 'node:path';
import { build, readJSON, component, ROOT } from '../engine/scene.mjs';
import { board } from './board.mjs';

const names = fs.readdirSync(path.join(ROOT, 'components')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
if (!names.length) { console.error('library is empty'); process.exit(1); }

const cells = names.map(name => {
  const comp = component(name);
  const demo = readJSON(path.join(ROOT, 'components', 'demos', `${name}.json`));
  return { label: `v${comp.version}`, note: name, svg: build(demo, { candidate: comp }).svg };
});
const rows = [];
for (let i = 0; i < cells.length; i += 2) rows.push({ title: '', cells: cells.slice(i, i + 2) });

const out = path.join(ROOT, 'out', 'gallery.png');
board(rows, out, { title: `Library: ${names.length} Komponenten` });
console.log(out);
