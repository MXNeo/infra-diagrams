# Microsoft 365 Copilot Cowork: Custom Skill

This library runs as a Custom Skill in Copilot Cowork (and just the same in other agents with Node.js): the skill
receives a scene, renders it in its sandbox and stores the image in SharePoint/OneDrive. Device fronts come from
the Visio stencils when needed ([stencils.md](stencils.md)).

> **State of knowledge:** Custom Skills with `SKILL.md`, extra files and executable scripts are confirmed, as is
> an isolated cloud environment with a working folder. A real Cowork run (2026-11-25, see "Measurements") confirmed
> Node 24 (the engine runs as is), binary access to stencils and PNG export with the preinstalled Chromium. Nothing
> here requires a Python port or new infrastructure.

## Limits and how the skill fits

| Limit (Cowork) | Value | infra-diagrams |
|---|---|---|
| Extra files per skill | 20 | 12, 14 with `LICENSE` and `NOTICE` from the public repository |
| Size per file | 5 MB | largest: `infra-diagrams.mjs` ≈ 580 KB, `infra-diagrams-data.json` ≈ 400 KB (public package; more with your own brand images) |
| Extra files in total | 10 MB | ≈ 1.3 MB |
| `SKILL.md` | 1 MB | ≈ 20 KB |
| Personal skills | 50 | 2 (infra-diagrams, cowork-diagnose) |
| Attachment in general | 200 MB | a large vendor stencil ≈ 40 MB (not part of the skill) |

Build with `node tools/build-skill.mjs` into `dist/skill/` (ignored); `--verify` checks the result.
Personal skills live in OneDrive under `/Documents/Cowork/skills/<name>/`: copy the contents of `dist/skill/` to
`/Documents/Cowork/skills/infra-diagrams/`.

## Package (`tools/build-skill.mjs`)

| File | Contents |
|---|---|
| `SKILL.md` | Workflow for the agent (source: `skills/infra-diagrams/SKILL.md`) |
| `infra-diagrams.mjs` | Engine and runtime tools as **one** ES module, CLI `init`, `status`, `render`, `stencil`, `editor`, `model`, `vsdx`, `check`; also importable (`build`, `theme`, …) |
| `infra-diagrams-data.json` | `components/*.json`, `designs/*.json`, `tokens.json`, `brands.json`, the referenced brand images (Base64); the standalone editor's page `tools/edit.html` and its browser engine `editor/runtime.js` |
| `README.md`, `catalog.md`, `examples.md`, `LESSONS.md`, `designs.md`, `stencils.md`, `logo-usage.md`, `building-components.md`, `cowork.md`, `custom-images.md` | Reference for writing scenes; `examples.md` is generated from `examples/*/prompt.md` + scenes; links to files outside the package become plain text |
| `LICENSE`, `NOTICE` | Licence and notices, if present in the project root (public repository) |

**Why it is built this way:** the source modules stay unchanged. The bundler (no dependencies, inside the script
itself) only replaces the `import`/`export` lines: every module becomes its own block, its exports outer variables
that are used only after all modules have loaded. This keeps the circular imports (`scene` ↔ `flat`/`rack`)
working as in ES modules. The project root (`ROOT`) is the skill folder; reads of `components/`, `designs/`,
`tokens.json`, `brands.json` and `assets/` are answered by a small read-only `fs` layer from
`infra-diagrams-data.json`, everything else (scenes, library, output) goes to the real file system. This produces
exactly the same bytes; the verification compares them.

The data lives in its own JSON file instead of inside the module, so the module stays readable and data and code
can be updated separately; together they stay well below 5 MB. Not included: review, promote, gallery, catalogue
generator, staging, archives, example renders, Python tools, component demos.

A company clearance file (`brands.local.json`) lives in the workspace (folder B, picked up automatically with
`--workspace`), can sit as an extra file next to `infra-diagrams.mjs` (then read automatically) or can be passed
per call with `--brands-local <file>`.

The bundler also understands `export { name }` (passing on an imported name, e.g. `STATUS` in `engine/iso.mjs`);
the build used to fail on it.

**Verification** (`node tools/build-skill.mjs --verify [--lib <library>] [--stencils <stencil>]`): copies the
package to a temp folder outside the project and compares

1. the engine API: all scenes and component demos, intern and extern, like `tools/snapshot.mjs` (82 SVGs),
2. the CLI: every scene from `scenes/` and `examples/` with `engine/render.mjs` against `infra-diagrams.mjs render`
   (with `--lib` also the scenes using `lib:` images; 42 SVGs),
