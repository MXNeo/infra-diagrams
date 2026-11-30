# From a bill of materials and a power report to the model

For agents (and people) who get component lists of servers, storage and switches (any vendor: quote export, configuration
list, "Stückliste") and reports of a power or sizing tool, and fill an environment model (`*.model.json`) with them. The
pictures of the racks, the interactive page, Visio and the inventory then show per device its ports and its consumption,
and per rack the power and the connections it needs.

Nothing here depends on a vendor. Read what the document says; a value it does not say stays empty.

## The keys

```json
{ "id": "hv-a", "type": "hypervisor", "site": "a", "u": 2, "count": 3,
  "ports":  { "nic1": { "spec": "2x25G SFP28", "card": "Dual-port 25G adapter", "slot": 1 }, "fc": "2x32G FC", "bmc": 1, "psu": "2xC14" },
  "watts":  { "typ": 620, "max": 980 },
  "power":  { "psu": 1100, "redundancy": "1+1" },
  "source": { "ports": "BoM lines 3 to 14", "watts": "Power report p. 2", "power": "BoM line 12" } }
```

| Key | What it is |
|---|---|
| `ports` | the I/O ports by group (README, "Ports, PDUs and the racks from the rear"). A group may be `{ "spec", "face"?, "card"?, "slot"? }`: which card it is on; groups with the same slot are one card |
| `"psu": "2xC14"` | the supplies: their number and their **plug** (a port group; `"psu": 2` when the plug is not known) |
| `watts` | the **consumption of one device** in W: a number is the maximum, `{ "typ", "max" }` both; one of the two may be missing |
| `power.psu` | the **rated power of one supply** in W. Only for checks, never added up |
| `power.redundancy` | `"n+m"`: n supplies are needed, m are spare. n + m is the number of supplies |
| `power.max` | the **load limit** of a `pdu` or a `ups` in W (no other type has it) |
| `source` | where the values come from: a text for all, or `{ "ports", "ports.<group>", "watts", "power" }`. `"manual"`: entered by hand |

A device group (`count` or `members`) gives them once; a member overrides single values (`"members": ["hv-a1", { "id": "hv-a3",
"ports": { "nic3": "2x100G QSFP28" }, "watts": { "max": 1060 }, "source": { "ports.nic3": "BoM line 15" } }]`), `null` takes
one away. Everything is checked; an error names the device.

## What to take from a bill of materials

Go through it position by position. One **configuration** (a chassis with everything below it, up to the next chassis) is
one device; its quantity is the number of devices.

1. **How many, how high.** Quantity of the chassis position; height in units (`u`) from the chassis name or text ("1U",
   "2 HE"). Not said: leave `u` away only when the type's height fits (server 2 U), else ask.
2. **Type:** `server`, `hypervisor` (only when the user or the document says it runs virtualisation), `storage` (also a
   disk shelf), `backup`, `tape`, `switch`, `router`, `firewall`, `ups`, `pdu`; anything else `generic` with `u` and `role`.
3. **Network adapters and HBAs:** per card one group: number of ports on the card × quantity of the card, speed and
   connector ("dual-port 10/25GbE SFP28" → `2x25G SFP28`; "quad-port 1GbE" → `4x1G RJ45`; "32Gb dual-port FC" →
   `2x32G FC`). Two equal cards are two groups: `nic1`, `nic2`. Onboard ports: `lom`; a mezzanine or OCP card: `ocp`.
   A card that can do several speeds: the speed the document names for it, else the highest, and say so in the hand-over.
   `slot` only when the document gives it, `card` a short neutral name ("Dual-port 25G adapter"), never a part number.
4. **Transceivers, cables, licences, rails, risers, drives, CPUs, memory:** no ports. A transceiver only tells the
   connector or speed that is really used (a 25G card with 10G optics: `2x10G SFP28` and a word to the user).
5. **Management port:** `"bmc": 1` when the server has one (nearly every server lists it or its licence); a separate
   console port `"con": 1`.
6. **Power supplies:** quantity per device, rated W (`power.psu`), plug. The plug comes from the supply or from the power
   cord of the list: a cord "C13 to C14" has its C13 end at the supply, so the supply's inlet is **C14**; "C19 to C20"
   means **C20**. Neither said: `"psu": 2` without a plug. Two supplies with "redundant" or "1+1": `"redundancy": "1+1"`;
   four with "2+2": `"2+2"`; "N+1" with k supplies is `"<k-1>+1"`. Redundancy not said: leave it away.
7. **PDUs and UPS:** outlets (`"1-24": "C13", "25-32": "C19"`), inlet (`"in": "CEE 32A 3P"`), load limit `power.max`, feed.

**Never into the model:** prices, discounts, totals of the quote, quote, order and contract numbers, customer contacts and
addresses, names of sales people, support and licence terms. Part and serial numbers only when the user wants them, and
then in the device details (`details.md`), not in the model. The file itself is not copied, quoted or published.

