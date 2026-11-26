// Stencil catalogue (stencil-index.json) for a read-only stencil folder (folder A), built incrementally:
//   listing of A (names, sizes, modified dates; SharePoint metadata, nothing downloaded) -> entries "pending"
//   a downloaded stencil indexed (masters read)                                          -> entry with "stencils"
//   listing shows another size/date                                                      -> "stale" (masters kept)
//   file no longer in a full listing                                                     -> "removed" (kept, not searched)
// Entry: { file, bytes, mtimeMs?, modified?, sha256?, status?, stencils?: [{ inner?, name, bytes?, masters: [...] }] }
// file: path relative to folder A. Fresh indexed entries carry no "status" (as catalogues built by "index <folder>").
// Every indexed file also gets a sidecar <catalogue dir>/indexed/<slug>.json, so the catalogue can be restored
// after another agent uploaded an older one (last upload wins on SharePoint): fetch, merge (catalog), upload.
import fs from 'node:fs';
import path from 'node:path';
import { slug } from './vssx.mjs';

export const CAT_FORMAT = 'infra-diagrams/stencil-index@1';
export const CAT_NAME = 'stencil-index.json';
export const CAT_SIDECARS = 'indexed';
// stored in every catalogue: kept unchanged so catalogues written by different skill versions stay byte-identical
export const CAT_NOTE = 'Catalogue of the Visio stencils in this folder (node tools/stencil.mjs index <folder>). Search without loading the stencils: node tools/stencil.mjs search stencil-index.json "<query>". Master names only, no vendor images.';

export const catEmpty = () => ({ format: CAT_FORMAT, note: CAT_NOTE, files: [] });
export const catText = c => JSON.stringify(c, null, 1) + '\n';
export const catSidecarName = file => `${slug(file) || 'stencil'}.json`;

// catalogues written under the project's former name; read as the current format (written back with it)
const CAT_FORMAT_LEGACY = 'iso-visual/stencil-index@1';

export function catRead(file) {
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (c.format === CAT_FORMAT_LEGACY) c.format = CAT_FORMAT;
  if (c.format !== CAT_FORMAT) throw new Error(`${file}: not a stencil catalogue (format ${c.format ?? '?'}, expected ${CAT_FORMAT})`);
  return c;
}

// file names a listing may contain that can hold stencils (renamed stencils: store them as .vssx)
const LIST_EXT = /\.(vssx|vssm|vstx|vstm|zip)$/i;
const normPath = p => String(p).replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
const isoDate = v => {
  if (v == null || v === '') return undefined;
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
};
// first plain value (Graph items also have objects named "file" and "folder")
const pick = (o, ...keys) => { for (const k of keys) if ((typeof o[k] === 'string' && o[k] !== '') || typeof o[k] === 'number') return o[k]; return undefined; };

