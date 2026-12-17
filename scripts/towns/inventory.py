"""Join building outlines at source precision before preparing game meshes.

Record identifiers are the GeoPackage feature id within the specified release
(the UUID column is constant in some Piemonte files), IGN cleabs and OSM
object type/id/version. A recorded date describes the source, not a site visit.
"""
from dataclasses import dataclass, field
import math
import re
from functools import lru_cache

import shapely as g

from coordinates import features, france
from districts import STUDY, MUNICIPALITIES
from osm import objects


def polygonal(shape):
    if shape.is_empty:
        return g.Polygon()
    if not shape.is_valid:
        shape = g.make_valid(shape)
    if shape.geom_type == 'GeometryCollection':
        shape = g.union_all([s for s in g.get_parts(shape) if s.area > 0])
    return shape


def number(t):
    if not t:
        return None
    m = re.fullmatch(r'(\d+(?:[.,]\d+)?)\s*m?', str(t).strip())
    return float(m[1].replace(',', '.')) if m else None


def iso(t):
    return str(t)[:10] if t is not None and str(t) != 'NaT' else None


@dataclass
class Building:
    ref: str
    day: str
    geometry: object
    use: str
    name: str = ''
    height: float = None
    levels: int = None
    roof: str = None
    colour: str = None
    material: str = None
    cover: str = None
    roof_colour: str = None
    roof_direction: str = None
    height_src: str = None
    levels_src: str = None
    osm: dict = field(default_factory=dict)
    observations: dict = field(default_factory=dict)
    changes: list = field(default_factory=list)

    def annotate(self, key, day, tags):
        self.observations[key] = day
        self.osm = tags
        if not self.name:
            self.name = tags.get('name', '')
        if not self.height and 1.5 <= (number(tags.get('height')) or 0) <= 80:
            self.height = number(tags['height'])
            self.height_src = key
        n = number(tags.get('building:levels'))
        if n and n.is_integer() and 1 <= n <= 25:
            self.levels = int(n)
            self.levels_src = key
        self.roof = tags.get('roof:shape')
        self.cover = tags.get('roof:material', self.cover)
        self.roof_colour = tags.get('roof:colour')
        self.roof_direction = tags.get('roof:direction')
        self.colour = tags.get('building:colour') or tags.get('building:facade:colour')
        self.material = tags.get('building:material', self.material)


@lru_cache(maxsize=3)
def osm_features(root):
    return list(objects(root))


def mapped(root, town):
    area = STUDY[town]
    return [(key, day, shape, t) for key, day, shape, t in osm_features(root)
            if not shape.is_empty and area.contains(shape.representative_point())]


def italian(root, town, code):
    area = STUDY[town]
    volumes = [(v, poly, a) for v, poly, a in features(root, code, 'un_vol')
               if a['un_vol_por'] == 'al suolo' and 1.5 <= a['un_vol_av'] <= 80]
    tree = g.STRtree([v[1] for v in volumes])
    for table in ('edifc', 'edi_min'):
        minor = table == 'edi_min'
        for ref, shape, t in features(root, code, table):
            if not area.contains(shape.representative_point()):
                continue
            status = t.get('edi_min_st') if minor else t.get('edifc_stat')
            if status != 'costruito' or t.get('edi_min_ty') == 'tomba cimiteriale':
                continue
            shape = polygonal(shape)
            if not shape.area:
                continue
            name = (t.get('edifc_nome') or t.get('edi_min_nm') or '').strip()
            kind = t.get('edi_min_ty') if minor else t.get('edifc_uso') or t.get('edifc_ty')
            if t.get('edifc_ty') == 'chiesa':
                kind = 'chiesa'
            day = iso(t['data_agg']) or iso(t['data_acq'])
            b = Building(ref, day, shape, kind or '', name)
            # Use the dominant above-ground volume, as in scripts/sestriere.py.
            # An adjacent building may share a boundary, never borrow its height.
            matches = []
            for j in tree.query(shape):
                vid, poly, q = volumes[j]
                overlap = poly.intersection(shape).area
                if overlap > shape.area * 0.1:
                    matches.append((overlap, vid, q))
            if matches:
                _, vid, q = max(matches)
                b.height = float(q['un_vol_av'])
                b.height_src = vid
                b.observations[vid] = iso(q['data_agg']) or iso(q['data_acq'])
            yield b


def french(root, town):
    for key, geometry, t in france(root, 'batiment'):
        if not STUDY[town].contains(geometry.representative_point()) or t['etat_de_l_objet'] != 'En service':
            continue
        kind = t['nature'] if t['nature'] != 'Indifférenciée' else t['usage_1']
        b = Building(key, iso(t['date_modification'] or t['date_creation']), polygonal(geometry), kind or '')
        if 1.5 <= (t['hauteur'] or 0) <= 80:
            b.height = t['hauteur']
            b.height_src = key
        # Keep the original cadastral material codes distinct from OSM syntax.
        for attr, col in [('material', 'materiaux_des_murs'), ('cover', 'materiaux_de_la_toiture')]:
            if t[col] and t[col] != '00':
                setattr(b, attr, 'ign:' + t[col])
        if t['nombre_d_etages'] and 1 <= t['nombre_d_etages'] <= 25:
            b.levels = t['nombre_d_etages']
            b.levels_src = key
        yield b


