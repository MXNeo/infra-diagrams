# Logo-Nutzung in Diagrammen und Unterlagen

Leitfaden, wie man die Nutzung von Herstellerlogos und Gerätebildern prüft und lokal hinterlegt (`brands.local.json`).
Keine Rechtsberatung. Maßgeblich sind immer die aktuellen Richtlinien des jeweiligen Herstellers und die
Verträge des eigenen Unternehmens; im Zweifel schriftlich beim Hersteller anfragen.

## Grundsatz in der Library

- Logos und Gerätebilder sind nicht Teil der Bibliothek: jede Nutzerin und jeder Nutzer bringt sie selbst mit
  (Datei unter `assets/local/`, Eintrag in `brands.local.json`, beides nicht versioniert). Die Komponenten sind
  herstellerneutral; eine Marke erscheint nur, wo eine Szene sie ausdrücklich setzt, ohne eigenes Bild als Text.
- `brands.json` ist die öffentliche, neutrale Fassung: Name, Kategorie, Bildrollen (`assets`, öffentlich leer), ein
  allgemeiner Hinweis in `status` und `"extern": false` für jede Marke. Die Library trifft keine Aussage darüber, wer
  welches Logo nutzen darf.
- Audience `extern` (Standard) zeigt Logos nur für Marken mit `"extern": true`, sonst den Herstellernamen als Text.
  Mit der öffentlichen `brands.json` ist das jede Marke: Bilder für Angebote und Veröffentlichungen enthalten
  ohne eigene Freigabe keine Herstellerlogos.
- Audience `intern` zeigt alle hinterlegten Logos, gedacht für interne Unterlagen.
- Eigene Freigaben trägt jedes Unternehmen in seine private `brands.local.json` ein (siehe unten), nie in
  die öffentliche `brands.json`.

## Eine Marke prüfen

1. **Richtlinie finden.** Übliche Fundorte: „Trademark Guidelines“, „Brand Guidelines“, „Logo Use“, Media-Kit
   oder Presse-Bereich der Website, Portal für Vertragskunden. Ist nichts veröffentlicht, beim Hersteller
   (Marketing, Rechtsabteilung) anfragen.
2. **Wer darf?** Typische Abstufungen:
   - sachliche Bezugnahme auf die Wortmarke für alle (z. B. „kompatibel mit …“),
   - Logo nur mit gültigem Vertrag oder nur ein eigenes Programm-/Mitglieds-Logo statt des Herstellerlogos,
   - Logo nur auf Antrag bzw. mit schriftlicher Zustimmung,
   - Logo gar nicht ohne Lizenz.
3. **Was genau?** Wortmarke, Bildmarke, Programm-Badge und Gerätefoto getrennt betrachten. Ein Programm-Badge ist
   nicht das Herstellerlogo; Gerätefotos haben eigene Bildrechte (Pressefotos, Nutzungsbedingungen der Quelle).
4. **Wie?** Vorgaben zu Unverändertheit, Schutzraum, Mindestgröße, Farben und Hintergrund. Die Engine legt Logos
   per Perspektive auf Flächen (isometrische Ansicht); ob das als Veränderung gilt, beim Hersteller klären.
5. **In welchem Kontext?** Keine Empfehlung oder Zusammenarbeit andeuten, die es nicht gibt; Herstellerlogo nicht
   prominenter als die eigene Marke; ®/™ und Markenhinweise wie gefordert.
6. **Nachweis ablegen.** Freigabe oder Vertragsstelle außerhalb des Repos dokumentieren und in
   `brands.local.json` im `status` vermerken (wer, wann geprüft, wo der Nachweis liegt).

| Ergebnis der Prüfung | Eintrag in `brands.local.json` |
|---|---|
| Logo-Nutzung nach außen für das eigene Unternehmen geklärt (Vertrag, schriftliche Freigabe) | `"extern": true`, Notiz in `status` |
| Nur ein eigenes Programm-/Mitglieds-Logo erlaubt | eigenes Logo als zusätzliches Asset (z. B. Rolle `mark`), `"extern": true` nur, wenn genau dieses Logo verwendet wird |
| Unklar oder nicht erlaubt | nichts eintragen: extern bleibt Text |
| Nur sachliche Nennung erlaubt | nichts eintragen: extern zeigt ohnehin den Namen als Text |

