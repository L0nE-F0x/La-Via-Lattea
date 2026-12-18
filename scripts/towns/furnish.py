"""Fit map nodes, then infer seasonal furnishing from actual uses and parking.

Rows carry source IDs/dates and flags for every adjustment. Never substitute
a different business or move a mapped place to an unoccupied storefront.
"""

import json
import math
import random
import subprocess
from collections import Counter
from hashlib import sha256

import numpy as np
import shapely as g
from audit import footprint, game
from clearance import extras, offset, spaces
from coordinates import PROJECT
from streets import PATHS, rings
from typology import ground

# Approximate plan dimensions of original, fitted models. The vehicle
# rectangles include mirrors. No car can be placed across the access aisle.
SIZE = {
    'panchina': (1.84, 0.69),
    'bidone': (0.51, 0.51),
    'vasca': (0.925, 0.925),
    'portasci': (1.49, 0.72),
    'terrazza': (1.98, 0.98),
    'citycar': (1.72, 3.72),
    'navetta': (2.15, 5.18),
    'familiare': (1.89, 4.61),
    'pulmino': (2.32, 7.68),
    'gianni': (0.68, 0.53),
    'marta': (0.63, 0.53),
    'guida': (0.7, 0.57),
    'Lampione': (0.36, 0.36),
    'Acqua': (1.06, 0.81),
    'Getto': (1.04, 1.04),
    'Ottagono': (2.23,2.23),
    'Raccolta': (1.43, 1.29),
    'Fermata': (0.38, 0.35),
    'Presa': (0.56, 0.46),
    'Bandiera': (0.42, 0.42),
    'Fontana': (7.62, 7.62),
    'Obelisco': (2.75, 2.83),
    'Napoleon': (3.37, 3.37),
    'Archetto': (1.52, 0.73),
    'Posta': (0.51, 0.36),
}
KINDS = {
    'street_lamp': 'Lampione',
    'bench': 'panchina',
    'waste_basket': 'bidone',
    'recycling': 'Raccolta',
    'drinking_water': 'Acqua',
    'charging_station': 'Presa',
    'bus_stop': 'Fermata',
    'fountain': 'Getto',
    'bicycle_parking': 'Archetto',
    'post_box': 'Posta',
    'flagpole': 'Bandiera',
}
CARS = {'citycar', 'familiare', 'navetta', 'pulmino'}
PEOPLE = {'gianni', 'marta', 'guida'}
ROUND = math.pi * 2
FOUNTAIN = 'https://climbfinder.com/en/climbs/colle-del-sestriere-pragelato'
OBELISK = (
    'https://www.comune.sestriere.to.it/it-it/novita/avvisi/2020/news-comunicati-stampa/'
    'sestriere-inaugurato-al-colle-il-monumento-intitolato-a-fausto-coppi-172586-1-b4043911fcd337ccf797c04f5ec7dc99'
)


def road_info(ways):
    roads = []
    paths = []
    plots = []
    for w in ways:
        if w.get('grade') == 'tunnel':
            continue
        if 'rings' in w:
            p = g.Polygon(w['rings'][0], w['rings'][1:])
            if p.is_valid and w['kind'] == 'parking' and p.area > 30:
                plots.append((w, p))
        elif w.get('p') and isinstance(w['p'][0], list):
            q = g.LineString(w.get('aligned', w['p']))
            if q.length < 0.12:
                continue
            if w['kind'] in PATHS:
                paths.append(q)
            else:
                roads.append((q, w.get('width', 5.6)))
    return roads, paths, plots


def orientation(point, tree, roads):
    if not roads:
        return 0, 999, 5.5
    i = int(tree.nearest(point))
    curve, width = roads[i]
    t = curve.project(point)
    a = curve.interpolate(max(t - 2, 0))
    b = curve.interpolate(min(t + 2, curve.length))
    angle = math.atan2(a.y - b.y, b.x - a.x)
    # Turn the front of a bench towards the street.
    pt = curve.interpolate(t)
    if (pt.x - point.x) * math.sin(angle) + (pt.y - point.y) * math.cos(angle) < 0:
        angle += math.pi
    return angle, point.distance(pt), width


