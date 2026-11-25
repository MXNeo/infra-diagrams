# 08 · Bonds and link types

> Draw the cabling between site A and site B: firewalls connected over the WAN, at both sites the servers attached
> with LACP over two cables, storage over iSCSI, also redundant. The asynchronous replication to B runs through
> the VPN and should be a dashed red line, interval 15 minutes.

**What it shows:** link types via `"type"` (lan, wan, san, replication …), a custom type under `"links"` with colour,
dash pattern, width and legend text, and `"bond": 2` for parallel cables (LACP). The legend lists each type used
once. Details: [docs/designs.md](../../docs/designs.md).

View: 2d
