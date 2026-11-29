// Flat 2D block diagrams ("view": "2d" in a scene): group containers with stacked device fronts, round hubs,
// clouds, zones and orthogonal connectors on a grid. Same tokens, fonts, brands (intern/extern), designs and legend
// as the iso engine.
import fs from 'node:fs';
import path from 'node:path';
import { Iso, color, bondPaths, imageSize } from './iso.mjs';
import { ROOT, merge, component, brandContext, brandify, theme, styleParams, frontStyle, glowRequests, unknownBrand, similar, nodeLabel, KINDS_2D, tagSince } from './scene.mjs';
import { DEVICES, unitsOf } from './fronts.mjs';
import { isLib, libItem } from './library.mjs';
import { arcSvg, bow } from './arc.mjs';
import { flatShape, flatAspect, SHAPES } from './generic.mjs';
import { markSvg, along, markOffset, markAnchor, occupy } from './marks.mjs';

const f2 = v => +v.toFixed(2);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const has = name => fs.existsSync(path.join(ROOT, 'components', `${name}.json`));

// look of the 2D view (sizes in px), until a "diagram-2d" component is approved. Designs change it through
// "components": { "diagram-2d": { ... } }.
//   group.style: card (head strip) | glass | classic (pastel box, thin border, title at "titleAt" top/bottom)
//   device.style: line (name left, sub right under the front) | box (caption box under the front, "boxFill")
//   hub.style: solid | ring | switch (flat switch front, name in a box above)
//   zone: dashed area (room, site), label as text or in a box ("label": "box")
const LOOK = {
  group: { style: 'card', fill: '$surface', radius: 10, head: 50, strip: 3, tint: 0.14, edge: 0.08, pad: 14, gap: 10, title: 16, sub: 12, upper: false },
  device: { caption: 12.5, sub: 11, capH: 19 },
  hub: { style: 'solid', ring: 2.5, size: 20 },
  cloud: { fill: '#13202B', fillOpacity: 0.9, size: 15 },
  link: { width: 2.2, radius: 8, arrow: [10, 9], label: 11.5 },
  arc: { label: 13, gap: 10 },
  zone: { color: '$accent', width: 1.6, dash: [10, 6], radius: 10, opacity: 0.7, label: 'text', labelAt: 'top-left', size: 13 },
  // VMs of a cluster card ("vms" on a group): band under the devices (default) or a tray per host ("vmStyle": "tray")
  vm: { chip: 20, font: 11.5, gap: 5, pad: 7, head: 15, cols: 2, minChip: 120, fill: '#26303B', stroke: '$edge', text: '$textSoft', accent: '$accent', accentText: '$bg', tint: '$accent', tintOpacity: 0.09, title: 'Virtual machines' },
};

// neutral fronts: brands without a released image (extern) get the one for their asset plus the brand name on the
// left, devices without brand use "look" (server, switch, storage) and show "text" there. Any other look that names a
// device type of engine/fronts.mjs (tape-library, backup-server, ups-2u, switch-2u …) gets the drawn front shared with
// rack and iso, height from its U (or "u"), text and brand name on a small plate
const FRONTS = {
  'front-1u': { fill: '#D9DCDF', panel: { bays: { rows: 1, cols: 10, x: 0.22, w: 0.72, y: 0.16, h: 0.68, color: '#2A2E35', led: '#3CC98A' } } },
  'front-2u': { fill: '#D9DCDF', panel: { bays: { rows: 2, cols: 6, x: 0.22, w: 0.72, y: 0.14, h: 0.72, color: '#2A2E35', led: '#3CC98A' } } },
  front: { fill: '#F7F8F8', panel: { leds: { n: 4, x: 0.3, y: 0.55, r: 0.07, gap: 0.24, color: '#3CC98A' }, ports: { groups: [4, 1], x: 0.58, y: 0.58, size: 0.36, color: '#3A3F46', notch: '#1C1F24', link: '#3CC98A' } } },
  server: { fill: { from: '#2C333C', to: '#1E242B' }, panel: { bays: { rows: 1, cols: 8, x: 0.24, w: 0.58, y: 0.18, h: 0.64, color: '#151A20', led: '#3CC98A' }, bar: { x: 0.88, w: 0.06, h: 0.16, color: '$accent', blur: 1 } } },
  storage: { fill: { from: '#2C333C', to: '#1E242B' }, panel: { bays: { rows: 2, cols: 6, x: 0.24, w: 0.58, y: 0.12, h: 0.76, color: '#151A20', led: '#3CC98A' }, bar: { x: 0.88, w: 0.06, h: 0.1, color: '$accent', blur: 1 } } },
  switch: { fill: { from: '#2C333C', to: '#1E242B' }, panel: { ports: { groups: [8, 8], x: 0.24, y: 0.55, size: 0.3, color: '#3A414B', notch: '#15181C', link: '#3CC98A' }, leds: { n: 2, x: 0.91, y: 0.5, r: 0.07, gap: 0.3, color: '#3CC98A' } } },
};

const PUFFS = [[-1.05, 0.12, 0.5], [-0.5, -0.22, 0.68], [0.3, -0.38, 0.82], [1.0, 0.0, 0.58], [0, 0.18, 0.55], [-0.55, 0.28, 0.42], [0.62, 0.3, 0.45]];
const NORM = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

