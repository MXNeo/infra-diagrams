// EMF -> SVG, pure JS (no dependencies). Plays the GDI records of an Enhanced Metafile like GDI's PlayEnhMetaFile
// does and writes a compact SVG, cropped to the drawn content.
//   import { emfToSvg } from './emf.mjs';
//   const { svg, width, height, warnings, stats } = emfToSvg(fs.readFileSync('x.emf'));
// Covered: header, map modes / window / viewport, world transforms, SaveDC/RestoreDC, pens/brushes/fonts
// (create, select, delete, stock objects), poly* (16 and 32 bit), polypoly*, rectangle, roundrect, ellipse,
// paths (begin/end/close/fill/stroke/strokeandfill, moveto, lineto, polylineto, polybezierto),
// clipping (intersect/exclude cliprect, selectclippath, extselectcliprgn -> SVG clip-path), StretchDIBits/BitBlt
// (DIB -> PNG data URI, SRCAND+SRCPAINT mask pairs -> alpha), ExtTextOutW, gradient fill (rectangles).
// EMF+ (GDI+ records in comments): "EMF+ dual" files carry a full GDI fallback, which is drawn; EMF+ records are
// ignored. EMF+-only files get a warning (output then may be incomplete).
import zlib from 'node:zlib';

const NAMES = {
  1: 'HEADER', 2: 'POLYBEZIER', 3: 'POLYGON', 4: 'POLYLINE', 5: 'POLYBEZIERTO', 6: 'POLYLINETO', 7: 'POLYPOLYLINE', 8: 'POLYPOLYGON',
  9: 'SETWINDOWEXTEX', 10: 'SETWINDOWORGEX', 11: 'SETVIEWPORTEXTEX', 12: 'SETVIEWPORTORGEX', 13: 'SETBRUSHORGEX', 14: 'EOF',
  15: 'SETPIXELV', 16: 'SETMAPPERFLAGS', 17: 'SETMAPMODE', 18: 'SETBKMODE', 19: 'SETPOLYFILLMODE', 20: 'SETROP2',
  21: 'SETSTRETCHBLTMODE', 22: 'SETTEXTALIGN', 23: 'SETCOLORADJUSTMENT', 24: 'SETTEXTCOLOR', 25: 'SETBKCOLOR',
  26: 'OFFSETCLIPRGN', 27: 'MOVETOEX', 28: 'SETMETARGN', 29: 'EXCLUDECLIPRECT', 30: 'INTERSECTCLIPRECT',
  31: 'SCALEVIEWPORTEXTEX', 32: 'SCALEWINDOWEXTEX', 33: 'SAVEDC', 34: 'RESTOREDC', 35: 'SETWORLDTRANSFORM',
  36: 'MODIFYWORLDTRANSFORM', 37: 'SELECTOBJECT', 38: 'CREATEPEN', 39: 'CREATEBRUSHINDIRECT', 40: 'DELETEOBJECT',
  41: 'ANGLEARC', 42: 'ELLIPSE', 43: 'RECTANGLE', 44: 'ROUNDRECT', 45: 'ARC', 46: 'CHORD', 47: 'PIE', 48: 'SELECTPALETTE',
  49: 'CREATEPALETTE', 50: 'SETPALETTEENTRIES', 51: 'RESIZEPALETTE', 52: 'REALIZEPALETTE', 53: 'EXTFLOODFILL', 54: 'LINETO',
  55: 'ARCTO', 56: 'POLYDRAW', 57: 'SETARCDIRECTION', 58: 'SETMITERLIMIT', 59: 'BEGINPATH', 60: 'ENDPATH', 61: 'CLOSEFIGURE',
  62: 'FILLPATH', 63: 'STROKEANDFILLPATH', 64: 'STROKEPATH', 65: 'FLATTENPATH', 66: 'WIDENPATH', 67: 'SELECTCLIPPATH',
  68: 'ABORTPATH', 70: 'GDICOMMENT', 71: 'FILLRGN', 72: 'FRAMERGN', 73: 'INVERTRGN', 74: 'PAINTRGN', 75: 'EXTSELECTCLIPRGN',
  76: 'BITBLT', 77: 'STRETCHBLT', 78: 'MASKBLT', 79: 'PLGBLT', 80: 'SETDIBITSTODEVICE', 81: 'STRETCHDIBITS',
  82: 'EXTCREATEFONTINDIRECTW', 83: 'EXTTEXTOUTA', 84: 'EXTTEXTOUTW', 85: 'POLYBEZIER16', 86: 'POLYGON16', 87: 'POLYLINE16',
  88: 'POLYBEZIERTO16', 89: 'POLYLINETO16', 90: 'POLYPOLYLINE16', 91: 'POLYPOLYGON16', 92: 'POLYDRAW16', 93: 'CREATEMONOBRUSH',
  94: 'CREATEDIBPATTERNBRUSHPT', 95: 'EXTCREATEPEN', 96: 'POLYTEXTOUTA', 97: 'POLYTEXTOUTW', 98: 'SETICMMODE',
  99: 'CREATECOLORSPACE', 100: 'SETCOLORSPACE', 101: 'DELETECOLORSPACE', 102: 'GLSRECORD', 103: 'GLSBOUNDEDRECORD',
  104: 'PIXELFORMAT', 105: 'DRAWESCAPE', 106: 'EXTESCAPE', 108: 'SMALLTEXTOUT', 109: 'FORCEUFIMAPPING', 110: 'NAMEDESCAPE',
  111: 'COLORCORRECTPALETTE', 112: 'SETICMPROFILEA', 113: 'SETICMPROFILEW', 114: 'ALPHABLEND', 115: 'SETLAYOUT',
  116: 'TRANSPARENTBLT', 118: 'GRADIENTFILL', 119: 'SETLINKEDUFIS', 120: 'SETTEXTJUSTIFICATION', 121: 'COLORMATCHTOTARGETW',
  122: 'CREATECOLORSPACEW',
};
// records that only change state GDI keeps but that do not change the picture here
const IGNORED = new Set([13, 16, 20, 21, 23, 28, 48, 49, 50, 51, 52, 57, 98, 99, 100, 101, 104, 111, 112, 113, 115, 119, 120, 121, 122, 65]);

