"""Compile one district only after its field and licence review.

python scripts/towns/compile.py /path/to/raw sestriere
The readable, attributed database and the small gameplay extract are separate.
"""

from collections import Counter
from pathlib import Path
import json
import sys

import shapely as g

from audit import game
from clearance import attach, extras, original_shapes, spaces
from valleverde import fit_court
from compounds import observed_parts, arrival_areas, shared_roofs, campsites
from coordinates import PROJECT
from districts import STUDY, NAMES
from furnish import plan
from gardens import plant
from inventory import inventory, polygonal, BUSINESS, iou
from observations import compare_positions, towers
from places import places
from rooms import rehouse
from sport import sites, NOTICE
from shops import frontages
from street_edges import edges
from street_layout import layout, stone_lanes
from streets import streets, furniture, rings, parts, parking_sites
from terminals import station_contact
from typology import heights, dimensions
from visits import visits
from waters import around
from jump_hills import stadium
from montgenevre import baths
from sauze import la_torre

OUT = PROJECT / 'public' / 'towns'
CREDITS = {
    'licence': 'https://opendatacommons.org/licenses/odbl/1-0/',
    'osm': '© OpenStreetMap contributors, 2026-12-16 via Geofabrik. https://www.openstreetmap.org/copyright',
    'piemonte': 'Regione Piemonte, BDTRE 2026, CC BY 4.0. https://igr.piemonte.it/scheda-informativa/bdtre-base-cartografica-riferimento',
    'anncsu': 'Agenzia delle Entrate and Istat, ANNCSU Piemonte, CC BY 4.0. https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/',
    'sestriere': 'Comune di Sestriere, CC BY 4.0. https://www.comune.sestriere.to.it/it-it/vivere-il-comune/shopping-aziende',
    'ign': 'IGN BD TOPO®, Licence Ouverte 2.0. https://www.data.gouv.fr/datasets/bd-topo-r',
}
# Arcade geometry authored for the original CP31-35 preview remains active.
# A hotel wing may host a much taller circular building part.
CUSTOM = {'church', 'du-col', 'louset', 'fraiteve', 'cinema', 'west', 'piste-side'}
NOTE = (
    'Metres east and south of 6.88 E 44.96 N. x=78900*(lon-6.88), z=111130*(44.96-lat). '
    'Source identifiers are OSM n/w/r + id + v + version, Piemonte municipality/layer/FID, '
    'ANNCSU municipality/access ID, or IGN cleabs. Civic access points are indirect location estimates. '
    'Dates refer to source edits, review or retrieval. '
    'A rendered height or doorway can be estimated even when the source footprint is mapped. '
    'Data modified for terrain, simplification, joins, playability and artistic interpretation. '
    'Not a live business directory. A roof or sign does not indicate a playable entrance.'
)


def outline(shape):
    return [rings(s) for s in parts(shape)]


def attribute(b):
    result = dict(ref=b.ref, day=b.day, use=b.use, polygons=outline(g.set_precision(b.geometry, 0.01)))
    if b.observations:
        result['related'] = b.observations
    if b.name:
        result['name'] = b.name
    for field in (
        'height',
        'levels',
        'height_src',
        'levels_src',
        'roof',
        'material',
        'cover',
        'colour',
        'roof_colour',
        'roof_direction',
    ):
        value = getattr(b, field)
        if value is not None:
            result[field] = value
    return result


def station(b, town):
    # Never close the station with an opaque extruded shell. A station
    # counts separately from an exact building, even when on the same spot.
    distance, name = min(
        (b.geometry.distance(g.Point(p)), l['name'])
        for l in game()[0]['lifts']
        for p in (l['p'][0], l['p'][-1])
    )
    return name if distance < 15 else None


