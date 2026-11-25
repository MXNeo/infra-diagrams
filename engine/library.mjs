// Asset library: images extracted from vendor stencils (tools/stencil.mjs extract), referenced as "lib:<vendor>/<slug>".
// Location: scene "library" (relative to the project), else env INFRA_DIAGRAMS_ASSET_LIBRARY (former name ISO_ASSET_LIBRARY), else <project>/asset-library.
// <library>/index.json: { "<vendor>/<slug>": { vendor, name, view, u, file, size, aspect, source, licence } }
// <library>/<vendor>/<slug>.json: the same entry per asset ("sidecar", written by tools/stencil.mjs next to the SVG).
// The index can be rebuilt from the sidecars (tools/stencil.mjs reindex); an entry the index lost (two agents
// uploading index.json at the same time) is still found through its sidecar.
// Library images are vendor material: they go through brandify like brand images (extern only when the vendor's
// brand is cleared in brands.json).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { envVar } from './env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const isLib = v => typeof v === 'string' && v.startsWith('lib:');
export const libVendor = ref => ref.slice(4).split('/')[0];

export function libraryDir(scene = {}) {
  if (scene.library) return path.resolve(ROOT, scene.library);
  const lib = envVar('ASSET_LIBRARY');
  if (lib) return path.resolve(lib);
  return path.join(ROOT, 'asset-library');
}

const cache = new Map();
export function readIndex(dir) {
  const f = path.join(dir, 'index.json');
  if (!fs.existsSync(f)) return null;
  const t = fs.statSync(f).mtimeMs, c = cache.get(f);
  if (c && c.t === t) return c.index;
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  const index = raw.items ?? raw;   // flat map (also written by tools/stencil_import.py)
  cache.set(f, { t, index });
  return index;
}

// entry from <dir>/<vendor>/<slug>.json, or null
export function sidecar(dir, key) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(key) || key.includes('..')) return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8')); } catch { return null; }
}

const words = s => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// library entry of "lib:<vendor>/<slug>" -> { ...entry, key, vendor, src (absolute file), w, h, aspect, u }
export function libItem(ref, dir) {
  const key = ref.slice(4), q = key.split('/').pop().replace(/-/g, ' ');
  const index = readIndex(dir), e = index?.[key] ?? sidecar(dir, key);
  if (!index && !e) {
    throw new Error(`Asset library not found: ${path.join(dir, 'index.json')} is missing (for "${ref}"). ` +
      `Set the folder with "library" in the scene or INFRA_DIAGRAMS_ASSET_LIBRARY; add the entry: ` +
      `node tools/stencil.mjs search <stencil-folder> "${q}", then node tools/stencil.mjs extract <stencil> "<master>" --lib "${dir}"`);
  }
  if (!e) {
    // similar entries: share a model word of the slug (e.g. "s2"), generic words left out
    const want = words(key.split('/').pop()).filter(w => w.length > 2 && !['front', 'rear', 'other'].includes(w));
    const near = Object.keys(index).filter(k => want.some(w => k.includes(w))).slice(0, 5);
    throw new Error(`Library entry "${ref}" not in ${path.join(dir, 'index.json')}.` +
      (near.length ? ` Similar: ${near.map(k => `lib:${k}`).join(', ')}.` : '') +
      ` Search: node tools/stencil.mjs lib "${q}" --lib "${dir}"; fetch from the stencils: node tools/stencil.mjs search <stencil-folder> "${q}"`);
  }
  const src = path.resolve(dir, e.file);
  if (!fs.existsSync(src)) throw new Error(`Library entry "${ref}": file missing (${src}). Extract it again with node tools/stencil.mjs extract …`);
  const [w, h] = e.size ?? [1, 1];
  return { ...e, key, vendor: e.vendor ?? libVendor(ref), src, w, h, aspect: e.aspect ?? w / h };
}
