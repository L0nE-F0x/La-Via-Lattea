"""Stacked building volumes at Sestriere. Keep source ground polygons intact.

The town survey cannot describe the upper wings of these compounds. Fit
sections to the mapped edges, then take the intersection with the host. All
storey counts, roof pitches, heights and cuts are interpretations of photos.
"""

import math

import shapely as g
from inventory import mapped
from observations import CLOCK, DRUMS, PIAZZA_CLOCK
from streets import parts, rings
from typology import ground


def observed_parts(town, rows, shapes, towers):
    if town != 'sestriere':
        return towers
    ids = {r['ref']: i for i, r in enumerate(rows)}

    def building(fid):
        return ids[f'001263/edifc/{fid}']

    def tier(i, cut, y, n, roof, pitch, finish, colour, photo):
        s = shapes[i].intersection(cut, grid_size=0.01)
        host = rows[i]['model']
        for poly in parts(s, 10):
            rows[i].setdefault('wings', []).append(
                {
                    'rings': rings(poly),
                    'floor': round(host['eave'] + 0.06, 2),
                    'eave': round(y, 2),
                    'floors': n,
                    'roof': roof,
                    'pitch': pitch,
                    'finish': finish,
                    'color': colour,
                    'photo': photo,
                    'checked': '2026-12-17',
                    'estimated': ['extent', 'floors', 'height', 'facade', 'roof', 'pitch'],
                }
            )

    heights = ground([[p['x'], p['z']] for p in towers])
    for p, h in zip(towers, heights):
        k = p['kind']
        host = building({'rossa': 609, 'bianca': 605, 'atleti': 606}[k])
        p['host'] = host
        p['base'] = round(float(h) + (1.2 if k == 'atleti' else 0), 2)
        p['estimates'].extend(['base', 'bayCount'])
        if k == 'atleti':
            # Allow the upper floor to cantilever from the partially glazed
            # core. The smaller footprint in BDTRE stays authoritative at grade.
            p['support'] = round(0.58 * p['radius'], 2)
            p['estimates'].append('support')
        if k == 'rossa':
            # Recess the white residential block from the glazed lobby.
            s = shapes[host]
            tower = g.Point(p['x'], p['z']).buffer(p['radius'] + 2.7, quad_segs=6)
            tier(
                host,
                s.buffer(-0.53, join_style='mitre').difference(tower),
                2042.1,
                2,
                'hipped',
                0.38,
                'savoy',
                'f5f0e8',
                DRUMS,
            )
    i = building(130)
    s = shapes[i]
    # Local basis from the NW corner along the square. Two shops form a
    # U around the open court. The higher block runs along its rear edge.
    points = list(s.exterior.coords[:-1])
    j = min(range(len(points)), key=lambda j: points[j][0])
    a = points[j]
    b = min(points[j - 1], points[(j + 1) % len(points)], key=lambda q: q[1])
    yaw = math.atan2(a[1] - b[1], b[0] - a[0])
    c, t = math.cos(yaw), math.sin(yaw)

    def at(u, v):
        return a[0] + c * u + t * v, a[1] - t * u + c * v

    def wing(u0, v0, u1, v1):
        return g.Polygon([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)])

    x, z = at(4.1, 4.36)
    side = 6.52
    assert s.contains(wing(0.84, 1.1, 7.36, 7.62))
    towers.append(
        {
            'kind': 'orologio',
            'ref': rows[i]['ref'],
            'day': rows[i]['day'],
            'host': i,
            'photo': CLOCK,
            'project': PIAZZA_CLOCK,
            'checked': '2026-12-17',
            'x': round(x, 2),
            'z': round(z, 2),
            'yaw': round(yaw, 5),
            'size': side,
            'base': rows[i]['model']['eave'],
            'height': 16.25,
            'estimates': ['center', 'size', 'height', 'base', 'yaw', 'facade', 'roof'],
        }
    )
    tier(i, wing(0.68, 7.5, 8.21, 36.25), 2045.44, 3, 'gabled', 0.36, 'orologio', 'f6f4eb', CLOCK)
    tier(i, wing(8.21, 18.1, 40.6, 32.6), 2047.62, 4, 'hipped', 0.36, 'orologio', 'fcf8ed', CLOCK)
    tier(i, wing(32.7, 1.25, 47.32, 16.82), 2039.2, 1, 'hipped', 0.34, 'orologio', 'efece4', CLOCK)
    return towers


