"""Build public/streets.json from OpenFreeMap (OpenMapTiles, © OpenStreetMap contributors).
Run from repo root with mapbox-vector-tile, mercantile, requests and shapely >=2.1 installed.
First argument is a tile cache outside the game. Data is ODbL 1.0 like the atlas.
"""
from pathlib import Path
import json
import sys

import mapbox_vector_tile
import mercantile
import requests
from shapely.geometry import box, shape
from shapely import transform, unary_union

CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
BASE = 'https://tiles.openfreemap.org/planet/20261214_190122_pt'
ZOOM = 14
RADIUS = 640
NETWORK = json.loads(Path('public/atlas.json').read_text())
areas = NETWORK['areas']
tiles = {}


def get(tile):
    x, y, z = tile
    key = f'{z}-{x}-{y}'
    f = CACHE / (key + '.pbf')
    if not f.exists():
        res = requests.get(f'{BASE}/{z}/{x}/{y}.pbf', timeout=25)
        res.raise_for_status()
        f.write_bytes(res.content)
    if key not in tiles:
        tiles[key] = mapbox_vector_tile.decode(f.read_bytes())
    return tiles[key]


def lines(geo):
    if geo.is_empty:
        return
    if geo.geom_type == 'LineString':
        yield geo
    elif hasattr(geo, 'geoms'):
        for part in geo.geoms:
            yield from lines(part)


def streets(area):
    x, y = area['p']
    lon, lat = 6.88+x/78900, 44.96-y/111130
    pocket = box(-RADIUS,-RADIUS,RADIUS,RADIUS)
    roads = [[], [], []]
    labels = {}
    for tile in mercantile.tiles(lon-.009,lat-.006,lon+.009,lat+.006, ZOOM):
        data = get(tile)
        left,bottom,right,top = mercantile.bounds(tile)
        for layer in ['transportation','transportation_name']:
            if layer not in data:
                continue
            span = data[layer]['extent']
            def convert(u,v):
                return ((left+(right-left)*u/span-lon)*78900,
                        (lat-bottom-(top-bottom)*v/span)*111130)
            for item in data[layer]['features']:
                prop = item['properties']
                cls = prop.get('class')
                if cls not in ('primary','secondary','tertiary','minor','path','service','track','trunk'):
                    continue
                if prop.get('brunnel') == 'tunnel':
                    continue
                clipped = transform(shape(item['geometry']), convert, interleaved=False).intersection(pocket)
                if clipped.length<2:
                    continue
                if layer == 'transportation_name':
                    name = prop.get('name')
                    if name and cls != 'path':
                        longest=max(lines(clipped),key=lambda line:line.length,default=None)
                        if longest and longest.length > labels.get(name,(40,))[0]:
                            c=longest.interpolate(.5,normalized=True)
                            labels[name]=[round(longest.length),round(c.x),round(c.y)]
                else:
                    weight = 0 if cls in ('path','track') else 1 if cls in ('service','minor') else 2
                    roads[weight].extend(lines(clipped))
    layers=[]
    for parts in roads:
        layer = []
        for part in lines(unary_union(parts)):
            pts=[[round(u),round(v)] for u,v in part.simplify(1.25).coords]
            if len(set(map(tuple,pts)))>1:
                layer.append(pts)
        layers.append(layer)
    names=[[n,*p[1:]] for n,p in sorted(labels.items(), key=lambda row:-row[1][0])][:20]
    print(area['name'],list(map(len,layers)),len(names),flush=True)
    assert any(layers)
    return dict(name=area['name'], p=area['p'], layers=layers, labels=names)


if __name__ == '__main__':
    result=[streets(area) for area in areas]
    Path('public/streets.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
