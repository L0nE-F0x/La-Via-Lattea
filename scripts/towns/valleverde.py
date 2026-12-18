"""Fit the five roofs around the shared garage behind Hotel Hermitage.

The regional register splits the residential row into 15 adjoining parcels.
The 2012 orthophoto shows five roof sections. Use individual source polygons
for all contacts. Only combine sections above street level. The civic pin and
photograph identify the group, not legal boundaries between owners.
"""

from math import dist

import numpy as np
import shapely as g

from observations import VALLEVERDE
from roofs import frame, triangulate
from typology import ground

# In order from the Via del Colle end. Each estimated storey datum is the
# upper quantile of its courtyard grade plus the corresponding podium rise.
WINGS = {
    'valleuno': (282, 27),
    'valledue': (270, 601),
    'vallecurva': (418, 409, 430, 580),
    'valletre': (403, 547, 382),
    'vallequattro': (379, 406, 475, 28),
}
TERRACE = '001263/edi_min/3'
BUNKER = '001263/edi_min/5'


def outline(shapes):
    # At the service corner the register has a point contact and a
    # centimetre-wide split. Keep the actual footprints below the roof.
    shape = g.union_all(shapes, grid_size=0.01)
    if shape.geom_type != 'Polygon':
        joined = shape.buffer(0.025, join_style='mitre').buffer(-0.025, join_style='mitre')
        assert joined.symmetric_difference(shape).area < 0.31
        shape = joined
    assert shape.geom_type == 'Polygon' and not shape.interiors
    return g.orient_polygons(shape, exterior_cw=True)


def fit_court(data, shapes):
    if data['id'] != 'borgata':
        return
    rows = data['buildings']
    refs = {b['ref']: i for i, b in enumerate(rows)}
    group = []
    wing_ids = {}
    terrace = shapes[refs[TERRACE]]
    edges = []
    for name, parts in WINGS.items():
        group.extend(ids := [refs[f'001263/edifc/{n}'] for n in parts])
        wing_ids[name] = ids
        section = outline([shapes[i] for i in ids])
        assert all('levels' not in rows[i] and not rows[i].get('custom') for i in ids)
        edge = section.boundary.intersection(terrace.buffer(0.02))
        assert edge.length > 18
        edges.append(g.get_coordinates(edge.segmentize(0.65)))
    assert (
        len(set(group)) == len(group)
        and g.union_all([shapes[i].buffer(0.02) for i in group]).geom_type == 'Polygon'
    )
    heights = ground(np.concatenate(edges))
    for (name, ids), y in zip(wing_ids.items(), np.split(heights, np.cumsum(list(map(len, edges)))[:-1])):
        # Four visible tiers above a retaining course. The downhill end
        # steps to a lower terrace. Widths still follow each setback.
        datum = round(
            float(np.quantile(y, 0.82)) + (1.291 if name in ('valleuno', 'valledue') else 1.065), 2
        )
        for i in ids:
            m = rows[i]['model']
            m.update(
                groupReference=VALLEVERDE,
                checked='2026-12-17',
                finish='loggia',
                color='d48c70',
                floors=4,
                eave=round(datum + 11.24, 2),
                roof='gabled',
                pitch=0.225,
                roomBays=True,
            )
            m['estimated'] = list(
                dict.fromkeys(
                    [*m['estimated'], 'floors', 'height', 'roof', 'pitch', 'sharedRoof', 'courtDatum']
                )
            )
            if i != ids[0]:
                m['annex'] = name
        main = rows[ids[0]]['model']
        main.update(
            landmark=name,
            joined=[rows[i]['ref'] for i in ids[1:]],
            foot=min(rows[i]['model']['foot'] for i in ids),
        )
    for ref, name in ((TERRACE, 'prato'), (BUNKER, 'corsia')):
        model = rows[refs[ref]]['model']
        assert model['finish'] == 'garage'
        model.update(landmark=name, groupReference=VALLEVERDE, checked='2026-12-17')
        model['estimated'].append('terraceGrade')
    (q,) = [q for q in data['places'] if any('/bg-valle/' in k for k in q['source'])]
    assert q['host'] in group and q['accuracy'] == 'address'
    q['siteBuildings'] = [q['host'], *[i for i in group if i != q['host']]]
    q['estimated'].append('extent')
    q['precision'].append('approximate extent of the residential complex')


def shell(record):
    ((ring,),) = record.get('modelPolygons', record['polygons'])
    return g.Polygon(ring)


