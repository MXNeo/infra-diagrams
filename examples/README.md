# Prompt examples

Each folder contains the prompt you give the skill in plain language (`prompt.md`), the scene it produces
(`scene.json`) and the result (`render.png` for the internal audience, `render-extern.png` where the external
picture replaces logos with text). A folder with one scene per view (`iso.json`, `2d.json`, `rack.json` instead of
`scene.json`) gets `render-<name>.png` and `render-<name>-extern.png` per scene. Environment models (`*.model.json`)
are the source of the scenes next to them and are not rendered themselves, nor are their device details
(`*.details.json`). The thumbnails show the external picture (vendor names as text, neutral fronts).

| # | Example | View | Shows | Picture |
|---|---|---|---|---|
| 01 | [Proxmox cluster with DR site](01-proxmox-dr-site/) | iso | fictitious customer scenario: zones, badges, beams, VPN tunnel, legend | <a href="01-proxmox-dr-site/"><img src="01-proxmox-dr-site/render.png" width="220" alt="Proxmox cluster with DR site"></a> |
| 02 | [Building with floors](02-floors/) | iso + levels | floors, riser, beams across several levels | <a href="02-floors/"><img src="02-floors/render.png" width="220" alt="Building with floors"></a> |
| 03 | [Block diagram](03-block-diagram-2d/) | 2d | groups, device fronts, network nodes, line types | <a href="03-block-diagram-2d/"><img src="03-block-diagram-2d/render.png" width="220" alt="Block diagram"></a> |
| 04 | [Rack layout](04-rack-view/) | rack | two racks, device library, status | <a href="04-rack-view/"><img src="04-rack-view/render.png" width="220" alt="Rack layout"></a> |
| 05 | [Logos internal vs. external](05-logos-internal-external/) | iso | the same scene with and without vendor logos | <a href="05-logos-internal-external/"><img src="05-logos-internal-external/render-extern.png" width="220" alt="Logos internal vs. external"></a> |
| 06 | [Classic design](06-design-classic/) | 2d | `"design": "klassisch"` | <a href="06-design-classic/"><img src="06-design-classic/render.png" width="220" alt="Classic design"></a> |
| 07 | [Company palette](07-company-palette/) | iso | `"colors"`, `"components"` | <a href="07-company-palette/"><img src="07-company-palette/render.png" width="220" alt="Company palette"></a> |
| 08 | [Bonds and link types](08-bonds-link-types/) | 2d | `"type"`, `"links"`, `"bond": 2` | <a href="08-bonds-link-types/"><img src="08-bonds-link-types/render.png" width="220" alt="Bonds and link types"></a> |
| 09 | [Device fronts from Visio stencils](09-stencils/) | 2d, iso, rack | `"asset": "lib:<vendor>/…"` from the asset library (only stencils whose licence allows conversion) | local only (stencil material) |
| 10 | [Metro storage cluster](10-metro-storage-cluster/) | iso, 2d, rack | two data centres and a quorum site, numbered data flows, base devices | <a href="10-metro-storage-cluster/"><img src="10-metro-storage-cluster/render-iso.png" width="220" alt="Metro storage cluster"></a> |
| 11 | [Glow on request](11-glow-on-request/) | iso, 2d, rack | `"glow": "gold"` directly on the object, nothing else glows | <a href="11-glow-on-request/"><img src="11-glow-on-request/render-iso.png" width="220" alt="Glow on request"></a> |
| 12 | [Two mirrored sites](12-dual-site-mirror/) | iso, 2d | site template `"kind": "site"` (mirror, symmetric), firewall on the perimeter, active-active as a relation arc (`arc`) | <a href="12-dual-site-mirror/"><img src="12-dual-site-mirror/render-iso.png" width="220" alt="Two mirrored sites"></a> |
| 13 | [One environment model, all views](13-environment-model/) | 2d, iso, rack | one `two-site.model.json` → 2D, iso and one rack per site (`tools/model.mjs`), mirrored sites, editor and Visio export | <a href="13-environment-model/"><img src="13-environment-model/render-2d.png" width="220" alt="One environment model, all views"></a> |
| 14 | [Interactive export with device details](14-interactive/) | HTML | the model of 13 plus `two-site.details.json` (and its virtual layer `two-site.virtual.json`) → one offline page with search, filters, detail view, VM paths and VLAN view, print layout (`tools/interactive.mjs`) | <a href="14-interactive/"><img src="14-interactive/screenshot-virtual-path.png" width="220" alt="Interactive export with device details"></a> |
| 15 | [Generic components, docked VMs and annotations](15-generic-and-marks/) | 2d, iso, rack | `"type": "generic"` (shape, icon, colour, kind) for things without a front, VMs docked to hosts and clusters (`"on"`), shared annotations (numbered markers with legend, tag, plate, icon, callout) with per-view `views`, `leftOut`; iso also in the classic design | <a href="15-generic-and-marks/"><img src="15-generic-and-marks/render-iso.png" width="220" alt="Generic components, docked VMs and annotations"></a> |
| 16 | [One scene, two designs, three views](16-one-scene-two-designs/) | 2d, iso, rack | one `head-office.model.json` → 2D, iso and two racks, each in the default and the classic design; two racks per site (`"racks"`, `"rack": 2`), VMs on the cluster, whiteboard screenshots | <a href="16-one-scene-two-designs/"><img src="16-one-scene-two-designs/render-iso.png" width="220" alt="One scene, two designs, three views"></a> |
| 17 | [Four sites](17-many-sites/) | iso | four sites from one model in rows of two going into the depth, relation arc between the data centres, VPN as an icon annotation, name plate | <a href="17-many-sites/"><img src="17-many-sites/render-iso.png" width="220" alt="Four sites"></a> |
| 18 | [3D only](18-3d-only/) | iso | a presentation picture written directly as an iso scene (3D-only mode): hero cluster, own boxes, generic shapes for cloud services, platform, VPC sub-zone, numbered beams, air gap, legend | <a href="18-3d-only/"><img src="18-3d-only/render.png" width="220" alt="3D only"></a> |
| 19 | [A 3D layout layer on the model](19-3d-layer/) | iso | the model of 13 plus a 3D layer (hero, slim switches, small tape library, platform, backup chain as beams with steps, caption), written in two passes from the layout report | <a href="19-3d-layer/"><img src="19-3d-layer/render-iso.png" width="220" alt="A 3D layout layer on the model"></a> |
| 20 | [A complete start prompt](20-full-start-prompt/) | 2d, iso, racks | one prompt with stencils, a workspace, an environment model in the classic design with company colours, name plates, steps, a lock icon, a 3D layer (hero, copy beam through the VPN, air gap), the whiteboard and a Visio file; test-generated with the skill bundle | <a href="20-full-start-prompt/"><img src="20-full-start-prompt/render-iso.png" width="220" alt="A complete start prompt"></a> |
| 21 | [Racks from the rear](21-rack-rear/) | rack | one `server-room.model.json` with `ports` at the devices → rack rears (both designs, also front beside rear), switches mounted with their ports to the rear, vertical and horizontal PDUs, a preset drawn as assumed | <a href="21-rack-rear/"><img src="21-rack-rear/render-racks-rear.png" width="220" alt="Racks from the rear"></a> |
| 22 | [Power and connections per rack](22-rack-power/) | rack | one `server-room.model.json` with `watts`, `power` and `source` at the devices (as filled from parts lists and a power report) → consumption beside each device, a box per rack with power, outlets, ports and the loss of a feed, missing values named; both designs, also German | <a href="22-rack-power/"><img src="22-rack-power/render-racks-rear.png" width="220" alt="Power and connections per rack"></a> |

Regenerate all images (needs Chrome or Edge):

```sh
node tools/examples.mjs                 # all
node tools/examples.mjs 04-rack-view    # a single one
node tools/examples.mjs --scale 2       # double pixel density
```

Examples 15, 16, 17 and 19 take their scenes from `node scenes/gen/beispiel-model-scenes.mjs` (environment model →
scenes, both designs for 16), example 10 from `node scenes/gen/beispiel-metro.mjs`, examples 13 and 20 from
`tools/model.mjs` on their models.

The 3D pictures generated from a model (13, 14, 15, 16, 17, 19, 20) use the default arrangement, **pods** (network,
compute and storage as labelled pods, straight links; `layout.isoStyle.arrangement`, docs/iso-layer.md). None of them
pins another style; 15, 19 and 20 carry small 3D-layer entries made for pods (see their prompt files), 17 draws its
devices at `"scale": 0.9` (the picture of four sites with their pod platforms stays under the 2 MB a published image
may have). A model gets
the tier rows of earlier versions with `"arrangement": "flow", "routing": "classic"`.

Scenes with keys of the design system (`design`, `colors`, `components`, `bond`) are skipped as long as
`docs/designs.md` is missing; `--force` renders them anyway (the keys are then ignored).
