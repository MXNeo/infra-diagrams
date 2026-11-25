// Workspace in folder B (SharePoint, read + write), set up by the skill itself on the first call.
//
//   node tools/workspace.mjs init --workspace <B> [--stencils <listing | ordner von A>] [--listing <listing von B>]
//        [--stencil-folder "<Ort von A>"] [--workspace-folder "<Ort von B>"] [--json]
//   node tools/workspace.mjs status --workspace <B> [--listing <listing von B>] [--json]
//
// <B> is the local mirror of folder B (the agent fetched what exists; on the first call an empty folder).
// init creates only what is missing and never overwrites: existing files stay untouched, infra-diagrams.json gets
// missing keys merged in (existing values kept, schema migrated). A file that exists in folder B but was not fetched
// (--listing) is not created but listed under "fetch". A second run reports everything unchanged, "upload" empty.
// --stencils records the files of folder A (listing: names, sizes, dates) in stencils/stencil-index.json as
// pending; their masters come later on demand (tools/stencil.mjs index/extract --workspace).
// status: what exists, what is missing, versions, counts; "initialised" needs only infra-diagrams.json (or the listing).
// Former name: a workspace with iso-visual.json (and no infra-diagrams.json) counts as set up; status reports it
// ("legacy", next step init), init writes its settings as infra-diagrams.json (upload) and leaves iso-visual.json
// as it is (never deleted).
// In the skill: node infra-diagrams.mjs init|status …
import fs from 'node:fs';
import path from 'node:path';
import { manifest } from '../engine/files.mjs';
import { INFRA_DIAGRAMS_VERSION, WS_SCHEMA, WS_CONFIG, WS_CONFIG_LEGACY, WS_PATHS, wsDefaultConfig, wsMigrate, wsFillMissing, wsConfigText, wsOpen, wsTargets, wsRel } from '../engine/workspace.mjs';
import { catEmpty, catText, catRead, catListing, catMerge, catCounts } from './stencil-index.mjs';

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv.splice(i, 2)[1]; };
const flag = k => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true; };
const json = flag('--json');
const wsOpt = opt('--workspace'), stencilsOpt = opt('--stencils'), listingOpt = opt('--listing');
const folderA = opt('--stencil-folder'), folderB = opt('--workspace-folder');
const [cmd, extra] = argv;

const USAGE = `usage:
  node tools/workspace.mjs init --workspace <B> [--stencils <listing | ordner von A>] [--listing <listing von B>] [--stencil-folder "<Ort von A>"] [--workspace-folder "<Ort von B>"] [--json]
  node tools/workspace.mjs status --workspace <B> [--listing <listing von B>] [--json]`;
const die = msg => {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 1));
  else console.error(msg);
  process.exit(1);
};
const warnings = [];
const warn = m => { warnings.push(m); if (!json) console.error(`Hinweis: ${m}`); };

const dir = path.resolve(wsOpt ?? extra ?? '');
if (!wsOpt && !extra) die(USAGE);
const today = new Date().toISOString().slice(0, 10);

// files already in folder B that were not fetched (from --listing): never create those, fetch them
let remote = new Set();
if (listingOpt) {
  if (!fs.existsSync(listingOpt)) die(`nicht gefunden: ${listingOpt}`);
  try { remote = new Set(catListing(listingOpt, warn, { all: true }).items.map(i => i.file)); } catch (e) { die(e.message); }
}
const inB = rel => remote.has(rel);

