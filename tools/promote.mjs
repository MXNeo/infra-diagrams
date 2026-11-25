// node tools/promote.mjs <name> <A|B> ["comment"] [--as <target>] [--keep]
//   staged variant becomes components/<target or name>.json (a "kind": "design" candidate: designs/<target or name>.json)
//   a "kind": "family" candidate (several components in one review, e.g. basisgeraete) writes one components/<member>.json
//   per entry of its "components" plus components/fronts.json from its "fronts" (style of the drawn device fronts)
//   --keep leaves the staging folder in place (to promote a second variant under another name)
import fs from 'node:fs';
import path from 'node:path';
import { readJSON, ROOT } from '../engine/scene.mjs';

const argv = process.argv.slice(2);
const flag = f => { const i = argv.indexOf(f); return i < 0 ? undefined : argv.splice(i, f === '--keep' ? 1 : 2)[1] ?? true; };
const as = flag('--as'), keep = flag('--keep');
const [name, variant, comment = ''] = argv;
if (!name || !variant) { console.error('usage: node tools/promote.mjs <name> <A|B> ["comment"] [--as <target>] [--keep]'); process.exit(1); }

const stage = path.join(ROOT, 'staging', name);
const cand = readJSON(path.join(stage, `${variant}.json`));
const date = new Date().toISOString().slice(0, 10);

// writes <lib>/<target>.json with the next version, the previous one goes to <lib>/_archive/
function write(lib, target, make) {
  const file = path.join(lib, `${target}.json`);
  let version = 1;
  if (fs.existsSync(file)) {
    const old = readJSON(file);
    version = (old.version ?? 1) + 1;
    fs.mkdirSync(path.join(lib, '_archive'), { recursive: true });
    fs.renameSync(file, path.join(lib, '_archive', `${target}.v${old.version ?? 1}.json`));
  }
  fs.writeFileSync(file, JSON.stringify(make(version), null, 2) + '\n');
  fs.appendFileSync(path.join(ROOT, 'CHANGELOG.md'), `- ${date} \`${target}\` v${version}: Variante ${variant} aus \`${name}\` freigegeben${comment ? ` – ${comment}` : ''}\n`);
  console.log(`${target} v${version} <- ${name}/${variant}`);
  return version;
}

const lib = path.join(ROOT, cand.kind === 'design' ? 'designs' : 'components');
let target = as ?? name, version, demo = readJSON(path.join(stage, 'demo.json'));
if (cand.kind === 'family') {
  // members keep their names; the family's front style becomes the "fronts" style component, the demo its demo
  for (const [m, c] of Object.entries(cand.components ?? {})) {
    write(lib, m, v => ({ name: m, ...(c.extends ? { extends: c.extends } : { kind: c.kind }), version: v, approved: date, note: c.note ?? cand.note, params: c.params ?? {} }));
  }
  target = 'fronts';
  version = write(lib, target, v => ({ name: target, kind: 'fronts', version: v, approved: date, note: cand.note, params: cand.fronts ?? {} }));
  // demos are single scenes (snapshot, gallery, catalog): each member gets a small iso demo, "fronts" the family's
  // rack scene; the full demo (all views, reuse with asset-library images) stays in the staging archive
  fs.mkdirSync(path.join(lib, 'demos'), { recursive: true });
  for (const m of Object.keys(cand.components ?? {})) {
    const one = { unit: 50, nodes: [{ use: '@candidate', id: 'd', at: [0, 0, 0] }] };   // no glow: only on request
    fs.writeFileSync(path.join(lib, 'demos', `${m}.json`), JSON.stringify(one, null, 1) + '\n');
  }
  const { title, audiences, ...rack } = (demo.scenes ?? [demo]).find(s => s.view === 'rack' && !JSON.stringify(s).includes('"lib:')) ?? demo.scenes?.[0] ?? demo;
  demo = rack;
} else {
  const { note, kind, extends: ext, params } = cand;
  version = write(lib, target, v => (kind === 'design'
    ? { name: target, label: cand.label ?? target, version: v, approved: date, note, tokens: cand.tokens ?? {}, links: cand.links ?? {}, components: cand.components ?? {} }
    : { name: target, kind, ...(ext ? { extends: ext } : {}), version: v, approved: date, note, params }));
}
fs.mkdirSync(path.join(lib, 'demos'), { recursive: true });
if (cand.kind === 'family') fs.writeFileSync(path.join(lib, 'demos', `${target}.json`), JSON.stringify(demo, null, 2) + '\n');
else fs.copyFileSync(path.join(stage, 'demo.json'), path.join(lib, 'demos', `${target}.json`));

if (!keep) {
  const archive = path.join(ROOT, 'staging', '_archive', `${name}-v${version}`);
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  fs.renameSync(stage, archive);
}