## What to take from a power report

Reports of sizing tools name several figures for one configuration. What each of them is:

| In the report (wording differs) | Is it consumption? | Into the model |
|---|---|---|
| typical, average, expected, "at 50 % load / workload" | yes | `watts.typ` |
| maximum, peak, worst case, "at 100 % load", "max input power" | yes | `watts.max` |
| idle, standby | no (too low to plan with) | nowhere |
| power supply rating, nameplate, label, "PSU capacity" | **no**: what a supply can deliver | `power.psu` (one supply), never `watts` |
| circuit sizing, breaker, recommended circuit, inrush | no | nowhere |
| apparent power (VA, kVA), current (A) | no | nowhere; take the W beside it |
| heat dissipation in BTU/h | consumption in another unit | W = BTU/h ÷ 3.412; only when the W are missing, and say so in `source` |
| total of all devices, of a rack, of the quote | a sum | divide only when it clearly is n equal devices; else the per-device page |

- **One device.** `watts` is the consumption of **one** device with all its supplies together, not of one supply and not of
  the whole quantity. A report that lists "per supply" values: their sum, when the supplies share the load.
- **Only one figure and no word whether it is typical or maximum:** ask. Until then leave `watts` away.
- **A range or several load points:** typical = the point the tool calls typical or average, maximum = the highest one.
- **Never estimate.** Not from the rated power of the supplies, not from a similar device, not from the CPU's TDP. A
  missing value is shown as missing, and the totals say so ("≥ 6.5 kW", "2 of 14 devices without power data"); a guessed
  one is not noticed by anybody.

## Several devices

- **Identical configurations:** one device with `count`, or a device group with `members` when they have names.
- **Nearly identical** (one host has one card more): one device group, the member overrides only what differs.
- **Different configurations** (other CPU, other power value, other height): devices of their own, even when they are in
  the same hypervisor cluster (`group` names it).
- **Dual-node and multi-node chassis, blade enclosures:** the **chassis** is the device: it has the height, the supplies,
  the consumption (the whole enclosure) and the ports, per node as alternatives: `"{n1,n2}.nic1": "2x25G SFP28",
  "{n1,n2}.bmc": 1, "psu": "2xC20"`. Nodes are not devices of their own (they would take units of the rack). A report with
  values per node: add them up only when it says that fans and supplies are included, else take the enclosure's total or ask.
- **Redundancy of a blade enclosure** is often N+1 or N+N: 6 supplies N+N → `"3+3"`, N+1 → `"5+1"`. Feeds: supplies are
  drawn and counted A, B, A, B in turn.

## Existing devices, and reading the documents again

A server that is already there has no bill of materials. The user (or a colleague) names a few values: `"source": "manual"`
on the device, or per value (`"source": { "watts": "manual", "ports": "BoM line 4" }`).

When a new version of a document arrives:

1. Update **by id**: the same device keeps its id, name, place in the rack and everything the document does not say.
2. **Never drop** a device whose `source` is `"manual"`, and never replace a value whose source is `"manual"`: say what the
   new document says instead, and ask.
3. A device that the new document no longer has and that is not manual: ask before removing it.
4. Give every value you write its new `source`.

The whiteboard keeps manual values and devices when a model is merged into a drawing. A whiteboard page for outside
(`--audience extern`, the default) holds no sources except the mark "manual": use `--audience intern` for a page you work
with, and take the sources from your own model when a page for outside comes back.

`source` is for inside: it is in the model, in internal pages and in the inventory with `--audience intern`, never in a
picture, a Visio file or a page for outside (every such build is checked). Write it short and neutral ("BoM line 14",
"Power report p. 2"): no customer, no quote number, no file path.

## What is computed

`node infra-diagrams.mjs model <file>.model.json` gives `loads` (per site and rack) and `checks.power`:

- **Load** = the consumption of the devices in the racks. The rated power of supplies is never added up. PDUs, UPS and patch
  panels count only when they have `watts` of their own; without them they are not missing either.
- `typ` and `max` are summed separately: `{ "w": 6580, "n": 11 }` of `devices: 11`; n below `devices` = a minimum.
  `missing`: the devices without any value.
- **Power connections** (`outlets`): the plugs of the supplies as the outlets they need (C14 → C13, C20 → C19, C16 → C15,
  C22 → C21, others as they are); `noPlug`: supplies without a plug.
- **Ports:** the installed LAN, SAN and SAS ports of the end devices (server, hypervisor, backup, storage, tape, generic) by
  speed, and the management ports of all devices. They are the ports that **are there**, not the ones in use: how many are
  cabled is not in a bill of materials. Ports of switches, routers, firewalls and patch panels are not counted.
- Ports that are only assumed (no `ports` given) are not counted; `noPorts` lists these devices.
- **Loss of a feed** (`feeds`, only in a rack with PDUs of both feeds): the maximum the other feed has to carry, the devices
  that go down (fewer supplies left than n of their redundancy, or a single supply on the lost feed), the limit of the PDUs
  (`power.max`) when all of that feed give it. A device whose supplies are not given is counted as running.
