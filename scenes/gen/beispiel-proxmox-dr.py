"""Example scene (fictitious Example Ltd): 3-node Proxmox/Ceph with a 4-stage backup, micro-segmented clients, SIEM and an air-gapped DR site.
python scenes/gen/beispiel-proxmox-dr.py  ->  scenes/beispiel-proxmox-dr-A.json, -B.json
                                             and examples/01-proxmox-dr-site/scene.json (variant A without "note")
"""
import json, os

HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, '..')
EXAMPLE = os.path.join(HERE, '..', '..', 'examples', '01-proxmox-dr-site', 'scene.json')
LABEL = {"size": 0.75, "color": "#ffffff", "opacity": 0.85}
SMALL = {"size": 0.5, "color": "#9FB3CC"}


def text(at, value, dir=(1, 0), **kw):
    return {"kind": "text", "at": list(at), "dir": list(dir), "value": value, **{**LABEL, **kw}}


def zone(x0, y0, x1, y1, label, edge=3, at=0.08, offset=0.9, size=1.2, sub=None, **kw):
    z = {"use": "zone", "poly": [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "fill": None, "stroke": "#ffffff",
         "width": 3, "dash": [16, 10],
         "label": [{"text": label, "edge": edge, "at": at, "offset": offset, "size": size, "color": "#ffffff",
                    "opacity": 0.9, "italic": True}]}
    if sub:
        z["label"].append({"text": sub, "edge": edge, "at": at, "offset": offset - (0.9 if offset < 0 else -0.9) * 1.3,
                           "size": 0.55, "color": "#9FB3CC"})
    z.update(kw)
    return z


def segment(x0, y0, w, d, n):
    return {"use": "zone", "poly": [[x0, y0], [x0 + w, y0], [x0 + w, y0 + d], [x0, y0 + d]], "fill": None,
            "stroke": "$cyan", "width": 2, "dash": [6, 6], "opacity": 0.8,
            "label": {"text": f"Segment {n}", "edge": 2, "at": 0.5, "offset": -0.6, "size": 0.45, "color": "$cyan"}}


def cluster(x, y, id_, label, label_dy=1.2, label_dx=4.5):
    """3 nodes stacked (1 U each), the top one carries the platform."""
    nodes = []
    for i in range(3):
        n = {"use": "server-1u", "at": [x, y, 0.8 * i]}
        if i == 0:
            n["id"] = id_
        if i == 2:
            n["id"] = f"{id_}-top"
            n["faces"] = {"top": {"brand": {"id": "proxmox", "text": {"size": 1.3}}}}
        nodes.append(n)
    return nodes + [text((x + label_dx, y + 7 + label_dy, 0), label)]


def storage(at, size, title, bays, top_fill="#4A515B"):
    """Storage/tape as a neutral box: graphite, bays at the front, title on top."""
    return {"kind": "box", "at": list(at), "size": list(size),
            "faces": {"top": {"fill": {"from": top_fill, "to": "#3A4049"},
                              "text": {"value": title, "size": 0.7, "fit": 0.8, "color": "#ffffff", "opacity": 0.85}},
                      "front": {"fill": {"from": "#333942", "to": "#262B32"}, "panel": {"bays": bays}},
                      "side": {"fill": {"from": "#20242A", "to": "#16191E"}}},
            "edges": {"color": "$cyan", "width": 1.4, "opacity": 0.7},
            "shadow": {"opacity": 0.25, "blur": 9, "spread": 0.2, "offset": [0.35, 0.35]}}


DISK_BAYS = {"rows": 2, "cols": 6, "x": 0.06, "w": 0.88, "y": 0.15, "h": 0.7, "color": "#15181C", "led": "#3CC98A"}
TAPE_BAYS = {"rows": 4, "cols": 2, "x": 0.08, "w": 0.4, "y": 0.1, "h": 0.8, "color": "#15181C", "led": "$cyan"}
SRV_BAYS = {"rows": 3, "cols": 4, "x": 0.08, "w": 0.84, "y": 0.12, "h": 0.76, "color": "#15181C", "led": "#3CC98A"}


def clients(xs, y):
    out = []
    for i, (x, kind) in enumerate(zip(xs, ["client-windows", "client-linux", "client-mac"])):
        out.append(segment(x - 1, y - 1, 4.2, 4.2, i + 1))
        out.append({"use": kind, "at": [x, y, 0],
                    "faces": {"top": {"text": {"value": "EDR", "size": 0.5, "color": "$cyan", "opacity": 0.9}}}})
    return out


def beam(path, label=None, colors=None, z=0.05, label_at=0.5, **kw):
    b = {"use": "beam", "path": path, "z": z, "label": {"text": label, "at": label_at} if label else []}
    if colors:
        b["colors"] = colors
    b.update(kw)
    return b


def badge(at, n, legend=None):
    b = {"use": "badge", "at": list(at), "n": str(n)}
    if legend:
        b["legend"] = legend
    return b


def airgap(a, b, label_at, dir):
    """two red bars across the replication path + lettering"""
    red = {"use": "line", "stroke": "#F04A4A", "width": 4}
    return [{**red, "path": a}, {**red, "path": b},
            text(label_at, "AIR GAP", dir=dir, size=0.9, color="#F04A4A", opacity=1, spacing=0.08)]


def WASABI(at):
    return {"kind": "box", "at": list(at), "size": [4, 4, 2.4],
            "faces": {"top": {"fill": {"from": "#4A515B", "to": "#3A4049"},
                              "brand": {"id": "wasabi", "text": {"size": 0.7, "fit": 0.8}}},
                      "front": {"fill": {"from": "#333942", "to": "#262B32"},
                                "text": {"value": "S3", "size": 0.9, "color": "$cyan", "opacity": 0.9}},
                      "side": {"fill": {"from": "#20242A", "to": "#16191E"}}},
            "edges": {"color": "$cyan", "width": 1.4, "opacity": 0.7},
            "shadow": {"opacity": 0.25, "blur": 9, "spread": 0.2, "offset": [0.35, 0.35]}}


def brands(*names):
    """Vendor brands named explicitly: the base devices are neutral, here Dell servers and a FortiGate."""
    ids = {"server-1u": "dell", "firewall": "fortinet"}
    return {n: {"faces": {"top": {"brand": {"id": ids[n]}}, "front": {"brand": {"id": ids[n]}}}} for n in names}


def SIEM(at):
    return storage(at, (3, 3, 3), "SIEM", {"rows": 3, "cols": 1, "x": 0.2, "w": 0.6, "y": 0.15, "h": 0.7,
                                           "color": "#15181C", "led": "#8E6CF0"}, top_fill="#5A4C7A")


# English legend: title and tag state texts (defaults of the legend component are German)
LEGEND = {"title": "LEGEND", "states": {"active": "Active", "passive": "Standby"}}


# ---------- A: backups branch upwards, DR site bottom right ----------
def scene_a():
    n = [{"use": "glow", "under": "pve", "tone": "orange"},
         zone(0, 0, 31, 24, "Main site"),
         zone(17, -19, 29, -9, "Service provider data centre", edge=0, at=0.5, offset=-1.0, size=0.8,
              sub="Offsite backup · SIEM as a Service"),
         zone(7, -22, 16.5, -14.5, "Wasabi Cloud", edge=2, at=0.8, offset=-1.0, size=0.8),
         zone(40, 0, 62, 20, "DR site", edge=1, at=0.5, offset=-1.2, sub="Same infrastructure · air-gapped · no staff on site")]
    n += cluster(3, 3, "pve", "3-node Proxmox cluster · HCI with Ceph")
    # backup chain: disk and tape on a platform on site, offsite to the service provider, S3 to Wasabi.
    # beams onto the platform and down from it get height points (ramps at the edge).
    P = 0.6
    n += [{"use": "platform", "id": "backup", "at": [16, 3, 0], "size": [14.8, 6, P], "title": "BACKUP"},
          {**storage((17, 4, 0), (5, 4, 1.6), "Backup disk", DISK_BAYS), "on": "backup"},
          {**storage((26, 4, 0), (4, 4, 2.8), "Tape", TAPE_BAYS), "on": "backup"},
          storage((18.5, -15, 0), (4, 4, 2.4), "Offsite", SRV_BAYS),
          WASABI((11, -20.5, 0)),
          beam([[12, 7, 0], [14.8, 7, 0], [16.3, 7, P], [17, 7, P]]), badge((14, 7, 1.4), 1, "Backup to Disk"),
          {**beam([[22, 6], [26, 6]]), "on": "backup"}, badge((22.9, 6, 2.0), 2, "Backup to Tape"),
          beam([[20.5, 4, P], [20.5, 3.3, P], [20.5, 1.8, 0], [20.5, -11, 0]], "Offsite", label_at=0.65, legend=False), badge((20.5, -3, 1.4), 3, "Offsite backup to service provider"),
          beam([[17, 4.5, P], [16.3, 4.5, P], [15, 4.5, 0], [14, 4.5, 0], [14, -16.5, 0]], "S3", label_at=0.75, legend=False), badge((14, -4, 1.4), 4, "S3 backup to Wasabi")]
    # FortiGate as the central gateway with internet access; logs run around the outside to the provider's SIEM
    n += [{"use": "firewall", "id": "fw", "at": [19, 13, 0]},
          {"use": "tag", "for": "fw", "title": "FG-01", "sub": "Gateway · micro-segmentation", "status": "active", "size": 0.55},
          {"use": "line", "path": [[12, 9.6], [21, 9.6], [21, 13]], "width": 2.5},
          {"use": "cloud", "at": [23.5, 29.5], "title": "INTERNET"},
          beam([[23.5, 17.2], [23.5, 28.4]])]
    n += clients([3, 9, 15], 16)
    for x in (4.1, 10.1, 16.1):
        n.append({"use": "line", "path": [[x, 18.2], [x, 21.2]], "width": 2.5})
    n += [{"use": "line", "path": [[4.1, 21.2], [19.6, 21.2], [19.6, 17.2]], "width": 2.5},
          SIEM((23.5, -15, 0)),
          beam([[24, 13], [24, 12.2], [32.5, 12.2], [32.5, -13.5], [26.6, -13.5]], "Log · EDR + Firewall",
               colors=["$navy", "#8E6CF0"], label_at=0.5, legend="Logs to SIEM (EDR + firewall)")]
    n += [{"use": "tag", "for": "pve-top", "title": "PVE-01 … 03", "sub": "Proxmox VE · Ceph", "status": "active", "size": 0.55}]
    # DR site: FortiGate as VPN endpoint, the same infrastructure behind it on standby
    n += [{"use": "firewall", "id": "fw-dr", "at": [42, 13, 0]},
          {"use": "tag", "for": "fw-dr", "title": "FG-DR", "sub": "VPN endpoint · standby", "status": "passive", "size": 0.55},
          {"use": "line", "path": [[46.5, 13], [46.5, 9]], "width": 2.5}]
    n += cluster(45, 2, "dr", "Restart on demand", label_dy=1.2, label_dx=11)
    n += [storage((56, 3, 0), (4, 4, 1.6), "Backup disk", DISK_BAYS),
          {"use": "tag", "for": "dr-top", "title": "PVE-DR", "sub": "Standby", "status": "passive", "size": 0.55}]
    # site-to-site VPN between the FortiGates as a tunnel that carries replication and backup sync
    n += [{"use": "line", "path": [[19.8, 9.1], [19.8, 13]], "width": 2.5},
          {"use": "line", "path": [[54, 5], [56, 5]], "width": 2.5},
          beam([[24.6, 14.4], [42, 14.4]], "Replication", colors=["$navy", "#8E6CF0"], label_at=0.09, legend="Asynchronous replication"),
          beam([[24.6, 15.6], [42, 15.6]], "Backup sync", label_at=0.09, legend="Backup sync to DR site"),
          {"use": "tunnel", "from": [28.8, 15], "to": [39, 15], "r": 1.0,
           "label": {"text": "Site-to-Site VPN", "at": 0.35, "size": 0.6}}]
    n += airgap([[34.4, 13], [34.4, 17]], [[36.6, 13], [36.6, 17]], (35.5, 18.8, 0), (0, -1))
    legend = {**LEGEND, "items": [{"swatch": "line", "color": "#ffffff", "text": "Network (LAN)"},
                                  {"swatch": "line", "color": "#F04A4A", "text": "Air gap · open for replication only"}]}
    return {"note": "Variant A: FortiGate as gateway, site-to-site VPN to the DR site, SIEM at the service provider", "legend": legend,
            "components": brands("server-1u", "firewall"), "nodes": n}


# ---------- B: backup as a straight chain 1-4, DR site top right ----------
def scene_b():
    n = [{"use": "glow", "under": "pve", "tone": "orange"},
         zone(0, 0, 30, 22, "Main site"),
         zone(33, 2, 40, 10, "Data centre", edge=2, at=0.5, offset=-1.0, size=0.8),
         zone(44, 2, 51, 10, "Wasabi Cloud", edge=2, at=0.5, offset=-1.0, size=0.8),
         zone(0, -27, 24, -12, "DR site", edge=3, at=0.5, offset=-1.2, sub="Same infrastructure · air-gapped · no staff on site")]
    n += cluster(3, 3, "pve", "3-node Proxmox cluster · HCI with Ceph")
    n += [storage((15, 4, 0), (5, 4, 1.6), "Backup disk", DISK_BAYS),
          storage((23.5, 4, 0), (4, 4, 2.8), "Tape", TAPE_BAYS),
          storage((34.5, 4, 0), (4, 4, 2.4), "Offsite", SRV_BAYS),
          WASABI((45.5, 4, 0)),
          beam([[12, 6], [15, 6]]), badge((13.5, 6, 1.4), 1),
          beam([[20, 6], [23.5, 6]]), badge((21.7, 6, 1.4), 2),
          beam([[27.5, 6], [34.5, 6]], "Offsite"), badge((31, 6, 1.4), 3),
          beam([[38.5, 6], [45.5, 6]], "S3"), badge((42, 6, 1.4), 4)]
    n += clients([3, 9, 15], 15)
    n += [segment(20, 14, 5, 5, 4), SIEM((21, 15, 0))]
    for x in (4.1, 10.1, 16.1):
        n.append({"use": "line", "path": [[x, 17.2], [x, 20.6]], "width": 2.5})
    n += [beam([[4.1, 20.6], [22.5, 20.6], [22.5, 18.2]], "Log", colors=["$navy", "#8E6CF0"]),
          {"use": "line", "path": [[10.1, 14], [10.1, 10]], "width": 2.5}]
    n += cluster(5, -25, "dr", "Restart on demand", label_dy=1.0, label_dx=8.5)
    n += [storage((17.5, -24, 0), (4, 4, 1.6), "Backup disk", DISK_BAYS)]
    # replication leaves the cluster to the back and runs straight to the DR site
    n += [beam([[7.5, 3], [7.5, -4]], "async replication", colors=["$navy", "#8E6CF0"], label_at=0.82),
          beam([[7.5, -8.5], [7.5, -17.7]], colors=["#8E6CF0", "#8E6CF0"])]
    n += airgap([[5.5, -4.9], [9.5, -4.9]], [[5.5, -7.6], [9.5, -7.6]], (10.3, -6.25, 0), (1, 0))
    return {"note": "Variant B: backup as a straight chain 1-4, DR site top right", "components": brands("server-1u"), "nodes": n}


for name, fn in (("A", scene_a), ("B", scene_b)):
    with open(os.path.join(ROOT, f"beispiel-proxmox-dr-{name}.json"), "w", encoding="utf8") as f:
        json.dump(fn(), f, ensure_ascii=False, indent=1)
# the README hero image: example 01 is variant A without its working note
with open(EXAMPLE, "w", encoding="utf8") as f:
    json.dump({k: v for k, v in scene_a().items() if k != "note"}, f, ensure_ascii=False, indent=1)
    f.write("\n")
print("ok")
