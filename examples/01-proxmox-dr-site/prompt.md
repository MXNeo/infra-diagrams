# 01 · Proxmox cluster with DR site (isometric)

> Draw the target architecture for Example Ltd: a main site with a 3-node Proxmox cluster (HCI with Ceph),
> a FortiGate as the gateway with micro-segmentation, and three client segments with EDR (Windows, Linux, macOS).
> Backups go to a backup disk first, then to tape, offsite to the service provider and as an S3 copy to Wasabi.
> Logs from the EDR and the firewall go to the provider's SIEM (SIEM as a service). Add a DR site with the same
> infrastructure, air-gapped, reachable only through a site-to-site VPN for replication. Please number the backup
> paths and add a legend.

**What it shows:** a complete, fictitious customer scenario (Example Ltd) at full width: zones, a platform, a glow
under the main element, numbered badges, beams with a crossing bridge, a VPN tunnel, a cloud, tags with status and
the automatically filled legend. Servers and firewalls are vendor-neutral; the scene names the brands itself
(`"components"`: Dell servers, FortiGate). Without your own images the vendor names appear as text on neutral
fronts. If you add logos locally (`brands.local.json` + `assets/local/`, see
[docs/logo-usage.md](../../docs/logo-usage.md)), you see them with `--audience intern` (`render.png`); the external
picture keeps the text as long as the brand is not cleared (`render-extern.png`, only when it differs from
`render.png`).

View: iso · Render: `node engine/render.mjs examples/01-proxmox-dr-site/scene.json --audience intern`
