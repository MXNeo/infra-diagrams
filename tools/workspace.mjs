// Workspace in folder B (SharePoint, read + write), set up by the skill itself on the first call.
//
//   node tools/workspace.mjs init --workspace <B> [--stencils <listing | folder of A>] [--listing <listing of B>]
//        [--stencil-folder "<location of A>"] [--workspace-folder "<location of B>"] [--json]
//   node tools/workspace.mjs status --workspace <B> [--listing <listing of B>] [--json]
//
// <B> is the local mirror of folder B (the agent fetched what exists; on the first call an empty folder).
// init creates only what is missing and never overwrites: existing files stay untouched, infra-diagrams.json gets
// missing keys merged in (existing values kept, schema migrated). A file that exists in folder B but was not fetched
// (--listing) is not created but listed under "fetch". A second run reports everything unchanged, "upload" empty.
// --stencils records the files of folder A (listing: names, sizes, dates) in stencils/stencil-index.json as
// pending; their masters come later on demand (tools/stencil.mjs index/extract --workspace).
// status: what exists, what is missing, versions, counts; "initialised" needs only infra-diagrams.json (or the listing).
// knowledge/ (tools/knowledge.mjs): the shared memory of the sessions, created like every other file only when B is new
// or its listing lacks it, never replaced; status reports it under "knowledge" (local, inB, unknown, missing).
// Former name: a workspace with iso-visual.json (and no infra-diagrams.json) counts as set up; status reports it
// ("legacy", next step init), init writes its settings as infra-diagrams.json (upload) and leaves iso-visual.json
// as it is (never deleted).
// In the skill: node infra-diagrams.mjs init|status …
import fs from 'node:fs';
import path from 'node:path';
import { manifest } from '../engine/files.mjs';
import { INFRA_DIAGRAMS_VERSION, WS_SCHEMA, WS_CONFIG, WS_CONFIG_LEGACY, WS_PATHS, wsDefaultConfig, wsMigrate, wsFillMissing, wsConfigText, wsOpen, wsTargets, wsRel } from '../engine/workspace.mjs';
import { catEmpty, catText, catRead, catListing, catMerge, catCounts } from './stencil-index.mjs';
import { KNOWLEDGE_DIR, KNOWLEDGE_JOURNAL, KNOWLEDGE_FILES } from './knowledge.mjs';

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv.splice(i, 2)[1]; };
const flag = k => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true; };
const json = flag('--json');
const wsOpt = opt('--workspace'), stencilsOpt = opt('--stencils'), listingOpt = opt('--listing');
const folderA = opt('--stencil-folder'), folderB = opt('--workspace-folder');
const [cmd, extra] = argv;

const USAGE = `usage:
  node tools/workspace.mjs init --workspace <B> [--stencils <listing | folder of A>] [--listing <listing of B>] [--stencil-folder "<location of A>"] [--workspace-folder "<location of B>"] [--json]
  node tools/workspace.mjs status --workspace <B> [--listing <listing of B>] [--json]`;
const die = msg => {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 1));
  else console.error(msg);
  process.exit(1);
};
const warnings = [];
const warn = m => { warnings.push(m); if (!json) console.error(`Note: ${m}`); };

// --help prints the usage; an unknown option is never taken as the folder ("init --help" used to create a folder "--help")
if (argv.some(a => a === '--help' || a === '-h')) { console.log(USAGE); process.exit(0); }
const unknownOpts = argv.filter(a => a.startsWith('-'));
if (unknownOpts.length) die(`unknown option ${unknownOpts.join(', ')}
${USAGE}`);
const dir = path.resolve(wsOpt ?? extra ?? '');
if (!wsOpt && !extra) die(USAGE);
const today = new Date().toISOString().slice(0, 10);

// files already in folder B that were not fetched (from --listing): never create those, fetch them
let remote = new Set();
if (listingOpt) {
  if (!fs.existsSync(listingOpt)) die(`not found: ${listingOpt}`);
  try { remote = new Set(catListing(listingOpt, warn, { all: true }).items.map(i => i.file)); } catch (e) { die(e.message); }
}
const inB = rel => remote.has(rel);

