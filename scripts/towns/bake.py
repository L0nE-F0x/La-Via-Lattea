"""Build the small runtime extract of the reviewed town databases.

No live services during play. The street coverage needs no road meshes on
uneven terrain. Pack only occupied tiles, with adjacent samples in a two-
texel gutter. Both the tree mask and the terrain use this same metre grid.
"""

import gzip
import json
import math
import struct
import subprocess

import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_origin
import shapely as g

from audit import footprint
from check_models import polygons
from clearance import offset, spaces
from compile import OUT
from coordinates import PROJECT
from districts import NAMES, STUDY
from furnish import rectangle
from roofs import frame, triangulate
from streets import rings
from street_layout import surfaces as pavements
from terminals import station_index

STEP, PAD = 128, 2
SLOT = STEP + PAD * 2
SUB = 3
BIAS_X, BIAS_Z = 144, 96


def round2(p):
    return [round(float(t), 2) for t in p]


def roof_limit(row, shape):
    """An upper bound leaves room for snow and trim over a neighbour."""
    if 'model' not in row:
        return -math.inf
    m = row['model']
    factor = 2 if m['roof'] == 'skillion' else 1
    peak = m['eave'] + (frame(shape.convex_hull)[3] * m['pitch'] * factor if m['pitch'] else 0)
    for wing in row.get('wings', []):
        poly = g.Polygon(wing['rings'][0])
        peak = max(peak, wing['eave'] + frame(poly)[3] * wing['pitch'])
    return round(peak + 0.48, 2)


def open_faces(p, tree, idx, shapes, tops, eave):
    """A party wall may still have several floors above the next roof."""
    clear = {}
    flags = []
    for r, boundary in enumerate(rings(p)):
        valid = []
        for a, b in zip(boundary, boundary[1:] + boundary[:1]):
            length = math.dist(a, b)
            if length < 1.9:
                valid.append(0)
                continue
            dx, dz = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            q = g.LineString(
                [
                    (a[0] + dx * 0.55 - dz * 0.19, a[1] + dz * 0.55 + dx * 0.19),
                    (b[0] - dx * 0.55 - dz * 0.19, b[1] - dz * 0.55 + dx * 0.19),
                ]
            )
            if q.intersection(p).length > 0.25:
                valid.append(0)
                continue
            span = q.buffer(1.15, single_sided=True, cap_style='flat')
            depth = 1 if p.intersection(span).area > 0.07 else 2
            blocking = [
                j
                for j in tree.query(span)
                if j != idx
                and (shapes[j].intersection(q).length > 0.18 or shapes[j].intersection(span).area > 0.07)
            ]
            cover = max((tops[j] for j in blocking), default=-math.inf)
            if cover < eave - 2.35:
                if blocking:
                    clear[f'{r}/{len(valid)}'] = cover
                valid.append(depth)
            else:
                valid.append(0 if any(shapes[j].intersection(q).length > 0.18 for j in blocking) else 1)
        flags.append(''.join(map(str, valid)))
    return {'walls': flags, **({'above': clear} if clear else {})}


def parcels(data):
    models = []
    shapes = [g.union_all(polygons(row)) for row in data['buildings']]
    tree = g.STRtree(shapes)
    tops = [roof_limit(row, s) for row, s in zip(data['buildings'], shapes)]
    for i, row in enumerate(data['buildings']):
        if 'model' not in row:
            continue
        info = row['model']
        for p in polygons(row):
            out = dict(
                i=i,
                rings=rings(p),
                floor=info['foot'],
                y=info['eave'],
                n=info['floors'],
                base=info['terrain'][1],
                style=info['finish'],
                color=int(info['color'], 16),
            )
            if info.get('landmark'):
                out['art'] = info['landmark']
            if info.get('annex'):
                out['annex'] = info['annex']
            if row.get('custom'):
                out['original'] = row['quarter']
            else:
                out['roof'] = triangulate(p, info['roof'], info['pitch'])
            out.update(open_faces(p, tree, i, shapes, tops, out['y']))
            for upper in row.get('wings', []):
                poly = g.Polygon(upper['rings'][0], upper['rings'][1:])
                if not p.covers(poly.representative_point()):
                    continue
                out.setdefault('wings', []).append(
                    dict(
                        i=i,
                        rings=upper['rings'],
                        floor=upper['floor'],
                        base=upper['floor'],
                        n=upper['floors'],
                        y=upper['eave'],
                        style=upper['finish'],
                        color=int(upper['color'], 16),
                        roof=triangulate(poly, upper['roof'], upper['pitch']),
                        **open_faces(poly, tree, i, shapes, tops, upper['eave']),
                        upper=True,
                    )
                )
            models.append(out)
    return models


