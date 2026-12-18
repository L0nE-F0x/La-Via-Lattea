"""Albergo Passet, Granges. BDTRE 001201/edifc/175.

Via Nazionale follows the long edge. The balcony and terrace face the
cross street to the south. The operator's entry and terrace photographs
and AGEA 2024 identify these two elevations. The back is inferred.
"""

from math import pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from alpine_parts import banners, hearth, lantern, loggia, planter, traced_panel
from blender_mesh import OAK, STONE, STUCCO, brass, dark, rock, snow, walnut, white
from chapel_parts import arch, roundlight
from gabled import Axis, rainpipe

oak = OAK, 0x533227
pine = STUCCO, 0x174236
chalk = STUCCO, 0xFFEAC1
masonry = STONE, 0xB8B4A9


def casement(p, x, base, door=False, out=0, lit=False):
    sill, high = (base + 0.05, 2.12) if door else (base + 0.79, 1.44)
    p.room(x, sill, 1.02, high, oak, lit, out=out)
    if p.close:
        for edge in [-0.557, 0.557]:
            p.box(oak, x + edge, sill + high * 0.49, out + 0.042, 0.097, high + 0.113, 0.086)
        p.box(oak, x, sill + high, out + 0.046, 1.285, 0.136, 0.111)
        if not door:
            p.box(oak, x, sill, out + 0.097, 1.214, 0.098, 0.22)
            p.box(snow, x, sill + 0.064, out + 0.155, 1.17, 0.045, 0.131)


def entrance(axis, name):
    p = axis(y=0.74)
    roundlight(p, 0, 0.09, 1.92, 1.92, divided=False)
    arch(p, 0, 1.92, 0.105, 1.063, 0.161, oak)
    if p.close:
        p.room(0, 0.09, 1.7, 1.806, oak, True, 3, 0.077)
        for u in (-1, 1):
            p.box(oak, u * 0.983, 1.012, 0.089, 0.159, 1.928, 0.162)
            p.box(rock, u * 0.982, 0.357, 0.133, 0.228, 0.704, 0.24)
            lantern(p, 1.51 * u, 2.42, 0.056, 0.7)
        p.box(rock, 0, 0.012, 0.174, 2.13, 0.16, 0.389)
        p.panel(pine, -1.684, 1.497, 0.151, 0.58, 0.846)
        lettering(p, name, -1.684, 1.566, 0.158, 0.496, 0.091, chalk)
        p.panel(white, 1.3, 1.92, 0.098, 0.237, 0.142)
        lettering(p, '121', 1.3, 1.923, 0.107, 0.206, 0.094, dark)
    traced_panel(p, 'ALBERGO RISTORANTE', 0, 3.451, 0.132, 2.985, 0.395, pine, chalk, 0.465)
    traced_panel(p, name, 0, 3.202, 0.138, 1.28, 0.202, brass, dark, 0.097)
    for col in range(-4, 5):
        x = col * 3.29
        if col:
            casement(p, x, 0, lit=abs(col) <= 2)
        casement(p, x, 3.15, lit=col % 3 == 1)
        if p.close and abs(col) < 3:
            planter(p, x, 3.89, 0.21, 1.09, oak)
    for x in [-14.47, -7.42, 7.82, 14.56]:
        rainpipe(axis(), [(x, 8.01, 0.57), (x, 7.63, 0.129), (x, 0.91, 0.129)])


def terrace(axis, name):
    p = axis()
    for x in (-4.03, 0, 4.03):
        casement(p, x, 0.82, x == 0, lit=True)
        casement(p, x, 3.91, True, lit=x == 0)
    casement(p, 0, 6.99, True)
    loggia(p, 0, 0.78, 10.76, 1.52, oak, pattern='iron', slab=rock, boxes=4)
    loggia(p, 0, 3.88, 11.07, 0.946, oak, pattern='iron', boxes=3)
    loggia(p, 0, 7.022, 2.17, 0.63, oak, pattern='iron', boxes=1)
    if p.close:
        for x in (-4.13, -1.45, 1.45, 4.13):
            p.box(rock, x, (p.foot + 0.63) / 2, 1.18, 0.28, 0.63 - p.foot, 0.3)
        for x in (-5.32, -2.15, 2.15, 5.32):
            y = 10.28 - abs(x) * 0.39
            p.box(oak, x, (y + 3.85) / 2, 0.822, 0.095, y - 3.85, 0.095)
        banners(p, -4.42, 4.177, 1.087, ['it'], size=1.01)
        banners(p, 1.98, 4.177, 1.087, ['gold', 'blue'], spacing=3.885, size=0.98)
        p.box(pine, -1.599, 4.454, 1.019, 2.38, 0.812, 0.076)
        lettering(p, 'ALBERGO', -1.599, 4.62, 1.065, 1.67, 0.207, chalk)
        lettering(p, name, -1.599, 4.282, 1.065, 2.03, 0.293, chalk)
        for u in (-3.77, 3.77):
            traced_panel(p, '', u, 7.5, 0.084, 1.64, 0.211, oak, chalk, 0.316)
            p.panel(walnut, u, 7.155, 0.11, 1.57, 0.157)


def passet(p):
    assert p.ref == '001201/edifc/175' and len(p.r) == 11
    name = p.signs['stay']
    p.basement(top=2.5, finish=masonry)
    p.wall(p.r, 2.5, 7.32, p.paint, closed=True)
    axis = Axis(p, 10, 0, pi / 2)
    ridge = p.eave + 6.11 * 0.39
    axis.gables(range(7), 7.32, ridge, 0.39, p.paint, centre=6.11)
    axis.gables([7, 8, 9], 7.32, 9.401, 0.39, p.paint, centre=3.527)
    axis.gables([10], 7.32, ridge, 0.39, p.paint, centre=6.11)
    axis.roof(ridge, 0.39, 7.26, 15.997, -7.968, 6.11, timber=oak, beams=1.38)
    axis.roof(9.401, 0.39, 4.17, -6.11, -15.49, 3.527, timber=oak, beams=1.45)
    hearth(axis(), 10.58, ridge - 1.8, 2.83, 1.877, 0.6)
    hearth(axis(), 1.55, ridge - 1.87, -4.87, 2.06, 0.68)
    for a, b, columns in ((4, 5, 5), (7, 8, 2), (8, 10, 2)):
        for j in range(columns):
            wall = p.face(p.r[a], p.r[b], (j + 0.5) / columns)
            for base in (0.77, 3.871):
                casement(wall, 0, base)
    entrance(Axis(p, 10, 0), name)
    terrace(Axis(p, 0, 2), name)


workshop({'passethotel': passet})
