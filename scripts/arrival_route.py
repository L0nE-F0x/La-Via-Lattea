"""Build src/arrival-route.js, the SP23 from above Pattemouche up to Sestriere.

Source: the same pinned OpenFreeMap snapshot as scripts/village_streets.py
(OpenMapTiles, © OpenStreetMap contributors, ODbL 1.0). Run from the repo root
with mapbox-vector-tile, mercantile, requests and shapely installed:

    python scripts/arrival_route.py <tile cache outside the game>
"""
from pathlib import Path
import json
import sys

import mapbox_vector_tile
import mercantile
import requests
from shapely import transform
from shapely.geometry import LineString, Point, box, shape
from shapely.ops import substring

SNAPSHOT = '20261214_190122_pt'
BASE = 'https://tiles.openfreemap.org/planet/' + SNAPSHOT
ZOOM = 14
# Metres east and south of 44.96 N, 6.88 E, as in scripts/atlas.py.
VALLEY = (2936, -3943)  # just above the bridge at Pattemouche
# The drive begins above the last hairpin. The 5 m elevation grid does not
# resolve the stacked legs below it, where the road would need 10 m walls.
START = (2686.5, -3474)
END = (9.1, 347.1)  # where the atlas road to Montgenèvre begins
PAVED = ('primary', 'secondary', 'tertiary', 'trunk', 'minor', 'service')


def load(cache, tile):
    f = cache / f'{tile.z}-{tile.x}-{tile.y}.pbf'
    if not f.exists():
        res = requests.get(f'{BASE}/{tile.z}/{tile.x}/{tile.y}.pbf', timeout=25)
        res.raise_for_status()
        f.write_bytes(res.content)
    return mapbox_vector_tile.decode(f.read_bytes())


def features(cache):
    west, east = 6.88 - 300 / 78900, 6.88 + 3300 / 78900
    north, south = 44.96 + 4150 / 111130, 44.96 - 700 / 111130
    for tile in mercantile.tiles(west, south, east, north, ZOOM):
        layer = load(cache, tile).get('transportation')
        if not layer:
            continue
        left, bottom, right, top = mercantile.bounds(tile)
        span = layer['extent']

        def convert(u, v):
            return ((left + (right - left) * u / span - 6.88) * 78900,
                    (44.96 - bottom - (top - bottom) * v / span) * 111130)

        # Drop the buffer that neighbouring tiles draw twice.
        for item in layer['features']:
            geo = shape(item['geometry']).intersection(box(0, 0, span, span))
            if geo.is_empty or geo.geom_type not in ('LineString', 'MultiLineString'):
                continue
            yield item['properties'], transform(geo, convert, interleaved=False)


def turn(pts):
    """Signed area to the chord. Anticlockwise on the map is negative."""
    ring = pts + pts[:1]
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:])) / 2


def main():
    cache = Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    pieces, others = [], []
    for prop, geo in features(cache):
        kind = prop.get('class')
        if kind not in PAVED:
            continue
        if kind == 'primary' and not prop.get('oneway'):
            pieces.append(geo)
        elif prop.get('brunnel') != 'tunnel':
            others.append(geo)
    parts = []
    for geo in pieces:
        parts.extend(geo.geoms if hasattr(geo, 'geoms') else [geo])
    # Tile coordinates are whole units of about 0.4 m. Join across the seams.
    line, end = [VALLEY], Point(END)
    # Leave out the road below the start.
    left = [g for g in parts if min(z for _, z in g.coords) > VALLEY[1] - 1]
    while LineString([VALLEY, *line]).distance(end) > 1:
        tip = Point(line[-1])
        ways = []
        for g in left:
            pts = list(g.coords)
            if tip.distance(Point(pts[-1])) < tip.distance(Point(pts[0])):
                pts.reverse()
            ways.append((tip.distance(Point(pts[0])), g, pts))
        gap = min(w[0] for w in ways)
        assert gap < 3, f'gap of {gap:.1f} m at {tip}'
        ways = [w for w in ways if w[0] < gap + 0.5]
        # Both arcs of a roundabout leave the same node. Traffic keeps right,
        # so take the anticlockwise one and drop the other.
        taken = min(ways, key=lambda w: turn(w[2]))
        for _, g, pts in ways:
            if Point(pts[-1]).distance(Point(taken[2][-1])) < 0.5:
                left.remove(g)
        line.extend(taken[2])
    whole = LineString(line)
    route = substring(whole, whole.project(Point(START)), whole.project(end)).simplify(0.35)
    nodes = [[round(x, 1), round(z, 1)] for x, z in route.coords]
    # Side roads that meet the SP23. Their mouths stay open in the snow bank.
    mouths = []
    for geo in others:
        for part in (geo.geoms if hasattr(geo, 'geoms') else [geo]):
            for p in (part.coords[0], part.coords[-1]):
                if route.distance(Point(p)) < 1.5 and all(Point(p).distance(Point(q)) > 8 for q in mouths):
                    mouths.append([round(p[0], 1), round(p[1], 1)])
    mouths.sort(key=lambda p: route.project(Point(p)))
    body = ',\n'.join('  ' + json.dumps(p) for p in nodes)
    Path('src/arrival-route.js').write_text(
        '// Strada Provinciale 23 del Colle di Sestriere, from the last hairpin above\n'
        '// Pattemouche up to the pass. © OpenStreetMap contributors, ODbL 1.0, through OpenMapTiles\n'
        f'// and OpenFreeMap snapshot {SNAPSHOT}. Generated by scripts/arrival_route.py.\n'
        '// Metres east and south of 44.96 N, 6.88 E.\n'
        f'export const arrivalRoute = [\n{body},\n]\n'
        '// Side roads that meet the SP23, in driving order.\n'
        f'export const arrivalMouths = {json.dumps(mouths)}\n')
    print(len(nodes), 'nodes', round(route.length), 'm', len(mouths), 'side roads')


if __name__ == '__main__':
    main()
