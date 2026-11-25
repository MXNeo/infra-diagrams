# Microsoft 365 Copilot Cowork: Custom Skill

Diese Bibliothek läuft als Custom Skill in Copilot Cowork (und genauso in anderen Agenten mit Node.js): die Skill
bekommt eine Szene, rendert sie in ihrer Sandbox und legt das Bild in SharePoint/OneDrive ab. Gerätefronten kommen
bei Bedarf aus den Visio-Stencils ([stencils.md](stencils.md)).

> **Stand der Kenntnis:** Custom Skills mit `SKILL.md`, Zusatzdateien und ausführbaren Skripten sind bestätigt,
> ebenso eine isolierte Cloud-Umgebung mit Arbeitsordner. Ob Cowork genau die dokumentierte JavaScript-Laufzeit
> (ES-Module) mit Node ≥ 18 mitbringt, ist offen; das klärt die Diagnose-Skill (unten). Nichts hier setzt eine
> Python-Portierung oder neue Infrastruktur voraus.

## Grenzen und wie die Skill hineinpasst

| Grenze (Cowork) | Wert | infra-diagrams |
|---|---|---|
| Zusatzdateien je Skill | 20 | 13 (mit `LICENSE` und `NOTICE` aus dem öffentlichen Repository) |
| Größe je Datei | 5 MB | größte: `infra-diagrams-data.json` ≈ 460 KB |
| Zusatzdateien gesamt | 10 MB | ≈ 970 KB |
| `SKILL.md` | 1 MB | ≈ 8 KB |
| persönliche Skills | 50 | 2 (infra-diagrams, cowork-diagnose) |
| Anhang allgemein | 200 MB | ein großer Hersteller-Stencil ≈ 40 MB (nicht Teil der Skill) |

Gebaut wird mit `node tools/build-skill.mjs` nach `dist/skill/` (ignoriert); `--verify` prüft das Ergebnis.
Persönliche Skills liegen in OneDrive unter `/Documents/Cowork/skills/<name>/`: den Inhalt von `dist/skill/` nach
`/Documents/Cowork/skills/infra-diagrams/` kopieren.

## Paket (`tools/build-skill.mjs`)

| Datei | Inhalt |
|---|---|
| `SKILL.md` | Ablauf für den Agenten (Quelle: `skills/infra-diagrams/SKILL.md`) |
| `infra-diagrams.mjs` | Engine und Laufzeit-Werkzeuge als **ein** ES-Modul, CLI `init`, `status`, `render`, `stencil`, `check`; zugleich importierbar (`build`, `theme`, …) |
| `infra-diagrams-data.json` | `components/*.json`, `designs/*.json`, `tokens.json`, `brands.json`, die referenzierten Markenbilder (Base64) |
| `README.md`, `katalog.md`, `beispiele.md`, `LESSONS.md`, `designs.md`, `stencils.md`, `logo-nutzung.md`, `komponenten-bauen.md`, `cowork.md` | Referenz für das Schreiben von Szenen; `beispiele.md` wird aus `examples/*/prompt.md` + Szenen erzeugt; Links auf Dateien außerhalb des Pakets werden zu Text |
| `LICENSE`, `NOTICE` | Lizenz und Hinweise, sofern in der Projektwurzel vorhanden (öffentliches Repository) |

**Warum so:** Die Quellmodule bleiben unverändert. Der Bundler (ohne Abhängigkeiten, im Skript selbst) ersetzt nur
die `import`/`export`-Zeilen: jedes Modul wird ein eigener Block, seine Exporte äußere Variablen, die erst nach dem
Laden aller Module benutzt werden. Dadurch funktionieren auch die zyklischen Importe (`scene` ↔ `flat`/`rack`) wie
in ES-Modulen. Die Projektwurzel (`ROOT`) ist der Skill-Ordner; Lesezugriffe auf `components/`, `designs/`,
`tokens.json`, `brands.json` und `assets/` beantwortet eine kleine schreibgeschützte `fs`-Schicht aus
`infra-diagrams-data.json`, alles andere (Szenen, Library, Ausgabe) geht an das echte Dateisystem. So entstehen exakt
dieselben Bytes; die Prüfung vergleicht das.

