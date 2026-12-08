#!/usr/bin/env python3
"""Build the static data files the web app loads.

Inputs (scripts/source/):
  gppd_gbr.csv            UK rows of the WRI Global Power Plant Database v1.3 (CC BY 4.0)
  uk_land_ne10m.geojson   UK land outline from Natural Earth 1:10m (public domain)
  corrections.json        Closures, fuel changes and newer plants missing from the WRI data

Outputs (data/), written as .js so index.html also works when opened straight from disk:
  plants.js   window.UKE_PLANTS  = [[name, type, mw, lat, lon, year, status, note], ...]
  land.js     window.UKE_LAND    = GeoJSON of the UK coastline (simplified)
  hexes.js    window.UKE_HEXES   = {r_km, cells: [[lat, lon, regionId, onLand], ...]}

Run:  python3 scripts/build_data.py
"""
import csv
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "source")
OUT = os.path.join(HERE, "..", "data")

# ---------------------------------------------------------------- geometry
LAT0 = 54.5
KX = 111.32 * math.cos(math.radians(LAT0))  # km per degree of longitude near the UK
KY = 110.57                                  # km per degree of latitude


def to_km(lat, lon):
    return lon * KX, lat * KY


def to_ll(x, y):
    return y / KY, x / KX


def rings_of(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    return polys


def point_in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


class Land:
    def __init__(self, features):
        self.polys = []  # (name, bbox, outer, holes)
        for f in features:
            for poly in rings_of(f["geometry"]):
                outer = poly[0]
                xs = [p[0] for p in outer]
                ys = [p[1] for p in outer]
                self.polys.append((f["properties"]["name"], (min(xs), min(ys), max(xs), max(ys)), outer, poly[1:]))

    def which(self, lat, lon):
        for name, (x0, y0, x1, y1), outer, holes in self.polys:
            if x0 <= lon <= x1 and y0 <= lat <= y1 and point_in_ring(lon, lat, outer):
                if not any(point_in_ring(lon, lat, h) for h in holes):
                    return name
        return None


def simplify(points, tol):
    """Douglas-Peucker on [lon, lat] points, tolerance in degrees."""
    if len(points) < 4:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy) or 1e-12
        best, idx = 0.0, None
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / norm
            if d > best:
                best, idx = d, i
        if idx is not None and best > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]


