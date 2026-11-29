// Drawn device fronts, shared by every view: the rack view (flat and iso cabinet), the front face of iso boxes
// ("device" layer of a face, engine/iso.mjs) and 2D devices ("look", engine/flat.mjs). One drawing per device type,
// so a tape library looks the same everywhere. Fronts are drawn in front-local px: W wide, U px per rack unit (U).
// Colours: chassis parts from PALETTE (designs change them with "components": { "rack": { "palette": … } } or
// "components": { "fronts": { "palette": … } }), highlights with role tokens ($accent, $ok …).
// Style ("fronts" component, kind "fronts"): "detail" (default, the rack fronts as approved with the rack) or "bold"
// (simplified, fewer and bolder details).

import { rackFront } from './generic.mjs';

const f2 = v => +v.toFixed(2);

// status colours (tags, legend dots, rack LEDs): active / passive / warn / error
export const STATUS = { active: '$ok', passive: '$neutral', warn: '$warn', error: '$error' };
const LED = STATUS;

// device types: height in U (rack units), front type and its options; every key can be overridden per item.
// photo: brands.json role of the vendor front (rack view: only with "brand"), fit: height follows that image.
// No device type has a brand of its own: a vendor comes only from the scene ("brand" on the rack item or 2D device).
export const DEVICES = {
  'patch-24': { h: 1, draw: 'patch', ports: 24, photo: 'front-patch-24' },
  'patch-48': { h: 2, draw: 'patch', ports: 48 },
  'switch-24': { h: 1, draw: 'switch', ports: 24, sfp: 4 },
  'switch-48': { h: 1, draw: 'switch', ports: 48, sfp: 4 },
  'server-1u': { h: 1, draw: 'server', bays: [1, 10], photo: 'front-1u' },
  'server-2u': { h: 2, draw: 'server', bays: [2, 6], photo: 'front-2u' },
  'storage-2u': { h: 2, draw: 'storage', bays: [3, 4], baysU: { 1: [1, 4], 2: [3, 4], 3: [3, 5], 4: [4, 6] }, photo: 'front-storage-2u', fit: true },
  'storage-4u': { h: 4, draw: 'storage', bays: [4, 6] },
  'firewall-1u': { h: 1, draw: 'firewall', ports: 16, sfp: 4 },
  'ups-2u': { h: 2, draw: 'ups', photo: 'front-ups-2u' },
  'ups-3u': { h: 3, draw: 'ups' },
  'blank-1u': { h: 1, draw: 'blank' },
  'blank-2u': { h: 2, draw: 'blank' },
  'cable-1u': { h: 1, draw: 'cable' },
  // base devices (iso components of the same name, 2D "look", rack "use")
  'switch-1u': { h: 1, draw: 'switch', ports: 48, sfp: 4, photo: 'front-switch-1u' },
  'switch-2u': { h: 2, draw: 'switch', ports: 96, rows: 4, sfp: 8, sfpRows: 2, photo: 'front-switch-2u' },
  'backup-server': { h: 4, draw: 'server', bays: [4, 6], baysU: { 1: [1, 4], 2: [3, 4], 3: [3, 5], 4: [4, 6] }, photo: 'front-backup-server', fit: true },
  'tape-library': { h: 4, draw: 'tape', photo: 'front-tape-library', fit: true },
};

// a generic component (engine/generic.mjs) in a rack: rack item "use": "generic" with "height", "color" and "icon".
// Kept out of DEVICES so the lists of drawn device types (2D looks, Excalidraw library, catalogue) stay as they are.
export const GENERIC_DEVICE = { h: 1, draw: 'generic' };
// a horizontal PDU (rack item "use": "pdu" with "feed": "A" | "B", "height" 1 or 2), drawn by engine/rear.mjs; out of DEVICES as well
export const PDU_DEVICE = { h: 1, draw: 'pdu' };

