# Device fronts from Visio stencils

Device fronts are available as Visio stencils (`.vssx`): your own or licensed stencils **whose licence allows
conversion**. From such stencils this library fetches, **on demand**, exactly the device front a scene needs,
converts it into an SVG without Windows and without Visio, stores it in an asset library and uses it in the 2D
diagram, in the rack view and on iso boxes.

> **Check the licence yourself:** vendor stencils are subject to the licence terms of the respective vendor or
> source. This library contains no stencils and makes no statement about what is permitted: every user must check
> the licence of their own stencils before converting them, and may only carry out the steps below if the licence
> allows conversion and copying. **Only convert stencils whose licence allows conversion.** Many licences only allow
> creating diagrams and prohibit redistribution, modification, conversion into other formats and public use; vendor
> stencils from portals such as VisioCafe, for example, are generally not cleared for public use. So never pass on
> stencils, the asset library or images made from them, and never commit them to a public repository. The library
> lives internally (SharePoint/OneDrive); in this repository `asset-library/` is ignored. For images shown
> externally, the brand rules in [logo-usage.md](logo-usage.md) apply in addition.

## The workflow (SharePoint, Claude, GitHub Copilot, Copilot Cowork)

Two folders, both e.g. on SharePoint and synced locally or made available to the agent:

- **Stencil folder:** your own or licensed stencils, unchanged (`.vssx` or the `.zip` from the download).
- **Asset library:** what has already been converted from them, with `index.json`, and under `sources/` the stencils
  used, as the "Visio source" (only if the licence allows copying, otherwise `--no-source`).

The agent gets both folders and the skill. Everything runs on Node.js ≥ 18, without `npm install`, Linux included.
In Copilot Cowork the agent fetches the files into a working folder and afterwards uploads only the ones it
reports, see [cowork.md](cowork.md). There the stencil folder is read-only (folder A) and the library lives in a
workspace (folder B) that the skill sets up itself (`init`); all commands then take `--workspace <B>` instead of
`--lib`, and the catalogue of A grows in B on demand (`stencil catalog`; `search` suggests files not yet read). The
workflow below is the one without a workspace, using the fictitious vendor "Beispiel" (German for "example";
stencil `Beispiel-Server.vssx`):

1. **Prompt:** "Three S2 servers in a cluster, backup on an S2X …" (stencils whose licence allows conversion)
2. **Look in the library** to see whether the device is already there:
   ```sh
   node tools/stencil.mjs lib "s2" --lib <library>
   ```
