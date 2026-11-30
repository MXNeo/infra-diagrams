# 22 · Power and connections per rack

> Here are the parts lists and the power report of our two racks, draw the racks from the rear for the customer, with what
> each device consumes and what each rack needs. Rack 1 (42U): two firewalls (60 W typical, 95 W maximum), two leaf switches
> (250 / 420 W), three hypervisor hosts with two 1600 W supplies each, C20 (620 / 980 W; the third one has a 100G card and an
> OCP card more: 680 / 1060 W), two 1U application servers (310 / 520 W, the second one without the 25G card 290 / 480 W), the
> storage (780 / 1150 W) and its disk shelf (240 / 380 W), two UPS of 8 kW, two vertical PDUs of 11 kW. Rack 2 (30U): the
> out-of-band switch with one supply (45 / 80 W), the backup server (410 / 690 W), the tape library (120 / 260 W) and two
> horizontal PDUs of 3.6 kW. Two servers there are already in place: DB-01 takes 750 W at most, about LAB-01 nothing is known.

**What it shows:** the consumption beside each device and a box per rack with its totals, all values invented. One
environment model (`server-room.model.json`) with `"rackShow": { "totals": true, "watts": true }`.

| File | View | Image |
|---|---|---|
| `server-room.model.json` | environment model (source) | – |
| `racks-rear.json` | racks from the rear (default design) | `render-racks-rear.png` |
| `racks-rear-classic-de.json` | the same in the classic design, in German | `render-racks-rear-classic-de.png` |

- **Values:** `watts` is the consumption of one device, `power` the rating of a supply and the redundancy, the plugs are in
  the ports (`"psu": "2xC20"`). A device group says them once, HV-03 and APP-02 override what differs.
- **Sources:** every value says where it comes from (`source`); LAB-01 and DB-01 are `"manual"`. Nothing of it is in the pictures.
- **Not known stays missing:** LAB-01 has no values and no ports, DB-01 no typical value; the sums of Rack 2 are minimums
  ("≥ 1.8 kW") and say what is missing. Nothing is estimated from the supplies.
- **Loss of a feed:** Rack 2 loses OOB-01 with feed A (one supply).

Both scenes are the generated `racks-rear` (`node tools/model.mjs server-room.model.json --views racks`, the second one with
`"design": "classic"` and `--language de`) with `"scale": 1.4`, one item per line. The inventory: `node tools/model.mjs
server-room.model.json --inventory csv,md`. Vendor-neutral, so the internal and external pictures are the same. View: rack
