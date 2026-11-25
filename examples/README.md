# Prompt-Beispiele

Jeder Ordner enthält den Prompt, den man der Skill in natürlicher Sprache gibt (`prompt.md`), die Szene, die
daraus entsteht (`scene.json`), und das Ergebnis (`render.png` für intern, `render-extern.png`, wo extern
Logos durch Text ersetzt werden). Ein Ordner mit einer Szene je Ansicht (`iso.json`, `2d.json`, `rack.json`
statt `scene.json`) bekommt je Szene `render-<name>.png` und `render-<name>-extern.png`.

| # | Beispiel | Ansicht | zeigt | Render |
|---|---|---|---|---|
| 01 | [Proxmox-Cluster mit DR-Site](01-proxmox-dr-site/) | iso | fiktives Kundenszenario: Zonen, Badges, Strahlen, VPN-Tunnel, Legende | ja |
| 02 | [Gebäude mit Stockwerken](02-stockwerke/) | iso + Ebenen | Etagen, Steigtrasse, Strahlen über mehrere Ebenen | ja |
| 03 | [Blockschaltbild](03-blockdiagramm-2d/) | 2d | Gruppen, Gerätefronten, Netzknoten, Leitungstypen | ja |
| 04 | [Rack-Belegung](04-rack-ansicht/) | rack | zwei Racks, Geräte-Bibliothek, Status | ja |
| 05 | [Logos intern vs. extern](05-logos-intern-extern/) | iso | dieselbe Szene mit und ohne Herstellerlogos | ja |
| 06 | [Design „klassisch“](06-design-klassisch/) | 2d | `"design": "klassisch"` | nach Merge des Design-Systems |
| 07 | [Firmenpalette](07-firmenpalette/) | iso | `"colors"`, `"components"` | nach Merge des Design-Systems |
| 08 | [Bonds und Verbindungstypen](08-bonds-verbindungstypen/) | 2d | `"type"`, `"links"`, `"bond": 2` | nach Merge des Design-Systems |
| 09 | [Gerätefronten aus Visio-Stencils](09-stencils/) | 2d, iso, rack | `"asset": "lib:<hersteller>/…"` aus der Asset-Library (nur Stencils, deren Lizenz die Umwandlung erlaubt) | nur lokal (Stencil-Material) |
| 10 | [Metro-Storage-Cluster](10-metro-storage-cluster/) | iso, 2d, rack | zwei RZ und Quorum-Standort, nummerierte Datenflüsse, Basisgeräte | 2d, rack (iso nach Freigabe der Basisgeräte) |
| 11 | [Glow auf Wunsch](11-glow-auf-wunsch/) | iso, 2d, rack | `"glow": "gold"` direkt am Objekt, sonst leuchtet nichts | ja |

Alle Bilder neu erzeugen (braucht Chrome oder Edge):

```sh
node tools/examples.mjs                 # alle
node tools/examples.mjs 04-rack-ansicht # einzelne
node tools/examples.mjs --scale 2       # doppelte Pixeldichte
```

Szenen mit Schlüsseln des Design-Systems (`design`, `colors`, `components`, `bond`) werden übersprungen, solange
`docs/designs.md` fehlt; `--force` rendert sie trotzdem (die Schlüssel werden dann ignoriert).
