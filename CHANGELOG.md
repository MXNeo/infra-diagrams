# Changelog

Approvals from the review (newest at the bottom). `tools/promote.mjs` appends one line per approval.

- 2026-10-29 `badge` v1: variant B approved
- 2026-10-29 `beam` v1: variant A approved
- 2026-10-29 `glow` v1: variant B approved
- 2026-10-29 `vm-cube` v1: variant B approved
- 2026-10-29 `zone` v1: variant B approved
- 2026-10-29 `firewall` v1: variant B approved – compact desktop firewall
- 2026-10-29 `line` v1: variant A from `line` approved – white, for dark backgrounds
- 2026-10-29 `line-muted` v1: variant B from `line` approved – muted, for light backgrounds
- 2026-10-29 `client` v1: variant B from `client` approved – graphite, cyan edge light
- 2026-10-29 `client-windows` v1: derived from `client`
- 2026-10-29 `client-mac` v1: derived from `client`
- 2026-10-29 `client-linux` v1: derived from `client`
- 2026-10-29 `chevrons` v1: variant A from `chevrons` approved – flat chevrons, cyan, soft shadow
- 2026-10-29 `glow` v2: variant A from `glow` approved – one tone, under an element (under/tone)

## 2026-10-29 Brand register
- Brand register `brands.json`; the engine resolves `"brand"` on faces: logo for `intern`, text for `extern`
- `firewall`, `client-windows`, `client-mac`, `client-linux` read logo and front from the brand register (look unchanged)
- `render.mjs --audience`, new `tools/audience.mjs`
- 2026-10-29 `brand-text` v1: variant A from `brand-text` approved – vendor name as text for `extern`
- 2026-11-21 `firewall` v2: variant A from `firewall` approved – neutral light front with 4+1 ports
- 2026-11-21 `server-1u` v1: variant A from `server-1u` approved – 1U, realistic depth, brand slot in the centre
- 2026-11-21 `server-2u` v1: variant A from `server-2u` approved – 2U, realistic depth, brand slot in the centre

## 2026-11-21 Engine
- Ground beams sorted within the ground layer instead of by start point (a beam was drawn over a box when it started at its edge)
- 2026-11-22 `crossing` v1: variant A from `crossing` approved – bridge with rounded ramps
- 2026-11-22 `tunnel` v1: variant A from `tunnel` approved – glass tube, connections run through it
- 2026-11-24 `platform` v1: variant B from `platform` approved – graphite step, title at the front edge
- 2026-11-24 `tag` v1: variant A from `tag` approved – callout above the device
- 2026-11-24 `cloud` v1: variant A from `cloud` approved – floating glass cloud
- 2026-11-24 `bundle` v1: variant A from `bundle` approved – fine glowing lines
- 2026-11-24 `legend` v1: variant A from `legend` approved – glass card: dark card, fine cyan border, filled automatically from the scene
- 2026-11-24 `span` v1: variant A from `span` approved – flat double arrow on the ground, navy centre to cyan tips, text in the shaft
- 2026-11-24 `rack` v1: variant A from `rack` approved – flat front view, U numbers on the left, labels at the side
- 2026-11-24 `diagram-2d` v1: variant A from `diagram-2d` approved – dark cards with a coloured header strip, filled nodes
- 2026-11-24 `level` v1: variant A from `level` approved – graphite floors, name tag at the front left, open cable tray