def surfaces(data):
    layers = pavements(data)
    masks = spaces(data['id'], data['buildings'])
    if 'piste' in masks:
        layers.append((masks['piste'], 0))
    foundations = [shape for row in data['buildings'] for shape in polygons(row)]
    foundations.extend(g.Point(p['x'], p['z']).buffer(p['radius']) for p in data['parts'] if 'radius' in p)
    aprons = [(shape.buffer(1.9, quad_segs=2), 20) for shape in foundations]
    aprons.extend((g.Polygon(c['rings'][0]).buffer(2.5), 10) for c in data.get('sports', []))
    # Clear the gaps between the rows of cabins. Random boulders must
    # not close the narrow snow lanes on the way to the campsite.
    aprons.extend(
        (p.buffer(4.25, quad_segs=2), 10)
        for row in data['buildings']
        if row['use'] == 'campeggio'
        for p in polygons(row)
    )
    aprons.extend((footprint(rectangle(o)).buffer(2.12, quad_segs=2), 10) for o in data['decor'])
    # Leave room for individually planted crowns. The generated woods
    # use this raster too, including when moving back into the district.
    aprons.extend(
        (g.Point(t['p']).buffer(max(3.61, t['h'] * 0.27), quad_segs=2), 10) for t in data.get('trees', [])
    )
    # Keep tree branches out of the display and the walking camera's
    # line of sight. This is a planting exclusion, not more asphalt.
    for q in data['places']:
        if f := q.get('front'):
            centre = offset(f['p'], f['yaw'], 4.31)
            aprons.append((footprint([*centre, f['width'] + 6.5, 9.4, f['yaw']]), 10))
        if stop := q.get('walk'):
            aprons.append((g.Point(stop['p']).buffer(2.22, quad_segs=3), 10))
    return aprons + layers + [(shape, 10) for shape in foundations]


