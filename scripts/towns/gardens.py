"""Preserve real trees and infer garden planting from canopy and photo evidence.

All positions are in the same east/south metres as the survey. A local
maximum of the canopy-height raster is evidence of vegetation, not a
surveyed trunk. Suppress weaker maxima in one crown, footprints, traffic
and playable approaches. The wider forest is still handled by the game.
"""

from collections import Counter, defaultdict
from hashlib import sha256
import json
import subprocess
from math import atan2, dist, floor

import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter, maximum_filter
import shapely as g

from audit import footprint
from clearance import offset
from coordinates import PROJECT, features, world, wgs84
from districts import MUNICIPALITIES, STUDY
from furnish import rectangle, restrictions
from inventory import iso, mapped, number
from sources import canopy, CANOPY
from street_layout import surfaces
from visits import gradients

MAP = Transformer.from_crs(4326, 3857, always_xy=True)
LL = Transformer.from_crs(3857, 4326, always_xy=True)


def peaks(path, window):
    # Only read the blocks around this inhabited part of the survey. Using
    # a 9 m halo keeps the answers independent of the exact window edges.
    left, top, right, bottom = window.buffer(9).bounds
    with rasterio.open(path) as f:
        assert f.crs.to_epsg() == 3857 and f.count == 1 and f.dtypes == ('uint8',)
        x0, y0 = MAP.transform(*wgs84(left, bottom))
        x1, y1 = MAP.transform(*wgs84(right, top))
        crop = from_bounds(x0, y0, x1, y1, f.transform).round_offsets().round_lengths()
        assert crop.col_off >= 0 and crop.row_off >= 0
        assert crop.col_off + crop.width <= f.width and crop.row_off + crop.height <= f.height
        band = f.read(1, window=crop)
        matrix = f.window_transform(crop)
    band[band > 60] = 0
    filtered = gaussian_filter(band.astype(np.float32), 0.83)
    # The source gives metres above ground. Do not interpret small values
    # on grass or snow as conifers. A single stray pixel is insufficient.
    y, x = np.where((filtered == maximum_filter(filtered, size=7)) & (filtered > 3.12) & (band >= 4))
    xy = world(np.column_stack(LL.transform(*(matrix * (x + 0.5, y + 0.5)))))
    order = np.argsort(-filtered[y, x], kind='stable')
    for j in order:
        yield xy[j], int(band[y[j], x[j]]), [int(x[j] + crop.col_off), int(y[j] + crop.row_off)]


def plots(root, town):
    """Public garden polygons and yards explicitly marked as vegetated."""
    study = STUDY[town]
    for code, names in MUNICIPALITIES.items():
        if code == 'fr' or town not in names:
            continue
        for table in ('ar_vrd', 'aatt'):
            for ref, shape, t in features(root, code, table):
                col = table + '_ty'
                allowed = t[col] in (
                    'giardino',
                    'resede, spazio esterno generico con presenza di vegetazione',
                )
                if not allowed or t[table + '_liv'] != 0 or not shape.intersects(study):
                    continue
                day = iso(t['data_agg']) or iso(t['data_acq'])
                yield g.make_valid(shape), dict(ref=ref, day=day, type=t[col])


def mapped_trees(root, town):
    for ref, day, s, t in mapped(root, town):
        if t.get('natural') == 'tree' and s.geom_type == 'Point':
            h = number(t.get('height'))
            yield s, dict(ref=ref, day=day), h if h and 2.5 <= h <= 24 else None