3. with `--stencils`: `stencil search` (output) and `stencil extract` (SVG, sidecar, `index.json`),
4. the workspace: `init` creates 11 files (6 of them in `knowledge/`), a second `init` has nothing to upload,
   `status` sees it as set up, an edited `knowledge/` file is never replaced, an older workspace gets `knowledge/`
   only when the listing of B proves it missing, `render --workspace` gives the same SVG as `render --out` and stores
   the scene in `scenes/`,
5. `asset add` with a synthetic photo and a 2D scene using it,
6. unknown brand ids in iso, 2D and rack: rendered as text with a warning (source and package identical),
7. a synthetic stencil whose masters have no EMF body (JPEG fronts, GIF + larger JPEG, PNG rear, BMP, TIFF,
   geometry only): `stencil extract` (source and package identical) embeds the largest image in its pixel size with
   the right rack units, refuses TIFF and geometry-only masters with a clear message, `stencil index`/`search`
   record and show the body format per master, a 2D scene uses an extracted front,
8. the PNG detection for Linux sandboxes, simulated with mocked paths and environment (Playwright roots under
   `/opt`, `--no-sandbox` in containers and as root, the variable as override, Windows unchanged).

All comparisons are byte-identical.

## Zero setup: two folders, the skill does the rest

After installing the skill, the user only names two SharePoint folders:

- **Folder A – stencils (read-only):** the vendors' original Visio stencils, as delivered.
- **Folder B – workspace (read and write):** everything the skill creates and remembers.

On the first call the skill creates the folders, indexes and settings in B itself (`init`); on every later call it
uses them, adds to them when needed and overwrites nothing. Sandbox persistence is not assumed: everything that
should be kept lives in B.

### What used to be manual (review)

| Before | Now |
|---|---|
| Create an asset library folder, empty `index.json` | `init` creates `library/` with `index.json` |
| Build the stencil catalogue on a computer with a synced folder (`stencil index`), every stencil read in full once | The catalogue in B grows on demand: listing of A (metadata only) → `pending`, only what is needed is read |
| The catalogue had to live in the stencil folder (write access to A) | The catalogue lives in B, A stays untouched |
| Copy `brands.local.json` from the template | `init` creates it without clearances (extern stays text until the company adds something) |
| Pass `--lib`, `--out`, `--brands-local`, design, colours on every call | One switch `--workspace <B>`; defaults in `infra-diagrams.json` |
| Scenes were lost after rendering | `render --workspace` stores the scene in `scenes/` (change and re-render later) |
| You had to know about `--no-source` (40 MB upload per stencil) | Default in the workspace (`keepSources: false`) |
| Name the stencil location every time | Stored in `infra-diagrams.json` (`folders`) after the first call |

### Layout of folder B

```
<folder B>/
  infra-diagrams.json           settings (format, schema, versions, locations, defaults)
  README.md                     short explanation for humans
  brands.local.json             the company's logo clearances (created without clearances)
  library/
    index.json                  library index (can be rebuilt from the sidecars)
    <vendor>/<slug>.svg         device front from a stencil
    <vendor>/<slug>.json        sidecar: entry for the SVG
    sources/<vendor>/…          only with keepSources: true (copy of the stencil)
  stencils/
    stencil-index.json          catalogue of folder A: files, state, master names
    indexed/<file-slug>.json    sidecar per stencil read (restores the catalogue)
  scenes/<name>.json            one scene per diagram
  out/<name>-<audience>.svg|png images
  knowledge/                    shared memory of the sessions (created once, then only the sessions write)
    README.md                   reading order and write rules
    sandbox.md                  sandbox facts with check dates
    workflow.md                 fetch → process → upload, file store specifics
    lessons.md                  verified rules with dates
    scenes.md                   catalogue of scenes (templates for new ones)
    fronts.md                   which device front was chosen for which device
    journal/TEMPLATE.md         journal: one new file per session, YYYY-MM-DD-<initials>-<topic>.md
```

`infra-diagrams.json` (created by `init`, afterwards only extended):

```json
{
 "format": "infra-diagrams/workspace@1", "schema": 1, "note": "…",
 "skill": "1.1.0", "created": "2026-11-25", "updated": "2026-11-25",
 "folders": { "stencils": "<location of A>", "workspace": "<location of B>" },
 "paths": { "library": "library", "stencilIndex": "stencils/stencil-index.json", "brandsLocal": "brands.local.json", "scenes": "scenes", "out": "out" },
 "defaults": { "audience": "extern", "design": null, "colors": null, "links": null, "legend": null, "background": null, "language": null, "png": "auto", "keepSources": false }
}
```

