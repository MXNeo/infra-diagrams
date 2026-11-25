# infra-diagrams

**English in brief:** infra-diagrams draws IT architecture diagrams — isometric, 2D block diagrams and rack
elevations — from a small JSON scene, deterministically (same scene, byte-identical SVG) and with nothing but
Node.js. It ships as an Agent Skill for Claude (Claude Code, claude.ai), GitHub Copilot and Microsoft 365 Copilot
Cowork: you describe the environment in plain language, the skill writes the scene, the engine renders SVG/PNG.
Documentation is in German; scene files and commands are language-neutral.

<table>
<tr>
<td colspan="2"><a href="examples/01-proxmox-dr-site/"><img src="examples/01-proxmox-dr-site/render.png" alt="Proxmox-Cluster mit DR-Site, isometrisch"></a><br><sub><b>Iso:</b> Proxmox-Cluster mit Backup-Kette und DR-Site</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/03-blockdiagramm-2d/"><img src="examples/03-blockdiagramm-2d/render.png" alt="2D-Blockschaltbild"></a><br><sub><b>2D:</b> Blockschaltbild mit Leitungstypen und Legende</sub></td>
<td width="50%"><a href="examples/10-metro-storage-cluster/"><img src="examples/10-metro-storage-cluster/render-iso.png" alt="Metro-Storage-Cluster, isometrisch"></a><br><sub><b>Iso:</b> Metro-Storage-Cluster über zwei Rechenzentren</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/04-rack-ansicht/"><img src="examples/04-rack-ansicht/render.png" alt="Rack-Ansicht"></a><br><sub><b>Rack:</b> Belegung zweier Racks</sub></td>
<td width="50%"><a href="examples/02-stockwerke/"><img src="examples/02-stockwerke/render.png" alt="Stockwerke mit Steigtrasse"></a><br><sub><b>Iso + Ebenen:</b> drei Etagen mit Steigtrasse</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/06-design-klassisch/"><img src="examples/06-design-klassisch/render.png" alt="Design klassisch"></a><br><sub><b>Design „klassisch“:</b> dieselben Bausteine, schlichter Stil</sub></td>
<td width="50%"><a href="examples/07-firmenpalette/"><img src="examples/07-firmenpalette/render.png" alt="Firmenpalette"></a><br><sub><b>Firmenpalette:</b> drei Farbrollen statt Cyan</sub></td>
</tr>
<tr>
<td width="50%"><a href="examples/05-logos-intern-extern/"><img src="examples/05-logos-intern-extern/render.png" alt="Filiale mit Logo der Demo-Marke (intern)"></a><br><sub><b>intern:</b> Logo und Gerätefront der fiktiven Marke „Beispiel Networks“</sub></td>
<td width="50%"><a href="examples/05-logos-intern-extern/"><img src="examples/05-logos-intern-extern/render-extern.png" alt="Filiale ohne Logo (extern)"></a><br><sub><b>extern:</b> dieselbe Szene, Name als Text, neutrale Front</sub></td>
</tr>
</table>

## Was ist das?

Eine deterministische SVG-Bibliothek für IT-Architektur-Diagramme: eine Szene als JSON rein, ein SVG (und PNG)
raus. Drei Ansichten aus denselben Bausteinen: **isometrisch**, **2D-Blockschaltbild** und **Rack-Ansicht**.
Gedacht für Angebote, Konzepte und Dokumentation, und als Agent Skill: man beschreibt die Umgebung in Sätzen,
die Skill schreibt die Szene, die Engine zeichnet sie.

## Funktionen

- **Drei Ansichten:** isometrisch (`nodes`), 2D-Blockschaltbild (`"view": "2d"`), Rack (`"view": "rack"`), dazu
  gestapelte Ebenen/Stockwerke in der Iso-Ansicht.
- **Designs und Firmenpalette:** `"design": "hypermodern"` (Standard) oder `"klassisch"`, eigene Farben mit
  `"colors"`, Verbindungstypen mit `"links"`, Bündel mit `"bond"`.
