// HTML/SVG -> PNG without npm dependencies. The SVG never needs this; PNG is optional.
// Backends, first found wins (INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off forces one;
// former names ISO_PNG, ISO_CHROME_NO_SANDBOX are still read, engine/env.mjs):
//   chrome    headless Chrome/Edge/Chromium (also Playwright's download), exact: the reference renderer
//   rsvg      rsvg-convert (librsvg), close to Chrome incl. blur filters; fonts may differ
//   cairosvg  Python module cairosvg; filters (glow blur) are not supported, glows look harder
// No backend: SVG only, with a message (Office, browsers and Teams display SVG directly).
// Agent sandboxes (Linux containers with a preinstalled Playwright Chromium) need no variables: the browser root is
// found (browserRoots) and --no-sandbox is added inside containers and as root (sandboxHints).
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

const BROWSER_DIR = /^(chromium|chrome)/i;
const readdir = d => { try { return fs.readdirSync(d); } catch { return []; } };

// Browser roots of Playwright (npx playwright install chromium, or a sandbox image with preinstalled browsers) and
// Puppeteer: PLAYWRIGHT_BROWSERS_PATH ("0" = inside node_modules, not searched), the per-user caches, and on Linux
// the usual image locations (/ms-playwright, /opt/ms-playwright, /opt/docgen-browsers) plus every folder directly
// below /opt that holds a chromium-* folder. Injectable (env, home, platform, list) for the detection checks.
export function browserRoots({ env: e = env, home = os.homedir(), platform = process.platform, list = readdir } = {}) {
  const pw = e.PLAYWRIGHT_BROWSERS_PATH && e.PLAYWRIGHT_BROWSERS_PATH !== '0' ? e.PLAYWRIGHT_BROWSERS_PATH : null;
  const roots = [pw, path.join(home, '.cache', 'ms-playwright'), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'ms-playwright'),
    path.join(home, 'Library', 'Caches', 'ms-playwright'), path.join(home, '.cache', 'puppeteer', 'chrome')];
  if (platform === 'linux') {
    roots.push('/ms-playwright', '/opt/ms-playwright', '/opt/docgen-browsers');
    for (const d of list('/opt')) {
      const r = path.posix.join('/opt', d);
      if (list(r).some(x => BROWSER_DIR.test(x))) roots.push(r);
    }
  }
  return [...new Set(roots.filter(Boolean))];
}

// executables inside a browser root: newest version first, a full Chromium before a headless shell
const INNER = ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe',
  'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium',
  'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell'];
export function downloadedBrowsers({ list = readdir, join = path.join, ...o } = {}) {
  const out = [];
  for (const r of browserRoots({ list, ...o })) {
    // Playwright: <root>/chromium-<rev>/…, Puppeteer: <root>/<platform>-<version>/…
    const dirs = list(r).filter(d => BROWSER_DIR.test(d) || /^(linux|mac|win)/i.test(d))
      .sort((a, b) => (/headless/i.test(a) - /headless/i.test(b)) || (a < b ? 1 : a > b ? -1 : 0));
    for (const d of dirs) for (const i of INNER) out.push(join(r, d, i));
  }
  return out;
}

const candidates = () => [
  env.CHROME,
  envVar('CHROME'),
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
  ...downloadedBrowsers(),
].filter(Boolean);

const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isPath = p => { try { fs.statSync(p); return true; } catch { return false; } };
const readText = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

// path of a Chrome/Edge/Chromium, or null
export function findBrowser() {
  return candidates().find(isFile) ?? null;
}

export function browser() {
  const b = findBrowser();
  if (!b) throw new Error('no Chrome/Edge/Chromium found; set CHROME=<path> or PLAYWRIGHT_BROWSERS_PATH=<folder with chromium-*>');
  return b;
}

// Does Chrome need --no-sandbox here? Only on Linux: as root, inside a container (Docker, Podman, Kubernetes,
// containerd/LXC cgroups) or without user namespaces, Chrome's own sandbox cannot start. INFRA_DIAGRAMS_CHROME_NO_SANDBOX
// overrides the detection: 1/true/on = always, 0/false/off = never. Injectable (platform, uid, env, exists, read)
// for the detection checks. -> { noSandbox, reasons: [...], forced }
export function sandboxHints({ platform = process.platform, uid = process.getuid?.(), env: e = env, exists = isPath, read = readText } = {}) {
  if (platform !== 'linux') return { noSandbox: false, reasons: [], forced: false };
  const v = envVar('CHROME_NO_SANDBOX', e);
  if (v != null && v !== '') return { noSandbox: !/^(0|false|off|no)$/i.test(v), reasons: [`INFRA_DIAGRAMS_CHROME_NO_SANDBOX=${v}`], forced: true };
  const reasons = [];
  if (uid === 0) reasons.push('root');
  if (exists('/.dockerenv')) reasons.push('container (/.dockerenv)');
  if (exists('/run/.containerenv')) reasons.push('container (/run/.containerenv)');
  if (e.container) reasons.push(`container (container=${e.container})`);
  if (e.KUBERNETES_SERVICE_HOST) reasons.push('container (Kubernetes)');
  if (/docker|kubepods|containerd|libpod|podman|lxc/i.test(read('/proc/1/cgroup') ?? '')) reasons.push('container (cgroup)');
  if ((read('/proc/sys/kernel/unprivileged_userns_clone') ?? '').trim() === '0' || (read('/proc/sys/user/max_user_namespaces') ?? '').trim() === '0') reasons.push('no user namespaces');
  return { noSandbox: reasons.length > 0, reasons, forced: false };
}

