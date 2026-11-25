# Logo usage in diagrams and documents

A guide to checking whether you may use vendor logos and device images, and how to register them locally
(`brands.local.json`). This is not legal advice. What counts is always the vendor's current guidelines and your
own company's contracts; if in doubt, ask the vendor in writing.

## Principles of the library

- Logos and device images are not part of the library: every user brings their own (file under `assets/local/`,
  entry in `brands.local.json`, neither under version control). The components are vendor-neutral; a brand appears
  only where a scene sets it explicitly, and without your own image it is drawn as text.
- `brands.json` is the public, neutral version: name, category, image roles (`assets`, empty in public), a general
  note in `status` and `"extern": false` for every brand. The library makes no statement about who may use which
  logo.
- Audience `extern` (external, the default) shows logos only for brands with `"extern": true`, otherwise the
  vendor name as text. With the public `brands.json` that means every brand: pictures for proposals and
  publications contain no vendor logos unless you have your own clearance.
- Audience `intern` (internal) shows every registered logo; it is meant for internal documents.
- Every company records its own clearances in its private `brands.local.json` (see below), never in the public
  `brands.json`.
- `brands.json` lists the brands the examples use, plus Cisco because networks so often contain it. A brand id that
  neither `brands.json`, `brands.local.json` nor the scene's `"brands"` knows does not stop the render: the engine
  shows its name as text (`"example-networks"` → "Example Networks", an id with capitals as written) on the neutral
  front, in iso, 2D and rack, and reports a warning (`render --json`: `"warnings"`). Add the brand to
  `brands.local.json` for another name, a category or an image.

## Checking a brand

1. **Find the guidelines.** Usual places: "Trademark Guidelines", "Brand Guidelines", "Logo Use", the media kit or
   press area of the website, the portal for contract customers. If nothing is published, ask the vendor
   (marketing, legal department).
2. **Who may use it?** Typical levels:
   - factual reference to the word mark for everyone (e.g. "compatible with …"),
   - logo only with a valid contract, or only your own programme/member logo instead of the vendor logo,
   - logo only on request or with written consent,
   - no logo at all without a licence.
3. **What exactly?** Consider the word mark, figurative mark, programme badge and device photo separately. A
   programme badge is not the vendor logo; device photos carry their own image rights (press photos, terms of use
   of the source).
4. **How?** Rules on keeping the logo unaltered, clear space, minimum size, colours and background. The engine maps
   logos onto faces in perspective (isometric view); clarify with the vendor whether that counts as an alteration.
5. **In which context?** Do not imply an endorsement or partnership that does not exist; do not make the vendor
   logo more prominent than your own brand; use ®/™ and trademark notices as required.
6. **Keep evidence.** Document the clearance or the relevant contract clause outside the repository and note it in
   `status` in `brands.local.json` (who checked, when, where the evidence is kept).

| Result of the check | Entry in `brands.local.json` |
|---|---|
| External logo use cleared for your own company (contract, written clearance) | `"extern": true`, note in `status` |
| Only your own programme/member logo allowed | your logo as an additional asset (e.g. role `mark`), `"extern": true` only if exactly this logo is used |
| Unclear or not allowed | add nothing: external output stays text |
| Only factual mention allowed | add nothing: external output shows the name as text anyway |

## Your own clearances (brands.local.json)

`brands.local.json` sits next to `brands.json`, is listed in `.gitignore` and is never committed. When the brands
are loaded (`engine/scene.mjs`, `brands()`), it is laid recursively over `brands.json`: objects are merged, values
and lists replaced. Without touching the public file you can

- clear brands (`"extern": true`),
- add your own status notes,
- register additional or different assets (e.g. your own programme logo); private image files belong in
  `assets/local/` (also in `.gitignore`),
- add new brands that `brands.json` does not know.

Setup:

```sh
cp brands.local.example.json brands.local.json   # then adapt it
```

Example with an entirely fictitious vendor (see [brands.local.example.json](../brands.local.example.json)):

```json
{
  "example-vendor": { "name": "Example Vendor", "extern": true,
                      "status": "Fictitious example: cleared by <who> on <date>, evidence at <location>",
                      "assets": { "mark": "assets/local/example-vendor-logo.png" } }
}
```

Controlled by the environment variable `BRANDS_LOCAL`:

- not set: `brands.local.json` in the project folder is used if it exists,
- `BRANDS_LOCAL=<file>`: a different override file (e.g. per client or from a private location),
- `BRANDS_LOCAL=off`: no override file, only the public `brands.json`.

`tools/examples.mjs`, `tools/catalog.mjs` and `tools/snapshot.mjs` set `BRANDS_LOCAL=off` unless the variable is
set explicitly, so committed pictures and regression comparisons never depend on private clearances.
`engine/render.mjs`, `tools/audience.mjs` and the other tools use the local file. A `"brands"` key in a scene is
still laid over everything last.

## Rules for the library

1. Vendor logos in external output only if your own company has cleared their use, recorded in
   `brands.local.json`. Otherwise text.
2. Never alter logos: no recolouring, distorting or cropping against the guidelines.
3. Never make a logo larger or more prominent than your own brand.
4. Do not suggest that a vendor recommends your company or solution if that is not true.
5. Logo files are only included via `brands.json` or `brands.local.json`, never directly in components.

## Where vendors publish their rules

Starting points for checking some of the brands in `brands.json` (public trademark and logo guidelines; pages
change, check before use). Nothing is linked here for the other brands: look for the places listed above on the
vendor's website or ask the vendor.

- Fortinet: https://www.fortinet.com/contact/marks
- Cisco: https://www.cisco.com/c/en/us/about/legal/trademarks.html
- Proxmox: https://proxmox.com/en/about/media-kit
- Ceph: https://ceph.io/en/logos, https://www.ceph.io/en/trademarks/
- Microsoft / Windows: https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/Windows_trademark_guidelines_2025.pdf
- Apple / macOS: https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html
- Linux / Tux: https://www.linuxfoundation.org/legal/the-linux-mark
