"""Fit regional masses to the actual terrain and mark every inference."""

from hashlib import sha256
import math
from statistics import median
import subprocess

import numpy as np
import shapely as g

from coordinates import PROJECT
from observations import SITES, CHISONETTO
from roofs import frame
from valley_guide import GOFREE


def ground(xz):
    if len(xz) == 0:
        return np.array([])
    data = np.asarray(xz, dtype='<f8').reshape((-1, 2))
    values = subprocess.check_output(
        ['node', 'scripts/towns/measure.mjs'], cwd=PROJECT, input=data.tobytes()
    )
    result = np.frombuffer(values, dtype='<f4')
    assert len(result) == len(data) and np.all(np.isfinite(result))
    return result


def probes(s):
    if s.is_empty:
        return np.empty((0, 2))
    # Include full roof plan, not just the corner heights. A convex bank
    # can be higher than every corner and break through a low garage.
    x0, z0, x1, z1 = s.bounds
    x, z = np.mgrid[x0:x1:1.25, z0:z1:1.25]
    inside = g.contains_xy(s, x, z)
    rim = g.get_coordinates(s.segmentize(0.8))
    return np.concatenate((rim, np.column_stack([x[inside], z[inside]])))


def heights(polygons):
    samples = [probes(p) for p in polygons]
    result = ground(np.concatenate(samples))
    sections = np.cumsum([len(s) for s in samples])
    return [
        (float(np.min(y)), float(np.median(y)), float(np.max(y))) if len(y) else None
        for y in np.split(result, sections[:-1])
    ]


STUCCO = ['eee6d4', 'f0e4c8', 'fbf6e8', 'd3cbbc', 'e7d6c5', 'b89a81', 'e0c4a6', 'e9c69b']
TIMBER = ['a27756', '8e664a', '845337', '875e42', '764a37', '83512e', '9b6441']
STONE = ['bcb6aa', 'c0bdb4', 'b4a897', 'a09385', 'aba698', 'baa997']
PALETTE = {'masonry': STONE, 'timber': TIMBER, 'loggia': TIMBER, 'garage': STONE}


def use_group(b):
    kind = b.use.lower()
    if any(k in kind for k in ['garage', 'parcheggio', 'box auto', 'parking']):
        return 'garage'
    if 'edi_min/' in b.ref or kind in ('agricole', 'annexe', 'shed') or b.geometry.area < 31:
        return 'utility'
    if kind in ('chiesa', 'chapelle', 'église', 'eglise', 'religieux', 'chapel', 'church'):
        return 'church'
    if any(k in kind for k in ['albergh', 'ricettiv', 'hotel', 'hôtel']):
        return 'hotel'
    if any(k in kind for k in ['commerciale', 'commercial', 'bureau', 'sports', 'sportive']):
        return 'business'
    return 'housing'


def neighbour_height(b, candidates):
    # Prefer comparable uses and sizes. The nearby median is insensitive
    # to the unusually high tower blocks. Save the reference numbers.
    kind = use_group(b)
    center = b.geometry.centroid
    nearby = []
    for q in candidates:
        if q is b or not q.height:
            continue
        if kind == 'garage' and use_group(q) != 'garage':
            continue
        s = max(q.geometry.area, b.geometry.area) / min(q.geometry.area, b.geometry.area)
        if s > 4.5:
            continue
        distance = center.distance(q.geometry.centroid)
        if distance > 650:
            continue
        cost = distance + 52 * abs(math.log(s)) + (0 if use_group(q) == kind else 180)
        nearby.append((cost, q.ref, q.height))
    closest = sorted(nearby)[:5]
    if closest:
        return round(median(h for _, _, h in closest), 1), [ref for _, ref, _ in closest]
    return (3.2 if kind in ('garage', 'utility') else 6.4), []


def style(b, seed, town, storeys):
    if use_group(b) == 'garage':
        return 'garage'
    if use_group(b) == 'utility':
        return 'masonry' if seed % 3 else 'timber'
    if use_group(b) == 'church':
        return 'chapel'
    if use_group(b) == 'hotel' and storeys >= 3:
        return 'hotel'
    # District palettes are artistic reconstructions, not claims about a
    # particular historic building. Street reviews can override any mass.
    if town == 'montgenevre':
        x, z = b.geometry.centroid.coords[0]
        if x > -12050 and z < 3080:
            return 'meleze' if storeys > 1 else 'timber'
        if storeys > 3:
            return ['hotel', 'savoy', 'loggia'][seed % 3]
        return ['masonry', 'stucco', 'savoy', 'stucco', 'masonry'][seed % 5]
    if town == 'sestriere':
        x, z = b.geometry.centroid.coords[0]
        if b.geometry.area > 470 or storeys >= 4:
            return ['modern', 'modern', 'loggia', 'hotel'][seed % 4]
        if x < -795 or z < -165:
            return ['masonry', 'timber', 'stucco', 'timber'][seed % 4]
        return ['stucco', 'modern', 'stucco', 'loggia', 'modern', 'masonry'][seed % 6]
    return ['masonry', 'stucco', 'timber'][seed % 3]


