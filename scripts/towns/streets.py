"""Clip at the survey line, never at an arbitrary OSM way's first vertex.

Keep independent layers for reference, route planning and rendering. The
regional survey records physical edges, OSM adds paths and access links.
Only unrepresented roads receive an inferred width.
"""

from collections import Counter
from dataclasses import dataclass
from pathlib import Path
import sys

import shapely as g

from coordinates import features
from districts import NAMES, STUDY, MUNICIPALITIES
from inventory import iso, mapped, number, osm_features

WIDTH = {
    'motorway': 9,
    'primary': 7.2,
    'secondary': 6.5,
    'tertiary': 5.8,
    'residential': 5.3,
    'service': 3.65,
    'unclassified': 4,
    'road': 4,
    'living_street': 4.8,
    'track': 2.6,
    'cycleway': 1.85,
    'steps': 1.6,
    'footway': 1.55,
    'path': 1.12,
    'pedestrian': 3.7,
    'bridleway': 1.9,
}
PATHS = {'steps', 'footway', 'path', 'pedestrian', 'cycleway', 'bridleway', 'track'}
UNDER = {'underground', 'rooftop', 'multi-storey', 'garage_boxes'}


@dataclass
class Way:
    ref: str
    day: str
    shape: object
    kind: str
    name: str = ''
    width: float = 0
    measured: bool = False
    grade: str = ''
    surface: str = ''
    layer: str = ''

    def data(self):
        attributes = dict(ref=self.ref, day=self.day, kind=self.kind)
        if self.name:
            attributes['name'] = self.name
        if self.width:
            attributes['width'] = self.width
            if not self.measured:
                attributes['inferredWidth'] = True
        if self.grade:
            attributes['grade'] = self.grade
        if self.layer:
            attributes['layer'] = self.layer
        if self.surface:
            attributes['surface'] = self.surface
        if self.shape.area:
            attributes['rings'] = rings(self.shape)
        elif self.shape.length:
            attributes['p'] = line(self.shape)
        else:
            attributes['p'] = [round(v, 2) for v in self.shape.coords[0]]
        return attributes


def line(s):
    return [[round(x, 2), round(y, 2)] for x, y in s.coords]


def rings(shape):
    s = g.orient_polygons(shape, exterior_cw=True)
    return [line(r)[:-1] for r in [s.exterior, *s.interiors]]


def parts(shape, min_area=0.02):
    for p in g.get_parts(shape):
        if p.geom_type == 'Polygon' and p.area >= min_area:
            yield p


def lines(shape):
    for p in g.get_parts(shape):
        if p.geom_type == 'LineString' and p.length >= 0.05:
            yield p


def italian_streets(root, town, code):
    area = STUDY[town]
    for table in ('ac_vei', 'ac_ped', 'el_str_tp_str', 'aatt', 'ar_vms'):
        for ref, s, tags in features(root, code, table):
            if not s.intersects(area):
                continue
            day = iso(tags['data_agg']) or iso(tags['data_acq'])
            # Paved courts and minor tracks have physical polygon edges
            # in these layers even where the carriageway survey stops.
            # Exclude gardens, inferred axes and unknown surfaces.
            if table in ('aatt', 'ar_vms'):
                yard = table == 'aatt'
                if yard:
                    if (
                        tags['aatt_ty'] != 'resede, spazio esterno generico pavimentato'
                        or tags['aatt_liv'] != 0
                    ):
                        continue
                elif tags['ar_vms_sed'] != 'a raso' or tags['ar_vms_as'] != 'reale':
                    continue
                geom = g.set_precision(g.make_valid(s), 0.01).intersection(area, grid_size=0.01)
                for p in parts(geom, 0.5):
                    yield Way(ref, day, p, 'courtyard' if yard else 'trail', surface=tags[table + '_ty'])
                continue
            k = table[:6]
            surface = tags.get(k + '_fon') or ''
            structure = tags.get(k + '_sed') or ''
            level = tags.get(k + '_liv') or ''
            grade = (
                'tunnel'
                if 'sotterr' in structure or 'galleria' in structure or level == 'in sottopasso'
                else 'bridge'
                if 'ponte' in structure or 'viadot' in structure
                else ''
            )
            geom = g.set_precision(g.make_valid(s), 0.01).intersection(area, grid_size=0.01)
            if table == 'el_str_tp_str':
                if tags['el_str_sta'] != 'in esercizio':
                    continue
                for q in lines(geom):
                    yield Way(
                        ref, day, q, 'road', tags.get('tp_str_nom') or '', grade=grade, surface=surface
                    )
                continue
            kind = (
                'square'
                if table == 'ac_ped'
                else 'parking'
                if tags['ac_vei_zon'] == 'parcheggio'
                else 'surface'
            )
            for p in parts(geom):
                yield Way(ref, day, p, kind, grade=grade, surface=surface)