// colours of cabinet and chassis; designs change them with "components": { "rack": { "palette": { ... } } }
// (pairs are gradients top -> bottom; equal colours = flat)
export const PALETTE = {
  ink: '$textSoft', muted: '$textMuted', callout: '$accent', capLine: '$accent',
  frame: '#12171D', frameStroke: '#2A333E', cap: ['#1C232B', '#12171D'], interior: '#06080B', rail: '#1A2028', hole: '#030405',
  strip: '#151A21', tick: '#2A323C', number: '#7C8A9C', plinth: ['#161B22', '#0D1014'], vent: '#07090C',
  foot: '#1A2028', wheel: '#0D1014', wheelRing: '#3A4450',
  body: ['#1E242C', '#13171C'], blank: ['#161B21', '#101418'], shine: 0.12, ear: '#252C35', screw: '#0A0D10', screwRing: '#46505C', plate: '#0B1016',
  side: ['#1B2129', '#0C0F13'], top: ['#252C35', '#151A20'], edge: '#ffffff', edgeOpacity: 0.35,
};

// small SVG helpers in local px
export function kit(iso, pal) {
  const grads = {};
  const k = {
    pal, fw: iso.fw, col: c => iso.col(c),
    grad: (a, b) => (grads[a + b] ??= iso.paint({ from: a, to: b })),
    rect: (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}"${rx ? ` rx="${f2(rx)}"` : ''} fill="${iso.col(fill)}"${extra}/>`,
    circ: (x, y, r, fill, extra = '') => `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}" fill="${iso.col(fill)}"${extra}/>`,
    line: (x1, y1, x2, y2, stroke, w = 1, extra = '') => `<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${iso.col(stroke)}" stroke-width="${w}"${extra}/>`,
    // text with a px size, shrunk to maxW (condensed font, ~0.48 em per character)
    text: (value, x, y, px, { color = pal.ink, anchor = 'start', weight = 600, opacity, maxW } = {}) => {
      if (maxW) px = Math.min(px, maxW / (Math.max(String(value).length, 1) * 0.48 * iso.fw));
      return iso.textEl({ value, size: px / iso.u, color, anchor, weight, opacity }, x, y);
    },
    // cols x rows cells in (x, y, w, h), columns grouped (gap between groups), cell(x, y, w, h, index)
    grid: (x, y, w, h, cols, rows, group, cell) => {
      const gaps = Math.ceil(cols / group) - 1, cw = w / (cols + gaps * 0.7), ch = h / rows;
      let s = '';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s += cell(x + (c + Math.floor(c / group) * 0.7) * cw, y + r * ch, cw, ch, r * cols + c);
      return s;
    },
  };
  return k;
}

// a port: dark socket with notch, optional link LED; deterministic "in use" pattern
const port = (k, x, y, w, h, i, { led = true, strip = false } = {}) =>
  (strip ? k.rect(x + w * 0.1, y, w * 0.8, h * 0.18, '#B8C4D2', 0, ' opacity="0.55"') : '') +
  k.rect(x + w * 0.1, y + h * (strip ? 0.26 : 0.12), w * 0.8, h * (strip ? 0.66 : 0.76), '#06080B', w * 0.08, ' stroke="#2E3742" stroke-width="0.6"') +
  k.rect(x + w * 0.35, y + h * (strip ? 0.74 : 0.7), w * 0.3, h * 0.14, '#1C222A') +
  (led && (i * 7) % 5 > 0 ? k.rect(x + w * 0.14, y + h * (strip ? 0.3 : 0.16), w * 0.18, h * 0.1, LED.active) : '');

// chassis: body, top highlight, rack ears with one screw per U
export function chassis(k, W, H, U, body = k.pal.body) {
  const e = 0.45 * U, P = k.pal;
  let s = k.rect(0, 0, W, H, k.grad(...body), 1.5) + k.rect(1, 0.5, W - 2, 1, '#ffffff', 0, ` opacity="${P.shine}"`) + k.rect(0, H - 1, W, 1, '#000000', 0, ' opacity="0.6"');
  for (const x of [0, W - e]) {
    s += k.rect(x, 0, e, H, P.ear, 1.5);
    for (let i = 0; i < Math.round(H / U); i++) s += k.circ(x + e / 2, (i + 0.5) * U, 0.09 * U, P.screw, ` stroke="${k.col(P.screwRing)}" stroke-width="0.8"`);
  }
  return s;
}