Die Daten liegen in einer eigenen JSON-Datei statt im Modul, damit das Modul lesbar bleibt und Daten und Code
getrennt aktualisiert werden können; beide zusammen bleiben weit unter 5 MB. Nicht enthalten: Review, Promote,
Galerie, Katalog-Generator, Staging, Archive, Beispiel-Renders, Python-Werkzeuge, Komponenten-Demos.

Eine Hausfreigabe (`brands.local.json`) liegt im Workspace (Ordner B, mit `--workspace` automatisch), kann als
zusätzliche Datei neben `infra-diagrams.mjs` liegen (wird dann automatisch gelesen) oder pro Aufruf mit
`--brands-local <datei>` kommen.

Der Bundler versteht auch `export { name }` (Weitergabe eines importierten Namens, z. B. `STATUS` in
`engine/iso.mjs`); vorher brach der Build daran ab.

**Prüfung** (`node tools/build-skill.mjs --verify [--lib <library>] [--stencils <stencil>]`): kopiert das Paket in
einen Temp-Ordner außerhalb des Projekts und vergleicht

1. die Engine-API: alle Szenen und Komponenten-Demos, intern und extern, wie `tools/snapshot.mjs` (82 SVGs),
2. die CLI: jede Szene aus `scenes/` und `examples/` mit `engine/render.mjs` gegen `infra-diagrams.mjs render`
   (mit `--lib` auch die Szenen mit `lib:`-Bildern; 42 SVGs),
3. mit `--stencils`: `stencil search` (Ausgabe) und `stencil extract` (SVG, Sidecar, `index.json`),
4. den Workspace: `init` legt 5 Dateien an, ein zweiter `init` hat nichts hochzuladen, `status` sieht ihn als
   eingerichtet, `render --workspace` ergibt dasselbe SVG wie `render --out` und legt die Szene nach `scenes/`.

Alle Vergleiche sind byte-identisch.

## Null-Einrichtung: zwei Ordner, den Rest macht die Skill

Nach dem Installieren der Skill gibt der Nutzer nur zwei SharePoint-Ordner an:

- **Ordner A – Stencils, nur lesen:** die Original-Visio-Stencils der Hersteller, so wie sie geliefert werden.
- **Ordner B – Arbeitsbereich, lesen und schreiben:** alles, was die Skill erzeugt und sich merkt.

Beim ersten Aufruf legt die Skill in B Ordner, Indizes und Einstellungen selbst an (`init`); bei jedem weiteren
Aufruf nutzt sie sie, ergänzt sie bei Bedarf und überschreibt nichts. Persistenz der Sandbox wird nicht
vorausgesetzt: alles, was bleiben soll, liegt in B.

### Was bisher von Hand nötig war (Review)

| Bisher | Jetzt |
|---|---|
| Asset-Library-Ordner anlegen, leere `index.json` | `init` legt `library/` mit `index.json` an |
| Stencil-Katalog am Rechner mit synchronisiertem Ordner bauen (`stencil index`), jeder Stencil einmal ganz gelesen | Katalog in B wächst bei Bedarf: Liste von A (nur Metadaten) → `pending`, gelesen wird nur, was gebraucht wird |
| Katalog musste im Stencil-Ordner liegen (Schreibrecht in A) | Katalog liegt in B, A bleibt unberührt |
| `brands.local.json` aus der Vorlage kopieren | `init` legt sie ohne Freigaben an (extern bleibt Text, bis das Haus etwas einträgt) |
| je Aufruf `--lib`, `--out`, `--brands-local`, Design, Farben angeben | ein Schalter `--workspace <B>`; Standardwerte in `infra-diagrams.json` |
| Szenen gingen nach dem Rendern verloren | `render --workspace` legt die Szene nach `scenes/` (später ändern und neu rendern) |
| `--no-source` musste man kennen (40 MB Upload je Stencil) | im Workspace Standard (`keepSources: false`) |
| Ort der Stencils jedes Mal nennen | steht nach dem ersten Aufruf in `infra-diagrams.json` (`folders`) |

### Aufbau von Ordner B

