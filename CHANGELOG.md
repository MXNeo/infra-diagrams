# Changelog

Freigaben aus dem Review (neueste unten).

- 2026-10-29 `badge` v1: Variante B freigegeben
- 2026-10-29 `beam` v1: Variante A freigegeben
- 2026-10-29 `glow` v1: Variante B freigegeben
- 2026-10-29 `vm-cube` v1: Variante B freigegeben
- 2026-10-29 `zone` v1: Variante B freigegeben
- 2026-10-29 `firewall` v1: Variante B freigegeben – kompakte Desktop-Firewall
- 2026-10-29 `line` v1: Variante A aus `line` freigegeben – weiß, für dunkle Hintergründe
- 2026-10-29 `line-muted` v1: Variante B aus `line` freigegeben – gedämpft, für helle Hintergründe
- 2026-10-29 `client` v1: Variante B aus `client` freigegeben – Graphit, cyan Kantenlicht
- 2026-10-29 `client-windows` v1: abgeleitet von `client`
- 2026-10-29 `client-mac` v1: abgeleitet von `client`
- 2026-10-29 `client-linux` v1: abgeleitet von `client`
- 2026-10-29 `chevrons` v1: Variante A aus `chevrons` freigegeben – flache Chevrons, cyan, weicher Schatten
- 2026-10-29 `glow` v2: Variante A aus `glow` freigegeben – ein Ton, unter einem Element (under/tone)

## 2026-10-29 Markenregister
- Markenregister `brands.json`, Engine löst `"brand"` auf Flächen auf: intern Logo, extern Text
- `firewall`, `client-windows`, `client-mac`, `client-linux` lesen Logo und Front über das Markenregister (Optik unverändert)
- `render.mjs --audience`, neues `tools/audience.mjs`
- 2026-10-29 `brand-text` v1: Variante A aus `brand-text` freigegeben – Herstellername als Text für extern
- 2026-11-21 `firewall` v2: Variante A aus `firewall` freigegeben – neutrale helle Front mit 4+1 Ports
- 2026-11-21 `server-1u` v1: Variante A aus `server-1u` freigegeben – 1 HE, realistische Tiefe, Markenplatz mittig
- 2026-11-21 `server-2u` v1: Variante A aus `server-2u` freigegeben – 2 HE, realistische Tiefe, Markenplatz mittig

## 2026-11-21 Engine
- Boden-Strahlen in der Boden-Ebene statt nach Startpunkt sortiert (Strahl lag über Box, wenn er an deren Kante startete)
- 2026-11-22 `crossing` v1: Variante A aus `crossing` freigegeben – Brücke mit runden Rampen
- 2026-11-22 `tunnel` v1: Variante A aus `tunnel` freigegeben – Glasröhre, Verbindungen laufen durch
- 2026-11-24 `platform` v1: Variante B aus `platform` freigegeben – Graphit-Stufe, Titel vorne an der Kante
- 2026-11-24 `tag` v1: Variante A aus `tag` freigegeben – Callout über dem Gerät
- 2026-11-24 `cloud` v1: Variante A aus `cloud` freigegeben – Schwebende Glas-Wolke
- 2026-11-24 `bundle` v1: Variante A aus `bundle` freigegeben – Feine leuchtende Leitungen
- 2026-11-24 `legend` v1: Variante A aus `legend` freigegeben – Glas-Karte: dunkle Karte, feiner Cyan-Rand, automatisch aus der Szene befüllt
- 2026-11-24 `span` v1: Variante A aus `span` freigegeben – Flacher Doppelpfeil am Boden, Navy-Mitte zu Cyan-Spitzen, Text im Schaft
- 2026-11-24 `rack` v1: Variante A aus `rack` freigegeben – Flache Frontansicht, HE-Nummern links, Beschriftung seitlich
- 2026-11-24 `diagram-2d` v1: Variante A aus `diagram-2d` freigegeben – Dunkle Karten mit farbigem Kopfstreifen, gefüllte Knoten
- 2026-11-24 `level` v1: Variante A aus `level` freigegeben – Graphit-Etagen, Namensschild vorne links, offene Kabeltrasse

## 2026-11-24 Designs
- `designs/hypermodern.json` (bisheriger Stil, Standard) und Szenen-Schlüssel `design`, `colors`, `links`, `components` für Iso, 2D und Rack
- Farbrollen in `tokens.json` (bg, surface, surfaceAlt, edge, text, textSoft, textMuted, accent, accentStrong, accentSoft, ok, warn, error, neutral) mit den bisherigen Werten; Engines und Komponenten nutzen sie statt fester Farben (Ausgabe unverändert)
- Verbindungstypen überall (`"type"` an Iso `line`, `beam`, `span`, `tunnel`, Bündel-Adern), Standard-Tabelle mit lan, wan, san, vpn, oob, backup, replication, log, rj45, fiber
- Bonds (`"bond"`, `"bondLabel"`) in 2D und an Iso `line`/`beam`; 2D-`zone`, Gruppen mit `"layout": "row"`
- Review: Design-Kandidaten (`"kind": "design"`), Demos mit `"scenes"` und Vergleichszeilen (`"cells"`); promote schreibt Designs nach `designs/`
- 2026-11-24 `klassisch` v1: Variante B aus `klassisch` freigegeben – Business-Clean: weiße Karten mit Kopfleiste, Ring-Knoten, graue Zonen
- 2026-11-24 `diagram-2d` v2: Variante B aus `ports` freigegeben – Port-Markierungen: eigene Anschlusspunkte, Quadrate an der Kante, Portnamen
- 2026-11-25 `switch-1u` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `switch-2u` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `patch-24` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `storage-2u` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `backup-server` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `tape-library` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `ups-2u` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 `fronts` v1: Variante A aus `basisgeraete` freigegeben – Detailliert: bisherige Rack-Fronten, neue Geräte im selben Stil
- 2026-11-25 Glow nur auf Wunsch: `rack` ohne Boden-Glow, Kurzform `"glow": "gold"` an Objekten (iso, 2d, rack), Töne `gold`, `white`, `accent`
- 2026-11-25 Herstellerneutral als Standard: `firewall` v3, `server-1u` v2, `server-2u` v2 mit leeren Markenplätzen (`"id": null`, gezeichnete Front, kein Herstellername); Rack-Geräte `server-1u`, `server-2u`, `firewall-1u` ohne Standardmarke. Szenen, Beispiele und Demos, die die alte Vorgabe nutzten, nennen ihre Marke jetzt selbst (Bilder unverändert)
