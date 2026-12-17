"""Compare surveyed footprints to the original CP39 source geometry and drives."""
from collections import Counter
from functools import lru_cache
import json
import subprocess
import sys
import unicodedata
from pathlib import Path

from shapely import affinity
import shapely as g

from coordinates import PROJECT
from districts import NAMES, STUDY, PATTE
from inventory import BUSINESS, gazetteer, inventory, iou, mapped
from sources import write


def footprint(row):
    x, z, w, d, yaw = row[:5]
    return affinity.rotate(g.box(x-w/2, z-d/2, x+w/2, z+d/2), -yaw, use_radians=True)


def normal(title):
    return ''.join(ch for ch in unicodedata.normalize('NFKD', title).casefold() if ch.isalnum())


def named_places(rows):
    seen = {}
    for ref, day, shape, t in sorted(rows, key=lambda r: (r[2].area, r[0])):
        kind = gazetteer(t)
        if not kind:
            continue
        slug = normal(t['name'])
        around = seen.setdefault(slug, [])
        if any(p.distance(shape) < 32 for p in around):
            continue
        around.append(shape)
        yield ref, day, shape, kind, t


@lru_cache
def game():
    a = json.loads((PROJECT/'public/atlas.json').read_text())
    layout = json.loads(subprocess.check_output(['node', 'scripts/towns/layout.mjs'], cwd=PROJECT))
    shapes = [footprint(h) for h in layout['buildings']]
    shapes.extend(g.Polygon(b['p']) for b in a['quarter'])
    shapes.extend(g.Point(x, z).buffer(r) for x, z, _, r, _ in a['towers'])
    return a, layout, shapes


def compare(source, targets):
    """Greedy one-to-one matching. A single large box cannot represent a whole block."""
    candidates = []
    tree = g.STRtree(targets)
    for i, a in enumerate(source):
        for j in tree.query(a):
            q = iou(a, targets[j])
            if q > 0:
                candidates.append((q, i, int(j)))
    matches = {}
    taken = set()
    for q, i, j in sorted(candidates, reverse=True):
        if i not in matches and j not in taken:
            matches[i] = q
            taken.add(j)
    return matches


def audit(root, town):
    a, layout, shapes = game()
    index = NAMES.index(town)
    window = STUDY[town]
    buildings, counts = inventory(root, town)
    outlines = [b.geometry for b in buildings]
    old = [s for s in shapes if window.contains(s.representative_point())]
    match = compare(outlines, old)
    rows = mapped(root, town)
    kinds = Counter()
    roads = []
    names = set()
    for ref, _, shape, tags in rows:
        if tags.get('amenity') == 'parking':
            kinds['parking'] += 1
        if tags.get('aerialway') == 'station':
            kinds['lift'] += 1
        if tags.get('highway') and shape.geom_type == 'LineString':
            roads.append(shape)
            if tags.get('name'):
                names.add(normal(tags['name']))
    for _, _, _, typ, _ in named_places(rows):
        if typ in BUSINESS:
            kinds[typ] += 1
        elif typ not in ['lift', 'parking']:
            kinds[typ] += 1
    info = dict(area=town, name=a['areas'][index]['name'],
                total=len(outlines), game=len(old), matches=sum(q >= .5 for q in match.values()),
                close=sum(q >= .9 for q in match.values()), buildings=counts,
                heights=sum(bool(b.height) for b in buildings), levels=sum(bool(b.levels) for b in buildings),
                roofs=sum(bool(b.roof) for b in buildings), walls=sum(bool(b.material or b.colour) for b in buildings),
                osmBusinesses=sum(kinds[k] for k in BUSINESS), types=dict(kinds),
                doors=sum(d['area'] == index for d in layout['doors']),
                parking=kinds['parking'], namedRoads=len(names), roadWays=len(roads),
                roadMetres=round(sum(q.length for q in roads)),
                simulation=layout['features'][index]['name'])
    if town == 'pragelato':
        info['pattemouchePlan'] = sum(PATTE.contains(s.representative_point()) for s in outlines)
    return info


if __name__ == '__main__':
    root = Path(sys.argv[1])
    summary = []
    for town in sys.argv[2:] or NAMES:
        info = audit(root, town)
        summary.append(info)
        print(town, *(info[k] for k in ['total', 'game', 'matches', 'close', 'heights', 'levels', 'roofs',
                                        'walls', 'osmBusinesses', 'doors', 'parking', 'namedRoads', 'roadWays']),
              'extra', info['buildings']['extra'], 'dup', len(info['buildings']['duplicates']), flush=True)
    write(root/'audit.json', summary)
