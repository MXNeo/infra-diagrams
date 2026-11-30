# infra-diagrams

infra-diagrams draws IT architecture diagrams (2D block diagrams, isometric 3D pictures and rack elevations) from a
small JSON scene, deterministically (same scene, byte-identical SVG) and with nothing but Node.js. It ships as an
Agent Skill for Claude (Claude Code, claude.ai), GitHub Copilot and Microsoft 365 Copilot Cowork: you describe the
environment in plain language, the assistant writes the scene, the engine draws it, and you fine-tune the result in
a browser editor.

<table>
<tr>
<td><a href="examples/01-proxmox-dr-site/"><img src="examples/01-proxmox-dr-site/render.png" alt="Proxmox cluster with backup chain and DR site, isometric"></a><br><sub><b>3D:</b> a Proxmox cluster with backup chain, tape, cloud copy and a DR site behind a site-to-site VPN</sub></td>
</tr>
</table>

## How it works

1. **Describe** the environment in plain language (English or German): sites, devices, connections, what matters.
2. **The assistant builds it** (Claude, GitHub Copilot, Microsoft 365 Copilot Cowork with this Agent Skill): it writes
   an environment model or a scene and renders 2D, 3D and rack pictures in the design you ask for.
3. **Fine-tune in the editor:** one offline HTML page (no server, no install): move devices and sites, edit labels,
   connect, add VMs, markers and notes; 3D and racks follow the drawing live.
4. **Export or hand it back:** SVG, PNG or a Visio file straight from the page (Modern or Classic, in your company
   colours), or give the saved page back to the assistant, which renders the final pictures, a Visio file or an
   interactive documentation page from it.

<table>
<tr>
<td width="50%"><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/screenshot-whiteboard-2d.png" alt="Whiteboard editor, 2D drawing with a device selected"></a><br><sub><b>Editor, 2D:</b> the drawing with a device selected in the Inspect panel</sub></td>
<td width="50%"><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/screenshot-whiteboard-3d.png" alt="Whiteboard editor, 3D view generated from the drawing"></a><br><sub><b>Editor, 3D:</b> generated live from the drawing, with the Annotate bar</sub></td>
</tr>
</table>

## Choose your design

Two designs, one switch: the default **hypermodern** design (dark background, gradients, glows only where you ask)
and the **classic** design (a light page, cards with thin outlines, shaded grey device bodies in 3D, the way you know
it from Visio). Say "use the classic style" or put `"design": "classic"` in a scene or in the environment model;
nodes and coordinates stay the same. Your company colours go on top of either ([docs/designs.md](docs/designs.md)).

<table>
<tr>
<td width="50%"><a href="examples/15-generic-and-marks/"><img src="examples/15-generic-and-marks/render-iso.png" alt="Two sites with generic components, VMs and markers, default design"></a><br><sub><b>hypermodern</b> (default)</sub></td>
<td width="50%"><a href="examples/15-generic-and-marks/"><img src="examples/15-generic-and-marks/render-iso-classic.png" alt="The same scene in the classic design"></a><br><sub><b>classic</b> (<code>"design": "klassisch"</code>)</sub></td>
</tr>
</table>

## One scene, three views

The same head office from one environment model as a 2D block diagram, in 3D and as rack elevations, in both designs
([example 16](examples/16-one-scene-two-designs/)).

<table>
<tr><th></th><th>hypermodern</th><th>classic</th></tr>
<tr>
<td><b>2D</b></td>
<td width="48%"><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-2d.png" alt="Head office, 2D block diagram, default design"></a></td>
<td width="48%"><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-2d-classic.png" alt="Head office, 2D block diagram, classic design"></a></td>
</tr>
<tr>
<td><b>3D</b></td>
<td><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-iso.png" alt="Head office, isometric, default design"></a></td>
<td><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-iso-classic.png" alt="Head office, isometric, classic design"></a></td>
</tr>
<tr>
<td><b>Rack</b></td>
<td><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-racks.png" alt="Head office, two racks, default design"></a></td>
<td><a href="examples/16-one-scene-two-designs/"><img src="examples/16-one-scene-two-designs/render-racks-classic.png" alt="Head office, two racks, classic design"></a></td>
</tr>
</table>

## 3D: composed on the model, or on its own

The generated 3D picture is a regular layout: by default each site's devices stand in labelled pods (network,
compute, storage) with linked devices in line and straight links; other arrangements (`flow`, the tier rows of earlier
versions, `hub`, `pipeline`, `compact`) are one key away (`layout.isoStyle.arrangement`), and the editors switch them
from a dropdown. A **3D layout layer** on the model makes it a composed picture
without describing anything twice: sizes, emphasis, platforms, numbered data flows, captions, all keyed by the model's
ids, so 2D and racks stay in step. The assistant writes the layer in two passes from a layout report; you can refine
it in the editor's 3D view. When you only want one presentation picture, ask for "3D only": the assistant then writes
the iso scene directly, with the whole vocabulary ([docs/iso-layer.md](docs/iso-layer.md)).

<table>
<tr>
<td width="50%"><a href="examples/13-environment-model/"><img src="examples/13-environment-model/render-iso.png" alt="Two sites generated from the model"></a><br><sub><b>Generated</b> from the model (example 13)</sub></td>
<td width="50%"><a href="examples/19-3d-layer/"><img src="examples/19-3d-layer/render-iso.png" alt="The same model with a 3D layout layer"></a><br><sub><b>The same model + a 3D layer:</b> hero cluster, slim switches, backup chain as numbered beams on a platform (example 19)</sub></td>
</tr>
<tr>
<td colspan="2"><a href="examples/18-3d-only/"><img src="examples/18-3d-only/render.png" alt="A 3D-only presentation picture of a hybrid setup"></a><br><sub><b>3D only:</b> a presentation picture written directly as an iso scene: hero cluster, cloud services, numbered flows, air gap (example 18)</sub></td>
</tr>
</table>

## More examples

From a single branch office to four sites, from floors to a single rack. Every picture links to its folder with the
prompt and the scene; the full list with thumbnails is in [examples/](examples/).

