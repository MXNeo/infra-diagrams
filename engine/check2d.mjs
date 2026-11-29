// Check of a drawn 2D diagram: what a person would see in the picture as text, for agents that cannot look at it.
//   check2d(geometry)  geometry: build(scene, { geometry: true }).geometry (engine/flat.mjs)
// Returns findings, worst first: [{ kind, ids, text, at: [x, y], fix? }] (at: grid units)
//   overlap     two elements lie on each other; fix: { id, at } = the nearest free place for one of them ("at" of the
//               scene node; layout["2d"] of a model takes the same value)
//   through     a line runs through (behind) an element it does not end at
//   label       a line's label lies on another label, on an element or on a title
//   shared      two lines without a common end lie on each other, so they look like one
//   text        a title or name is wider than the room it has
// Nothing is changed in the picture; an element that lies completely on a card drawn before it counts as placed there.
const r1 = v => Math.round(v * 10) / 10;
const EPS = 3;   // px two things may touch each other
const ORDER = ['overlap', 'through', 'label', 'shared', 'text'];

// two rectangles on each other by more than m px in both directions: [width, height]
const meet = (a, b, m = EPS) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > m && h > m ? [w, h] : null;
};
const inside = (a, b) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
// the length of the line p -> q inside the rectangle r, shrunk by m (Liang-Barsky)
const cut = ([p, q], r, m = EPS) => {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [a, b] of [[-dx, p[0] - r.x - m], [dx, r.x + r.w - m - p[0]], [-dy, p[1] - r.y - m], [dy, r.y + r.h - m - p[1]]]) {
    if (Math.abs(a) < 1e-9) { if (b < 0) return 0; } else if (a < 0) t0 = Math.max(t0, b / a); else t1 = Math.min(t1, b / a);
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
};

// the lines that run through something: their numbers among the link items of the geometry (= among the lines of the scene)
export const throughLines = geometry => { const ls = geometry.items.filter(i => i.kind === 'link'); return [...new Set(check2d(geometry, true).map(f => ls.indexOf(f.link)))]; };

