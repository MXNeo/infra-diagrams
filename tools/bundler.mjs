// Module parser shared by the bundles: tools/build-skill.mjs (one ES module for the Custom Skill) and
// tools/standalone.mjs (the engine for the standalone browser editor). It rewrites import/export lines only:
// every module becomes a block whose exports are outer variables, so circular imports keep working.
// Supported (and checked): `import x from 'node:…'`, `import { a, b } from 'node:…' | './local.mjs'`,
// `import * as ns from 'node:…'`, `export const|let|function|async function|class name`, `export { a, b }`,
// `await import('./x.mjs')`, and import.meta only as the project root expression (ROOT_EXPR -> __ROOT).
import path from 'node:path';

export const ROOT_EXPR = "path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')";
const IMPORT = /^import\s+(.+?)\s+from\s+'([^']+)';?[ \t]*$/;
const posix = p => p.split(path.sep).join('/');

// rel: project-relative path of the module; read(rel) -> source text; die(message) aborts
export function parseModule(rel, { read, die }) {
  let src = read(rel);
  const imports = [], dyn = [];
  const lines = src.split('\n').map(line => {
    const m = line.match(IMPORT);
    if (!m) { if (/^import\b/.test(line)) die(`${rel}: unsupported import form: ${line}`); return line; }
    const [, clause, spec] = m, c = clause.trim();
    const im = { spec, def: null, named: [], ns: null };
    const d = c.match(/^([A-Za-z_$][\w$]*)\s*(?:,\s*(.*))?$/);
    let rest = c;
    if (d && !c.startsWith('{') && !c.startsWith('*')) { im.def = d[1]; rest = d[2] ?? ''; }
    if (/^\*\s+as\s+([\w$]+)$/.test(rest)) im.ns = rest.match(/^\*\s+as\s+([\w$]+)$/)[1];
    else if (rest.startsWith('{')) {
      for (const n of rest.replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(Boolean)) {
        if (/\sas\s/.test(n)) die(`${rel}: alias in import not supported: ${n}`);
        im.named.push(n);
      }
    } else if (rest) die(`${rel}: unsupported import form: ${line}`);
    if (!spec.startsWith('node:') && (im.def || im.ns)) die(`${rel}: local modules only with named imports: ${line}`);
    if (!spec.startsWith('node:')) im.spec = posix(path.join(path.dirname(rel), spec));
    imports.push(im);
    return '';
  });
  src = lines.join('\n').replace(/^#!.*\n/, '');
  src = src.split(ROOT_EXPR).join('__ROOT');
  if (/import\.meta/.test(src)) die(`${rel}: import.meta only supported as project root (${ROOT_EXPR})`);
  src = src.replace(/\bimport\((['"])([^'"]+)\1\)/g, (_, q, s) => {
    const t = posix(path.join(path.dirname(rel), s));
    dyn.push(t);
    return `__ns[${JSON.stringify(t)}]`;
  });
  if (/\bimport\(/.test(src)) die(`${rel}: dynamic import only with a fixed path`);
  const exports = [], reexports = [];
  src = src.replace(/^export\s+(const|let|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm, (_, k, n) => { exports.push(n); return `${k} ${n}`; });
  // export { a, b }: names imported from a local module are passed on (the outer variable exists already), own names exported
  src = src.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, list) => {
    for (const n of list.split(',').map(x => x.trim()).filter(Boolean)) {
      if (/\sas\s/.test(n)) die(`${rel}: alias in export not supported: ${n}`);
      (imports.some(im => !im.spec.startsWith('node:') && im.named.includes(n)) ? reexports : exports).push(n);
    }
    return '';
  });
  if (/^export\b/m.test(src)) die(`${rel}: unsupported export form (only export const|let|function|class <name>, export { name })`);
  return { rel, src, imports, dyn, exports, reexports };
}

// modules reachable from the entries (static and fixed dynamic imports), in evaluation order (dependencies first)
export function collectModules(entries, opts) {
  const mods = new Map(), order = [];
  const visit = rel => {
    if (mods.has(rel)) return;
    const m = parseModule(rel, opts);
    mods.set(rel, m);
    for (const im of m.imports) if (!im.spec.startsWith('node:')) visit(im.spec);
    for (const d of m.dyn) visit(d);
    order.push(rel);
  };
  for (const e of entries) visit(e);
  return { mods, order };
}
