# Prompt examples

Each folder contains the prompt you give the skill in plain language (`prompt.md`), the scene it produces
(`scene.json`) and the result (`render.png` for the internal audience, `render-extern.png` where the external
picture replaces logos with text). A folder with one scene per view (`iso.json`, `2d.json`, `rack.json` instead of
`scene.json`) gets `render-<name>.png` and `render-<name>-extern.png` per scene. Environment models (`*.model.json`)
are the source of the scenes next to them and are not rendered themselves.

| # | Example | View | Shows | Render |
|---|---|---|---|---|
| 01 | [Proxmox cluster with DR site](01-proxmox-dr-site/) | iso | fictitious customer scenario: zones, badges, beams, VPN tunnel, legend | yes |
| 02 | [Building with floors](02-floors/) | iso + levels | floors, riser, beams across several levels | yes |
| 03 | [Block diagram](03-block-diagram-2d/) | 2d | groups, device fronts, network nodes, line types | yes |
| 04 | [Rack layout](04-rack-view/) | rack | two racks, device library, status | yes |
| 05 | [Logos internal vs. external](05-logos-internal-external/) | iso | the same scene with and without vendor logos | yes |
| 06 | [Classic design](06-design-classic/) | 2d | `"design": "klassisch"` | yes |
| 07 | [Company palette](07-company-palette/) | iso | `"colors"`, `"components"` | yes |
| 08 | [Bonds and link types](08-bonds-link-types/) | 2d | `"type"`, `"links"`, `"bond": 2` | yes |
| 09 | [Device fronts from Visio stencils](09-stencils/) | 2d, iso, rack | `"asset": "lib:<vendor>/…"` from the asset library (only stencils whose licence allows conversion) | local only (stencil material) |
| 10 | [Metro storage cluster](10-metro-storage-cluster/) | iso, 2d, rack | two data centres and a quorum site, numbered data flows, base devices | yes |
| 11 | [Glow on request](11-glow-on-request/) | iso, 2d, rack | `"glow": "gold"` directly on the object, nothing else glows | yes |
| 12 | [Two mirrored sites](12-dual-site-mirror/) | iso, 2d | site template `"kind": "site"` (mirror), firewall on the perimeter, active-active as a relation arc (`arc`) | yes |
| 13 | [One environment model, all views](13-environment-model/) | 2d, iso, rack | one `two-site.model.json` → 2D, iso and one rack per site (`tools/model.mjs`), mirrored sites, editor and Visio export | yes |

Regenerate all images (needs Chrome or Edge):

```sh
node tools/examples.mjs                 # all
node tools/examples.mjs 04-rack-view    # a single one
node tools/examples.mjs --scale 2       # double pixel density
```

Scenes with keys of the design system (`design`, `colors`, `components`, `bond`) are skipped as long as
`docs/designs.md` is missing; `--force` renders them anyway (the keys are then ignored).