<table>
<tr>
<td colspan="2"><a href="examples/10-metro-storage-cluster/"><img src="examples/10-metro-storage-cluster/render-iso.png" alt="Metro storage cluster across two data centres and a quorum site"></a><br><sub><b>Metro storage cluster:</b> two data centres and a quorum site, numbered data flows (also as 2D and racks)</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/17-many-sites/"><img src="examples/17-many-sites/render-iso.png" alt="Four sites in rows of two"></a><br><sub><b>Many sites:</b> four sites in rows of two going into the depth</sub></td>
<td width="50%"><a href="examples/05-logos-internal-external/"><img src="examples/05-logos-internal-external/render-extern.png" alt="Small branch office"></a><br><sub><b>Small branch office:</b> firewall, two servers, three clients (with and without logos)</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/02-floors/"><img src="examples/02-floors/render.png" alt="Three floors with a riser"></a><br><sub><b>Floors:</b> three levels connected through a riser</sub></td>
<td width="50%"><a href="examples/04-rack-view/"><img src="examples/04-rack-view/render.png" alt="Two racks"></a><br><sub><b>Rack only:</b> two racks with status, no other view needed</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/03-block-diagram-2d/"><img src="examples/03-block-diagram-2d/render.png" alt="2D block diagram"></a><br><sub><b>Block diagram only:</b> link types, out-of-band network, legend</sub></td>
<td width="50%"><a href="examples/06-design-classic/"><img src="examples/06-design-classic/render.png" alt="Small office, classic design"></a><br><sub><b>Small office, classic:</b> a one-page network overview for a law firm</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/15-generic-and-marks/"><img src="examples/15-generic-and-marks/render-2d.png" alt="Generic components, docked VMs and annotations in 2D"></a><br><sub><b>Generic components, VMs, markers:</b> load balancer, database, workstation, VMs on their hosts, numbered markers</sub></td>
<td width="50%"><a href="examples/07-company-palette/"><img src="examples/07-company-palette/render.png" alt="Company palette"></a><br><sub><b>Company palette:</b> three colour roles replace cyan everywhere</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/14-interactive/"><img src="examples/14-interactive/screenshot-virtual-path.png" alt="Interactive export showing the layer-2 path of a VM"></a><br><sub><b>Interactive export:</b> one offline page; here the layer-2 path of a VM with a broken VLAN</sub></td>
<td width="50%"><a href="examples/11-glow-on-request/"><img src="examples/11-glow-on-request/render-iso.png" alt="Glow on request"></a><br><sub><b>Glow on request:</b> only the cluster glows, nothing else</sub></td>
</tr>
<tr>
<td colspan="2"><a href="examples/12-dual-site-mirror/"><img src="examples/12-dual-site-mirror/render-iso-symmetric.png" alt="Two strictly symmetric sites"></a><br><sub><b>Two mirrored sites:</b> one site template, strictly symmetric, active-active storage as a relation arc</sub></td>
</tr>
</table>

Device fronts from your own or licensed Visio stencils (where the licence allows conversion) work in all three views
([example 09](examples/09-stencils/), [docs/stencils.md](docs/stencils.md)); this repository ships no pictures of
them, every front you see above is a neutral drawing.

## Features

- **Three views:** isometric (`nodes`), 2D block diagram (`"view": "2d"`), rack (`"view": "rack"`), plus stacked
  levels/floors in the iso view.
- **Two designs and your company palette:** `"design": "hypermodern"` (default) or the classic design
  (`"klassisch"`), your own colours with `"colors"`, link types with `"links"`, bundles with `"bond"`.
- **Environment model, editor, Visio:** one model for 2D, iso and rack (with an optional 3D layout layer for a
  composed 3D picture), the whiteboard editor for hand adjustments (one
  offline HTML file), a `.vsdx` export to keep editing in Visio and an interactive offline page with device details
  for documentation.
- **Brands internal/external:** logos and device images from a brand register; the external picture shows them only
  for cleared brands, otherwise the vendor name as text and a neutral device front. One switch, no second picture to
  build.
- **Generic components, VMs and annotations** for everything without a device front: neutral shapes with an icon, VMs
  docked to their hosts, numbered markers, tags, plates and callouts that stay anchored in every view.
- **Device fronts from Visio stencils** when needed, without Windows and without Visio (your own or licensed
  stencils whose licence allows conversion), or from a photo of your own device, kept locally in your workspace.
- **Legend** fills itself from badges, beams, tunnels, bundles, status, link types and markers.
- **Deterministic:** the same scene gives the same SVG byte for byte; there is no randomness and there are no
  timestamps in the result. **No dependencies:** only what Node.js ships with, no `npm install`.
- **Curated building blocks:** every component went through an A/B review; the skill picks them from the catalogue
  ([docs/catalog.md](docs/catalog.md)) and follows the layout rules ([LESSONS.md](LESSONS.md)).

## How to use it: operating modes

You talk to the skill in plain language (English or German); it writes the scene, renders it and hands back the
SVG (and a PNG where a renderer is available). The prompts below are ready to copy: replace the parts in
`<angle brackets>`.

### 1. Basic: choose the view and the style

> Draw our branch office as an **isometric diagram**: a FortiGate on the internet, a three-node Proxmox cluster, a
> backup server and two client segments. Number the backup paths and add a legend.

> Draw the same environment as a **2D block diagram** for the documentation, with the link types in the legend.

> Draw the **rack elevations** for rack A1 (42U) and rack B1 (24U): two patch panels, two core switches, the
> firewall in U35, three 2U servers from U24 upwards and two UPS units at the bottom.

Add the style to any of them:

- "… **use the hypermodern style**": the default look (dark background, gradients; glows only where you ask for one).
- "… **use the classic style**": white cards with navy header bars, the way you know it from Visio (design id
  `klassisch`).
- "… **use our palette: accent #2BD9A8, strong accent #0F6B57, soft accent #8AF0D2**": your company colours replace
  cyan everywhere (beams, badges, tags, edges). The three accent roles are enough; everything else that carries the
  house colour follows them.
- "… I need it twice: **internal** with vendor logos and **external** for the customer without logos."

Details: [docs/designs.md](docs/designs.md), [examples/](examples/).

### Language: English or German

`"language": "de"` in a model (or in a scene, or as `defaults.language` of a workspace, or `--language de` on `model`,
`render`, `interactive` and `editor`) gives everything the tools write themselves in German: legends, device roles,
titles of pods and racks, rack units (HE), the interactive page, the whiteboard and the labels of the Visio shape data.
The default is English. Your own texts (labels, titles, names) are never translated; keys, ids and the CLI stay English.
The whiteboard's menu switches the language of the page and of the drawing, and saves it in the drawing.
`engine/i18n.mjs` holds the German of the pictures, `tools/i18n-whiteboard.mjs` and `tools/i18n-interactive.mjs` that of the
pages; `node tools/i18n-check.mjs` lists texts of the pages that have no German yet.

