"""Interpret street-level bays, keeping every frontage a labelled estimate.

Fit only to a plausible street side of the associated building. Keep the
address or mapped point in the directory even if no bay can be assigned.
Never turn a numbered address into an actual shop entrance or playable door.
"""

from collections import Counter, defaultdict
from hashlib import sha256
import json
import math
import re
import subprocess

import numpy as np
import shapely as g

from audit import footprint, game, normal
from clearance import offset
from coordinates import PROJECT
from inventory import BUSINESS
from observations import BANCHETTA, HERMITAGE, PIZZERIA, SCIATORI, SCUOLA, NUBE, SMART_POINTS, CAPRET
from visits import surface
from valley_guide import PASSET
from sauze import TORRE, PIAZZA, LODGE, CAPRICORNO, CHEZ

# Photographic cues for fabric, timber and gold lettering. Original lettering
# and displays throughout. The position of the sign is still inferred.
DETAILS = {
    'passetsportdimonica': ('canary', 'https://sestriere.it/shopping-e-acquisti-a-sestriere/'),
    'passetsportdigloria': ('amber', 'https://sestriere.it/shopping-e-acquisti-a-sestriere/'),
    'lorsobianco': ('ivory', 'https://sestriere.it/shopping-e-acquisti-a-sestriere/'),
    'maisonclataud': (
        'plank',
        'https://www.getyourguide.com/en-gb/sestriere-l189264/winter-equipment-rental-maison-clataud-sestriere-al-barachin--t1026076/',
    ),
}
ORDER = ['point', 'site', 'address', 'block']


def candidates(data):
    rows = data['buildings']
    for q in data['places']:
        if q.get('partner') or q['kind'] not in BUSINESS or 'host' not in q:
            continue
        host = q['host']
        b = rows[host]
        m = b.get('model')
        if not m or m['finish'] in ('garage', 'terrace', 'church', 'chapel', 'cinema', 'piste-side') or b['use'].startswith(('chiesa','cappella','église','chapelle')):
            continue
        if m.get('landmark') or m.get('annex') or b.get('custom') in ('piste-side', 'church', 'cinema'):
            continue
        if any('disagree' in s or 'different restaurant' in s for s in q.get('precision', [])):
            continue
        if q['accuracy'] in ('block', 'address') and not (q.get('checks') or normal(q['name']) in DETAILS):
            continue
        if len(q['name']) > 42 or q['accuracy'] not in ORDER:
            continue
        yield q


def bays(data, hosts):
    blocks = []
    for i in sorted(hosts):
        b = data['buildings'][i]
        m = b['model']
        for rings in b.get('modelPolygons', b['polygons']):
            block = dict(
                i=i, rings=rings, y=m['eave'], base=m['terrain'][1], n=m['floors'], style=m['finish']
            )
            if b.get('custom'):
                block['original'] = b['quarter']
            blocks.append(block)
    if not blocks:
        return []
    text = subprocess.check_output(
        ['node', 'scripts/towns/shop-bays.mjs'], cwd=PROJECT, input=json.dumps(blocks).encode()
    )
    return json.loads(text)