// listing of folder A -> [{ file, bytes, modified }], from
//   a folder (local mirror: name, size, mtime; nothing read),
//   JSON: array, { value: [...] } (Microsoft Graph driveItems), { files | items: [...] }; per item path|file|name,
//         size|bytes, modified|lastModified|lastModifiedDateTime|mtime; Graph parentReference.path is made relative
//         to the shallowest listed folder; folders are skipped,
//   text: one file per line, columns separated by tab, "|" or ";" (path, size, date in any order), "#" comments.
// skipped: files that cannot hold a stencil (by name); warn: old .vss and unreadable lines.
// all: every file (listing of folder B for tools/workspace.mjs), no stencil filter
export function catListing(src, warn = () => {}, { all = false } = {}) {
  const items = [], skipped = [];
  const add = (file, bytes, modified) => {
    file = normPath(file);
    if (!file || file.endsWith('/')) return;
    if (all) { items.push({ file, bytes: bytes == null ? undefined : Number(bytes), modified: isoDate(modified) }); return; }
    if (/\.vss$/i.test(file)) { warn(`${file}: old Visio format .vss (binary), save it as .vssx in Visio`); return; }
    if (!LIST_EXT.test(file) || path.posix.basename(file) === CAT_NAME) { skipped.push(file); return; }
    const n = bytes == null || bytes === '' ? undefined : Number(bytes);
    items.push({ file, bytes: Number.isFinite(n) ? n : undefined, modified: isoDate(modified) });
  };
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    const walkDir = (rel = '') => {
      for (const d of fs.readdirSync(path.join(src, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
        const r = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) { if (!d.name.startsWith('.')) walkDir(r); }
        else if (d.isFile()) { const s = fs.statSync(path.join(src, r)); add(r, s.size, s.mtimeMs); }
      }
    };
    walkDir();
  } else {
    const text = fs.readFileSync(src, 'utf8').replace(/^﻿/, '');
    let data = null;
    if (/^\s*[[{]/.test(text)) { try { data = JSON.parse(text); } catch (e) { throw new Error(`${src}: not valid JSON (${e.message})`); } }
    if (data) {
      const list = Array.isArray(data) ? data : data.value ?? data.files ?? data.items ?? data.children;
      if (!Array.isArray(list)) throw new Error(`${src}: list expected (array, "value", "files" or "items")`);
      const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
      const parents = list.map(o => (typeof o === 'object' && o?.parentReference?.path ? decode(String(o.parentReference.path).replace(/^.*?root:/, '')) : null));
      // folder A = the deepest folder all items lie in (common prefix by path segments)
      const segs = parents.filter(p => p != null).map(p => p.split('/').filter(Boolean));
      const common = segs.length ? segs.reduce((a, s) => a.slice(0, a.findIndex((x, i) => x !== s[i]) < 0 ? a.length : a.findIndex((x, i) => x !== s[i]))) : [];
      // or given: { "root": "/Sites/…/Stencils", "value": [...] } (stable paths when only one subfolder is listed)
      const root = !Array.isArray(data) && (data.root ?? data.base);
      const base = root ? '/' + decode(String(root).replace(/^.*?root:/, '')).split('/').filter(Boolean).join('/') : '/' + common.join('/');
      list.forEach((o, i) => {
        if (typeof o === 'string') return add(o);
        if (!o || typeof o !== 'object' || o.folder || o.isFolder || o.type === 'folder') return;
        let file = pick(o, 'path', 'file', 'relativePath', 'serverRelativeUrl', 'name', 'Name', 'FileLeafRef');
        if (file == null) return warn(`${src}: entry ${i + 1} has no name`);
        const p = parents[i];
        if (p != null && !pick(o, 'path', 'file', 'relativePath')) file = `${p.slice(base.length)}/${file}`;
        add(file, pick(o, 'size', 'bytes', 'length', 'Length', 'File_x0020_Size'), pick(o, 'modified', 'lastModified', 'lastModifiedDateTime', 'mtime', 'mtimeMs', 'timeLastModified', 'Modified'));
      });
    } else {
      for (const [n, line0] of text.split(/\r?\n/).entries()) {
        const line = line0.trim();
        if (!line || line.startsWith('#')) continue;
        const cols = line.split(/\t|\s*\|\s*|\s*;\s*/).map(s => s.trim()).filter(Boolean);
        let bytes, modified;
        const rest = [];
        for (const c of cols) {
          if (bytes == null && /^\d+$/.test(c)) bytes = +c;
          else if (modified == null && /^\d{4}-\d{2}-\d{2}/.test(c)) modified = c;
          else rest.push(c);
        }
        if (!rest.length) { warn(`${src}:${n + 1}: no file name`); continue; }
        add(rest.join(' '), bytes, modified);
      }
    }
  }
  const seen = new Map();
  for (const it of items) seen.set(it.file, it);
  return { items: [...seen.values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)), skipped };
}

// same file version: equal size, and equal date when both have one
const sameVersion = (a, b) => a.bytes === b.bytes && (a.modified == null || b.modified == null || a.modified === b.modified);

// entry with "status" (pending | stale | removed) or without (fresh); key order stays readable
function withStatus(e, status) {
  const { status: _, stencils, ...rest } = e;
  return { ...rest, ...(status ? { status } : {}), ...(stencils ? { stencils } : {}) };
}

// sidecars <dir>/indexed/*.json -> [entry]
export function catSidecars(dir, warn = () => {}) {
  const d = path.join(dir, CAT_SIDECARS), out = [];
  if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.json')).sort()) {
    try {
      const e = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
      if (e && typeof e.file === 'string' && Array.isArray(e.stencils)) out.push(e);
      else warn(`${CAT_SIDECARS}/${f}: not a catalogue entry`);
    } catch (e) { warn(`${CAT_SIDECARS}/${f}: ${e.message}`); }
  }
  return out;
}

