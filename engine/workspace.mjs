// Workspace (folder B on SharePoint, mirrored locally by the agent): one config file infra-diagrams.json at its root
// tells every command where library, stencil catalogue, house clearances, scenes and renders live, and which
// defaults (design, palette, connection types, legend, audience) apply to scenes that do not set them.
//   <B>/infra-diagrams.json             config (format infra-diagrams/workspace@1, schema, defaults, paths)
//   <B>/library/                        asset library (index.json, <vendor>/<slug>.svg + .json sidecar, sources/)
//   <B>/stencils/stencil-index.json     catalogue of folder A (stencils read-only), stencils/indexed/*.json sidecars
//   <B>/brands.local.json               house clearances (template without clearances)
//   <B>/scenes/, <B>/out/               saved scenes, renders
//   <B>/knowledge/                      shared memory of the sessions (tools/knowledge.mjs; created once, never replaced)
// Created and extended by tools/workspace.mjs init (never overwrites); read here by engine/render.mjs and
// tools/stencil.mjs with --workspace <dir>.
// Workspaces set up under the project's former name have <B>/iso-visual.json (format iso-visual/workspace@1):
// read as fallback while infra-diagrams.json is missing; init writes the config as infra-diagrams.json (listed under
// "upload"), the old file stays untouched (nothing is deleted, removing it is up to the user).
import fs from 'node:fs';
import path from 'node:path';
import { languageOf } from './i18n.mjs';

export const INFRA_DIAGRAMS_VERSION = '1.9.1';
export const WS_FORMAT = 'infra-diagrams/workspace@1';
export const WS_SCHEMA = 1;
export const WS_CONFIG = 'infra-diagrams.json';
export const WS_CONFIG_LEGACY = 'iso-visual.json';
export const WS_FORMAT_LEGACY = 'iso-visual/workspace@1';

// relative locations inside the workspace (config "paths" may point elsewhere inside it)
export const WS_PATHS = {
  library: 'library',
  stencilIndex: 'stencils/stencil-index.json',
  brandsLocal: 'brands.local.json',
  scenes: 'scenes',
  out: 'out',
};

// scene keys a workspace may preset; a scene that has the key keeps its own value completely
export const WS_SCENE_DEFAULTS = ['design', 'colors', 'links', 'legend', 'audience', 'background', 'language'];

const isObject = v => v && typeof v === 'object' && !Array.isArray(v);

// config of a new workspace; today: YYYY-MM-DD (the only time stamps, set once and on real changes)
export function wsDefaultConfig(today) {
  return {
    format: WS_FORMAT,
    schema: WS_SCHEMA,
    note: 'Workspace of infra-diagrams (diagrams from scenes, device fronts from Visio stencils or own images). Values may be changed; "node infra-diagrams.mjs init" adds missing keys and keeps existing ones. See README.md.',
    skill: INFRA_DIAGRAMS_VERSION,
    created: today,
    updated: today,
    folders: {
      stencils: '',
      workspace: '',
    },
    paths: { ...WS_PATHS },
    defaults: {
      audience: 'extern',
      design: null,
      colors: null,
      links: null,
      legend: null,
      background: null,
      language: null,
      png: 'auto',
      keepSources: false,
    },
  };
}

// migrations: schema n -> n + 1 (config without "schema" counts as 0)
const MIGRATIONS = {
  0: c => ({ ...c, format: WS_FORMAT, schema: 1 }),
};
export function wsMigrate(config) {
  let c = config, from = Number.isInteger(c.schema) ? c.schema : 0;
  const steps = [];
  // config of the former name: same schema, new format id (the generated note names the new file)
  if (c.format === WS_FORMAT_LEGACY) {
    c = { ...c, format: WS_FORMAT, ...(typeof c.note === 'string' ? { note: c.note.replace(/iso-visual/g, 'infra-diagrams') } : {}) };
    steps.push(`${WS_FORMAT_LEGACY}->${WS_FORMAT}`);
  }
  while (from < WS_SCHEMA) {
    const m = MIGRATIONS[from];
    if (!m) throw new Error(`${WS_CONFIG}: no migration from schema ${from}`);
    c = m(c);
    steps.push(`${from}->${from + 1}`);
    from++;
  }
  return { config: c, steps };
}

