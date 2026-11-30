// Rack view: a scene with "view": "rack" draws 19" cabinets with their devices, either as a flat front
// elevation (style "flat") or as an isometric cabinet that fits the iso diagrams (style "iso").
// Both come from the same rack definition; device fronts are drawn once, in front-local px (engine/fronts.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { brandify, component, merge, frontStyle, glowOf, ROOT, similar, tagSince, styleParams } from './scene.mjs';
import { STATUS, DEVICES, PALETTE, kit, front, GENERIC_DEVICE, PDU_DEVICE } from './fronts.mjs';
import { drawSide, feedTexts, loadText, rearCabinet, rearCallouts, rearText, verticalPdus, portKey, PDU_BAY, FEED, figureColors, gapFor, textWidth, totalsBox, wattsBeside } from './rear.mjs';
import { loadMax, rackShowOf } from './ports.mjs';
import { itemPower, loadLines, rackLoad, suppliesText, wattsText } from './power.mjs';
import { markSvg, markSize } from './marks.mjs';
import { isLib, libItem } from './library.mjs';
import { imageSize } from './iso.mjs';
import { tr } from './i18n.mjs';

const f2 = v => +v.toFixed(2);

// how racks are drawn, until a "rack" component is approved. No glow by default: only on request
// ("rackStyle": { "glow": ... } under all racks, "glow" on a rack or on a rack item)
const STYLE = { style: 'flat', labels: 'side', uh: 26, fill: 'blank', gap: 2.5, depth: 1.1, protrude: 0.15 };

// device types (DEVICES), chassis palette, SVG kit and the drawn fronts live in engine/fronts.mjs (shared with iso and 2D)
const LED = STATUS;

// the side of the racks ("side" of the scene or of one rack): "front" (default), "rear" or "both" (front beside rear).
// Seen from the rear the devices are drawn from their ports (engine/rear.mjs): "io" of an item, else a preset (pale)
const SIDES = { front: ['front'], rear: ['rear'], both: ['front', 'rear'] };

// rack geometry in front px: posts, number strips, the 19" panel, top cap and plinth; bay: room for vertical PDUs
function geometry(rack, U, bay = 0) {
  const f = 0.6 * U + bay, n = 0.85 * U, P = 10.86 * U, cap = 1.5 * U, m = 0.3 * U, plinth = 1.1 * U;
  const W = 2 * (f + n) + P, H = cap + 2 * m + rack.units * U + plinth;
  return { f, n, P, cap, m, plinth, W, H, bay, px: f + n, top: u => cap + m + (rack.units - u) * U };
}

// cabinet front: frame, title cap, interior, rails with cage-nut holes, U numbers, plinth
function cabinet(rack, g, U, k, opt) {
  const { f, n, P, cap, m, plinth, W, H, px } = g, ih = rack.units * U + 2 * m, e = 0.45 * U, C = k.pal, t = f - g.bay;
  let s = k.rect(0, 0, W, H, C.frame, 3, ` stroke="${k.col(C.frameStroke)}" stroke-width="1"`);
  s += k.rect(0, 0, W, cap, k.grad(...C.cap), 3) + k.line(t, cap - 1, W - t, cap - 1, C.capLine, 1.5, ' opacity="0.75"');
  s += k.text(String(rack.title ?? '').toUpperCase(), t + 0.2 * U, cap * 0.48, 0.56 * U, { weight: 700, maxW: W * 0.62 });
  s += k.text(`${rack.units} ${tr(opt.lang)('U')}`, W - t - 0.2 * U, cap * 0.48, 0.42 * U, { color: C.muted, anchor: 'end', weight: 500 });
  s += k.rect(f, cap, W - 2 * f, ih, C.interior);
  for (const x of [px, px + P - e]) {
    s += k.rect(x, cap, e, ih, C.rail);
    for (let u = 0; u < rack.units * 3; u++) s += k.rect(x + e * 0.32, cap + m + (u + 0.5) * U / 3 - e * 0.13, e * 0.36, e * 0.26, C.hole);
  }
  for (const x of [f, W - f - n]) {
    s += k.rect(x, cap, n, ih, C.strip);
    if (x > f && (opt.numbers ?? (opt.labels === 'side' ? 'left' : 'both')) === 'left') continue;   // side labels need the right strip
    for (let u = 1; u <= rack.units; u++) {
      const y = g.top(u);
      s += k.line(x + n * 0.2, y, x + n * 0.8, y, C.tick, 0.6) + k.text(String(u), x + n / 2, y + U / 2, 0.36 * U, { color: C.number, anchor: 'middle', weight: 500 });
    }
  }
  const py = cap + ih;
  s += k.rect(0, py, W, plinth, k.grad(...C.plinth), 0) + k.line(0, py, W, py, C.frameStroke, 1);
  for (let x = W * 0.2; x < W * 0.8; x += 0.5 * U) s += k.rect(x, py + plinth * 0.32, 0.22 * U, plinth * 0.36, C.vent, 0.08 * U);
  return s;
}