const README = `# infra-diagrams: Arbeitsbereich

Dieser Ordner gehört zur Skill **infra-diagrams** (IT-Architektur-Diagramme aus Szenen, Gerätefronten aus
Visio-Stencils). Die Skill hat ihn beim ersten Aufruf selbst eingerichtet und ergänzt ihn bei Bedarf. Bitte nichts
umbenennen oder löschen; die Skill löscht hier selbst nie etwas.

| Pfad | Inhalt | von Hand ändern? |
|---|---|---|
| \`infra-diagrams.json\` | Einstellungen: Standard-Design, Firmenfarben, Verbindungstypen, Legende, Zielgruppe, Ort der Stencils | ja, \`defaults\` |
| \`brands.local.json\` | eigene Logo-Freigaben (\`"extern": true\` je Marke, nur nach Prüfung) | ja |
| \`library/\` | umgewandelte Gerätefronten (\`<hersteller>/<gerät>.svg\` + \`.json\`), \`index.json\` | nein |
| \`stencils/stencil-index.json\` | Katalog des Stencil-Ordners: welche Dateien es gibt, welche Geräte darin stehen | nein |
| \`stencils/indexed/\` | je gelesenem Stencil die Geräteliste (stellt den Katalog wieder her) | nein |
| \`scenes/\` | gespeicherte Szenen (JSON) je Diagramm: zum erneuten Rendern und Ändern | ja |
| \`out/\` | fertige Bilder (SVG, PNG) | nein, werden neu erzeugt |

Die Visio-Stencils selbst liegen in einem eigenen, schreibgeschützten Ordner; die Skill liest dort nur.
Bilder in \`library/\` stammen aus Herstellermaterial: es gilt die Lizenz des Herstellers (häufig nur zum Erstellen von Diagrammen, keine Weitergabe, keine öffentliche Nutzung).
`;

const BRANDS_LOCAL = JSON.stringify({
  _doc: 'Eigene Logo-Freigaben des Hauses, werden über die Markenliste der Skill gelegt. Leer = keine Freigabe: extern erscheinen Herstellernamen als Text. Nur eintragen, was das eigene Unternehmen geklärt hat (Vertrag, schriftliche Freigabe), z. B. "<marke>": { "extern": true, "status": "Freigabe von <wer> am JJJJ-MM-TT, Nachweis unter <Ablageort>" }. Schlüssel mit "_" werden ignoriert. Siehe logo-nutzung.md der Skill.',
}, null, 1) + '\n';

