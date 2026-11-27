# 20 · A complete start prompt

A prompt that uses most of what the skill can do in one go: the user's own Visio stencils and a shared device library,
an environment model, the classic design in company colours, labels and numbered steps, a 3D picture with emphasis,
the editable whiteboard page and a Visio file. Replace the three placeholders in angle brackets.

> You have the infra-diagrams skill. We want to build an infrastructure diagram together.
>
> **Folders**
> - Our Visio stencils (read-only, the licence allows internal diagrams): `<STENCIL FOLDER>` (for example
>   `D:\Visio\Stencils` or the SharePoint stencil library synced with OneDrive).
> - Your working folder: `<WORKSPACE FOLDER>`. Build your own device library there: catalogue the stencils once,
>   then extract only the device fronts this diagram needs. Keep the journal and the shared knowledge files as the
>   skill describes.
>
> **What we want to build** (deliberately small)
> - **Site A, primary data centre:** a firewall, a core switch, a cluster of three hypervisor hosts, an all-flash
>   storage system and a backup server. On the cluster run four VMs: DC-01, FILE-01, SQL-01 and APP-01 (highlight
>   SQL-01, it is the critical one).
> - **Site B, secondary data centre in another building:** a firewall and an off-site backup target (immutable,
>   30 days). Nothing else goes there.
> - The two firewalls are connected by a site-to-site VPN. Every night the backup server in site A copies to the
>   off-site target in site B through the VPN. Both sites have internet access.
> - One 42U rack per site.
>
> **Look**
> - The classic design, not hypermodern.
> - Our company colours: main colour red `#C8102E`, dark red `#8A0B1F`, light red `#F9E3E6`; grey-blue `#5B6B7F`
>   for secondary text and `#44546A` for outlines.
>
> **Labels**
> - Name plates for the sites: "Site A · Primary" and "Site B · Secondary".
> - Numbered steps for the backup path with a legend: 1 backup to disk, 2 nightly copy over the VPN, 3 immutable
>   retention for 30 days.
> - A lock icon on the VPN ("encrypted, IPsec") and the cluster marked as active.
> - Short device labels with a second line (role or model), English.
>
> **3D picture**
> - The cluster is the key element (hero).
> - The backup path as a wide beam with the step numbers; an air-gap mark in front of the off-site target.
> - The legend in the freest corner.
>
> **Outputs**
> - One editable HTML file (the whiteboard) with 2D, 3D and the racks, for internal use with our stencil library,
>   so I can fine-tune it and swap device fronts myself.
> - A Visio file of the 2D diagram and the racks (the 3D page may come along as a drawing).
> - PNG renders of all three views for the documentation, external version without vendor fronts.
>
> Before you render, tell me in one line what a view leaves out. If something is unclear, ask me first. If I have
> questions about the skill, answer them. At the end give me the list of files and two sentences on how I open the
> whiteboard with my stencil folder.

## What it exercises

| Asked for | Skill feature |
|---|---|
| Stencil folder + working folder with own library | workspace `init` (folder A stencils, folder B workspace), `stencil catalog`, `stencil extract`, `library/`, `knowledge/` journal |
| Sites, cluster, VMs, racks, VPN, backup copy | environment model (`model`): sites, devices with `count`, `vm` docked to the cluster, `site.racks`, links by type |
| Classic design, company colours | `"design": "classic"`, `"colors"` (`accent`, `accentStrong`, `accentSoft`, `textMuted`, `edge`) |
| Name plates, steps, lock icon, active state | `annotations.shared` (`plate`, `marker` with legend rows, `icon`), tag `status` |
| Hero, beam with steps, air gap, legend corner | 3D layer: `layout.iso` `hero`, `layout.isoLinks` `style: "beam"` + `step`, `decorations.iso` `airgap`, `layout.isoStyle.legend: "auto"` |
| Editable HTML with stencil library | `editor <model> --whiteboard --audience intern --workspace <B>` (library fronts from the workspace) |
| Visio file | `vsdx export` (2D and racks native, iso as polygons) |
| PNGs without vendor fronts | `render … --audience extern` |
| Say what is left out | `leftOut` in the `model` result |

## What happened (test run, 2026-11-26)

The prompt was run as written by an agent that had only the built skill bundle (`node tools/build-skill.mjs` →
`dist/skill`), with a stencil folder and a workspace folder under the git-ignored `out/` (one vendor stencil file the
licence allows for internal diagrams). Files here: the environment model `full-start.model.json`, the generated scenes
`2d.json`, `iso.json`, `racks.json`, their PNG renders (vendor-neutral, identical for both audiences) and two
screenshots of the whiteboard page built with `--audience extern`.

1. **Setup:** `check`, then `init --workspace <WORKSPACE> --stencils <STENCIL FOLDER>` (the folder catalogued as
   `pending`), `stencil index` (master list), `stencil search "<model> front"`.