def observed(data):
    # One further spruce in the yard beyond the raised lawn, visible
    # against the back of Hermitage. Estimate its offset from the wall.
    for site in data['buildings']:
        m = site.get('model', {})
        if m.get('landmark') == 'prato':
            a, b = site['polygons'][0][0][8:10]
            angle = atan2(a[1] - b[1], b[0] - a[0])
            q = g.Point(offset(b, angle, 7.16, -0.65))
            src = dict(ref=site['ref'], day=m['checked'], photo=m['groupReference'])
            yield q, src, 9.41
    # The two stands flanking the Banchetta drive appear in the operator's
    # summer and winter views. The regional survey describes the entire
    # drive as a single surface. Estimate the two margins from its edges.
    for q in data['places']:
        if not q.get('sign'):
            continue
        b = data['buildings'][q['host']]
        m = b['model']
        if m.get('landmark') != 'banchetta':
            continue
        ring = b['polygons'][0][0]
        a, c = [ring[i] for i in q['sign']['wall']]
        angle = atan2(a[1] - c[1], c[0] - a[0])
        entry = g.LineString([a, c]).centroid
        vicinity = entry.coords[0]
        for w in data['ways']:
            if w['kind'] != 'courtyard':
                continue
            court = g.Polygon(w['rings'][0], w['rings'][1:])
            if court.distance(entry) > 0.3:
                continue
            reach = g.LineString([vicinity, offset(vicinity, angle, 40)]).intersection(court).length
            for s in (-1, 1):
                for i, (near, h) in enumerate([(0.349, 10.65), (0.694, 7.69), (0.816, 5.26)]):
                    p = offset(vicinity, angle, reach * near + s * 0.825)
                    end = offset(p, angle, 0, s * 38)
                    span = g.LineString([p, end]).intersection(court)
                    if span.length < 6:
                        continue
                    # Leave an extra verge for the road on the right.
                    shift = (
                        span.length + (5.57 if i == 2 else 1.79) if s < 0 else span.length - 3.06 - i * 1.6
                    )
                    tree = g.Point(offset(p, angle, 0, s * shift))
                    source = dict(ref=b['ref'], day=m['checked'], photo=m['photo'], court=w['ref'])
                    yield tree, source, h * (1.033 if s > 0 else 0.933)


def garden_pair(data, plots, canopy_points, keep):
    """The paired conifers in front of Hermitage flank the hotel approach.

    The northern peak falls almost exactly on the restaurant walk in the
    original pass. Keep both stems inside the registered garden, as near
    to the two raster peaks as possible. Never plant across a driveway.
    """
    if data['id'] != 'borgata':
        return
    site = next(b for b in data['buildings'] if b.get('model', {}).get('landmark') == 'hermitage')
    plot, info = next(q for q in plots if q[1]['ref'] == '001263/ar_vrd/119')
    found = 0
    for pt, h, pixel in canopy_points:
        q = g.Point(pt)
        if h < 8 or plot.distance(q) > 0.55:
            continue
        for inset in (0.6, 1.1, 1.62, 2.15, 2.75, 3.2):
            bed = plot.buffer(-inset, quad_segs=3)
            if bed.is_empty:
                break
            p = q if bed.contains(q) else g.Point(g.shortest_line(q, bed).coords[-1])
            if p.distance(q) > 3.5 or not safe(keep, p, h, True):
                continue
            source = dict(
                ref=site['ref'],
                day=site['model']['checked'],
                photo=site['model']['photo'],
                garden=info,
                pixel=pixel,
                value=h,
                shift=round(p.distance(q), 2),
            )
            yield p, source, h
            found += 1
            if found == 2:
                return
            break


def exclusions(data, shapes):
    # The source photograph can show a garden where a courtyard polygon
    # includes the whole lot. Never apply that exception to a road or path.
    common = list(restrictions(data, shapes).geometries)
    common.extend(footprint(rectangle(o)) for o in data['decor'])
    for j, b in enumerate(data['buildings']):
        if b['use'] == 'campeggio':
            common.append(shapes[j].buffer(2.39, quad_segs=2))
    for q in data['places']:
        if walk := q.get('walk'):
            camera = offset(walk['p'], walk['yaw'], -5)
            focus = offset(walk['p'], walk['yaw'], q.get('sign', {}).get('distance', 11))
            common.append(g.LineString([camera, focus]).buffer(1.326, quad_segs=2))
    road = []
    court = []
    for shape, tone in surfaces(data):
        (court if tone == 136 else road).append(shape)
    return g.STRtree(common), g.STRtree(road), g.STRtree(court)


def safe(keep, p, h, photo):
    common, road, court = keep
    return not (
        len(common.query(p, predicate='dwithin', distance=max(2.17, min(5, h * 0.217 + 0.48))))
        or len(road.query(p, predicate='dwithin', distance=max(1.44, min(3, h * 0.128 + 0.326))))
        or not photo
        and len(court.query(p, predicate='dwithin', distance=1.05))
    )