- `defaults.language`: `"de"` or `"en"`, the language of everything the tools write (legends, roles, page texts). Read by
  `render` for scenes and by `model`, `interactive` and `editor` for models without their own `"language"` (`--workspace`,
  or a model that lies in the workspace).
- `defaults`: apply to every scene that does not set the key itself (`design`, `colors`, `links`, `legend`, `language`,
  `audience`, `background`; `null` = no default). At the top level: if the scene has `"colors"`, its palette
  applies in full, not mixed. `png` is the default for `render --png`, `keepSources` for `extract`.
- `paths`: locations inside B (may be changed, never pointing out of B).
- `created`/`updated`: the only timestamps; `updated` and `skill` change only when `init` really adds something.
  `schema` drives migrations (`engine/workspace.mjs`, `MIGRATIONS`): older versions are upgraded on the next
  `init`, newer ones are rejected by the skill ("update the skill").

### First call

```
1. fetch infra-diagrams.json from B                → missing
2. list B (names)             → work/listing-B.json  (empty for a new folder)
   list A (path, size, modification date; download nothing) → work/listing-A.json
3. node infra-diagrams.mjs init --workspace work/B --stencils work/listing-A.json --listing work/listing-B.json \
     --stencil-folder "<location of A>" --workspace-folder "<location of B>" --json
4. create the folders from "folders" in B, upload the files from "upload" to "to" (do not replace)
```

`init` creates only what is missing: existing files stay untouched, `infra-diagrams.json` gets the missing keys
(existing values stay, `null` included). A file that is missing locally is created only if B is new (the settings
are created in the same run) or the listing of B (`--listing`) does not contain it; otherwise it is listed under
`"fetch"` (present in B: fetch it) or `"unknown"` (no listing: fetch it or check with `--listing`). This way an
agent that fetched only `infra-diagrams.json` never replaces an existing `brands.local.json` or
`library/index.json`. A second run reports everything as `unchanged` and `"upload": []`.

Workspaces from before the rename still have `iso-visual.json` instead of `infra-diagrams.json` (format
`iso-visual/workspace@1`). `status` recognises them (`legacy`, `next`: `init`), `render` and `stencil` keep reading
them; `init` writes the same settings as `infra-diagrams.json` (format `infra-diagrams/workspace@1`, listed under
`upload`, `legacy` in the report) and leaves `iso-visual.json` unchanged: nothing is deleted, the old file can be
removed by hand. A stencil catalogue in the format `iso-visual/stencil-index@1` is read as well.

Output (`--json`): `created`, `updated`, `unchanged`, `fetch`, `unknown`, `folders` (to create in B), `catalogue`
(with `--stencils`), `files` (per file `status`, `bytes`, `sha256`, `to` = path in B) and `upload`.

`status --workspace work/B [--listing work/listing-B.json] --json` is enough after fetching `infra-diagrams.json`:
`initialised`, `needsInit` (old schema, missing keys or a file demonstrably missing), `present`, `missing`,
`fetch`, versions (`skill` of the runtime, `config.skill` of the workspace), counts for library, catalogue,
clearances, scenes, images and `next` (the next step).

Listing formats for `--stencils`, `--listing` and `stencil catalog`: a folder (local copy, only name/size/mtime are
read), JSON (an array, `{ "value": [...] }` from the Graph API with `name`, `size`, `lastModifiedDateTime`,
`parentReference.path`; optional `"root"` for the path of A, otherwise the common folder of all entries;
`{ "files": [...] }`, keys `path`/`file`/`name`, `size`/`bytes`, `modified`/`lastModified…`) or text, one line per
file `path | bytes | date` (tab, `|` or `;`, any order, `#` comment). In A only files with a stencil/ZIP extension
count; store renamed stencils there as `.vssx`.

### Every later call

```
SharePoint B                                  sandbox work/                                         SharePoint B
 infra-diagrams.json, brands.local.json ─fetch─▶ work/B/…    status --workspace work/B
 library/index.json, stencils/stencil-index.json ─fetch─▶     stencil lib | search "<query>" --workspace work/B
 library/<file> (fronts in use) ─fetch─▶ work/B/library/…
SharePoint A
 <one file from "download"> ─fetch──▶ work/A/<path>           stencil extract "<master>" --stencils work/A --workspace work/B
                                        work/B/scenes/<n>.json render … --workspace work/B --json
                                                                   "upload" ──upload to "to"──▶ out/, scenes/, library/, stencils/
```

1. **Fetch** (agent, M365 file functions): only text files up front; a stencil only when a device is missing, and
   only the one file that `search --json` names under `download`, to `work/A/<download>`.