// Chrome's message when its sandbox cannot start (then one retry with --no-sandbox, unless the variable says 0)
export const sandboxFailure = text => /sandbox|namespace|zygote|setuid/i.test(String(text ?? ''));

let sandboxRetried = false;
export function shot(html, outPng, width, height, { scale = 1, transparent = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-diagrams-shot-'));
  const page = path.join(tmp, 'page.html');
  fs.writeFileSync(page, html);
  fs.mkdirSync(path.dirname(outPng), { recursive: true });
  // Linux containers (cloud sandboxes) often run as root and have a tiny /dev/shm: Chrome needs these two there
  const linux = process.platform === 'linux', sb = sandboxHints();
  const run = noSandbox => execFileSync(browser(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    ...(linux ? ['--disable-dev-shm-usage', ...(noSandbox ? ['--no-sandbox'] : [])] : []),
    `--user-data-dir=${path.join(tmp, 'profile')}`,
    `--force-device-scale-factor=${scale}`,
    `--window-size=${Math.ceil(width)},${Math.ceil(height)}`,
    ...(transparent ? ['--default-background-color=00000000'] : []),
    `--screenshot=${path.resolve(outPng)}`,
    pathToFileURL(page).href,
  ], { stdio: 'pipe', timeout: 180000 });
  try {
    try { run(sb.noSandbox || sandboxRetried); }
    catch (e) {
      // not detected, but Chrome reports that its sandbox cannot start: once more without it (kept for this process)
      if (!linux || sb.noSandbox || sb.forced || sandboxRetried || !sandboxFailure(`${e.stderr ?? ''} ${e.message}`)) throw e;
      sandboxRetried = true;
      run(true);
    }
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
    rsvg: () => { const b = findRsvg(); return b && { name: 'rsvg', cmd: b, exact: false, note: 'rsvg-convert: fonts and anti-aliasing may differ slightly' }; },
    cairosvg: () => { const b = findCairo(); return b && { name: 'cairosvg', cmd: b, exact: false, note: 'cairosvg: no filters, glows appear without blur' }; },
  };
  if (/^(off|none|0|false|svg)$/.test(want)) return (backendCache = { name: null, reason: 'PNG disabled (INFRA_DIAGRAMS_PNG=off)' });
  const order = found[want] ? [want] : ['chrome', 'rsvg', 'cairosvg'];
  for (const n of order) { const b = found[n](); if (b) return (backendCache = b); }
  return (backendCache = {
    name: null,
    reason: found[want] ? `INFRA_DIAGRAMS_PNG=${want}: not found` : 'no PNG renderer found (Chrome/Edge/Chromium, rsvg-convert or Python with cairosvg); ' +
      'set CHROME=<path> or PLAYWRIGHT_BROWSERS_PATH=<folder>, or use the SVG (Office, Teams and browsers display SVG directly)',
  });
}

// what "check" reports about PNG: backend, browser path, whether --no-sandbox is used and why
export function pngReport() {
  const b = pngBackend(), sb = sandboxHints();
  return b.name ? { backend: b.name, exact: b.exact, cmd: b.cmd, ...(b.note ? { note: b.note } : {}),
    ...(b.name === 'chrome' ? { browser: b.cmd, noSandbox: sb.noSandbox, ...(sb.reasons.length ? { noSandboxReason: sb.reasons.join(', ') } : {}) } : {}) }
    : { backend: null, reason: b.reason };
}

// the background of a picture: its first element, a filled rectangle (a width that is no whole number of pixels would
// else leave a light edge at the right and at the bottom)
const svgBg = svg => /^<svg[^>]*><rect[^>]* fill="(#[0-9A-Fa-f]{6})"\/>/.exec(svg)?.[1];

// SVG string -> PNG file with the first available backend; returns the backend name, throws without one
export function svgToPng(svg, outPng, width, height, { scale = 1, transparent = false } = {}) {
  const b = pngBackend();
  if (!b.name) throw new Error(b.reason);
  if (b.name === 'chrome') { shot(page(svg, (!transparent && svgBg(svg)) || undefined), outPng, width, height, { scale, transparent }); return b.name; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isopng-'));
  try {
    const src = path.join(tmp, 'in.svg');
    fs.writeFileSync(src, svg);
    fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
    if (b.name === 'rsvg') {
      execFileSync(b.cmd, [`--zoom=${scale}`, ...(transparent ? [] : [`--background-color=${svgBg(svg) ?? 'white'}`]), '-o', path.resolve(outPng), src], { stdio: 'pipe', timeout: 180000 });
    } else {
      execFileSync(b.cmd, ['-c', 'import sys, cairosvg; cairosvg.svg2png(url=sys.argv[1], write_to=sys.argv[2], scale=float(sys.argv[3]), background_color=(sys.argv[4] or None))',
        src, path.resolve(outPng), String(scale), transparent ? '' : svgBg(svg) ?? 'white'], { stdio: 'pipe', timeout: 180000 });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return b.name;
}