### 2. Your own device images by upload

> Here is a photo of the front of our `<vendor model>` (attached). Build a component from it and use it for the
> three hosts.

What happens: the agent crops and straightens the image, normalises it to the device's format (rack units, aspect
ratio) and saves it in the local assets of your workspace. It registers the image as a front of that brand in
`brands.local.json` and uses it in the scene. Internal pictures show the image; external pictures show it only once
you mark the brand as cleared (`"extern": true`), otherwise the vendor name on a neutral front.

- **Only upload images you may use** (your own photos, or vendor material whose terms allow it).
- The images stay local or in your workspace (`assets/local/`, `brands.local.json`, workspace folder); they never go
  into this repository.

Exact steps and commands: [docs/custom-images.md](docs/custom-images.md)
(in preparation).

### 3. Linking a stencil folder

> The Visio stencils are in `<file share or SharePoint folder>`. Search there for matching devices and convert what
> you need (only stencils whose licence allows conversion).

The skill only reads in that folder. It catalogues the stencil files, searches the masters (for example
"S2 front"), converts only the device fronts it needs to SVG (no Windows, no Visio) and stores them in the asset
library; scenes refer to them as `"asset": "lib:<vendor>/<device>"`. **Check the licence yourself:** many vendor
stencils only allow creating diagrams and forbid conversion, redistribution and public use. Details:
[docs/stencils.md](docs/stencils.md).

### 4. Output and workspace folder

> Use `<file share or SharePoint folder>` as your output and workspace, and maintain your own device library there.

On the first call the skill sets up the folder itself and from then on reuses and extends it; it never deletes or
renames anything there:

| In the workspace | Purpose |
|---|---|
| `infra-diagrams.json` | settings: default design, company colours, link types, legend, audience, stencil location |
| `library/` | your device library: converted stencil fronts (`<vendor>/<device>.svg` + `.json`, `index.json`) |
| `stencils/stencil-index.json` | catalogue of the stencil folder: which files exist, which devices they contain |
| `brands.local.json` | your own logo clearances and device images |
| `scenes/` | the scene (JSON) of every diagram, for re-rendering and changes |
| `out/` | the finished images (SVG, PNG) |

- **Microsoft 365 Copilot Cowork:** two SharePoint folders (stencils read-only, workspace read and write); setup,
  limits and the upload rules: [docs/cowork.md](docs/cowork.md).
- **Locally (Claude Code, GitHub Copilot, any shell):** a normal folder works the same way:

  ```sh
  node <skill-folder>/infra-diagrams.mjs init --workspace ~/diagrams          # set up once (creates only what is missing)
  node <skill-folder>/infra-diagrams.mjs render scene.json --workspace ~/diagrams   # library, settings, out/ and scenes/ from there
  ```

  From a checkout of this repository: `node tools/workspace.mjs init --workspace <folder>` and
  `node engine/render.mjs <scene.json> --workspace <folder>`.

### 5. Everything combined

