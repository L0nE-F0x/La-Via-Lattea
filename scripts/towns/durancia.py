"""Durancia in Montgenèvre. A curved spa above the snow front.

Build on IGN BATIMENT0000000351626304. The approach, two timber drums,
pool hall and decks follow SOHO's public photographs and IGN aerial.
Water levels and roof heights are inferred from the local terrain.
"""

from math import dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop, along, orient, pairs
from blender_mesh import GLASS, IRON, OAK, STONE, STUCCO, dark, rock, silver, snow, tin, white
from gabled import Axis

birch = OAK, 0xC6A17E
shadow = STUCCO, 0x865D43
frame = IRON, 0xBDCBD0
concrete = STONE, 0xE2DBCF
pool = STUCCO, 0x56C6D1, 0.28
slats = (0xD0AD8B, 0xC59B74, 0xD0A77F, 0xAE8562, 0xB88F6F)
glazing = GLASS, 0x477782, 0.157


def ribbon(p, path, lo, hi, n=1.5, gap=0.049):
    """Curtain wall anchored to each return of the measured arc."""
    for j, (a, b) in enumerate(pairs(path)):
        y0 = lo if isinstance(lo, (int, float)) else lo[j]
        span = dist(a, b)
        count = max(1, round(span / n))
        width = span / count
        p.face(a, b)
        p.panel(dark, 0, (hi + y0) / 2, 0.062, span, hi - y0)
        if not p.close:
            p.panel(glazing, 0, (hi + y0) / 2, 0.076, span - 0.07, hi - y0 - 0.137)
            continue
        for k in range(count):
            x = (k + 0.5) * width - span / 2
            p.panel(glazing, x, (hi + y0) / 2, 0.081, width - gap, hi - y0 - 0.121, 0.93 + 0.053 * (k % 3))
            p.box(frame, x - width * 0.5, (hi + y0) / 2, 0.122, gap, hi - y0, 0.168)
        p.box(silver, 0, hi - 0.069, 0.115, span, 0.138, 0.194)
        p.box(tin, 0, y0 + 0.082, 0.097, span, 0.164, 0.186)
        if hi - y0 > 3.6:
            p.box(frame, 0, hi - 1.539, 0.109, span, 0.058, 0.124)


def timber(p, path, lo, hi, step=0.194):
    p.wall(path, lo, hi, birch)
    if not p.close:
        return
    for a, b in pairs(path):
        p.face(a, b)
        length = dist(a, b)
        count = max(1, round(length / step))
        w = length / count
        for j in range(count):
            x = (j + 0.5) * w - length / 2
            mat = OAK, slats[(j * 11 + int(length * 13)) % len(slats)]
            p.panel(mat, x, (lo + hi) / 2, 0.021, w - 0.013, hi - lo)
            p.panel(shadow, x + w * 0.5, (lo + hi) / 2, 0.024, 0.014, hi - lo)


def spa(p):
    r = p.r
    # The low curved hall drops towards the outside pools on the west.
    p.basement(top=0.224, finish=concrete)
    p.slab(r, 0.215, 6.86, birch, snow)
    p.trim(r, 6.884, 0.255)
    timber(p, r[13:25], 0.226, 6.68)
    ribbon(p, r[24:31], [-0.641, 0.162, 0.774, 1.302, 1.965, 2.502], 5.594)
    timber(p, r[24:31], 5.623, 6.684)
    p.band(r[24:31], 5.506, 0.145, -0.011, 0.521, frame, cap=snow)
    ribbon(p, r[30:34], 3.817, 5.716)
    timber(p, r[33:35], 3.905, 6.66)
    # Two higher, rounded volumes. Use the survey returns for their shape.
    east = r[34:] + r[:1] + [(-12866.17, 3539.315)]
    west = r[:14] + [r[15], r[23], (-12866.73, 3541.926)]
    for path, level in ((east, 8.747), (west, 9.873)):
        p.slab(path, 6.849, level, white, snow)
        p.trim(path, level, 0.139)
    timber(p, r[34:43], 1.971, 8.71)
    timber(p, r[0:6], -0.084, 9.815)
    ribbon(p, r[5:7], -0.94, 8.74, 1.449)
    timber(p, r[6:14], -2.977, 9.765)
    ribbon(p, r[7:13], -2.728, -0.96, 1.16)
    ribbon(p, r[7:13], 0.172, 1.428, 1.129)
    ribbon(p, r[35:41], 1.556, 3.228)
    p.band(r[13:16], 3.355, 0.905, -0.11, 2.618, white, cap=snow)
    ribbon(p, r[14:16], -2.27, 3.31)
    # Portal on the uphill approach, glazed to the soffit.
    ribbon(p, [r[42], r[0]], -0.113, 8.449, 1.134)
    a = Axis(p, 42, 0)
    p = a()
    p.box(white, 0, 5.376, 0.209, 6.593, 0.847, 0.164)
    p.box(silver, 0, 8.6, 0.292, 6.647, 0.323, 0.559)
    p.box(rock, 0, -0.21, 0.394, 6.593, 0.375, 0.941)
    p.room(0, 0.014, 3.776, 3.304, frame, False, 4, out=0.205)
    if p.close:
        for s in (-1, 1):
            p.box(white, s * 3.186, 4.31, 0.179, 0.202, 8.631, 0.383)
            p.box(white, s * 1.88, 1.689, 0.293, 0.164, 3.438, 0.217)
            p.box(dark, s * 1.932, 5.364, 0.294, 0.124, 0.423, 0.178)
        lettering(p, 'DURANCIA', 0, 5.379, 0.304, 3.195, 0.475, tin)
    panels(p, r)
    for basin in p.detail['pools']:
        baths(p, basin)


def panels(p, r):
    # Narrow, stepped strips along the roof of the swimming hall.
    ink = IRON, 0x394360
    for a, b in pairs(r[24:31]):
        p.face(a, b)
        width = dist(a, b)
        for j in range(6):
            p.box(ink, 0, 6.997, -1.218 - 1.614 * j, width + 0.095, 0.082, 1.587)
            if p.close:
                for i in range(4):
                    p.box(silver, (i / 4 - 0.5) * width, 7.048, -1.218 - 1.614 * j, 0.037, 0.043, 1.582)


def baths(p, data):
    rim = orient(data['rim'])
    base, level = max(p.foot, data['floor'] - p.base), data['surface'] - p.base
    if deck := data.get('deck'):
        p.slab(deck, base, level - 0.053, concrete, white)
        p.band(deck, level - 0.382, 0.35, -0.089, 0.043, tin, closed=True, cap=snow)
    p.slab(rim, base, level, concrete, pool)
    p.band(rim, level - 0.28, 0.49, -0.178, 0.064, white, closed=True, cap=snow)
    p.band(rim, level - 0.259, 0.093, 0.032, 0.078, tin, closed=True)
    if p.close:
        a, b = min(pairs(rim, True), key=lambda pair: along(*pair)[0] - 0.37 * dist(*pair))
        width = dist(a, b)
        count = round(width / 1.648)
        p.face(a, b)
        for j in range(count + 1):
            u = width * (j / count - 0.5)
            p.box(frame, u, level + 0.679, 0.001, 0.055, 1.028, 0.055)
        p.box(frame, 0, level + 1.186, 0, width, 0.072, 0.07)
        for s in (-1, 1):
            x = s * 0.29
            p.rod(silver, (x, level, -0.783), (x, level + 0.67, -0.783), 0.033)
            p.rod(silver, (x, level + 0.67, -0.783), (x, level + 0.38, -0.194), 0.033)


workshop({'durancia': spa})
