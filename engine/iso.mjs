// Isometric drawing engine: world coordinates in grid units -> deterministic SVG.
// World axes: x runs right-down, y runs left-down, z runs up (true isometric, 30°).
import fs from 'node:fs';
import path from 'node:path';
import { STATUS, deviceSvg } from './fronts.mjs';
import { arcSvg } from './arc.mjs';
import { isoShape } from './generic.mjs';
import { markSvg, boxAnchor, iconSvg, markOffset, markAnchor, occupy } from './marks.mjs';

const C = Math.cos(Math.PI / 6);
const S = 0.5;

// Screen-space unit vectors of the world axes.
export const AXIS = { x: [C, S], y: [-C, S], z: [0, -1], '-x': [-C, -S], '-y': [C, -S], '-z': [0, 1] };

// status colours (tags, legend dots, rack LEDs): active / passive / warn / error (defined with the device fronts)
export { STATUS };

const LAYER = { glow: 0, floor: 1, shadow: 2, object: 3, overlay: 4 };

const f2 = v => +v.toFixed(2);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const color = {
  parse(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = [...h].map(c => c + c).join('');
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  },
  fmt(rgb) {
    return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  },
  mix(a, b, t) {
    const A = color.parse(a), B = color.parse(b);
    return color.fmt(A.map((v, i) => v + (B[i] - v) * t));
  },
  // f < 0 darkens towards black, f > 0 lightens towards white
  shade(a, f) {
    return f < 0 ? color.mix(a, '#000000', -f) : color.mix(a, '#ffffff', f);
  },
  // hex <-> OKLCH ([L, C, h in degrees]); sRGB with the standard transfer curve
  oklch(h) {
    const [r, g, b] = color.parse(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
  },
  // OKLCH -> linear sRGB (may lie outside 0..1)
  oklchLinear([L, C, H]) {
    const A = C * Math.cos(H * Math.PI / 180), B = C * Math.sin(H * Math.PI / 180);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  },
  // OKLCH -> hex; outside sRGB the chroma is lowered until it fits (hue and lightness stay)
  fromOklch([L, C, H]) {
    const ok = c => color.oklchLinear([L, c, H]).every(v => v >= -1e-4 && v <= 1 + 1e-4);
    let c = C;
    if (!ok(c)) { let lo = 0, hi = C; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; } c = lo; }
    return color.fmt(color.oklchLinear([L, c, H]).map(v => { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }));
  },
  // mix in OKLCH along the shorter way round the hue circle: the colours in between keep their saturation (an RGB mix of
  // two opposite tones, gold and blue, is a grey); a grey end takes the other end's hue
  hueMix(a, b, t) {
    const [L1, C1, H1] = color.oklch(a), [L2, C2, H2] = color.oklch(b);
    const h1 = C1 < 0.02 ? H2 : H1, h2 = C2 < 0.02 ? H1 : H2, d = ((h2 - h1 + 540) % 360) - 180;
    return color.fromOklch([L1 + (L2 - L1) * t, C1 + (C2 - C1) * t, (h1 + d * t + 360) % 360]);
  },
  // colour at t (0..1) along evenly spaced stops
  at(stops, t) {
    if (stops.length === 1) return stops[0];
    t = Math.max(0, Math.min(1, t));
    const k = t * (stops.length - 1), i = Math.min(Math.floor(k), stops.length - 2);
    return color.mix(stops[i], stops[i + 1], k - i);
  },
};

// screen-space convex hull (monotone chain), used for tube silhouettes
function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => {
    const h = [];
    for (const q of list) { while (h.length >= 2 && cross(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

// Bonds: n parallel copies of a polyline, `gap` apart, mitred so the corners stay parallel. With fan > 1 the copies
// spread to gap * fan at the ends (over `taper` length: straight out of the device, then a short diagonal), so the
// cables land side by side on the device edge. Works in any unit (grid or px); a height on a point ([x, y, z]) is kept.
export function bondPaths(pts, n, gap, { fan = 1, taper = 0, ends = [true, true] } = {}) {
  const nrm = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const keep = (p, q) => (p.length > 2 ? [q[0], q[1], p[2]] : q);
  const offset = o => pts.map((p, i) => {
    const a = pts[i - 1], b = pts[i + 1];
    let v;
    if (!a) v = nrm(p, b); else if (!b) v = nrm(a, p);
    else { const n1 = nrm(a, p), n2 = nrm(p, b), m = 1 + n1[0] * n2[0] + n1[1] * n2[1]; v = [(n1[0] + n2[0]) / m, (n1[1] + n2[1]) / m]; }
    return keep(p, [p[0] + v[0] * o, p[1] + v[1] * o]);
  });
  // replace the end point by: spread point on the edge, straight piece, diagonal back onto the offset line
  const flare = (q, o, end) => {
    const P = end ? [...pts].reverse() : pts, Q = end ? [...q].reverse() : q;
    const [p0, p1] = P, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (L < taper * 2.2) return q;
    const d = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L], v = nrm(p0, p1).map(c => (end ? -c : c)), at = (s, k) => keep(p0, [p0[0] + d[0] * s + v[0] * o * k, p0[1] + d[1] * s + v[1] * o * k]);
    const out = [at(0, fan), at(taper * 0.45, fan), at(taper, 1), ...Q.slice(1)];
    return end ? out.reverse() : out;
  };
  return Array.from({ length: n }, (_, i) => {
    const o = (i - (n - 1) / 2) * gap;
    let q = offset(o);
    if (fan > 1 && taper > 0 && o) { if (ends[0]) q = flare(q, o, false); if (ends[1]) q = flare(q, o, true); }
    return q;
  });
}

// JPEG: size from the first SOF marker; EXIF orientation 5-8 (rotated by 90°) swaps it, as browsers show it upright
function jpegSize(b) {
  let o = 2, w = 0, h = 0, orient = 1;
  while (o + 9 < b.length && b[o] === 0xFF) {
    const m = b[o + 1], len = b.readUInt16BE(o + 2);
    if (m === 0xE1 && b.toString('ascii', o + 4, o + 10) === 'Exif\0\0') {
      const t = o + 10, le = b.toString('ascii', t, t + 2) === 'II', u16 = i => (le ? b.readUInt16LE(i) : b.readUInt16BE(i));
      const ifd = t + (le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4));
      if (ifd + 2 <= o + 2 + len) for (let i = 0, n = u16(ifd); i < n && ifd + 14 + i * 12 <= b.length; i++) if (u16(ifd + 2 + i * 12) === 0x0112) orient = u16(ifd + 10 + i * 12);
    }
    if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) { h = b.readUInt16BE(o + 5); w = b.readUInt16BE(o + 7); break; }
    o += 2 + len;
  }
  if (!w || !h) return null;
  return orient >= 5 && orient <= 8 ? [h, w] : [w, h];
}
function webpSize(b) {
  const c = b.toString('ascii', 12, 16);
  if (c === 'VP8 ') return [b.readUInt16LE(26) & 0x3FFF, b.readUInt16LE(28) & 0x3FFF];
  if (c === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3FFF) + 1, ((v >>> 14) & 0x3FFF) + 1]; }
  if (c === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  return null;
}
// raster image in a buffer: { type: png | jpeg | webp | gif | bmp, mime, size: [w, h] } by content, or null
export function rasterOf(b) {
  if (b.length >= 24 && b.toString('ascii', 1, 4) === 'PNG') return { type: 'png', mime: 'image/png', size: [b.readUInt32BE(16), b.readUInt32BE(20)] };
  const jpg = b[0] === 0xFF && b[1] === 0xD8 ? jpegSize(b) : null;
  if (jpg) return { type: 'jpeg', mime: 'image/jpeg', size: jpg };
  const webp = b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' ? webpSize(b) : null;
  if (webp) return { type: 'webp', mime: 'image/webp', size: webp };
  if (b.length >= 10 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6))) return { type: 'gif', mime: 'image/gif', size: [b.readUInt16LE(6), b.readUInt16LE(8)] };
  if (b.length >= 26 && b.toString('ascii', 0, 2) === 'BM') return { type: 'bmp', mime: 'image/bmp', size: [Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22))] };
  const tiff = b.length >= 8 && (b.toString('ascii', 0, 4) === 'II*\0' || b.toString('ascii', 0, 4) === 'MM\0*') ? tiffSize(b) : null;
  if (tiff) return { type: 'tiff', mime: 'image/tiff', size: tiff };   // known for sizes only; browsers cannot show it
  return null;
}
// TIFF: ImageWidth (256) and ImageLength (257) from the first IFD
function tiffSize(b) {
  const le = b[0] === 0x49, u16 = i => (le ? b.readUInt16LE(i) : b.readUInt16BE(i)), u32 = i => (le ? b.readUInt32LE(i) : b.readUInt32BE(i));
  const ifd = u32(4);
  if (ifd + 2 > b.length) return null;
  let w = 0, h = 0;
  for (let i = 0, n = u16(ifd); i < n && ifd + 2 + i * 12 + 12 <= b.length; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), v = u16(e + 2) === 3 ? u16(e + 8) : u32(e + 8);
    if (tag === 256) w = v; else if (tag === 257) h = v;
  }
  return w && h ? [w, h] : null;
}
// raster image file: { type, mime, size: [w, h] } by content, not by file name
export function rasterInfo(file) {
  const r = rasterOf(fs.readFileSync(file));
  if (r && ['png', 'jpeg', 'webp'].includes(r.type)) return r;
  throw new Error(`unsupported image: ${file} (PNG, JPEG, WebP or SVG)`);
}
const pngSize = file => rasterInfo(file).size;

