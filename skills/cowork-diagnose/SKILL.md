---
name: cowork-diagnose
description: Checks the runtime environment of this skill sandbox (Node.js version, modules, write access, large files, reading an attached .vssx/.zip, memory, browser/Python for PNG, network, persistence) and prints a report as text and JSON. Use when the user says "Cowork diagnosis", "check the runtime" or "test the sandbox".
---

# cowork-diagnose

One script, no dependencies: `diagnose.mjs`. It changes nothing except test files in temp folders (deleted
afterwards), one small marker file `.cowork-diagnose-marker.json` each in the home and temp folder (for the
persistence test) and the report `cowork-diagnose.json` in the working folder.

## Steps

1. If the user attached a file (e.g. a Visio stencil `.vssx` or a `.zip`), fetch it into the working folder with
   the file functions and note its path.
2. Run (working folder = current folder):
   ```sh
   node diagnose.mjs --file <path-of-the-attached-file>
   ```
   Without an attachment: `node diagnose.mjs` (looks for `.vssx`/`.zip` only in the working folder and in typical
   upload folders). Options: `--max-mb 256` (write test up to 256 MB, default 64), `--hold 120` (checks whether a
   2-minute run survives), `--no-net` (no network test), `--no-browser` (no screenshot test), `--work <folder>`
   (also check whether this folder is writable), `--redact` (home folder as `~`, user names in paths as `<user>`).
3. Show the user the text part and print the block between `----- BEGIN COWORK-DIAGNOSE JSON -----` and
   `----- END COWORK-DIAGNOSE JSON -----` **completely and unchanged**, so they can copy it back. If possible, also
   provide `cowork-diagnose.json` as a file (OneDrive/SharePoint).

   **Privacy:** the report contains user names and paths (working folder, `HOME`, `USERPROFILE`, `PATH`, temp
   folder). Point this out to the user: before publishing it (issue, forum, chat with third parties), mask these
   details or regenerate the report with `node diagnose.mjs --redact …`. `"redacted"` in the JSON shows whether
   this was done.
4. If `node` does not run at all: report that, and also run `node --version`, `python3 --version` and `uname -a`
   (or `ver`) and show the output.
5. Repeat the run after about an hour in a new conversation: `persistence.previousRun` shows whether files in the
   sandbox are kept.

## What is checked

| Area | Check |
|---|---|
| runtime | Node version (≥ 18 required), platform, root, working folder, names of environment variables (no values except paths) |
| modules | fs, path, zlib, child_process, os, url, crypto, worker_threads, https; zlib round trip, child process, worker |
| filesystem / maxWrite | temp, working folder, home, skill folder writable, free space, writing a large file |
| binaryRead | read the file as binary, SHA-256, ZIP entries, Visio masters, nested `.vssx` inside `.zip` |
| performance | SHA-256, JSON, zlib; RAM, heap limit, CPUs, cgroup limits |
| renderers | Chrome/Edge/Chromium/Playwright (with screenshot test), rsvg-convert, Inkscape, ImageMagick, Python with Pillow/cairosvg |
| network | one HEAD request to `https://www.microsoft.com/` (8 s timeout); errors are only reported |
| persistence | marker from an earlier run found? |

Each check runs on its own; if one fails, the error is in the report and the others keep running.