// items -> placed devices (top px, brand resolved), empty units filled with blanking panels if asked; hide: the PDUs keep
// their units, which are drawn like empty ones ("rackShow": { "pdus": false })
function place(rack, ctx, style, U, k, iso, hide) {
  const used = new Array(rack.units + 1).fill(null), shown = [], out = [];
  for (const item of rack.items ?? []) {
    // "asset": "lib:<vendor>/<slug>" = front image from the asset library; without "use" a server of the
    // entry's height (rack units guessed from the aspect ratio), the brand is the entry's vendor
    const ref = isLib(item.asset) ? item.asset : null, lib = ref ? libItem(ref, ctx.library) : null;
    const base = DEVICES[item.use] ?? (item.use === 'generic' ? GENERIC_DEVICE : item.use === 'pdu' ? PDU_DEVICE : null) ?? (lib && !item.use ? DEVICES[`server-${lib.u ?? 1}u`] ?? { h: lib.u ?? 1, draw: 'server', bays: [Math.min(lib.u ?? 1, 4), 6] } : null);
    if (!base) throw new Error(`rack "${rack.title}": unknown device "${item.use}".${similar(item.use ?? '', Object.keys(DEVICES))} Rack devices: ${Object.keys(DEVICES).join(', ')}.`);
    const dev = merge(base, item);
    if (lib) { dev.photo = ref; if (item.brand === undefined) dev.brand = lib.vendor; if ((!item.use || base.fit) && !item.height) dev.h = lib.u ?? base.h; }
    // base devices with "fit": the height follows the vendor image of their role (e.g. a 2 U backup server)
    else if (base.fit && dev.brand && !item.height) { const r = ctx.brands[dev.brand]?.assets?.[dev.photo]; if (isLib(r)) dev.h = libItem(r, ctx.library).u ?? dev.h;
      // own image (asset add): rack units from its aspect ratio, a 19" front is about 10.86 : 1 per unit
      else if (r) { const [iw, ih] = imageSize(path.resolve(ROOT, r)); dev.h = Math.max(1, Math.round(10.86 * ih / iw)); } }
    if (item.height) dev.h = item.height;
    for (let u = dev.u; u < dev.u + dev.h; u++) {
      if (u < 1 || u > rack.units) throw new Error(`rack "${rack.title}": ${item.label ?? item.use} at U ${dev.u} does not fit into ${rack.units} U`);
      if (used[u]) throw new Error(`rack "${rack.title}": ${item.label ?? item.use} overlaps ${used[u]} at U ${u}`);
      used[u] = item.label ?? item.use;
    }
    if (hide && dev.draw === 'pdu') continue;
    for (let u = dev.u; u < dev.u + dev.h; u++) shown[u] = true;
    out.push(dev);
  }
  if ((rack.fill ?? style.fill) === 'blank') for (let u = 1; u <= rack.units; u++) if (!shown[u]) out.push({ ...DEVICES['blank-1u'], u, filler: true });
  for (const dev of out) {
    if (dev.brand) {
      // vendor front image (brands.json role or library) like the iso engine: intern or cleared brands, otherwise a drawn front + brand mark/text
      if (dev.photo) dev.photo = brandify({ brand: { id: dev.brand, asset: dev.photo, pad: 0, fit: 'stretch', fallback: 'none' } }, ctx).image;
      if (!dev.photo) {
        const b = brandify({ brand: { id: dev.brand, asset: 'mark', pad: 0.14, text: { size: 0.34 * U / iso.u, fit: 0.85, opacity: 0.85 } } }, ctx);
        dev.badge = { image: b.image, text: b.text };
      }
    } else dev.photo = null;
  }
  return out.sort((a, b) => a.u - b.u);
}

