// Drawn device rears of the rack view (engine/rack.mjs, "side": "rear"), generated from the ports of a device
// (engine/ports.mjs): vendor neutral, in the style and the colours of the drawn fronts (engine/fronts.mjs), also for
// devices whose front is an own or a library image (there is no rear image). Every drawn port is returned with its
// rectangle, so pages, exports and later cables find it. Device-local px: W wide, U px per rack unit.
//   drawSide(dev, side, W, U, k, opt) -> { face, ports, labels }   the picture of a device seen from the front or the rear
//   verticalPdus(...)                  -> the PDUs (0 U) at the rear posts
//   rearCabinet, rearCallouts, portKey  the parts of a rack seen from behind
// Every layout shrinks or rearranges until it fits its box: no port leaves its device or lies on another one.
import { STATUS, chassis, front } from './fronts.mjs';
import { GENERIC_COLOR } from './generic.mjs';
import { itemPorts, loadMax, portSocket, portSummary, wattText } from './ports.mjs';
import { wattsText } from './power.mjs';
import { tr } from './i18n.mjs';

const f2 = v => +v.toFixed(2);
const LIGHT = '#E6EDF5', DIM = '#A9B7C6';
export const FEED = { A: '#E5484D', B: '#3B82F6' };
// figures of power beside the racks and what is wrong or missing, on a dark and on a light background
const FIGURE = { dark: { watts: '#F7C548', warn: '#FF9F2E' }, light: { watts: '#A15C00', warn: '#C2410C' } };
export const figureColors = k => FIGURE[luma(k.col(k.pal.ink)) > 0.5 ? 'dark' : 'light'];
const luma = c => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return 0; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
// colours by kind of port; a light design draws its devices in mid grey, so a little stronger
const KIND = {
  dark: { lan: '#49C3F0', san: '#3CC98A', sas: '#F29A3A', mgmt: '#9AA6B5', power: '#8A94A3', outlet: '#8A94A3' },
  light: { lan: '#4A9FE3', san: '#4CB85F', sas: '#E8833A', mgmt: '#C3CCD6', power: '#8A94A3', outlet: '#8A94A3' },
};
export const portColors = k => KIND[luma(k.col(k.pal.frame)) > 0.6 ? 'light' : 'dark'];

