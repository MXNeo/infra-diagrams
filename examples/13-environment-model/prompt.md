# 13 · One environment model, all views (2d, iso, rack)

> We have two data centres, A and B, built the same way: a perimeter firewall on the internet, a core switch, a
> hypervisor cluster with three hosts, an all-flash storage system and a backup server; site A also has a tape
> library. The firewalls are connected by a site-to-site VPN. The storage systems replicate active-active, and the
> backup servers copy each other's backups every night. I need a block diagram, an isometric picture and the rack
> layout of both sites, and I want to move a few things by hand afterwards.

**What it shows:** the environment model. Instead of three scenes the agent writes one model
(`two-site.model.json`: sites, devices by type, links, relations, optional layout overrides); `tools/model.mjs`
generates the scenes of every view from it.

- **One model, three views:** `2d.json` (block diagram), `iso.json` (isometric) and `racks.json` (one rack per site,
  side by side) come from the same model; device types (`firewall`, `switch`, `hypervisor`, `storage`, `backup`,
  `tape`, `patch`, `ups`, …) decide the tier, the look in each view and the rack units.
- **Mirrored sites:** devices with `"site": "*"` are repeated for every site (`fw-{site}` → `fw-a`, `fw-b`); the
  second site is laid out as a mirror of the first (iso `"isoMode": "mirror"`, default), the shared parts (internet,
  VPN, relations) lie between the sites.
- **Physical vs. logical:** `links` are cables (lines in 2D and iso), `relations` are states such as replication or
  backup copies (relation arcs with the label at the apex).
- **Editor:** `node tools/edit.mjs examples/13-environment-model/two-site.model.json` opens the model in a local
  browser editor; `node tools/edit.mjs --standalone …` (skill: `editor`) writes one offline HTML file. Moving
  blocks, sites, labels or adding notes only writes overrides into `layout` / `annotations` of the model.
- **Visio:** `node tools/vsdx.mjs export examples/13-environment-model/2d.json examples/13-environment-model/iso.json
  examples/13-environment-model/racks.json --out two-site.vsdx` (skill: `vsdx`) writes one Visio document with a
  page per view; the local editor's Export writes it too.

| File | View | Image |
|---|---|---|
| `two-site.model.json` | environment model (source) | – |
| `2d.json` | 2d | `render-2d.png` |
| `iso.json` | iso (mirrored sites, the default arrangement: labelled pods, straight links) | `render-iso.png` |
| `racks.json` | rack (one per site) | `render-racks.png` |

Generated with `node tools/model.mjs examples/13-environment-model/two-site.model.json --out examples/13-environment-model`
(it also writes `rack-a.json` / `rack-b.json`, one rack each; they are left out here). Vendor-neutral, so the
internal and external pictures are the same. View: 2d, iso, rack
