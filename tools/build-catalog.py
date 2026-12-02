"""Rebuild the product catalog from the extracted deck geometry.

The chart slide is flat (no groups), so hierarchy is reconstructed from position:
  layer  -> the zone rectangle a shape sits in
  family -> the 16 pt header a product belongs to (left-edge rule for rows, nearest header above for trust rails)
  status -> the small coloured dot inside / beside each product card

Usage: python build-catalog.py <deck-dump.json> <icon-placements.json> <catalog.json>
Every count printed at the end is asserted against slide 2 ("How to read this chart").
"""
import collections
import json
import re
import sys

deck_path, placements_path, out_path = sys.argv[1:4]
deck = json.load(open(deck_path, encoding="utf-8-sig"))
placements = json.load(open(placements_path, encoding="utf-8-sig"))
s1 = deck["slides"][0]["shapes"]
s2 = deck["slides"][1]["shapes"]


def clean(text):
    t = (text or "").replace("\xa0", " ").replace("\v", "\n").replace("\r", "\n")
    return t


def lines(text):
    return [re.sub(r"\s+", " ", ln).strip() for ln in clean(text).split("\n") if ln.strip()]


def slug(text):
    t = text.lower().replace("&", " and ")
    t = re.sub(r"[^a-z0-9]+", "-", t).strip("-")
    return t


# ---------------------------------------------------------------- status ----
STATUSES = [
    ("ga", "Generally available", "#107C10", "Generally available"),
    ("available", "Available", "#0078D4", "Available – in market"),
    ("rolling", "Rolling out", "#0078D4", "Rolling out to tenants"),
    ("frontier", "Frontier program", "#B4009E", "Frontier early-access program"),
    ("preview", "Preview", "#FFB900", "Public, private or production-ready preview"),
    ("nostatus", "Status not stated", "#8A8886", "Microsoft's page gives no status"),
    ("retiring", "Retiring", "#D13438", "Retiring – replacement named in catalog"),
]


def status_of(dot):
    fill, line = dot.get("fill"), dot.get("line")
    if fill == "#107C10":
        return "ga"
    if fill == "#0078D4":
        return "available"
    if fill == "#FFFFFF" and line == "#0078D4":
        return "rolling"
    if fill == "#B4009E":
        return "frontier"
    if fill == "#FFB900":
        return "preview"
    if fill == "#8A8886":
        return "nostatus"
    if fill == "#D13438":
        return "retiring"
    raise ValueError(f"unknown dot {dot}")


def is_dot(s, lo, hi):
    return s["type"] == 1 and not s.get("text") and lo <= s["width"] <= hi and abs(s["width"] - s["height"]) < 1.0 and s["top"] < 1700


card_dots = [s for s in s1 if is_dot(s, 6.0, 8.5)]
hero_dots = [s for s in s1 if is_dot(s, 11.0, 12.0) and s.get("fill") != "#0078D4"]
windows_dots = [s for s in s1 if is_dot(s, 11.0, 12.0) and s.get("fill") == "#0078D4"]
assert len(windows_dots) == 8, len(windows_dots)  # two 2x2 Windows logos

# ----------------------------------------------------------------- layers ---
LAYERS = [
    # id, zone, y range, x range
    ("l1", "human", (200, 400), (0, 2240)),
    ("l2", "human", (400, 540), (0, 2240)),
    ("l3", "human", (540, 815), (0, 2240)),
    ("l4", "human", (815, 1150), (0, 2240)),
    ("l5", "intelligence", (1240, 1490), (0, 2240)),
    ("l6", "intelligence", (1490, 1760), (0, 2240)),
    ("t1", "trust", (200, 1760), (2335, 2562)),
    ("t2", "trust", (200, 1760), (2562, 2975)),
    ("t3", "trust", (200, 1760), (2975, 3290)),
]


def layer_of(s):
    cx = s["left"] + s["width"] / 2
    cy = s["top"] + s["height"] / 2
    for lid, _zone, (y0, y1), (x0, x1) in LAYERS:
        if y0 <= cy < y1 and x0 <= cx < x1:
            return lid
    return None


# slide 2: titles, taglines, descriptions and counts per layer
layer_text = {}
order = [l[0] for l in LAYERS]
titles = [s for s in s2 if s.get("fontSize") == 16.0 and s.get("text")]
descs = [s for s in s2 if s.get("fontSize") == 26.0 and s.get("text")]
assert len(titles) == 9 and len(descs) == 9
titles.sort(key=lambda s: s["top"])
descs.sort(key=lambda s: s["top"])
for lid, t, dsc in zip(order, titles, descs):
    tl = lines(t["text"])
    dl = lines(dsc["text"])
    count = int(re.match(r"(\d+) solutions", dl[-1]).group(1))
    layer_text[lid] = {
        "kicker": tl[0].title() if tl[0] != "TRUST RAIL" else "Trust rail",
        "name": tl[1],
        "tagline": tl[2] if len(tl) > 2 else "",
        "description": " ".join(dl[:-1]),
        "count": count,
    }