def plant(root, data, shapes):
    study = STUDY[data['id']]
    path = canopy(root)
    receipt = json.loads(path.with_suffix('.tif.source.json').read_text())
    date = receipt['fetched']
    data['sources']['canopy'] = (
        'Meta and World Resources Institute, 2026. Version 2 High Resolution Canopy Height Maps. '
        'Source imagery for CHM © 2016 Vantor. CC BY 4.0. '
        'Accessed ' + date + ' from https://registry.opendata.aws/dataforgood-fb-forestsv2/ . '
        'Selected peaks and inferred planting. Tile ' + CANOPY + ', SHA-256 ' + receipt['sha256']
    )
    plots_and_data = list(plots(root, data['id']))
    yards = g.STRtree([p for p, _ in plots_and_data])
    urban = g.STRtree(shapes)
    keep = exclusions(data, shapes)
    choices = []
    points = list(mapped_trees(root, data['id']))

    def propose(p, mode, source, h=None):
        pt = [round(a, 2) for a in p.coords[0]]
        rnd = int.from_bytes(sha256((source['ref'] + str(pt)).encode()).digest()[:4], 'little')
        explicit = bool(h and mode == 'mapped')
        tall = round(h or (6.05 + rnd % 531 / 100), 2)
        q = g.Point(pt)
        if not study.contains(q) or not safe(keep, q, tall, mode == 'photo'):
            return
        estimated = ['species']
        if not explicit:
            estimated.append('height')
        if mode != 'mapped':
            estimated.extend(('presence', 'position'))
        choices.append(
            dict(p=pt, h=tall, kind=rnd % 2, placement=mode, estimated=estimated, source=source)
        )

    for q, src, h in points:
        propose(q, 'mapped', src, h)
    for q, src, h in observed(data):
        propose(q, 'photo', src, h)
    crowns = list(peaks(path, study))
    for q, src, h in garden_pair(data, plots_and_data, crowns, keep):
        propose(q, 'photo', src, h)
    # Scan only near buildings. Sparse stands beyond this band already
    # have their own tree coverage, LODs and collision stream.
    for pt, h, pixel in crowns:
        q = g.Point(pt)
        if not len(urban.query(q, predicate='dwithin', distance=33)):
            continue
        hit = yards.query(q, predicate='within')
        if not len(hit) and (h < 5 or not len(urban.query(q, predicate='dwithin', distance=16))):
            continue
        src = dict(ref='chmv2/' + CANOPY, day=date, pixel=pixel, value=h)
        if len(hit):
            src['garden'] = plots_and_data[min(hit)][1]
        propose(q, 'canopy', src, min(h, 19.5))
    # Retain the tallest evidence in a crown. Give the individual OSM
    # positions and the two photo groups priority over canopy peaks.
    kept = data['trees'] = []
    cells = defaultdict(list)
    if choices:
        grades, _ = gradients(data['area'], np.array([q['p'] for q in choices]))
        reject = set()
        payload = json.dumps([q['p'] for q in choices]).encode()
        for step in [1.5, 2]:
            runs = subprocess.check_output(
                ['node', 'scripts/towns/pavement.mjs', str(data['area']), str(step), '--trees'],
                cwd=PROJECT,
                input=payload,
            )
            reject.update(json.loads(runs))
        for index, (item, slope) in enumerate(zip(choices, grades, strict=True)):
            if index in reject or not 0 <= slope < 0.785:
                continue
            p = item['p']
            i, j = map(lambda a: floor(a / 8), p)
            collision = False
            for x in range(i - 1, i + 2):
                for z in range(j - 1, j + 2):
                    for other in cells.get((x, z), []):
                        sep = (
                            2.825
                            if item['placement'] == 'mapped'
                            else max(4.371, (other['h'] + item['h']) * 0.161)
                        )
                        if dist(p, other['p']) < sep:
                            collision = True
            if not collision:
                kept.append(item)
                cells[(i, j)].append(item)
    data['coverage']['trees'] = dict(Counter(q['placement'] for q in kept), sourcePoints=len(points))
