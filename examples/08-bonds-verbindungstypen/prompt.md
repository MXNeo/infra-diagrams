# 08 · Bonds und Verbindungstypen

> Zeichne die Verkabelung zwischen Standort A und B: Firewalls über WAN, an beiden Standorten die Server per
> LACP mit zwei Leitungen angebunden, Storage per iSCSI ebenfalls doppelt. Die asynchrone Replikation nach B
> läuft durchs VPN und soll rot gestrichelt sein, Intervall 15 Minuten.

**Was es zeigt:** Verbindungstypen über `"type"` (lan, wan, san, replication …), ein eigener Typ unter
`"links"` mit Farbe, Strichmuster, Breite und Legendentext, und `"bond": 2` für parallele Kabel (LACP).
Die Legende listet jeden benutzten Typ einmal. Details: [docs/designs.md](../../docs/designs.md).

Ansicht: 2d