- **Legende** füllt sich automatisch aus Badges, Strahlen, Tunneln, Bündeln, Status und Leitungstypen.
- **Marken intern/extern:** Logos und Gerätebilder aus einem Markenregister, extern nur für freigegebene Marken,
  sonst Herstellername als Text und eine neutrale Gerätefront. Ein Schalter, kein zweites Bild bauen.
- **Gerätefronten aus Visio-Stencils** bei Bedarf, ohne Windows und ohne Visio (eigene oder lizenzierte Stencils,
  deren Lizenz die Umwandlung erlaubt).
- **Deterministisch:** dieselbe Szene ergibt Byte für Byte dasselbe SVG; `tools/snapshot.mjs` prüft das.
- **Keine Abhängigkeiten:** nur Node.js-Bordmittel, kein `npm install`.
- **Kuratierte Bausteine:** jede Komponente ist durch ein A/B-Review gegangen.

## So funktioniert es

```
Prompt (Sätze)  ──Skill──▶  Szene (JSON)  ──Engine──▶  SVG (immer)  ──Chrome/Edge, rsvg, cairosvg──▶  PNG
"Proxmox-Cluster mit          { "nodes": [ … ] }        deterministisch                                (optional)
 DR-Site, Backup auf Tape …"
```

Die Skill wählt Bausteine aus dem Katalog ([docs/katalog.md](docs/katalog.md)), hält sich an die Layout-Regeln
([LESSONS.md](LESSONS.md)) und nimmt die Beispiele als Vorlage. Die Engine rechnet Projektion, Tiefenordnung,
Leitungsführung und Legende; es gibt keinen Zufall und keine Zeitstempel im Ergebnis.

## Voraussetzungen

- **Node.js ≥ 18** (entwickelt mit Node 22). Sonst nichts für SVG.
- **PNG nur optional:** Chrome oder Edge (headless; anderer Pfad über `CHROME=<pfad>`), sonst `rsvg-convert` oder
  Python mit `cairosvg`. Ohne Renderer entsteht nur das SVG; Word, PowerPoint, Teams und Browser zeigen es direkt.
- Optional, nur für eigene Bild-Assets: Python 3 mit Pillow und NumPy (`tools/asset.py`).
- Umgebungsvariablen (alle optional; besser die Schalter `--lib`, `--png`): `INFRA_DIAGRAMS_ASSET_LIBRARY`
  (Ort der Asset-Library), `INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off` (PNG-Renderer fest wählen),
  `INFRA_DIAGRAMS_CHROME_NO_SANDBOX` (Chrome unter Linux ohne Sandbox), `CHROME`, `BRANDS_LOCAL`.

## Schnellstart (lokal)

```sh
git clone <URL dieses Repositories> infra-diagrams && cd infra-diagrams
node engine/render.mjs examples/03-blockdiagramm-2d/scene.json
# -> out/scene-extern.svg + out/scene-extern.png

node engine/render.mjs examples/05-logos-intern-extern/scene.json --audience intern   # mit Logo der Demo-Marke
node tools/audience.mjs examples/05-logos-intern-extern/scene.json                    # intern und extern nebeneinander
```

Optionen von `engine/render.mjs`: `--audience intern|extern` (Standard extern), `--scale N` (Pixeldichte des PNG,
Standard 2), `--transparent`, `--out <dir>` (statt `out/`), `--lib <library>` (Asset-Library aus Stencils),
`--brands-local <datei|off>`, `--png auto|on|off` (Standard auto: ohne Renderer nur SVG), `--json` (Liste der
geschriebenen Dateien für Agenten).

## Skill installieren

Die Skill ist **ein Ordner**: `SKILL.md` plus die gebündelte Engine `infra-diagrams.mjs` und das Datenpaket
`infra-diagrams-data.json` (Komponenten, Designs, Farben, Markenregister) und Referenz-Dokumente. Gebaut wird er aus
dem Repository; `skills/infra-diagrams/` allein enthält nur die Quelle von `SKILL.md` und reicht **nicht**.

```sh
node tools/pack-skill.mjs          # -> dist/skill/ (der Skill-Ordner), dist/infra-diagrams-skill.zip, dist/cowork-diagnose-skill.zip
node tools/pack-skill.mjs --verify # dazu: Paket gegen die Engine prüfen (byte-identische SVGs)
```

