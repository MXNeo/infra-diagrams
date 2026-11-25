---
name: infra-diagrams
description: Zeichnet IT-Architektur-Diagramme (isometrisch, 2D-Blockschaltbild, Rack-Ansicht) als SVG/PNG aus einer Szene im JSON-Format, mit herstellerneutralen Gerätefronten und optional mit Gerätefronten aus eigenen oder lizenzierten Visio-Stencils, deren Lizenz die Umwandlung erlaubt (Asset-Library, z. B. auf SharePoint). Verwenden, wenn jemand eine Infrastruktur, ein Rechenzentrum, ein Netzwerk, einen Cluster oder eine Rack-Belegung als Bild haben möchte.
---

# infra-diagrams

Die Umgebung in Sätzen → Szene (JSON) → `node infra-diagrams.mjs render` → SVG (immer) und PNG (wenn ein Renderer da
ist). Deterministisch: dieselbe Szene ergibt Byte für Byte dasselbe SVG. Nur Node.js ≥ 18, keine Installation.

## Dateien dieser Skill

| Datei | Inhalt |
|---|---|
| `infra-diagrams.mjs` | Engine und Werkzeuge in einer Datei: `init`, `status`, `render`, `stencil`, `check` |
| `infra-diagrams-data.json` | Komponenten, Designs, Farben, Markenregister, Markenbilder (muss neben `infra-diagrams.mjs` liegen) |
| `README.md` | Szenenformat: Iso-Knoten, `"view": "2d"`, `"view": "rack"`, Ebenen, Optionen |
| `katalog.md` | alle Komponenten (`use`), Primitive (`kind`), Rack-Geräte, 2D-Elemente mit Parametern |
| `beispiele.md` | Prompts mit fertigen Szenen, als Vorlage nehmen |
| `LESSONS.md` | Regeln für jede Szene (Glow, Legende, Leitungen, Layout), immer beachten |
| `designs.md`, `stencils.md`, `logo-nutzung.md`, `komponenten-bauen.md` | Designs/Firmenpalette, Gerätefronten aus Stencils, Logo-Freigaben, Primitive |
| `cowork.md` | Ablauf mit SharePoint, Aufbau von Ordner B, Grenzen, Fehlerbilder |

## Zwei Ordner

Der Nutzer nennt zwei SharePoint-Ordner, sonst ist nichts einzurichten:

- **Ordner A – Stencils (nur lesen):** eigene oder lizenzierte Visio-Stencils, deren Lizenz die Umwandlung
  erlaubt. Nie dorthin schreiben.
- **Ordner B – Arbeitsbereich (lesen und schreiben):** richtet die Skill beim ersten Aufruf selbst ein:
  `infra-diagrams.json` (Einstellungen), `library/` (Gerätefronten), `stencils/stencil-index.json` (Katalog von A),
  `brands.local.json` (Logo-Freigaben), `scenes/` (Szenen je Diagramm), `out/` (Bilder), `README.md`.

Lokal: `work/B/` spiegelt B (nur die geholten Dateien, gleiche Pfade), `work/A/` nimmt einzelne aus A geholte
Stencils auf (gleicher relativer Pfad wie in A).

## Grundregeln

- **SharePoint ist kein Dateisystem:** Dateien mit den M365-Dateifunktionen holen, lokal verarbeiten, danach genau
  die Dateien aus `"upload"` der `--json`-Ausgabe hochladen, jeweils nach `"to"` (Pfad in B).
- **Nie in Ordner A schreiben. In Ordner B nie löschen oder umbenennen**; Dateien aus `init` nur anlegen, wenn
  es sie in B noch nicht gibt (nicht ersetzen).
- **Gemeinsame Indizes zuletzt:** `library/index.json` und `stencils/stencil-index.json` unmittelbar vor dem
  Hochladen erneut aus B holen, dann `stencil reindex --workspace work/B` bzw. `stencil catalog --workspace work/B`
  (mischen die eigenen Einträge wieder ein, löschen nichts), dann hochladen. Nie `--prune`.
- **Nur im Arbeitsordner arbeiten**, nie in den Skill-Ordner schreiben.
- **Extern ist Standard:** ohne `--audience intern` erscheinen Herstellerlogos und Gerätefotos nur für freigegebene
  Marken (`brands.local.json`), sonst Text und neutrale Front. `intern` nur für interne Dokumente.