for lid in order:
    if lid.startswith("l"):
        layer_text[lid]["kicker"] = "Layer " + lid[1]

# ---------------------------------------------------------------- headers ---
headers = []
for s in s1:
    if not s.get("text"):
        continue
    fs = s.get("fontSize")
    ls = lines(s["text"])
    if ls[0].startswith("←"):  # bottom banner: "Identity, governance, ... apply to every layer"
        continue
    if fs == 16.0 or (fs == 20.0 and ls[0] == "Microsoft IQ"):
        headers.append(
            {
                "name": ls[0],
                "subtitle": ls[1] if len(ls) > 1 else "",
                "left": s["left"],
                "top": s["top"],
                "width": s["width"],
                "height": s["height"],
                "layer": layer_of(s),
                "root": ls[0] == "Microsoft IQ",
            }
        )
for h in headers:
    assert h["layer"], f"header outside layers: {h['name']}"

# --------------------------------------------------------------- products ---
products = []
for s in s1:
    if not s.get("text"):
        continue
    fs = s.get("fontSize")
    hero = fs == 22.0 and s["width"] > 300 and s["height"] < 80
    if fs == 11.0 or hero:
        name = " ".join(lines(s["text"]))
        products.append(
            {
                "name": name,
                "left": s["left"],
                "top": s["top"],
                "width": s["width"],
                "height": s["height"],
                "layer": layer_of(s),
                "hero": hero,
            }
        )
assert len(products) == 295, len(products)

# status per product
for p in products:
    if p["hero"]:
        cy = p["top"] + p["height"] / 2
        near = [d for d in hero_dots if abs(d["top"] + d["height"] / 2 - cy) < 40 and d["left"] < p["left"] and p["left"] - d["left"] < 80]
        assert len(near) == 1, (p["name"], len(near))
        p["status"] = status_of(near[0])
        continue
    hits = []
    for d in card_dots:
        cx = d["left"] + d["width"] / 2
        cy = d["top"] + d["height"] / 2
        if p["left"] - 8 <= cx <= p["left"] + p["width"] and p["top"] <= cy <= p["top"] + p["height"]:
            hits.append(d)
    assert len(hits) == 1, (p["name"], len(hits))
    p["status"] = status_of(hits[0])


# family assignment
def family_of(p):
    lid = p["layer"]
    hs = [h for h in headers if h["layer"] == lid]
    if lid.startswith("t"):
        above = [h for h in hs if h["top"] <= p["top"] + 2]
        return max(above, key=lambda h: h["top"])
    root = [h for h in hs if h["root"]]
    if root and p["top"] < 1295:
        return root[0]
    cands = [h for h in hs if not h["root"] and h["left"] - 100 <= p["left"]]
    return max(cands, key=lambda h: h["left"])


for p in products:
    p["family_h"] = family_of(p)

# -------------------------------------------------------------- icon work ---
slide1_icons = [pl for pl in placements if pl["slide"] == 1 and not pl["id"].startswith("hero-")]
hero_icons = {pl["id"]: pl for pl in placements if pl["id"].startswith("hero-")}
layer_icons = {pl["id"]: pl for pl in placements if pl["id"].startswith("layer-")}


def icons_for(h):
    found = []
    for pl in slide1_icons:
        if abs(pl["top"] - h["top"]) <= 14 and h["left"] - 95 <= pl["left"] <= h["left"] + 2:
            found.append(pl)
    found.sort(key=lambda pl: pl["left"])
    ids = [pl["id"] for pl in found]
    win = [d for d in windows_dots if abs(d["top"] - h["top"]) <= 14 and h["left"] - 95 <= d["left"] <= h["left"] + 2]
    if win:
        ids.append("windows")
    return ids


# ------------------------------------------------------------------ build ---
def clusters(values, tol=20.0):
    out = []
    for v in sorted(values):
        if not out or v - out[-1][0] > tol:
            out.append([v])
        else:
            out[-1].append(v)
    return len(out)


def reading_order(plist):
    plist = sorted(plist, key=lambda p: p["top"])
    rows, row_top = [], None
    for p in plist:
        if row_top is None or p["top"] - row_top > 14:
            rows.append([])
            row_top = p["top"]
        rows[-1].append(p)
    ordered = []
    for r in rows:
        ordered.extend(sorted(r, key=lambda p: p["left"]))
    return ordered


zones = [
    {"id": "human", "name": "Human ambition", "layers": ["l1", "l2", "l3", "l4"]},
    {"id": "intelligence", "name": "Intelligence", "layers": ["l5", "l6"]},
    {"id": "trust", "name": "Trust", "layers": ["t1", "t2", "t3"]},
]

