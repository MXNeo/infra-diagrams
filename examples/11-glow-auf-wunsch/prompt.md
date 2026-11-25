# 11 · Glow auf Wunsch (iso, 2d, rack)

> Zeichne einen kleinen Serverraum: Firewall am Eingang, daneben ein Proxmox-Cluster mit drei Knoten und ein
> Backup-Server. Der Proxmox-Cluster bekommt einen goldenen Glow darunter, sonst soll nichts leuchten. Dasselbe als
> Blockschaltbild und als Racks; im Rack-Bild leuchtet das Cluster-Rack golden und im Backup-Rack nur der Backup-Server.

**Was es zeigt:** Glows sind opt-in. Ohne Wunsch leuchtet nichts; wo der Prompt einen Glow verlangt, steht er als
Kurzform direkt am Objekt:

| Ansicht | Szene | Kurzform |
|---|---|---|
| iso | `iso.json` | `{ "use": "server-2u", "id": "pve1", …, "glow": "gold" }` (unterster Knoten des Stapels) |
| 2d | `2d.json` | `{ "kind": "group", "id": "pve", …, "glow": "gold" }` (Glow um die ganze Gruppen-Karte) |
| rack | `rack.json` | `"glow": "gold"` am Rack (Licht am Boden) und an einem Rack-Eintrag (Licht hinter dem Gerät) |

Statt eines Tons geht auch `"glow": true` (Standardton) oder `"glow": { "tone": "gold", "opacity": 0.8, "spread": 1.6 }`.

| Datei | Ansicht | Bild |
|---|---|---|
| `iso.json` | iso | `render-iso.png`, `render-iso-extern.png` |
| `2d.json` | 2d | `render-2d.png` |
| `rack.json` | rack | `render-rack.png`, `render-rack-extern.png` |

Ansicht: iso, 2d, rack · Rendern: `node tools/examples.mjs 11-glow-auf-wunsch`