export function check2d(geometry, lines) {
  const { items, unit: u, fw = 1 } = geometry, out = [];
  const add = (kind, ids, text, at, fix, link) => out.push({ ...(lines && link ? { link } : {}), kind, ids: [...new Set(ids.filter(x => x != null))], text, at: [r1(at[0] / u), r1(at[1] / u)], ...(fix ? { fix } : {}) });
  const textW = (s, px) => String(s ?? '').length * px * 0.5 * fw, quote = s => `"${s}"`, mid = r => [r.x + r.w / 2, r.y + r.h / 2];

  // ---------- elements: cards, devices (with the name under the front), hubs, clouds (without their round corners) ----------
  const els = items.filter(i => ['group', 'device', 'hub', 'cloud'].includes(i.kind)).map((e, n) => ({
    e, n, id: e.id, card: e.card, no: e.cardNo, name: e.id != null ? quote(e.id) : e.title || e.label ? quote(e.title ?? e.label) : `a ${e.kind}`,
    ...(e.kind === 'cloud' ? { x: e.x + e.w * 0.08, y: e.y + e.h * 0.1, w: e.w * 0.84, h: e.h * 0.8 } : { x: e.x, y: e.y, w: e.w, h: e.h + (e.capH ?? 0) }),
  }));
  const byId = Object.fromEntries(els.filter(x => x.id != null).map(x => [x.id, x]));
  const tops = els.filter(x => x.card == null), inner = els.filter(x => x.card != null);
  const placedOn = (a, b) => b.no != null && b.n < a.n && inside(a, b);
  // the nearest place where x lies on nothing (half grid units, one unit of room)
  const free = x => {
    if (x.id == null) return undefined;
    const others = tops.filter(t => t !== x && !placedOn(x, t) && !placedOn(t, x));
    let best = null;
    for (let i = -80; i <= 80; i++) for (let j = -80; j <= 80; j++) {
      const d = Math.hypot(i, j);
      if (best && d >= best.d) continue;
      const q = { x: x.x + (i - 1) * u / 2 - u / 2, y: x.y + (j - 1) * u / 2 - u / 2, w: x.w + 2 * u, h: x.h + 2 * u };
      if (!others.some(t => meet(q, t, 0.5))) best = { d, i, j };
    }
    const at = x.e.kind === 'cloud' ? [x.e.cx, x.e.cy] : x.e.kind === 'hub' ? mid(x.e) : [x.e.x, x.e.y];
    return best ? { id: x.id, at: [Math.round((at[0] / u + best.i / 2) * 100) / 100, Math.round((at[1] / u + best.j / 2) * 100) / 100] } : undefined;
  };
  tops.forEach((a, i) => tops.slice(i + 1).forEach(b => {
    const m = meet(a, b);
    if (!m || placedOn(a, b) || placedOn(b, a)) return;
    add('overlap', [a.id, b.id], `${a.name} and ${b.name} lie on each other (${r1(m[0] / u)} x ${r1(m[1] / u)} grid units)`,
      [Math.max(a.x, b.x) + m[0] / 2, Math.max(a.y, b.y) + m[1] / 2], free(a.w * a.h < b.w * b.h ? a : b));
  }));
  for (const d of inner) {
    const g = tops.find(t => t.no === d.card);
    if (g && !inside(d, g)) add('overlap', [d.id, g.id], `${d.name} does not fit into its card ${g.name}`, mid(d));
  }

  // ---------- lines ----------
  const links = items.filter(i => i.kind === 'link');
  const nameOf = l => [l.from, l.to].map(e => e.id ?? `[${e.pt.map(v => r1(v / u)).join(', ')}]`).join(' -> ');
  const segs = l => l.pts.slice(1).map((p, i) => [l.pts[i], p]);
  const ends = l => [l.from.id, l.to.id].filter(x => x != null);
  // the elements a line may touch: its ends, the card an end is in, the card an end stands on
  for (const l of links) {
    const es = ends(l).map(id => byId[id]).filter(Boolean);
    // an end it reaches from the wrong side: through the element itself (a round one only well inside)
    for (const t of es) if (segs(l).some(s => cut(s, t.e, t.e.kind === 'hub' || t.e.kind === 'cloud' ? t.e.w / 4 : EPS) > 8)) add('through', [...ends(l)], `the line ${nameOf(l)} runs through its own end ${t.name}`, mid(t), null, l);
    for (const t of tops) {
      if (es.includes(t)) continue;
      if (es.some(e => e.card != null && e.card === t.no)) {
        // in its own card: through another device of it
        for (const d of inner) if (d.card === t.no && !es.includes(d) && segs(l).some(s => cut(s, d.e) > 8)) add('through', [...ends(l), d.id], `the line ${nameOf(l)} runs through ${d.name}`, mid(d), null, l);
      } else if (!es.some(e => placedOn(e, t) || placedOn(t, e)) && segs(l).some(s => cut(s, t) > 8)) {
        add('through', [...ends(l), t.id], `the line ${nameOf(l)} runs through ${t.name}`, mid(t), null, l);
      }
    }
  }
  if (lines) return out.filter(f => f.link);
  // lines without a common end (or card) on each other
  const keys = l => ends(l).map(id => (byId[id]?.no ?? byId[id]?.card) != null ? `#${byId[id].no ?? byId[id].card}` : id);
  links.forEach((a, i) => links.slice(i + 1).forEach(b => {
    const ka = keys(a);
    if (keys(b).some(k => ka.includes(k))) return;   // lines of one device may share a trunk
    for (const [p, q] of segs(a)) for (const [r, s] of segs(b)) for (const k of [0, 1]) {
      if (Math.abs(p[k] - q[k]) > 0.5 || Math.abs(r[k] - s[k]) > 0.5 || Math.abs(p[k] - r[k]) > 2.5) continue;
      const o = 1 - k, lo = Math.max(Math.min(p[o], q[o]), Math.min(r[o], s[o])), hi = Math.min(Math.max(p[o], q[o]), Math.max(r[o], s[o]));
      if (hi - lo < 1.2 * u) continue;
      const at = [];
      at[k] = p[k]; at[o] = (lo + hi) / 2;
      add('shared', [...ends(a), ...ends(b)], `the lines ${nameOf(a)} and ${nameOf(b)} lie on each other for ${r1((hi - lo) / u)} grid units`, at);
      return;
    }
  }));

  // ---------- labels of lines and relation arcs ----------
  const labels = [];
  for (const l of links) if (l.label?.text != null) labels.push({ l, text: l.label.text, x: l.label.at[0] - l.label.w / 2, y: l.label.at[1] - l.label.h / 2, w: l.label.w, h: l.label.h });
  for (const l of items) if (l.kind === 'arc' && l.label) {
    const m = l.pts[Math.round((l.pts.length - 1) / 2)], w = textW(l.label, l.labelSize) + l.labelSize * 1.3, h = l.labelSize * 1.7;
    labels.push({ l, text: l.label, x: m[0] - w / 2, y: m[1] - h / 2, w, h });
  }
  labels.forEach((a, i) => labels.slice(i + 1).forEach(b => {
    if (meet(a, b, 2)) add('label', [...ends(a.l), ...ends(b.l)], `the labels ${quote(a.text)} (${nameOf(a.l)}) and ${quote(b.text)} (${nameOf(b.l)}) lie on each other`, mid(a));
  }));
  for (const a of labels) {
    const of = `the label ${quote(a.text)} (${nameOf(a.l)})`;
    for (const t of els) {
      if (t.no != null) {   // a card: its title; its devices are checked on their own
        if (!t.e.title || !t.e.head) continue;
        const w = Math.max(textW(t.e.title, t.e.titleSize), textW(t.e.sub, t.e.subSize)), y = t.e.titleAt === 'bottom' ? t.y + t.h - t.e.head : t.y;
        if (meet(a, { x: t.x + t.e.pad, y: y + t.e.head * 0.15, w, h: t.e.head * 0.7 }, 4)) add('label', [...ends(a.l), t.id], `${of} lies on the title of ${t.name}`, mid(a));
      } else {
        const m = meet(a, t, 4);
        if (m && m[0] * m[1] > 0.12 * a.w * a.h) add('label', [...ends(a.l), t.id], `${of} lies on ${t.name}`, mid(a));
      }
    }
    for (const z of items) if (z.kind === 'text' || (z.kind === 'zone' && z.title)) {
      const fs = z.size, w = z.kind === 'zone' ? String(z.title).length * (fs * 0.55 * fw + 1.2) : textW(z.text, fs);
      const left = z.kind === 'zone' ? z.labelAt.endsWith('left') : z.anchor === 'start', x = z.kind === 'zone' ? (left ? z.x + 14 : z.x + z.w - 14 - w) : left ? z.x : z.anchor === 'end' ? z.x - w : z.x - w / 2;
      const y = z.kind === 'zone' ? (z.labelAt.startsWith('top') ? z.y + fs * 1.2 : z.y + z.h - fs * 1.2) : z.y;
      if (meet(a, { x, y: y - fs * 0.5, w, h: fs }, 4)) add('label', ends(a.l), `${of} lies on the ${z.kind === 'zone' ? 'title' : 'text'} ${quote(z.title ?? z.text)}`, mid(a));
    }
  }

  // ---------- texts ----------
  for (const { e, id, w, no, name } of els) {
    if (no != null && e.style !== 'classic' && e.title && textW(e.title, e.titleSize) > w - e.pad) add('text', [id], `the title of ${name} is wider than its card (${quote(e.title)})`, [e.x + e.w / 2, e.y]);
    if (e.kind !== 'device' || e.caption !== 'line') continue;
    const a = textW(e.label, e.text.size), b = textW(e.sub, e.text.subSize);
    if (a > w + 8) add('text', [id], `the name of ${name} is wider than the device (${quote(e.label)})`, [e.x + e.w / 2, e.y + e.h]);
    else if (a && b && a + b > w) add('text', [id], `the name and the second text of ${name} run into each other (${quote(e.label)}, ${quote(e.sub)})`, [e.x + e.w / 2, e.y + e.h]);
  }
  const seen = new Set();
  return out.filter(f => !seen.has(f.text) && seen.add(f.text)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