// tape cartridges seen through a magazine window: label strips with a colour tab and a barcode
const TAPE_TABS = ['$accent', '#3CC98A', '#F2A33A', '#8E6CF0', '#F06BA8', '#E6EDF5'];
function cartridges(k, x, y, w, h, U, seed, bold) {
  const pitch = (bold ? 0.5 : 0.34) * U, n = Math.max(1, Math.floor(h / pitch)), lh = pitch * (bold ? 0.62 : 0.7), oy = (h - n * pitch) / 2;
  let s = '';
  for (let i = 0; i < n; i++) {
    const ly = y + oy + i * pitch + (pitch - lh) / 2, j = seed * 5 + i;
    if (!bold && (j * 11) % 9 === 4) continue;   // an empty slot now and then
    s += k.rect(x, ly, w, lh, bold ? '#C9D2DC' : '#D5DCE4', lh * 0.15);
    s += k.rect(x, ly, w * 0.16, lh, TAPE_TABS[(j * 7) % TAPE_TABS.length], lh * 0.15);
    if (!bold) for (let b = 0; b < 14; b++) if ((b * 5 + j) % 3) s += k.rect(x + w * (0.24 + b * 0.05), ly + lh * 0.22, w * (b % 3 ? 0.014 : 0.026), lh * 0.56, '#1C222A');
  }
  return s;
}

