# 10 · Metro storage cluster across two data centres (iso, 2d, rack)

> Draw a metro storage cluster: two data centres, DC 1 on the left and DC 2 on the right, plus a third mini site.
> The storage is a synchronous cluster, one node in DC 1 and the other in DC 2, and the third site hosts the quorum
> device (witness), which is connected to both. On the left a vSphere cluster with 3 ESXi hosts, the same on the
> right; use the Dell servers. The hosts are on the front-end network, which connects both sites through the
> firewalls (one firewall per site; the link between the sites runs through the firewalls / WAN).
> Backup with Veeam: each site backs up to disk on a normal backup server, which we call NAS workload.
> DC 2 also has a tape library. It archives its own site and the backups of DC 1 as well; that works because the
> backups of each site are replicated to the other site with Veeam Backup Copy: only changed blocks, at night over
> the WAN link. A weekly tape-out of all backup data, only in DC 2.
> Please show the data flows clearly, with numbers and a legend, once isometric, as a block diagram and as racks.

**What it shows:** the same environment in all three views. Numbered flows (iso: badges and legend; 2D: labels on
the line, colours from the link types): **1** synchronous replication between the storage nodes, **2** quorum
connections from the witness to both nodes, **3** backup to disk at the local site, **4/5** nightly backup copy
DC 1 → DC 2 and DC 2 → DC 1 through firewalls and WAN, **6** weekly tape-out in DC 2. The front-end network and the
WAN link run through the firewalls. The rack picture shows the layout per site (DC 2 with the tape library, a wall
cabinet at the quorum site).

| File | View | Image |
|---|---|---|
| `iso.json` | iso | `render-iso.png`, `render-iso-extern.png` |
| `2d.json` | 2d | `render-2d.png`, `render-2d-extern.png` |
| `rack.json` | rack | `render-rack.png`, `render-rack-extern.png` |

The scenes use the base devices (`storage-2u`, `backup-server`, `tape-library`, `switch-1u`, `ups-2u`) in the
approved "detailed" style.

Generated with `node scenes/gen/beispiel-metro.mjs`. View: iso, 2d, rack
