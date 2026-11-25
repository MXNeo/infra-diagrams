// node tools/check-public.mjs [--no-pixels] [--pixel-threshold 0.02] [--strict] [--catalog-scale <n>]
//
// Prüfung für das öffentliche Repository (lokal vor dem Commit, als pre-commit-Hook oder in CI). Bricht mit Code 1 ab,
// wenn
//   1. unter assets/ eine Datei liegt, die nicht auf der Allowlist steht (nur eigene Zeichnungen; eigene Logos und
//      Herstellerbilder gehören nach assets/local/, das nicht versioniert wird),
//   2. brands.json auf ein Bild außerhalb der Allowlist zeigt (dann käme ein Herstellerbild in Renders und Skill),
//   3. die Bilder der Demo-Marke nicht genau der Ausgabe von tools/gen/beispiel-networks.mjs entsprechen,
//   4. ein Beispiel-Bild (examples/*/render*.png) nicht zu einem frischen generischen Render seiner Szene passt
//      (ohne brands.local.json; render*-extern.png = extern, render*.png = intern wie in tools/examples.mjs):
//      Größe immer, Pixel nur mit PNG-Renderer (Chrome/Edge) und ohne --no-pixels. Schriften unterscheiden sich
//      zwischen Betriebssystemen, deshalb zählt ein Pixel erst ab deutlicher Abweichung, und erlaubt ist ein Anteil
//      von --pixel-threshold (Standard 0.02 = 2 %). Ohne PNG-Renderer wird nur die Größe geprüft (--strict: Fehler),
//   5. ein Katalog-Bild (docs/katalog/*.png) nicht zu einem frischen Render seiner Komponenten-Demo passt (wie
//      tools/catalog.mjs --renders: Publikum der Demo, sonst extern; Pixeldichte --catalog-scale, sonst aus der
//      Bildbreite abgeleitet, z. B. 0.5 bei verkleinerten Katalogbildern), gleiche Regeln wie unter 4.,
//   6. Arbeitsordner (staging/, review/, out/, dist/, asset-library/) im Repository liegen oder staging/ in
//      .gitignore fehlt (Kandidaten und Review-Boards gehören nicht ins öffentliche Repository).
// Als pre-commit-Hook:  printf '#!/bin/sh\nnode tools/check-public.mjs\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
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
if (CATALOG_SCALE != null && !(CATALOG_SCALE > 0 && CATALOG_SCALE <= 4)) { console.error('--catalog-scale: Zahl > 0 und ≤ 4'); process.exit(1); }

