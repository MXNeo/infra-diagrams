# Katalog

Automatisch erzeugt mit `node tools/catalog.mjs` aus `components/*.json`, `engine/iso.mjs`, `engine/levels.mjs`
und `engine/fronts.mjs`. Nicht von Hand ändern, sondern das Skript erneut laufen lassen.

Demo-Bilder (Spalte „Bild“, Publikum wie in `tools/gallery.mjs`) neu erzeugen mit `node tools/catalog.mjs --renders`
(braucht Chrome/Edge).

Wie man neue Komponenten baut: [komponenten-bauen.md](komponenten-bauen.md).

## Freigegebene Komponenten (29)

In einer Szene mit `{ "use": "<name>", ... }` benutzen. Eigene Werte im Knoten überschreiben die Parameter
der Komponente (Objekte werden zusammengeführt, Listen und Werte ersetzt).

| Name | kind | Version | erbt von | Notiz | wichtige Parameter | Bild |
|---|---|---|---|---|---|---|
| `backup-server` | `box` | v1 (2026-11-25) | `server-2u` | Backup-Server 4 HE: 24 × 3,5", Grundfläche wie server-2u, Höhe folgt dem Herstellerbild | ändert `size`, `fitFront`, `faces` (Marke `null`) | [Demo](katalog/backup-server.png) |
| `badge` | `badge` | v1 (2026-10-29) |  | Flacher Kreis, weißer Ring, Schatten am Boden | `style`: "flat", `r`: 0.65, `colors`: ["$accentDeep","$accentBright"], `ring`: "#ffffff", `ringWidth`: 3, `size`: 0.85, `shadow`: {"opacity":0.2} | [Demo](katalog/badge.png) |
| `beam` | `beam` | v1 (2026-10-29) |  | Flaches Band am Boden, Text liegt auf dem Boden | `z`: 0, `width`: 0.5, `thick`: 0.08, `colors`: ["$accentStrong","$accent"], `arrow`: {"len":0.9,"width":1.2}, `label`: {…} | [Demo](katalog/beam.png) |
| `bundle` | `bundle` | v1 (2026-11-24) |  | Feine Leitungen mit weichem Leuchten, runde Ecken, Endpunkte | `style`: "glow", `gap`: 0.24, `width`: 2.4, `radius`: 0.7, `glow`: 0.6, `dots`: true | [Demo](katalog/bundle.png) |
| `chevrons` | `chevrons` | v1 (2026-10-29) |  | Flache Chevrons, cyan, weicher Schatten | `count`: 3, `scale`: 1, `colors`: ["$accentVivid"], `shadow`: {…} | [Demo](katalog/chevrons.png) |
| `client` | `box` | v1 (2026-10-29) |  | Graphit für dunkle Hintergründe, cyan Kantenlicht | `size`: [2.2,2.2,2.2], `faces`: {…}, `edges`: {…} | [Demo](katalog/client.png) |
| `client-linux` | `box` | v1 (2026-10-29) | `client` | client v1 + Linux über brands.json: Name als Text, ein selbst hinterlegtes Logo nur intern | ändert `faces` (Marke `linux`) | [Demo](katalog/client-linux.png) |
| `client-mac` | `box` | v1 (2026-10-29) | `client` | client v1 + macOS über brands.json: Name als Text, ein selbst hinterlegtes Logo nur intern | ändert `faces` (Marke `macos`) | [Demo](katalog/client-mac.png) |
| `client-windows` | `box` | v1 (2026-10-29) | `client` | client v1 + Windows über brands.json: Name als Text, ein selbst hinterlegtes Logo nur intern | ändert `faces` (Marke `windows`) | [Demo](katalog/client-windows.png) |
| `cloud` | `cloud` | v1 (2026-11-24) |  | Schwebende Glas-Wolke mit Leuchtrand und Schatten am Boden | `style`: "float", `size`: 3.2, `lift`: 1.8, `color`: "$accent", `fill`: "#13202B", `fillOpacity`: 0.88, `glow`: 0.7 | [Demo](katalog/cloud.png) |
| `firewall` | `box` | v3 (2026-11-25) |  | Herstellerneutral: helle Front, Status-LEDs, 4+1 Ports; Marke nur über die Szene (leere Markenplätze) | `size`: [5.6,4.2,0.8], `faces`: {…}, `edges`: {…}, `shadow`: {…} | [Demo](katalog/firewall.png) |
| `glow` | `glow` | v2 (2026-10-29) |  | Ein Ton, rund und kompakt direkt unter dem Element | `tone`: "blue", `spread`: 2.2, `opacity`: 0.95, `blur`: 26 | [Demo](katalog/glow.png) |
| `level` | `level` | v1 (2026-11-24) |  | Graphit-Decken, Schild vorne links, offene Kabeltrasse | `slab`: {…}, `plate`: {…}, `riser`: {…} | [Demo](katalog/level.png) |
| `line` | `line` | v1 (2026-10-29) |  | Weiße Volllinie für dunkle Hintergründe (lebt vom Glow dahinter) | `stroke`: "#ffffff", `width`: 3.5 | [Demo](katalog/line.png) |
| `line-muted` | `line` | v1 (2026-10-29) |  | Graublaue Linie mit Endpunkten, auch auf Weiß sichtbar | `stroke`: "$textMuted", `width`: 2.5, `dots`: {"r":4} | [Demo](katalog/line-muted.png) |
| `patch-24` | `box` | v1 (2026-11-25) | `server-2u` | Patchfeld 1 HE, 24 Ports, geringe Bautiefe | ändert `size`, `faces` (Marke `null`) | [Demo](katalog/patch-24.png) |
| `platform` | `box` | v1 (2026-11-24) |  | Graphit-Stufe, etwas höher, Titel vorne an der Kante | `layer`: "floor", `size`: [16,9,0.6], `faces`: {…}, `edges`: {…}, `shadow`: {…}, `title`: "PERIMETER", `titleFace`: "front" | [Demo](katalog/platform.png) |
| `server-1u` | `box` | v2 (2026-11-25) |  | Herstellerneutral: realistische Tiefe, helles Metall, gezeichnete Front mit 10 Schächten; Marke nur über die Szene | `size`: [9,7,0.8], `faces`: {…}, `edges`: {…}, `shadow`: {…} | [Demo](katalog/server-1u.png) |
| `server-2u` | `box` | v2 (2026-11-25) |  | Herstellerneutral: realistische Tiefe, helles Metall, gezeichnete Front mit 2 × 6 Schächten; Marke nur über die Szene | `size`: [9,7,1.6], `faces`: {…}, `edges`: {…}, `shadow`: {…} | [Demo](katalog/server-2u.png) |
| `span` | `span` | v1 (2026-11-24) |  | Flacher Doppelpfeil am Boden, Text im Schaft | `style`: "arrow", `width`: 1.1, `head`: [1.4,2], `colors`: ["$accentStrong","$accent"], `glow`: 0.5 | [Demo](katalog/span.png) |
| `storage-2u` | `box` | v1 (2026-11-25) | `server-2u` | Storage/Shelf 2 HE: 12 × 3,5" | ändert `size`, `fitFront`, `faces` (Marke `null`) | [Demo](katalog/storage-2u.png) |
| `switch-1u` | `box` | v1 (2026-11-25) | `server-2u` | Switch 1 HE: 48 × RJ45 in zwei Reihen, 4 × SFP+ | ändert `size`, `faces` (Marke `null`) | [Demo](katalog/switch-1u.png) |
| `switch-2u` | `box` | v1 (2026-11-25) | `server-2u` | Switch 2 HE: 96 × RJ45 in vier Reihen, 8 × SFP+ | ändert `size`, `faces` (Marke `null`) | [Demo](katalog/switch-2u.png) |
| `tag` | `tag` | v1 (2026-11-24) |  | Callout: Pille schwebt über dem Gerät, Linie zum Gerät | `style`: "callout", `lift`: 1.8, `size`: 0.42, `color`: "$accent", `fill`: "#11161C" | [Demo](katalog/tag.png) |
| `tape-library` | `box` | v1 (2026-11-25) | `server-2u` | Tape-Library 4 HE: Bedienfeld mit Display, Magazine mit Kassetten, Höhe folgt dem Herstellerbild | ändert `size`, `fitFront`, `faces` (Marke `null`) | [Demo](katalog/tape-library.png) |
| `tunnel` | `tunnel` | v1 (2026-11-22) |  | Glasröhre: Verbindungen laufen sichtbar durch den Tunnel | `style`: "tube", `r`: 0.9, `color`: "$accent", `fill`: "$accent", `fillOpacity`: 0.16, `glow`: 0.6, `label`: {…} | [Demo](katalog/tunnel.png) |
| `ups-2u` | `box` | v1 (2026-11-25) | `server-2u` | USV 2 HE: Lüftung, Display mit Ladestand, Tasten | ändert `size`, `faces` (Marke `null`) | [Demo](katalog/ups-2u.png) |
| `vm-cube` | `box` | v1 (2026-10-29) |  | Verläufe pro Fläche + weicher Bodenschatten | `size`: [2,2,2], `faces`: {…}, `edges`: {…}, `shadow`: {…} | [Demo](katalog/vm-cube.png) |
| `zone` | `zone` | v1 (2026-10-29) |  | Graublaue Strichlinie + zarte Fläche, auch auf Weiß sichtbar | `stroke`: "$accentMuted", `width`: 2.5, `dash`: [10,8], `fill`: "$accentPale", `fillOpacity`: 0.6, `label`: {…} | [Demo](katalog/zone.png) |

