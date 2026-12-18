"""Reconcile road-name axes, mapped edges and paths on the actual terrain.

An Italian street-name axis (el_str_tp_str) can run tens of metres to one
side of the physical street, even through houses. Retain its original trace
and dates for audit. Only paint the physical surface and OSM routes. Clip
the guide's centre lines to those layers and label any local diversions.
"""

import shapely as g

from clearance import spaces
from streets import PATHS, lines, line, parts, rings


def stone_lanes(data, shapes, notice, day):
    """Estimated limits of the internal paving described by Sestriere.

    Keep the actual three paved yards around the chapel. Only extend the
    treatment along surveyed paved lanes that clear the walls end to end.
    Do not continue up the long road beyond the last houses.
    """
    walls = g.union_all(shapes, grid_size=0.01)
    chapel = next(shapes[q['host']] for q in data['places'] if q['kind'] == 'church')
    areas, sources = [], {}
    for r in data['ways']:
        if r.get('grade'):
            continue
        if r['kind'] == 'courtyard':
            shape = g.Polygon(r['rings'][0], r['rings'][1:])
            if shape.distance(chapel) > 4:
                continue
        elif (
            r['kind'] == 'road'
            and r.get('surface') == 'pavimentato'
            and r.get('name') in ('VIA VISITAZIONE', 'VIA SAN FILIPPO')
        ):
            axis = g.LineString(r['p'])
            if axis.length > 55 or not (0.78 <= walls.distance(axis) <= 4):
                continue
            shape = axis.buffer(2.25 if r['name'] == 'VIA SAN FILIPPO' else 1.78, quad_segs=4)
        else:
            continue
        areas.append(shape)
        sources[r['ref']] = r['day']
    visible = g.union_all(areas, grid_size=0.01).difference(walls.buffer(0.07), grid_size=0.01)
    patches = [rings(p) for p in parts(visible.simplify(0.038), 4)]
    assert patches and len(sources) > 3
    data['paving'] = dict(
        material='porfido',
        source=sources,
        notice=notice,
        checked=day,
        estimated=['extent', 'width', 'pattern', 'colour'],
        polygons=patches,
    )


def surfaces(data):
    """Ploughed material, before foundations and groomed pistes take precedence."""
    official, extra, paths = [], [], []
    for r in data['ways']:
        if r.get('grade') == 'tunnel':
            continue
        kind = r['kind']
        if r.get('rings'):
            shape = g.Polygon(r['rings'][0], r['rings'][1:])
            tone = {'parking': 174, 'square': 143, 'courtyard': 136, 'trail': 87}.get(kind, 229)
            if r.get('surface') == 'non pavimentato' and kind != 'parking':
                tone = 87
            if shape.is_valid and shape.area:
                if kind in ('parking', 'square', 'courtyard', 'trail'):
                    paths.append((shape, tone))
                else:
                    official.append((shape, tone))
        elif 'width' in r:
            s = g.LineString(r.get('aligned', r['p']))
            # Source identifiers and original surface names are in the
            # district. Reuse the stone courses for these lanes. The bond,
            # colour and width between kerbs remain visual estimates.
            if r.get('surface') in ('sett','paving_stones','pebblestone','cobblestone'):
                paths.append((s.buffer(r['width']/2,quad_segs=4),255))
            if kind in PATHS:
                paths.append(
                    (
                        s.buffer(r['width'] / 2, quad_segs=4),
                        82 if kind == 'track' else 131 if kind == 'pedestrian' else 102,
                    )
                )
            else:
                extra.append((s, r['width'], 185 if kind == 'service' else 223))
    for court in data.get('forecourts', []):
        paths.append((g.Polygon(court['rings'][0], court['rings'][1:]), 111))
    for ringset in data.get('paving', {}).get('polygons', []):
        paths.append((g.Polygon(ringset[0], ringset[1:]), 255))
    road = g.union_all([s for s, _ in official], grid_size=0.01)
    g.prepare(road)
    collar = road.buffer(1.65, quad_segs=3)
    g.prepare(collar)
    for shape, width, tone in extra:
        if road.covers(shape):
            continue
        # Clip against the surveyed road itself. The earlier 1.65 m
        # exclusion around it dropped entire access lanes and left gaps
        # at junctions. A narrower apron at the join keeps the measured
        # kerb across the street and avoids two parallel carriageways.
        missing = shape.difference(road)
        for piece in lines(missing):
            if piece.length < 0.1:
                continue
            broad = max(1.85, width / 2)
            if not collar.intersects(piece):
                paths.append((piece.buffer(broad, quad_segs=4), tone))
                continue
            paths.append((piece.buffer(min(1.75, width / 2), quad_segs=4), tone))
            if not collar.covers(piece):
                paths.append((piece.difference(collar).buffer(broad, quad_segs=4), tone))
    return sorted(paths + official, key=lambda v: v[1])