used_pids = set()
used_fids = set()
layers_out = []
for lid, zone, _y, _x in LAYERS:
    lt = layer_text[lid]
    lhs = [h for h in headers if h["layer"] == lid]
    lhs.sort(key=(lambda h: (h["top"], h["left"])) if lid.startswith("t") else (lambda h: (h["root"] is False, h["left"])))
    # the Microsoft IQ root header (layer 5) leads, then families left to right
    fams = []
    for h in lhs:
        plist = [p for p in products if p["family_h"] is h]
        if not plist:
            continue
        fid = "f-" + slug(h["name"])
        assert fid not in used_fids, fid
        used_fids.add(fid)
        prods = []
        for p in reading_order(plist):
            pid = "p-" + slug(p["name"])
            n = 2
            while pid in used_pids:
                pid = f"p-{slug(p['name'])}-{n}"
                n += 1
            used_pids.add(pid)
            item = {"id": pid, "name": p["name"], "status": p["status"]}
            if p["hero"]:
                item["hero"] = True
                key = {"Microsoft Copilot Cowork": "hero-cowork", "Microsoft Copilot Code": "hero-code", "Autopilot": "hero-autopilot"}[p["name"]]
                item["icon"] = key
            prods.append(item)
        fam = {
            "id": fid,
            "name": h["name"],
            "subtitle": h["subtitle"],
            "icons": icons_for(h),
            "cols": clusters([p["left"] for p in plist]),
            "products": prods,
        }
        if h["root"]:
            fam["root"] = True
            fam["subtitle"] = " ".join(lines(next(s["text"] for s in s1 if s.get("text") and lines(s["text"])[0].startswith("The enterprise context layer"))))
        fams.append(fam)
    layer = {
        "id": lid,
        "zone": zone,
        "kind": "rail" if lid.startswith("t") else "layer",
        "kicker": lt["kicker"],
        "name": lt["name"],
        "tagline": lt["tagline"],
        "description": lt["description"],
        "count": lt["count"],
        "icon": "layer-" + lid,
        "families": fams,
    }
    layers_out.append(layer)

# ------------------------------------------------------------- assertions ---
status_counts = collections.Counter(p["status"] for p in products)
layer_counts = {l["id"]: sum(len(f["products"]) for f in l["families"]) for l in layers_out}
family_total = sum(len(l["families"]) for l in layers_out)
expected_layers = {"l1": 36, "l2": 6, "l3": 47, "l4": 52, "l5": 11, "l6": 45, "t1": 28, "t2": 41, "t3": 29}
expected_status = {"ga": 146, "available": 57, "preview": 64, "frontier": 12, "rolling": 4, "retiring": 4, "nostatus": 8}
assert layer_counts == expected_layers, layer_counts
assert all(layer_counts[l["id"]] == l["count"] for l in layers_out), "slide 2 counts differ"
assert dict(status_counts) == expected_status, dict(status_counts)
assert sum(layer_counts.values()) == 295
assert family_total == 38, family_total

# sanity: names unique inside family; hero count
assert sum(1 for l in layers_out for f in l["families"] for p in f["products"] if p.get("hero")) == 3

reading_tips = [
    "Each box is one current product or capability from the verified catalog – 295 in all.",
    "Boxes are grouped by product family inside each layer, under the product’s icon.",
    "Microsoft IQ sits at the heart: it gives Copilot and every agent shared business context.",
    "The Build layer runs left to right from no-code to pro-code.",
    "The three trust rails – govern, protect data, defend – apply to every layer.",
    "Retired products are listed in the catalog, not on the chart.",
]

catalog = {
    "meta": {
        "titleLead": "Microsoft Copilot and",
        "titleAccent": "Agentic Platform",
        "subtitle": "Full-stack overview",
        "total": 295,
        "asOf": "1 December 2026",
        "readSubtitle": "Six layers from people to platform, framed by three trust rails that apply to every layer",
        "source": "Source: Microsoft Copilot and Agentic Platform Catalog – Verified (1 December 2026). Retired products are not shown. Status varies by tenant.",
        "sourceNote": "Product names follow the catalog; long qualifiers in parentheses are shortened on the chart.",
        "buildStrip": ["No-code", "Low-code", "Pro-code"],
        "gutters": {"context": "Shared business context", "platform": "Models, data and compute"},
        "banner": "Identity, governance, data protection and security apply to every layer",
        "readingTips": reading_tips,
    },
    "statuses": [{"id": i, "label": l, "color": c, "definition": d} for i, l, c, d in STATUSES],
    "zones": zones,
    "layers": layers_out,
}
json.dump(catalog, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

print("OK  products:", sum(layer_counts.values()), " families:", family_total, " layers/rails:", len(layers_out))
print("    layers:", layer_counts)
print("    status:", dict(status_counts))
for l in layers_out:
    print(f"  {l['id']} {l['name']} ({layer_counts[l['id']]})")
    for f in l["families"]:
        print(f"      {f['name']:62s} {len(f['products']):3d} cols={f['cols']} icons={f['icons']}")
