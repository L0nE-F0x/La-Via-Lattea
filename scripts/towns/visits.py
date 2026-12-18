"""Find a nearby public vantage point for a listed place, never an invented door.

Use street edges and paths in the map. Reject close walls, street furniture,
traffic lanes and the game's existing mission, lift and holiday clearances.
Check the ground on both terrain grids before offering a walk in the guide.
"""

from hashlib import sha256
import math
import subprocess

import numpy as np
import shapely as g

from audit import footprint
from clearance import extras, offset
from coordinates import PROJECT
from furnish import restrictions, rectangle

MARGIN = 1.12

# View the entrance from the public ground opposite its surveyed wall.
# Each tuple gives vertex indices, preferred distance and camera aim in m.
FACADES = {
    'antonio': (9,11,9.82,3.01),
    'sauzeparish': (0,1,13.5,6.42),
    'battista': (2, 3, 24.2, 10.2),
    'palazzocesana': (20, 23, 18.7, 5.73),
    'durancia': (42, 0, 19.03, 4.87),
    'maurice': (1, 2, 27.1, 10.63),
    'saintroch': (9, 0, 7.82, 2.48),
    'douleurs': (0, 1, 6.7, 2.91),
    'sainteanne': (3, 0, 7.85, 2.2),
    'passethotel': (0, 2, 14.8, 4.83),
    'gofree': (14, 0, 22.95, 5.13),
    'assunta': (1, 2, 19.5, 8.25),
}


def pavements(data, *, courts=True):
    segments = []
    if not data['area']:
        segments.append(g.LineString(extras()['promenade']))
    for r in data['ways'] + data.get('forecourts', []):
        if r.get('grade') or (not courts and r.get('kind') == 'courtyard'):
            continue
        if 'rings' in r:
            p = g.Polygon(r['rings'][0], r['rings'][1:])
            if p.area > 0 and p.is_valid:
                segments.extend(g.get_parts(p.boundary))
                # Include squares and broad access courts, where the
                # outer edge alone would run along the building wall.
                inset = p.buffer(-3.4, quad_segs=3)
                for piece in g.get_parts(inset):
                    if not piece.is_empty:
                        segments.extend(g.get_parts(piece.boundary))
        elif 'width' in r:
            line = g.LineString(r.get('aligned', r['p']))
            if r['width'] <= 2.4 or r['kind'] == 'pedestrian':
                segments.append(line)
            else:
                for side in (-1, 1):
                    segments.extend(g.get_parts(line.offset_curve(side * (r['width'] / 2 + 0.82))))
    if not segments:
        return np.empty((0, 2))
    # A centreline can be all we have through a wide, walkable frontage.
    # Sample the gap by the shop too, only where it connects directly to
    # a street or path. These are estimated viewpoints like all the others.
    network = g.STRtree(segments)
    for q in data['places']:
        if 'host' in q and (deck := data['buildings'][q['host']].get('deck')):
            # Step-free side of the forecourt, beyond the lowest stair.
            for t in (8.6, 10.5, 12.2):
                segments.append(g.LineString([offset(deck['p'], deck['yaw'], t, x) for x in (-8, 8)]))
        if q.get('machine'):
            # Sample the covered counter recess just inside the building
            # line. Keep the ordinary grade, slope and exclusion checks.
            x, z, w, h, yaw = q['machine']['box']
            for reach in (2.108, 2.309, 2.577, 2.762):
                segments.append(
                    g.LineString([offset((x, z), yaw, reach, t) for t in (-0.926, 0.8, 2.309)])
                )
        if f := q.get('front'):
            for d in (3.97, 5.6, 7.2):
                line = g.LineString([offset(f['p'], f['yaw'], d, s) for s in (-2.4, 2.4)])
                if len(network.query(line, predicate='dwithin', distance=5.3)):
                    segments.append(line)
    return np.unique(np.round(g.get_coordinates(g.segmentize(segments, 1.55)), 2), axis=0)


def surface(area, points, step):
    data = np.asarray(points, dtype='<f8').reshape((-1, 2))
    values = subprocess.check_output(
        ['node', 'scripts/towns/pavement.mjs', str(area), str(step)], cwd=PROJECT, input=data.tobytes()
    )
    return np.frombuffer(values, dtype='<f4')


