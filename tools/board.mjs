// Shared: lay out labelled SVG cells on one sheet and screenshot it.
import { shot, page } from '../engine/shot.mjs';

const CELL_W = 680, CELL_H = 400, HEAD = 46, GAP = 16;

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// rows: [{ title, height?, cells: [{ label, note, svg, bg? }] }]  (bg: letterbox colour, default dark)
export function board(rows, outPng, { title = '', cols = 2 } = {}) {
  const W = cols * CELL_W + (cols + 1) * GAP;
  const H = 64 + rows.reduce((a, r) => a + (r.height ?? CELL_H) + HEAD + GAP, 0) + GAP;
  const body = `<div style="width:${W}px;font-family:'Segoe UI',sans-serif;background:#f4f6f9;padding-bottom:${GAP}px">
  <div style="height:64px;display:flex;align-items:center;padding:0 ${GAP}px;font-size:24px;font-weight:600;color:#123">${esc(title)}</div>
  ${rows.map(r => `<div style="display:flex;gap:${GAP}px;padding:0 ${GAP}px ${GAP}px">${r.cells.map(c => `
    <div style="width:${CELL_W}px;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.12)">
      <div style="height:${HEAD}px;display:flex;align-items:center;gap:12px;padding:0 14px;border-bottom:1px solid #e6e9ee">
        <span style="font-size:22px;font-weight:700;color:#fff;background:#0A4865;border-radius:6px;padding:2px 10px">${esc(c.label)}</span>
        <span style="font-size:17px;font-weight:600;color:#123">${esc(r.title)}</span>
        <span style="font-size:14px;color:#667;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.note)}</span>
      </div>
      <img style="display:block;width:${CELL_W}px;height:${r.height ?? CELL_H}px;object-fit:contain;background:${c.bg ?? '#0B1016'}" src="data:image/svg+xml;base64,${Buffer.from(c.svg).toString('base64')}">
    </div>`).join('')}</div>`).join('')}
</div>`;
  shot(page(body, '#f4f6f9'), outPng, W, H);
}