// text width in px (condensed font, widths measured; "fw" of the design's font on top), never too small
const EM = s => { let w = 0; for (const c of String(s)) w += /[ijl.,:;·|'!]/.test(c) ? 0.25 : /[ ftr()\/I]/.test(c) ? 0.36 : c === '1' ? 0.4 : /[mwMW]/.test(c) ? 0.75 : /[A-ZÄÖÜ]/.test(c) ? 0.56 : 0.49; return w; };
export const textWidth = (s, px, fw = 1) => EM(s) * px * fw;

const portsOf = g => g.names.map(name => ({ name, group: g.group, kind: g.kind, speed: g.speed, type: g.type, socket: portSocket(g) }));
const SIZE = { qsfp: 0.62, sfp: 0.5, lc: 0.5, sas: 0.64, rj45: 0.38, c13: 0.62, c19: 0.84 };   // widths in U, at the standard port height
const shortName = g => { const r = /(\d+-\d+)$/.exec(g.group); return r && g.n > 1 ? r[1] : g.group.replace(/^[^.]*\./, ''); };

// ---------- drawing context of one device ----------
// X.put draws a port and records it, X.text a label (shrunk to its room, left out when it would be unreadable)
function context(W, H, U, k, opt, C) {
  const st = (c, w = 0.8, o = 1) => ` stroke="${k.col(c)}" stroke-width="${w}"${o < 1 ? ` stroke-opacity="${o}"` : ''}`;
  const X = { W, H, U, k, C, st, ports: [], labels: [], feeds: new Set(), marks: opt.show?.feeds !== false };   // marks: A / B on the power supplies
  const T = t => (opt.tr ? opt.tr(t) : t);
  X.T = T;
  X.text = (v, x, y, px, { color = DIM, anchor = 'start', weight = 500, maxW, min = 0.15 } = {}) => {
    let w = textWidth(v, px, k.fw);
    if (maxW != null && w > maxW) { px *= maxW / w; w = maxW; }
    if (px < min * U - 1e-6 || !v) return '';
    X.labels.push({ text: v, x: anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x, y: y - px * 0.5, w, h: px });
    return k.text(v, x, y, px, { color, anchor, weight });
  };
  // one port: its socket in (x, y, w, h), the colour of its kind as a bar at the lower edge (inside the rectangle)
  X.put = (p, x, y, w, h, { on, plain } = {}) => {
    const bar = plain || p.kind === 'power' || p.kind === 'outlet' ? 0 : Math.max(h * 0.17, 0.8), sh = bar ? h - bar - h * 0.04 : h;
    X.ports.push({ name: p.name, group: p.group, kind: p.kind, ...(p.speed ? { speed: p.speed } : {}), ...(p.type ? { type: p.type } : {}), x, y, w, h });
    let s = '';
    if (p.kind === 'power') s = k.rect(x, y, w, h, '#0A0D10', 1.5, st('#5A6672')) + k.rect(x + w * 0.12, y + h * 0.14, w * 0.76, h * 0.72, '#05070A', 1, st('#2E3742', 0.5)) + [0.3, 0.5, 0.7].map(a => k.rect(x + w * a - w * 0.025, y + h * 0.38, w * 0.05, h * 0.28, '#B8C4D2')).join('');
    else if (p.kind === 'outlet') s = k.rect(x, y, w, h, '#0A0D10', 1.2, st(on ?? '#4A5562', on ? 1.2 : 0.7)) + [[0.5, 0.2], [0.24, 0.55], [0.76, 0.55]].map(([a, b]) => k.rect(x + w * a - w * 0.045, y + h * b, w * 0.09, h * 0.24, '#6B7785')).join('');
    else if (p.socket === 'sas') s = k.rect(x, y, w, sh, '#05070A', 1, st('#6B7785')) + k.rect(x + w * 0.12, y + sh * 0.36, w * 0.76, sh * 0.24, '#5A6672', 0.5);
    else if (p.socket === 'lc' || p.kind === 'san') s = k.rect(x, y, w, sh, '#06100C', 1, st('#8A97A6')) + [0.12, 0.56].map(a => k.rect(x + w * a, y + sh * 0.22, w * 0.3, sh * 0.5, '#1C2A24', 1)).join('');
    else if (p.socket === 'qsfp' || p.socket === 'sfp') s = k.rect(x, y, w, sh, '#05070A', 1, st('#8A97A6')) + k.rect(x + w * 0.12, y + sh * 0.7, w * 0.76, sh * 0.14, '#2E3742');
    else s = k.rect(x, y, w, sh, '#06080B', 0.8, st('#46505C', 0.7)) + k.rect(x + w * 0.3, y + sh * 0.66, w * 0.4, sh * 0.22, '#2A323C');
    if (bar) s += k.rect(x, y + h - bar, w, bar, C[p.kind] ?? C.lan, 0.5);
    return opt.portTag ? `<g${opt.portTag(p)}>${s}</g>` : s;
  };
  X.fan = (cx, cy, r) => k.circ(cx, cy, r, '#07090C', st('#3A4450')) + [0.72, 0.46].map(q => k.circ(cx, cy, r * q, 'none', st('#2E3742', 0.8))).join('') + k.circ(cx, cy, r * 0.22, '#1E252E') +
    [0, 45, 90, 135].map(a => { const q = a * Math.PI / 180, dx = Math.cos(q) * r, dy = Math.sin(q) * r; return k.line(cx - dx, cy - dy, cx + dx, cy + dy, '#2E3742', 0.7); }).join('');
  X.vent = (x, y, w, h) => { const n = Math.max(1, Math.round(w / (0.16 * U))); return Array.from({ length: n }, (_, i) => k.rect(x + (i + 0.25) * w / n, y, w / n * 0.5, h, '#07090C', 1)).join(''); };
  // fans filling a box, in rows of one unit
  X.fans = (x, y, w, h, max = 6) => {
    const rows = Math.max(1, Math.round(h / U)), n = Math.min(max, Math.max(1, Math.floor(w / (0.95 * U)))), cw = w / n, ch = h / rows;
    let s = '';
    if (w < 0.6 * U || h < 0.4 * U) return s;
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) s += k.rect(x + i * cw + 1, y + r * ch + 1, cw - 2, ch - 2, '#1A2028', 1.5, st('#3A4450', 0.6)) + X.fan(x + (i + 0.5) * cw, y + (r + 0.5) * ch, Math.min(0.36 * U, cw * 0.4, ch * 0.4));
    return s;
  };
  return X;
}

// power supply module: inlet, fan, LED, feed mark (A red, B blue); (x, y, w, h) is the module
function psu(X, p, x, y, w, h, feed) {
  const { U, k, st } = X, tall = h > w * 1.1, iw = Math.min(0.6 * U, w * (tall ? 0.6 : 0.42)), ih = Math.min(0.44 * U, h * (tall ? 0.3 : 0.56));
  let s = k.rect(x, y, w, h, k.grad('#39434F', '#262E37'), 1.5, st('#4A5562', 0.7));
  if (!p) return k.rect(x, y, w, h, '#1A2028', 1.5, st('#3A4450', 0.6)) + X.vent(x + w * 0.12, y + h * 0.3, w * 0.76, h * 0.4);   // an empty bay
  const tag = Math.min(0.28 * U, w * 0.3, h * 0.34), gap = Math.min(0.12 * U, w * 0.08);
  if (tall) {
    const ix = x + (w - iw) / 2, iy = y + h - ih - Math.min(0.14 * U, h * 0.06), room = iy - y - tag - 0.16 * U, r = Math.min(w * 0.4, room * 0.46);
    if (r > 0.16 * U) s += X.fan(x + w / 2, y + tag + 0.1 * U + room / 2, r);
    s += X.put(p, ix, iy, iw, ih) + k.circ(x + 0.14 * U, y + 0.06 * U + tag / 2, 0.06 * U, '$ok') + mark(x + w - tag - 0.06 * U, y + 0.06 * U);
  } else {
    const ix = x + gap, iy = y + (h - ih) / 2, tx = ix + iw + Math.min(0.06 * U, w * 0.03), r = Math.min(h * 0.4, (x + w - tx - tag - 0.12 * U) / 2);
    s += X.put(p, ix, iy, iw, ih);
    if (r > 0.14 * U) s += X.fan(x + w - r - 0.07 * U, y + h / 2, r);
    s += k.circ(tx + tag / 2, y + Math.min(0.16 * U, h * 0.2), Math.min(0.06 * U, h * 0.08), '$ok') + mark(tx, y + h - tag - Math.min(0.08 * U, h * 0.1));
  }
  function mark(mx, my) {
    if (!feed || !X.marks) return '';
    X.labels.push({ text: feed, x: mx, y: my, w: tag, h: tag }); X.feeds.add(feed);
    return k.rect(mx, my, tag, tag, FEED[feed], 2) + k.text(feed, mx + tag / 2, my + tag * 0.52, tag * 0.84, { color: '#FFFFFF', anchor: 'middle', weight: 700 });
  }
  return s;
}
// power supplies in a box, rows x columns (filled column by column); size: the widest module
const FEEDS = ['A', 'B'];
function psus(X, list, x, y, w, h, rows, feed = i => FEEDS[i % 2]) {
  const n = list.length, cols = Math.ceil(n / rows), cw = w / Math.max(cols, 1), ch = h / rows, g = Math.min(0.06 * X.U, cw * 0.06, ch * 0.06);
  return list.map((p, i) => psu(X, p, x + Math.floor(i / rows) * cw + g / 2, y + (i % rows) * ch + g / 2, cw - g, ch - g, feed(i))).join('');
}

// port groups in a box, left to right in lines, each with its name beside (or below: o.below) it; smaller until it
// fits, then without names, at last as a plain grid. -> { svg, x: right end }
function flow(X, groups, b, o = {}) {
  const { U, k } = X, all = groups.flatMap(portsOf);
  if (!all.length || b.w <= 2 || b.h <= 2) return { svg: '', x: b.x };
  const hs = o.h ?? 0.33 * U, tries = [];
  if (o.label !== false) for (const s of [1, 0.92, 0.84, 0.76, 0.68]) tries.push([s, true]);
  for (const s of [1, 0.9, 0.75, 0.6, 0.5, 0.4, 0.3]) tries.push([s, false]);
  for (const [s, lab] of tries) {
    const px = 0.24 * U * Math.max(s, 0.75), ph = hs * s, lh = ph + (lab && o.below ? px * 1.15 : 0), gp = 0.06 * U, gg = 0.2 * U * s, items = [], texts = [];
    let x = 0, line = 0, right = 0;
    const wOf = p => SIZE[p.socket] * U * s * (p.kind === 'power' ? 1.3 : 1);
    for (const g of groups) {
      const ps = portsOf(g), t = lab ? shortName(g) : '', tw = t ? textWidth(t, px, k.fw) : 0, pw = wOf(ps[0]), row = ps.length * (pw + gp) - gp;
      const need = o.below ? Math.max(row, tw) : row + (t ? 0.07 * U + tw : 0);
      if (x > 0 && x + need > b.w) { line++; x = 0; }
      const gx = x, l0 = line;
      for (const p of ps) { if (x > 0 && x + pw > b.w + 1e-6) { line++; x = 0; } items.push({ p, x, line, w: pw }); x += pw + gp; right = Math.max(right, x - gp); }
      if (t && o.below) { texts.push({ t, x: gx, line, below: true }); x = Math.max(x, (line === l0 ? gx : 0) + tw + gp); }
      else if (t) { if (x - gp + 0.07 * U + tw > b.w) { line++; x = gp; } texts.push({ t, x: x - gp + 0.07 * U, line }); x += 0.07 * U + tw; }
      right = Math.max(right, x - gp);
      x += gg;
    }
    const gv = 0.07 * U * s, H = (line + 1) * lh + line * gv;
    if (right > b.w + 0.01 || items.some(i => i.w > b.w) || H > b.h + 0.01) continue;
    const y0 = b.y + (o.top ? 0 : (b.h - H) / 2);
    let svg = '';
    for (const i of items) svg += X.put(i.p, b.x + i.x, y0 + i.line * (lh + gv), i.w, ph);
    for (const t of texts) svg += X.text(t.t, b.x + t.x, y0 + t.line * (lh + gv) + (t.below ? ph + px * 0.62 : ph * 0.48), px, { color: o.color });
    return { svg, x: b.x + right };
  }
  return { svg: uniform(X, all, b), x: b.x + b.w };
}
// any number of ports as a grid of equal cells
function uniform(X, ps, b) {
  let best = null;
  for (let c = 1; c <= ps.length; c++) { const r = Math.ceil(ps.length / c), q = Math.min(b.w / c / 1.25, b.h / r); if (!best || q > best.q) best = { c, r, q }; }
  const cw = b.w / best.c, ch = b.h / best.r, w = Math.min(cw * 0.82, best.q * 1.5), h = Math.min(ch * 0.8, best.q);
  return ps.map((p, i) => X.put(p, b.x + (i % best.c) * cw + (cw - w) / 2, b.y + Math.floor(i / best.c) * ch + (ch - h) / 2, w, h)).join('');
}
// groups side by side as banks of rows (ports of a switch, outlets): column by column (odd above, even below) or row by
// row; o: rows, cell (height share), sub (columns per block), byRow, numbers (the port names below the sockets)
function banks(X, groups, b, { rows, sub = 0, byRow, cell = 0.82, numbers, end = 0.35, right } = {}) {
  const { U } = X, gs = groups.map(g => { const ps = portsOf(g); return { g, ps, cw: SIZE[ps[0].socket] * 1.16 }; });
  if (!gs.length || b.w <= 2 || b.h <= 2) return '';
  let R = rows, plan;
  for (; ; R++) {
    const list = gs.map(q => { const cols = Math.ceil(q.ps.length / R); return { ...q, cols, w: q.cw * (cols + (sub ? Math.floor((cols - 1) / sub) * 0.3 : 0)) }; });
    const W = list.reduce((a, q) => a + q.w, 0) + (list.length - 1) * end;
    plan = { list, W, s: Math.min(1, b.w / (W * U)) };
    if (plan.s >= 0.3 || R >= rows * 3 || b.h / R < 0.16 * U) break;
  }
  const s = plan.s, ch = b.h / R, num = numbers && ch > 0.75 * U && s > 0.55;
  let x = b.x + (right ? b.w - plan.W * U * s : 0), svg = '';
  for (const q of plan.list) {
    const cw = q.cw * U * s, w = cw / 1.16, h = Math.min(ch * cell * (num ? 0.8 : 1), w * 1.5, q.ps[0].kind === 'outlet' ? 0.6 * U : 0.42 * U);
    q.ps.forEach((p, i) => {
      const c = byRow ? i % q.cols : Math.floor(i / R), r = byRow ? Math.floor(i / q.cols) : i % R;
      const px = x + (c + (sub ? Math.floor(c / sub) * 0.3 : 0)) * cw, py = b.y + r * ch + (ch - h - (num ? 0.24 * U : 0)) / 2;
      svg += X.put(p, px, py, w, h);
      if (num) svg += X.text(p.name, px + w / 2, py + h + 0.16 * U, 0.22 * U, { color: LIGHT, anchor: 'middle', maxW: cw * 0.98, min: 0.12 });
    });
    x += (q.w + end) * U * s;
  }
  return svg;
}

// ---------- the rears ----------
// dev: the placed rack item, P: its resolved ports (itemPorts)
function rear(X, dev, P, opt) {
  const { W, H, U, k, st } = X, e = 0.5 * U, x0 = e, x1 = W - e, w = x1 - x0, tx = X.text;
  const groups = P.groups, isPsu = g => g.kind === 'power', pl = groups.filter(isPsu).flatMap(portsOf), io = groups.filter(g => !isPsu(g));
  const net = dev.draw === 'switch' || dev.draw === 'firewall', short = dev.draw === 'firewall' || dev.draw === 'patch';
  // chassis between the posts (no ears at the rear); a short device hangs at the front posts and is seen further back
  const inset = short ? 0.12 * U : -0.12 * U;
  const body = k.rect(0, 0, W, H, k.pal.interior) + k.rect(0, 0, W, H, '#000000', 0, ` opacity="${X.C === KIND.light ? 0.08 : 0.28}"`) +
    k.rect(x0 + inset, 0.03 * U, w - 2 * inset, H - 0.06 * U, k.grad(...k.pal.body), 1.5, st(short ? '#20262E' : '#3A4450', 0.8)) + k.rect(x0 + inset, 0.05 * U, w - 2 * inset, 1, '#ffffff', 0, ` opacity="${k.pal.shine}"`);
  const panel = (x, y, pw, ph, fill = '#1A2028') => k.rect(x, y, pw, ph, fill, 1.5, st('#4A5562', 0.7));
  const usbVga = (x, y, h, room) => {
    let o = '';
    if (room > 0.6 * U) for (let i = 0; i < 2; i++) o += k.rect(x + i * 0.23 * U, y + h * 0.1, 0.16 * U, h * 0.8, '#05070A', 1, st('#46505C', 0.6)) + k.rect(x + i * 0.23 * U + 0.05 * U, y + h * 0.2, 0.05 * U, h * 0.6, '#3B6FB5');
    if (room > 1.4 * U) { const vx = x + 0.5 * U; o += k.rect(vx, y, 0.66 * U, h, '#22406E', 3, st('#6B7785', 0.6)) + [0, 1, 2].map(r => [0, 1, 2, 3, 4].map(c => k.circ(vx + 0.1 * U + c * 0.11 * U, y + h * (0.25 + r * 0.25), 0.018 * U, '#0A0D10')).join('')).join(''); }
    return o;
  };
  let s = '';
  if (dev.draw === 'server') {
    const onboard = g => g.kind === 'mgmt' || /^(lom|ocp|mlom|onboard|eth|en|net|usb)\d*/i.test(g.group), base = io.filter(onboard), cards = io.filter(g => !onboard(g));
    const slots0 = new Map(), units = [];   // the cards: a group each, groups with the same slot together
    for (const g of cards) { if (g.slot && slots0.has(g.slot)) slots0.get(g.slot).push(g); else { const c = [g]; units.push(c); if (g.slot) slots0.set(g.slot, c); } }
    const n = pl.length, rows = dev.h === 1 ? 1 : Math.min(dev.h >= 4 && n > 4 ? 4 : 2, Math.max(1, n)), cols = Math.ceil(n / rows);
    const pw = Math.min(dev.h === 1 ? 1.6 * U : 2.2 * U, w * 0.46 / Math.max(cols, 1)), ph = dev.h === 1 ? 0.86 * U : 0.92 * U, pw0 = cols * pw, py = H - rows * ph - 0.07 * U;
    if (n) s += psus(X, pl, x1 - pw0 - 0.04 * U, py, pw0, rows * ph, rows);
    const aw = w - pw0 - 0.2 * U, bh = 0.38 * U, by = H - bh - 0.09 * U, sh = 0.4 * U, pitch = 0.435 * U;
    const most = Math.max(1, Math.floor((by - 0.06 * U) / pitch)), rowsS = Math.min(most, Math.max(dev.h === 1 ? 1 : 3, Math.ceil(units.length / 2)));
    const colsS = units.length > rowsS * 2 ? 3 : 2, slots = rowsS * colsS, sw = (aw - 0.08 * U * colsS) / colsS, per = Math.ceil(units.length / slots), sy = by - rowsS * pitch - 0.02 * U;
    for (let i = 0; i < slots; i++) {
      const c = Math.floor(i / rowsS), r = i % rowsS, x = x0 + 0.08 * U + c * (sw + 0.08 * U), y = sy + r * pitch, mine = units.slice(i * per, (i + 1) * per).flat();
      s += k.rect(x, y, sw, sh, '#151A21', 1, st('#46505C', 0.6));
      if (!mine.length) s += X.vent(x + 0.2 * U, y + sh * 0.28, sw - 0.5 * U, sh * 0.44) + k.circ(x + sw - 0.13 * U, y + sh / 2, 0.04 * U, '#5A6672');
      else if (mine.length > 1) s += flow(X, mine, { x: x + 0.1 * U, y: y + 0.03 * U, w: sw - 0.2 * U, h: sh - 0.06 * U }, { h: 0.3 * U, color: LIGHT }).svg;
      else {   // one card: its ports at the left, "nic1 · 25G" at the right edge
        const g = mine[0], px = 0.23 * U, list = [[g.group, g.speed ?? (g.kind === 'san' ? 'FC' : g.kind === 'sas' ? 'SAS' : g.type)].filter(Boolean).join(' · '), g.group];
        const pW = t => portsOf(g).length * (SIZE[portSocket(g)] * U + 0.06 * U) * t, t = list.find(v => pW(0.8) + textWidth(v, px, k.fw) + 0.35 * U <= sw), tw = t ? textWidth(t, px, k.fw) : 0;
        s += flow(X, mine, { x: x + 0.12 * U, y: y + 0.03 * U, w: sw - 0.24 * U - (t ? tw + 0.1 * U : 0), h: sh - 0.06 * U }, { h: 0.3 * U, label: false }).svg;
        if (t) s += tx(t, x + sw - 0.1 * U, y + sh / 2, px, { anchor: 'end', color: LIGHT });
      }
    }
    const ocp = base.filter(g => /^(ocp|mlom)/i.test(g.group)), other = base.filter(g => !ocp.includes(g));
    let bx = x0 + 0.14 * U;
    if (ocp.length) {   // the OCP module: a frame of its own around its ports
      const room = other.length ? aw * 0.62 : aw - 0.2 * U, k0 = X.labels.length, p0 = X.ports.length, r = flow(X, ocp, { x: bx + 0.06 * U, y: by + 0.03 * U, w: room, h: bh - 0.06 * U }, { h: 0.31 * U, color: LIGHT });
      const right = Math.max(r.x, ...X.labels.slice(k0).map(l => l.x + l.w), ...X.ports.slice(p0).map(p => p.x + p.w));
      s += k.rect(bx - 0.02 * U, by - 0.01 * U, right - bx + 0.1 * U, bh + 0.02 * U, '#151A21', 1, st('#46505C', 0.6)) + r.svg;
      bx = right + 0.2 * U;
    }
    const r = flow(X, other, { x: bx, y: by, w: x0 + aw - bx, h: bh }, { h: 0.31 * U });
    s += r.svg + usbVga(r.x + 0.16 * U, by + 0.04 * U, 0.27 * U, x0 + aw - r.x - 0.2 * U);
    const top = Math.min(sy, n ? py : sy) - 0.12 * U;
    if (top > 0.8 * U) for (let i = 0; i < 4; i++) s += X.fan(x0 + w * (0.14 + i * 0.24), 0.06 * U + top * 0.5, Math.min(0.78 * U, top * 0.42));
  } else if (net) {
    const l = Math.ceil(pl.length / 2), rows = Math.max(1, Math.min(dev.h, l || 1)), off = short ? 0.16 * U : 0, side = n => Math.min(1.75 * U * Math.ceil(n / rows), w * 0.3);
    const lw = l ? side(l) : 0, rw = pl.length > l ? side(pl.length - l) : 0, ph = Math.min(0.88 * U, (H - 0.12 * U) / rows) * rows, py = (H - ph) / 2;
    // left and right, so the first supply is A (left) and the second one B (right)
    if (l) s += psus(X, pl.filter((_, i) => i % 2 === 0), x0 + 0.06 * U + off, py, lw, ph, rows, () => 'A');
    if (rw) s += psus(X, pl.filter((_, i) => i % 2 === 1), x1 - rw - 0.06 * U - off, py, rw, ph, rows, () => 'B');
    const mx = x0 + off + lw + 0.22 * U, mw = x1 - off - rw - 0.22 * U - mx;
    const r = flow(X, io, { x: mx, y: 0.12 * U, w: io.reduce((a, g) => a + g.n, 0) > 4 ? mw * 0.6 : mw * 0.42, h: H - 0.24 * U }), fx = io.length ? r.x + 0.2 * U : mx;
    s += r.svg + X.fans(fx, 0.1 * U, mx + mw - fx, H - 0.2 * U);
  } else if (dev.draw === 'storage') {
    const l = Math.ceil(pl.length / 2), rows = Math.max(1, Math.min(Math.floor(dev.h / 2) || 1, l || 1)), one = dev.h === 1;
    const side = n => (one ? Math.min(1.5 * U * n, w * 0.26) : Math.min(1.5 * U * Math.ceil(n / rows), w * 0.26));
    const lw = l ? side(l) : 0, rw = pl.length > l ? side(pl.length - l) : 0, ph = Math.min(2 * U * rows, H) - 0.16 * U, py = (H - ph) / 2;
    if (l) s += psus(X, pl.filter((_, i) => i % 2 === 0), x0 + 0.02 * U, py, lw, ph, rows, () => 'A');
    if (rw) s += psus(X, pl.filter((_, i) => i % 2 === 1), x1 - rw - 0.02 * U, py, rw, ph, rows, () => 'B');
    const ctl = new Map();   // controllers: the part of the group name before the dot
    for (const g of io) { const c = /^([^.]+)\./.exec(g.group)?.[1] ?? ''; if (!ctl.has(c)) ctl.set(c, []); ctl.get(c).push(g); }
    // (more controllers than there is room for panels: one panel with everything)
    const list = (one ? 1 : Math.max(2, dev.h)) * 4 < ctl.size ? [['', io]] : [...ctl], n = Math.max(1, list.length), cr = one ? 1 : Math.min(Math.max(2, dev.h), n), cc = Math.ceil(n / cr), cx = x0 + lw + 0.1 * U, cw = (w - lw - rw - 0.2 * U) / cc, ch = (H - 0.14 * U) / Math.min(cr, n);
    list.forEach(([c, gs], i) => {
      const x = cx + Math.floor(i / cr) * cw, y = 0.07 * U + (i % cr) * ch, pw = cw - 0.06 * U, ph2 = ch - 0.06 * U, tall = ph2 > 0.62 * U, lw2 = c ? 0.36 * U : 0;
      s += panel(x, y, pw, ph2);
      if (c) { s += k.rect(x + 0.06 * U, y + ph2 / 2 - Math.min(0.24 * U, ph2 * 0.36), 0.3 * U, Math.min(0.48 * U, ph2 * 0.72), '#2E3742', 2) + tx(c.toUpperCase(), x + 0.21 * U, y + ph2 / 2, Math.min(0.3 * U, ph2 * 0.5), { color: LIGHT, anchor: 'middle', weight: 700, maxW: 0.28 * U, min: 0.1 }); }
      const handle = pw > 3 * U && tall ? 0.28 * U : 0;
      if (handle) s += k.rect(x + pw - 0.22 * U, y + 0.12 * U, 0.1 * U, ph2 - 0.24 * U, '#39434F', 2);
      s += flow(X, gs, { x: x + lw2 + 0.14 * U, y: y + 0.07 * U, w: pw - lw2 - 0.22 * U - handle, h: ph2 - 0.14 * U }, { h: 0.36 * U, below: tall }).svg;
    });
    if (!list.length) s += panel(cx, 0.07 * U, cw - 0.06 * U, H - 0.14 * U) + X.vent(cx + 0.3 * U, H * 0.3, cw - 0.7 * U, H * 0.4);
  } else if (dev.draw === 'patch') {
    const n = io.reduce((a, g) => a + g.n, 0), rows = Math.max(1, Math.min(Math.round(dev.h), n)), all = io.flatMap(portsOf), cols = Math.ceil(n / rows), bw = w - 0.8 * U, cw = bw / (cols + Math.floor((cols - 1) / 6) * 0.4 || 1);
    all.forEach((p, i) => {
      const c = i % cols, r = Math.floor(i / cols), cell = cw * 0.8, x = x0 + 0.4 * U + (c + Math.floor(c / 6) * 0.4) * cw + (cw - Math.min(cell, 0.5 * U)) / 2, y = r * U + 0.14 * U, pw = Math.min(cell, 0.5 * U);
      s += k.rect(x + pw * 0.34, y + 0.3 * U, pw * 0.32, 0.36 * U, '#8A97A6', 0.5, ' opacity="0.55"') + X.put(p, x, y, pw, 0.36 * U, { plain: true });
    });
    for (let r = 0; r < rows; r++) s += k.rect(x0 + 0.25 * U, r * U + 0.68 * U, w - 0.5 * U, 0.12 * U, '#39434F', 2);
  } else if (dev.draw === 'ups') {
    const fr = Math.min(0.68 * U, H * 0.36), ih = (H - 0.3 * U) / 2, outs = io.filter(g => g.kind === 'outlet'), rest = io.filter(g => g.kind !== 'outlet'), ix = x0 + 2 * fr + 0.5 * U;
    const inlet = groups.filter(isPsu).filter(g => !/psu/i.test(g.group)), sup = groups.filter(isPsu).filter(g => /psu/i.test(g.group));
    s += X.fan(x0 + 0.22 * U + fr, H / 2, fr) + panel(ix, 0.1 * U, 1.6 * U, ih, '#151A21');
    if (inlet.length) s += flow(X, inlet, { x: ix + 0.08 * U, y: 0.12 * U, w: 1.44 * U, h: ih - 0.04 * U }, { h: 0.42 * U }).svg;
    else s += tx(X.T('INPUT'), ix + 0.8 * U, 0.1 * U + ih / 2, 0.26 * U, { anchor: 'middle', maxW: 1.4 * U });
    s += panel(ix, 0.2 * U + ih, 1.6 * U, ih, '#151A21') + flow(X, [...rest, ...sup], { x: ix + 0.08 * U, y: 0.22 * U + ih, w: 1.44 * U, h: ih - 0.04 * U }).svg;
    const bw = 1.5 * U, ox = ix + 1.85 * U, rows = Math.max(1, Math.round(dev.h));
    s += banks(X, outs, { x: ox, y: 0.06 * U, w: x1 - bw - 0.25 * U - ox, h: H - 0.12 * U }, { rows, byRow: true, cell: 0.72 });
    s += panel(x1 - bw - 0.08 * U, 0.12 * U, bw, H - 0.24 * U, '#151A21') + tx(X.T('BATTERY'), x1 - bw / 2 - 0.08 * U, 0.12 * U + Math.min(0.3 * U, H * 0.16), 0.24 * U, { anchor: 'middle', maxW: bw - 0.2 * U });
    if (H > 1.4 * U) s += k.rect(x1 - bw / 2 - 0.48 * U, 0.68 * U, 0.8 * U, Math.min(0.7 * U, H - 0.95 * U), '#05070A', 3, st('#E8B84A', 0.8));
  } else if (dev.draw === 'tape') {
    const n = pl.length, rows = Math.max(1, Math.min(dev.h, n)), pw = n ? Math.min(2 * U, w * 0.4) : 0, ph = Math.min(0.92 * U, (H - 0.14 * U) / rows) * rows;
    if (n) s += psus(X, pl, x1 - pw - 0.04 * U, H - ph - 0.07 * U, pw, ph, rows);
    if (H - ph > 1.2 * U && n) s += X.fan(x1 - pw / 2 - 0.04 * U, (H - ph) / 2, Math.min(0.7 * U, (H - ph) * 0.38));
    const aw = w - pw - 0.2 * U, bh = Math.max(0.5 * U, Math.min(0.9 * U, H * 0.5)), by = dev.h >= 2 ? H - bh - 0.1 * U : 0.08 * U;
    s += panel(x0 + 0.06 * U, by, aw, dev.h >= 2 ? bh : H - 0.16 * U) + flow(X, io, { x: x0 + 0.2 * U, y: by + 0.05 * U, w: aw - 0.28 * U, h: (dev.h >= 2 ? bh : H - 0.16 * U) - 0.1 * U }).svg;
    for (let y = 0.1 * U; y + 0.8 * U < by; y += 0.9 * U) for (let i = 0; i < 2; i++) s += panel(x0 + 0.06 * U + i * aw / 2, y, aw / 2 - 0.08 * U, 0.82 * U) + X.vent(x0 + 0.3 * U + i * aw / 2, y + 0.26 * U, aw / 2 - 0.9 * U, 0.3 * U) + k.rect(x0 + (i + 1) * aw / 2 - 0.28 * U, y + 0.16 * U, 0.12 * U, 0.5 * U, '#39434F', 2);   // drive sleds
  } else if (dev.draw === 'pdu') {   // the back of a horizontal PDU: a plain box with its feed
    s += k.rect(x0 + 0.5 * U, H / 2 - 0.2 * U, 0.4 * U, 0.4 * U, FEED[dev.feed] ?? '#8A94A3', 2) + (dev.feed ? tx(dev.feed, x0 + 0.7 * U, H / 2, 0.32 * U, { color: '#FFFFFF', anchor: 'middle', weight: 700 }) : '');
  } else {   // generic component: colour bar, ports, power supplies
    const n = pl.length, rows = Math.max(1, Math.min(dev.h, n)), pw = n ? Math.min(1.7 * U * Math.ceil(n / rows), w * 0.45) : 0, ph = Math.min(0.88 * U, (H - 0.12 * U) / rows) * rows, ax = x0 + 0.4 * U, aw = w - pw - 0.6 * U;
    if (dev.draw === 'generic') s += k.rect(x0 + 0.1 * U, 0.18 * U, 0.14 * U, H - 0.36 * U, dev.color ?? GENERIC_COLOR, 0.05 * U);
    if (n) s += psus(X, pl, x1 - pw - 0.04 * U, (H - ph) / 2, pw, ph, rows);
    const r = flow(X, io, { x: ax, y: 0.1 * U, w: aw, h: H - 0.2 * U });
    s += r.svg;
    if (ax + aw - r.x > 1.4 * U) s += X.vent(r.x + (io.length ? 0.4 * U : 0.1 * U), H / 2 - 0.22 * U, ax + aw - r.x - (io.length ? 0.6 * U : 0.3 * U), 0.44 * U);
  }
  return { body, svg: s };
}

// the port side of a switch, router or firewall, from its ports (engine/fronts.mjs draws it from the device type)
function portSide(X, dev, P, opt, psuHere) {
  const { W, H, U, k } = X, x0 = 0.7 * U, x1 = W - x0, status = STATUS[dev.status] ?? dev.status ?? STATUS.active;
  let x = x0 + 0.1 * U, s = '';
  const data = P.filter(g => g.kind !== 'mgmt' && g.kind !== 'power'), mg = P.filter(g => g.kind === 'mgmt'), pl = psuHere ? P.filter(g => g.kind === 'power').flatMap(portsOf) : [];
  s += [0, 1].map(i => k.circ(x + 0.08 * U, (0.36 + i * 0.28) * U, 0.07 * U, i ? '#8A94A3' : status)).join('');
  x += 0.34 * U;
  if (dev.badge) { s += opt.iso.face([x, H * 0.22], [1, 0], [0, 1], 1.7 * U, H * 0.56, { fill: '#0E1318', ...dev.badge }); x += 1.85 * U; }
  if (mg.length) { const n = mg.reduce((a, g) => a + g.n, 0), w = Math.min(Math.ceil(n / (2 * dev.h)) * 0.44 * U + 0.02 * U, 1.8 * U); s += flow(X, mg, { x, y: 0.1 * U, w, h: H - 0.2 * U }, { label: false, h: 0.32 * U }).svg; x += w + 0.12 * U; }
  let r = x1;
  if (pl.length) { const w = Math.min(1.5 * U * Math.ceil(pl.length / dev.h), W * 0.3); s += psus(X, pl, x1 - w, 0.07 * U, w, H - 0.14 * U, Math.min(dev.h, pl.length)); r = x1 - w - 0.15 * U; }
  const n = data.reduce((a, g) => a + g.n, 0);
  return s + banks(X, data, { x, y: 0.1 * U, w: r - x, h: H - 0.2 * U }, { rows: n <= 4 ? 1 : 2 * Math.max(1, Math.round(dev.h)), sub: 4, right: false });
}
// the outlet side of a horizontal PDU
function outletSide(X, dev, P) {
  const { W, H, U, k, st } = X, x0 = 0.65 * U, col = FEED[dev.feed] ?? '#8A94A3', outs = P.groups.filter(g => g.kind === 'outlet'), rest = P.groups.filter(g => g.kind !== 'outlet');
  let s = k.rect(x0, 0.14 * U, 0.62 * U, H - 0.28 * U, col, 2) + (dev.feed ? X.text(dev.feed, x0 + 0.31 * U, H / 2, 0.44 * U, { color: '#FFFFFF', anchor: 'middle', weight: 700 }) : '');
  let x = x0 + 0.78 * U;
  s += k.rect(x, H / 2 - 0.28 * U, 0.8 * U, 0.56 * U, '#071820', 2, st('$cyan', 0.8, 0.6)) + [0.3, 0.55].map((a, i) => k.rect(x + 0.14 * U, H / 2 - 0.28 * U + a * 0.56 * U, (i ? 0.34 : 0.5) * U, 0.06 * U, '$cyan', 0, i ? ' opacity="0.45"' : '')).join('');
  x += 0.98 * U;
  if (rest.length) { const w = Math.min(rest.reduce((a, g) => a + g.n, 0) * 0.95 * U, 2.2 * U); s += flow(X, rest, { x, y: 0.1 * U, w, h: H - 0.2 * U }).svg; x += w + 0.1 * U; }
  return s + banks(X, outs, { x, y: 0.04 * U, w: W - 0.6 * U - x, h: H - 0.08 * U }, { rows: Math.max(1, Math.round(dev.h)), byRow: true, cell: 0.72, numbers: true, end: 0.2 });
}

// a device seen from one side of the rack. Without ports, a "mount" and not a PDU the front is the drawn front, untouched.
//   -> { face (spec for iso.face), ports: [{ name, group, kind, speed?, type?, x, y, w, h }], labels, given, assumed, groups }
export function drawSide(dev, side, W, U, k, opt) {
  const net = dev.draw === 'switch' || dev.draw === 'firewall', pdu = dev.draw === 'pdu', plain = dev.draw === 'blank' || dev.draw === 'cable';
  if (dev.mount != null && !['front', 'rear'].includes(dev.mount)) throw new Error(`rack item "${dev.label ?? dev.use}": "mount" is "front" or "rear", not ${JSON.stringify(dev.mount)}`);
  // a PDU without "mount" has its outlets at the rear; everything else its front at the front of the rack
  const turned = (dev.mount ?? (pdu ? 'rear' : 'front')) === 'rear', own = (side === 'rear') !== turned ? 'rear' : 'front', given = dev.io != null;
  const H = dev.h * U, X = context(W, H, U, k, opt, portColors(k)), none = { ports: [], labels: [], feeds: new Set() };
  if (plain) return { face: side === 'front' ? front(dev, W, U, k, opt) : { fill: k.pal.interior, svg: panelBack(dev, W, U, k, X) }, ...none, groups: [] };
  const P = itemPorts(dev), info = { given: P.given, assumed: P.assumed, groups: P.groups };
  if (own === 'front' && !pdu) {
    // the drawn front (or the front image); a switch with given ports shows exactly these
    if (!net || dev.photo || opt.labels === 'plate' && side === 'front' || (!given && side === 'front') || opt.fronts?.style === 'bold' && side === 'front') return { face: front(dev, W, U, k, side === 'front' ? opt : { ...opt, labels: 'side' }), ...none, ...info };
    // management ports: at the rear of the rack, whichever way round the device is, unless the group says its side
    const mine = P.groups.filter(g => (g.own ? g.face === 'front' : g.kind === 'mgmt' ? side === 'rear' : g.face === 'front'));
    const s = portSide(X, dev, mine, opt, mine.some(g => g.kind === 'power'));
    return { face: { fill: '#13171C', svg: chassis(k, W, H, U) + pale(s, P) }, ports: X.ports, labels: X.labels, feeds: X.feeds, ...info };
  }
  if (own === 'front' && pdu) return { face: { fill: '#13171C', svg: chassis(k, W, H, U) + pale(outletSide(X, dev, P), P) }, ports: X.ports, labels: X.labels, feeds: X.feeds, ...info };
  if (pdu && side === 'front') return { face: front({ ...dev, draw: 'blank', photo: null }, W, U, k, opt), ...none, ...info };
  const mine = { groups: dev.draw === 'patch' ? P.groups : P.groups.filter(g => (g.own ? g.face === 'rear' : net && g.kind === 'mgmt' ? side === 'rear' : g.face === 'rear')) };
  const r = rear(X, dev, mine, opt);
  return { face: { fill: k.pal.interior, svg: r.body + pale(r.svg, P) }, ports: X.ports, labels: X.labels, feeds: X.feeds, ...info };
}
// presets: drawn pale
const pale = (svg, P) => (P.assumed && svg ? `<g opacity="0.5">${svg}</g>` : svg);
// a blanking panel or a cable bracket from behind: between the front posts, further back, with its folded edges
function panelBack(dev, W, U, k, X) {
  const H = dev.h * U, e = 0.62 * U, dark = X.C === KIND.dark;
  let s = k.rect(0, 0, W, H, k.pal.interior) + k.rect(0, 0, W, H, '#000000', 0, ` opacity="${dark ? 0.25 : 0.05}"`);
  s += k.rect(e, 0.06 * U, W - 2 * e, H - 0.12 * U, k.grad(...k.pal.blank), 1, dark ? X.st('#20262E', 0.6) : X.st('$edge', 0.6, 0.25)) + k.rect(e, 0.06 * U, W - 2 * e, H - 0.12 * U, '#000000', 1, ` opacity="${dark ? 0.3 : 0.06}"`);
  if (dev.draw === 'blank') for (const y of [0.16 * U, H - 0.2 * U]) s += k.rect(e + 0.1 * U, y, W - 2 * e - 0.2 * U, 0.05 * U, '#000000', 0, ` opacity="${dark ? 0.35 : 0.08}"`);
  else s += k.rect(e + 0.4 * U, H * 0.36, W - 2 * e - 0.8 * U, H * 0.28, '#05070A', H * 0.14, ` opacity="${dark ? 0.7 : 0.35}"`);
  return s;
}

// ---------- the rack from behind ----------
// room for vertical PDUs at both sides, in U (0: none, the cabinet of today)
export const PDU_BAY = 1.75;
// what only a wide cabinet has: the open side bays
export function rearCabinet(rack, g, U, k) {
  if (!g.bay) return '';
  const C = k.pal, f = g.f - g.bay, h = rack.units * U + 2 * g.m;
  return [f, g.W - f - g.bay].map(x => k.rect(x, g.cap, g.bay, h - 0.8, C.interior)).join('');
}
// the vertical PDUs of a rack, feed A at the left post, B at the right one (seen from behind), several of one feed one
// above the other -> [{ pdu, svg, x, y, w, h, ports, labels, assumed, groups }] in px of the cabinet
export function verticalPdus(list, rack, g, U, k, opt) {
  const out = [];
  for (const feed of FEEDS) {
    const mine = list.filter(p => p.feed === feed), ih = rack.units * U, slot = ih / Math.max(1, mine.length);
    mine.forEach((p, i) => {
      const dev = { ...p, use: 'pdu', draw: 'pdu', h: 0 }, P = itemPorts(dev), outs = P.groups.filter(q => q.kind === 'outlet').flatMap(portsOf), rest = P.groups.filter(q => q.kind !== 'outlet');
      const col = FEED[feed], w = 1.35 * U, x = feed === 'A' ? g.f - g.bay + (g.bay - w) / 2 : g.W - g.f + (g.bay - w) / 2;
      const restN = rest.reduce((a, q) => a + q.n, 0), head = Math.min(2.3 * U, slot * 0.3), tail = restN ? Math.min(slot * 0.15, 0.15 * U + Math.ceil(restN / 2) * 0.46 * U) : 0, m = Math.min(0.15 * U, slot * 0.05), room0 = slot - 4 * m - head - tail;
      let cols = 1;
      while (cols < 3 && room0 / Math.ceil(outs.length / cols) < 0.45 * U) cols++;
      const n = Math.max(1, Math.ceil(outs.length / cols)), bank = Math.max(1, Math.floor((n - 1) / 8)), pitch = Math.min(0.95 * U, room0 / (n + bank * 0.35)), h = p.assume === false && !outs.length ? Math.min(slot - 2 * m, slot * 0.86) : Math.min(slot - 2 * m, head + tail + 2 * m + pitch * (n + bank * 0.35));   // outlets not given: a plain bar
      const y = g.top(rack.units) + i * slot + (slot - h) / 2, X = context(w, h, U, k, { ...opt, ...(opt.portTagOf ? { portTag: opt.portTagOf(p) } : {}) }, portColors(k));
      const hh = Math.min(1.1 * U, head * 0.5);
      let s = k.rect(0, 0, w, h, k.grad('#2A323C', '#1A2028'), 3, ` stroke="${col}" stroke-width="1.6"`) + k.rect(0, 0, w, hh, col, 3) + k.text(feed, w / 2, hh * 0.52, hh * 0.66, { color: '#FFFFFF', anchor: 'middle', weight: 700 });
      X.labels.push({ text: feed, x: w * 0.3, y: hh * 0.2, w: w * 0.4, h: hh * 0.6 });
      if (head > 1.6 * U) s += k.rect(w * 0.12, hh + 0.15 * U, w * 0.76, head - hh - 0.35 * U, '#071820', 2, X.st('$cyan', 0.8, 0.6)) + [0.22, 0.46, 0.7].map((a, j) => k.rect(w * 0.22, hh + 0.15 * U + (head - hh - 0.35 * U) * a, w * [0.5, 0.36, 0.44][j], 0.07 * U, '$cyan', 0, j ? ' opacity="0.45"' : '')).join('');
      let c = '';
      outs.forEach((o, j) => {
        const cI = Math.floor(j / n), r = j % n, cy = h - m - tail - (r + 0.5 + Math.min(bank, Math.floor(r / 8)) * 0.35) * pitch, oh = Math.min(0.52 * U, pitch * 0.8);
        if (cols === 1) {
          const ow = w * (o.socket === 'c19' ? 0.6 : 0.46), ox = feed === 'A' ? w * 0.94 - ow : w * 0.06, lx = feed === 'A' ? w * 0.18 : w * 0.82;
          c += X.put(o, ox, cy - oh / 2, ow, oh) + X.text(o.name, lx, cy, Math.min(0.27 * U, pitch * 0.5), { color: DIM, anchor: 'middle', maxW: w * 0.27, min: 0.14 });
        } else { const cw = w * 0.92 / cols, ow = Math.min(cw * 0.8, oh * 1.3); c += X.put(o, w * 0.04 + cI * cw + (cw - ow) / 2, cy - oh / 2, ow, oh); }
      });
      if (restN) c += flow(X, rest, { x: w * 0.06, y: h - tail, w: w * 0.88, h: tail * 0.85 }, { h: 0.3 * U }).svg;
      s += pale(c, P);
      out.push({ pdu: p, svg: `<g transform="translate(${f2(x)} ${f2(y)})">${s}</g>`, x, y, w, h, ports: X.ports.map(q => ({ ...q, x: q.x + x, y: q.y + y })), labels: X.labels.map(l => ({ ...l, x: l.x + x, y: l.y + y })), assumed: P.assumed, groups: P.groups });
    });
  }
  return out;
}
// what stands beside a device seen from behind: its ports ("assumed: …" for a preset), else its sub; a PDU also its
// maximum load
export function rearText(d, opt) {
  const T = t => (opt.tr ? opt.tr(t) : t), sum = portSummary(d.groups ?? [], { max: opt.portsMax ?? 6, more: T('+ {0} more'), inlet: T('in: {0}') }), load = loadText(d.dev ?? { ...d.pdu, draw: 'pdu' }, opt);
  return d.given ? [sum, load].filter(Boolean).join(' · ') || null : [load, sum ? `${T('assumed')}: ${sum}` : load ? null : d.dev?.sub ?? null].filter(Boolean).join(' · ') || null;
}
// "max 7.4 kW" of a PDU that says it (a UPS: only beside the consumption of the devices, "rackShow": { "watts": true })
export function loadText(dev, opt) {
  const w = dev?.draw === 'pdu' || dev?.draw === 'ups' && opt.show?.watts ? loadMax(dev.power, `PDU "${dev.label ?? dev.id ?? ''}"`) : null;
  return w ? tr(opt.lang)('max {0}', wattText(w, opt.lang)) : null;
}
// the consumption of a device ("620 / 980 W"), when the picture shows it
export const wattsBeside = (dev, opt) => (opt.show?.watts ? wattsText(dev.watts, opt.lang) : null);
// the line of the vertical PDUs of one feed -> [[names, what they are]]: equal ones once, different ones each with its
// own text when an inlet or a maximum load is given, else only their names
export function feedTexts(l, opt) {
  const key = p => JSON.stringify([p.groups.map(q => [q.n, q.type]), p.pdu.power?.max]), nm = p => p.pdu.label ?? p.pdu.id, sub = p => rearText({ ...p, given: !p.assumed }, opt);
  if (l.length === 1 || new Set(l.map(key)).size === 1) return [[l.map(nm).join(', '), sub(l[0])]];
  return l.some(p => p.pdu.power?.max || p.groups.some(q => q.kind === 'power' && q.type)) ? l.map(p => [nm(p), sub(p)]) : [[l.map(nm).join(', '), null]];
}
// names and port summaries beside the rack: pushed apart without leaving the rack's height (smaller when they are too
// many), the vertical PDUs above the first device. list: [{ dev, given, assumed, groups }], pdus: verticalPdus()
export function rearCallouts(list, pdus, g, U, k, X, Y, opt) {
  const rows = list.filter(d => d.dev.label).map(d => ({ d, cy: Y + g.top(d.dev.u + d.dev.h - 1) + d.dev.h * U / 2 })).sort((a, b) => a.cy - b.cy), L = k.pal.callout;
  const xs = X + (g.bay ? g.W : g.px + g.P), xc = X + g.W + 0.5 * U, xt = xc + 0.9 * U, labels = [];
  let s = '', w = 0;
  const taken = [];   // the heights of the lines, for a box in a gap between them
  const text = (v, x, y, px, o) => { const t = textWidth(v, px, k.fw); labels.push({ text: v, x, y: y - px / 2, w: t, h: px }); w = Math.max(w, x + t - X - g.W); return k.text(v, x, y, px, o); };
  // PDUs: one line per feed in the height of the cap
  const feeds = FEEDS.map(f => pdus.filter(p => p.pdu.feed === f)).filter(l => l.length);
  feeds.forEach((l, i) => {
    const y = Y + (0.42 + i * 0.92) * U;
    let x = xt + 0.45 * U;
    taken.push([y - 0.3 * U, y + 0.3 * U]);
    s += k.rect(xt - 0.02 * U, y - 0.17 * U, 0.34 * U, 0.34 * U, FEED[l[0].pdu.feed], 2);
    for (const [nm, sub] of feedTexts(l, opt)) {
      s += text(nm, x, y, 0.5 * U, { weight: 700 }); x = x + textWidth(nm, 0.5 * U, k.fw) + 0.3 * U;
      if (sub) { s += text(sub, x, y, 0.42 * U, { color: k.pal.muted, weight: 500 }); x += textWidth(sub, 0.42 * U, k.fw) + 0.6 * U; }
    }
  });
  const top = Y + (feeds.length ? (0.42 + feeds.length * 0.92) * U : 0.4 * U), bottom = Y + g.H - 0.4 * U, step = Math.min(0.95 * U, (bottom - top) / Math.max(1, rows.length - 1)), q = Math.min(1, step / (0.95 * U));
  rows.forEach((r, i) => { r.y = Math.max(r.cy, i ? rows[i - 1].y + step : top); });
  for (let i = rows.length - 1; i >= 0; i--) rows[i].y = Math.min(rows[i].y, i === rows.length - 1 ? bottom : rows[i + 1].y - step);
  for (const { d, cy, y } of rows) {
    const nm = String(d.dev.label), sub = rearText(d, opt), fig = wattsBeside(d.dev, opt), col = STATUS[d.dev.status] ?? d.dev.status ?? STATUS.active;
    s += k.line(xs, cy, xc, cy, L, 1, ' opacity="0.6"') + k.line(xc, cy, xc + 0.45 * U, y, L, 1, ' opacity="0.6"') + k.line(xc + 0.45 * U, y, xt - 0.1 * U, y, L, 1, ' opacity="0.6"') + k.circ(xs, cy, 2.2, L) + k.circ(xt + 0.15 * U, y, 0.13 * U, col);
    s += text(nm, xt + 0.42 * U, y, 0.52 * U * q, { weight: 700 });
    let x = xt + 0.42 * U + textWidth(nm, 0.52 * U * q, k.fw) + 0.3 * U;
    if (sub) { s += text(sub, x, y, 0.42 * U * q, { color: k.pal.muted, weight: 500, ...(d.assumed ? { opacity: 0.75 } : {}) }); x += textWidth(sub, 0.42 * U * q, k.fw) + 0.35 * U; }
    if (fig) s += text(fig, x, y, 0.5 * U * q, { color: figureColors(k).watts, weight: 700 });
    taken.push([y - 0.32 * U * q, y + 0.32 * U * q]);
  }
  return { svg: s, w: labels.length ? w : 0, labels, taken };
}
// ---------- the box with the totals of a rack ----------
// lines: loadLines() of engine/power.mjs, wrapped at " · " (then between words) to maxW, a word that is still too long gets
// smaller -> { w, h, at(x, y) -> { svg, texts: [{ text, x, y, size, color, bold }], rules: [y] } }
const BOX = { head: [0.44, 0.74], big: [0.92, 1.06], strong: [0.54, 0.72], text: [0.5, 0.68], warn: [0.5, 0.68], note: [0.44, 0.62], rule: [0, 0.5] };
export function totalsBox(lines, maxW, U, k) {
  const pad = 0.6 * U, room = maxW - 2 * pad, fig = figureColors(k), out = [], bold = kind => kind === 'big' || kind === 'strong' || kind === 'warn';
  const width = (t, px, kind) => textWidth(t, px, k.fw) * (bold(kind) ? 1.06 : 1);
  for (const l of lines) {
    const [size, pitch] = BOX[l.kind], px = size * U, parts = [];
    if (l.kind === 'rule') { out.push({ kind: 'rule', pitch }); continue; }
    if (width(l.text, px, l.kind) <= room) parts.push(l.text);
    else {
      let cur = '';
      const put = (t, sep) => { const all = cur ? cur + sep + t : t; if (width(all, px, l.kind) <= room) { cur = all; return true; } return false; };
      for (const t of l.text.split(' · ')) {
        if (put(t, ' · ')) continue;
        if (cur) { parts.push(cur); cur = ''; }
        if (put(t, '')) continue;
        for (const w of t.split(' ')) { if (put(w, ' ')) continue; if (cur) parts.push(cur); cur = w; }
      }
      if (cur) parts.push(cur);
    }
    for (const t of parts) { const tw = width(t, px, l.kind), q = Math.min(1, room / tw); out.push({ kind: l.kind, text: t, px: px * q, w: tw * q, pitch }); }
  }
  const w = Math.min(maxW, Math.max(6 * U, ...out.map(o => (o.w ?? 0) + 2 * pad))), h = out.reduce((a, o) => a + o.pitch * U, 0) + 1.6 * pad;
  const COLOR = { head: k.pal.muted, big: fig.watts, strong: k.pal.ink, text: k.pal.ink, warn: fig.warn, note: k.pal.muted };
  return { w, h, at: (x, y) => {
    let s = k.rect(x, y, w, h, '$surface', 0.35 * U, ` stroke="${k.col('$edge')}" stroke-opacity="0.28" stroke-width="1"`), cy = y + 0.8 * pad;
    const texts = [], rules = [];
    for (const o of out) {
      const m = cy + o.pitch * U / 2;
      if (o.kind === 'rule') { s += k.line(x + pad, m, x + w - pad, m, '$edge', 1, ' opacity="0.28"'); rules.push(m); }
      else { s += k.text(o.text, x + pad, m, o.px, { color: COLOR[o.kind], weight: bold(o.kind) ? 700 : 500 }); texts.push({ text: o.text, x: x + pad, y: m, w: o.w, size: o.px, color: k.col(COLOR[o.kind]), bold: bold(o.kind) }); }
      cy += o.pitch * U;
    }
    return { svg: s, texts, rules };
  } };
}
// the largest free gap of a column of lines (taken: [[top, bottom]]) between top and bottom where a box of height h fits
// -> its y, or null
export function gapFor(taken, h, top, bottom, m) {
  let at = top, best = null;
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0] || p[1] - q[1]).concat([[bottom, bottom]])) {
    if (a - at > (best?.size ?? 0) + 1e-6) best = { at, size: a - at };
    at = Math.max(at, b);
  }
  return best && best.size >= h + 2 * m - 1e-6 ? best.at + (best.size - h) / 2 : null;
}
// the colours of the ports, one line under the racks: only the kinds that are drawn -> { svg, w, entries }
const KEYS = [['lan', 'LAN'], ['san', 'SAN / FC'], ['sas', 'SAS'], ['mgmt', 'Management'], ['A', 'Feed A'], ['B', 'Feed B']];
export function portKey(kinds, x, y, U, k, opt) {
  const C = portColors(k), list = KEYS.filter(([c]) => kinds.has(c)).map(([c, t]) => ({ text: opt.tr ? opt.tr(t) : t, color: C[c] ?? FEED[c] }));
  let s = '', px = x;
  for (const e of list) { e.x = px; s += k.rect(px, y - 0.14 * U, 0.6 * U, 0.28 * U, e.color, 2) + k.text(e.text, px + 0.78 * U, y, 0.48 * U, { weight: 500 }); e.w = 0.78 * U + textWidth(e.text, 0.48 * U, k.fw); px += e.w + 0.8 * U; }
  return { svg: s, w: px - x, entries: list };
}
