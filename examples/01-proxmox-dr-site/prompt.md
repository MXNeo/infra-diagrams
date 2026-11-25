# 01 · Proxmox-Cluster mit DR-Site (isometrisch)

> Zeichne mir die Zielarchitektur für die Beispiel GmbH: Hauptstandort mit 3-Node-Proxmox-Cluster (HCI mit Ceph),
> FortiGate als Gateway mit Mikrosegmentierung, drei Client-Segmente mit EDR (Windows, Linux, macOS).
> Backup läuft zuerst auf eine Backup-Disk, dann auf Tape, offsite zum Dienstleister und als S3-Kopie zu Wasabi.
> Logs von EDR und Firewall gehen ins SIEM des Dienstleisters (SIEM as a Service). Dazu eine DR-Site mit gleicher Infrastruktur,
> air-gapped, nur über Site-to-Site-VPN zur Replikation erreichbar. Nummerierte Backup-Wege und eine Legende bitte.

**Was es zeigt:** ein vollständiges, fiktives Kundenszenario (Beispiel GmbH) in voller Breite: Zonen, Plattform, Glow unter dem Hauptelement,
nummerierte Badges, Strahlen mit Kreuzungsbrücke, VPN-Tunnel, Wolke, Schilder mit Status und die automatisch
befüllte Legende. Server und Firewalls sind herstellerneutral; die Szene nennt die Marken selbst (`"components"`:
Server von Dell, FortiGate). Ohne eigene Bilder erscheinen die Herstellernamen als Text auf neutralen Fronten. Wer
Logos lokal hinterlegt (`brands.local.json` + `assets/local/`, siehe [docs/logo-nutzung.md](../../docs/logo-nutzung.md)),
sieht sie mit `--audience intern` (`render.png`); extern bleibt es beim Text, solange die Marke nicht freigegeben
ist (`render-extern.png`, nur wenn es sich von `render.png` unterscheidet).

Ansicht: iso · Rendern: `node engine/render.mjs examples/01-proxmox-dr-site/scene.json --audience intern`