def iou(a, b):
    overlap = a.intersection(b).area
    return overlap / (a.area + b.area - overlap) if overlap else 0


def gazetteer(t):
    """Named, mapped businesses and civic landmarks. No inference from building use."""
    if t.get('disused') == 'yes' or t.get('abandoned') == 'yes':
        return None
    if not t.get('name'):
        return None
    amenity = t.get('amenity')
    if amenity in ('restaurant', 'fast_food', 'ice_cream', 'food_court'):
        return 'restaurant'
    if amenity in ('bar', 'biergarten', 'pub', 'nightclub', 'cafe'):
        return 'bar'
    if t.get('tourism') in ('hotel', 'hostel', 'motel', 'chalet', 'guest_house', 'apartment',
                             'alpine_hut', 'camp_site', 'caravan_site', 'resort'):
        return 'stay'
    if t.get('shop') and t['shop'] not in ('vacant', 'no', 'closed'):
        return 'shop'
    if (t.get('office') and t['office'] not in ('government', 'association', 'administrative')) or (
            'craft' in t or amenity in ('bank', 'pharmacy', 'cinema', 'taxi', 'fuel', 'ski_school',
                                       'dentist', 'car_rental', 'veterinary', 'doctors')):
        return 'service'
    if amenity in ('parking', 'parking_entrance'):
        return 'parking'
    if t.get('aerialway') == 'station':
        return 'lift'
    if t.get('building') in ('chapel', 'church') or amenity == 'place_of_worship':
        return 'church'
    if t.get('place') == 'square':
        return 'square'
    if (amenity in ('townhall', 'marketplace', 'school', 'police', 'community_centre', 'post_office',
                    'fountain', 'library', 'hospital', 'bus_station', 'fire_station', 'clinic')
            or t.get('tourism') in ('museum', 'gallery', 'information', 'artwork', 'attraction')
            or 'historic' in t or t.get('leisure') in ('sports_centre', 'park', 'ice_rink', 'stadium')):
        return 'landmark'
    return None


BUSINESS = {'restaurant', 'bar', 'stay', 'shop', 'service'}
NON_BUILDINGS = {'no', 'roof', 'tent', 'ruins', 'construction', 'demolished', 'collapsed'}


def is_building(t):
    return t.get('building') and t['building'] not in NON_BUILDINGS and t.get('ruins') != 'yes'


def inventory(root, town):
    rows = mapped(root, town)
    sources = []
    for code, names in MUNICIPALITIES.items():
        if town in names:
            sources.extend(french(root, town) if code == 'fr' else italian(root, town, code))
    # Border seam at Claviere: one village straddles the two mappings.
    # Keep each structure once. Crosswalk the duplicate to the retained outline.
    sources.sort(key=lambda b: (b.ref.startswith('BATIMENT'), 'edi_min' in b.ref, -b.geometry.area, b.ref))
    retained = []
    collisions = []
    tree = g.STRtree([b.geometry for b in sources])
    for i, b in enumerate(sources):
        prior = sorted(n for n in tree.query(b.geometry) if n < i)
        for j in prior:
            old = sources[j]
            if old.geometry.is_empty:
                continue
            d = b.geometry.intersection(old.geometry).area
            if d <= 0.001:
                continue
            if d > 0.55 * min(b.geometry.area, old.geometry.area):
                collisions.append((b.ref, old.ref))
                old.observations[b.ref] = b.day
                b.geometry = g.Polygon()
                break
            b.geometry = polygonal(b.geometry.difference(old.geometry))
            b.changes.append('border' if b.ref.startswith('BATIMENT') else 'split')
        if b.geometry.area:
            retained.append(b)
    tree = g.STRtree([b.geometry for b in retained])
    candidates = []
    additions = []
    mapped_count = 0
    for ref, day, shape, t in rows:
        if not is_building(t) or not shape.area:
            continue
        mapped_count += 1
        shape = polygonal(shape)
        matches = [(iou(retained[i].geometry, shape), i) for i in tree.query(shape)]
        best, index = max(matches, default=(0, -1))
        if best >= 0.40:
            candidates.append((best, index, ref, day, t))
        elif best < 0.04 and all(
                retained[i].geometry.intersection(shape).area < 0.05 * min(shape.area, retained[i].geometry.area)
                for _, i in matches):
            additions.append((ref, day, shape, t))
    for _, index, ref, day, t in sorted(candidates, reverse=True):
        if not retained[index].osm:
            retained[index].annotate(ref, day, t)
    added = []
    for ref, day, poly, t in sorted(additions, key=lambda r: (-r[2].area, r[0])):
        others = [retained[i].geometry for i in tree.query(poly)] + [b.geometry for b in added]
        rest = poly
        for other in others:
            if other.intersects(rest):
                rest = polygonal(rest.difference(other))
        if rest.area < 0.85 * poly.area:
            continue
        item = Building(ref, day, rest, t['building'])
        item.annotate(ref, day, t)
        if poly.area - rest.area > 0.01:
            item.changes.append('split')
        added.append(item)
    return retained + added, dict(official=len(sources), duplicates=collisions, osm=mapped_count,
                                  paired=len(candidates), extra=len(added))
