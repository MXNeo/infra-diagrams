# 05 · Logos intern vs. extern

> Kleine Filiale: Firewall von Beispiel Networks am Internet, zwei Beispiel-Networks-Server übereinander und drei
> Arbeitsplätze. Ich brauche das Bild zweimal: einmal für unser internes Wiki mit Herstellerlogo und einmal für
> das Kundenangebot ohne Logo, für das wir keine Freigabe haben.

**Was es zeigt:** dieselbe Szene, zwei Ausgaben. „Beispiel Networks“ ist eine frei erfundene Demo-Marke; Logo und
Gerätefronten sind eigene Zeichnungen (`tools/gen/beispiel-networks.mjs`, eingetragen in `brands.json`).
`--audience intern` setzt die hinterlegten Logos und Gerätefronten ein (`render.png`), `--audience extern`
(Standard) nur für Marken mit `"extern": true`, sonst den Herstellernamen als Text und eine neutrale Gerätefront
(`render-extern.png`). Die Konsole listet jede Ersetzung. `"components"` setzt die Marke nur in dieser Szene auf
Firewall und Server.

Eigene Logos echter Hersteller kommen genauso hinein, aber nur lokal: Datei nach `assets/local/`, Eintrag in
`brands.local.json` (beides nicht versioniert), siehe [docs/logo-nutzung.md](../../docs/logo-nutzung.md).

Ansicht: iso · Nebeneinander: `node tools/audience.mjs examples/05-logos-intern-extern/scene.json`