// eigene, freie Bilder unter assets/ (Demo-Marke aus tools/gen/beispiel-networks.mjs)
const ASSET_ALLOW = [/^assets\/beispiel-networks-[\w-]+\.svg$/];
const DEMO_GEN = 'tools/gen/beispiel-networks.mjs';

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
for (const f of repoFiles.filter(f => /^(staging|review|out|dist|asset-library)\//.test(f))) fail(`${f}: Arbeitsordner gehört nicht ins Repository (aus dem Index entfernen: git rm --cached)`);
{
  const ign = fs.existsSync(path.join(ROOT, '.gitignore')) ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map(l => l.trim()) : [];
  if (!ign.some(l => /^\/?staging\/?$/.test(l))) fail('.gitignore: staging/ fehlt (Review-Kandidaten nicht versionieren)');
}

// 1. assets allowlist
for (const f of repoFiles.filter(f => f.startsWith('assets/'))) if (!ASSET_ALLOW.some(r => r.test(f))) fail(`${f}: nicht auf der Allowlist für assets/ (eigene Logos/Herstellerbilder nach assets/local/, nicht versionieren)`);

// 2. brands.json points only to allowed images
const brands = JSON.parse(fs.readFileSync(path.join(ROOT, 'brands.json'), 'utf8'));
for (const [id, b] of Object.entries(brands)) if (b && typeof b === 'object') for (const [role, p] of Object.entries(b.assets ?? {})) {
  if (!ASSET_ALLOW.some(r => r.test(p))) fail(`brands.json ${id}.${role}: ${p} nicht erlaubt (in brands.local.json eintragen)`);
  else if (!fs.existsSync(path.join(ROOT, p))) fail(`brands.json ${id}.${role}: ${p} fehlt`);
}
// direct images in components, designs, scenes and examples must be allowed too
for (const f of repoFiles.filter(f => /^(components|designs|scenes|examples)\/.*\.json$/.test(f))) {
  for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/"src"\s*:\s*"(assets\/[^"]+)"/g)) if (!ASSET_ALLOW.some(r => r.test(m[1]))) fail(`${f}: Bild ${m[1]} nicht erlaubt`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iso-check-'));
try {
  // 3. demo brand = generator output
  if (fs.existsSync(path.join(ROOT, DEMO_GEN))) {
    const r = run([DEMO_GEN, '--out', path.join(tmp, 'gen')]);
    if (r.status !== 0) fail(`${DEMO_GEN}: ${r.stderr.trim()}`);
    else for (const f of fs.readdirSync(path.join(tmp, 'gen'))) {
      const mine = path.join(ROOT, 'assets', f);
      if (!fs.existsSync(mine) || !fs.readFileSync(mine).equals(fs.readFileSync(path.join(tmp, 'gen', f)))) fail(`assets/${f}: weicht von ${DEMO_GEN} ab (neu erzeugen: node ${DEMO_GEN})`);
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
    if (!fs.existsSync(path.join(ROOT, scene))) { fail(`${f}: Szene ${scene} fehlt`); continue; }
    const audience = extern ? 'extern' : 'intern';
    const out = path.join(tmp, 'r'), name = `${dir.replace(/\W+/g, '_')}_${base}`;
    const r = run(['engine/render.mjs', scene, '--audience', audience, '--scale', '1', '--out', out, '--name', name, '--png', PIXELS ? 'auto' : 'off', '--json']);
    if (r.status !== 0) { fail(`${f}: Render von ${scene} fehlgeschlagen: ${r.stderr.trim().split('\n').pop()}`); continue; }
    const have = decodePng(fs.readFileSync(path.join(ROOT, f)));
    const svg = fs.readFileSync(path.join(out, `${name}-${audience}.svg`), 'utf8');
    const [, w, h] = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/) ?? [];
    if (w && (Math.round(+w) !== have.width || Math.round(+h) !== have.height)) { fail(`${f}: ${have.width}×${have.height}, frischer Render ${Math.round(+w)}×${Math.round(+h)} (neu rendern: node tools/examples.mjs)`); continue; }
    const png = path.join(out, `${name}-${audience}.png`);
    if (!PIXELS) continue;
    if (!fs.existsSync(png)) { pngMissing = true; continue; }
    const fresh = decodePng(fs.readFileSync(png));
    const share = offShare(have, fresh);
    if (share == null) { fail(`${f}: Größe ${have.width}×${have.height} ≠ ${fresh.width}×${fresh.height}`); continue; }
    pixelChecked++;
    if (share > THRESHOLD) fail(`${f}: ${(share * 100).toFixed(2)} % der Pixel weichen vom frischen Render ab (Grenze ${(THRESHOLD * 100).toFixed(1)} %; neu rendern: node tools/examples.mjs)`);
  }
  if (pngMissing) (STRICT ? fail : n => notes.push(n))('kein PNG-Renderer (Chrome/Edge, rsvg-convert, cairosvg): Beispiel-Bilder nur nach Größe geprüft');
  notes.push(`${renders.length} Beispiel-Bilder geprüft${PIXELS ? `, davon ${pixelChecked} pixelweise` : ' (nur Größe)'}`);

  // 5. catalog pictures = fresh renders of the component demos (as tools/catalog.mjs --renders)
  const katalog = repoFiles.filter(f => /^docs\/katalog\/[\w.-]+\.png$/.test(f)).sort();
  if (katalog.length) {
    process.env.BRANDS_LOCAL = 'off';
    const { build, component, readJSON } = await import(pathToFileURL(path.join(ROOT, 'engine', 'scene.mjs')).href);
    const { shot, page, findBrowser } = await import(pathToFileURL(path.join(ROOT, 'engine', 'shot.mjs')).href);
    const chrome = PIXELS && findBrowser();
    let kPixel = 0, kMissing = false;
    const items = [];
    for (const f of katalog) {
      const name = path.basename(f, '.png');
      const demoFile = path.join(ROOT, 'components', 'demos', `${name}.json`);
      if (!fs.existsSync(demoFile) || !fs.existsSync(path.join(ROOT, 'components', `${name}.json`))) { fail(`${f}: keine Komponente mit Demo components/demos/${name}.json`); continue; }
      let r;
      try { r = build(readJSON(demoFile), { candidate: component(name) }); } catch (e) { fail(`${f}: Render der Demo fehlgeschlagen: ${e.message}`); continue; }
      items.push({ f, name, r, have: decodePng(fs.readFileSync(path.join(ROOT, f))) });
    }
    // one pixel ratio for all pictures: --catalog-scale, else the most frequent ratio of picture to scene width
    const ratios = items.map(({ r, have }) => Math.round((have.width / Math.ceil(r.width)) * 100) / 100);
    const scale = CATALOG_SCALE ?? ratios.sort((a, b) => ratios.filter(x => x === b).length - ratios.filter(x => x === a).length)[0];
    for (const { f, name, r, have } of items) {
      const W = Math.ceil(r.width), H = Math.ceil(r.height);
      if (Math.abs(have.width - W * scale) > 1.5 || Math.abs(have.height - H * scale) > 1.5) { fail(`${f}: ${have.width}×${have.height}, frischer Render ${Math.round(W * scale)}×${Math.round(H * scale)} bei Pixeldichte ${scale} (neu rendern: node tools/catalog.mjs --renders --scale ${scale})`); continue; }
      if (!PIXELS) continue;
      if (!chrome) { kMissing = true; continue; }
      const png = path.join(tmp, 'k', `${name}.png`);
      try { shot(page(r.svg), png, r.width, r.height, { scale }); } catch (e) { fail(`${f}: Screenshot fehlgeschlagen: ${String(e.message).split('\n')[0]}`); continue; }
      const share = offShare(have, decodePng(fs.readFileSync(png)));
      kPixel++;
      if (share == null) fail(`${f}: Größe weicht vom frischen Render ab (neu rendern: node tools/catalog.mjs --renders --scale ${scale})`);
      else if (share > THRESHOLD) fail(`${f}: ${(share * 100).toFixed(2)} % der Pixel weichen vom frischen Render ab (Grenze ${(THRESHOLD * 100).toFixed(1)} %; neu rendern: node tools/catalog.mjs --renders --scale ${scale})`);
    }
    if (kMissing) (STRICT ? fail : n => notes.push(n))('kein Chrome/Edge: Katalog-Bilder nur nach Größe geprüft');
    notes.push(`${katalog.length} Katalog-Bilder geprüft (Pixeldichte ${scale ?? '–'}${CATALOG_SCALE == null ? ', aus den Bildern' : ''})${PIXELS ? `, davon ${kPixel} pixelweise` : ' (nur Größe)'}`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// minimal PNG decoder (8 bit, grey/RGB/RGBA/grey+alpha, not interlaced) -> RGBA
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('kein PNG');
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
  if (depth !== 8 || !ch || inter) throw new Error(`PNG-Format nicht unterstützt (Tiefe ${depth}, Typ ${type}, Interlace ${inter})`);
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

for (const n of notes) console.log(`hinweis  ${n}`);
for (const e of errors) console.log(`FEHLER   ${e}`);
console.log(errors.length ? `check-public: ${errors.length} Fehler` : 'check-public: ok');
process.exit(errors.length ? 1 : 0);