## 2026-11-24 Designs
- `designs/hypermodern.json` (the existing style, default) and the scene keys `design`, `colors`, `links`, `components` for iso, 2D and rack
- Colour roles in `tokens.json` (bg, surface, surfaceAlt, edge, text, textSoft, textMuted, accent, accentStrong, accentSoft, ok, warn, error, neutral) with the previous values; engines and components use them instead of fixed colours (output unchanged)
- Link types everywhere (`"type"` on iso `line`, `beam`, `span`, `tunnel`, bundle lanes), default table with lan, wan, san, vpn, oob, backup, replication, log, rj45, fiber
- Bonds (`"bond"`, `"bondLabel"`) in 2D and on iso `line`/`beam`; 2D `zone`, groups with `"layout": "row"`
- Review: design candidates (`"kind": "design"`), demos with `"scenes"` and comparison rows (`"cells"`); promote writes designs to `designs/`
- 2026-11-24 `klassisch` v1 (classic design): variant B from `klassisch` approved – business clean: white cards with a header bar, ring nodes, grey zones
- 2026-11-24 `diagram-2d` v2: variant B from `ports` approved – port markers: own connection points, squares at the edge, port names
- 2026-11-25 `switch-1u`, `switch-2u`, `patch-24`, `storage-2u`, `backup-server`, `tape-library`, `ups-2u`, `fronts` v1: variant A from `basisgeraete` (base devices) approved – detailed: the existing rack fronts, new devices in the same style
- 2026-11-25 Glow only on request: `rack` without ground glow, short form `"glow": "gold"` on objects (iso, 2d, rack), tones `gold`, `white`, `accent`
- 2026-11-25 Vendor-neutral by default: `firewall` v3, `server-1u` v2, `server-2u` v2 with empty brand slots (`"id": null`, drawn front, no vendor name); rack devices `server-1u`, `server-2u`, `firewall-1u` without a default brand. Scenes, examples and demos that relied on the old default now name their brand themselves (images unchanged)
- 1.1.0: documentation in English, README section "How to use it: operating modes" with prompt examples, `asset add` for user-supplied device images (with crop), `"design": "classic"` alias, English CLI messages, primary example 01 with English labels.
- 1.2.0: field feedback from a Copilot Cowork run: PNG without environment variables (Playwright/Chromium auto-detection, automatic `--no-sandbox` in Linux containers), unknown brands render as text instead of failing, `cisco` brand, actionable error messages, raster stencil fronts (JPEG/PNG/GIF/WebP/BMP) and per-master format in the stencil catalogue, iso axes documented, shared `knowledge/` files created by `init`, mandatory session start/end protocol for Cowork in SKILL.md.
- 1.3.0: layout rules for sites and states: firewall on the site perimeter, several sites from one site template (`"kind": "site"`, iso and 2D: `mirror` = side by side with the layout mirrored, `symmetric` = strictly symmetric picture with turned devices `"facing": "x"`, `copy`), relation arc `arc` for logical states such as active-active replication (slim line with the label at the apex by default, `"style": "bold"` on request; iso and 2D), unknown 2D `look` is an error instead of an empty front (`"firewall"` = `firewall-1u`), rule against borrowed shapes (no switch front for clients), example 12; VM layer (`vms`: iso glass slab on the cluster, lanes per host on request, 2D VM band); environment model (`*.model.json`: sites, devices, links, relations, layout overrides) generated into the 2D, iso and rack scenes by `tools/model.mjs` (skill command `model`), example 13; editor for models (`tools/edit.mjs` + `tools/edit.html`): local server, and one self-contained offline HTML file per diagram (skill command `editor`); Visio export (`tools/vsdx.mjs`, skill command `vsdx`): 2D and rack as native shapes with glued connectors, iso as polygons, also from the local editor's Export (first version, checked structurally); English throughout: labels in rendered output (LEGEND, U for rack units, states Active/Standby/Warning/Fault), examples, demos, design legends and tool notes.
- 2026-11-25 `vm-layer` v1 (primitive `vms`): variant B from the VM mocks approved – glass slab with flat VM tiles; default on the top of a stacked cluster (the VMs belong to the cluster), a lane per host only for side-by-side hosts on request; 2D `"vms"` on a group draws a VM band (columns per host with `"on"`, `"vmStyle": "tray"` as an option); classic design with a flat layer without glow.
- 1.4.0: whiteboard editor (`tools/whiteboard.html`, builder `tools/whiteboard.mjs`, skill `editor <model> --whiteboard [--audience intern]`): one offline HTML file; the drawing and the environment model stay in step, live 2D / 3D / Racks views, racks as a site property (devices go into the site's default rack, pin by name, drag to a U or cabinet), Inspect / Add / Issues, right-click menu, image paste as a device front, AI models merged by id, Export of the active view (PNG 1x / 2x, SVG); `node tools/edit.mjs --standalone <page> --extract` gives the model back.
- 1.4.0: stencil library in the whiteboard (internal): open a .vssx file or a stencil folder (for example a SharePoint folder synced with OneDrive) at runtime, masters converted in the page (`tools/stencil-kit.mjs`), drag a front onto the canvas or swap a device's front; nothing is embedded at build time; extern pages carry no stencil library.
- 1.4.0: interactive export: virtual layer in `details.virtual` (clusters, virtual switches, port groups, physical NICs, VMs; `tools/virtual.mjs`, checked as error / warning / undocumented), VM path card from VM over port group and NIC to the physical switch, VLAN view.
- 1.4.0: Excalidraw export (`tools/excalidraw.mjs`): a scene as an `.excalidraw` file, neutral device fronts as an Excalidraw library, structural check and a round-trip probe.
- 1.4.0: README and gallery: one scene in two designs as 2D, 3D and racks (example 16), four sites (example 17), editor screenshots, examples index.
- 1.4.0: interactive export (`tools/interactive.mjs` + `tools/interactive.html`, skill command `interactive`): one offline HTML page per environment model with all views, hover highlight with a compact tooltip, side panel (search, site / role / network filters, device list, inventory check, detail view), deep links and a print layout for PDF (a vector page per view, device appendix with internal links and bookmarks); device details in a sidecar `*.details.json` referenced from the model (`docs/details.md`), checked on every build (warnings), levels `on` / `off` (forced for extern) / `masked`, a leak check that fails the build, device appendix as CSV / Markdown (`--appendix`); example 14.
- 1.4.0: generic components: model device types `generic` (`shape` box | slab | tower | cylinder | pill | chip, `icon`, `color`, `role`, `tier`, `u`, `place`) and `vm` (docked with `"on"` to a host, a cluster member or a whole cluster: VM band in 2D, VM layer in 3D, "· n VMs" in the rack); iso primitive `shape`, 2D look `generic`, rack front `generic` (`engine/generic.mjs`), one neutral icon set (`engine/icons.mjs`); light bodies on light designs; example 15.
- 1.4.0: anchored annotations: `annotations.shared` (marker with legend row, tag, plate, icon, callout; `on` a device, cluster, site, link or relation; `views` per view with own offsets; racks drawn when switched on); iso / 2D kind `mark`, rack-scene `marks` and legend (`engine/marks.mjs`, `tools/marks.mjs`); default places move aside when they cover a device tag or zone title; older `annotations.iso` anchored entries read as 3D-only.
- 1.4.0: render scope: `node tools/model.mjs <model> --json` and the skill's `model` return `leftOut` per view (what is not drawn there and why) and `warnings`; `--include <ref,…>` includes hidden devices / annotations anyway; SKILL.md tells the assistant to mention it before rendering.
- 1.4.0: whiteboard (now `tools/whiteboard.html`, project CLI `tools/make-whiteboard.mjs`): Add › Generic & virtual, VM docking (also to a whole cluster), annotations (Annotate bar in 3D, Inspect, drag in 2D and 3D), Show in 2D / 3D / Racks per device, the Export menu lists what the view leaves out (include anyway), Issues › Left out of each view; the former "Other device" is a generic box and now shows up in 3D.
- 1.4.0: Visio, Excalidraw and interactive export handle generic devices, docked VMs and annotations (native shapes in 2D and racks, the iso drawing converted; generic devices and VMs in the device list).
- 1.4.0: 3D layout layer on the environment model (`tools/iso-layer.mjs`, `docs/iso-layer.md`): `layout.iso[id]` (`move`, `near` + `side`, `row`, `at`, `lift`, `size` small | slim | large, `scale`, `height`, `stack`, `hero`, `glow`, `tag`), `layout.sites[id].iso` (`move`, `fit`, `grow`, `zone`, `label` with named edges, `platforms`, `levels`), `layout.isoLinks` (`style` line | beam | hidden, `step`, `via`, `start` / `end`), `layout.isoStyle` (`scale`, gaps, margins, `legend` incl. `"auto"`, `tags`, `pad`, `crop`) and `decorations.iso` (text, caption, span, airgap, line, arrow, zone, legend rows, badge, raw node; anchored to model ids); stale entries are warnings with "Drop it" in the whiteboard; untouched models generate the same scenes. Layout report `--layout` (places, box sizes, footprints, zones, link paths, overlaps, legend corners), `--views` / `"views"` for 3D only. Authoring modes in SKILL.md: model mode (default), 3D-only scenes, detach. Iso engine: opt-in `"crop"`. Examples 18 (3D only) and 19 (example 13 with a 3D layer).
- 1.4.0: detach escape hatch (`tools/detach.mjs`, skill `model detach | diff | apply`): a model's 3D scene as a free scene with model refs, later model changes re-applied as a diff.
- 1.4.0: whiteboard 3D view edits the 3D layer: drag / Shift-lift / nudge devices, size presets, hero, glow, tag status, platforms, site zone corners, move and label, link route points, style and step markers, 3D texts, dimension arrows and air gaps, stale entries in Issues with Drop it.
- 1.4.0: generator fixes: iso site zones use colour roles (`$edge`, `$text`, `$textMuted`, readable in the classic design; the default design is unchanged), tags float above VM layers, routes to the internet and between sites go around third sites (a second row of sites no longer cuts through the first), relation arcs take a height that crosses fewer devices and labels, a single site's internet cloud sits beside its firewall in 2D. Examples 13, 15, 16 (2D) and 17 regenerated; the workarounds in `scenes/gen/beispiel-model-scenes.mjs` are gone.
