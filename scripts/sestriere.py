"""Prepare surveyed buildings around Piazza Agnelli in local game metres."""
from pathlib import Path
import json
import sys
import numpy as np
import shapely as g
from pyogrio.raw import read
from pyproj import Transformer

project = Transformer.from_crs(32632, 4326, always_xy=True)


def local(coords):
    x, y = project.transform(*coords.T)
    return np.column_stack([(x-6.88)*78900, (44.96-y)*111130])


def layer(folder, name):
    meta, _, features, columns = read(folder/'ses26.gpkg', layer=name)
    features = g.transform(g.from_wkb(features), local)
    return features, dict(zip(meta['fields'], columns))


def extract(folder):
    buildings, info = layer(folder, 'v_edifc')
    volumes, dims = layer(folder, 'v_un_vol')
    tree = g.STRtree(volumes)
    quarter = []
    for i, building in enumerate(buildings):
        x, z = building.centroid.coords[0]
        if not (-490 < x < 170 and 332 < z < 564):
            continue
        use = info['edifc_uso'][i] or ''
        if building.area < 24 or use.startswith('stazione') or info['edifc_stat'][i] != 'costruito':
            continue
        kind = 'shop' if 'commerciale' in use else 'hotel' if 'alberghiera' in use else 'residence'
        if info['edifc_ty'][i] == 'chiesa':
            kind = 'church'
        # Take the largest intersecting ground-level volume with a recorded
        # height. Upper storeys, underground garages and voids are excluded.
        heights = []
        for j in tree.query(building):
            h = dims['un_vol_av'][j]
            if dims['un_vol_por'][j] != 'al suolo' or not (2 <= h <= 60):
                continue
            area = building.intersection(volumes[j]).area
            if area > building.area * .1:
                heights.append((area, float(h)))
        for polygon in g.get_parts(building):
            if polygon.area < 20:
                continue
            ring = g.orient_polygons(polygon.simplify(.42), exterior_cw=True).exterior
            quarter.append(dict(p=np.round(g.get_coordinates(ring)[:-1], 2).tolist(),
                                use=kind, height=max(heights)[1] if heights else None))
    # The circular towers are above the podiums. Their individual OSM
    # footprints and levels are more specific than the complex as a whole.
    osm = json.loads((folder/'sest-osm.json').read_text())['elements']
    nodes = {n['id']: ((n['lon']-6.88)*78900, (44.96-n['lat'])*111130)
             for n in osm if n['type']=='node'}
    ways = {w['id']: w for w in osm if w['type']=='way'}
    towers = []
    for key, color in [(217624706, 0xbd3922), (707051738, 0xf6ebd2)]:
        way = ways[key]
        poly = g.Polygon([nodes[n] for n in way['nodes']])
        towers.append([*np.round(poly.centroid.coords[0],2).tolist(), color,
                       round((poly.area / np.pi)**.5, 2), int(way['tags']['building:levels'])])
    (folder/'quarter.json').write_text(json.dumps(dict(quarter=quarter, towers=towers)))
    print(len(quarter),'buildings,',len(towers),'towers,',len([b for b in quarter if b['height']]),'survey heights')


if __name__ == '__main__':
    extract(Path(sys.argv[1]))