2. **Process locally** (scripts): read only what is passed as an argument; write only into the workspace (or to
   `--out`/`--lib`) and temp files in the system temp folder (PNG, deleted afterwards). Without `--out` and
   `--workspace`, `infra-diagrams.mjs render` writes to `./out` in the current folder, never into the skill folder.
3. **Write back** (agent): exactly the paths from `"upload"`, to `"to"`. Every file has a `status`
   `created | updated | unchanged`, `bytes` and `sha256`; unchanged files are neither rewritten nor uploaded. The
   shared indexes go last (see "Cache and concurrent agents").

Switches:

| Tool | Switches |
|---|---|
| `init` | `--workspace <B>`, `--stencils <listing\|folder of A>`, `--listing <listing of B>`, `--stencil-folder`, `--workspace-folder`, `--json` |
| `status` | `--workspace <B>`, `--listing <listing of B>`, `--json` |
| `render` | `--workspace <B>` (library, clearances, `out/`, PNG mode, defaults; scene stored in `scenes/` unless `--no-save`), `--out <dir>`, `--lib <library>` (takes precedence over the workspace and the scene's `"library"`), `--brands-local <file\|off>`, `--png auto\|on\|off`, `--name <base>`, `--json` |
| `stencil search` | `--workspace <B>`: the source is the catalogue in B (`search "<query>"`), `--stencils <copy of A>` for `local`, `--max <n>` file suggestions (5) |
| `stencil extract` | `--workspace <B>`, `--stencils <copy of A>` (then without a source: `extract "<master>"`), `--source` (copy to `sources/` despite the workspace), `--no-source`, `--json` with `files`/`upload` |
| `stencil catalog` | add a listing of A to the catalogue in B, or without a listing just merge in the sidecars; `--partial` (partial listing: mark nothing as `removed`), `--catalog <file>` instead of a workspace |
| `stencil index` | without a workspace: build the catalogue of a folder; with `--workspace`/`--catalog`: read fetched files into the catalogue of B (`--stencils <copy of A>` for the paths) |
| `stencil reindex` | merge `index.json` again from the sidecars (`--rebuild`; `--prune` not in a workspace), `--json` |
| `check` | version, Node version, data bundle, PNG renderer, browser found, whether `--no-sandbox` is used |

### Shared knowledge (`knowledge/`)

So that a new session starts without exploring again, folder B holds the common memory of all sessions. `init`
creates the files (from `tools/knowledge.mjs`) only when they are missing, with the same rule as every other file:
locally missing is not enough, B must be new or its listing must lack them; an existing file is never replaced.
After that only the sessions write there.

| File | Content | How it changes |
|---|---|---|
| `knowledge/README.md` | reading order, write rules | curated |
| `knowledge/sandbox.md` | what the sandbox can do (example values of a Linux sandbox, each with a check date) | curated, dates updated |
| `knowledge/workflow.md` | fetch → process → upload, file store specifics (uploads cannot replace, indexes last) | curated |
| `knowledge/lessons.md` | verified rules, each with date and how it was checked | curated, only verified rules |
| `knowledge/scenes.md` | table: date, scene file, views, description, reusable as template | one line per new scene |
| `knowledge/fronts.md` | table: device, height, library front, kind (bezel), why, date | one line per device when it first gets a front |
| `knowledge/journal/` | `TEMPLATE.md`; one new file per session `YYYY-MM-DD-<initials>-<topic>.md` | new file, never edited |

Write rules (also in `knowledge/README.md`): journals are conflict-free because every session writes its own new
file; curated files change only by download → modify → write back in place, downloaded right before, and on a
conflict downloaded again and merged; nothing is deleted, renamed or overwritten blindly; assumptions go into the
journal, only verified rules with a date into `lessons.md`. What proves itself in several journals moves into
`lessons.md`, and what holds for every workspace into the skill.

`status` reports them under `knowledge` (`local`, `inB`, `unknown`, `missing`); `missing` (proven by the listing of
B) sets `needsInit`. The session protocol (start: engine files, `knowledge/` first, then the workspace; end: upload,
indexes last, one journal, `scenes.md`, `lessons.md`) is in `SKILL.md`.

## Stencil catalogue (`stencil-index.json`)

**In the workspace (incremental):** to read master names, a stencil has to be downloaded; this happens only when
needed. Every entry has `file` (path in A), `bytes`, `modified` (from the listing of A) and a state:

| State | Meaning | Created by |
|---|---|---|
| `pending` | file known, masters not read yet | listing of A (`init --stencils`, `stencil catalog`) |
| (no `status`) | indexed: `sha256` and the master names per stencil | `stencil index`/`extract` with `--workspace` |
| `stale` | size or date changed in A; the old masters stay searchable, hits carry `"status": "stale"` | new listing of A |
| `removed` | no longer in a complete listing of A; stays in place, is not searched | new listing without `--partial` |

`search` first searches the master names already read; then it suggests files that have not been read yet
(`"master": null`, `status`, `download`, `bytes`) if a word of the query appears in the path (vendor, product
family: "example server s2 front" finds `Example/Example-Server.zip`). The agent fetches that one file, reads it
with `stencil index … --workspace` or directly with `extract` (which records the master list along the way) and
searches again. This way the catalogue grows with use. An entry from reading a file takes over the date from the
listing only if the size is the same (the local mtime is just the download time and is left out, so the entries
of two agents are byte-identical). Every file read gets a sidecar `stencils/indexed/<slug>.json`;
`stencil catalog --workspace` without a listing merges them into a freshly fetched catalogue (like `reindex` for
the library).

**Without a workspace (as before):** `node tools/stencil.mjs index <stencil-folder>` reads each stencil once and
writes a catalogue into the folder: file (relative), size, mtime, SHA-256 and the master names of each stencil it
contains. For two large server stencils (44 MB) that is 13 KB. Run again, it takes over unchanged files (size +
mtime, after a copy size + SHA-256) and is byte-identical when nothing changed. `search` picks up the catalogue
automatically if it is in the folder, or takes it directly as a file. Hits from files that are not local show
`"local": false`, `download` and `bytes`; `extract` then reports which file to fetch.

## Hand adjustments: the standalone editor file

The sandbox has no screen and the user only sees files on SharePoint/OneDrive, so manual layout work goes through
one self-contained HTML file per diagram instead of render round trips (details: README "Editor"):

1. The agent writes the environment model `work/B/scenes/<name>.model.json` and runs
   `node infra-diagrams.mjs editor work/B/scenes/<name>.model.json --out work/B/scenes/<name>.editor.html`
   (one JSON line `{ ok, file, bytes }`, ≈ 390 KB for two sites; `--audience intern` only for internal documents, the
   page then shows an INTERNAL badge), then uploads `<name>.editor.html` (and the model) to `scenes/` in B.
2. The user opens the file from the synced folder (double-click; Chrome, Edge or Firefox; no network, no install),
   drags blocks and sites, edits labels, adds connections and notes, and clicks **Save**. Chrome/Edge write back into
   the same file (File System Access API; in a OneDrive-synced folder this updates SharePoint); other browsers
   download it and the user puts it into the folder. **SVG** / **PNG** export the current view directly.
3. The next session fetches `scenes/<name>.editor.html`, runs `model work/B/scenes/<name>.editor.html --out
   work/B/scenes` (the scenes `<name>-2d.json`, `-iso.json`, `-rack-<site>.json`, `-racks.json`) and renders them as
   usual; `editor … --extract` writes the edited model as JSON, `editor <name>.editor.html` rebuilds the file with a
   newer engine and keeps the model.

The file embeds the engine built for the browser (`tools/browser-build.mjs`: the same source modules, with a read-only
virtual `fs` over the embedded data instead of `node:fs`), so its SVGs are byte-identical to `render`; only the PNG
differs (drawn by the browser with its installed fonts). Only images the model uses are embedded.

## Formats

A stencil is recognised by its content (`visio/masters/masters.xml`), not by its extension: `.vssx`, a stencil
renamed to `.zip` (or `.bin`, `.download` …), ZIPs containing stencils and nested ZIPs (up to depth 4) work in
`search`, `extract` and `index`. In folders, files with a stencil/ZIP extension are read, others only if they start
with the ZIP signature; Office documents, JSON and images are skipped, old binary `.vss` files are reported. Tip for
SharePoint: store stencils individually as `.vssx` instead of as a vendor ZIP, then the agent downloads only the
stencil it needs.

## Cache and concurrent agents

- **Idempotent:** same input → same bytes (the EMF converter and the entries are deterministic, no timestamps).
  Unchanged files are not touched, `--json` reports `unchanged`.
- **Sidecar per asset:** next to `<vendor>/<slug>.svg` lies `<slug>.json` with the entry (including the `sha256`
  of the SVG and of the stencil). `index.json` can be rebuilt from them at any time (`stencil reindex`). The engine
  also finds an entry through its sidecar if `index.json` has lost it.
- **Locally in parallel:** `extract` briefly locks `index.json` (folder `.index.lock`, expires after 60 s), reads
  it fresh, merges in its own entry and writes via a temp file + rename. Tested with 5 concurrent `extract` runs:
  all entries present.
- **Via SharePoint (two agents):** SharePoint replaces the whole file on upload, the last one wins.
  - SVG and sidecar: separate files per device; if two agents fetch the same device, the files are identical and
    the conflict is harmless.
  - `index.json`: right before uploading, fetch the current version again, run `stencil reindex` (merges in your
    own sidecars, deletes nothing) and then upload. The window for losses is seconds; if an entry is lost anyway,
    the engine finds it through its sidecar, and a later `reindex` with all sidecars restores the index.
  - `stencils/stencil-index.json` likewise: fetch again before uploading, run `stencil catalog --workspace work/B`
    (merges in your own sidecars from `stencils/indexed/`) and, if needed, your own listing of A again
    (`stencil catalog work/listing-A.json --workspace work/B`), then upload. If an entry was lost (an agent
    uploaded without fetching again), a later agent fetches `stencils/indexed/*.json` as well and runs
    `stencil catalog --workspace`: the stencils read are indexed again (tested locally).
  - `infra-diagrams.json`, `brands.local.json`, `README.md`: only `init` writes them, and only when they or some of
    their keys are missing; two concurrent `init` runs on an empty B create the same files apart from `created`.
  - Never upload `.index.lock` and `*.tmp` (they never appear in `"upload"`). Nothing is deleted in folder B
    (`reindex --prune` is blocked with `--workspace`), nothing is ever written to folder A.

## PNG without Chrome

The SVG is always produced. For PNG, `engine/shot.mjs` tries these in order (or a fixed one with
`INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off`):

| Route | Result | Assessment |
|---|---|---|
| Chrome/Edge/Chromium, also a Playwright/Puppeteer download, `CHROME=<path>` | identical to the reference image | default; on Linux `--disable-dev-shm-usage`, and `--no-sandbox` in containers and as root (below) |
| `rsvg-convert` (librsvg) | very close, fonts may differ | good, if installed |
| Python with `cairosvg` | no filters: glows hard instead of soft | fallback, `note` in the result |
| none | SVG only, message with the reason | Word, PowerPoint, Teams and browsers show SVG directly; if needed, PNG via "Save as Picture" in PowerPoint |

Rejected: our own rasteriser in JavaScript (filters, gradients, clipping, text and fonts would amount to a graphics
engine of its own) and Pillow alone (cannot read SVG). `render --png auto` (default) delivers the SVG without a
renderer and reports `png.skipped`; `--png on` turns that into an error.

**Agent sandboxes without variables.** Cowork's sandbox has a Playwright Chromium below `/opt/<folder>/chromium-<rev>/`
and runs in a container. `engine/shot.mjs` covers both without any setting:

- Browser roots, after the system browsers and `PATH`: `PLAYWRIGHT_BROWSERS_PATH`, `~/.cache/ms-playwright` (and the
  Windows/macOS caches), Puppeteer's cache, and on Linux `/ms-playwright`, `/opt/ms-playwright`,
  `/opt/docgen-browsers` plus every folder directly below `/opt` that contains a `chromium-*` folder. Inside a root:
  `chromium-*/chrome-linux/chrome` or `chrome-linux64/chrome`, then a headless shell; the newest version first.
- `--no-sandbox` (Linux only): as root, with `/.dockerenv` or `/run/.containerenv`, with `container=` or
  `KUBERNETES_SERVICE_HOST` in the environment, with docker/kubepods/containerd/podman/lxc in `/proc/1/cgroup`, or
  without user namespaces. If none of these applies and Chrome still reports that its sandbox cannot start, the
  shot is repeated once with `--no-sandbox`.
- Overrides stay: `CHROME=<path>` (or `INFRA_DIAGRAMS_CHROME`), `INFRA_DIAGRAMS_CHROME_NO_SANDBOX=1` (always) or
  `=0` (never), `INFRA_DIAGRAMS_PNG=chrome|rsvg|cairosvg|off`. Windows and macOS behave as before.
- `node infra-diagrams.mjs check` names the backend, the browser and whether `--no-sandbox` is on and why
  (`--json`: `png.browser`, `png.noSandbox`, `png.noSandboxReason`).

A separate `env.sh` that sets the three variables (as proposed after the first Cowork run) is therefore not part of
the package: the detection covers that sandbox, and the variables remain as a fallback for others.

## Runtime dependencies (audit)

**required** = needed for SVG and stencils · **optional** = PNG only · **dev** = development only

| Dependency | Where | Rating | Remark |
|---|---|---|---|
| Node.js ≥ 18, ES modules | everything | required | uses `?.`, `??=`, `Array.at` (16.6), top-level `await` in `stencil.mjs`; developed with Node 22 |
| `fs.readdirSync({ recursive })` (Node 18.17/20.1) | `tools/vssx.mjs` (folder search) | was required | **replaced** by our own `walk`, runs from Node 18.0 |
| the same | `tools/snapshot.mjs` | dev | stays |
| `node:fs`, `node:path` | engine, tools | required | |
| `node:url` (`fileURLToPath`) | `scene.mjs`, `library.mjs` (project root) | required | in the package: the skill folder |
| `node:zlib` (`inflateRawSync`, `deflateSync`) | `tools/zip.mjs`, `engine/emf.mjs` | required (stencils) | not needed for rendering without stencils |
| `node:crypto` (SHA-256) | `engine/files.mjs`, `tools/stencil.mjs` | required | manifest, catalogue, sidecars |
| `node:os` (`tmpdir`, `homedir`) | `engine/shot.mjs` | optional | temp page for the browser |
| `node:child_process` | `engine/shot.mjs` (browser, rsvg, Python) | optional | failure to start → SVG only, no abort |
| the same | `tools/examples.mjs`, `tools/build-skill.mjs --verify` | dev | starts `node` |
| `Atomics.wait` | `tools/stencil.mjs` (waiting for the lock) | required (extract) | standard in Node |
| Chrome/Edge paths (Windows, macOS, Linux, PATH, Playwright incl. `/opt/*/chromium-*`) | `engine/shot.mjs` | optional | `CHROME`, `PUPPETEER_EXECUTABLE_PATH`, `PLAYWRIGHT_BROWSERS_PATH`, `LOCALAPPDATA`; container detection reads `/.dockerenv`, `/run/.containerenv`, `/proc/1/cgroup`, `/proc/sys/…` (Linux only) |
| `rsvg-convert`, Python + `cairosvg` | `engine/shot.mjs` | optional | `RSVG_CONVERT`, `PYTHON` |
| Environment variables `INFRA_DIAGRAMS_ASSET_LIBRARY`, `BRANDS_LOCAL`, `INFRA_DIAGRAMS_PNG`, `INFRA_DIAGRAMS_CHROME_NO_SANDBOX` (the former names `ISO_ASSET_LIBRARY`, `ISO_PNG`, `ISO_CHROME_NO_SANDBOX` still work) | engine | required only when set | prefer the switches `--lib`, `--brands-local`, `--png` over variables |
| Project root from the module location, output `<project>/out` | `render.mjs` | required | in the package `./out` in the working folder, otherwise `--out` |
| `"library"` relative to the project root | `library.mjs` | required | use `--lib` in Cowork |
| Network | – | – | the runtime uses no network |
| Windows paths | `stencil.mjs`, `snapshot.mjs` | – | backslashes are normalised to `/`, ZIP paths via `path.posix` |
| Python 3 + Pillow + NumPy | `tools/asset.py`, `tools/gen/*.py` | dev | cropping new brand images |
| Python + Pillow on Windows | `tools/stencil_import.py` | dev/optional | batch import as PNG; does not recognise renamed stencils, `stencil.mjs` is the way to go |
| Review, promote, gallery, board, audience, catalogue | `tools/*.mjs` | dev | need Chrome for PNG |

Small portability fixes with no effect on the SVG: our own folder `walk`, more browser locations, Linux container
switches, a time limit for the browser, cleaning up the temp folder on errors too, and `render` no longer aborts
without a browser. `node tools/snapshot.mjs` before/after: `diff -rq` empty.

## Open questions and the diagnosis skill

Copy `skills/cowork-diagnose/` (`SKILL.md` + `diagnose.mjs`, 2 files, ≈ 26 KB) as a second personal skill to
`/Documents/Cowork/skills/cowork-diagnose/`. In Cowork: attach a stencil (`.vssx` or `.zip`) and say "run the
Cowork diagnosis". Copy the JSON block of the answer back into the repository/ticket.

| Open question | Answer in the report |
|---|---|
| Node version ≥ 18? ES modules? | `checks.runtime.node`, `nodeOk` |
| `fs`, `path`, `zlib`, `child_process`, `os`, `url`, `crypto`, `worker_threads` | `checks.modules.available`, functional tests in `tests` (zlib round trip, child process, worker) |
| Binary access to a `.vssx` from SharePoint | `checks.binaryRead`: size, SHA-256, ZIP entries, Visio masters, nested stencils (attach/fetch the file first) |
| Writing in the working folder, temp, skill folder | `checks.filesystem.*.writable`, free space |
| Largest writable file | `checks.maxWrite` (`--max-mb`) |
| Chromium/Playwright or another SVG→PNG route | `checks.renderers` with a real screenshot test, `pngBackend` |
| Run time, RAM, temp space | `checks.performance` (RAM, heap, cgroup), `--hold 120` for the run-time limit |
| Is the sandbox kept? | `checks.persistence.previousRun` on the second run |
| Network | `checks.network` (one HEAD request to `www.microsoft.com`) |
| Writing files back to SharePoint | cannot be checked by a script (an M365 function of the agent): ask the agent to upload `cowork-diagnose.json` to a SharePoint folder |

**Plan B if Cowork cannot fetch binary files into the sandbox:** stencils are then converted outside (on a
computer with a synced SharePoint folder: `node tools/stencil.mjs extract …`), and the skill uses only the
library. The library is plain text (SVG, JSON) and needs no binary access.

## Next steps

1. Run `cowork-diagnose` in Cowork, once with an attached stencil (your own or a licensed one whose licence
   allows this), once with `--hold 120`, and again after an hour (persistence). Add the report here under
   "Measurements".
2. Depending on the result: Node < 18 → report the values, check the target version (the engine uses nothing
   beyond Node 16.6 except the top-level `await` in `stencil.mjs`); no binary access → plan B; no browser →
   deliver SVG.
3. Create two SharePoint folders: A with the stencils (ideally individually as `.vssx`), B empty with write
   access. Building a catalogue in advance is no longer necessary; the first call sets up B (`init`).
4. `node tools/build-skill.mjs --verify` and copy `dist/skill/` to `/Documents/Cowork/skills/infra-diagrams/`;
   use a prompt from `examples/` as a test.
5. Let two agents fetch a new device at the same time and check `index.json` afterwards (`reindex` reports added
   entries).
6. Check in Cowork in which form the agent receives a folder listing from SharePoint (Graph `value`, text) and
   whether it can choose "do not replace" when uploading; if needed, extend the listing formats in
   `tools/stencil-index.mjs`.

## Measurements

**Copilot Cowork, 2026-11-25** (a real run of the skill: stencil → library → iso and 2D scenes → SharePoint):

| Fact | Value |
|---|---|
| Sandbox | Linux container, 1 CPU, about 4 GB RAM |
| Node.js | 24: `infra-diagrams.mjs` runs as is |
| Python | 3.12 with Pillow; no rsvg-convert, Inkscape or ImageMagick |
| Installs, version queries | commands containing `pip`/`npm install` or version queries are rejected |
| Browser | Playwright Chromium at `/opt/docgen-browsers/chromium-1208/`; PNG worked with `PLAYWRIGHT_BROWSERS_PATH=/opt/docgen-browsers`, `INFRA_DIAGRAMS_CHROME_NO_SANDBOX=1`, `INFRA_DIAGRAMS_PNG=chrome` (now detected without them) |
| PNG time | iso about 14 s, 2D under 2 s |
| Skill files | not in the sandbox by themselves: the agent downloads `infra-diagrams.mjs` and `infra-diagrams-data.json` from the skill folder |
| SharePoint | no direct writes, only the agent's file functions; an upload cannot replace a file (change = download, modify, write back) |
| Downloads | at some point blocked by an organisational device policy while uploads still worked: work with what is local, note it in the journal |
| Stencil formats (5 stencils) | 577 masters with EMF, 2 tape library fronts as JPEG (738 × 200 px), 2 rears as PNG with transparency (1200 × 357 px), 6 geometry-only masters (rack enclosures, placeholders) |

Problems found in that run and fixed since: the brand id `cisco` was missing (iso stopped at
`faces.top.brand.id`; now in `brands.json`, and any unknown id renders as text with a warning); `"use": "text"`
gave an unhelpful error (now: write `"kind": "text"`; unknown names list close matches); masters with a JPEG or PNG body
(tape library) could not be converted, and with several raster images the first instead of the largest was taken
(now the largest is embedded unchanged, geometry-only and TIFF masters get a clear message, the catalogue records
the body format; see [stencils.md](stencils.md)); the iso axes had to be found
with test scenes (now in the README, "Iso coordinates and axes"); PNG needed three variables (now detected).

Tested locally: Windows 11, Node 22 (package, diagnosis, Chrome PNG); the Linux detection with simulated paths
(`build-skill --verify`). Not tested: Node 18/20, rsvg-convert and cairosvg (none installed).