const README = `# infra-diagrams: workspace

This folder belongs to the **infra-diagrams** skill (IT architecture diagrams from scenes, device fronts from
Visio stencils). The skill set it up itself on its first call and adds to it when needed. Please do not rename or
delete anything; the skill itself never deletes anything here.

| Path | Content | Edit by hand? |
|---|---|---|
| \`infra-diagrams.json\` | Settings: default design, company colours, link types, legend, audience, location of the stencils | yes, \`defaults\` |
| \`brands.local.json\` | Your own logo clearances (\`"extern": true\` per brand, only after checking) | yes |
| \`library/\` | Converted device fronts (\`<vendor>/<device>.svg\` + \`.json\`), \`index.json\` | no |
| \`stencils/stencil-index.json\` | Catalogue of the stencil folder: which files exist, which devices they contain | no |
| \`stencils/indexed/\` | Device list per stencil read (restores the catalogue) | no |
| \`scenes/\` | Saved scenes (JSON) per diagram: for re-rendering and changes | yes |
| \`out/\` | Finished images (SVG, PNG) | no, they are regenerated |
| \`knowledge/\` | Shared memory of the sessions: sandbox facts, workflow, verified lessons, scene catalogue, one journal file per session (rules in \`knowledge/README.md\`) | yes, by its rules |

The Visio stencils themselves are in a separate, read-only folder; the skill only reads there.
Images in \`library/\` come from vendor material: the vendor's licence applies (often only for creating diagrams, no redistribution, no public use).
`;

const BRANDS_LOCAL = JSON.stringify({
  _doc: 'Your organisation\'s own logo clearances, laid over the skill\'s brand list. Empty = no clearance: external pictures show vendor names as text. Only enter what your organisation has cleared (contract, written permission), e.g. "<brand>": { "extern": true, "status": "Cleared by <who> on YYYY-MM-DD, evidence at <location>" }. Keys starting with "_" are ignored. See logo-usage.md in the skill.',
}, null, 1) + '\n';