## Stil-Komponenten (6)

Werden nicht platziert, sondern bestimmen, wie die Engine etwas zeichnet.

| Name | kind | Version | erbt von | Notiz | wichtige Parameter | Bild |
|---|---|---|---|---|---|---|
| `brand-text` | `brand-text` | v1 (2026-10-29) |  | Herstellername als Text, z. B. Fortinet, Veeam. Schrift für Herstellernamen, wenn kein Logo gezeigt wird (extern) | `show`: "name", `size`: 0.5, `fit`: 0.8, `color`: "#ffffff", `opacity`: 0.75, `weight`: 600 | [Demo](katalog/brand-text.png) |
| `crossing` | `crossing` | v1 (2026-11-22) |  | Brücke mit runden Rampen: der obere Pfad wölbt sich über den unteren. Wie sich kreuzende Boden-Strahlen gezeichnet werden (Brücke) | `mode`: "bridge", `height`: 0.8, `ramp`: 1.1, `clear`: 0.15 | [Demo](katalog/crossing.png) |
| `diagram-2d` | `diagram-2d` | v2 (2026-11-24) |  | Eigene Anschlusspunkte, kleine Port-Quadrate an der Gerätekante mit Portnamen. Aussehen des 2D-Diagramms (`"view": "2d"`), in der Szene änderbar mit `"style"` | `group`: {…}, `hub`: {"style":"solid","ring":2.5,"size":20}, `cloud`: {…}, `link`: {…} | [Demo](katalog/diagram-2d.png) |
| `fronts` | `fronts` | v1 (2026-11-25) |  | Detailliert: Fronten wie die Rack-Ansicht (Ports mit LEDs, Schächte, Barcodes). Stil der gezeichneten Gerätefronten (Rack, Iso, 2D) | `style`: "detail" | [Demo](katalog/fronts.png) |
| `legend` | `legend` | v1 (2026-11-24) |  | Glas-Karte mit cyan Rand oben links. Aussehen der Legende (iso und 2D) | `panel`: true, `rule`: false, `title`: "LEGENDE", `position`: "top-left", `font`: 15, `fill`: "$surfaceAlt", `fillOpacity`: 0.85, `stroke`: "$accent", … | [Demo](katalog/legend.png) |
| `rack` | `rack` | v1 (2026-11-24) |  | Flache Front-Ansicht wie ein Rack-Plan, HE-Nummern links, Beschriftung seitlich mit Führungslinien. Aussehen der Rack-Ansicht (`"view": "rack"`), in der Szene änderbar mit `"rackStyle"` | `style`: "flat", `labels`: "side", `numbers`: "left", `uh`: 26, `fill`: "blank", `gap`: 2.5 | [Demo](katalog/rack.png) |