Fertige ZIPs liegen auch bei den Releases (gleicher Inhalt). Aufbau des ZIPs:

```
infra-diagrams-skill.zip
└── infra-diagrams/
    ├── SKILL.md                   Ablauf für den Agenten
    ├── infra-diagrams.mjs         Engine + Werkzeuge in einer Datei: check, render, stencil, init, status
    ├── infra-diagrams-data.json   Komponenten, Designs, tokens.json, brands.json, Bilder der Demo-Marke
    ├── README.md, katalog.md, beispiele.md, LESSONS.md, designs.md, stencils.md,
    │   logo-nutzung.md, komponenten-bauen.md, cowork.md   (Referenz für das Schreiben von Szenen)
    └── LICENSE, NOTICE            Lizenz und Hinweise (auch in cowork-diagnose-skill.zip)
```

Die Skill findet ihre Engine immer neben `SKILL.md` (`infra-diagrams.mjs` liest das Datenpaket aus demselben
Ordner); sie braucht keinen Checkout dieses Repositorys und schreibt nie in den Skill-Ordner (Ausgabe nach
`./out` oder `--out`). Probe nach der Installation: `node <skill-ordner>/infra-diagrams.mjs check`.

### a) Claude Code

```sh
node tools/pack-skill.mjs --install ~/.claude/skills              # für alle Projekte: ~/.claude/skills/infra-diagrams/
node tools/pack-skill.mjs --install <projekt>/.claude/skills      # nur für ein Projekt (kann mit eingecheckt werden)
```

Oder das Release-ZIP dorthin entpacken (es enthält den Ordner `infra-diagrams/`). Claude Code findet die Skill
selbst; einfach fragen: „Zeichne mir ein Blockschaltbild: FortiGate-HA am Internet, drei Hosts, SAN, Backup.“

### b) claude.ai

`infra-diagrams-skill.zip` in den Einstellungen unter den Funktionen (Skills) hochladen; Code-Ausführung muss
aktiviert sein. Die Skill rendert in der Sandbox und gibt SVG (und PNG, wenn dort ein Renderer verfügbar ist)
zurück; was die Umgebung kann, zeigt `infra-diagrams.mjs check`.

### c) GitHub Copilot (VS Code Agent-Modus, Copilot CLI, Cloud-Agent)

Den Skill-Ordner in ein Repository legen, damit alle Copilot-Agenten dort ihn finden, oder persönlich ablegen:

```sh
node tools/pack-skill.mjs --install <dein-repo>/.github/skills   # -> .github/skills/infra-diagrams/ (einchecken)
node tools/pack-skill.mjs --install ~/.copilot/skills            # persönlich, für alle Repositorys
```

Der Cloud-Agent braucht Node.js ≥ 18 in seiner Umgebung (auf GitHub-Runnern vorhanden).

### d) Microsoft 365 Copilot Cowork

1. ZIP entpacken und den Inhalt von `infra-diagrams/` in OneDrive nach `/Documents/Cowork/skills/infra-diagrams/` kopieren,
   `cowork-diagnose/` nach `/Documents/Cowork/skills/cowork-diagnose/`.
2. **Erster Test:** in Cowork einen Visio-Stencil (`.vssx`) anhängen und „Cowork-Diagnose ausführen“ sagen. Der
   Bericht zeigt Node-Version, Schreibrechte, Binärzugriff, PNG-Weg und Persistenz der Sandbox.
3. Zwei SharePoint-Ordner anlegen: **A – Stencils** (nur lesen, die Original-Stencils der Hersteller, am besten
   einzeln als `.vssx`) und **B – Arbeitsbereich** (lesen und schreiben, anfangs leer).
4. Im ersten Prompt beide Ordner nennen. Die Skill richtet B selbst ein (`init`: `infra-diagrams.json`, `library/`,
   `stencils/stencil-index.json`, `brands.local.json`, `scenes/`, `out/`, `README.md`), danach nutzt und ergänzt
   sie B bei jedem Aufruf; in A schreibt sie nie.

