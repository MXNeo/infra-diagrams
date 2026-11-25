# 04 · Rack-Belegung

> Zeichne die Rack-Belegung: Rack A1 im Serverraum (42 HE) mit zwei Patchfeldern, zwei Core-Switches mit
> Kabelführung, FortiGate in HE 35, drei Proxmox-Server à 2 HE ab HE 24, 4-HE-Backup-Storage und zwei USVs unten.
> Daneben Rack B1 (24 HE) für das Backup: Patchfeld, Access-Switch, PBS-Server, Backup-NAS und USV, die USV
> steht auf Warnung.

**Was es zeigt:** `"view": "rack"`: Höheneinheiten mit `u` (unterste belegte HE), Geräte-Bibliothek
(Patchfeld, Switch, Server, Storage, Firewall, USV, Kabelführung), Blindplatten in freien HE, Status-LEDs
und seitliche Beschriftung. Alle Geräte sind gezeichnete, herstellerneutrale Fronten; die Szene nennt die Marke
je Eintrag (`"brand": "dell"` an den Servern, `"brand": "fortinet"` an der Firewall), sichtbar als Herstellername auf
der Front. Ein eigenes Frontbild für die Rolle (`front-1u`, `front-2u`), lokal in `brands.local.json` und
`assets/local/` hinterlegt, ersetzt die gezeichnete Front mit `--audience intern`.

Ansicht: rack · Rendern: `node engine/render.mjs examples/04-rack-ansicht/scene.json --audience intern`