def edges(poly, point, distance):
    faces = []
    for boundary in rings(poly):
        for a, b in zip(boundary, boundary[1:] + boundary[:1]):
            line = g.LineString([a, b])
            w = line.length
            if w < 2.85 or line.distance(point) > distance:
                continue
            along = max(1.33, min(w - 1.33, line.project(point)))
            origin = line.interpolate(along)
            yaw = math.atan2(a[1] - b[1], b[0] - a[0])
            if poly.contains(g.Point(offset(origin.coords[0], yaw, 0.23))):
                continue
            faces.append((origin.distance(point), origin.coords[0], yaw, along, w - along))
    return sorted(faces)


def restrictions(data, shapes, walking=False):
    study = data['id']
    _, old, _ = game()
    aux = extras()
    # Game doors, marked walking tour, driveways and chair exits take priority.
    keep = [*shapes, *(g.Polygon(pool.get('deck',pool['rim'])) for pool in data.get('baths', []))]
    for edge in data.get('edges', []):
        keep.extend(footprint(panel) for panel in edge['panels'])
    for court in data.get('sports', []):
        keep.append(g.Polygon(court['rings'][0]))
        keep.extend(footprint(panel) for panel in court['panels'])
    for kind, area in spaces(study, data['buildings']).items():
        # The walking tour is clear of fixtures so pedestrians can use it.
        if not (walking and kind == 'promenade'):
            keep.append(area)
    for p in data['parts']:
        if 'radius' in p:
            keep.append(g.Point(p['x'], p['z']).buffer(p['radius']))
    rooms = {q['index']: q for q in data.get('rooms', [])}
    for index, d in enumerate(old['doors']):
        if d['area'] == data['area']:
            d = rooms.get(index, d)
            keep.append(g.LineString([d['wall'], offset(d['wall'], d['yaw'], 4.2)]).buffer(1.74))
    for q in data['places']:
        if q.get('machine'):
            keep.append(footprint(q['machine']['box']))
        f = q.get('front')
        if not f:
            continue
        p, yaw, w = f['p'], f['yaw'], f['width']
        keep.append(footprint([*offset(p, yaw, 0.47), w + 0.13, 1.04, yaw]))
        if not walking:
            keep.append(footprint([*offset(p, yaw, 1.52, w * 0.304), 1.44, 3.04, yaw]))
    if study == 'sestriere':
        keep.extend(footprint(b).buffer(0.46) for b in aux['bays'])
        keep.extend(footprint(b).buffer(0.65) for b in aux['lot'])
        keep.extend(g.Point(p).buffer(0.87) for p in aux['squareLamps'])
        keep.extend(g.Point(p).buffer(0.58) for p, *_ in aux['walkingSigns'])
    else:
        x, z, yaw = old['drives'][data['area']]['lot']
        keep.append(footprint([x, z, 23, 13, yaw]))
    return g.STRtree([p for p in keep if not p.is_empty])


def uneven(area, candidates):
    # Contact points vary by model. Use the same axle geometry and slope
    # calculation for the two terrain quality settings and the rider.
    active = [
        (i, [o['asset'], *rectangle(o)])
        for i, (o, *_) in enumerate(candidates)
        if o['asset'] in CARS | PEOPLE | {'terrazza'}
    ]
    if not active:
        return set()
    payload = json.dumps([row for _, row in active]).encode()
    reject = set()
    for step in [1.5, 2]:
        indices = json.loads(
            subprocess.check_output(
                ['node', 'scripts/towns/pavement.mjs', str(area), str(step), '--fit'],
                cwd=PROJECT,
                input=payload,
            )
        )
        reject.update(active[i][0] for i in indices)
    return reject


