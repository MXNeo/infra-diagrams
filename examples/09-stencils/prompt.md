# 09 · Device fronts from Visio stencils

> Draw our Proxmox cluster with three S2 servers (24 × 2.5"), the S2X backup server and an S1 for monitoring, using
> the device fronts from our licensed stencils on SharePoint (the licence allows conversion). Once as a block
> diagram (our default style and the classic style), once isometric and as a rack with front and rear view.

**What it shows:** the skill searches the masters in the stencil folder (`node tools/stencil.mjs search`), converts
only the ones it needs to SVG (`extract`, no Windows needed) and stores them in the asset library. The scenes refer
to them with `"asset": "lib:<vendor>/<slug>"`. Vendor and models are fictitious ("Beispiel", German for "example";
stencil `Beispiel-Server.vssx`); the example applies only to your own or licensed stencils whose licence allows
conversion and copying. Many vendor stencils do not allow this (often only creating diagrams, no redistribution, no
public use).

| File | View | Usage |
|---|---|---|
| `scene.json` | 2d, hypermodern | device with `"asset": "lib:…"`, height from the aspect ratio, rear view as a separate device |
| `2d-classic.json` | 2d, classic | the same scene with `"design": "klassisch"` |
| `iso.json` | iso | `server-2u`/`server-1u` unchanged, brand per scene via `"components"`, fronts via `"brands"` (reuse) and one face directly |
| `rack.json` | rack | rack entries with `"asset": "lib:…"`, without `"use"` the height comes from the library (G6 = 6U) |

Beforehand (once per device, only if the licence allows conversion and copying):

```sh
node tools/stencil.mjs search <stencil-folder> "S2 front"
node tools/stencil.mjs extract <stencil-folder> "S2 24D 2.5 Front"      # -> lib:beispiel/s2-24d-2-5-front
node tools/stencil.mjs extract <stencil-folder> "S2X 24D 3.5 Front"
node tools/stencil.mjs extract <stencil-folder> "S1 10D 2.5 Front"
node tools/stencil.mjs extract <stencil-folder> "S2 8xPCI Rear"
node tools/stencil.mjs extract <stencil-folder> "G6 Front"
```

Images from stencils are **not** shipped (no `render.png` in this folder, `*.png` is ignored here). Render
internally: `node engine/render.mjs examples/09-stencils/scene.json --audience intern`. The external picture
(default) shows a neutral front with the vendor name as long as the brand is not cleared. Workflow and licence note:
[docs/stencils.md](../../docs/stencils.md).

View: 2d, iso, rack