const ID = [1, 0, 0, 1, 0, 0];
// row-vector affine maps (GDI XFORM): x' = x*m11 + y*m21 + dx, y' = x*m12 + y*m22 + dy; mul(A, B) = A then B
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ap = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
const scaleOf = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

const hex2 = n => n.toString(16).padStart(2, '0');
function colorref(buf, o) {
  const r = buf[o], g = buf[o + 1], b = buf[o + 2];
  const h = hex2(r) + hex2(g) + hex2(b);
  return h[0] === h[1] && h[2] === h[3] && h[4] === h[5] ? `#${h[0]}${h[2]}${h[4]}` : `#${h}`;
}

const STOCK = {
  0: { kind: 'brush', color: '#fff' }, 1: { kind: 'brush', color: '#c0c0c0' }, 2: { kind: 'brush', color: '#808080' },
  3: { kind: 'brush', color: '#404040' }, 4: { kind: 'brush', color: '#000' }, 5: { kind: 'brush', color: null },
  6: { kind: 'pen', color: '#fff', width: 0, cosmetic: true, style: 0 }, 7: { kind: 'pen', color: '#000', width: 0, cosmetic: true, style: 0 },
  8: { kind: 'pen', color: null }, 10: { kind: 'font' }, 11: { kind: 'font' }, 12: { kind: 'font' }, 13: { kind: 'font' },
  14: { kind: 'font' }, 15: { kind: 'palette' }, 16: { kind: 'font' }, 17: { kind: 'font' },
  18: { kind: 'brush', color: '#fff' }, 19: { kind: 'pen', color: '#000', width: 0, cosmetic: true, style: 0 },
};
const DEFAULT_FONT = { kind: 'font', height: -12, weight: 400, italic: false, face: 'Arial', escapement: 0 };

// ---------- bitmaps: DIB -> RGBA -> PNG ----------
let CRC;
function crc32(buf) {
  if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
}
export function png(w, h, rgba) {
  let alpha = false;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { alpha = true; break; }
  const ch = alpha ? 4 : 3, raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) raw[y * (w * ch + 1) + 1 + x * ch + c] = rgba[(y * w + x) * 4 + c];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// DIB (BITMAPINFOHEADER + colour table + bits) -> { w, h, rgba } (top-down), cropped to the source rect
