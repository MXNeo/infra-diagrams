# The 3D layout layer and 3D-only scenes

An environment model gives 2D, 3D and racks from one description of the devices. The generated 3D picture is a safe,
regular layout. This page is about making it a composed picture without describing a device twice, and about the
case where the user only wants one 3D picture.

## Which mode: the decision rule

| The user wants … | Mode | What you write | What you render |
|---|---|---|---|
| a diagram of an environment (any view, or "a diagram"), may change later, may be edited by hand | **model mode** (default) | `<name>.model.json`; 3D-only details in its **3D layer** (`layout.iso`, `layout.sites[id].iso`, `layout.isoLinks`, `layout.isoStyle`, `decorations.iso`) | 2D, 3D, racks |
| "only 3D", "one isometric picture", "a presentation picture", "a title slide graphic", a picture with much that is not a device (cloud services, people, flows across a map) | **3D-only mode** | one iso scene `<name>.json` in the full scene vocabulary (as `examples/01`, `10`, `11`, `18`) | 3D only |
| only 3D, but a structured environment the user wants to fine-tune in the whiteboard or may later want as 2D or racks | model mode limited to 3D | the model with `"views": ["iso"]` (and its 3D layer) | 3D only |
| a finished model picture that now needs one-off art the layer cannot express | **detach** (escape hatch) | `model detach` → a free iso scene with model refs; `model diff` / `apply` later | 3D only |

Rules for model mode:

- A device exists once, in `devices`. Its 3D look (place, size, emphasis, platform, tag) lives only in the 3D layer,
  keyed by its id. Never add a second copy of a device as a decoration or a raw node.
- Change only what the user asked for or what the picture needs; everything not in the layer stays automatic, and
  new devices still flow into 3D at their automatic place.
- Write the layer in two passes: render once with the layout report, then adjust with relative directives
  (`move`, `near`, `size`, `hero`) and the numbers from the report. No guessing of absolute coordinates.

## The layer at a glance

`layout` and `decorations` belong inside `"model"`, next to `sites` and `devices` (full file:
[examples/19-3d-layer/two-site.model.json](../examples/19-3d-layer/two-site.model.json)).

```jsonc
"layout": {
  "iso": {                                          // per device or device group id (a member id means its group)
    "hv-a":  { "hero": true, "tag": { "status": "active" } },
    "sw-a":  { "size": "slim" },
    "tape-a": { "near": "bak-a", "side": "right", "gap": 2, "size": "small" },
    "sto-a": { "move": [0, 2] }
  },
  "sites": {
    "a": { "iso": { "label": { "edge": "left", "at": 0.15 }, "grow": [0, 0, 0, 3],
                    "platforms": [{ "id": "backup-a", "title": "BACKUP", "members": ["bak-a", "tape-a"] }] } },
    "b": { "iso": { "move": [4, 0] } }
  },
  "isoLinks": {                                     // "<from>><to>#<type>" (or "<from>><to>"), either direction
    "hv-a>bak-a#backup": { "style": "beam", "step": { "n": 1, "text": "Backup to disk" } },
    "bak-a>bak-b#copy":  { "style": "beam", "step": { "n": 2, "text": "Nightly copy to site B" } },
    "sw-a>fw-a#lan":     { "start": "back:0.7" }   // a face (relative); "via": [[x, y], …] takes points from the report
  },
  "isoStyle": { "legend": "top-right" }             // + "arrangement" (default "pods"), "routing" (default "straight")
},
"decorations": { "iso": [
  { "id": "c1", "type": "caption", "on": "hv-a", "text": "Production cluster" },
  { "id": "g1", "type": "airgap", "between": ["bak-a", "bak-b"], "legend": "Air gap · opened for the copy only" }
] }
```

Directions are scene axes and the same in every site, mirrored ones too: **right = +x** (to the lower right on
screen), **left = −x**, **front = +y** (to the lower left, towards the viewer), **back = −y**, z up. Units are floor
grid units (a 2U server is 9 × 7 × 1.6). See README "Iso coordinates and axes".

## Two passes: render, read the report, adjust, render

```sh
node infra-diagrams.mjs model two-site.model.json --out work --views iso --layout     # skill
node tools/model.mjs two-site.model.json --out work --views iso --layout --json       # in the project
```