```
<Ordner B>/
  infra-diagrams.json           Einstellungen (Format, Schema, Versionen, Orte, Standardwerte)
  README.md                     kurze Erklärung für Menschen
  brands.local.json             Logo-Freigaben des Hauses (angelegt ohne Freigabe)
  library/
    index.json                  Library-Index (aus den Sidecars wiederherstellbar)
    <hersteller>/<slug>.svg     Gerätefront aus einem Stencil
    <hersteller>/<slug>.json    Sidecar: Eintrag zum SVG
    sources/<hersteller>/…      nur mit keepSources: true (Kopie des Stencils)
  stencils/
    stencil-index.json          Katalog von Ordner A: Dateien, Stand, Master-Namen
    indexed/<datei-slug>.json   Sidecar je gelesenem Stencil (stellt den Katalog wieder her)
  scenes/<name>.json            Szene je Diagramm
  out/<name>-<audience>.svg|png Bilder
```

`infra-diagrams.json` (angelegt von `init`, danach nur ergänzt):

```json
{
 "format": "infra-diagrams/workspace@1", "schema": 1, "note": "…",
 "skill": "1.1.0", "created": "2026-11-25", "updated": "2026-11-25",
 "folders": { "stencils": "<Ort von A>", "workspace": "<Ort von B>" },
 "paths": { "library": "library", "stencilIndex": "stencils/stencil-index.json", "brandsLocal": "brands.local.json", "scenes": "scenes", "out": "out" },
 "defaults": { "audience": "extern", "design": null, "colors": null, "links": null, "legend": null, "background": null, "png": "auto", "keepSources": false }
}
```

- `defaults`: gelten für jede Szene, die den Schlüssel nicht selbst setzt (`design`, `colors`, `links`, `legend`,
  `audience`, `background`; `null` = kein Standard). Auf oberster Ebene: hat die Szene `"colors"`, gilt ihre Palette
  ganz, nicht gemischt. `png` ist der Standard für `render --png`, `keepSources` für `extract`.
- `paths`: Orte innerhalb von B (dürfen geändert werden, nie aus B hinaus).
- `created`/`updated`: die einzigen Zeitstempel; `updated` und `skill` ändern sich nur, wenn `init` wirklich etwas
  ergänzt. `schema` steuert Migrationen (`engine/workspace.mjs`, `MIGRATIONS`): ältere Fassungen werden beim
  nächsten `init` hochgezogen, neuere lehnt die Skill ab („Skill aktualisieren“).

### Erster Aufruf

```
1. infra-diagrams.json aus B holen                  → fehlt
2. B auflisten (Namen)        → work/listing-B.json  (leer bei neuem Ordner)
   A auflisten (Pfad, Größe, Änderungsdatum; nichts herunterladen) → work/listing-A.json
3. node infra-diagrams.mjs init --workspace work/B --stencils work/listing-A.json --listing work/listing-B.json \
     --stencil-folder "<Ort von A>" --workspace-folder "<Ort von B>" --json
4. Ordner aus "folders" in B anlegen, Dateien aus "upload" nach "to" hochladen (nicht ersetzen)
```

`init` legt nur an, was fehlt: vorhandene Dateien bleiben unberührt, `infra-diagrams.json` bekommt fehlende Schlüssel
(vorhandene Werte bleiben, auch `null`). Eine Datei, die lokal fehlt, wird nur angelegt, wenn B neu ist (die
Einstellungen entstehen im selben Lauf) oder die Liste von B (`--listing`) sie nicht enthält; sonst steht sie unter
`"fetch"` (in B vorhanden: holen) bzw. `"unknown"` (keine Liste: holen oder mit `--listing` prüfen). So ersetzt ein
Agent, der nur `infra-diagrams.json` geholt hat, nie eine bestehende `brands.local.json` oder `library/index.json`.
Ein zweiter Lauf meldet alles `unchanged` und `"upload": []`.

Arbeitsbereiche aus der Zeit vor der Umbenennung haben statt `infra-diagrams.json` noch `iso-visual.json` (Format
`iso-visual/workspace@1`). `status` erkennt sie (`legacy`, `next`: `init`), `render` und `stencil` lesen sie weiter;
`init` schreibt dieselben Einstellungen als `infra-diagrams.json` (Format `infra-diagrams/workspace@1`, steht unter
`upload`, im Bericht `legacy`) und lässt `iso-visual.json` unverändert: gelöscht wird nichts, die alte Datei kann
von Hand entfernt werden. Ein Stencil-Katalog im Format `iso-visual/stencil-index@1` wird ebenso gelesen.

