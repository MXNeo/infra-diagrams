// node tools/gen/beispiel-networks.mjs [--out <ordner>]
//
// Zeichnet die frei erfundene Demo-Marke "Beispiel Networks" (Beispiel 05: Logos intern/extern), damit die
// Logo-Funktion ohne Rechte Dritter gezeigt werden kann. Eigene Zeichnung, Lizenz wie das Projekt. Deterministisch.
//   assets/beispiel-networks-logo.svg            Bildmarke + Schriftzug (Rolle "mark")
//   assets/beispiel-networks-firewall-front.svg  Front einer kleinen Firewall (Rolle "front", 673 × 91)
//   assets/beispiel-networks-server-2u-front.svg Front eines 2-HE-Servers (Rolle "front-2u", 534 × 96)
// Eingetragen in brands.json unter "beispiel-networks"; tools/check-public.mjs prüft, dass die Dateien im
// Repository genau dieser Ausgabe entsprechen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const i = process.argv.indexOf('--out');
const OUT = i > 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, 'assets');

const TEAL = '#14B8A6', TEAL_D = '#0F766E', INK = '#1F2933';
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${body}\n</svg>\n`;
const f = n => +n.toFixed(2);

// the mark: three nodes on a rising line in a rounded square (size s at x, y)
const mark = (x, y, s, bg = TEAL, fg = '#FFFFFF') => {
  const p = [[0.24, 0.70], [0.50, 0.46], [0.76, 0.26]].map(([u, v]) => [f(x + u * s), f(y + v * s)]);
  return [
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${f(s * 0.22)}" fill="${bg}"/>`,
    `<polyline points="${p.map(q => q.join(',')).join(' ')}" fill="none" stroke="${fg}" stroke-width="${f(s * 0.08)}" stroke-linecap="round" stroke-linejoin="round"/>`,
    ...p.map(([cx, cy], k) => `<circle cx="${cx}" cy="${cy}" r="${f(s * (0.09 + k * 0.015))}" fill="${fg}"/>`),
  ].join('\n');
};
const FONT = `font-family="Segoe UI, Helvetica, Arial, sans-serif"`;

const logo = svg(320, 100, [
  mark(4, 10, 80),
  `<text x="100" y="54" ${FONT} font-size="40" font-weight="700" fill="${INK}">Beispiel</text>`,
  `<text x="102" y="84" ${FONT} font-size="21" font-weight="600" letter-spacing="5" fill="${TEAL_D}">NETWORKS</text>`,
].join('\n'));

// small firewall: dark front, mark, status LEDs, 4 + 1 ports
const rj45 = (x, y, w, h, link) => [
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="2" fill="#0B0F14" stroke="#4B5563" stroke-width="1.5"/>`,
  `<rect x="${f(x + w * 0.3)}" y="${f(y + h * 0.72)}" width="${f(w * 0.4)}" height="${f(h * 0.2)}" fill="#1F2933"/>`,
  `<rect x="${f(x + 3)}" y="${f(y + 3)}" width="5" height="4" fill="${link ? '#3CC98A' : '#374151'}"/>`,
].join('\n');
const fw = svg(673, 91, [
  `<rect x="0.5" y="0.5" width="672" height="90" rx="6" fill="#2B3440" stroke="#111827"/>`,
  `<rect x="6" y="6" width="661" height="79" rx="4" fill="#323C49"/>`,
  mark(20, 20, 51),
  `<text x="84" y="44" ${FONT} font-size="17" font-weight="700" fill="#E5E7EB">Beispiel</text>`,
  `<text x="85" y="63" ${FONT} font-size="11" font-weight="600" letter-spacing="3" fill="${TEAL}">NETWORKS</text>`,
  ...[0, 1, 2, 3].map(k => `<circle cx="${210 + k * 22}" cy="46" r="5" fill="${k === 3 ? '#F2C94C' : '#3CC98A'}"/>`),
  ...[0, 1, 2, 3].map(k => rj45(330 + k * 52, 26, 44, 38, k < 3)),
  rj45(560, 26, 44, 38, true),
  `<rect x="624" y="30" width="30" height="30" rx="3" fill="#1F2933" stroke="#4B5563" stroke-width="1.5"/>`,
  `<text x="639" y="74" ${FONT} font-size="8" text-anchor="middle" fill="#9CA3AF">CONSOLE</text>`,
].join('\n'));

// 2U server: light bezel, 2 × 6 drive bays, mark in the middle, power button
const bays = [];
for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) {
  const x = 22 + c * 34 + (c >= 3 ? 256 : 0), y = 14 + r * 36;
  bays.push(`<rect x="${x}" y="${y}" width="30" height="31" rx="2" fill="#4B5563" stroke="#1F2933" stroke-width="1"/>`,
    `<rect x="${x + 4}" y="${y + 24}" width="22" height="3" rx="1" fill="#9CA3AF"/>`,
    `<circle cx="${x + 25}" cy="${y + 6}" r="2" fill="#3CC98A"/>`);
}
const srv = svg(534, 96, [
  `<rect x="0.5" y="0.5" width="533" height="95" rx="6" fill="#C9CED4" stroke="#6B7280"/>`,
  `<rect x="6" y="6" width="522" height="84" rx="4" fill="#DDE1E5"/>`,
  ...bays,
  `<rect x="232" y="14" width="70" height="67" rx="5" fill="#2B3440"/>`,
  mark(247, 22, 40),
  `<text x="267" y="75" ${FONT} font-size="8" font-weight="600" letter-spacing="1.5" text-anchor="middle" fill="#E5E7EB">BN-R2</text>`,
  `<circle cx="521" cy="48" r="4.5" fill="#2B3440"/><circle cx="521" cy="48" r="2" fill="${TEAL}"/>`,
].join('\n'));

fs.mkdirSync(OUT, { recursive: true });
for (const [name, data] of [['beispiel-networks-logo.svg', logo], ['beispiel-networks-firewall-front.svg', fw], ['beispiel-networks-server-2u-front.svg', srv]]) {
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(`${path.relative(ROOT, path.join(OUT, name)).split(path.sep).join('/')} ${Buffer.byteLength(data)} B`);
}