// front of one device in local px (W x H); returns a face spec for iso.face / box faces
export function front(dev, W, U, k, opt) {
  if (opt.fronts?.style === 'bold') return frontBold(dev, W, U, k, opt);
  const H = dev.h * U, x0 = 0.7 * U, x1 = W - x0, status = LED[dev.status] ?? dev.status ?? LED.active;
  const zone = (opt.labels === 'plate' ? 2.7 : 0.9) * U, plate = opt.labels === 'plate' && dev.label;   // zone: label plate or LEDs
  const area = x0 + zone + 0.2 * U;   // where the device's own content starts
  const leds = (x, y, n = 2) => Array.from({ length: n }, (_, i) => k.circ(x + i * 0.32 * U, y, 0.07 * U, i ? '#8A94A3' : status)).join('');
  const badge = (x, y, w, h) => (dev.badge ? opt.iso.face([x, y], [1, 0], [0, 1], w, h, { fill: '#0E1318', ...dev.badge }) : '');
  let s = '';
  if (dev.photo) { /* device photo: only the plate is drawn on top */ }
  else if (dev.draw === 'blank') {
    s = chassis(k, W, H, U, k.pal.blank);
    for (let i = 0; i < dev.h; i++) s += k.rect(x0 + 0.3 * U, (i + 0.5) * U - 0.5, x1 - x0 - 0.6 * U, 1, '#000000', 0, ' opacity="0.45"') + k.rect(x0 + 0.3 * U, (i + 0.5) * U + 0.5, x1 - x0 - 0.6 * U, 0.8, '#ffffff', 0, ' opacity="0.05"');
  } else if (dev.draw === 'cable') {
    s = chassis(k, W, H, U);
    const y = H * 0.32, h = H * 0.36;
    s += k.rect(x0 + 0.2 * U, y, x1 - x0 - 0.4 * U, h, '#05070A', h / 2, ' stroke="#3A4450" stroke-width="0.8"');
    for (let x = x0 + 0.6 * U; x < x1 - 0.5 * U; x += 2.2) s += k.line(x, y + 1.5, x + 0.6, y + h - 1.5, '#2A323C', 0.8);
    s += k.line(x0 + 0.4 * U, H / 2, x1 - 0.4 * U, H / 2, '#000000', 1.2, ' opacity="0.8"');
  } else if (dev.draw === 'generic') {   // generic component: colour bar, icon, plain vented panel
    s = chassis(k, W, H, U) + rackFront(dev, H, U, k, x1, area);
    if (!plate) s += leds(x0 + 0.25 * U, 0.5 * U);
  } else {
    s = chassis(k, W, H, U);
    if (!plate) s += leds(x0 + 0.25 * U, 0.5 * U);
    if (dev.draw === 'patch') {
      const rows = dev.h, per = Math.ceil(dev.ports / rows);
      s += k.grid(area, 0.18 * U, x1 - area - 0.1 * U, H - 0.36 * U, per, rows, 6, (x, y, w, h, i) => port(k, x, y, w, h, i, { strip: true, led: false }));
    }
    if (dev.draw === 'switch' || dev.draw === 'firewall') {
      let x = area;
      if (dev.badge) { s += badge(x, H * 0.22, 1.7 * U, H * 0.56); x += 1.9 * U; }
      // rows of ports (default 2), SFP cages in sfpRows rows (default 1) on the right
      const rows = dev.rows ?? 2, sr = dev.sfpRows ?? 1, per = Math.ceil((dev.sfp ?? 0) / sr);
      const sfpW = per * 0.62 * U, cols = Math.ceil(dev.ports / rows);
      s += k.grid(x, 0.12 * U, x1 - x - sfpW - 0.3 * U, H - 0.24 * U, cols, rows, dev.draw === 'firewall' ? 8 : 12, (px, py, w, h, i) => port(k, px, py, w, h, i));
      for (let i = 0; i < (dev.sfp ?? 0); i++) {
        const sx = x1 - sfpW + (i % per) * 0.62 * U, r = Math.floor(i / per) * U;
        s += k.rect(sx, 0.26 * U + r, 0.52 * U, 0.48 * U, '#05070A', 1, ' stroke="#5A6672" stroke-width="0.8"') + k.rect(sx + 0.08 * U, 0.18 * U + r, 0.16 * U, 0.05 * U, i % per < 2 ? '$cyan' : '#3A4450');
      }
    }
    if (dev.draw === 'server' || dev.draw === 'storage') {
      const [rows, cols] = dev.baysU?.[dev.h] ?? dev.bays, storage = dev.draw === 'storage', vent = storage ? 0 : 1.2 * U;
      if (!storage) s += k.circ(x0 + 0.4 * U, H - 0.42 * U, 0.17 * U, '#0A0D10', ` stroke="${opt.iso.col('$cyan')}" stroke-width="1.1"`);
      const bx = area, bw = x1 - bx - vent, gy = 0.12 * U;
      s += k.grid(bx, 0.14 * U, bw, H - 0.28 * U + gy, cols, rows, cols, (x, y, w, h, i) => {
        const hh = h - gy, ww = w * 0.94;
        return k.rect(x, y, ww, hh, k.grad('#2C343E', '#20262E'), 1.2, ' stroke="#3A4450" stroke-width="0.6"') +
          k.rect(x + ww * 0.06, y + hh * 0.62, ww * 0.6, hh * 0.16, '#141920', hh * 0.08) +
          k.circ(x + ww * 0.86, y + hh * 0.3, Math.min(hh, ww) * 0.07, (i * 5) % 7 ? LED.active : '$cyan');
      });
      if (vent) for (let x = x1 - vent + 0.25 * U; x < x1 - 0.1 * U; x += 0.22 * U) s += k.rect(x, 0.2 * U, 0.08 * U, H - 0.4 * U, '#07090C', 0.04 * U);
      if (dev.badge) s += badge(bx + bw / 2 - 0.9 * U, H / 2 - 0.22 * U, 1.8 * U, 0.44 * U);
    }
    if (dev.draw === 'ups') {
      const dx = W * 0.62, dw = 1.9 * U, dh = 0.9 * U, dy = H / 2 - dh / 2;
      for (let y = 0.3 * U; y < H - 0.3 * U; y += 0.18 * U) s += k.rect(area, y, dx - area - 0.4 * U, 0.08 * U, '#07090C', 0.04 * U);
      s += k.rect(dx, dy, dw, dh, '#071820', 2, ` stroke="${opt.iso.col('$cyan')}" stroke-opacity="0.6" stroke-width="0.8"`) +
        k.text('100 %', dx + dw / 2, dy + dh * 0.36, dh * 0.34, { color: '$cyan', anchor: 'middle' });
      for (let i = 0; i < 5; i++) s += k.rect(dx + 0.25 * U + i * 0.29 * U, dy + dh * 0.64, 0.22 * U, dh * 0.16, '$cyan', 0, i < 4 ? '' : ' opacity="0.3"');
      for (let i = 0; i < 3; i++) s += k.circ(dx + dw + 0.5 * U + i * 0.5 * U, H / 2, 0.14 * U, '#0A0D10', ' stroke="#5A6672" stroke-width="0.8"');
      s += k.circ(dx + dw + 0.5 * U, H / 2 - 0.42 * U, 0.06 * U, status);
    }
    if (dev.draw === 'tape') {
      // operator panel (display, keys, mail slot) on the left, magazines with cartridges behind windows on the right
      const pw = 2.5 * U, py = 0.18 * U, ph = H - 0.36 * U, dh = Math.min(1.05 * U, ph * 0.42);
      s += k.rect(area, py, pw, ph, '#0C1015', 1.5, ' stroke="#2E3742" stroke-width="0.6"');
      s += k.rect(area + 0.2 * U, py + 0.2 * U, pw - 0.4 * U, dh, '#071820', 1.5, ` stroke="${opt.iso.col('$cyan')}" stroke-opacity="0.6" stroke-width="0.8"`);
      for (let i = 0; i < 3; i++) s += k.rect(area + 0.38 * U, py + 0.2 * U + dh * (0.26 + i * 0.22), (pw - 0.76 * U) * [0.7, 0.5, 0.85][i], dh * 0.09, '$cyan', 0, i ? ' opacity="0.45"' : '');
      const ky = py + 0.2 * U + dh + Math.min(0.32 * U, (ph - dh) * 0.25);
      if (dev.h <= 2 && dev.badge) s += badge(area + 0.2 * U, ky - 0.08 * U, pw - 0.4 * U, 0.38 * U);   // low: plate instead of keys
      else for (let i = 0; i < 4; i++) s += k.rect(area + 0.24 * U + i * 0.52 * U, ky, 0.4 * U, 0.22 * U, '#1E252E', 0.06 * U, ' stroke="#46505C" stroke-width="0.6"');
      if (dev.h > 2) {
        const my = Math.min(py + ph - 0.42 * U, ky + 0.62 * U);
        s += dev.badge ? badge(area + 0.2 * U, my - 0.1 * U, pw - 0.4 * U, 0.44 * U) : k.rect(area + 0.2 * U, my, pw - 0.4 * U, 0.24 * U, '#05070A', 0.12 * U, ' stroke="#3A4450" stroke-width="0.6"');
      }
      const mx = area + pw + 0.3 * U, mw = x1 - mx - 0.1 * U, n = dev.mags ?? (dev.h >= 3 ? 4 : 2), gap = 0.18 * U, cw = (mw - gap * (n - 1)) / n;
      for (let m = 0; m < n; m++) {
        const cx = mx + m * (cw + gap) + (m >= n / 2 ? 0 : 0), hy = py + ph - 0.34 * U;
        s += k.rect(cx, py, cw, ph, k.grad('#2C343E', '#1E242C'), 1.5, ' stroke="#3A4450" stroke-width="0.6"');
        s += k.rect(cx + 0.14 * U, py + 0.14 * U, cw - 0.28 * U, hy - py - 0.24 * U, '#05070A', 1, ' stroke="#141920" stroke-width="0.6"');
        s += cartridges(k, cx + 0.24 * U, py + 0.2 * U, cw - 0.48 * U, hy - py - 0.36 * U, U, m, false);
        s += k.rect(cx + cw * 0.3, hy, cw * 0.4, 0.16 * U, '#0A0D10', 0.08 * U, ' stroke="#5A6672" stroke-width="0.6"');
        s += k.circ(cx + cw - 0.3 * U, hy + 0.08 * U, 0.06 * U, m ? '#3A4450' : status);
      }
    }
  }
  if (plate) {
    // label plate in the zone at the top left: status dot, name, second line for devices of 2 U and more
    const ph = Math.min(0.66 * U, H - 0.24 * U) + (dev.sub && dev.h > 1 ? 0.5 * U : 0), py = dev.h > 1 ? 0.18 * U : (H - ph) / 2;
    s += k.rect(x0, py, zone, ph, k.pal.plate, 2, ` fill-opacity="0.94" stroke="${opt.iso.col('$accent')}" stroke-opacity="0.55" stroke-width="0.8"`) +
      k.circ(x0 + 0.26 * U, py + 0.33 * U, 0.08 * U, status) +
      k.text(dev.label, x0 + 0.46 * U, py + 0.33 * U, 0.4 * U, { weight: 700, maxW: zone - 0.6 * U }) +
      (dev.sub && dev.h > 1 ? k.text(dev.sub, x0 + 0.46 * U, py + 0.8 * U, 0.3 * U, { color: k.pal.muted, weight: 500, maxW: zone - 0.6 * U }) : '');
  }
  return dev.photo ? { fill: '#1A1F26', image: dev.photo, svg: s } : { fill: '#13171C', svg: s };
}