def detour(path, solid, width):
    """Ease a road around a misplaced corner within its own carriageway.

    Only move the centre on long through roads with a short encroachment.
    Stop if there is an overpass, a junction at either end or no simple
    connection. The map point and raw route remain unchanged.
    """
    if path.length < 24 or width < 3.2 or path.intersection(solid).length > 4.25:
        return
    # Offset locally towards open ground, taper both ends. Match the
    # direction of travel even when the two facades form an acute corner.
    d = path.project(path.intersection(solid).representative_point())
    span = max(5, 1.33 * width)
    if d < span or d > path.length - span:
        return
    points = list(path.coords)
    middle = list(g.segmentize(g.LineString(path.coords), 1.06).coords)
    start = path.interpolate(d - 1.6)
    end = path.interpolate(d + 1.6)
    dx, dz = end.x - start.x, end.y - start.y
    length = max(0.001, start.distance(end))
    near = [(t, a) for t, a in [(path.project(g.Point(pt)), pt) for pt in middle] if abs(t - d) < span]
    for s in [0.17, -0.17, 0.31, -0.31, 0.45, -0.45]:
        bend = []
        for t, a in near:
            k = (1 - ((t - d) / span) ** 2) ** 2 * s * width / length
            bend.append((a[0] - dz * k, a[1] + dx * k))
        if not bend:
            return
        before = [a for a in points if path.project(g.Point(a)) <= d - span]
        after = [a for a in points if path.project(g.Point(a)) >= d + span]
        if not before or not after:
            return
        route = g.LineString([*before, *bend, *after])
        if route.is_simple and route.distance(solid) > 0.47:
            return line(route)


def layout(data, shapes):
    solid = g.union_all(shapes, grid_size=0.01)
    # Keep a subdivision in long ways local to a single corner. A displacement
    # never moves a shared vertex at an intersection with another route.
    ways = [r for r in data['ways'] if 'width' in r and r.get('grade') != 'tunnel']
    tree = g.STRtree([g.LineString(r['p']) for r in ways])
    blockers = g.STRtree(shapes)
    adjusted = 0
    for i, r in enumerate(ways):
        if r['kind'] in PATHS or r.get('grade') or r.get('layer'):
            continue
        l = tree.geometries[i]
        if not l.is_simple or not l.intersects(solid):
            continue
        conflict = l.intersection(solid)
        if any(i != j for j in tree.query(conflict, predicate='dwithin', distance=10)):
            continue
        neighbourhood = blockers.query(conflict, predicate='dwithin', distance=20)
        bend = detour(l, g.union_all([shapes[j] for j in neighbourhood]), r['width'])
        if bend and not g.LineString(bend).intersects(solid):
            r['aligned'] = bend
            r['estimated'] = ['alignment']
            adjusted += 1
    # Select only the portions justified by actual street data for display.
    roads = g.union_all([q for q, k in surfaces(data) if k >= 131], grid_size=0.01)
    g.prepare(roads)
    building = solid.buffer(0.04, quad_segs=2)
    g.prepare(building)
    piste = spaces(data['id']).get('piste', g.Polygon())
    length = covered = winter = 0
    for r in data['ways']:
        if 'p' not in r or not isinstance(r['p'][0], list) or r.get('grade') == 'tunnel':
            continue
        route = g.LineString(r.get('aligned', r['p']))
        path = route
        if 'width' in r:
            length += route.length
            if building.intersects(route):
                path = route.difference(building)
                covered += route.length - path.length
            winter += path.intersection(piste).length
        elif r['kind'] == 'road':
            if not roads.covers(path):
                path = path.intersection(roads)
            if building.intersects(path):
                path = path.difference(building)
        if route.length - path.length > 0.015:
            r['traces'] = [line(q) for q in lines(path) if q.length >= 0.4]
    data['coverage']['network'] = dict(
        openMapMetres=round(length, 1),
        underBuildings=round(covered, 1),
        underPistes=round(winter, 1),
        alignmentEstimates=adjusted,
    )
