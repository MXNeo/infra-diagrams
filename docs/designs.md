# Designs, Farbschema und Verbindungstypen

Jede Szene (Iso, 2D, Rack) wird in einem **Design** gezeichnet. Ein Design legt Schrift, Farben, Verbindungstypen und die
Optik der Komponenten fest. Darüber kann eine Szene ein eigenes **Farbschema** (`colors`), eigene **Verbindungstypen**
(`links`) und eigene **Komponenten-Werte** (`components`) setzen.

Reihenfolge (das Spätere gewinnt): `tokens.json` → Design → Szene.

## Design wählen

```json
{ "design": "klassisch", "view": "2d", "nodes": [ ... ] }
```

| Design | Datei | Wirkung |
|---|---|---|
| `hypermodern` (Standard) | `designs/hypermodern.json` | dunkler Hintergrund, Glows, Verläufe, Bahnschrift schmal. Das ist der bisherige Stil: Szenen ohne `"design"` sehen exakt so aus wie vorher. |
| `klassisch` | `designs/klassisch.json` (nach Freigabe) | Visio-Stil wie Rechenzentrums-Pläne: weißer Hintergrund, flache Flächen, dünne dunkle Konturen, keine Glows, Pastell-Gruppen und -Zonen, dunkle Schrift. Gilt für 2D, Iso und Rack. |

`klassisch` ist noch im Review (`staging/klassisch/A.json` und `B.json`). Bis zur Freigabe lässt sich ein Kandidat direkt
ansprechen: `"design": "staging:klassisch/A"`. Nach `node tools/promote.mjs klassisch A` heißt er `"design": "klassisch"`.

Marken verhalten sich in jedem Design gleich: Geräte sind herstellerneutral, eine Marke setzt nur die Szene; selbst
hinterlegte Logos und Frontbilder (`brands.local.json` + `assets/local/`) erscheinen intern, extern der Name als Text. Explizite Farben an einem Knoten
(z. B. `"stroke": "#ffffff"` an einer Zone) bleiben immer stehen; ein Design ändert nur, was der Knoten nicht selbst setzt.

## Farbrollen

Farbrollen sind Tokens in `tokens.json` (`color`). Engines und Komponenten benutzen sie statt fester Werte, deshalb
reicht es, eine Rolle zu ändern. Die alten Namen (`$cyan`, `$navy`, `$proxmoxOrange` …) gelten weiter.

| Rolle | hypermodern | klassisch A | klassisch B |
|---|---|---|---|
| `bg` | `#0B1016` | `#FFFFFF` | `#FFFFFF` |
| `surface` | `#121A23` | `#FFFFFF` | `#FFFFFF` |
| `surfaceAlt` | `#0F151C` | `#F7F9FB` | `#F3F5F8` |
| `edge` | `#ffffff` | `#5B6670` | `#44505C` |
| `text` | `#ffffff` | `#1F2A36` | `#1B2430` |
| `textSoft` | `#E6EDF5` | `#2E3A46` | `#2C3540` |
| `textMuted` | `#9FB3CC` | `#5F6B77` | `#66717D` |
| `accent` | `#49C3F0` | `#2F75B5` | `#1F4E79` |
| `accentStrong` | `#1D6A93` | `#1F4E79` | `#0F2B46` |
| `accentSoft` | `#7FD6F7` | `#DDEBF7` | `#E8EEF5` |
| `ok` | `#3CC98A` | `#4E9A3A` | `#2E8540` |
| `warn` | `#F2A33A` | `#E08A1E` | `#D98E04` |
| `error` | `#F04A4A` | `#C0392B` | `#B42318` |
| `neutral` | `#8A94A3` | `#8C96A0` | `#8A939C` |
| `accentDeep` | `#0E5C80` | wie hypermodern | wie hypermodern |
| `accentBright` | `#22C4EE` | wie hypermodern | wie hypermodern |
| `accentVivid` | `#00C2EA` | wie hypermodern | wie hypermodern |
| `accentMuted` | `#AFC0D6` | wie hypermodern | wie hypermodern |
| `accentDim` | `#9AAEC8` | wie hypermodern | wie hypermodern |
| `accentPale` | `#EAF1FA` | wie hypermodern | wie hypermodern |