// "<file>#crop=x0,y0,x1,y1": the part of an image a brand role uses (pixels of the file, or viewBox units of an SVG),
// stored by "asset add" in brands.local.json; the engine crops at render time
export function imageRef(src) {
  const m = String(src).match(/^(.*)#crop=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/);
  if (!m) return { file: src, crop: null };
  const c = m.slice(2).map(Number);
  if (!(c[2] > c[0] && c[3] > c[1])) throw new Error(`crop box of ${m[1]} must be x0,y0,x1,y1 with x1 > x0 and y1 > y0`);
  return { file: m[1], crop: c };
}

const isSvg = file => /\.svg$/i.test(file);
// size of an SVG from its viewBox (asset library images from tools/stencil.mjs)
export function svgSize(file) {
  const head = fs.readFileSync(file, 'utf8').slice(0, 2000);
  const vb = head.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (vb) return [+vb[1], +vb[2]];
  const w = head.match(/<svg\b[^>]*\bwidth="([\d.]+)/), h = head.match(/<svg\b[^>]*\bheight="([\d.]+)/);
  if (w && h) return [+w[1], +h[1]];
  throw new Error(`SVG without viewBox: ${file}`);
}
// pixel size (PNG, JPEG, WebP) or viewBox size (SVG) of an image file; with "#crop=" the size of the cropped part
export const imageSize = src => {
  const { file, crop } = imageRef(src);
  return crop ? [crop[2] - crop[0], crop[3] - crop[1]] : isSvg(file) ? svgSize(file) : pngSize(file);
};

export class Iso {
  constructor(tokens, { unit, root = '.' } = {}) {
    this.tokens = tokens;
    this.u = unit ?? tokens.unit ?? 40;
    // text width estimates assume the condensed default font; font.width scales them for wider fonts
    this.fw = tokens.font?.width ?? 1;
    this.root = root;
    this.defs = [];
    this.items = [];
    this.n = 0;
    this.blurs = {};
    this.bb = [Infinity, Infinity, -Infinity, -Infinity];
    this.svgImages = {};   // SVG images: defined once in defs, placed with <use>
    this.fullImages = {};  // cropped images, JPEG and WebP: defined once at full size, shown through a viewBox
  }

  id(p) { return `${p}${++this.n}`; }

  col(c) {
    if (typeof c === 'string' && c.startsWith('$')) {
      const v = this.tokens.color[c.slice(1)];
      if (!v) throw new Error(`unknown colour token ${c}`);
      return v;
    }
    return c;
  }

  // world -> screen; every projected point extends the drawing bounds
  P(x, y, z = 0, pad = 0) {
    const p = [(x - y) * C * this.u, (x + y) * S * this.u - z * this.u];
    this.grow(p, pad);
    return p;
  }

  grow([x, y], pad = 0) {
    const b = this.bb;
    b[0] = Math.min(b[0], x - pad); b[1] = Math.min(b[1], y - pad);
    b[2] = Math.max(b[2], x + pad); b[3] = Math.max(b[3], y + pad);
  }

  pts(list) { return list.map(([x, y]) => `${f2(x)},${f2(y)}`).join(' '); }

  // screen unit vector of a grid-plane direction
  gridDir([dx, dy]) {
    const v = [(dx - dy) * C, (dx + dy) * S], l = Math.hypot(v[0], v[1]);
    return [v[0] / l, v[1] / l];
  }

  // affine map from a local plane (1 local px = 1 screen px along each axis) to screen
  matrix(O, U, V) {
    U = typeof U === 'string' ? AXIS[U] : U;
    V = typeof V === 'string' ? AXIS[V] : V;
    return `matrix(${[U[0], U[1], V[0], V[1], O[0], O[1]].map(f2).join(' ')})`;
  }

  add(layer, depth, svg) { this.items.push({ l: LAYER[layer], depth, i: this.items.length, svg }); }

  blur(std) {
    if (!this.blurs[std]) {
      const id = this.id('bl');
      this.defs.push(`<filter id="${id}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${std}"/></filter>`);
      this.blurs[std] = id;
    }
    return this.blurs[std];
  }

  lin(p1, p2, c1, c2) {
    const id = this.id('lg');
    this.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f2(p1[0])}" y1="${f2(p1[1])}" x2="${f2(p2[0])}" y2="${f2(p2[1])}"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`);
    return `url(#${id})`;
  }

  // a fill: colour / token, or {from, to, dir} gradient in the element's own box
  paint(p) {
    if (p == null) return 'none';
    if (typeof p === 'string') return this.col(p);
    const id = this.id('pg');
    const d = { down: [0, 0, 0, 1], up: [0, 1, 0, 0], right: [0, 0, 1, 0], left: [1, 0, 0, 0], diag: [0, 0, 1, 1] }[p.dir || 'down'];
    this.defs.push(`<linearGradient id="${id}" x1="${d[0]}" y1="${d[1]}" x2="${d[2]}" y2="${d[3]}"><stop offset="0" stop-color="${this.col(p.from)}"/><stop offset="1" stop-color="${this.col(p.to)}"/></linearGradient>`);
    return `url(#${id})`;
  }

  fontCss(t) {
    const f = this.tokens.font;
    return `font-family:${f.family};font-stretch:${t.stretch ?? f.stretch};font-weight:${t.weight ?? f.weight};` +
      (t.italic ? 'font-style:italic;' : '') + (t.spacing ? `letter-spacing:${t.spacing * this.u}px;` : '');
  }

  textEl(t, x, y) {
    return `<text x="${f2(x)}" y="${f2(y)}" font-size="${f2((t.size ?? 0.5) * this.u)}" fill="${this.col(t.color ?? '$text')}"` +
      (t.opacity != null ? ` opacity="${t.opacity}"` : '') +
      ` text-anchor="${t.anchor ?? 'middle'}" dominant-baseline="central" style="${this.fontCss(t)}">${esc(t.value ?? t.text)}</text>`;
  }

  imageEl(im, W, H) {
    const ref = imageRef(im.src), file = path.resolve(this.root, ref.file), crop = ref.crop;
    const raster = isSvg(file) ? null : rasterInfo(file);
    const [iw, ih] = crop ? imageSize(im.src) : raster ? raster.size : svgSize(file);
    const pad = im.pad ?? 0.1, bw = W * (1 - 2 * pad), bh = H * (1 - 2 * pad);
    let w = bw, h = bh;
    if ((im.fit ?? 'contain') !== 'stretch') {
      const s = (im.fit === 'cover' ? Math.max(bw / iw, bh / ih) : Math.min(bw / iw, bh / ih)) * (im.scale ?? 1);
      w = iw * s; h = ih * s;
    }
    const x = (im.x ?? 0.5) * W - w / 2, y = (im.y ?? 0.5) * H - h / 2;
    if (crop || (raster && raster.type !== 'png')) {
      // own images (asset add): the file once at full size, the crop box as the viewBox of a nested <svg> (clips)
      const [fw, fh] = raster ? raster.size : svgSize(file);
      let id = this.fullImages[file];
      if (!id) {
        id = this.fullImages[file] = this.id('im');
        this.defs.push(`<image id="${id}" width="${f2(fw)}" height="${f2(fh)}" preserveAspectRatio="none" href="data:${raster ? raster.mime : 'image/svg+xml'};base64,${fs.readFileSync(file).toString('base64')}"/>`);
      }
      const [cx, cy] = crop ?? [0, 0], el = `<svg x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" viewBox="${f2(cx)} ${f2(cy)} ${f2(iw)} ${f2(ih)}" preserveAspectRatio="none" overflow="hidden"><use href="#${id}"/></svg>`;
      return im.opacity != null ? `<g opacity="${im.opacity}">${el}</g>` : el;
    }
    if (isSvg(file)) {
      // vector image (a stencil front from the asset library): defined once, placed as often as needed
      let id = this.svgImages[file];
      if (!id) {
        id = this.svgImages[file] = this.id('im');
        this.defs.push(`<image id="${id}" width="1" height="1" preserveAspectRatio="none" href="data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}"/>`);
      }
      return `<use href="#${id}" transform="matrix(${f2(w)} 0 0 ${f2(h)} ${f2(x)} ${f2(y)})"${im.opacity != null ? ` opacity="${im.opacity}"` : ''}/>`;
    }
    const data = fs.readFileSync(file).toString('base64');
    return `<image href="data:image/png;base64,${data}" x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" preserveAspectRatio="none"${im.opacity != null ? ` opacity="${im.opacity}"` : ''}/>`;
  }

  // "fit": shrink the text so it takes at most that share of the face width (condensed font, ~0.5 em per char)
  fitText(t, W) {
    if (!t.fit) return t;
    const n = String(t.value ?? t.text ?? '').length || 1;
    const max = (t.fit * W / n - (t.spacing ?? 0) * this.u) / (0.5 * this.fw * this.u);
    return { ...t, size: Math.min(t.size ?? 0.5, max) };
  }

  // generic device front without brand: status bar, LEDs and RJ45 ports. x = share of W, sizes = share of H
  panelEl({ bar, leds, ports, bays }, W, H) {
    let out = '';
    if (bays) {
      // drive bays: rows x cols grid between x and x + w (shares of W), y and y + h (shares of H)
      const rows = bays.rows ?? 1, cols = bays.cols ?? 8, gx = (bays.gap ?? 0.004) * W, gy = (bays.gapY ?? 0.08) * H;
      const x0 = (bays.x ?? 0.08) * W, y0 = (bays.y ?? 0.15) * H, bw = (bays.w ?? 0.84) * W, bh = (bays.h ?? 0.7) * H;
      const cw = (bw - gx * (cols - 1)) / cols, ch = (bh - gy * (rows - 1)) / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = x0 + c * (cw + gx), y = y0 + r * (ch + gy);
        out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(cw)}" height="${f2(ch)}" rx="${f2(ch * 0.08)}" fill="${this.col(bays.color ?? '#2A2E35')}"/>`;
        if (bays.led) out += `<circle cx="${f2(x + ch * 0.22)}" cy="${f2(y + ch * 0.5)}" r="${f2(ch * 0.1)}" fill="${this.col(bays.led)}"/>`;
      }
    }
    if (bar) {
      const x = (bar.x ?? 0.05) * W, w = (bar.w ?? 0.1) * W, h = (bar.h ?? 0.12) * H, y = (bar.y ?? 0.5) * H - h / 2;
      const c = this.col(bar.color ?? '$cyan');
      out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(Math.min(w, h) / 2)}" fill="${c}" filter="url(#${this.blur(bar.blur ?? 2)})" opacity="0.9"/>`;
      out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(Math.min(w, h) / 2)}" fill="${c}"/>`;
    }
    if (leds) {
      const r = (leds.r ?? 0.06) * H, gap = (leds.gap ?? 0.2) * H, y = (leds.y ?? 0.6) * H;
      for (let i = 0; i < (leds.n ?? 3); i++) {
        out += `<circle cx="${f2((leds.x ?? 0.3) * W + i * gap)}" cy="${f2(y)}" r="${f2(r)}" fill="${this.col(leds.color ?? '#3CC98A')}"/>`;
      }
    }
    if (ports) {
      const h = (ports.size ?? 0.4) * H, w = h * 1.15, gap = h * 0.25, ggap = h * 0.9, y = (ports.y ?? 0.55) * H - h / 2;
      let x = (ports.x ?? 0.6) * W;
      for (const n of ports.groups ?? [5]) {
        for (let i = 0; i < n; i++) {
          out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(h * 0.08)}" fill="${this.col(ports.color ?? '#30353C')}"/>`;
          out += `<rect x="${f2(x + w * 0.3)}" y="${f2(y + h * 0.72)}" width="${f2(w * 0.4)}" height="${f2(h * 0.28)}" fill="${this.col(ports.notch ?? '#15181C')}"/>`;
          if (ports.link) out += `<rect x="${f2(x)}" y="${f2(y - h * 0.32)}" width="${f2(w * 0.3)}" height="${f2(h * 0.14)}" fill="${this.col(ports.link)}"/>`;
          x += w + gap;
        }
        x += ggap - gap;
      }
    }
    return out;
  }

  // one face of a box, drawn in its own local frame (W x H px)
  face(O, U, V, W, H, spec = {}) {
    const fill = this.paint(spec.fill ?? '#999999');
    const parts = [`<rect width="${f2(W)}" height="${f2(H)}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`];
    if (spec.image) parts.push(this.imageEl(spec.image, W, H));
    if (spec.panel) parts.push(this.panelEl(spec.panel, W, H));
    if (spec.device) parts.push(deviceSvg(this, spec.device, W, H));   // drawn device front (engine/fronts.mjs)
    if (spec.svg) parts.push(spec.svg);
    if (spec.text) parts.push(this.textEl(this.fitText(spec.text, W), (spec.text.x ?? 0.5) * W, (spec.text.y ?? 0.5) * H));
    return `<g transform="${this.matrix(O, U, V)}">${parts.join('')}</g>`;
  }

  // vertical walls below a top polygon (screen points), only the ones facing the viewer
  extrude(poly, t, fill) {
    let area = 0;
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const sgn = area >= 0 ? 1 : -1;
    let out = '';
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1];
      const ny = sgn > 0 ? -ex : ex;
      if (ny > 1e-6) {
        out += `<polygon points="${this.pts([p, q, [q[0], q[1] + t], [p[0], p[1] + t]])}" fill="${fill}" stroke="${fill}" stroke-width="0.5"/>`;
      }
    });
    return out;
  }

  // text lying on the floor ('floor') or standing upright ('upright') along grid direction d
  label3d([x, y, z], d, t) {
    let U = this.gridDir(d);
    if (U[0] < -1e-6) U = [-U[0], -U[1]];
    let V = t.mode === 'upright' ? [0, 1] : this.gridDir([-d[1], d[0]]);
    if (V[1] < 0) V = [-V[0], -V[1]];
    const O = this.P(x, y, z);
    this.grow(O, (t.size ?? 0.5) * this.u * ((t.value ?? t.text ?? '').length * 0.4 + 0.5));
    return `<g transform="${this.matrix(O, U, V)}">${this.textEl(t, (t.dx ?? 0) * this.u, (t.dy ?? 0) * this.u)}</g>`;
  }

  // ---------- primitives ----------

  // layer 'floor' turns a low box into a slab (platform) that everything else stands on
  // title: shortcut for the text on titleFace (e.g. a platform's name on its front edge)
  box({ at = [0, 0, 0], size = [1, 1, 1], faces = {}, edges, shadow, title, titleFace = 'front', layer = 'object', depth }) {
    if (title != null) faces = { ...faces, [titleFace]: { ...faces[titleFace], text: { ...faces[titleFace]?.text, value: title } } };
    const [x, y, z = 0] = at, [w, d, h] = size, u = this.u;
    for (const X of [x, x + w]) for (const Y of [y, y + d]) for (const Z of [z, z + h]) this.P(X, Y, Z);
    let out = '';
    out += this.face(this.P(x, y + d, z + h), 'x', '-z', w * u, h * u, faces.front);
    out += this.face(this.P(x + w, y + d, z + h), '-y', '-z', d * u, h * u, faces.side);
    out += this.face(this.P(x, y, z + h), 'x', 'y', w * u, d * u, faces.top);
    if (edges) {
      const c = this.col(edges.color ?? '#ffffff'), sw = edges.width ?? 1, op = edges.opacity ?? 0.5;
      const a = this.P(x, y + d, z + h), b = this.P(x + w, y + d, z + h), e = this.P(x + w, y, z + h), f = this.P(x + w, y + d, z);
      // outline: the whole top rim instead of the three front edges; "all": silhouette plus the inner edges
      // (line drawing); glow: a blurred copy underneath
      const lines = edges.outline === 'all'
        ? `<polygon points="${this.pts([this.P(x, y, z + h), e, this.P(x + w, y, z), f, this.P(x, y + d, z), a])}"/><polyline points="${this.pts([a, b, e])}"/><polyline points="${this.pts([b, f])}"/>`
        : edges.outline ? `<polygon points="${this.pts([this.P(x, y, z + h), a, b, e])}"/>` + `<polyline points="${this.pts([b, f])}"/>`
        : `<polyline points="${this.pts([a, b, e])}"/><polyline points="${this.pts([b, f])}"/>`;
      const g = `<g fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${lines}</g>`;
      if (edges.glow) out += `<g opacity="${edges.glow}" filter="url(#${this.blur(edges.glowBlur ?? 4)})">${g}</g>`;
      out += `<g opacity="${op}">${g}</g>`;
    }
    if (shadow) {
      const s = shadow.spread ?? 0.1, [ox, oy] = shadow.offset ?? [0.15, 0.15];
      const poly = [[x - s, y - s], [x + w + s, y - s], [x + w + s, y + d + s], [x - s, y + d + s]]
        .map(([a, b]) => this.P(a + ox, b + oy, z, shadow.blur ?? 6));
      this.add(layer === 'object' ? 'shadow' : layer, layer === 'object' ? depth ?? x + y + z : -2, `<polygon points="${this.pts(poly)}" fill="${this.col(shadow.color ?? '#000000')}" opacity="${shadow.opacity ?? 0.25}" filter="url(#${this.blur(shadow.blur ?? 6)})"/>`);
    }
    this.add(layer, depth ?? (layer === 'object' ? x + w / 2 + y + d / 2 + z : -1), `<g>${out}</g>`);
  }

  // point at arc length s along a path of [x, y, (z)] points
  static along(pts, s) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (s <= len || i === pts.length - 2) {
        const t = len ? Math.max(0, Math.min(1, s / len)) : 0, za = a[2] ?? 0, zb = b[2] ?? 0;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, za + (zb - za) * t];
      }
      s -= len;
    }
    return pts.at(-1);
  }

  static pathLen(pts) {
    let L = 0;
    for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    return L;
  }

  // path points as [s, point] pairs, plus extra points at the given arc lengths
  static withStops(pts, extra) {
    const out = [];
    let s = 0;
    pts.forEach((p, i) => {
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      out.push([s, p]);
    });
    for (const [se, z] of extra) { const q = Iso.along(pts, se); out.push([se, [q[0], q[1], z]]); }
    return out.sort((a, b) => a[0] - b[0]);
  }

  // part of a path between arc lengths a and b, heights interpolated
  static slice(pts, a, b) {
    const inner = Iso.withStops(pts, []).filter(([s]) => s > a + 1e-9 && s < b - 1e-9).map(([, p]) => p);
    return [Iso.along(pts, a), ...inner, Iso.along(pts, b)];
  }

  // Flat ribbon on the floor. Path points may carry a height ([x, y, z]); crossings are set by the scene:
  // "bridges" lift this beam over another one with short ramps, "cuts" leave a gap where another one passes.
  // range: the part of the colour gradient this beam covers (used when a beam is split by cuts).
  // front: set for beams running through a tube tunnel; the part in front of the tube is drawn again over it.
  // base: height of the surface the beam lies on (a platform top), so it still counts as lying on the floor
  beam({ path: pts, z = 0, base = 0, width = 0.4, thick = 0.1, colors = ['$navy', '$cyan'], side = -0.35, gloss = 0, arrow = { len: 0.9, width: 1.1 }, label, bridges, cuts, front, range = [0, 1], layer, depth, bond, bondGap, bondLabel }) {
    if (bond > 1) {
      // n narrower ribbons side by side; labels and the bond label once, along the middle
      const w = width * 0.6, gap = bondGap ?? width * 0.85, ar = arrow && { ...arrow, width: arrow.width * 0.6, len: arrow.len * 0.8 };
      bondPaths(pts, bond, gap).forEach((lane, i) => this.beam({ path: lane, z, base, width: w, thick, colors, side, gloss, arrow: ar, label: i === bond - 1 ? label : null, range, layer, depth }));
      if (bondLabel) this.add('floor', 1.6, `<g>${this.bondTag(pts, z + thick, bond * gap / 2, bondLabel, colors.at(-1))}</g>`);
      return;
    }
    if (bridges?.length) {
      // soft shadow on the floor under each bridge, so the lift reads as height and not as a sideways jog
      for (const { s, f, r, h } of bridges) {
        const p0 = Iso.along(pts, s - f - r * 0.4), p1 = Iso.along(pts, s + f + r * 0.4);
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = [-(p1[1] - p0[1]) / len, (p1[0] - p0[0]) / len];
        const w = width * 0.55, o = h * 0.35;
        const quad = [[p0, w], [p1, w], [p1, -w], [p0, -w]].map(([p, m]) => this.P(p[0] + n[0] * m + o, p[1] + n[1] * m + o, z + 0.12, 6));
        this.add('floor', 1.4, `<polygon points="${this.pts(quad)}" fill="#000000" opacity="0.55" filter="url(#${this.blur(4)})"/>`);
      }
      // rounded ramps: smoothstep profile, sampled finely enough to read as a curve
      const N = 10, ease = t => t * t * (3 - 2 * t);
      const stops = bridges.flatMap(({ s, f, r, h }) => [
        ...Array.from({ length: N + 1 }, (_, k) => [s - f - r + r * k / N, h * ease(k / N)]),
        ...Array.from({ length: N + 1 }, (_, k) => [s + f + r * k / N, h * ease(1 - k / N)]),
      ]);
      // original points inside a bridge would pull it back to the floor
      const inside = s => bridges.some(b => s > b.s - b.f - b.r && s < b.s + b.f + b.r);
      pts = Iso.withStops(pts, stops).filter(([s, p], i, all) => i === 0 || i === all.length - 1 || p.length === 3 || !inside(s)).map(([, p]) => p);
    }
    if (cuts?.length) {
      const L = Iso.pathLen(pts), keep = [];
      let s0 = 0;
      for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) { if (a > s0) keep.push([s0, a]); s0 = Math.max(s0, b); }
      if (s0 < L) keep.push([s0, L]);
      const labels = [].concat(label ?? []);
      keep.forEach(([a, b]) => {
        const sub = Iso.withStops(pts, [[a, null], [b, null]]).filter(([s]) => s >= a - 1e-9 && s <= b + 1e-9)
          .map(([, p]) => (p[2] === null ? [p[0], p[1]] : p));
        const own = labels.filter(t => { const s = (t.at ?? 0.5) * L; return s >= a && s < b; })
          .map(t => ({ ...t, at: ((t.at ?? 0.5) * L - a) / (b - a) }));
        const r = [range[0] + (range[1] - range[0]) * a / L, range[0] + (range[1] - range[0]) * b / L];
        this.beam({ path: sub, z, base, width, thick, colors, side, gloss, arrow: b >= L - 1e-9 ? arrow : null, label: own, range: r, depth });
      });
      return;
    }
    const u = this.u, segs = [];
    let L = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-9) continue;
      segs.push({ a, b, len, s0: L, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
      L += len;
    }
    const stops = colors.map(c => this.col(c)), cAt = t => color.at(stops, range[0] + (range[1] - range[0]) * t);
    const zt = p => z + (p[2] ?? 0) + thick, hw = width / 2, ah = arrow ? arrow.len : 0;
    const straight = (p, q) => p && q && p.d[0] * q.d[0] + p.d[1] * q.d[1] > 0.999;
    const walls = [], tops = [];
    segs.forEach((sg, i) => {
      const { d } = sg, n = [-d[1], d[0]], last = i === segs.length - 1;
      // corners get an overlap so turns stay closed; straight joins (e.g. ramps) must not overlap
      const e0 = i > 0 && !straight(segs[i - 1], sg) ? hw : 0, e1 = last ? -ah : straight(sg, segs[i + 1]) ? 0 : hw;
      const za = zt(sg.a), zb = zt(sg.b);
      const A = [sg.a[0] - d[0] * e0, sg.a[1] - d[1] * e0], B = [sg.b[0] + d[0] * e1, sg.b[1] + d[1] * e1];
      const top = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([k, m]) => {
        const p = k > 0 ? B : A;
        return this.P(p[0] + n[0] * hw * m, p[1] + n[1] * hw * m, k > 0 ? zb : za);
      });
      const c0 = cAt((sg.s0 - e0) / L), c1 = cAt((sg.s0 + sg.len + e1) / L);
      const pa = this.P(A[0], A[1], za), pb = this.P(B[0], B[1], zb);
      walls.push(this.extrude(top, thick * u, this.lin(pa, pb, color.shade(c0, side), color.shade(c1, side))));
      const g = this.lin(pa, pb, c0, c1);
      tops.push(`<polygon points="${this.pts(top)}" fill="${g}" stroke="${g}" stroke-width="0.5"/>`);
      if (gloss) {
        const gw = hw * 0.3, go = hw * 0.35;
        const strip = [[A, go + gw, za], [B, go + gw, zb], [B, go - gw, zb], [A, go - gw, za]].map(([p, o, h]) => this.P(p[0] + n[0] * o, p[1] + n[1] * o, h));
        tops.push(`<polygon points="${this.pts(strip)}" fill="#ffffff" opacity="${gloss}"/>`);
      }
    });
    if (arrow) {
      const sg = segs.at(-1), { d } = sg, n = [-d[1], d[0]], aw = arrow.width / 2, ze = zt(sg.b);
      const E = [sg.b[0] - d[0] * ah, sg.b[1] - d[1] * ah];
      const tri = [[E[0] + n[0] * aw, E[1] + n[1] * aw], sg.b, [E[0] - n[0] * aw, E[1] - n[1] * aw]].map(p => this.P(p[0], p[1], ze));
      const c = cAt(1);
      walls.push(this.extrude(tri, thick * u, color.shade(c, side)));
      tops.push(`<polygon points="${this.pts(tri)}" fill="${c}" stroke="${c}" stroke-width="0.5"/>`);
    }
    let lab = '';
    for (const t of [].concat(label ?? [])) {
      const s = (t.at ?? 0.5) * L, q = Iso.along(segs.flatMap((g, i) => (i ? [g.b] : [g.a, g.b])), s);
      const sg = segs.find(g => s <= g.s0 + g.len + 1e-9) ?? segs.at(-1);
      lab += this.label3d([q[0], q[1], z + (q[2] ?? 0) + thick + (t.lift ?? 0)], sg.d, { size: width * 0.8, ...t });
    }
    // A beam lying on the floor can never cover an object standing on the floor: parts in front of a box
    // project below its bottom edges, parts behind it are hidden. So floor beams go to the floor layer
    // (above zones and lines) instead of being depth-sorted by their start point against boxes.
    // Bridged beams are drawn after the beams they cross.
    const [x0, y0] = pts[0], onFloor = z - base + thick <= 0.25;
    this.add(layer ?? (onFloor ? 'floor' : 'object'), depth ?? (onFloor ? (bridges?.length ? 1.5 : 1) : x0 + y0 + z + 0.01), `<g>${walls.join('')}${tops.join('')}${lab}</g>`);
    if (front) {
      const [a, b] = front.forward ? [front.s, L] : [0, front.s];
      const own = [].concat(label ?? []).filter(t => { const s = (t.at ?? 0.5) * L; return s >= a && s <= b; })
        .map(t => ({ ...t, at: ((t.at ?? 0.5) * L - a) / (b - a) }));
      const r = [range[0] + (range[1] - range[0]) * a / L, range[0] + (range[1] - range[0]) * b / L];
      this.beam({ path: Iso.slice(pts, a, b), z, base, width, thick, colors, side, gloss, arrow: front.forward ? arrow : null, label: own, range: r, layer: 'object', depth: front.depth });
    }
  }

  zone({ poly, z = 0, stroke = '#ffffff', width = 3, dash = [16, 10], fill, fillOpacity = 1, opacity = 1, label, depth }) {
    const sp = poly.map(([x, y]) => this.P(x, y, z));
    let out = `<polygon points="${this.pts(sp)}" fill="${fill ? this.col(fill) : 'none'}" fill-opacity="${fillOpacity}" stroke="${this.col(stroke)}" stroke-width="${width}" stroke-dasharray="${dash.join(' ')}" stroke-linejoin="round" opacity="${opacity}"/>`;
    for (const t of [].concat(label ?? [])) {
      const i = t.edge ?? 0, a = poly[i], b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-d[1], d[0]];
      const s = (t.at ?? 0.5) * len, o = t.offset ?? 0.6;
      out += this.label3d([a[0] + d[0] * s + n[0] * o, a[1] + d[1] * s + n[1] * o, z], d, t);
    }
    // a filled zone (a site floor, e.g. $siteFloor in the classic design) lies under the platforms and their shadows,
    // which would vanish under its fill otherwise; an unfilled one keeps its place (its border above them)
    this.add('floor', depth ?? (fill && this.col(fill) !== 'none' ? -3 : 0), `<g>${out}</g>`);
  }

  // tone: named colour from tokens.glow; footprint (set via "under") sizes the glow to an element,
  // spread scales it, stretch makes it oval along x/y, offset shifts it in grid units
  // colors: one or two colours (tone names, "#hex", "$role"); two = a gradient across the ellipse, the first colour on
  // the left, the second on the right; "angle" then turns that direction on screen (degrees, 90 = top to bottom; with
  // one colour "angle" still turns the ellipse), "blend" (0..1, default 1) is the width of the change between them.
  // A design (or the picture: a scene's "components") can tone glows down: "strength" multiplies the opacity, "gain"
  // is one glow's own factor on top of it (1 = as the others), "scale" multiplies the size, "layer": "floor" draws them
  // on the surface its element stands on, above filled floors (site zones) and platforms, instead of under everything
  // (light designs fill their site floors, a glow under them would not show).
  glow({ off, at = [0, 0], z = 0, blobs, r, tone, colors, blend = 1, footprint, spread = 1.2, stretch = [1, 1], offset = [0, 0], color: c = '$glowBlue', opacity = 0.6, blur = 28, angle = 0, strength, gain, scale, layer, depth }) {
    if (off) return;   // designs without glows: "components": { "glow": { "off": true } }
    if (tone) {
      c = this.tokens.glow?.[tone];
      if (!c) throw new Error(`unknown glow tone "${tone}" (tokens.glow)`);
    }
    let two = null;
    if (Array.isArray(colors) && colors.length) {
      const cs = colors.slice(0, 2).map(v => (typeof v === 'string' && !/^[#$]/.test(v) ? this.tokens.glow?.[v] ?? (() => { throw new Error(`unknown glow tone "${v}" (tokens.glow)`); })() : v));
      if (cs.length === 1) c = cs[0]; else two = cs;
    }
    if (!r) r = footprint ? [footprint[0] / 2 * spread * stretch[0], footprint[1] / 2 * spread * stretch[1]] : [3 * stretch[0], 2 * stretch[1]];
    at = [at[0] + offset[0], at[1] + offset[1]];
    const big = v => (scale == null ? v : Array.isArray(v) ? v.map(q => q * scale) : v * scale);
    let out = '';
    for (const b of blobs ?? [{ at: [0, 0], r, color: c, opacity, angle }]) {
      const x = at[0] + b.at[0], y = at[1] + b.at[1];
      const [rx, ry] = Array.isArray(b.r) ? big(b.r) : [big(b.r), big(b.r)];
      const col = this.col(b.color), op = strength == null && gain == null ? b.opacity ?? opacity : (b.opacity ?? opacity) * (strength ?? 1) * (gain ?? 1), id = this.id('rg');
      for (const [dx, dy] of [[-rx, -ry], [rx, -ry], [rx, ry], [-rx, ry]]) this.P(x + dx, y + dy, z, blur);
      if (two && !blobs) {
        // the fade is a mask (white radial gradient, same profile as one tone), the colour a linear gradient under it
        const RX = rx * this.u, RY = ry * this.u, t = (b.angle ?? 0) * Math.PI / 180, dx = Math.cos(t), dy = Math.sin(t);
        // screen direction -> the floor's own frame (its x and y axes are the ellipse's axes)
        let ux = S * dx + C * dy, uy = -S * dx + C * dy;
        const n = Math.hypot(ux, uy); ux /= n; uy /= n;
        const h = Math.hypot(RX * ux, RY * uy), [c1, c2] = two.map(v => this.col(v)), k = Math.max(0, Math.min(1, blend)), lg = this.id('lg'), mk = this.id('mk');
        // the change from c1 to c2 through saturated hues (OKLCH, shorter way round): 5 stops between the two ends
        const N = 6, stops = Array.from({ length: N + 1 }, (_, j) => `<stop offset="${f2((1 - k) / 2 + k * j / N)}" stop-color="${j === 0 ? c1 : j === N ? c2 : color.hueMix(c1, c2, j / N)}"/>`).join('');
        this.defs.push(`<linearGradient id="${lg}" gradientUnits="userSpaceOnUse" x1="${f2(-h * ux)}" y1="${f2(-h * uy)}" x2="${f2(h * ux)}" y2="${f2(h * uy)}">${stops}</linearGradient>`);
        this.defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="#ffffff" stop-opacity="${op}"/><stop offset="0.55" stop-color="#ffffff" stop-opacity="${op * 0.55}"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>`);
        this.defs.push(`<mask id="${mk}"><ellipse rx="${f2(RX)}" ry="${f2(RY)}" fill="url(#${id})"/></mask>`);
        out += `<g transform="${this.matrix(this.P(x, y, z), 'x', 'y')}"><ellipse rx="${f2(RX)}" ry="${f2(RY)}" fill="url(#${lg})" mask="url(#${mk})"/></g>`;
        continue;
      }
      this.defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${col}" stop-opacity="${op}"/><stop offset="0.55" stop-color="${col}" stop-opacity="${op * 0.55}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`);
      out += `<g transform="${this.matrix(this.P(x, y, z), 'x', 'y')}"><ellipse rx="${f2(rx * this.u)}" ry="${f2(ry * this.u)}" fill="url(#${id})"${b.angle ? ` transform="rotate(${b.angle})"` : ''}/></g>`;
    }
    // floor layer: above filled site floors (-3) on the ground, above the platforms (-1) on a platform's top
    if (layer === 'floor') this.add('floor', depth ?? (z > 0 ? -0.5 : -2.5), `<g filter="url(#${this.blur(blur)})">${out}</g>`);
    else this.add('glow', depth ?? 0, `<g filter="url(#${this.blur(blur)})">${out}</g>`);
  }

  badge({ at = [0, 0, 0], n = '1', r = 0.7, style = 'coin', thick = 0.18, colors = ['$navyDark', '$cyanBright'], rim = '$navyDeep', rimDir = [-1, -0.2], text = '#ffffff', size, ring, ringWidth = 3, shadow, depth }) {
    const [x, y, z = 0] = at, u = this.u, R = r * u;
    const fill = this.paint({ from: colors[0], to: colors[1], dir: style === 'flat' ? 'diag' : 'right' });
    const t = { value: n, size: size ?? r * 1.2, color: text, weight: 700 };
    let out = '';
    if (style === 'flat') {
      const c = this.P(x, y, z, R + 4);
      if (shadow) {
        const f = this.P(x, y, 0);
        out += `<ellipse cx="${f2(f[0])}" cy="${f2(f[1] + R * 0.2)}" rx="${f2(R * 0.9)}" ry="${f2(R * 0.35)}" fill="#000" opacity="${shadow.opacity ?? 0.18}" filter="url(#${this.blur(shadow.blur ?? 5)})"/>`;
      }
      out += `<circle cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(R)}" fill="${fill}"${ring ? ` stroke="${this.col(ring)}" stroke-width="${ringWidth}"` : ''}/>`;
      out += this.textEl(t, c[0], c[1]);
    } else {
      // coin standing in the front (x/z) plane, rim stacked behind it
      const O = this.P(x, y, z, R + 4), l = Math.hypot(rimDir[0], rimDir[1]), T = thick * u, K = 12;
      for (let k = K; k >= 1; k--) {
        const o = [O[0] + rimDir[0] / l * T * k / K, O[1] + rimDir[1] / l * T * k / K];
        out += `<g transform="${this.matrix(o, 'x', '-z')}"><circle r="${f2(R)}" fill="${this.col(rim)}"/></g>`;
      }
      out += `<g transform="${this.matrix(O, 'x', '-z')}"><circle r="${f2(R)}" fill="${fill}"/>${this.textEl(t, 0, 0)}</g>`;
    }
    this.add('overlay', depth ?? x + y + z, `<g>${out}</g>`);
  }

  // thin solid connection on the floor (network cabling)
  // bond: n parallel cables (bondGap grid units apart, spreading to bondFan x at the ends), bondLabel: text beside them
  line({ path: pts, z = 0, stroke = '#ffffff', width = 3, opacity = 1, dash, dots, bond, bondGap = 0.2, bondFan = 1.6, bondLabel, depth }) {
    const paths = bond > 1 ? bondPaths(pts, bond, bondGap, { fan: bondFan, taper: 0.9 }) : [pts];
    const da = dash ? ` stroke-dasharray="${dash.join(' ')}"` : '';
    let out = '';
    for (const lane of paths) {
      const sp = lane.map(([x, y]) => this.P(x, y, z));
      out += `<polyline points="${this.pts(sp)}" fill="none" stroke="${this.col(stroke)}" stroke-width="${width}" stroke-linejoin="miter" stroke-linecap="butt"${da} opacity="${opacity}"/>`;
      if (dots) {
        for (const p of [sp[0], sp.at(-1)]) out += `<circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${dots.r ?? width * 1.6}" fill="${this.col(dots.color ?? stroke)}" opacity="${opacity}"/>`;
      }
    }
    if (bond > 1 && bondLabel) out += this.bondTag(pts, z, bond * bondGap / 2, bondLabel, stroke);
    this.add('floor', depth ?? 0.5, `<g>${out}</g>`);
  }

  // bond label on the floor beside the longest segment of a bonded line or beam: ring across the cables + text
  bondTag(pts, z, half, label, stroke) {
    const t = typeof label === 'string' ? { text: label } : label;
    let best = 0, s = 0;
    for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (l > best) { best = l; s = i; } }
    const a = pts[s], b = pts[s + 1], d = [(b[0] - a[0]) / best, (b[1] - a[1]) / best], n = [-d[1], d[0]], at = t.at ?? 0.5;
    const m = [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at];
    const ring = Array.from({ length: 24 }, (_, k) => {
      const w = (k / 24) * 2 * Math.PI;
      return this.P(m[0] + d[0] * Math.cos(w) * 0.32 + n[0] * Math.sin(w) * (half + 0.18), m[1] + d[1] * Math.cos(w) * 0.32 + n[1] * Math.sin(w) * (half + 0.18), z);
    });
    // the text goes to the side that lies lower on screen (in front), "side": "back" puts it behind the cables
    const front = this.gridDir(n)[1] >= 0 ? 1 : -1, o = (half + 0.55) * (t.side === 'back' ? -front : front);
    return `<polygon points="${this.pts(ring)}" fill="none" stroke="${this.col(t.color ?? stroke)}" stroke-width="1.4"/>` +
      this.label3d([m[0] + n[0] * o, m[1] + n[1] * o, z + 0.01], d, { size: 0.42, color: '$textMuted', weight: 600, ...t, value: t.text });
  }

  // row of flat chevrons pointing up-right (screen-space shape measured from reference 3).
  // The anchor is the front-most chevron; optional extrusion, gradient across the row, soft drop shadow.
  chevrons({ at = [0, 0, 0], count = 3, scale = 1, flip = false, colors = ['$cyanBright'], thick = 0, side = -0.3, shadow, depth }) {
    const SHAPE = [[0, 0], [1.64, 0.27], [2.12, 1.19], [1.55, 1.54], [1.06, 0.64], [-0.58, 0.33]];
    const STEP = [0.68, -0.53];
    const [x, y, z = 0] = at, k = this.u * scale, O = this.P(x, y, z);
    const sx = flip ? -1 : 1, stops = colors.map(c => this.col(c));
    let shadows = '', out = '';
    for (let j = count - 1; j >= 0; j--) {
      const poly = SHAPE.map(([a, b]) => [O[0] + sx * (a + STEP[0] * j) * k, O[1] + (b + STEP[1] * j) * k]);
      poly.forEach(p => this.grow(p, 12));
      const c = color.at(stops, count > 1 ? j / (count - 1) : 1);
      if (shadow) {
        const [ox, oy] = shadow.offset ?? [0.12, 0.18];
        shadows += `<polygon points="${this.pts(poly.map(([a, b]) => [a + ox * k, b + oy * k]))}" fill="${this.col(shadow.color ?? '#5E7F9E')}"/>`;
      }
      if (thick) out += this.extrude(poly, thick * k, color.shade(c, side));
      out += `<polygon points="${this.pts(poly)}" fill="${c}" stroke="${c}" stroke-width="0.5"/>`;
    }
    const sh = shadow ? `<g opacity="${shadow.opacity ?? 0.35}" filter="url(#${this.blur(shadow.blur ?? 6)})">${shadows}</g>` : '';
    this.add('object', depth ?? x + y + z, `<g>${sh}${out}</g>`);
  }

  // Tunnel that connections run through (VPN, port-channel). Lies along from -> to on the floor.
  // style 'tube': glass cylinder, the beams inside stay visible; 'capsule': flat pill on the floor.
  tunnel({ from, to, z = 0, r = 0.8, style = 'tube', color: c = '$cyan', fill = '$cyan', fillOpacity = 0.14, glow = 0.6, label, depth }) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const d = [(to[0] - from[0]) / len, (to[1] - from[1]) / len], n = [-d[1], d[0]];
    const col = this.col(c), fc = this.col(fill), K = 36;
    let out = '';
    const ring = (q, zc) => Array.from({ length: K }, (_, k) => {
      const t = (k / K) * 2 * Math.PI;
      return this.P(q[0] + n[0] * r * Math.cos(t), q[1] + n[1] * r * Math.cos(t), zc + r * Math.sin(t), 4);
    });
    const glowing = (svg, w) => `<g filter="url(#${this.blur(w)})" opacity="${glow}">${svg}</g>${svg}`;
    if (style === 'tube') {
      const zc = z + r, a = ring(from, zc), b = ring(to, zc);
      const [near, far] = from[0] + from[1] > to[0] + to[1] ? [a, b] : [b, a];
      const hull = convexHull([...a, ...b]);
      const top = [from, to].map(q => this.P(q[0] - n[0] * r * 0.35, q[1] - n[1] * r * 0.35, zc + r * 0.92));
      const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      const g = this.lin(this.P(mid[0], mid[1], zc + r), this.P(mid[0], mid[1], zc - r), fc, this.col('$navyDeep'));
      out += `<polygon points="${this.pts(hull)}" fill="${g}" fill-opacity="${fillOpacity}"/>`;
      out += `<polygon points="${this.pts(far)}" fill="none" stroke="${col}" stroke-width="1.2" opacity="0.45"/>`;
      out += glowing(`<polygon points="${this.pts(hull)}" fill="none" stroke="${col}" stroke-width="1.6"/>`, 3);
      out += `<polyline points="${this.pts(top)}" stroke="#ffffff" stroke-width="2" opacity="0.35" stroke-linecap="round"/>`;
      out += glowing(`<polygon points="${this.pts(near)}" fill="${fc}" fill-opacity="0.08" stroke="${col}" stroke-width="1.8"/>`, 3);
    } else {
      // flat pill: two straight sides joined by half circles, slightly above the floor
      const zf = z + 0.02, half = (q, a0) => Array.from({ length: K / 2 + 1 }, (_, k) => {
        const t = a0 + (k / (K / 2)) * Math.PI, cx = Math.cos(t), sx = Math.sin(t);
        return this.P(q[0] + (d[0] * cx + n[0] * sx) * r, q[1] + (d[1] * cx + n[1] * sx) * r, zf, 4);
      });
      const pill = [...half(to, -Math.PI / 2), ...half(from, Math.PI / 2)];
      out += `<polygon points="${this.pts(pill)}" fill="${fc}" fill-opacity="${fillOpacity}"/>`;
      out += glowing(`<polygon points="${this.pts(pill)}" fill="none" stroke="${col}" stroke-width="2"/>`, 3);
    }
    let lab = '';
    for (const t of [].concat(label ?? [])) {
      const s = (t.at ?? 0.5) * len, q = [from[0] + d[0] * s, from[1] + d[1] * s];
      const lift = style === 'tube' ? 2 * r + 0.05 : 0.05, o = t.offset ?? (style === 'tube' ? 0 : r + 0.6);
      lab += this.label3d([q[0] + n[0] * o, q[1] + n[1] * o, z + lift], d, { size: 0.55, color: col, ...t });
    }
    // the tube is see-through and drawn over the beams inside it; the capsule lies on the floor above them
    const [mx, my] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    if (style === 'tube') this.add('object', depth ?? mx + my + z + r, `<g>${out}${lab}</g>`);
    else this.add('floor', depth ?? 2, `<g>${out}${lab}</g>`);
  }

  // Device tag: name, optional second line (role, IP) and status dot, attached to a box ("for" in the scene).
  // style 'callout': screen-aligned pill floating above the device with a leader line;
  // 'plate': small plate standing upright on the device's top front edge.
  tag({ box, at, title = '', sub, status, style = 'callout', lift = 1.6, color: c = '$accent', fill = '#11161C', text = '$text', subColor = '$textMuted', size = 0.42, glow = 0.35, depth }) {
    const u = this.u, dot = STATUS[status] ?? status;
    const fs = size * u, fs2 = fs * 0.78, padX = fs * 0.7, dotW = dot ? fs * 0.9 : 0;
    const W = padX * 2 + dotW + Math.max(String(title).length * fs * 0.52 * this.fw, sub ? String(sub).length * fs2 * 0.5 * this.fw : 0);
    const H = sub ? fs * 2.5 : fs * 1.6, col = this.col(c);
    const lines = (x0, yc) => {
      const y1 = sub ? yc - fs * 0.45 : yc, y2 = yc + fs * 0.62;
      return (dot ? `<circle cx="${f2(x0 + padX + fs * 0.25)}" cy="${f2(y1)}" r="${f2(fs * 0.24)}" fill="${this.col(dot)}"/>` : '') +
        this.textEl({ value: title, size, color: text, anchor: 'start', weight: 700 }, x0 + padX + dotW, y1) +
        (sub ? this.textEl({ value: sub, size: size * 0.78, color: subColor, anchor: 'start', weight: 500 }, x0 + padX + dotW, y2) : '');
    };
    if (style === 'plate') {
      // upright in the front plane, sitting on the top front edge, left-aligned with a small inset
      const [x, y, z] = box ? [box.at[0] + 0.25, box.at[1] + box.size[1], (box.at[2] ?? 0) + box.size[2]] : at;
      const O = this.P(x, y, z);
      this.grow([O[0] + W * C, O[1] - H - W * S], 4);
      occupy(this, { x: O[0], y: O[1] - H - W * S, w: W * C, h: H + W * S });   // marks keep clear of it (engine/marks.mjs)
      const g = `<rect x="0" y="${f2(-H)}" width="${f2(W)}" height="${f2(H)}" rx="${f2(fs * 0.3)}" fill="${this.col(fill)}" stroke="${dot ? this.col(dot) : col}" stroke-width="1.4"/>` + lines(0, -H / 2);
      const k = depth ?? (box ? box.at[0] + box.size[0] / 2 + box.at[1] + box.size[1] / 2 + (box.at[2] ?? 0) + 0.02 : x + y + z);
      this.add('object', k, `<g transform="${this.matrix(O, 'x', '-z')}">${g}</g>`);
      return;
    }
    // callout: anchor on the top centre, pill lift units above it
    const [x, y, z] = box ? [box.at[0] + box.size[0] / 2, box.at[1] + box.size[1] / 2, (box.at[2] ?? 0) + box.size[2]] : at;
    const A = this.P(x, y, z), top = [A[0], A[1] - lift * u], X0 = top[0] - W / 2, Y0 = top[1] - H;
    this.grow([X0, Y0], 4); this.grow([X0 + W, top[1]], 4);
    occupy(this, { x: X0, y: Y0, w: W, h: H });   // marks keep clear of it (engine/marks.mjs)
    let out = `<line x1="${f2(A[0])}" y1="${f2(A[1])}" x2="${f2(top[0])}" y2="${f2(top[1])}" stroke="${col}" stroke-width="1.4" opacity="0.8"/>`;
    out += `<circle cx="${f2(A[0])}" cy="${f2(A[1])}" r="3" fill="${col}"/>`;
    if (glow) out += `<rect x="${f2(X0)}" y="${f2(Y0)}" width="${f2(W)}" height="${f2(H)}" rx="${f2(H / 2)}" fill="${col}" opacity="${glow}" filter="url(#${this.blur(4)})"/>`;
    out += `<rect x="${f2(X0)}" y="${f2(Y0)}" width="${f2(W)}" height="${f2(H)}" rx="${f2(H / 2)}" fill="${this.col(fill)}" fill-opacity="0.92" stroke="${col}" stroke-width="1.4"/>`;
    out += lines(X0 + fs * 0.15, Y0 + H / 2);
    this.add('overlay', depth ?? x + y + z, `<g>${out}</g>`);
  }

  // VM layer: glass slab with flat VM tiles on top of hosts. boxes (from "on", set by the scene): [{ id, at, size }].
  // Boxes whose footprints overlap form one column (a stack); one column = one layer on its topmost box, the VMs
  // belong to the cluster. Several columns side by side = one layer over all of them with a lane per column, a VM
  // goes to the lane of the box named in its "on". Without boxes: at/size of the slab itself.
  vms({ boxes, at, size, vms = [], title, lift, pad, lanes = true, thick = 0.18, fill = '$accent', fillOpacity = 0.12, sideOpacity = 0.3, edge = '$accent', edgeWidth = 1.6, edgeOpacity = 0.9, glow = 0.45, divider = '$accent', label = '$accentStrong', labelSize = 0.42, tile = {}, accent = {}, depth }) {
    const u = this.u, T = { h: 0.24, gap: 0.3, maxW: 3.6, maxD: 1.6, font: 0.5, top: '#3E4955', front: '#262D36', side: '#1C2229', edge: '$edge', edgeOpacity: 0.4, text: '#ffffff', ...tile };
    const A = { top: '$accentSoft', front: '$accent', side: '$accentStrong', edge: '#ffffff', edgeOpacity: 0.7, text: '$bg', ...accent };
    const list = vms.map(v => (typeof v === 'string' ? { label: v } : v));
    // columns: boxes with overlapping footprints (a stack) share one column
    const cols = [];
    for (const b of boxes ?? []) {
      const [x, y, z = 0] = b.at ?? [0, 0, 0], [w, d, h] = b.size ?? [1, 1, 1];
      const hit = cols.find(c => x < c.x1 - 1e-6 && x + w > c.x0 + 1e-6 && y < c.y1 - 1e-6 && y + d > c.y0 + 1e-6);
      if (hit) Object.assign(hit, { x0: Math.min(hit.x0, x), y0: Math.min(hit.y0, y), x1: Math.max(hit.x1, x + w), y1: Math.max(hit.y1, y + d), top: Math.max(hit.top, z + h), ids: [...hit.ids, b.id] });
      else cols.push({ x0: x, y0: y, x1: x + w, y1: y + d, top: z + h, ids: [b.id] });
    }
    if (!cols.length) {
      const [x, y, z = 0] = at ?? [0, 0, 0], [w, d] = size ?? [8, 6];
      cols.push({ x0: x, y0: y, x1: x + w, y1: y + d, top: z, ids: [] });
      pad ??= 0;
    }
    const multi = cols.length > 1 && lanes !== false;
    const p = pad ?? (multi ? -0.6 : 0.35);   // positive: inset from the host top, negative: wider than the hosts
    const X0 = Math.min(...cols.map(c => c.x0)) + p, Y0 = Math.min(...cols.map(c => c.y0)) + p;
    const X1 = Math.max(...cols.map(c => c.x1)) - p, Y1 = Math.max(...cols.map(c => c.y1)) - p;
    const z = Math.max(...cols.map(c => c.top)) + (lift ?? (multi ? 0.7 : 0)), zt = z + thick;
    // lanes: split the slab between neighbouring columns, along the axis on which they are spread
    let segs;
    if (multi) {
      const cx = c => (c.x0 + c.x1) / 2, cy = c => (c.y0 + c.y1) / 2;
      const alongX = Math.max(...cols.map(cx)) - Math.min(...cols.map(cx)) >= Math.max(...cols.map(cy)) - Math.min(...cols.map(cy));
      const s = [...cols].sort((a, b) => (alongX ? a.x0 - b.x0 : a.y0 - b.y0));
      segs = s.map((c, i) => {
        const lo = i ? (alongX ? (s[i - 1].x1 + c.x0) / 2 : (s[i - 1].y1 + c.y0) / 2) : alongX ? X0 : Y0;
        const hi = i < s.length - 1 ? (alongX ? (c.x1 + s[i + 1].x0) / 2 : (c.y1 + s[i + 1].y0) / 2) : alongX ? X1 : Y1;
        const r = alongX ? [lo, Y0, hi, Y1] : [X0, lo, X1, hi];
        // tiles stay over the host itself (not over the gap between hosts)
        const inner = [Math.max(alongX ? lo : X0, c.x0), Math.max(alongX ? Y0 : lo, c.y0), Math.min(alongX ? hi : X1, c.x1), Math.min(alongX ? Y1 : hi, c.y1)];
        return { r, inner, rise: z + thick - c.top, ids: c.ids, label: c.ids[0], vms: list.filter(v => c.ids.includes(v.on)) };
      });
      const lost = list.filter(v => !segs.some(sg => sg.vms.includes(v)));
      if (lost.length) throw new Error(`vms: side-by-side hosts need "on": "<host id>" per VM (${segs.map(sg => sg.label).join(', ')}); missing or unknown for ${lost.map(v => `"${v.label}"`).join(', ')}`);
      if (title != null) segs.at(-1).title = title;
    } else segs = [{ r: [X0, Y0, X1, Y1], inner: [X0, Y0, X1, Y1], vms: list, title }];

    const ac = this.col(edge), M = (x, y, zz, U, V) => this.matrix(this.P(x, y, zz), U, V);
    for (const X of [X0, X1]) for (const Y of [Y0, Y1]) { this.P(X, Y, z); this.P(X, Y, zt); }   // picture bounds
    segs.forEach(sg => {
      const [x0, y0, x1, y1] = sg.r, W = (x1 - x0) * u, D = (y1 - y0) * u, H = thick * u;
      const front = Math.abs(y1 - Y1) < 1e-6, side = Math.abs(x1 - X1) < 1e-6;
      let out = '';
      if (front) out += `<g transform="${M(x0, y1, zt, 'x', '-z')}"><rect width="${f2(W)}" height="${f2(H)}" fill="${this.col(fill)}" fill-opacity="${sideOpacity}"/></g>`;
      if (side) out += `<g transform="${M(x1, y1, zt, '-y', '-z')}"><rect width="${f2(D)}" height="${f2(H)}" fill="${this.col(fill)}" fill-opacity="${sideOpacity * 0.75}"/></g>`;
      let top = `<rect width="${f2(W)}" height="${f2(D)}" fill="${this.col(fill)}" fill-opacity="${fillOpacity}"/>`;
      if (multi && x0 > X0 + 1e-6) top += `<line x1="0" y1="${f2(u * 0.3)}" x2="0" y2="${f2(D - u * 0.3)}" stroke="${this.col(divider)}" stroke-width="1.6" stroke-dasharray="8 7" opacity="0.7"/>`;
      if (multi && y0 > Y0 + 1e-6) top += `<line x1="${f2(u * 0.3)}" y1="0" x2="${f2(W - u * 0.3)}" y2="0" stroke="${this.col(divider)}" stroke-width="1.6" stroke-dasharray="8 7" opacity="0.7"/>`;
      // head row at the front of the lane: lane label (host id) left, title right (or left when alone)
      const [ix0, iy0, ix1, iy1] = sg.inner, ins = 0.35;
      const lab = multi && sg.label != null ? String(sg.label) : null, head = lab != null || sg.title != null ? labelSize * 2.1 : 0;
      const hy = (iy1 - y0 - ins - head / 2) * u;
      const tl = (v, xx, anchor, c) => this.textEl({ value: v, size: labelSize, color: c, anchor, weight: 700, spacing: 0.03 }, xx, hy);
      // a raised lane appears shifted to the back left of its host: start the label that much further right
      if (lab != null) top += tl(lab, (ix0 - x0 + ins + (sg.rise ?? 0)) * u, 'start', label);
      if (sg.title != null) top += lab != null ? tl(sg.title, (ix1 - x0 - ins) * u, 'end', label) : tl(sg.title, (ix0 - x0 + ins) * u, 'start', label);
      out += `<g transform="${M(x0, y0, zt, 'x', 'y')}">${top}</g>`;
      // outline: the slab's outer rim only (lanes share one outline)
      const rim = [];
      const P = (x, y, zz) => this.P(x, y, zz);
      if (Math.abs(y0 - Y0) < 1e-6) rim.push([P(x0, y0, zt), P(x1, y0, zt)]);
      if (front) rim.push([P(x0, y1, zt), P(x1, y1, zt)], [P(x0, y1, z), P(x1, y1, z)]);
      if (Math.abs(x0 - X0) < 1e-6) rim.push([P(x0, y0, zt), P(x0, y1, zt)]);
      if (side) rim.push([P(x1, y0, zt), P(x1, y1, zt)], [P(x1, y0, z), P(x1, y1, z)]);
      if (front && Math.abs(x0 - X0) < 1e-6) rim.push([P(x0, y1, zt), P(x0, y1, z)]);
      if (front && side) rim.push([P(x1, y1, zt), P(x1, y1, z)]);
      if (side && Math.abs(y0 - Y0) < 1e-6) rim.push([P(x1, y0, zt), P(x1, y0, z)]);
      const g = `<g fill="none" stroke="${ac}" stroke-width="${edgeWidth}" stroke-linecap="round">${rim.map(([a, b]) => `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}"/>`).join('')}</g>`;
      if (glow) out += `<g opacity="${glow}" filter="url(#${this.blur(3)})">${g}</g>`;
      out += `<g opacity="${edgeOpacity}">${g}</g>`;
      // tiles: a grid in the free area behind the head row; columns chosen for the largest readable tile
      const n = sg.vms.length;
      if (n) {
        const aw = ix1 - ix0 - 2 * ins, ad = iy1 - iy0 - 2 * ins - head - (head ? T.gap * 0.5 : 0), gp = T.gap;
        let best;
        for (let c = 1; c <= n; c++) {
          const r = Math.ceil(n / c), tw = Math.min(T.maxW, (aw - (c - 1) * gp) / c), td = Math.min(T.maxD, (ad - (r - 1) * gp) / r);
          if (tw <= 0 || td <= 0) continue;
          const score = Math.min(tw / 2.2, td);
          if (!best || score > best.score + 1e-9) best = { c, r, tw, td, score };
        }
        if (!best) throw new Error('vms: no room for the tiles on this layer (more hosts or a larger box)');
        const { c, r, tw, td } = best, gw = c * tw + (c - 1) * gp, gd = r * td + (r - 1) * gp;
        const ox = ix0 + ins + (aw - gw) / 2, oy = iy0 + ins + (ad - gd) / 2;
        // one text size for all tiles of the layer: the largest that fits the longest name
        const fs = Math.min(...sg.vms.map(v => this.fitText({ value: v.label, size: Math.min(T.font, td * 0.42), spacing: 0, fit: 0.86 }, tw * u).size));
        sg.vms.forEach((v, i) => {
          const S0 = v.accent ? { ...A, ...(typeof v.accent === 'string' ? { front: v.accent, top: v.accent } : {}) } : T;
          const x = ox + (i % c) * (tw + gp), y = oy + Math.floor(i / c) * (td + gp), h = T.h;
          const face = (O, U, V, w2, h2, f, txt) => `<g transform="${this.matrix(O, U, V)}"><rect width="${f2(w2)}" height="${f2(h2)}" fill="${this.paint(f)}" stroke="${this.paint(f)}" stroke-width="0.6"/>${txt ?? ''}</g>`;
          const t = this.textEl({ value: v.label, size: fs, color: S0.text, weight: 700 }, tw * u / 2, td * u / 2);
          out += face(P(x, y + td, zt + h), 'x', '-z', tw * u, h * u, S0.front) + face(P(x + tw, y + td, zt + h), '-y', '-z', td * u, h * u, S0.side) +
            face(P(x, y, zt + h), 'x', 'y', tw * u, td * u, S0.top, t);
          const a = P(x, y + td, zt + h), b = P(x + tw, y + td, zt + h), e = P(x + tw, y, zt + h), f = P(x + tw, y + td, zt);
          out += `<g fill="none" stroke="${this.col(S0.edge)}" stroke-width="1" opacity="${S0.edgeOpacity}"><polyline points="${this.pts([a, b, e])}"/><polyline points="${this.pts([b, f])}"/></g>`;
        });
      }
      // depth like a box: the lane's centre, so it is drawn after the host under it and before boxes in front
      this.add('object', depth ?? (x0 + x1) / 2 + (y0 + y1) / 2 + z + thick / 2, `<g>${out}</g>`);
    });
  }

  // generic component (engine/generic.mjs): box | slab | tower | cylinder | pill | chip in the component colour
  shape({ at = [0, 0, 0], size, shape = 'box', color, icon, edges = true, facing, depth, light }) { isoShape(this, { at, size, shape, color, icon, edges, facing, depth, light }); }

  // annotation (engine/marks.mjs) anchored to a box ("for" -> box + "anchor") or a point ("at", also set from "link" /
  // "around" by the scene); offset = [dx, dy] in units on screen, without it the default place (nudged when covered)
  mark({ at = [0, 0, 0], box, where, anchor, offset, style = 'marker', size, depth, ...o }) {
    const kind = box ? 'box' : where === 'around' ? 'around' : 'point';
    const p = box ? boxAnchor(box, anchor ?? markAnchor('iso', style, 'box')) : at;
    const off = offset ?? markOffset('iso', style, kind);
    const A = this.P(p[0], p[1], p[2] ?? 0), L = [A[0] + off[0] * this.u, A[1] + off[1] * this.u];
    const F = (size ?? (style === 'marker' || style === 'icon' ? 0.5 : 0.42)) * this.u;
    this.add('overlay', depth ?? 1e4 + p[0] + p[1] + (p[2] ?? 0), `<g>${markSvg(this, { style, ...o }, A, L, F, { auto: !offset }).svg}</g>`);
  }

  // outline of whatever the filtered group paints: dilate its alpha, keep only the ring, colour it
  outlineFilter(w, c) {
    const key = `ol${w}${c}`;
    if (!this.blurs[key]) {
      const id = this.id('ol');
      this.defs.push(`<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="${w}" result="d"/>` +
        `<feComposite in="d" in2="SourceAlpha" operator="out" result="ring"/><feFlood flood-color="${c}"/><feComposite in2="ring" operator="in"/></filter>`);
      this.blurs[key] = id;
    }
    return this.blurs[key];
  }

  // Cloud for Internet / WAN / SaaS. Union of puffs; style 'float': upright, hovering above the floor with a
  // shadow; 'floor': lying flat on the floor like a zone.
  cloud({ at = [0, 0], size = 3, style = 'float', lift = 1.6, title, color: c = '$accent', fill = '#13202B', fillOpacity = 0.85, glow = 0.7, text = '$text', textSize, shadow = 0.45, depth }) {
    const PUFFS = [[-1.05, 0.12, 0.5], [-0.5, -0.22, 0.68], [0.3, -0.38, 0.82], [1.0, 0.0, 0.58], [0, 0.18, 0.55], [-0.55, 0.28, 0.42], [0.62, 0.3, 0.45]];
    const [x, y] = at, col = this.col(c), u = this.u;
    const shape = k => PUFFS.map(([px, py, pr]) => `<circle cx="${f2(px * k)}" cy="${f2(py * k)}" r="${f2(pr * k)}"/>`).join('');
    const body = (k, extra = '') => `<g fill="${this.col(fill)}" opacity="${fillOpacity}">${shape(k)}${extra}</g>`;
    const ring = (k, extra = '') => {
      const g = `<g filter="url(#${this.outlineFilter(1.6, col)})"><g fill="#000">${shape(k)}${extra}</g></g>`;
      return (glow ? `<g opacity="${glow}" filter="url(#${this.blur(4)})">${g}</g>` : '') + g;
    };
    let out = '';
    if (style === 'float') {
      const k = size * u * 0.5, O = this.P(x, y, lift);
      const flat = `<rect x="${f2(-1.05 * k)}" y="${f2(0.05 * k)}" width="${f2(2.1 * k)}" height="${f2(0.55 * k)}" rx="${f2(0.27 * k)}"/>`;
      // soft shadow on the floor under the cloud
      const F = this.P(x, y, 0);
      out += `<g transform="${this.matrix(F, [C * u, S * u], [-C * u, S * u])}"><ellipse rx="${f2(size * 0.55)}" ry="${f2(size * 0.4)}" fill="#000" opacity="${shadow}" filter="url(#${this.blur(0.25)})"/></g>`;
      out += `<g transform="translate(${f2(O[0])} ${f2(O[1])})">${body(k, flat)}${ring(k, flat)}` +
        (title ? this.textEl({ value: title, size: textSize ?? size * 0.22, color: text, weight: 700, spacing: 0.04 }, 0, 0.12 * k) : '') + '</g>';
      this.grow([O[0] - 1.7 * k, O[1] - 1.3 * k], 6); this.grow([O[0] + 1.7 * k, F[1] + size * 0.5 * u], 6);
      this.add('object', depth ?? x + y + lift, `<g>${out}</g>`);
    } else {
      // floor: same puffs in grid units, mapped onto the floor plane
      const k = size * 0.5, M = this.matrix(this.P(x, y, 0.02), [C * u, S * u], [-C * u, S * u]);
      for (const [px, py, pr] of PUFFS) for (const [dx, dy] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) this.P(x + (px + dx * pr) * k, y + (py + dy * pr) * k, 0, 6);
      out += `<g transform="${M}">${body(k)}</g>${ring(k).replace(/<g fill="#000">/g, `<g fill="#000" transform="${M}">`)}`;
      if (title) out += this.label3d([x + 0.15 * k, y + 0.15 * k, 0.03], [1, 0], { value: title, size: textSize ?? size * 0.2, color: text, weight: 700, spacing: 0.06 });
      this.add('floor', depth ?? 0.2, `<g>${out}</g>`);
    }
  }

  // Bundle of parallel thin connections along one route (LACP, multiple VLANs, redundant links).
  // lanes: colours (or {color, dash}); style 'glow': lines with a soft glow; 'tray': lines inside a dark channel.
  bundle({ path: pts, z = 0, lanes = ['$cyan', '#3CC98A', '#F29A3A'], gap = 0.22, width = 2.4, radius = 0.6, style = 'glow', glow = 0.6, tray = '#151B22', trayStroke = '#ffffff', dots = true, label, depth }) {
    const u = this.u, k = lanes.length;
    // parallel offset of the route in grid units, mitred at the corners
    const offset = o => pts.map((p, i) => {
      const a = pts[i - 1], b = pts[i + 1];
      const nrm = (p0, p1) => { const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); return [-(p1[1] - p0[1]) / l, (p1[0] - p0[0]) / l]; };
      if (!a) { const n = nrm(p, b); return [p[0] + n[0] * o, p[1] + n[1] * o]; }
      if (!b) { const n = nrm(a, p); return [p[0] + n[0] * o, p[1] + n[1] * o]; }
      const n1 = nrm(a, p), n2 = nrm(p, b), m = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      return [p[0] + (n1[0] + n2[0]) / m * o, p[1] + (n1[1] + n2[1]) / m * o];
    });
    // screen path with rounded corners
    const round = list => {
      const sp = list.map(([x, y]) => this.P(x, y, z, 6)), r = radius * u;
      let d = `M${f2(sp[0][0])},${f2(sp[0][1])}`;
      for (let i = 1; i < sp.length - 1; i++) {
        const [p0, p1, p2] = [sp[i - 1], sp[i], sp[i + 1]];
        const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), rr = Math.min(r, l1 / 2, l2 / 2);
        const A = [p1[0] - (p1[0] - p0[0]) / l1 * rr, p1[1] - (p1[1] - p0[1]) / l1 * rr], B = [p1[0] + (p2[0] - p1[0]) / l2 * rr, p1[1] + (p2[1] - p1[1]) / l2 * rr];
        d += ` L${f2(A[0])},${f2(A[1])} Q${f2(p1[0])},${f2(p1[1])} ${f2(B[0])},${f2(B[1])}`;
      }
      return { d: d + ` L${f2(sp.at(-1)[0])},${f2(sp.at(-1)[1])}`, ends: [sp[0], sp.at(-1)] };
    };
    let under = '', out = '';
    if (style === 'tray') {
      const w = (k * gap + gap * 0.9) * u * 0.8, c = round(pts);
      under += `<path d="${c.d}" fill="none" stroke="${this.col(tray)}" stroke-width="${f2(w)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`;
      under += `<path d="${c.d}" fill="none" stroke="${this.col(trayStroke)}" stroke-width="${f2(w)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.35"/>` +
        `<path d="${c.d}" fill="none" stroke="${this.col(tray)}" stroke-width="${f2(w - 2.4)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    lanes.forEach((ln, i) => {
      const L = typeof ln === 'string' ? { color: ln } : ln, col = this.col(L.color), c = round(offset((i - (k - 1) / 2) * gap));
      const dash = L.dash ? ` stroke-dasharray="${L.dash.join(' ')}"` : '';
      const line = `<path d="${c.d}" fill="none" stroke="${col}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
      if (style === 'glow' && glow) under += `<g opacity="${glow}" filter="url(#${this.blur(3)})">${line}</g>`;
      out += line;
      if (dots) for (const e of c.ends) out += `<circle cx="${f2(e[0])}" cy="${f2(e[1])}" r="${f2(width * 1.3)}" fill="${col}"/>`;
    });
    for (const t of [].concat(label ?? [])) {
      const a = pts[t.seg ?? 0], b = pts[(t.seg ?? 0) + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const o = (k / 2) * gap + 0.45, q = [a[0] + d[0] * l * (t.at ?? 0.5) - d[1] * o, a[1] + d[1] * l * (t.at ?? 0.5) + d[0] * o];
      out += this.label3d([q[0], q[1], z], d, { size: 0.42, color: '$textMuted', ...t });
    }
    this.add('floor', depth ?? 0.6, `<g>${under}${out}</g>`);
  }

  // Double arrow across an area ("Campus LAN", "WAN-Strecke", "Rack-Reihe"): from -> to on the floor.
  // style 'arrow': flat double-headed arrow on the floor, label inside the shaft;
  // style 'measure': dimension line floating lift units above, drop lines to the floor, label pill in the middle.
  span({ from, to, z = 0, style = 'arrow', width = 1.1, head = [1.4, 2.0], colors = ['$navy', '$cyan'], color: c = '$cyan', glow = 0.5, lift = 2.2, label, text = '#ffffff', size, fill = '#11161C', depth }) {
    const u = this.u, len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const d = [(to[0] - from[0]) / len, (to[1] - from[1]) / len], n = [-d[1], d[0]];
    const L = typeof label === 'string' ? { text: label } : (label ?? {});
    const at = (s, o, zz = z) => this.P(from[0] + d[0] * s + n[0] * o, from[1] + d[1] * s + n[1] * o, zz, 6);
    const col = this.col(c), mid = len / 2;
    let under = '', out = '';
    if (style === 'arrow') {
      const [hl, hw] = [head[0], head[1] / 2], w = width / 2;
      // one half from the centre to a tip; both halves share the centre colour, so the seam is invisible
      const half = sgn => {
        const s0 = sgn > 0 ? len : 0, k = sgn > 0 ? -1 : 1;
        const poly = [at(mid, w), at(s0 + k * hl, w), at(s0 + k * hl, hw), at(s0, 0), at(s0 + k * hl, -hw), at(s0 + k * hl, -w), at(mid, -w)];
        const g = this.lin(at(mid, 0), at(s0, 0), this.col(colors[0]), this.col(colors.at(-1)));
        return `<polygon points="${this.pts(poly)}" fill="${g}" stroke="${g}" stroke-width="0.6" stroke-linejoin="round"/>`;
      };
      const body = half(-1) + half(1);
      if (glow) under += `<g opacity="${glow}" filter="url(#${this.blur(6)})">${body}</g>`;
      out += body;
      if (L.text) out += this.label3d([from[0] + d[0] * mid, from[1] + d[1] * mid, z + 0.01], d, { size: size ?? width * 0.5, color: text, weight: 700, spacing: 0.08, ...L, value: L.text });
      this.add('floor', depth ?? 0.55, `<g>${under}${out}</g>`);
      return;
    }
    // measure: floor trace, drop lines, raised line with arrowheads, pill
    const zt = z + lift, A0 = at(0, 0), B0 = at(len, 0), A = at(0, 0, zt), B = at(len, 0, zt);
    out += `<line x1="${f2(A0[0])}" y1="${f2(A0[1])}" x2="${f2(B0[0])}" y2="${f2(B0[1])}" stroke="${col}" stroke-width="1.4" stroke-dasharray="3 6" opacity="0.45"/>`;
    for (const [F, T] of [[A0, A], [B0, B]]) {
      out += `<line x1="${f2(F[0])}" y1="${f2(F[1])}" x2="${f2(T[0])}" y2="${f2(T[1] - 6)}" stroke="${col}" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.8"/>` +
        `<circle cx="${f2(F[0])}" cy="${f2(F[1])}" r="3.2" fill="${col}"/>`;
    }
    const fs = (size ?? 0.42) * u, tw = String(L.text ?? '').length * fs * 0.6 + fs * 1.6, th = fs * 1.7;
    const sl = Math.hypot(B[0] - A[0], B[1] - A[1]), e = [(B[0] - A[0]) / sl, (B[1] - A[1]) / sl], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    // gap in the line where the pill sits (along the screen direction)
    const gap = L.text ? Math.min(sl / 2 - 14, Math.min(tw / 2 / (Math.abs(e[0]) || 1e-6), th / 2 / (Math.abs(e[1]) || 1e-6)) + 6) : 0;
    const ah = 13, aw = 6;
    const seg = (P0, P1) => `<line x1="${f2(P0[0])}" y1="${f2(P0[1])}" x2="${f2(P1[0])}" y2="${f2(P1[1])}" stroke="${col}" stroke-width="2.2"/>`;
    const tip = (P, sgn) => {
      const b = [P[0] - sgn * e[0] * ah, P[1] - sgn * e[1] * ah];
      return `<polygon points="${this.pts([P, [b[0] - e[1] * aw, b[1] + e[0] * aw], [b[0] + e[1] * aw, b[1] - e[0] * aw]])}" fill="${col}"/>`;
    };
    let line = L.text ? seg([A[0] + e[0] * ah, A[1] + e[1] * ah], [M[0] - e[0] * gap, M[1] - e[1] * gap]) + seg([M[0] + e[0] * gap, M[1] + e[1] * gap], [B[0] - e[0] * ah, B[1] - e[1] * ah])
      : seg([A[0] + e[0] * ah, A[1] + e[1] * ah], [B[0] - e[0] * ah, B[1] - e[1] * ah]);
    line += tip(A, -1) + tip(B, 1);
    if (glow) out += `<g opacity="${glow}" filter="url(#${this.blur(3)})">${line}</g>`;
    out += line;
    if (L.text) {
      const X0 = M[0] - tw / 2, Y0 = M[1] - th / 2;
      out += `<rect x="${f2(X0)}" y="${f2(Y0)}" width="${f2(tw)}" height="${f2(th)}" rx="${f2(th / 2)}" fill="${fill}" fill-opacity="0.92" stroke="${col}" stroke-width="1.4"/>` +
        this.textEl({ value: L.text, size: size ?? 0.42, color: text, weight: 700, spacing: 0.06 }, M[0], M[1]);
      this.grow([X0, Y0], 4); this.grow([X0 + tw, Y0 + th], 4);
    }
    this.add('overlay', depth ?? from[0] + from[1] + zt, `<g>${out}</g>`);
  }

  // Relation arc (logical state, engine/arc.mjs): from -> to ([x, y, z] or a box id, resolved to its top centre by
  // the scene) in the vertical plane through both points, apex "height" units above the floor
  arc({ from, to, z = 0, height, samples = 64, depth, ...o }) {
    const [x0, y0, z0 = z] = from, [x1, y1, z1 = z] = to, len = Math.hypot(x1 - x0, y1 - y0);
    const H = height ?? Math.max(z0, z1) + Math.min(20, Math.max(4, len * 0.45)), pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples, zb = z0 + (z1 - z0) * t;
      pts.push([(x0 + (x1 - x0) * t - (y0 + (y1 - y0) * t)) * C * this.u, (x0 + (x1 - x0) * t + y0 + (y1 - y0) * t) * S * this.u - (zb + (H - (z0 + z1) / 2) * Math.sin(Math.PI * t)) * this.u]);
    }
    const { svg, bounds } = arcSvg(this, pts, { ...o, u: this.u });
    bounds.forEach(p => this.grow(p, 4));
    this.add('overlay', depth ?? Math.max(x0 + y0 + z0, x1 + y1 + z1) + 0.5, `<g>${svg}</g>`);
  }

  text({ at = [0, 0, 0], dir = [1, 0], ...t }) {
    this.add('floor', t.depth ?? 0, this.label3d(at, dir, t));
  }

  // Legend in a corner of the finished picture (screen space): swatch + text per entry.
  // panel: glass card; rule: open column with a line on the left; position: top-left / top-right / bottom-left / bottom-right
  legendSvg({ entries = [], title = 'LEGEND', panel = true, rule = false, position = 'top-left', font = 15, fill = '$surfaceAlt', fillOpacity = 0.85, stroke = '$accent', strokeOpacity = 0.45, text = '$textSoft', titleColor, radius, margin = 24 }, X, Y, W, H) {
    if (!entries.length) return '';
    const rowH = font * 1.9, sw = font * 2.6, padX = font * 1.1, titleH = title ? font * 2.2 : font * 0.6, k = font / this.u;
    const w = padX * 2 + sw + font * 0.8 + Math.max(...entries.map(e => String(e.text).length)) * font * 0.5 * this.fw;
    const h = titleH + entries.length * rowH + font * 0.6;
    const left = position.endsWith('left') ? X + margin : X + W - margin - w, top = position.startsWith('top') ? Y + margin : Y + H - margin - h;
    const col = this.col(stroke), dotC = STATUS;
    let out = '';
    if (panel) out += `<rect x="${f2(left)}" y="${f2(top)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(radius ?? font * 0.8)}" fill="${this.col(fill)}" fill-opacity="${fillOpacity}" stroke="${col}" stroke-opacity="${strokeOpacity}" stroke-width="1.2"/>`;
    if (rule) out += `<line x1="${f2(left)}" y1="${f2(top + font * 0.4)}" x2="${f2(left)}" y2="${f2(top + h - font * 0.4)}" stroke="${col}" stroke-width="2" opacity="0.7"/>`;
    if (title) out += this.textEl({ value: title, size: 0.78 * k, color: titleColor ?? col, anchor: 'start', spacing: 0.12 * k, weight: 600 }, left + padX, top + titleH * 0.55);
    entries.forEach((e, i) => {
      const cy = top + titleH + rowH * (i + 0.5), sx = left + padX, mid = sx + sw / 2;
      if (e.swatch === 'beam') {
        const cs = e.colors ?? ['$navy', '$cyan'], g = this.lin([sx, cy], [sx + sw, cy], this.col(cs[0]), this.col(cs.at(-1)));
        out += `<rect x="${f2(sx)}" y="${f2(cy - font * 0.28)}" width="${f2(sw)}" height="${f2(font * 0.56)}" rx="${f2(font * 0.12)}" fill="${g}"/>`;
      } else if (e.swatch === 'tunnel') {
        const c = this.col(e.color ?? '$cyan'), r = font * 0.55;
        out += `<rect x="${f2(sx)}" y="${f2(cy - r)}" width="${f2(sw)}" height="${f2(2 * r)}" rx="${f2(r)}" fill="${c}" fill-opacity="0.15" stroke="${c}" stroke-width="1.4"/>` +
          `<line x1="${f2(sx + r * 0.6)}" y1="${f2(cy)}" x2="${f2(sx + sw - r * 0.6)}" y2="${f2(cy)}" stroke="#8E6CF0" stroke-width="2.5"/>`;
      } else if (e.swatch === 'bundle') {
        const lanes = (e.lanes ?? ['$cyan']).map(l => this.col(typeof l === 'string' ? l : l.color)), n = lanes.length;
        lanes.forEach((c, j) => { const y = cy + (j - (n - 1) / 2) * font * 0.28; out += `<line x1="${f2(sx)}" y1="${f2(y)}" x2="${f2(sx + sw)}" y2="${f2(y)}" stroke="${c}" stroke-width="2"/>`; });
      } else if (e.swatch === 'badge') {
        const cs = e.colors ?? ['$navyDark', '$cyanBright'];
        out += `<circle cx="${f2(mid)}" cy="${f2(cy)}" r="${f2(font * 0.62)}" fill="${this.paint({ from: cs[0], to: cs[1], dir: 'diag' })}" stroke="#ffffff" stroke-width="1.6"/>` +
          this.textEl({ value: e.n, size: 0.75 * k, color: '#ffffff', weight: 700 }, mid, cy);
      } else if (e.swatch === 'icon') {   // an icon annotation (engine/marks.mjs)
        const c = this.col(e.color ?? '$accent');
        out += `<circle cx="${f2(mid)}" cy="${f2(cy)}" r="${f2(font * 0.62)}" fill="${this.col(e.fill ?? '$surface')}" stroke="${c}" stroke-width="1.4"/>` + iconSvg(e.icon, mid, cy, font * 0.8, c, 1.4);
      } else if (e.swatch === 'dot') {
        out += `<circle cx="${f2(mid)}" cy="${f2(cy)}" r="${f2(font * 0.3)}" fill="${this.col(e.color ?? dotC[e.status] ?? '#ffffff')}"/>`;
      } else if (e.swatch === 'line') {
        out += `<line x1="${f2(sx)}" y1="${f2(cy)}" x2="${f2(sx + sw)}" y2="${f2(cy)}" stroke="${this.col(e.color ?? '#ffffff')}" stroke-width="2.5"${e.dash ? ` stroke-dasharray="${e.dash.join(' ')}"` : ''}/>`;
      }
      out += this.textEl({ value: e.text, size: k, color: text, anchor: 'start', weight: 500 }, sx + sw + font * 0.8, cy);
    });
    return `<g>${out}</g>`;
  }

  svg({ background, pad = 24, scale = 1, legend } = {}) {
    const [x0, y0, x1, y1] = this.bb;
    const X = Math.floor(x0 - pad), Y = Math.floor(y0 - pad);
    const W = Math.ceil(x1 - x0 + 2 * pad), H = Math.ceil(y1 - y0 + 2 * pad);
    const body = this.items.sort((a, b) => a.l - b.l || a.depth - b.depth || a.i - b.i).map(i => i.svg).join('\n') +
      (legend ? '\n' + this.legendSvg(legend, X, Y, W, H) : '');
    const bg = background ? `<rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="${this.col(background)}"/>` : '';
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${X} ${Y} ${W} ${H}" width="${W * scale}" height="${H * scale}">${bg}<defs>${this.defs.join('')}</defs>\n${body}\n</svg>`,
      width: W * scale,
      height: H * scale,
    };
  }
}

export const KINDS = ['box', 'beam', 'zone', 'glow', 'badge', 'line', 'chevrons', 'text', 'tunnel', 'tag', 'cloud', 'bundle', 'span', 'arc', 'vms', 'shape', 'mark'];
