"""Pragelato stadium. Measure the start gates and field of play separately.

The archived hill profiles give take-off coordinates. The two upper starts
follow the sporting structures in the regional survey. Interpret the smaller
ramps from the 2024 AGEA image. No change to the ski routes or lift service.
"""

from math import atan2, cos, dist, sin
import shapely as g

import agea
from inventory import mapped
from typology import ground

DESIGN = 'https://www.promozioneacciaio.it/realizzazioni/trampolini-to-2006/'
ENGINEER = 'https://sintecna.com/file/trampolini.pdf'
ARCHIVE = (
    'https://www.skisprungschanzen.com/DE/Schanzen/ITA-Italien/Pragelato/0334-Stadio%2Bdel%2BTrampolino/'
)
STADIUM = '001201/edifc/22'
BUILDINGS = ('001201/edi_min/41', '001201/edi_min/31', '001201/edi_min/30', 'w972829256v1')
# Construction point, gate, published lip position, end of the landing lane,
# estimated widths of inrun and final lane, table height and two angles.
PROFILES = (
    (125, [4840.1, -5079.28], (6.940526, 45.006341), 186, 5.6, 27.5, 3.24, 35, 11),
    (95, [4797.12, -5090.0], (6.940049, 45.006332), 153, 5.5, 24.2, 2.38, 35, 11),
    (60, [4804.3, -5207.1], (6.940690, 45.007415), 113, 3.8, 15, 2.15, 32, 9.5),
    (30, [4767.6, -5266.0], (6.940308, 45.007789), 61, 2.95, 10.1, 1.4, 29, 9),
    (15, [4747.87, -5296.2], (6.940091, 45.007952), 38, 2.6, 7.2, 1.1, 26, 8),
)


def pair(start, angle, t, side=0):
    return [
        round(start[0] + t * sin(angle) + side * cos(angle), 2),
        round(start[1] + t * cos(angle) - side * sin(angle), 2),
    ]


def stadium(root, data):
    if data['id'] != 'pragelato':
        return
    rows = {b['ref']: b for b in data['buildings']}
    centre = rows[STADIUM]['model']
    centre['joined'] = list(BUILDINGS)
    for key in BUILDINGS:
        rows[key]['model']['annex'] = centre['landmark']
    entries = {
        ref[:10]: (ref, day, p)
        for ref, day, p, _ in mapped(root, 'pragelato')
        if ref.startswith(('w247121452v', 'w247121538v'))
    }
    _, _, _, receipts = agea.view(root, (4322, -5488.1875, 5080, -5061.8125))
    data['sources']['agea'] = agea.CREDIT
    data['jumpHills'] = hills = []
    for k, start, coords, reach, width, end, table, slope, tilt in PROFILES:
        lon, lat = coords
        lip = [round((lon - 6.88) * 78900, 2), round((44.96 - lat) * 111130, 2)]
        yaw = atan2(lip[0] - start[0], lip[1] - start[1])
        length = dist(start, lip)
        ref, day, site = entries['w247121452' if k >= 95 else 'w247121538']
        assert site.distance(g.Point(lip)) < 5
        bounds = [
            pair(start, yaw, 0, -width / 2),
            pair(start, yaw, 0, width / 2),
            pair(lip, yaw, 0, width / 2),
            pair(lip, yaw, reach, end / 2),
            pair(lip, yaw, reach, -end / 2),
            pair(lip, yaw, 0, -width / 2),
        ]
        # The starting structures already own their walls. Reserve the
        # elevated track's paired piers and widening outrun separately.
        piers = []
        for j in range(1, 7):
            t = j * (length - 2) / 6
            for side in (-1, 1):
                piers.append([*pair(start, yaw, t, width * 0.31 * side), 0.38, 0.49, round(yaw, 6)])
        hills.append(
            dict(
                k=k,
                ref=ref,
                day=day,
                start=start,
                lip=lip,
                axis=[start, lip, pair(lip, yaw, reach)],
                width=width,
                fan=end,
                table=table,
                slope=slope,
                tilt=tilt,
                strip=bounds,
                piers=piers,
                estimated=['gate', 'alignment', 'structure', 'finish', 'landing']
                + (['table', 'slope'] if k == 60 else ['table', 'slope', 'tilt'] if k < 60 else []),
            )
        )
    data['stadium'] = dict(
        ref=STADIUM,
        sources=[ARCHIVE, DESIGN, ENGINEER],
        checked='2026-12-18',
        photos=receipts,
        notes='Historical jump profiles. Visual reconstruction only, with estimated ramp and outrun geometry.',
    )
    stop = next(q for q in data['places'] if any(r.startswith('w247121452v') for r in q['source']))
    stop['aliases'] = ['Stadio del Trampolino', 'Torino 2006', 'Rivets']
    stop['links'].extend([ENGINEER, ARCHIVE])


def sections(data):
    # Ground beneath both sides of the landing as well as the starting
    # point and piers. Blender sees the exact same 5 m DEM as the game.
    spans = []
    points = []
    for row in data['jumpHills']:
        start, lip, end = row['axis']
        yaw = atan2(lip[0] - start[0], lip[1] - start[1])
        length = dist(start, lip)
        samples = [pair(start, yaw, j * length / 36) for j in range(37)]
        n = round(dist(end, lip) / 2)
        for j in range(n + 1):
            r = j / n
            a = 0.5 * (row['width'] + (row['fan'] - row['width']) * min(r * 1.24, 1))
            samples.extend(pair(lip, yaw, dist(end, lip) * r, a * s) for s in (-1, 0, 1))
        points.extend(samples)
        spans.append(dict(row, count=len(samples), angle=yaw))
    h = ground(points).round(3).tolist()
    for r in spans:
        n = r.pop('count')
        r['grade'], h = h[:n], h[n:]
    assert not h
    rows = {b['ref']: b['model'] for b in data['buildings'] if b['ref'] in BUILDINGS}
    return dict(spans=spans, buildings=rows)