Wofür die Rollen stehen:

- `bg`: Hintergrund des Bildes
- `surface`: Karten und Gruppen (2D), `surfaceAlt`: Legende, Beschriftungs-Pillen, Ring-Knoten
- `edge`: Konturen (Kartenrand, Kanten von Boxen im Strich-Stil)
- `text`: Titel und Hauptschrift, `textSoft`: Geräte- und Legendentext, `textMuted`: Untertitel, Zweitzeilen
- `accent`: Hauptfarbe (Standard-Farbe von LAN, Knoten, Gruppen, Wolken, Schildern, Legendenrand),
  `accentStrong`: dunkle Variante (Anfang der Strahl-Verläufe), `accentSoft`: helle Variante (z. B. Beschriftungskästen in klassisch A)
- `ok` / `warn` / `error` / `neutral`: Status aktiv / Warnung / Störung / Standby (Schilder, Legende, Rack-LEDs)
- Akzent-Töne einzelner Komponenten (abgeleitet, siehe unten): `accentDeep` / `accentBright` Verlauf der Badges,
  `accentVivid` Chevrons, `accentMuted` / `accentPale` / `accentDim` Linie, Fläche und Schrift der Iso-Zone (Graublau)

`$text` ist außerdem die Standard-Schriftfarbe jedes Textes ohne eigene Farbe. `$edge` sind die Kanten aller Boxen
(Server, Firewall, VM, Plattform, Ebenen-Decke), `$textMuted` die Plattform-Titel und `line-muted`.

### Abgeleitete Farben

Eine Firmenpalette braucht nur die drei Akzent-Rollen. Alles andere, was die Hausfarbe trägt, ist in `tokens.json`
unter `"derive"` an eine Rolle gebunden und folgt ihr, sobald die Szene diese Rolle in `"colors"` setzt (und das
abgeleitete Token nicht selbst):

| Token | folgt | Verwendung |
|---|---|---|
| `cyan`, `cyanBright` | `accent` | alte Namen, Standardfarben der Grundformen (Strahl, Tunnel, Bündel, Doppelpfeil, Steigtrasse, Rack-Anzeigen) |
| `cyanLight` | `accentSoft` | alter Name |
| `navy`, `navyDark` | `accentStrong` | alte Namen, Anfang der Strahl-Verläufe |
| `navyDeep` | `accentStrong`, 40 % dunkler | Tunnel- und Trassen-Glas |
| `accentDeep` / `accentBright` | `accentStrong` / `accent` | Badges |
| `accentVivid` | `accent` | Chevrons |
| `accentMuted` / `accentDim` | `accent`, mit Grau gemischt | Zonen-Linie / Zonen-Schrift |
| `accentPale` | `accent`, 90 % Weiß | Zonen-Fläche |

Ohne `"colors"` gelten die festen Werte, Designs lösen keine Ableitung aus: hypermodern und klassisch sehen deshalb
genau so aus wie vorher. Wer ein abgeleitetes Token selbst setzt (`"cyan": "#00A0E0"`), behält es. Eine Ableitung ist
ein Rollenname (`"cyan": "accent"`) oder eine Mischung `{ "mix": ["accent", "#FFFFFF", 0.9] }` (Rolle, zweite Farbe,
Anteil der zweiten Farbe).

Nicht an die Palette gebunden sind Gerätefarben (Metall, Graphit, LEDs), Glows (nur auf Wunsch, Ton wählt die Szene:
`"glow": "gold"` am Objekt; der Ton `accent` folgt der Palette, ein Design ändert Töne über `"tokens": { "glow": { "gold": "#…" } }`), die dunklen Flächen (`tag`, `cloud`, Ebenen-Schild) und die Verbindungstypen (eigene Farben über
`"links"`). Graublaue Schrift (`textMuted`) und dunkle Flächen (`bg`, `surface`) sind in hypermodern leicht blau; für
eine ganz neutrale Fassung diese Rollen mit in `"colors"` setzen.

## Verbindungstypen