## Eigene Freigaben: brands.local.json

`brands.local.json` liegt neben `brands.json`, steht in `.gitignore` und wird nie committet. Beim Laden der Marken
(`engine/scene.mjs`, `brands()`) wird sie rekursiv über `brands.json` gelegt: Objekte werden zusammengeführt,
Werte und Listen ersetzt. So lassen sich, ohne die öffentliche Datei anzufassen,

- Marken freigeben (`"extern": true`),
- eigene Status-Notizen hinterlegen,
- zusätzliche oder andere Assets eintragen (z. B. ein eigenes Programm-Logo); private Bilddateien gehören nach
  `assets/local/` (ebenfalls in `.gitignore`),
- neue Marken ergänzen, die `brands.json` nicht kennt.

Einrichten:

```sh
cp brands.local.example.json brands.local.json   # dann anpassen
```

Beispiel mit einem frei erfundenen Hersteller (siehe [brands.local.example.json](../brands.local.example.json)):

```json
{
  "beispiel-hersteller": { "name": "Beispiel-Hersteller", "extern": true,
                           "status": "Erfundenes Beispiel: Freigabe von <wer> am <Datum>, Nachweis unter <Ablageort>",
                           "assets": { "mark": "assets/local/beispiel-hersteller-logo.png" } }
}
```

Steuerung über die Umgebungsvariable `BRANDS_LOCAL`:

- nicht gesetzt: `brands.local.json` im Projektordner wird benutzt, falls vorhanden,
- `BRANDS_LOCAL=<datei>`: eine andere Override-Datei (z. B. je Mandant oder aus einem privaten Ablageort),
- `BRANDS_LOCAL=off`: keine Override-Datei, nur die öffentliche `brands.json`.

`tools/examples.mjs`, `tools/catalog.mjs` und `tools/snapshot.mjs` setzen `BRANDS_LOCAL=off`, solange die Variable
nicht ausdrücklich gesetzt ist: Committete Bilder und Regressionsvergleiche hängen so nie von privaten Freigaben ab.
`engine/render.mjs`, `tools/audience.mjs` und die übrigen Werkzeuge benutzen die lokale Datei. Ein Schlüssel
`"brands"` in einer Szene wird wie bisher zuletzt darübergelegt.

## Regeln für die Library

1. Herstellerlogos nach außen nur, wenn das eigene Unternehmen die Nutzung geklärt hat, eingetragen in
   `brands.local.json`. Sonst Text.
2. Logos nie verändern: kein Umfärben, Verzerren oder Freistellen gegen die Vorgaben.
3. Logo nie größer oder prominenter als die eigene Marke.
4. Keine Andeutung, dass ein Hersteller das eigene Unternehmen oder die Lösung empfiehlt, wenn das nicht stimmt.
5. Logo-Dateien werden nur über `brands.json` bzw. `brands.local.json` eingebunden, nie direkt in Komponenten.

## Wo die Hersteller ihre Regeln veröffentlichen

Startpunkte für die Prüfung einiger Marken aus `brands.json` (öffentliche Marken- und Logo-Richtlinien; Seiten
ändern sich, vor Verwendung prüfen). Für die übrigen Marken ist hier nichts verlinkt: auf der Website des
Herstellers nach den Fundorten oben suchen oder beim Hersteller anfragen.

- Fortinet: https://www.fortinet.com/contact/marks
- Proxmox: https://proxmox.com/en/about/media-kit
- Ceph: https://ceph.io/en/logos, https://www.ceph.io/en/trademarks/
- Microsoft / Windows: https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/Windows_trademark_guidelines_2025.pdf
- Apple / macOS: https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html
- Linux / Tux: https://www.linuxfoundation.org/legal/the-linux-mark
