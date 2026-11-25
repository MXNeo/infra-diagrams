// Runtime diagnosis for skills with Node.js (e.g. Microsoft 365 Copilot Cowork). No dependencies, writes only
// to temp folders (test files are deleted) and, if asked, a report.
//
//   node diagnose.mjs [--file <file> ...] [--work <folder>] [--max-mb 64] [--hold <seconds>] [--no-net] [--no-browser] [--out <report.json>] [--redact]
//
// --redact: replace home folders (HOME, USERPROFILE) with ~ and user names in paths with <user>, in text and
// JSON. Without --redact the report contains user names and paths (working folder, HOME, USERPROFILE, PATH):
// anonymise it before sharing publicly.
//
// Every check runs on its own in try/catch: an error is a result, not an abort. Output: readable text and
// a JSON block between the BEGIN/END markers to copy back.
const T0 = Date.now();
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const opts = (k) => argv.flatMap((a, i) => (a === k && argv[i + 1] ? [argv[i + 1]] : []));
const has = k => argv.includes(k);
const MAX_MB = Math.max(1, +opt('--max-mb', 64) || 64);
const HOLD = Math.max(0, +opt('--hold', 0) || 0);
const report = { tool: 'cowork-diagnose', version: 1, startedAt: new Date(T0).toISOString(), checks: {} };
const lines = [];
const REDACT = has('--redact');
const say = s => { s = redact(s); lines.push(s); console.log(s); };

async function check(name, fn) {
  const t = Date.now();
  try { report.checks[name] = { ok: true, ...(await fn()) }; }
  catch (e) { report.checks[name] = { ok: false, error: String(e?.message ?? e).split('\n')[0] }; }
  report.checks[name].ms = Date.now() - t;
  return report.checks[name];
}
async function load(name) {
  try { return await import(`node:${name}`); } catch { return await import(name); }
}
const mods = {};
for (const n of ['fs', 'path', 'os', 'zlib', 'child_process', 'url', 'crypto', 'worker_threads', 'https', 'v8']) {
  try { mods[n] = await load(n); } catch (e) { mods[n] = null; }
}
const fs = mods.fs?.default ?? mods.fs, path = mods.path?.default ?? mods.path, os = mods.os?.default ?? mods.os;

// --redact: home folders -> ~, user names as a path segment -> <user> (both separators, any case)
const seg = s => s.split(/[\\/]+/).filter(Boolean).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\\\/]+');
const HOMES = [...new Set([os?.homedir?.(), process.env.HOME, process.env.USERPROFILE].filter(h => h && h.length > 3))].sort((a, b) => b.length - a.length);
let USERS = [];
try { USERS = [os?.userInfo?.().username]; } catch {}
USERS = [...new Set([...USERS, process.env.USER, process.env.USERNAME, process.env.LOGNAME].filter(u => u && u.length >= 2))];
const RX = [
  ...HOMES.map(h => [new RegExp(`${/^[\\/]/.test(h) ? '[\\\\/]+' : ''}${seg(h)}(?![\\w.-])`, 'gi'), '~']),
  ...USERS.map(u => [new RegExp(`(^|[\\\\/])${seg(u)}(?=[\\\\/]|$|[\\s"';,:])`, 'gi'), '$1<user>']),
];
function redact(s) {
  if (!REDACT || typeof s !== 'string') return s;
  for (const [re, to] of RX) s = s.replace(re, to);
  return s;
}
const cp = mods.child_process?.default ?? mods.child_process, zlib = mods.zlib?.default ?? mods.zlib, crypto = mods.crypto?.default ?? mods.crypto;
const MB = 1048576;
const fmt = n => (n == null ? '?' : n >= MB * 1024 ? `${(n / MB / 1024).toFixed(1)} GB` : `${(n / MB).toFixed(1)} MB`);
const sh = (cmd, args, timeout = 15000) => {
  const r = cp.spawnSync(cmd, args, { encoding: 'utf8', timeout, windowsHide: true });
  if (r.error) throw r.error;
  return { status: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), signal: r.signal };
};
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const win = process.platform === 'win32';