3. **Otherwise search the stencils** (reads only `masters.xml`, a fraction of a second):
   ```sh
   node tools/stencil.mjs search <stencil-folder> "S2 front"
   ```
   Output: master name, view (front/rear/other), stencil file. Pick the matching master: the **bezel** (the closed
   front cover) unless the drive bays are asked for; then the configuration from the prompt (e.g. `S2 24D 2.5 Front` =
   24 × 2.5"). If the folder contains a catalogue
   `stencil-index.json` (`node tools/stencil.mjs index <stencil-folder>`), `search` searches it without opening a
   stencil; the agent then needs only this one file and afterwards fetches just the stencil named in `download`.
4. **Fetch** (only if the licence allows conversion and copying):
   ```sh
   node tools/stencil.mjs extract <stencil-folder> "S2 24D 2.5 Front" --lib <library>
   # -> lib:beispiel/s2-24d-2-5-front
   ```
   Copies the stencil once to `<library>/sources/beispiel/` (not with `--no-source`; if the licence does not allow
   a copy, always use `--no-source`), converts the master's device body to
   `<library>/beispiel/s2-24d-2-5-front.svg`, puts the entry next to it (`s2-24d-2-5-front.json`) and adds it to
   `<library>/index.json`. A second call changes nothing (same bytes, `unchanged`).
5. **Use:** in the scene set `"asset": "lib:beispiel/s2-24d-2-5-front"` (see below) and `"library": "<library>"`, or
   set `INFRA_DIAGRAMS_ASSET_LIBRARY=<library>`.
6. **Render:** `node engine/render.mjs <scene.json> --audience intern` (with the vendor image) or without
   `--audience` for the external audience (neutral front, as long as the brand is not cleared).
7. **Write back:** put the changed library (new SVG and sidecar, `index.json`, `sources/` if used) back into the
   SharePoint folder, so the next agent finds the device already there. With `--json` the list is under
   `"upload"`; before uploading `index.json`, fetch the current version and run `stencil reindex`
   ([cowork.md](cowork.md#cache-and-concurrent-agents)).

## CLI: `tools/stencil.mjs`

| Command | Effect |
|---|---|
| `search <folder \| stencil-index.json \| file> "<query>" [--view front\|rear\|other] [--json]` | Search masters; all words must appear in the stencil or master name, whole words first. `--json` with `download`, `bytes`, `local` |
| `extract <folder \| file> "<master>" [--lib <library>] [--vendor <vendor>] [--slug <name>] [--stencil <name>] [--no-source] [--png] [--json]` | Convert a master and put it into the library |
| `lib "<query>" [--lib <library>] [--json]` | Search the library, prints the `lib:` references |
| `index <stencil-folder> [--out <file>] [--json]` | Build the catalogue `stencil-index.json`: file, size, mtime, SHA-256, master names per stencil |
| `reindex [--lib <library>] [--rebuild] [--prune] [--json]` | Merge `index.json` with all sidecars; `--rebuild` from the sidecars only, `--prune` removes entries without a file |
| `catalog [<listing \| folder>] --workspace <B> [--partial] [--json]` | Listing of folder A (name, size, date) into the catalogue in B: new → `pending`, changed → `stale`, missing → `removed`; without a listing only merges the sidecars in `stencils/indexed/` |

With `--workspace <B>` (workspace, [cowork.md](cowork.md#zero-setup-two-folders-the-skill-does-the-rest)): library
`<B>/library`, catalogue `<B>/stencils/stencil-index.json`, no copy to `sources/` (unless `--source`);
`search "<query>"` and `extract "<master>" --stencils <local copy of A>` without a source argument; `index <file>`
reads fetched files into the catalogue of B; `extract` also records the master list of the stencil it read.

- **Formats:** detected by content, not by extension: `.vssx`, a renamed stencil (`.zip`, `.bin` …), ZIPs containing
  stencils and nested ZIPs. In folders, Office documents, JSON and images are skipped; old binary `.vss` files are
  reported.
- **`--no-source`:** no copy of the stencil to `sources/`; the entry names the origin under `source.origin` and the
  stencil's state under `source.sha256`.
- **Output list:** with `--json`, `extract`, `index` and `reindex` print every file with `status`
  (`created`/`updated`/`unchanged`), `bytes`, `sha256`, and under `upload` the files to upload.

- **Library location:** `--lib`, otherwise the environment variable `INFRA_DIAGRAMS_ASSET_LIBRARY` (the former name
  `ISO_ASSET_LIBRARY` still works), otherwise `asset-library/` in the project (ignored). In scenes: `"library"`
  (relative to the project), otherwise the same order.
- **Vendor (`--vendor`):** defaults to the first word of the stencil name (`Beispiel-Server.vssx` → `beispiel`). It is
  also the brand from `brands.json` for the internal/external audience.
- **`--png`:** additionally a PNG (1600 px wide, transparent) via headless Chrome/Edge (otherwise rsvg-convert or
  cairosvg, see [cowork.md](cowork.md#png-without-chrome)), for programs without SVG support.
- **`--json`:** machine-readable output for agents.
- If the same master appears in several stencils (e.g. drives), `extract` takes the first and names the others;
  choose a specific one with `--stencil <name>`.

Entry in `index.json` (and the same as the sidecar `beispiel/s2-24d-2-5-front.json`):

```json
"beispiel/s2-24d-2-5-front": {
  "vendor": "beispiel", "name": "S2 24D 2.5 Front", "view": "front", "u": 2,
  "file": "beispiel/s2-24d-2-5-front.svg", "size": [4000, 720.1], "aspect": 5.5548, "sha256": "6055f5…",
  "source": { "stencil": "sources/beispiel/Beispiel-Server.vssx", "origin": "Beispiel-Server.zip!Beispiel-Server.vssx",
              "master": "S2 24D 2.5 Front", "media": "visio/media/image151.emf", "sha256": "847408…" },
  "licence": "…"
}
```

`licence` holds a short notice that the image is vendor material from a Visio stencil.

`index.json` can be rebuilt from the sidecars at any time (`reindex`); if an entry is missing from the index, the
engine finds it via the sidecar. `extract` locks `index.json` briefly (`.index.lock`), reads it fresh and writes via a
temp file + rename, so concurrent calls do not lose an entry.

Fronts also have a `kind` (in `search` and `lib`, from the name): `bezel` (closed front cover), `bays` (drive bays: "24D
2.5", "8SFF", "no bezel") or `front` (the name does not say). At the same score bezels come first, unless the query asks
for bays ("24D", "SFF", "drives"); "front" in a query also finds bezels. When a search finds fronts but no bezel, the
bezels of the same stencils follow as `related: true` (their names often give only height and generation).

`view` comes from the master name: "Front" and "Bezel" (e.g. "2U 16G Bezel") are `front`, "Rear" is `rear`,
everything else `other`. `u` (height units) is set for fronts and rears when the name gives a height ("1U" … "4U"),
otherwise it is estimated from the aspect ratio: a 19" front is 482.6 mm wide and one U is 44.45 mm high, so about
10.86 : 1 per U (roughly 1, 2 or 6 U). For `view: "other"` (drives, power supplies) `u` stays empty.

## In the scene

Wherever an asset can be used today, `"lib:<vendor>/<slug>"` works too:

### 2D diagram (main use)

```json
{ "id": "pve1", "asset": "lib:beispiel/s2-24d-2-5-front", "label": "pve-01", "sub": "S2" }
```

The device takes the width of the group (or `w`); its **height follows from the aspect ratio** of the library image.
Without `"brand"`, the entry's vendor is the brand. Rear views are separate masters
(`lib:beispiel/s2-8xpci-rear`) and are used in the same way.

### Rack view

```json
{ "u": 18, "use": "server-2u", "asset": "lib:beispiel/s2-24d-2-5-front", "label": "PVE-01" }
{ "u": 4, "asset": "lib:beispiel/g6-front", "label": "GPU-01" }
```

With `use`, the device keeps its height and fallback front; without `use`, the height comes from the library (`u`).

### Iso boxes

The front of a component gets the library reference as the `asset` of its brand; everything else (dimensions,
fallback) stays from the component:

```json
{ "use": "server-2u", "id": "pbs", "at": [13, 1, 0],
  "faces": { "front": { "brand": { "asset": "lib:beispiel/s2x-24d-3-5-front" } } } }
```

It also works directly as the image of a face: `"image": { "src": "lib:beispiel/…", "fit": "stretch", "pad": 0 }`
(it then counts as a vendor image under the same rules). The fronts of `server-2u` (9 × 1.6) and `server-1u`
(9 × 0.8) match the aspect ratios of common 19" fronts (about 5.6 and 11).

### Reuse: point a role in `brands.json` at the library

Reuse comes first: a generic, vendor-neutral base (`server-2u`, `server-1u`) gets its vendor variant simply by the
scene setting the brand and the role `front-2u` pointing at a library image. Then the iso box, the rack device
`{ "use": "server-2u", "brand": "beispiel" }` and the 2D device `{ "brand": "beispiel", "asset": "front-2u" }` all
show the same front, without changing any component. For one scene:

```json
"brands": { "beispiel": { "assets": { "front-1u": "lib:beispiel/s1-10d-2-5-front", "front-2u": "lib:beispiel/s2-24d-2-5-front" } } },
"components": { "server-2u": { "faces": { "top": { "brand": { "id": "beispiel" } }, "front": { "brand": { "id": "beispiel" } } } } }
```

The same works permanently in `brands.json`, but only in an internal copy in which the library is available
everywhere; if an entry is missing, rendering stops with an error.

### Internal / external audience

Library images are vendor material and go through the same logic as logos and front images you supply yourself: for
the internal audience (`--audience intern`) the image appears; for the external audience only if the vendor's brand
has `"extern": true` in `brands.json`. Otherwise you get the neutral fallback front with the vendor name (2D, rack)
or the component's `fallback` (iso), and `render.mjs` reports each replacement of an image by text (vendor and
`lib:` reference). Vendors that `brands.json` does not know count as not cleared.

### Missing entries

If the library or an entry is missing, rendering stops with a message that names the search commands, e.g. that
`lib:beispiel/s3-front` is not in `…/asset-library/index.json`, followed by the commands to search the library
(`node tools/stencil.mjs lib "s3 front" --lib "…"`) and to fetch it from the stencils
(`node tools/stencil.mjs search <stencil-folder> "s3 front"`).

## How the conversion works

A `.vssx` is a ZIP (OPC). `visio/masters/masters.xml` lists the masters (`NameU`, relationship) →
`masterN.xml` → its relationships → `visio/media/imageK.emf`. A master often has several images (LED strips,
watermark text); the device body is the one with the largest image frame. Reading needs no dependencies
(`tools/zip.mjs`: central directory + `zlib.inflateRaw`, `tools/vssx.mjs`: masters and media).

`engine/emf.mjs` plays back the EMF's GDI records the way Windows does and writes a compact SVG with a `viewBox`,
cropped to the content (4000 units wide). Supported: header, mapping modes/window/viewport, world transforms,
SaveDC/RestoreDC, pens/brushes/fonts, polygons and lines (16 and 32 bit), rectangle, rounded rectangle, ellipse,
paths (fill/stroke, Bézier), clipping (`clip-path`), bitmaps (`StretchDIBits`, mask pairs SRCAND/SRCPAINT → PNG
with alpha), text (`ExtTextOutW`), gradient fill. Many stencils are "EMF+ Dual": next to the GDI+ records (in
comments) there is a complete GDI version, which is what gets drawn. Pure EMF+ files produce a warning.

Tested against the Windows renderer (Pillow/GDI) with several hundred masters from server stencils in "EMF+ Dual"
format: converted without warnings; in the image comparison (fronts, rears, 1/2/6 U, drives, power supply, bezel)
the differences come only from anti-aliasing and hairlines: GDI draws lines under 1 px at least 1 px wide, the SVG
draws them thinner, true to scale.

**Photo bodies (JPEG, PNG, BMP, GIF, WebP):** some masters carry a photo instead of an EMF (in the field: tape
library fronts as JPEG, about 738 × 200 px → 3 U, and rears as PNG with transparency). Every medium competes by its
native frame (EMF in 0.01 mm, rasters by their pixel size from the file header at 96 dpi), so with several images in
one master the largest is the body; media the library can take win over TIFF/WMF. `tools/vssx.mjs` (`rasterToSvg`)
wraps the body unchanged in an SVG of its pixel size (`<image href="data:image/jpeg;base64,…">`): JPEG stays JPEG,
PNG stays PNG (transparency kept), GIF and WebP as they are, an uncompressed BMP is stored as PNG (some SVG viewers
cannot show BMP; a compressed BMP stays `image/bmp` with a warning). The library keeps one file type, so `lib:`
references, rack units from the name or aspect ratio, 2D, rack and iso work as for an EMF front, and extern still
shows the neutral front. The sidecar notes `"converter": "raster"` and `"format": "jpeg"` (an EMF front:
`"converter": "emf"`). Nothing is redrawn or scaled down: the photo looks as the vendor shot it, in its resolution.

**Not taken over, with a clear message (exit code 1):** TIFF (browsers cannot show it: convert it to PNG),
WMF, and geometry-only masters (Visio shapes without any image, e.g. rack enclosures: use a generic component or the
rack view). Old binary `.vss` files are reported as before.

**Formats in the catalogue:** `stencil index` (and `extract`/`catalog` in a workspace) records per stencil a
`"formats"` map with the body format of every master that is not an EMF (`jpeg`, `png`, `gif`, `bmp`, `webp`,
`tiff`, `wmf`, `geometry`); a master not listed has an EMF body. `stencil search` shows it per hit (`"fmt"`; `null`
for catalogues of older versions) and, at the same score, lists masters with a convertible front first, so an agent
picks a stencil that works before downloading it.

## Windows batch route

`tools/stencil_import.py` (Python with Pillow, Windows only) converts whole stencils into PNGs in one go and writes an
`index.json` in the same format; the engine reads both. For on-demand use and all other systems, `tools/stencil.mjs`
is the way.

## Limits

- EMF media are converted to vector SVG; JPEG, PNG, BMP, GIF and WebP bodies are embedded as raster images (see
  above). TIFF and WMF are not supported (`extract` says so).
- Masters that consist only of Visio geometry (no embedded image) are not supported.
- The image crop a Visio shape may set (`ImgOffsetX/Y`, `ImgWidth/Height`) is ignored; the whole medium is taken.
- The front shows the device as the vendor draws it (e.g. white gaps between the bays); the library SVGs are
  50–700 KB and are embedded once per scene, even when used several times.
- Images shown externally still need the brand clearance (`"extern": true` in `brands.json`).
