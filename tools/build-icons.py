"""Dedupe exported deck icons into assets/icons and write placements for catalog building.

Usage: python build-icons.py <icons-raw dir> <assets/icons dir> <placements.json>
"""
import hashlib
import json
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFilter

raw_dir, out_dir, placements_path = sys.argv[1:4]
manifest = json.load(open(os.path.join(raw_dir, "manifest.json"), encoding="utf-8-sig"))

os.makedirs(out_dir, exist_ok=True)
for f in os.listdir(out_dir):
    if f.endswith(".png"):
        os.remove(os.path.join(out_dir, f))


def strip_gray_background(im):
    """Some deck pictures carry a flat light-gray square. Flood-fill it from the corners to transparent."""
    r, g, b, a = im.getpixel((0, 0))
    if a < 250 or not (225 <= r <= 252 and abs(r - g) <= 3 and abs(g - b) <= 3):
        return im
    w, h = im.size
    work = im.copy()
    for corner in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if work.getpixel(corner)[3] == 255:
            ImageDraw.floodfill(work, corner, (r, g, b, 0), thresh=14)
    work.putalpha(work.getchannel("A").filter(ImageFilter.MinFilter(3)))  # shave the anti-aliased gray halo
    # clear enclosed pockets of the same gray that the corner fill cannot reach
    pixels = work.load()
    for y in range(h):
        for x in range(w):
            pr, pg, pb, pa = pixels[x, y]
            if pa and abs(pr - r) <= 8 and abs(pg - g) <= 8 and abs(pb - b) <= 8:
                pixels[x, y] = (pr, pg, pb, 0)
    return work


def shrink(src, dest, px):
    """Resize to px on the long edge (Lanczos) and quantize to an 8-bit palette with alpha."""
    im = strip_gray_background(Image.open(src).convert("RGBA"))
    im.thumbnail((px, px), Image.LANCZOS)
    q = im.quantize(colors=128, method=Image.FASTOCTREE, dither=Image.NONE)
    q.save(dest, optimize=True)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def digest(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


placements = []
seen = {}
alt_counts = {}

slide1 = sorted((m for m in manifest if m["slide"] == 1), key=lambda m: (m["top"], m["left"]))
slide2 = sorted((m for m in manifest if m["slide"] == 2), key=lambda m: m["top"])

hero_names = ["hero-cowork", "hero-code", "hero-autopilot"]
heroes = sorted((m for m in slide1 if not m["alt"].strip()), key=lambda m: m["left"])
assert len(heroes) == 3, f"expected 3 hero icons, found {len(heroes)}"
hero_map = {m["shape"]: hero_names[i] for i, m in enumerate(heroes)}

layer_ids = ["layer-l1", "layer-l2", "layer-l3", "layer-l4", "layer-l5", "layer-l6", "layer-t1", "layer-t2", "layer-t3"]
assert len(slide2) == 9, f"expected 9 layer icons on slide 2, found {len(slide2)}"
layer_map = {m["shape"]: layer_ids[i] for i, m in enumerate(slide2)}

for m in slide1 + slide2:
    path = os.path.join(raw_dir, m["file"])
    h = digest(path)
    if m["slide"] == 2:
        icon_id = layer_map[m["shape"]]
    elif m["shape"] in hero_map:
        icon_id = hero_map[m["shape"]]
    else:
        key = (m["alt"], h)
        if key in seen:
            icon_id = seen[key]
        else:
            base = slug(m["alt"]) or "icon"
            alt_counts[base] = alt_counts.get(base, 0) + 1
            icon_id = base if alt_counts[base] == 1 else f"{base}-{alt_counts[base]}"
            seen[key] = icon_id
    dest = os.path.join(out_dir, icon_id + ".png")
    if not os.path.exists(dest):
        shrink(path, dest, 120 if m["slide"] == 2 else 72)
    placements.append({"id": icon_id, "slide": m["slide"], "shape": m["shape"], "alt": m["alt"], "left": m["left"], "top": m["top"], "width": m["width"]})

json.dump(placements, open(placements_path, "w", encoding="utf-8"), indent=1)
total = sum(os.path.getsize(os.path.join(out_dir, f)) for f in os.listdir(out_dir))
print(f"{len(placements)} placements -> {len(set(p['id'] for p in placements))} distinct icons, {total/1024:.0f} KB")
for f in sorted(os.listdir(out_dir)):
    print(f"  {f:28s} {os.path.getsize(os.path.join(out_dir, f))/1024:6.1f} KB")