- **Stencils und Library:** es gilt die Lizenz der Stencils. Umwandeln und in die Library kopieren nur, wenn die
  Lizenz Umwandlung und Kopie erlaubt; viele Hersteller-Stencils erlauben nur das Erstellen von Diagrammen und
  untersagen Umwandlung, Weitergabe und öffentliche Nutzung. Im Zweifel nachfragen und ohne Stencil-Fronten
  rendern (neutrale Fronten). Library intern lassen, nie in ein öffentliches Repository.

## Ohne SharePoint (Claude Code, claude.ai, GitHub Copilot, lokal)

Nennt der Nutzer keine Ordner A/B, entfällt alles zu SharePoint, `init` und `upload`. `infra-diagrams.mjs` liegt im
selben Ordner wie diese `SKILL.md`; aufrufen mit vollem Pfad, Arbeitsordner = aktueller Ordner:

1. `node <skill-ordner>/infra-diagrams.mjs check`
2. Szene nach `<name>.json` im Arbeitsordner schreiben (Format `README.md`, Bausteine `katalog.md`, Vorlage
   `beispiele.md`, Regeln `LESSONS.md`).
3. `node <skill-ordner>/infra-diagrams.mjs render <name>.json --out out --json` (`--audience intern` nur auf Wunsch),
   dem Nutzer die Pfade aus der Ausgabe nennen (SVG immer, PNG wenn ein Renderer da ist).

Gerätefronten aus Stencils nur, wenn der Nutzer einen Stencil-Ordner nennt und deren Lizenz Umwandlung und Kopie
erlaubt: `stencil search <ordner> "<suche>"`,
`stencil extract <ordner> "<master>" --lib <library>`, dann `render … --lib <library>`. Eine eigene
`brands.local.json` mit `--brands-local <datei>`. Ein lokaler Ordner kann auch Arbeitsbereich wie B sein
(`init --workspace <ordner>`, dann alle Befehle mit `--workspace <ordner>`).

## Erster Aufruf

0. `node infra-diagrams.mjs check` (Node-Version, PNG-Renderer).
1. `infra-diagrams.json` aus B nach `work/B/` holen. Gibt es sie, weiter mit „Jeder Aufruf“. Liegt in B nur
   `iso-visual.json` (früherer Name der Skill): diese holen, `init` übernimmt sie als `infra-diagrams.json`
   (hochladen); die alte Datei bleibt, nichts löschen.
2. Sonst: B auflisten (nur Namen) → `work/listing-B.json`; A auflisten (relativer Pfad, Größe, Änderungsdatum,
   nichts herunterladen) → `work/listing-A.json`. Format: JSON-Liste mit `name`/`path`, `size`,
   `lastModifiedDateTime` (die `value`-Liste der Graph-API geht direkt) oder Text, je Zeile `pfad | bytes | datum`.
3. `node infra-diagrams.mjs init --workspace work/B --stencils work/listing-A.json --listing work/listing-B.json --stencil-folder "<Ort von A>" --workspace-folder "<Ort von B>" --json`
4. Ordner aus `"folders"` in B anlegen, Dateien aus `"upload"` nach `"to"` hochladen. Steht etwas unter `"fetch"`
   (liegt schon in B): holen und `init` erneut. Ein zweiter `init` meldet alles `unchanged`, `"upload": []`.

## Jeder Aufruf

1. **Holen** nach `work/B/`: `infra-diagrams.json`, `library/index.json`, `stencils/stencil-index.json`,
   `brands.local.json`. `node infra-diagrams.mjs status --workspace work/B --json`: `next` nennt den nächsten Schritt
   (`needsInit` → `init`, ergänzt nur Fehlendes; neuere Skill-Version ergänzt neue Einstellungen).
2. **Library prüfen:** `node infra-diagrams.mjs stencil lib "<modell> front" --workspace work/B --json` → `ref`
   (z. B. `lib:<hersteller>/<slug>`) und `file`; `library/<file>` und das `.json` daneben nach `work/B/library/` holen.