def available(data, shapes, points, margin=MARGIN):
    fixtures = [footprint(rectangle(o)) for o in data['decor']]
    solids = g.STRtree([*restrictions(data, shapes, walking=True).geometries, *fixtures])
    clash, _ = solids.query(g.points(points), predicate='dwithin', distance=margin)
    return np.delete(points, np.unique(clash), axis=0)


def gradients(area, points):
    offsets = np.array([[0, 0], [0.65, 0], [-0.65, 0], [0, 0.65], [0, -0.65]])
    samples = points[:, None, :] + offsets
    runs = [surface(area, samples, step).reshape((-1, 5)) for step in (1.5, 2.0)]
    high = np.maximum(np.ptp(runs[0], axis=1), np.ptp(runs[1], axis=1))
    return high, runs[0][:, 0]


def visits(data, shapes):
    data['coverage']['walks'] = 0
    points = available(data, shapes, pavements(data))
    if not len(points):
        return
    high, levels = gradients(data['area'], points)
    take = np.isfinite(high) & (high <= 0.33)
    points, levels, high = points[take], levels[take], high[take]
    # Courtyard paving by itself says nothing about public access. Keep
    # the street view for shops and hotels wherever one is feasible.
    public = {tuple(pt) for pt in pavements(data, courts=False)}
    street = [tuple(pt) in public for pt in points]
    stops = g.STRtree(g.points(points))
    sites = g.STRtree(shapes)
    objects = g.STRtree([footprint(rectangle(o)).buffer(0.53) for o in data['decor']])
    # Sample the shop sill on the playable surface. Some of the arcades
    # are a whole floor higher than the opposite side of the street.
    sills = [offset(f['p'], f['yaw'], 0.23) for q in data['places'] if (f := q.get('front'))]
    sill = dict(zip(sills, surface(data['area'], sills, 1.5))) if sills else {}
    used = set()
    for place in data['places']:
        if place.get('partner') or any('different restaurant' in s for s in place.get('precision', [])):
            continue
        pin = g.Point(place['p'])
        host = place.get('host')
        building = host is not None and not shapes[host].is_empty
        if not building and place['accuracy'] in ('address', 'block'):
            continue
        row = data['buildings'][host] if building else None
        m = row['model'] if building else {}
        ref = m.get('landmark')
        front = place.get('front')
        sign = place.get('sign')
        garden_view = ref == 'valledue' and place.get('siteBuildings')
        camp = place.get('siteBuildings') if place.get('grounds') or row and row.get('use') == 'campeggio' else None
        club = ref == 'valledue' and not garden_view
        station = not building and place['kind'] == 'lift' and data['id'] == 'borgata'
        marker = 'n3469636074v4' in place['source']
        olympic = 'Stadio del Trampolino' in place.get('aliases', [])
        if ref in FACADES and not sign:
            a, b, depth, above = FACADES[ref]
            sign = {'wall': [a, b], 'distance': depth, 'aim': above}
        if garden_view:
            # Retain the registered civic pin on the west block. The
            # opposite pavement looks up at the shared courtyard instead.
            host = next(i for i in garden_view if data['buildings'][i]['ref'] == '001263/edifc/382')
            row = data['buildings'][host]
            m = row['model']
            sign = {'wall': [10, 11], 'distance': 23.34, 'aim': 12.24}
        if ref == 'teit' and place['kind'] == 'stay':
            sign = {'wall': [18, 0], 'distance': 11.1, 'aim': 4.1}
        if ref == 'hermitage' and place['kind'] == 'restaurant':
            # The cafe pin falls inside the same hotel. Face its row of
            # ground-floor arches, beyond the firs in the garden.
            sign = {'wall': [0, 6], 'frame': 0.584, 'distance': 10.9, 'aim': 2.686}
        if sign:
            ring = row.get('modelPolygons', row['polygons'])[0][0]
            a, b = (ring[k] for k in sign['wall'])
            pin = g.LineString([a, b]).interpolate(sign.get('frame', 0.5), normalized=True)
            norm = math.dist(a, b)
            face = (a[1] - b[1]) / norm, (b[0] - a[0]) / norm
        wide = (place['kind'] in ('stay', 'church', 'landmark', 'building') or club) and building
        towers = [t for t in data['parts'] if wide and t['host'] == host and 'radius' in t]
        shop = front and not towers and not wide
        if shop:
            face = math.sin(front['yaw']), math.cos(front['yaw'])
            pin = g.Point(front['p'][0] + face[0] * 0.48, front['p'][1] + face[1] * 0.48)
            level = sill[offset(front['p'], front['yaw'], 0.23)]
        if towers:
            show = max(48, min(76, towers[0]['floors'] * 4.85))
            mass = g.MultiPoint([(p['x'], p['z']) for p in towers]).centroid
        else:
            show = min(28, max(10, m.get('floors', 1) * 3.5)) if wide else 6.5
        if sign:
            show = sign['distance']
        if ref == 'pacis':
            show = 6.4
        if ref == 'visitazione':
            show = 10.6
        if ref == 'municipio':
            show = 21
        if club or station:
            show = 24
        if place.get('grounds'):
            show = 17 if place['grounds'] == 'resort' else 10
        if marker:
            show = 17.1
        if olympic:
            # Frame both jumps from beside the lower access road, facing
            # up the two landing slopes. Avoid a visit on the inrun itself.
            pin = g.Point(4636,-5286)
            show = 85
        best = None
        # Prefer the actual street side for a point, a visible broad side
        # for a mapped complex. Do not offer an arrival through another roof.
        sample = mass if towers else shapes[host] if wide else pin
        if camp:
            # A street view of the outer cabins. Never place the guest
            # inside the private rows just to get close to the map pin.
            sample = g.union_all([shapes[i] for i in camp if not data['buildings'][i]['model'].get('landmark')])
        candidates = stops.query(sample, predicate='dwithin', distance=show + 13)
        for n in candidates:
            q = stops.geometries[n]
            if olympic:
                target = pin
                if q.x > 4620 or q.y > -5330 or abs((pin.x-q.x)-(pin.y-q.y)) > 36:
                    continue
            elif sign:
                target = pin
                cosine = ((q.x - pin.x) * face[0] + (q.y - pin.y) * face[1]) / max(0.01, q.distance(pin))
                if cosine < 0.35:
                    continue
            elif ref == 'principi':
                target = g.Point(-454.62, 1072.25)
            elif ref == 'pacis':
                a, u, b = row['polygons'][0][0][11:14]
                target = g.LineString([a, u, b]).centroid
                if q.x >= target.x - 1.8 or q.y < target.y + 1.5:
                    continue
            elif ref == 'visitazione':
                target = g.LineString(row['polygons'][0][0][7:9]).centroid
                dx, dz = q.x - target.x, q.y - target.y
                if dx < 3 or dz < 3 or abs(dx - dz * 0.9) > 2.4:
                    continue
            elif ref == 'municipio':
                # Frame the recessed entrance and flags along Via Europa.
                target = g.LineString(row['polygons'][0][0][16:18]).centroid
                if q.y < target.y + 6 or q.x < target.x - 3:
                    continue
            elif towers:
                if shapes[host].distance(q) < 6:
                    continue
                target = mass
            elif shop:
                target = pin
                cosine = ((q.x - pin.x) * face[0] + (q.y - pin.y) * face[1]) / max(0.01, q.distance(pin))
                if cosine < 0.46:
                    continue
            elif camp:
                target = g.Point(g.shortest_line(q, sample).coords[-1])
            elif building:
                target = g.Point(g.shortest_line(q, shapes[host]).coords[-1])
                if target.distance(pin) > 18 and not wide and place['accuracy'] != 'site':
                    continue
                if target.distance(q) < 2.92:
                    continue
            else:
                target = pin
            reach = target.distance(q)
            if reach < (2.442 if place.get('machine') else 3) or reach > show + 13:
                continue
            view = g.LineString([q, target])
            hits = [j for j in sites.query(view, predicate='intersects') if j != host]
            if camp:
                hits = [j for j in hits if j not in camp or shapes[j].distance(target) > 0.01]
            if camp or club or station:
                if not street[n]:
                    continue
                camera = offset((q.x, q.y), math.atan2(target.x - q.x, target.y - q.y), -4.36)
                if len(sites.query(g.LineString([q, camera]).buffer(0.58), predicate='intersects')):
                    continue
            if garden_view:
                if any(data['buildings'][j]['model'].get('landmark') != 'prato' for j in hits):
                    continue
                # Allow the low garage only below the sight line to the
                # gallery, with an allowance for its snow cap and rails.
                if any(
                    levels[n] + 1.696 + (sign['aim'] - 1.696) * shapes[j].distance(q) / reach
                    < data['buildings'][j]['model']['eave'] + 1.31
                    for j in hits
                ):
                    continue
                camera = offset((q.x, q.y), math.atan2(target.x - q.x, target.y - q.y), -4.36)
                if len(sites.query(g.LineString([q, camera]).buffer(0.58), predicate='intersects')):
                    continue
            elif hits:
                continue
            # Stay on the observed approach to Principi and on the entrance
            # side of Grand Hotel. The broad fan at Nest faces west.
            if ref == 'principi' and (q.x < -430 or abs(q.y - 1067) > 18):
                continue
            if ref == 'grand' and q.y > 113:
                continue
            if ref == 'nest' and q.x > -362:
                continue
            cost = abs(reach - show) * 0.72 + high[n] * 11 + target.distance(pin) * (0.21 if wide else 1.0)
            if sign and data['id'] != 'sestriere' and data['id'] != 'borgata':
                # An unobstructed eye line at the stop can still put the
                # chase camera inside a building on the opposite corner.
                camera = offset((q.x, q.y), math.atan2(target.x - q.x, target.y - q.y), -4.36)
                corridor = g.LineString([q, camera]).buffer(0.51)
                if len(sites.query(corridor, predicate='intersects')):
                    cost += 32
                if len(objects.query(corridor, predicate='intersects')):
                    cost += 5
            if place.get('grounds'):
                cost -= target.distance(pin) * 0.94
            if sign:
                cost += 12.5 * (1 - cosine)
            elif not street[n] and place['kind'] != 'church':
                cost += 45
            if shop:
                cost += 9.6 * (1 - cosine) + min(15, abs(level - levels[n]) * 2.8)
            if len(objects.query(view, predicate='intersects')):
                cost += 7.8
            if towers and q.y < target.y and len(towers) > 1:
                cost += 16
            if ref == 'principi':
                cost += abs(q.y - 1064) * 1.2
            if ref == 'grand':
                cost += abs(q.x + 229) * 0.57
            if best is not None and cost >= best[0]:
                continue
            aim = max(2.25, min(14, m.get('eave', 0) - levels[n]) * 0.49) if wide else 2.35
            if place.get('grounds') == 'resort':
                aim = 3.83
            if marker:
                aim = 6.7
            if olympic:
                aim = 29.7
            elif sign:
                aim = sign['aim']
            elif towers:
                aim = min(21, towers[0]['floors'] * towers[0]['pitch'] * 0.47)
            elif ref == 'pacis':
                aim = 4.07
            elif ref == 'visitazione':
                aim = 4.6
            elif ref == 'principi':
                aim = 10.6
            elif shop:
                aim = 2.13 + (level - levels[n]) * 0.9
            # The walk camera sits behind and above the rider and normally
            # looks down towards the boots. Lift its aim to the first row
            # of windows and frame the towers from across the forecourt.
            pitch = max(0.02, min(0.49, 0.17 + math.atan2(aim - 1.98, reach + 4.6)))
            yaw = math.atan2(target.x - q.x, target.y - q.y)
            best = cost, n, yaw, pitch
        if best:
            _, n, yaw, look = best
            token = sha256(
                (data['id'] + '|' + next(iter(place['source'])) + '|' + place['name']).encode()
            ).hexdigest()[:12]
            assert token not in used
            used.add(token)
            place['walk'] = dict(key=token, p=points[n].tolist(), yaw=round(yaw, 5), look=round(look, 5))
            place['estimated'].append('viewpoint')
    data['coverage']['walks'] = len(used)