function dib(buf, offBmi, offBits, src, warn) {
  const hs = buf.readUInt32LE(offBmi);
  let w, h, bpp, comp = 0, used = 0;
  if (hs === 12) { w = buf.readUInt16LE(offBmi + 4); h = buf.readInt16LE(offBmi + 6); bpp = buf.readUInt16LE(offBmi + 10); }
  else { w = buf.readInt32LE(offBmi + 4); h = buf.readInt32LE(offBmi + 8); bpp = buf.readUInt16LE(offBmi + 14); comp = buf.readUInt32LE(offBmi + 16); used = buf.readUInt32LE(offBmi + 32); }
  const topDown = h < 0; h = Math.abs(h);
  if (comp !== 0 && comp !== 3) { warn(`DIB compression ${comp} not supported`); return null; }
  const ncol = bpp <= 8 ? used || 1 << bpp : 0, pal = [], pe = hs === 12 ? 3 : 4;
  let masks = [0xff0000, 0xff00, 0xff];
  if (comp === 3) { masks = [0, 1, 2].map(i => buf.readUInt32LE(offBmi + hs + i * 4)); }
  else if (bpp === 16) masks = [0x7c00, 0x3e0, 0x1f];
  for (let i = 0; i < ncol; i++) { const o = offBmi + hs + i * pe; pal.push([buf[o + 2], buf[o + 1], buf[o]]); }
  const stride = ((w * bpp + 31) >>> 5) * 4;
  const field = (v, m) => { if (!m) return 0; let s = 0; while (!((m >>> s) & 1)) s++; const max = m >>> s; return Math.round(((v & m) >>> s) * 255 / max); };
  const [sx, sy, sw, sh] = src ?? [0, 0, w, h];
  const cw = Math.max(0, Math.min(sw, w - sx)), chh = Math.max(0, Math.min(sh, h - sy));
  if (!cw || !chh) return null;
  const out = Buffer.alloc(cw * chh * 4);
  for (let y = 0; y < chh; y++) {
    // source rect y counts from the top for top-down DIBs, from the bottom for bottom-up ones
    const rTd = topDown ? sy + y : h - sy - chh + y;   // row in top-down order
    const ro = offBits + (topDown ? rTd : h - 1 - rTd) * stride;
    for (let x = 0; x < cw; x++) {
      const px = sx + x, o = (y * cw + x) * 4;
      let r, g, b, a = 255;
      if (bpp <= 8) {
        const bit = px * bpp, byte = buf[ro + (bit >>> 3)], idx = (byte >>> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        [r, g, b] = pal[idx] ?? [0, 0, 0];
      } else if (bpp === 24) { b = buf[ro + px * 3]; g = buf[ro + px * 3 + 1]; r = buf[ro + px * 3 + 2]; }
      else if (bpp === 32) {
        if (comp === 3) { const v = buf.readUInt32LE(ro + px * 4); r = field(v, masks[0]); g = field(v, masks[1]); b = field(v, masks[2]); }
        else { b = buf[ro + px * 4]; g = buf[ro + px * 4 + 1]; r = buf[ro + px * 4 + 2]; }
      } else if (bpp === 16) { const v = buf.readUInt16LE(ro + px * 2); r = field(v, masks[0]); g = field(v, masks[1]); b = field(v, masks[2]); }
      else { warn(`DIB with ${bpp} bpp not supported`); return null; }
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
  }
  return { w: cw, h: chh, rgba: out };
}

// ---------- geometry helpers ----------
const K = 0.5522847498;
function ellipsePath(m, l, t, r, b) {
  const cx = (l + r) / 2, cy = (t + b) / 2, rx = (r - l) / 2, ry = (b - t) / 2, kx = rx * K, ky = ry * K;
  const P = (x, y) => ap(m, x, y);
  return [['M', ...P(cx + rx, cy)],
    ['C', ...P(cx + rx, cy + ky), ...P(cx + kx, cy + ry), ...P(cx, cy + ry)],
    ['C', ...P(cx - kx, cy + ry), ...P(cx - rx, cy + ky), ...P(cx - rx, cy)],
    ['C', ...P(cx - rx, cy - ky), ...P(cx - kx, cy - ry), ...P(cx, cy - ry)],
    ['C', ...P(cx + kx, cy - ry), ...P(cx + rx, cy - ky), ...P(cx + rx, cy)], ['Z']];
}
function rectPath(m, l, t, r, b) { return [['M', ...ap(m, l, t)], ['L', ...ap(m, r, t)], ['L', ...ap(m, r, b)], ['L', ...ap(m, l, b)], ['Z']]; }
function roundRectPath(m, l, t, r, b, ew, eh) {
  const rx = Math.min(Math.abs(ew) / 2, (r - l) / 2), ry = Math.min(Math.abs(eh) / 2, (b - t) / 2), kx = rx * K, ky = ry * K, P = (x, y) => ap(m, x, y);
  return [['M', ...P(l + rx, t)], ['L', ...P(r - rx, t)], ['C', ...P(r - rx + kx, t), ...P(r, t + ry - ky), ...P(r, t + ry)],
    ['L', ...P(r, b - ry)], ['C', ...P(r, b - ry + ky), ...P(r - rx + kx, b), ...P(r - rx, b)],
    ['L', ...P(l + rx, b)], ['C', ...P(l + rx - kx, b), ...P(l, b - ry + ky), ...P(l, b - ry)],
    ['L', ...P(l, t + ry)], ['C', ...P(l, t + ry - ky), ...P(l + rx - kx, t), ...P(l + rx, t)], ['Z']];
}

const emptyBox = () => [Infinity, Infinity, -Infinity, -Infinity];
const growBox = (bb, x, y) => { if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y; };
const andBox = (a, b) => (b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : a);
const isEmpty = bb => !(bb[2] >= bb[0] && bb[3] >= bb[1]);
function pathBox(segs) {
  const bb = emptyBox();
  let px = 0, py = 0;
  for (const s of segs) {
    if (s[0] === 'C') {
      // sample the curve (control points overestimate the extent)
      for (let i = 1; i <= 8; i++) {
        const t = i / 8, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        growBox(bb, a * px + b * s[1] + c * s[3] + d * s[5], a * py + b * s[2] + c * s[4] + d * s[6]);
      }
      px = s[5]; py = s[6];
    } else if (s[0] !== 'Z') { growBox(bb, s[1], s[2]); px = s[1]; py = s[2]; }
  }
  return bb;
}
// axis-aligned rectangle path? -> [l, t, r, b]
function asRect(segs) {
  if (segs.length !== 5 || segs[0][0] !== 'M' || segs[4][0] !== 'Z' || segs.slice(1, 4).some(s => s[0] !== 'L')) return null;
  const p = segs.slice(0, 4).map(s => [s[1], s[2]]);
  for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6) return null; }
  return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))];
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the player ----------
export function emfToSvg(buf, { width: targetW = 4000, crop = true } = {}) {
  if (buf.readUInt32LE(0) !== 1 || buf.toString('latin1', 40, 44) !== ' EMF') throw new Error('not an EMF file');
  const warnings = new Set(), warn = w => warnings.add(w);
  const stats = { records: 0, counts: {}, unsupported: {}, emfPlus: null };
  const hdr = {
    bounds: [8, 12, 16, 20].map(o => buf.readInt32LE(o)), frame: [24, 28, 32, 36].map(o => buf.readInt32LE(o)),
    dev: [buf.readInt32LE(72), buf.readInt32LE(76)], mm: [buf.readInt32LE(80), buf.readInt32LE(84)],
  };
  const pxPerMm = [hdr.dev[0] / hdr.mm[0], hdr.dev[1] / hdr.mm[1]];
  // the picture frame (0.01 mm) in reference-device px: what PlayEnhMetaFile maps onto the target
  const frame = [hdr.frame[0] * pxPerMm[0] / 100, hdr.frame[1] * pxPerMm[1] / 100, hdr.frame[2] * pxPerMm[0] / 100, hdr.frame[3] * pxPerMm[1] / 100];

  const objects = [];
  let dc = {
    world: ID, mapMode: 1, wOrg: [0, 0], wExt: [1, 1], vOrg: [0, 0], vExt: [1, 1],
    pen: STOCK[7], brush: STOCK[0], font: DEFAULT_FONT, fillMode: 1, textColor: '#000', bkColor: '#fff', bkMode: 2, textAlign: 0,
    clip: null, miter: 10, pos: [0, 0],
  };
  const stack = [];
  const elements = [];       // drawn things in device space
  const clips = [];          // { id, segs, rule, parent }
  const clipKey = new Map();
  let path = null, inPath = false, figStart = null;
  let pendingMask = null;

  const page = () => {
    let sx = 1, sy = 1;
    const m = dc.mapMode;
    if (m === 2) { sx = pxPerMm[0] / 10; sy = -pxPerMm[1] / 10; }
    else if (m === 3) { sx = pxPerMm[0] / 100; sy = -pxPerMm[1] / 100; }
    else if (m === 4) { sx = pxPerMm[0] * 0.254; sy = -pxPerMm[1] * 0.254; }
    else if (m === 5) { sx = pxPerMm[0] * 0.0254; sy = -pxPerMm[1] * 0.0254; }
    else if (m === 6) { sx = pxPerMm[0] * 25.4 / 1440; sy = -pxPerMm[1] * 25.4 / 1440; }
    else if (m === 7 || m === 8) {
      sx = dc.vExt[0] / dc.wExt[0]; sy = dc.vExt[1] / dc.wExt[1];
      if (m === 7) { const s = Math.min(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx) * s; sy = Math.sign(sy) * s; }
    }
    return [sx, 0, 0, sy, dc.vOrg[0] - dc.wOrg[0] * sx, dc.vOrg[1] - dc.wOrg[1] * sy];
  };
  const M = () => mul(dc.world, page());

  // ---- clipping ----
  function setClip(segs, rule, mode) {
    // mode: 1 AND, 5 COPY (others approximated)
    if (mode !== 1 && mode !== 5) warn(`clip mode ${mode} approximated as ${mode === 4 ? 'AND' : 'COPY'}`);
    const parent = mode === 5 || (mode !== 1 && mode !== 4) ? null : dc.clip;
    const rect = rule !== 'evenodd-excl' ? asRect(segs) : null;
    let box = pathBox(segs);
    if (rule === 'evenodd-excl') box = parent?.box ?? [-Infinity, -Infinity, Infinity, Infinity];
    if (rect && parent?.rect) {
      // rectangle in a rectangle: one rectangle, no chain
      const r = andBox(rect, parent.rect);
      return (dc.clip = makeClip(isEmpty(r) ? [['M', 0, 0], ['Z']] : rectPath(ID, ...r), 'nonzero', null, r, isEmpty(r) ? [0, 0, -1, -1] : r));
    }
    dc.clip = makeClip(segs, rule === 'evenodd-excl' ? 'evenodd' : rule, parent, rect && !parent ? rect : null, andBox(box, parent?.box));
  }
  function makeClip(segs, rule, parent, rect, box) {
    const key = JSON.stringify([segs, rule, parent?.id ?? null]);
    let c = clipKey.get(key);
    if (!c) { c = { id: `c${clips.length + 1}`, segs, rule, parent: parent?.id ?? null, rect, box }; clips.push(c); clipKey.set(key, c); }
    return c;
  }

  // ---- output ----
  function strokeOf(pen, m) {
    if (!pen || pen.color == null || (pen.style & 0xf) === 5) return null;
    const cosmetic = pen.cosmetic || pen.width === 0;
    const w = cosmetic ? 1 : pen.width * scaleOf(m);
    const capBits = pen.style & 0xf00, joinBits = pen.style & 0xf000;
    const s = { color: pen.color, width: w, cosmetic,
      cap: cosmetic ? 'butt' : capBits === 0x100 ? 'square' : capBits === 0x200 ? 'butt' : 'round',
      join: cosmetic ? 'miter' : joinBits === 0x1000 ? 'bevel' : joinBits === 0x2000 ? 'miter' : 'round' };
    const st = pen.style & 0xf, u = cosmetic ? 1 : w;
    const dashes = { 1: cosmetic ? [18, 6] : [3, 1], 2: cosmetic ? [3, 3] : [1, 1], 3: cosmetic ? [9, 6, 3, 6] : [3, 1, 1, 1], 4: cosmetic ? [9, 3, 3, 3, 3, 3] : [3, 1, 1, 1, 1, 1] }[st];
    if (dashes) s.dash = dashes.map(d => d * (cosmetic ? 1 : u));
    if (st === 7 && pen.dashes?.length) s.dash = pen.dashes.map(d => d * (cosmetic ? 1 : scaleOf(m)));
    return s;
  }
  function emit(el) {
    flushMask();
    let bb = el.box;
    if (el.stroke) { const p = el.stroke.cosmetic ? 0 : el.stroke.width / 2; bb = [bb[0] - p, bb[1] - p, bb[2] + p, bb[3] + p]; }
    bb = andBox(bb, dc.clip?.box);
    if (isEmpty(bb)) return;   // fully clipped away
    el.box = bb; el.clip = dc.clip?.id ?? null;
    elements.push(el);
  }
  function drawPath(segs, fill, stroke) {
    if (!segs.length) return;
    const m = M();
    const f = fill && dc.brush?.color != null ? dc.brush : null, s = stroke ? strokeOf(dc.pen, m) : null;
    if (fill && dc.brush?.hatch != null) warn('hatched brush drawn solid');
    if (!f && !s) return;
    emit({ type: 'path', segs, fill: f ? f.color : null, rule: dc.fillMode === 1 ? 'evenodd' : 'nonzero', stroke: s, box: pathBox(segs), miter: dc.miter });
  }
  // a figure for the current path or drawn at once (fill = closed shape with brush, stroke with pen)
  const ensureM = () => { if (!path.length) path.push(['M', ...ap(M(), ...dc.pos)]); };
  function figure(segs, closedFill) {
    if (inPath) { path.push(...segs); return; }
    drawPath(segs, closedFill, true);
  }

  // ---- bitmaps ----
  const images = [];          // unique PNGs
  const imageKey = new Map();
  function imageId(w, h, rgba) {
    const data = png(w, h, rgba).toString('base64');
    let im = imageKey.get(data);
    if (!im) { im = { id: `i${images.length + 1}`, data }; images.push(im); imageKey.set(data, im); }
    return im.id;
  }
  function placeImage(bm, x, y, cx, cy) {
    const m = mul([cx, 0, 0, cy, x, y], M());
    const bb = emptyBox();
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) growBox(bb, ...ap(m, u, v));
    emit({ type: 'image', m, id: imageId(bm.w, bm.h, bm.rgba), box: bb });
  }
  // transparent bitmaps come as a pair of raster ops on the same rectangle:
  //   SRCAND mask, then SRCPAINT image: opaque where the mask is dark;
  //   SRCPAINT mask, then SRCAND image: opaque where the mask is light
  const lum = (a, i) => (a[i] + a[i + 1] + a[i + 2]) / 3;
  function alone(p) {
    // one of the pair alone: AND keeps the destination where the source is white, OR where it is black
    const out = Buffer.from(p.bm.rgba);
    for (let i = 0; i < out.length; i += 4) { const l = lum(out, i); if (p.rop === 0x008800c6 ? l > 250 : l < 5) out[i + 3] = 0; }
    const saved = dc; dc = p.dc;
    placeImage({ ...p.bm, rgba: out }, ...p.dest);
    dc = saved;
  }
  function flushMask() {
    if (!pendingMask) return;
    const p = pendingMask; pendingMask = null;
    alone(p);
  }
  function blit(bm, dest, rop) {
    if (rop === 0x00aa0029) return;   // NOP
    if (rop === 0x008800c6 || rop === 0x00ee0086) {
      const p = pendingMask;
      if (p && p.rop !== rop && p.dest.every((v, i) => v === dest[i]) && p.bm.w === bm.w && p.bm.h === bm.h) {
        pendingMask = null;
        const out = Buffer.from(bm.rgba), darkOpaque = p.rop === 0x008800c6;
        for (let i = 0; i < out.length; i += 4) { const l = lum(p.bm.rgba, i); out[i + 3] = (darkOpaque ? l < 128 : l >= 128) ? 255 : 0; }
        placeImage({ ...bm, rgba: out }, ...dest);
        return;
      }
      flushMask();
      pendingMask = { bm, dest, rop, dc: { ...dc } };
      return;
    }
    flushMask();
    if (rop !== 0x00cc0020) warn(`raster op 0x${rop.toString(16)} drawn as SRCCOPY`);
    placeImage(bm, ...dest);
  }
  function fillRectRop(x, y, cx, cy, rop) {
    const color = rop === 0x42 ? '#000' : rop === 0xff0062 ? '#fff' : rop === 0xf00021 ? dc.brush?.color : undefined;
    if (rop === 0x00aa0029) return;
    if (color === undefined) { warn(`BitBlt without bitmap, raster op 0x${rop.toString(16)} not supported`); return; }
    if (color == null) return;
    const segs = rectPath(M(), x, y, x + cx, y + cy);
    emit({ type: 'path', segs, fill: color, rule: 'nonzero', stroke: null, box: pathBox(segs) });
  }

  // ---- text ----
  function text(o, wide) {
    const ref = [buf.readInt32LE(o + 36), buf.readInt32LE(o + 40)], n = buf.readUInt32LE(o + 44), off = buf.readUInt32LE(o + 48);
    const opts = buf.readUInt32LE(o + 52), offDx = buf.readUInt32LE(o + 72);
    if (!n) return;
    if (opts & 0x10) { warn('text with glyph indices (ETO_GLYPH_INDEX) left out'); return; }
    const str = wide ? buf.toString('utf16le', o + off, o + off + n * 2) : buf.toString('latin1', o + off, o + off + n);
    const dx = offDx ? Array.from({ length: n }, (_, i) => buf.readInt32LE(o + offDx + i * (opts & 0x2000 ? 8 : 4))) : null;
    const m = M(), f = dc.font, em = f.height < 0 ? -f.height : f.height > 0 ? f.height * 0.82 : 12;
    if (opts & 0x2 && dc.bkMode === 2) {
      const r = [56, 60, 64, 68].map(k => buf.readInt32LE(o + k));
      if (r[2] > r[0] && r[3] > r[1]) { const segs = rectPath(m, ...r); emit({ type: 'path', segs, fill: dc.bkColor, rule: 'nonzero', stroke: null, box: pathBox(segs) }); }
    }
    const ta = dc.textAlign, h = ta & 6, v = ta & 24;
    const total = dx ? dx.reduce((a, b) => a + b, 0) : str.length * em * 0.55;
    let x0 = ref[0];
    if (h === 6) x0 -= total / 2; else if (h === 2) x0 -= total;
    const baseline = v === 24 ? 0 : v === 8 ? -0.212 * em : 0.905 * em;
    const rot = f.escapement ? -f.escapement / 10 : 0;
    const xs = [];
    if (dx) { let x = x0; for (let i = 0; i < n; i++) { xs.push(x); x += dx[i]; } }
    // text box for cropping (rotation ignored)
    const bb = emptyBox();
    for (const [u, w] of [[x0, ref[1] + baseline - 0.905 * em], [x0 + total, ref[1] + baseline + 0.212 * em]]) growBox(bb, ...ap(m, u, w));
    emit({ type: 'text', m, str, x: dx ? xs : [x0], y: ref[1] + baseline, anchor: dx ? 'start' : ['start', 'end', 'middle', 'middle'][h / 2] ?? 'start',
      rot, ref, em, font: f, color: dc.textColor, box: bb });
  }

  // ---- record loop ----
  let o = 0;
  while (o + 8 <= buf.length) {
    const t = buf.readUInt32LE(o), size = buf.readUInt32LE(o + 4);
    if (size < 8 || o + size > buf.length) { warn('truncated record'); break; }
    stats.records++;
    stats.counts[t] = (stats.counts[t] ?? 0) + 1;
    const i32 = k => buf.readInt32LE(o + k), u32 = k => buf.readUInt32LE(o + k), f32 = k => buf.readFloatLE(o + k);
    const pts16 = (k, n) => Array.from({ length: n }, (_, j) => [buf.readInt16LE(o + k + j * 4), buf.readInt16LE(o + k + j * 4 + 2)]);
    const pts32 = (k, n) => Array.from({ length: n }, (_, j) => [buf.readInt32LE(o + k + j * 8), buf.readInt32LE(o + k + j * 8 + 4)]);
    const toDev = p => p.map(([x, y]) => ap(M(), x, y));
    switch (t) {
      case 1: case 14: break;
      case 70: {   // comment: EMF+ (GDI+) records, Visio private data
        if (size >= 16 && u32(12) === 0x2b464d45 && !stats.emfPlus && buf.readUInt16LE(o + 16) === 0x4001) {
          const dual = (buf.readUInt16LE(o + 18) & 1) === 1;
          stats.emfPlus = dual ? 'dual' : 'only';
          if (!dual) warn('EMF+ only (no GDI fallback): EMF+ records are not drawn, the picture may be incomplete');
        }
        break;
      }
      // ---- state ----
      case 9: dc.wExt = [i32(8), i32(12)]; break;
      case 10: dc.wOrg = [i32(8), i32(12)]; break;
      case 11: dc.vExt = [i32(8), i32(12)]; break;
      case 12: dc.vOrg = [i32(8), i32(12)]; break;
      case 17: dc.mapMode = u32(8); break;
      case 18: dc.bkMode = u32(8); break;
      case 19: dc.fillMode = u32(8); break;
      case 22: dc.textAlign = u32(8); break;
      case 24: dc.textColor = colorref(buf, o + 8); break;
      case 25: dc.bkColor = colorref(buf, o + 8); break;
      case 58: dc.miter = f32(8); break;
      case 31: dc.vExt = [dc.vExt[0] * i32(8) / i32(12), dc.vExt[1] * i32(16) / i32(20)]; break;
      case 32: dc.wExt = [dc.wExt[0] * i32(8) / i32(12), dc.wExt[1] * i32(16) / i32(20)]; break;
      case 35: dc.world = [0, 1, 2, 3, 4, 5].map(k => f32(8 + 4 * k)); break;
      case 36: {
        const x = [0, 1, 2, 3, 4, 5].map(k => f32(8 + 4 * k)), mode = u32(32);
        dc.world = mode === 1 ? ID : mode === 2 ? mul(x, dc.world) : mode === 3 ? mul(dc.world, x) : mode === 4 ? x : dc.world;
        break;
      }
      case 33: stack.push({ ...dc }); break;
      case 34: {
        const n = i32(8);
        const target = n < 0 ? stack.length + n : n - 1;
        if (target >= 0 && target < stack.length) { dc = stack[target]; stack.length = target; }
        else warn('RestoreDC out of range');
        break;
      }
      // ---- objects ----
      case 38: objects[u32(8)] = { kind: 'pen', style: u32(12), width: i32(16), color: (u32(12) & 0xf) === 5 ? null : colorref(buf, o + 24), cosmetic: i32(16) === 0 }; break;
      case 95: {
        const style = u32(28), bs = u32(36), n = u32(48);
        objects[u32(8)] = { kind: 'pen', style, width: u32(32), cosmetic: !(style & 0x10000), color: bs === 1 || (style & 0xf) === 5 ? null : colorref(buf, o + 40),
          dashes: n ? Array.from({ length: n }, (_, j) => u32(52 + j * 4)) : null };
        if (bs !== 0 && bs !== 1) warn(`pen brush style ${bs} drawn solid`);
        break;
      }
      case 39: {
        const style = u32(12);
        objects[u32(8)] = { kind: 'brush', color: style === 1 ? null : colorref(buf, o + 16), hatch: style === 2 ? u32(20) : null };
        if (style > 2) warn(`brush style ${style} drawn solid`);
        break;
      }
      case 93: case 94: objects[u32(8)] = { kind: 'brush', color: '#808080' }; warn('pattern brush drawn grey'); break;
      case 82: {
        const face = buf.toString('utf16le', o + 40, o + 104).replace(/\0[\s\S]*$/, '');
        objects[u32(8)] = { kind: 'font', height: i32(12), escapement: i32(20), weight: i32(28), italic: buf[o + 32] !== 0, face: face || 'Arial' };
        break;
      }
      case 37: {
        const h = u32(8), obj = h & 0x80000000 ? STOCK[h & 0x7fffffff] : objects[h];
        if (!obj) { if (!(h & 0x80000000)) warn('SelectObject: unknown handle'); break; }   // undocumented stock objects (0x80000014): no-op as in GDI
        if (obj.kind === 'pen') dc.pen = obj; else if (obj.kind === 'brush') dc.brush = obj; else if (obj.kind === 'font') dc.font = obj.height != null ? obj : DEFAULT_FONT;
        break;
      }
      case 40: delete objects[u32(8)]; break;
      // ---- paths ----
      case 59: path = []; inPath = true; figStart = null; break;
      case 60: inPath = false; break;
      case 68: path = null; inPath = false; break;
      case 61: if (inPath) path.push(['Z']); if (figStart) dc.pos = figStart; break;
      case 62: case 63: case 64: {
        if (path) drawPath(path, t !== 64, t !== 62);
        path = null;
        break;
      }
      case 67: {
        if (path) setClip(path, dc.fillMode === 1 ? 'evenodd' : 'nonzero', u32(8));
        path = null;
        break;
      }
      case 66: warn('WidenPath approximated (path kept as is)'); break;
      // ---- drawing ----
      case 27: {
        dc.pos = [i32(8), i32(12)];
        if (inPath) { path.push(['M', ...ap(M(), ...dc.pos)]); figStart = dc.pos; }
        break;
      }
      case 54: {
        const p = [i32(8), i32(12)];
        if (inPath) { ensureM(); path.push(['L', ...ap(M(), ...p)]); }
        else drawPath([['M', ...ap(M(), ...dc.pos)], ['L', ...ap(M(), ...p)]], false, true);
        dc.pos = p;
        break;
      }
      case 6: case 89: case 5: case 88: {
        const n = u32(24), p = t > 80 ? pts16(28, n) : pts32(28, n), d = toDev(p), bez = t === 5 || t === 88;
        const segs = [];
        if (!inPath) segs.push(['M', ...ap(M(), ...dc.pos)]);
        if (bez) for (let j = 0; j + 2 < d.length; j += 3) segs.push(['C', ...d[j], ...d[j + 1], ...d[j + 2]]);
        else for (const q of d) segs.push(['L', ...q]);
        if (inPath) { ensureM(); path.push(...segs); } else drawPath(segs, false, true);
        if (p.length) dc.pos = p[p.length - 1];
        break;
      }
      case 3: case 86: case 4: case 87: case 2: case 85: {
        const n = u32(24), p = t > 80 ? pts16(28, n) : pts32(28, n), d = toDev(p);
        if (!d.length) break;
        const poly = t === 3 || t === 86, bez = t === 2 || t === 85;
        const segs = [['M', ...d[0]]];
        if (bez) for (let j = 1; j + 2 < d.length; j += 3) segs.push(['C', ...d[j], ...d[j + 1], ...d[j + 2]]);
        else for (const q of d.slice(1)) segs.push(['L', ...q]);
        if (poly) segs.push(['Z']);
        figure(segs, poly);
        break;
      }
      case 7: case 8: case 90: case 91: {
        const np = u32(24), counts = Array.from({ length: np }, (_, j) => u32(32 + j * 4)), total = u32(28), k = 32 + np * 4;
        const all = toDev(t > 80 ? pts16(k, total) : pts32(k, total)), poly = t === 8 || t === 91, segs = [];
        let j = 0;
        for (const c of counts) {
          const q = all.slice(j, j + c); j += c;
          if (!q.length) continue;
          segs.push(['M', ...q[0]], ...q.slice(1).map(p => ['L', ...p]));
          if (poly) segs.push(['Z']);
        }
        figure(segs, poly);
        break;
      }
      case 43: figure(rectPath(M(), i32(8), i32(12), i32(16), i32(20)), true); break;
      case 44: figure(roundRectPath(M(), i32(8), i32(12), i32(16), i32(20), i32(24), i32(28)), true); break;
      case 42: figure(ellipsePath(M(), i32(8), i32(12), i32(16), i32(20)), true); break;
      // ---- clipping ----
      case 30: setClip(rectPath(M(), i32(8), i32(12), i32(16), i32(20)), 'nonzero', 1); break;
      case 29: {
        const big = 1e7, segs = [...rectPath(ID, -big, -big, big, big), ...rectPath(M(), i32(8), i32(12), i32(16), i32(20))];
        setClip(segs, 'evenodd-excl', 1);
        break;
      }
      case 75: {
        const cb = u32(8), mode = u32(12);
        if (!cb) { if (mode === 5) dc.clip = null; break; }
        const n = buf.readUInt32LE(o + 16 + 8), segs = [];
        for (let j = 0; j < n; j++) { const r = o + 16 + 32 + j * 16; segs.push(...rectPath(ID, buf.readInt32LE(r), buf.readInt32LE(r + 4), buf.readInt32LE(r + 8), buf.readInt32LE(r + 12))); }
        setClip(segs, 'nonzero', mode);
        break;
      }
      case 26: warn('OffsetClipRgn ignored'); break;
      // ---- bitmaps ----
      case 81: {
        const x = i32(24), y = i32(28), sx = i32(32), sy = i32(36), sw = i32(40), sh = i32(44), offBmi = u32(48), cbBmi = u32(52), offBits = u32(56), rop = u32(68), cx = i32(72), cy = i32(76);
        if (!cbBmi) { fillRectRop(x, y, cx, cy, rop); break; }
        const bm = dib(buf, o + offBmi, o + offBits, [sx, sy, sw, sh], warn);
        if (bm) blit(bm, [x, y, cx, cy], rop);
        break;
      }
      case 76: case 77: {
        const x = i32(24), y = i32(28), cx = i32(32), cy = i32(36), rop = u32(40);
        const base = t === 76 ? 0 : 0, offBmi = u32(84 + base), cbBmi = u32(88 + base), offBits = u32(92 + base);
        const scx = t === 77 ? i32(100) : cx, scy = t === 77 ? i32(104) : cy;
        if (!cbBmi) { fillRectRop(x, y, cx, cy, rop); break; }
        const bm = dib(buf, o + offBmi, o + offBits, [i32(44), i32(48), scx, scy], warn);
        if (bm) blit(bm, [x, y, cx, cy], rop);
        break;
      }
      case 80: {   // SetDIBitsToDevice: 1:1
        const x = i32(24), y = i32(28), sx = i32(32), sy = i32(36), cx = i32(40), cy = i32(44), offBmi = u32(48), offBits = u32(56);
        const bm = dib(buf, o + offBmi, o + offBits, [sx, sy, cx, cy], warn);
        if (bm) blit(bm, [x, y, cx, cy], 0x00cc0020);
        break;
      }
      case 118: {   // GradientFill, rectangles only (triangles drawn flat)
        const nv = u32(24), nt = u32(28), mode = u32(32), v = [];
        for (let j = 0; j < nv; j++) { const q = o + 36 + j * 16; v.push({ x: buf.readInt32LE(q), y: buf.readInt32LE(q + 4), c: [buf.readUInt16LE(q + 8), buf.readUInt16LE(q + 10), buf.readUInt16LE(q + 12)].map(c => c >> 8) }); }
        const hx = c => '#' + c.map(hex2).join('');
        for (let j = 0; j < nt; j++) {
          const q = o + 36 + nv * 16 + j * (mode === 2 ? 12 : 8), a = v[buf.readUInt32LE(q)], b = v[buf.readUInt32LE(q + 4)];
          if (!a || !b) continue;
          if (mode === 2) { warn('triangle gradient drawn flat'); const c = v[buf.readUInt32LE(q + 8)]; const segs = [['M', ...ap(M(), a.x, a.y)], ['L', ...ap(M(), b.x, b.y)], ['L', ...ap(M(), c.x, c.y)], ['Z']]; emit({ type: 'path', segs, fill: hx(a.c), rule: 'nonzero', stroke: null, box: pathBox(segs) }); continue; }
          const segs = rectPath(M(), a.x, a.y, b.x, b.y);
          const p0 = ap(M(), a.x, a.y), p1 = mode === 0 ? ap(M(), b.x, a.y) : ap(M(), a.x, b.y);
          emit({ type: 'path', segs, fill: { from: hx(a.c), to: hx(b.c), p0, p1 }, rule: 'nonzero', stroke: null, box: pathBox(segs) });
        }
        break;
      }
      // ---- text ----
      case 84: text(o, true); break;
      case 83: text(o, false); break;
      default:
        if (IGNORED.has(t)) break;
        stats.unsupported[NAMES[t] ?? t] = (stats.unsupported[NAMES[t] ?? t] ?? 0) + 1;
    }
    if (t === 14) break;
    o += size;
  }
  flushMask();
  for (const [k, n] of Object.entries(stats.unsupported)) warn(`unsupported record ${k} (${n}x)`);

  // ---------- serialise ----------
  let box = emptyBox();
  for (const e of elements) box = [Math.min(box[0], e.box[0]), Math.min(box[1], e.box[1]), Math.max(box[2], e.box[2]), Math.max(box[3], e.box[3])];
  if (!crop || isEmpty(box)) box = frame;
  else box = andBox(box, frame[2] > frame[0] ? [frame[0] - 1, frame[1] - 1, frame[2] + 1, frame[3] + 1] : null);
  if (isEmpty(box)) box = frame;
  const bw = box[2] - box[0], bh = box[3] - box[1];
  const k = targetW / bw, W = +(bw * k).toFixed(1), H = +(bh * k).toFixed(1);
  // coordinates: integers of 0.1 output units, written relative in paths (no rounding drift)
  const q = (v, i) => Math.round((v - box[i]) * k * 10);
  const num = n => { const s = (n / 10).toString(); return s.replace(/^(-?)0\./, '$1.'); };
  const join = arr => arr.reduce((s, n) => { const v = num(n); return s + (s && !v.startsWith('-') ? ' ' : '') + v; }, '');
  const pathD = segs => {
    let d = '', cx = 0, cy = 0, sx = 0, sy = 0, last = '';
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s[0] === 'Z') { d += 'z'; cx = sx; cy = sy; last = 'z'; continue; }
      const p = [];
      for (let j = 1; j < s.length; j += 2) p.push(q(s[j], 0), q(s[j + 1], 1));
      if (s[0] === 'M') {
        d += 'M' + join(p); cx = sx = p[0]; cy = sy = p[1]; last = 'M';
        continue;
      }
      const rel = [];
      for (let j = 0; j < p.length; j += 2) rel.push(p[j] - cx, p[j + 1] - cy);
      const cmd = s[0] === 'L' ? 'l' : 'c';
      if (rel.every(v => v === 0)) continue;   // zero-length segment
      if (cmd === 'l' && segs[i + 1]?.[0] === 'Z' && p[0] === sx && p[1] === sy) continue;   // z closes it anyway
      const body = join(rel);
      d += (last === cmd ? (body.startsWith('-') ? '' : ' ') : cmd) + body;
      last = cmd;
      cx = p[p.length - 2]; cy = p[p.length - 1];
    }
    return d;
  };
  const f1 = v => +(+v).toFixed(2);
  const defs = [];
  let gid = 0;
  for (const c of clips) {
    const used = elements.some(e => e.clip === c.id) || clips.some(x => x.parent === c.id);
    if (!used) continue;
    defs.push(`<clipPath id="${c.id}"${c.parent ? ` clip-path="url(#${c.parent})"` : ''}><path d="${pathD(c.segs)}"${c.rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath>`);
  }
  const usedImages = new Set(elements.filter(e => e.type === 'image').map(e => e.id));
  for (const im of images) if (usedImages.has(im.id)) defs.push(`<image id="${im.id}" width="1" height="1" preserveAspectRatio="none" href="data:image/png;base64,${im.data}"/>`);
  const toOut = m => mul(m, [k, 0, 0, k, -box[0] * k, -box[1] * k]);
  const mat = m => `matrix(${toOut(m).map(v => +v.toPrecision(6)).join(" ")})`;
  const styleOf = e => {
    if (e.type !== 'path') return '';
    let s = '';
    if (e.fill == null) s += ' fill="none"';
    else if (typeof e.fill === 'object') {
      const id = `g${++gid}`, a = e.fill;
      defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(q(a.p0[0], 0))}" y1="${num(q(a.p0[1], 1))}" x2="${num(q(a.p1[0], 0))}" y2="${num(q(a.p1[1], 1))}"><stop offset="0" stop-color="${a.from}"/><stop offset="1" stop-color="${a.to}"/></linearGradient>`);
      s += ` fill="url(#${id})"`;
    } else s += ` fill="${e.fill}"` + (e.rule === 'evenodd' ? ' fill-rule="evenodd"' : '');
    const st = e.stroke;
    if (st) {
      s += ` stroke="${st.color}"`;
      if (st.cosmetic) s += ' stroke-width="1" vector-effect="non-scaling-stroke"';
      else s += ` stroke-width="${f1(st.width * k)}"`;
      if (st.cap !== 'butt') s += ` stroke-linecap="${st.cap}"`;
      if (st.join !== 'miter') s += ` stroke-linejoin="${st.join}"`;
      else if ((e.miter ?? 10) !== 4) s += ` stroke-miterlimit="${f1(e.miter ?? 10)}"`;
      if (st.dash) s += ` stroke-dasharray="${st.dash.map(d => f1(d * (st.cosmetic ? 1 : k))).join(' ')}"`;
    }
    return s;
  };
  // a fill directly followed by a stroke of the same outline (Visio does that for every shape): one element
  const items = [];
  for (const e of elements) {
    if (e.type === 'path') e.d = pathD(e.segs);
    const prev = items[items.length - 1];
    if (e.type === 'path' && e.fill == null && e.stroke && prev?.type === 'path' && prev.fill != null && !prev.stroke && prev.clip === e.clip && prev.d === e.d) {
      items[items.length - 1] = { ...prev, stroke: e.stroke, miter: e.miter };
      continue;
    }
    items.push(e);
  }
  let body = '', openClip = null, run = [];
  const flushRun = () => {
    if (!run.length) return;
    const st = run[0].st;
    body += run.length === 1 ? `<path${st} d="${run[0].d}"/>` : `<g${st}>${run.map(r => `<path d="${r.d}"/>`).join('')}</g>`;
    run = [];
  };
  const closeClip = () => { flushRun(); if (openClip != null) { body += '</g>'; openClip = null; } };
  for (const e of items) {
    if (e.clip !== openClip) { closeClip(); if (e.clip) { body += `<g clip-path="url(#${e.clip})">`; openClip = e.clip; } }
    if (e.type === 'path') {
      const st = styleOf(e);
      if (run.length && run[0].st !== st) flushRun();
      run.push({ st, d: e.d });
    } else if (e.type === 'image') {
      flushRun();
      body += `<use href="#${e.id}" transform="${mat(e.m)}"/>`;
    } else if (e.type === 'text') {
      flushRun();
      const f = e.font, fam = `${esc(f.face)}, Arial, sans-serif`;
      const rot = e.rot ? ` rotate(${f1(e.rot)} ${f1(e.ref[0])} ${f1(e.ref[1])})` : '';
      body += `<text transform="${mat(e.m)}${rot}" x="${e.x.map(f1).join(' ')}" y="${f1(e.y)}" font-family="${fam}" font-size="${f1(e.em)}"` +
        `${f.weight >= 600 ? ` font-weight="${f.weight}"` : ''}${f.italic ? ' font-style="italic"' : ''}${e.anchor !== 'start' ? ` text-anchor="${e.anchor}"` : ''} fill="${e.color}" xml:space="preserve">${esc(e.str)}</text>`;
    }
  }
  closeClip();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    (defs.length ? `<defs>${defs.join('')}</defs>` : '') + body + '</svg>';
  return { svg, width: W, height: H, warnings: [...warnings], stats: { ...stats, elements: elements.length, clips: clips.length, images: usedImages.size, box, frame } };
}
