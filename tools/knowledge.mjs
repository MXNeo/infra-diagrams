// Shared knowledge of a workspace (folder B): knowledge/ is the common memory of every agent session that works in
// it. tools/workspace.mjs init creates these files only when they are missing and never overwrites them; after
// that only the sessions change them (journal: one new file per session; curated files: download, modify, write
// back). Generic on purpose: no company, person or folder names. Sandbox facts are examples with date placeholders.
export const KNOWLEDGE_DIR = 'knowledge';
export const KNOWLEDGE_JOURNAL = 'knowledge/journal';

const README = `# Shared knowledge of this workspace

The common memory of every session (agent or person) that works with the infra-diagrams skill in this workspace.
The skill created these files once (\`init\`); since then only the sessions add to them. Read them at the start of
every session, before exploring anything yourself: a fact written here with a check date does not need to be checked
again, unless it fails.

## Reading order

1. \`knowledge/README.md\` (this file): the rules for reading and writing
2. \`knowledge/sandbox.md\`: what the sandbox can do, with check dates
3. \`knowledge/workflow.md\`: the proven flow fetch → process → upload, and the specifics of the file store
4. \`knowledge/lessons.md\`: verified rules for scenes and the engine
5. \`knowledge/scenes.md\`: catalogue of finished scenes; look for a template before writing a new scene
6. \`knowledge/fronts.md\`: which device front was chosen for which device; take the same one
7. \`knowledge/journal/\`: only when needed, newest first

## Write rules

- **Journal:** exactly one NEW file per session, \`knowledge/journal/YYYY-MM-DD-<initials>-<topic>.md\` (template:
  \`knowledge/journal/TEMPLATE.md\`). Never edit an existing journal file, not even your own from an earlier session.
- **Curated files** (\`sandbox.md\`, \`workflow.md\`, \`lessons.md\`, \`scenes.md\`, \`fronts.md\`, this README): change them only by
  download → modify → write back in place. Download right before changing; if the file changed in the meantime
  (conflict), download it again and merge your change into the newer version.
- **Never delete, rename or blindly overwrite** anything here. If the file store cannot replace a file on upload,
  write the modified download back in place; never create copies such as \`lessons (1).md\`.
- **lessons.md:** only verified rules, each with the date it was checked and how. Assumptions, guesses and open
  questions go into the journal.
- **sandbox.md:** facts with a check date. Checked again: update the date. A fact no longer holds: correct it (new
  date) instead of adding a contradicting line.
- Keep it short and generic: no customer or personal data, no secrets, no licensed vendor material.
- What proves itself in several journals moves into \`lessons.md\`; what holds for every workspace belongs in the
  skill itself (tell its maintainer).
`;

const SANDBOX = `# Sandbox capabilities

Facts about the sandbox the agent runs in, each with the date it was last checked. The values below are an
**example** of a Linux agent sandbox: replace each with what you checked yourself and set the date; leave a fact on
\`unchecked\` until then. \`node infra-diagrams.mjs check\` reports Node, the PNG renderer, the browser it found and
whether \`--no-sandbox\` is used.

| Fact | Value (example) | Checked |
|---|---|---|
| Operating system | Linux container | YYYY-MM-DD |
| CPU / RAM | 1 CPU, about 4 GB | YYYY-MM-DD |
| Node.js | present, runs \`infra-diagrams.mjs\` as is | YYYY-MM-DD |
| Python | Python 3 with Pillow | YYYY-MM-DD |
| Package installs (pip, npm) | blocked: commands containing them are rejected | YYYY-MM-DD |
| Version queries (\`--version\`) | blocked | YYYY-MM-DD |
| Browser for PNG | preinstalled Playwright Chromium (\`/opt/<folder>/chromium-<rev>/\`), found by \`check\` | YYYY-MM-DD |
| PNG export | backend \`chrome\`; iso about 14 s, 2D under 2 s | YYYY-MM-DD |
| rsvg-convert, Inkscape, ImageMagick | not present | YYYY-MM-DD |
| Skill files in the sandbox | not there by themselves: download \`infra-diagrams.mjs\` and \`infra-diagrams-data.json\` | YYYY-MM-DD |
| Writing to the file store | only through the agent's file functions; an upload cannot replace a file | YYYY-MM-DD |
| Downloads from the file store | may be blocked by a device policy while uploads still work | YYYY-MM-DD |
| Sandbox kept between sessions | unchecked | – |

## Environment variables (fallback only)

The skill finds the browser and decides on \`--no-sandbox\` by itself. Only if \`check\` reports no PNG renderer or the
PNG fails, set them for the call and note here which ones were needed (with date):
\`PLAYWRIGHT_BROWSERS_PATH=<folder with chromium-*>\`, \`INFRA_DIAGRAMS_CHROME_NO_SANDBOX=1\`, \`INFRA_DIAGRAMS_PNG=chrome\`.
`;

