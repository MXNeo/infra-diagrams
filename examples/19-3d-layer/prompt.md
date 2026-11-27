# 19 · A 3D layout layer on the model

> (After example 13) Make the 3D picture presentation-ready: emphasise the primary cluster, number the backup chain,
> show site B as the standby site, and make the switches slimmer. Keep the model as it is.

**What it shows:** the default model mode with a **3D layout layer** ([docs/iso-layer.md](../../docs/iso-layer.md)):
`two-site.model.json` is the model of example 13 plus a few entries that change only the 3D picture, keyed by model
ids. Nothing is described twice; 2D and racks of this model are the same as in example 13. The assistant wrote the
layer in two passes from the layout report (`model … --views iso --layout`), without the editor:

- `layout.iso`: `"hero": true` and an active tag status on cluster A, a passive status on cluster B,
  `"size": "slim"` on both switches, `"size": "small"` on the tape library;
- `layout.sites.a.iso.platforms`: backup server and tape library on a `BACKUP` platform;
- `layout.isoLinks`: the backup chain as beams with step markers 1–3 (backup to disk, tape-out, and the nightly
  copy relation drawn as a beam); the backup beam enters the backup server from its visible right side
  (`"end": "right"`), since in the default pods arrangement the backup server stands right in front of the cluster
  and a line into its back face would vanish behind it;
- `decorations.iso`: a caption inside site B.

| File | View | Image |
|---|---|---|
| `two-site.model.json` | environment model with its 3D layer (source) | – |
| `iso.json` | iso | `render-iso.png` |

Generated with `node scenes/gen/beispiel-model-scenes.mjs`. Vendor-neutral. View: iso
