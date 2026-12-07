---
name: infra-diagrams
description: Draws IT architecture diagrams (isometric, 2D block diagram, rack elevation) as SVG/PNG from a JSON scene, with vendor-neutral device fronts and optionally device fronts from your own or licensed Visio stencils whose licence allows conversion (asset library, e.g. on SharePoint). Use when someone wants an infrastructure, data centre, network, cluster or rack layout as a picture (also German requests such as Diagramm, Architekturbild, Blockschaltbild, Netzplan, Rack-Ansicht, Rack-Belegung), or hands over a bill of materials or power report (Stückliste, Leistungsbericht) for racks, power and connections.
---

# infra-diagrams

Describe the environment in sentences → scene (JSON) → `node infra-diagrams.mjs render` → SVG (always) and PNG (when a
renderer is available). Deterministic: the same scene gives a byte-identical SVG. Only Node.js ≥ 18, no installation.
Answer the user in the language they write in; labels in the scene follow the user's language too.

## Language of the result: German or English

Everything the tools write themselves (legends, roles such as "Backup server", titles of pods and racks, "U" / "HE",
the whole interactive page, the whiteboard's menus and panels, the labels of the Visio shape data) exists in English
(`"en"`, default) and German (`"de"`). **One setting decides for all outputs of a diagram**; decide it before drawing:

1. The user names a language ("auf Deutsch", "in English", "Beschriftung englisch") → that one, also when they write
   in the other. 2. Else the default of the workspace (`defaults.language` in `infra-diagrams.json`). 3. Else the
   language the user writes in. 4. Only when it is really unclear (mixed, or for other readers) ask one line:
   "German or English labels?" / "Beschriftung auf Deutsch oder Englisch?".
- **Set it** as `"language": "de"` in the model (`"model": { "language": "de", … }`), in a hand-written scene at its top
  level; once for a team as `"defaults": { "language": "de" }` in `infra-diagrams.json`. For a single run:
  `--language de` on `model`, `render`, `interactive` and `editor` (with `--whiteboard`). Order: flag, model, workspace.
  `model`, `interactive` and `editor` read the workspace's default with `--workspace work/B` or when the model lies in it.
- It applies to 2D, 3D and rack pictures, the whiteboard, the interactive page and Visio (`vsdx export` takes it from
  the scenes). The whiteboard's menu (☰ › Sprache / Language) switches page and drawing; the choice is saved in the
  drawing and comes back in the model (`--extract`).
- **Your own texts are not translated:** labels, site names, `sub`, `group`, link labels, steps and annotations stay as
  written, so write them in the chosen language (German: "Hauptrechenzentrum", "Nächtliche Backup-Kopie"). Keys, ids,
  CLI output and file names stay English.

## Files of this skill

| File | Content |
|---|---|
| `infra-diagrams.mjs` | Engine and tools in one file: `init`, `status`, `render`, `stencil`, `editor`, `model`, `vsdx`, `interactive`, `check` |
| `infra-diagrams-data.json` | Components, designs, colours, brand register, brand images (must sit next to `infra-diagrams.mjs`) |
| `README.md` | Scene format: iso nodes, `"view": "2d"`, `"view": "rack"`, levels, options |
| `catalog.md` | All components (`use`), primitives (`kind`), rack devices, 2D elements with parameters |
| `examples.md` | Prompts with finished scenes; use them as templates |
| `LESSONS.md` | Rules for every scene (glow, legend, lines, layout); always follow them |
| `designs.md`, `stencils.md`, `logo-usage.md`, `building-components.md` | Designs/company palette, device fronts from stencils, logo clearances, primitives |
| `cowork.md` | Workflow with SharePoint, layout of folder B, limits, failure patterns |
| `details.md` | Device details (`*.details.json`) for the interactive export: format, checks, levels, appendix, virtual layer (VMs, port groups, VLAN paths) |
| `bom.md` | From a bill of materials, quote export or power report to the model: what to take, what never, sources, totals, inventory |
| `iso-layer.md` | Authoring modes (model, 3D layer, 3D only, detach), the 3D layout layer and decorations of a model, the layout report, composing 3D-only scenes |

## Two folders

The user names two SharePoint folders; nothing else needs setting up:

- **Folder A – stencils (read-only):** your own or licensed Visio stencils whose licence allows conversion. Never
  write there.
- **Folder B – workspace (read and write):** the skill sets it up itself on the first call:
  `infra-diagrams.json` (settings), `library/` (device fronts), `stencils/stencil-index.json` (catalogue of A),
  `brands.local.json` (logo clearances), `scenes/` (one scene per diagram), `out/` (images), `README.md`,
  `knowledge/` (shared memory of all sessions).

Locally: `work/B/` mirrors B (only the fetched files, same paths), `work/A/` holds single stencils fetched from A
(same relative path as in A).

## Session start in Cowork (mandatory, before anything else)

1. **Engine:** if `infra-diagrams.mjs` and `infra-diagrams-data.json` are not in the sandbox, download both from the
   skill folder side by side into one local folder (e.g. `skill/`) and call `node skill/infra-diagrams.mjs …`.
   `check` finds the browser for PNG and adds `--no-sandbox` in containers by itself. Only if it reports no renderer
   or PNG fails, set `PLAYWRIGHT_BROWSERS_PATH=<folder with chromium-*>`, `INFRA_DIAGRAMS_CHROME_NO_SANDBOX=1`,
   `INFRA_DIAGRAMS_PNG=chrome`. No `pip`/`npm install`, no version queries (blocked).
2. **Shared knowledge first:** if B has `knowledge/README.md`, read it and the files it names (`sandbox.md`,
   `workflow.md`, `lessons.md`, `scenes.md`, `fronts.md`) before exploring anything. They are the memory of all users and take
   precedence; do not re-check what is written there with a check date, unless it fails.
3. **Mirror B** into `work/B/` (see "Every call"), then `status --workspace work/B --json`. `knowledge.missing`
   (with `--listing`) or `needsInit` → `init`, which adds `knowledge/` without replacing anything.
4. Before a new scene look for a template in `knowledge/scenes.md`. **Real device first:** the front in
   `knowledge/fronts.md`, then the library (`stencil lib`), then the catalogue (`stencil search`; `fmt` = convertible);
   a generic component only when none has it (or the licence forbids conversion). Take the **bezel** (`"kind": "bezel"`;
   `related`: check height and generation), also for "a standard rack server"; drive bays (`bays`) only when the user
   asks for them (a drive count in a parts list does not). A new device front: one line in `knowledge/fronts.md`.
5. If an organisational policy blocks downloads from SharePoint (uploads may still work): continue with what is
   already local, do not retry in a loop, and note it in the journal.

## Session end in Cowork (mandatory)

1. Upload the new scene and images, then library files, the shared indexes last (see "Ground rules").
2. Create exactly ONE new journal file `knowledge/journal/YYYY-MM-DD-<initials>-<topic>.md` (template
   `knowledge/journal/TEMPLATE.md`: task, what had to be explored, result, assumptions, open points).
3. Add one line to `knowledge/scenes.md`, and one per new device front to `knowledge/fronts.md` (download → add → write back in place; on a conflict download again and
   merge).
4. Only new, verified rules go into `knowledge/lessons.md`, with date; guesses only into the journal. New sandbox
   facts into `knowledge/sandbox.md` with check date.
5. Never delete, rename or blindly overwrite. An upload cannot replace a file: modify the downloaded copy and write
   it back.

## Ground rules

- **SharePoint is not a file system:** fetch files with the M365 file functions, process them locally, then upload
  exactly the files listed in `"upload"` of the `--json` output, each to its `"to"` (path in B).
- **Never write to folder A. Never delete or rename anything in folder B**; create files from `init` only if they do
  not exist in B yet (never replace).
- **Shared indexes last:** fetch `library/index.json` and `stencils/stencil-index.json` from B again right before
  uploading, then run `stencil reindex --workspace work/B` or `stencil catalog --workspace work/B` (they merge your
  own entries back in and delete nothing), then upload. Never `--prune`.
- **Work only in the working folder**; never write into the skill folder.
- **Extern is the default:** without `--audience intern`, vendor logos and device photos appear only for cleared
  brands (`brands.local.json`), otherwise text and a neutral front. Use `intern` only for internal documents.
- **Stencils and library:** the stencils' licence applies. Convert and copy into the library only if the licence
  allows conversion and copying; many vendor stencils only allow creating diagrams and forbid conversion,
  redistribution and public use. When in doubt, ask and render without stencil fronts (neutral fronts). Keep the
  library internal, never in a public repository.
- **Keep agent turns cheap:** one script run per task with a one-line JSON summary instead of many single steps;
  decisions that follow from a file format belong in code (the skill's commands already decide EMF vs raster), not
  in the agent; write big outputs (listings, indexes) to files and print only a summary; check visually with one
  downscaled image and at most one or two crops.

## Without SharePoint (Claude Code, claude.ai, GitHub Copilot, local)

If the user names no folders A/B, everything about SharePoint, `init` and `upload` is dropped. `infra-diagrams.mjs`
sits in the same folder as this `SKILL.md`; call it with its full path, working folder = current folder:

1. `node <skill-folder>/infra-diagrams.mjs check`
2. Write the scene to `<name>.json` in the working folder (format `README.md`, building blocks `catalog.md`,
   template `examples.md`, rules `LESSONS.md`).
3. `node <skill-folder>/infra-diagrams.mjs render <name>.json --out out --json` (`--audience intern` only on request),
   and give the user the paths from the output (SVG always, PNG when a renderer is available).

Device fronts from stencils only if the user names a stencil folder and its licence allows conversion and copying:
`stencil search <folder> "<query>"`,
`stencil extract <folder> "<master>" --lib <library>`, then `render … --lib <library>`. Your own
`brands.local.json` with `--brands-local <file>`. A local folder can also serve as a workspace like B
(`init --workspace <folder>`, then every command with `--workspace <folder>`).

## First call

0. `node infra-diagrams.mjs check` (Node version, PNG renderer).
1. Fetch `infra-diagrams.json` from B into `work/B/`. If it exists, continue with "Every call". If B only holds
   `iso-visual.json` (the skill's former name): fetch it; `init` takes it over as `infra-diagrams.json`
   (upload); the old file stays, delete nothing.
2. Otherwise: list B (names only) → `work/listing-B.json`; list A (relative path, size, modification date,
   download nothing) → `work/listing-A.json`. Format: a JSON list with `name`/`path`, `size`,
   `lastModifiedDateTime` (the Graph API's `value` list works as is) or text, one `path | bytes | date` per line.
3. `node infra-diagrams.mjs init --workspace work/B --stencils work/listing-A.json --listing work/listing-B.json --stencil-folder "<location of A>" --workspace-folder "<location of B>" --json`
4. Create the folders from `"folders"` in B, upload the files from `"upload"` to `"to"`. If anything is listed under
   `"fetch"` (already in B): fetch it and run `init` again. A second `init` reports everything `unchanged`, `"upload": []`.

## Every call

1. **Fetch** into `work/B/`: `infra-diagrams.json`, `library/index.json`, `stencils/stencil-index.json`,
   `brands.local.json`. `node infra-diagrams.mjs status --workspace work/B --json`: `next` names the next step
   (`needsInit` → `init`, which only adds what is missing; a newer skill version adds new settings).
2. **Check the library:** `node infra-diagrams.mjs stencil lib "<model> front" --workspace work/B --json` → `ref`
   (e.g. `lib:<vendor>/<slug>`) and `file`; fetch `library/<file>` and the `.json` next to it into `work/B/library/`.
3. **Otherwise search the catalogue** (downloads nothing): `node infra-diagrams.mjs stencil search "<vendor> <model> front" --workspace work/B --json`
   - Hits with `master`: pick the matching one (bezel first, see above),
     `download` = path in A, `bytes` = size.
   - Hits with `"master": null` (`status` `pending` or `stale`): file from A not read yet. A vendor or product
     family in the query finds them by file name.
   - New files in A: list A again, `stencil catalog work/listing-A.json --workspace work/B --json`
     (new → `pending`, changed → `stale`, missing → `removed`; nothing is deleted).
4. **Fetch and convert** (only if the licence allows conversion and copying): only the one file `download` from A into `work/A/<download>`, then
   `node infra-diagrams.mjs stencil extract "<master>" --stencils work/A --workspace work/B --json` → `ref`. This also
   adds the stencil's master list to the catalogue. If the hit was a file without a master:
   `stencil index work/A/<download> --stencils work/A --workspace work/B --json`, then search again.
5. **Write the scene** to `work/B/scenes/<name>.json`: format from `README.md`, building blocks from `catalog.md`,
   template from `examples.md`, rules from `LESSONS.md`. Device fronts with `"asset": "lib:<vendor>/<slug>"`.
   Design, colours, link types, legend, language and audience come from `defaults` in `infra-diagrams.json`; set in the scene
   only what should differ (the scene wins). To change an existing diagram: fetch `scenes/<name>.json`.
6. **Render:** `node infra-diagrams.mjs render work/B/scenes/<name>.json --workspace work/B --json`
   (`--audience intern` for internal versions). Library, logo clearances and `out/` come from the workspace; a
   scene outside `scenes/` is copied there. On errors the message names the next command.
7. **Write back:** every path from `"upload"` to `"to"`: images (`out/`), scene (`scenes/`), library files
   (`library/<vendor>/<slug>.svg|json`), catalogue sidecars (`stencils/indexed/`). The two indexes last,
   as above (fetch again, `reindex`/`catalog`, upload). Same input → `unchanged`, nothing to upload.

## PNG

`render --json` reports `"png"`: `backend` `chrome` (exact), `rsvg`/`cairosvg` (small deviations, `note`) or
`null` with `skipped`. Chrome/Chromium is found by itself (also Playwright browsers under `/opt/*/chromium-*`); in
Linux containers `--no-sandbox` is added automatically (`check` shows both). Without PNG, deliver the SVG: Word, PowerPoint, Teams and browsers show SVG directly; if
needed, a PNG can be made in PowerPoint via "Save as Picture". `--png off` switches PNG off, `--png on` turns a
missing PNG into an error (default from `defaults.png`).

## Scenes in brief

```json
{ "nodes": [
  { "use": "firewall", "id": "fw", "at": [0, 0, 0], "glow": "red" },
  { "use": "tag", "for": "fw", "title": "FG-01", "sub": "Gateway", "status": "active" }
] }
```

2D block diagram with `"view": "2d"` (groups, devices, nodes, lines with `type`), rack with `"view": "rack"`
(`racks[].items[]` with `u`, `use` or `asset`). Classic design `"design": "classic"` (alias `klassisch`; default `hypermodern`), company colours `"colors"`
(colour roles: `accent` main, `accentStrong` dark, `accentSoft` light, `textMuted` secondary text, `edge` outlines). In an
environment model put both at **model level** (`"model": { "design": "classic", "colors": { … } }`): every generated
scene, the whiteboard page, the interactive and the Visio export then use them; never add them to the scenes afterwards.
Devices are vendor-neutral; a brand only when the user names one: iso `"components": { "server-2u": { "faces": { "top": { "brand": { "id": "dell" } }, "front": { "brand": { "id": "dell" } } } } }`, rack `"brand": "dell"` on the item, 2D `"brand"` + `"asset"` on the device (without an image of your own the name appears as text). A brand id that is not registered renders as text too, with a warning under `"warnings"`.
Iso axes: x to the lower right, y to the lower left, z up; fronts face +y; details in `README.md` ("Iso coordinates and axes"). Primitives go with `"kind"` (`"kind": "text"`), components with `"use"`.
Glow only when the user asks for it, as `"glow": "gold"` (or `true`, `{ "tone", "opacity", "spread" }`, two tones `{ "colors": ["green", "purple"], "angle": 0 }`) on the object (iso, 2D, rack); otherwise none. The classic design shows requested glows softer (45 %); `"components": { "glow": { "strength": 0.65 } }` in the scene changes that. Legend with `"legend": true`.

**2D layout by tiers (3-tier), always top to bottom:** outside world (internet, WAN, cloud) → network
(firewalls, switches, LAN nodes, OOB) → servers → storage. Backup (backup server, repository, tape) at
storage height beside it, never at server height. SAN switches may sit as an intermediate tier between servers and
storage. A network behind the storages (cluster interconnect, MetroCluster IP, shelves) goes **below** them, never on
top: a model does that by itself for switches linked to storages only, `"tier": "backend"` forces it (a switch that
servers use too stays above). Several sites = one column each with the same tiers at the same height; connections between
sites run horizontally at the height of their tier. Deviate only on explicit request.

**Sites, perimeter and states (iso and 2D):**

- **Perimeter:** a firewall (router, WAN edge) sits *on* the site boundary, centred on the zone line, on the side
  facing the WAN/internet: one leg in the LAN, one in the WAN. 2D: on the upper edge of the site zone (the group's
  middle on the zone line). Iso: on a visible edge, with nothing taller directly in front of it.
- **Several sites have the same structure.** Describe the first site once as a template and place the others with
  it: `{ "kind": "site", "id": "A", "nodes": [...] }`, then `{ "kind": "site", "id": "B", "from": "A" }`. The engine
  computes the positions, ids (`fw-A` → `fw-B`, `esx-a-01` → `esx-b-01`) and texts ("Site A" → "Site B").
  Default `"mode": "mirror"`: the sites stand side by side as usual (iso: diagonally through the picture) and the
  layout is mirrored across the line between them, so every part has the same place (servers in the middle stay in
  the middle, backup on the inner side is on the inner side of both). `"mode": "symmetric"` (iso, two sites): a
  strictly mirror-symmetric picture around a vertical axis, only when the user asks for it. `"mode": "copy"`: same
  orientation. A third site: `{ "kind": "site", "id": "C", "from": "B" }`. Never place a second site by hand with a
  different arrangement. Details: `README.md` ("Site templates").
- **Physical and logical apart:** lines are the physical path (only traffic that really runs through the VPN goes
  through the firewalls). A state between systems (active-active, synchronous/asynchronous replication, failover,
  quorum) is a relation arc, never a cable: `{ "use": "arc", "from": "sto-A", "to": "sto-B", "label": "ACTIVE-ACTIVE · SYNC REPLICATION" }`
  (2D: `"kind": "arc"`). Default slim line with the label at the apex; `"style": "bold"` (fat double arrow, text in
  the shaft) only when the user asks for it. Asynchronous: `"dash": [8, 6], "heads": "end"`.
- **VMs on hosts:** default = the cluster stays a stack (3 × `server-2u` at z 0 / 1.6 / 3.2) with one VM layer on
  top, the VMs belong to the cluster: `{ "use": "vm-layer", "on": ["esx-1", "esx-2", "esx-3"], "title": "VIRTUAL MACHINES · 4", "vms": ["DC-01", "SQL-01", { "label": "Backup proxy", "accent": true }] }`.
  Hosts side by side with a lane per host (`"on": "<host>"` per VM) only when the user asks which host a VM runs on.
  2D: `"vms": [...]` on the cluster group = VM band under the devices (`"on"` per VM only on request: a column per
  host). Generic VM names ("Backup proxy", "DC-01"), never product names.
- **No borrowed shapes:** if there is no matching component or look (clients, phones, a water-cooled rack, special
  hardware), do not draw it as another device type (no switch front labelled "WIN 11"). Build it: iso from
  primitives (`building-components.md`), 2D with an own image (`asset add`, `custom-images.md`) or as a plain group
  with text; tell the user what you built.
- **Generic components vs. building a component:** in an environment model, a thing without a front of its own
  whose exact look does not matter (load balancer appliance, database, message queue, service, workstation, NAS
  box) is a generic component: `"type": "generic"` with `shape` (box | slab | tower | cylinder | pill | chip), a
  neutral `icon`, `role` (its kind: "Load balancer") and `tier` for its row; give it `"u"` only when it really sits in
  a rack. Use it right away, do not ask. Build a real component (review, `building-components.md`) only when the user
  wants that device type drawn in detail and reused, or a vendor front exists (stencil, own image): then use that.
- **Device groups** (`count` or `members`: identical devices of one site): a technical name (`group`: "Switch pair (MLAG)",
  "Firewall HA cluster"; German as in "Switch-Paar (MLAG)") **only when the user or a document says the technology**, else no
  `group` (the picture says "Switches · 2 × Switch"); never just "Cluster". Never one group over two sites or two pairs:
  one each, over sites with a relation (a witness is a device). A storage system with two controllers is **one** device,
  two mirrored systems are two devices with a relation. `members` (ids) keeps the id of a device that becomes a pair.
- **Links between group members:** a link inside a device group (ISL, vPC / VSX peer link, HA heartbeat, stack cable) is a
  link between two members, never text in the group's name: `{ "from": "sw-a1", "to": "sw-a2", "type": "lan",
  "label": "2 x QSFP28", "count": 2 }` (members of a `count` group: `<id>1`, `<id>2`, …; `count` on the link = parallel
  lines). A cable that goes to one particular member names that member as its end; only a link that concerns the whole
  group names the group.
- **VMs in a model:** `"type": "vm"` with `"on": "<host | group | member>"` (docked: on the host in every view, links
  to it attach to the host); dock to the group (the hypervisor cluster) unless the user says which host runs it. A VM without `on` is a block
  of its own; only when the user wants it drawn apart from any host.
- **Annotations in a model:** `"annotations": { "shared": [...] }` (format in `README.md` "Editor"). Numbered markers
  (`"type": "marker"`, numbers 1…n in reading order) always with a `legend` text, so the legend explains them; one
  marker per point the user wants explained, not more than about 8. Tags (`"type": "tag"`, short: PROD, DR, NEW),
  name plates (`plate`) for a site or a key device, icons (`icon`: lock, warning, check, …) with a legend, callouts for
  one short sentence. Anchor them (`on`) to the device, group, `site:<id>`, `link:<a>><b>` or `rel:<a>><b>` they are
  about, never a free position. Leave `views` at its default (2D and 3D) unless the user asks; `"racks": true` only
  when the annotation is about a rack device and the user wants it in the rack view.

## Authoring modes: model, 3D layer, 3D only

Decide once per request (details and the full vocabulary: `iso-layer.md`):

- **Model mode (default):** an environment described in a model (`<name>.model.json`, see below) gives 2D, 3D and
  racks. A device is defined once, in `devices`. Everything that only concerns the 3D picture goes into the model's
  **3D layer**, keyed by model ids, never into a second copy of a device: `layout.iso[id]` (`move`, `near` +
  `side`, `row`, `size`: small | slim | large, `hero`, `glow` (a tone, or `{ colors: [a, b], angle, strength }`), `tag`, `platform`: a pod id such as `"a-pod-compute"`,
  an own platform id or `false`; it keeps a device with its own `at` on its pod), `layout.sites[id].iso` (`move`,
  `fit`, `grow`, `zone`, `label`, `platforms`, `levels`), `layout.isoLinks["<from>><to>#<type>"]` (`style`: line | beam |
  hidden, `step`, `via`, `start` / `end`: the face), `layout.isoStyle` (`arrangement`, `routing`, `hub`, `scale`,
  `legend`: a corner or `"auto"`, `crop`, `glow`: `{ strength }` 0..1.5 for all glows) and `decorations.iso` (text,
  caption, span, airgap, line, arrow, zone, legend, badge, node, glow: a free light `at` a point or `under` a device,
  `colors`, `rx` / `ry`, `strength`). `layout` and `decorations` go inside `"model"`.
- **Arrangement of the 3D picture** (`layout.isoStyle.arrangement`; only 3D changes, per-device entries still win):
  leave it out for the default **pods** (network, compute and storage as labelled pods, linked devices in line,
  straight links). Pick another only when it fits better: `"pipeline"` for a chain (internet → firewall → servers →
  storage, a backup path), `"hub"` when one device has 3 or more links (a core switch; `isoStyle.hub` names it),
  `"compact"` for a small site of a few devices, `"flow"` for the tier rows of before (with `"routing": "classic"`:
  exactly the earlier picture). Absolute points (`via`, `zone`, decoration `at`) belong to the arrangement they were
  read from; after switching, take them again from the new layout report.
- **Write the layer in two passes, never by guessing coordinates:** `model <name>.model.json --out <dir> --views iso
  --layout` → render `<name>-iso.json` → read the layout report (`<name>-iso-layout.json`: the `arrangement` used,
  every device's `at`, `size`, `box`, `top`; every site's `zone`; every link's `path`; `overlaps`) → add relative
  entries (`move`, `near`, `size`, `hero`, `step`; sizes and `hero` first, since they move the rows, then `via`,
  `zone` and decoration points from the new report) → run again and look once more. Only what the user asked for or
  the picture needs; `overlaps` must be empty; read `warnings` (entries that no longer apply are skipped, never an error).
- **3D-only mode:** when the user asks for "only 3D", "one isometric picture", "a presentation picture" (or the picture
  is mostly things that are not devices): write one iso scene directly in the full scene vocabulary (templates
  `examples.md` 01, 10, 11, 18; composition guide and checklist in `iso-layer.md`), render only it, no model, no 2D
  or racks. If the user also wants to fine-tune it in the whiteboard or may want 2D later: a model with
  `"views": ["iso"]` instead.
- **Detach (escape hatch, on request):** a finished model picture that needs one-off art: `model detach
  <name>.model.json --out <name>.art.iso.json` (a free scene, every node keeps `"model": "<ref>"`), refine it, and
  after later model changes `model diff <art>` / `model apply <art> --out <art2>`. 3D then no longer follows the
  model by itself; say so.

## Racks from the rear (ports, PDUs)

Only when the user asks for the rear, for ports, NICs or PDUs: `"rackSides": "rear"` (or `"both"`) in the model, scenes
`<name>-racks-rear.json`, `-rack-<site>-rear.json`. Minimal: `"racks": [{ "units": 42, "pdus": 2 }]` and no `ports` (presets,
drawn pale and labelled "assumed"). Usual: `"ports": { "nic1": "2x25G SFP28", "{a,b}.fc": "4x32G FC", "eth1/1-48": "25G SFP28",
"bmc": 1, "psu": 2 }` once per device or device group; a member that differs: `{ "id": "hv-a3", "ports": { "nic2": "2x100G QSFP28",
"fc": null } }`. `"mount": "rear"` only when the user says a switch has its ports at the rear. Other PDUs: devices of
type `pdu` (`feed`, `u` 0 | 1 | 2). Plugs and loads only when given: `"psu": "2xC14"`, `"in": "CEE 32A 3P"`
(PDU, UPS), `"power": { "max": 7400 }` (PDU). Without PDUs or marks in the picture: `"rackShow": { "pdus": false, "feeds": false }`.

- **Never invent port data.** Take it from what the user gave (text, BOM, inventory); write nothing for what you do not
  know and say which devices are drawn from presets. Presets are assumptions, not facts: a user who
  wants none gets `"rackShow": { "assumed": false }` in every model (nothing that nobody gave, in no picture and no page).
- Ask once, in one question, when the user wants the rear and gave no ports: "Which cards and ports do the servers,
  switches and storage have? Without them I draw typical rears, marked as assumed."
- Cables and power cords are not drawn. Addresses stay in the details, under the same port names (`details.md`).
- The whiteboard shows and edits all of this (Racks: Front | Rear | Both, Inspect › Ports); a returned page's model has it.

## Bill of materials, power report (Stückliste, Leistungsbericht)

A parts list, quote export, power report or sizing export, or a question for power, outlets or connections per rack:
**read `bom.md` first** (only then). Never estimate (the rating of a supply is not consumption), no prices, quote numbers or
contacts in the model, `"source": "manual"` stays.

## Adjusting by hand (standalone editor)

When the user wants to move blocks, sites or labels by hand, or add notes, do not iterate with many renders:
describe the environment as a model (`<name>.model.json`, format in `README.md` "Editor"), run
`node infra-diagrams.mjs editor <name>.model.json --out <name>.editor.html` (one JSON line `{ ok, file, bytes }`;
`--audience intern` only on request: the page then says INTERNAL) and give the user that one file (upload it next to
the scenes). It runs offline in the browser; the user saves it back into the folder. Next session: fetch the saved
`<name>.editor.html`; `model <name>.editor.html --out <scenes folder>` writes its scenes (`<name>-2d.json`,
`-iso.json`, `-rack-<site>.json`, `-racks.json`), then `render` each; `editor <name>.editor.html --extract` gives
the model JSON, `editor <name>.editor.html` rebuilds the file with the current engine.
**Read `checks`** in the `model` result and, for a 2D scene you wrote, in `render --json` (you see the faults there even
without an image viewer): `overlap` (move the device: `fix` has a free place, for a model as `layout["2d"][id]`),
`through` (a line runs through a device), `label`, `shared`, `text`. Fix what you can and run it again; `overlap` and
`through` must be empty before you hand over, tell the user about the rest only when it is visible.
**Before rendering a model**, read `leftOut` in the `model` result (per view `2d`, `iso`, `racks`: what is not drawn
there and why: hidden by the user, rack view only, no height, outside any site, annotation anchor missing or switched
off). When something the user asked for is in it, say so in one line before you render (e.g. "The admin PC is not in
the rack view: it has no height"), and offer the fix (`u`, `views`, `on`). Do not list the expected ones (patch panels
and UPS are rack-only, links are never drawn in racks) unless asked.


## Editable whiteboard with the user's stencils (internal)

**When to hand it over:** after you built the complete diagram, for an internal audience (vendor fronts allowed:
colleagues, interns, internal documentation), when the user wants to fine-tune it, swap device fronts or add
devices from their own Visio stencil library (SharePoint folder synced with OneDrive). Build the model, then
`node infra-diagrams.mjs editor <name>.model.json --whiteboard --audience intern --workspace work/B --out <name>.whiteboard.html`
(one JSON line; `--workspace` or `--lib <library>` takes the library fronts the model uses (`lib:…`) from that
library, else the model's `"library"`; check `images` in the result) and give the user that one file (upload it next to the scenes). Tell them in two sentences: open it in
Chrome or Edge, **Add › Stencils › Open stencil folder…** (the synced SharePoint folder), search it at the top ("2U front", "r760"), drag a stencil onto a site
for a new device or onto a device to replace its front (**Replace front…** in the context menu for several), save
with Ctrl+S; **Export** gives SVG/PNG of 2D, 3D and Racks and a Visio file (2D, 3D, racks) directly; **Modern |
Classic** at the top and **Colours** switch the design and the company colours of the whole page (saved in the model).
Without `--audience intern` (default extern) the page has no stencil library at all.

**A returned page:** fetch `<name>.whiteboard.html`, run
`node infra-diagrams.mjs editor <name>.whiteboard.html --extract --out <name>.model.json` (add
`--stencils <stencil folder>` when you know it): it writes the model (now with `"library": "<name>.assets"`), the
fronts it uses into `<name>.assets/` and lists `fronts` with `inLibrary`; for each front not in the asset library it
prints the `extract` command (`stencil extract … --stencil … [--slug …]`, same key as in the page; in the skill run
it as `node infra-diagrams.mjs stencil extract …`). Run those only when the stencil folder is available and the user
wants the fronts in the shared library; renders work without it. Then `model <name>.model.json --out <scenes>`,
`render` each scene, or `vsdx export` / `interactive` as usual. `editor <name>.whiteboard.html --whiteboard` rebuilds
the page with the current engine (drawing and its fronts kept).

**Licensing:** stencil fronts are vendor material licensed for internal diagrams. A saved page passed on contains
only the fronts in use (never the library), but still vendor images: keep it internal. Never use stencil fronts in
outputs for an outside audience: render, `vsdx` and `interactive` with `--audience extern`, and if a whiteboard page
must go outside, rebuild it with `--audience extern` (drops the stencil fronts, their names and the reader). An
extern render still prints the vendor's name as text on the neutral front (as for any brand that is not cleared); when
not even the name may appear, render from a copy of the model without `asset` / `brand` (the extern page's
`editor … --extract` gives one). Do not
use `--embed` (whole library inside the page) unless the user explicitly asks for it.

## Visio export (on request)

When the user wants to keep editing in Microsoft Visio: `node infra-diagrams.mjs vsdx export <2d.json> [<iso.json>
<racks.json> …] --out <name>.vsdx --json` writes one `.vsdx` with a page per scene (2D and rack as native shapes
with glued connectors, iso as polygons; default audience `extern`; device fronts as pictures, also on the 3D faces,
only where a PNG renderer exists, otherwise plain shapes). The background colour is the lowest shape of each page,
on its own layer "Background": the user can delete or recolour it in Visio; `--background off` gives a white page
for light designs (classic) only, a dark design keeps it. `vsdx check <name>.vsdx` checks the package structurally. Tell the user it is a first version, checked
structurally but not yet confirmed in Visio itself; it is less detailed than the SVG/PNG (no glows, the iso page is
drawn shapes, not devices). The whiteboard page builds the same document itself (**Export › Visio (.vsdx)**); a page
built with `--audience extern` never carries library or stencil fronts into it.

## Interactive export (documentation with device details)

**When to offer it:** the user wants the diagram for documentation, a handover or an operations wiki, asks "which IP
has …", "what is connected to …", wants hostnames / addresses / VLANs next to the picture, or sends an inventory
(CSV/XLSX export from a CMDB, IPAM, hypervisor or monitoring tool). Offer one sentence: "I can also build an
interactive HTML page: all views, click a device for hostname, addresses and interfaces, search and filters, printable
as PDF." Build it only when the environment exists as a model (`<name>.model.json`, see above).

1. **Details file:** write `<name>.details.json` next to the model and add `"details": "<name>.details.json"` to the
   model (format: `details.md`). Keys are the model's device ids and group member ids (`hv-a` for the group,
   `hv-a1` … for the hosts). From an inventory: map each row to an id by hostname or label, networks first (`id`,
   `name`, `site`, `cidr`, `vlan`, `gateway`), then `hostname`, `mgmt`, `os`, `role`, `interfaces` (`net` = a network
   id). From the prompt: take only what the user wrote.
2. **Mark what you inferred:** every field you derived instead of reading it (an OS from a host name, a role from the
   device type, an address from a naming pattern) goes into `"ai": ["os", …]` of that device; the page shows it as
   *suggested*. Never invent addresses to fill gaps; leave the field out.
3. **Build:** `node infra-diagrams.mjs interactive <name>.model.json --out <name>.intern.html` (internal) and read the
   JSON line: `warnings` are the inventory check (unknown ids, addresses outside their network, duplicates); fix what
   is yours, report the rest to the user. `--appendix csv,md` also writes the device / address list next to the page;
   `--arrangements all` adds a dropdown in the iso view to switch the 3D arrangement (each style rendered into the page);
   `--visio on` adds a *Visio (.vsdx)* download of the views (built now, embedded; the 3D page follows the arrangement
   shown; `--visio-images off` without device pictures, smaller and no browser needed).
4. **Hand over** the HTML file (and the appendix files). PDF: the user prints the page (Ctrl+P, A4 landscape): one
   vector page per view plus the device appendix, devices link to their rows.

**Privacy (mandatory):**

- `--audience extern` never contains details: the level is forced to `off` (only what the drawing shows). Every
  page for a customer, a proposal or anyone outside the project is built with `--audience extern`.
- `--details masked` (role, OS family, interface names, networks, VLANs, prefix lengths; no hostnames or
  addresses) **only when the user explicitly asks** for a reduced external copy.
- An internal page says *Internal · contains addresses* in its header; tell the user not to pass it on.
- Every build runs a leak check; `ok: false` with `leaks` means a value the level must not show was found and nothing
  was written. Do not work around it; report it.

### Virtual layer (VMs, port groups, VLAN paths)

**When to offer it:** the environment has hypervisor clusters and the user asks which VLANs reach which hosts, why a
VM has no network, wants VMs or port groups documented, or sends a hypervisor inventory (inventory workbook, Proxmox
`pvesh` output, Hyper-V PowerShell JSON) or switch port configuration. One sentence: "I can add the virtual layer:
VMs, port groups and uplinks, with the layer-2 path of every VM checked up to the gateway."

1. **File:** `<name>.virtual.json` next to the details, `"virtual": "<name>.virtual.json"` in the details (format and
   the mapping per source: `details.md`, "Virtual layer"). Per cluster (model device id): `switches` with
   `portGroups` (`vlan`, `net` = a network id), `nics` per host with `peer` (switch and port), optional `vms` with
   `nics` (`pg`, or `switch` + `vlan` where the platform tags on the VM adapter), `ip`.
2. **Existing places stay:** host interfaces get `"pg"` in `devices.<host>.interfaces`; switch ports get `"peer"` (and
   `mode`, `vlans`, `mtu`) in `devices.<switch>.interfaces`. Do not copy them into the virtual file.
3. **Do not guess the cabling.** The NIC → switch port link comes from LLDP/CDP, a cabling plan or a convention the
   user states; otherwise leave `peer` out (the check says *not documented*, which is correct). Mark inferred VM
   fields in `"ai"`. Never invent addresses.
4. **Build** as above and read `virtual` in the JSON line: `checks` counts error / warning / undocumented,
   `findings` lists them. Report errors (VLAN missing on a trunk, address outside its network, VLAN not reaching the
   gateway) as findings for the user, not as your mistakes; fix only what you mapped wrongly.
5. **Privacy:** the extern page has no virtual layer at all. `--details masked` keeps the structure (switches, port
   groups, VLANs, paths and checks) with VM names replaced by their role (`Web server 3`) and no addresses or MAC
   addresses; VM names often carry business context, so a customer copy is never built at `on`.

## Own device images (user attaches a photo)

When the user attaches a photo or front view of a device and wants it in the diagram (details: `custom-images.md`):

1. Look at the image: find the device front (pixel box `x0,y0,x1,y1`, top left and bottom right) and the rack
   units (19" front ≈ 10.86 : 1 per unit: 1U ≈ 10.9, 2U ≈ 5.4, 4U ≈ 2.7). Pick a brand id (`acme`) and the role of
   the device type: `front-1u`, `front-2u` (servers), `front-backup-server`, `front-storage-2u`,
   `front-switch-1u`, … (`front` for a 2D device, `mark` for a logo).
2. Save the attachment in the working folder, then
   `node infra-diagrams.mjs asset add <image> --brand <id> --role <role> [--name "<brand name>"] [--crop x0,y0,x1,y1] --workspace work/B --json`
   (without a workspace: `--brands-local brands.local.json`). Read `warnings` (rack units, size) and fix the crop if needed.
3. Use brand and role in the scene (`use` in the output: rack `"brand"` on the item, 2D `"brand"` + `"asset"`,
   iso `"components"` with the front brand) and render with `--audience intern` (and the same `--workspace` or
   `--brands-local`).
4. Upload the files under `"upload"` to `"to"` (image under `assets/`, `brands.local.json`).

Remind the user that they need the right to use the image, and that it stays private: only internal renders show
it; external renders show the brand name on a neutral front until the brand is cleared (`"extern": true`).
