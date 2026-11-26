// node tools/check-public.mjs [--no-pixels] [--pixel-threshold 0.02] [--strict] [--catalog-scale <n>]
//
// Check for the public repository (locally before a commit, as a pre-commit hook or in CI). Exits with code 1
// when
//   1. a file under assets/ is not on the allowlist (own drawings only; your own logos and vendor images belong
//      in assets/local/, which is not versioned),
//   2. brands.json points to an image outside the allowlist (a vendor image would then end up in renders and skill),
//   3. the demo brand images do not match the output of tools/gen/example-networks.mjs exactly,
//   4. an example picture (examples/*/render*.png) does not match a fresh generic render of its scene
//      (without brands.local.json; render*-extern.png = extern, render*.png = intern as in tools/examples.mjs):
//      size always, pixels only with a PNG renderer (Chrome/Edge) and without --no-pixels. Fonts differ between
//      operating systems, so a pixel only counts when it differs clearly, and a share of --pixel-threshold
//      is allowed (default 0.02 = 2 %). Without a PNG renderer only the size is checked (--strict: error),
//   5. a catalogue picture (docs/catalog/*.png) does not match a fresh render of its component demo or kind demo (as
//      tools/catalog.mjs --renders: the demo's audience, otherwise extern; pixel ratio --catalog-scale, otherwise
//      derived from the picture width, e.g. 0.5 for reduced catalogue pictures), same rules as under 4.,
//   6. working folders (staging/, review/, out/, dist/, asset-library/) are in the repository or staging/ is
//      missing from .gitignore (candidates and review boards do not belong in the public repository).
// As a pre-commit hook:  printf '#!/bin/sh\nnode tools/check-public.mjs\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
const PIXELS = !argv.includes('--no-pixels');
const THRESHOLD = Number(opt('--pixel-threshold') ?? 0.02);
const STRICT = argv.includes('--strict');
const CATALOG_SCALE = opt('--catalog-scale') == null ? null : Number(opt('--catalog-scale'));
if (CATALOG_SCALE != null && !(CATALOG_SCALE > 0 && CATALOG_SCALE <= 4)) { console.error('--catalog-scale: number > 0 and <= 4'); process.exit(1); }

// own, free images under assets/ (demo brand from tools/gen/example-networks.mjs)
const ASSET_ALLOW = [/^assets\/example-networks-[\w-]+\.svg$/];
const DEMO_GEN = 'tools/gen/example-networks.mjs';

const errors = [], notes = [];
const fail = m => errors.push(m);
const run = (args, env = {}) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, BRANDS_LOCAL: 'off', ...env } });
const walk = (d, r = '') => !fs.existsSync(path.join(d, r)) ? [] : fs.readdirSync(path.join(d, r), { withFileTypes: true })
  .flatMap(e => { const p = r ? `${r}/${e.name}` : e.name; return e.isDirectory() ? walk(d, p) : [p]; });