# ---------------------------------------------------------------- regions
# The 14 GB regions used by the NESO Carbon Intensity API (regionid 1-14) are
# electricity distribution (DNO) licence areas. Their exact boundaries are not
# bundled here, so each map cell is given to the region of its nearest seed
# point below. That makes the borders approximate (good to roughly 10-20 km).
REGION_SEEDS = {
    1: [(57.5, -4.5), (57.15, -2.1), (56.45, -3.4), (56.46, -2.97), (56.3, -5.4), (58.4, -3.6),
        (60.2, -1.2), (59.0, -3.0), (57.6, -6.8), (56.75, -4.0), (57.2, -3.2), (56.65, -2.9)],
    2: [(55.86, -4.25), (55.95, -3.2), (56.15, -3.15), (55.5, -2.8), (55.1, -3.6), (55.35, -4.6),
        (55.75, -3.75), (56.05, -3.85), (55.0, -4.6), (55.8, -2.4)],
    3: [(53.48, -2.24), (53.75, -2.6), (54.6, -3.0), (54.15, -2.85), (54.9, -2.9), (53.7, -2.25)],
    4: [(54.97, -1.6), (55.3, -1.85), (54.6, -1.3), (54.75, -1.85), (55.55, -2.1)],
    5: [(53.8, -1.55), (53.4, -1.45), (53.75, -0.35), (54.0, -1.1), (54.3, -0.9), (53.55, -0.6),
        (53.9, -1.95), (54.25, -1.6)],
    6: [(53.4, -2.98), (53.2, -2.6), (53.1, -3.8), (52.85, -3.4), (53.25, -4.35), (52.9, -4.4)],
    7: [(51.48, -3.18), (51.62, -3.94), (51.8, -4.97), (52.25, -3.95), (52.05, -3.4), (51.7, -3.4),
        (52.0, -4.4)],
    8: [(52.48, -1.9), (52.7, -2.75), (52.06, -2.75), (51.85, -2.25), (52.82, -2.1), (52.2, -2.22),
        (52.4, -1.5), (51.75, -2.55)],
    9: [(52.95, -1.15), (52.63, -1.13), (52.92, -1.5), (53.23, -0.54), (52.25, -0.9), (52.04, -0.76),
        (53.15, -1.8), (52.95, -0.3)],
    10: [(52.63, 1.3), (52.2, 0.12), (52.1, 1.1), (51.75, 0.5), (51.8, -0.25), (52.57, -0.24),
         (52.85, 0.6), (51.95, 0.9)],
    11: [(51.45, -2.58), (50.72, -3.53), (50.4, -4.14), (50.3, -5.0), (51.05, -3.0), (50.9, -4.2),
         (51.15, -2.4)],
    12: [(51.75, -1.26), (51.45, -0.97), (50.92, -1.4), (50.72, -1.95), (51.56, -1.78), (51.2, -1.2),
         (50.68, -1.3), (51.05, -1.9), (51.4, -2.0)],
    13: [(51.51, -0.12), (51.56, -0.3), (51.44, 0.02), (51.42, -0.2), (51.56, 0.05)],
    14: [(51.28, 1.05), (50.85, -0.14), (51.1, 0.5), (51.2, -0.4), (51.35, 0.55), (50.9, 0.5)],
}
SEEDS_KM = [(rid, to_km(la, lo)) for rid, pts in REGION_SEEDS.items() for la, lo in pts]


def nearest_region(lat, lon):
    x, y = to_km(lat, lon)
    return min(SEEDS_KM, key=lambda s: (s[1][0] - x) ** 2 + (s[1][1] - y) ** 2)[0]


# ---------------------------------------------------------------- plants
def load_plants(land):
    corr = json.load(open(os.path.join(SRC, "corrections.json")))
    overrides = corr["overrides"]
    drop = set(corr["drop"])
    rows = list(csv.DictReader(open(os.path.join(SRC, "gppd_gbr.csv"))))
    plants, seen = [], {}
    for r in rows:
        name = r["name"].strip().replace("  ", " ")
        if r["name"].strip() in drop:
            continue
        lat, lon, mw = float(r["latitude"]), float(r["longitude"]), float(r["capacity_mw"])
        key = (name.lower(), round(lat, 1), round(lon, 1))
        if key in seen:  # same plant listed twice (e.g. Dinorwig, Cruachan)
            continue
        seen[key] = True
        fuel = r["primary_fuel"]
        year = r["commissioning_year"][:4] if r["commissioning_year"] else ""
        p = {"name": name, "fuel": fuel, "mw": mw, "lat": lat, "lon": lon, "year": year,
             "status": "operating", "note": ""}
        o = overrides.get(name)
        if o:
            p.update(o)
        elif fuel == "Coal":
            p["status"] = "closed"
            p["note"] = "Coal generation ended in Great Britain on 30 Sep 2024."
        plants.append(p)
    for a in corr["additions"]:
        p = {"year": "", "status": "operating", "note": ""}
        p.update(a)
        p["note"] = (p["note"] + " " if p["note"] else "") + "Added to the WRI data by hand; location approximate."
        plants.append(p)

    out = []
    for p in plants:
        t = classify(p, land)
        out.append([p["name"], t, round(p["mw"], 2), round(p["lat"], 4), round(p["lon"], 4),
                    int(p["year"]) if str(p["year"]).isdigit() else None, p["status"], p["note"]])
    return out


PUMPED = {"Dinorwig", "Cruachan", "Ffestiniog", "Foyers"}
# Small turbines in the sea; other small sites just off the 1:10m coastline are on docks/piers.
SMALL_OFFSHORE = {"Beatrice Demonstrator", "Gunfleet Sands 3", "Levenmouth demonstration turbine (Fife Energy Park)"}