2. **One question:** the prompt names no server model and the folder holds only one vendor's rack servers, so the agent
   asked whether the three hosts should show that vendor's front in the internal page. Assumed answer: yes, for the
   internal whiteboard only. `stencil extract` put that one front into `<WORKSPACE>/library/`; nothing else was
   extracted. The committed model is the external copy: the same model without that `asset` and without `library`.
3. **Model:** sites, devices (cluster with `count: 3`, four docked VMs with SQL-01 `accent`), links, the copy job as a
   relation, `"design": "classic"` and the red palette in `"colors"` at model level, `annotations.shared` (two plates,
   markers 1–3 with legend rows, a lock icon on the VPN, an ACTIVE tag; markers 1 and 2 and the tag hidden in 3D, where
   the beam steps and the tag status carry them).
4. **Before rendering** (from `leftOut`): "Racks leave out the internet cloud, the links and the annotations; 2D and 3D
   leave out nothing."
5. **3D in passes** from the layout report (`model … --views iso --layout`): pass 1 `hero` and active tag on the
   cluster, a slim core switch, the off-site target next to its firewall (`near` + `side: front`), site B fitted to its
   two blocks; pass 2 the backup path as beams with steps 1 and 2, the copy beam routed by `via` points along site A,
   through the VPN tube and into the front of BAK-B; pass 3 the air gap with `at` + `dir` on the last stretch, the
   legend `auto` (top left), the plate of site B moved off the firewall tag. No overlaps, no warnings.
6. **Outputs** (in the workspace, not committed): `full-start.whiteboard.html` (`editor … --whiteboard --audience
   intern --workspace <WORKSPACE>`, 1.4 MB, with the stencil library reader and the one extracted front), an external
   page (`--audience extern`, 1.1 MB, no stencil code, no vendor names), `full-start.vsdx` (`vsdx export` of 2D, racks
   and 3D: 2D and racks as native shapes with 22 glued connector ends, 3D as polygons; `vsdx check` ok) and the extern
   PNGs. The page's own **Export › Visio** gives the same pages (checked for both pages: no vendor text in the extern
   file).
7. **How to open the whiteboard** (the two sentences for the user): open `full-start.whiteboard.html` in Chrome or Edge
   and choose **Add › Stencils › Open stencil folder…** with your stencil folder (the SharePoint library synced with
   OneDrive); drag a stencil onto a device to replace its front, switch **Modern | Classic** or **Colours** at the top
   if needed, and save with Ctrl+S. **Export** gives PNG, SVG and a Visio file of 2D, 3D and the racks.

**Later, for the pods default** (the 3D arrangement every model gets since; the run above was laid out in the tier
rows of `flow`): the absolute points of the 3D layer were read again from the new layout report. The copy beam leaves
BAK-A's right side, runs up beside the network pod into the VPN tube and, just before FW-B, drops straight into the
back of BAK-B (`via` `[[28, 23], [28, 2.1], [47.3, 2.1]]`; BAK-B now 8 in front of its firewall), with no loop in site
B; the air gap sits on that drop (`at` `[47.3, 6.6]`, `label: false`) and its "AIR GAP" text is a separate `text`
decoration beside the beam instead of on it; the "Site B · Secondary" plate moved off the VPN tube end to the free
floor between the sites (`offset` `[-13, 3]`).

**Where the run stumbled, and what was changed:**

- `init --help` created a folder named `--help` (an unknown option was taken as the workspace path): the workspace
  commands now print the usage for `--help` and refuse unknown options.
- The classic model drew its links in the hypermodern colours (the generator's own link table won over the design's):
  with a model-level design the generator now takes colour and dash from the design's link table.
- The internal whiteboard page carried no stencil front (the builder looked only in the default asset library): the
  page builder now takes `--workspace <B>` or `--lib <library>`, else the model's `"library"`; SKILL.md says so.
- `airgap` with `between` ignored a relation drawn as a beam; it now finds it. The bars still sit on the longest
  segment, so "in front of the target" takes `at` + `dir`; the first copy beam also ended on a hidden face and the
  air-gap label lay behind the tall block: docs/iso-layer.md has a checklist line for floor marks near tall blocks.
- Per-view anchors of annotations (`"views": { "2d": { "anchor": "corner" } }`) were lost when the whiteboard page saved
  the model, and the page ignored them in its 2D drawing: both fixed. Annotations in the page's drawing take the
  palette's main colour.
- An extern render prints a vendor's name as text on the neutral front when the model uses that vendor's stencil front;
  for a copy without any vendor name (this folder) the model goes without `asset`. SKILL.md explains it.

Open: in the page's 2D drawing the plate of site B sits on the top edge of the firewall card (the frame is narrow); drag
it aside in the page if it matters.
