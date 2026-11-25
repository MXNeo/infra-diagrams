"""Deterministic asset pipeline: raw image -> cleaned PNG in assets/, recorded in assets/manifest.json.

python tools/asset.py <name> <source> [ops...]
  <name> "local/<x>" writes assets/local/<x>.png with its own assets/local/manifest.json (own images, not versioned)
  --crop x0 y0 x1 y1      crop to box (pixels of the current image)
  --inset px              cut px from every side
  --trim [tol]            remove uniform border (alpha, or colour of the corner pixel)
  --bg-alpha tol          flood-fill background from the corners to transparent
  --warp x1 y1 x2 y2 x3 y3 x4 y4 W H   perspective-rectify corners TL TR BR BL to W x H
  --tint #rrggbb          recolour every visible pixel, keep alpha
  --round r               round corners with radius r px (transparent outside)
  --grid                  also write out/<name>-grid.png with a coordinate grid (for picking crops)

Ops run in the order given. Re-running with the manifest entry reproduces the asset exactly.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / 'assets' / 'manifest.json'


def trim(im, tol=12):
    a = np.asarray(im).astype(int)
    if (a[..., 3] < 250).any() and a[0, 0, 3] < 250:
        mask = a[..., 3] > tol
    else:
        mask = np.abs(a[..., :3] - a[0, 0, :3]).max(axis=2) > tol
    ys, xs = np.nonzero(mask)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def bg_alpha(im, tol=24):
    a = np.asarray(im).copy()
    h, w = a.shape[:2]
    rgb = a[..., :3].astype(int)
    seen = np.zeros((h, w), bool)
    stack = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    while stack:
        x, y = stack.pop()
        if seen[y, x]:
            continue
        seen[y, x] = True
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny, nx] and np.abs(rgb[ny, nx] - rgb[y, x]).max() <= tol:
                stack.append((nx, ny))
    a[seen, 3] = 0
    return Image.fromarray(a)


def warp(im, pts, W, H):
    import cv2
    src = np.float32(np.array(pts).reshape(4, 2))
    dst = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    M = cv2.getPerspectiveTransform(src, dst)
    out = cv2.warpPerspective(np.asarray(im), M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return Image.fromarray(out)


def tint(im, hexcol):
    c = tuple(int(hexcol.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4))
    a = np.asarray(im).copy()
    a[..., :3] = c
    return Image.fromarray(a)


def round_corners(im, r):
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    a = np.asarray(im).copy()
    a[..., 3] = np.minimum(a[..., 3], np.asarray(mask))
    return Image.fromarray(a)


def grid(im, path, step=None):
    step = step or max(10, round(max(im.size) / 20 / 10) * 10)
    s = max(1, 900 // max(im.size))
    g = Image.new('RGBA', im.size, (255, 0, 255, 255))
    g.alpha_composite(im)
    g = g.resize((im.width * s, im.height * s), Image.NEAREST)
    d = ImageDraw.Draw(g)
    for x in range(0, im.width, step):
        d.line([(x * s, 0), (x * s, g.height)], fill=(0, 160, 255, 255), width=1)
        d.text((x * s + 2, 2), str(x), fill=(0, 0, 0, 255))
    for y in range(0, im.height, step):
        d.line([(0, y * s), (g.width, y * s)], fill=(0, 160, 255, 255), width=1)
        d.text((2, y * s + 2), str(y), fill=(0, 0, 0, 255))
    path.parent.mkdir(parents=True, exist_ok=True)
    g.save(path)


def run(name, source, argv):
    im = Image.open(ROOT / source if not Path(source).is_absolute() else source).convert('RGBA')
    ops, i, want_grid = [], 0, False
    while i < len(argv):
        op = argv[i]
        if op == '--grid':
            want_grid = True; i += 1; continue
        n = {'--crop': 4, '--inset': 1, '--trim': None, '--bg-alpha': 1, '--warp': 10, '--tint': 1, '--round': 1}[op]
        if n is None:
            n = 1 if i + 1 < len(argv) and not argv[i + 1].startswith('--') else 0
        args = argv[i + 1:i + 1 + n]
        i += 1 + n
        ops.append([op[2:]] + args)
        if op == '--crop':
            im = im.crop(tuple(int(v) for v in args))
        elif op == '--inset':
            p = int(args[0]); im = im.crop((p, p, im.width - p, im.height - p))
        elif op == '--trim':
            im = trim(im, int(args[0]) if args else 12)
        elif op == '--bg-alpha':
            im = bg_alpha(im, int(args[0]))
        elif op == '--warp':
            v = [int(x) for x in args]; im = warp(im, v[:8], v[8], v[9])
        elif op == '--tint':
            im = tint(im, args[0])
        elif op == '--round':
            im = round_corners(im, int(args[0]))
    out = ROOT / 'assets' / f'{name}.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out)
    # own images under assets/local/ (not versioned) get their own manifest there, never in the shared one
    local = name.startswith('local/')
    mf = ROOT / 'assets' / 'local' / 'manifest.json' if local else MANIFEST
    key = name[len('local/'):] if local else name
    manifest = json.loads(mf.read_text('utf-8')) if mf.exists() else {}
    manifest[key] = {'source': str(source).replace('\\', '/'), 'ops': ops, 'size': list(im.size)}
    mf.write_text(json.dumps(manifest, indent=2) + '\n', 'utf-8')
    if want_grid:
        grid(im, ROOT / 'out' / f'{name}-grid.png')
    print(f'assets/{name}.png {im.size[0]}x{im.size[1]}')


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(__doc__); sys.exit(1)
    run(sys.argv[1], sys.argv[2], sys.argv[3:])
