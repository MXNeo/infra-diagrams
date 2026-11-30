# 21 · Racks from the rear, with ports and PDUs

> Draw the two racks of our server room from the front and from the rear. Rack 1 (42U) has two vertical PDUs and holds
> a patch panel, two firewalls, two leaf switches (48 × 25G and 6 × 100G, mounted with their ports to the rear), three
> hypervisor hosts with two dual-port 25G cards and a dual-port 32G FC card each (the third one also has 2 × 100G and a
> 4 × 10G OCP card), two 1U application servers with 2 × 1G onboard (the first one with a 25G card), the storage with
> its disk shelf and two UPS. Rack 2 (24U): the out-of-band switch, a load balancer (8 × 10G), a lab server nobody has
> documented, the backup server, the tape library and two horizontal PDUs, A and B.

**What it shows:** the rears are drawn from the ports of the devices, vendor-neutral, in both designs. One environment
model (`server-room.model.json`) with `"rackSides": "rear"`.

| File | View | Image |
|---|---|---|
| `server-room.model.json` | environment model (source) | – |
| `racks-rear.json` | racks from the rear (default design) | `render-racks-rear.png` |
| `racks-both-classic.json` | front beside rear (`"side": "both"`, classic design) | `render-racks-both-classic.png` |

- **Ports:** groups such as `"nic1": "2x25G SFP28"` or `"psu": 2` at the device; a device group gives them once, HV-03 adds a
  card and APP-02 takes one away (`"nic1": null`). What is not known is left out: LAB-01 has no `ports`, so its type's
  preset is drawn pale and its label says "assumed"; the same goes for the outlets of the short form `"pdus": 2`.
- **Mounting:** switches have their ports at the front; the leaf switches are built in the other way round
  (`"mount": "rear"`), so the front shows their fans and power supplies.
- **PDUs:** `"pdus": 2` hangs one A and one B at the rear posts (only then the rack is drawn wider); PDU 2A and 2B are
  devices of type `pdu` with `"u": 1` and `2`.

Both scenes are the generated `racks-rear` and `racks-both` (`node tools/model.mjs server-room.model.json --views racks
[--rack-sides both]`) with `"scale": 1.6`, one item per line. Vendor-neutral, so the internal and external pictures are
the same. View: rack
