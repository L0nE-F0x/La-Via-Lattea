"""Mapped mountain watercourses, lakes and reservoirs in atlas metres.

Build before the district files. Clip each district map to its surrounding
valley, but keep the full lower reaches in the terrain material. An open
channel describes a bed, not the extent or depth of water on a winter day.
"""

import json
from pathlib import Path
import sys

import shapely as g

from coordinates import PROJECT, features, france
from districts import STUDY
from inventory import iso
from sources import TOWNS
from streets import parts, rings

WATERS = PROJECT / 'public' / 'waters.json'
REGION = g.box(-14720, -9450, 6300, 9400)


def sources(root):
    for code in TOWNS:
        for layer in ('ab_cda_vert', 'sp_acq_vert', 'invaso_vert'):
            for ref, s, t in features(root, code, layer):
                if t.get('ab_cda_liv') == 'in sottopasso':
                    continue
                kind = 'channel' if layer == 'ab_cda_vert' else 'basin'
                name = t.get('nome') or t.get('sp_acq_nom')
                yield ref, iso(t['data_agg']) or iso(t['data_acq']), s, kind, name
    for ref, s, t in france(root, 'surface_hydrographique'):
        if t['nature'] not in ('Lac', 'Retenue', "Réservoir-bassin d'orage"):
            continue
        day = iso(t['date_modification']) or iso(t['date_creation'])
        yield ref, day, s, 'basin', t.get('toponyme')


def records(root):
    for ref, day, s, kind, name in sources(root):
        if not s.intersects(REGION):
            continue
        s = g.make_valid(s).intersection(REGION).simplify(0.21, preserve_topology=True)
        polygons = [rings(p) for p in parts(g.set_precision(s, 0.01), min_area=2.0)]
        if polygons:
            assert day and ref
            data = dict(ref=ref, day=day, kind=kind, polygons=polygons)
            if name:
                data['name'] = name
            yield data


def layers():
    for r in json.loads(WATERS.read_text())['water']:
        for p in r['polygons']:
            yield g.Polygon(p[0], p[1:]), r


def around(town):
    out = []
    area = STUDY[town].buffer(235, quad_segs=3)
    for s, r in layers():
        if s.intersects(area):
            for p in parts(s.intersection(area, grid_size=0.01), min_area=2):
                data = {k: v for k, v in r.items() if k != 'polygons'}
                out.append(dict(data, rings=rings(p)))
    return out


def build(root):
    data = dict(
        sources=[
            'Regione Piemonte, BDTRE 2026, CC BY 4.0. https://igr.piemonte.it/scheda-informativa/bdtre-base-cartografica-riferimento',
            'IGN BD TOPO®, Licence Ouverte 2.0. https://www.data.gouv.fr/datasets/bd-topo-r',
        ],
        notes='Clipped, simplified polygons. Local x=78900*(lon-6.88), z=111130*(44.96-lat). Winter appearance is estimated.',
        water=list(records(root)),
    )
    WATERS.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(len(data['water']), 'water features')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
