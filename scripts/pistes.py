"""Sample the width of mapped downhill areas along the Sestriere centre lines.

Requires Shapely 2 and NumPy. From the project root, with OSM data © OpenStreetMap contributors:

    curl -fsSL 'https://api.openstreetmap.org/api/0.6/map.json?bbox=6.876,44.933,6.904,44.957' -o /tmp/alpi/sest-osm.json
    python scripts/pistes.py /tmp/alpi

Writes only widths.json, a patch keyed by run index. Keep the same atlas run order when applying it.
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np
import shapely as geo


def outlines(source):
    elements = json.loads(source.read_text())["elements"]
    nodes = {e["id"]: ((e["lon"] - 6.88) * 78900, (44.96 - e["lat"]) * 111130)
             for e in elements if e["type"] == "node"}
    for way in elements:
        if way["type"] != "way" or "downhill" not in way.get("tags", {}).get("piste:type", ""):
            continue
        ids = way["nodes"]
        if len(ids) > 3 and ids[0] == ids[-1]:
            yield geo.Polygon([nodes[i] for i in ids]).buffer(0)


def densify(points):
    # Keep every vertex, including the endpoints of branches. Subdivision
    # preserves distances along the line used by links and elevation profiles.
    yield points[0]
    for a, b in zip(points, points[1:]):
        n = math.ceil(math.dist(a, b) / 8 - 1e-6)
        for j in range(1, n):
            yield [round(x + (y - x) * j / n, 7) for x, y in zip(a, b)]
        yield b


def transect(line, s, polygons, limit):
    # Use the same 14 m chord as the runtime piste mesh. Sample separate
    # outlines, never the union which can include an entire intersecting run.
    centre = line.interpolate(s)
    x, z = centre.coords[0]
    a, b = line.interpolate(max(0, s - 7)), line.interpolate(s + 7)
    angle = math.atan2(b.y - a.y, b.x - a.x)
    dx, dz = -math.sin(angle) * 100, math.cos(angle) * 100
    normal = geo.LineString([(x - dx, z - dz), (x + dx, z + dz)])
    spans = []
    for polygon in polygons:
        if not polygon.covers(centre):
            continue
        for section in geo.get_parts(normal.intersection(polygon)):
            if section.length < 3 or section.distance(centre) > 1e-5:
                continue
            left = math.dist(section.coords[0], (x, z))
            right = math.dist(section.coords[-1], (x, z))
            # Our ribbons are symmetric. Avoid projecting a broad shoulder or
            # merging lane on one side equally far onto the other side.
            spans.append(min(section.length, 2 * min(left, right) + 0.5 * abs(left - right)))
    return min(limit, max(5, min(spans))) if spans else np.nan


def measure(run, tree):
    path = geo.LineString(run["p"])
    # Ignore outlines that the path only brushes or crosses briefly.
    polygons = [tree.geometries[i] for i in tree.query(path)
                if path.intersection(tree.geometries[i]).length >= 18]
    if not polygons or path.intersection(geo.union_all(polygons)).length < max(45, min(160, 0.5 * path.length)):
        return None
    points = list(densify(run["p"]))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    limit = 28 if run["name"] == "Link" else 64
    raw = np.array([transect(path, d, polygons, limit) for d in s])
    valid = np.isfinite(raw)
    if valid.sum() < 5:
        return None
    # Median suppresses oblique transects at junctions. Blend back to the
    # original width outside mapped coverage instead of extrapolating it.
    samples = []
    for d in s:
        nearby = raw[valid & (np.abs(s - d) <= 15)]
        samples.append(np.median(nearby) if len(nearby) else run["width"])
    widths = []
    for d in s:
        weights = np.maximum(0, 20 - np.abs(s - d))
        widths.append(round(float(np.average(samples, weights=weights)), 1))
    return {"p": points, "widths": widths}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, nargs="?", default=Path("/tmp/alpi"))
    parser.add_argument("--atlas", type=Path, default=Path("public/atlas.json"))
    args = parser.parse_args()
    tree = geo.STRtree(list(outlines(args.folder / "sest-osm.json")))
    if not len(tree):
        raise ValueError("No downhill area outlines in source")
    patch = {}
    for i, run in enumerate(json.loads(args.atlas.read_text())["runs"]):
        if run["area"] != 0:
            continue
        result = measure(run, tree)
        if result:
            patch[i] = result
            widths = result["widths"]
            print(i, run["name"], len(widths), min(widths), round(np.mean(widths), 1), max(widths))
    (args.folder / "widths.json").write_text(json.dumps(patch, separators=(",", ":")) + "\n")
    print(f"{len(tree)} polygons, {len(patch)} adjusted runs")


if __name__ == "__main__":
    main()