def workshop(q, installed):
    name = normal(q['name'])
    kind = q['kind']
    sport = any(
        s in name
        for s in (
            'sport',
            'ski',
            'neve',
            'surf',
            'clataud',
            'rossignol',
            'noleggio',
            'snowboard',
            'slalom',
            'board',
            'raceandgo',
        )
    )
    deli = any(
        s in name
        for s in (
            'market',
            'boucher',
            'galup',
            'carni',
            'pane',
            'alimentari',
            'boulanger',
            'epicerie',
            'chocolat',
            'formagg',
            'salum',
        )
    )
    detail = DETAILS.get(name)
    trade = q.get('trade', '')
    if trade == 'optician':
        display = 'Ottica'
    elif trade == 'furniture':
        display = 'Salotto'
    elif trade in ('pharmacy', 'beauty'):
        display = 'Cura'
    elif trade in ('jewelry', 'watches') or 'gioiell' in name:
        display = 'Orafo'
    elif (
        trade in ('sports', 'ski', 'ski_school', 'rental', 'outdoor')
        or sport
        and kind in ('service', 'shop')
    ):
        display = 'Sport'
    elif kind == 'stay':
        display = 'Accueil'
    elif kind == 'bar' and any(k in name for k in ('cafe', 'caffe', 'cake', 'gelateria', 'crep')):
        display = 'Dolci'
    elif kind in ('bar', 'restaurant'):
        display = 'Osteria'
    elif trade == 'shoes':
        display = 'Scarpe'
    elif (
        trade
        in (
            'convenience',
            'bakery',
            'butcher',
            'confectionery',
            'deli',
            'cheese',
            'wine',
            'greengrocer',
            'supermarket',
        )
        or deli
    ):
        display = 'Alimenti'
    elif (
        kind == 'service'
        or trade
        in ('estate_agent', 'ticket', 'car_repair', 'photography', 'furniture', 'beauty', 'travel_agency')
        or 'fotograf' in name
    ):
        display = 'Ufficio'
    else:
        display = 'Bottega'
    sample = int(sha256(q['name'].encode()).hexdigest()[:6], 16)
    if detail:
        ink, reference = detail
        installed.update(reviewed='2026-12-17', reference=reference)
    else:
        inks = {
            'Osteria': ('bordeaux', 'evergreen', 'wine', 'ivory', 'rust'),
            'Orafo': ('ivory', 'chocolate', 'midnight'),
            'Ottica': ('ivory', 'navy', 'midnight'),
            'Salotto': ('chocolate', 'plank', 'bordeaux'),
            'Cura': ('evergreen', 'ivory'),
            'Dolci': ('bordeaux', 'ivory', 'evergreen', 'wine'),
            'Scarpe': ('plank', 'ivory', 'chocolate'),
            'Accueil': ('midnight', 'bordeaux', 'chocolate'),
            'Sport': ('navy', 'rust', 'coal', 'ivory'),
            'Alimenti': ('evergreen', 'bordeaux', 'plank'),
            'Bottega': ('ivory', 'plank', 'midnight', 'rust', 'chocolate'),
            'Ufficio': ('navy', 'ivory', 'evergreen'),
        }[display]
        ink = inks[sample % len(inks)]
    frame = (
        'Ottone'
        if display in ('Orafo', 'Accueil')
        else 'Metallo'
        if display in ('Sport', 'Ufficio') or ink == 'midnight'
        else 'Vetrina'
    )
    installed.update(display=display, ink=ink, frame=frame)
    # Select how to finish an estimated bay. Awnings are short, well
    # overhead and only installed away from the original covered walks.
    if ink == 'canary':
        installed['hood'] = 'Sole'
    elif installed['arcade'] and ink != 'ivory':
        installed['hood'] = 'Cornice'
    elif installed.pop('shade', False) and display in ('Alimenti', 'Osteria', 'Sport'):
        installed['hood'] = 'Bosco' if sample % 2 else 'Vino'
    installed.pop('shade', None)
    q['front'] = installed
    q['estimated'].extend(('frontage', 'lettering', 'display'))