Ausgabe (`--json`): `created`, `updated`, `unchanged`, `fetch`, `unknown`, `folders` (in B anzulegen), `catalogue`
(mit `--stencils`), `files` (je Datei `status`, `bytes`, `sha256`, `to` = Pfad in B) und `upload`.

`status --workspace work/B [--listing work/listing-B.json] --json` reicht nach dem Holen von `infra-diagrams.json`:
`initialised`, `needsInit` (Schema alt, Schlüssel fehlen oder eine Datei fehlt nachweislich), `present`, `missing`,
`fetch`, Versionen (`skill` der Laufzeit, `config.skill` des Workspace), Zähler für Library, Katalog, Freigaben,
Szenen, Bilder und `next` (nächster Schritt).

Listen-Formate für `--stencils`, `--listing` und `stencil catalog`: ein Ordner (lokale Kopie, nur Name/Größe/mtime
gelesen), JSON (Array, `{ "value": [...] }` der Graph-API mit `name`, `size`, `lastModifiedDateTime`,
`parentReference.path`; optional `"root"` für den Pfad von A, sonst der gemeinsame Ordner aller Einträge;
`{ "files": [...] }`, Schlüssel `path`/`file`/`name`, `size`/`bytes`, `modified`/`lastModified…`) oder Text, je
Zeile `pfad | bytes | datum` (Tab, `|` oder `;`, Reihenfolge egal, `#` Kommentar). In A zählen nur Dateien mit
Stencil-/ZIP-Endung; umbenannte Stencils dort als `.vssx` ablegen.

### Jeder weitere Aufruf

```
SharePoint B                                  Sandbox work/                                         SharePoint B
 infra-diagrams.json, brands.local.json ─holen─▶ work/B/…    status --workspace work/B
 library/index.json, stencils/stencil-index.json ─holen─▶     stencil lib | search "<suche>" --workspace work/B
 library/<file> (verwendete Fronten) ─holen─▶ work/B/library/…
SharePoint A
 <eine Datei aus "download"> ─holen──▶ work/A/<pfad>          stencil extract "<master>" --stencils work/A --workspace work/B
                                        work/B/scenes/<n>.json render … --workspace work/B --json
                                                                   "upload" ──hochladen nach "to"──▶ out/, scenes/, library/, stencils/
```

1. **Holen** (Agent, M365-Dateifunktionen): nur Text-Dateien vorab; einen Stencil nur, wenn ein Gerät fehlt, und
   nur die eine Datei, die `search --json` unter `download` nennt, nach `work/A/<download>`.
2. **Lokal verarbeiten** (Skripte): lesen nur, was als Argument kommt; schreiben nur in den Workspace (bzw. nach
   `--out`/`--lib`) und Temp-Dateien im System-Temp (PNG, werden gelöscht). Ohne `--out` und `--workspace` schreibt
   `infra-diagrams.mjs render` nach `./out` im aktuellen Ordner, nie in den Skill-Ordner.
3. **Zurückschreiben** (Agent): genau die Pfade aus `"upload"`, nach `"to"`. Jede Datei hat `status`
   `created | updated | unchanged`, `bytes` und `sha256`; unveränderte Dateien werden nicht neu geschrieben und
   nicht hochgeladen. Die gemeinsamen Indizes zuletzt (siehe „Cache und gleichzeitige Agenten“).

Schalter:

| Werkzeug | Schalter |
|---|---|
| `init` | `--workspace <B>`, `--stencils <liste\|ordner von A>`, `--listing <liste von B>`, `--stencil-folder`, `--workspace-folder`, `--json` |
| `status` | `--workspace <B>`, `--listing <liste von B>`, `--json` |
| `render` | `--workspace <B>` (Library, Freigaben, `out/`, PNG-Modus, Standardwerte; Szene nach `scenes/`, `--no-save` nicht), `--out <dir>`, `--lib <library>` (vor Workspace und `"library"` der Szene), `--brands-local <datei\|off>`, `--png auto\|on\|off`, `--name <basis>`, `--json` |
| `stencil search` | `--workspace <B>`: Quelle ist der Katalog in B (`search "<suche>"`), `--stencils <A-kopie>` für `local`, `--max <n>` Datei-Vorschläge (5) |
| `stencil extract` | `--workspace <B>`, `--stencils <A-kopie>` (dann ohne Quelle: `extract "<master>"`), `--source` (Kopie nach `sources/` trotz Workspace), `--no-source`, `--json` mit `files`/`upload` |
| `stencil catalog` | Liste von A in den Katalog in B eintragen bzw. ohne Liste nur die Sidecars einmischen; `--partial` (Teilliste: nichts als `removed` markieren), `--catalog <datei>` statt Workspace |
| `stencil index` | ohne Workspace: Katalog eines Ordners bauen; mit `--workspace`/`--catalog`: geholte Dateien in den Katalog von B einlesen (`--stencils <A-kopie>` für die Pfade) |
| `stencil reindex` | `index.json` aus den Sidecars neu zusammenführen (`--rebuild`; `--prune` nicht im Workspace), `--json` |
| `check` | Version, Node-Version, Datenpaket, PNG-Renderer |