// ---------- 1. Runtime ----------
await check('runtime', () => {
  const major = +process.versions.node.split('.')[0];
  return {
    node: process.versions.node, nodeOk: major >= 18, v8: process.versions.v8, platform: process.platform, arch: process.arch,
    osType: os?.type?.(), osRelease: os?.release?.(), cwd: process.cwd(), execPath: process.execPath,
    uid: process.getuid?.() ?? null, root: process.getuid?.() === 0, pid: process.pid,
    esm: true, fetch: typeof globalThis.fetch === 'function', topLevelAwait: true,
    env: {
      names: Object.keys(process.env).sort(),
      values: Object.fromEntries(['HOME', 'USERPROFILE', 'TMPDIR', 'TEMP', 'TMP', 'NODE_OPTIONS', 'PLAYWRIGHT_BROWSERS_PATH', 'CHROME', 'PUPPETEER_EXECUTABLE_PATH', 'LANG']
        .filter(k => process.env[k] != null).map(k => [k, process.env[k]])),
      path: (process.env.PATH ?? process.env.Path ?? '').split(path?.delimiter ?? ':').filter(Boolean),
    },
  };
});

// ---------- 2. Modules ----------
await check('modules', async () => {
  const out = {};
  for (const n of ['fs', 'path', 'zlib', 'child_process', 'os', 'url', 'crypto', 'worker_threads', 'https']) out[n] = !!mods[n];
  const t = {};
  try { const b = Buffer.from('infra-diagrams '.repeat(1000)); t.zlibInflateRaw = zlib.inflateRawSync(zlib.deflateRawSync(b)).equals(b); } catch (e) { t.zlibInflateRaw = `error: ${e.message}`; }
  try { t.sha256 = crypto.createHash('sha256').update('x').digest('hex').length === 64; } catch (e) { t.sha256 = `error: ${e.message}`; }
  try { const r = sh(process.execPath, ['-e', 'process.stdout.write("ok")']); t.spawnNode = r.out === 'ok' ? true : `status ${r.status} ${r.err}`; } catch (e) { t.spawnNode = `error: ${e.code ?? e.message}`; }
  try { const r = win ? sh('cmd', ['/c', 'echo ok']) : sh('sh', ['-c', 'echo ok']); t.spawnShell = r.out === 'ok' ? true : `status ${r.status}`; } catch (e) { t.spawnShell = `error: ${e.code ?? e.message}`; }
  try { t.readdirRecursive = Array.isArray(fs.readdirSync(path.dirname(process.execPath), { recursive: true })); } catch (e) { t.readdirRecursive = `error: ${e.message}`; }
  t.statfs = typeof fs.statfsSync === 'function';
  try {
    const { Worker } = mods.worker_threads;
    t.worker = await new Promise((res) => {
      const w = new Worker('require("worker_threads").parentPort.postMessage(21 * 2)', { eval: true });
      const to = setTimeout(() => { w.terminate(); res('timeout'); }, 5000);
      w.on('message', m => { clearTimeout(to); w.terminate(); res(m === 42); });
      w.on('error', e => { clearTimeout(to); res(`error: ${e.message}`); });
    });
  } catch (e) { t.worker = `error: ${e.message}`; }
  return { available: out, tests: t };
});