Jede Verbindung kann einen Typ tragen: `"type": "lan"`. Farbe, Strichelung, Breite und Legendentext kommen dann aus der
Link-Tabelle des Designs. Das gilt überall:

- 2D-Verbindungen (`{ "from": ..., "to": ..., "type": "san" }`, ohne Angabe `lan`)
- Iso `line` (Farbe, Strichelung, Breite), `beam` (Verlauf von dunkler zu heller Linkfarbe, in klassisch flach),
  `span`, `tunnel` und die Adern eines `bundle`: `"lanes": ["lan", { "type": "san" }, "#F29A3A"]`

Eigene Farben am Knoten (`"color"`, `"colors"`, `"stroke"`) gewinnen immer. Die Legende listet jeden benutzten Typ einmal
mit seinem `legend`-Text (`"legend": false` am Typ blendet ihn aus).

| Typ | Legende | hypermodern | klassisch A | klassisch B |
|---|---|---|---|---|
| `lan` | LAN | `$accent` | `#2F75B5`, 1.4 px | `#1F4E79`, 1.6 px |
| `wan` | WAN / Internet | `#F29A3A` | `#E07B00`, 1.4 px | `#D9822B`, 1.6 px |
| `san` | SAN / Storage | `#3CC98A` | `#4E9A3A`, 1.4 px | `#2E8540`, 1.6 px |
| `vpn` | VPN | `#F06BA8` gestrichelt [8,5] | `#C2185B` gestrichelt [6,4], 1.4 px | `#8E24AA` gestrichelt [7,4], 1.6 px |
| `oob` | Out-of-Band-Management | `#8A94A3` gestrichelt [6,5] | `#8C96A0` gestrichelt [5,4], 1.2 px | `#8A939C` gestrichelt [4,3], 1.3 px |
| `backup` | Backup | `#8E6CF0` gestrichelt [10,6] | `#7A4FC9` gestrichelt [8,5], 1.4 px | `#6D4C9F` gestrichelt [9,5], 1.6 px |
| `replication` | Replikation | `#F04A4A` gestrichelt [3,4] | `#C0392B` gestrichelt [3,3], 1.4 px | `#B42318` gestrichelt [3,3], 1.6 px |
| `log` | Log / SIEM | `#A47CF8` gestrichelt [2,4] | `#8E44AD` gestrichelt [2,3], 1.2 px | `#7B5EA7` gestrichelt [2,3], 1.3 px |
| `rj45` | RJ45 (Kupfer) | `#4F8EF7` | `#5B9BD5`, 1.4 px | `#3A7CC3`, 1.6 px |
| `fiber` | LWL (Glasfaser) | `#F2C94C` | `#ED9B00`, 1.4 px | `#E0A100`, 1.6 px |

Ohne Breite gilt die Standardbreite der Ansicht (2D 2.4 px, Iso `line` 3.5 px). Ein Typ, der in keiner Tabelle steht,
zeichnet in `$accent` und heißt in der Legende wie der Typ. Felder je Typ: `color`, `dash` (`[Strich, Lücke]` in px),
`width` (px), `legend` (Text oder `false`), optional `colors` (Verlauf für Iso-Strahlen).

## Überschreiben in der Szene

Alle drei Schlüssel sind optional und wirken in Iso, 2D und Rack.

### `colors`: Farbschema

Setzt Farb-Tokens zuletzt, also über dem Design. Werte sind Hex oder ein anderes Token (`"accent": "$navy"`).

```json
{ "design": "hypermodern",
  "colors": { "accent": "#C8102E", "accentStrong": "#7A0A1C", "accentSoft": "#F08A9A",
              "bg": "#141517", "surface": "#1F2124", "surfaceAlt": "#191A1D", "textMuted": "#A9ADB3" } }
```

### `links`: Verbindungstypen ändern oder ergänzen

```json
{ "links": {
    "rj45": { "color": "#E03C31" },
    "vpn": { "color": "#2E9E4F", "dash": [8, 5] },
    "dmz": { "color": "#F2C94C", "dash": [4, 3], "legend": "DMZ-Uplink" } } }
```

Felder werden einzeln übernommen (nur `color` ändern lässt `dash` und `legend` stehen). Neue Namen sind neue Typen.