Output names: the skill writes `<stem>-iso.json` and `<stem>-iso-layout.json` (stem = the model file name without
`.model.json`), the project CLI `iso.json` and `iso-layout.json` in `--out`. `--layout` puts the same report into the
JSON line as `"layout"` (plus `"layoutFile"` and `"layoutSummary"` in the skill). `--views iso` skips 2D and racks
while you work on 3D. Then render `…-iso.json`, look at it (one downscaled image), add layer entries, run again.

### The layout report

One line per device, site and link (example 13, shortened):

```json
{
 "unit": 40,
 "axes": "x: right (to the lower right), y: front (to the lower left), z: up; grid units",
 "arrangement": {"style":"pods","automatic":true,"routing":"straight"},
 "picture": {"box":[-4.5,-11.6,80,32.2],"legend":"bottom-left"},
 "devices": {
  "fw-a": {"site":"a","at":[16.2,0,0],"size":[5.6,4.2,0.8],"block":[5.6,4.2,0.8],"box":[16.2,0,21.8,4.2],"top":1.2,"auto":true,"tag":"fw-a","on":"a-pod-net"},
  "hv-a": {"site":"a","at":[0,7.7,0],"size":[9,7,1.6],"block":[9,7,4.8],"box":[0,7.7,9,14.7],"top":5.2,"members":["hv-a1","hv-a2","hv-a3"],"stacked":true,"auto":true,"tag":"hv-a3","on":"a-pod-compute"},
  "inet": {"site":null,"at":[42.5,-10],"size":[3.2],"box":[40.9,-11.6,44.1,-8.4],"cloud":true,"auto":true}
 },
 "sites": {
  "a": {"zone":[[-4.5,-4.5],[37.5,-4.5],[37.5,32.2],[-4.5,32.2]],"box":[-4.5,-4.5,37.5,32.2],"label":{"edge":2,"at":0.5},"move":[0,0],"auto":true}
 },
 "links": {
  "sw-a>fw-a#lan": {"kind":"link","style":"line","path":[[19,7.7],[19,4.2]]},
  "sto-a>sto-b#replication": {"kind":"relation","style":"arc","height":12.1}
 },
 "overlaps": [],
 "warnings": []
}
```

| Field | Meaning |
|---|---|
| `arrangement` | the arrangement style used (`automatic`: the model names none, so the default `pods`) and the link routing (`straight` \| `classic`); the skill's `layoutSummary` starts with the same, e.g. `3D layout (pods, automatic, straight links)` |
| `devices.<id>.at` | `[x, y, z]` of the block's back corner (smallest x and y); a cloud: its centre `[x, y]` |
| `size` | one box (one group member) `[w, d, h]`; `block`: the whole block (a stack is `h × members`, a row `w × members`) |
| `box` | the floor footprint `[x0, y0, x1, y1]`; `top`: highest z of the block (platform included) |
| `auto` | `true` = the automatic place; `false` = the layer moved it |
| `on`, `level` | the platform or level it stands on (`<site>-pod-net` / `-compute` / `-storage`: a pod of the `pods` arrangement) |
| `tag` | the box id its name tag hangs on |
| `sites.<id>.zone` | the zone outline (scene coordinates), `box` its bounds, `label.edge` the index of the labelled edge |
| `sites.<id>.platforms` | the site's platforms as drawn: `{ id, title, members, box, height, generated }`; `generated: true` marks a pod of the `pods` arrangement (made at render time, not in the layer) |
| `links.<key>` | how a link or relation is drawn and its floor path (use these numbers for `via`) |
| `overlaps` | pairs of blocks whose footprints and heights overlap: fix them before you hand over |
| `picture.legendCorners` | an estimate per corner of how much of the legend card would cover zones, devices or links (0 = free); `"legend": "auto"` takes the best |
| `warnings` | layer entries that no longer apply or were skipped, a block outside its site's zone (also in the command's `"warnings"`) |

