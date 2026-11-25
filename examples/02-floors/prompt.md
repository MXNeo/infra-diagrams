# 02 · Building with floors (iso + levels)

> I need a picture of the site network across three floors: on the ground floor the technical room with the core
> firewall and two servers in the server room, on the first floor the office with two workstations (Windows, Mac),
> on the second floor an open space with three clients. The floors connect to the core through a riser; please
> show the two uplinks in different colours.

**What it shows:** stacked levels (`level`) with a name sign, content placed on each floor slab with `"on"`, a
riser (`riser`) through which beams run vertically from floor to floor, and a tag per device.

View: iso with levels · Render: `node engine/render.mjs examples/02-floors/scene.json --audience intern`
