# 09 · Gerätefronten aus Visio-Stencils

> Zeichne unseren Proxmox-Cluster mit drei Servern S2 (24 × 2,5"), dem Backup-Server S2X und einem S1 fürs
> Monitoring, mit den Gerätefronten aus unseren lizenzierten Stencils auf SharePoint (die Lizenz erlaubt die
> Umwandlung). Einmal als Blockschaltbild (unser Standard und klassisch), einmal isometrisch und als Rack mit
> Vorder- und Rückseite.

**Was es zeigt:** Die Skill sucht die Master im Stencil-Ordner (`node tools/stencil.mjs search`), wandelt nur die
benötigten in SVG um (`extract`, ohne Windows) und legt sie in der Asset-Library ab. Die Szenen verweisen mit
`"asset": "lib:<hersteller>/<slug>"` darauf. Hersteller und Modelle sind frei erfunden („Beispiel“, Stencil
`Beispiel-Server.vssx`); das Beispiel gilt nur für eigene oder lizenzierte Stencils, deren Lizenz Umwandlung und
Kopie erlaubt. Viele Hersteller-Stencils erlauben das nicht (häufig nur das Erstellen von Diagrammen, keine
Weitergabe, keine öffentliche Nutzung).

| Datei | Ansicht | Verwendung |
|---|---|---|
| `scene.json` | 2d, hypermodern | Gerät mit `"asset": "lib:…"`, Höhe aus dem Seitenverhältnis, Rückansicht als eigenes Gerät |
| `2d-klassisch.json` | 2d, klassisch | dieselbe Szene mit `"design": "klassisch"` |
| `iso.json` | iso | `server-2u`/`server-1u` unverändert, Marke per Szene über `"components"`, Fronten über `"brands"` (Wiederverwendung) und eine Fläche direkt |
| `rack.json` | rack | Rack-Einträge mit `"asset": "lib:…"`, ohne `"use"` Höhe aus der Library (G6 = 6 HE) |

Vorher (einmal je Gerät, nur wenn die Lizenz Umwandlung und Kopie erlaubt):

```sh
node tools/stencil.mjs search <stencil-ordner> "S2 front"
node tools/stencil.mjs extract <stencil-ordner> "S2 24D 2.5 Front"      # -> lib:beispiel/s2-24d-2-5-front
node tools/stencil.mjs extract <stencil-ordner> "S2X 24D 3.5 Front"
node tools/stencil.mjs extract <stencil-ordner> "S1 10D 2.5 Front"
node tools/stencil.mjs extract <stencil-ordner> "S2 8xPCI Rear"
node tools/stencil.mjs extract <stencil-ordner> "G6 Front"
```

Bilder aus Stencils werden **nicht** mitgeliefert (kein `render.png` in diesem Ordner, `*.png` ist hier
ignoriert). Intern rendern: `node engine/render.mjs examples/09-stencils/scene.json --audience intern`.
Extern (Standard) zeigt eine neutrale Front mit dem Herstellernamen, solange die Marke nicht freigegeben ist.
Ablauf und Lizenzhinweis: [docs/stencils.md](../../docs/stencils.md).

Ansicht: 2d, iso, rack