3. **Sonst im Katalog suchen** (lädt nichts): `node infra-diagrams.mjs stencil search "<hersteller> <modell> front" --workspace work/B --json`
   - Treffer mit `master`: passenden wählen (Bestückung aus dem Prompt, z. B. ein Master mit `24D 2.5` = 24 × 2,5"),
     `download` = Pfad in A, `bytes` = Größe.
   - Treffer mit `"master": null` (`status` `pending` oder `stale`): Datei aus A noch nicht gelesen. Hersteller
     oder Produktfamilie im Suchtext finden sie über den Dateinamen.
   - Neue Dateien in A: A erneut auflisten, `stencil catalog work/listing-A.json --workspace work/B --json`
     (neu → `pending`, geändert → `stale`, fehlt → `removed`; nichts wird gelöscht).
4. **Holen und umwandeln** (nur wenn die Lizenz Umwandlung und Kopie erlaubt): nur die eine Datei `download` aus A nach `work/A/<download>`, dann
   `node infra-diagrams.mjs stencil extract "<master>" --stencils work/A --workspace work/B --json` → `ref`. Dabei kommt
   die Master-Liste des Stencils in den Katalog. War der Treffer eine Datei ohne Master:
   `stencil index work/A/<download> --stencils work/A --workspace work/B --json`, dann erneut suchen.
5. **Szene schreiben** nach `work/B/scenes/<name>.json`: Format aus `README.md`, Bausteine aus `katalog.md`,
   Vorlage aus `beispiele.md`, Regeln aus `LESSONS.md`. Gerätefronten mit `"asset": "lib:<hersteller>/<slug>"`.
   Design, Farben, Verbindungstypen, Legende und Zielgruppe kommen aus `defaults` in `infra-diagrams.json`; in der Szene
   nur setzen, was abweichen soll (die Szene gewinnt). Ein bestehendes Diagramm ändern: `scenes/<name>.json` holen.
6. **Rendern:** `node infra-diagrams.mjs render work/B/scenes/<name>.json --workspace work/B --json`
   (`--audience intern` für interne Fassungen). Library, Logo-Freigaben und `out/` kommen aus dem Workspace; eine
   Szene außerhalb von `scenes/` wird dorthin übernommen. Bei Fehlern nennt die Meldung den nächsten Befehl.
7. **Zurückschreiben:** alle Pfade aus `"upload"` nach `"to"`: Bilder (`out/`), Szene (`scenes/`), Library-Dateien
   (`library/<hersteller>/<slug>.svg|json`), Katalog-Sidecars (`stencils/indexed/`). Die beiden Indizes zuletzt,
   wie oben (neu holen, `reindex`/`catalog`, hochladen). Gleiche Eingabe → `unchanged`, nichts hochzuladen.

## PNG

`render --json` meldet `"png"`: `backend` `chrome` (exakt), `rsvg`/`cairosvg` (kleine Abweichungen, `note`) oder
`null` mit `skipped`. Ohne PNG das SVG liefern: Word, PowerPoint, Teams und Browser zeigen SVG direkt; ein PNG
entsteht notfalls in PowerPoint über „Als Grafik speichern“. `--png off` schaltet PNG ab, `--png on` macht ein
fehlendes PNG zum Fehler (Standard aus `defaults.png`).

## Szenen in Kürze

```json
{ "nodes": [
  { "use": "firewall", "id": "fw", "at": [0, 0, 0], "glow": "red" },
  { "use": "tag", "for": "fw", "title": "FG-01", "sub": "Gateway", "status": "active" }
] }
```

2D-Blockschaltbild mit `"view": "2d"` (Gruppen, Geräte, Knoten, Leitungen mit `type`), Rack mit `"view": "rack"`
(`racks[].items[]` mit `u`, `use` oder `asset`). Design `"design": "klassisch"`, Firmenfarben `"colors"`.
Geräte sind herstellerneutral; eine Marke nur, wenn der Nutzer sie nennt: iso `"components": { "server-2u": { "faces": { "top": { "brand": { "id": "dell" } }, "front": { "brand": { "id": "dell" } } } } }`, Rack `"brand": "dell"` am Eintrag, 2D `"brand"` + `"asset"` am Gerät (ohne eigenes Bild erscheint der Name als Text).
Glow nur, wenn der Nutzer ihn verlangt, als `"glow": "gold"` (oder `true`, `{ "tone", "opacity", "spread" }`) am Objekt (iso, 2D, Rack); sonst keiner. Legende mit `"legend": true`.

**2D-Layout nach Schichten (3-Tier), immer von oben nach unten:** Außenwelt (Internet, WAN, Cloud) → Netzwerk
(Firewalls, Switches, LAN-Knoten, OOB) → Server → Storage. Backup (Backup-Server, Repository, Tape) auf
Storage-Höhe seitlich daneben, nie auf Server-Höhe. SAN-Switches dürfen als Zwischenschicht zwischen Server und
Storage liegen. Mehrere Standorte = je eine Spalte mit denselben Schichten auf gleicher Höhe; Verbindungen zwischen
Standorten waagerecht auf der Höhe ihrer Schicht. Abweichen nur auf ausdrücklichen Wunsch.