## Stencil-Katalog (`stencil-index.json`)

**Im Workspace (inkrementell):** Um Master-Namen zu lesen, muss ein Stencil heruntergeladen werden; das geschieht
nur bei Bedarf. Jeder Eintrag hat `file` (Pfad in A), `bytes`, `modified` (aus der Liste von A) und einen Zustand:

| Zustand | Bedeutung | entsteht durch |
|---|---|---|
| `pending` | Datei bekannt, Master noch nicht gelesen | Liste von A (`init --stencils`, `stencil catalog`) |
| (kein `status`) | indiziert: `sha256` und je Stencil die Master-Namen | `stencil index`/`extract` mit `--workspace` |
| `stale` | Größe oder Datum in A geändert; alte Master bleiben suchbar, Treffer tragen `"status": "stale"` | neue Liste von A |
| `removed` | nicht mehr in einer vollständigen Liste von A; bleibt stehen, wird nicht gesucht | neue Liste ohne `--partial` |

`search` sucht zuerst in den gelesenen Master-Namen; danach schlägt es Dateien vor, die noch nicht gelesen sind
(`"master": null`, `status`, `download`, `bytes`), wenn ein Wort der Suche im Pfad vorkommt (Hersteller,
Produktfamilie: „beispiel server s2 front“ findet `Beispiel/Beispiel-Server.zip`). Der Agent holt diese eine
Datei, liest sie mit `stencil index … --workspace` oder gleich mit `extract` ein (das trägt die Master-Liste
nebenbei ein) und sucht erneut. So wächst der Katalog mit der Nutzung. Ein Eintrag aus dem Lesen einer Datei
übernimmt das Datum der Liste nur bei gleicher Größe (die lokale mtime ist nur die Downloadzeit und bleibt draußen,
deshalb sind die Einträge zweier Agenten byte-gleich). Jede gelesene Datei bekommt ein Sidecar
`stencils/indexed/<slug>.json`; `stencil catalog --workspace` ohne Liste mischt sie in einen frisch geholten
Katalog (wie `reindex` für die Library).

**Ohne Workspace (wie bisher):** `node tools/stencil.mjs index <stencil-ordner>` liest jeden Stencil einmal und
schreibt in den Ordner einen Katalog: Datei (relativ), Größe, mtime, SHA-256 und je enthaltenem Stencil die
Master-Namen. Für zwei große Server-Stencils (44 MB) sind das 13 KB. Erneut ausgeführt, übernimmt er unveränderte
Dateien (Größe + mtime, nach einer Kopie Größe + SHA-256) und ist ohne Änderung byte-identisch. `search` nimmt den
Katalog von selbst, wenn er im Ordner liegt, oder direkt als Datei. Treffer aus Dateien, die nicht lokal sind,
zeigen `"local": false`, `download` und `bytes`; `extract` meldet dann, welche Datei zu holen ist.

## Formate

Ein Stencil wird am Inhalt erkannt (`visio/masters/masters.xml`), nicht an der Endung: `.vssx`, ein in `.zip`
(oder `.bin`, `.download` …) umbenannter Stencil, ZIPs mit Stencils darin und verschachtelte ZIPs (bis Tiefe 4)
funktionieren in `search`, `extract` und `index`. In Ordnern werden Dateien mit Stencil-/ZIP-Endung gelesen, andere
nur, wenn sie mit der ZIP-Signatur beginnen; Office-Dokumente, JSON, Bilder werden übersprungen, alte binäre
`.vss` gemeldet. Tipp für SharePoint: Stencils einzeln als `.vssx` ablegen statt als Hersteller-ZIP, dann lädt der
Agent nur den Stencil, den er braucht.

