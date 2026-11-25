# Gerätefronten aus Visio-Stencils

Gerätefronten gibt es als Visio-Stencils (`.vssx`): eigene oder lizenzierte Stencils, **deren Lizenz die
Umwandlung erlaubt**. Aus solchen Stencils holt diese Bibliothek **bei Bedarf** genau die Gerätefront, die eine
Szene braucht, wandelt sie ohne Windows und ohne
Visio in ein SVG um, legt sie in einer Asset-Library ab und verwendet sie im 2D-Diagramm, in der Rack-Ansicht und
auf Iso-Boxen.

> **Lizenz selbst prüfen:** Hersteller-Stencils unterliegen den Lizenzbedingungen des jeweiligen Herstellers bzw.
> der Bezugsquelle. Diese Bibliothek enthält keine Stencils und trifft keine Aussage darüber, was erlaubt ist: jede
> Nutzerin und jeder Nutzer muss die Lizenz der eigenen Stencils vor dem Umwandeln selbst prüfen und darf die
> Schritte unten nur ausführen, wenn die Lizenz Umwandlung und Kopie erlaubt. Viele Lizenzen erlauben nur das
> Erstellen von Diagrammen und untersagen Weitergabe, Veränderung oder Umwandlung in andere Formate und öffentliche
> Nutzung; so sind etwa Hersteller-Stencils aus Portalen wie VisioCafe in der Regel nicht für eine öffentliche
> Nutzung freigegeben. Stencils, Asset-Library und daraus erzeugte Bilder deshalb nie weitergeben und nie in ein
> öffentliches Repository einchecken. Die Library liegt intern (SharePoint/OneDrive); in diesem Repository ist
> `asset-library/` ignoriert. Für Bilder nach außen gelten zusätzlich die Markenregeln aus [logo-nutzung.md](logo-nutzung.md).

## Der Ablauf (SharePoint, Claude, GitHub Copilot, Copilot Cowork)

Zwei Ordner, beide z. B. auf SharePoint und lokal synchronisiert oder dem Agenten bereitgestellt:

- **Stencil-Ordner:** die eigenen oder lizenzierten Stencils, unverändert (`.vssx` oder die `.zip` aus dem Download).
- **Asset-Library:** was daraus schon umgewandelt wurde, mit `index.json`, und unter `sources/` die
  verwendeten Stencils als „Visio-Source“ (nur, wenn die Lizenz die Kopie erlaubt, sonst `--no-source`).

Der Agent bekommt beide Ordner und die Skill. Alles läuft mit Node.js ≥ 18, ohne `npm install`, auch unter Linux.
In Copilot Cowork holt der Agent die Dateien in einen Arbeitsordner und lädt danach nur die gemeldeten zurück,
siehe [cowork.md](cowork.md). Dort ist der Stencil-Ordner schreibgeschützt (Ordner A) und die Library liegt in einem
Arbeitsbereich (Ordner B), den die Skill selbst einrichtet (`init`); alle Befehle nehmen dann `--workspace <B>`
statt `--lib`, und der Katalog von A wächst in B bei Bedarf (`stencil catalog`, `search` schlägt noch nicht
gelesene Dateien vor). Der Ablauf hier ist der ohne Workspace, am Beispiel des frei erfundenen Herstellers
„Beispiel“ (Stencil `Beispiel-Server.vssx`):

1. **Prompt:** „Drei Server S2 im Cluster, Backup auf einem S2X …“ (Stencils, deren Lizenz die Umwandlung erlaubt)
2. **In der Library nachsehen**, ob das Gerät schon da ist:
   ```sh
   node tools/stencil.mjs lib "s2" --lib <library>
   ```