> Draw our new site as an isometric diagram and as rack elevations, in the classic style with our palette
> (accent #1E6FD9, strong accent #0B3D91, soft accent #8FB8F2). The three hosts are `<vendor model>`: here is a photo
> of the front (attached), build a component from it and use it for all three. The Visio stencils for the switches
> and the storage are in `<stencil folder>`: search there and convert only what the licence allows. Use
> `<workspace folder>` as output and workspace and add the new devices to our library there. I need an internal
> version with logos and an external one for the customer proposal.

### Roadmap / planned

- **Reusing existing Visio diagrams (`.vsdx` import): planned, not implemented yet.** (Exporting to Visio works, see
  [Visio export](#visio-export); this item is about reading finished drawings.) The intended prompt:

  > Our finished Visio diagrams are in `<folder>`. Reuse their layouts and building blocks for the new diagram.

  The idea is to read finished drawings (pages, groups, positions, device shapes) and turn their layout into a scene.
  So far this has only been evaluated; today the skill reads stencils (`.vssx`), not finished diagrams.

## Requirements

- **Node.js ≥ 18** (developed with Node 22). Nothing else for SVG.
- **PNG is optional:** Chrome or Edge (headless; a different path via `CHROME=<path>`), otherwise `rsvg-convert` or
  Python with `cairosvg`. Without a renderer only the SVG is produced; Word, PowerPoint, Teams and browsers show it
  directly.
- Optional, only for your own image assets: Python 3 with Pillow and NumPy (`tools/asset.py`).
- Environment variables (all optional; the flags `--lib`, `--png` are better): `INFRA_DIAGRAMS_ASSET_LIBRARY`
  (location of the asset library), `INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off` (fix the PNG renderer),
  `INFRA_DIAGRAMS_CHROME_NO_SANDBOX` (Chrome on Linux without sandbox), `CHROME`, `BRANDS_LOCAL`.

## Quick start (local)

```sh
git clone <URL of this repository> infra-diagrams && cd infra-diagrams
node engine/render.mjs examples/03-block-diagram-2d/scene.json
# -> out/scene-extern.svg + out/scene-extern.png

node engine/render.mjs examples/05-logos-internal-external/scene.json --audience intern   # with the demo brand's logo
node tools/audience.mjs examples/05-logos-internal-external/scene.json                    # internal and external side by side
```

Options of `engine/render.mjs`: `--audience intern|extern` (default extern), `--scale N` (pixel density of the PNG,
default 2), `--transparent`, `--out <dir>` (instead of `out/`), `--lib <library>` (asset library from stencils),
`--brands-local <file|off>`, `--png auto|on|off` (default auto: without a renderer only SVG),
`--workspace <folder>`, `--json` (list of the written files, for agents).

## Installing the skill

The skill is **one folder**: `SKILL.md` plus the bundled engine `infra-diagrams.mjs`, the data bundle
`infra-diagrams-data.json` (components, designs, colours, brand register) and reference documents. It is built from
the repository; `skills/infra-diagrams/` alone only holds the source of `SKILL.md` and is **not** enough.

```sh
node tools/pack-skill.mjs          # -> dist/skill/ (the skill folder), dist/infra-diagrams-skill.zip, dist/cowork-diagnose-skill.zip
node tools/pack-skill.mjs --verify # also check the package against the engine (byte-identical SVGs)
```

Ready-made ZIPs are also attached to the releases (same content). Layout of the ZIP:

```
infra-diagrams-skill.zip
└── infra-diagrams/
    ├── SKILL.md                   workflow for the agent
    ├── infra-diagrams.mjs         engine + tools in one file: check, render, stencil, init, status
    ├── infra-diagrams-data.json   components, designs, tokens.json, brands.json, images of the demo brand
    ├── README.md, catalog.md, examples.md, LESSONS.md, designs.md, stencils.md,
    │   logo-usage.md, building-components.md, cowork.md   (reference for writing scenes)
    └── LICENSE, NOTICE            licence and notices (also in cowork-diagnose-skill.zip)
```

The skill always finds its engine next to `SKILL.md` (`infra-diagrams.mjs` reads the data bundle from the same
folder); it needs no checkout of this repository and never writes into the skill folder (output to `./out` or
`--out`). Check after installing: `node <skill-folder>/infra-diagrams.mjs check`.

### a) Claude Code

```sh
node tools/pack-skill.mjs --install ~/.claude/skills              # for all projects: ~/.claude/skills/infra-diagrams/
node tools/pack-skill.mjs --install <project>/.claude/skills      # for one project only (can be committed with it)
```

Or unpack the release ZIP there (it contains the folder `infra-diagrams/`). Claude Code finds the skill by itself;
just ask: "Draw me a block diagram: FortiGate HA on the internet, three hosts, SAN, backup."

### b) claude.ai

Upload `infra-diagrams-skill.zip` in the settings under capabilities (skills); code execution must be enabled. The
skill renders in the sandbox and returns SVG (and PNG if a renderer is available there); `infra-diagrams.mjs check`
shows what the environment can do.

### c) GitHub Copilot (VS Code agent mode, Copilot CLI, cloud agent)

Put the skill folder into a repository so that every Copilot agent there finds it, or store it personally:

```sh
node tools/pack-skill.mjs --install <your-repo>/.github/skills   # -> .github/skills/infra-diagrams/ (commit it)
node tools/pack-skill.mjs --install ~/.copilot/skills            # personal, for all repositories
```

The cloud agent needs Node.js ≥ 18 in its environment (available on GitHub runners).

### d) Microsoft 365 Copilot Cowork

1. Unpack the ZIP and copy the contents of `infra-diagrams/` in OneDrive to `/Documents/Cowork/skills/infra-diagrams/`,
   and `cowork-diagnose/` to `/Documents/Cowork/skills/cowork-diagnose/`.
2. **First test:** attach a Visio stencil (`.vssx`) in Cowork and say "run the Cowork diagnosis". The report shows
   the Node version, write access, binary access, the PNG route and the persistence of the sandbox.
3. Create two SharePoint folders: **A – stencils** (read-only, the vendors' original stencils, ideally one `.vssx`
   per file) and **B – workspace** (read and write, empty at first).
4. Name both folders in the first prompt. The skill sets up B itself (`init`: `infra-diagrams.json`, `library/`,
   `stencils/stencil-index.json`, `brands.local.json`, `scenes/`, `out/`, `README.md`), then uses and extends B on
   every call; it never writes to A.

Workflow, limits (20 files, 5 MB per file; the package has 14 extra files, about 1.3 MB) and failure patterns:
[docs/cowork.md](docs/cowork.md).

## Prompt examples

Every folder in [examples/](examples/) has the prompt (`prompt.md`), the generated scene or model and the picture;
[examples/README.md](examples/README.md) lists them all with a thumbnail. Regenerate all pictures (needs Chrome or
Edge): `node tools/examples.mjs`.

## Designs and company palette

`"design": "klassisch"` (the classic design) switches a scene from the default look `hypermodern` to a plain style
without changing nodes or coordinates. The corporate colour comes with three colour roles:

```json
{ "colors": { "accent": "#2BD9A8", "accentStrong": "#0F6B57", "accentSoft": "#8AF0D2" }, "nodes": [ … ] }
```

Beams, badges, tags and edges follow automatically. Link types (`lan`, `wan`, `san`, `backup`, `replication` … or
your own under `"links"`) and component values per scene (`"components"`): [docs/designs.md](docs/designs.md).

## Logos and brands

All components and rack devices are **vendor-neutral**: a `server-2u` is a generic server, a `firewall` a generic
firewall. A brand only appears where a scene sets it explicitly (iso via `"components"` or `faces` on the node, rack
with `"brand"` on the entry, 2D with `"brand"` + `"asset"`).

`brands.json` only contains names and categories of vendors, **no logos and no device images**. Without an image
the engine draws the name as text and a neutral device front, internally and externally. The only brand with images
is the fictitious demo brand "Example Networks" (own drawing, `tools/gen/example-networks.mjs`), so that example 05
can show the feature.

Every user brings their own logos and device images, locally and untracked:

```sh
cp brands.local.example.json brands.local.json   # clearances ("extern": true), your own images under "assets"
mkdir -p assets/local                            # image files go here (listed in .gitignore)
```

`--audience intern` shows every registered image, `extern` (default) only those of cleared brands. How to check and
register a brand: [docs/logo-usage.md](docs/logo-usage.md). Where the documentation and the examples talk about
vendor logos or photos, they mean such locally added files.

## Device fronts from Visio stencils

`node tools/stencil.mjs search|extract …` fetches exactly the device front you need from a Visio stencil, converts
it to SVG without Windows and Visio and stores it in an asset library; scenes refer to it with
`"asset": "lib:<vendor>/<slug>"` ([docs/stencils.md](docs/stencils.md)).

> **Check the licence yourself:** vendor stencils come with their own licences, which often forbid redistribution,
> modification and public use. Check the licence of your stencils before converting; convert only if the licence
> allows conversion and copying. **Never commit** or publish stencils, the asset library (`asset-library/`,
> ignored) or images made from them.

## Environment model and editor

For larger environments the agent writes one **environment model** (`*.model.json`: sites, devices by type, links,
relations, generic components, VMs, annotations, optional layout overrides) instead of three scenes;
`tools/model.mjs` generates the 2D, iso and rack scenes from it ([example 13](examples/13-environment-model/),
[example 16](examples/16-one-scene-two-designs/)). Devices with `"site": "*"` repeat for every site, `count` or `members` makes a
device group, further sites are laid out mirrored in rows of two ([example 17](examples/17-many-sites/)). A switch linked to
storages only stands in the row below them (`"tier": "backend"`). A link end is a
device, a device group or one of its members: `{ "from": "sw-a1", "to": "sw-a2", "type": "lan", "label": "2 x QSFP28", "count": 2 }`
is an inter-switch link inside the group, drawn between the two members (`count`: parallel lines).

An optional **3D layout layer** in the model changes only the 3D picture, keyed by model ids: places (`move`, `near`,
`row`), sizes (`small`, `slim`, `large`), `hero` and `glow`, site zones, labels, platforms and levels, links as beams
with numbered steps and own routes, and free 3D decorations (captions, dimension arrows, air gaps, extra zones, legend
rows), and the arrangement of the 3D picture (`pods` by default; `flow`, `hub`, `pipeline`, `compact`).
`--layout` returns a layout report (the arrangement used, every device's place and box, every zone and link path, overlaps) for a
precise second pass. For a one-off picture, `model detach` turns the 3D scene into a free scene that `model diff` /
`model apply` keep in step with later model changes ([docs/iso-layer.md](docs/iso-layer.md),
[example 19](examples/19-3d-layer/)).

The **whiteboard** is the editor for it (screenshots under [How it works](#how-it-works)): one self-contained HTML
file, no server and no network, so it also works from a synced SharePoint/OneDrive folder. Draw or move sites,
devices and links like on a whiteboard; 3D and Racks are generated live from the drawing; Inspect, Add and Issues
panels; generic components and VMs (drag a VM onto a host to dock it); numbered markers, tags, name plates, icons and
callouts; in 3D, pick the arrangement, drag devices, shape site zones and link routes, set sizes, hero and platforms, add 3D texts,
dimension arrows and air gaps (the model's 3D layout layer). **Save** (Ctrl+S) writes the page again with the edited model inside; **Export** writes SVG or PNG of the
view shown.

```
node tools/make-whiteboard.mjs examples/16-one-scene-two-designs/head-office.model.json [--out f.whiteboard.html]
node infra-diagrams.mjs editor head-office.model.json --whiteboard [--out …]          (skill bundle)
node infra-diagrams.mjs editor head-office.whiteboard.html --extract                  edited model back as JSON
node infra-diagrams.mjs model head-office.model.json --out scenes/                    scenes of every view
```

A simpler form editor for models still exists (`node tools/edit.mjs <model.json> [--open]` as a local server,
`--standalone` as one file); the local server's **Export** writes SVG/PNG of every view and a Visio file.

## Visio export

Every scene can also go to Microsoft Visio as a `.vsdx`, without Visio and without dependencies:

```
node tools/vsdx.mjs export <scene.json> [<scene2.json> ...] [--out f.vsdx] [--audience intern|extern] [--images auto|on|off]
node tools/vsdx.mjs check <file.vsdx>                         structural check, no Visio needed
node infra-diagrams.mjs vsdx export … | vsdx check …          (skill bundle)
```

Several scenes give one document with a page per scene. **2D** and **rack** become native Visio shapes (groups,
devices, cabinets with unit numbers, legend); 2D links are dynamic connectors **glued** to connection points, so they
follow when a block is moved. **Iso** pages are the drawn picture converted to polygons, lines and texts (one group
per node, no glows). Device fronts become pictures only where a PNG renderer exists. The local editor's **Export**
writes the same `.vsdx` with a page per view.

This is a first version: the files are checked structurally (package parts, XML, shape ids, glue); feedback from
real Visio use is still pending.

## Interactive export

One offline HTML page per environment model: all views as tabs, hover highlight, a side panel with search,
site / role / network filters and a detail view per device, deep links and a print layout for PDF
([example 14](examples/14-interactive/)). Device details (hostname, management address, interfaces, role, OS, notes,
documents) live in a sidecar `*.details.json` next to the model ([docs/details.md](docs/details.md)); an optional
virtual layer (virtual switches, port groups, uplinks, VMs) traces and checks the layer-2 path of every VM up to its
gateway ([docs/details.md](docs/details.md#virtual-layer)).

```
node tools/interactive.mjs two-site.model.json [--audience intern|extern] [--details on|off|masked] [--appendix csv|md] [--arrangements all] [--visio on]
node infra-diagrams.mjs interactive …                         (skill bundle)
```

`intern` pages show all details, `extern` pages none (forced), `masked` only role, OS family, interface names,
networks and VLANs on explicit request. Every build checks the details (unknown ids, addresses outside their
network, duplicates) and runs a leak check that fails the build if a value the level must not show ends up in the
page or the CSV / Markdown appendix. `--arrangements all` adds a dropdown to the iso view that switches the 3D
arrangement in place (each style rendered into the page). `--visio on` adds a *Visio (.vsdx)* download of the views,
built at export time and embedded in the page (the 3D page follows the arrangement shown).

## Project structure

```
engine/            engine: iso.mjs (projection, primitives), scene.mjs (scene -> SVG), flat.mjs (2D), rack.mjs,
                   levels.mjs (levels), fronts.mjs (device fronts), library.mjs + emf.mjs (stencil images),
                   shot.mjs (PNG), render.mjs (CLI), workspace.mjs (workspace for agents)
components/        approved components (JSON), demos/ one demo scene each
designs/           designs (hypermodern, klassisch = classic)
tokens.json        colours, colour roles, font, unit
brands.json        brand register (names, categories; no vendor images)
assets/            only the images of the demo brand; your own images go to assets/local/ (ignored)
skills/            infra-diagrams/SKILL.md (source of the skill), cowork-diagnose/ (runtime test for Cowork)
tools/             build-skill.mjs, pack-skill.mjs, examples.mjs, catalog.mjs, snapshot.mjs, review.mjs,
                   promote.mjs, gallery.mjs, audience.mjs, stencil.mjs, workspace.mjs, check-public.mjs,
                   model.mjs (environment model), edit.mjs + edit.html (editor), vsdx.mjs (Visio export),
                   interactive.mjs + interactive.html (interactive export), gen/ …
examples/          prompts, scenes and pictures
scenes/            sample scenes per view, gen/ generators
docs/              documentation
```

## Development

- **New components or changes only through the A/B review:** candidates go to `staging/<name>/A.json`, `B.json` and
  `demo.json`, `node tools/review.mjs <name>` creates `review/round-NN.png` with both variants side by side, and
  `node tools/promote.mjs <name> <A|B>` moves the chosen one to `components/` (entry in `CHANGELOG.md`).
  Details: [docs/building-components.md](docs/building-components.md).
- **Regression comparison** before and after every engine change:
  ```sh
  node tools/snapshot.mjs ../before
  # … change …
  node tools/snapshot.mjs ../after && diff -rq ../before ../after
  ```
- **Check the skill package:** `node tools/build-skill.mjs --verify` (SVGs from the package byte-identical to the
  engine).
- **Regenerate pictures and catalogue:** `node tools/examples.mjs`, `node tools/catalog.mjs --renders`.
- **Before every commit:** `node tools/check-public.mjs` (only own drawings under `assets/`, `brands.json` without
  vendor images, example pictures match fresh renders of their scenes). Also runs in CI
  (`.github/workflows/check.yml`) and as a pre-commit hook (command in the script header).
- Rules from feedback that apply to every scene and component: [LESSONS.md](LESSONS.md).

## Scene format

A minimal iso scene:

```json
{ "nodes": [
  { "use": "glow", "under": "fw", "tone": "red" },
  { "use": "firewall", "id": "fw", "at": [0, 0, 0] },
  { "use": "tag", "for": "fw", "title": "FG-01", "sub": "Gateway", "status": "active" }
] }
```

- Building blocks with `"use": "<component>"` (catalogue: [docs/catalog.md](docs/catalog.md)), primitives with `"kind"`.
- Levels/floors: `{ "use": "level", "id": "og1", "z": 8, "size": [16, 8], "title": "FLOOR 1" }` are floor slabs;
  content stands on them with `"on": "og1"` (local z). `{ "use": "level", "riser": { "at": [x, y], "from": "eg", "to": "og2" } }`
  is a riser; beam points `[x, y, "eg"]` take the height of a level.
- Brands on faces with `"brand": "<id>"` from `brands.json` (image internally, text externally as long as the brand
  is not cleared). An id that no register knows is drawn as text (its name) with a warning; it never stops a render.
- `"legend": true` fills the legend automatically; glow only on request.

### Iso coordinates and axes (`nodes`)

Iso scenes place everything on a grid with three axes; the engine projects it at 30° (`engine/iso.mjs`, `P`):

| Axis | On screen | In the scene |
|---|---|---|
| `x` | to the lower right | `at[0]`, width `size[0]`; rows of devices usually run along x |
| `y` | to the lower left | `at[1]`, depth `size[1]`; a larger y is closer to the viewer |
| `z` | straight up | `at[2]`, height `size[2]`; level heights (`"z"` of a `level`) |

Footprint of a box with `"at": [x, y, z]` and `"size": [w, d, h]` as it appears on screen:

```
                 (x, y)
                   ◆
          left   ╱   ╲   back
               ╱       ╲
     (x, y+d) ◆         ◆ (x+w, y)
               ╲       ╱
         front   ╲   ╱   right ("side" face)
                   ◆
               (x+w, y+d)

      x ↘ lower right     y ↙ lower left     z ↑ up
```

- `at` is the corner with the smallest x, y and z (top of the diamond, on the floor); `size` = [along x, along y, up].
- Visible faces: `front` (plane y + d, faces +y, lower left), `side` (plane x + w, faces +x, lower right) and `top`.
  Device fronts (drawn fronts, brand and `lib:` images) sit on `front`, so they face +y.
- Draw order: by depth, the centre's x + y + z (larger = in front). Place devices that must not be hidden at a larger
  x + y.
- Path points on a box edge, `"id:side:t"`: `front` = y + d (t along x), `back` = y, `right` = x + w (t along y),
  `left` = x.
- Zone labels: `"edge": i` is the side from `poly[i]` to `poly[i + 1]`, so the numbering follows the point order.
  With the usual order from the back corner, `[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]`: **0 back, 1 right, 2 front,
  3 left**; a positive `offset` moves the label inwards, a negative one outwards. (Starting at the front-left corner,
  `[[x0, y1], [x1, y1], [x1, y0], [x0, y0]]`, gives 0 front, 1 right, 2 back, 3 left, and a positive offset points
  outwards.)
- Units: grid units, scaled by the scene's `"unit"` (px per grid unit, default 40). A step of 1 along x moves
  0.87 × unit px to the right and 0.5 × unit px down, along y 0.87 × unit px to the left and 0.5 × unit px down,
  along z 1 × unit px up. Devices are to scale: 1 U is 0.8 high, a 19" front about 9 wide (`server-1u`:
  `[9, 7, 0.8]`, `server-2u`: `[9, 7, 1.6]`).
- Turned devices: `"facing": "x"` on a box turns it by 90°: the footprint becomes `[d, w]` and the front (drawn
  front, brand image) moves to the lower-right face. Mirrored sites use it so that both halves show their fronts.
- Relation arc (logical state, not a cable): `{ "use": "arc", "from": "sto-A", "to": "sto-B", "label": "ACTIVE-ACTIVE · SYNC REPLICATION" }`.
  `from`/`to` = box id (top centre) or `[x, y, z]`; the arc stands in the vertical plane through both ends,
  `"height"` = apex above the floor (default from the distance). `"style": "bold"` = fat double arrow with the text
  in the shaft, `"heads"`: both (default) | end | start | none, `"dash": [8, 6]` for asynchronous, `"type"` takes
  colour/dash/legend from the link table, `"legend"` adds an entry.
- VMs on a cluster (`vm-layer`, primitive `vms`): a glass slab with flat VM tiles. **Default:** the cluster stays a
  stack and the layer lies on the topmost host; the VMs belong to the cluster, not to one node:
  ```json
  { "use": "vm-layer", "on": ["esx-a-01", "esx-a-02", "esx-a-03"], "title": "VIRTUAL MACHINES · 4",
    "vms": ["DC-01", "SQL-01", "File-01", { "label": "Backup proxy", "accent": true }] }
  ```
  `"on"`: one host id or a list; boxes whose footprints overlap (a stack) form one layer on the top box. **Only when
  the prompt asks which host a VM runs on:** place the hosts side by side and give every VM its host,
  `{ "label": "SQL-01", "on": "esx-a-02" }`; the layer then spans all hosts with a lane per host (host id at the
  front of the lane, tiles over their host). Tiles form a grid (rows wrap, one text size for all, shrinks for long
  names), readable up to about 8 VMs per host top. `"accent": true` (or a colour) highlights a VM; `"title"` sits at
  the front edge; `"lift"` raises the layer (default 0 on a stack, 0.7 over side-by-side hosts), `"pad"` insets it
  (negative = wider than the hosts), `"lanes": false` keeps one layer over side-by-side hosts. The draw order follows
  the hosts (no `depth` needed). Colours are roles (`$accent`, `$accentSoft`, `$accentStrong`), so company palettes
  apply; the classic design draws a flat, sober layer without glow.

### Site templates (`"kind": "site"`, iso and 2D)

Describe one site and place the others from it, so that all sites have the same structure (`engine/sites.mjs`):

```json
{ "nodes": [
  { "kind": "site", "id": "A", "nodes": [
    { "use": "zone", "poly": [[0, 0], [32, 0], [32, 24], [0, 24]], "fill": null, "label": [{ "text": "Site A", "edge": 2, "at": 0.5, "offset": -1.2, "size": 1.1 }] },
    { "use": "firewall", "id": "fw-A", "at": [20, -2.1, 0] },
    { "use": "storage-2u", "id": "sto-A", "at": [20, 16, 0] },
    { "use": "tag", "for": "fw-A", "title": "FW-A" }
  ] },
  { "kind": "site", "id": "B", "from": "A" },
  { "use": "line", "type": "vpn", "path": ["fw-A:right", "fw-B:front"] },
  { "use": "arc", "from": "sto-A", "to": "sto-B", "label": "ACTIVE-ACTIVE" }
] }
```

- `"mode"`: `mirror` (default), `symmetric` (iso, two sites) or `copy` (same orientation, shifted by `"offset"` or
  the width plus `"gap"`). The extent of the template is its zone when it has one (lines leaving the site, e.g. to
  the internet, do not move the axis).
- Iso `mirror`: the site stands next to the template along x, its layout mirrored across the line x = `"axis"`
  (default: right edge of the template's zone plus half the `"gap"`, 8). Fronts keep facing +y; path anchors swap
  left ↔ right. Chain more sites: `{ "kind": "site", "id": "C", "from": "B" }`.
- Iso `symmetric`: a true mirror image of the picture around a vertical screen line (grid line x − y = `"axis"`).
  Boxes turn (`"facing"`), path anchors swap sides (front ↔ right, back ↔ left), zone labels stay on their side.
- 2D (`mirror` and `symmetric` alike): left ↔ right around x = `"axis"` (default: right edge plus `"gap"`, 12);
  link sides and zone label corners swap, devices side by side in a group are reversed (`"keepOrder": true` keeps them).
- Ids: renamed whole words (`"rename"`, default the site ids in upper and lower case: `fw-A` → `fw-B`,
  `esx-a-01` → `esx-b-01`), otherwise `<id>-<site>`. References inside the site (`for`, `on`, `under`, `from`, `to`,
  path anchors, `via`, id coordinates, the hosts and VMs of a `vm-layer`) follow; titles, labels and texts are
  renamed as whole words.
- `"omit": ["tape-A"]` leaves parts of the template out, `"add": [...]` adds nodes for this site only.
- Connections between sites (VPN, replication) go outside the sites and use the new ids.

### Rack view

Scene with `"view": "rack"` instead of `nodes`, rendered like any scene with `node engine/render.mjs <scene.json> [--audience intern|extern]` (renderer: `engine/rack.mjs`).

```json
{ "view": "rack", "racks": [
  { "title": "Rack A1", "units": 42, "fill": "blank", "items": [
    { "u": 40, "use": "patch-24", "label": "Patch panel A" },
    { "u": 38, "use": "switch-48", "label": "Core-SW-01", "sub": "48 × 1G · 4 × SFP+", "sfp": 4 },
    { "u": 10, "use": "server-2u", "label": "PVE-01", "sub": "Proxmox VE", "status": "active" } ] } ] }
```

- `u` = lowest occupied unit (1 = bottom), `height` overrides the device height. Overlaps or overhangs stop with an error.
- Devices: `patch-24`, `patch-48`, `switch-24`, `switch-48`, `server-1u`, `server-2u`, `storage-2u`, `storage-4u`, `firewall-1u`, `ups-2u`, `ups-3u`, `blank-1u`, `blank-2u`, `cable-1u`, plus the base devices `switch-1u`, `switch-2u`, `backup-server`, `tape-library` (fronts from `engine/fronts.mjs`, the same in iso, rack and 2D). Options per device: `ports`, `sfp`, `bays: [rows, cols]`, `brand` (none = neutral), `status` (active/passive/warn/error).
- Without `brand` every device is vendor-neutral (drawn front, no name). With `"brand": "<id>"` a device shows the front image of its role from `brands.json` or `brands.local.json` (e.g. `front-2u`, your own file under `assets/local/` or a `lib:` image) if one is registered and allowed for the audience; otherwise the drawn front with the vendor name, or the logo as a plate.
- Empty units: `"fill": "blank"` (blanking panels, default) or `"empty"` (rails visible); in an environment model per rack: `"racks": [{ "name": "R1", "fill": "empty" }]`, or for all racks of a site `"rack": { "fill": "empty" }`. Several racks stand side by side.
- Appearance (`style` flat/iso, `labels` side/plate, `uh`, …) comes from the approved component `rack`, changeable in the scene with `"rackStyle": { ... }`. Glow only on request: `"glow": "gold"` on a rack (light on the floor) or an entry (behind the device), `"rackStyle": { "glow": "cyan" }` under all racks.

#### Rack from the rear

`"side": "rear"` in the scene (or in one rack) draws the racks from behind, `"both"` front beside rear; default `"front"`.

```json
{ "view": "rack", "side": "rear", "racks": [
  { "title": "Rack A1", "units": 42, "pdus": [{ "id": "pdu-a", "label": "PDU A", "feed": "A", "io": { "1-24": "C13", "25-28": "C19" } }], "items": [
    { "u": 38, "use": "switch-1u", "label": "Leaf-01", "mount": "rear", "io": { "eth1/1-48": "25G SFP28", "mgmt": 1, "psu": 2 } },
    { "u": 20, "use": "server-2u", "label": "PVE-01", "io": { "nic1": "2x25G SFP28", "fc": "2x32G FC", "bmc": 1, "psu": 2 } },
    { "u": 1, "use": "pdu", "height": 2, "feed": "B", "label": "PDU B", "io": { "1-14": "C13", "15-18": "C19" } } ] } ] }
```

- `io`: the port groups of an item, in the notation of `ports` in a model (there `ports` is already the number of ports
  of the drawn front). Without it the preset of the device type, pale. A switch with `io` also shows these ports from the
  front; every other front stays as it is.
- The rears are drawn, vendor-neutral, also for devices with an own or library front image: servers (cards, OCP, onboard,
  BMC, power supplies with feed A / B), switch and firewall (fans, supplies, management), storage controllers, tape,
  patch panel, UPS, PDU, generic components, blanking panels from behind. All layouts shrink until everything fits.
- `pdus` of a rack: vertical PDUs at the rear posts. Only a rack with them is drawn wider, and only from the rear.
  `"power": { "max": 7400 }` of a PDU: its maximum load (W). `"rackShow"` of the scene as in a model.
- `watts` and `power` of an item and `"rackShow": { "totals": true, "watts": true }` of the scene as in a model; a rack's
  `name` is the heading of its box (without it the title).
- Beside the rack: name and port summary ("4× 25G · 2× 32G FC · 2× PSU"); under the racks the port colours
  (`"rackStyle": { "portKey": false }` leaves them out).
- For pages and exports: `build(scene, { geometry: true })` returns every port with its rectangle (`rackPorts` in
  `tools/editor-core.mjs`), `ids` tags the drawn ports with `data-port`, `data-group`, `data-kind` inside the `<g data-id>`
  of their device, and parts of rears with `data-side`.

### 2D diagram (`"view": "2d"`, `engine/flat.mjs`)

**Layout by layers:** outside world at the top (internet/WAN), below it the network, then servers, storage at the bottom; backup next to it at storage level. Several sites as columns with the same layers (rule in [LESSONS.md](LESSONS.md), examples 03, 08, 10).

A flat block diagram instead of iso, with the same tokens, font, brands and legend. `node engine/render.mjs <scene.json> [--audience intern|extern]` detects the view itself. Coordinates in grid units (`"unit"`, default 20 px); a coordinate may be the id of an element listed earlier (`"at": [22, "pve2"]` = at the height of the centre of pve2).

```json
{ "view": "2d", "unit": 20, "legend": { "at": [34, 18] }, "links": { "repl": { "color": "#F04A4A", "dash": [3, 4], "legend": "Replication" } },
  "nodes": [
    { "kind": "group", "id": "pve", "at": [29, 7], "size": [17], "title": "Proxmox cluster", "sub": "3 nodes", "color": "$proxmoxOrange", "glow": "orange",
      "devices": [ { "id": "pve1", "brand": "dell", "asset": "front-2u", "label": "pve-01", "sub": "R760" } ] },
    { "kind": "device", "id": "nas", "at": [2, 20], "w": 10, "look": "storage", "u": 2, "text": "NAS", "label": "nas-01" },
    { "kind": "hub", "id": "lan", "at": [22, "pve1"], "r": 2.6, "title": "LAN", "color": "$cyan" },
    { "kind": "cloud", "id": "inet", "at": [8, 4], "size": 9, "title": "INTERNET" },
    { "kind": "text", "at": [2, 1], "text": "Title", "size": 20 },
    { "from": "lan", "to": "pve1", "type": "lan", "label": "10G" },
    { "from": "nas:top:0.3", "to": "pve:bottom", "via": [[5, 18]], "type": "repl", "arrow": "both" }
  ] }
```

- `group`: container; its height follows from the stacked `devices` (or `size: [w, h]`)
- VMs of a cluster: `"vms"` on the group draws a VM band across the card under the devices,
  `"vms": ["DC-01", "SQL-01", { "label": "Backup proxy", "accent": true }]` (chips in even rows, title
  "Virtual machines · n", `"vmTitle"` replaces it). Default without `"on"`: the VMs belong to the cluster. Only when
  the prompt asks which host runs a VM, give every VM `"on": "<device id>"`: the band gets a column per host, aligned
  under its front (row layout). `"vmStyle": "tray"` (with `"on"`) puts a small tray of chips under each host front instead
- `device`: neutral without a brand, with `look` (server/storage/switch or a device type such as `backup-server`); with `brand` + `asset` (`front-1u`, `front-2u`, `front`) the front image of that role you added yourself; without an image or clearance a neutral front with the brand name. Height from the image format, otherwise `u` (height units) or `h`
- Connection: `from`/`to` = `"id"`, `"id:side"`, `"id:side:0.3"` (share along the side) or `[x, y]`; `via` = corner points; `type` (lan, san, oob, wan, backup or your own under `"links"`), `arrow`: end/start/both/none, `mid` (share at which the line bends), `label`. Without a side the engine picks the facing side and draws straight lines where the elements overlap
- Several lines per device: `"fromPort"` / `"toPort"` label the ends; every line on a shared side automatically gets its own connection point with a port marker (switch off with `"spread": false`), see [docs/designs.md](docs/designs.md#multiple-connections-per-device-ports)
- `legend`: entries from the link types used; `at` places it on the grid, otherwise a corner as in iso
- `arc`: relation (logical state) between two elements, a bow apart from the cables: `{ "kind": "arc", "from": "st-A", "to": "st-B", "label": "ACTIVE-ACTIVE · SYNC REPLICATION" }`; ends on the facing sides (`"id:side"` to choose), `"bend"`: up (default for a horizontal pair) | down | left | right, `"height"` in grid units, `"style": "bold"`, `"heads"`, `"dash"`, `"type"`, `"legend"` as in iso
- `look`: an unknown look is an error with the list of looks (`"firewall"` is short for `firewall-1u`)
- Several sites: site templates (above), `{ "kind": "site", "id": "B", "from": "A" }` mirrors site A left/right

## Licence

Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). The licence grants no rights in third-party trademarks.

## Trademarks and image rights

This project is not affiliated with, endorsed or sponsored by any of the vendors mentioned. Vendor and product names (e.g. Dell, PowerEdge, Fortinet, FortiGate, Cisco, Windows, macOS, Linux, Proxmox, Ceph, VMware, Veeam, Wasabi) are used solely to identify the respective products and are trademarks or registered trademarks of their respective owners, including: Dell Technologies, Dell and other trademarks are trademarks of Dell Inc. or its subsidiaries. Fortinet and FortiGate are registered trademarks of Fortinet, Inc. Cisco is a registered trademark of Cisco Systems, Inc. and/or its affiliates in the U.S. and certain other countries. Windows is a trademark of the Microsoft group of companies. macOS is a trademark of Apple Inc., registered in the U.S. and other countries and regions. Linux® is the registered trademark of Linus Torvalds in the U.S. and other countries. Proxmox® is a registered trademark of Proxmox Server Solutions GmbH.

This repository contains no vendor logos, product photos or vendor stencils. All device fronts and example images are our own generic drawings; the brand "Example Networks" used in the examples is fictitious. The project licence grants no rights in third-party trademarks. If you add your own logos or vendor images locally (`assets/local/`, `brands.local.json`, both git-ignored), you are responsible for complying with the respective vendor's licence terms and trademark guidelines (see [docs/logo-usage.md](docs/logo-usage.md)). Vendor stencils (e.g. from VisioCafe) are subject to their own licences, which often prohibit redistribution, modification and public use.

A German translation of this section is in [NOTICE](NOTICE).
