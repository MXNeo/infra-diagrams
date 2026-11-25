# 03 · Blockschaltbild (2D)

> Mach mir dieselbe Umgebung als flaches Blockdiagramm für die Doku: FortiGate-HA-Paar am Internet, LAN zum
> Proxmox-Cluster mit drei PowerEdge R760, SAN (Ceph 25G) zu den Knoten und zum Backup-Server, Offsite-Kopie
> nach S3 und ein separates Out-of-Band-Management für alles. Legende rechts unten.

**Was es zeigt:** `"view": "2d"`: Gruppen-Karten mit gestapelten Gerätefronten (neutrale Front mit Herstellername;
ein selbst hinterlegtes Frontbild nur intern bzw. bei freigegebener Marke), runde Netzknoten, Wolken, orthogonale Leitungen mit Typen (lan, san, wan, oob,
backup) und die Legende aus den benutzten Typen.

Ansicht: 2d · Rendern: `node engine/render.mjs examples/03-blockdiagramm-2d/scene.json --audience intern`
