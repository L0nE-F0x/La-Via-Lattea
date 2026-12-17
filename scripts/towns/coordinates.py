"""Use exactly the projection of atlas.py and the regional 5 m terrain inset."""
import json
from pathlib import Path

import numpy as np
import shapely as g
from pyogrio.raw import read
from pyproj import Transformer

PROJECT = Path(__file__).resolve().parents[2]
UTM = Transformer.from_crs(32632, 4326, always_xy=True)
GEOGRAPHIC = Transformer.from_crs(4326, 32632, always_xy=True)


def wgs84(x, z):
    return 6.88 + x / 78900, 44.96 - z / 111130


def world(xy):
    lon, lat = xy.T
    return np.column_stack([(lon - 6.88) * 78900, (44.96 - lat) * 111130])


def from_utm(xy):
    return world(np.column_stack(UTM.transform(*xy.T)))


def features(folder, istat, layer, fields=None):
    meta, ids, shapes, data = read(folder / f'{istat}.gpkg', layer='v_' + layer,
                                  columns=fields, return_fids=True, force_2d=True)
    if meta['crs'] != 'EPSG:32632':
        raise ValueError(meta['crs'])
    shapes = g.transform(g.from_wkb(shapes), from_utm)
    keys = list(map(str, meta['fields']))
    for fid, shape, values in zip(ids, shapes, zip(*data)):
        yield f'{istat}/{layer}/{fid}', shape, dict(zip(keys, values))


def france(folder, layer):
    for path in sorted(folder.glob(f'ign-{layer}-[0-9]*.json')):
        if path.name.endswith('.source.json'):
            continue
        data = json.loads(path.read_text())
        for item in data['features']:
            attrs = item['properties']
            shape = g.transform(g.geometry.shape(item['geometry']), world)
            yield attrs.get('cleabs') or item['id'], shape, attrs