**Order of the passes.** Sizes move things: `hero`, `size`, `scale`, `stack` and platforms change the automatic rows
(of every site, since rows are shared so that mirrored sites line up) and the zones. Set sizes and emphasis first,
run again, and only then write coordinates (`via`, `zone`, decoration points) from the new report. The same holds for
the arrangement: absolute points were read from one arrangement and do not follow a switch to another. Prefer anchors
(`"sw-a:front"`, `"site:a:front:0.3"`, `near`) to numbers wherever the vocabulary has them: they follow later changes.

The report covers blocks, zones and links; tags, labels and decorations are not checked. Look at the picture.

A block is drawn in front of everything with a smaller x + y. To keep something visible (a firewall on the perimeter,
a hero), give it the larger x + y or move taller blocks away from its front.

## Vocabulary

### `layout.iso[id]`: a device or device group

The short form `[x, y]` (an absolute place) still works. The object form:

| Key | Value | Effect |
|---|---|---|
| `move` | `[dx, dy]` or `[dx, dy, dz]` | shift from the automatic place (or from where `near` / `row` put it) |
| `near` | device id | stand next to that block; `side`: `right` (default) \| `left` \| `front` \| `back`; `gap` (default 1.5); `align`: `center` (default) \| `start` \| `end` along the other axis |
| `rightOf` / `leftOf` / `frontOf` / `behind` | device id | the same as `near` with that side |
| `row` | `[id, …]` | the listed blocks follow this one in a row; `rowDir`: `x` (default) \| `y`; `rowGap` (default 1.5) |
| `at` | `[x, y]` or `[x, y, z]` | absolute place (prefer `move` / `near`) |
| `lift` | number | raise the block above the floor |
| `size` | `"small"` (0.6 × footprint, 0.75 × height) \| `"slim"` (full width, 0.55 depth, 0.6 height: a thin 1U look) \| `"large"` (1.25 ×) \| `"full"` \| `[w, d, h]` | box size per member |
| `scale` | number | all three sizes times this |
| `height` | number | box height per member |
| `stack` | `"up"` \| `"row"` | a device group as a stack or side by side (default: stacks up to 4) |
| `hero` | `true` | the key element: 1.25 × its size, the default glow (`"glow"` with a tone overrides it, `false` drops it), a larger tag |
| `glow` | `true` \| tone (`"gold"`, `"red"`, `"blue"`, `"cyan"`, `"green"`, `"purple"`, `"orange"`, `"white"`, `"accent"`) \| `{ tone, strength, opacity, spread }` \| `{ colors: ["green", "purple"], angle, strength }` \| `false` | light under it: only when the user asks for emphasis. Two `colors` (tone names or `#hex`) = a gradient, the first on the left, the second on the right; `angle` turns that direction (degrees on screen, 90 = top to bottom). `strength`: this glow against the others (1 = the same, 0.5 half, 1.5 more) |
| `tag` | `false` \| `{ title, sub, status, lift, size }` | the name tag: off, other text, status dot (`active`, `passive`, `warn`, `error`) |
| `platform` | platform id \| `false` | the platform it stands on, whatever its place: a pod of the `pods` arrangement (`"<site>-pod-net"`, `-compute`, `-storage`), the `id` of an own platform of its site, or `false` (on no platform); see [Platforms](#platforms-pods-own-platforms-and-the-platform-key) |

Clouds (internet, WAN) take `move`, `near` (default side `back`), `at` and `scale`.

### `layout.sites[id].iso`: a site

| Key | Value | Effect |
|---|---|---|
| `move` | `[dx, dy]` | shift the whole site (short form: the array itself) |
| `fit` | `true` | the zone hugs this site's own blocks (by default every zone is as large as the largest site, so that mirrored sites line up): use it with smaller devices for a compact site |
| `grow` | number or `[left, back, right, front]` | widen (negative: narrow) the automatic zone rectangle |
| `zone` | `[[x, y], …]` | own outline (any polygon, absolute scene coordinates: the site's `move` does not shift it); copy `sites.<id>.zone` from the report and change it. A block outside it is a warning |
| `label` | `{ edge, at, size, offset, text, sub }` | `edge`: `front` \| `back` \| `left` \| `right` (or an index); `at` 0..1 along it; `size` of the name (default 1.2); `offset` extra distance outwards |
| `platforms` | `[{ id, title, members, pad, height }]` | a graphite step under the member blocks; lines between members lie on it, beams climb onto it. An entry whose `id` is a pod id is no platform of its own but that pod's settings, e.g. `{ "id": "a-pod-compute", "title": "HYPERVISORS" }` (also `pad`, `height`, `glow`) |
| `levels` | `[{ id, title, members, z, at, size }]` | an upper floor (slab) above the strip behind the site, its members in a row on it; links to the ground run as beams through a riser. Use for "the switch is on the first floor" |

### Platforms: pods, own platforms and the `platform` key

A platform is a graphite step under a group of blocks. There are two kinds:

- **Pods** (generated): the `pods` arrangement puts the network, compute and storage devices of each site on one
  platform each, ids `<site>-pod-net`, `<site>-pod-compute`, `<site>-pod-storage`, titles NETWORK, COMPUTE,
  STORAGE. They are made at render time and are not in the layer; the layout report lists them under
  `sites.<id>.platforms` with `generated: true`. Without the key below, a device with a place of its own (`at`,
  `near`, a `row` follower) is in no pod, so a pinned device stands on the floor.
- **Own platforms**: `layout.sites[id].iso.platforms`, `{ id, title, members, pad, height }`, in every arrangement.

`layout.iso[id].platform` says where one device stands, whatever its place:

| Value | Effect |
|---|---|
| a pod id (`"a-pod-compute"`) | in that pod. A device with its own `at` / `near` stays in it (the pod's outline then encloses its pinned place too); one without a place of its own is packed into that pod instead of its tier's. With another arrangement than `pods` the key is ignored quietly (no warning), so switching back to pods finds it again |
| an own platform id | on that own platform (as if listed in its `members`), off every other platform |
| `false` | on no platform: off its pod and off the own platforms that list it |

The key wins over the member lists. Without it nothing changes. An id that is neither a pod id of the device's site
nor an own platform of that site is ignored and reported as a stale entry (`kind: "platform-ref"`).

A pod's title (and `pad`, `height`, `glow`) is changed with an entry of the site's `platforms` that carries the pod
id and no members: `{ "id": "a-pod-compute", "title": "HYPERVISORS" }`. It draws nothing in other arrangements.

```jsonc
"layout": {
  "iso": {
    "sto-a": { "at": [1, 31], "platform": "a-pod-storage" },   // pinned, still on the STORAGE pod
    "bak-a": { "platform": false },                            // stands on the floor at its automatic place
    "sw-a":  { "platform": "a-mgmt" }                          // on the own platform below
  },
  "sites": { "a": { "iso": { "platforms": [
    { "id": "a-mgmt", "title": "MGMT", "members": [] },
    { "id": "a-pod-compute", "title": "HYPERVISORS" }           // the COMPUTE pod's title
  ] } } }
}
```

An outline is the rectangle around its members' footprints: a member pinned far away stretches it, and a device of
another platform (or one with `false`) standing inside that rectangle looks as if it stood on it. Keep pinned members
near their platform.

### `layout.isoLinks[key]`: a link or relation

A link to a group member has the member in its key (`sw-a1>hv-a2#lan`, else the key of its groups). Links between
members of one group (`sw-a1>sw-a2#lan`) are short lines between the boxes: the group stands in a row with more
room between its boxes; with `"stack": "up"` it stays stacked, the line is left out and reported. Links between single
members of the same two groups (one type) are drawn as one bundle: the report names the others `"style": "bundle"`.

Key `"<from>><to>#<type>"` or `"<from>><to>"`, in either direction (as in the report).

| Key | Value | Effect |
|---|---|---|
| `style` | `"line"` \| `"beam"` \| `"hidden"` | a link as a thin line (default) or a wide floor beam for a data flow, or not drawn in 3D. A relation: arc (default), `beam` or `line` (its label then shows only through `label` or its step's legend row). An automatic floor route between sites can take detours: give it `via` |
| `step` | `n` or `{ n, text, at }` | a numbered marker on the longest segment and a legend row (`text`, default the label or link type) |
| `via` | `[[x, y], …]` | route points; the ends attach to the nearest faces. When the ends stand elsewhere later (a moved site, another arrangement), the points follow them while the route stays right-angled, free and short; else the link is routed automatically, with a warning (report: `"stale": true`) |
| `ends` | `{ "<device>": [x, y], … }` | the middle of the two ends when the route was set (the whiteboard writes it): tells a moved end from a route that is meant as it is |
| `start` / `end` | `"front"` \| `"back"` \| `"left"` \| `"right"`, optionally `":0.3"` | which face the line leaves / enters |
| `label`, `labelAt` | text, 0..1 | text on a beam |
| `width` | number | line width (px) or beam width (grid units, default 0.4) |
| `height` | number | apex of a relation arc |
| `legend` | text \| `false` | legend text of a beam |

### `layout.isoStyle`: the whole picture

| Key | Value | Effect |
|---|---|---|
| `scale` | number | all devices smaller or larger (e.g. 0.75 for a compact picture) |
| `gap` | `[x, y]` | gaps between blocks in a row and between tier rows (default `[3, 6]`) |
| `siteGap` | number | gap between sites (default 10) |
| `margin` | number | zone margin around the blocks (default 3) |
| `legend` | corner (`"top-left"`, `"top-right"`, `"bottom-left"`, `"bottom-right"`) \| `"auto"` \| `false` \| `{ position, title, font, items }` | legend place: a corner with nothing under it (`picture.legendCorners` of the report); `"auto"` picks the freest |
| `tags` | `false` | no name tags (except heroes and devices with their own `tag`) |
| `pad` | px | margin around the picture |
| `crop` | `[[x0, y0], [x1, y1]]` (+ optional height) | show only that floor rectangle: frames a large picture tightly |
| `glow` | `{ strength, scale }` (or a number = strength) | all glows of the picture: `strength` 0..1.5 replaces the design's (classic 0.45, hypermodern 1), `scale` their size; written into the 3D scene as `"components": { "glow": … }` |
| `arrangement` | `"pods"` (default) \| `"flow"` \| `"hub"` \| `"pipeline"` \| `"compact"` (`"levels"`: experimental) | how the devices of each site are laid out (see below); the model stays the same. Without the key: `pods` ("Automatic" in the editors) |
| `hub` | device id \| `{ "<siteId>": "<device id>" }` \| device type | centre device of `"hub"` (default: the most linked device of the site) |
| `routing` | `"straight"` (default) \| `"classic"` | straight: links leave the face that points to the other device, straight where aligned, else one bend, two at most (a U around blocks in between), parallel links side by side and nested, a route in front of a row wins over one hidden behind the blocks; relations drawn as a beam or line are planned with them. `"classic"`: the face-scoring router of before |

#### Arrangement styles

Only the 3D picture changes; per-device entries (`at`, `near`, `row`, `move`, size, platforms, levels) still win.
Every style keeps the perimeter towards the internet and the neighbouring site (+x is the inner side, the second site
of a row is mirrored as before) and works with several sites, device groups and VM layers.

**Default and "Automatic".** A model without `isoStyle.arrangement` gets `pods`, a model without `isoStyle.routing`
straight links. The editors' **Automatic** entry is exactly that: it removes the key, so the model keeps following
the default. `"arrangement": "flow"` with `"routing": "classic"` gives the picture of earlier versions byte for byte
(models drawn before the change keep it that way).

**When to pick which.** `pods` (default) for most environments; `pipeline` for a chain (internet → firewall →
servers → storage, a backup path that should read left to right); `hub` when one device has three or more links (a
core switch; `isoStyle.hub` names it); `compact` for a small site of a few devices; `flow` for the tier rows of before.

| Style | Layout |
|---|---|
| `flow` | the tier rows of before (perimeter at the back, network, servers, storage), with straight routing |
| `hub` | one device in the centre, its neighbours on its four sides (perimeter behind, servers on the outer side, storage in front), the ring closed around it, the rest further out |
| `pods` | network, compute and storage each as a labelled pod (a platform), compute at the outer back, network beside it, storage in front, no further out than the pods behind it (a wide storage row runs on under the network pod); pods shifted so that linked devices stand in line. A device with a place of its own (`at`, `near`, a `row` follower) is in no pod unless its `platform` names the pod; an own platform's members are not in one either |
| `pipeline` | the tiers as columns from the outer side in (storage, servers, network, perimeter), rows by the linked devices, so a chain runs straight across |
| `compact` | a near-square block, perimeter at the back on the inner side, storage in front, cells swapped until linked devices stand next to each other |
| `levels` | experimental, not offered in the editors: servers and switches on floating floors stepping back behind the site |

### `decorations.iso`: free nodes

Everything that is not a device: captions, dimension arrows, air gaps, extra zones, legend rows. A list of objects with
an `id` and a `type`; anchors keep them with the layout (`on` a device or member id or `site:<id>`).
Points (`from`, `to`, `path`) are `[x, y]`, a device id (centre of its footprint), `"<id>:<side>[:t]"` (a point on
that edge, t 0..1: along x on `front` / `back`, along y on `left` / `right`) or `"site:<id>:<side>[:t]"` (the site
zone's bounding box). `offset: [dx, dy]` shifts the whole decoration (all its points).

| `type` | Keys | Draws |
|---|---|---|
| `text` | `text`, `at` or `on` + `side` (`center`, `front`, `back`, `left`, `right`), `gap` (distance from that edge, default 1; negative = inside, e.g. inside a site zone), `along` (0..1 along the edge), `size` (0.75), `color` (`$text`), `dir` (`x` \| `y` \| `[dx, dy]`) | text lying on the floor, centred on its point, read left to right |
| `caption` | as `text`; default `side: front`, `along: 0.3`, size 0.6, muted, italic | a caption in front of a block or site |
| `span` | `from`, `to`, `label`, `width` (1.1; 0.5–0.7 for a quiet one), `size` (label), `color`, `colors` | a broad glowing double arrow on the floor (dimension, "CAMPUS LAN"), at least 6 long. It lies under everything: put it where nothing tall stands in front of it, e.g. just outside a zone's front or left edge |
| `airgap` | `between: [a, b]` (or `at` + `dir`), `label` (`"AIR GAP"`, `false`), `length`, `color` (red), `legend` | two bars across the connection between two blocks (on their link when there is one) |
| `line` / `arrow` | `path` (or `from` / `to`), `color`, `width`, `dash`, `legend` | a free line on the floor, with a head for `arrow` |
| `zone` | `poly` or `around: [ids]` + `pad`, `label` (text or `{ text, edge, at, size }`), `color`, `dash`, `fill` | an extra zone (a segment, a cloud region) |
| `legend` | `items: [{ swatch, color, text }]` | own legend rows (`swatch`: `line`, `beam`, `dot`, `badge`, …) |
| `badge` | `n`, `at` or `on`, `legend` | a numbered marker not on a link |
| `node` | `node: { … }` (any engine node), `near` (a device id: `at` is then relative to its back corner) | anything else of the scene vocabulary |
| `glow` | `at` (`[x, y]`) or `on` / `under` (a device id: centred on its footprint, sized to it; `offset` moves it from there), `rx` / `ry` (grid units; or `size: [w, d]`), `colors` (one or two tone names or `#hex`; two = a gradient, the first on the left), `angle` (direction of the gradient, degrees on screen), `strength` (against the other glows, 1 = the same), `opacity`, `blur` | a free soft light lying on the surface under it (the floor, or the top of the platform there), below every device, so it can lie under one; in every design. The picture's glow strength applies (classic: weaker). Only on request, like every glow |

Shared annotations (`annotations.shared`, numbered markers, tags, plates, icons, callouts) also show in 3D; use them
for notes that belong in every view, decorations for 3D-only drawing.

### Warnings, never errors

An entry whose device, site, link, platform member, row member, `platform` (no pod and no own platform of the
device's site) or anchor is gone is ignored and reported in
`"warnings"` (and in the whiteboard's Issues with **Drop it**). A circle of `near` / `row` references falls back to
the automatic place. Remove stale entries when you touch the model.

## Worked example (example 13 → example 19)

The prompt: *"Make the 3D picture of the two-site model presentation-ready: emphasise the primary cluster, number the
backup chain, show site B as standby, and slimmer switches."* The model stays as it is; only a layer is added.

1. First render with the report: `model two-site.model.json --out work --views iso --layout`. The report says, for
   example, `hv-a` at `[12, 23.2, 0]` with block `[9, 7, 4.8]`, `sw-a` box `[12, 10.2, 21, 17.2]`, `bak-a` box
   `[12, 36.45, 21, 43.45]`, `tape-a` box `[0, 36.2, 9, 43.7]`, zone of site A `[[-3, 2.1], [36, 2.1], [36, 46.7], [-3, 46.7]]`.
2. Pass 1 of the layer: `hero` and an active tag on `hv-a`, a passive tag on `hv-b`; `"size": "slim"` on both
   switches; the backup chain as beams with steps 1–3 (`hv-a>bak-a#backup`, `bak-a>tape-a#tape`, and the copy
   relation `bak-a>bak-b#copy` as a beam); backup server and tape library on a `BACKUP` platform; a caption under the
   cluster.
3. The picture: the tape library (9 × 7.5 × 3.2) dominates the platform, and the caption in front of the cluster is
   covered by the backup server in front of it. Pass 2: `"tape-a": { "size": "small" }`, and the caption moves into
   site B, where there is free floor: `{ "type": "caption", "on": "site:b", "side": "front", "gap": -2.5, "along": 0.85,
   "text": "Standby · restarts on demand" }` (negative gap = inside the zone). The legend stays in its free default
   corner (all four `legendCorners` are 0).
4. Render again, check that `overlaps` and `warnings` are empty, look once more. Result:
   [examples/19-3d-layer](../examples/19-3d-layer/) (`two-site.model.json`, `render-iso.png`).

## 3D-only scenes

When the user wants only a 3D picture, write the iso scene directly (format: README "Iso coordinates and axes",
building blocks: `catalog.md`, rules: `LESSONS.md`, templates: `examples/01`, `10`, `11`, `18`). You have the whole
vocabulary and place everything yourself.

**Composition**

- **Plan on the floor first.** Sketch the zones as rectangles in grid units (a main site about 30 × 24, a small
  provider or cloud zone 10 × 8), with 6–10 units between zones. The picture reads from the back (top of the screen)
  to the front: the internet and providers behind, the main site in the middle, a DR site to the front right.
- **Sizes tell importance.** The hero (cluster) at full size (`server-2u` 9 × 7, stacked), secondary devices smaller
  (`"size"` on any box, e.g. a backup server `[5, 4, 1.6]`, a tape library `[4, 4, 2.8]`, a cloud service as a
  `"kind": "box"` 4 × 4 × 2.4 or a `shape`), clients 3.2 cubes (`client-windows` …). A switch can be a thin
  `[9, 3.8, 0.5]`.
- **Depth and visibility.** Larger x + y is in front. Put tall blocks back left, low ones front right; nothing tall
  directly in front of the firewall or a tag. The firewall sits on a visible zone edge facing the internet.
- **One hero.** A glow under it only when the user asks for emphasis (`"glow": "gold"`), a larger tag with status.
- **Flows.** Data flows are beams (`beam`, width 0.4–0.6, route with right angles through free corridors; the beam
  component carries a sample label, so give every beam `"label": []` or its own text);
  cabling stays thin lines (`line` with `type`). Numbered steps: a `badge` per step with `"legend"`, and
  `"legend": false` on the beams they explain. A VPN beam runs through a `tunnel`. States between systems are arcs.
- **Zones.** `zone` polygons with labels on visible edges (front or left), a sub line in `$textMuted`; segments as
  small dashed `$cyan` zones; a `platform` for a group (backup), `level` slabs for floors.
- **Decorations.** Captions as floor `text` (size 0.6–0.8) in free strips, `span` for an extent, red bars and
  `"AIR GAP"` for an air gap, own legend rows (`legend.items`) for what has no node.
- **Framing.** Keep the picture compact (no large empty areas); the legend in a corner with nothing under it
  (`"legend": { "position": "top-left" }`); `"pad"` for the margin.

**Checklist before handing over**

1. Every device the user named is there, vendor-neutral unless a brand was named; no borrowed shapes.
2. The hero is visible and nothing taller stands in front of it or the firewall.
3. Every beam or step has a legend row; no beam appears twice in the legend.
4. Labels and tags do not overlap (raise `lift`, move captions).
5. No glow the user did not ask for.
6. Floor marks near a tall block (air-gap bars and their label, the end of a beam, a caption) lie at least about the
   block's height in front of it (larger x + y) or beside it: a block hides the floor just behind it, and a beam that
   ends on its back or left face is hidden. Let a beam enter a visible face (`via` points in front of it, the last one
   in line with the face), and place an air gap with `at` + `dir` on that last stretch when "in front of the target"
   matters (`between` puts it on the longest segment of the link or relation beam).
7. One downscaled look at the PNG, one crop where it is dense.

Example: [examples/18-3d-only](../examples/18-3d-only/) (prompt, scene, picture).

## Detach (escape hatch)

When a model picture needs one-off art the layer cannot express:

```sh
node infra-diagrams.mjs model detach two-site.model.json --out art.iso.json     # every node carries "model": "<ref>"
#   ... refine art.iso.json freely (any engine node; nodes without "model" are yours) ...
node infra-diagrams.mjs model diff art.iso.json                                 # what changed in the model since
node infra-diagrams.mjs model apply art.iso.json --out art.v2.iso.json          # re-apply: removals, renames, labels, additions
```

The detached scene renders exactly like the generated one. `apply` removes what is gone (and your nodes that point
at it), renames ids, updates generated tag texts (edited ones stay), places added devices where the generator would,
shifted and scaled like their site in the art ("check its place"), and routes added links simply. After detaching,
3D is a second source of truth: 2D and racks still come from the model. Use it only for a final picture.

## In the whiteboard (3D view)

Drag a device to move it (0.5 snap, Shift+drag lifts it, arrow keys nudge, Alt+Up / Down height); select a site for
its zone corners (drag, a mid handle adds one, Alt+click removes one), its move handle and, in Inspect › 3D layout,
its label edge, place and size and its platforms; select a link for its route points and its style and step; the
Annotate bar's **3D** group adds a text, a dimension arrow, an air gap or a glow (click the floor for a free glow, a
device for one under it; drag it, arrow keys nudge it, Delete removes it). Inspect › 3D layout of a device has size
(small, slim, large, scale), stack, glow (tone, **Gradient to** a second tone, its direction, a strength slider), hero,
tag status and platform; with nothing selected it has **Glow strength** for the whole picture (a slider 0–150 %, the
design's value until moved; Default removes it). A selected free glow has colour, gradient and direction, width and
depth, strength and **Under device**. Sliders save when released. Everything is undoable and saved as the
model's 3D layer and `decorations.iso`; Issues lists entries that no longer apply, each with **Drop it**.

**Platforms.** Inspect › 3D layout › Platform of a device lists the automatic pods ("COMPUTE (automatic)", with the
pods arrangement) and the site's own platforms, shows the one the device stands on, and has None and New platform…;
a pod is saved as `layout.iso[id].platform`, an own platform in its member list, None as `"platform": false`.
Dragging a device keeps it on its platform when it is dropped inside that platform's outline; dropped inside another
platform's outline it joins that one, on free floor it leaves its platform (a toast says so; Ctrl+Z undoes). Arrow
keys keep it on its pod; Automatic place removes the key. Click a platform in 3D to select it (outlined, like a site):
Inspect shows its title (for a pod saved as `{ "id": <pod id>, "title" }` in the site's platforms; Automatic title
removes it), its devices (click one to select it, Take off puts it on no platform) and **Remove platform** (own:
its devices are placed as without it) or **Dissolve pod** (every device of the pod gets `"platform": false` and keeps
its place). The site's panel lists the automatic pods as buttons that select them.

The **arrangement** dropdown in the 3D view's bar (Automatic (Pods), Flow, Hub, Pods, Pipeline, Compact) switches the
style live (saved as `layout.isoStyle.arrangement`, undoable; Automatic removes the key); Inspect › 3D layout
(nothing selected) also has the hub device and the link routing (Straight, the default, or Classic). The interactive
export offers the same dropdown in its iso view with `--arrangements all` (or a list, e.g. `flow,hub`); the first
entry is the model's own style, each style is rendered into the page, and `#view=iso&arr=<style>` opens one.
