# 10 · Metro-Storage-Cluster über zwei Rechenzentren (iso, 2d, rack)

> Zeichne mir einen Metro-Storage-Cluster: zwei Rechenzentren, RZ 1 links und RZ 2 rechts, dazu ein dritter
> Mini-Standort. Das Storage ist ein synchroner Cluster, ein Knoten in RZ 1, der andere in RZ 2, und am dritten
> Standort steht das Quorum-Device (Witness), das mit beiden verbunden ist. Links ein vSphere-Cluster mit 3 ESXi-Hosts,
> rechts genauso, nimm die Dell-Server. Die Hosts hängen am Frontend-Netz, das beide Standorte über die Firewalls
> verbindet (je Standort eine Firewall, die Strecke zwischen den Standorten läuft über die Firewalls / WAN).
> Backup mit Veeam: jeder Standort sichert auf Disk auf einen normalen Backup-Server, den nennen wir NAS-Workload.
> RZ 2 hat zusätzlich eine Tape-Library. Die lagert den eigenen Standort aus und auch die Backups von RZ 1, das geht,
> weil die Backups jedes Standorts mit Veeam Backup Copy auf den anderen Standort repliziert werden: nur geänderte
> Blöcke, nachts über die WAN-Strecke. Wöchentlich ein Tape-Out aller Backup-Daten, nur in RZ 2.
> Bitte die Datenflüsse deutlich zeigen, mit Nummern und Legende, einmal isometrisch, als Blockschaltbild und als Racks.

**Was es zeigt:** dieselbe Umgebung in allen drei Ansichten. Nummerierte Flüsse (Iso: Badges und Legende, 2D:
Beschriftung an der Leitung, Farben aus den Verbindungstypen): **1** synchrone Replikation zwischen den
Storage-Knoten, **2** Quorum-Verbindungen vom Witness zu beiden Knoten, **3** Backup to Disk am eigenen Standort,
**4/5** Backup-Kopie nachts RZ 1 → RZ 2 und RZ 2 → RZ 1 durch Firewalls und WAN, **6** wöchentlicher Tape-Out in RZ 2.
Frontend-Netz und WAN-Strecke laufen über die Firewalls. Das Rack-Bild zeigt die Belegung je Standort
(RZ 2 mit Tape-Library, Wandschrank am Quorum-Standort).

| Datei | Ansicht | Bild |
|---|---|---|
| `iso.json` | iso | `render-iso.png`, `render-iso-extern.png` |
| `2d.json` | 2d | `render-2d.png`, `render-2d-extern.png` |
| `rack.json` | rack | `render-rack.png`, `render-rack-extern.png` |

Die Szenen benutzen die Basisgeräte (`storage-2u`, `backup-server`, `tape-library`, `switch-1u`, `ups-2u`) im freigegebenen Stil „detailliert“.

Erzeugt mit `node scenes/gen/beispiel-metro.mjs`. Ansicht: iso, 2d, rack
