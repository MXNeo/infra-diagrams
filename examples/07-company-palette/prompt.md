# 07 · Company palette

> Our corporate colour is green instead of cyan. Draw backup and cloud replication for the data centre in our
> palette: production cluster and backup server on one platform, replication into a cloud zone with the DR VMs.
> Please place the tags a little lower.

**What it shows:** `"colors"` replaces colour tokens from `tokens.json` for the whole scene. Three roles are enough
(`accent`, `accentStrong`, `accentSoft`): everything that carries the corporate colour (beams, badges, tags, platform
edges, the older names `cyan`, `navy` …) follows them automatically. `"components"` changes the parameters of a
component for this scene only (here `tag.lift`), without touching the library. Details:
[docs/designs.md](../../docs/designs.md).

View: iso
