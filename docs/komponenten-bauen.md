# Komponenten bauen

Eine Komponente ist ein freigegebener Baustein in `components/<name>.json`, den Szenen mit `"use": "<name>"`
benutzen. Sie legt fest, *wie* etwas aussieht (Maße, Flächen, Farben, Marke); die Szene legt nur fest, *wo* es
steht und was draufsteht. Neue Komponenten entstehen immer über das Review (zwei Varianten, Nutzer wählt),
nie durch direktes Schreiben nach `components/`.

Inhalt:

1. [Aufbau einer Komponente](#1-aufbau-einer-komponente)
2. [Primitive](#2-primitive)
3. [Flächen (`faces`) einer Box](#3-flächen-faces-einer-box)
4. [Marken, Logos und intern/extern](#4-marken-logos-und-internextern)
5. [Bild-Assets mit `tools/asset.py`](#5-bild-assets-mit-toolsassetpy)
6. [Wiederverwenden statt neu zeichnen: Herstellervarianten](#6-wiederverwenden-statt-neu-zeichnen-herstellervarianten)
7. [Pflicht: der Review-Ablauf](#7-pflicht-der-review-ablauf)
8. [Checkliste](#8-checkliste)

Alle freigegebenen Komponenten mit Parametern stehen im [Katalog](katalog.md). Farben, Paletten und
Verbindungstypen pro Szene beschreibt [designs.md](designs.md).

## 1. Aufbau einer Komponente

```json
{
  "name": "server-2u",
  "kind": "box",
  "version": 2,
  "approved": "2026-11-25",
  "note": "Herstellerneutral: realistische Tiefe, helles Metall, gezeichnete Front mit 2 × 6 Schächten; Marke nur über die Szene",
  "params": { "size": [9, 7, 1.6], "faces": { "top": { ... }, "front": { ... }, "side": { ... } }, "edges": { ... }, "shadow": { ... } }
}
```

| Feld | Bedeutung |
|---|---|
| `name` | Dateiname ohne `.json`, so wird die Komponente in Szenen angesprochen |
| `kind` | das [Primitiv](#2-primitive), das gezeichnet wird (`box`, `beam`, `tag` …) oder ein Stil (`legend`, `rack`, `diagram-2d`, `crossing`, `brand-text`) |
| `extends` | statt `kind`: erbt `kind` und `params` einer anderen Komponente, `params` ändert nur, was abweicht |
| `version`, `approved` | setzt `tools/promote.mjs`; die Vorversion landet in `components/_archive/<name>.v<N>.json` |
| `note` | ein Satz, was diese Variante ausmacht (erscheint im Review, im Katalog und im CHANGELOG) |
| `params` | Standardwerte für das Primitiv |

**Zusammenführen (merge):** Objekte werden rekursiv zusammengeführt, Listen und einzelne Werte ersetzt. Das gilt
an zwei Stellen gleich:

- `extends`: `params` der Basis + `params` der abgeleiteten Komponente (Ketten sind erlaubt)
- Szene: `params` der Komponente + alle übrigen Schlüssel des Knotens

```json
{ "use": "server-2u", "id": "pve", "at": [11, 0.5, 0], "faces": { "top": { "brand": { "id": "proxmox" } } } }
```

Hier setzt die Szene nur die Marke auf der Oberseite; Größe, Front, Kanten und Schatten bleiben wie freigegeben.
Dieselben Werte für alle Knoten einer Komponente in einer Szene: `"components": { "server-2u": { … } }` auf
Szenenebene (siehe [designs.md](designs.md)).
Kandidaten im Review werden mit `"use": "staging:<name>/A"` angesprochen, in Demos mit `"use": "@candidate"`.

Farben dürfen Token aus `tokens.json` sein (`"$accent"`, `"$edge"`, `"$textMuted"`, `"$proxmoxOrange"`); eine Szene
kann sie mit `"colors"` umfärben (siehe [designs.md](designs.md)). Komponenten nutzen deshalb Farbrollen statt fester
Werte, wo die Farbe zur Palette gehört (Kanten, Akzente, Schrift, zarte Akzenttöne wie das Graublau der Zone), und feste
Werte, wo sie zum Gerät gehört (Metall, Kunststoff, LEDs). Braucht eine Komponente einen Akzentton, den es noch nicht
gibt, bekommt sie eine neue Rolle mit dem bisherigen Wert und einer Ableitung in `tokens.json` `"derive"` (siehe
[designs.md](designs.md#abgeleitete-farben)), damit eine Firmenpalette mit drei Rollen auskommt.

## 2. Primitive

Die Tabelle wird von `node tools/catalog.mjs` aus den Signaturen in `engine/iso.mjs` und `engine/levels.mjs`
erzeugt (nicht von Hand ändern). Koordinaten sind Rastereinheiten (`"unit"` der Szene, Standard aus
`tokens.json`), `at` ist die hintere Ecke `[x, y, z]`, `size` ist `[Breite x, Tiefe y, Höhe z]`.

<!-- primitive:start -->
| Primitiv (`kind`) | Zweck | Parameter (Standardwert) |
|---|---|---|
| `box` | Quader mit drei sichtbaren Flächen (top/front/side): Füllung, Verlauf, Bild, Marke, Panel, Text. Basis aller Geräte | `at` = [0, 0, 0], `size` = [1, 1, 1], `faces` = {}, `edges`, `shadow`, `title`, `titleFace` = 'front' |
| `beam` | Flaches Band (Datenfluss) entlang eines Pfads, Verlauf, Pfeilspitze, Beschriftung am Boden | `path`, `z` = 0, `width` = 0.4, `thick` = 0.1, `colors` = ['$navy', '$cyan'], `side` = -0.35, `gloss` = 0, `arrow` = { len: 0.9, width: 1.1 }, `label`, `bond`, `bondGap`, `bondLabel` |
| `zone` | Gestrichelte Bodenfläche (Polygon) mit Beschriftung an einer Kante | `poly`, `z` = 0, `stroke` = '#ffffff', `width` = 3, `dash` = [16, 10], `fill`, `fillOpacity` = 1, `opacity` = 1, `label` |
| `glow` | Weiches Licht unter einem Element, nur auf Wunsch; kürzer als "glow" am Element | `off`, `at` = [0, 0], `z` = 0, `blobs`, `r`, `tone`, `spread` = 1.2, `stretch` = [1, 1], `offset` = [0, 0], `color` = '$glowBlue', `opacity` = 0.6, `blur` = 28, `angle` = 0 |
| `badge` | Nummern-Plakette (Münze/flach), Einträge in der Legende | `at` = [0, 0, 0], `n` = '1', `r` = 0.7, `style` = 'coin', `thick` = 0.18, `colors` = ['$navyDark', '$cyanBright'], `rim` = '$navyDeep', `rimDir` = [-1, -0.2], `text` = '#ffffff', `size`, `ring`, `ringWidth` = 3, `shadow` |
| `line` | Dünne Netzwerkleitung am Boden, optional mit Endpunkten | `path`, `z` = 0, `stroke` = '#ffffff', `width` = 3, `opacity` = 1, `dash`, `dots`, `bond`, `bondGap` = 0.2, `bondFan` = 1.6, `bondLabel` |
| `chevrons` | Pfeil-Winkel (Richtungshinweis) | `at` = [0, 0, 0], `count` = 3, `scale` = 1, `flip` = false, `colors` = ['$cyanBright'], `thick` = 0, `side` = -0.3, `shadow` |
| `text` | Freier Text am Boden in Richtung dir; dazu value, size, color, weight, italic, anchor, spacing | `at` = [0, 0, 0], `dir` = [1, 0] |
| `tunnel` | Glasröhre (z. B. VPN), Strahlen laufen sichtbar hindurch | `from`, `to`, `z` = 0, `r` = 0.8, `style` = 'tube', `color` = '$cyan', `fill` = '$cyan', `fillOpacity` = 0.14, `glow` = 0.6, `label` |
| `tag` | Schild/Callout über einem Gerät, Status-Punkt | `at`, `title` = '', `sub`, `status`, `style` = 'callout', `lift` = 1.6, `color` = '$accent', `fill` = '#11161C', `text` = '$text', `subColor` = '$textMuted', `size` = 0.42, `glow` = 0.35 |
| `cloud` | Schwebende Wolke (Internet, S3, SaaS) | `at` = [0, 0], `size` = 3, `style` = 'float', `lift` = 1.6, `title`, `color` = '$accent', `fill` = '#13202B', `fillOpacity` = 0.85, `glow` = 0.7, `text` = '$text', `textSize`, `shadow` = 0.45 |
| `bundle` | Leitungsbündel aus mehreren farbigen Adern (LACP, VLANs) | `path`, `z` = 0, `lanes` = ['$cyan', '#3CC98A', '#F29A3A'], `gap` = 0.22, `width` = 2.4, `radius` = 0.6, `style` = 'glow', `glow` = 0.6, `tray` = '#151B22', `trayStroke` = '#ffffff', `dots` = true, `label` |
| `span` | Doppelpfeil über einen Bereich, flach am Boden | `from`, `to`, `z` = 0, `style` = 'arrow', `width` = 1.1, `head` = [1.4, 2.0], `colors` = ['$navy', '$cyan'], `color` = '$cyan', `glow` = 0.5, `lift` = 2.2, `label`, `text` = '#ffffff', `size`, `fill` = '#11161C' |
| `level` | Ebene/Stockwerk (Decke), Inhalte stehen mit "on" darauf; mit "riser" eine Steigtrasse | `id`, `at` = [0, 0, 0], `z`, `size` = [16, 9], `title`, `riser` = { at, from, to, title, size, style } |
| `riser` | Steigtrasse zwischen Ebenen (wird aus level.riser erzeugt, nicht direkt benutzen) | `at`, `size` = [1.4, 1.4], `z0` = 0, `z1` = 4, `style` = 'glass', `color` = '$cyan', `fill` = '#1E252E', `fillOpacity` = 1, `glassOpacity` = 0.14, `glow` = 0.6, `rungs` = 1, `title` |
<!-- primitive:end -->

Die 2D-Ansicht (`"view": "2d"`) und die Rack-Ansicht (`"view": "rack"`) haben eigene Elemente
(`group`, `device`, `hub` … bzw. `patch-24`, `server-2u` …), siehe [Katalog](katalog.md). Ihr Aussehen kommt aus
den Stil-Komponenten `diagram-2d` und `rack`.

## 3. Flächen (`faces`) einer Box

`box` hat drei sichtbare Flächen: `top`, `front` (zeigt nach links unten, +y) und `side` (rechts unten, +x).
Jede Fläche ist ein Objekt mit beliebig vielen dieser Ebenen, von unten nach oben gezeichnet:

| Schlüssel | Inhalt |
|---|---|
| `fill` | Farbe (`"#D9DCDF"`, `"$cyan"`) oder Verlauf `{ "from", "to", "dir": "down" \| "up" \| "left" \| "right" \| "diag" }` |
| `image` | Bild `{ "src", "pad", "fit": "contain" \| "cover" \| "stretch", "x", "y", "scale", "opacity" }`, `src` relativ zum Projekt |
| `brand` | Marke aus `brands.json` (siehe [4](#4-marken-logos-und-internextern)); wird je nach Publikum zu `image`, `text` oder `fallback` |
| `panel` | gezeichnete neutrale Front: `bays` (Laufwerksschächte), `ports` (RJ45-Gruppen), `leds`, `bar` (Statusbalken); Positionen als Anteil der Fläche |
| `device` | gezeichnete Gerätefront aus `engine/fronts.mjs`, dieselbe wie in Rack und 2D: `{ "type": "tape-library" }` (alle Gerätetypen der [Rack-Tabelle](katalog.md)), HE aus dem Seitenverhältnis der Fläche oder `h`, Optionen wie im Rack (`ports`, `bays`, `status` …) |
| `text` | `{ "value", "size", "color", "x", "y", "anchor", "weight", "spacing", "fit", "opacity" }` |
| `svg` | rohes SVG in Flächen-Pixeln (für Sonderfälle) |

Dazu auf Box-Ebene: `edges` (Kantenlicht `{ color, width, opacity, outline }`), `shadow`
(`{ opacity, blur, spread, offset }`), `title` + `titleFace` (Beschriftung einer Fläche), `layer: "floor"`
für Flächen, die unter allem liegen (Plattformen).

**Frontbilder passend zum Seitenverhältnis:** mit `"fit": "stretch"` füllt das Bild die Fläche ganz. Die Fläche
einer 2-HE-Front ist `9 × 1.6` (5,6 : 1), ein passendes Frontbild z. B. `534 × 96` px (5,56 : 1). Eigene Bilder auf
dasselbe Verhältnis zuschneiden, sonst wirkt die Front gestaucht. Eine echte 19"-Front hat 482 mm × 44,45 mm je HE.

## 4. Marken, Logos und intern/extern

Fremde Marken kommen **nie** als Bilddatei direkt in eine Komponente, sondern immer über `brands.json`. Die
Komponenten selbst sind herstellerneutral (leere Markenplätze, `"id": null`); welche Marke ein Gerät trägt, sagt
die Szene. Logos und Gerätebilder gehören nicht zur Bibliothek: `brands.json` hat nur Name und Kategorie, die Bilder
bringt jede Nutzerin und jeder Nutzer selbst mit, als Datei unter `assets/local/` und Eintrag in der nicht
versionierten `brands.local.json` (siehe [logo-nutzung.md](logo-nutzung.md#eigene-freigaben-brandslocaljson)):

```json
// brands.json (öffentlich): nur Name und Kategorie
"dell": { "name": "Dell", "category": "Server", "status": "Markenrichtlinien des Herstellers prüfen", "extern": false, "assets": {} }
// brands.local.json (privat, nicht versioniert): eigene Bilder je Rolle
"dell": { "assets": { "mark": "assets/local/dell-logo.png", "front-2u": "assets/local/dell-2u-front.png" } }
```

- `assets` ordnet Rollen Dateien zu. Übliche Rollen: `mark` (Logo), `front` (Gerätefront ohne feste HE, z. B.
  Desktop-Firewall), `front-1u`, `front-2u`, `front-4u` … (Rack-Fronten nach Höheneinheiten). Komponenten und
  Ansichten fragen eine Rolle ab, nicht eine Datei.
- In der öffentlichen `brands.json` bleibt `extern` immer `false`. Wer die Nutzung nach außen für sich geklärt hat
  (Vertrag, schriftliche Freigabe), setzt `"extern": true` in der eigenen, nicht versionierten
  `brands.local.json`, siehe [logo-nutzung.md](logo-nutzung.md#eigene-freigaben-brandslocaljson).

Auf einer Fläche:

```json
"front": { "fill": "#D9DCDF",
           "brand": { "id": null, "asset": "front-2u", "pad": 0, "fit": "stretch",
                      "fallback": { "panel": { "bays": { "rows": 2, "cols": 6, "x": 0.07, "w": 0.84, "y": 0.16, "h": 0.68, "color": "#2A2E35", "led": "#3CC98A" } } } } }
```

| Publikum | Ergebnis |
|---|---|
| `--audience intern` | Datei der Rolle als `image` (sofern selbst hinterlegt) |
| `--audience extern` (Standard) | Datei nur bei `"extern": true`, sonst `fallback` |

Ein Markenplatz ohne Marke (`"id": null`) zeigt den `fallback` als neutrale Fläche (bzw. nichts) und meldet nichts:
so halten alle generischen Geräte (`firewall`, `server-1u`, `server-2u`, die Basisgeräte) den Platz für eine
Herstellermarke frei, die erst die Szene setzt (siehe [6](#basisgeräte-generisch-hersteller-nur-über-das-bild)).

`fallback` ist `"text"` (Standard: Herstellername im Stil der Komponente `brand-text`, mit `text` anpassbar,
`"show": "category"` zeigt die Kategorie), ein Objekt (eine neutrale Fläche, z. B. ein `panel`) oder `"none"`.
Jede Ersetzung meldet `engine/render.mjs` als „Text statt Logo: …“; `node tools/audience.mjs <szene>` zeigt intern
und extern nebeneinander.

In der Rack-Ansicht und im 2D-Diagramm gilt dasselbe ohne eigene Komponente: Rack-Einträge haben `"brand"`
(Frontbild über die Rolle `front-1u`/`front-2u`, sonst Logo/Text als Plakette; ohne `"brand"` neutral),
2D-Geräte `"brand"` + `"asset"`.

## 5. Bild-Assets mit `tools/asset.py`

Für eigene Bilder (Logos, Frontbilder; lokal, nicht versioniert). Originale bleiben unverändert in
`assets/raw/<marke>/` (bzw. `assets/local/raw/`). Die zugeschnittene Fassung erzeugt
`tools/asset.py` (Python 3 mit Pillow und NumPy, für `--warp` zusätzlich OpenCV) nach `assets/<name>.png` und
schreibt jeden Schritt in `assets/manifest.json` (für `local/<name>` in `assets/local/manifest.json`), damit das Asset jederzeit exakt reproduzierbar ist:

```sh
python tools/asset.py <name> <quelle> [ops ...]
```

| Op | Wirkung |
|---|---|
| `--crop x0 y0 x1 y1` | auf den Ausschnitt zuschneiden (Pixel des aktuellen Bildes) |
| `--inset px` | ringsum px abschneiden |
| `--trim [tol]` | gleichförmigen Rand entfernen (Alpha oder Farbe der Ecke) |
| `--bg-alpha tol` | Hintergrund von den Ecken aus transparent machen |
| `--warp x1 y1 … x4 y4 W H` | perspektivisch entzerren (Ecken oben links, oben rechts, unten rechts, unten links) |
| `--tint #rrggbb` | alle sichtbaren Pixel umfärben (nur für eigene Grafiken, Herstellerlogos nie umfärben) |
| `--round r` | Ecken abrunden |
| `--grid` | zusätzlich `out/<name>-grid.png` mit Koordinatengitter, um Crop-Werte abzulesen |

Ops laufen in der angegebenen Reihenfolge. Danach die Datei bei ihrer Marke unter der passenden Rolle eintragen,
für Herstellerbilder in `brands.local.json` (Datei unter `assets/local/`), nie in die öffentliche `brands.json`.

## 6. Wiederverwenden statt neu zeichnen: Herstellervarianten

Grundregel: **Geometrie einmal, Hersteller über das Bild.** Ein Gerätetyp (2-HE-Server, 1-HE-Switch,
Tape-Library) wird einmal als generische Basis gebaut und freigegeben. Seine Front fragt eine Marke und eine
Rolle ab (`"asset": "front-2u"`) und hat einen neutralen `fallback`. Eine Herstellervariante braucht dann nur:

1. ein eigenes Frontbild des Herstellers als Asset (`tools/asset.py`, lokal unter `assets/local/`) oder ein
   `lib:`-Bild aus der Asset-Library ([stencils.md](stencils.md)),
2. den Eintrag der Rolle in `brands.local.json` (`"front-2u": "assets/local/<datei>.png"`),
3. die Marke in der Szene (`"components"` oder `faces` am Knoten) oder dauerhaft eine Komponente, die die Basis
   mit `extends` erbt und nur die Marke setzt.

Kein Pfad, keine Maße, keine Farben werden neu gezeichnet. Weil die Rolle in `brands.json` steht, bekommen die
Rack-Ansicht und das 2D-Diagramm die neue Front automatisch mit, ganz ohne eigene Komponente.

### Durchgespieltes Beispiel: ein Server mit eigenem Frontbild

`server-2u` ist neutral: Maße (`size: [9, 7, 1.6]`), helles Metall, dunkle Seite und zwei leere Markenflächen.

```json
"top":   { "fill": { ... }, "brand": { "id": null, "asset": "mark", "pad": 0.3, "text": { "size": 1.4, "color": "#3A3F46", "opacity": 0.85 } } },
"front": { "fill": "#D9DCDF", "brand": { "id": null, "asset": "front-2u", "pad": 0, "fit": "stretch", "fallback": { "panel": { "bays": { "rows": 2, "cols": 6, ... } } } } }
```

Ohne Marke zeichnet die Front die Laufwerksschächte, die Oberseite bleibt leer. So kommt eine Herstellerfront dazu,
ohne etwas zu zeichnen (am Beispiel Dell; die Bilddatei bringt man selbst mit, nach Prüfung der Bildrechte):

**Schritt 1: eigenes Bild ablegen und zuschneiden.** Das Original liegt unverändert in `assets/local/raw/`. Mit
`--grid` die Koordinaten der Frontblende ablesen, dann zuschneiden (Ziel unter `assets/local/`):

```sh
python tools/asset.py local/dell-2u-front assets/local/raw/dell-2u-front.png --crop <x0> <y0> <x1> <y1> --grid
# -> assets/local/dell-2u-front.png, Eintrag in assets/local/manifest.json (nicht versioniert)
```

**Schritt 2: in `brands.local.json` eintragen.** Die Rolle `front-2u` bei der Marke `dell`:

```json
"dell": { "assets": { "mark": "assets/local/dell-logo.png", "front-2u": "assets/local/dell-2u-front.png" } }
```

**Schritt 3: die Marke in der Szene setzen.** Die Basis fragt nur die Rolle ab:

```json
"components": { "server-2u": { "faces": { "top": { "brand": { "id": "dell" } }, "front": { "brand": { "id": "dell" } } } } }
```

Intern zeigt die Front das eigene Bild und die Oberseite das Logo, extern (Dell ist nicht freigegeben) die
gezeichneten Laufwerksschächte und „Dell“ als Text. Dasselbe Bild erscheint ohne weitere Arbeit in der Rack-Ansicht
(`{ "u": 24, "use": "server-2u", "brand": "dell" }`) und im 2D-Diagramm (`{ "brand": "dell", "asset": "front-2u" }`),
siehe [Beispiel 03](../examples/03-blockdiagramm-2d/) und [Beispiel 04](../examples/04-rack-ansicht/). Ohne
`brands.local.json` bleibt es überall beim Herstellernamen auf der neutralen Front.

### Eine Herstellervariante als Komponente: HPE

Angenommen, eine Umgebung mit HPE ProLiant soll öfter gezeichnet werden und die Variante soll dauerhaft in die Library. Die Schritte sind
dieselben, gezeichnet wird nichts:

```sh
# eigenes Original nach assets/local/raw/hpe-2u-front.png, dann (Crop-Werte aus dem Gitterbild):
python tools/asset.py local/hpe-2u-front assets/local/raw/hpe-2u-front.png --crop <x0> <y0> <x1> <y1> --grid
```

```json
// brands.json (öffentlich): Name und Kategorie
"hpe": { "name": "HPE", "category": "Server", "status": "Markenrichtlinien des Herstellers prüfen", "extern": false, "assets": {} }
// brands.local.json (privat): eigene Bilder
"hpe": { "assets": { "mark": "assets/local/hpe-logo.png", "front-2u": "assets/local/hpe-2u-front.png" } }
```

Kandidat `staging/server-2u-hpe/A.json`:

```json
{ "name": "server-2u-hpe", "extends": "server-2u", "note": "server-2u v2 + HPE über brands.json",
  "params": { "faces": { "top": { "brand": { "id": "hpe" } }, "front": { "brand": { "id": "hpe" } } } } }
```

Weil Objekte zusammengeführt werden, setzt `{ "brand": { "id": "hpe" } }` nur die Marke; `asset: "front-2u"`,
`fit`, `pad` und der neutrale `fallback` kommen aus der Basis. Fehlt einer Marke ein Bild für die Rolle, greift
der `fallback` und `render.mjs` meldet „kein Logo hinterlegt“. Für das Review reicht hier eine Variante A
gegen die Basis als Vergleich (Demo mit `"audiences": ["intern", "extern"]`), freigegeben wird mit
`node tools/promote.mjs server-2u-hpe A "HPE-Front"`.

In Rack und 2D ist danach nur die Marke anzugeben:

```json
{ "u": 10, "use": "server-2u", "brand": "hpe", "label": "ESX-01" }
{ "id": "esx1", "brand": "hpe", "asset": "front-2u", "label": "esx-01" }
```

### Basisgeräte: generisch, Hersteller nur über das Bild

Die Familie `basisgeraete` (im Review: `staging/basisgeraete/`) liefert die generischen Grundgeräte. Jedes hat
**einen Namen für alle drei Ansichten**: Iso-Komponente (`"use"`), Rack-Gerät (`"use"`) und 2D-Gerät (`"look"`).
Die gezeichnete Front kommt in allen Ansichten aus `engine/fronts.mjs` und sieht deshalb überall gleich aus
(Rack, Iso-Frontfläche, 2D); ihr Stil (A detailliert / B stilisiert) steht in der Stil-Komponente `fronts`.

| Gerät | HE (Iso-Größe) | Front | Bildrolle in `brands.json` | Höhe folgt dem Bild |
|---|---|---|---|---|
| `switch-1u` | 1 (9 × 7 × 0,8) | 48 × RJ45, 4 × SFP+ | `front-switch-1u` | nein |
| `switch-2u` | 2 (9 × 7 × 1,6) | 96 × RJ45, 8 × SFP+ | `front-switch-2u` | nein |
| `patch-24` | 1 (9 × 1,6 × 0,8) | 24 Ports | `front-patch-24` | nein |
| `storage-2u` | 2 (9 × 7 × 1,6) | 12 × 3,5" | `front-storage-2u` | ja |
| `backup-server` | 4 (9 × 7 × 3,2) | 24 × 3,5", Lüftung, Power | `front-backup-server` | ja |
| `tape-library` | 4 (9 × 7,5 × 3,2) | Bedienfeld mit Display, Magazine mit Kassetten | `front-tape-library` | ja |
| `ups-2u` | 2 (9 × 6 × 1,6) | Lüftung, Display mit Ladestand, Tasten | `front-ups-2u` | nein |

Die Rollen heißen nach dem Gerät, nicht nach der Höhe: eine Marke kann so zugleich einen 2-HE-Server (`front-2u`) und
einen 2-HE-Backup-Server (`front-backup-server`) haben. Jede Rolle darf auf ein Asset oder ein Library-Bild
(`lib:<hersteller>/<slug>`) zeigen.

Aufbau einer Basis (Iso): die Komponente erbt Gehäuse, Metall-Oberseite, Kanten, Schatten und die Design-Overrides
(z. B. `klassisch`) von `server-2u` und ändert nur Maße und Front. Beide Markenplätze sind leer (`"id": null`):

```json
{ "name": "tape-library", "extends": "server-2u", "params": { "size": [9, 7.5, 3.2], "fitFront": true, "faces": {
  "top":   { "brand": { "id": null } },
  "front": { "fill": "#13171C", "brand": { "id": null, "asset": "front-tape-library", "pad": 0, "fit": "stretch",
             "fallback": { "panel": null, "device": { "type": "tape-library" } } } } } } }
```

`"fitFront": true`: die Höhe der Box folgt dem Seitenverhältnis des Frontbildes, in ganzen HE (0,8), für jedes
Publikum gleich. Ein 2-HE-Backup-Server eines Herstellers wird so automatisch 2 HE hoch; extern zeichnet die Engine die
neutrale Front in dieser Höhe (Schächte je HE aus `baysU`). Im Rack gilt dasselbe für Geräte mit `fit` (Höhe aus
`u` des Library-Bildes), im 2D-Diagramm ergibt sich die Höhe ohnehin aus dem Bild.

**Herstellervariante = Basis + Bild**, gezeichnet wird nichts:

```json
// 1. dauerhaft als Komponente (Review mit einer Variante gegen die Basis, dann promote)
{ "name": "tape-library-quantum", "extends": "tape-library",
  "params": { "faces": { "top": { "brand": { "id": "quantum" } }, "front": { "brand": { "id": "quantum" } } } } }

// 2. nur in einer Szene: Rolle auf ein Library-Bild zeigen lassen, Marke am Knoten setzen
"brands": { "beispiel": { "assets": { "front-backup-server": "lib:beispiel/s2x-24d-3-5-front" } } },
"nodes": [ { "use": "backup-server", "id": "bak", "at": [0, 0, 0],
             "faces": { "top": { "brand": { "id": "beispiel" } }, "front": { "brand": { "id": "beispiel" } } } } ]

// 3. direkt ein Library-Bild auf die Front (Marke = Hersteller des Eintrags)
{ "use": "backup-server", "faces": { "front": { "brand": { "asset": "lib:beispiel/s2x-24d-3-5-front" } } } }
```

Mit derselben Rolle zeigen Rack und 2D dieselbe Front: `{ "u": 7, "use": "backup-server", "brand": "beispiel" }` bzw.
`{ "look": "backup-server", "brand": "beispiel" }`. Ohne Bild (extern, Marke nicht freigegeben, Rolle leer) bleibt die
gezeichnete Front, im Rack und im 2D-Diagramm mit dem Herstellernamen als Plakette, in Iso mit dem Namen auf der Oberseite.

**Neuer Gerätetyp:** einen Eintrag in `DEVICES` (`engine/fronts.mjs`, Höhe, `draw`, `photo`-Rolle) und, falls nötig,
eine Zeichnung in `front()` (beide Stile) anlegen, dann die Iso-Komponente wie oben in den Kandidaten der Familie
aufnehmen und durchs Review bringen. Bestehende Zeichnungen der Rack-Ansicht dürfen sich dabei nicht ändern
(`tools/snapshot.mjs`).

## 7. Pflicht: der Review-Ablauf

Jede neue Komponente und jede Änderung an einer freigegebenen läuft so, ohne Ausnahme:

1. **Zwei Kandidaten bauen:** `staging/<name>/A.json` und `staging/<name>/B.json` (Aufbau wie eine Komponente,
   ohne `version`/`approved`) mit echten Alternativen, nicht zwei fast gleichen.
2. **Demo-Szene:** `staging/<name>/demo.json` zeigt den Kandidaten im Kontext; Knoten mit `"use": "@candidate"`
   werden durch die jeweilige Variante ersetzt. Optional `"audiences": ["intern", "extern"]` (eine Zeile pro
   Publikum) und `"cellHeight": <px>` für Hochformat (Racks).
3. **Review-Board erzeugen:**
   ```sh
   node tools/review.mjs            # alle Kandidaten in staging/
   node tools/review.mjs <name>     # nur einer
   # -> review/round-NN.png, A und B nebeneinander
   ```
4. **Nutzer wählt.** Das Board wird gezeigt, die Wahl (und Änderungswünsche) kommt vom Nutzer. Bei Änderungen
   eine neue Runde mit angepassten Kandidaten.
5. **Freigeben:**
   ```sh
   node tools/promote.mjs <name> <A|B> ["Kommentar"] [--as <ziel>] [--keep]
   ```
   schreibt `components/<ziel>.json` mit `version`/`approved`, archiviert eine Vorversion, kopiert die Demo nach
   `components/demos/`, verschiebt den Staging-Ordner nach `staging/_archive/` und ergänzt `CHANGELOG.md`.
   `--as` gibt der Variante einen anderen Namen (z. B. zwei Varianten als `line` und `line-muted`), `--keep`
   lässt den Ordner für eine zweite Freigabe stehen.

   **Familien:** mehrere zusammengehörige Komponenten gehen als *ein* Review-Eintrag durch, wenn ein gemeinsamer Stil
   sie verbindet (z. B. die Basisgeräte). Ein Kandidat hat dann `"kind": "family"`, `"fronts"` (Stil der
   gezeichneten Fronten für alle Ansichten) und `"components": { "<name>": { "extends" | "kind", "note", "params" } }`.
   In der Demo heißen die Mitglieder wie später (`"use": "tape-library"`, Rack `"use"`, 2D `"look"`), die Engine
   nimmt sie für die Dauer des Reviews aus dem Kandidaten. `promote` schreibt je Mitglied `components/<name>.json`
   (mit einer kleinen Iso-Demo) und `components/fronts.json`; die Demo von `fronts` ist die Rack-Szene der Familie.
6. **Nacharbeiten:** neue Regeln aus dem Feedback in `LESSONS.md`, `node tools/catalog.mjs` für den Katalog,
   `node tools/gallery.mjs` für die Gesamtübersicht. Bei Änderungen an bestehenden Komponenten den
   Regressionsvergleich laufen lassen:
   ```sh
   node tools/snapshot.mjs /tmp/vorher    # vor der Änderung
   node tools/snapshot.mjs /tmp/nachher   # danach
   diff -rq /tmp/vorher /tmp/nachher
   ```

## 8. Checkliste

- [ ] Gibt es eine Basis, die ich mit `extends` + Asset wiederverwenden kann? Dann nichts neu zeichnen.
- [ ] Generische Komponenten ohne Marke (`"id": null`), Marken nur über `brands.json` (`"brand": { "id", "asset" }`),
      immer mit sinnvollem `fallback` (neutrale Front).
- [ ] Herstellerbilder nie ins Repository: eigene Bilder unter `assets/local/`, Eintrag in `brands.local.json`,
      Zuschnitt nur über `tools/asset.py` (Manifest!).
- [ ] Frontbild im Seitenverhältnis der Fläche (2 HE ≈ 5,6 : 1).
- [ ] Palettenfarben als Token (`$cyan`), Gerätefarben fest.
- [ ] Zwei echte Alternativen A/B, Demo mit `@candidate`, bei Marken `"audiences": ["intern", "extern"]`.
- [ ] Freigabe nur nach Wahl des Nutzers, dann `promote`, `catalog`, ggf. `LESSONS.md`.
- [ ] Regeln aus [LESSONS.md](../LESSONS.md) beachtet (kein Glow ohne Wunsch, Linienfarbe je Hintergrund, …).