Ablauf, Grenzen (20 Dateien, 5 MB je Datei; das Paket hat 13 Zusatzdateien unter 1 MB) und Fehlerbilder:
[docs/cowork.md](docs/cowork.md).

## Prompt-Beispiele

Jeder Ordner in [examples/](examples/) hat den Prompt (`prompt.md`), die erzeugte Szene und das Bild.

> Zeichne mir die Zielarchitektur für die Beispiel GmbH: Hauptstandort mit 3-Node-Proxmox-Cluster (HCI mit Ceph),
> FortiGate als Gateway, drei Client-Segmente. Backup erst auf Disk, dann Tape, offsite und als S3-Kopie.
> Dazu eine DR-Site, air-gapped, nur über Site-to-Site-VPN. Nummerierte Backup-Wege und eine Legende bitte.
> — [01, iso](examples/01-proxmox-dr-site/)

> Mach mir dieselbe Umgebung als flaches Blockdiagramm für die Doku: HA-Firewall-Paar am Internet, LAN zum Cluster
> mit drei Servern, SAN zu den Knoten und zum Backup-Server, Offsite-Kopie nach S3, Out-of-Band-Management.
> — [03, 2d](examples/03-blockdiagramm-2d/)

> Zeichne die Rack-Belegung: Rack A1 mit 42 HE, zwei Patchfeldern, zwei Core-Switches, Firewall in HE 35, drei
> Server à 2 HE ab HE 24, Backup-Storage und zwei USVs. Daneben Rack B1 mit 24 HE, die USV steht auf Warnung.
> — [04, rack](examples/04-rack-ansicht/)

> Ich brauche ein Bild vom Standortnetz über drei Etagen, die Etagen hängen über eine Steigtrasse am Core.
> — [02, iso + Ebenen](examples/02-stockwerke/)

> Unsere Hausfarbe ist Grün statt Cyan. Zeichne Backup und Cloud-Replikation in unserer Palette.
> — [07, Firmenpalette](examples/07-firmenpalette/)

| Beispiel | Ansicht |
|---|---|
| [01 Proxmox-Cluster mit DR-Site](examples/01-proxmox-dr-site/) | iso |
| [02 Gebäude mit Stockwerken](examples/02-stockwerke/) | iso + Ebenen |
| [03 Blockschaltbild](examples/03-blockdiagramm-2d/) | 2d |
| [04 Rack-Belegung](examples/04-rack-ansicht/) | rack |
| [05 Logos intern vs. extern](examples/05-logos-intern-extern/) | iso, fiktive Demo-Marke |
| [06 Design „klassisch“](examples/06-design-klassisch/) | 2d |
| [07 Firmenpalette](examples/07-firmenpalette/) | iso |
| [08 Bonds und Verbindungstypen](examples/08-bonds-verbindungstypen/) | 2d |
| [09 Gerätefronten aus Visio-Stencils](examples/09-stencils/) | 2d, iso, rack (nur mit eigenen oder lizenzierten Stencils, kein Bild) |
| [10 Metro-Storage-Cluster](examples/10-metro-storage-cluster/) | iso, 2d, rack |
| [11 Glow auf Wunsch](examples/11-glow-auf-wunsch/) | iso, 2d, rack |

Alle Bilder neu erzeugen (braucht Chrome oder Edge): `node tools/examples.mjs`.

## Designs und Firmenpalette

`"design": "klassisch"` schaltet eine Szene vom Standard-Look `hypermodern` auf einen schlichten Stil um, ohne
Knoten oder Koordinaten zu ändern. Die Hausfarbe kommt mit drei Farbrollen:

```json
{ "colors": { "accent": "#2BD9A8", "accentStrong": "#0F6B57", "accentSoft": "#8AF0D2" }, "nodes": [ … ] }
```

Strahlen, Badges, Schilder und Kanten folgen automatisch. Verbindungstypen (`lan`, `wan`, `san`, `backup`,
`replication` … oder eigene unter `"links"`) und Komponenten-Werte pro Szene (`"components"`):
[docs/designs.md](docs/designs.md).