## Primitive (iso)

Rohe Grundformen der isometrischen Engine, in einer Szene mit `{ "kind": "<primitiv>", ... }` oder als
`kind` einer Komponente. Koordinaten in Rastereinheiten (`"unit"`, Standard aus `tokens.json`).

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

Gemeinsam für platzierte Knoten: `id`, `on` (steht auf Plattform/Ebene), `under` (zentriert unter einem
Knoten, z. B. Glow; auch eine Liste von ids), `for` (Schild an einem Gerät), `depth` (Zeichenreihenfolge erzwingen).

**Glow nur auf Wunsch:** kein Element leuchtet von sich aus. Verlangt der Prompt einen Glow, steht er am Objekt:
`"glow": "gold"` (Ton aus `tokens.json` `glow`: red, blue, purple, cyan, orange, green, gold, white, accent),
`"glow": true` (Standardton) oder `"glow": { "tone": "gold", "opacity": 0.8, "spread": 1.6 }`. Das ergibt denselben
Glow wie ein eigener Knoten `{ "use": "glow", "under": "<id>", ... }`, in allen drei Ansichten (iso: Geräte,
Plattformen, Ebenen, Zonen, Wolken; 2D: Gruppen, Geräte, Knoten, Wolken, Zonen; Rack: je Rack und je Eintrag).
Zahlen bei `glow` (Wolke, Tunnel, Bündel, Span, Schild, Steigtrasse) sind dagegen die Stärke des eigenen Leuchtrands.

