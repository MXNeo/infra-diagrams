// Examples 15, 16, 17 and 19 (fictitious): scenes generated from their environment models with tools/model.mjs, plus
// the small adjustments the pictures in the README need.
// node scenes/gen/beispiel-model-scenes.mjs
//   -> examples/15-generic-and-marks/iso.json and iso-classic.json (2d.json, racks.json: tools/model.mjs as it is)
//   -> examples/16-one-scene-two-designs/2d.json, iso.json, racks.json and the same three with "design": "klassisch"
//      (2d-classic.json, iso-classic.json, racks-classic.json)
//   -> examples/17-many-sites/iso.json
//   -> examples/19-3d-layer/iso.json (the model of 13 with a 3D layout layer, docs/iso-layer.md)
// Adjustments (everything else is the generator's output, unchanged):
//   - 16, 2D: the legend sits in the empty top-left corner instead of below the site
// (The generator itself now gives the site zones colour roles, lifts tags above VM layers and puts the internet
// cloud of a single site beside its firewall; the adjustments that worked around those are gone from here.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../../tools/model.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EX = path.join(ROOT, 'examples');
const readModel = (dir, file) => JSON.parse(fs.readFileSync(path.join(EX, dir, file), 'utf8'));
const write = (dir, name, scene) => fs.writeFileSync(path.join(EX, dir, `${name}.json`), JSON.stringify(scene, null, 1) + '\n');


// ---------- 15: generic components, docked VMs and annotations (iso in both designs) ----------
{
  const dir = '15-generic-and-marks';
  const { scenes } = generate(readModel(dir, 'two-site.model.json'));
  const iso = scenes.iso;
  write(dir, 'iso', iso);
  write(dir, 'iso-classic', { design: 'klassisch', ...iso });
}

// ---------- 16: one scene, two designs ----------
{
  const dir = '16-one-scene-two-designs';
  const { scenes } = generate(readModel(dir, 'head-office.model.json'));
  // 2D: the legend in the free corner left of the internet uplink instead of below the site (a shorter picture)
  const out = { '2d': { ...scenes['2d'], legend: { ...scenes['2d'].legend, at: [1.5, 4.5] } }, iso: scenes.iso, racks: scenes.racks };
  for (const [name, scene] of Object.entries(out)) {
    write(dir, name, scene);
    write(dir, `${name}-classic`, { design: 'klassisch', ...scene });
  }
}

// ---------- 17: four sites in rows of two ----------
{
  const dir = '17-many-sites';
  const { scenes } = generate(readModel(dir, 'four-sites.model.json'));
  write(dir, 'iso', scenes.iso);
}
// ---------- 19: the model of 13 with a 3D layout layer (3D only) ----------
{
  const dir = '19-3d-layer';
  const { scenes } = generate(readModel(dir, 'two-site.model.json'));
  write(dir, 'iso', scenes.iso);
}
console.log('examples/15-generic-and-marks: iso (+ -classic) · examples/16-one-scene-two-designs: 2d, iso, racks (+ -classic) · examples/17-many-sites: iso · examples/19-3d-layer: iso');
