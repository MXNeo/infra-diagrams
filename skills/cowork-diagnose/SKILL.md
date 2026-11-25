---
name: cowork-diagnose
description: Prüft die Ausführungsumgebung dieser Skill-Sandbox (Node.js-Version, Module, Schreibrechte, große Dateien, Lesen einer angehängten .vssx/.zip, Speicher, Browser/Python für PNG, Netzwerk, Persistenz) und gibt einen Bericht als Text und JSON aus. Verwenden, wenn der Nutzer "Cowork-Diagnose", "Laufzeit prüfen" oder "Sandbox testen" sagt.
---

# cowork-diagnose

Ein Skript, keine Abhängigkeiten: `diagnose.mjs`. Es ändert nichts außer Testdateien in Temp-Ordnern (werden
gelöscht), je einer kleinen Markierungsdatei `.cowork-diagnose-marker.json` im Home- und Temp-Ordner (für den
Persistenztest) und dem Bericht `cowork-diagnose.json` im Arbeitsordner.

## Ablauf

1. Hat der Nutzer eine Datei angehängt (z. B. einen Visio-Stencil `.vssx` oder eine `.zip`), sie mit den
   Dateifunktionen in den Arbeitsordner holen und den Pfad merken.
2. Ausführen (Arbeitsordner = aktueller Ordner):
   ```sh
   node diagnose.mjs --file <pfad-der-angehängten-datei>
   ```
   Ohne Anhang: `node diagnose.mjs` (sucht `.vssx`/`.zip` nur im Arbeitsordner und in typischen Upload-Ordnern).
   Optionen: `--max-mb 256` (Schreibtest bis 256 MB, Standard 64), `--hold 120` (prüft, ob ein 2-Minuten-Lauf
   überlebt), `--no-net` (kein Netzwerktest), `--no-browser` (kein Screenshot-Test), `--work <ordner>`
   (zusätzlich prüfen, ob dieser Ordner beschreibbar ist), `--redact` (Home-Ordner als `~`, Benutzernamen in
   Pfaden als `<user>`).
3. Dem Nutzer den Textteil zeigen und den Block zwischen `----- BEGIN COWORK-DIAGNOSE JSON -----` und
   `----- END COWORK-DIAGNOSE JSON -----` **vollständig und unverändert** ausgeben, damit er ihn zurückkopieren
   kann. Wenn möglich zusätzlich `cowork-diagnose.json` als Datei bereitstellen (OneDrive/SharePoint).

   **Datenschutz:** Der Bericht enthält Benutzernamen und Pfade (Arbeitsordner, `HOME`, `USERPROFILE`, `PATH`,
   Temp-Ordner). Den Nutzer darauf hinweisen: vor dem Veröffentlichen (Issue, Forum, Chat mit Dritten) diese Angaben
   unkenntlich machen oder den Bericht mit `node diagnose.mjs --redact …` neu erzeugen. `"redacted"` im JSON zeigt,
   ob das geschehen ist.
4. Läuft `node` gar nicht: das melden, zusätzlich `node --version`, `python3 --version` und `uname -a` (bzw.
   `ver`) ausführen und die Ausgaben zeigen.
5. Den Lauf nach etwa einer Stunde in einer neuen Unterhaltung wiederholen: `persistence.previousRun` zeigt, ob
   Dateien der Sandbox erhalten bleiben.

## Was geprüft wird

| Bereich | Prüfung |
|---|---|
| runtime | Node-Version (≥ 18 nötig), Plattform, root, Arbeitsordner, Namen der Umgebungsvariablen (keine Werte außer Pfaden) |
| modules | fs, path, zlib, child_process, os, url, crypto, worker_threads, https; zlib-Roundtrip, Unterprozess, Worker |
| filesystem / maxWrite | Temp, Arbeitsordner, Home, Skill-Ordner beschreibbar, freier Platz, große Datei schreiben |
| binaryRead | Datei binär lesen, SHA-256, ZIP-Einträge, Visio-Master, verschachtelte `.vssx` in `.zip` |
| performance | SHA-256, JSON, zlib; RAM, Heap-Grenze, CPUs, cgroup-Grenzen |
| renderers | Chrome/Edge/Chromium/Playwright (mit Screenshot-Test), rsvg-convert, Inkscape, ImageMagick, Python mit Pillow/cairosvg |
| network | ein HEAD-Request an `https://www.microsoft.com/` (8 s Zeitlimit), Fehler werden nur gemeldet |
| persistence | Markierung eines früheren Laufs gefunden? |

Jede Prüfung läuft für sich; schlägt eine fehl, steht der Fehler im Bericht und die übrigen laufen weiter.