3. **Sonst in den Stencils suchen** (liest nur `masters.xml`, Sekundenbruchteile):
   ```sh
   node tools/stencil.mjs search <stencil-ordner> "S2 front"
   ```
   Ausgabe: Master-Name, Ansicht (front/rear/other), Stencil-Datei. Den passenden Master wählen, bei mehreren
   Bestückungen die aus dem Prompt (z. B. `S2 24D 2.5 Front` = 24 × 2,5"). Liegt im Ordner ein Katalog
   `stencil-index.json` (`node tools/stencil.mjs index <stencil-ordner>`), sucht `search` darin, ohne einen Stencil
   zu öffnen; dem Agenten reicht dann diese eine Datei, und er holt danach nur den Stencil aus `download`.
4. **Holen** (nur wenn die Lizenz Umwandlung und Kopie erlaubt):
   ```sh
   node tools/stencil.mjs extract <stencil-ordner> "S2 24D 2.5 Front" --lib <library>
   # -> lib:beispiel/s2-24d-2-5-front
   ```
   Kopiert den Stencil einmal nach `<library>/sources/beispiel/` (nicht mit `--no-source`; erlaubt die Lizenz
   keine Kopie, immer `--no-source`), wandelt den Gerätekörper
   des Masters nach `<library>/beispiel/s2-24d-2-5-front.svg`, legt den Eintrag daneben (`s2-24d-2-5-front.json`)
   und trägt ihn in `<library>/index.json` ein. Ein zweiter Aufruf ändert nichts (gleiche Bytes, `unchanged`).
5. **Verwenden:** in der Szene `"asset": "lib:beispiel/s2-24d-2-5-front"` (siehe unten) und `"library": "<library>"`
   setzen oder `INFRA_DIAGRAMS_ASSET_LIBRARY=<library>`.
6. **Rendern:** `node engine/render.mjs <szene.json> --audience intern` (mit Herstellerbild) bzw. ohne
   `--audience` für extern (neutrale Front, solange die Marke nicht freigegeben ist).
7. **Zurückschreiben:** die geänderte Library (neues SVG und Sidecar, `index.json`, ggf. `sources/`) wieder in
   den SharePoint-Ordner, damit der nächste Agent das Gerät schon findet. Mit `--json` steht die Liste unter
   `"upload"`; vor dem Hochladen von `index.json` die aktuelle Fassung holen und `stencil reindex` ausführen
   ([cowork.md](cowork.md#cache-und-gleichzeitige-agenten)).

## CLI: `tools/stencil.mjs`

| Befehl | Wirkung |
|---|---|
| `search <ordner \| stencil-index.json \| datei> "<suche>" [--view front\|rear\|other] [--json]` | Master suchen; alle Wörter müssen in Stencil- oder Master-Name vorkommen, ganze Wörter zuerst. `--json` mit `download`, `bytes`, `local` |
| `extract <ordner \| datei> "<master>" [--lib <library>] [--vendor <hersteller>] [--slug <name>] [--stencil <name>] [--no-source] [--png] [--json]` | Master umwandeln und in die Library legen |
| `lib "<suche>" [--lib <library>] [--json]` | Library durchsuchen, gibt die `lib:`-Referenzen aus |
| `index <stencil-ordner> [--out <datei>] [--json]` | Katalog `stencil-index.json` bauen: Datei, Größe, mtime, SHA-256, Master-Namen je Stencil |
| `reindex [--lib <library>] [--rebuild] [--prune] [--json]` | `index.json` mit allen Sidecars zusammenführen; `--rebuild` nur aus den Sidecars, `--prune` Einträge ohne Datei entfernen |
| `catalog [<liste \| ordner>] --workspace <B> [--partial] [--json]` | Liste von Ordner A (Name, Größe, Datum) in den Katalog in B: neu → `pending`, geändert → `stale`, fehlt → `removed`; ohne Liste nur die Sidecars `stencils/indexed/` einmischen |

Mit `--workspace <B>` (Arbeitsbereich, [cowork.md](cowork.md#null-einrichtung-zwei-ordner-den-rest-macht-die-skill)):
Library `<B>/library`, Katalog `<B>/stencils/stencil-index.json`, keine Kopie nach `sources/` (außer `--source`);
`search "<suche>"` und `extract "<master>" --stencils <lokale Kopie von A>` ohne Quellangabe; `index <datei>`
liest geholte Dateien in den Katalog von B; `extract` trägt die Master-Liste des gelesenen Stencils mit ein.

- **Formate:** erkannt wird am Inhalt, nicht an der Endung: `.vssx`, ein umbenannter Stencil (`.zip`, `.bin` …),
  ZIPs mit Stencils und verschachtelte ZIPs. In Ordnern werden Office-Dokumente, JSON und Bilder übersprungen,
  alte binäre `.vss` gemeldet.
- **`--no-source`:** keine Kopie des Stencils nach `sources/`; der Eintrag nennt unter `source.origin` die
  Herkunft und unter `source.sha256` den Stand des Stencils.
- **Ausgabe-Liste:** `extract`, `index` und `reindex` geben mit `--json` jede Datei mit `status`
  (`created`/`updated`/`unchanged`), `bytes`, `sha256` und unter `upload` die hochzuladenden aus.

- **Library-Ort:** `--lib`, sonst Umgebungsvariable `INFRA_DIAGRAMS_ASSET_LIBRARY` (früherer Name `ISO_ASSET_LIBRARY` gilt weiter), sonst `asset-library/` im Projekt
  (ignoriert). In Szenen: `"library"` (relativ zum Projekt), sonst dieselbe Reihenfolge.
- **Hersteller (`--vendor`):** Standard ist das erste Wort des Stencil-Namens (`Beispiel-Server.vssx` → `beispiel`). Er ist
  zugleich die Marke aus `brands.json` für intern/extern.
- **`--png`:** zusätzlich ein PNG (1600 px breit, transparent) über headless Chrome/Edge (sonst rsvg-convert oder
  cairosvg, siehe [cowork.md](cowork.md#png-ohne-chrome)), für Programme ohne SVG.
- **`--json`:** maschinenlesbare Ausgabe für Agenten.
- Steht derselbe Master in mehreren Stencils (z. B. Laufwerke), nimmt `extract` den ersten und nennt die anderen;
  mit `--stencil <name>` einen bestimmten wählen.

Eintrag in `index.json` (und gleich als Sidecar `beispiel/s2-24d-2-5-front.json`):

```json
"beispiel/s2-24d-2-5-front": {
  "vendor": "beispiel", "name": "S2 24D 2.5 Front", "view": "front", "u": 2,
  "file": "beispiel/s2-24d-2-5-front.svg", "size": [4000, 720.1], "aspect": 5.5548, "sha256": "6055f5…",
  "source": { "stencil": "sources/beispiel/Beispiel-Server.vssx", "origin": "Beispiel-Server.zip!Beispiel-Server.vssx",
              "master": "S2 24D 2.5 Front", "media": "visio/media/image151.emf", "sha256": "847408…" },
  "licence": "Herstellermaterial aus einem Visio-Stencil: …"
}
```

`index.json` ist aus den Sidecars jederzeit neu aufbaubar (`reindex`); fehlt ein Eintrag im Index, findet die
Engine ihn über das Sidecar. `extract` sperrt `index.json` kurz (`.index.lock`), liest sie frisch und schreibt über
Temp-Datei + Umbenennen, damit gleichzeitige Aufrufe keinen Eintrag verlieren.

`view` kommt aus dem Master-Namen: „Front“ und „Bezel“ (Frontblende, z. B. „2U 16G Bezel“) sind `front`, „Rear“ ist
`rear`, alles andere `other`. `u` (Höheneinheiten) steht für Fronten und Rückseiten im Namen, wenn er eine Höhe nennt
(„1U“ … „4U“), sonst wird es aus dem Seitenverhältnis geschätzt: eine 19"-Front ist 482,6 mm breit, eine HE 44,45 mm
hoch, also etwa 10,86 : 1 je HE (etwa 1, 2 oder 6 HE). Für `view: "other"` (Laufwerke, Netzteile)
bleibt `u` leer.

## In der Szene

Überall, wo heute ein Asset steht, geht auch `"lib:<hersteller>/<slug>"`:

### 2D-Diagramm (Hauptweg)

```json
{ "id": "pve1", "asset": "lib:beispiel/s2-24d-2-5-front", "label": "pve-01", "sub": "S2" }
```

Das Gerät nimmt die Breite der Gruppe (oder `w`), die **Höhe ergibt sich aus dem Seitenverhältnis** des
Library-Bildes. Ohne `"brand"` ist der Hersteller des Eintrags die Marke. Rückansichten sind eigene Master
(`lib:beispiel/s2-8xpci-rear`) und werden genauso eingesetzt.

### Rack-Ansicht

```json
{ "u": 18, "use": "server-2u", "asset": "lib:beispiel/s2-24d-2-5-front", "label": "PVE-01" }
{ "u": 4, "asset": "lib:beispiel/g6-front", "label": "GPU-01" }
```

Mit `use` bleiben Höhe und Ersatzfront des Geräts; ohne `use` kommt die Höhe aus der Library (`u`).

### Iso-Boxen

Die Front einer Komponente bekommt die Library-Referenz als `asset` ihrer Marke, alles andere (Maße, Fallback)
bleibt aus der Komponente:

```json
{ "use": "server-2u", "id": "pbs", "at": [13, 1, 0],
  "faces": { "front": { "brand": { "asset": "lib:beispiel/s2x-24d-3-5-front" } } } }
```

Auch direkt als Bild einer Fläche: `"image": { "src": "lib:beispiel/…", "fit": "stretch", "pad": 0 }` (gilt dann als
Herstellerbild mit denselben Regeln). Die Fronten von `server-2u` (9 × 1,6) und `server-1u` (9 × 0,8) passen
zu den Seitenverhältnissen üblicher 19"-Fronten (etwa 5,6 bzw. 11).

### Wiederverwenden: eine Rolle in `brands.json` auf die Library zeigen lassen

Priorität hat die Wiederverwendung: eine generische, herstellerneutrale Basis (`server-2u`, `server-1u`) bekommt
ihre Herstellervariante nur dadurch, dass die Szene die Marke setzt und die Rolle `front-2u` auf ein Library-Bild
zeigt. Dann zeigen Iso-Box, Rack-Gerät `{ "use": "server-2u", "brand": "beispiel" }` und 2D-Gerät
`{ "brand": "beispiel", "asset": "front-2u" }` dieselbe Front, ohne dass eine Komponente geändert wird. Für eine Szene:

```json
"brands": { "beispiel": { "assets": { "front-1u": "lib:beispiel/s1-10d-2-5-front", "front-2u": "lib:beispiel/s2-24d-2-5-front" } } },
"components": { "server-2u": { "faces": { "top": { "brand": { "id": "beispiel" } }, "front": { "brand": { "id": "beispiel" } } } } }
```

Dauerhaft geht dasselbe in `brands.json`, aber nur in einer internen Kopie, in der die Library überall vorhanden
ist; fehlt ein Eintrag, bricht das Rendern mit Fehler ab.

### Intern / extern

Library-Bilder sind Herstellermaterial und laufen durch dieselbe Logik wie selbst hinterlegte Logos und Frontbilder: intern
(`--audience intern`) erscheint das Bild, extern nur, wenn die Marke des Herstellers in `brands.json`
`"extern": true` hat. Sonst gibt es die neutrale Ersatzfront mit dem Herstellernamen (2D, Rack) bzw. den
`fallback` der Komponente (Iso), und `render.mjs` meldet „Text statt Logo: <Hersteller> (lib:…)“. Hersteller, die
`brands.json` nicht kennt, gelten als nicht freigegeben.

### Fehlende Einträge

Fehlt die Library oder ein Eintrag, bricht das Rendern mit einer Meldung ab, die die Suchbefehle nennt, z. B.:

```
Library-Eintrag "lib:beispiel/s3-front" nicht in …/asset-library/index.json. Suchen: node tools/stencil.mjs lib "s3 front" --lib "…"; aus den Stencils holen: node tools/stencil.mjs search <stencil-ordner> "s3 front"
```

## Wie die Umwandlung funktioniert

Ein `.vssx` ist ein ZIP (OPC). `visio/masters/masters.xml` listet die Master (`NameU`, Beziehung) →
`masterN.xml` → dessen Beziehungen → `visio/media/imageK.emf`. Ein Master hat oft mehrere Bilder (LED-Leisten,
Wasserzeichen-Text); der Gerätekörper ist das mit dem größten Bildrahmen. Gelesen wird ohne Abhängigkeiten
(`tools/zip.mjs`: Zentralverzeichnis + `zlib.inflateRaw`, `tools/vssx.mjs`: Master und Medien).

`engine/emf.mjs` spielt die GDI-Records des EMF ab wie Windows und schreibt ein kompaktes SVG mit `viewBox`,
auf den Inhalt zugeschnitten (4000 Einheiten breit). Unterstützt: Kopf, Abbildungsmodi/Fenster/Viewport,
Welttransformationen, SaveDC/RestoreDC, Stifte/Pinsel/Schriften, Polygone und Linien (16 und 32 bit), Rechteck,
Rundrechteck, Ellipse, Pfade (Füllen/Konturieren, Bézier), Clipping (`clip-path`), Bitmaps (`StretchDIBits`,
Maskenpaare SRCAND/SRCPAINT → PNG mit Alpha), Text (`ExtTextOutW`), Verlaufsfüllung. Viele Stencils sind
„EMF+ Dual“: neben den GDI+-Records (in Kommentaren) liegt eine vollständige GDI-Fassung, die gezeichnet wird.
Reine EMF+-Dateien ergeben eine Warnung.

Geprüft gegen den Windows-Renderer (Pillow/GDI) mit mehreren hundert Mastern aus Server-Stencils im Format
„EMF+ Dual“: ohne Warnung umgewandelt; im Bildvergleich (Fronten, Rückseiten, 1/2/6 HE, Laufwerke, Netzteil,
Blende) liegen die Unterschiede nur an Kantenglättung und Haarlinien: GDI zeichnet
Linien unter 1 px mindestens 1 px breit, das SVG maßstabsgetreu dünner.

## Windows-Stapelweg

`tools/stencil_import.py` (Python mit Pillow, nur Windows) wandelt ganze Stencils auf einmal in PNGs und schreibt
eine `index.json` im selben Format; die Engine liest beide. Für den Bedarfsfall und alle anderen Systeme ist
`tools/stencil.mjs` der Weg.

## Grenzen

- Nur EMF-Medien werden umgewandelt; PNG/JPG/WMF in Stencils noch nicht.
- Master, die nur aus Visio-Geometrie bestehen (ohne eingebettetes Bild), werden nicht unterstützt.
- Die Front zeigt das Gerät so, wie der Hersteller es zeichnet (z. B. weiße Fugen zwischen den Schächten); die
  Library-SVGs sind 50–700 KB groß und werden je Szene einmal eingebettet, auch bei mehrfacher Verwendung.
- Für Bilder nach außen bleibt die Markenfreigabe nötig (`"extern": true` in `brands.json`).
