// "infra-diagrams.mjs model <model.json | file.editor.html> [--out <dir>]" of the skill bundle (tools/build-skill.mjs):
// the scenes of an environment model (tools/model.mjs generate(): 2D and iso with notes, one rack per site, all racks)
// as <stem>-2d.json, <stem>-iso.json, <stem>-rack-<site>.json, <stem>-racks.json in --out (default: next to the input).
// An editor file saved from the browser (tools/standalone.mjs) is read through its embedded model.
// One JSON line: { ok, scenes: [paths] }; render each with "infra-diagrams.mjs render <scene>".
import fs from 'node:fs';
import path from 'node:path';
import { generate } from './model.mjs';
import { editorBoot } from './standalone.mjs';

const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
const input = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out');
try {
  if (!input) throw new Error('usage: model <model.json | file.editor.html> [--out <dir>]');
  const file = path.resolve(input), text = fs.readFileSync(file, 'utf8'), html = /\.html?$/i.test(file);
  const boot = html ? editorBoot(text) : null, doc = html ? boot.doc : JSON.parse(text);
  const stem = (boot?.file ?? path.basename(file)).replace(/(\.editor)?\.html?$|(\.model)?\.json$/i, '');
  const dir = path.resolve(opt('--out') ?? path.dirname(file)), { scenes } = generate(doc);
  fs.mkdirSync(dir, { recursive: true });
  const written = Object.entries(scenes).map(([name, s]) => {
    const f = path.join(dir, `${stem}-${name}.json`);
    fs.writeFileSync(f, JSON.stringify(s, null, 1) + '\n');
    return f;
  });
  console.log(JSON.stringify({ ok: true, scenes: written }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
  process.exitCode = 1;
}