## Rack-Geräte (`"view": "rack"`)

| Gerät (`use`) | Höhe (HE) | Front | Optionen / Marke |
|---|---|---|---|
| `patch-24` | 1 | patch | `ports`: 24, `photo`: "front-patch-24" |
| `patch-48` | 2 | patch | `ports`: 48 |
| `switch-24` | 1 | switch | `ports`: 24, `sfp`: 4 |
| `switch-48` | 1 | switch | `ports`: 48, `sfp`: 4 |
| `server-1u` | 1 | server | `bays`: [1,10], `photo`: "front-1u" |
| `server-2u` | 2 | server | `bays`: [2,6], `photo`: "front-2u" |
| `storage-2u` | 2 | storage | `bays`: [3,4], `baysU`: {"1":[1,4],"2":[3,4],"3":[3,5],"4":[4,6]}, `photo`: "front-storage-2u", `fit`: true |
| `storage-4u` | 4 | storage | `bays`: [4,6] |
| `firewall-1u` | 1 | firewall | `ports`: 16, `sfp`: 4 |
| `ups-2u` | 2 | ups | `photo`: "front-ups-2u" |
| `ups-3u` | 3 | ups |  |
| `blank-1u` | 1 | blank |  |
| `blank-2u` | 2 | blank |  |
| `cable-1u` | 1 | cable |  |
| `switch-1u` | 1 | switch | `ports`: 48, `sfp`: 4, `photo`: "front-switch-1u" |
| `switch-2u` | 2 | switch | `ports`: 96, `rows`: 4, `sfp`: 8, `sfpRows`: 2, `photo`: "front-switch-2u" |
| `backup-server` | 4 | server | `bays`: [4,6], `baysU`: {"1":[1,4],"2":[3,4],"3":[3,5],"4":[4,6]}, `photo`: "front-backup-server", `fit`: true |
| `tape-library` | 4 | tape | `photo`: "front-tape-library", `fit`: true |

Alle Geräte sind ohne `brand` herstellerneutral. Jede Option ist pro Eintrag überschreibbar, z. B.
`{ "u": 10, "use": "server-2u", "brand": "dell" }` für den Herstellernamen auf der Front (mit eigenem Frontbild der Rolle
`front-2u` in `brands.local.json` intern das Bild).
Glow nur auf Wunsch: `"glow": "gold"` an einem Eintrag (Licht hinter dem Gerät), an einem Rack (Licht am Boden) oder
`"rackStyle": { "glow": "cyan" }` (ein Licht unter allen Racks).

## 2D-Elemente (`"view": "2d"`)

| kind | Parameter | Zweck |
|---|---|---|
| `group` | at, size: [w, h?], title, sub, color, glow, devices: [...] | Container-Karte, Höhe aus den gestapelten Geräten |
| `device` | at, w, brand, asset, look (server/storage/switch), u, h, text, label, sub, glow | Gerätefront: ohne Marke neutral (look), mit brand + asset ein selbst hinterlegtes Frontbild (intern bzw. freigegeben), sonst neutrale Front mit Herstellername |
| `hub` | at, r, title, sub, color, glow | Runder Netzknoten (LAN, SAN, Core) |
| `cloud` | at, size, title, sub, color | Wolke (Internet, WAN, S3) |
| `text` | at, text, size, anchor, color, weight | Freier Text, z. B. Titel |
| `glow` | under (id oder Liste), tone, opacity, spread, blur | Licht unter einem Element, nur auf Wunsch; kürzer als "glow" am Element |
| `(Verbindung)` | from, to, via, type, arrow, mid, label, color, dash, width | Orthogonale Leitung; Knoten ohne kind mit "from" |