## Logos und Marken

Alle Komponenten und Rack-Geräte sind **herstellerneutral**: ein `server-2u` ist ein generischer Server, eine
`firewall` eine generische Firewall. Eine Marke erscheint nur, wo eine Szene sie ausdrücklich setzt (iso über
`"components"` oder `faces` am Knoten, Rack mit `"brand"` am Eintrag, 2D mit `"brand"` + `"asset"`).

`brands.json` enthält nur Namen und Kategorien von Herstellern, **keine Logos und keine Gerätebilder**. Ohne Bild
zeichnet die Engine den Namen als Text und eine neutrale Gerätefront, intern wie extern. Die einzige Marke mit
Bildern ist die frei erfundene Demo-Marke „Beispiel Networks“ (eigene Zeichnung, `tools/gen/beispiel-networks.mjs`),
damit Beispiel 05 die Funktion zeigen kann.

Eigene Logos und Gerätebilder bringt jede Nutzerin und jeder Nutzer selbst mit, lokal und nicht versioniert:

```sh
cp brands.local.example.json brands.local.json   # Freigaben ("extern": true), eigene Bilder unter "assets"
mkdir -p assets/local                            # Bilddateien hierhin (steht in .gitignore)
```

`--audience intern` zeigt alle hinterlegten Bilder, `extern` (Standard) nur die freigegebener Marken. Wie man eine
Marke prüft und einträgt: [docs/logo-nutzung.md](docs/logo-nutzung.md). Wo Dokumentation und Beispiele von
Herstellerlogos oder -fotos sprechen, sind solche lokal ergänzten Dateien gemeint.

## Gerätefronten aus Visio-Stencils

`node tools/stencil.mjs search|extract …` holt bei Bedarf genau die Gerätefront aus einem Visio-Stencil, wandelt
sie ohne Windows und Visio in SVG um und legt sie in einer Asset-Library ab; Szenen verweisen mit
`"asset": "lib:<hersteller>/<slug>"` darauf ([docs/stencils.md](docs/stencils.md)).

> **Lizenz selbst prüfen:** Hersteller-Stencils unterliegen eigenen Lizenzen, die Weitergabe, Veränderung und
> öffentliche Nutzung häufig untersagen. Vor dem Umwandeln die Lizenz der eigenen Stencils prüfen; umwandeln nur,
> wenn die Lizenz Umwandlung und Kopie erlaubt. Stencils,
> Asset-Library (`asset-library/`, ignoriert) und daraus erzeugte Bilder **nie committen** und nie veröffentlichen.

## Projektstruktur

```
engine/            Engine: iso.mjs (Projektion, Primitive), scene.mjs (Szene -> SVG), flat.mjs (2D), rack.mjs,
                   levels.mjs (Ebenen), fronts.mjs (Gerätefronten), library.mjs + emf.mjs (Stencil-Bilder),
                   shot.mjs (PNG), render.mjs (CLI), workspace.mjs (Arbeitsbereich für Agenten)
components/        freigegebene Komponenten (JSON), demos/ je eine Demo-Szene
designs/           Designs (hypermodern, klassisch)
tokens.json        Farben, Farbrollen, Schrift, Einheit
brands.json        Markenregister (Namen, Kategorien; keine Herstellerbilder)
assets/            nur die Bilder der Demo-Marke; eigene Bilder nach assets/local/ (ignoriert)
skills/            infra-diagrams/SKILL.md (Quelle der Skill), cowork-diagnose/ (Laufzeit-Test für Cowork)
tools/             build-skill.mjs, pack-skill.mjs, examples.mjs, catalog.mjs, snapshot.mjs, review.mjs,
                   promote.mjs, gallery.mjs, audience.mjs, stencil.mjs, check-public.mjs, gen/ …
examples/          Prompts, Szenen und Bilder
scenes/            Beispielszenen je Ansicht, gen/ Generatoren
docs/              Dokumentation (deutsch)
```

## Entwicklung

