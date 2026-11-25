# 02 · Gebäude mit Stockwerken (iso + Ebenen)

> Ich brauche ein Bild vom Standortnetz über drei Etagen: im EG Technik mit Core-Firewall und zwei Servern im
> Serverraum, im 1. OG das Büro mit zwei Arbeitsplätzen (Windows, Mac), im 2. OG Open Space mit drei Clients.
> Die Etagen hängen über eine Steigtrasse am Core, die beiden Uplinks bitte farblich unterscheiden.

**Was es zeigt:** gestapelte Ebenen (`level`) mit Namensschild, Inhalte mit `"on"` auf der jeweiligen Decke,
eine Steigtrasse (`riser`), durch die Strahlen senkrecht von Etage zu Etage laufen, und Schilder pro Gerät.

Ansicht: iso mit Ebenen · Rendern: `node engine/render.mjs examples/02-stockwerke/scene.json --audience intern`
