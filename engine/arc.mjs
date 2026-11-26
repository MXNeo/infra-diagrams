// Relation arc: a logical state between two elements (active-active replication, synchronous mirror, failover,
// quorum), drawn apart from the physical cabling. Shared by the iso view (arc in the vertical plane over the scene)
// and the 2D view (bow over the gap between two elements). Works on a projected polyline in screen px.
//   style "line" (default): slim line, small tips, label as a pill at the apex
//   style "bold": fat double arrow bent into the bow, gradient, label running inside the shaft

const f2 = v => +v.toFixed(2);
// darker shade of a #rrggbb colour (k 0..1); other colour forms stay as they are
const darker = (c, k) => !/^#[0-9a-f]{6}$/i.test(c) ? c : '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
const P = p => `${f2(p[0])},${f2(p[1])}`;
const pathD = pts => 'M' + pts.map(P).join(' L');

// points of a bow from a to b (screen px), bulging along n (unit normal) by h px, n samples
export function bow(a, b, n, h, samples = 48) {
  const out = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples, s = Math.sin(Math.PI * t);
    out.push([a[0] + (b[0] - a[0]) * t + n[0] * h * s, a[1] + (b[1] - a[1]) * t + n[1] * h * s]);
  }
  return out;
}

// arrow tip at P coming from Q
const tip = (P_, Q, len, wid, fill) => {
  const d = [P_[0] - Q[0], P_[1] - Q[1]], l = Math.hypot(d[0], d[1]) || 1, e = [d[0] / l, d[1] / l], q = [-e[1], e[0]];
  const b = [P_[0] - e[0] * len, P_[1] - e[1] * len];
  return `<polygon points="${[P_, [b[0] + q[0] * wid, b[1] + q[1] * wid], [b[0] - q[0] * wid, b[1] - q[1] * wid]].map(P).join(' ')}" fill="${fill}"/>`;
};

// index where the path has covered len px from its start (rev: from its end)
function cut(pts, len, rev) {
  const n = pts.length;
  let acc = 0, i = rev ? n - 1 : 0;
  while (acc < len && (rev ? i > 0 : i < n - 1)) {
    const j = rev ? i - 1 : i + 1;
    acc += Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
    i = j;
  }
  return i;
}