def flats(data, site):
    key = site['model']['landmark']
    rows = data['buildings']
    garage = shell(next(b for b in rows if b['ref'] == TERRACE))
    by_id = {b['ref']: i for i, b in enumerate(rows)}
    ids = [by_id[site['ref']], *[by_id[ref] for ref in site['annexes']]]
    stops = [r['wall'] for r in data['rooms'] if r['host'] in ids]
    shape = outline([shell(rows[i]) for i in ids])
    others = g.union_all(
        [
            shell(b)
            for b in rows
            if (b.get('model', {}).get('landmark') or b.get('model', {}).get('annex')) in WINGS
            and b['model'].get('landmark', b['model'].get('annex')) != key
        ]
    )
    rim = shape.exterior.coords
    # Keep the real setbacks and reserve the gameplay doors at both LODs.
    walls = []
    cover = shape.buffer(0.546, join_style='mitre', mitre_limit=2)
    for a, b in zip(rim, rim[1:]):
        line = g.LineString([a, b])
        if line.length < 1.843:
            continue
        u = line.interpolate(0.43)
        v = line.interpolate(-0.43)
        projection = g.LineString([u, v]).buffer(1.361, single_sided=True, cap_style='flat')
        if others.intersection(projection).area > 0.42:
            continue
        panel = garage.intersection(projection).area > 0.7 * projection.area
        doors = []
        for q in stops:
            if g.Point(q).distance(line) < 0.009:
                doors.append(round(line.project(g.Point(q)) - line.length / 2, 4))
        walls.append([a, b, panel, doors])
        if panel:
            cover = cover.union(line.buffer(1.691, single_sided=True, cap_style='flat'))
    assert sum(len(w[3]) for w in walls) == len(stops), (key, stops)
    cover = cover.difference(others.buffer(0.019))
    cover = max(g.get_parts(cover), key=lambda r: r.area)
    cover = g.Polygon(cover.exterior).simplify(0.097)
    assert shape.difference(cover).area < 0.76
    center, basis, half, across = frame(cover)
    verts, indices, _ = triangulate(cover, 'gabled', site['model']['pitch'])
    assert min(map(len, [indices, walls])) > 0
    return dict(
        outline=rim[:-1],
        walls=walls,
        verts=verts,
        indices=indices,
        axis=[center.tolist(), basis.tolist(), float(half), float(across)],
    )


def deck(site):
    """Split the sloped garden and the second garage into short triangles.

    Probe the terrain at all the corners and at intermediate stations so
    the roof doesn't run through the bank. The front grades generalise the
    heights toward a shared retaining wall on the uphill side.
    """
    from streets import parts

    polygon = g.Polygon(site['ring'])
    court = site['ref'] == TERRACE
    # Intersect a short grid with the outline before triangulation. Long
    # triangles across the bend can saw through the hotel wall.
    x0, z0, x1, z1 = polygon.bounds
    faces = []
    for x in np.arange(x0, x1, 3.4):
        for z in np.arange(z0, z1, 3.4):
            for piece in parts(polygon.intersection(g.box(x, z, x + 3.4, z + 3.4)), 1e-5):
                for face in g.constrained_delaunay_triangles(piece).geoms:
                    faces.append(g.orient_polygons(face, exterior_cw=True).exterior.coords[:-1])
    assert abs(sum(g.Polygon(t).area for t in faces) - polygon.area) < 0.02
    path = site['ring']
    sides = g.STRtree([g.LineString([a, b]) for a, b in zip(path, path[1:] + path[:1])])
    # Use the actual split edges of the new triangles for the wall top,
    # including sections where two different grades meet at the corner.
    edges = []
    for face in faces:
        for a, b in zip(face, face[1:] + face[:1]):
            line = g.LineString([a, b])
            if line.length < 0.0002:
                continue
            sample = line.centroid
            i = int(sides.nearest(sample))
            if sides.geometries[i].distance(sample) < 0.00001:
                edges.append((a, b, i))
    assert abs(sum(dist(a, b) for a, b, i in edges) - polygon.length) < 0.002
    points = sorted({p for f in faces for p in f})
    high = site['model']['terrain'][2]
    top = {}
    for (x, z), y in zip(points, ground(points)):
        if court:
            plateau = high + min(0.09, -1.23 + 0.025 * (z1 - z), 0.05 - 0.088 * (x - path[11][0]))
            y = max(y + 0.365, plateau)
        else:
            y = max(high + 0.01 + 0.035 * (x0 - x), y + 0.544)
        top[x, z] = round(float(y) - site['model']['terrain'][1], 3)

    def v(p):
        return (p[0], top[p], p[1])

    return dict(
        faces=[[v(pt) for pt in f] for f in faces],
        walls=[(v(a), v(b), i) for a, b, i in edges],
    )


def details(data, site):
    if site['model']['landmark'] in WINGS:
        return flats(data, site)
    if site['ref'] in (TERRACE, BUNKER):
        return deck(site)
    return {}
