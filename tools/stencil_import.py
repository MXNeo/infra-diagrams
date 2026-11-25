"""Visio stencils (.vssx) -> asset library (PNG per master + index.json).

    python tools/stencil_import.py <stencil.vssx | folder with .vssx | .zip> <library-folder> [--vendor dell] [--width 1600] [--filter R760]

Each stencil master becomes one PNG (its largest embedded image, rendered from EMF/WMF/PNG),
indexed in <library>/index.json with vendor, stencil, name, view (front/rear/other), rack units and size.
The library is a plain folder (local, OneDrive/SharePoint-synced, or copied into a working directory);
the engine only ever reads the PNGs. EMF rendering needs Pillow on Windows; PNG/JPG media work everywhere.

Licence: vendor stencils are usually licensed for creating diagrams only and must not be redistributed.
Keep the library internal (SharePoint/OneDrive), never in a public repository.
"""
import io, json, os, re, sys, zipfile
from PIL import Image

RACK_ASPECT = 10.86  # 19" front width / 1U height (body incl. ears ~ 482.6 / 44.45 mm)


def arg(flag, default=None):
    if flag in sys.argv:
        i = sys.argv.index(flag); v = sys.argv[i + 1]; del sys.argv[i:i + 2]; return v
    return default


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def rels(z, path):
    try:
        x = z.read(path).decode('utf8')
    except KeyError:
        return {}
    out = {}
    for tag in re.findall(r'<Relationship\b[^>]*>', x):
        i, t = re.search(r'Id="([^"]+)"', tag), re.search(r'Target="([^"]+)"', tag)
        if i and t: out[i.group(1)] = t.group(1)
    return out


Image.MAX_IMAGE_PIXELS = None  # stencil EMFs report huge native frames; we render them scaled down


def render(data, ext, width):
    im = Image.open(io.BytesIO(data))
    if ext in ('emf', 'wmf'):
        d = im.info.get('dpi', 72); d = d[0] if isinstance(d, tuple) else d
        im.load(dpi=max(1, -(-int(d * width * 1.5) // max(im.size))))  # render a bit larger, then downscale
    im = im.convert('RGBA')
    k = width / max(im.size)
    if k < 1: im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def stencil(path_or_bytes, name, vendor, lib, width, flt, index):
    z = zipfile.ZipFile(path_or_bytes)
    mx = z.read('visio/masters/masters.xml').decode('utf8')
    mrels = rels(z, 'visio/masters/_rels/masters.xml.rels')
    n = 0
    for block in re.findall(r'<Master\b.*?</Master>', mx, re.S):
        nm = re.search(r'NameU=[\'"]([^\'"]*)[\'"]', block); rid = re.search(r'r:id=[\'"](rId\d+)[\'"]', block)
        if not nm or not rid or rid.group(1) not in mrels: continue
        mname, mfile = nm.group(1), mrels[rid.group(1)]
        if flt and flt.lower() not in mname.lower(): continue
        media = [t for t in rels(z, f'visio/masters/_rels/{mfile}.rels').values() if '/media/' in t]
        # the device body is the embedded image with the largest native frame (others: LED strips, labels)
        sized = []
        for m in media:
            p = os.path.normpath(os.path.join('visio/masters', m)).replace('\\', '/')
            try:
                w, h = Image.open(io.BytesIO(z.read(p))).size; sized.append((w * h, p))
            except Exception as e:
                print(f'  skip {mname} ({p}): {e}')
        if not sized: continue
        p = max(sized)[1]
        try:
            best = render(z.read(p), p.rsplit('.', 1)[-1].lower(), width)
        except Exception as e:
            print(f'  skip {mname} ({p}): {e}'); continue
        # a bezel (front cover, e.g. "2U 16G Bezel") is a front; rack units from the name ("1U" … "4U") if it says so
        view = 'front' if re.search(r'\b(front|bezel)\b', mname, re.I) else 'rear' if re.search(r'\brear\b', mname, re.I) else 'other'
        named = re.search(r'(?:^|[^\w.])([1-4])\s?U\b', mname, re.I)
        u = (int(named.group(1)) if named else max(1, round(RACK_ASPECT * best.height / best.width)) if best.width > best.height * 3 else None) if view != 'other' else None
        rel = f'{vendor}/{slug(name)}/{slug(mname)}.png'
        os.makedirs(os.path.dirname(os.path.join(lib, rel)), exist_ok=True)
        best.save(os.path.join(lib, rel))
        index[f'{vendor}/{slug(mname)}'] = {'vendor': vendor, 'stencil': name, 'name': mname, 'view': view, 'u': u,
                                            'file': rel, 'size': [best.width, best.height]}
        n += 1
    print(f'{name}: {n} assets')


def main():
    vendor, width, flt = arg('--vendor'), int(arg('--width', 1600)), arg('--filter')
    src, lib = sys.argv[1], sys.argv[2]
    os.makedirs(lib, exist_ok=True)
    ipath = os.path.join(lib, 'index.json')
    index = json.load(open(ipath, encoding='utf8')) if os.path.exists(ipath) else {}
    items = []
    if os.path.isdir(src):
        for r, _, fs in os.walk(src):
            items += [os.path.join(r, f) for f in fs if f.lower().endswith(('.vssx', '.zip'))]
    else:
        items = [src]
    for it in sorted(items):
        if it.lower().endswith('.zip'):
            with zipfile.ZipFile(it) as outer:
                for inner in outer.namelist():
                    if inner.lower().endswith('.vssx'):
                        name = os.path.splitext(os.path.basename(inner))[0]
                        stencil(io.BytesIO(outer.read(inner)), name, vendor or slug(name.split('-')[0]), lib, width, flt, index)
        else:
            name = os.path.splitext(os.path.basename(it))[0]
            stencil(it, name, vendor or slug(name.split('-')[0]), lib, width, flt, index)
    json.dump(dict(sorted(index.items())), open(ipath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    print(f'index: {len(index)} assets -> {ipath}')


if __name__ == '__main__':
    main()