### `components`: Komponenten-Werte für diese Szene

Schlüssel ist ein Komponentenname (`"tag"`, `"server-2u"`, `"legend"`, `"diagram-2d"`, `"rack"` …) oder eine Grundform
(`"box"`, `"beam"`, `"zone"` …, wirkt auf alle Knoten dieser Art in Iso-Szenen). Die Werte werden tief in die Parameter
gemischt; Werte am Knoten selbst gewinnen. Reihenfolge je Knoten: Komponente < Grundform < Komponentenname < Knoten.

```json
{ "components": {
    "tag": { "fill": "#FFFFFF", "color": "#C8102E" },
    "server-2u": { "edges": { "color": "#333333", "outline": "all" } },
    "diagram-2d": { "group": { "radius": 0 }, "link": { "width": 1.6 } },
    "rack": { "palette": { "frame": "#D9DDE2" }, "glow": false },
    "glow": { "off": true } } }
```

Marke für alle Geräte eines Typs in dieser Szene (die Komponenten selbst tragen keine Marke):

```json
{ "components": {
    "server-2u": { "faces": { "top": { "brand": { "id": "dell" } }, "front": { "brand": { "id": "dell" } } } },
    "firewall": { "faces": { "top": { "brand": { "id": "fortinet" } }, "front": { "brand": { "id": "fortinet" } } } } } }
```

Nützliche Schalter:

- `"glow": { "off": true }` zeichnet keine Glows, auch keine verlangten (klassisch setzt das). Von sich aus leuchtet
  ohnehin nichts: Glows kommen nur aus der Szene (`"glow": "gold"` am Objekt, in jedem Design gleich)