def arrival_areas(rows, shapes, roads):
    """Fit a short ploughed approach from the nearest road to an entrance.

    These are estimated walkable areas, separate from official roads and
    parking counts. Leave the geometry and grade of each source unchanged.
    """
    aprons = []
    for i, row in enumerate(rows):
        m = row.get('model', {})
        key = m.get('landmark')
        if key=='capricorno':
            # Access spur in the trees off Via Case Sparse. The civic
            # trace ends opposite the terrace, there is no mapped width.
            road=next(r for r in roads if r.ref=='001259/el_str_tp_str/544')
            assert road.shape.distance(shapes[i])>4
            side=g.LineString(row['polygons'][0][0][8:10])
            connector=g.shortest_line(road.shape,side.centroid)
            shape=g.union_all([road.shape.buffer(1.83),connector.buffer(1.56),side.buffer(3.3)])
            shape=shape.difference(shapes[i],grid_size=0.01)
            assert shape.is_valid and shape.area<251
        elif key=='cheznous':
            # Narrow, shared approach off the named road by the chapel.
            road=next(r for r in roads if r.ref.startswith('w956976290v'))
            face=g.LineString(row['polygons'][0][0][:2])
            passage=face.offset_curve(2.046)
            shape=passage.buffer(2.126).union(g.shortest_line(road.shape,passage).buffer(1.38))
            shape=shape.difference(g.union_all([s for s in shapes if s.intersects(shape)]),grid_size=0.01)
            assert shape.is_valid and shape.area<97
        elif key == 'durancia':
            road = next(r for r in roads if r.ref.startswith('w173434205v'))
            ring = row['polygons'][0][0]
            door = g.LineString([ring[42],ring[0]])
            spur = g.shortest_line(road.shape, door)
            shape=g.union_all([spur.buffer(4.6),door.buffer(1.41),
                                road.shape.buffer(3.27).intersection(door.buffer(17.0))])
            shape=shape.convex_hull.difference(shapes[i],grid_size=0.01)
            assert shape.is_valid and shape.area < 270
        elif key == 'battista':
            face = g.LineString(row['polygons'][0][0][2:4])
            road = min((r for r in roads if r.ref.startswith(('w196281340v','w196326107v'))),
                       key=lambda r: r.shape.distance(face.centroid))
            apron = face.union(face.offset_curve(10.6)).convex_hull
            shape = apron.difference(shapes[i], grid_size=0.01)
            assert shape.is_valid and shape.area < 154
        elif key == 'pacis':
            ring = row['polygons'][0][0]
            # A narrow porch and steps in front of the three arches join
            # the footpath on the hill. The path ends inside the wall.
            road = next(r for r in roads if r.ref.startswith('w359734975v'))
            face = g.LineString(ring[11:14])
            walk = face.offset_curve(4.82)
            apron = g.union_all([face.buffer(1.05), walk.buffer(1.43)]).convex_hull
            shape = apron.difference(shapes[i], grid_size=0.01)
            assert shape.is_valid and shape.area < 68
        elif key == 'municipio':
            # The official centreline stops at the foot of the stairs.
            # Infer the two arms of the approach up to the town hall and
            # the long wing. Keep this out of the measured road inventory.
            road = next(r for r in roads if r.ref == '001263/el_str_tp_str/291')
            ring = row['polygons'][0][0]
            steps = g.LineString(ring[16:18]).centroid
            end = min(road.shape.coords, key=lambda q: steps.distance(g.Point(q)))
            path = g.LineString([*road.shape.coords, steps.coords[0]])
            side = g.LineString(ring[6:15]).offset_curve(4.55, quad_segs=3)
            edge = min(side.coords, key=lambda q: math.dist(end, q))
            branch = g.LineString([end, edge])
            shape = g.union_all(
                [path.buffer(2.22), steps.buffer(4.24), side.buffer(1.71), branch.buffer(1.73)]
            )
            shape = shape.difference(shapes[i], grid_size=0.01)
            assert shape.is_valid and shape.area < 510 and shape.contains(road.shape)
        elif key == 'principi':
            road = next(r for r in roads if r.ref.startswith('w154207525v'))
            # Arrival court visible in the 2012 aerial and operator view.
            # Span the gap between the end of the regional surface and the
            # canopy facing east, keeping the wooded bank east of the drive.
            face = g.LineString(row.get('modelPolygons', row['polygons'])[0][0][42:49])
            entrance = face.buffer(7.2, cap_style='square')
            entry = [
                road.shape.interpolate(road.shape.project(g.Point(point)))
                for point in (face.coords[0], face.coords[-1])
            ]
            s = g.LineString(entry).buffer(5.3, cap_style='square')
            shape = g.union_all([entrance, s]).convex_hull.difference(shapes[i], grid_size=0.01)
            assert shape.area < 870 and shape.intersection(road.shape).length > 14
        else:
            continue
        for poly in parts(shape, 5):
            aprons.append(
                dict(
                    host=i,
                    rings=rings(poly),
                    source={row['ref']: row['day'], road.ref: road.day},
                    photo=m['photo'],
                    checked=m['checked'],
                    estimated=['extent', 'surface'],
                )
            )
    return aprons