// style "bold": the same devices with fewer, larger shapes; flat chassis, rounded blocks, accent highlights
function frontBold(dev, W, U, k, opt) {
  const H = dev.h * U, P = k.pal, e = 0.38 * U, x0 = e + 0.22 * U, x1 = W - x0, status = LED[dev.status] ?? dev.status ?? LED.active;
  const zone = (opt.labels === 'plate' ? 2.7 : 0.75) * U, plate = opt.labels === 'plate' && dev.label;
  const area = x0 + zone + 0.15 * U, acc = '$accent';
  const block = (x, y, w, h, fill = '#0A0D11', r = 0.12 * U) => k.rect(x, y, w, h, fill, r);
  const badge = (x, y, w, h) => (dev.badge ? opt.iso.face([x, y], [1, 0], [0, 1], w, h, { fill: '#0E1318', ...dev.badge }) : '');
  let s = '';
  if (dev.photo) { /* vendor image below, plate on top */ }
  else {
    const body = dev.draw === 'blank' ? P.blank : P.body;
    s = k.rect(0, 0, W, H, body[0], 0.12 * U) + k.rect(0, 0, W, 0.06 * U, '#ffffff', 0, ` opacity="${P.shine * 0.8}"`);
    for (const x of [0, W - e]) s += k.rect(x, 0, e, H, P.ear, 0.1 * U) + k.rect(x + e * 0.3, H / 2 - Math.min(0.3 * U, H * 0.3), e * 0.4, Math.min(0.6 * U, H * 0.6), P.screw, e * 0.2);
    if (dev.draw === 'blank') s += k.rect(x0, H / 2 - 0.03 * U, x1 - x0, 0.06 * U, '#000000', 0, ' opacity="0.4"');
    else if (dev.draw === 'cable') s += block(x0 + 0.2 * U, H * 0.3, x1 - x0 - 0.4 * U, H * 0.4, '#05070A', H * 0.2);
    else if (dev.draw === 'generic') s += rackFront(dev, H, U, k, x1, area);
    else {
      if (!plate) s += k.rect(x0 + 0.1 * U, 0.2 * U, 0.12 * U, H - 0.4 * U, status, 0.06 * U);   // status bar
      const ports = (x, y, w, h, n, rows, group, fill, lit) => {
        const per = Math.ceil(n / rows), groups = Math.ceil(per / group), gw = (w - (groups - 1) * 0.3 * U) / groups;
        let o = '';
        for (let g = 0; g < groups; g++) {
          const gx = x + g * (gw + 0.3 * U), cnt = Math.min(group, per - g * group);
          o += block(gx, y, gw, h, '#06080B', 0.08 * U);
          const pw = gw / group, ph = (h - 0.12 * U) / rows;
          for (let r = 0; r < rows; r++) for (let i = 0; i < cnt; i++) {
            const idx = r * per + g * group + i;
            o += k.rect(gx + i * pw + pw * 0.16, y + 0.06 * U + r * ph + ph * 0.14, pw * 0.68, ph * 0.72, fill, 0.04 * U);
            if (lit && (idx * 7) % 5) o += k.rect(gx + i * pw + pw * 0.16, y + 0.06 * U + r * ph + ph * 0.14, pw * 0.68, Math.min(ph * 0.16, 0.08 * U), '$ok');
          }
        }
        return o;
      };
      if (dev.draw === 'patch') s += ports(area, 0.18 * U, x1 - area, H - 0.36 * U, dev.ports, dev.h, 12, '#8C98A6', false);
      if (dev.draw === 'switch' || dev.draw === 'firewall') {
        let x = area;
        if (dev.badge) { s += badge(x, H * 0.22, 1.7 * U, H * 0.56); x += 1.9 * U; }
        const rows = dev.rows ?? 2, sr = dev.sfpRows ?? 1, per = Math.ceil((dev.sfp ?? 0) / sr), sfpW = per ? per * 0.62 * U + 0.3 * U : 0;
        s += ports(x, 0.14 * U, x1 - x - sfpW, H - 0.28 * U, dev.ports, rows, dev.draw === 'firewall' ? 8 : 12, '#3E4854', true);
        for (let i = 0; i < (dev.sfp ?? 0); i++) {
          const sx = x1 - per * 0.62 * U + (i % per) * 0.62 * U, sy = 0.2 * U + Math.floor(i / per) * U;
          s += block(sx, sy, 0.5 * U, Math.min(0.6 * U, H - 0.4 * U), i % per < 2 ? acc : '#06080B', 0.06 * U);
        }
      }
      if (dev.draw === 'server' || dev.draw === 'storage') {
        const [rows, cols] = dev.baysU?.[dev.h] ?? dev.bays, storage = dev.draw === 'storage', side = storage ? 0 : 1.1 * U;
        const bx = area, bw = x1 - bx - side, gap = 0.1 * U, cw = (bw - gap * (cols - 1)) / cols, ch = (H - 0.3 * U - gap * (rows - 1)) / rows;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const x = bx + c * (cw + gap), y = 0.15 * U + r * (ch + gap), i = r * cols + c;
          s += block(x, y, cw, ch, '#2A323C', 0.1 * U) + k.rect(x + cw * 0.08, y + ch * 0.5 - Math.min(0.05 * U, ch * 0.08), cw * 0.62, Math.min(0.1 * U, ch * 0.16), '#141920', 0.05 * U) +
            k.circ(x + cw * 0.86, y + ch * 0.5, Math.min(ch, cw) * 0.09, (i * 5) % 7 ? '$ok' : acc);
        }
        if (side) {
          const sx = x1 - side + 0.2 * U;
          s += k.circ(sx + 0.45 * U, H - 0.5 * U, 0.2 * U, 'none', ` stroke="${opt.iso.col(acc)}" stroke-width="${f2(0.07 * U)}"`);
          for (let y = 0.25 * U; y < H - 0.95 * U; y += 0.3 * U) s += k.rect(sx, y, side - 0.3 * U, 0.14 * U, '#06080B', 0.07 * U);
        }
        if (dev.badge) s += badge(bx + bw / 2 - 0.9 * U, H / 2 - 0.22 * U, 1.8 * U, 0.44 * U);
      }
      if (dev.draw === 'ups') {
        // big display with charge, battery symbol, vent slots, power key
        const dw = 2.6 * U, dh = Math.min(1.25 * U, H - 0.5 * U), dx = W * 0.56, dy = H / 2 - dh / 2;
        for (let y = 0.3 * U; y < H - 0.35 * U; y += 0.34 * U) s += k.rect(area, y, dx - area - 0.5 * U, 0.17 * U, '#06080B', 0.085 * U);
        s += block(dx, dy, dw, dh, '#06121A', 0.14 * U) + k.rect(dx, dy, dw, dh, 'none', 0.14 * U, ` stroke="${opt.iso.col(acc)}" stroke-width="${f2(0.05 * U)}"`);
        const bh = dh * 0.42, bwid = dw * 0.36, bxx = dx + dw * 0.1, byy = dy + dh / 2 - bh / 2;
        s += k.rect(bxx, byy, bwid, bh, 'none', 0.05 * U, ` stroke="${opt.iso.col(acc)}" stroke-width="${f2(0.05 * U)}"`) + k.rect(bxx + bwid, byy + bh * 0.3, bwid * 0.08, bh * 0.4, acc);
        for (let i = 0; i < 4; i++) s += k.rect(bxx + bwid * (0.1 + i * 0.21), byy + bh * 0.2, bwid * 0.15, bh * 0.6, acc, 0, i < 3 ? '' : ' opacity="0.3"');
        s += k.text('100 %', dx + dw * 0.74, dy + dh / 2, dh * 0.34, { color: acc, anchor: 'middle', weight: 700 });
        const px = dx + dw + 0.75 * U;
        s += k.circ(px, H / 2, 0.3 * U, '#0A0D11') + k.circ(px, H / 2, 0.2 * U, 'none', ` stroke="${opt.iso.col('$ok')}" stroke-width="${f2(0.06 * U)}"`) + k.rect(px - 0.03 * U, H / 2 - 0.27 * U, 0.06 * U, 0.2 * U, '$ok');
      }
      if (dev.draw === 'tape') {
        const py = 0.2 * U, ph = H - 0.4 * U, pw = 2.4 * U, dh = Math.min(1.1 * U, ph * 0.45);
        s += block(area, py, pw, ph, '#0A0D11', 0.14 * U);
        s += k.rect(area + 0.2 * U, py + 0.2 * U, pw - 0.4 * U, dh, '#06121A', 0.1 * U, ` stroke="${opt.iso.col(acc)}" stroke-width="${f2(0.05 * U)}"`);
        s += k.rect(area + 0.4 * U, py + 0.2 * U + dh * 0.4, (pw - 0.8 * U) * 0.7, dh * 0.2, acc, dh * 0.1);
        if (dev.badge) s += badge(area + 0.2 * U, py + ph - 0.62 * U, pw - 0.4 * U, 0.44 * U);
        else if (dev.h > 1) s += block(area + 0.2 * U, py + ph - 0.45 * U, pw - 0.4 * U, 0.25 * U, '#2A323C', 0.125 * U);
        const mx = area + pw + 0.3 * U, mw = x1 - mx, n = dev.mags ?? (dev.h >= 3 ? 3 : 2), gap = 0.25 * U, cw = (mw - gap * (n - 1)) / n;
        for (let m = 0; m < n; m++) {
          const cx = mx + m * (cw + gap);
          s += block(cx, py, cw, ph, '#2A323C', 0.14 * U) + block(cx + 0.15 * U, py + 0.15 * U, cw - 0.3 * U, ph - 0.62 * U, '#06080B', 0.1 * U);
          s += cartridges(k, cx + 0.3 * U, py + 0.22 * U, cw - 0.6 * U, ph - 0.76 * U, U, m, true);
          s += block(cx + cw * 0.32, py + ph - 0.36 * U, cw * 0.36, 0.18 * U, '#0A0D11', 0.09 * U);
        }
      }
    }
  }
  if (plate) {
    const ph = Math.min(0.66 * U, H - 0.24 * U) + (dev.sub && dev.h > 1 ? 0.5 * U : 0), py = dev.h > 1 ? 0.18 * U : (H - ph) / 2;
    s += k.rect(x0, py, zone, ph, P.plate, 2, ` fill-opacity="0.94" stroke="${opt.iso.col('$accent')}" stroke-opacity="0.55" stroke-width="0.8"`) +
      k.circ(x0 + 0.26 * U, py + 0.33 * U, 0.08 * U, status) +
      k.text(dev.label, x0 + 0.46 * U, py + 0.33 * U, 0.4 * U, { weight: 700, maxW: zone - 0.6 * U }) +
      (dev.sub && dev.h > 1 ? k.text(dev.sub, x0 + 0.46 * U, py + 0.8 * U, 0.3 * U, { color: P.muted, weight: 500, maxW: zone - 0.6 * U }) : '');
  }
  return dev.photo ? { fill: '#1A1F26', image: dev.photo, svg: s } : { fill: P.body[1], svg: s };
}

// rack units of a front from its aspect ratio (19" front: 482.6 mm wide, 44.45 mm per U)
export const unitsOf = (W, H) => Math.max(1, Math.round(10.86 * H / W));

// "device" layer of a face (iso box front, 2D device): { "type": "tape-library", ...options } drawn W x H px.
// Height in U from "h", else from the face's aspect ratio. iso.fronts = { style, palette } from the scene's theme.
export function deviceSvg(iso, spec, W, H) {
  const base = DEVICES[spec.type ?? spec.draw];
  if (!base && !spec.draw) throw new Error(`device front "${spec.type}" unknown (${Object.keys(DEVICES).join(', ')})`);
  const { type, ...own } = spec, dev = { ...base, ...own, photo: null, badge: own.badge ?? null };
  dev.h = spec.h ?? unitsOf(W, H);
  const st = iso.fronts ?? {}, k = kit(iso, { ...PALETTE, ...st.palette });
  const U = H / dev.h, f = front(dev, W, U, k, { labels: 'none', iso, fronts: st });
  return `<rect width="${f2(W)}" height="${f2(H)}" fill="${iso.col(f.fill)}"/>${f.svg}`;
}