## Cache und gleichzeitige Agenten

- **Idempotent:** gleiche Eingabe → gleiche Bytes (EMF-Wandler und Einträge sind deterministisch, keine
  Zeitstempel). Unveränderte Dateien werden nicht angefasst, `--json` meldet `unchanged`.
- **Sidecar pro Asset:** neben `<hersteller>/<slug>.svg` liegt `<slug>.json` mit dem Eintrag (inkl. `sha256` des
  SVG und des Stencils). `index.json` ist daraus jederzeit neu aufbaubar (`stencil reindex`). Die Engine findet
  einen Eintrag auch über das Sidecar, wenn `index.json` ihn verloren hat.
- **Lokal parallel:** `extract` sperrt `index.json` kurz (Ordner `.index.lock`, verfällt nach 60 s), liest sie
  frisch, mischt den eigenen Eintrag ein und schreibt über Temp-Datei + Umbenennen. Geprüft mit 5 gleichzeitigen
  `extract`: alle Einträge vorhanden.
- **Über SharePoint (zwei Agenten):** SharePoint ersetzt beim Hochladen die ganze Datei, der letzte gewinnt.
  - SVG und Sidecar: pro Gerät eigene Dateien; laden zwei Agenten dasselbe Gerät, sind die Dateien identisch,
    der Konflikt ist harmlos.
  - `index.json`: unmittelbar vor dem Hochladen die aktuelle Fassung erneut holen, `stencil reindex` ausführen
    (mischt die eigenen Sidecars hinein, löscht nichts) und dann hochladen. Das Fenster für Verluste sind Sekunden;
    geht trotzdem ein Eintrag verloren, findet die Engine ihn über das Sidecar, und ein späteres `reindex` mit allen
    Sidecars stellt den Index wieder her.
  - `stencils/stencil-index.json` genauso: vor dem Hochladen neu holen, `stencil catalog --workspace work/B`
    (mischt die eigenen Sidecars aus `stencils/indexed/` hinein) und ggf. die eigene Liste von A erneut
    (`stencil catalog work/listing-A.json --workspace work/B`), dann hochladen. Ging ein Eintrag verloren (ein Agent
    hat ohne erneutes Holen hochgeladen), holt ein späterer Agent `stencils/indexed/*.json` dazu und führt
    `stencil catalog --workspace` aus: die gelesenen Stencils sind wieder indiziert (lokal so geprüft).
  - `infra-diagrams.json`, `brands.local.json`, `README.md`: schreibt nur `init`, und nur wenn sie fehlen bzw. Schlüssel
    fehlen; zwei gleichzeitige `init` auf einem leeren B erzeugen bis auf `created` dieselben Dateien.
  - `.index.lock` und `*.tmp` nie hochladen (sie stehen nie in `"upload"`). In Ordner B wird nichts gelöscht
    (`reindex --prune` ist mit `--workspace` gesperrt), in Ordner A nie geschrieben.

## PNG ohne Chrome

Das SVG entsteht immer. Für PNG sucht `engine/shot.mjs` der Reihe nach (oder fest mit `INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off`):

| Weg | Ergebnis | Bewertung |
|---|---|---|
| Chrome/Edge/Chromium, auch Playwright/Puppeteer-Download, `CHROME=<pfad>` | identisch zum Referenzbild | Standard; unter Linux als root mit `--no-sandbox`, immer `--disable-dev-shm-usage` |
| `rsvg-convert` (librsvg) | sehr nah, Schriften können abweichen | gut, falls installiert |
| Python mit `cairosvg` | ohne Filter: Glows hart statt weich | Notlösung, `note` im Ergebnis |
| keiner | nur SVG, Meldung mit Grund | Word, PowerPoint, Teams, Browser zeigen SVG direkt; PNG bei Bedarf in PowerPoint über „Als Grafik speichern“ |

Verworfen: ein eigener Rasterisierer in JavaScript (Filter, Verläufe, Clipping, Text und Schriften wären eine
eigene Grafik-Engine) und Pillow allein (kann kein SVG). `render --png auto` (Standard) liefert ohne Renderer das
SVG und meldet `png.skipped`; `--png on` macht es zum Fehler.