def classify(p, land):
    f = p["fuel"]
    if f == "Wind":
        at_sea = not land.which(p["lat"], p["lon"])
        return "wind_offshore" if at_sea and (p["mw"] >= 15 or p["name"] in SMALL_OFFSHORE) else "wind_onshore"
    if f == "Hydro":
        return "pumped_storage" if p["name"] in PUMPED else "hydro"
    return {
        "Solar": "solar", "Biomass": "biomass", "Wave and Tidal": "marine", "Nuclear": "nuclear",
        "Coal": "coal", "Gas": "gas", "Oil": "oil", "Cogeneration": "chp", "Waste": "waste",
        "Storage": "battery", "PumpedStorage": "pumped_storage", "WindOffshore": "wind_offshore",
        "WindOnshore": "wind_onshore",
    }.get(f, "other")


# ---------------------------------------------------------------- hex grid
def build_hexes(land, plants, r_km=7.0):
    """Pointy-top hexagons of circumradius r_km covering UK land and nearby offshore plants."""
    w = math.sqrt(3) * r_km  # horizontal spacing
    h = 1.5 * r_km           # vertical spacing
    x0, y0 = to_km(49.6, -8.8)
    x1, y1 = to_km(61.0, 2.4)
    offshore = [to_km(p[3], p[4]) for p in plants if p[1] == "wind_offshore" and p[2] >= 5]
    cells = []
    row = 0
    y = y0
    while y <= y1:
        x = x0 + (w / 2 if row % 2 else 0)
        while x <= x1:
            lat, lon = to_ll(x, y)
            on = land.which(lat, lon)
            near_sea_plant = not on and any((ox - x) ** 2 + (oy - y) ** 2 < 15 ** 2 for ox, oy in offshore)
            if on or near_sea_plant:
                rid = 0 if on == "N. Ireland" else nearest_region(lat, lon)
                if on is None and lon < -5.3 and 54.0 < lat < 55.4:
                    rid = 0  # Irish Sea / NI coast
                cells.append([round(lat, 4), round(lon, 4), rid, 1 if on else 0])
            x += w
        y += h
        row += 1
    return {"r_km": r_km, "lat0": LAT0, "cells": cells}


def write_js(name, var, obj):
    path = os.path.join(OUT, name)
    with open(path, "w") as fh:
        fh.write("// Generated by scripts/build_data.py - do not edit by hand.\n")
        fh.write(f"window.{var} = ")
        json.dump(obj, fh, separators=(",", ":"))
        fh.write(";\n")
    print(f"wrote {path} ({os.path.getsize(path) // 1024} KB)")


def main():
    geo = json.load(open(os.path.join(SRC, "uk_land_ne10m.geojson")))
    land = Land(geo["features"])
    plants = load_plants(land)
    hexes = build_hexes(land, plants)

    # simplified coastline for drawing
    for f in geo["features"]:
        polys = []
        for poly in rings_of(f["geometry"]):
            pts = poly[0]
            mid = len(pts) // 2  # split the closed ring so each half has distinct end points
            ring = simplify(pts[: mid + 1], 0.004) + simplify(pts[mid:], 0.004)[1:]
            if len(ring) >= 4:
                polys.append([[[round(x, 3), round(y, 3)] for x, y in ring]])
        f["geometry"] = {"type": "MultiPolygon", "coordinates": polys}

    os.makedirs(OUT, exist_ok=True)
    write_js("plants.js", "UKE_PLANTS", plants)
    write_js("land.js", "UKE_LAND", geo)
    write_js("hexes.js", "UKE_HEXES", hexes)

    from collections import Counter
    print("plants by type:", dict(Counter(p[1] for p in plants)))
    print("hex cells:", len(hexes["cells"]), "by region:", dict(sorted(Counter(c[2] for c in hexes["cells"]).items())))


if __name__ == "__main__":
    main()