- **Neue Komponente oder Änderung nur über das A/B-Review:** Kandidaten nach `staging/<name>/A.json`, `B.json` und
  `demo.json`, `node tools/review.mjs <name>` erzeugt `review/round-NN.png` mit beiden Varianten nebeneinander,
  die Wahl übernimmt `node tools/promote.mjs <name> <A|B>` nach `components/` (Eintrag in `CHANGELOG.md`).
  Details: [docs/komponenten-bauen.md](docs/komponenten-bauen.md).
- **Regressionsvergleich** vor und nach jeder Engine-Änderung:
  ```sh
  node tools/snapshot.mjs ../vorher
  # … Änderung …
  node tools/snapshot.mjs ../nachher && diff -rq ../vorher ../nachher
  ```
- **Skill-Paket** prüfen: `node tools/build-skill.mjs --verify` (SVGs aus dem Paket byte-identisch zur Engine).
- **Bilder und Katalog** neu erzeugen: `node tools/examples.mjs`, `node tools/catalog.mjs --renders`.
- **Vor jedem Commit:** `node tools/check-public.mjs` (unter `assets/` nur eigene Zeichnungen, `brands.json` ohne
  Herstellerbilder, Beispiel-Bilder passen zu frischen Renders ihrer Szenen). Läuft auch in CI
  (`.github/workflows/check.yml`) und als pre-commit-Hook (Befehl im Kopf des Skripts).
- Regeln aus dem Feedback, die für jede Szene und Komponente gelten: [LESSONS.md](LESSONS.md).

## Szenenformat

Eine minimale Iso-Szene:

```json
{ "nodes": [
  { "use": "glow", "under": "fw", "tone": "red" },
  { "use": "firewall", "id": "fw", "at": [0, 0, 0] },
  { "use": "tag", "for": "fw", "title": "FG-01", "sub": "Gateway", "status": "active" }
] }
```

- Bausteine mit `"use": "<komponente>"` (Katalog: [docs/katalog.md](docs/katalog.md)), Primitive mit `"kind"`.
- Ebenen/Stockwerke: `{ "use": "level", "id": "og1", "z": 8, "size": [16, 8], "title": "1. OG" }` sind Decken,
  Inhalte stehen mit `"on": "og1"` darauf (z lokal). `{ "use": "level", "riser": { "at": [x, y], "from": "eg", "to": "og2" } }`
  ist eine Steigtrasse; Strahlenpunkte `[x, y, "eg"]` nehmen die Höhe einer Ebene.
- Marken auf Flächen mit `"brand": "<id>"` aus `brands.json` (intern Bild, extern Text, solange nicht freigegeben).
- `"legend": true` füllt die Legende automatisch; höchstens ein Glow pro Bild.

### Rack-Ansicht

Szene mit `"view": "rack"` statt `nodes`, gerendert wie jede Szene mit `node engine/render.mjs <scene.json> [--audience intern|extern]` (Renderer: `engine/rack.mjs`).

```json
{ "view": "rack", "racks": [
  { "title": "Rack A1", "units": 42, "fill": "blank", "items": [
    { "u": 40, "use": "patch-24", "label": "Patchfeld A" },
    { "u": 38, "use": "switch-48", "label": "Core-SW-01", "sub": "48 × 1G · 4 × SFP+", "sfp": 4 },
    { "u": 10, "use": "server-2u", "label": "PVE-01", "sub": "Proxmox VE", "status": "active" } ] } ] }
```

