# 11 · Glow on request (iso, 2d, rack)

> Draw a small server room: a firewall at the entrance, next to it a Proxmox cluster with three nodes and a backup
> server. The Proxmox cluster gets a golden glow underneath; nothing else should glow. The same as a block diagram
> and as racks; in the rack picture the cluster rack glows gold and in the backup rack only the backup server.

**What it shows:** glows are opt-in. Without a request nothing glows; where the prompt asks for a glow, it sits
directly on the object as a shorthand:

| View | Scene | Shorthand |
|---|---|---|
| iso | `iso.json` | `{ "use": "server-2u", "id": "pve1", …, "glow": "gold" }` (lowest node of the stack) |
| 2d | `2d.json` | `{ "kind": "group", "id": "pve", …, "glow": "gold" }` (glow around the whole group card) |
| rack | `rack.json` | `"glow": "gold"` on the rack (light on the floor) and on a rack entry (light behind the device) |

Instead of a tone you can also use `"glow": true` (default tone) or
`"glow": { "tone": "gold", "opacity": 0.8, "spread": 1.6 }`.

| File | View | Image |
|---|---|---|
| `iso.json` | iso | `render-iso.png`, `render-iso-extern.png` |
| `2d.json` | 2d | `render-2d.png` |
| `rack.json` | rack | `render-rack.png`, `render-rack-extern.png` |

View: iso, 2d, rack · Render: `node tools/examples.mjs 11-glow-on-request`
