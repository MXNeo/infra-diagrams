// node tools/pack-skill.mjs [--verify] [--no-build] [--install <skills-ordner>]
//
// Release-Paket der Skills, ohne Abhängigkeiten:
//   1. node tools/build-skill.mjs [--verify]  -> dist/skill/ (SKILL.md, infra-diagrams.mjs, infra-diagrams-data.json, *.md)
//   2. dist/infra-diagrams-skill.zip   Ordner infra-diagrams/ mit dem Inhalt von dist/skill/ (claude.ai: hochladen;
//                                      Cowork, Claude Code, Copilot: entpacken und den Ordner kopieren)
//   3. dist/cowork-diagnose-skill.zip  Ordner cowork-diagnose/ mit skills/cowork-diagnose/ (Laufzeit-Test)
// LICENSE und NOTICE der Projektwurzel (im öffentlichen Repository vorhanden) liegen in beiden ZIPs im Skill-Ordner:
// in dist/skill/ legt sie build-skill.mjs, in cowork-diagnose/ fügt sie dieses Skript hinzu.
// Die ZIPs sind deterministisch (feste Zeitstempel, sortierte Einträge): gleiche Eingabe, gleiche Bytes.
// --no-build    dist/skill/ nicht neu bauen (z. B. direkt nach build-skill.mjs --verify)
// --install <d> kopiert zusätzlich dist/skill/ nach <d>/infra-diagrams/ (ersetzt den Ordner), z. B. ~/.claude/skills
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openZip } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; };
const die = m => { console.error(`pack-skill: ${m}`); process.exit(1); };
const DIST = path.join(ROOT, 'dist');
const SKILL = path.join(DIST, 'skill');

// ---------- ZIP writer (deflate, UTF-8 names, DOS date 1980-01-01) ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function writeZip(entries) {   // entries: [{ name, data: Buffer }], names with '/'
  const local = [], central = [];
  let off = 0;
  for (const { name, data } of [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const n = Buffer.from(name, 'utf8'), crc = crc32(data);
    const def = zlib.deflateRawSync(data, { level: 9 });
    const stored = def.length >= data.length, body = stored ? data : def, method = stored ? 0 : 8;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(method, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);   // 00:00, 1980-01-01
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, n, body);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8);
    c.writeUInt16LE(method, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE((0o100644 << 16) >>> 0, 38); c.writeUInt32LE(off, 42);
    central.push(c, n);
    off += h.length + n.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, e]);
}

const filesOf = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory()
  ? filesOf(path.join(dir, e.name)).map(f => `${e.name}/${f}`) : [e.name]).sort();

const LEGAL = ['LICENSE', 'NOTICE'].filter(f => fs.existsSync(path.join(ROOT, f)));

function pack(dir, folder, zipFile, extra = []) {
  const entries = filesOf(dir).map(f => ({ name: `${folder}/${f}`, data: fs.readFileSync(path.join(dir, f)) }));
  for (const f of extra) if (!entries.some(e => e.name === `${folder}/${f}`)) entries.push({ name: `${folder}/${f}`, data: fs.readFileSync(path.join(ROOT, f)) });
  const zip = writeZip(entries);
  fs.writeFileSync(zipFile, zip);
  // read back with our own reader: same names, same bytes
  const z = openZip(zip);
  for (const { name, data } of entries) if (!z.read(name)?.equals(data)) die(`${path.basename(zipFile)}: ${name} weicht ab`);
  if (z.names().length !== entries.length) die(`${path.basename(zipFile)}: ${z.names().length} statt ${entries.length} Einträge`);
  console.log(`${path.relative(ROOT, zipFile).split(path.sep).join('/')}  ${entries.length} Dateien, ${(zip.length / 1024).toFixed(1)} KB (Ordner ${folder}/)`);
}

if (!argv.includes('--no-build')) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-skill.mjs'), ...(argv.includes('--verify') ? ['--verify'] : [])], { stdio: 'inherit' });
  if (r.status !== 0) die('build-skill.mjs fehlgeschlagen');
}
if (!fs.existsSync(path.join(SKILL, 'SKILL.md'))) die('dist/skill/ fehlt: erst node tools/build-skill.mjs');
pack(SKILL, 'infra-diagrams', path.join(DIST, 'infra-diagrams-skill.zip'));
pack(path.join(ROOT, 'skills', 'cowork-diagnose'), 'cowork-diagnose', path.join(DIST, 'cowork-diagnose-skill.zip'), LEGAL);
if (LEGAL.length < 2) console.log('Hinweis: LICENSE/NOTICE fehlen in der Projektwurzel (im öffentlichen Repository vorhanden), ZIPs ohne Lizenzdateien');

const inst = opt('--install');
if (inst) {
  const dest = path.join(path.resolve(inst.replace(/^~(?=$|[\\/])/, process.env.HOME ?? process.env.USERPROFILE ?? '~')), 'infra-diagrams');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(SKILL, dest, { recursive: true });
  console.log(`installiert: ${dest}`);
}