def facade_bays(data, hosts, shapes):
    stocks = bays(data, hosts)
    if not stocks:
        return
    sites = g.STRtree(shapes)
    towers = g.STRtree(
        [g.Point(t['x'], t['z']).buffer(t['radius'] + 0.05) for t in data['parts'] if 'radius' in t]
    )
    doors = g.STRtree([g.Point(d['wall']) for d in game()[1]['doors']])
    road = g.STRtree(
        [
            g.LineString(w.get('aligned', w['p']))
            for w in data['ways']
            if 'width' in w and not w.get('grade') and len(w.get('p', [])) >= 2
        ]
    )
    grid = []
    for i, x, z, yaw, w, edge, j, _ in stocks:
        a, b = math.cos(yaw), math.sin(yaw)
        for side in (-0.45, 0, 0.45):
            for depth in (0.12, 0.56, 1.13):
                grid.append((x + side * w * a + b * depth, z - side * w * b + a * depth))
    heights = np.array([surface(data['area'], grid, step).reshape((-1, 3, 3)) for step in (1.5, 2)])
    for k, (i, x, z, yaw, w, edge, j, ceiling) in enumerate(stocks):
        b = data['buildings'][i]
        m = b['model']
        custom = bool(b.get('custom'))
        y = heights[:, k, :, :]
        if np.ptp(y[:, :, :2]) > 0.52 or m['eave'] - y.max() < 2.92:
            continue
        if y.max() - y[:, 1, 0].mean() > 0.43:
            continue
        # The walkable ground can meet the shell above the model datum.
        compression = 1.0
        if ceiling:
            compression = min(1.0, (ceiling - float(y[:, 1, :2].max()) - 0.047) / 2.89)
            if compression < 0.867:
                continue
        p = g.Point(x, z)
        if len(doors.query(p, predicate='dwithin', distance=3.19)):
            continue
        s, c = math.sin(yaw), math.cos(yaw)
        width = min(4.05, w - 0.19)
        panel = footprint([x + s * 0.34, z + c * 0.34, width, 0.62, yaw])
        if len(sites.query(panel, predicate='intersects')) or len(
            towers.query(panel, predicate='intersects')
        ):
            continue
        view = g.LineString(((x + s * 0.32, z + c * 0.32), (x + s * 3.45, z + c * 3.45)))
        if len(sites.query(view, predicate='intersects')):
            continue
        # Prevent projecting through a balcony or roof. The last metre
        # of fabric needs a greater separation from neighbouring walls.
        pitch = (m['eave'] - m['terrain'][1]) / m['floors']
        height = m['eave'] - max(2.48, min(pitch, 3.66)) * (m['floors'] - 1)
        shade = not custom and height - y.max() > 3.09
        if shade:
            cap = footprint([x + s * 0.61, z + c * 0.61, width + 0.05, 1.14, yaw])
            shade = not len(sites.query(cap, predicate='intersects'))
        distance = 0.0
        if len(road.geometries):
            q = g.Point(x + s * 3.2, z + c * 3.2)
            lane = road.geometries[road.nearest(q)]
            distance = min(28, q.distance(lane))
            if distance > p.distance(lane) + 0.6:
                distance += 7
        if distance > 20 and not custom:
            continue
        score = distance * 0.79 + np.ptp(y[:, :, :2]) * 9
        info = dict(
            p=[round(x, 3), round(z, 3)],
            yaw=round(yaw, 6),
            width=round(width, 3),
            arcade=custom,
            vertical=round(compression, 4),
            shade=shade,
            module=[edge, j],
        )
        yield i, p, panel, float(score), info


# The wall is a choice for the model, not a measured entrance. Derive
# every name from a matched listing. Failing to match a name requires a
# new review before rebuilding a sign. Photos only guide its treatment.
PANELS = {
    ('assietta','stay'):(2,4,16.76,5.71,PIAZZA,r'Hotel (Assietta)'),
    ('chabertonlodge','stay'):(9,14,23.96,6.21,LODGE,r'(Chaberton Lodge & SPA)'),
    ('capricorno','stay'):(8,9,17.8,4.55,CAPRICORNO+'orsa-maggiore-cafe/',r'Chalet (Il Capricorno)'),
    ('capricorno','bar'):(8,9,13.5,2.45,CAPRICORNO+'orsa-maggiore-cafe/',r'(Orsa Maggiore)'),
    ('capricorno','restaurant'):(8,9,14.6,3.33,CAPRICORNO+'naskira-restaurant/',r'(Naskira)'),
    ('cheznous','stay'):(0,1,7.45,3.12,CHEZ+'gallery',r'Hotel (Chalet Chez Nous)'),
    ('latorre','stay'):(20,26,31.93,12.1,TORRE,r'Grand (Hotel La Torre)'),
    ('passethotel','stay'): (10,0,9.37,3.55,PASSET,r'Albergo (Passet)'),
    ('capret', 'restaurant'): (5, 6, 14.332, 3.032, CAPRET, r'(Il Capret)'),
    ('cassabg', 'service'): (12, 13, 2.933, 2.01, SMART_POINTS, r'(Cassa Borgata)'),
    ('hermitage', 'stay'): (0, 6, 20.4, 5.86, HERMITAGE, r'Hotel (Hermitage)'),
    ('scuolabg', 'service'): (4, 6, 13.59, 3.546, SCUOLA, r'(Scuola Sci) Sestriere Borgata'),
    ('scuolabg', 'bar'): (4, 6, 10.7, 3.723, SCUOLA, r'(Bar) Scuola Sci Borgata'),
    ('sciatori', 'stay'): (14, 0, 16.5, 4.156, SCIATORI, r'(Sciatori Hotel) & SPA'),
    ('nube', 'stay'): (1, 2, 15.7, 5.069, NUBE, r"(Residence Nube d'Argento)"),
    ('banchetta', 'stay'): (20, 21, 19.7, 5.4, BANCHETTA, r'(Hotel Banchetta)'),
    ('teit', 'restaurant'): (18, 0, 8.2, 2.45, PIZZERIA, r"(L'Teit) Pizzeria Ristorante"),
}