// ---------- init ----------
function init() {
  fs.mkdirSync(dir, { recursive: true });
  const files = manifest(), fetch = [], unknown = [], folders = [];
  const cfgFile = path.join(dir, WS_CONFIG), legacyFile = path.join(dir, WS_CONFIG_LEGACY);
  let migrated = [], fresh = false, legacy = null;
  const hasCfg = fs.existsSync(cfgFile), hasLegacy = fs.existsSync(legacyFile);
  if (hasCfg && hasLegacy) warn(`${WS_CONFIG_LEGACY} (former name) is no longer read, ${WS_CONFIG} applies; the old file stays, delete it by hand only`);

  // 1. infra-diagrams.json: create, or merge missing keys (existing values stay); a workspace of the former name
  //    (only iso-visual.json, local) is taken over: its settings are written as infra-diagrams.json, the old file stays
  if (hasCfg || (hasLegacy && !inB(WS_CONFIG))) {
    const src = hasCfg ? cfgFile : legacyFile;
    if (!hasCfg) legacy = { from: WS_CONFIG_LEGACY, to: WS_CONFIG, note: `${WS_CONFIG_LEGACY} stays unchanged (not deleted); upload ${WS_CONFIG}` };
    let raw;
    try { raw = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { die(`${src}: not valid JSON (${e.message}); not overwritten`); }
    if ((raw.schema ?? 0) > WS_SCHEMA) die(`${src}: schema ${raw.schema} is newer than this skill (${WS_SCHEMA}); update the skill`);
    const m = wsMigrate(raw);
    migrated = m.steps;
    let next = wsFillMissing(m.config, wsDefaultConfig(today));
    next = { ...next, folders: { ...next.folders } };
    for (const [k, v] of [['stencils', folderA], ['workspace', folderB]]) {
      if (v == null) continue;
      if (!next.folders[k]) next.folders[k] = v;
      else if (next.folders[k] !== v) warn(`folders.${k} stays "${next.folders[k]}" (given: "${v}"); change it in ${WS_CONFIG}`);
    }
    if (JSON.stringify(next) !== JSON.stringify(raw)) { next.updated = today; next.skill = INFRA_DIAGRAMS_VERSION; }
    if (legacy) files.write(cfgFile, wsConfigText(next), { role: 'config', from: WS_CONFIG_LEGACY });
    else files.write(cfgFile, JSON.stringify(next) === JSON.stringify(raw) ? fs.readFileSync(cfgFile) : wsConfigText(next), { role: 'config' });
  } else if (inB(WS_CONFIG)) {
    fetch.push(WS_CONFIG);
  } else if (inB(WS_CONFIG_LEGACY)) {
    fetch.push(WS_CONFIG_LEGACY);
  } else {
    const c = wsDefaultConfig(today);
    if (folderA) c.folders.stencils = folderA;
    if (folderB) c.folders.workspace = folderB;
    files.write(cfgFile, wsConfigText(c), { role: 'config' });
    fresh = true;
  }
  if (fetch.length) {
    return report(files, { fetch, folders, migrated, note: `${fetch[0]} is already in folder B: fetch it first, then run init again` });
  }
  const ws = wsOpen(dir);

  // 2. folders and the files that start them; existing ones untouched. A file that is not here is created only
  //    when folder B is new (config created now) or the listing of B shows it missing: an existing workspace may
  //    hold it without the agent having fetched it, and an upload would replace it
  const mayCreate = fresh || !!listingOpt;
  const ensure = (abs, data, role) => {
    const rel = wsRel(ws, abs);
    if (fs.existsSync(abs)) return files.add(abs, 'unchanged', { role });
    // README and knowledge/ in B: nothing to do for init (the session reads knowledge/ itself)
    if (inB(rel)) { if (role !== 'readme' && role !== 'knowledge') fetch.push(rel); return 'fetch'; }
    if (!mayCreate) { if (role !== 'readme') unknown.push(rel); return 'unknown'; }
    return files.write(abs, data, { role });
  };
  // folders to create in B: all for a new workspace, else those the listing of B does not show (unknown without one)
  const folderNeeded = rel => fresh || (!!listingOpt && ![...remote].some(f => f.startsWith(`${rel}/`)) && !remote.has(rel));
  for (const p of [ws.paths.library, path.dirname(ws.paths.stencilIndex), ws.paths.scenes, ws.paths.out]) {
    folders.push({ path: wsRel(ws, p), status: folderNeeded(wsRel(ws, p)) ? 'created' : 'exists' });
    if (p !== path.dirname(ws.paths.stencilIndex)) fs.mkdirSync(p, { recursive: true });
  }
  // shared knowledge of the sessions (tools/knowledge.mjs): created once when missing, never replaced
  for (const rel of [KNOWLEDGE_DIR, KNOWLEDGE_JOURNAL]) folders.push({ path: rel, status: folderNeeded(rel) ? 'created' : 'exists' });
  ensure(path.join(dir, 'README.md'), README, 'readme');
  ensure(ws.paths.brandsLocal, BRANDS_LOCAL, 'brands-local');
  for (const [rel, text] of Object.entries(KNOWLEDGE_FILES)) {
    const abs = path.join(dir, ...rel.split('/'));
    if (mayCreate && !inB(rel)) fs.mkdirSync(path.dirname(abs), { recursive: true });
    ensure(abs, text, 'knowledge');
  }
  ensure(path.join(ws.paths.library, 'index.json'), '{}\n', 'index');
  // 3. stencil catalogue; with --stencils the files of folder A (listing) as "pending" entries
  const catFile = ws.paths.stencilIndex, catRel = wsRel(ws, catFile);
  let catalogue = null;
  if (!fs.existsSync(catFile) && (inB(catRel) || !mayCreate)) {
    (inB(catRel) ? fetch : unknown).push(catRel);
    if (stencilsOpt) warn(`${catRel} is not local: fetch it from folder B first, then "stencil catalog <listing> --workspace <B>" (listing of A not recorded)`);
  } else {
    let cat = catEmpty();
    if (fs.existsSync(catFile)) { try { cat = catRead(catFile); } catch (e) { die(`${e.message}; not overwritten`); } }
    if (stencilsOpt) {
      if (!fs.existsSync(stencilsOpt)) die(`not found: ${stencilsOpt}`);
      let items;
      try { ({ items } = catListing(stencilsOpt, warn)); } catch (e) { die(e.message); }
      const r = catMerge(cat, { listing: items });
      cat = r.cat;
      catalogue = { listed: items.length, ...catCounts(cat), changes: r.report };
    }
    // an existing catalogue changes only through a listing (the merge keeps everything else)
    if (fs.existsSync(catFile) && !stencilsOpt) files.add(catFile, 'unchanged', { role: 'stencil-index' });
    else files.write(catFile, catText(cat), { role: 'stencil-index' });
  }
  return report(files, { fetch, unknown, folders, migrated, catalogue, ws, legacy });
}

function report(files, { fetch, unknown = [], folders, migrated, catalogue = null, note = null, ws = null, legacy = null }) {
  const list = wsTargets(ws ?? { dir }, files.list);
  const by = s => list.filter(f => f.status === s).map(f => f.to ?? f.path);
  const upload = files.changed().map(f => f.path);
  const out = {
    ok: true, workspace: dir, skill: INFRA_DIAGRAMS_VERSION, schema: WS_SCHEMA, initialised: true,
    created: by('created'), updated: by('updated'), unchanged: by('unchanged'), fetch, unknown, folders: folders.filter(f => f.status === 'created').map(f => f.path),
    ...(migrated.length ? { migrated } : {}), ...(legacy ? { legacy } : {}), ...(catalogue ? { catalogue } : {}),
    ...(note ? { note } : unknown.length ? { note: `not local and not created: ${unknown.join(', ')}. Fetch them from folder B; if they are missing there: init with --listing <listing of B> (then creates them)` } : {}),
    files: list, upload, warnings,
  };
  if (json) return console.log(JSON.stringify(out, null, 1));
  if (out.note) console.log(out.note);
  if (legacy) console.log(`taken over: ${legacy.from} -> ${legacy.to} (${legacy.note})`);
  for (const [k, t] of [['created', 'created'], ['updated', 'updated'], ['unchanged', 'unchanged'], ['fetch', 'exists in B, fetch first'], ['unknown', 'not local (not created)']]) {
    if (out[k].length) console.log(`${t}: ${out[k].join(', ')}`);
  }
  if (out.folders.length) console.log(`create folders in B: ${out.folders.join(', ')}`);
  if (catalogue) console.log(`stencil catalogue: ${catalogue.listed} files listed from A, ${catalogue.pending} pending, ${catalogue.indexed} indexed`);
  console.log(upload.length ? `upload: ${upload.join(', ')}` : 'nothing to upload');
}

// ---------- status ----------
function status() {
  const cfgFile = path.join(dir, WS_CONFIG), legacyFile = path.join(dir, WS_CONFIG_LEGACY);
  // former name: only iso-visual.json (local, or in B while infra-diagrams.json is neither local nor in B)
  const hasCfg = fs.existsSync(cfgFile), legacyLocal = !hasCfg && !inB(WS_CONFIG) && fs.existsSync(legacyFile);
  const legacyInB = !hasCfg && !inB(WS_CONFIG) && !legacyLocal && inB(WS_CONFIG_LEGACY);
  const local = hasCfg || legacyLocal, initialised = local || inB(WS_CONFIG) || legacyInB;
  const out = { ok: true, workspace: dir, skill: INFRA_DIAGRAMS_VERSION, schema: WS_SCHEMA, initialised, config: null, present: [], missing: [], fetch: [], needsInit: !hasCfg && !inB(WS_CONFIG), warnings };
  if (legacyLocal || legacyInB) out.legacy = { file: WS_CONFIG_LEGACY, local: legacyLocal, note: `settings under the former name ${WS_CONFIG_LEGACY}: init takes them over as ${WS_CONFIG} (the old file stays)` };
  else if (hasCfg && fs.existsSync(legacyFile)) warn(`${WS_CONFIG_LEGACY} (former name) is no longer read, ${WS_CONFIG} applies`);
  let paths = Object.fromEntries(Object.entries(WS_PATHS).map(([k, r]) => [k, path.join(dir, r)]));
  if (local) {
    const file = hasCfg ? cfgFile : legacyFile;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const ws = wsOpen(dir);
      paths = ws.paths;
      const complete = JSON.stringify(wsFillMissing(wsMigrate(raw).config, wsDefaultConfig(''))) === JSON.stringify(raw);
      out.config = { file, schema: raw.schema ?? 0, skill: raw.skill ?? null, created: raw.created ?? null, updated: raw.updated ?? null, folders: ws.config.folders, defaults: ws.config.defaults, complete };
      if ((raw.schema ?? 0) < WS_SCHEMA || !complete) out.needsInit = true;
    } catch (e) { out.ok = false; out.error = e.message; }
  }
  const cfgName = legacyLocal || legacyInB ? WS_CONFIG_LEGACY : WS_CONFIG;
  const expect = [
    [cfgName, path.join(dir, cfgName)], ['README.md', path.join(dir, 'README.md')], [null, paths.brandsLocal],
    [null, path.join(paths.library, 'index.json')], [null, paths.stencilIndex],
  ];
  // missing: known to be absent (no config yet, or not in the listing of B); fetch: in B or not known (no listing)
  for (const [r0, abs] of expect) {
    const r = r0 ?? path.relative(dir, abs).split(path.sep).join('/');
    if (fs.existsSync(abs)) out.present.push(r);
    else if (inB(r)) (r === 'README.md' ? out.present : out.fetch).push(r);
    else if (out.initialised && !listingOpt) { if (r !== 'README.md') out.fetch.push(r); }
    else { out.missing.push(r); out.needsInit = true; }
  }
  // shared knowledge (knowledge/): local = fetched, inB = in folder B (fetch to read it), unknown = not local and no
  // listing, missing = known to be absent (init --listing creates it); missing ones make init necessary
  out.knowledge = { local: [], inB: [], unknown: [], missing: [] };
  for (const r of Object.keys(KNOWLEDGE_FILES)) {
    if (fs.existsSync(path.join(dir, ...r.split('/')))) out.knowledge.local.push(r);
    else if (inB(r)) out.knowledge.inB.push(r);
    else if (out.initialised && !listingOpt) out.knowledge.unknown.push(r);
    else { out.knowledge.missing.push(r); out.needsInit = true; }
  }
  const idx = path.join(paths.library, 'index.json');
  if (fs.existsSync(idx)) { try { const raw = JSON.parse(fs.readFileSync(idx, 'utf8')); out.library = { entries: Object.keys(raw.items ?? raw).length }; } catch (e) { warn(`library/index.json: ${e.message}`); } }
  if (fs.existsSync(paths.stencilIndex)) { try { out.stencils = catCounts(catRead(paths.stencilIndex)); } catch (e) { warn(e.message); } }
  if (fs.existsSync(paths.brandsLocal)) {
    try { const b = JSON.parse(fs.readFileSync(paths.brandsLocal, 'utf8')); out.brandsLocal = { cleared: Object.entries(b).filter(([k, v]) => !k.startsWith('_') && v?.extern === true).map(([k]) => k).sort() }; }
    catch (e) { warn(`brands.local.json: ${e.message}`); }
  }
  const count = (d, re) => (fs.existsSync(d) ? fs.readdirSync(d).filter(f => re.test(f)).length : 0);
  out.scenes = count(paths.scenes, /\.json$/i);
  out.out = count(paths.out, /\.(svg|png)$/i);
  out.next = !out.initialised ? 'init --workspace <B> (and upload what is listed under "upload")'
    : !local ? `fetch from folder B: ${cfgName}`
    : out.fetch.length ? `fetch from folder B: ${out.fetch.join(', ')}${listingOpt ? '' : ' (if a file is missing there: init --listing <listing of B>)'}`
    : legacyLocal ? `init --workspace <B> (takes over ${WS_CONFIG_LEGACY} as ${WS_CONFIG}, the old file stays; then upload ${WS_CONFIG})`
    : out.needsInit ? 'init --workspace <B> (adds what is missing, overwrites nothing)'
    : out.stencils && out.stencils.files === 0 ? 'stencil catalog <listing of A> --workspace <B>'
    : 'ready';
  if (json) return console.log(JSON.stringify(out, null, 1));
  if (out.error) console.log(`Error: ${out.error}`);
  if (out.legacy) console.log(`Note: ${out.legacy.note}`);
  console.log(`Workspace ${dir}: ${out.initialised ? 'set up' : 'not set up'} · skill ${INFRA_DIAGRAMS_VERSION} (workspace: ${out.config?.skill ?? '–'}) · schema ${out.config?.schema ?? '–'}/${WS_SCHEMA}`);
  if (out.present.length) console.log(`present: ${out.present.join(', ')}`);
  if (out.missing.length) console.log(`missing: ${out.missing.join(', ')}`);
  if (out.fetch.length) console.log(`not fetched: ${out.fetch.join(', ')}`);
  if (out.library) console.log(`Library: ${out.library.entries} entries`);
  if (out.stencils) console.log(`stencil catalogue: ${out.stencils.files} files (${out.stencils.indexed} indexed, ${out.stencils.pending} pending, ${out.stencils.stale} stale), ${out.stencils.masters} masters`);
  if (out.brandsLocal) console.log(`logo clearances: ${out.brandsLocal.cleared.join(', ') || 'none'}`);
  const k = out.knowledge;
  console.log(`knowledge/: ${k.local.length} local, ${k.inB.length} in B not fetched${k.unknown.length ? `, ${k.unknown.length} not known (list B)` : ''}${k.missing.length ? `, missing: ${k.missing.join(', ')}` : ''}`);
  console.log(`scenes: ${out.scenes} · images: ${out.out} · next step: ${out.next}`);
}

if (cmd === 'init') init();
else if (cmd === 'status') status();
else die(USAGE);