def fit(town, buildings):
    original = original_shapes(town, buildings)
    aux, a = extras(), game()[0]
    rows = [attribute(b) for b in buildings]
    attach(rows)
    masks = spaces(town, rows)
    shapes = [g.Polygon()] * len(rows)
    # Prefer the precise existing arcade-bay layout at fitted storefronts,
    # then official outlines. Rejoin on a common centimetre precision grid.
    order = []
    for i, row in enumerate(rows):
        j = original.get(i)
        if j is not None:
            row['quarter'] = j
            if aux['blocks'][j] in CUSTOM:
                row['custom'] = aux['blocks'][j]
        order.append((0 if 'custom' in row else 1, i))
    tree = g.STRtree([b.geometry for b in buildings])
    for _, i in sorted(order):
        b, row = buildings[i], rows[i]
        raw = g.set_precision(b.geometry, 0.01)
        changes = set(b.changes)
        shape = raw
        if 'custom' in row:
            shape = g.set_precision(g.Polygon(a['quarter'][row['quarter']]['p']), 0.01)
            changes.add('authored')
        for key, mask in masks.items():
            if not mask.intersects(shape):
                continue
            if key == 'chalet' and row.get('custom') == 'louset':
                # La Baita is a fitted terrace inset into the ground-floor
                # arcade. Its parent still owns the floors above it.
                row['arcade'] = 'chalet'
                continue
            if not shape.intersection(mask).area:
                continue
            shape = shape.difference(mask, grid_size=0.01)
            changes.add(key)
        if ('lift' in changes or 'cable' in changes) and b.use.startswith('stazione '):
            name = station(b, town)
            if name:
                station_contact(row, raw, name)
                shape = g.Polygon()
        if 'chalet' in changes and shape.area < raw.area * 0.45:
            hut = min(a['huts'], key=lambda h: raw.distance(g.Point(h['p'])))
            row['chalet'] = hut['name']
            shape = g.Polygon()
        if b.ref=='001259/edifc/188':
            # A cadastral commercial footprint across the public lane
            # overlaps the fountain. AGEA 2024 and the street photograph
            # show a paved opening by the chapel. Retain the source row.
            from sauze import FRESCO
            row['positionNote']='Fountain and public paving in front of the chapel, no separate above-ground mass.'
            row['photoDetail']=FRESCO
            changes.add('piazza')
            shape=g.Polygon()
        # Resolve centimetre rounding along shared boundaries. A building
        # across a street must never absorb the narrow yard between them.
        for j in sorted(tree.query(raw, predicate='dwithin', distance=0.6)):
            other = shapes[j]
            if other.is_empty or not shape.intersects(other):
                continue
            if shape.intersection(other, grid_size=0.01).area > 0:
                shape = shape.difference(other, grid_size=0.01)
                changes.add('join')
            # A centimetre overlay can treat a vertex on a long
            # boundary as collinear. The triangles in the client use
            # the actual coordinates. Preserve the shared vertex on
            # both walls when omitting it would leave a thin wedge.
            elif g.set_precision(shape, 0).intersection(g.set_precision(other, 0)).area > 0.01:
                joined = g.snap(shape, other, 0.008)
                if joined.is_valid and g.set_precision(joined, 0).intersection(g.set_precision(other, 0)).area < 0.01:
                    shape = joined
                    changes.add('join')
        if changes - {'authored'} and not shape.is_empty:
            keep = [
                p
                for p in parts(shape)
                if p.area >= min(5, raw.area * 0.25) and not p.buffer(-0.43).is_empty
            ]
            shape = g.union_all(keep, grid_size=0.01) if keep else g.Polygon()
            if shape.area < raw.area * 0.24 or shape.area < 3:
                shape = g.Polygon()
        if not shape.is_empty and not shape.area:
            shape = g.Polygon()
        if changes:
            row['edits'] = sorted(changes)
        if shape.is_empty:
            row['status'] = 'station' if 'station' in row else 'terrace' if 'chalet' in row else 'omitted'
            row.pop('custom', None)
        else:
            shape = g.set_precision(polygonal(shape), 0.01)
            q = iou(raw, shape)
            if 'custom' in row and q < 0.94:
                row.pop('custom')
            row['status'] = 'fitted' if q < 0.999 else 'survey'
            if q < 1 or changes & {'authored', 'join'}:
                row['modelPolygons'] = outline(shape)
                row['overlap'] = round(q, 5)
        shapes[i] = shape
    terrain = heights(shapes)
    for row, b, y in zip(rows, buildings, terrain):
        if y:
            row['model'] = dimensions(b, buildings, y, town)
    return rows, shapes