- **Checks** (`checks.power`), from given values only: supplies that cannot carry the maximum under their redundancy, a
  maximum above all supplies together, a feed or a UPS above its limit, more outlets of a type needed than the PDUs have.

In the pictures: `"rackShow": { "totals": true, "watts": true }` in the model (or `model --rack-show totals,watts`): a box
per rack with its totals, and "620 / 980 W" (typical / maximum) beside each device. Use it with `"rackSides": "rear"`. PDUs
that are switched off (`"pdus": false`) are not in the box either. Racks drawn in the iso style have no labels, so neither.

The table: `model --inventory csv,md` (with `--audience intern` also the sources): one row per device, sums per rack and site.

## A worked example (invented)

The quote export, shortened:

| Pos | Qty | Text | Price |
|---|---|---|---|
| 1 | 2 | Rack server 2U, 8 bays | 4 100.00 |
| 1.1 | 4 | CPU 24 cores | … |
| 1.2 | 4 | Adapter, dual-port 10/25GbE SFP28 | … |
| 1.3 | 2 | HBA, dual-port 32Gb FC | … |
| 1.4 | 4 | Power supply 1100 W, hot-plug, redundant (1+1) | … |
| 1.5 | 4 | Power cord C13-C14, 2 m | … |
| 1.6 | 2 | Remote management licence | … |
| 2 | 1 | Rack server 1U | 2 300.00 |
| 2.1 | 1 | OCP adapter, quad-port 1GbE BASE-T | … |
| 2.2 | 1 | Power supply 800 W | … |

The report of the sizing tool: "Configuration 1 (per system): typical workload 540 W, maximum 870 W, 2 × 1100 W 1+1,
2968 BTU/h. Configuration 2: not calculated." And by phone: "We also have an old tape library, 4 U, about 200 W at most."

The quantities are for all servers of a position: 4 adapters for 2 servers are 2 each, 4 supplies are 2 each.

```json
{ "model": {
  "title": "Example", "rackSides": "rear", "rackShow": { "totals": true, "watts": true },
  "sites": [{ "id": "a", "name": "Server room", "racks": [{ "name": "Rack 1", "units": 24 }] }],
  "devices": [
    { "id": "srv-a", "type": "server", "site": "a", "u": 2, "count": 2, "label": "SRV-0",
      "ports": { "nic1": { "spec": "2x25G SFP28", "card": "Dual-port 25G adapter" }, "nic2": { "spec": "2x25G SFP28", "card": "Dual-port 25G adapter" },
                 "fc": { "spec": "2x32G FC", "card": "Dual-port 32G HBA" }, "bmc": 1, "psu": "2xC14" },
      "watts": { "typ": 540, "max": 870 }, "power": { "psu": 1100, "redundancy": "1+1" },
      "source": { "ports": "BoM 1.2 to 1.6", "power": "BoM 1.4", "watts": "Power report, configuration 1" } },
    { "id": "srv-b", "type": "server", "site": "a", "u": 1, "label": "SRV-03",
      "ports": { "ocp": { "spec": "4x1G RJ45", "card": "OCP quad-port 1G adapter" }, "psu": 1 }, "power": { "psu": 800 },
      "source": { "ports": "BoM 2.1, 2.2", "power": "BoM 2.2" } },
    { "id": "tape-a", "type": "tape", "site": "a", "label": "TAPE-01", "watts": { "max": 200 }, "source": "manual" }
  ]
} }
```

Why: the 2968 BTU/h are 870 W, the same figure again. SRV-03 has no `watts` (not calculated; its 800 W supply is not its
consumption) and no plug (no cord in the list). The tape library's ports are unknown, so they are drawn as assumed and not
counted. Prices, CPUs and the licence go nowhere; the licence only says that there is a management port.

Result: **≥ 1.9 kW max, ≥ 1.1 kW typical**, 4 × C13 and 1 × plug not given, LAN 8 × 25G and 4 × 1G, SAN 4 × 32G FC, 2
management ports, 1 of 4 devices without power data, 2 of 4 without a typical value, 1 of 4 without port data.

## Before handing over

1. `model` ran without an error; `checks.power` read and each finding explained or put right.
2. `loads`: do the number of devices, the power connections and the ports match the quantities of the list? (A quantity
   for all servers taken per server is the usual mistake: twice the ports.)
3. The sums look like the report's own total, if it has one (typical with typical, maximum with maximum).
4. Every value has a `source`; nothing was estimated; no price, number or name of a person is in the model.
5. Tell the user, in this order: what is missing (`missing`, `noPorts`, plugs, redundancy), what you decided (speeds, types,
   which figure is typical), what you asked and got no answer to. Then the totals, with "at least" when something is missing.
6. Pictures for the customer: `--audience extern`.