// ---------- 3. File system ----------
function writeTest(dir) {
  const f = path.join(dir, `.diagnose-${process.pid}-${Date.now()}.tmp`);
  fs.writeFileSync(f, 'ok');
  const back = fs.readFileSync(f, 'utf8');
  fs.rmSync(f, { force: true });
  return back === 'ok';
}
function freeSpace(dir) {
  try { const s = fs.statfsSync(dir); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch { return null; }
}
await check('filesystem', () => {
  const dirs = { tmp: os.tmpdir(), cwd: process.cwd(), home: os.homedir?.() };
  if (opt('--work')) dirs.work = path.resolve(opt('--work'));
  const out = {};
  for (const [k, d] of Object.entries(dirs)) {
    if (!d) continue;
    let writable;
    try { if (k === 'work') fs.mkdirSync(d, { recursive: true }); writable = writeTest(d); } catch (e) { writable = `error: ${e.code ?? e.message}`; }
    out[k] = { dir: d, writable, space: freeSpace(d) };
  }
  // the skill folder itself (where this script lies): read-only?
  try {
    const here = path.dirname(mods.url.fileURLToPath(import.meta.url));
    let writable; try { writable = writeTest(here); } catch (e) { writable = `error: ${e.code ?? e.message}`; }
    out.skill = { dir: here, writable, files: fs.readdirSync(here) };
  } catch (e) { out.skill = { error: e.message }; }
  return out;
});

await check('maxWrite', () => {
  const dir = report.checks.filesystem?.tmp?.writable === true ? os.tmpdir() : process.cwd();
  const f = path.join(dir, `.diagnose-big-${process.pid}.tmp`), chunk = Buffer.alloc(MB, 7), steps = [];
  let fd, written = 0, okMB = 0;
  try {
    fd = fs.openSync(f, 'w');
    const t = Date.now();
    for (const target of [1, 8, 32, 64, 128, 256, 512].filter(n => n <= MAX_MB).concat(MAX_MB > 512 ? [MAX_MB] : [])) {
      while (written < target) { fs.writeSync(fd, chunk); written++; }
      fs.fsyncSync(fd);
      okMB = written; steps.push({ mb: written, ms: Date.now() - t });
    }
  } catch (e) { steps.push({ mb: written, error: e.code ?? e.message }); }
  finally { try { fs.closeSync(fd); } catch {} try { fs.rmSync(f, { force: true }); } catch {} }
  return { dir, limitTested: MAX_MB, maxOkMB: okMB, steps };
});

// ---------- 4. Binary file / ZIP ----------
function openZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a ZIP (end of central directory missing)');
  let count = buf.readUInt16LE(eocd + 10), cd = buf.readUInt32LE(eocd + 16);
  if ((cd === 0xffffffff || count === 0xffff) && eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) {
    const z = Number(buf.readBigUInt64LE(eocd - 12)); count = Number(buf.readBigUInt64LE(z + 32)); cd = Number(buf.readBigUInt64LE(z + 48));
  }
  const entries = [];
  for (let i = 0, p = cd; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('central directory damaged');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    entries.push({ name: buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nl), method, csize, usize, off });
    p += 46 + nl + xl + cl;
  }
  const read = e => {
    const s = e.off + 30 + buf.readUInt16LE(e.off + 26) + buf.readUInt16LE(e.off + 28), d = buf.subarray(s, s + e.csize);
    return e.method === 0 ? Buffer.from(d) : e.method === 8 ? zlib.inflateRawSync(d) : null;
  };
  return { entries, read };
}
const masterCount = (z) => {
  const e = z.entries.find(x => x.name === 'visio/masters/masters.xml');
  return e ? (z.read(e).toString('utf8').match(/<Master\b/g) ?? []).length : null;
};
function inspect(file) {
  const st = fs.statSync(file), t = Date.now(), buf = fs.readFileSync(file);
  const out = { file, bytes: st.size, readMs: Date.now() - t, sha256: crypto.createHash('sha256').update(buf).digest('hex'), magic: buf.subarray(0, 4).toString('hex') };
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) return { ...out, zip: false };
  const z = openZip(buf);
  out.zip = true; out.entries = z.entries.length; out.first = z.entries.slice(0, 12).map(e => `${e.name} (${e.usize})`);
  out.visioMasters = masterCount(z);
  out.nested = [];
  for (const e of z.entries.filter(e => /\.(vssx|zip|vsdx)$/i.test(e.name)).slice(0, 3)) {
    try { const t2 = Date.now(), b = z.read(e), iz = openZip(b); out.nested.push({ name: e.name, bytes: b.length, entries: iz.entries.length, visioMasters: masterCount(iz), inflateMs: Date.now() - t2 }); }
    catch (x) { out.nested.push({ name: e.name, error: x.message }); }
  }
  return out;
}
await check('binaryRead', () => {
  let files = opts('--file');
  const auto = !files.length;
  if (auto) {
    // only the working folder and typical upload folders of sandboxes, never the home folder (private files)
    const roots = [process.cwd(), '/mnt/data', '/mnt/user-data', '/mnt/inputs', '/mnt/uploads'];
    const found = new Set();
    const scan = (d, depth) => {
      let list; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        const p = path.join(d, e.name);
        if (e.isFile() && /\.(vssx|zip|vsdx)$/i.test(e.name)) found.add(p);
        else if (e.isDirectory() && depth > 0 && !e.name.startsWith('.') && e.name !== 'node_modules') scan(p, depth - 1);
        if (found.size >= 5) return;
      }
    };
    for (const r of roots) scan(r, 2);
    files = [...found];
  }
  if (!files.length) return { auto, note: 'no .vssx/.zip found; pass one with --file <path> or attach a file' };
  // entry names only for files named with --file; found files report counts and Visio masters only
  return { auto, files: files.map(f => { try { const r = inspect(f); if (auto) delete r.first; return r; } catch (e) { return { file: f, error: e.message }; } }) };
});

