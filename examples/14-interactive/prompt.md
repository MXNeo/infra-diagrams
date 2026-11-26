# 14 · Interactive export with device details

> Here is our inventory export (attached, `inventory.csv`) for the two data centres from example 13. Build me an
> interactive page for the operations documentation: all views, and when I click a device I want to see hostname,
> management address, interfaces with VLAN and network, OS and notes. I also need a version for the customer without
> any addresses, and the device list as CSV. The VM inventory of site A and the network configuration of cluster B are
> attached too: show me which VMs sit in which VLAN and whether the VLANs really reach the hosts and the firewall.

**What it shows:** the environment model of example 13 (`two-site.model.json`) with one extra line,
`"details": "two-site.details.json"`, and the sidecar file with the details (networks, and per device or cluster
member hostname, role, OS, management address, interfaces, notes, documents). `tools/interactive.mjs` (skill:
`interactive`) builds one offline HTML page from both. Format and rules: [docs/details.md](../../docs/details.md).

- **Internal page** (`--audience intern`, details `on`): tabs 2D / Iso / Rack per site, hover highlights a device
  and its connections with a compact tooltip (name, role, management address, OS), the side panel has search,
  filters for site, role and network, the device list and the detail view; the header says *Internal · contains
  addresses*.
- **Inventory check:** the sample has one deliberate error (`bak-b` has `10.20.55.41` in network *Backup B*,
  `10.20.50.0/24`); the build reports it in `warnings` and the page lists it at the top of the device list.
- **Suggested fields:** `hv-a2`, `fw-b`, `bak-b`, `ups-a` and `ups-b` carry `"ai": [...]` (fields an assistant
  filled in); the page marks them *suggested*.
- **Customer page** (`--audience extern`): no details at all (forced), only what the drawing shows; on explicit
  request `--details masked` keeps roles, OS families, interface names, networks and VLANs without any hostname or
  address. The leak check of every build makes sure of that.
- **Virtual layer** (`two-site.virtual.json`, named by the details as `"virtual"`): site A is described like a
  distributed switch with port groups, site B like a VLAN-aware bridge on a bond with the VLAN tag on each VM adapter
  (implicit port groups); host interfaces carry `"pg"`, switch ports `"peer"`. The page gets the tabs **VMs · VLANs ·
  Checks**: selecting a VM shows its layer-2 path hop by hop and lights host, switch, firewall and cables. Four
  deliberate findings: *VLAN 31 (used by web-11) is not allowed on sw-b eth1/1-6* (error, path broken at the switch
  ports), *app-02 nic0: 10.10.33.22 is outside Workloads A* (error, marked `ai`), *vmbr0 uses MTU 9000, sw-b
  eth1/1-6 only 1500* (warning) and *hv-b3 eno2: uplink without a switch port* (not documented: redundancy not
  confirmed, never an error). The build reports them under `virtual` in its result line. The customer page has no
  virtual layer; the masked page keeps it with VM names replaced by their role (`Web server 3`) and no addresses.
- **Appendix and PDF:** `--appendix csv,md` writes `<page>.devices.csv` (one row per interface) and
  `<page>.devices.md`; printing the page (Ctrl+P, A4 landscape) gives a vector page per view plus the device
  appendix, devices link to their rows.

```
node tools/interactive.mjs examples/14-interactive/two-site.model.json --out two-site.intern.html --appendix csv,md
node tools/interactive.mjs examples/14-interactive/two-site.model.json --audience extern --out two-site.extern.html
node tools/interactive.mjs examples/14-interactive/two-site.model.json --audience extern --details masked --out two-site.extern-masked.html
```

| File | Content |
|---|---|
| `two-site.model.json` | environment model (example 13 plus `"details"`) |
| `two-site.details.json` | device details: 15 networks, 19 of 22 devices and members (fictional: RFC 1918 / RFC 5737 addresses, `example.net` names), `"virtual": "two-site.virtual.json"` |
| `two-site.virtual.json` | virtual layer: 2 clusters, 2 virtual switches, 14 VMs with 18 adapters (made-up names, private addresses) |
| `screenshot-intern.png` | internal page, detail view of `fw-a` |
| `screenshot-extern.png` | customer page (`--audience extern`), iso view with `sto-a` selected: connections only, no details |
| `screenshot-virtual-path.png` | internal page, VMs tab: path of `web-11`, broken at the switch ports (`#level=virtual&vm=web-11`) |
| `screenshot-virtual-vlan.png` | internal page, VLANs tab: VLAN 31 at site B, missing on every host trunk (`#level=virtual&vlan=b-web`) |
| `screenshot-virtual-masked.png` | masked page (`--details masked`): the same path as *Web server 3*, no addresses |

![Internal page: detail view of fw-a](screenshot-intern.png)

![Customer page: iso view, no device details](screenshot-extern.png)

![Internal page: layer-2 path of web-11, broken at the switch ports](screenshot-virtual-path.png)

![Internal page: VLAN 31 at site B, missing on the host trunks](screenshot-virtual-vlan.png)

![Masked page: the same path without names or addresses](screenshot-virtual-masked.png)
