"""Validate the actual downloadable survey including all fitted geometry."""

import json
import re
import sys

import numpy as np
import shapely as g

from audit import footprint, game
from check_inventory import overlaps
from compile import OUT
from clearance import offset, spaces
from furnish import rectangle, restrictions
from gardens import exclusions, safe
from roofs import triangulate
from street_layout import surfaces
from typology import heights
from visits import available, gradients


def polygons(row):
    if 'model' not in row:
        return []
    return [g.Polygon(poly[0], poly[1:]) for poly in row.get('modelPolygons', row['polygons'])]


def check(name):
    data = json.loads((OUT / (name + '.json')).read_text())
    areas = spaces(name, data['buildings'])
    if 'terrace' in areas:
        for kind, mask in areas.items():
            if kind != 'terrace':
                assert areas['terrace'].disjoint(mask), kind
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
                verts, indices, edges = triangulate(p, model['roof'], model['pitch'], model.get('ridges'))
                assert all(v[2] >= 0 for v in verts)
                projected = sum(
                    g.Polygon([verts[t][:2] for t in tri]).area
                    for tri in zip(indices[::3], indices[1::3], indices[2::3])
                )
                assert abs(projected - p.area) < max(0.17, 0.002 * p.area)
                count += 1
    for bath in data.get('baths',[]):
        rim = g.Polygon(bath['rim'])
        slab = g.Polygon(bath.get('deck',bath['rim']))
        assert slab.is_valid and slab.buffer(0.02).covers(rim)
        assert data['buildings'][bath['host']]['model']['landmark'] == 'durancia'
        assert all(slab.disjoint(mask) for mask in areas.values())
        assert all(slab.disjoint(s) for s in shapes if not s.is_empty)
        lo,_,hi = heights([slab])[0]
        assert bath['floor'] < lo and bath['surface'] > hi
    assert not overlaps(shapes)
    for row, y in zip(data['buildings'], heights(shapes)):
        if not y:
            continue
        model = row['model']
        assert model['foot'] < y[0] - 0.55 and model['eave'] >= y[2] + 0.47, row['ref']
    faces = []
    sites = g.STRtree(shapes)
    for place in data['places']:
        assert place['source'] and all(place['source'].values())
        assert not re.search(r'(?:@|\d{6,}|\+39)', place.get('address', '') + place['name'])
        if 'host' in place:
            assert 0 <= place['host'] < len(shapes)
        if f := place.get('front'):
            assert not place.get('partner')
            assert {'frontage', 'lettering', 'display'} <= set(place['estimated'])
            p, yaw, width = f['p'], f['yaw'], f['width']
            assert g.Point(p).distance(shapes[place['host']].boundary) < 0.008, place['name']
            assert 0.86 <= f['vertical'] <= 1 and 2.2 <= width <= 4.06
            panel = footprint([*offset(p, yaw, 0.34), width, 0.62, yaw])
            assert not len(sites.query(panel, predicate='intersects')), place['name']
            if f.get('hood') in ('Bosco', 'Vino', 'Sole'):
                shade = footprint([*offset(p, yaw, 0.63), width + 0.026, 1.19, yaw])
                assert not len(sites.query(shade, predicate='intersects')), place['name']
            faces.append(panel)
    assert len(faces) == sum(data['coverage']['fronts'].values())
    for place in data['places']:
        if machine := place.get('machine'):
            assert machine['source'] in place['links'] and machine['day'] and machine['estimated']
            assert place['walk'] and place['sign']
            pad = footprint(machine['box'])
            assert pad.distance(shapes[place['host']]) < 0.006
            assert all(pad.intersection(s).area < 0.001 for s in shapes)
            faces.append(pad)
    assert not overlaps(faces)
    stops = [q['walk'] for q in data['places'] if 'walk' in q]
    if stops:
        assert len(stops) == len({s['key'] for s in stops}) == data['coverage']['walks']
        points = np.asarray([s['p'] for s in stops])
        assert len(available(data, shapes, points)) == len(stops)
        high, levels = gradients(data['area'], points)
        assert np.all(np.isfinite(levels)) and np.all(high <= 0.33)
    for entry in data['ways'] + data['furniture']:
        assert entry['ref'] and entry['day']
    # The colour map must cover every surface route right up to the
    # junction, before snow covers the parts shared with a winter piste.
    paved = g.union_all([p for p, tone in surfaces(data)], grid_size=0.01).buffer(0.09, quad_segs=3)
    obstacles = g.union_all(shapes, grid_size=0.01)
    g.prepare(paved)
    g.prepare(obstacles)
    for w in data['ways']:
        if w.get('grade') == 'tunnel' or 'p' not in w or not isinstance(w['p'][0], list):
            continue
        route = w.get('aligned', w['p'])
        path = g.LineString(route)
        if 'width' in w:
            assert paved.covers(path), (w['ref'], path.difference(paved).length)
        if 'aligned' in w:
            assert 'alignment' in w['estimated']
            assert route[0] == w['p'][0] and route[-1] == w['p'][-1]
            assert path.hausdorff_distance(g.LineString(w['p'])) < 0.5 * w['width']
        for span in w.get('traces', [route]):
            q = g.LineString(span)
            if obstacles.intersects(q):
                assert q.intersection(obstacles).length <= 0.05, (w['ref'], q)
    keep = restrictions(data, shapes)
    boxes = []
    sources = {(r['ref'], r['day']) for r in data['furniture'] + data['ways']}
    assert len(data['decor']) == sum(data['coverage']['props'].values())
    for r in data['decor']:
        src = r['source']
        if 'place' in src:
            assert 'host' in data['places'][src['place']]
        else:
            assert (src['ref'], src['day']) in sources
        assert 'design' in r['estimated']
        assert ('position' in r['estimated']) == (r['placement'] != 'mapped')
        shape = footprint(rectangle(r))
        assert not len(keep.query(shape, predicate='intersects')), r
        boxes.append(shape)
    assert not overlaps(boxes)
    if grove := data.get('trees'):
        keep = exclusions(data, shapes)
        pts = []
        for t in grove:
            p = g.Point(t['p'])
            assert safe(keep, p, t['h'], t['placement'] == 'photo'), t
            assert t['source']['day'] and t['source']['ref']
            assert ('position' in t['estimated']) == (t['placement'] != 'mapped')
            pts.append(p)
        index = g.STRtree(pts)
        assert all(len(index.query(p, predicate='dwithin', distance=2.8)) == 1 for p in pts)
    for r in data['crossings']:
        assert (r['ref'], r['day']) in sources and r['estimated']
    if name == 'sestriere':
        assert {p['partner'] for p in data['places'] if 'partner' in p} == {'school', 'surf'}
        assert len(data['parts']) == 5
        for tower in data['parts']:
            assert 'base' in tower and 'estimates' in tower and tower['photo']
            shape = shapes[tower['host']]
            x, z = tower['x'], tower['z']
            assert shape.distance(g.Point(x, z)) < 2
            circle = g.Point(x, z).buffer(tower.get('radius', 3.26))
            assert all(
                circle.intersection(b).area < 0.1 for i, b in enumerate(shapes) if i != tower['host']
            )
            assert all(circle.intersection(area).area < 0.12 for area in areas.values())
        for b, outline in zip(data['buildings'], shapes):
            wings = []
            for v in b.get('wings', []):
                p = g.Polygon(v['rings'][0], v['rings'][1:])
                assert p.difference(outline).area < 0.25
                assert v['floor'] < v['eave'] and v['estimated'] and v['photo']
                assert all(p.intersection(q).area < 0.1 for q in wings)
                wings.append(p)
                triangulate(p, v['roof'], v['pitch'])
        for q in game()[1]['doors']:
            if q['area'] != 0:
                continue
            p = g.Point(q['p'])
            assert min(s.distance(p) for s in shapes if not s.is_empty) > 0.6, q['name']
    print(name, count, 'roof sections. Contacts, terrain, clearance, dates and area passed.')


if __name__ == '__main__':
    for name in sys.argv[1:] or [p.stem for p in OUT.glob('*.json')]:
        check(name)