- `u` = unterste belegte HE (1 = unten), `height` überschreibt die Bauhöhe. Überlappung oder Überstand bricht mit Fehler ab.
- Geräte: `patch-24`, `patch-48`, `switch-24`, `switch-48`, `server-1u`, `server-2u`, `storage-2u`, `storage-4u`, `firewall-1u`, `ups-2u`, `ups-3u`, `blank-1u`, `blank-2u`, `cable-1u`, dazu die Basisgeräte `switch-1u`, `switch-2u`, `backup-server`, `tape-library` (Fronten aus `engine/fronts.mjs`, gleich in Iso, Rack und 2D). Optionen je Gerät: `ports`, `sfp`, `bays: [rows, cols]`, `brand` (ohne = neutral), `status` (active/passive/warn/error).
- Alle Geräte sind ohne `brand` herstellerneutral (gezeichnete Front, kein Name). Mit `"brand": "<id>"` zeigt ein Gerät das Frontbild seiner Rolle aus `brands.json` bzw. `brands.local.json` (z. B. `front-2u`, eigene Datei unter `assets/local/` oder `lib:`-Bild), sofern hinterlegt und für das Publikum erlaubt; sonst die gezeichnete Front mit Herstellername bzw. Logo als Plakette.
- Leere HE: `"fill": "blank"` (Blindplatten, Standard) oder `"empty"` (Schienen sichtbar). Mehrere Racks stehen nebeneinander.
- Darstellung (`style` flat/iso, `labels` side/plate, `uh`, …) kommt aus der freigegebenen Komponente `rack`, in der Szene änderbar mit `"rackStyle": { ... }`. Glow nur auf Wunsch: `"glow": "gold"` an einem Rack (Licht am Boden) oder Eintrag (hinter dem Gerät), `"rackStyle": { "glow": "cyan" }` unter allen Racks.

### 2D-Diagramm (`"view": "2d"`, `engine/flat.mjs`)

**Anordnung nach Schichten:** oben Außenwelt (Internet/WAN), darunter Netzwerk, dann Server, unten Storage; Backup auf Storage-Höhe daneben. Mehrere Standorte als Spalten mit denselben Schichten (Regel in [LESSONS.md](LESSONS.md), Beispiele 03, 08, 10).

Flaches Blockschaltbild statt Iso, gleiche Tokens, Schrift, Marken und Legende. `node engine/render.mjs <scene.json> [--audience intern|extern]` erkennt die Ansicht selbst. Koordinaten in Rastereinheiten (`"unit"`, Standard 20 px); eine Koordinate darf eine vorher gelistete Element-ID sein (`"at": [22, "pve2"]` = auf Höhe der Mitte von pve2).

```json
{ "view": "2d", "unit": 20, "legend": { "at": [34, 18] }, "links": { "repl": { "color": "#F04A4A", "dash": [3, 4], "legend": "Replikation" } },
  "nodes": [
    { "kind": "group", "id": "pve", "at": [29, 7], "size": [17], "title": "Proxmox-Cluster", "sub": "3 Knoten", "color": "$proxmoxOrange", "glow": "orange",
      "devices": [ { "id": "pve1", "brand": "dell", "asset": "front-2u", "label": "pve-01", "sub": "R760" } ] },
    { "kind": "device", "id": "nas", "at": [2, 20], "w": 10, "look": "storage", "u": 2, "text": "NAS", "label": "nas-01" },
    { "kind": "hub", "id": "lan", "at": [22, "pve1"], "r": 2.6, "title": "LAN", "color": "$cyan" },
    { "kind": "cloud", "id": "inet", "at": [8, 4], "size": 9, "title": "INTERNET" },
    { "kind": "text", "at": [2, 1], "text": "Titel", "size": 20 },
    { "from": "lan", "to": "pve1", "type": "lan", "label": "10G" },
    { "from": "nas:top:0.3", "to": "pve:bottom", "via": [[5, 18]], "type": "repl", "arrow": "both" }
  ] }
```

