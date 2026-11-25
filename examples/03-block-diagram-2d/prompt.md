# 03 · Block diagram (2D)

> Draw the same environment as a flat block diagram for the documentation: a FortiGate HA pair on the internet,
> LAN to the Proxmox cluster with three PowerEdge R760, SAN (Ceph 25G) to the nodes and to the backup server, an
> offsite copy to S3 and a separate out-of-band management network for everything. Legend at the bottom right.

**What it shows:** `"view": "2d"`: group cards with stacked device fronts (a neutral front with the vendor name; a
front image you added yourself only internally or for a cleared brand), round network nodes, clouds, orthogonal
lines with types (lan, san, wan, oob, backup) and a legend built from the types used.

View: 2d · Render: `node engine/render.mjs examples/03-block-diagram-2d/scene.json --audience intern`