// ---------- 5. Performance, memory ----------
await check('performance', () => {
  const t1 = Date.now();
  crypto.createHash('sha256').update(Buffer.alloc(64 * MB, 1)).digest();
  const shaMs = Date.now() - t1;
  const t2 = Date.now(); const s = JSON.stringify(Array.from({ length: 200000 }, (_, i) => ({ i, s: 'x'.repeat(20) }))); JSON.parse(s); const jsonMs = Date.now() - t2;
  const t3 = Date.now(); zlib.inflateRawSync(zlib.deflateRawSync(Buffer.alloc(16 * MB, 3))); const zlibMs = Date.now() - t3;
  let heapLimit = null; try { heapLimit = (mods.v8.default ?? mods.v8).getHeapStatistics().heap_size_limit; } catch {}
  const cg = {};
  for (const [k, f] of [['memoryMax', '/sys/fs/cgroup/memory.max'], ['memoryLimitV1', '/sys/fs/cgroup/memory/memory.limit_in_bytes'], ['cpuMax', '/sys/fs/cgroup/cpu.max'], ['pidsMax', '/sys/fs/cgroup/pids.max']]) {
    try { cg[k] = fs.readFileSync(f, 'utf8').trim(); } catch {}
  }
  return {
    sha256_64MB_ms: shaMs, json_ms: jsonMs, zlib_16MB_ms: zlibMs,
    memory: { process: process.memoryUsage(), heapLimit, totalmem: os.totalmem(), freemem: os.freemem() },
    cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model, loadavg: os.loadavg(), uptimeSec: Math.round(os.uptime()), cgroup: cg,
  };
});