## Laufzeit-Abhängigkeiten (Audit)

**erforderlich** = für SVG und Stencils nötig · **optional** = nur PNG · **dev** = nur in der Entwicklung

| Abhängigkeit | Wo | Einstufung | Anmerkung |
|---|---|---|---|
| Node.js ≥ 18, ES-Module | alles | erforderlich | genutzt: `?.`, `??=`, `Array.at` (16.6), Top-Level-`await` in `stencil.mjs`; entwickelt mit Node 22 |
| `fs.readdirSync({ recursive })` (Node 18.17/20.1) | `tools/vssx.mjs` (Ordner-Suche) | war erforderlich | **ersetzt** durch eigenen `walk`, läuft ab Node 18.0 |
| dasselbe | `tools/snapshot.mjs` | dev | bleibt |
| `node:fs`, `node:path` | Engine, Werkzeuge | erforderlich | |
| `node:url` (`fileURLToPath`) | `scene.mjs`, `library.mjs` (Projektwurzel) | erforderlich | im Paket: Skill-Ordner |
| `node:zlib` (`inflateRawSync`, `deflateSync`) | `tools/zip.mjs`, `engine/emf.mjs` | erforderlich (Stencils) | Rendern ohne Stencils braucht es nicht |
| `node:crypto` (SHA-256) | `engine/files.mjs`, `tools/stencil.mjs` | erforderlich | Manifest, Katalog, Sidecars |
| `node:os` (`tmpdir`, `homedir`) | `engine/shot.mjs` | optional | Temp-Seite für den Browser |
| `node:child_process` | `engine/shot.mjs` (Browser, rsvg, Python) | optional | Fehler beim Start → nur SVG, kein Abbruch |
| dasselbe | `tools/examples.mjs`, `tools/build-skill.mjs --verify` | dev | startet `node` |
| `Atomics.wait` | `tools/stencil.mjs` (Warten auf Sperre) | erforderlich (extract) | Standard in Node |
| Chrome/Edge-Pfade (Windows, macOS, Linux, PATH, Playwright) | `engine/shot.mjs` | optional | `CHROME`, `PUPPETEER_EXECUTABLE_PATH`, `PLAYWRIGHT_BROWSERS_PATH`, `LOCALAPPDATA` |
| `rsvg-convert`, Python + `cairosvg` | `engine/shot.mjs` | optional | `RSVG_CONVERT`, `PYTHON` |
| Umgebungsvariablen `INFRA_DIAGRAMS_ASSET_LIBRARY`, `BRANDS_LOCAL`, `INFRA_DIAGRAMS_PNG`, `INFRA_DIAGRAMS_CHROME_NO_SANDBOX` (frühere Namen `ISO_ASSET_LIBRARY`, `ISO_PNG`, `ISO_CHROME_NO_SANDBOX` gelten weiter) | Engine | erforderlich nur wenn gesetzt | statt Variablen besser die Schalter `--lib`, `--brands-local`, `--png` |
| Projektwurzel aus der Modul-Lage, Ausgabe `<projekt>/out` | `render.mjs` | erforderlich | im Paket `./out` im Arbeitsordner, sonst `--out` |
| `"library"` relativ zur Projektwurzel | `library.mjs` | erforderlich | in Cowork `--lib` verwenden |
| Netzwerk | – | – | die Laufzeit nutzt kein Netzwerk |
| Windows-Pfade | `stencil.mjs`, `snapshot.mjs` | – | Backslashes werden zu `/` normalisiert, ZIP-Pfade über `path.posix` |
| Python 3 + Pillow + NumPy | `tools/asset.py`, `tools/gen/*.py` | dev | neue Markenbilder zuschneiden |
| Python + Pillow unter Windows | `tools/stencil_import.py` | dev/optional | Stapel-Import als PNG; erkennt umbenannte Stencils nicht, `stencil.mjs` ist der Weg |
| Review, Promote, Galerie, Board, Audience, Katalog | `tools/*.mjs` | dev | brauchen Chrome für PNG |

Kleine Portabilitätskorrekturen ohne Einfluss auf das SVG: eigener Ordner-`walk`, mehr Browser-Fundorte,
Linux-Container-Schalter, Zeitlimit für den Browser, Aufräumen des Temp-Ordners auch bei Fehlern, `render`
bricht ohne Browser nicht mehr ab. `node tools/snapshot.mjs` vorher/nachher: `diff -rq` leer.

