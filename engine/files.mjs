// Output files for agents: write only when the content changed (atomic: temp file + rename) and keep a list of what
// was written, so an agent knows which files to upload (--json manifest of engine/render.mjs and tools/stencil.mjs).
//   const files = manifest(); files.write('/work/out/x.svg', svg, { role: 'svg' }); files.list -> [{ path, role, status, bytes, sha256 }]
// status: created | updated | unchanged. Unchanged files are not touched (mtime stays, nothing to upload).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

// write data to file unless it already holds exactly these bytes; returns created | updated | unchanged
export function writeIfChanged(file, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let old = null;
  try { old = fs.readFileSync(file); } catch { /* new file */ }
  if (old && old.equals(buf)) return 'unchanged';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  fs.writeFileSync(tmp, buf);
  try { fs.renameSync(tmp, file); }
  catch (e) {
    fs.rmSync(tmp, { force: true });
    // Windows: rename onto a file another process holds open can fail; fall back to a plain overwrite
    if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
    fs.writeFileSync(file, buf);
  }
  return old ? 'updated' : 'created';
}

// state of a file someone else writes (e.g. the PNG from headless Chrome): call before, then after()
export function watch(file) {
  let before = null;
  try { before = sha256(fs.readFileSync(file)); } catch { /* new file */ }
  return () => {
    const buf = fs.readFileSync(file), h = sha256(buf);
    return { status: before == null ? 'created' : before === h ? 'unchanged' : 'updated', bytes: buf.length, sha256: h };
  };
}

export function manifest() {
  const list = [];
  const add = (file, status, extra = {}) => {
    const buf = fs.readFileSync(file);
    list.push({ path: path.resolve(file), status, bytes: buf.length, sha256: sha256(buf), ...extra });
    return status;
  };
  return {
    list,
    add,
    write: (file, data, extra) => add(file, writeIfChanged(file, data), extra),
    // files that have to be uploaded (created or updated)
    changed: () => list.filter(f => f.status !== 'unchanged'),
  };
}
