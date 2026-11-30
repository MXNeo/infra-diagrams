# Designs, colour schemes and link types

Every scene (iso, 2D, rack) is drawn in a **design**. A design defines the font, colours, link types and the look of
the components. On top of that, a scene can set its own **colour scheme** (`colors`), its own **link types**
(`links`) and its own **component values** (`components`).

Order of precedence (later wins): `tokens.json` → design → scene.

## Choosing a design

```json
{ "design": "klassisch", "view": "2d", "nodes": [ ... ] }
```

| Design | File | Effect |
|---|---|---|
| `hypermodern` (default) | `designs/hypermodern.json` | dark background, glows, gradients, Bahnschrift condensed. This is the original style: scenes without `"design"` look exactly as before. |
| classic (`klassisch`) | `designs/klassisch.json` | Visio style like data-centre plans: a light grey page (`#EAEDF1`), white cards with thin dark outlines, requested glows only and softer (45 %), pastel groups and zones, dark text; in 3D grey device bodies with a top-to-bottom shading, a clear floor shadow and grey site floors. Applies to 2D, iso and rack. |

In an environment model, `"design"` sits at model level and reaches every generated scene (see
[Design and colours in an environment model](#design-and-colours-in-an-environment-model)).

One scene in both designs and all three views: [example 16](../examples/16-one-scene-two-designs/); a busier iso scene
(generic components, VMs, markers) in both designs: [example 15](../examples/15-generic-and-marks/).

The classic design went through the review with two candidates (A and B); variant B was approved and is used with
`"design": "klassisch"` (the identifier stays German for compatibility). While a design is still in review, a
candidate can be addressed directly, e.g. `"design": "staging:klassisch/A"`; after
`node tools/promote.mjs <name> <A|B>` it is called by its name.

Brands behave the same in every design: devices are vendor-neutral and only the scene sets a brand; logos and front
images you supply yourself (`brands.local.json` + `assets/local/`) appear for the internal audience, the external
audience sees the name as text. Explicit colours on a node (e.g. `"stroke": "#ffffff"` on a zone) always stay; a
design only changes what the node does not set itself.

## Colour roles

Colour roles are tokens in `tokens.json` (`color`). Engines and components use them instead of fixed values, so
changing one role is enough. The old names (`$cyan`, `$navy`, `$proxmoxOrange` …) still work.

| Role | hypermodern | classic A | classic B |
|---|---|---|---|
| `bg` | `#0B1016` | `#FFFFFF` | `#EAEDF1` |
| `surface` | `#121A23` | `#FFFFFF` | `#FFFFFF` |
| `surfaceAlt` | `#0F151C` | `#F7F9FB` | `#F3F5F8` |
| `edge` | `#ffffff` | `#5B6670` | `#44505C` |
| `text` | `#ffffff` | `#1F2A36` | `#1B2430` |
| `textSoft` | `#E6EDF5` | `#2E3A46` | `#2C3540` |
| `textMuted` | `#9FB3CC` | `#5F6B77` | `#5F6A76` |
| `accent` | `#49C3F0` | `#2F75B5` | `#1F4E79` |
| `accentStrong` | `#1D6A93` | `#1F4E79` | `#0F2B46` |
| `accentSoft` | `#7FD6F7` | `#DDEBF7` | `#E8EEF5` |
| `ok` | `#3CC98A` | `#4E9A3A` | `#2E8540` |
| `warn` | `#F2A33A` | `#E08A1E` | `#D98E04` |
| `error` | `#F04A4A` | `#C0392B` | `#B42318` |
| `neutral` | `#8A94A3` | `#8C96A0` | `#8A939C` |
| `siteFloor` | `none` | – | `#DFE4E9` |
| `vmLayer` | – | – | `#CCD9E6` |
| `accentDeep` | `#0E5C80` | as hypermodern | as hypermodern |
| `accentBright` | `#22C4EE` | as hypermodern | as hypermodern |
| `accentVivid` | `#00C2EA` | as hypermodern | as hypermodern |
| `accentMuted` | `#AFC0D6` | as hypermodern | as hypermodern |
| `accentDim` | `#9AAEC8` | as hypermodern | as hypermodern |
| `accentPale` | `#EAF1FA` | as hypermodern | as hypermodern |

What the roles stand for:

- `bg`: background of the picture
- `surface`: cards and groups (2D), `surfaceAlt`: legend, label pills, ring nodes
- `edge`: outlines (card border, box edges in line-drawing style)
- `text`: titles and main text, `textSoft`: device and legend text, `textMuted`: subtitles, second lines
- `accent`: main colour (default colour of LAN, nodes, groups, clouds, tags, legend border),
  `accentStrong`: dark variant (start of the beam gradients), `accentSoft`: light variant (e.g. label boxes in classic A)
- `ok` / `warn` / `error` / `neutral`: status active / warning / fault / standby (tags, legend, rack LEDs)
- `siteFloor`: the floor of the site zones in generated 3D pictures (`none` = no fill, the hypermodern default); classic
  also fills its hand-written iso zones with it. `vmLayer` (classic only): the plate of the VM layer
- Accent shades of individual components (derived, see below): `accentDeep` / `accentBright` badge gradient,
  `accentVivid` chevrons, `accentMuted` / `accentPale` / `accentDim` line, fill and text of the iso zone (grey-blue)

`$text` is also the default colour of every text without its own colour. `$edge` are the edges of all boxes
(server, firewall, VM, platform, level ceiling), `$textMuted` the platform titles and `line-muted`.

### Derived colours

A company palette needs only the three accent roles. Everything else that carries the house colour is bound to a role
in `tokens.json` under `"derive"` and follows it as soon as the scene sets that role in `"colors"` (and does not set
the derived token itself):

| Token | follows | Used for |
|---|---|---|
| `cyan`, `cyanBright` | `accent` | old names, default colours of the primitives (beam, tunnel, bundle, double arrow, riser, rack indicators) |
| `cyanLight` | `accentSoft` | old name |
| `navy`, `navyDark` | `accentStrong` | old names, start of the beam gradients |
| `navyDeep` | `accentStrong`, 40 % darker | tunnel and riser glass |
| `accentDeep` / `accentBright` | `accentStrong` / `accent` | badges |
| `accentVivid` | `accent` | chevrons |
| `accentMuted` / `accentDim` | `accent`, mixed with grey | zone line / zone text |
| `accentPale` | `accent`, 90 % white | zone fill |
| `vmLayer` (classic) | `accentSoft`, 12 % darker | VM layer plate (a derivation in the design's own `tokens.derive`) |

Without `"colors"` the fixed values apply; designs do not trigger derivation, so hypermodern and classic look exactly
as before. If you set a derived token yourself (`"cyan": "#00A0E0"`), it is kept. A derivation is a role name
(`"cyan": "accent"`) or a mix `{ "mix": ["accent", "#FFFFFF", 0.9] }` (role, second colour, share of the second
colour).

Not bound to the palette are device colours (metal, graphite, LEDs), glows (only on request, the scene picks the tone:
`"glow": "gold"` on the object; the tone `accent` follows the palette, a design changes tones via
`"tokens": { "glow": { "gold": "#…" } }`), the dark surfaces (`tag`, `cloud`, level sign) and the link types (own
colours via `"links"`). Grey-blue text (`textMuted`) and dark surfaces (`bg`, `surface`) are slightly blue in
hypermodern; for a fully neutral version, set these roles in `"colors"` as well.

## Design and colours in an environment model

An environment model (`*.model.json`, README "Editor") takes the same two keys at model level; the generator
(`tools/model.mjs`) puts them in front of every scene it writes (2D, iso, each rack scene), so every view, the
whiteboard page (its 2D drawing too), the interactive export, the Visio export and the form editor use them:

```json
{ "model": {
  "title": "Two sites", "design": "classic",
  "colors": { "accent": "#C8102E", "accentStrong": "#8A0B1F", "accentSoft": "#F9E3E6", "textMuted": "#5B6B7F", "edge": "#44546A" },
  "sites": [ ... ], "devices": [ ... ] } }
```

`design`: `hypermodern` (default, left out of the scenes) or `classic` (alias `klassisch`). `colors`: colour roles
as above, values `#rrggbb` or another role (`"$accent"`); the derived colours follow as in a scene. A model without
both keys gives exactly the scenes it gave before. In the whiteboard page, **Modern | Classic** at the top and
**Colours** change them (saved into the model).

## Link types

Every connection can carry a type: `"type": "lan"`. Colour, dash pattern, width and legend text then come from the
design's link table. This applies everywhere:

- 2D connections (`{ "from": ..., "to": ..., "type": "san" }`, `lan` if not given)
- iso `line` (colour, dash pattern, width), `beam` (gradient from dark to light link colour, flat in classic),
  `span`, `tunnel` and the lanes of a `bundle`: `"lanes": ["lan", { "type": "san" }, "#F29A3A"]`

Own colours on the node (`"color"`, `"colors"`, `"stroke"`) always win. The legend lists every type used once, with
its `legend` text (`"legend": false` on the type hides it).

| Type | Legend | hypermodern | classic A | classic B |
|---|---|---|---|---|
| `lan` | LAN | `$accent` | `#2F75B5`, 1.4 px | `#1F4E79`, 1.6 px |
| `wan` | WAN / Internet | `#F29A3A` | `#E07B00`, 1.4 px | `#D9822B`, 1.6 px |
| `san` | SAN / Storage | `#3CC98A` | `#4E9A3A`, 1.4 px | `#2E8540`, 1.6 px |
| `vpn` | VPN | `#F06BA8` dashed [8,5] | `#C2185B` dashed [6,4], 1.4 px | `#8E24AA` dashed [7,4], 1.6 px |
| `oob` | Out-of-band management | `#8A94A3` dashed [6,5] | `#8C96A0` dashed [5,4], 1.2 px | `#8A939C` dashed [4,3], 1.3 px |
| `backup` | Backup | `#8E6CF0` dashed [10,6] | `#7A4FC9` dashed [8,5], 1.4 px | `#6D4C9F` dashed [9,5], 1.6 px |
| `replication` | Replication | `#F04A4A` dashed [3,4] | `#C0392B` dashed [3,3], 1.4 px | `#B42318` dashed [3,3], 1.6 px |
| `log` | Log / SIEM | `#A47CF8` dashed [2,4] | `#8E44AD` dashed [2,3], 1.2 px | `#7B5EA7` dashed [2,3], 1.3 px |
| `rj45` | RJ45 (copper) | `#4F8EF7` | `#5B9BD5`, 1.4 px | `#3A7CC3`, 1.6 px |
| `fiber` | Fibre optic | `#F2C94C` | `#ED9B00`, 1.4 px | `#E0A100`, 1.6 px |

The legend column shows the texts exactly as the designs ship them. For other legend texts (another wording or
language), override them in the scene, e.g.
`"links": { "replication": { "legend": "Async replication" }, "fiber": { "legend": "Fibre" } }`.

Without a width, the view's default width applies (2D 2.4 px, iso `line` 3.5 px). A type that is in no table is drawn
in `$accent` and named like the type in the legend. Fields per type: `color`, `dash` (`[dash, gap]` in px),
`width` (px), `legend` (text or `false`), optionally `colors` (gradient for iso beams).

## Overriding in the scene

All three keys are optional and work in iso, 2D and rack.

### `colors`: colour scheme

Sets colour tokens last, i.e. on top of the design. Values are hex or another token (`"accent": "$navy"`).

```json
{ "design": "hypermodern",
  "colors": { "accent": "#C8102E", "accentStrong": "#7A0A1C", "accentSoft": "#F08A9A",
              "bg": "#141517", "surface": "#1F2124", "surfaceAlt": "#191A1D", "textMuted": "#A9ADB3" } }
```

### `links`: change or add link types

```json
{ "links": {
    "rj45": { "color": "#E03C31" },
    "vpn": { "color": "#2E9E4F", "dash": [8, 5] },
    "dmz": { "color": "#F2C94C", "dash": [4, 3], "legend": "DMZ uplink" } } }
```

Fields are taken over one by one (changing only `color` leaves `dash` and `legend` as they are). New names are new
types.

### `components`: component values for this scene

The key is a component name (`"tag"`, `"server-2u"`, `"legend"`, `"diagram-2d"`, `"rack"` …) or a primitive
(`"box"`, `"beam"`, `"zone"` …, applies to all nodes of that kind in iso scenes). The values are deep-merged into the
parameters; values on the node itself win. Order per node: component < primitive < component name < node.

```json
{ "components": {
    "tag": { "fill": "#FFFFFF", "color": "#C8102E" },
    "server-2u": { "edges": { "color": "#333333", "outline": "all" } },
    "diagram-2d": { "group": { "radius": 0 }, "link": { "width": 1.6 } },
    "rack": { "palette": { "frame": "#D9DDE2" }, "glow": false },
    "glow": { "off": true } } }
```

A brand for all devices of one type in this scene (the components themselves carry no brand):

```json
{ "components": {
    "server-2u": { "faces": { "top": { "brand": { "id": "dell" } }, "front": { "brand": { "id": "dell" } } } },
    "firewall": { "faces": { "top": { "brand": { "id": "fortinet" } }, "front": { "brand": { "id": "fortinet" } } } } } }
```

Useful switches:

- `"glow": { "off": true }` draws no glows, not even requested ones. Nothing glows by itself anyway: glows come only
  from the scene (`"glow": "gold"` on the object, the same in every design)
- `"glow": { "strength": 0.45, "scale": 1, "layer": "floor", "tone": "accent", "blend": 1 }` tones requested glows
  down (classic sets this, plus its own glow tones for a light page in `"tokens": { "glow": … }`, deeper and more
  saturated: a light tone at low strength washes out on a light page): `strength` multiplies their opacity (1 = hypermodern; 2D and rack glows too),
  `scale` their size, `layer: "floor"` draws 3D glows on the surface their element stands on, above filled site floors
  and platforms (a light design fills its floors, a glow under them would not show; in every design a glow whose
  elements stand on a platform lies on its top), `tone` is the tone of a plain
  request (`true`, hero), `blend` (0..1) the width of the change in a two-colour glow (`"colors": ["green", "cyan"]`).
  A scene's own `"components": { "glow": { "strength": 0.65 } }` overrides the design's strength for that picture; in
  an environment model that is `layout.isoStyle.glow.strength` (0..1.5, the whiteboard's Glow strength slider). One
  glow's own `"strength"` (model) or `"gain"` (scene) is a factor on top: 1 = as the other glows
- Box edges `"edges": { "outline": "all" }`: outline plus inner edges (line drawing)
- `diagram-2d`: `group.style` `card` | `glass` | `classic` (pastel box, `titleAt`: `top`/`bottom`), `group.titleOver`
  (title above the lines, with a halo), `device.style` `box` (label box below the device, `boxFill`),
  `hub.style` `solid` | `ring` | `switch` (flat switch, name in the box above), `zone` (see below), `link.pill`
  `box` (square label), `link.bondGap`, `link.bondWidth`, `link.spread` / `link.port` (see
  [Ports](#multiple-connections-per-device-ports))
- `rack.palette`: colours of cabinet and chassis (`frame`, `cap`, `interior`, `rail`, `body`, `blank`, `ink`, `muted`,
  `callout` … see `engine/rack.mjs`); pairs are gradients, equal values = flat

## 2D zones and groups in a row

```json
{ "kind": "zone", "at": [1, 3], "size": [51, 24], "title": "RZ1" }
{ "kind": "group", "id": "pve", "at": [3, 15.5], "size": [46], "layout": "row", "title": "Proxmox cluster", "devices": [ ... ] }
```

- `zone`: dashed area (room, site, fire compartment), lies below everything. In classic A green with a salmon label
  bottom left, in B grey with the label top left, in hypermodern the accent colour with text.
  `"labelAt"`: `top-left` | `top-right` | `bottom-left` | `bottom-right`
- `"layout": "row"` places the devices of a group side by side (`"gap"` in grid units)

## Bonds (several parallel cables)

Draw one connection as N parallel cables, e.g. LACP with two ports per server:

```json
{ "from": "sw1:bottom:0.2", "to": "esx1:top:0.3", "type": "lan", "bond": 2, "via": [["esx1", 12.2]] }
{ "from": "sw1:right", "to": "sw2:left", "type": "lan", "bond": 2, "bondLabel": "LACP" }
```

- `"bond": 2` (3, 4 …) in 2D connections and on iso `line` / `beam`
- The cables are evenly offset, corners stay parallel (tighter inside, wider outside), and they fan out slightly at
  the devices (`"bondFan"`, default 1.8 in 2D, 1.6 in iso). Spacing `"bondGap"` (2D px, iso grid units)
- `"bondLabel": "LACP"` (or `{ "text", "at", "side": "back" }`): a ring across the cables with text next to it, on the
  longest segment
- 2D bonds have no arrowheads by default (`"arrow"` adds them)
- Several bonds from one switch: use different anchors (`"sw1:bottom:0.2"`, `0.5`, `0.8`) and put the horizontal
  pieces at their own heights with `"via": [["<device-id>", y]]`; then they run neatly side by side like in a
  data-centre plan
- Iso beams with a bond form no crossing bridges and do not run through tunnels

## Multiple connections per device (ports)

A server is not automatically "one bond": draw what physically exists, e.g. iDRAC to the OOB switch, two front-end
links to two access switches and one back-end link to the storage switch. Each line is its own connection with its
own type; `"bond"` is for a LAG between the same two endpoints.

```json
{ "from": "esx1:top", "to": "oob:bottom", "type": "oob", "arrow": "none", "fromPort": "iDRAC", "toPort": "Gi1/0/1" }
{ "from": "esx1:top", "to": "swa:bottom", "type": "lan", "arrow": "none", "fromPort": "NIC1", "toPort": "Te1/0/1" }
{ "from": "esx1:top", "to": "swb:bottom", "type": "lan", "arrow": "none", "fromPort": "NIC2", "toPort": "Te1/0/1" }
{ "from": "esx1:bottom", "to": "ssw:top", "type": "san", "arrow": "none", "fromPort": "NIC3", "toPort": "Eth1/1" }
```

### 2D: automatic port spreading

Without it, all lines arriving at the same side of an element meet in one point (e.g. into a LAN node). With
`"spread"` each one gets its own attachment point:

- **Switching it on:** in the design or the scene `"components": { "diagram-2d": { "link": { "spread": true } } }`, for
  a single element `"spread": true` on the device, group or node (`false` excludes it). A connection with
  `"spread": false` keeps the old anchor. Off by default, so existing pictures stay the same (review `ports`).
- Only ends without a fixed share are spread (`"esx1"`, `"esx1:top"`), and only where at least two lie on the same
  side. Fixed anchors (`"esx1:top:0.3"`) stay; a single line stays centred or straight.
- Order along the side follows the position of the other end (via point, fixed anchor or centre), so the lines do not
  cross as they leave. Ties: order in the scene.
- Even spacing; a line whose other end is at the same height stays straight, the others share the rest. Minimum
  spacing `"portGap"` (px, default 10). Nodes (circles) spread around their circumference (up to 0.9 r).
- Middle segments of Z-routes that would lie on top of each other are pushed apart by `"laneGap"` (px, default 8,
  plus bond width) and sorted so that their legs do not cross unnecessarily. Segments with `"mid"` or at `via` points
  stay where they are.

### 2D: port names and port markers

- `"fromPort"` / `"toPort"`: small text at the device edge, next to the line (above horizontal lines, to the right of
  vertical lines, at the bottom edge below the device label), with a halo in the background colour
- Appearance via `"diagram-2d": { "link": { "port": { ... } } }`: `marker` `none` | `square` (square at the edge in
  the line colour, for bonds one long marker across all lanes; not on clouds and zones), `size` (px, 6), `fill`,
  `stroke` (default `$bg`), `label` (font size px, 9), `color` (`$textMuted`), `offset` (distance from the edge), `halo`
- Arrowheads end at the outer edge of the marker; for cables `"arrow": "none"` is usually right

### Iso: several lines from one device

Iso lines are coordinate paths; there is no automatic spreading. A path point may, however, name a box edge:
`"<id>:<side>:<share>"`, sides `front` (front edge, share along x), `back`, `left`, `right` (share along y). Several
lines get different shares and their own types:

```json
{ "use": "line", "type": "oob", "path": ["srv:back:0.15", [6.9, 5.5], [2, 5.5], "oob:front"] }
{ "use": "line", "type": "lan", "path": ["srv:back:0.45", [8.7, 3]] }
{ "use": "line", "type": "lan", "path": ["srv:back:0.8", [10.8, 5.5], [14, 5.5], "swb:front"] }
{ "use": "line", "type": "san", "path": ["srv:right", "sto:left"] }
```

Applies to `line`, `beam` and `bundle`. Put parallel runs on their own coordinates (spacing ≥ 0.3), otherwise they
overlap; set port names in iso with `text` or a `tag`.

## Colour scheme prompt

Copy this block into the prompt and fill in the hex values (leave empty = the design's value):

```text
Design: klassisch            (hypermodern | klassisch = classic)

Colour scheme ("colors"):
  bg            = #______   background
  surface       = #______   cards / groups
  surfaceAlt    = #______   legend, label pills
  edge          = #______   outlines
  text          = #______   titles, main text
  textSoft      = #______   device and legend text
  textMuted     = #______   subtitles, second lines
  accent        = #______   main colour (LAN, nodes, groups, clouds)
  accentStrong  = #______   dark main colour (start of gradients)
  accentSoft    = #______   light main colour (label boxes)
  ok            = #______   status active
  warn          = #______   status warning
  error         = #______   status fault
  neutral       = #______   status standby

Link types ("links"), colour each and dashed if needed:
  lan           = #______
  wan           = #______
  san           = #______
  vpn           = #______   dashed yes/no
  oob           = #______   dashed yes/no
  backup        = #______   dashed yes/no
  replication   = #______   dashed yes/no
  log           = #______   dashed yes/no
  rj45          = #______
  fiber         = #______

Component colours ("components"), optional, e.g.:
  tag.fill = #______   legend.fill = #______   diagram-2d.group.fill = #______
```

## Creating a new design

New designs go through the review like components: `staging/<name>/A.json` and `B.json` with
`{ "name": "<name>", "kind": "design", "label", "note", "tokens", "links", "components" }` plus `demo.json` with
`"scenes": [<2d>, <iso>, <rack>]`. `node tools/review.mjs <name>` shows each variant in all three views,
`node tools/promote.mjs <name> A` writes `designs/<name>.json`. `tokens` may override `font` (including `width`: width
factor of the font for text measurement, 1 = Bahnschrift condensed), `color` and `glow`. Missing link types come from
hypermodern.
