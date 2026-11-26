// Diagram editor for environment models (tools/model.mjs), two ways:
//   node tools/edit.mjs <model.json> [--port N] [--open] [--audience intern|extern]
//       local server on 127.0.0.1 (a free port unless --port), prints the URL and serves tools/edit.html
//   node tools/edit.mjs --standalone <model.json> [--out <file>.editor.html] [--audience intern|extern]
//       one self-contained HTML file that runs completely in the browser (engine, data, model inside; no server,
//       no network), see tools/standalone.mjs; prints one JSON line { ok, file, bytes }
//   node tools/edit.mjs --standalone <input> --whiteboard [--audience intern|extern] [--library …] [--embed …]
//       the whiteboard page instead (tools/whiteboard.mjs; a saved .whiteboard.html is always rebuilt as one);
//       --standalone <page.html> --extract [--stencils <folder>] gives its model, fronts and missing library fronts
// Server mode: the page keeps the model, the undo history and the selection; the server only renders, saves and exports:
//   GET  /                 the editor page
//   GET  /api/model        { file, doc }   the model file as it is on disk
//   POST /api/render       { doc, audience? } -> { views: { "2d", iso, racks, "rack-<site>": { svg, scene, unit } | { error } }, meta }
//   POST /api/save         { doc } -> writes the model file (pretty JSON)
//   POST /api/export       { doc, audience? } -> SVG (and PNG if a renderer exists) of every view into <dir>/out/<name>/export
// The SVGs for the page are built with build(scene, { ids: true }): drawn nodes carry data-id / data-n, rack items
// data-id / data-rack / data-u / data-h, so clicks map back to model ids. Exports are built without it.
import http from 'node:http';
import { toVsdx } from './vsdx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { svgToPng, pngBackend } from '../engine/shot.mjs';
import { normalise } from './model.mjs';
import { editorMeta as meta, editorRender as render } from './editor-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (process.argv.includes('--standalone')) {
  const { editorCli } = await import('./standalone.mjs'), { browserRuntime } = await import('./browser-build.mjs'), { stencilKitSource } = await import('./stencil-kit.mjs');
  process.exit(await editorCli(process.argv.slice(2).filter(a => a !== '--standalone'), { runtime: browserRuntime, kit: stencilKitSource }));
}
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const file0 = args.find((a, i) => !a.startsWith('--') && !['--port', '--audience'].includes(args[i - 1]));
if (!file0) { console.error('usage: node tools/edit.mjs <model.json> [--port N] [--open] [--audience intern|extern]'); process.exit(1); }
const file = path.resolve(file0);
if (!fs.existsSync(file)) { console.error(`no such file: ${file}`); process.exit(1); }
const defaultAudience = opt('--audience') ?? 'extern';
const exportDir = path.join(path.dirname(file), 'out', path.basename(file).replace(/(\.model)?\.json$/, ''), 'export');

const readDoc = () => JSON.parse(fs.readFileSync(file, 'utf8'));

function exportAll(doc, audience) {
  const views = render(doc, audience, false), written = [], png = pngBackend(), errors = [];
  fs.mkdirSync(exportDir, { recursive: true });
  for (const [name, v] of Object.entries(views)) {
    if (v.error) { errors.push(`${name}: ${v.error}`); continue; }
    const base = path.join(exportDir, `${name}-${audience}`);
    fs.writeFileSync(path.join(exportDir, `${name}.json`), JSON.stringify(v.scene, null, 1) + '\n');
    fs.writeFileSync(`${base}.svg`, v.svg); written.push(`${base}.svg`);
    if (png.name) {
      try { svgToPng(v.svg, `${base}.png`, v.width, v.height, { scale: 2 }); written.push(`${base}.png`); }
      catch (e) { errors.push(`${name} PNG: ${e.message.split('\n')[0]}`); }
    }
  }
  // Visio: one document with a page per view (2D and rack as native shapes with glued connectors, iso as polygons)
  try {
    const pages = Object.entries(views).filter(([, v]) => !v.error).map(([name, v]) => ({ name, scene: v.scene }));
    if (pages.length) {
      const f = path.join(exportDir, `diagram-${audience}.vsdx`), r = toVsdx(pages, { audience });
      fs.writeFileSync(f, r.buffer); written.push(f);
      for (const w of r.warnings ?? []) errors.push(`vsdx: ${w}`);
    }
  } catch (e) { errors.push(`vsdx: ${e.message.split('\n')[0]}`); }
  return { dir: exportDir, files: written, png: png.name ?? null, ...(png.name ? {} : { pngSkipped: png.reason }), errors };
}

// ---------- HTTP ----------
const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readBody = req => new Promise((ok, fail) => {
  const chunks = [];
  let n = 0;
  req.on('data', c => { n += c.length; if (n > 20e6) { fail(new Error('request too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { fail(e); } });
  req.on('error', fail);
});

let port;
const server = http.createServer(async (req, res) => {
  // only this machine, by its own name (no DNS rebinding from a web page)
  const host = String(req.headers.host ?? '');
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host)) return send(res, 403, { error: 'forbidden host' });
  const url = new URL(req.url, `http://${host}`);
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return send(res, 200, fs.readFileSync(path.join(HERE, 'edit.html')), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/model') return send(res, 200, { file, doc: readDoc(), audience: defaultAudience, exportDir });
    if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
    if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 415, { error: 'JSON only' });
    const body = await readBody(req), doc = body.doc, audience = body.audience === 'intern' ? 'intern' : 'extern';
    if (!doc || typeof doc !== 'object') return send(res, 400, { error: 'missing "doc"' });
    if (url.pathname === '/api/render') {
      let m;
      try { m = meta(doc); } catch (e) { return send(res, 200, { error: e.message }); }
      return send(res, 200, { views: render(doc, audience, true), meta: m });
    }
    if (url.pathname === '/api/save') {
      normalise(doc);   // never write a model the generator cannot read
      fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
      return send(res, 200, { ok: true, file });
    }
    if (url.pathname === '/api/export') return send(res, 200, { ok: true, ...exportAll(doc, audience) });
    return send(res, 404, { error: 'not found' });
  } catch (e) { return send(res, 500, { error: e.message }); }
});

server.listen(+(opt('--port') ?? 0), '127.0.0.1', () => {
  port = server.address().port;
  const url = `http://127.0.0.1:${port}/`;
  console.log(`infra-diagrams editor: ${url}  (model ${file}; Ctrl+C to stop)`);
  if (args.includes('--open')) {
    const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(cmd, a, { stdio: 'ignore', detached: true }).unref(); } catch { /* print only */ }
  }
});
