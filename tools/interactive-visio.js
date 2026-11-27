// Visio download of the interactive page (tools/interactive.mjs --visio on): a "Visio (.vsdx)" button in the header
// that saves the drawing built at export time (no engine in the page). The data (script#ix-visio) holds the ZIP parts
// of the .vsdx, each stored once as its local record (header, name, deflated body as written by writeZip in
// tools/vsdx.mjs), and per 3D arrangement the parts in ZIP order; the 3D page follows the arrangement on screen.
// The central directory and the end record are rebuilt here from the local headers, so the bytes equal the file
// tools/vsdx.mjs would write for the same views. Offline: no request, the file comes from a Blob.
(function () {
'use strict';
const X = JSON.parse(document.getElementById('ix-visio').textContent), ix = window.__ix;
const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
// the .vsdx of one arrangement ('' = the model's own) as bytes
function vsdxBytes(id) {
  const v = X.variants.find(x => x.id === id) || X.variants[0];
  const recs = v.parts.map(i => b64(X.parts[i])), central = [];
  let off = 0;
  for (const r of recs) {
    const n = r[26] | (r[27] << 8), c = new Uint8Array(46 + n), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true);   // central header, made by 2.0
    c.set(r.subarray(4, 30), 6);                                        // version, flags, method, time, date, crc, sizes, name length, extra length
    cv.setUint32(42, off, true);                                        // comment, disk, attributes 0; offset of the local record
    c.set(r.subarray(30, 30 + n), 46);
    central.push(c);
    off += r.length;
  }
  const cdLen = central.reduce((a, c) => a + c.length, 0), e = new Uint8Array(22), ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, recs.length, true); ev.setUint16(10, recs.length, true); ev.setUint32(12, cdLen, true); ev.setUint32(16, off, true);
  const out = new Uint8Array(off + cdLen + 22);
  let p = 0;
  for (const part of [...recs, ...central, e]) { out.set(part, p); p += part.length; }
  return out;
}
// the arrangement of the iso view on screen ('' without variants or for the model's own)
function current() {
  const v = ix && ix.V.find(x => x.src.variants);
  return v ? v.src.variants[v.variant].id || '' : '';
}
const st = document.createElement('style');
st.textContent = '#vsdx { height: 28px; padding: 0 10px; border: 1px solid var(--line); background: var(--chrome2); border-radius: 6px; cursor: pointer; white-space: nowrap; } #vsdx:hover { border-color: var(--accent); }';
document.head.appendChild(st);
const b = document.createElement('button');
b.id = 'vsdx'; b.type = 'button'; b.textContent = 'Visio (.vsdx)';
b.title = 'Download the views as a Visio drawing: ' + X.pages.join(', ') + ' (2D and racks as shapes with glued connectors, 3D as drawn shapes)'
  + (X.variants.length > 1 ? '. The 3D page follows the arrangement shown.' : '');
b.onclick = () => {
  const id = current(), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([vsdxBytes(id)], { type: 'application/vnd.ms-visio.drawing' }));
  a.download = X.file.replace(/\.vsdx$/, '') + (id ? '.' + id : '') + '.vsdx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
document.querySelector('header .spacer').before(b);
window.__ixVisio = { bytes: vsdxBytes, current };
})();