# The regional register can divide one complex into several touching
# structures. Preserve each wall and ID, but use a shared exterior. Only
# allow an assembly when the mapped feature still covers the chosen group.
COMPLEXES = {
    'nube': ('w287737218', ('001263/edifc/424', '001263/edifc/514')),
}


def shared_roofs(root, data, shapes):
    rows = data['buildings']
    refs = {row['ref']: i for i, row in enumerate(rows)}
    for anchor, b in enumerate(rows):
        model = b.get('model', {})
        name = model.get('landmark')
        if name not in COMPLEXES:
            continue
        key, parts = COMPLEXES[name]
        (parcel,) = [record for record in mapped(root, data['id']) if record[0].split('v')[0] == key]
        ref, day, s, tags = parcel
        ids = [anchor] + [refs[r] for r in parts]
        group = g.union_all([shapes[i] for i in ids], grid_size=0.01)
        assert group.geom_type == 'Polygon' and not group.interiors
        model['joined'] = list(parts)
        model['foot'] = min(rows[i]['model']['foot'] for i in ids)
        for i in ids:
            share = shapes[i].intersection(s).area / shapes[i].area
            assert share > 0.65 and rows[i]['model']['photo']
            rows[i].setdefault('related', {})[ref] = day
            rows[i]['model']['estimated'].append('sharedRoof')
            rows[i]['model']['siteOverlap'] = round(share, 4)
            if i != anchor:
                assert 'landmark' not in rows[i]['model']
                rows[i]['model']['annex'] = name
        places = [q for q in data['places'] if q.get('host') == anchor and ref in q['source']]
        assert len(places) == 1 and tags['name'] in [places[0]['name'], *places[0].get('aliases', [])]
        places[0]['siteBuildings'] = ids


def campsites(root, data, shapes):
    """Link the directory to the whole mapped camp, preserving its pin."""
    camps = [i for i, b in enumerate(data['buildings']) if b['use'] == 'campeggio' and 'model' in b]
    if not camps and data['id'] != 'pragelato':
        return
    for ref, _, site, tags in mapped(root, data['id']):
        plan = ref.split('v')[0] == 'w261131286'
        if not site.area or not (plan or tags.get('tourism') == 'camp_site'):
            continue
        for place in data['places']:
            if ref not in place['source']:
                continue
            ids = range(len(shapes)) if plan else camps
            group = [i for i in ids if site.intersection(shapes[i]).area > shapes[i].area / 2]
            if not group or place.get('host') not in [None, *group]:
                continue
            place['siteBuildings'] = group
            place['estimated'].append('extent')
            if 'host' not in place:
                place['grounds'] = 'resort' if plan else 'camp'
            if plan:
                plan_chalets(data['buildings'], shapes, group)
            if ref.startswith('w247116795v'):
                gofree(data['buildings'], shapes, group)


def plan_chalets(rows, shapes, ids):
    """The two-storey chalets and loggias at Plan have a shared palette.

    Retain individual BDTRE heights and any explicit roof information.
    Avoid applying the chalet roof to the resort's large gathering spaces.
    """
    from roofs import frame
    from valley_guide import PLAN

    colours = ('f9d698', 'e4b986', 'fbdeb0', 'f5ca94', 'f6dca2')
    for i in ids:
        row, shape = rows[i], shapes[i]
        assert row['use'] == 'strutture ricettive'
        m = row['model']
        m.update(groupReference=PLAN, checked='2026-12-18', finish='plan',
                 color=colours[int(row['ref'].split('/')[-1])%len(colours)])
        if 'roof' not in m['estimated'] or shape.area <= 42:
            continue
        _, _, a, b = frame(max(g.get_parts(shape), key=lambda p: p.area))
        # Repeated L, Z and paired chalet plans share a polygon. The
        # clubhouse at the southern bend has longitudinal roof strips.
        if row['ref'] == '001201/edifc/26':
            gable_row(m, 5, 0.273, across=False)
        elif a >= 10.9:
            gable_row(m, max(2, round(a / 5.0)), 0.48 if a < 22 else 0.342)
        else:
            m.update(roof='gabled', pitch=round(min(0.485, 3.8 / max(1, b)), 3))
            if 'pitch' not in m['estimated']:
                m['estimated'].append('pitch')


def gable_row(m, count, pitch, across=True):
    m.update(roof='gabled', pitch=pitch, ridges=dict(count=count, across=across))
    for field in ('pitch', 'ridges'):
        if field not in m['estimated']:
            m['estimated'].append(field)


def gofree(rows, shapes, ids):
    from roofs import frame
    for i in ids:
        m = rows[i]['model']
        if m['finish'] != 'cabin' or 'roof' not in m['estimated']:
            continue
        _, _, a, b = frame(shapes[i])
        if a > 7.6:
            assert b < 3.4 and a / b > 3
            gable_row(m, round(a / 2.91), 0.559)
