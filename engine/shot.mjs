// HTML/SVG -> PNG without npm dependencies. The SVG never needs this; PNG is optional.
// Backends, first found wins (INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off forces one;
// former names ISO_PNG, ISO_CHROME_NO_SANDBOX are still read, engine/env.mjs):
//   chrome    headless Chrome/Edge/Chromium (also Playwright's download), exact: the reference renderer
//   rsvg      rsvg-convert (librsvg), close to Chrome incl. blur filters; fonts may differ
//   cairosvg  Python module cairosvg; filters (glow blur) are not supported, glows look harder
// No backend: SVG only, with a message (Office, browsers and Teams display SVG directly).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { envVar } from './env.mjs';

const win = process.platform === 'win32';
const env = process.env;

// executables of that name on PATH
function onPath(...names) {
  const exts = win ? ['.exe', '.cmd', '.bat', ''] : [''];
  const out = [];
  for (const dir of (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean)) {
    for (const n of names) for (const x of exts) out.push(path.join(dir, n + x));
  }
  return out;
}

// browsers downloaded by Playwright (npx playwright install chromium) or Puppeteer
function downloaded() {
  const home = os.homedir(), out = [];
  const roots = [env.PLAYWRIGHT_BROWSERS_PATH, path.join(home, '.cache', 'ms-playwright'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'ms-playwright'),
    path.join(home, 'Library', 'Caches', 'ms-playwright'), path.join(home, '.cache', 'puppeteer', 'chrome')].filter(Boolean);
  const inner = ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell'];
  for (const r of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(r).filter(d => /^(chromium|chrome)/i.test(d)).sort().reverse(); } catch { continue; }
    for (const d of dirs) for (const i of inner) out.push(path.join(r, d, i));
  }
  return out;
}

const candidates = () => [
  env.CHROME,
  env.PUPPETEER_EXECUTABLE_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/snap/bin/chromium',
  ...onPath('chrome', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge', 'microsoft-edge', 'headless_shell', 'chrome-headless-shell'),
  ...downloaded(),
].filter(Boolean);

const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };

// path of a Chrome/Edge/Chromium, or null
export function findBrowser() {
  return candidates().find(isFile) ?? null;
}

export function browser() {
  const b = findBrowser();
  if (!b) throw new Error('no Chrome/Edge found; set CHROME=<path>');
  return b;
}

export function shot(html, outPng, width, height, { scale = 1, transparent = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-diagrams-shot-'));
  const page = path.join(tmp, 'page.html');
  fs.writeFileSync(page, html);
  fs.mkdirSync(path.dirname(outPng), { recursive: true });
  // Linux containers (cloud sandboxes) often run as root and have a tiny /dev/shm: Chrome needs these two there
  const linux = process.platform === 'linux' ? ['--disable-dev-shm-usage', ...(process.getuid?.() === 0 || envVar('CHROME_NO_SANDBOX') ? ['--no-sandbox'] : [])] : [];
  try {
    execFileSync(browser(), [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', ...linux,
      `--user-data-dir=${path.join(tmp, 'profile')}`,
      `--force-device-scale-factor=${scale}`,
      `--window-size=${Math.ceil(width)},${Math.ceil(height)}`,
      ...(transparent ? ['--default-background-color=00000000'] : []),
      `--screenshot=${path.resolve(outPng)}`,
      pathToFileURL(page).href,
    ], { stdio: 'pipe', timeout: 180000 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export const page = (body, bg = 'transparent') =>
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${bg}}svg{display:block}</style></head><body>${body}</body></html>`;

// ---------- other backends (no Chrome in the environment) ----------

const runs = (cmd, args) => { try { return spawnSync(cmd, args, { stdio: 'pipe', timeout: 20000 }).status === 0; } catch { return false; } };

function findRsvg() {
  return [env.RSVG_CONVERT, ...onPath('rsvg-convert')].filter(Boolean).find(isFile) ?? null;
}

function findCairo() {
  for (const py of [env.PYTHON, 'python3', 'python', ...(win ? ['py'] : [])].filter(Boolean)) {
    if (runs(py, ['-c', 'import cairosvg'])) return py;
  }
  return null;
}

let backendCache;
// the PNG backend of this environment: { name, cmd, exact, note } or { name: null, reason }
export function pngBackend() {
  if (backendCache) return backendCache;
  const want = (envVar('PNG') ?? '').toLowerCase();
  const found = {
    chrome: () => { const b = findBrowser(); return b && { name: 'chrome', cmd: b, exact: true }; },
    rsvg: () => { const b = findRsvg(); return b && { name: 'rsvg', cmd: b, exact: false, note: 'rsvg-convert: Schrift und Kantenglättung können leicht abweichen' }; },
    cairosvg: () => { const b = findCairo(); return b && { name: 'cairosvg', cmd: b, exact: false, note: 'cairosvg: keine Filter, Glows erscheinen ohne Weichzeichnung' }; },
  };
  if (/^(off|none|0|false|svg)$/.test(want)) return (backendCache = { name: null, reason: 'PNG abgeschaltet (INFRA_DIAGRAMS_PNG=off)' });
  const order = found[want] ? [want] : ['chrome', 'rsvg', 'cairosvg'];
  for (const n of order) { const b = found[n](); if (b) return (backendCache = b); }
  return (backendCache = {
    name: null,
    reason: found[want] ? `INFRA_DIAGRAMS_PNG=${want}: nicht gefunden` : 'kein PNG-Renderer gefunden (Chrome/Edge/Chromium, rsvg-convert oder Python mit cairosvg); ' +
      'CHROME=<pfad> setzen oder das SVG verwenden (Office, Teams und Browser zeigen SVG direkt)',
  });
}

// SVG string -> PNG file with the first available backend; returns the backend name, throws without one
export function svgToPng(svg, outPng, width, height, { scale = 1, transparent = false } = {}) {
  const b = pngBackend();
  if (!b.name) throw new Error(b.reason);
  if (b.name === 'chrome') { shot(page(svg), outPng, width, height, { scale, transparent }); return b.name; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isopng-'));
  try {
    const src = path.join(tmp, 'in.svg');
    fs.writeFileSync(src, svg);
    fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
    if (b.name === 'rsvg') {
      execFileSync(b.cmd, [`--zoom=${scale}`, ...(transparent ? [] : ['--background-color=white']), '-o', path.resolve(outPng), src], { stdio: 'pipe', timeout: 180000 });
    } else {
      execFileSync(b.cmd, ['-c', 'import sys, cairosvg; cairosvg.svg2png(url=sys.argv[1], write_to=sys.argv[2], scale=float(sys.argv[3]), background_color=(None if sys.argv[4] == "1" else "white"))',
        src, path.resolve(outPng), String(scale), transparent ? '1' : '0'], { stdio: 'pipe', timeout: 180000 });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return b.name;
}