export function build2d(scene, { candidate, audience, ids, geometry } = {}) {
  const u = scene.unit ?? 20;
  const th = theme(scene, { candidate });
  const iso = new Iso(th.tokens, { unit: u, root: ROOT });
  const own = typeof scene.style === 'string' ? component(scene.style, th).params : scene.style ?? {};
  const look = merge(merge(merge(merge(LOOK, has('diagram-2d') ? component('diagram-2d').params : {}),
    candidate?.kind === 'diagram-2d' ? candidate.params : {}), th.components['diagram-2d'] ?? {}), own);
  const ctx = brandContext(scene, { candidate, audience, th });
  iso.fronts = frontStyle(th, candidate);   // style of the drawn device fronts (shared with rack and iso)
  const types = th.links;   // hypermodern's table < design < scene "links"
  const fw = iso.fw;        // text width factor of the design's font
  const col = c => iso.col(c);
  const txt = (value, px, x, y, o = {}) => iso.textEl({ ...o, value, size: px / u, spacing: o.spacing && o.spacing / u }, x, y);
  // text shrunk to fit max px width (condensed font ~0.5 em per character, times the font's width factor)
  const fit = (value, px, max) => Math.min(px, max / (Math.max(String(value).length, 1) * 0.5 * fw));
  const shapes = {};   // id -> { x, y, w, h, shape } in px, for link anchors and glows
  // "geometry" (opt-in, exporters such as tools/vsdx.mjs): what was placed where, in px of the SVG, in drawing order
  const geo = geometry ? [] : null, rec = o => { if (geo) geo.push(o); return o; };
  let cards = 0;
  const put = (id, r) => { if (id) shapes[id] = r; iso.grow([r.x, r.y], 2); iso.grow([r.x + r.w, r.y + r.h], 2); return r; };
  const center = s => [s.x + s.w / 2, s.y + s.h / 2];
  // grid point -> px; a coordinate may name an element drawn before, e.g. [22, "pve2"] = level with pve2's centre
  const pos = at => at.map((v, i) => {
    if (typeof v !== 'string') return v * u;
    if (!shapes[v]) throw new Error(`2d: no element with id "${v}" (list it before the node that refers to it)`);
    return center(shapes[v])[i];
  });

  // ---------- device: brand front image, neutral panel or text, caption below ----------
  const role = d => d.asset ?? (drawnLook(d) ? DEVICES[d.look].photo : undefined) ?? 'front';   // drawn looks: the type's role
  const brandOf = d => typeof d.brand === 'string' ? [d.brand, role(d)] : [d.brand?.id, d.brand?.asset ?? role(d)];
  // the library entry behind a device's asset ("lib:…" directly or a brands.json role pointing into the library)
  const libOf = d => {
    const [id, asset] = brandOf(d), ref = isLib(asset) ? asset : ctx.brands[id]?.assets?.[asset];
    return isLib(ref) ? libItem(ref, ctx.library) : null;
  };
  function ratio(d) {
    if (d.ratio) return d.ratio;
    if (d.look === 'generic') return flatAspect(d.shape);   // generic component (engine/generic.mjs)
    const lib = d.brand && libOf(d);
    if (lib) return lib.aspect;
    const [id, asset] = brandOf(d), src = d.brand && ctx.brands[id]?.assets?.[asset];
    if (src) { const [iw, ih] = imageSize(path.resolve(ROOT, src)); return iw / ih; }   // own image (PNG, JPEG, WebP, SVG, crop)
    const dl = drawnLook(d);
    if (dl) return 10.8 / (d.u ?? DEVICES[dl].h);
    return 10.8 / (d.u ?? 1);   // 19" front: 482 mm wide, 44.45 mm per rack unit
  }
  // neutral front for a library image that may not be shown (extern): light 19" front with drive bays
  const libFront = lib => FRONTS[`front-${lib.u}u`] ?? { fill: '#D9DCDF', panel: { bays: { rows: Math.min(lib.u ?? 2, 4), cols: 6, x: 0.22, w: 0.72, y: 0.12, h: 0.76, color: '#2A2E35', led: '#3CC98A' } } };
  // look naming a device type with a drawn front (not one of the panel looks above)
  const drawnLook = d => (d.look && !FRONTS[d.look] && DEVICES[d.look] ? d.look : null);
  // drawn front of such a look, with a plate (brand name or text) where the type has one
  const drawn = (dl, w, h, value) => ({ fill: '#13171C', device: { type: dl, h: unitsOf(w, h), ...(value ? { badge: { text: { value, size: 0.34 * h / unitsOf(w, h) / u, fit: 0.85, color: '#E6EDF5', opacity: 0.9 } } } : {}) } });
  // short names of drawn looks; an unknown look is an error (it used to draw an empty grey front)
  const LOOK_ALIAS = { firewall: 'firewall-1u', ups: 'ups-2u', patch: 'patch-24', tape: 'tape-library', backup: 'backup-server', 'storage-1u': 'storage-2u' };
  function device(d, x, y, w, vms) {
    const gen = d.look === 'generic';   // generic component: its shape as a silhouette in its colour, no 19" front
    if (gen && d.shape != null && !SHAPES[d.shape]) throw new Error(`2d: device ${d.id != null ? `"${d.id}" ` : ''}has unknown "shape": "${d.shape}" (${Object.keys(SHAPES).join(', ')})`);
    if (d.look != null && !gen) {
      if (LOOK_ALIAS[d.look] && !FRONTS[d.look]) d = { ...d, look: LOOK_ALIAS[d.look] };
      if (!FRONTS[d.look] && !DEVICES[d.look]) {
        const looks = [...Object.keys(FRONTS), ...Object.keys(DEVICES)];
        throw new Error(`2d: device ${d.id != null ? `"${d.id}" ` : ''}has unknown "look": "${d.look}".${similar(d.look, looks)} Looks: ${looks.join(', ')}. ` +
          'No matching look (e.g. clients, phones, special hardware): do not borrow another device type; add an own image with asset add (docs/custom-images.md) and use it as "asset".');
      }
    }
    // "asset": "lib:<vendor>/<slug>" without "brand": the vendor of the library entry is the brand
    if (!d.brand && isLib(d.asset)) d = { ...d, brand: libItem(d.asset, ctx.library).vendor };
    const h = d.h ? d.h * u : w / ratio(d), D = look.device;
    let spec;
    if (gen) spec = { fill: 'none', svg: flatShape(iso, d, w, h) };
    else if (d.brand) {
      const [id, asset] = brandOf(d), lib = isLib(asset) ? libItem(asset, ctx.library) : null;
      // a brand id no register knows: its name as text on the neutral front, with a warning (never an abort)
      if (id != null && !ctx.brands[id] && !lib && !ctx.libVendors?.has(id)) unknownBrand(ctx, id);
      const dl = drawnLook(d), fb = dl ? drawn(dl, w, h, ctx.brands[id]?.name ?? id) : FRONTS[asset] ?? (lib ? libFront(lib) : FRONTS.server);
      const name = { value: ctx.brands[id]?.name ?? (lib ? id.charAt(0).toUpperCase() + id.slice(1) : undefined), x: 0.11, size: Math.min(h * 0.42, 13) / u, color: '#3A3F46', weight: 700 };
      spec = brandify({ fill: fb.fill, brand: { id, asset, pad: 0, fit: 'stretch', fallback: d.fallback ?? (dl ? fb : { ...fb, text: name }) } }, ctx);
    } else if (drawnLook(d)) spec = drawn(drawnLook(d), w, h, d.text);
    else spec = { ...FRONTS[d.look ?? 'server'], ...(d.text ? { text: { value: d.text, x: 0.12, size: Math.min(h * 0.42, 13) / u, color: '#E6EDF5', weight: 700 } } : {}) };
    const front = iso.face([x, y], [1, 0], [0, 1], w, h, spec);
    let out = front + (gen ? '' :
      `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" fill="none" stroke="#000" stroke-opacity="0.55"/>`);
    const cap = d.label != null || d.sub != null;
    let capH = cap ? D.capH : 0;
    if (cap && D.style === 'box') {
      // caption box under the front: name (bold) and second line, centred
      const gap = D.boxGap ?? 3, lh = D.caption * 1.3, sh = d.sub != null ? D.sub * 1.3 : 0, bh = lh + sh + 6, by = y + h + gap;
      out += `<rect x="${f2(x)}" y="${f2(by)}" width="${f2(w)}" height="${f2(bh)}" fill="${col(D.boxFill ?? '$accentSoft')}" stroke="${col(D.boxStroke ?? '$edge')}" stroke-opacity="${D.boxStrokeOpacity ?? 0.45}" stroke-width="0.8"/>`;
      if (d.label != null) out += txt(d.label, fit(d.label, D.caption, w - 8), x + w / 2, by + 3 + lh / 2, { color: '$text', weight: 700 });
      if (d.sub != null) out += txt(d.sub, fit(d.sub, D.sub, w - 8), x + w / 2, by + 3 + lh + sh / 2, { color: '$textSoft', weight: 400 });
      capH = gap + bh;
    } else {
      if (d.label != null) out += txt(d.label, D.caption, x, y + h + D.capH * 0.55, { anchor: 'start', color: '$textSoft', weight: 600 });
      if (d.sub != null) out += txt(d.sub, D.sub, x + w, y + h + D.capH * 0.55, { anchor: 'end', color: '$textMuted', weight: 500 });
    }
    // VMs on this host ("vmStyle": "tray" on the group): a tray of chips right under the caption
    let vmH = 0;
    if (vms?.length) { const t = vmTray(vms, x, y + h + capH, w); out += t.svg; vmH = t.h; }
    iso.add('object', 0, `<g>${out}</g>`);
    put(d.id, { x, y, w, h, shape: 'rect' });
    if (geo) rec({ kind: 'device', id: d.id, x, y, w, h, label: d.label, sub: d.sub, caption: D.style === 'box' ? 'box' : 'line', capH, front,
      ...(gen ? { generic: { shape: SHAPES[d.shape] ? d.shape : 'box', color: col(d.color ?? '#8A94A3'), icon: d.icon } } : {}),
      fill: col(typeof spec.fill === 'object' ? spec.fill?.to ?? spec.fill?.from ?? '#1E242B' : spec.fill ?? '#1E242B'),
      text: { color: col('$textSoft'), sub: col('$textMuted'), size: D.caption, subSize: D.sub, boxFill: col(D.boxFill ?? '$accentSoft'), boxStroke: col(D.boxStroke ?? '$edge'), boxText: col('$text') } });
    return h + capH + vmH;
  }

  // ---------- VMs ("vms" on a group): rounded chips with the VM name, accent for highlighted VMs ----------
  const vmOf = v => (typeof v === 'string' ? { label: v } : v);
  function vmChip(vm, x, y, w) {
    const V = look.vm, v = vmOf(vm), acc = v.accent ? col(v.accent === true ? V.accent : v.accent) : null, h = V.chip;
    return `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(h * 0.28)}" fill="${acc ?? col(V.fill)}"` +
      (acc ? '' : ` stroke="${col(V.stroke)}" stroke-opacity="0.22"`) + '/>' +
      `<rect x="${f2(x + 6)}" y="${f2(y + h / 2 - 3.5)}" width="7" height="7" rx="1.5" fill="none" stroke="${acc ? col(V.accentText) : col('$textMuted')}" stroke-width="1.2" opacity="0.8"/>` +
      txt(v.label, fit(v.label, V.font, w - 24), x + 17, y + h / 2, { anchor: 'start', color: acc ? V.accentText : V.text, weight: acc ? 700 : 600 });
  }
  // "vmStyle": "tray": the VMs of one host in a small dashed tray under its front, chips in "cols" columns
  function vmTray(vms, x, y, w) {
    const V = look.vm, cols = Math.min(V.cols, vms.length), top = y + V.gap, cw = (w - 2 * V.pad - (cols - 1) * V.gap) / cols;
    const rows = Math.ceil(vms.length / cols), th = V.head + V.pad + rows * V.chip + (rows - 1) * V.gap;
    let svg = `<rect x="${f2(x)}" y="${f2(top)}" width="${f2(w)}" height="${f2(th)}" rx="6" fill="${col(V.tint)}" fill-opacity="${f2(V.tintOpacity * 0.8)}" stroke="${col(V.tint)}" stroke-opacity="0.45" stroke-dasharray="4 3"/>` +
      txt(`VMs · ${vms.length}`, 9.5, x + V.pad, top + V.head / 2 + 2, { anchor: 'start', color: '$textMuted', weight: 600, spacing: 0.6 });
    vms.forEach((vm, i) => { svg += vmChip(vm, x + V.pad + (i % cols) * (cw + V.gap), top + V.head + Math.floor(i / cols) * (V.chip + V.gap), cw); });
    return { svg, h: V.gap + th };
  }
  // VMs of a group; an "on" that names no device of the group is an error
  function vmList(g, devs) {
    const vms = g.vms.map(vmOf), ids = devs.map(d => d.id), name = g.id ?? g.title;
    for (const v of vms) if (v.on != null && !ids.includes(v.on)) throw new Error(`2d: VM "${v.label}" in group "${name}": "on" must name a device of the group (${ids.join(', ')})`);
    if (vms.some(v => v.on != null) && vms.some(v => v.on == null)) throw new Error(`2d: group "${name}": give every VM an "on" (its host) or none (VMs of the cluster)`);
    if (g.vmStyle != null && !['band', 'tray'].includes(g.vmStyle)) throw new Error(`2d: group "${name}": "vmStyle" is band (default) or tray, not "${g.vmStyle}"`);
    if (g.vmStyle === 'tray' && vms.some(v => v.on == null)) throw new Error(`2d: group "${name}": "vmStyle": "tray" needs "on": "<device id>" on every VM`);
    return vms;
  }
  // default: one VM band across the card under the devices. With "on" per VM a column per host, aligned under its
  // front (row layout); without "on" the VMs belong to the cluster and fill the band as a grid of chips
  function vmBand(g, vms, devs, x, y, w) {
    const V = look.vm, c = col(V.tint), top = y + 12, head = 22;
    let svg = '', bh;
    if (vms.some(v => v.on != null)) {
      const cols = devs.map(d => ({ s: shapes[d.id], vms: vms.filter(v => v.on === d.id) }));
      const rows = Math.max(1, ...cols.map(k => k.vms.length));
      bh = head + rows * V.chip + (rows - 1) * V.gap + V.pad;
      cols.forEach((k, i) => {
        const next = cols[i + 1]?.s;
        if (next && Math.abs(next.y - k.s.y) < 1) { const mx = (k.s.x + k.s.w + next.x) / 2; svg += `<line x1="${f2(mx)}" y1="${f2(top + 6)}" x2="${f2(mx)}" y2="${f2(top + bh - 6)}" stroke="${c}" stroke-opacity="0.5" stroke-dasharray="3 4"/>`; }
        // small tick at the top of the column: it belongs to the host above
        svg += `<path d="M${f2(k.s.x + k.s.w / 2 - 5)},${f2(top)} L${f2(k.s.x + k.s.w / 2)},${f2(top + 5)} L${f2(k.s.x + k.s.w / 2 + 5)},${f2(top)}" fill="${c}" opacity="0.8"/>`;
        k.vms.forEach((v, r) => { svg += vmChip(v, k.s.x + 4, top + head + r * (V.chip + V.gap), k.s.w - 8); });
      });
    } else {
      // as many chips per row as fit, rows filled evenly (6 VMs in 5 places: 2 rows of 3)
      const inner = w - 2 * V.pad, n = vms.length, most = Math.max(1, Math.min(n, Math.floor((inner + V.gap) / (V.minChip + V.gap))));
      const rows = Math.ceil(n / most), cols = Math.ceil(n / rows), cw = (inner - (cols - 1) * V.gap) / cols;
      bh = head + rows * V.chip + (rows - 1) * V.gap + V.pad;
      vms.forEach((v, i) => { svg += vmChip(v, x + V.pad + (i % cols) * (cw + V.gap), top + head + Math.floor(i / cols) * (V.chip + V.gap), cw); });
    }
    const title = g.vmTitle ?? `${V.title} · ${vms.length}`;
    svg = `<rect x="${f2(x)}" y="${f2(top)}" width="${f2(w)}" height="${f2(bh)}" rx="7" fill="${c}" fill-opacity="${V.tintOpacity}" stroke="${c}" stroke-opacity="0.55"/>` +
      txt(String(title).toUpperCase(), 10, x + V.pad + 2, top + head / 2 + 1, { anchor: 'start', color: c, weight: 700, spacing: 1.1 }) + svg;
    iso.add('object', 0, `<g>${svg}</g>`);
    return 12 + bh;
  }

  // ---------- group container: title, subtitle, accent colour, devices stacked inside ----------
  function group(g) {
    const G = look.group, [gx, gy] = pos(g.at), w = g.size[0] * u, c = col(g.color ?? '$accent');
    const head = g.title ? (g.sub ? G.head : G.head * 0.72) : 0, bottom = G.style === 'classic' && G.titleAt === 'bottom';
    let y = gy + (bottom ? 0 : head) + G.pad;
    const devs = g.devices ?? [], g0 = geo?.length, cardNo = geo ? ++cards : 0;   // cardNo / card: which devices are on which card (geometry)
    // VMs of the cluster (only with "vms"): band under the devices (default) or a tray per host ("vmStyle": "tray")
    const vms = Array.isArray(g.vms) && g.vms.length ? vmList(g, devs) : null, tray = vms && g.vmStyle === 'tray';
    const trayOf = d => (tray ? vms.filter(v => v.on === d.id) : null);
    if (g.layout === 'row') {
      // devices side by side, centred, "gap" grid units apart (default 3 x the stacking gap)
      const gap = g.gap != null ? g.gap * u : 3 * G.gap, n = devs.length;
      const ws = devs.map(d => (d.w ? d.w * u : (w - 2 * G.pad - gap * (n - 1)) / n));
      let x = gx + (w - ws.reduce((a, b) => a + b, 0) - gap * (n - 1)) / 2, hmax = 0;
      devs.forEach((d, i) => { hmax = Math.max(hmax, device(d, x, y, ws[i], trayOf(d))); x += ws[i] + gap; });
      y += hmax;
    } else devs.forEach((d, i) => {
      const dw = d.w ? d.w * u : w - 2 * G.pad;
      y += device(d, gx + (w - dw) / 2, y, dw, trayOf(d)) + (i < g.devices.length - 1 ? G.gap : 0);
    });
    if (geo) for (const o of geo.slice(g0)) o.card = cardNo;
    if (vms && !tray) y += vmBand(g, vms, devs, gx + G.pad, y, w - 2 * G.pad);
    const h = g.size[1] ? g.size[1] * u : y + G.pad + (bottom ? head : 0) - gy, r = G.radius;
    const box = `x="${f2(gx)}" y="${f2(gy)}" width="${f2(w)}" height="${f2(h)}" rx="${r}"`;
    let out = '';
    if (G.style === 'classic') {
      // pastel box with a thin border; title top left or centred at the bottom
      const fill = g.fill ? col(g.fill) : color.mix(c, '#ffffff', G.pastel ?? 0.82), stroke = col(g.stroke ?? G.stroke ?? color.shade(c, -0.25));
      out += `<rect ${box} fill="${fill}" stroke="${stroke}" stroke-width="${G.line ?? 1}"/>`;
      if (g.title) {
        const tc = G.titleColor ?? '$text', sc = G.subColor ?? '$textSoft';
        if (bottom) {
          const ty = gy + h - head / 2 - (g.sub ? G.sub * 0.6 : 0);
          out += txt(g.title, fit(g.title, G.title, w - 2 * G.pad), gx + w / 2, ty, { color: tc, weight: 700 });
          if (g.sub) out += txt(g.sub, fit(g.sub, G.sub, w - 2 * G.pad), gx + w / 2, ty + G.title * 0.55 + G.sub * 0.7, { color: sc, weight: 400 });
        } else {
          const ty = gy + (g.sub ? head * 0.38 : head * 0.55);
          out += txt(g.title, fit(g.title, G.title, w - 2 * G.pad), gx + G.pad, ty, { anchor: 'start', color: tc, weight: 700 });
          if (g.sub) out += txt(g.sub, fit(g.sub, G.sub, w - 2 * G.pad), gx + G.pad, ty + G.title * 0.55 + G.sub * 0.7, { anchor: 'start', color: sc, weight: 400 });
        }
      }
      iso.add('floor', 0, `<g>${out}</g>`);
      put(g.id, { x: gx, y: gy, w, h, shape: 'rect' });
      if (geo) rec({ kind: 'group', cardNo, id: g.id, x: gx, y: gy, w, h, style: 'classic', title: g.title, sub: g.sub, fill, stroke, color: c, radius: r, head, pad: G.pad, titleAt: bottom ? 'bottom' : 'top',
        titleSize: G.title, subSize: G.sub, titleColor: col(G.titleColor ?? '$text'), subColor: col(G.subColor ?? '$textSoft') });
      return;
    }
    const clip = iso.id('cp');
    iso.defs.push(`<clipPath id="${clip}"><rect x="${f2(gx)}" y="${f2(gy)}" width="${f2(w)}" height="${f2(h)}" rx="${r}"/></clipPath>`);
    if (G.style === 'glass') {
      out += `<rect ${box} fill="${color.mix(c, col('$bg'), 0.93)}" fill-opacity="0.92" stroke="${c}" stroke-opacity="0.85" stroke-width="1.4"/>`;
      if (head) out += `<line x1="${f2(gx + G.pad)}" y1="${f2(gy + head)}" x2="${f2(gx + w - G.pad)}" y2="${f2(gy + head)}" stroke="${c}" stroke-opacity="0.3"/>`;
    } else {
      out += `<rect ${box} fill="${col(G.fill)}" stroke="${col(G.edgeColor ?? '$edge')}" stroke-opacity="${G.edge}"/>` +
        `<g clip-path="url(#${clip})">${head ? `<rect x="${f2(gx)}" y="${f2(gy)}" width="${f2(w)}" height="${f2(head)}" fill="${c}" opacity="${G.tint}"/>` : ''}` +
        `<rect x="${f2(gx)}" y="${f2(gy)}" width="${f2(w)}" height="${G.strip}" fill="${c}"/></g>`;
    }
    let head_ = '';
    if (g.title) {
      const title = G.upper ? g.title.toUpperCase() : g.title, ty = gy + (g.sub ? head * 0.4 : head * 0.55) + (G.style === 'glass' ? 0 : G.strip / 2);
      head_ += txt(title, G.title, gx + G.pad, ty, { anchor: 'start', color: G.style === 'glass' ? c : G.titleColor ?? '$text', weight: 700, spacing: G.upper ? 1.2 : 0 });
      if (g.sub) head_ += txt(g.sub, G.sub, gx + G.pad, ty + G.title * 0.55 + G.sub * 0.75, { anchor: 'start', color: G.subColor ?? '$textMuted', weight: 500 });
    }
    if (G.titleOver && head_) {
      // title above the connectors, with a halo in the head colour, so cables entering from above stay behind it
      const halo = color.mix(col(G.fill), c, G.style === 'glass' ? 0 : G.tint);
      iso.add('overlay', 0, `<g stroke="${halo}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${head_}</g>`);
    } else out += head_;
    iso.add('floor', 0, `<g>${out}</g>`);
    put(g.id, { x: gx, y: gy, w, h, shape: 'rect' });
    if (geo) {
      const glass = G.style === 'glass';
      rec({ kind: 'group', cardNo, id: g.id, x: gx, y: gy, w, h, style: glass ? 'glass' : 'card', title: G.upper && g.title ? g.title.toUpperCase() : g.title, sub: g.sub, color: c, radius: r, head,
        strip: glass ? 0 : G.strip, tint: G.tint, pad: G.pad, titleAt: 'top', fill: glass ? color.mix(c, col('$bg'), 0.93) : col(G.fill), stroke: glass ? c : col(G.edgeColor ?? '$edge'),
        strokeOpacity: glass ? 0.85 : G.edge, titleSize: G.title, subSize: G.sub, titleColor: glass ? c : col(G.titleColor ?? '$text'), subColor: col(G.subColor ?? '$textMuted') });
    }
  }

  // ---------- hub: round network node (LAN, SAN, ...) or a flat switch ----------
  function hub(n) {
    const [cx, cy] = pos(n.at), r = (n.r ?? 2.5) * u, c = col(n.color ?? '$accent'), H = look.hub;
    if (H.style === 'switch') {
      // flat switch front (two rows of ports, LEDs), name in a small box above, second line below
      const W = 2 * r * (H.wide ?? 1.5), Hh = r * (H.tall ?? 0.6), x = cx - W / 2, y = cy - Hh / 2, k = Hh / 2;
      let out = `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(W)}" height="${f2(Hh)}" rx="2" fill="${col(H.body ?? '#4A525C')}" stroke="#000" stroke-opacity="0.6"/>` +
        `<rect x="${f2(x + 2)}" y="${f2(y + 2)}" width="${f2(W - 4)}" height="${f2(Hh * 0.18)}" fill="#ffffff" opacity="0.12"/>`;
      const px0 = x + W * 0.16, pw = (W * 0.7) / 12, ph = k * 0.5;
      for (let row = 0; row < 2; row++) for (let i = 0; i < 12; i++) {
        const px = px0 + i * pw + Math.floor(i / 6) * pw * 0.4, py = y + Hh * 0.22 + row * (ph + k * 0.18);
        out += `<rect x="${f2(px)}" y="${f2(py)}" width="${f2(pw * 0.78)}" height="${f2(ph)}" fill="#1A1E23"/>`;
        if ((i * 7 + row * 3) % 5) out += `<rect x="${f2(px)}" y="${f2(py - 1.4)}" width="${f2(pw * 0.3)}" height="1" fill="#3CC98A"/>`;
      }
      for (let i = 0; i < 2; i++) out += `<circle cx="${f2(x + W * 0.07 + i * k * 0.5)}" cy="${f2(cy)}" r="${f2(k * 0.12)}" fill="#3CC98A"/>`;
      if (n.title || n.sub) {
        // label box above the switch: name, second line below it (the cables leave at the bottom)
        const fs_ = H.size * 0.62, fs2 = H.size * 0.5, len = Math.max(String(n.title ?? '').length * fs_, String(n.sub ?? '').length * fs2);
        const tw = len * 0.5 * fw + fs_ * 1.4, bh = fs_ * 1.5 + (n.sub ? fs2 * 1.3 : 0), by = y - bh - 4;
        out += `<rect x="${f2(cx - tw / 2)}" y="${f2(by)}" width="${f2(tw)}" height="${f2(bh)}" fill="${col(H.labelFill ?? color.mix(c, '#ffffff', 0.78))}" stroke="${c}" stroke-width="0.8"/>`;
        if (n.title) out += txt(n.title, fs_, cx, by + fs_ * 0.8, { color: '$text', weight: 700 });
        if (n.sub) out += txt(n.sub, fs2, cx, by + bh - fs2 * 0.85, { color: '$textSoft', weight: 400 });
        iso.grow([cx - tw / 2, by], 2); iso.grow([cx + tw / 2, by], 2);
      }
      iso.add('object', 0, `<g>${out}</g>`);
      put(n.id, { x, y, w: W, h: Hh, shape: 'rect' });
      if (geo) rec({ kind: 'hub', style: 'switch', id: n.id, x, y, w: W, h: Hh, title: n.title, sub: n.sub, color: c, fill: col(H.body ?? '#4A525C'), size: H.size,
        labelFill: col(H.labelFill ?? color.mix(c, '#ffffff', 0.78)), textColor: col('$text'), subColor: col('$textSoft') });
      return;
    }
    let out;
    if (H.style === 'ring') {
      out = `<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(r + 6)}" fill="none" stroke="${c}" stroke-opacity="0.25"/>` +
        `<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(r)}" fill="${col(H.fill ?? '$surfaceAlt')}" stroke="${c}" stroke-width="${H.ring}"/>`;
    } else {
      out = `<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(r)}" fill="${iso.paint({ from: color.shade(c, -0.25), to: color.shade(c, -0.7), dir: 'diag' })}" stroke="${color.shade(c, 0.3)}" stroke-width="${H.ring}"/>`;
    }
    const tc = H.style === 'ring' ? c : '#ffffff', dy = n.sub ? -H.size * 0.3 : 0;
    out += txt(n.title ?? '', H.size, cx, cy + dy, { color: tc, weight: 700, spacing: 1 });
    if (n.sub) out += txt(n.sub, H.size * 0.5, cx, cy + H.size * 0.55, { color: H.style === 'ring' ? '$textMuted' : '#E6EDF5', weight: 500 });
    iso.add('object', 0, `<g>${out}</g>`);
    put(n.id, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, shape: 'circle' });
    if (geo) rec({ kind: 'hub', style: H.style, id: n.id, x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, title: n.title, sub: n.sub, color: c, ring: H.ring, size: H.size,
      fill: H.style === 'ring' ? col(H.fill ?? '$surfaceAlt') : color.shade(c, -0.45), stroke: H.style === 'ring' ? c : color.shade(c, 0.3), textColor: col(tc), subColor: col(H.style === 'ring' ? '$textMuted' : '#E6EDF5') });
  }

  // ---------- cloud: Internet / WAN / S3, same puffs as the iso cloud, flat ----------
  function cloud(n) {
    const [cx, cy] = pos(n.at), k = (n.size ?? 8) * u / 3.1, c = col(n.color ?? '$accent'), K = look.cloud;
    const shape = `${PUFFS.map(([px, py, pr]) => `<circle cx="${f2(px * k)}" cy="${f2(py * k)}" r="${f2(pr * k)}"/>`).join('')}` +
      `<rect x="${f2(-1.05 * k)}" y="${f2(0.05 * k)}" width="${f2(2.1 * k)}" height="${f2(0.55 * k)}" rx="${f2(0.27 * k)}"/>`;
    const out = `<g fill="${col(K.fill)}" opacity="${K.fillOpacity}">${shape}</g><g filter="url(#${iso.outlineFilter(K.line ?? 1.6, c)})"><g fill="#000">${shape}</g></g>` +
      txt(n.title ?? '', K.size, 0, 0.12 * k, { weight: 700, spacing: 0.8 }) +
      (n.sub ? txt(n.sub, K.size * 0.7, 0, 0.12 * k + K.size, { color: '$textMuted', weight: 500 }) : '');
    iso.add('object', 0, `<g transform="translate(${f2(cx)} ${f2(cy)})">${out}</g>`);
    put(n.id, { x: cx - 1.5 * k, y: cy - 1.15 * k, w: 3 * k, h: 1.85 * k, shape: 'rect' });
    if (geo) rec({ kind: 'cloud', id: n.id, cx, cy, k, puffs: PUFFS, x: cx - 1.5 * k, y: cy - 1.15 * k, w: 3 * k, h: 1.85 * k, title: n.title, sub: n.sub, color: c, fill: col(K.fill),
      fillOpacity: K.fillOpacity, line: K.line ?? 1.6, size: K.size, textColor: col('$text'), subColor: col('$textMuted') });
  }

  // ---------- zone: dashed area for a room, site or fire section, label as text or in a box ----------
  function zone(n) {
    const Z = look.zone, [x, y] = pos(n.at), w = n.size[0] * u, h = n.size[1] * u, c = col(n.color ?? Z.color);
    let out = `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="${Z.radius}" fill="${n.fill || Z.fill ? col(n.fill ?? Z.fill) : 'none'}"` +
      ` fill-opacity="${Z.fillOpacity ?? 1}" stroke="${c}" stroke-width="${Z.width}" stroke-dasharray="${Z.dash.join(' ')}" opacity="${Z.opacity}"/>`;
    if (n.title) {
      const fs_ = Z.size, at = n.labelAt ?? Z.labelAt, left = at.endsWith('left'), top = at.startsWith('top');
      if (Z.label === 'box') {
        const tw = String(n.title).length * fs_ * 0.5 * fw + fs_ * 1.8, bh = fs_ * 1.7, inset = Z.inset ?? 12;
        const bx = left ? x + inset : x + w - inset - tw, by = top ? y + inset : y + h - inset - bh;
        occupy(iso, { x: bx, y: by, w: tw, h: bh });   // marks keep clear of the title (engine/marks.mjs)
        out += `<rect x="${f2(bx)}" y="${f2(by)}" width="${f2(tw)}" height="${f2(bh)}" fill="${col(Z.labelFill ?? '#F8CBAD')}" stroke="${col(Z.labelStroke ?? c)}" stroke-width="0.8"/>` +
          txt(n.title, fs_, bx + tw / 2, by + bh / 2, { color: Z.labelColor ?? '$text', weight: 700 });
      } else {
        const tx = left ? x + 14 : x + w - 14, ty = top ? y + fs_ * 1.2 : y + h - fs_ * 1.2, tl = String(n.title).length * fs_ * 0.6 * fw + String(n.title).length * 1.2;
        occupy(iso, { x: left ? tx : tx - tl, y: ty - fs_ * 0.7, w: tl, h: fs_ * 1.4 });   // marks keep clear of the title (engine/marks.mjs)
        out += txt(Z.upper === false ? n.title : String(n.title).toUpperCase(), fs_, tx, ty, { anchor: left ? 'start' : 'end', color: Z.labelColor ?? c, weight: 700, spacing: 1.2 });
      }
    }
    iso.add('floor', -1, `<g>${out}</g>`);
    put(n.id, { x, y, w, h, shape: 'rect' });
    if (geo) {
      rec({ kind: 'zone', id: n.id, x, y, w, h, title: n.title == null ? undefined : Z.label !== 'box' && Z.upper !== false ? String(n.title).toUpperCase() : n.title, label: Z.label,
        labelAt: n.labelAt ?? Z.labelAt, color: c, width: Z.width, dash: Z.dash, radius: Z.radius, opacity: Z.opacity, fill: n.fill || Z.fill ? col(n.fill ?? Z.fill) : null,
        fillOpacity: Z.fillOpacity ?? 1, size: Z.size, labelColor: col(Z.labelColor ?? (Z.label === 'box' ? '$text' : c)), labelFill: col(Z.labelFill ?? '#F8CBAD'), labelStroke: col(Z.labelStroke ?? c) });
    }
  }

  // ---------- connector: orthogonal route between element anchors or via waypoints ----------
  const parse = e => Array.isArray(e) ? { pt: pos(e) }
    : typeof e === 'string' ? (([id, side, at]) => ({ id, side: side || undefined, at: at == null ? undefined : +at }))(e.split(':')) : { ...e };
  // the side facing p: the axis on which p lies further outside the element
  const sideTo = (s, p) => {
    const gx = Math.max(s.x - p[0], p[0] - s.x - s.w), gy = Math.max(s.y - p[1], p[1] - s.y - s.h);
    return gx >= gy ? (p[0] > s.x + s.w / 2 ? 'right' : 'left') : (p[1] > s.y + s.h / 2 ? 'bottom' : 'top');
  };
  const onSide = (s, side, t = 0.5) => {
    const [cx, cy] = center(s), n = NORM[side];
    if (s.shape === 'circle') {
      const r = s.w / 2, o = (t - 0.5) * 1.4 * r, d = Math.sqrt(r * r - o * o);
      return n[0] ? [cx + n[0] * d, cy + o] : [cx + o, cy + n[1] * d];
    }
    return n[0] ? [n[0] > 0 ? s.x + s.w : s.x, s.y + s.h * t] : [s.x + s.w * t, n[1] > 0 ? s.y + s.h : s.y];
  };
  // the anchor that makes a straight line to p, if p lies within the side (not too close to its ends)
  const align = (E, p) => {
    if (!E.s || E.at != null || !p) return;
    const k = NORM[E.side][0] ? 1 : 0, [c] = [center(E.s)[k]];
    const t = E.s.shape === 'circle' ? (p[k] - c) / (0.7 * E.s.w) + 0.5 : (p[k] - (k ? E.s.y : E.s.x)) / (k ? E.s.h : E.s.w);
    if (t >= 0.15 && t <= 0.85) E.at = t;
  };
  // rounded path through points; radius(i) = corner radius wanted at point i
  const rounded = (pts, radius) => {
    let d = `M${f2(pts[0][0])},${f2(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, e] = [pts[i - 1], pts[i], pts[i + 1]], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(e[0] - b[0], e[1] - b[1]);
      const r = Math.min(radius(i, a, b, e), l1 / 2, l2 / 2);
      d += ` L${f2(b[0] + (a[0] - b[0]) / l1 * r)},${f2(b[1] + (a[1] - b[1]) / l1 * r)} Q${f2(b[0])},${f2(b[1])} ${f2(b[0] + (e[0] - b[0]) / l2 * r)},${f2(b[1] + (e[1] - b[1]) / l2 * r)}`;
    }
    return d + ` L${f2(pts.at(-1)[0])},${f2(pts.at(-1)[1])}`;
  };
  const used = [];
  const K = look.link;
  // ports: "spread" (look.link.spread, or "spread" on an element) gives every connector without an explicit
  // fraction its own anchor where several meet on one side of one element; free middle runs that would lie on top
  // of each other are then pushed apart ("laneGap"). Off by default, so existing pictures stay as they are.
  const spreadOf = {}, capOf = {}, kindOf_ = {};
  for (const n of scene.nodes) for (const e of [n, ...(n.devices ?? [])]) {
    if (e.id) kindOf_[e.id] = e === n ? n.kind : 'device';
    if (e.id && e.spread != null) spreadOf[e.id] = e.spread;
    // caption under a device front (same sizes as device()), port labels at its bottom edge go below it
    if (e.id && (n.kind === 'device' || e !== n) && (e.label != null || e.sub != null)) {
      const D = look.device;
      capOf[e.id] = D.style === 'box' ? (D.boxGap ?? 3) + D.caption * 1.3 + (e.sub != null ? D.sub * 1.3 : 0) + 6 : D.capH;
    }
  }
  const spreads = E => E.s && E.at == null && (spreadOf[E.id] ?? K.spread ?? false);
  // step 1: endpoints and sides
  function resolve(L) {
    const A = parse(L.from), B = parse(L.to), via = (L.via ?? []).map(pos);
    for (const E of [A, B]) if (E.id && !(E.s = shapes[E.id])) throw new Error(`link: no element with id "${E.id}"`);
    const ref = E => E.pt ?? center(E.s);
    if (A.s) A.side ??= sideTo(A.s, via[0] ?? ref(B));
    if (B.s) B.side ??= sideTo(B.s, via.at(-1) ?? ref(A));
    return { L, A, B, via };
  }
  // step 2 (ports): connectors on the same side of the same element get evenly spaced anchors, ordered along the
  // side by where their other end lies (via point, explicit anchor or centre), so they do not cross on the way out
  // A connector whose other end lies level with the side keeps its straight line; the others share the rest evenly.
  function spreadPorts(R) {
    const groups = new Map();
    R.forEach((r, i) => [[r.A, r.B, r.via[0]], [r.B, r.A, r.via.at(-1)]].forEach(([E, O, v]) => {
      if (!spreads(E) || r.L.spread === false) return;
      const key = `${E.id}:${E.side}`, other = v ?? O.pt ?? (O.at != null ? onSide(O.s, O.side, O.at) : center(O.s));
      const opposite = v || !O.s || (NORM[E.side][0] === -NORM[O.side][0] && NORM[E.side][1] === -NORM[O.side][1]);
      const probe = { s: E.s, side: E.side };
      if (opposite) align(probe, other);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ E, k: NORM[E.side][0] ? other[1] : other[0], i, straight: probe.at });
    }));
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.sort((a, b) => a.k - b.k || a.i - b.i);
      // t range: the whole side, on a circle a little more (up to 0.9 r off the axis, onSide maps t to 1.4 r)
      const s = g[0].E.s, round = s.shape === 'circle', len = round ? 0.7 * s.w : NORM[g[0].E.side][0] ? s.h : s.w;
      const [t0, t1] = round ? [-0.15, 1.15] : [0, 1], min = Math.min((K.portGap ?? 10) / len, (t1 - t0) / (g.length + 1));
      // straight ones (in order, at least "portGap" apart) stay; runs of the others are spread evenly between them
      let fixed = [];
      for (const [j, e] of g.entries()) if (e.straight != null && (!fixed.length || e.straight - g[fixed.at(-1)].straight >= min * (j - fixed.at(-1)))) fixed.push(j);
      const place = () => {
        const t = g.map((e, j) => (fixed.includes(j) ? e.straight : null));
        for (let a = -1; a < g.length;) {
          const b = fixed.find(j => j > a) ?? g.length, lo = a < 0 ? t0 : t[a], hi = b < g.length ? t[b] : t1;
          for (let j = a + 1; j < b; j++) t[j] = lo + (hi - lo) * (j - a) / (b - a);
          a = b;
        }
        return t.every((v, j) => !j || v - t[j - 1] >= min - 1e-9) ? t : null;
      };
      let t = place();
      if (!t) { fixed = []; t = place(); }
      g.forEach(({ E }, j) => { E.at = t[j]; E.spread = true; });
    }
  }
  // step 3: straight lines where possible, then the orthogonal route
  function route(r) {
    const { L, A, B, via } = r;
    const ref = E => E.pt ?? center(E.s), at = E => (E.spread ? onSide(E.s, E.side, E.at) : ref(E));
    if (via.length) { align(A, via[0]); align(B, via.at(-1)); }
    else if (!A.s || !B.s || (NORM[A.side][0] === -NORM[B.side][0] && NORM[A.side][1] === -NORM[B.side][1])) {
      align(A, at(B)); if (A.at == null || A.spread) align(B, at(A));
    }
    const axis = E => E.s ? (NORM[E.side][0] ? 'h' : 'v') : null;
    const pa = A.pt ?? onSide(A.s, A.side, A.at), pb = B.pt ?? onSide(B.s, B.side, B.at), mid = L.mid ?? 0.5;
    // orthogonal: L corners between points, a Z (split at "mid") where both ends leave on the same axis.
    // F: fixed points (ends, via); a run between two generated corners may be moved sideways (step 4)
    const P = [pa], F = [true], targets = [...via.map(p => ({ p, ax: null })), { p: pb, ax: axis(B) }];
    let ax = axis(A);
    targets.forEach(({ p: q, ax: want }) => {
      const p = P.at(-1), dx = q[0] - p[0], dy = q[1] - p[1];
      if (Math.abs(dx) < 0.5 || Math.abs(dy) < 0.5) { P.push(q); F.push(true); ax = Math.abs(dy) < 0.5 ? 'h' : 'v'; return; }
      ax ??= Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
      if (want === ax) { P.push(...(ax === 'h' ? [[p[0] + dx * mid, p[1]], [p[0] + dx * mid, q[1]]] : [[p[0], p[1] + dy * mid], [q[0], p[1] + dy * mid]])); F.push(L.mid != null, L.mid != null); }
      else { P.push(ax === 'h' ? [q[0], p[1]] : [p[0], q[1]]); F.push(false); ax = ax === 'h' ? 'v' : 'h'; }
      P.push(q); F.push(true);
    });
    const k1 = P.map((p, i) => i).filter(i => !i || Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) > 0.5);
    const keep = k1.filter((n, i, a) => {
      if (i === 0 || i === a.length - 1) return true;
      const [o, p, q] = [P[a[i - 1]], P[n], P[a[i + 1]]];
      return ((o[0] - p[0]) * (q[1] - p[1]) - (o[1] - p[1]) * (q[0] - p[0])) !== 0;
    });
    r.pts = keep.map(i => P[i]); r.fixed = keep.map(i => F[i]);
  }
  // step 4 (ports): free middle runs (between two generated corners) of different connectors that lie on top of
  // each other are spread "laneGap" px apart (plus the width of bonds), ordered so their legs do not cross
  function nudge(R) {
    const segs = [];
    R.forEach((r, li) => {
      const p = r.pts, w = r.L.bond > 1 ? (r.L.bond - 1) * (r.L.bondGap ?? K.bondGap ?? 5) : 0;
      for (let i = 1; i < p.length - 2; i++) {
        if (r.fixed[i] || r.fixed[i + 1]) continue;
        const h = Math.abs(p[i][1] - p[i + 1][1]) < 0.5, c = h ? 1 : 0, e = h ? 0 : 1;   // c: moving axis, e: extent axis
        const m = Math.min(K.radius + 3, Math.abs(p[i - 1][c] - p[i + 2][c]) / 2), lo = Math.min(p[i - 1][c], p[i + 2][c]) + m, hi = Math.max(p[i - 1][c], p[i + 2][c]) - m;
        const ends = [[p[i][e], Math.sign(p[i - 1][c] - p[i][c])], [p[i + 1][e], Math.sign(p[i + 2][c] - p[i + 1][c])]].sort((a, b) => a[0] - b[0]);
        segs.push({ r, i, li, h, c, at: p[i][c], e0: ends[0][0], e1: ends[1][0], ends, lo, hi, w });
      }
    });
    const gap = K.laneGap ?? 8, sep = (a, b) => gap + (a.w + b.w) / 2;
    const clash = (a, b) => a.li !== b.li && a.h === b.h && Math.abs(a.at - b.at) < sep(a, b) - 0.01 && Math.min(a.e1, b.e1) - Math.max(a.e0, b.e0) > -1;
    // a before b (smaller coordinate) when the legs at the ends of one, inside the span of the other, point away
    const order = (a, b) => {
      const inside = (x, s) => x > s.e0 + 0.5 && x < s.e1 - 0.5;
      let v = 0;
      for (const [x, d] of b.ends) if (inside(x, a)) v += d > 0 ? 1 : -1;
      for (const [x, d] of a.ends) if (inside(x, b)) v += d > 0 ? -1 : 1;
      return v ? -v : a.at - b.at || a.li - b.li;
    };
    for (let pass = 0; pass < 3; pass++) {
      const seen = new Set();
      let moved = false;
      for (const s of segs) {
        if (seen.has(s)) continue;
        const cl = [s];
        seen.add(s);
        for (let j = 0; j < cl.length; j++) for (const t of segs) if (!seen.has(t) && clash(cl[j], t)) { seen.add(t); cl.push(t); }
        if (cl.length < 2) continue;
        const sorted = [];
        for (const t of cl) { let k = sorted.length; while (k > 0 && order(t, sorted[k - 1]) < 0) k--; sorted.splice(k, 0, t); }
        const offs = [0];
        for (let k = 1; k < sorted.length; k++) offs.push(offs[k - 1] + sep(sorted[k - 1], sorted[k]));
        const c0 = cl.reduce((a, t) => a + t.at, 0) / cl.length - offs.at(-1) / 2;
        sorted.forEach((t, k) => {
          const v = Math.max(t.lo, Math.min(t.hi, c0 + offs[k]));
          if (t.lo > t.hi || Math.abs(v - t.at) < 0.01) return;
          t.at = v; t.r.pts[t.i][t.c] = v; t.r.pts[t.i + 1][t.c] = v; moved = true;
        });
      }
      if (!moved) break;
    }
  }
  // port label and marker at a connector end on an element: "fromPort" / "toPort", marker from look.link.port
  function port(E, p, text, c, span = 0) {
    // no port squares on clouds and zones (no physical port there)
    const P = K.port ?? {}, n = NORM[E.side], s = P.marker === 'square' && !/^(cloud|zone)$/.test(kindOf_[E.id]) ? P.size ?? 6 : 0;
    let o = '';
    if (s) {
      // square on the edge, centred on the anchor; a bond gets one long marker across its cables
      const [w, h] = n[0] ? [s, s + span] : [s + span, s];
      o += `<rect x="${f2(p[0] - w / 2)}" y="${f2(p[1] - h / 2)}" width="${f2(w)}" height="${f2(h)}" fill="${col(P.fill ?? c)}" stroke="${col(P.stroke ?? '$bg')}" stroke-width="${P.strokeWidth ?? 1}"/>`;
    }
    if (text != null && text !== '') {
      const fs_ = P.label ?? 9, d = s / 2 + (P.offset ?? 4) + (E.side === 'bottom' ? capOf[E.id] ?? 0 : 0), halo = { stroke: col(P.halo ?? '$bg') };
      // beside the line just outside the edge: above a horizontal line, right of a vertical one
      const [x, y, anchor] = n[0] ? [p[0] + n[0] * d, p[1] - fs_ * 0.75 - span / 2, n[0] > 0 ? 'start' : 'end'] : [p[0] + fs_ * 0.35 + (s + span) / 2, p[1] + n[1] * (d + fs_ * 0.45), 'start'];
      o += `<g stroke="${halo.stroke}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${txt(text, fs_, x, y, { anchor, color: P.color ?? '$textMuted', weight: P.weight ?? 600 })}</g>`;
      iso.grow([x, y], fs_ * (String(text).length * 0.5 * fw + 1));
    }
    return o;
  }
  // step 5: draw
  function link({ L, A, B, pts }) {
    // style
    const type = types[L.type ?? 'lan'] ?? {};
    const c = col(L.color ?? type.color ?? '$accent'), dash = L.dash ?? type.dash, width = L.width ?? type.width ?? K.width;
    if (type.legend !== false && !used.some(e => e.key === (L.type ?? 'lan'))) used.push({ key: L.type ?? 'lan', swatch: 'line', color: c, dash, text: type.legend ?? L.type });
    const bond = L.bond > 1 ? L.bond : 0;
    const arrow = L.arrow ?? (bond ? 'none' : 'end'), [al, aw] = K.arrow;
    // bond: n parallel cables, corners concentric, ends spread over the device edge
    const gap = L.bondGap ?? K.bondGap ?? 5, half = bond ? (bond - 1) / 2 * gap : 0;
    const lanes = bond ? bondPaths(pts, bond, gap, { fan: L.bondFan ?? K.bondFan ?? 1.8, taper: K.bondTaper ?? 18, ends: [!!A.s, !!B.s] }) : [pts];
    const R0 = Math.max(K.radius, half + 3);
    // port markers: an arrow at a marked end stops at the outer edge of the marker
    const ms = (K.port ?? {}).marker === 'square' ? (K.port.size ?? 6) / 2 : 0;
    const out = (q, i, E) => { if (ms && E.s && !/^(cloud|zone)$/.test(kindOf_[E.id])) { const n = NORM[E.side]; q[i] = [q[i][0] + n[0] * ms, q[i][1] + n[1] * ms]; } };
    let svg = '', route = pts;   // route: where the label goes (a single line: shortened by its arrow heads)
    lanes.forEach((lp, li) => {
      const q = lp.map(p => [...p]), o = bond ? (li - (bond - 1) / 2) * gap : 0;
      if (!bond) route = q;
      let heads = '';
      const tip = (i, j) => {   // arrow head at q[i], coming from q[j]; the line stops at its base
        const p = q[i], r = q[j], l = Math.hypot(p[0] - r[0], p[1] - r[1]), d = [(p[0] - r[0]) / l, (p[1] - r[1]) / l];
        const b = [p[0] - d[0] * al, p[1] - d[1] * al];
        heads += `<polygon points="${iso.pts([p, [b[0] - d[1] * aw / 2, b[1] + d[0] * aw / 2], [b[0] + d[1] * aw / 2, b[1] - d[0] * aw / 2]])}" fill="${c}"/>`;
        q[i] = [p[0] - d[0] * al * 0.8, p[1] - d[1] * al * 0.8];
      };
      if (arrow === 'end' || arrow === 'both') { out(q, q.length - 1, B); tip(q.length - 1, q.length - 2); }
      if (arrow === 'start' || arrow === 'both') { out(q, 0, A); tip(0, 1); }
      // single line: one radius; bond lanes: right-angle corners concentric (inner lanes tighter), fan jogs small
      const radius = !bond ? () => K.radius : (i, a, b, e) => {
        const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [e[0] - b[0], e[1] - b[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
        const cr = (d1[0] * d2[1] - d1[1] * d2[0]) / (l1 * l2);
        return Math.abs(cr) > 0.9 ? Math.max(1.5, R0 - o * Math.sign(cr)) : 4;
      };
      const sw = bond ? L.width ?? type.width ?? K.bondWidth ?? width : width;
      svg += `<path d="${rounded(q, radius)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ' stroke-linecap="round"'}/>${heads}`;
      q.forEach(p => iso.grow(p, 4));
    });
    iso.add('shadow', 0, `<g>${svg}</g>`);
    const gl = geo && rec({ kind: 'link', type: L.type ?? 'lan', pts: pts.map(p => [...p]), from: { id: A.s ? A.id : undefined, side: A.side, pt: pts[0] }, to: { id: B.s ? B.id : undefined, side: B.side, pt: pts.at(-1) },
      color: c, dash, width: bond ? L.width ?? type.width ?? K.bondWidth ?? width : width, arrow, bond, bondGap: gap, radius: K.radius, fromPort: L.fromPort, toPort: L.toPort,
      labelFill: col(K.labelFill ?? '$surfaceAlt'), labelColor: col('$text'), labelSize: K.label, pill: K.pill });
    // port markers and labels at the element ends
    if (ms || L.fromPort != null || L.toPort != null) {
      const span = bond ? (bond - 1) * gap * (L.bondFan ?? K.bondFan ?? 1.8) : 0;
      const o = (A.s ? port(A, pts[0], L.fromPort, c, span) : '') + (B.s ? port(B, pts.at(-1), L.toPort, c, span) : '');
      if (o) iso.add('overlay', 0, `<g>${o}</g>`);
    }
    // longest segment of the centre route (label and bond label sit there)
    const longest = (p = pts) => { let best = -1, s = 0; for (let i = 0; i < p.length - 1; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); if (l > best) { best = l; s = i; } } return s; };
    if (bond && L.bondLabel) {
      // ring across the cables (LAG notation) and the text beside it
      const lb = typeof L.bondLabel === 'string' ? { text: L.bondLabel } : L.bondLabel, s = lb.seg ?? longest(), t = lb.at ?? 0.5;
      const a = pts[s], b = pts[s + 1], m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], horiz = Math.abs(b[1] - a[1]) < 0.5;
      const ry = half + 5, rx = 5, fs_ = K.label * 0.92;
      let o = `<ellipse cx="${f2(m[0])}" cy="${f2(m[1])}" rx="${f2(horiz ? rx : ry)}" ry="${f2(horiz ? ry : rx)}" fill="none" stroke="${col(lb.color ?? K.bondRing ?? '$textMuted')}" stroke-width="1.2"/>`;
      o += horiz ? txt(lb.text, fs_, m[0], m[1] - ry - fs_ * 0.75, { color: '$textMuted', weight: 600 })
        : txt(lb.text, fs_, m[0] + ry + 4, m[1], { anchor: 'start', color: '$textMuted', weight: 600 });
      if (gl) gl.bondLabel = { text: lb.text, at: m, horiz };
      iso.add('overlay', 0, `<g>${o}</g>`);
    }
    // label: pill on the longest segment (or "seg"), "at" along it
    if (L.label) {
      const lb = typeof L.label === 'string' ? { text: L.label } : L.label;
      const p = route, s = lb.seg ?? longest(p);
      const t = lb.at ?? 0.5, m = [p[s][0] + (p[s + 1][0] - p[s][0]) * t, p[s][1] + (p[s + 1][1] - p[s][1]) * t];
      const fs_ = K.label, w = String(lb.text).length * fs_ * 0.5 * fw + fs_ * 1.2, h = fs_ * 1.7;
      if (gl) gl.label = { text: lb.text, at: m, w, h };
      iso.add('overlay', 0, `<g><rect x="${f2(m[0] - w / 2)}" y="${f2(m[1] - h / 2)}" width="${f2(w)}" height="${f2(h)}" rx="${f2(K.pill === 'box' ? 2 : h / 2)}" fill="${col(K.labelFill ?? '$surfaceAlt')}" stroke="${c}" stroke-width="1.2"/>` +
        txt(lb.text, fs_, m[0], m[1], { color: '$text', weight: 600 }) + '</g>');
    }
  }

  // ---------- arc: logical relation between two elements (engine/arc.mjs), a bow apart from the cabling ----------
  // from/to: element id (optionally "id:side"), or [x, y]; ends on the sides facing each other, "gap" px off them.
  // bend: up (default for a horizontal pair) | down | left (default for a vertical pair) | right; height in grid units
  function arc(n0) {
    const n = has('arc') ? merge(component('arc', th).params, n0) : n0, A0 = look.arc;
    const end = e => {
      if (Array.isArray(e)) return { pt: pos(e) };
      const [id, side] = String(e).split(':'), s = shapes[id];
      if (!s) throw new Error(`2d: arc: no element with id "${id}".${similar(id, Object.keys(shapes))}`);
      if (side && !NORM[side]) throw new Error(`2d: arc end "${e}": side left|right|top|bottom`);
      return { s, side };
    };
    const A = end(n.from), B = end(n.to), ca = A.s ? center(A.s) : A.pt, cb = B.s ? center(B.s) : B.pt;
    const horiz = Math.abs(cb[0] - ca[0]) >= Math.abs(cb[1] - ca[1]);
    A.side ??= horiz ? (cb[0] > ca[0] ? 'right' : 'left') : (cb[1] > ca[1] ? 'bottom' : 'top');
    B.side ??= horiz ? (ca[0] > cb[0] ? 'right' : 'left') : (ca[1] > cb[1] ? 'bottom' : 'top');
    const g = n.gap ?? A0.gap;
    const at = E => { if (E.pt) return E.pt; const p = onSide(E.s, E.side), d = NORM[E.side]; return [p[0] + d[0] * g, p[1] + d[1] * g]; };
    const pa = at(A), pb = at(B), len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const bend = n.bend ?? (horiz ? 'up' : 'left'), nv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[bend];
    if (!nv) throw new Error(`2d: arc "bend": up|down|left|right, not "${bend}"`);
    const h = n.height != null ? n.height * u : Math.min(Math.max(len * 0.45, 2 * u), 10 * u);
    const type = n.type != null ? types[n.type] ?? {} : {};
    const c = n.color ?? type.color ?? '#3CC98A', dash = n.dash ?? type.dash;
    const bowPts = bow(pa, pb, nv, h);
    markPts.set(n0, bowPts);   // marks on a relation
    const { svg, bounds } = arcSvg(iso, bowPts, { ...n, color: c, dash, u, px: n.labelSize ?? A0.label });
    if (geo) {
      const L = typeof n.label === 'string' ? { text: n.label } : n.label ?? {};
      rec({ kind: 'arc', type: n.type, pts: bowPts, from: { id: A.s ? String(n.from).split(':')[0] : undefined, side: A.side, pt: pa }, to: { id: B.s ? String(n.to).split(':')[0] : undefined, side: B.side, pt: pb },
        gap: g, normal: nv, height: h, color: col(c), dash, heads: n.heads ?? 'both', style: n.style ?? 'line', width: n.width, label: L.text,
        labelSize: L.size != null ? L.size * u : n.labelSize ?? A0.label, labelFill: col(n.fill ?? '#11161C'), labelColor: col(L.color ?? n.text ?? '#ffffff') });
    }
    bounds.forEach(p => iso.grow(p, 4));
    iso.add('overlay', 0, `<g>${svg}</g>`);
    const legend = n.legend ?? (n.type != null ? type.legend ?? n.type : null);
    if (legend && n.legend !== false && !used.some(e => e.key === `arc:${legend}`)) used.push({ key: `arc:${legend}`, swatch: 'line', color: col(c), dash, text: legend });
  }

  // ---------- glow (only on request): soft light under an element or around several ("under": [ids]) ----------
  function glow(n) {
    if (n.off) return;   // designs without glows: "components": { "glow": { "off": true } }
    const ss = [].concat(n.under).map(id => shapes[id] ?? (() => { throw new Error(`glow: no element with id "${id}"`); })());
    const x = Math.min(...ss.map(r => r.x)), y = Math.min(...ss.map(r => r.y));
    const s = { x, y, w: Math.max(...ss.map(r => r.x + r.w)) - x, h: Math.max(...ss.map(r => r.y + r.h)) - y };
    // a design that tones glows down ("strength", "scale" of the glow component, classic) and one glow's own "gain"
    const k = n.strength == null && n.gain == null ? null : (n.strength ?? 1) * (n.gain ?? 1);
    const c = col(n.tone ? iso.tokens.glow[n.tone] ?? n.tone : n.color ?? '$accent'), sp = (n.spread ?? 1) * 24 * (n.scale ?? 1);
    // under a device inside a group: over the group's card (else the card covers it), under links and devices
    const inCard = [].concat(n.under).some(id => nested.has(id));
    iso.add(inCard ? 'floor' : 'glow', inCard ? 0.5 : 0, `<rect x="${f2(s.x - sp)}" y="${f2(s.y - sp)}" width="${f2(s.w + 2 * sp)}" height="${f2(s.h + 2 * sp)}" rx="${f2(sp * 2)}" fill="${c}" opacity="${k == null ? n.opacity ?? 0.35 : f2((n.opacity ?? 0.35) * k)}" filter="url(#${iso.blur(n.blur ?? 26)})"/>`);
  }

  // ---------- mark (engine/marks.mjs): an annotation anchored to an element ("for" + "anchor"), a connector or relation
  // ("link": scene node index + "t"), elements ("around": a site's devices) or a point ("at"); offset [dx, dy] in grid
  // units on screen, without it the default place (moved aside when it covers a title or another mark) ----------
  const markPts = new Map();   // drawn connector / relation node -> its points in px
  function mark(n) {
    const style = n.style ?? 'marker', F = (n.size ?? 0.62) * u;
    let A, where = 'point';
    if (n.link != null) {
      const t = nodes[req.glows.length + n.link], pts = t && markPts.get(t);
      if (!pts) throw new Error(`2d: mark "link": scene node #${n.link} is not a drawn connector or relation`);
      A = along(pts, n.t ?? 0.5);
    } else if (n.for != null || n.around != null) {
      where = n.for != null ? 'box' : 'around';
      const ss = [].concat(n.for ?? n.around).map(id => shapes[id] ?? (() => { throw new Error(`2d: mark: no element with id "${id}".${similar(id, Object.keys(shapes))}`); })());
      const x = Math.min(...ss.map(r => r.x)), y = Math.min(...ss.map(r => r.y));
      const r = { x, y, w: Math.max(...ss.map(q => q.x + q.w)) - x, h: Math.max(...ss.map(q => q.y + q.h)) - y };
      if (where === 'around') { r.x -= 1.5 * u; r.y -= 1.5 * u; r.w += 3 * u; r.h += 3 * u; }   // a site: around its devices
      // the iso anchor names on a flat rectangle: top = top right corner, corner / edge / back = top left, front = bottom
      const a = n.anchor ?? markAnchor('2d', style, where);
      const P = { top: [r.x + r.w, r.y], corner: [r.x, r.y], edge: [r.x, r.y], back: [r.x, r.y], front: [r.x + r.w / 2, r.y + r.h], bottom: [r.x, r.y + r.h],
        right: [r.x + r.w, r.y + r.h / 2], left: [r.x, r.y + r.h / 2], center: [r.x + r.w / 2, r.y + r.h / 2] };
      A = P[a] ?? P.top;
    } else { A = pos(n.at ?? [0, 0]); if (n.where === 'around') where = 'around'; }
    const off = n.offset ?? markOffset('2d', style, where);
    const m = markSvg(iso, { ...n, style }, A, [A[0] + off[0] * u, A[1] + off[1] * u], F, { auto: !n.offset });
    if (geo) rec({ kind: 'mark', id: n.id, style, anchor: A, at: m.at, box: m.box, lead: m.lead, n: n.n, text: n.text, sub: n.sub, icon: n.icon, color: col(n.color ?? '$accent'), font: F });
    iso.add('overlay', 1, `<g>${m.svg}</g>`);
  }

  const DRAW = {
    group, hub, cloud, zone,
    device: d => device(d, ...pos(d.at), (d.w ?? 12) * u),
    text: t => { const [x, y] = pos(t.at); if (geo) rec({ kind: 'text', id: t.id, x, y, text: t.text, size: t.size ?? 14, anchor: t.anchor ?? 'start', color: col(t.color ?? '$text'), weight: t.weight ?? 600, opacity: t.opacity }); iso.add('overlay', 0, txt(t.text, t.size ?? 14, x, y, { anchor: t.anchor ?? 'start', color: t.color ?? '$text', weight: t.weight ?? 600, opacity: t.opacity })); iso.grow([x, y], (t.size ?? 14) * 0.8); },
  };
  // "glow" on a group, a device (also inside a group), hub, cloud or zone (opt-in): a glow node under it, the same
  // as { "kind": "glow", "under": "<id>", ... }; true takes the tone of the glow component
  const tone0 = has('glow') ? component('glow', th).params.tone : undefined;
  const req = glowRequests(scene.nodes, (g, id) => ({ kind: 'glow', ...(g.tone === undefined ? { tone: tone0 } : {}), ...g, under: id }));
  const nested = new Set();   // ids of devices inside groups
  const hosts = req.nodes.map((n, i) => {
    if (!Array.isArray(n.devices)) return n;
    const sub = glowRequests(n.devices, (g, id) => ({ kind: 'glow', ...(g.tone === undefined ? { tone: tone0 } : {}), ...g, under: id }), `glow-host-${i}`);
    for (const d of sub.nodes) if (d.id) nested.add(d.id);
    req.glows.push(...sub.glows);
    return sub.glows.length ? { ...n, devices: sub.nodes } : n;
  });
  // nodes: component params (with the theme's override for that name) < own; glows also take the "glow" override
  const nodes = [...req.glows, ...hosts].map(({ use, ...own }, i) => {
    try {
      return use ? merge(component(use, th, true, KINDS_2D).params, own) : own.kind === 'glow' && th.components.glow ? merge(th.components.glow, own) : own;
    } catch (e) { e.message = `2d: node ${nodeLabel({ ...own, use }, i)}: ${e.message}`; throw e; }
  });
  const kindOf = n => n.kind ?? (n.from ? 'link' : undefined);
  // zones first (they lie under everything), then the other elements in scene order
  // "ids" (opt-in, editors): the drawn parts of a node wrapped in <g data-n="<scene node index>" data-id="<id>">
  const tagged = (n, draw) => {
    if (!ids) return draw(n);
    const k0 = iso.items.length, r = draw(n);
    tagSince(iso, k0, { n: nodes.indexOf(n) - req.glows.length, id: n.id });
    return r;
  };
  for (const n of nodes) if (kindOf(n) === 'zone') tagged(n, zone);
  for (const n of nodes) {
    const k = kindOf(n);
    if (k === 'link' || k === 'glow' || k === 'zone' || k === 'arc' || k === 'mark') continue;
    if (!DRAW[k]) {
      throw new Error(k == null ? `2d: node ${n.id != null ? `"${n.id}"` : ''} needs "kind" (${KINDS_2D.join(', ')}) or "from"/"to" for a line`
        : `2d: unknown kind "${k}" in node ${n.id ?? ''}.${similar(k, KINDS_2D)} 2D kinds: ${KINDS_2D.join(', ')}.`);
    }
    tagged(n, DRAW[k]);
  }
  for (const n of nodes) if (kindOf(n) === 'glow') glow(n);
  const links = nodes.filter(n => kindOf(n) === 'link').map(resolve);
  if (links.some(r => spreads(r.A) || spreads(r.B))) spreadPorts(links);
  links.forEach(route);
  if (links.some(r => r.A.spread || r.B.spread)) nudge(links);
  links.forEach(r => tagged(r.L, () => link(r)));
  for (const n of nodes) if (kindOf(n) === 'arc') tagged(n, arc);
  for (const r of links) markPts.set(r.L, r.pts);
  for (const n of nodes) if (kindOf(n) === 'mark') tagged(n, mark);   // marks last: over everything, anchors known

  // legend: glass card from the iso engine, entries from the connector types in use, then "items";
  // "at": [x, y] puts it on the grid, otherwise it goes into a corner ("position") like in iso scenes
  let legend = null;
  if (scene.legend) {
    const style = merge(styleParams('legend', th), isObj(scene.legend) ? scene.legend : {});
    const entries = [...used, ...(scene.legend.items ?? [])];
    if (style.at && !entries.length) { /* a model without links: nothing to explain */ } else if (style.at) {
      const F = style.font ?? 15, [x, y] = style.at.map(v => v * u);
      const w = F * 2.2 + F * 2.6 + F * 0.8 + Math.max(...entries.map(e => String(e.text).length)) * F * 0.5 * fw;
      const h = (style.title === '' || style.title === false ? F * 0.6 : F * 2.2) + entries.length * F * 1.9 + F * 0.6;
      iso.add('overlay', 0, iso.legendSvg({ ...style, entries, position: 'top-left', margin: 0 }, x, y, w, h));
      iso.grow([x, y]); iso.grow([x + w, y + h]);
    } else legend = { ...style, entries };
  }
  const out = iso.svg({ background: scene.background ?? '$bg', pad: scene.pad ?? 32, scale: scene.scale ?? 1, legend });
  if (geo && scene.legend) {
    const st = merge(styleParams('legend', th), isObj(scene.legend) ? scene.legend : {});
    rec({ kind: 'legend', at: st.at ? st.at.map(v => v * u) : null, position: st.position ?? 'top-left', margin: st.at ? 0 : st.margin ?? 24, font: st.font ?? 15, title: st.title ?? 'LEGEND',
      panel: st.panel ?? true, fill: col(st.fill ?? '$surfaceAlt'), fillOpacity: st.fillOpacity ?? 0.85, stroke: col(st.stroke ?? '$accent'), strokeOpacity: st.strokeOpacity ?? 0.45,
      text: col(st.text ?? '$textSoft'), titleColor: col(st.titleColor ?? st.stroke ?? '$accent'), entries: [...used, ...(scene.legend.items ?? [])].map(e => ({ ...e, color: e.color != null ? col(e.color) : undefined })) });
  }
  const g2 = geo ? { geometry: { view: '2d', unit: u, background: col(scene.background ?? '$bg'), fw, font: th.tokens.font, items: geo } } : {};
  return { ...out, audience: ctx.audience, fallbacks: [...ctx.report], warnings: [...ctx.warnings], ...g2 };
}
