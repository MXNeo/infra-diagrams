# Device details and the interactive export

An environment model (`*.model.json`, see the README section "Editor") describes what is drawn: sites, devices by
type, links. **Device details** describe what is behind each device: hostname, management address, interfaces with
address / VLAN / network, role, OS, notes, links to documents. They live in a sidecar file next to the model and are
used by the **interactive export** (`tools/interactive.mjs`, skill command `interactive`): one offline HTML page with
all views, hover highlight, a side panel with search and filters, a detail view per device and a printable device
appendix. An optional **virtual layer** ([below](#virtual-layer)) adds virtual switches, port groups, uplinks and VMs,
and traces and checks the layer-2 path of every VM adapter.

The details never go into the scenes, the SVG/PNG renders, the editor or the Visio export. Only the interactive
export reads them, and only at the level you choose ([export levels](#export-levels)).

## Referencing the details

```json
{ "model": {
  "title": "Two-site virtualisation with backup",
  "details": "two-site.details.json",
  "sites": [ … ], "devices": [ … ], "links": [ … ]
} }
```

`"details"` is a file name relative to the model file (recommended: `<name>.details.json` next to
`<name>.model.json`) or the details object itself (inline, for small models). Full example:
[examples/14-interactive](../examples/14-interactive/).

## Format

```json
{
  "_about": "free text, ignored",
  "source": { "kind": "inventory", "file": "inventory.csv", "date": "2026-11-20" },
  "networks": [
    { "id": "a-mgmt", "name": "Management A", "site": "a", "cidr": "10.10.10.0/24", "vlan": 10, "gateway": "10.10.10.1" }
  ],
  "devices": {
    "fw-a": {
      "hostname": "fw-a01.dc-a.example.net", "role": "Perimeter firewall, VPN endpoint", "os": "Firewall OS 10.2",
      "mgmt": "10.10.10.2",
      "interfaces": [
        { "name": "lan0", "net": "a-mgmt", "ip": "10.10.10.1" },
        { "name": "eth1/49", "vlans": [10, 30], "mode": "trunk", "speed": "25G", "note": "uplink core" }
      ],
      "notes": "Default gateway for management and workload networks.",
      "docs": [{ "title": "Firewall rule base", "href": "https://wiki.example.net/network/firewall-rules" }],
      "ai": ["os"]
    }
  }
}
```

| Key | Content |
|---|---|
| `source` | where the details come from (`kind`, `file`, `date`, free keys); shown at the end of the device list (level `on` only) |
| `networks[]` | `id` (required, unique), `name`, `site` (a site id of the model; empty = shared), `cidr` (required, e.g. `10.10.10.0/24`), `vlan` (1–4094), `gateway`, `notes` |
| `devices` | an object keyed by **device id or group member id** of the model (`fw-a`, `hv-a` for the device group, `hv-a1` … for its members; templates with `"site": "*"` are expanded first, so `fw-{site}` becomes `fw-a`, `fw-b`) |
| `devices.<id>.hostname` | host name (FQDN or short) |
| `devices.<id>.role` | what the device does here; replaces the generic type role ("Firewall") in the page |
| `devices.<id>.os` | operating system with version; the masked level shows only the family ("Firewall OS") |
| `devices.<id>.mgmt` | management address |
| `devices.<id>.interfaces[]` | `name` (required, unique per device), `net` (a network id), `ip`, `vlan` (access VLAN, default: the network's), `vlans` (list, for trunks), `mode` (`access` \| `trunk`), `speed`, `mtu`, `note`; for the virtual layer `pg` (host interface: its port group) and `peer` `{ "device", "port"? }` (switch port: what is plugged in) |
| `devices.<id>.notes` | free text |
| `devices.<id>.docs[]` | `{ "title", "href" }`; only `http(s)` links become links in the page, anything else is shown as text |
| `virtual` | the virtual layer: a file name (relative to the details file) or the object, see [Virtual layer](#virtual-layer) |
| `devices.<id>.ai` | list of the fields above that an assistant filled in and nobody has confirmed yet (`hostname`, `role`, `os`, `mgmt`, `interfaces`, `notes`, `docs`); the page marks them **suggested** |

**Ports and interfaces:** the hardware (which ports a device has, with speed and connector) is in the model, `ports` of
the device (README, "Ports, PDUs and the racks from the rear"). Addresses, VLANs, modes and bonds are here. There is no
second description of a port: an entry in `interfaces` uses the **same name** (`nic1/1`, `lom1`, `eth1/49`, `a.fc1`), and
`speed` only says what the link runs at when that differs from the port. Logical interfaces (a bond, `vmk0`, `vlan20`)
have no port. Nothing is checked between the two yet.

Addresses are IPv4 or IPv6; the range checks work on IPv4. Keep every field optional except the ids: a device with
only `role` and `notes` is fine.

## Checks while building

Every build checks the details against the model and reports **warnings** in its JSON result line (the build goes
on); the page at level `on` lists the same findings as **Inventory check** at the top of the device list:

- a key in `devices` that is no device or group member of the model (never exported)
- unknown fields (ignored, never exported), wrong types (`ai`, `docs`, `interfaces` must be lists)
- networks: missing or duplicate `id`, missing or invalid `cidr`, host bits set, unknown `site`, VLAN outside
  1–4094, gateway outside the network
- interfaces: missing or duplicate `name`, unknown `net`, invalid VLAN / `vlans` / `mode`, a VLAN that differs from
  the network's
- addresses: not an IP address, **outside its network**, the network address itself, **the same address on two
  devices** (the same address twice on one device, e.g. management = an interface, is fine)
- the same hostname on two devices

Errors that stop the build: the details file is not valid JSON, `devices` is not an object, `networks` is not a list,
or the model names a details file that does not exist while the level is `on` or `masked`.

## Export levels

| `--details` | Default for | The page and the appendix contain |
|---|---|---|
| `on` | `--audience intern` | everything in the details file; the header says **Internal · contains addresses** |
| `off` | `--audience extern` (forced) | no details at all: device names, types, sites, connections, i.e. what the drawing shows anyway |
| `masked` | explicit request only | role, OS family, interface names, network names, VLANs and prefix lengths; no hostnames, addresses, gateways, notes, documents or source |

`--audience extern --details on` is turned into `off` (with a note in the result line): the full details never go
to an external page. `masked` is for a customer copy that should still explain the network layout; use it only when
somebody asks for it.

**Leak check (every build):** after building, the page and the appendix files are searched for every value of the
details file (and of the [virtual layer](#privacy)) that the level must not show (level `off`: every text value; `masked`: hostnames, addresses, networks
in CIDR form, gateways, notes, document titles and links, the source, OS strings with a version), raw, JSON-escaped
and HTML-escaped. Values that the public part explains anyway (template, model without details, drawings) do not
count. A hit fails the build (`ok: false`, exit code 1, `leaks` lists the field paths) and nothing is written.

## The page

```
node tools/interactive.mjs <model.json> [--out <file>.html] [--audience intern|extern] [--details on|off|masked] [--appendix csv|md|csv,md] [--title "…"]
node infra-diagrams.mjs interactive …                                                   (skill bundle)
→ {"ok":true,"file":"…/two-site.intern.html","bytes":818354,"audience":"intern","details":"on","views":["2d","iso","rack-a","rack-b"],"devices":22,"withDetails":19,"appendix":[],"leakCheck":{"checked":0,"leaks":0},"warnings":[…],
   "virtual":{"clusters":2,"switches":2,"portGroups":12,"vms":14,"paths":18,"broken":2,"checks":{"error":2,"warning":1,"undocumented":1},"findings":[…],"inPage":true}}
```

Default output: `<model dir>/<stem>.<audience>.html` (`<stem>.<audience>-masked.html` for the masked level). One
self-contained HTML file (≈ 0.7 MB for two sites): the views are rendered in Node (the same SVGs as `render`), so the
page holds no engine, no model and no details beyond the level; it loads nothing from the network.

- **Tabs** 2D / Iso / Rack per site; scroll to zoom, drag to pan, fit button.
- **Hover** a device or a connection: it and its neighbours are highlighted, a compact tooltip shows name, role,
  management address and OS (at level `on`).
- **Side panel:** search (name, hostname, IP, OS, interface, network), filters for site, role and network (a
  network matches devices with an interface in it or an address inside its range), the device list grouped by site
  with the members of a device group under it, coverage ("19 of 22 with details"), the inventory check, and the
  **detail view** of the selected device: facts, interfaces, notes, documents, group members, connections (each a
  button to jump there). Fields listed in `ai` carry a **suggested** mark.
- **Deep links:** the address bar always holds the state, e.g. `#view=iso&dev=hv-a2` or
  `#view=2d&q=backup&net=a-bak`; a shared link opens the same view, selection, search and filters.
- **Phone width:** the panel moves below the drawing.
- **Print / PDF:** Ctrl+P or headless Chrome/Edge (`msedge --headless --print-to-pdf=out.pdf --no-pdf-header-footer
  --generate-pdf-document-outline <page>.html`) gives A4 landscape vector pages, one per view, then the device
  appendix grouped by site. Every device in the drawings links to its appendix row, and the headings (view names,
  "Devices", sites) become PDF bookmarks. There is no JavaScript in the PDF.

## Device appendix as CSV / Markdown

`--appendix csv`, `--appendix md` or `--appendix csv,md` also writes the appendix next to the page, with exactly the
columns the level lets through (the column `cluster` of the CSV is the device group of a member):

| File | Rows | Columns (`on`) |
|---|---|---|
| `<page>.devices.csv` | one per interface (devices without interfaces: one row) | site, device, cluster, role, hostname, mgmt, os, interface, address, prefix, network, vlan, mode, speed, note, suggested |
| `<page>.devices.md` | one per device, interfaces in one cell | Device, Role, Hostname, Management, OS, Interfaces, Suggested |

Level `masked`: site, device, cluster, role, os, interface, prefix, network, vlan, mode, speed. Level `off`: site,
device, cluster, type, role, label, description. The CSV is UTF-8 with a byte order mark, comma-separated, CRLF line
ends (opens directly in spreadsheet programs); values that a spreadsheet would read as a formula get a leading
apostrophe. The leak check covers these files too.

## Filling the details (assistant)

From an inventory export (CSV/XLSX from a CMDB, IPAM, a hypervisor or monitoring tool) or from what the user writes:

1. Map each row to a device or member id of the model (hostname or label); collect the rows that do not fit and ask.
2. Networks first (`id`, `name`, `site`, `cidr`, `vlan`, `gateway`), then per device `hostname`, `mgmt`, `os`,
   `role`, `interfaces` (`net` refers to a network id).
3. Everything you inferred instead of reading it (an OS from the host name, a role from the type, an address from a
   naming pattern) goes into `ai` for that device, so the page shows it as **suggested**.
4. Build with `--details on` (intern), read `warnings`, fix or report them; the user confirms, then remove the field
   from `ai`.

## Virtual layer

What runs inside a hypervisor cluster or host: virtual switches, port groups, uplinks (physical NICs and the switch
port each one is plugged into) and, optionally, the VMs. With it the interactive page traces the **layer-2 path of
every VM adapter** — VM → vNIC → port group / VLAN → virtual switch → uplinks → switch ports → VLAN on the switch →
gateway — and checks it hop by hop. It is part of the details (never of the model or the drawings) and follows the
same export levels.

```json
{ "networks": [ … ], "devices": { … }, "virtual": "two-site.virtual.json" }
```

`"virtual"` is a file name relative to the details file (recommended: `<name>.virtual.json`) or the object inline.
Full example: [examples/14-interactive](../examples/14-interactive/) (site A distributed switch with port groups,
site B VLAN-aware bridge with the VLAN tag on each VM adapter).

### Format

```json
{
  "source": [{ "kind": "inventory-export", "file": "vm-inventory-site-a.xlsx", "date": "2026-11-18", "covers": ["hv-a"] }],
  "clusters": [{
    "id": "hv-a",
    "switches": [{
      "id": "dvs-a", "name": "dvs-prod-a", "kind": "distributed", "mtu": 9000, "bond": { "name": "lag1", "mode": "lacp" },
      "portGroups": [{ "id": "pg-a-web", "name": "PG-Web", "vlan": 31, "net": "a-web" }]
    }],
    "nics": { "hv-a1": [{ "name": "vmnic0", "speed": "25G", "switch": "dvs-a", "peer": { "device": "sw-a", "port": "eth1/1" } }] },
    "vms": [{ "id": "web-01", "role": "Web server", "os": "Linux 6.1", "vcpu": 2, "ram": 4, "host": "hv-a1",
              "nics": [{ "name": "nic0", "pg": "pg-a-web", "ip": "10.10.31.21" }], "ai": ["role"] }]
  }]
}
```

| Key | Content |
|---|---|
| `source[]` | where the layer comes from: `kind`, `file`, `date`, `covers` (cluster ids), `note`; shown as a dated snapshot (level `on` only) |
| `clusters[].id` | model device id of the hypervisor cluster (or of a single host) |
| `clusters[].hosts` | member ids it covers (default: all members the model gives the device) |
| `switches[]` | `id` (unique in the file), `name`, `kind` (`distributed` \| `standard` \| `bridge` \| `external`), `scope` (`cluster`: one object for all hosts, default for `distributed`; `host`: the same definition on every host), `hosts` (a subset, for a switch only some hosts have), `mtu`, `vlanAware` (bridges), `bond` `{ name, mode }` (`lacp` \| `static` \| `active-backup` \| `load-based`) |
| `switches[].portGroups[]` | `id` (unique), `name`, `vlan` or `vlans` (a trunk to a VM), `net` (a network id of the details; without it, the one network of the site with that VLAN is used), `implicit` |
| `nics.<host>[]` | physical NICs = uplinks: `name`, `speed`, `switch` (switch id or name), `peer` `{ device, port }` (the switch port; the weak spot of most inventories), `mac` |
| `vms[]` (optional) | `id`, `name`, `role`, `os`, `vcpu`, `ram` (GB), `host` (where it was last seen: VMs belong to the cluster, live migration moves them), `notes`, `ai` (fields an assistant filled in: `name`, `role`, `os`, `vcpu`, `ram`, `host`, `nics`, `notes`) |
| `vms[].nics[]` | `name`, `pg` (port group id) **or** `switch` + `vlan` (implicit port group, see below), `ip`, `mac` |

What stays where it already is:

- **Host interfaces** (management, migration, storage: vmkN, `vmbr0.10`, host vNICs) stay in
  `devices[<host>].interfaces` and gain `"pg": "<port group id>"` (or `"<switch>.<vlan>"` for an implicit one).
- **Switch ports** stay in `devices[<switch>].interfaces` (`mode`, `vlans`, `mtu`; a range such as `eth1/1-6` covers
  `eth1/3`) and gain `"peer": { "device", "port"? }` for what is plugged in (the firewall, a cluster, a storage
  array). The port towards the gateway device is how the page finds "VLAN on the switch".
- **Networks** (CIDR, VLAN, gateway) stay in `networks`; a port group points to one with `net`. The gateway device is
  the device whose interface holds the network's `gateway` address.

**Implicit port groups.** Bridges and Hyper-V-style switches have no port group objects: the VLAN tag sits on the VM
adapter (`"switch": "vmbr0", "vlan": 31`). The page synthesises one port group per (switch, VLAN), id
`<switch id>.<vlan>` (`vmbr0.31`), so paths, VLAN view and checks work the same for every platform.

### One vocabulary for three platforms

| Neutral | VMware-style | Proxmox-style | Hyper-V-style |
|---|---|---|---|
| `kind: distributed`, `scope: cluster` | distributed switch | (SDN zone, roughly) | logical switch of a fabric manager |
| `kind: standard`, `scope: host` | standard vSwitch | — | — |
| `kind: external` | — | — | external virtual switch (bound to physical adapters or a SET team) |
| `kind: bridge`, `vlanAware` | — | Linux bridge `vmbrN` (VLAN-aware) | — |
| `bond` | LAG (LACP) / NIC teaming policy | Linux bond (`802.3ad` → `lacp`, `active-backup`, `balance-xor` → `static`) | SET / LBFO team (`Dynamic`, `HyperVPort` → `load-based`, `LACP` → `lacp`) |
| `nics.<host>` | vmnicN (uplinks) | `enoN` / `ensN` (bridge ports, bond slaves) | physical adapters of the switch / team members |
| `portGroups` | (distributed) port groups with VLAN ID | **implicit**: one per tag used on `netN` (or an SDN VNet as an explicit port group) | **implicit**: one per access VLAN of the VM adapters |
| host interface with `pg` | vmkN on a port group | `vmbr0.10` / VLAN interface with an address | ManagementOS vNIC with a VLAN ID |
| VM `nics[]` | network adapter → port group | `net0: virtio=…,bridge=vmbr0,tag=31` | VM network adapter + its VLAN setting |

### Checks

Three levels; the build reports them in its result line (`virtual.checks`, `virtual.findings`) at every level, the
page lists them in the **Checks** tab (level `on`; at `masked` with VM names replaced and without addresses):

- **error** (contradiction in the data): a port group VLAN not allowed on a switch port of an uplink of its switch,
  on any host the switch spans (one finding per switch port record, naming the hosts and the VMs that depend on it);
  a VM address outside its port group's network; a routed network whose VLAN the switch port towards the gateway
  does not carry; the same address twice (VMs, host interfaces, every address of the details); a port group VLAN that
  differs from its network's; unknown references (cluster, host, switch, port group, network, peer device), duplicate
  ids, a VM on a host outside its cluster.
- **warning** (works, but fragile): MTU of the virtual switch above the switch port's, a single uplink, uplinks of
  different speed, a bridge that is not VLAN-aware with tagged port groups, a VM without adapters, unknown fields.
- **undocumented** (the data needed for a check is missing, nothing was checked there; never read as an error): an
  uplink without a switch port, a peer switch without port records or without this port, a port group without a
  network, a gateway address on no device interface, no switch port towards the gateway recorded.

Not checked yet: LACP on one side only, port-channels (the trunk configuration lives on `Po10`, the NICs sit on
member ports), drift between the hosts of a `scope: host` switch, overlay networks, SR-IOV / passthrough.

### In the page

- Panel tabs **Devices · VMs · VLANs · Checks** (the number on Checks counts errors).
- **VMs:** grouped per cluster with VLAN chips and a status dot (red: path broken, amber: degraded or not
  documented). Selecting a VM shows its facts and the **path card**, one hop per row, each green (ok), amber
  (degraded), red (broken) or grey dashed (not documented) with the reason, and a verdict. A VM with several adapters
  gets an adapter switcher. The drawing lights the host (a badge `web-11 · VLAN 31` above it), the switch, the gateway
  and the cables between them, with a red box where a hop fails; hovering a hop lights only that hop.
- **VLANs:** one row per network (or per VLAN without a network) with VM and host counts; selecting one lists the
  port groups, every host with its uplinks → switch port and *carried* / *missing* / *not documented*, the VMs (each
  opens its path), host interfaces and the way to the gateway; the drawing marks carrying hosts yellow, missing ones
  red, with VM counts as badges.
- **Checks:** grouped by level; a click lights the devices concerned, VMs named in a finding open their path.
- **Search** (in the VMs and VLANs tabs, and as a hint line in the device list): `vlan 30` (exactly that VLAN),
  words (VM, role, host, port group, network, OS), an address (`10.20.31.21`).
- A click on a hypervisor host in the drawing while a virtual tab is open lists its VMs; the detail view of a cluster
  or host has a **Drill down → Virtual layer** button (switches, uplinks, VMs last seen there, its findings); the
  hover tooltip of a host names its VMs.
- **Deep links:** `#level=virtual&vm=web-11` (also `&nic=nic1`), `#level=virtual&vlan=b-web` (a network id or a VLAN
  number), `#level=virtual&tab=checks`, `#dev=hv-b1&level=virtual` (drill-down).
- **Print / PDF:** the appendix gets a *Virtual layer* section per cluster (switches with port groups and uplinks, VMs
  with adapters and path verdict) and the checks.

### Privacy

| Level | Virtual layer in the page |
|---|---|
| `off` (extern default, forced) | **nothing**: no data, no script, no tab; the leak check covers every text value of the virtual file |
| `masked` | the structure: switch, port group, NIC and network names, VLANs, prefix lengths, hosts, switch ports, path verdicts, checks; VM ids become `vm-<n>`, VM names `<role> <n>` (`Web server 3`); no VM or host addresses, MAC addresses, notes, OS versions (family only), source; findings worded without names and addresses |
| `on` (intern) | everything |

The build's **leak check** covers the virtual layer: at `off` every text value of the virtual file, at `masked` VM ids
and names, VM addresses, MAC addresses (VM and host NICs), notes, OS strings with a version and the source. A hit
fails the build and nothing is written. As with the details, values shorter than four characters are not searched
(a VM called `db1` is too short to tell from ordinary text): give VMs unambiguous names, or use `off`.

### Filling the virtual layer (assistant)

Read what the consultant drops in (workbook, CSV, JSON, command output, a description); no importer is needed. Map
by id and name, mark everything inferred in `ai` (per VM) and say what is missing instead of guessing.

| Source | Gives | Mapping |
|---|---|---|
| Inventory workbook (RVTools-style) `vInfo` | VMs | VM → `vms[].id`, CPUs → `vcpu`, Memory (MB / 1024) → `ram`, Host → `host`, Cluster → `clusters[].id` via the model, OS (according to the tools, else the configuration) → `os` |
| `vNetwork` | VM adapters | VM + Adapter (`Network adapter 1` → `nic0` or as is) → `nics[].name`, Network → `pg` (by port group name), IPv4 Address → `ip`, Mac Address → `mac` |
| `vSwitch` + `vPort` | standard switches and their port groups | Switch → `switches[]` (`kind: standard`, `scope: host`), MTU → `mtu`; Port Group + VLAN → `portGroups` |
| `dvSwitch` + `dvPort` | distributed switches and their port groups | Switch → `kind: distributed`, Max MTU → `mtu`, LACP → `bond`; Port group + VLAN (a trunk range → `vlans`) → `portGroups` |
| `vNIC` (physical NICs of the hosts) | uplinks | Host + Network Device → `nics.<host>[].name`, Speed → `speed`, Switch / Uplink port → `switch`, MAC → `mac` |
| `vSC_VMK` | host interfaces | Host + Device (vmkN) + Port Group + IP Address → `devices.<host>.interfaces` with `pg` |
| Proxmox `pvesh get /nodes/<node>/network --output-format json` | bridges, bonds, NICs, host addresses | `type: bridge` → switch (`kind: bridge`, `bridge_vlan_aware` → `vlanAware`, `mtu`, `bridge_ports`); `type: bond` → `bond` (`bond_mode`, `slaves`); `type: eth` → `nics`; VLAN interfaces (`vmbr0.10`) with `cidr` → host interfaces with `pg: "vmbr0.10"` |
| `pvesh get /cluster/resources --type vm` + `pvesh get /nodes/<node>/qemu/<vmid>/config` | VMs | `name` → `id`, `node` → `host`, `maxcpu`, `maxmem`; `netN: virtio=<mac>,bridge=vmbr0,tag=31` → adapter `{ name: "netN", switch: "vmbr0", vlan: 31, mac }`; addresses from the guest agent (`…/agent/network-get-interfaces`) or cloud-init `ipconfigN` |
| Hyper-V PowerShell piped to `ConvertTo-Json`: `Get-VMSwitch`, `Get-VMSwitchTeam`, `Get-NetAdapter -Physical`, `Get-VM`, `Get-VMNetworkAdapter -All`, `Get-VMNetworkAdapterVlan`, `Get-VMNetworkAdapter -ManagementOS` | switches, teams, physical adapters, VMs, adapters, VLANs | `SwitchType External` → `kind: external`; team members / `NetAdapterInterfaceDescriptions` → `nics`; `LoadBalancingAlgorithm` → `bond.mode`; VM adapter `SwitchName` + `AccessVlanId` → implicit port group (`switch` + `vlan`), `AllowedVlanIdList` (trunk mode) → explicit port group with `vlans`; `IPAddresses` → `ip`, `MacAddress` → `mac`; ManagementOS adapters → host interfaces with `pg: "<switch>.<vlan>"` |
| Switch side: `show interfaces switchport` / `show running-config interface …`, LLDP/CDP neighbour table | port mode, allowed VLANs, MTU, **which NIC sits on which port** | `devices.<switch>.interfaces` (`mode`, `vlans`, `mtu`, `peer` towards firewall / cluster) and `nics.<host>[].peer` from the neighbour table (neighbour = host, its port = the NIC) |
| A description ("3 hosts, 2 × 25G LACP to the core, port groups mgmt 10, migration 20, storage 40, two workload VLANs") | a design | the same structure; every VM field in `ai`, and say in the answer that the switch ports are a convention, not documented |

The weak spot is the **NIC → switch port** link: hypervisor inventories rarely carry it. Take it from LLDP/CDP, a
cabling plan or a stated convention ("host n uses ports 2n-1 and 2n", then say so); otherwise leave `peer` out and the
check reports *uplink without a switch port* as **not documented**. The layer is a dated snapshot (`source[].date`),
not a live inventory: a re-import replaces it.

## Extending: a drill-down level

The virtual layer is built on a hook any further level can use: a script registers
`window.__ix.addLevel({ id, label, … })`, its data travels in the page data as `D.levels[<id>]` (written by
`tools/interactive.mjs`), and nothing of the viewer is forked. All parts but `id` and `label` are optional:

| Part | Effect |
|---|---|
| `has(target, D)`, `render(target, D, ctx)` | a *Drill down* button in the detail view of a device; the level replaces the panel body (back button to the device), deep link `&dev=<id>&level=<id>` |
| `tabs: [{ id, label }]`, `tab(id, ctx)`, `tabLabel(id)`, `meta(id)`, `placeholder` | panel tabs next to *Devices*; the search box is shared, the filters are hidden |
| `focus(tabId)` | what the drawing shows for the open tab: `{ on, bad, warn, undoc, near: [device or member ids], links: [link indices], badges: [{ id, text, color }], rects }` (`rects`: boxes of group members in views that draw the group as one element) |
| `click(e, ctx)`, `over(e, ctx)` | events in the panel body while the level is shown (return true when handled); `ctx.focus(spec)` lights the drawing temporarily (hover) |
| `stage(target, ctx)`, `search(ctx)`, `escape(ctx)` | a click in the drawing / a new search text / Escape while one of its tabs is open |
| `tip(target, D)`, `hint(query, ctx)` | extra lines in the hover tooltip / above the device list (a button `data-open="<level>\|<tab>"` opens a tab) |
| `state()`, `restore(params)` | deep link keys of an open tab (`&level=<id>&…`); `restore` returns the tab to open |

`ctx` offers `D`, `esc`, `sug`, `name`, `query()`, `setQuery()`, `focus()`, `refresh()`, `sync()`, `open(level, tab)`,
`go(id)`, `linksBetween(a, b)`, `linksOf(id)`, `view()`.
