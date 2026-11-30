// "infra-diagrams.mjs model <model.json | file.editor.html> [--out <dir>] [--layout]" of the skill bundle
// (tools/build-skill.mjs): the scenes of an environment model (tools/model.mjs generate(): 2D and iso with notes, one
// rack per site, all racks; "views" in the model limits them) as <stem>-2d.json, <stem>-iso.json, <stem>-rack-<site>.json,
// <stem>-racks.json in --out (default: next to the input).
// An editor file saved from the browser (tools/standalone.mjs) is read through its embedded model, a whiteboard page
// (tools/whiteboard.html) through the model derived from its drawing (own images: extract it first, editor --extract).
// --rack-sides rear | both: also the racks from the rear ("rackSides" in the model): <stem>-rack-<site>-rear.json, …
// One JSON line: { ok, scenes: [paths], leftOut: { "2d", iso, racks }, warnings, checks }; render each with
// "infra-diagrams.mjs render <scene>". leftOut (tools/marks.mjs renderScope): what each view leaves out and why
// (hidden by the user, rack view only, outside any site, annotation anchor missing), to tell the user before rendering.
// checks: { "2d"?, iso?, power? } = what is wrong in the picture (elements on each other, lines through devices, labels on each
// other, texts that do not fit), [] entries { kind, ids, text, at, fix? }.
// --rack-show totals,watts,no-pdus,no-feeds: what the rack pictures show, on top of the model's "rackShow" (the box with
// the totals of a rack, the consumption beside each device, the PDUs, the marks A / B).
// loads (a model with power data: docs/bom.md): the totals per site and rack; checks.power: what does not fit together.
// --inventory csv | md | csv,md: the table of the devices as <stem>-inventory.csv / .md ("inventory" in the JSON line), with
// --audience intern also where the values come from.
// --layout: also the 3D layout report (docs/iso-layer.md) as <stem>-iso-layout.json and "layout" in the JSON line.
// --language en | de: the language of the pictures (legends, roles, titles; engine/i18n.mjs); without it the model's
// "language", else the default of the workspace (--workspace <B>, or the one the model lies in).
// "model detach | diff | apply": the escape hatch for a one-off 3D picture (tools/detach.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { generate, withLibrary, layerWarnings, layoutChecks, layoutJSON, layoutSummary, writeInventory } from './model.mjs';
import { rackShowOption } from '../engine/ports.mjs';
import { editorBoot } from './standalone.mjs';
import { detachCommand } from './detach.mjs';
import { applyLanguage } from '../engine/workspace.mjs';

const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !['--out', '--views', '--rack-sides', '--rack-show', '--inventory', '--audience', '--language', '--workspace'].includes(argv[i - 1]));
try {
  if (['detach', 'diff', 'apply'].includes(pos[0])) {
    console.log(JSON.stringify(detachCommand(pos[0], pos[1], pos[2], { out: opt('--out') })));
  } else {
    const input = pos[0];
    if (!input) throw new Error('usage: model <model.json | file.editor.html> [--out <dir>] [--layout] [--views 2d,iso,racks] [--rack-sides front|rear|both] [--rack-show totals,watts] [--inventory csv|md] [--audience intern|extern] [--language en|de] [--workspace <B>] | model detach <model.json> --out <file.iso.json> | model diff <file.iso.json> [<model.json>] | model apply <file.iso.json> [<model.json>] [--out <file>]');
    const file = path.resolve(input), text = fs.readFileSync(file, 'utf8'), html = /\.html?$/i.test(file);
    const boot = html ? editorBoot(text) : null, doc = html ? boot.doc : JSON.parse(text);
    if (opt('--views')) (doc.model ?? doc).views = opt('--views').split(',').filter(Boolean);
    applyLanguage(doc.model ?? doc, { flag: opt('--language'), workspace: opt('--workspace'), file });
    if (opt('--rack-sides')) (doc.model ?? doc).rackSides = opt('--rack-sides');
    if (opt('--rack-show')) (doc.model ?? doc).rackShow = rackShowOption(opt('--rack-show'), (doc.model ?? doc).rackShow);
    const stem = (boot?.file ?? path.basename(file)).replace(/(\.editor|\.whiteboard)?\.html?$|(\.model)?\.json$/i, '');
    const dir = path.resolve(opt('--out') ?? path.dirname(file)), g = generate(doc), { scenes, scope, marks } = g;
    withLibrary(scenes, doc, file);
    fs.mkdirSync(dir, { recursive: true });
    const written = Object.entries(scenes).map(([name, s]) => {
      const f = path.join(dir, `${stem}-${name}.json`);
      fs.writeFileSync(f, JSON.stringify(s, null, 1) + '\n');
      return f;
    });
    const report = argv.includes('--layout') && g.iso.report, lf = report ? path.join(dir, `${stem}-iso-layout.json`) : null;
    if (report) fs.writeFileSync(lf, layoutJSON(report));
    const inventory = argv.includes('--inventory') ? writeInventory(g, opt('--inventory'), path.join(dir, `${stem}-inventory`), { source: opt('--audience') === 'intern' }) : null;
    console.log(JSON.stringify({ ok: true, scenes: written, leftOut: scope, warnings: [...new Set(Object.values(marks).flatMap(m => m.warnings)), ...layerWarnings(g)], checks: layoutChecks(g),
      ...(g.loads ? { loads: g.loads } : {}), ...(inventory ? { inventory } : {}),
      ...(report ? { layoutFile: lf, layoutSummary: layoutSummary(report), layout: report } : {}) }));
  }
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
  process.exitCode = 1;
}