// glow behind a rack item, in front px of the cabinet (drawn over the rails, under the device fronts)
function itemGlow(dev, g, U, iso, tint, op = v => v) {
  const gl = glowOf(dev.glow);
  if (!gl) return '';
  // mostly above and below the device, sideways only over the rails (the U numbers stay readable)
  const sp = (gl.spread ?? 1) * 0.55 * U, sx = (gl.spread ?? 1) * 0.2 * U, y = g.top(dev.u + dev.h - 1), h = dev.h * U;
  return `<rect x="${f2(g.px - sx)}" y="${f2(y - sp)}" width="${f2(g.P + 2 * sx)}" height="${f2(h + 2 * sp)}" rx="${f2(sp)}" fill="${tint(gl)}" opacity="${op(gl.opacity ?? 0.6)}" filter="url(#${iso.blur(gl.blur ?? 0.3 * U)})"/>`;
}

// the ports of a drawn side in px of the picture (geometry), for pages and exports
const portGeo = (v, rear, x, y) => (!rear && !v.ports.length ? {} : { ports: v.ports.map(p => ({ ...p, x: f2(p.x + x), y: f2(p.y + y), w: f2(p.w), h: f2(p.h) })), groups: v.groups ?? [], assumed: !!v.assumed, portLabels: (v.labels ?? []).map(l => ({ ...l, x: f2(l.x + x), y: f2(l.y + y) })) });

// what stands beside a device seen from the front: its sub, a PDU also its maximum load
const frontText = (dev, opt) => { const load = loadText(dev, opt); return load ? [dev.sub, load].filter(Boolean).join(' · ') : dev.sub; };

// a PDU or a UPS and its maximum load (W), the consumption and the supplies of a device, for exports
const loadGeo = (dev, lang) => {
  const max = dev.draw === 'pdu' || dev.draw === 'ups' ? loadMax(dev.power) : null, p = dev.watts != null || dev.power?.psu || dev.power?.redundancy ? itemPower(dev) : null;
  return { ...(max ? { max } : {}), ...(p?.watts ? { watts: p.watts } : {}), ...(p?.power?.psu && p.supplies.n ? { supplies: suppliesText({ supplies: p.supplies, psu: p.power.psu }, lang) } : p?.power?.psu ? { psu: p.power.psu } : {}), ...(p?.power?.redundancy ? { redundancy: p.power.redundancy } : {}) };
};

// side callouts (flat): leader from the device's right edge to a label column, labels pushed apart
function callouts(devs, g, U, k, X, Y, opt) {
  const list = devs.filter(d => d.label).map(d => ({ d, cy: Y + g.top(d.u + d.h - 1) + d.h * U / 2 })).sort((a, b) => a.cy - b.cy);
  let last = -Infinity, s = '', w = 0;
  const taken = [], labels = [];   // the heights of the lines (for a box in a gap between them), the texts with their boxes
  const xs = X + g.px + g.P, xc = X + g.W + 0.5 * U, xt = xc + 0.9 * U;
  for (const c of list) {
    const y = Math.max(c.cy, last + 0.95 * U), col = LED[c.d.status] ?? c.d.status ?? LED.active;
    last = y;
    const L = k.pal.callout;
    s += k.line(xs, c.cy, xc, c.cy, L, 1, ' opacity="0.6"') + k.line(xc, c.cy, xc + 0.45 * U, y, L, 1, ' opacity="0.6"') + k.line(xc + 0.45 * U, y, xt - 0.1 * U, y, L, 1, ' opacity="0.6"');
    s += k.circ(xs, c.cy, 2.2, L) + k.circ(xt + 0.15 * U, y, 0.13 * U, col);
    s += k.text(c.d.label, xt + 0.42 * U, y, 0.52 * U, { weight: 700 });
    const tw = String(c.d.label).length * 0.52 * U * 0.44 * k.fw, sub = frontText(c.d, opt), fig = wattsBeside(c.d, opt);
    if (sub) s += k.text(sub, xt + 0.42 * U + tw + 0.35 * U, y, 0.42 * U, { color: k.pal.muted, weight: 500 });
    w = Math.max(w, 1.4 * U + tw + (sub ? 0.35 * U + String(sub).length * 0.42 * U * 0.44 * k.fw : 0));
    taken.push([y - 0.32 * U, y + 0.32 * U]);
    labels.push({ text: String(c.d.label), x: xt + 0.42 * U, y: y - 0.26 * U, w: textWidth(c.d.label, 0.52 * U, k.fw), h: 0.52 * U });
    if (sub) labels.push({ text: sub, x: xt + 0.42 * U + tw + 0.35 * U, y: y - 0.21 * U, w: textWidth(sub, 0.42 * U, k.fw), h: 0.42 * U });
    if (fig) {   // behind the texts as they are drawn (the widths above are estimates)
      const fx = Math.max(...labels.slice(sub ? -2 : -1).map(l => l.x + l.w)) + 0.35 * U, fw = textWidth(fig, 0.5 * U, k.fw);
      s += k.text(fig, fx, y, 0.5 * U, { color: figureColors(k).watts, weight: 700 });
      labels.push({ text: fig, x: fx, y: y - 0.25 * U, w: fw, h: 0.5 * U });
      w = Math.max(w, fx + fw - xt);
    }
  }
  return { svg: s, w: list.length ? xt - X - g.W + w : 0, taken, labels };
}

