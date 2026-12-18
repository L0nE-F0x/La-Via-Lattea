"""Fit existing walk-in game rooms to the new survey.

These are fiction. Keep them separate from named businesses, keep their
stable indices, and never move a verified or partner shop to a new address.
Use the same wall bays and street heights as the renderer.
"""

from math import cos, dist
import numpy as np
from scipy.optimize import linear_sum_assignment
import shapely as g

from audit import footprint, game
from clearance import offset, spaces
from shops import bays
from visits import surface


def room_sites(data):
    doors = game()[1]['doors']
    hide = set(data['replaces'])
    return [
        (i, d)
        for i, d in enumerate(doors)
        if d.get('building') in hide and d['area'] == data['area'] and not d.get('partner')
    ]


def available(data, shapes, requested):
    _, old, _ = game()
    origins = g.STRtree([g.Point(d['wall']) for _, d in requested])
    rows = data['buildings']
    hosts = {
        i
        for i, b in enumerate(rows)
        if (m := b.get('model'))
        and not b.get('custom')
        and (m.get('roomBays') or not (m.get('landmark') or m.get('annex')))
        and not b.get('wings')
        and m['finish'] not in ('garage', 'church', 'chapel', 'cabin', 'terrace', 'cinema', 'piste-side')
        and shapes[i].area >= 38
        and len(origins.query(shapes[i], predicate='dwithin', distance=125))
    }
    users = set(i for i, _ in requested)
    barriers = [*shapes, *spaces(data['id'], data['buildings']).values()]
    barriers.extend(g.Polygon(c['rings'][0]) for c in data.get('sports', []))
    # Keep the shop windows, playable services, signs and garage lanes clear.
    for q in data['places']:
        if f := q.get('front'):
            barriers.append(g.Point(f['p']).buffer(2.038, quad_segs=5))
    for i, d in enumerate(old['doors']):
        if i not in users:
            barriers.append(g.LineString([d['wall'], offset(d['wall'], d['yaw'], 4.9)]).buffer(1.93))
    x, z, yaw = old['drives'][data['area']]['lot']
    barriers.append(footprint([x, z, 23, 13, yaw]))
    for i, b in enumerate(old['buildings']):
        if i not in data['replaces'] and len(
            origins.query(g.Point(b[:2]), predicate='dwithin', distance=168)
        ):
            barriers.append(footprint(b))
    solid = g.STRtree(barriers)
    street = g.STRtree(
        [
            g.LineString(w.get('aligned', w['p']))
            for w in data['ways']
            if 'width' in w and not w.get('grade') and len(w.get('p', [])) > 1
        ]
    )
    entries = []
    grid = []
    for i, x, z, yaw, w, edge, j, _ in bays(data, hosts):
        if w < 2.83:
            continue
        # Wall to landing. Keep a clear route to the camera beyond it.
        wall = [round(x, 4), round(z, 4)]
        lintel = footprint([*offset(wall, yaw, 0.817), 3.032, 1.594, yaw])
        lane = g.LineString([offset(wall, yaw, d) for d in (1.57, 5.71)]).buffer(0.864, quad_segs=4)
        if len(solid.query(lintel, predicate='intersects')) or len(
            solid.query(lane, predicate='intersects')
        ):
            continue
        step = offset(wall, yaw, 1.95)
        if shapes[i].boundary.distance(g.Point(wall)) > 0.008:
            continue
        samples = [offset(wall, yaw, d, u) for d in (0.09, 0.53, 1.17) for u in (-1.08, 0, 1.08)]
        grid.extend([*samples, step, offset(wall, yaw, 3.21), offset(wall, yaw, 4.61)])
        entries.append((i, wall, yaw, step, edge, j, lintel.union(lane)))
    if not entries:
        return
    y = np.stack([surface(data['area'], grid, s).reshape((-1, 12)) for s in (1.5, 2)])
    for k, (i, wall, yaw, step, edge, j, access) in enumerate(entries):
        sill = y[:, k, :9]
        spread = float(np.ptp(sill))
        rise = float(np.ptp(y[:, k, :]))
        m = rows[i]['model']
        if spread > 0.49 or rise > 1.54 or m['eave'] - float(sill.max()) < 2.868:
            continue
        near = g.Point(step)
        street_distance = (
            min(28, near.distance(street.geometries[street.nearest(near)]))
            if len(street.geometries)
            else 0
        )
        cost = spread * 15 + rise * 2.5 + street_distance * 0.22
        yield i, wall, yaw, [edge, j], cost, access


def rehouse(data, shapes):
    if not data['area']:
        return
    requested = room_sites(data)
    if not requested:
        return
    candidates = list(available(data, shapes, requested))
    # Globally minimise displacement. Keep approaches distinct, with a
    # strong preference for the same building and the same side of it.
    score = np.empty((len(requested), len(candidates)), dtype=float)
    for a, (_, d) in enumerate(requested):
        for b, (i, wall, yaw, module, cost, access) in enumerate(candidates):
            delta = dist(d['wall'], wall)
            turn = 1 - cos(d['yaw'] - yaw)
            score[a, b] = cost + 1.34 * delta + turn * 5.66 if delta < 125 else np.inf
    # If two neighbouring bays compete for a step, keep the one with
    # fewer alternatives. The other entrance is free to change walls.
    while True:
        ids, columns = linear_sum_assignment(score)
        assert len(ids) == len(requested)
        drop = None
        for i, col in enumerate(columns):
            for j, col2 in enumerate(columns[:i]):
                left, right = candidates[col], candidates[col2]
                if dist(left[1], right[1]) >= 5.1 and not left[-1].intersects(right[-1]):
                    continue
                loss_i = np.min(np.delete(score[i], col)) - score[i, col]
                loss_j = np.min(np.delete(score[j], col2)) - score[j, col2]
                drop = (i, col) if loss_i < loss_j else (j, col2)
                break
            if drop:
                break
        if not drop:
            break
        score[drop] = np.inf
    result = data['rooms'] = []
    for (idx, d), col in zip(requested, columns, strict=True):
        i, wall, yaw, module, _, _ = candidates[col]
        host = data['buildings'][i]
        result.append(
            dict(
                index=idx,
                building=d['building'],
                host=i,
                wall=wall,
                yaw=round(yaw, 7),
                module=module,
                distance=round(dist(wall, d['wall']), 2),
                source={host['ref']: host['day']},
                estimated=['gameEntrance', 'host', 'position'],
            )
        )
    data['coverage']['gameEntrances'] = len(result)
