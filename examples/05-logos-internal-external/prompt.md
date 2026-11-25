# 05 · Logos internal vs. external

> Small branch office: an Example Networks firewall on the internet, two Example Networks servers stacked on top of
> each other and three workstations. I need the picture twice: once for our internal wiki with the vendor logo and
> once for the customer proposal without the logo, because we have no clearance for it.

**What it shows:** the same scene, two outputs. "Example Networks" is a fictitious demo brand; its logo and device
fronts are original drawings (`tools/gen/example-networks.mjs`, registered in `brands.json`). `--audience intern`
uses the registered logos and device fronts (`render.png`); `--audience extern` (default) only brands with
`"extern": true`, otherwise the vendor name as text and a neutral device front (`render-extern.png`). The console
lists every substitution. `"components"` sets the brand on the firewall and the servers for this scene only.

Your own logos of real vendors work the same way, but only locally: put the file in `assets/local/` and add an entry
to `brands.local.json` (both untracked), see [docs/logo-usage.md](../../docs/logo-usage.md).

View: iso · Side by side: `node tools/audience.mjs examples/05-logos-internal-external/scene.json`