// files that are (or will be) in the repository: git index + untracked not ignored; without git: the folder
const g = spawnSync('git', ['-C', ROOT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' });
const repoFiles = g.status === 0 ? g.stdout.split('\0').filter(Boolean).filter(f => fs.existsSync(path.join(ROOT, f)))
  : walk(ROOT).filter(f => !/^(\.git|out|dist|asset-library|review|staging|assets\/local)\//.test(f) && f !== 'brands.local.json');

// 6. working folders never in the repository, staging/ ignored
for (const f of repoFiles.filter(f => /^(staging|review|out|dist|asset-library)\//.test(f))) fail(`${f}: working folder does not belong in the repository (remove it from the index: git rm --cached)`);
{
  const ign = fs.existsSync(path.join(ROOT, '.gitignore')) ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map(l => l.trim()) : [];
  if (!ign.some(l => /^\/?staging\/?$/.test(l))) fail('.gitignore: staging/ missing (do not version review candidates)');
}

// 1. assets allowlist
for (const f of repoFiles.filter(f => f.startsWith('assets/'))) if (!ASSET_ALLOW.some(r => r.test(f))) fail(`${f}: not on the allowlist for assets/ (own logos/vendor images go to assets/local/, do not version them)`);

// 2. brands.json points only to allowed images
const brands = JSON.parse(fs.readFileSync(path.join(ROOT, 'brands.json'), 'utf8'));
for (const [id, b] of Object.entries(brands)) if (b && typeof b === 'object') for (const [role, p] of Object.entries(b.assets ?? {})) {
  if (!ASSET_ALLOW.some(r => r.test(p))) fail(`brands.json ${id}.${role}: ${p} not allowed (put it in brands.local.json)`);
  else if (!fs.existsSync(path.join(ROOT, p))) fail(`brands.json ${id}.${role}: ${p} missing`);
}
// direct images in components, designs, scenes and examples must be allowed too
for (const f of repoFiles.filter(f => /^(components|designs|scenes|examples)\/.*\.json$/.test(f))) {
  for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/"src"\s*:\s*"(assets\/[^"]+)"/g)) if (!ASSET_ALLOW.some(r => r.test(m[1]))) fail(`${f}: image ${m[1]} not allowed`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iso-check-'));
try {
  // 3. demo brand = generator output
  if (fs.existsSync(path.join(ROOT, DEMO_GEN))) {
    const r = run([DEMO_GEN, '--out', path.join(tmp, 'gen')]);
    if (r.status !== 0) fail(`${DEMO_GEN}: ${r.stderr.trim()}`);
    else for (const f of fs.readdirSync(path.join(tmp, 'gen'))) {
      const mine = path.join(ROOT, 'assets', f);
      if (!fs.existsSync(mine) || !fs.readFileSync(mine).equals(fs.readFileSync(path.join(tmp, 'gen', f)))) fail(`assets/${f}: differs from ${DEMO_GEN} (regenerate: node ${DEMO_GEN})`);
    }
  }

  // 4. example pictures = fresh generic renders
  const renders = repoFiles.filter(f => /^examples\/[\w.-]+\/render(-[\w]+?)?(-extern)?\.png$/.test(f)).sort();
  let pixelChecked = 0, pngMissing = false;
  // share of pixels that differ clearly (fonts differ between systems); null = sizes differ
  const offShare = (have, fresh) => {
    if (fresh.width !== have.width || fresh.height !== have.height) return null;
    let off = 0;
    for (let i = 0; i < have.data.length; i += 4) {
      const d = Math.max(Math.abs(have.data[i] - fresh.data[i]), Math.abs(have.data[i + 1] - fresh.data[i + 1]), Math.abs(have.data[i + 2] - fresh.data[i + 2]), Math.abs(have.data[i + 3] - fresh.data[i + 3]));
      if (d > 48) off++;
    }
    return off / (have.width * have.height);
  };
  for (const f of renders) {
    const dir = path.dirname(f), base = path.basename(f, '.png');
    const extern = base.endsWith('-extern'), view = base.replace(/^render-?/, '').replace(/-?extern$/, '');
    const scene = path.join(dir, view ? `${view}.json` : 'scene.json');
    if (!fs.existsSync(path.join(ROOT, scene))) { fail(`${f}: scene ${scene} missing`); continue; }
    const audience = extern ? 'extern' : 'intern';
    const out = path.join(tmp, 'r'), name = `${dir.replace(/\W+/g, '_')}_${base}`;
    const r = run(['engine/render.mjs', scene, '--audience', audience, '--scale', '1', '--out', out, '--name', name, '--png', PIXELS ? 'auto' : 'off', '--json']);
    if (r.status !== 0) { fail(`${f}: render of ${scene} failed: ${r.stderr.trim().split('\n').pop()}`); continue; }
    const have = decodePng(fs.readFileSync(path.join(ROOT, f)));
    const svg = fs.readFileSync(path.join(out, `${name}-${audience}.svg`), 'utf8');
    const [, w, h] = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/) ?? [];
    if (w && (Math.round(+w) !== have.width || Math.round(+h) !== have.height)) { fail(`${f}: ${have.width}×${have.height}, fresh render ${Math.round(+w)}×${Math.round(+h)} (render again: node tools/examples.mjs)`); continue; }
    const png = path.join(out, `${name}-${audience}.png`);
    if (!PIXELS) continue;
    if (!fs.existsSync(png)) { pngMissing = true; continue; }
    const fresh = decodePng(fs.readFileSync(png));
    const share = offShare(have, fresh);
    if (share == null) { fail(`${f}: size ${have.width}×${have.height} ≠ ${fresh.width}×${fresh.height}`); continue; }
    pixelChecked++;
    if (share > THRESHOLD) fail(`${f}: ${(share * 100).toFixed(2)} % of the pixels differ from the fresh render (limit ${(THRESHOLD * 100).toFixed(1)} %; render again: node tools/examples.mjs)`);
  }
  if (pngMissing) (STRICT ? fail : n => notes.push(n))('no PNG renderer (Chrome/Edge, rsvg-convert, cairosvg): example pictures checked by size only');
  notes.push(`${renders.length} example pictures checked${PIXELS ? `, ${pixelChecked} of them pixel by pixel` : ' (size only)'}`);

  // 5. catalog pictures = fresh renders of the component demos (as tools/catalog.mjs --renders)
  const catalog = repoFiles.filter(f => /^docs\/catalog\/[\w.-]+\.png$/.test(f)).sort();
  if (catalog.length) {
    process.env.BRANDS_LOCAL = 'off';
    const { build, component, readJSON } = await import(pathToFileURL(path.join(ROOT, 'engine', 'scene.mjs')).href);
    const { shot, page, findBrowser } = await import(pathToFileURL(path.join(ROOT, 'engine', 'shot.mjs')).href);
    const demos = path.join(ROOT, 'tools', 'catalog-demos.mjs'), { KIND_DEMOS } = fs.existsSync(demos) ? await import(pathToFileURL(demos).href) : { KIND_DEMOS: {} };
    const chrome = PIXELS && findBrowser();
    let kPixel = 0, kMissing = false;
    const items = [];
    for (const f of catalog) {
      const name = path.basename(f, '.png');
      const demoFile = path.join(ROOT, 'components', 'demos', `${name}.json`), kind = KIND_DEMOS[name];   // kind demos: tools/catalog-demos.mjs
      if (!kind && (!fs.existsSync(demoFile) || !fs.existsSync(path.join(ROOT, 'components', `${name}.json`)))) { fail(`${f}: no component with demo components/demos/${name}.json (nor a kind demo in tools/catalog-demos.mjs)`); continue; }
      let r;
      try { r = kind ? build(kind, { audience: 'extern' }) : build(readJSON(demoFile), { candidate: component(name) }); } catch (e) { fail(`${f}: render of the demo failed: ${e.message}`); continue; }
      items.push({ f, name, r, have: decodePng(fs.readFileSync(path.join(ROOT, f))) });
    }
    // one pixel ratio for all pictures: --catalog-scale, else the most frequent ratio of picture to scene width
    const ratios = items.map(({ r, have }) => Math.round((have.width / Math.ceil(r.width)) * 100) / 100);
    const scale = CATALOG_SCALE ?? ratios.sort((a, b) => ratios.filter(x => x === b).length - ratios.filter(x => x === a).length)[0];
    for (const { f, name, r, have } of items) {
      const W = Math.ceil(r.width), H = Math.ceil(r.height);
      if (Math.abs(have.width - W * scale) > 1.5 || Math.abs(have.height - H * scale) > 1.5) { fail(`${f}: ${have.width}×${have.height}, fresh render ${Math.round(W * scale)}×${Math.round(H * scale)} at pixel ratio ${scale} (render again: node tools/catalog.mjs --renders --scale ${scale})`); continue; }
      if (!PIXELS) continue;
      if (!chrome) { kMissing = true; continue; }
      const png = path.join(tmp, 'k', `${name}.png`);
      try { shot(page(r.svg), png, r.width, r.height, { scale }); } catch (e) { fail(`${f}: screenshot failed: ${String(e.message).split('\n')[0]}`); continue; }
      const share = offShare(have, decodePng(fs.readFileSync(png)));
      kPixel++;
      if (share == null) fail(`${f}: size differs from the fresh render (render again: node tools/catalog.mjs --renders --scale ${scale})`);
      else if (share > THRESHOLD) fail(`${f}: ${(share * 100).toFixed(2)} % of the pixels differ from the fresh render (limit ${(THRESHOLD * 100).toFixed(1)} %; render again: node tools/catalog.mjs --renders --scale ${scale})`);
    }
    if (kMissing) (STRICT ? fail : n => notes.push(n))('no Chrome/Edge: catalogue pictures checked by size only');
    notes.push(`${catalog.length} catalogue pictures checked (pixel ratio ${scale ?? '–'}${CATALOG_SCALE == null ? ', from the pictures' : ''})${PIXELS ? `, ${kPixel} of them pixel by pixel` : ' (size only)'}`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// minimal PNG decoder (8 bit, grey/RGB/RGBA/grey+alpha, not interlaced) -> RGBA
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w, h, depth, type, inter;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; inter = d[12]; }
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !ch || inter) throw new Error(`PNG format not supported (depth ${depth}, type ${type}, interlace ${inter})`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = px.subarray(y * stride, (y + 1) * stride), up = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? row[x - ch] : 0, b = up ? up[x] : 0, c = up && x >= ch ? up[x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[x] = v & 255;
    }
  }
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = i * ch;
    if (ch === 1 || ch === 2) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = px[s]; data[i * 4 + 3] = ch === 2 ? px[s + 1] : 255; }
    else { data[i * 4] = px[s]; data[i * 4 + 1] = px[s + 1]; data[i * 4 + 2] = px[s + 2]; data[i * 4 + 3] = ch === 4 ? px[s + 3] : 255; }
  }
  return { width: w, height: h, data };
}

for (const n of notes) console.log(`note     ${n}`);
for (const e of errors) console.log(`ERROR    ${e}`);
console.log(errors.length ? `check-public: ${errors.length} error(s)` : 'check-public: ok');
process.exit(errors.length ? 1 : 0);