def replaced(town, shapes):
    """The hidden legacy rows stay addressable by saved-trip and door IDs."""
    a, layout, old = game()
    window = STUDY[town]
    tree = g.STRtree(shapes)
    result = []
    for i, geom in enumerate(old[: len(layout['buildings'])]):
        if window.contains(geom.centroid) or len(tree.query(geom, predicate='intersects')):
            result.append(i)
    return result


def summary(rows, pois, unresolved, roads):
    counts = Counter(row['status'] for row in rows)
    estimate = Counter(field for row in rows for field in row.get('model', {}).get('estimated', []))
    points = [p for p in pois if p.kind in BUSINESS]
    return dict(
        total=len(rows),
        status=dict(counts),
        models=sum('model' in row for row in rows),
        overlap90=sum(row.get('overlap', 1) >= 0.9 and 'model' in row for row in rows),
        estimated=dict(estimate),
        photo=sum('photo' in row.get('model', {}) for row in rows),
        businesses=len(points),
        hosted=sum(q.host is not None and 'model' in rows[q.host] for q in points),
        operator=sum('operator' in q.checks or bool(q.partner) for q in points),
        location=dict(Counter(q.accuracy for q in points)),
        unresolved=len(unresolved),
        places=len(pois),
        roads=dict(Counter(r.kind for r in roads)),
    )


def compile_town(root, town):
    buildings, _ = inventory(root, town)
    rows, shapes = fit(town, buildings)
    poi, rejected = places(root, town, buildings)
    road = list(streets(root, town))
    fixtures = list(furniture(root, town))
    credits = {
        k: v
        for k, v in CREDITS.items()
        if (k != 'sestriere' or town in ('sestriere', 'borgata'))
        and (k not in ('piemonte', 'anncsu') or town != 'montgenevre')
        and (k != 'ign' or town in ('claviere', 'montgenevre'))
    }
    data = dict(
        version=1,
        area=NAMES.index(town),
        name=game()[0]['areas'][NAMES.index(town)]['name'],
        id=town,
        sources=credits,
        notes=NOTE,
        extent=outline(STUDY[town]),
        water=around(town),
        buildings=rows,
        parts=observed_parts(town, rows, shapes, towers(root, town)),
        replaces=replaced(town, shapes),
        places=[q.data() for q in poi],
        unresolved=rejected,
        ways=[r.data() for r in road],
        forecourts=arrival_areas(rows, shapes, road),
        furniture=[r.data() for r in fixtures],
    )
    la_torre(root,data)
    stadium(root, data)
    baths(root, data, shapes)
    shared_roofs(root, data, shapes)
    campsites(root, data, shapes)
    fit_court(data, shapes)
    compare_positions(data)
    data['coverage'] = summary(rows, poi, rejected, road)
    sites(root, data, shapes)
    if town == 'borgata':
        stone_lanes(data, shapes, NOTICE, data['sports'][0]['checked'])
    layout(data, shapes)
    data['coverage']['parkingGroups'] = parking_sites(data['ways'])
    frontages(data, shapes)
    rehouse(data, shapes)
    edges(data,shapes)
    plan(data, shapes)
    visits(data, shapes)
    plant(root, data, shapes)
    print(town, data['coverage'])
    OUT.mkdir(exist_ok=True, parents=True)
    (OUT / (town + '.json')).write_text(
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n'
    )


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for town in sys.argv[2:]:
        compile_town(root, town)