# Fraction of the frontage to centre in portrait as well as landscape.
# Nube's tall sign is on the left side of the covered gallery.
FRAMING = {
    ('capret', 'restaurant'): 0.342,
    ('nube', 'stay'): 0.225,
    ('hermitage', 'stay'): 0.21,
    ('scuolabg', 'service'): 0.577,
    ('scuolabg', 'bar'): 0.101,
}


def signboards(data):
    for q in data['places']:
        if 'host' not in q:
            continue
        model = data['buildings'][q['host']].get('model', {})
        site = model.get('landmark')
        sign = PANELS.get((site, q['kind']))
        if not sign:
            continue
        a, b, show, aim, photo, pattern = sign
        match = re.fullmatch(pattern, q['name'], flags=re.I)
        if not match:
            continue
        assert not q.get('partner') and not q.get('front')
        q['sign'] = dict(
            text=match[1].upper(), wall=[a, b], distance=show, aim=aim, photo=photo, day=model['checked']
        )
        if (site, q['kind']) in FRAMING:
            q['sign']['frame'] = FRAMING[site, q['kind']]
        if site == 'cassabg':
            # Operating service confirmed in the resort announcement of
            # 12 January 2024. The individual machine position is inferred.
            row = data['buildings'][q['host']]
            assert row['ref'] == '001263/edifc/141'
            r = row.get('modelPolygons', row['polygons'])[0][0]
            left, right = r[a], r[b]
            yaw = math.atan2(left[1] - right[1], right[0] - left[0])
            x, z = [(l + r) / 2 for l, r in zip(left, right)]
            origin = offset([x, z], yaw, 0.384, -1.714)
            q['machine'] = dict(
                box=[*[round(n, 4) for n in origin], 1.197, 0.768, round(yaw, 7)],
                source=SMART_POINTS,
                day=model['checked'],
                announced='2024-01-12',
                estimated=['position', 'appearance', 'dimensions'],
            )
            q['links'].append(SMART_POINTS)
            q['sign']['frame'] = 0.361
        q['estimated'].extend(('frontage', 'lettering'))


def frontages(data, shapes):
    signboards(data)
    tenants = list(candidates(data))
    offered = defaultdict(list)
    for i, p, panel, score, info in facade_bays(data, {q['host'] for q in tenants}, shapes):
        offered[i].append((p, panel, score, info))
    available = []
    for index, q in enumerate(tenants):
        kind = q['accuracy']
        pin = g.Point(q['p'])
        near = pin.distance(shapes[q['host']].boundary)
        radius = {'point': 9.7, 'site': 15, 'address': 9.0, 'block': 5.0}[kind]
        if data['buildings'][q['host']].get('custom'):
            # A point deep inside a long shopping arcade can be 15 m
            # from its only public row of bays. Avoid crossing the street.
            radius = max(radius, 16.4 - near)
        if kind == 'site' and q['kind'] == 'stay':
            radius = 24
        for p, panel, score, info in offered[q['host']]:
            gap = pin.distance(p)
            if gap > min(31, near + radius):
                continue
            away = math.sin(info['yaw']) * (pin.x - p.x) + math.cos(info['yaw']) * (pin.y - p.y)
            if shapes[q['host']].distance(pin) > 1 and away < -0.35:
                continue
            weight = 2.4 if kind == 'point' else 1.15
            cost = gap * weight + score
            confidence = 0 if q.get('checks') else 1 if kind == 'point' else 2
            available.append((confidence, cost, index, panel, info))
    occupied = []
    for _, cost, i, panel, info in sorted(available, key=lambda o: o[:3]):
        q = tenants[i]
        if 'front' in q or any(p.intersects(panel) for p in occupied):
            continue
        occupied.append(panel)
        workshop(q, info.copy())
    data['coverage']['fronts'] = dict(Counter(q['accuracy'] for q in tenants if 'front' in q))
