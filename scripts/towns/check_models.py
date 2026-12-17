"""Validate the actual downloadable survey including all fitted geometry."""

import json
import re
import sys

import shapely as g

from audit import game
from check_inventory import overlaps
from compile import OUT
from clearance import spaces
from roofs import triangulate
from typology import heights


def polygons(row):
    if 'model' not in row:
        return []
    return [g.Polygon(poly[0], poly[1:]) for poly in row.get('modelPolygons', row['polygons'])]


def check(name):
    data = json.loads((OUT / (name + '.json')).read_text())
    areas = spaces(name)
    shapes = []
    count = 0
    for row in data['buildings']:
        assert row['day'] and row['ref']
        assert 'height' not in row or row['height_src'] in {row['ref'], *row.get('related', {})}
        assert 'levels' not in row or row['levels_src'] in {row['ref'], *row.get('related', {})}
        poly = polygons(row)
        assert all(p.is_valid for p in poly), row['ref']
        shape = g.union_all(poly, grid_size=0.01) if poly else g.Polygon()
        shapes.append(shape)
        if 'model' not in row:
            assert row['edits']
            continue
        model = row['model']
        assert shape.area > 0
        if 'levels' not in row:
            assert 'floors' in model['estimated']
        if 'height' not in row:
            assert 'height' in model['estimated']
        if 'roof' not in row:
            assert 'roof' in model['estimated']
        for kind, mask in areas.items():
            if kind == 'chalet' and row.get('arcade') == kind:
                continue
            clash = shape.intersection(mask).area
            assert clash < 0.15, (row['ref'], kind, clash)
        if not row.get('custom'):
            for p in poly:
                verts, indices, edges = triangulate(p, model['roof'], model['pitch'])
                assert all(v[2] >= 0 for v in verts)
                projected = sum(
                    g.Polygon([verts[t][:2] for t in tri]).area
                    for tri in zip(indices[::3], indices[1::3], indices[2::3])
                )
                assert abs(projected - p.area) < max(0.17, 0.002 * p.area)
                count += 1
    assert not overlaps(shapes)
    for row, y in zip(data['buildings'], heights(shapes)):
        if not y:
            continue
        model = row['model']
        assert model['foot'] < y[0] - 0.55 and model['eave'] >= y[2] + 0.47, row['ref']
    for place in data['places']:
        assert place['source'] and all(place['source'].values())
        assert not re.search(r'(?:@|\d{6,}|\+39)', place.get('address', '') + place['name'])
        if 'host' in place:
            assert 0 <= place['host'] < len(shapes)
    for entry in data['ways'] + data['furniture']:
        assert entry['ref'] and entry['day']
    if name == 'sestriere':
        assert {p['partner'] for p in data['places'] if 'partner' in p} == {'school', 'surf'}
        assert len(data['parts']) == 4
        for q in game()[1]['doors']:
            if q['area'] != 0:
                continue
            p = g.Point(q['p'])
            assert min(s.distance(p) for s in shapes if not s.is_empty) > 0.6, q['name']
    print(name, count, 'roof sections. Contacts, terrain, clearance, dates and area passed.')


if __name__ == '__main__':
    for name in sys.argv[1:] or [p.stem for p in OUT.glob('*.json')]:
        check(name)