// the language of a model command: --language, else the model's own "language", else the default of the workspace
// (--workspace, or the one the model file lies in: infra-diagrams.json in its folder or up to three folders above).
// Sets it on the model (model key "language") when the flag or the workspace decides; returns the language or null.
export function applyLanguage(model, { flag, workspace, file } = {}) {
  const own = languageOf(flag, '--language');
  if (own) return (model.language = own);
  if (model.language != null && model.language !== '') return languageOf(model.language, 'model: "language"');
  let root = workspace ?? null;
  if (!root && file) for (let d = path.dirname(path.resolve(file)), i = 0; i < 4 && !root; d = path.dirname(d), i++) if (wsConfigFile(d)) root = d;
  if (!root) return null;
  let v = null;
  try { v = JSON.parse(fs.readFileSync(wsConfigFile(root)?.file ?? '', 'utf8')).defaults?.language; } catch { return null; }   // no readable config: wsOpen of the other commands says so
  const lang = languageOf(v, `${WS_CONFIG}: defaults.language`);
  if (lang) model.language = lang;
  return lang;
}

// missing keys of def added to cur, recursively; existing values (also null and other types) stay
export function wsFillMissing(cur, def) {
  if (!isObject(cur) || !isObject(def)) return cur;
  const out = { ...cur };
  for (const [k, v] of Object.entries(def)) out[k] = k in cur ? wsFillMissing(cur[k], v) : v;
  return out;
}

export const wsConfigText = c => JSON.stringify(c, null, 1) + '\n';

// config file of the workspace at root: infra-diagrams.json, else the former iso-visual.json, else null
export function wsConfigFile(root) {
  const file = path.join(root, WS_CONFIG), legacy = path.join(root, WS_CONFIG_LEGACY);
  if (fs.existsSync(file)) return { file, legacy: false };
  if (fs.existsSync(legacy)) return { file: legacy, legacy: true };
  return null;
}

// workspace at dir: { dir, file, legacy, config, paths: absolute } or an error with the next command
// (legacy: config read from iso-visual.json; "init" writes it as infra-diagrams.json)
export function wsOpen(dir) {
  const root = path.resolve(dir), found = wsConfigFile(root);
  const file = found?.file ?? path.join(root, WS_CONFIG), legacy = !!found?.legacy;
  if (!found) {
    throw new Error(`Workspace not set up: ${file} is missing. First fetch "infra-diagrams.json" from folder B; if it does not exist: node infra-diagrams.mjs init --workspace ${JSON.stringify(dir)} --json and upload the files under "upload".`);
  }
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file}: not valid JSON (${e.message})`); }
  if (raw.format && raw.format !== WS_FORMAT && raw.format !== WS_FORMAT_LEGACY) throw new Error(`${file}: unknown format ${raw.format} (expected ${WS_FORMAT})`);
  if ((raw.schema ?? 0) > WS_SCHEMA) throw new Error(`${file}: schema ${raw.schema} is newer than this skill (${WS_SCHEMA}); update the skill`);
  const config = wsFillMissing(wsMigrate(raw).config, wsDefaultConfig(''));
  const paths = {};
  for (const [k, rel] of Object.entries(WS_PATHS)) {
    const r = typeof config.paths?.[k] === 'string' && config.paths[k] ? config.paths[k] : rel;
    const p = path.resolve(root, r);
    if (path.relative(root, p).startsWith('..')) throw new Error(`${file}: paths.${k} points outside the workspace (${r})`);
    paths[k] = p;
  }
  return { dir: root, file, legacy, config, paths };
}

// scene with the workspace defaults for keys it does not set (null = no default)
export function wsApplyDefaults(scene, defaults = {}) {
  const out = { ...scene };
  for (const k of WS_SCENE_DEFAULTS) {
    const v = defaults[k];
    if (v == null || k in scene) continue;
    if (isObject(v) && !Object.keys(v).length) continue;
    out[k] = v;
  }
  return out;
}

// path relative to the workspace with "/" (target in folder B), or null when outside
export function wsRel(ws, p) {
  const r = path.relative(ws.dir, path.resolve(p));
  return !r || r.startsWith('..') || path.isAbsolute(r) ? null : r.split(path.sep).join('/');
}

// manifest entries with "to": their path in folder B
export const wsTargets = (ws, list) => list.map(f => {
  const to = ws && wsRel(ws, f.path);
  return to ? { ...f, to } : f;
});