// iso: the drawing (needs iso.col, iso.blur, iso.textEl, iso.id, iso.defs); returns { svg, bounds: [[x, y], ...] }
// heads: "both" (default), "end", "start", "none"; dash: [a, b] for asynchronous relations
export function arcSvg(iso, pts, { style = 'line', color: c0 = '#3CC98A', colors, width, heads = 'both', dash, glow = 0.55,
  label, size = 0.5, px, text = '#ffffff', fill = '#11161C', u = 40 } = {}) {
  const c = iso.col(c0), n = pts.length, mid = pts[Math.round((n - 1) / 2)];
  const L = typeof label === 'string' ? { text: label } : label ?? {};
  const fs = L.size != null ? L.size * u : px ?? size * u, bounds = [...pts];   // label size in px (px: 2D)
  const hs = heads === 'both' || heads === 'start', he = heads === 'both' || heads === 'end';
  let svg = '';
  if (style === 'bold') {
    const w = width ?? fs * 1.45, hl = w * 1.5, hw = w * 1.15;
    const cs = (colors ?? [darker(c, 0.35), c]).map(x => iso.col(x));
    const nrm = i => { const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(d[0], d[1]) || 1; return [-d[1] / l, d[0] / l]; };
    const a = hs ? cut(pts, hl, false) : 0, b = he ? cut(pts, hl, true) : n - 1;
    const Lf = [], Rt = [];
    for (let i = a; i <= b; i++) { const q = nrm(i); Lf.push([pts[i][0] + q[0] * w / 2, pts[i][1] + q[1] * w / 2]); Rt.push([pts[i][0] - q[0] * w / 2, pts[i][1] - q[1] * w / 2]); }
    const head = (i, j) => { const q = nrm(i), B = pts[i]; return [[B[0] + q[0] * hw, B[1] + q[1] * hw], pts[j], [B[0] - q[0] * hw, B[1] - q[1] * hw]]; };
    const t1 = he ? head(b, n - 1) : [], t0 = hs ? head(a, 0) : [];
    const outline = [...Lf, ...t1, ...Rt.reverse(), ...[...t0].reverse()];
    const id = iso.id('arc');
    iso.defs.push(`<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${f2(pts[0][0])}" y1="${f2(pts[0][1])}" x2="${f2(pts[n - 1][0])}" y2="${f2(pts[n - 1][1])}">` +
      `<stop offset="0" stop-color="${cs.at(-1)}"/><stop offset="0.5" stop-color="${cs[0]}"/><stop offset="1" stop-color="${cs.at(-1)}"/></linearGradient>`);
    const poly = `<polygon points="${outline.map(P).join(' ')}" fill="url(#${id}g)" stroke="url(#${id}g)" stroke-width="0.6" stroke-linejoin="round"/>`;
    if (glow) svg += `<g opacity="${glow}" filter="url(#${iso.blur(6)})">${poly}</g>`;
    svg += poly;
    if (L.text) {
      // text along the shaft, always left to right
      const shaft = pts.slice(a, b + 1), run = shaft[0][0] <= shaft.at(-1)[0] ? shaft : [...shaft].reverse();
      iso.defs.push(`<path id="${id}p" d="${pathD(run)}"/>`);
      const st = iso.textEl({ value: 'x', size: fs / u * 0.8, color: L.color ?? text, weight: 700, spacing: 0.06 }, 0, 0).match(/style="([^"]*)"/)?.[1] ?? '';
      svg += `<text font-size="${f2(fs * 0.8)}" fill="${iso.col(L.color ?? text)}" dominant-baseline="central"${st ? ` style="${st}"` : ''}><textPath href="#${id}p" startOffset="50%" text-anchor="middle">${esc(L.text)}</textPath></text>`;
    }
    pts.forEach(p => bounds.push([p[0], p[1] - hw], [p[0], p[1] + hw]));
    return { svg, bounds };
  }
  // line
  const sw = width ?? Math.max(2, fs * 0.16), tl = sw * 5.5, tw = sw * 2.5;
  const a = hs ? cut(pts, tl * 0.6, false) : 0, b = he ? cut(pts, tl * 0.6, true) : n - 1;
  if (glow) svg += `<g opacity="${glow}" filter="url(#${iso.blur(3)})"><path d="${pathD(pts)}" fill="none" stroke="${c}" stroke-width="${f2(sw * 1.6)}"/></g>`;
  svg += `<path d="${pathD(pts.slice(a, b + 1))}" fill="none" stroke="${c}" stroke-width="${f2(sw)}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`;
  if (hs) svg += tip(pts[0], pts[cut(pts, tl, false)], tl, tw, c);
  if (he) svg += tip(pts[n - 1], pts[cut(pts, tl, true)], tl, tw, c);
  if (L.text) {
    const tw_ = String(L.text).length * fs * 0.5 * (iso.fw ?? 1) + fs * 1.6, th = fs * 1.75;
    svg += `<rect x="${f2(mid[0] - tw_ / 2)}" y="${f2(mid[1] - th / 2)}" width="${f2(tw_)}" height="${f2(th)}" rx="${f2(th / 2)}" fill="${iso.col(fill)}" fill-opacity="0.94" stroke="${c}" stroke-width="${f2(Math.max(1.4, sw * 0.6))}"/>` +
      iso.textEl({ value: L.text, size: fs / u, color: L.color ?? text, weight: 700, spacing: 0.06 }, mid[0], mid[1]);
    bounds.push([mid[0] - tw_ / 2, mid[1] - th / 2], [mid[0] + tw_ / 2, mid[1] + th / 2]);
  }
  return { svg, bounds };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