## Offene Fragen und die Diagnose-Skill

`skills/cowork-diagnose/` (`SKILL.md` + `diagnose.mjs`, 2 Dateien, ≈ 26 KB) als zweite persönliche Skill nach
`/Documents/Cowork/skills/cowork-diagnose/` kopieren. In Cowork: einen Stencil (`.vssx` oder `.zip`) anhängen und
„Cowork-Diagnose ausführen“ sagen. Den JSON-Block der Antwort zurück ins Repository/Ticket kopieren.

| Offene Frage | Antwort im Bericht |
|---|---|
| Node-Version ≥ 18? ES-Module? | `checks.runtime.node`, `nodeOk` |
| `fs`, `path`, `zlib`, `child_process`, `os`, `url`, `crypto`, `worker_threads` | `checks.modules.available`, Funktionstests in `tests` (zlib-Roundtrip, Unterprozess, Worker) |
| Binärzugriff auf `.vssx` aus SharePoint | `checks.binaryRead`: Größe, SHA-256, ZIP-Einträge, Visio-Master, verschachtelte Stencils (Datei vorher anhängen/holen) |
| Schreiben im Arbeitsordner, Temp, Skill-Ordner | `checks.filesystem.*.writable`, freier Platz |
| größte schreibbare Datei | `checks.maxWrite` (`--max-mb`) |
| Chromium/Playwright oder anderer SVG→PNG-Weg | `checks.renderers` mit echtem Screenshot-Test, `pngBackend` |
| Laufzeit, RAM, Temp-Platz | `checks.performance` (RAM, Heap, cgroup), `--hold 120` für die Laufzeitgrenze |
| bleibt die Sandbox erhalten? | `checks.persistence.previousRun` beim zweiten Lauf |
| Netzwerk | `checks.network` (ein HEAD auf `www.microsoft.com`) |
| Dateien zurück nach SharePoint schreiben | nicht per Skript prüfbar (M365-Funktion des Agenten): den Agenten bitten, `cowork-diagnose.json` in einen SharePoint-Ordner hochzuladen |

**Plan B, falls Cowork keine Binärdateien in die Sandbox holt:** Stencils werden dann außerhalb umgewandelt (am
Rechner mit synchronisiertem SharePoint: `node tools/stencil.mjs extract …`), die Skill nutzt nur die Library. Die
ist reiner Text (SVG, JSON) und braucht keinen Binärzugriff.

## Nächste Schritte

1. `cowork-diagnose` in Cowork ausführen, einmal mit angehängtem Stencil (eigener oder lizenzierter, dessen Lizenz das erlaubt), einmal mit `--hold 120`, nach einer
   Stunde erneut (Persistenz). Bericht hier unter „Messwerte“ ergänzen.
2. Je nach Ergebnis: Node < 18 → Werte melden, Ziel-Version prüfen (Engine nutzt nichts über Node 16.6 hinaus außer
   `stencil.mjs`-Top-Level-`await`); kein Binärzugriff → Plan B; kein Browser → SVG liefern.
3. Zwei SharePoint-Ordner anlegen: A mit den Stencils (am besten einzeln als `.vssx`), B leer mit Schreibrecht.
   Einen Katalog vorab zu bauen ist nicht mehr nötig; der erste Aufruf richtet B ein (`init`).
4. `node tools/build-skill.mjs --verify` und `dist/skill/` nach `/Documents/Cowork/skills/infra-diagrams/` kopieren;
   einen Prompt aus `examples/` als Probe.
5. Zwei Agenten gleichzeitig ein neues Gerät holen lassen und `index.json` danach prüfen (`reindex` zeigt `ergänzt`).
6. In Cowork prüfen, in welcher Form der Agent eine Ordnerliste von SharePoint bekommt (Graph-`value`, Text) und ob
   er beim Hochladen „nicht ersetzen“ wählen kann; ggf. das Listen-Format in `tools/stencil-index.mjs` ergänzen.

## Messwerte

Noch keine Messung aus Cowork. Lokal geprüft: Windows 11, Node 22 (Paket, Diagnose, Chrome-PNG). Nicht geprüft:
Linux-Sandbox, Node 18/20, rsvg-convert und cairosvg (keiner installiert).