// merge into catalogue cat: listing items (optional; full listing marks the rest "removed" unless partial),
// indexed entries (sidecars, or "fresh": just read from the file, always wins).
// Returns { cat, report: { added, changed, removed, indexed, restored } } (file paths)
export function catMerge(cat, { listing = null, partial = false, indexed = [] } = {}) {
  const map = new Map(cat.files.map(e => [e.file, e]));
  const report = { added: [], changed: [], removed: [], indexed: [], restored: [] };
  if (listing) {
    const seen = new Set();
    for (const it of listing) {
      seen.add(it.file);
      const e = map.get(it.file);
      const meta = { bytes: it.bytes ?? e?.bytes, ...(it.modified ?? e?.modified ? { modified: it.modified ?? e?.modified } : {}) };
      if (!e) { map.set(it.file, { file: it.file, ...meta, status: 'pending' }); report.added.push(it.file); continue; }
      if (sameVersion(e, { ...it, bytes: it.bytes ?? e.bytes })) {
        // known version: adopt the date, bring back a file that was marked removed
        const status = e.status === 'removed' ? (e.stencils ? null : 'pending') : e.status;
        const next = withStatus({ ...e, ...(meta.modified ? { modified: meta.modified } : {}) }, status);
        map.set(it.file, next);
        continue;
      }
      map.set(it.file, withStatus({ ...e, ...meta }, e.stencils ? 'stale' : 'pending'));
      report.changed.push(it.file);
    }
    if (!partial) {
      for (const [f, e] of map) if (!seen.has(f) && e.status !== 'removed') { map.set(f, withStatus(e, 'removed')); report.removed.push(f); }
    }
  }
  for (const s of indexed) {
    const e = map.get(s.file);
    if (e && e.status === 'removed' && !s.fresh) continue;
    const { fresh, ...side } = s;
    if (!e || fresh || sameVersion(e, side)) {
      // fresh: the caller took the listing date only for the same size; a sidecar adopts the listing date
      const modified = fresh ? side.modified : side.modified ?? e?.modified;
      const next = withStatus({ ...side, ...(modified ? { modified } : {}) }, null);
      const before = e ? JSON.stringify(e) : null;
      // keep the key order of the sidecar, date right after bytes
      const ordered = { file: next.file, bytes: next.bytes, ...(next.mtimeMs != null ? { mtimeMs: next.mtimeMs } : {}), ...(modified ? { modified } : {}), ...next };
      map.set(s.file, ordered);
      if (before !== JSON.stringify(ordered)) (fresh ? report.indexed : report.restored).push(s.file);
    } else if (!e.stencils) {
      // listing knows a newer version than the sidecar: masters of the older one, marked stale
      map.set(s.file, withStatus({ ...e, stencils: side.stencils }, 'stale'));
      report.restored.push(s.file);
    }
  }
  const files = [...map.values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { cat: { ...cat, files }, report };
}

export function catCounts(cat) {
  const c = { files: cat.files.length, indexed: 0, pending: 0, stale: 0, removed: 0, stencils: 0, masters: 0 };
  for (const e of cat.files) {
    if (e.status) c[e.status] = (c[e.status] ?? 0) + 1; else c.indexed++;
    if (e.status !== 'removed') for (const s of e.stencils ?? []) { c.stencils++; c.masters += s.masters.length; }
  }
  return c;
}
