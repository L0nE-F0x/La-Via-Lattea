"""Trim the Geofabrik snapshots, keeping OSM object identity, version and date.

    python scripts/towns/osm.py /path/to/cache [nord-ovest]
"""
import json
import sys
from pathlib import Path

import osmium as o
import shapely as g

from coordinates import world
from districts import ALL
from sources import REGIONS, digest

# Public map features only. Never copy contact details from a POI.
FEATURES = ('building', 'building:part', 'highway', 'aerialway', 'amenity', 'shop',
            'office', 'tourism', 'leisure', 'craft', 'historic', 'man_made', 'place',
            'railway', 'addr:housenumber', 'healthcare', 'parking', 'barrier',
            'public_transport', 'memorial', 'entrance', 'sport', 'information',
            'landuse', 'natural', 'waterway', 'emergency', 'square')
TAGS = {*FEATURES, 'height', 'min_height', 'ele', 'building:levels', 'building:colour',
        'building:material', 'building:use', 'building:architecture', 'building:min_level',
        'roof:levels', 'roof:angle', 'roof:shape', 'roof:orientation', 'roof:height',
        'roof:material', 'roof:colour', 'roof:direction', 'name', 'alt_name', 'name:it',
        'name:fr', 'name:en', 'loc_name', 'short_name', 'brand', 'religion', 'denomination',
        'ref', 'addr:street', 'addr:place', 'addr:city', 'surface', 'width', 'lanes', 'layer',
        'access', 'foot', 'bridge', 'tunnel', 'area', 'covered', 'oneway', 'service',
        'capacity', 'type', 'start_date', 'building:facade:colour', 'wikidata', 'wikipedia',
        'opening_date', 'ruins', 'disused', 'level', 'indoor', 'construction', 'abandoned',
        'bus', 'parking:condition', 'parking:orientation', 'stars', 'cuisine', 'check_date'}
# Include a generous collar, also for the street segments entering town.
CROP = ALL.buffer(900)
g.prepare(CROP)


def near(node):
    loc = node.location
    return loc.valid() and 6.675 < loc.lon < 6.99 and 44.905 < loc.lat < 45.06


def collect(root, name):
    source = root / f'{name}-latest.osm.pbf'
    if digest(source, 'md5') != Path(str(source) + '.md5').read_text().split()[0]:
        raise ValueError('Wrong PBF digest')
    reader = o.FileProcessor(source).with_locations('sparse_mem_array')
    reader.with_areas(o.filter.KeyFilter(*FEATURES)).with_filter(o.filter.KeyFilter(*FEATURES))
    factory = o.geom.WKBFactory()
    found = {}
    stamp = reader.header.get('osmosis_replication_timestamp')
    print(name, stamp, flush=True)
    for item in reader:
        if item.is_node():
            if not near(item):
                continue
            key = 'n' + str(item.id)
            geom = g.Point(item.location.lon, item.location.lat)
        elif item.is_way():
            if not len(item.nodes) or not near(item.nodes[0]):
                continue
            key = 'w' + str(item.id)
            geom = g.from_wkb(factory.create_linestring(item))
            if geom.is_closed and len(geom.coords) > 3 and (
                    not item.tags.get('highway') or item.tags.get('area') == 'yes'
                    or 'building' in item.tags or item.tags.get('amenity') == 'parking'):
                geom = g.make_valid(g.Polygon(geom))
        elif item.is_area() and not item.from_way():
            ring = next(iter(item.outer_rings()), None)
            if ring is None or not near(ring[0]):
                continue
            key = 'r' + str(item.orig_id())
            geom = g.from_wkb(factory.create_multipolygon(item))
        else:
            continue
        geom = g.transform(geom, world)
        if not g.intersects(CROP, geom):
            continue
        props = {t.k: t.v for t in item.tags if t.k in TAGS}
        found[key] = [item.version, item.timestamp.date().isoformat(), props,
                      g.to_wkb(g.set_precision(geom, 0.01), hex=True)]
    result = root / f'osm-{name}.json'
    result.write_text(json.dumps(dict(asof=stamp, objects=found), ensure_ascii=False,
                                 separators=(',', ':'), sort_keys=True))
    print(len(found), 'objects', result, flush=True)


def objects(root):
    combined = {}
    for region in REGIONS:
        data = json.loads((root / ('osm-' + region.split('/')[1] + '.json')).read_text())
        for key, row in data['objects'].items():
            if key not in combined or row[0] > combined[key][0]:
                combined[key] = row
    for key, (version, date, props, wkb) in sorted(combined.items()):
        yield f'{key}v{version}', date, g.from_wkb(wkb), props


if __name__ == '__main__':
    for base in sys.argv[2:] or [r.split('/')[1] for r in REGIONS]:
        collect(Path(sys.argv[1]), base)
