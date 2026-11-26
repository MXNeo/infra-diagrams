# 16 · One scene, two designs, three views

> Draw our head office server room: a firewall on the internet, a core switch, a cluster of three hypervisor hosts
> running DC-01, FILE-01, SQL-01 and ERP-01, an all-flash array, a backup server and a tape library. Two 24U racks:
> network and compute in the first, storage and backup in the second, a UPS in each. I need a block diagram, an
> isometric picture and the rack layout, once in the default dark style and once in the classic style for the printed
> documentation. I want to move a few things by hand afterwards.

**What it shows:** the same environment in both designs and all three views, from one environment model
(`head-office.model.json`). The classic files are the default scenes with one more line, `"design": "klassisch"`;
nodes and coordinates are identical.

| | default design (`hypermodern`) | classic design (`klassisch`) |
|---|---|---|
| 2D block diagram | `2d.json` → `render-2d.png` | `2d-classic.json` → `render-2d-classic.png` |
| 3D (isometric) | `iso.json` → `render-iso.png` | `iso-classic.json` → `render-iso-classic.png` |
| Rack elevations | `racks.json` → `render-racks.png` | `racks-classic.json` → `render-racks-classic.png` |

- **One model, three views:** device types decide the tier in 2D and 3D, the look and the rack units; `count: 3`
  makes the cluster (a 2D group card, a 3D stack, three rack entries); the four VMs are docked to the whole cluster
  (`"on": "hv"`): a VM band in 2D, the VM layer on the stack in 3D, "· 4 VMs" in the rack.
- **Two racks per site:** `"racks"` on the site names its cabinets; `"rack": 2` pins storage, backup and tape to the
  second one. Patch panel and UPS exist only in the rack view (the generator says so in its `leftOut` list).
- **Fine-tuning in the editor:** `node tools/make-whiteboard.mjs examples/16-one-scene-two-designs/head-office.model.json`
  (skill: `editor … --whiteboard`) writes one offline HTML page. `screenshot-whiteboard-2d.png` shows the drawing with
  a device selected in the Inspect panel, `screenshot-whiteboard-3d.png` the 3D view generated live from the drawing.
  Save writes the page back with the edited model inside; Export writes SVG/PNG of the view shown.

Generated with `node scenes/gen/beispiel-model-scenes.mjs` (runs `tools/model.mjs` on the model; the site zone
uses colour roles instead of fixed white so that it reads on the classic white background, and the cluster tag is
lifted above the VM layer). Vendor-neutral, so the internal and external pictures are the same. View: 2d, iso, rack
