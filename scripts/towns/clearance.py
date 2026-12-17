"""Intersect survey features with the real, playable corridors.

Keep a record of every affected footprint. Displayed buildings and collision
segments use the same resulting polygon, including recesses and open courts.
"""

from collections import Counter, defaultdict
from functools import lru_cache
import json
import math
from pathlib import Path
import subprocess
import sys

import shapely as g

from audit import footprint, game
from coordinates import PROJECT
from districts import STUDY, NAMES
from inventory import inventory


@lru_cache
def extras():
    return json.loads(subprocess.check_output(['node', 'scripts/towns/clearance.mjs'], cwd=PROJECT))


def offset(p, yaw, forward, right=0):
    c, s = math.cos(yaw), math.sin(yaw)
    return p[0] + s * forward + c * right, p[1] + c * forward - s * right


def fixed_areas(town):
    window = STUDY[town].buffer(75)
    a, old, _ = game()
    aux = extras()
    groups = defaultdict(list)

    def contains(p):
        return g.contains_xy(window, p[0], p[1])

    def circle(key, p, r):
        if contains(p):
            groups[key].append(g.Point(p[:2]).buffer(r, quad_segs=8))

    def box(key, b, pad=0):
        if contains(b):
            groups[key].append(footprint(b).buffer(pad, join_style='mitre'))

    def lane(key, line, r):
        q = g.LineString([p[:2] for p in line])
        if q.intersects(window):
            groups[key].append(q.intersection(window).buffer(r, quad_segs=4))

    for arrival in old['bases']:
        p, yaw = arrival['p'], arrival['yaw']
        circle('spawn', p, 2.2)
        box('spawn', [*offset(p, yaw, 6.85, 2.86), 10, 5.5, yaw - 0.115])
        box('spawn', [*offset(p, yaw - 1.035, 7.45), 4.8, 7, yaw - 1.075])

    for place in old['features']:
        for b in place['boxes']:
            box('mission', b, 0.35)
        circle('mission', place['visit']['p'], 1.2)

    for gate in old['gates']:
        if not contains(gate['entrance']):
            continue
        circle('lift', gate['entrance'], 1.85)
        circle('lift', gate['lane'], 2.0)
        for b in gate['blocks']:
            box('lift', b, 0.42)
    for b in old['clear']:
        box('lift', b, 0.25)
    for p in old['starts'] + old['exits']:
        circle('arrival', p, 2.4)

    for h in aux['huts']:
        box('chalet', h['deck'])
        box('chalet', h['stairs'])

    for points in aux['paths']:
        if not g.LineString(points).intersects(window):
            continue
        # Group similar widths, keeping the middle portion of the groomer
        # clear even when an exaggerated game shoulder crosses a real house.
        for i, p in enumerate(points[:-1]):
            if not contains(p):
                continue
            q = points[i + 1]
            w = max(2.1, min(p[2], q[2]) - 0.1)
            groups['piste'].append(g.LineString([p[:2], q[:2]]).buffer(w, quad_segs=4))

    for l, cable in zip(a['lifts'], aux['cable']):
        if not g.LineString(l['p']).intersects(window):
            continue
        pad = 2.4 if l['type'] in ('platter', 'drag_lift', 't-bar', 'magic_carpet') else 4.5
        lane('cable', l['p'], pad)
        for p in [l['p'][0], l['p'][-1]]:
            circle('lift', p, 3.0 if pad < 3 else 6.5)

    for p, q in zip(aux['approach'], aux['approach'][1:]):
        if contains(p):
            lane('approach', [p, q], max(p[2], q[2]))
    line = []
    for p in aux['passRoad'] + [[0, 0, 20]]:
        if p[2] < 12 and contains(p):
            line.append(p)
        elif line:
            if len(line) > 1:
                lane('highway', line, 4.56)
            line = []

    for district_index, drive in enumerate(old['drives']):
        if not district_index:
            lane('drive', aux['via'], 2.04)
            for s in aux['streets']:
                lane('drive', s['p'], min(3.15, s.get('half', 2.65)))
            lane('promenade', aux['promenade'], 1.45)
            for stop in aux['squarePlaces']:
                circle('promenade', stop['p'], 1)
            continue
        for s in drive['lanes']:
            lane('drive', s['p'], 2.35)
        x, z, r = drive['lot']
        box('parking', [x, z, 11, 7, r])
        circle('drive', drive['entry'], 2.25)
    return {name: g.union_all(items, grid_size=0.005) for name, items in groups.items() if items}


@lru_cache
def spaces(town):
    return fixed_areas(town)


def intersections(town, b):
    return {
        name: round(q.intersection(b.geometry).area, 2)
        for name, q in spaces(town).items()
        if q.intersects(b.geometry) and q.intersection(b.geometry).area > 0.02
    }


def original_shapes(town, buildings):
    """Keep the specialised work on the square and church, with its stable order."""
    if town != 'sestriere':
        return {}
    a, layout, old = game()
    originals = old[len(layout['buildings']) :][: len(a['quarter'])]
    indices = g.STRtree([b.geometry for b in buildings])
    matches = {int(indices.nearest(p.representative_point())): i for i, p in enumerate(originals)}
    assert len(matches) == len(a['quarter'])
    for i, j in matches.items():
        assert originals[j].intersection(buildings[i].geometry).area / originals[j].area > 0.95
    return matches


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for town in sys.argv[2:] or NAMES:
        buildings, _ = inventory(root, town)
        original = original_shapes(town, buildings)
        print(town, len(original), 'quarter')
        counts = Counter()
        for i, b in enumerate(buildings):
            touches = intersections(town, b)
            if not touches:
                continue
            counts.update(touches.keys())
            print(
                b.ref.split('/')[-1],
                original.get(i, '-'),
                b.name or b.use[:14],
                tuple(round(x) for x in b.geometry.centroid.coords[0]),
                round(b.geometry.area),
                touches,
            )
        print(counts)