def streets(root, town):
    for code, names in MUNICIPALITIES.items():
        if town in names and code != 'fr':
            yield from italian_streets(root, town, code)
    area = STUDY[town]
    for ref, day, s, tags in osm_features(root):
        highway, parking = tags.get('highway'), tags.get('amenity') == 'parking'
        if not (highway or parking or tags.get('place') == 'square') or not s.intersects(area):
            continue
        name = tags.get('name', '')
        grade = (
            'tunnel'
            if tags.get('tunnel', 'no') != 'no' or tags.get('parking') in UNDER
            else 'bridge'
            if tags.get('bridge', 'no') != 'no'
            else ''
        )
        surface = tags.get('surface', '')
        geom = g.set_precision(g.make_valid(s), 0.01).intersection(area, grid_size=0.01)
        if parking or (s.area and (highway == 'pedestrian' or tags.get('place') == 'square')):
            if geom.area:
                for p in parts(geom):
                    yield Way(
                        ref, day, p, 'parking' if parking else 'square', name, grade=grade, surface=surface
                    )
            elif geom.geom_type == 'Point' and not geom.is_empty:
                yield Way(ref, day, geom, 'parking' if parking else 'square', name, grade=grade)
        elif highway in WIDTH and not s.area:
            width = number(tags.get('width'))
            width = width if width and 0.4 <= width <= 16 else None
            for p in lines(geom):
                yield Way(
                    ref,
                    day,
                    p,
                    highway,
                    name,
                    width or WIDTH[highway],
                    bool(width),
                    grade,
                    surface,
                    tags.get('layer', ''),
                )


def furniture(root, town):
    for ref, day, s, tags in mapped(root, town):
        kind = tags.get('amenity') or tags.get('highway') or tags.get('man_made')
        if kind in (
            'bench',
            'waste_basket',
            'recycling',
            'drinking_water',
            'street_lamp',
            'crossing',
            'bus_stop',
            'charging_station',
            'bicycle_parking',
            'flagpole',
            'obelisk',
            'post_box',
            'fountain',
        ):
            yield Way(ref, day, s.representative_point(), kind, tags.get('name', ''))


def parking_sites(rows):
    """Join overlapping parking outlines, keeping all dated source parts.

    A group represents a piece of map for selection. This does not infer
    capacity, access, prices or the number of separately operated lots.
    """
    parked = [r for r in rows if r['kind'] == 'parking']
    shapes = [
        g.Polygon(r['rings'][0], r['rings'][1:]) if 'rings' in r else g.Point(r['p']) for r in parked
    ]
    tree = g.STRtree(shapes)
    parent = list(range(len(shapes)))

    def head(i):
        while parent[i] != i:
            i = parent[i]
        return i

    for i, s in enumerate(shapes):
        for j in tree.query(s, predicate='intersects'):
            if j >= i or parked[i].get('grade') != parked[j].get('grade'):
                continue
            t = shapes[j]
            if min(s.area, t.area) and s.intersection(t).area < 0.2 * min(s.area, t.area):
                continue
            a, b = head(i), head(j)
            parent[max(a, b)] = min(a, b)
    streets = [
        (r['name'], g.LineString(r.get('aligned', r['p'])))
        for r in rows
        if 'name' in r and 'p' in r and isinstance(r['p'][0], list) and not r.get('grade')
    ]
    nearby = g.STRtree([s for _, s in streets])
    for i, shape in enumerate(shapes):
        parked[i]['parkingGroup'] = int(head(i))
        q = shape.representative_point()
        parked[i]['labelPoint'] = [round(q.x, 2), round(q.y, 2)]
        if streets:
            j = nearby.nearest(q)
            if streets[j][1].distance(q) < 55:
                parked[i]['nearStreet'] = streets[j][0]
    return len(set(r['parkingGroup'] for r in parked))


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for town in sys.argv[2:] or NAMES:
        roads = list(streets(root, town))
        print(town, len(roads), Counter(q.kind for q in roads))
        print(Counter(q.kind for q in furniture(root, town)))
        assert all(q.day for q in roads)