const WORKFLOW = `# Workflow

The flow that works in this workspace: fetch → process locally → upload. The skill's own instructions (\`SKILL.md\`,
\`cowork.md\`) have the details; note here only what is specific to this workspace, with a date.

## 1. Fetch (session start)

1. Engine: if \`infra-diagrams.mjs\` and \`infra-diagrams-data.json\` are not in the sandbox, download both from the
   skill folder into one local folder (e.g. \`skill/\`), side by side; then \`node skill/infra-diagrams.mjs check\`.
2. Read \`knowledge/\` (order in \`knowledge/README.md\`).
3. Fetch into \`work/B/\` (same paths as here): \`infra-diagrams.json\`, \`brands.local.json\`, \`library/index.json\`,
   \`stencils/stencil-index.json\`; library files and scenes only when needed.
4. \`status --workspace work/B --json\`: \`next\` names the next step.

## 2. Process (locally)

Real device first: library (\`stencil lib\`), then the stencil catalogue (\`stencil search\`, \`fmt\` = format of the
front), only then fetch one stencil and \`stencil extract\`; a generic component only when neither has the device.
Before a new scene: a template from \`knowledge/scenes.md\`. Render with \`--workspace work/B --json\`. One script run
per task with a short JSON summary; big outputs into files.

If downloads are blocked (organisational policy; uploads may still work): continue with what is local and note it
in the journal.

## 3. Upload (session end)

1. Images (\`out/\`) and the scene (\`scenes/\`): exactly the paths under \`"upload"\`, each to its \`"to"\`.
2. Library files (\`library/<vendor>/<slug>.svg|json\`) and catalogue sidecars (\`stencils/indexed/\`).
3. The shared indexes last: download \`library/index.json\` and \`stencils/stencil-index.json\` again, run
   \`stencil reindex --workspace work/B\` and \`stencil catalog --workspace work/B\`, then upload.
4. Knowledge: one new journal file, a line in \`scenes.md\`, verified rules in \`lessons.md\`.

## File store specifics (e.g. SharePoint)

- Not a file system: scripts never write there; only the agent's file functions do.
- An upload cannot replace an existing file. To change one: download it, modify the copy, write it back in place.
- Upload only what \`"upload"\` lists; files reported \`unchanged\` stay as they are.
- Indexes last, freshly downloaded and merged (\`reindex\`, \`catalog\`); never \`--prune\`.
- Never delete or rename anything; never write into the stencil folder.
`;

const LESSONS = `# Lessons (verified)

Rules verified in this workspace. Only verified rules, each with the date it was checked and how; assumptions and
open questions go into the journal. Add at the bottom (download → add → write back), correct a rule instead of
contradicting it. Format, one line per rule:

\`- **YYYY-MM-DD** · <engine | iso | 2D | rack | stencils | workflow> · <the rule in one sentence> · checked by: <how>\`

<!-- example, delete with the first real rule:
- **YYYY-MM-DD** · iso · Device fronts face +y (lower left on screen) · checked by: test scene scenes/test-axes.json
-->
`;

const SCENES = `# Scenes

Catalogue of the scenes in \`scenes/\`. Before writing a new scene, look here for one to start from. One line per
scene, added at the bottom (download → add → write back).

| Date | Scene file | Views | Description | Reusable as template |
|---|---|---|---|---|
`;

const JOURNAL_TEMPLATE = `# YYYY-MM-DD · <initials> · <topic>

<!-- Copy to knowledge/journal/YYYY-MM-DD-<initials>-<topic>.md: one new file per session, never edited afterwards. -->

## Task

What the user asked for (in one or two sentences, no customer data).

## What had to be explored

What was not in \`knowledge/\` and had to be found out (commands, test scenes, failures and their fix).

## Result

Files written (scenes, images, library entries), what worked.

## Assumptions

What was assumed without checking.

## Open points

What is left, and candidates for \`lessons.md\` once verified.
`;

// relative path in the workspace -> content
const FRONTS = `# Device fronts in use

Which front stands for which device, so that the next session takes the same one without searching again. One line per
device the first time it is drawn with a front of the library (or when the user decides otherwise); look here first,
before \`stencil lib\` and \`stencil search\`. Names only, no images.

- The closed **bezel** is the default. Drive bays only when the user asks for them (then a line of its own).
- "Standard" devices: what is drawn when the user only says "a standard rack server" (vendor, height).
- A front that does not exist or may not be converted is written down too ("no bezel in the stencils", "generic front").

| Device (as the user calls it) | Height | Front (\`lib:…\` or "generic") | Kind | Why / decided by | Date |
|---|---|---|---|---|---|
| example: standard rack server | 2 U | lib:<vendor>/<slug> | bezel | default of the team | YYYY-MM-DD |
`;

export const KNOWLEDGE_FILES = {
  'knowledge/README.md': README,
  'knowledge/sandbox.md': SANDBOX,
  'knowledge/workflow.md': WORKFLOW,
  'knowledge/lessons.md': LESSONS,
  'knowledge/scenes.md': SCENES,
  'knowledge/fronts.md': FRONTS,
  'knowledge/journal/TEMPLATE.md': JOURNAL_TEMPLATE,
};
