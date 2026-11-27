# 17 · Four sites in one isometric picture

> Draw all our sites in one isometric overview: the head office data centre (three hypervisor hosts, all-flash array,
> backup server), the DR site (two hosts and an array, replicated from the head office) and two branch offices with
> one server each. Every site has a firewall and a switch; the two data centres are on the internet, the branches
> reach the head office through a site-to-site VPN. Mark the head office as the primary site.

**What it shows:** how the environment model lays out more than two sites in 3D. Sites go into rows of two that
step into the depth (`"isoMode": "mirror"`, the default): the first row holds the head office and the DR site, the
second row the branches; within a row the second site is mirrored. The replication between the data centres is a
relation arc; the branches' VPN is shown as a lock icon with a legend row (an annotation, `"type": "icon"`) instead
of a line, which keeps the overview calm (lines from the second row, such as a WAN uplink, are routed beside the
first row's sites, not through them); the name plate on the head office is a `plate` annotation. The relation arc
takes a height at which it crosses as few devices as possible.

| File | View | Image |
|---|---|---|
| `four-sites.model.json` | environment model (source) | – |
| `iso.json` | iso (four sites, rows of two; default pods arrangement, devices at `layout.isoStyle.scale` 0.9) | `render-iso.png` |

Generated with `node scenes/gen/beispiel-model-scenes.mjs` (runs `tools/model.mjs` on the model; only the iso scene
is kept here). Vendor-neutral, so the internal and external pictures are the same. View: iso