export function rack(scene, { iso, ctx, candidate, th, ids, geometry: wantGeo }) {
  // "geometry" (opt-in, exporters such as tools/vsdx.mjs): cabinets and items in px of the SVG (flat style only)
  const geo = wantGeo ? [] : null;
  // "ids" (opt-in, editors): each item with an "id" wrapped in <g data-id data-rack data-u data-h>, each cabinet in <g data-rack>
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // "ids": "edit" (a page that moves the drawn parts): also the blanking panels of empty units (data-blank, and one
  // hidden spare per cabinet), the callouts (data-callouts) and the x of each cabinet (data-x; data-bay: how much further
  // in its devices are, beside vertical PDUs)
  const edit = ids === 'edit';
  const tagDev = (dev, ri, svg, sd = '') => (edit && dev.filler ? `<g data-blank="" data-rack="${ri}" data-u="${dev.u}"${sd}>${svg}</g>` : ids && dev.id != null ? `<g data-id="${esc(dev.id)}" data-rack="${ri}" data-u="${dev.u}" data-h="${dev.h}"${sd}>${svg}</g>` : svg);
  const approved = fs.existsSync(path.join(ROOT, 'components', 'rack.json')) ? component('rack').params : {};
  const opt = merge(merge(merge(STYLE, candidate?.kind === 'rack' ? candidate.params : approved), th?.components?.rack ?? {}), scene.rackStyle ?? {});
  opt.fronts = frontStyle(th, candidate);   // style of the drawn fronts ("fronts" component), shared with iso and 2D
  const pal = merge(merge(PALETTE, opt.palette ?? {}), opt.fronts.own ?? {});
  const U = opt.uh, k = kit(iso, pal);
  opt.iso = iso; opt.lang = th?.lang;
  if (opt.lang === 'de') opt.tr = tr('de');   // texts of the rears
  // "rackShow": { "pdus": false, "feeds": false }: the picture without PDUs, without the marks A / B on the power supplies
  const show = opt.show = rackShowOf(scene.rackShow, 'rack'), known = list => (show.assumed ? list : list.map(d => ({ ...d, assume: false })));   // assumed false: only what is given
  // annotations (engine/marks.mjs): scene "marks": [{ for: "<item id>", style, n, text, sub, icon, color }], drawn left
  // of the cabinet with a short leader to the device front; their legend rows ("legend": { items }) under the racks
  const marksOf = id => (id == null ? [] : (scene.marks ?? []).filter(m => m.for === id));
  for (const m of scene.marks ?? []) if (!scene.racks.some(r => (r.items ?? []).some(it => it.id === m.for))) throw new Error(`rack: mark "for": no rack item with id "${m.for}"`);
  const MF = 0.38 * U;   // base font size of rack marks: a marker fits one rack unit
  const racks = scene.racks.flatMap((r, ri) => {
    const want = r.side ?? scene.side ?? 'front', sides = SIDES[want];
    if (!sides) throw new Error(`rack "${r.title ?? ri + 1}": "side" is "front", "rear" or "both", not ${JSON.stringify(want)}`);
    return sides.map(side => {
      const rear = side === 'rear', pdus = known(rear && show.pdus ? r.pdus ?? [] : []);
      for (const p of pdus) if (!FEED[p.feed]) throw new Error(`rack "${r.title ?? ri + 1}": vertical PDU "${p.id ?? p.label ?? ''}": "feed" is "A" or "B"`);
      const word = opt.tr ?? (t => t), rack = { units: 42, ...r, ...(rear || sides.length > 1 ? { title: [r.title, word(rear ? 'Rear' : 'Front')].filter(Boolean).join(' · ') } : {}) }, g = geometry(rack, U, pdus.length ? PDU_BAY * U : 0);
      return { rack, g, ri, side, name: r.title, all: show.pdus ? r.pdus ?? [] : [], both: sides.length > 1, pdus, devs: known(place(rack, ctx, opt, U, k, iso, !show.pdus)) };
    });
  });
  const loadOf = R => rackLoad(R.devs, R.all);   // the totals of a rack, without the PDUs that are switched off
  // a device seen from the front or the rear; the plain front stays what engine/fronts.mjs draws
  const portTag = ids ? p => ` data-port="${esc(p.name)}" data-group="${esc(p.group)}" data-kind="${p.kind}"` : null;
  const draw = (dev, side, W) => (side === 'front' && dev.io == null && dev.mount == null && dev.draw !== 'pdu' ? { face: front(dev, W, U, k, opt), ports: [] } : drawSide(dev, side, W, U, k, { ...opt, portTag }));
  const pdusOf = ({ pdus, rack, g, ri }) => (pdus.length ? verticalPdus(pdus, rack, g, U, k, { ...opt, portTag }).map(v => (ids && v.pdu.id != null ? { ...v, svg: `<g data-id="${esc(v.pdu.id)}" data-rack="${ri}" data-feed="${v.pdu.feed}" data-side="rear">${v.svg}</g>` } : v)) : []);
  // glows only on request: "rackStyle": { "glow": ... } = one under all racks, "glow" on a rack = under that rack,
  // "glow" on an item = behind that device; true / "gold" / { "tone", "opacity", "spread" } as on any node.
  // Designs without glows ("components": { "glow": { "off": true } }) switch all of them off.
  // A design that tones glows down ("strength" of the glow component, classic) weakens them here too.
  const off = th?.components?.glow?.off, tone0 = component('glow').params.tone, gk = th?.components?.glow?.strength;
  const op = v => (gk == null ? v : f2(v * gk));
  const tint = gl => {
    if (gl.tone === null || (gl.tone === undefined && gl.color != null)) return iso.col(gl.color);
    const c = iso.tokens.glow?.[gl.tone ?? tone0];
    if (!c) throw new Error(`unknown glow tone "${gl.tone}" (tokens.glow)`);
    return iso.col(c);
  };
  const all = off ? null : glowOf(opt.glow), glowCol = all && tint(all);
  const own = r => (off ? null : glowOf(r.glow));
  if (off) for (const { devs } of racks) for (const d of devs) delete d.glow;
  if (opt.style === 'iso') {
    const s = 1 / iso.u, zf = 0.5, gap = opt.gap;
    let xo = 0, D = 0;
    racks.forEach((R, i) => {
      const { rack, g, devs, side: view } = R, w = g.W * s, d = w * opt.depth, h = g.H * s, base = i * 1000;
      D = Math.max(D, d);
      for (const fx of [0.25, w - 0.75]) for (const fy of [0.3, d - 0.8]) iso.box({ at: [xo + fx, fy, 0], size: [0.5, 0.5, zf], faces: { front: { fill: pal.foot }, side: { fill: pal.wheel }, top: { fill: '#222A33' } }, depth: base - 1 });
      const side = `<rect x="${f2(0.4 * U)}" y="${f2(g.cap)}" width="${f2(d * iso.u - 0.8 * U)}" height="${f2(g.H - g.cap - g.plinth - 0.3 * U)}" rx="3" fill="none" stroke="${iso.col(pal.frameStroke)}" stroke-width="1"/>`;
      iso.box({
        at: [xo, 0, zf], size: [w, d, h], depth: base,
        faces: { front: { fill: pal.frame, svg: cabinet(rack, g, U, k, opt) + rearCabinet(rack, g, U, k) + pdusOf(R).map(v => v.svg).join('') + devs.map(dev => itemGlow(dev, g, U, iso, tint, op)).join('') }, side: { fill: { from: pal.side[0], to: pal.side[1] }, svg: side }, top: { fill: { from: pal.top[0], to: pal.top[1], dir: 'diag' } } },
        edges: { color: pal.edge, width: 1, opacity: pal.edgeOpacity }, shadow: { opacity: 0.5, blur: 10, spread: 0.25, offset: [0.4, 0.4] },
      });
      devs.forEach((dev, j) => {
        const ty = g.top(dev.u + dev.h - 1), hh = dev.h * U, k0 = iso.items.length;
        iso.box({ at: [xo + g.px * s, d, zf + (g.H - ty - hh) * s], size: [g.P * s, opt.protrude, hh * s], depth: base + 1 + j * 0.001,
          faces: { front: draw(dev, view, g.P).face, top: { fill: '#2C343E' }, side: { fill: '#0C0F12' } } });
        if (ids && dev.id != null) tagSince(iso, k0, { id: dev.id, rack: R.ri, u: dev.u, h: dev.h, ...(view === 'rear' ? { side: view } : {}) });
        (view === 'rear' && R.both ? [] : marksOf(dev.id)).forEach((m, mi) => {
          const A = iso.P(xo + g.px * s, d + opt.protrude, zf + (g.H - ty - hh / 2) * s), L = [A[0] - 1.3 * U - mi * 1.1 * U, A[1]], k1 = iso.items.length;
          iso.add('overlay', base + 2, `<g>${markSvg(iso, { style: m.style ?? 'marker', ...m }, A, m.offset ? [A[0] + m.offset[0] * U, A[1] + m.offset[1] * U] : L, MF, { auto: !m.offset }).svg}</g>`);
          if (ids && m.id != null) tagSince(iso, k1, { id: m.id });
        });
      });
      const rg = own(rack);
      if (rg) iso.glow({ at: [xo + w / 2, d / 2], footprint: [w, d], spread: rg.spread ?? 1.25, color: tint(rg), opacity: op(rg.opacity ?? 0.55), blur: rg.blur ?? 30 });
      xo += w + gap;
    });
    if (glowCol) iso.glow({ at: [(xo - gap) / 2, D / 2], footprint: [xo - gap, D], spread: all.spread ?? 1.25, color: glowCol, opacity: op(all.opacity ?? 0.55), blur: all.blur ?? 30 });
  } else {
    // flat: racks left to right, side callouts need room next to each rack
    let X = 0;
    const feet = 0.8 * U, H = Math.max(...racks.map(r => r.g.H));
    let drop = 0;   // the height of a row of boxes below the racks ("rackShow": { "totals": true }, no gap beside them)
    // floor glow: soft ellipse under the feet, from cx over rx
    const floorGlow = (cx, rx, gl, col) => {
      const id = iso.id('rg'), cy = H + feet * 0.6, op0 = op(gl.opacity ?? 0.6) / 0.6;
      iso.defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${col}" stop-opacity="${f2(0.6 * op0)}"/><stop offset="0.55" stop-color="${col}" stop-opacity="${f2(0.3 * op0)}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`);
      iso.add('glow', 0, `<g filter="url(#${iso.blur(gl.blur ?? 18)})"><ellipse cx="${f2(cx)}" cy="${f2(cy)}" rx="${f2(rx * (gl.spread ?? 1))}" ry="${f2(1.2 * U)}" fill="url(#${id})"/></g>`);
      iso.grow([cx, cy + 1.2 * U + 18]);
    };
    const kinds = new Set();   // what the line of port colours under the racks names
    racks.forEach((R, di) => {
      const { rack, g, devs, ri, side, both } = R, rear = side === 'rear', sd = rear || both ? ` data-side="${side}"` : '', marksHere = rear && both ? () => [] : marksOf, seen = [];
      // marks: a column left of the cabinet, as wide as the widest row of marks of one device (racks without marks: none)
      const rowW = dev => marksHere(dev.id).reduce((a, m) => a + markSize(iso, { style: 'marker', ...m }, MF).w + 0.3 * U, 0);
      const mw = Math.max(0, ...devs.map(rowW));
      if (mw) X += mw + 0.4 * U;
      const Y = H - g.H;   // racks stand on one floor line
      let s = cabinet(rack, g, U, k, opt) + rearCabinet(rack, g, U, k);
      for (const dev of devs) s += itemGlow(dev, g, U, iso, tint);
      for (const dev of devs) {
        const v = draw(dev, side, g.P), f = iso.face([g.px, g.top(dev.u + dev.h - 1)], [1, 0], [0, 1], g.P, dev.h * U, v.face);
        s += tagDev(dev, ri, f, sd);
        seen.push({ dev, ...v });
        for (const p of rear ? v.ports : []) kinds.add(p.kind);
        for (const x of rear ? v.feeds ?? [] : []) kinds.add(x);
        if (geo) geo.push({ kind: 'item', rack: di, id: dev.id, u: dev.u, h: dev.h, use: dev.use, label: dev.label, sub: dev.sub, status: dev.status, blank: dev.draw === 'blank',
          x: X + g.px, y: Y + g.top(dev.u + dev.h - 1), w: g.P, hpx: dev.h * U, front: `<g transform="translate(${f2(X)} ${f2(Y)})">${f}</g>`, led: iso.col(LED[dev.status] ?? dev.status ?? LED.active), ...loadGeo(dev, opt.lang), ...(wattsBeside(dev, opt) ? { beside: { text: wattsBeside(dev, opt), color: figureColors(k).watts } } : {}), ...portGeo(v, rear, X + g.px, Y + g.top(dev.u + dev.h - 1)), ...(rear ? { side, sub: rearText({ dev, ...v }, opt) ?? undefined } : dev.draw === 'pdu' ? { sub: frontText(dev, opt) } : {}) });
      }
      const pdus = pdusOf(R);
      for (const v of pdus) {
        s += v.svg; if (show.feeds) kinds.add(v.pdu.feed);
        if (geo) geo.push({ kind: 'pdu', rack: di, id: v.pdu.id, label: v.pdu.label ?? v.pdu.id, sub: rearText({ ...v, given: !v.assumed }, opt) ?? undefined, ...loadGeo({ ...v.pdu, draw: 'pdu', h: 0 }, opt.lang), feed: v.pdu.feed, color: FEED[v.pdu.feed], x: X + v.x, y: Y + v.y, w: v.w, hpx: v.h, side,
          front: `<g transform="translate(${f2(X)} ${f2(Y)})">${v.svg}</g>`, ...portGeo(v, true, X, Y) });
      }
      if (geo) geo.push({ kind: 'rack', rack: di, title: rack.title, units: rack.units, x: X, y: Y, w: g.W, h: g.H, U, cap: g.cap, plinth: g.plinth, m: g.m, f: g.f, n: g.n, px: g.px, P: g.P,
        frame: iso.col(pal.frame), frameStroke: iso.col(pal.frameStroke), interior: iso.col(pal.interior), strip: iso.col(pal.strip), rail: iso.col(pal.rail), number: iso.col(pal.number), muted: iso.col(pal.muted), text: iso.col(pal.ink),
        callout: iso.col(pal.callout), labels: both && !rear ? 'off' : rear && opt.labels !== 'none' ? 'side' : opt.labels, ...(rear || both ? { src: ri, side, bay: g.bay } : {}), ...(devs.some(d => d.watts != null || d.power?.psu || d.power?.redundancy) ? { power: loadLines(loadOf(R), { lang: opt.lang }) } : {}) });
      if (edit && (rack.fill ?? opt.fill) === 'blank') s += `<g data-blank="spare" data-rack="${ri}" data-u="1"${sd} style="display:none">${iso.face([g.px, g.top(1)], [1, 0], [0, 1], g.P, U, draw({ ...DEVICES['blank-1u'], u: 1 }, side, g.P).face)}</g>`;
      const k0 = iso.items.length;
      for (const fx of [0.14, 0.86]) s += k.rect(g.W * fx - 0.35 * U, g.H, 0.7 * U, feet * 0.45, pal.foot, 1) + k.circ(g.W * fx, g.H + feet * 0.62, feet * 0.36, pal.wheel, ` stroke="${iso.col(pal.wheelRing)}" stroke-width="1"`);
      iso.add('object', 0, `<g transform="translate(${f2(X)} ${f2(Y)})">${s}</g>`);
      if (ids) tagSince(iso, k0, { rack: ri, uh: U, top: f2(Y + g.top(rack.units)), units: rack.units, ...(edit ? { x: f2(X), ...(g.bay ? { bay: f2(g.bay) } : {}) } : {}), ...(sd ? { side } : {}) });
      iso.grow([X, Y]); iso.grow([X + g.W, H + feet]);
      for (const dev of devs) {
        let x = X - 0.35 * U;   // right edge of the next mark, leftwards from the cabinet
        const A = [X + g.px, Y + g.top(dev.u + dev.h - 1) + dev.h * U / 2];
        for (const m of marksHere(dev.id)) {
          const o = { style: 'marker', ...m }, z = markSize(iso, o, MF), round = o.style === 'marker' || o.style === 'icon';
          const L = m.offset ? [A[0] + m.offset[0] * U, A[1] + m.offset[1] * U] : [round ? x - z.h / 2 : o.style === 'chip' ? x - z.w / 2 : x - z.w, A[1]];
          const r = markSvg(iso, o, A, L, MF), k1 = iso.items.length;
          iso.add('overlay', 1, `<g>${r.svg}</g>`);
          if (ids && m.id != null) tagSince(iso, k1, { id: m.id });
          if (geo) geo.push({ kind: 'mark', rack: di, id: m.id, for: dev.id, style: o.style, anchor: A, at: r.at, box: r.box, lead: r.lead, n: m.n, text: m.text, sub: m.sub, icon: m.icon, color: iso.col(m.color ?? '$accent'), font: MF });
          x -= z.w + 0.3 * U;
        }
      }
      const c = rear && opt.labels !== 'none' ? rearCallouts(seen, pdus, g, U, k, X, Y, opt) : opt.labels === 'side' && !both ? callouts(devs, g, U, k, X, Y, opt) : { svg: '', w: 0 };
      // the totals of the rack: in the largest gap of the labels beside it, else below it
      const lines = show.totals && (rear || !both) ? loadLines(loadOf(R), { name: rack.name ?? R.name, lang: opt.lang, sas: false }) : [];
      if (lines.length > 1) {
        const b = totalsBox(lines, 13.5 * U, U, k), beside = gapFor(c.taken ?? [], b.h, Y + 0.2 * U, Y + g.H, 0.4 * U);
        const bx = beside == null ? X : X + g.W + 1.4 * U, by = beside ?? H + feet + 0.6 * U, d = b.at(bx, by);
        iso.add('overlay', 0, `<g${ids ? ` data-totals="${ri}"${sd}` : ''}>${d.svg}</g>`);
        if (geo) geo.push({ kind: 'totals', rack: di, x: bx, y: by, w: b.w, h: b.h, below: beside == null, lines: d.texts, rules: d.rules, fill: iso.col('$surface'), stroke: iso.col(pal.frameStroke), name: String(rack.name ?? R.name ?? di + 1) });
        if (beside == null) { drop = Math.max(drop, 0.6 * U + b.h); iso.grow([bx, by + b.h]); iso.grow([bx + b.w, by + b.h]); }
        else { c.w = Math.max(c.w, 1.4 * U + b.w); iso.grow([X + g.W + c.w, Y]); }
      }
      if (geo && !rear && c.labels) geo.push({ kind: 'labels', rack: di, labels: c.labels });
      if (geo && rear) geo.push({ kind: 'callouts', rack: di, labels: c.labels ?? [], ...(pdus.some(p => p.pdu.power?.max || p.groups.some(q => q.kind === 'power' && q.type)) ? { feeds: ['A', 'B'].map(f => pdus.filter(p => p.pdu.feed === f)).filter(l => l.length).map(l => feedTexts(l, opt)) } : {}) });
      if (c.svg) { iso.add('overlay', 0, `<g${edit ? ` data-callouts="${ri}"${sd}` : ''}>${c.svg}</g>`); iso.grow([X + g.W + c.w, Y]); }
      const rg = own(rack);
      if (rg) floorGlow(X + g.W / 2, g.W / 2 * 0.9, rg, tint(rg));
      X += g.W + c.w + (both && !rear ? 1.6 : opt.gap) * U;
    });
    if (glowCol) floorGlow((X - opt.gap * U) / 2, (X - opt.gap * U) / 2 * 0.9, all, glowCol);
    // the port colours under the racks (rear only; "rackStyle": { "portKey": false } leaves them out)
    const key = opt.portKey !== false && kinds.size ? portKey(kinds, 0, H + feet + drop + 0.9 * U, U, k, opt) : null;
    if (key?.entries.length) {
      iso.add('overlay', 2, key.svg); iso.grow([0, H + feet + drop + 1.3 * U]); iso.grow([key.w, H + feet]);
      if (geo) geo.push({ kind: 'key', entries: key.entries, y: H + feet + drop + 0.9 * U, U });
    }
    // legend rows of the marks (numbered markers, icons) under the racks
    const items = scene.legend?.items ?? [];
    if (items.length) {
      const st = merge(styleParams('legend', th), { font: 13, ...scene.legend }), F = st.font, y = H + feet + drop + (key?.entries.length ? 2 : 0.8) * U;
      const w = F * 2.2 + F * 2.6 + F * 0.8 + Math.max(...items.map(e => String(e.text).length)) * F * 0.5 * iso.fw;
      const h = (st.title === '' || st.title === false ? F * 0.6 : F * 2.2) + items.length * F * 1.9 + F * 0.6;
      iso.add('overlay', 2, iso.legendSvg({ ...st, entries: items, position: 'top-left', margin: 0 }, 0, y, w, h));
      iso.grow([0, y]); iso.grow([w, y + h]);
    }
  }
  const legendIso = opt.style === 'iso' && scene.legend?.items?.length ? { ...merge(styleParams('legend', th), { position: 'bottom-left', ...scene.legend }), entries: scene.legend.items } : null;
  const out = iso.svg({ background: scene.background ?? '$bg', pad: scene.pad ?? 32, scale: scene.scale ?? 1, legend: legendIso });
  const g2 = geo ? { geometry: { view: 'rack', style: opt.style, background: iso.col(scene.background ?? '$bg'), fw: iso.fw, font: iso.tokens.font, items: geo } } : {};
  return { ...out, audience: ctx.audience, fallbacks: [...ctx.report], warnings: [...ctx.warnings], ...g2 };
}