def dimensions(b, candidates, y, town):
    """'height' is the source attribute. Only 'eave' places a roof in game."""
    seed = int.from_bytes(sha256(b.ref.encode()).digest()[:4], 'big')
    lo, mid, high = y
    view = SITES.get(b.ref)
    kind = use_group(b)
    h = b.height
    basis = []
    if not h:
        h, basis = neighbour_height(b, candidates)
    if kind in ('garage', 'utility') and not b.height:
        h = max(2.5, min(h, 3.6 if kind == 'garage' else 4.5))
    n = b.levels or (view.levels if view else max(1, round(h / 3.04)))
    if not b.levels and not view and kind in ('housing', 'hotel') and b.geometry.area > 100:
        # A three-metre volume on a very large hotel block is often the
        # entrance or a podium. Infer missing upper wings conservatively.
        min_levels = 3 if kind == 'hotel' and b.geometry.area > 450 else 2
        if h < min_levels * 2.45:
            n = min_levels
    if town == 'pragelato' and b.use == 'campeggio' and not b.levels and not view:
        # Several BDTRE records span an entire row of one-storey cabins.
        n = 1 if h < 4.7 else 2
    if town == 'montgenevre' and b.height and not view and kind not in ('church','garage','utility'):
        # The cadastral count sometimes describes one unit in a multi-
        # storey building. A 16.7 m hotel should not collapse to a hut.
        # Keep original attributes and flag any revised visual count.
        if b.height / n > 4.55:
            n = max(1, round(b.height / 3.13))
    if view:
        if town == 'montgenevre':
            n = view.levels
        h = view.eave or (n * 3.04 if view.finish not in ('church', 'terrace') else h)
    elif kind not in ('church', 'garage', 'utility') and (h < n * 2.45 or b.levels and h > n * 4.25):
        h = n * 3.04
    if kind == 'garage' and not b.levels:
        n = 1
    finish = view.finish if view else style(b, seed, town, n)
    # A high bank takes an exposed stone retaining floor on the downhill
    # side. Do not turn every parking terrace into a second apartment block.
    clearance = 0.48 if kind == 'garage' else (1.0 if kind == 'utility' else 1.8)
    # Garages built into a hillside open at the downhill end. A slab
    # above the median ground plus three metres would close the view at
    # the upper street where the 2012 aerial shows a terrace.
    datum = lo if kind == 'garage' and (not b.height or finish == 'terrace') else mid
    eave = round(max(high + clearance, datum + h), 2)
    foundation = round(lo - 0.68, 2)
    color = PALETTE.get(finish, STUCCO)[(seed // 7) % len(PALETTE.get(finish, STUCCO))]
    if finish == 'meleze':
        color = ['d6bea1','e2cea9','e4d8c8','eee4d0'][seed%4]
    if view:
        color = view.colour
    _, _, halfw, halfd = frame(max(g.get_parts(b.geometry), key=lambda p: p.area))
    flat = finish in ('modern', 'garage') or halfd < 1.75 or halfd > 16 or b.geometry.area > 1360
    guess = 'flat' if flat else 'hipped' if seed % 5 == 2 or halfw < 1.18 * halfd else 'gabled'
    if finish == 'meleze' and b.geometry.area < 1190 and halfd < 15:
        guess = 'gabled'
    pattern = None
    if b.use == 'campeggio' and not view:
        pattern = {'borgata': CHISONETTO, 'pragelato': GOFREE}.get(town)
        finish = 'cabin'
        color = ['67442f', '69442c', '60422e', '593e2a', '886249'][seed % 5]
        guess = 'gabled' if b.geometry.area > 10 else 'flat'
    roof = b.roof or (view.roof if view else guess)
    pitch = round(min((0.3 + (seed % 9) / 55), 3.8 / max(1, halfd)), 3) if roof != 'flat' else 0
    if view and view.pitch and not b.roof:
        pitch = view.pitch
    estimated = ['facade', 'terrainFit']
    if b.height is None or abs(eave - mid - b.height) > 0.07:
        estimated.append('height')
    if b.levels is None or b.levels != n:
        estimated.append('floors')
    if not b.roof:
        estimated.append('roof')
    if pitch:
        estimated.append('pitch')
    result = dict(
        finish=finish,
        color=color,
        roof=roof,
        pitch=pitch,
        floors=n,
        eave=eave,
        foot=foundation,
        terrain=[round(v, 2) for v in y],
        estimated=estimated,
    )
    if basis:
        result['neighbours'] = basis
    if pattern:
        result.update(groupReference=pattern, checked='2026-12-17' if town=='borgata' else '2026-12-18')
    if view:
        result['groupReference' if view.group else 'photo'] = view.url
        result['checked'] = view.checked
        if view.landmark:
            result['landmark'] = view.landmark
    return result