// ---------- 6. PNG renderers ----------
function onPath(...names) {
  const exts = win ? ['.exe', '.cmd', '.bat', ''] : [''];
  return (process.env.PATH ?? process.env.Path ?? '').split(path.delimiter).filter(Boolean).flatMap(d => names.flatMap(n => exts.map(x => path.join(d, n + x))));
}
function browsers() {
  const home = os.homedir?.() ?? '', pw = [];
  for (const r of [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(home, '.cache', 'ms-playwright'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright'), path.join(home, '.cache', 'puppeteer', 'chrome')].filter(Boolean)) {
    let ds = []; try { ds = fs.readdirSync(r); } catch { continue; }
    for (const d of ds) for (const i of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell']) pw.push(path.join(r, d, i));
  }
  return [process.env.CHROME, process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium',
    ...onPath('chrome', 'google-chrome', 'chromium', 'chromium-browser', 'msedge', 'microsoft-edge', 'headless_shell'), ...pw].filter(Boolean).filter(isFile);
}
await check('renderers', () => {
  const out = { browsers: [...new Set(browsers())] };
  if (out.browsers.length && !has('--no-browser')) {
    const b = out.browsers[0], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-')), html = path.join(tmp, 'p.html'), png = path.join(tmp, 'p.png');
    fs.writeFileSync(html, '<!doctype html><html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter></defs><rect width="120" height="60" fill="#0B1016"/><circle cx="60" cy="30" r="18" fill="#2BB7F0" filter="url(#b)"/><text x="8" y="54" fill="#fff" font-family="sans-serif" font-size="10">diag</text></svg></body></html>');
    const flags = ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'prof')}`, '--window-size=120,60', `--screenshot=${png}`];
    if (process.platform === 'linux') flags.push('--disable-dev-shm-usage', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []));
    const t = Date.now();
    try {
      const r = sh(b, [...flags, mods.url.pathToFileURL(html).href], 60000);
      out.screenshot = { browser: b, ok: isFile(png), bytes: isFile(png) ? fs.statSync(png).size : 0, status: r.status, ms: Date.now() - t, stderr: r.err.split('\n').slice(-3).join(' | ').slice(0, 400) };
    } catch (e) { out.screenshot = { browser: b, ok: false, error: e.code ?? e.message, ms: Date.now() - t }; }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
  const tool = (names, args) => { const p = onPath(...names).find(isFile); if (!p) return null; try { const r = sh(p, args); return { path: p, version: (r.out || r.err).split('\n')[0] }; } catch (e) { return { path: p, error: e.code ?? e.message }; } };
  out.rsvgConvert = tool(['rsvg-convert'], ['--version']);
  out.inkscape = tool(['inkscape'], ['--version']);
  out.imagemagick = tool(['magick', 'convert'], ['-version']);
  out.python = [];
  // run in an empty temp folder, so no module of the working folder can shadow a real one (user site stays visible)
  let empty = null;
  try { empty = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-py-')); } catch {}
  const seen = new Set();
  for (const py of ['python3', 'python', ...(win ? ['py'] : [])]) {
    try {
      const m = cp.spawnSync(py, ['-c', 'import importlib, json, sys\nr = {"executable": sys.executable, "version": sys.version.split()[0]}\nfor n in ("PIL", "cairosvg", "numpy", "playwright"):\n  try:\n    x = importlib.import_module(n); r[n] = getattr(x, "__version__", "ok")\n  except Exception:\n    r[n] = None\nprint(json.dumps(r))'],
        { encoding: 'utf8', timeout: 20000, windowsHide: true, ...(empty ? { cwd: empty } : {}) });
      if (m.error || m.status !== 0) continue;
      const r = JSON.parse(m.stdout.trim().split('\n').pop());
      if (seen.has(r.executable)) continue;
      seen.add(r.executable);
      const { executable, version, ...modules } = r;
      out.python.push({ cmd: py, executable, version: `Python ${version}`, modules });
    } catch { /* not there */ }
  }
  try { if (empty) fs.rmSync(empty, { recursive: true, force: true }); } catch {}
  const png = out.screenshot?.ok ? 'chrome' : out.rsvgConvert ? 'rsvg' : out.python.some(p => p.modules?.cairosvg) ? 'cairosvg' : null;
  return { ...out, pngBackend: png };
});

// ---------- 7. Network ----------
await check('network', async () => {
  if (has('--no-net')) return { skipped: true };
  const url = 'https://www.microsoft.com/', t = Date.now();
  try {
    if (typeof fetch === 'function') {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(url, { method: 'HEAD', signal: ctl.signal, redirect: 'manual' });
      clearTimeout(to);
      return { url, reachable: true, status: r.status, ms: Date.now() - t };
    }
    const https = mods.https.default ?? mods.https;
    const status = await new Promise((res, rej) => { const q = https.request(url, { method: 'HEAD', timeout: 8000 }, r => { res(r.statusCode); r.resume(); }); q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', rej); q.end(); });
    return { url, reachable: true, status, ms: Date.now() - t };
  } catch (e) {
    return { url, reachable: false, error: e.name === 'AbortError' ? 'timeout (8 s)' : String(e.cause?.code ?? e.code ?? e.message), ms: Date.now() - t };
  }
});

// ---------- 8. Persistence ----------
await check('persistence', () => {
  const out = {};
  for (const [k, d] of [['home', os.homedir?.()], ['tmp', os.tmpdir()]]) {
    if (!d) continue;
    const f = path.join(d, '.cowork-diagnose-marker.json');
    let previous = null;
    try { previous = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    let written = false;
    try { fs.writeFileSync(f, JSON.stringify({ at: report.startedAt, pid: process.pid })); written = true; } catch {}
    out[k] = { marker: f, previousRun: previous?.at ?? null, written };
  }
  out.note = 'previousRun set = files of an earlier run are still there (the sandbox persists)';
  return out;
});

// ---------- 9. Run time limit (optional) ----------
if (HOLD) {
  say(`Holding ${HOLD} s (test of the maximum run time). If the run stops here, the limit is below that.`);
  await check('hold', async () => { await new Promise(r => setTimeout(r, HOLD * 1000)); return { seconds: HOLD, survived: true }; });
}

// ---------- Report ----------
report.totalMs = Date.now() - T0;
const c = report.checks, yes = v => (v === true ? 'yes' : v === false ? 'no' : v == null ? '–' : String(v));
say('');
say('== Cowork diagnosis ==');
say(`Node ${c.runtime?.node ?? '?'} (${c.runtime?.nodeOk ? 'ok, >= 18' : 'TOO OLD or unknown'}) · ${c.runtime?.platform}-${c.runtime?.arch} · ${c.runtime?.osType ?? ''} ${c.runtime?.osRelease ?? ''} · root: ${yes(c.runtime?.root)}`);
say(`Working folder: ${c.runtime?.cwd}`);
if (c.modules?.ok) {
  say(`Modules: ${Object.entries(c.modules.available).map(([k, v]) => `${k} ${v ? 'yes' : 'NO'}`).join(', ')}`);
  say(`Tests: ${Object.entries(c.modules.tests).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}`);
}
if (c.filesystem?.ok) for (const [k, v] of Object.entries(c.filesystem).filter(([k]) => !['ok', 'ms'].includes(k))) say(`Folder ${k}: ${v.dir} · writable: ${yes(v.writable)}${v.space ? ` · free ${fmt(v.space.free)} of ${fmt(v.space.total)}` : ''}`);
if (c.maxWrite) say(`Large file: ${c.maxWrite.maxOkMB ?? 0} MB written (tested up to ${MAX_MB} MB)${c.maxWrite.steps?.slice(-1)[0]?.error ? `, error: ${c.maxWrite.steps.slice(-1)[0].error}` : ''}`);
if (c.binaryRead?.files) for (const f of c.binaryRead.files) say(`File ${f.file}: ${f.error ?? `${fmt(f.bytes)}, ZIP ${yes(f.zip)}${f.zip ? `, ${f.entries} entries, Visio masters ${f.visioMasters ?? '–'}${f.nested?.length ? `, inside ${f.nested.map(n => `${n.name}: ${n.visioMasters ?? n.error ?? '–'} masters`).join(', ')}` : ''}` : ''}`}`);
else if (c.binaryRead) say(`Binary file: ${c.binaryRead.note ?? c.binaryRead.error}`);
if (c.performance?.ok) say(`Performance: SHA-256 64 MB ${c.performance.sha256_64MB_ms} ms, zlib 16 MB ${c.performance.zlib_16MB_ms} ms · ${c.performance.cpus} CPU · RAM ${fmt(c.performance.memory.totalmem)} (free ${fmt(c.performance.memory.freemem)}) · heap limit ${fmt(c.performance.memory.heapLimit)}`);
if (c.renderers?.ok) {
  const r = c.renderers;
  say(`Browser: ${r.browsers.length ? r.browsers[0] : 'none'}${r.screenshot ? ` · screenshot ${r.screenshot.ok ? `ok (${r.screenshot.ms} ms)` : `ERROR ${r.screenshot.error ?? r.screenshot.stderr ?? ''}`}` : ''}`);
  say(`rsvg-convert: ${r.rsvgConvert?.version ?? 'no'} · Python: ${r.python.map(p => `${p.version} [${Object.entries(p.modules ?? {}).map(([k, v]) => `${k} ${v ?? 'no'}`).join(', ')}]`).join('; ') || 'no'}`);
  say(`PNG for infra-diagrams: ${r.pngBackend ?? 'not possible – SVG only'}`);
}
if (c.network) say(`Network: ${c.network.skipped ? 'skipped' : c.network.reachable ? `yes (HTTP ${c.network.status}, ${c.network.ms} ms)` : `no (${c.network.error})`}`);
if (c.persistence?.ok) say(`Persistence: ${Object.entries(c.persistence).filter(([k, v]) => v?.marker).map(([k, v]) => `${k} ${v.previousRun ? `earlier run ${v.previousRun}` : 'new'}`).join(', ')}`);
if (c.hold) say(`Hold test: ${c.hold.ok ? `${HOLD} s survived` : c.hold.error}`);
const failed = Object.entries(c).filter(([, v]) => !v.ok).map(([k, v]) => `${k}: ${v.error}`);
if (failed.length) say(`Failed checks: ${failed.join(' · ')}`);
say(`Duration: ${report.totalMs} ms`);

report.redacted = REDACT;
report.privacy = REDACT
  ? 'Created with --redact: home folders as ~, user names in paths as <user>. Still look through it briefly before sharing.'
  : 'Contains user names and paths (working folder, HOME, USERPROFILE, PATH, temp). Anonymise before sharing publicly or regenerate with --redact.';
if (!REDACT) say('Note: the report contains user names and paths (HOME, USERPROFILE, PATH, working folder). Anonymise before sharing publicly or regenerate with --redact.');
const json = JSON.stringify(report, (k, v) => (typeof v === 'string' ? redact(v) : v), 1);
const out = opt('--out') ?? path.join(process.cwd(), 'cowork-diagnose.json');
try { fs.writeFileSync(out, json + '\n'); say(`Report: ${out}`); } catch (e) { say(`Report not written (${e.code ?? e.message})`); }
console.log('\n----- BEGIN COWORK-DIAGNOSE JSON -----');
console.log(json);
console.log('----- END COWORK-DIAGNOSE JSON -----');