def plan(data, shapes, extra_people=True):
    road, paths, plots = road_info(data['ways'])
    streets = g.STRtree([r[0] for r in road])
    squares = g.STRtree(
        [
            g.Polygon(w['rings'][0], w['rings'][1:])
            for w in data['ways']
            if w['kind'] == 'square' and 'rings' in w
        ]
    )
    park_benches = [r['p'] for r in data['furniture'] if r['kind'] == 'bench']
    endpoints = ground(
        [offset(pt, a, 0.71) for pt in park_benches for a in (0, math.pi / 2, math.pi, math.pi * 1.5)]
    )
    grade = {}
    for point, (s, e, n, w) in zip(park_benches, endpoints.reshape((-1, 4))):
        if math.hypot(e - w, s - n) > 0.166:
            grade[tuple(point)] = math.atan2(w - e, n - s)
    keep = restrictions(data, shapes)
    windows = g.STRtree(
        [
            footprint([*offset(f['p'], f['yaw'], 2.47), f['width'] + 1.96, 4.94, f['yaw']])
            for q in data['places']
            if (f := q.get('front'))
        ]
    )
    transit = g.STRtree(
        [q.buffer(max(0.74, min(3.03, w * 0.41))) for q, w in road] + [p.buffer(0.76) for p in paths]
    )
    props = []
    overlaps = []
    occupied = {}
    crossings = []
    # Keep a list of legal candidate positions for each object. Batch the
    # terrain calls across the entire area so it only needs one height grid.
    candidates = []

    def add(asset, point, angle, source, origin, style=None):
        point = [round(float(t), 2) for t in point]
        w, d = SIZE[asset]
        yaw = round(math.remainder(angle, ROUND), 5)
        p = footprint([*point, w, d, yaw])
        clearance = p.buffer(0.18 if asset in PEOPLE else 0.1, join_style='mitre')
        if len(keep.query(clearance, predicate='intersects')):
            return None
        if asset in CARS and len(windows.query(clearance, predicate='intersects')):
            return None
        if origin != 'mapped' and len(transit.query(p, predicate='intersects')):
            return None
        if (
            origin == 'mapped'
            and asset not in ('Lampione', 'Fermata', 'Bandiera', 'Fontana','Ottagono')
            and len(transit.query(p, predicate='intersects'))
            and not len(squares.query(p, predicate='within'))
        ):
            # A regional road-name axis also passes through pedestrian
            # piazzas. Keep the routing masks, but don't turn that line
            # into a six-metre driving ban across a public square.
            return None
        samples = [
            offset(point, yaw, i * d * 0.42, j * w * 0.425)
            for i, j in [(-1, -1), (-1, 1), (1, -1), (1, 1), (0, 0)]
        ]
        result = {'asset': asset, 'p': point, 'yaw': yaw, 'source': source, 'placement': origin}
        if style is not None:
            result['variant'] = style
        candidates.append((result, p, clearance, samples))
        return len(candidates) - 1

    jobs = []

    def job(items, record=None):
        jobs.append(([i for i in items if i is not None], record))

    for r in data['furniture']:
        p = r['p']
        point = g.Point(p)
        yaw, d, w = orientation(point, streets, road)
        key = r['ref'].split('v')[0]
        if r['kind'] == 'crossing':
            if d <= max(4.3, w * 0.75):
                crossings.append(
                    {
                        'p': p,
                        'yaw': round(yaw, 5),
                        'length': round(min(w, 8.8), 2),
                        'ref': r['ref'],
                        'day': r['day'],
                        'estimated': ['direction', 'width', 'markings'],
                    }
                )
                r['fit'] = 'ground'
            else:
                r['fit'] = 'no road'
            continue
        model = KINDS.get(r['kind'])
        source = {'ref': r['ref'], 'day': r['day']}
        if data['id'] == 'sestriere' and key == 'n4085371734':
            model = 'Fontana'
            source.update(photo=FOUNTAIN, checked='2026-12-17')
        if data['id'] == 'sestriere' and key == 'n3643920976':
            model = 'Obelisco'
            source.update(
                photo='https://www.komoot.com/highlight/2101649', site=OBELISK, checked='2026-12-17'
            )
        if data['id']=='jouvenceaux' and key=='n8297204188':
            from sauze import FRESCO
            model='Ottagono'
            source.update(photo=FRESCO,checked='2026-12-18')
        if data['id'] == 'montgenevre' and key == 'n3469636074':
            from montgenevre import PAGES
            model = 'Napoleon'
            source.update(photo=PAGES['obelisk'], checked='2026-12-18')
            yaw = -0.531
        if not model:
            r['fit'] = 'no model'
            continue
        if (
            model == 'Lampione'
            and data['id'] == 'sestriere'
            and any(math.dist(s, p) < 2.1 for s in extras()['squareLamps'])
        ):
            r['fit'] = 'existing'
            continue
        search = [p]
        if model not in ('Napoleon', 'Obelisco', 'Fontana'):
            for dz, dx in [
                (-0.52, 0),
                (-1.06, 0),
                (-1.51, 0),
                (-0.46, -0.68),
                (-0.46, 0.68),
                (0, 0.73),
                (0, -0.73),
                (0.56, 0),
                (1, 0),
            ]:
                search.append(offset(p, yaw, dz, dx))
        if model == 'panchina' and tuple(p) in grade:
            yaw = grade[tuple(p)]
        elif model in ('panchina', 'Acqua'):
            foot = [(path, 1.6) for path in paths if path.distance(point) < 4]
            if foot:
                yaw, _, _ = orientation(point, g.STRtree([q for q, w in foot]), foot)
            elif d > 7:
                yaw = 0
        if model == 'Obelisco':
            yaw = -2.49
        if model in ('Lampione', 'Presa'):
            search.extend(
                offset(p, yaw + angle * math.pi / 4, radius)
                for radius in (1.1, 1.88, 2.37)
                for angle in range(8)
            )
        job([add(model, q, yaw, source, 'mapped') for q in search], r)
    if data['id']=='sauze':
        from sauze import FONTE
        # The description and village guide place this beside the parish,
        # while the page's map points to Piazza Assietta. No measured pin.
        i=next(i for i,r in enumerate(data['places']) if 'w593497750v5' in r['source'])
        src={'place':i, 'photo':FONTE, 'checked':'2026-12-18',
             'note':'Estimated beside San Giovanni, municipal map points to Piazza Assietta.'}
        corner=[[-1845.71,-7409.47],[-1846.29,-7409.65],[-1843.95,-7409.89],[-1837.26,-7413.85],[-1859.1,-7419.13]]
        job([add('Ottagono',pt,-0.61,src,'estimated')for pt in corner])
    # Tables, gear and temporary planting are inferred beside a confirmed
    # use only. They do not turn a postal estimate into a signed shopfront.
    for i, r in enumerate(data['places']):
        if 'host' not in r or r['accuracy'] not in ('point', 'partner', 'site'):
            continue
        if r['kind'] not in ('restaurant', 'bar', 'stay', 'shop'):
            continue
        s = shapes[r['host']]
        if s.is_empty:
            continue
        host = max((p for p in g.get_parts(s)), key=lambda f: f.area)
        if front := r.get('front'):
            site = [(0, front['p'], front['yaw'], 4.95, 4.95)]
        else:
            site = edges(host, g.Point(r['p']), 22)
        source = {'place': i}
        if not site:
            continue

        def fittings(asset, shifts, depth, turn=0, site=site, source=source):
            choices = []
            half = SIZE[asset][0] * 0.5
            for _, point, yaw, left, right in site[:4]:
                for along in shifts:
                    if not half - left <= along <= right - half:
                        continue
                    choices.append(
                        add(asset, offset(point, yaw, depth, along), yaw + turn, source, 'estimated')
                    )
            job(choices)

        landmark=data['buildings'][r['host']].get('model',{}).get('landmark')
        trading = r['kind'] in ('restaurant', 'bar') or landmark in ('chabertonlodge','assietta')
        if landmark=='chabertonlodge':
            for distance in (3.34,6.34):
                for lateral in (-15.1,-12.4,-8.31,-5.68,6.1,9.32,12.928,16.43):
                    opts=[offset((-1875.2,-7196.12),-1.124,distance+delta,lateral)
                          for delta in (0,0.43,-0.46)]
                    job([add('terrazza',pt,-1.124+0.012*lateral,source,'estimated')for pt in opts])
        if trading:
            fittings('terrazza', [-1.78, 1.78, -3.9, 3.9], 2.27, 0.036)
            fittings('terrazza', [1.83, -1.83, 4.03, -4.03], 2.25, -0.066)
        sports = (
            front['display'] == 'Sport'
            if front
            else any(
                k in r['name'].lower() for k in ['ski', 'sport', 'board', 'sci ', 'surf', 'neve', 'rental']
            )
        )
        if sports or r['kind'] == 'stay':
            fittings('portasci', [-1.63, 1.62, -3, 3], 1.15)
        if trading or r['kind'] == 'stay':
            fittings('vasca', [-1.65, 2.8, -2.8, 3.67, -3.67], 1.4 if front else 0.98)
        if extra_people and (trading or sports) and i % 4 != 0:
            visitor = ['gianni', 'marta', 'guida'][i % 3]
            fittings(visitor, [2.4, -2.4, 3.73, -0.73], 3.55, math.pi - 0.39)
    # The perimeter of each outdoor car park is a better guide to where
    # cars can stand than random points inside it. Leave the middle aisle.
    waiting = [g.Point(r['p']) for r in data['furniture'] if r['kind'] == 'bus_stop']
    if waiting:
        lot_candidates = []
        for r, s in plots:
            if min(q.distance(s) for q in waiting) > 42:
                continue
            boundary = rings(s.simplify(0.4))[0]
            for a, b in zip(boundary, boundary[1:] + boundary[:1]):
                line = g.LineString([a, b])
                if line.length < 10:
                    continue
                yaw = math.atan2(b[0] - a[0], b[1] - a[1])
                for t in np.arange(4.45, line.length - 4, 5):
                    pt = offset(line.interpolate(t).coords[0], yaw, 0, 1.88)
                    if not s.contains(footprint([*pt, 2.57, 8.11, yaw])):
                        continue
                    distance = min(g.Point(pt).distance(p) for p in waiting)
                    if distance < 65:
                        opt = add('pulmino', pt, yaw, {'ref': r['ref'], 'day': r['day']}, 'estimated')
                        if opt is not None:
                            lot_candidates.append((distance, opt))
        job([i for _, i in sorted(lot_candidates)])
    seen_lots = []
    for r, s in sorted(plots, key=lambda t: (t[0]['ref'].startswith('w'), -t[1].area)):
        # Two source descriptions of one car park should not produce
        # two orthogonal rows in the same strip of land.
        if any(s.intersection(q).area / s.area > 0.55 for q in seen_lots if s.intersects(q)):
            continue
        seen_lots.append(s)
        seed = int.from_bytes(sha256(r['ref'].encode()).digest()[:8], 'big')
        rng = random.Random(seed)
        lines = rings(s.simplify(0.49))[0]
        placed = 0
        for a, b in zip(lines, lines[1:] + lines[:1]):
            line = g.LineString([a, b])
            if line.length < 6.5:
                continue
            angle = math.atan2(a[1] - b[1], b[0] - a[0])
            n = int(line.length / 2.88)
            for k in range(n):
                if rng.random() > 0.56 or placed >= min(27, s.area / 42):
                    continue
                model = rng.choices(['citycar', 'familiare', 'navetta'], [53, 33, 14])[0]
                w, l = SIZE[model]
                t = line.length * (k + rng.uniform(0.397, 0.632)) / n
                edge = line.interpolate(t)
                center = offset(edge.coords[0], angle, -l * 0.5 - rng.uniform(0.53, 0.99))
                yaw = angle + (math.pi if rng.random() > 0.62 else 0) + rng.uniform(-0.043, 0.043)
                section = footprint([*center, w + 0.17, l + 0.2, yaw])
                if not s.contains(section):
                    continue
                if any(q.intersects(section) for q in seen_lots[:-1]):
                    continue
                index = add(
                    model, center, yaw, {'ref': r['ref'], 'day': r['day']}, 'estimated', rng.randrange(9)
                )
                if index is not None:
                    job([index])
                    placed += 1

    skipped = uneven(data['area'], candidates)
    if candidates:
        terrain = ground([pt for _, _, _, points in candidates for pt in points]).reshape((-1, 5))
    for choices, record in jobs:
        for i in choices:
            if i in skipped:
                continue
            obj, poly, pad, _ = candidates[i]
            p = obj['p']
            if any(
                pad.intersects(overlaps[j]) for j in occupied.get((int(p[0] // 8), int(p[1] // 8)), ())
            ):
                continue
            model = obj['asset']
            car = model in CARS
            heights = terrain[i]
            slope = max(0.4, math.hypot(*SIZE[model]))
            if (heights.max() - heights.min()) / slope > (
                0.117
                if car
                else 0.41
                if model in ('Lampione', 'Fermata', 'panchina', 'Bandiera')
                else 0.19
            ):
                continue
            a, b, c, d, h = heights
            if car and max(abs(a + d - b - c) / 4, abs((a + b + c + d) / 4 - h)) > 0.075:
                continue
            if record is not None:
                moved = p != record['p']
                record['fit'] = 'adjusted' if moved else 'matched'
                if moved:
                    obj['placement'] = 'adjusted'
            obj['estimated'] = ['design', 'orientation'] + (
                ['position'] if obj['placement'] != 'mapped' else []
            )
            # Include every cell that a subsequent vehicle can reach.
            for dx in range(-2, 3):
                for dz in range(-2, 3):
                    occupied.setdefault((int(p[0] // 8) + dx, int(p[1] // 8) + dz), []).append(
                        len(overlaps)
                    )
            overlaps.append(poly)
            props.append(obj)
            break
        else:
            if record is not None:
                record['fit'] = 'clearance'
    data['decor'] = props
    data['crossings'] = crossings
    data['coverage']['fitted'] = dict(Counter(p['fit'] for p in data['furniture']))
    data['coverage']['props'] = dict(Counter(o['asset'] for o in props))


def rectangle(o):
    return [*o['p'], *SIZE[o['asset']], o['yaw']]
