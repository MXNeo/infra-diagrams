# 18 · A 3D-only presentation picture

> Only a 3D picture for a slide, no other views: our hybrid setup. The head office runs a three-node hyperconverged
> cluster (make it stand out with a gold glow), a firewall to the internet, a core switch, two office PCs and a NAS
> for the team share. Backups go to a backup appliance on site, then as an immutable copy to object storage in the
> public cloud; show that the copy is air-gapped. In the cloud we run a web app: a load balancer, two app servers and
> a managed database, reached from the internet. Number the three data flows and add a legend.

**What it shows:** the 3D-only mode ([docs/iso-layer.md](../../docs/iso-layer.md#3d-only-scenes)): the user asks for
one picture, so the assistant writes the iso scene directly in the full scene vocabulary, without an environment
model, and renders only 3D. Composed by hand on the floor grid: the hero cluster at the back left with the only glow,
smaller own boxes for the backup appliance and the NAS (`"kind": "box"` with drawn bays), clients, a `BACKUP`
platform, generic `shape` blocks for the cloud services (load balancer, app servers, database, object storage), a
VPC sub-zone, three data flows as beams with numbered badges (the beams carry `"legend": false`, the badges explain
them), thin typed lines for the cabling, red bars and floor text for the air gap with its own legend row, and the
legend in the free top-left corner. Vendor-neutral, so the internal and external pictures are the same.

| File | View | Image |
|---|---|---|
| `scene.json` | iso | `render.png` |

View: iso · Render: `node engine/render.mjs examples/18-3d-only/scene.json`