- Box-Kanten `"edges": { "outline": "all" }`: Umriss plus innere Kanten (Strichzeichnung)
- `diagram-2d`: `group.style` `card` | `glass` | `classic` (Pastellkasten, `titleAt`: `top`/`bottom`), `group.titleOver`
  (Titel über den Leitungen mit Hof), `device.style` `box` (Beschriftungskasten unter dem Gerät, `boxFill`),
  `hub.style` `solid` | `ring` | `switch` (flacher Switch, Name im Kasten darüber), `zone` (siehe unten), `link.pill`
  `box` (eckige Beschriftung), `link.bondGap`, `link.bondWidth`, `link.spread` / `link.port` (siehe
  [Ports](#mehrere-leitungen-pro-gerät-ports))
- `rack.palette`: Farben von Schrank und Chassis (`frame`, `cap`, `interior`, `rail`, `body`, `blank`, `ink`, `muted`,
  `callout` … siehe `engine/rack.mjs`); Paare sind Verläufe, gleiche Werte = flach

## 2D-Zonen und Gruppen in einer Reihe

```json
{ "kind": "zone", "at": [1, 3], "size": [51, 24], "title": "RZ1" }
{ "kind": "group", "id": "pve", "at": [3, 15.5], "size": [46], "layout": "row", "title": "Cluster", "devices": [ ... ] }
```

- `zone`: gestrichelter Bereich (Raum, Standort, Brandabschnitt), liegt unter allem. In klassisch A grün mit
  lachsfarbenem Schild unten links, in B grau mit Schild oben links, in hypermodern Akzentfarbe mit Text.
  `"labelAt"`: `top-left` | `top-right` | `bottom-left` | `bottom-right`
- `"layout": "row"` legt die Geräte einer Gruppe nebeneinander (`"gap"` in Rastereinheiten)

## Bonds (mehrere parallele Kabel)

Eine Verbindung als N parallele Kabel zeichnen, z. B. LACP mit zwei Ports pro Server:

```json
{ "from": "sw1:bottom:0.2", "to": "esx1:top:0.3", "type": "lan", "bond": 2, "via": [["esx1", 12.2]] }
{ "from": "sw1:right", "to": "sw2:left", "type": "lan", "bond": 2, "bondLabel": "LACP" }
```

- `"bond": 2` (3, 4 …) in 2D-Verbindungen und an Iso `line` / `beam`
- Die Kabel liegen gleichmäßig versetzt, Ecken bleiben parallel (innen enger, außen weiter), an den Geräten fächern
  sie etwas auf (`"bondFan"`, Standard 1.8 in 2D, 1.6 in Iso). Abstand `"bondGap"` (2D px, Iso Rastereinheiten)
- `"bondLabel": "LACP"` (oder `{ "text", "at", "side": "back" }`): Ring quer über die Kabel und Text daneben, auf dem
  längsten Abschnitt
- 2D-Bonds haben standardmäßig keine Pfeilspitzen (`"arrow"` setzt welche)
- Mehrere Bonds von einem Switch: verschiedene Anker (`"sw1:bottom:0.2"`, `0.5`, `0.8`) und die waagerechten Stücke
  über `"via": [["<geräte-id>", y]]` auf eigene Höhen legen, dann laufen sie wie im RZ-Plan sauber nebeneinander
- Iso-Strahlen mit Bond bilden keine Kreuzungsbrücken und laufen nicht durch Tunnel

## Mehrere Leitungen pro Gerät (Ports)

Ein Server ist nicht automatisch „ein Bond“: gezeichnet wird, was physisch existiert, z. B. iDRAC an den OOB-Switch,
zwei Frontend-Links an zwei Access-Switches und ein Backend-Link an den Storage-Switch. Jede Leitung ist eine eigene
Verbindung mit eigenem Typ; `"bond"` bleibt für ein LAG zwischen denselben zwei Endpunkten.

```json
{ "from": "esx1:top", "to": "oob:bottom", "type": "oob", "arrow": "none", "fromPort": "iDRAC", "toPort": "Gi1/0/1" }
{ "from": "esx1:top", "to": "swa:bottom", "type": "lan", "arrow": "none", "fromPort": "NIC1", "toPort": "Te1/0/1" }
{ "from": "esx1:top", "to": "swb:bottom", "type": "lan", "arrow": "none", "fromPort": "NIC2", "toPort": "Te1/0/1" }
{ "from": "esx1:bottom", "to": "ssw:top", "type": "san", "arrow": "none", "fromPort": "NIC3", "toPort": "Eth1/1" }
```

### 2D: automatische Port-Verteilung

Bisher treffen sich alle Leitungen, die an derselben Seite eines Elements ankommen, in einem Punkt (z. B. in einen
LAN-Knoten). Mit `"spread"` bekommt jede ihren eigenen Anschluss:

- **Einschalten:** im Design oder in der Szene `"components": { "diagram-2d": { "link": { "spread": true } } }`, für ein
  einzelnes Element `"spread": true` am Gerät, an der Gruppe oder am Knoten (`false` nimmt es aus). Eine Verbindung mit
  `"spread": false` behält den alten Anker. Standard ist aus, damit bestehende Bilder gleich bleiben (Review `ports`).
- Verteilt werden nur Enden ohne festen Anteil (`"esx1"`, `"esx1:top"`), und nur dort, wo mindestens zwei auf derselben
  Seite liegen. Feste Anker (`"esx1:top:0.3"`) bleiben, eine einzelne Leitung bleibt mittig bzw. gerade.
- Reihenfolge entlang der Seite nach der Lage des anderen Endes (Via-Punkt, fester Anker oder Mitte), dadurch kreuzen
  sich die Leitungen beim Verlassen nicht. Gleichstand: Reihenfolge in der Szene.
- Gleichmäßige Abstände; eine Leitung, deren Gegenstelle auf gleicher Höhe liegt, bleibt gerade, die übrigen teilen
  sich den Rest. Mindestabstand `"portGap"` (px, Standard 10). Knoten (Kreise) verteilen über den Umfang (bis 0.9 r).
- Mittlere Abschnitte von Z-Wegen, die aufeinander lägen, werden um `"laneGap"` (px, Standard 8, plus Bond-Breite)
  auseinandergeschoben und so sortiert, dass sich ihre Schenkel nicht unnötig kreuzen. Abschnitte mit `"mid"` oder an
  `via`-Punkten bleiben, wo sie sind.

### 2D: Port-Namen und Port-Marken

- `"fromPort"` / `"toPort"`: kleiner Text an der Gerätekante, neben der Leitung (über waagerechten, rechts neben
  senkrechten Leitungen, an der Unterkante unter der Gerätebeschriftung), mit Hof in Hintergrundfarbe
- Aussehen über `"diagram-2d": { "link": { "port": { ... } } }`: `marker` `none` | `square` (Quadrat an der Kante in
  Leitungsfarbe, bei Bonds ein langes über alle Adern; nicht an Wolken und Zonen), `size` (px, 6), `fill`, `stroke`
  (Standard `$bg`), `label` (Schriftgröße px, 9), `color` (`$textMuted`), `offset` (Abstand zur Kante), `halo`
- Pfeilspitzen enden an der Außenkante der Marke; für Kabel ist `"arrow": "none"` meist richtig

### Iso: mehrere Leitungen von einem Gerät

Iso-Leitungen sind Koordinatenpfade, eine automatische Verteilung gibt es dort nicht. Ein Pfadpunkt darf aber eine
Box-Kante nennen: `"<id>:<seite>:<anteil>"`, Seiten `front` (vordere Kante, Anteil entlang x), `back`, `left`, `right`
(Anteil entlang y). Mehrere Leitungen bekommen verschiedene Anteile und eigene Typen:

```json
{ "use": "line", "type": "oob", "path": ["srv:back:0.15", [6.9, 5.5], [2, 5.5], "oob:front"] }
{ "use": "line", "type": "lan", "path": ["srv:back:0.45", [8.7, 3]] }
{ "use": "line", "type": "lan", "path": ["srv:back:0.8", [10.8, 5.5], [14, 5.5], "swb:front"] }
{ "use": "line", "type": "san", "path": ["srv:right", "sto:left"] }
```

Gilt für `line`, `beam` und `bundle`. Parallele Strecken auf eigene Koordinaten legen (Abstand ≥ 0.3), sonst decken sie
sich; Port-Namen in Iso mit `text` oder einem `tag` setzen.

## Farbschema-Prompt

Diesen Block in den Prompt kopieren und die Hex-Werte ausfüllen (leer lassen = Wert des Designs):

```text
Design: klassisch            (hypermodern | klassisch)

Farbschema ("colors"):
  bg            = #______   Hintergrund
  surface       = #______   Karten / Gruppen
  surfaceAlt    = #______   Legende, Beschriftungs-Pillen
  edge          = #______   Konturen
  text          = #______   Titel, Hauptschrift
  textSoft      = #______   Geräte- und Legendentext
  textMuted     = #______   Untertitel, Zweitzeilen
  accent        = #______   Hauptfarbe (LAN, Knoten, Gruppen, Wolken)
  accentStrong  = #______   dunkle Hauptfarbe (Verlaufsanfang)
  accentSoft    = #______   helle Hauptfarbe (Beschriftungskästen)
  ok            = #______   Status aktiv
  warn          = #______   Status Warnung
  error         = #______   Status Störung
  neutral       = #______   Status Standby

Verbindungstypen ("links"), je Farbe und ggf. gestrichelt:
  lan           = #______
  wan           = #______
  san           = #______
  vpn           = #______   gestrichelt ja/nein
  oob           = #______   gestrichelt ja/nein
  backup        = #______   gestrichelt ja/nein
  replication   = #______   gestrichelt ja/nein
  log           = #______   gestrichelt ja/nein
  rj45          = #______
  fiber         = #______

Komponentenfarben ("components"), optional, z. B.:
  tag.fill = #______   legend.fill = #______   diagram-2d.group.fill = #______
```

## Ein neues Design anlegen

Neue Designs laufen wie Komponenten über das Review: `staging/<name>/A.json` und `B.json` mit
`{ "name": "<name>", "kind": "design", "label", "note", "tokens", "links", "components" }` plus `demo.json` mit
`"scenes": [<2d>, <iso>, <rack>]`. `node tools/review.mjs <name>` zeigt jede Variante in allen drei Ansichten,
`node tools/promote.mjs <name> A` schreibt `designs/<name>.json`. `tokens` darf `font` (inkl. `width`: Breitenfaktor der
Schrift für Textmaße, 1 = Bahnschrift schmal), `color` und `glow` überschreiben. Fehlende Link-Typen kommen aus hypermodern.