def raster(data):
    area = STUDY[data['id']]
    layers = surfaces(data)
    x0, z0, x1, z1 = area.bounds
    xmin, zmin = math.floor(x0 / STEP), math.floor(z0 / STEP)
    xmax, zmax = math.ceil(x1 / STEP), math.ceil(z1 / STEP)
    w, h = (xmax - xmin) * STEP, (zmax - zmin) * STEP
    # Bound peak RAM even for the two separate Pragelato study polygons.
    for start in range(0, h, STEP * 4):
        count = min(STEP * 4, h - start)
        x, z = xmin * STEP, zmin * STEP + start
        transform = from_origin(x, z, 1 / SUB, -1 / SUB)
        clip = g.box(x, z, x + w, z + count)
        present = [(s, val) for s, val in layers if s.intersects(clip)]
        if not present:
            continue
        image = rasterize(present, out_shape=(count * SUB, w * SUB), transform=transform, dtype='uint8')
        pixels = image.reshape(count, SUB, w, SUB).sum(axis=(1, 3), dtype=np.uint16)
        pixels = ((pixels + SUB * SUB // 2) // (SUB * SUB)).astype('uint8')
        for i in range(0, w, STEP):
            for j in range(0, count, STEP):
                cell = pixels[j : j + STEP, i : i + STEP]
                if cell.any():
                    yield ((x + i) // STEP, (z + j) // STEP), cell


def bake(books):
    districts = []
    cells = {}
    for data in books:
        district = dict(
            id=data['id'],
            area=data['area'],
            hides=data['replaces'],
            blocks=parcels(data),
            terraces=[b['deck'] for b in data['buildings'] if 'deck' in b],
            fences=[p for court in data.get('sports', []) for p in court['panels']],
            kiosks=[q['machine']['box'] for q in data['places'] if 'machine' in q],
            rooms=[
                [r['index'], r['building'], r['host'], *r['wall'], r['yaw']] for r in data.get('rooms', [])
            ],
            shops=[
                [
                    q['host'],
                    *a['p'],
                    a['yaw'],
                    a['width'],
                    q['name'],
                    a['display'],
                    a['ink'],
                    a.get('hood'),
                    a['arcade'],
                    a['vertical'],
                    a['frame'],
                ]
                for q in data['places']
                if (a := q.get('front'))
            ],
            visits={
                place['walk']['key']: [
                    *place['walk']['p'],
                    place['walk']['yaw'],
                    place['walk']['look'],
                    place['name'],
                ]
                for place in data['places']
                if 'walk' in place
            },
            trees=[[*t['p'], t['h'], t['kind']] for t in data.get('trees', [])],
            decor=[[o['asset'], *rectangle(o), o.get('variant', 0)] for o in data['decor']],
            crossings=[[*r['p'], r['yaw'], r['length']] for r in data['crossings']],
            parts=[
                {
                    k: v
                    for k, v in tower.items()
                    if k
                    in [
                        'x',
                        'z',
                        'radius',
                        'floors',
                        'kind',
                        'pitch',
                        'base',
                        'yaw',
                        'size',
                        'height',
                        'host',
                        'support',
                    ]
                }
                for tower in data['parts']
            ],
        )
        for key, cell in raster(data):
            cells[key] = np.maximum(cells.get(key, 0), cell)
        districts.append(district)
    # Fit a single ordinary entrance during the offline bake. Reserve it
    # in the distant paint too, so no lit window shows through the door.
    picks = subprocess.check_output(
        ['node', 'scripts/towns/doorways.mjs'], cwd=PROJECT, input=json.dumps(districts).encode()
    )
    for district, entries in zip(districts, json.loads(picks), strict=True):
        for block, entry in zip(district['blocks'], entries, strict=True):
            if entry is not None:
                block['door'] = entry
    # One black tile, one central lookup on the GPU. Can also reconstruct
    # an all-snow page without a request when a town file isn't available.
    columns = math.ceil(math.sqrt(len(cells) + 1))
    rows = math.ceil((len(cells) + 1) / columns)
    lookup = np.zeros((256, 256, 2), dtype=np.uint8)
    atlas = np.zeros((rows * SLOT, columns * SLOT), dtype=np.uint8)
    for n, ((x, z), cell) in enumerate(sorted(cells.items()), 1):
        u, v = n % columns, n // columns
        assert 0 <= x + BIAS_X < 256 and 0 <= z + BIAS_Z < 256
        lookup[z + BIAS_Z, x + BIAS_X] = u, v
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                neighbor = cells.get((x + dx, z + dz))
                if neighbor is None:
                    continue
                # Copy the part of this neighbour which reaches the gutter.
                x0, z0 = u * SLOT + PAD + dx * STEP, v * SLOT + PAD + dz * STEP
                a, b = max(x0, u * SLOT), min(x0 + STEP, (u + 1) * SLOT)
                c, d = max(z0, v * SLOT), min(z0 + STEP, (v + 1) * SLOT)
                atlas[c:d, a:b] = neighbor[c - z0 : d - z0, a - x0 : b - x0]
    metadata = dict(
        districts=districts,
        width=columns * SLOT,
        height=rows * SLOT,
        stride=STEP,
        pad=PAD,
        bias=[BIAS_X, BIAS_Z],
    )
    encoded = json.dumps(metadata, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode(
        'utf8'
    )
    blob = struct.pack('<4sI', b'TWN1', len(encoded)) + encoded + lookup.tobytes() + atlas.tobytes()
    payload = gzip.compress(blob, compresslevel=9, mtime=0)
    print(
        len(districts),
        'districts,',
        len(cells),
        'tiles,',
        atlas.shape,
        len(encoded),
        'bytes metadata,',
        len(payload),
        'bytes compressed',
    )
    (OUT / 'districts.vl').write_bytes(payload)
    station_index(books)


if __name__ == '__main__':
    books = [
        json.loads((OUT / (name + '.json')).read_text())
        for name in NAMES
        if (OUT / (name + '.json')).exists()
    ]
    bake(books)