// ---------- init ----------
function init() {
  fs.mkdirSync(dir, { recursive: true });
  const files = manifest(), fetch = [], unknown = [], folders = [];
  const cfgFile = path.join(dir, WS_CONFIG), legacyFile = path.join(dir, WS_CONFIG_LEGACY);
  let migrated = [], fresh = false, legacy = null;
  const hasCfg = fs.existsSync(cfgFile), hasLegacy = fs.existsSync(legacyFile);
  if (hasCfg && hasLegacy) warn(`${WS_CONFIG_LEGACY} (früherer Name) wird nicht mehr gelesen, es gilt ${WS_CONFIG}; die alte Datei bleibt, löschen nur von Hand`);

  // 1. infra-diagrams.json: create, or merge missing keys (existing values stay); a workspace of the former name
  //    (only iso-visual.json, local) is taken over: its settings are written as infra-diagrams.json, the old file stays
  if (hasCfg || (hasLegacy && !inB(WS_CONFIG))) {
    const src = hasCfg ? cfgFile : legacyFile;
    if (!hasCfg) legacy = { from: WS_CONFIG_LEGACY, to: WS_CONFIG, note: `${WS_CONFIG_LEGACY} bleibt unverändert (wird nicht gelöscht); ${WS_CONFIG} hochladen` };
    let raw;
    try { raw = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { die(`${src}: kein gültiges JSON (${e.message}); wird nicht überschrieben`); }
    if ((raw.schema ?? 0) > WS_SCHEMA) die(`${src}: Schema ${raw.schema} ist neuer als diese Skill (${WS_SCHEMA}); Skill aktualisieren`);
    const m = wsMigrate(raw);
    migrated = m.steps;
    let next = wsFillMissing(m.config, wsDefaultConfig(today));
    next = { ...next, folders: { ...next.folders } };
    for (const [k, v] of [['stencils', folderA], ['workspace', folderB]]) {
      if (v == null) continue;
      if (!next.folders[k]) next.folders[k] = v;
      else if (next.folders[k] !== v) warn(`folders.${k} bleibt "${next.folders[k]}" (angegeben: "${v}"); ändern in ${WS_CONFIG}`);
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
    return report(files, { fetch, folders, migrated, note: `${fetch[0]} liegt schon in Ordner B: erst holen, dann init erneut` });
  }
  const ws = wsOpen(dir);

  // 2. folders and the files that start them; existing ones untouched. A file that is not here is created only
  //    when folder B is new (config created now) or the listing of B shows it missing: an existing workspace may
  //    hold it without the agent having fetched it, and an upload would replace it
  const mayCreate = fresh || !!listingOpt;
  const ensure = (abs, data, role) => {
    const rel = wsRel(ws, abs);
    if (fs.existsSync(abs)) return files.add(abs, 'unchanged', { role });
    if (inB(rel)) { if (role !== 'readme') fetch.push(rel); return 'fetch'; }
    if (!mayCreate) { if (role !== 'readme') unknown.push(rel); return 'unknown'; }
    return files.write(abs, data, { role });
  };
  // folders to create in B: all for a new workspace, else those the listing of B does not show (unknown without one)
  const folderNeeded = rel => fresh || (!!listingOpt && ![...remote].some(f => f.startsWith(`${rel}/`)) && !remote.has(rel));
  for (const p of [ws.paths.library, path.dirname(ws.paths.stencilIndex), ws.paths.scenes, ws.paths.out]) {
    folders.push({ path: wsRel(ws, p), status: folderNeeded(wsRel(ws, p)) ? 'created' : 'exists' });
    if (p !== path.dirname(ws.paths.stencilIndex)) fs.mkdirSync(p, { recursive: true });
  }
  ensure(path.join(dir, 'README.md'), README, 'readme');
  ensure(ws.paths.brandsLocal, BRANDS_LOCAL, 'brands-local');
  ensure(path.join(ws.paths.library, 'index.json'), '{}\n', 'index');
  // 3. stencil catalogue; with --stencils the files of folder A (listing) as "pending" entries
  const catFile = ws.paths.stencilIndex, catRel = wsRel(ws, catFile);
  let catalogue = null;
  if (!fs.existsSync(catFile) && (inB(catRel) || !mayCreate)) {
    (inB(catRel) ? fetch : unknown).push(catRel);
    if (stencilsOpt) warn(`${catRel} ist nicht lokal: erst aus Ordner B holen, dann "stencil catalog <listing> --workspace <B>" (Liste von A nicht eingetragen)`);
  } else {
    let cat = catEmpty();
    if (fs.existsSync(catFile)) { try { cat = catRead(catFile); } catch (e) { die(`${e.message}; wird nicht überschrieben`); } }
    if (stencilsOpt) {
      if (!fs.existsSync(stencilsOpt)) die(`nicht gefunden: ${stencilsOpt}`);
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
    ...(note ? { note } : unknown.length ? { note: `nicht lokal und nicht angelegt: ${unknown.join(', ')}. Aus Ordner B holen; fehlen sie dort: init mit --listing <listing von B> (legt sie dann an)` } : {}),
    files: list, upload, warnings,
  };
  if (json) return console.log(JSON.stringify(out, null, 1));
  if (out.note) console.log(out.note);
  if (legacy) console.log(`übernommen: ${legacy.from} -> ${legacy.to} (${legacy.note})`);
  for (const [k, t] of [['created', 'angelegt'], ['updated', 'ergänzt'], ['unchanged', 'unverändert'], ['fetch', 'in B vorhanden, erst holen'], ['unknown', 'nicht lokal (nicht angelegt)']]) {
    if (out[k].length) console.log(`${t}: ${out[k].join(', ')}`);
  }
  if (out.folders.length) console.log(`Ordner in B anlegen: ${out.folders.join(', ')}`);
  if (catalogue) console.log(`Stencil-Katalog: ${catalogue.listed} Dateien aus A gelistet, ${catalogue.pending} offen, ${catalogue.indexed} indiziert`);
  console.log(upload.length ? `hochladen: ${upload.join(', ')}` : 'nichts hochzuladen');
}

// ---------- status ----------
function status() {
  const cfgFile = path.join(dir, WS_CONFIG), legacyFile = path.join(dir, WS_CONFIG_LEGACY);
  // former name: only iso-visual.json (local, or in B while infra-diagrams.json is neither local nor in B)
  const hasCfg = fs.existsSync(cfgFile), legacyLocal = !hasCfg && !inB(WS_CONFIG) && fs.existsSync(legacyFile);
  const legacyInB = !hasCfg && !inB(WS_CONFIG) && !legacyLocal && inB(WS_CONFIG_LEGACY);
  const local = hasCfg || legacyLocal, initialised = local || inB(WS_CONFIG) || legacyInB;
  const out = { ok: true, workspace: dir, skill: INFRA_DIAGRAMS_VERSION, schema: WS_SCHEMA, initialised, config: null, present: [], missing: [], fetch: [], needsInit: !hasCfg && !inB(WS_CONFIG), warnings };
  if (legacyLocal || legacyInB) out.legacy = { file: WS_CONFIG_LEGACY, local: legacyLocal, note: `Einstellungen unter dem früheren Namen ${WS_CONFIG_LEGACY}: init übernimmt sie als ${WS_CONFIG} (alte Datei bleibt)` };
  else if (hasCfg && fs.existsSync(legacyFile)) warn(`${WS_CONFIG_LEGACY} (früherer Name) wird nicht mehr gelesen, es gilt ${WS_CONFIG}`);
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
  out.next = !out.initialised ? 'init --workspace <B> (und hochladen, was unter "upload" steht)'
    : !local ? `aus Ordner B holen: ${cfgName}`
    : out.fetch.length ? `aus Ordner B holen: ${out.fetch.join(', ')}${listingOpt ? '' : ' (fehlt eine Datei dort: init --listing <listing von B>)'}`
    : legacyLocal ? `init --workspace <B> (übernimmt ${WS_CONFIG_LEGACY} als ${WS_CONFIG}, die alte Datei bleibt; dann ${WS_CONFIG} hochladen)`
    : out.needsInit ? 'init --workspace <B> (ergänzt Fehlendes, überschreibt nichts)'
    : out.stencils && out.stencils.files === 0 ? 'stencil catalog <listing von A> --workspace <B>'
    : 'bereit';
  if (json) return console.log(JSON.stringify(out, null, 1));
  if (out.error) console.log(`Fehler: ${out.error}`);
  if (out.legacy) console.log(`Hinweis: ${out.legacy.note}`);
  console.log(`Workspace ${dir}: ${out.initialised ? 'eingerichtet' : 'nicht eingerichtet'} · Skill ${INFRA_DIAGRAMS_VERSION} (Workspace: ${out.config?.skill ?? '–'}) · Schema ${out.config?.schema ?? '–'}/${WS_SCHEMA}`);
  if (out.present.length) console.log(`vorhanden: ${out.present.join(', ')}`);
  if (out.missing.length) console.log(`fehlt: ${out.missing.join(', ')}`);
  if (out.fetch.length) console.log(`nicht geholt: ${out.fetch.join(', ')}`);
  if (out.library) console.log(`Library: ${out.library.entries} Einträge`);
  if (out.stencils) console.log(`Stencil-Katalog: ${out.stencils.files} Dateien (${out.stencils.indexed} indiziert, ${out.stencils.pending} offen, ${out.stencils.stale} veraltet), ${out.stencils.masters} Master`);
  if (out.brandsLocal) console.log(`Logo-Freigaben: ${out.brandsLocal.cleared.join(', ') || 'keine'}`);
  console.log(`Szenen: ${out.scenes} · Bilder: ${out.out} · nächster Schritt: ${out.next}`);
}

if (cmd === 'init') init();
else if (cmd === 'status') status();
else die(USAGE);
