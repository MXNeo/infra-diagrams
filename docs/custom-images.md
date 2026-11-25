# Own device images: from an uploaded photo to a component

A user attaches a photo or front view of a device (for example a specific server model) in chat, and the skill turns
it into the front of a component in the diagram: on iso boxes, 2D devices and rack items. This works with Node.js
only (Claude, GitHub Copilot, Copilot Cowork), without Python, Pillow or `npm install`.

The image is not edited: it is copied unchanged (PNG, JPEG, WebP or SVG) and recorded as a **role** of a **brand** in
`brands.local.json`. If the device front is only part of the photo, the agent passes a **crop box**; the engine crops
at render time.

> **Rights and privacy.** Only use images the user has the right to use (own photos, material the vendor allows for
> this purpose). Uploaded images stay private: they live in the private `brands.local.json` and assets folder (in
> this repository both are gitignored), and they only appear in internal renders (`--audience intern`). External
> renders show the brand name on a neutral front until the brand is cleared (`"extern": true`, see
> [logo-usage.md](logo-usage.md)). Never commit uploaded images to a public repository.

## Example prompt

> Here is a photo of our new storage server (attached). Use it as the front of the three backup nodes in the rack
> diagram, it is a 2U device from "Acme".

What the agent does:

1. **Look at the image.** Find the device front in it (pixel coordinates of the top left and bottom right corner)
   and the rack units: a 19" front is about 10.86 : 1 per unit (1U ≈ 10.9 : 1, 2U ≈ 5.4 : 1, 4U ≈ 2.7 : 1). The
   label on the device or the user's words usually say it too.
2. **Pick brand and role.** Brand: a short id (`acme`), a known one from `brands.json` where it fits. Role by device
   type:

   | Role | Used by |
   |---|---|
   | `front-1u`, `front-2u` | servers (`server-1u`, `server-2u`; rack items with `"use": "server-2u"`) |
   | `front-storage-2u`, `front-backup-server`, `front-tape-library` | those device types; height follows the image (`fit`/`fitFront`) |
   | `front-switch-1u`, `front-switch-2u`, `front-ups-2u`, `front-patch-24` | those rack devices |
   | `front` | default role of a 2D device (`"asset"` names any other role) |
   | `mark` | logo (top faces, rack badges) |

3. **Add the image:**

   ```sh
   node infra-diagrams.mjs asset add work/upload/photo.jpg --brand acme --role front-2u --name "Acme" --crop 112,340,1890,668 --workspace work/B --json
   ```

4. **Use brand and role in the scene** (see below) and render with `--audience intern`.
5. **Upload** (workspace on SharePoint): the files under `"upload"` to their `"to"` path in folder B
   (`assets/acme-front-2u.jpg`, `brands.local.json`).

## The command

```
node infra-diagrams.mjs asset add <image> --brand <id> --role <role> [--name "<brand name>"] [--category <text>]
     [--crop x0,y0,x1,y1] [--workspace <B> | --brands-local <file>] [--json]
```

In this repository: `node tools/asset.mjs add …` with the same options.

| Option | Meaning |
|---|---|
| `<image>` | PNG, JPEG, WebP or SVG, recognised by content; copied unchanged as `<brand>-<role>.<ext>` |
| `--brand <id>` | lower-case id; a new brand gets `"extern": false` and `"status": "uploaded by user"` |
| `--role <role>` | role of the image, see the table above; an existing role of the brand is replaced |
| `--name`, `--category` | display name and category of the brand (new brands; `--name` also renames) |
| `--crop x0,y0,x1,y1` | front area in pixels of the image (SVG: viewBox units), top left and bottom right; stored in `brands.local.json`, applied at render time |
| `--workspace <B>` | image to `<B>/assets/`, entry in `<B>/brands.local.json` |
| `--brands-local <file>` | image to `assets/` next to that file, entry in it |
| neither | repository: `assets/local/` and `brands.local.json` in the project root (both gitignored); skill bundle: `./assets/` and `./brands.local.json` in the working folder, render with `--brands-local brands.local.json` |
| `--json` | result for agents: `size`, `crop`, `aspect`, `units` (rack units estimated from the aspect ratio), `warnings`, `use` (scene snippets), `next`, `files` (with `to` in a workspace) and `upload` |

The command checks the crop box against the image size, warns when the aspect ratio does not match the rack units
of the role (e.g. `front-2u` but the crop looks like 1U), when an image is large (it is embedded in every SVG that
uses it) and when the brand is not cleared for external renders. Running it again with the same image changes
nothing (`unchanged`).

Entry in `brands.local.json` (paths relative to that file):

```json
"acme": { "name": "Acme", "category": "", "extern": false, "status": "uploaded by user",
          "assets": { "front-2u": { "file": "assets/acme-front-2u.jpg", "crop": [112, 340, 1890, 668] },
                      "mark": "assets/acme-mark.png" } }
```

A role is either a path or `{ "file", "crop" }`. Relative paths are resolved against the folder of
`brands.local.json` (fallback: the project root, for older files with `assets/local/…`).

## In the scene

The same brand and role work in every view:

```json
{ "view": "rack", "racks": [ { "title": "Rack A1", "units": 16, "items": [
  { "u": 10, "use": "server-2u", "brand": "acme", "label": "BKP-01" } ] } ] }
```

```json
{ "view": "2d", "nodes": [ { "kind": "group", "id": "g", "at": [2, 2], "size": [16], "title": "Backup",
  "devices": [ { "id": "b1", "brand": "acme", "asset": "front-2u", "label": "bkp-01" } ] } ] }
```

```json
{ "components": { "server-2u": { "faces": { "front": { "brand": { "id": "acme" } } } } },
  "nodes": [ { "use": "server-2u", "id": "b1", "at": [0, 0, 0] } ] }
```

Height follows the image like a stencil front: 2D devices take the aspect ratio of the (cropped) image, iso boxes
with `fitFront` (`backup-server`, `storage-2u`, `tape-library`) and rack devices with `fit` take their height from
it; `server-1u`/`server-2u` keep their height and the image fills the front.

## How cropping works without image libraries

Node has no built-in image decoder, so the file is never re-encoded. The engine reads only the image size from the
file header (PNG, JPEG including the EXIF orientation, WebP, SVG viewBox), embeds the file once per SVG and shows
the crop box through a nested `<svg>` with that `viewBox`, which clips the rest. PNG, JPEG and WebP show in
Chrome/Edge (PNG export), browsers and Office; renderers without WebP support show nothing for WebP, so PNG or JPEG
is the safer choice.
