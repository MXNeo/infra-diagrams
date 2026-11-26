# 12 · Two mirrored sites with active-active storage (iso, 2d)

> Draw two sites, A and B, built the same way: each has a firewall on the edge of the site (one leg in the LAN, one
> towards the internet), a vSphere cluster with 3 hosts, a storage system and a backup repository. The two
> firewalls are connected by a site-to-site VPN over the internet. The storage systems run active-active with
> synchronous replication; show that as a state, not as a cable. Once isometric and once as a block diagram.

**What it shows:** the layout rules for several sites.

- **Site template:** site A is described once (`"kind": "site", "id": "A", "nodes": [...]`), site B is one line,
  `{ "kind": "site", "id": "B", "from": "A" }`. The engine mirrors it and renames ids and texts (`fw-A` → `fw-B`,
  `esx-a-01` → `esx-b-01`, "Site A" → "Site B").
- **Mirrored layout:** every part has the same place in both sites; the storage systems and firewalls are on the
  inner side, the internet sits between the sites. Iso (`iso.json`, default `"mode": "mirror"`): the sites stand
  diagonally side by side as usual, site B's layout is mirrored across the line between them. Iso strictly
  symmetric (`iso-symmetric.json`, `"mode": "symmetric"`, on request): the mirror line runs vertically through the
  picture and the devices of site B are turned (`"facing": "x"`). 2D: left/right mirror, the hosts of cluster B are
  reversed so that their links mirror as well.
- **Perimeter:** each firewall sits on the site boundary (iso: on the back edge of the zone; 2D: the firewall group
  straddles the upper edge of the site zone).
- **Physical vs. logical:** the VPN is a line between the firewalls; the active-active replication is a relation arc
  (`arc`) between the storage systems with the label at the apex, apart from the cabling.

| File | View | Image |
|---|---|---|
| `iso.json` | iso (mirrored layout, default) | `render-iso.png` |
| `iso-symmetric.json` | iso (strictly symmetric) | `render-iso-symmetric.png` |
| `2d.json` | 2d | `render-2d.png` |

Vendor-neutral, so the internal and external pictures are the same. View: iso, 2d
