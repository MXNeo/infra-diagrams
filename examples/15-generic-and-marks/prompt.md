# 15 · Generic components, docked VMs and annotations

> Two data centres again. Site A has a load balancer appliance (1 U, it goes into the rack), a database and a cluster
> of three hypervisor hosts; site B has one hypervisor host and an admin workstation. Show the VMs on their hosts:
> DC-01 and APP-01 on hv-a1, SQL-01 on hv-a2, WEB-01, WEB-02 and DR-01 on hv-b. SQL-01 talks to the database. Mark
> the site-to-site tunnel, the replication, the nightly dump of the database and the patch window of the cluster
> with numbered markers and explain them in the legend; tag the primary storage as PROD, put the name of the data
> centre on site A, a lock on the firewall of site B and a note "Jump host only" at the workstation (3D only).

**What it shows:** things without a device front of their own, VMs on their hosts and annotations that stay
anchored to the drawing, all in one environment model (`two-site.model.json`).

- **Generic components** (`"type": "generic"`): a neutral block in the engine's look with a `shape` (box, slab,
  tower, cylinder, pill, chip), an `icon`, a `color` and its kind in `role` (card title in 2D, tag line in 3D, rack
  label). `tier` picks its row in 3D; only with a height (`"u": 1`, the load balancer) does it go into the rack.
  No borrowed device type: a database is not drawn as a storage array.
- **Docked VMs** (`"type": "vm"`, `"on": "<host>"`): no block of their own; 2D shows them in the VM band of the host
  card, 3D on the VM layer on top of the host (or the cluster stack), the rack view as "· n VMs" on the host. `on`
  names a device, a cluster member or the whole cluster. A link to a VM attaches to its host.
- **Annotations** (`"annotations": { "shared": [...] }`): one list for all views, each anchored with `on` (a device or
  cluster, `site:<id>`, `link:<a>><b>`, `rel:<a>><b>`): numbered markers with their legend row, a tag, a name plate,
  an icon and a callout. `views` switches an entry off per view (`"2d": false`) or on in the rack view
  (`"racks": true`); each view can keep its own `offset`. Default places move aside when they would cover a device
  tag.
- **What a view leaves out:** `node tools/model.mjs two-site.model.json --json` (skill: `model`) returns `leftOut`
  per view (rack-only devices, the generic components without height in Racks, the callout switched off in 2D, …),
  so the assistant can say so before rendering.
- **Editor:** `node tools/make-whiteboard.mjs two-site.model.json` (skill: `editor … --whiteboard`) opens it on the
  whiteboard: Add › Generic & virtual, drag a VM onto a host to dock it, the Annotate bar in 3D.

| File | View | Image |
|---|---|---|
| `two-site.model.json` | environment model (source) | – |
| `2d.json` | 2d | `render-2d.png` |
| `iso.json` | iso (mirrored sites) | `render-iso.png` |
| `iso-classic.json` | iso, the same scene in the classic design (`"design": "klassisch"`) | `render-iso-classic.png` |
| `racks.json` | rack (one per site) | `render-racks.png` |

Generated with `node tools/model.mjs examples/15-generic-and-marks/two-site.model.json --out examples/15-generic-and-marks`
(the per-site `rack-a.json` / `rack-b.json` are left out here); `iso.json` and `iso-classic.json` come from
`node scenes/gen/beispiel-model-scenes.mjs`, which runs the same generator and adds two small adjustments: the site
zones use colour roles instead of fixed white (so they read on the classic white background) and the host tags are
lifted above the VM layers. Vendor-neutral, so the internal and external pictures
are the same. View: 2d, iso, rack
