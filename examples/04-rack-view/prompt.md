# 04 · Rack layout

> Draw the rack layout: rack A1 in the server room (42U) with two patch panels, two core switches with cable
> management, the FortiGate in U35, three Proxmox servers of 2U each from U24 upwards, a 4U backup storage and two
> UPS units at the bottom. Next to it rack B1 (24U) for backup: patch panel, access switch, PBS server, backup NAS
> and a UPS; the UPS is in warning state.

**What it shows:** `"view": "rack"`: rack units with `u` (lowest occupied U), the device library (patch panel,
switch, server, storage, firewall, UPS, cable management), blanking panels in free units, status LEDs and labels at
the side. All devices are drawn, vendor-neutral fronts; the scene names the brand per entry (`"brand": "dell"` on
the servers, `"brand": "fortinet"` on the firewall), shown as the vendor name on the front. Your own front image for
the role (`front-1u`, `front-2u`), added locally in `brands.local.json` and `assets/local/`, replaces the drawn front
with `--audience intern`.

View: rack · Render: `node engine/render.mjs examples/04-rack-view/scene.json --audience intern`