- `group`: Container, Höhe ergibt sich aus den gestapelten `devices` (oder `size: [w, h]`)
- `device`: ohne Marke neutral mit `look` (server/storage/switch oder ein Gerätetyp wie `backup-server`); mit `brand` + `asset` (`front-1u`, `front-2u`, `front`) das selbst hinterlegte Frontbild der Rolle, ohne Bild oder Freigabe eine neutrale Front mit Markenname. Höhe aus dem Bildformat, sonst `u` (Höheneinheiten) oder `h`
- Verbindung: `from`/`to` = `"id"`, `"id:seite"`, `"id:seite:0.3"` (Anteil entlang der Seite) oder `[x, y]`; `via` = Eckpunkte; `type` (lan, san, oob, wan, backup oder eigene unter `"links"`), `arrow`: end/start/both/none, `mid` (Knick-Anteil), `label`. Ohne Seite wählt die Engine die zugewandte Seite und zieht gerade Linien, wenn sich die Elemente überlappen
- Mehrere Leitungen pro Gerät: `"fromPort"` / `"toPort"` beschriften die Enden; jede Leitung an einer gemeinsamen Seite bekommt automatisch einen eigenen Anschluss mit Port-Markierung (abschaltbar mit `"spread": false`), siehe [docs/designs.md](docs/designs.md#mehrere-leitungen-pro-gerät-ports)
- `legend`: Einträge aus den benutzten Verbindungstypen; `at` setzt sie ins Raster, sonst Ecke wie bei Iso

## Lizenz

Apache-2.0, siehe [LICENSE](LICENSE) und [NOTICE](NOTICE). Die Lizenz umfasst keine Rechte an Marken Dritter.

## Marken und Bildrechte

Dieses Projekt ist nicht mit den genannten Herstellern verbunden und wird von ihnen weder unterstützt noch gesponsert. Herstellernamen und Produktbezeichnungen (z. B. Dell, PowerEdge, Fortinet, FortiGate, Windows, macOS, Linux, Proxmox, Ceph, VMware, Veeam, Wasabi) werden ausschließlich zur sachlichen Bezeichnung der jeweiligen Produkte verwendet. Sie sind Marken oder eingetragene Marken ihrer jeweiligen Inhaber, u. a.: Dell Technologies, Dell und andere Marken sind Marken der Dell Inc. oder ihrer Tochtergesellschaften. Fortinet und FortiGate sind eingetragene Marken der Fortinet, Inc. Windows ist eine Marke der Microsoft-Unternehmensgruppe. macOS ist eine Marke der Apple Inc., eingetragen in den USA und anderen Ländern und Regionen. Linux® ist eine eingetragene Marke von Linus Torvalds in den USA und anderen Ländern. Proxmox® ist eine eingetragene Marke der Proxmox Server Solutions GmbH.

Das Repository enthält keine Herstellerlogos, Produktfotos oder Hersteller-Stencils. Alle Gerätefronten und Beispielbilder sind eigene, generische Zeichnungen; die Marke „Beispiel Networks“ in den Beispielen ist frei erfunden. Die Lizenz dieses Projekts umfasst keine Rechte an Marken Dritter. Wer eigene Logos oder Herstellerbilder einbinden möchte, legt sie lokal in `assets/local/` und `brands.local.json` ab (nicht versioniert) und ist selbst dafür verantwortlich, die Nutzungsrechte und Markenrichtlinien des jeweiligen Herstellers einzuhalten (siehe docs/logo-nutzung.md). Hersteller-Stencils (z. B. von VisioCafe) unterliegen eigenen Lizenzen, die Weitergabe, Veränderung und öffentliche Nutzung häufig untersagen.

## Trademarks and image rights

This project is not affiliated with, endorsed or sponsored by any of the vendors mentioned. Vendor and product names (e.g. Dell, PowerEdge, Fortinet, FortiGate, Windows, macOS, Linux, Proxmox, Ceph, VMware, Veeam, Wasabi) are used solely to identify the respective products and are trademarks or registered trademarks of their respective owners, including: Dell Technologies, Dell and other trademarks are trademarks of Dell Inc. or its subsidiaries. Fortinet and FortiGate are registered trademarks of Fortinet, Inc. Windows is a trademark of the Microsoft group of companies. macOS is a trademark of Apple Inc., registered in the U.S. and other countries and regions. Linux® is the registered trademark of Linus Torvalds in the U.S. and other countries. Proxmox® is a registered trademark of Proxmox Server Solutions GmbH.

This repository contains no vendor logos, product photos or vendor stencils. All device fronts and example images are our own generic drawings; the brand "Beispiel Networks" used in the examples is fictitious. The project licence grants no rights in third-party trademarks. If you add your own logos or vendor images locally (`assets/local/`, `brands.local.json`, both git-ignored), you are responsible for complying with the respective vendor's licence terms and trademark guidelines (see docs/logo-nutzung.md). Vendor stencils (e.g. from VisioCafe) are subject to their own licences, which often prohibit redistribution, modification and public use.
