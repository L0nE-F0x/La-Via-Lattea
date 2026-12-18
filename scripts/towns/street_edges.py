"""Fit small winter parapets to ways that actually cross mapped water.

The side of the deck is estimated from two cuts through the regional
bridge polygon when available. A missing side or a suspicious mismatch
falls back to the width of the mapped route. Only an unbroken pair of rails
can receive a raised deck. Do not span the high rope bridges.
"""

import math
import shapely as g

from audit import footprint
from clearance import offset
from furnish import restrictions
from streets import PATHS, lines


def section(a, b, style, depth):
    return [
        round((a[0] + b[0]) * 0.5, 2),
        round((a[1] + b[1]) * 0.5, 2),
        round(math.dist(a, b), 2),
        depth,
        round(math.atan2(a[1] - b[1], b[0] - a[0]), 5),
        style,
    ]


def abutments(p, yaw, width, side, spans):
    # Measure at both quarter points. The regional and OSM centerlines
    # can be offset by a metre even when both describe the same bridge.
    low = max(0.885, width * 0.32)
    high = max(1.54, width * 0.89)
    cuts = []
    for deck, row in spans:
        if not deck.covers(g.Point(p)):
            continue
        ray = g.LineString([p, offset(p, yaw, high * side)])
        chord = deck.intersection(ray)
        lengths = [line.length for line in lines(chord) if line.distance(g.Point(p)) < 0.01]
        if lengths and low < max(lengths) < high - 0.03:
            cuts.append((max(lengths), row))
    return min(cuts, key=lambda pair: abs(pair[0] - width / 2), default=(max(0.953, width * 0.498), None))


def crossings(data, obstacles):
    water = g.union_all(
        [g.Polygon(r['rings'][0], r['rings'][1:]) for r in data['water'] if r['kind'] == 'channel']
    )
    if water.is_empty:
        return
    bridges = [r for r in data['ways'] if r.get('grade') == 'bridge']
    decks = [(g.Polygon(r['rings'][0], r['rings'][1:]), r) for r in bridges if r.get('rings')]
    for r in bridges:
        if not r.get('width') or 'tibetano' in r.get('name', '').lower():
            continue
        path = g.LineString(r['p'])
        if not 5.3 < path.length < 59 or path.intersection(water).length < 2.8:
            continue
        a, b = path.coords[0], path.coords[-1]
        if g.LineString([a, b]).hausdorff_distance(path) > 0.51:
            continue
        length = math.dist(a, b)
        yaw = math.atan2(a[1] - b[1], b[0] - a[0])
        sources = {r['ref']: r['day']}
        panels = []
        for side in (-1, 1):
            offsets = []
            for t in (0.25, 0.75):
                h, deck = abutments(offset(a, yaw, 0, length * t), yaw, r['width'], side, decks)
                if deck:
                    sources[deck['ref']] = deck['day']
                offsets.append(h * side)
            x, z = offsets
            slope = max(-0.28, min(0.28, (z - x) * 0.5))
            u = offset(a, yaw, x - slope, 0.187)
            v = offset(b, yaw, z + slope, -0.187)
            style = 'Passerella' if r['kind'] in PATHS else 'Parapetto'
            panel = section(u, v, style, 0.242 if style == 'Passerella' else 0.34)
            area = footprint(panel)
            if (
                not len(obstacles.query(area.buffer(0.31), predicate='intersects'))
                and area.distance(path) > 0.62
            ):
                panels.append(panel)
        if len(panels) != 2:
            continue
        # Fit the riding plane to the rail midpoints. Extend it just
        # far enough to meet the banks outside the cut in the bare DEM.
        left, right = panels
        x, z = [round((a + b) * 0.5, 2) for a, b in zip(left[:2], right[:2])]
        half = max(left[2], right[2]) * 0.5
        yaw = math.atan2(math.sin(left[4]) + math.sin(right[4]), math.cos(left[4]) + math.cos(right[4]))
        depth = (
            math.dist(left[:2], right[:2]) + 0.28 + half * abs(math.remainder(left[4] - right[4], math.tau))
        )
        deck = [x, z, round(half * 2, 2), round(depth, 2), round(yaw, 5)]
        if depth > 12.5 or len(obstacles.query(footprint(deck).buffer(0.48), predicate='intersects')):
            continue
        yield dict(
            kind='bridge',
            source=sources,
            panels=panels,
            deck=deck,
            surface=r.get('surface') or ('timber' if style == 'Passerella' else 'asphalt'),
            estimated=['sides', 'height', 'design', 'deck', 'approach'],
        )


def rotaries(data, obstacles):
    # Only built islands enclosed on all sides by a surveyed road. Require
    # a round plan and leave a clear gap to every marked gameplay route.
    for r in data['ways']:
        if r['kind'] != 'surface' or not r.get('rings') or r.get('grade'):
            continue
        for ring in r['rings'][1:]:
            poly = g.Polygon(ring)
            if not (18 < poly.area < 520 and math.tau * 2 * poly.area > poly.length**2 * 0.93):
                continue
            if len(obstacles.query(poly.buffer(0.337), predicate='intersects')):
                continue
            edge = poly.boundary
            count = max(13, round(edge.length / 1.625))
            points = [edge.interpolate(j / count, normalized=True).coords[0] for j in range(count)]
            panels = [section(a, b, 'Cordolo', 0.258) for a, b in zip(points, points[1:] + points[:1])]
            yield dict(
                kind='island', source={r['ref']: r['day']}, panels=panels, estimated=['height', 'design']
            )


def edges(data, shapes):
    obstacles = restrictions(data, shapes)
    edges = [*crossings(data, obstacles), *rotaries(data, obstacles)]
    if edges:
        data['edges'] = edges
