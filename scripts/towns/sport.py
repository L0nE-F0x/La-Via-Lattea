"""Map registered outdoor courts, keeping newer evidence separate.

No imagery ships in the game. For the split tennis site at Borgata use
only an interpreted rectangle from AGEA 2024. The older survey should
remain readable independently even if a sport has changed since then.
"""

import math
import numpy as np
import shapely as g

import agea
from audit import footprint
from clearance import spaces
from coordinates import features
from districts import STUDY
from inventory import iso
from places import html
from streets import rings, parts, lines

NOTICE = (
    'https://www.comune.sestriere.to.it/it-it/novita/avvisi/2024/news-comunicati-stampa/'
    'borgata-sestriere-inaugurato-il-nuovo-campo-da-padel-la-frazione-sempre-piu-accogliente-grazie-ai-'
    'lavori-del-psr-324061-1-aaad7ed8fecb9272246ff036d00d3605'
)


def blue_rectangle(root, polygon):
    """Find the largest contiguous blue area inside this specific parcel."""
    picture, u, v, dates = agea.view(root, polygon.bounds)
    x, z = np.meshgrid(u, v)
    red, green, blue = np.asarray(picture, dtype=np.float32).transpose(2, 0, 1)
    mask = (blue > red + 18) & (blue > green + 8) & g.contains_xy(polygon, x, z)
    cloud = g.points(x[mask], z[mask])
    pieces = g.union_all(g.buffer(cloud, 0.34, quad_segs=3))
    valid = [p for p in parts(pieces) if 168 < p.area < 230]
    if len(valid) != 1:
        raise ValueError('Review the Borgata sports ground against the new frame')
    site = valid[0].minimum_rotated_rectangle
    corners = rings(site)[0]
    sides = [math.dist(a, b) for a, b in zip(corners, corners[1:] + corners[:1])]
    assert 9.4 < min(sides) < 10.6 and 19.4 < max(sides) < 21.2 and polygon.contains(site)
    return site, dates


def barrier(a, b, style):
    w = math.dist(a, b)
    mid = [round((l + r) / 2, 3) for l, r in zip(a, b)]
    angle = math.atan2(a[1] - b[1], b[0] - a[0])
    return [*mid, round(w, 3), 0.171, round(angle, 7), style]


def run(a, b, style, gap=0):
    """Room for the walking camera and for two skiers to pass a gate."""
    if not gap:
        yield barrier(a, b, style)
        return
    line = g.LineString([a, b])
    left, right = [line.interpolate((line.length + gap * s) / 2).coords[0] for s in (-1, 1)]
    yield barrier(a, left, style)
    yield barrier(right, b, style)


def enclose(row, shape, solid):
    panels = row['panels']
    # Set posts a little inside the boundary even at an acute corner.
    # Let existing spectator buildings serve as a side of an enclosure.
    ring = rings(shape.buffer(-0.154, join_style='mitre').simplify(0.41))[0]
    walls = [g.LineString([a, b]) for a, b in zip(ring, ring[1:] + ring[:1])]
    court = row['sport']
    for wall in walls:
        front = court == 'volley' and 20 < wall.length < 30 and wall.centroid.x < shape.centroid.x
        # A broad gap facing the sports office.
        if court == 'padel' and wall.centroid.x > shape.centroid.x + 3:
            continue
        for part in lines(wall.difference(solid.buffer(0.29))):
            if part.length < 0.74:
                continue
            a, b = part.coords[0], part.coords[-1]
            panels.extend(run(a, b, 'Rete' if court == 'padel' else 'Campo', 3.1 if front else 0))


def borgata(root, row, shape, solid):
    doc, day = html(root, 'bg-padel', NOTICE)
    text = ' '.join(doc.get_text(' ', strip=True).lower().split())
    assert all(
        term in text for term in ('padel', 'beach volley', 'borgata', 'pavimentazione stradale in porfido')
    )
    row['links'] = [NOTICE]
    row['checked'] = day
    row['announced'] = '2024-07-28'
    enclose(row, shape, solid)
    if row['sport'] == 'padel':
        site, dates = blue_rectangle(root, shape)
        row.update(court=rings(site), imagery=dates, estimated=[*row['estimated'], 'courtEdges'])
        corners = row['court'][0]
        for a, b in zip(corners, corners[1:] + corners[:1]):
            if math.dist(a, b) < 14:
                row['panels'].extend(run(a, b, 'Vetro'))
            else:
                for k, l in [(0, 0.2), (0.8, 1)]:
                    line = g.LineString([a, b])
                    c, d = [line.interpolate(t, normalized=True).coords[0] for t in (k, l)]
                    row['panels'].extend(run(c, d, 'Vetro'))
                c, d = [line.interpolate(t, normalized=True).coords[0] for t in (0.2, 0.8)]
                row['panels'].extend(run(c, d, 'Poste', 3.211))
    else:
        row['court'] = row['rings']
    assert all(not footprint(panel).intersects(solid) for panel in row['panels'])


def sites(root, data, shapes):
    if data['id'] != 'borgata':
        return
    keep = g.union_all([*shapes, *spaces(data['id'], data['buildings']).values()])
    items = []
    for key, p, t in features(root, '001263', 'attr_sp'):
        if not STUDY[data['id']].contains(p.representative_point()):
            continue
        sport = {'001263/attr_sp/10': 'padel', '001263/attr_sp/14': 'volley'}[key]
        row = dict(
            ref=key,
            day=iso(t['data_agg']) or iso(t['data_acq']),
            original=t['attr_sp_ty'],
            sport=sport,
            rings=rings(p),
            panels=[],
            estimated=['fences', 'height', 'lights', 'gates'],
        )
        borgata(root, row, p, keep)
        items.append(row)
    assert len(items) == 2
    data['sports'] = items
    data['sources']['agea'] = agea.CREDIT
    centre = next(q for q in data['places'] if '001263/pe_uins/6' in q['source'])
    centre['sports'] = [item['ref'] for item in items]
    centre['links'].append(NOTICE)
    centre['precision'] = ['padel and beach volleyball, gates and winter layout estimated']
    centre['aliases'] = [*centre.get('aliases', []), 'Padel', 'Beach volley']
