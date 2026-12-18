"""Gofree's dining lodge, BDTRE 001201/edifc/81.

The two front gables, little red return and long gallery are visible
from the forecourt in the tourism photograph. Follow the three roof
runs in AGEA 2024. Infer the less visible service walls uphill.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop
from alpine_parts import hearth, loggia, lantern, menu
from blender_mesh import STUCCO, dark, rock, glass, walnut, wood, tin
from gabled import Axis, rainpipe

red = STUCCO, 0xC15742
bay = STUCCO, 0xE3E5DF


def truss(p, x, z, half, ridge, slope, bottom):
    p.polygon(glass, [(x - half, bottom, z), (x + half, bottom, z), (x, ridge, z)])
    p.box(walnut, x, bottom, z + 0.06, half * 2.03, 0.21, 0.2)
    p.box(wood, x, (bottom + ridge) / 2, z + 0.09, 0.21, ridge - bottom, 0.19)
    for s in [-1, 1]:
        p.rod(walnut, (x, ridge, z + 0.11), (x + s * half, bottom, z + 0.11), 0.131, count=4)
        p.rod(
            wood,
            (x, bottom, z + 0.11),
            (x + s * half * 0.5, ridge - slope * half * 0.49, z + 0.11),
            0.105,
            count=4,
        )
        if p.close:
            for scale in (0.278, 0.73):
                h = ridge - bottom - slope * half * scale
                p.box(dark, x + s * half * scale, bottom + h / 2, z + 0.059, 0.061, h, 0.073)


def gofree(p):
    assert p.ref == '001201/edifc/81' and len(p.r) == 15
    axis = Axis(p, 14, 0)
    p.basement(top=-0.46, finish=rock)
    p.wall(p.r, -0.46, 4.941, p.paint, closed=True)
    # Back of the left wing extends across the upper drive.
    split = axis.world(-0.83, 0)
    axis.gables([8, 9, 10, 11, 12, 13, (p.r[14], split)], 4.941, 10.34, 0.597, bay, -7.13)
    axis.gables([(p.r[7], p.r[8])], 4.941, 10.34, 0.597, bay, -7.13)
    axis.gables([(split, p.r[0]), (p.r[3], p.r[4]), 4, 5, 6], 4.941, 9.257, 0.512, p.paint, 6.18)
    axis.gables([0, 1, 2], 4.941, 7.312, 0.417, red, 15.6)
    axis.roof(10.34, 0.597, 8.06, 1.74, -24.69, -7.13, beams=1.78)
    axis.roof(9.257, 0.512, 7.73, 1.71, -18.33, 6.18, beams=1.57)
    axis.roof(7.312, 0.417, 3.04, 1.51, -13.22, 15.6, beams=1.97)
    hearth(axis(), -8.33, 9.42, -13, 1.98, 0.52)
    hearth(axis(), 9.46, 7.33, -9.43, 1.96, 0.72)
    for i in (4, 8, 9, 12, 1):
        a, b = p.r[i], p.r[i + 1]
        for j in range(3 if i != 9 else 1):
            side = p.face(a, b, (j + 0.5) / (3 if i != 9 else 1))
            side.room(0, 3.17, 1.42, 1.36)
    p = axis()
    p.panel(bay, -7.17, 4.362, 0.041, 12.15, 4.32)
    p.panel(red, 15.6, 3.34, 0.032, 4.557, 4.43)
    p.room(15.63, 2.265, 2.19, 2, walnut, True, 3, out=0.073)
    p.panel(dark, 15.61, 0.24, 0.041, 4.06, 2.37)
    # Ticket counter to the left, long dining windows under the terrace.
    for x in (-12, -10.04, -6.72, -4.06):
        p.room(x, 0.515, 1.53, 1.18, walnut, True, 2)
    p.room(-8.439, -0.44, 1.195, 2.324, walnut, True)
    for x in (-1.05, 2.803, 6.665, 10.52):
        p.room(x, -0.846, 3.41, 2.53, walnut, True, 4)
        if p.close:
            p.box(wood, x, 0.48, 0.112, 3.431, 0.136, 0.142)
            p.box(wood, x, -0.151, 0.122, 3.421, 0.164, 0.201)
    for x in (-11.33, -7.177, -3.08):
        p.room(x, 2.44, 1.401, 2.382, walnut, True, 2, out=0.072)
    loggia(p, -7.169, 5.71, 8.53, 1.211, walnut, pattern='rail', boxes=3)
    truss(p, -7.127, 0.075, 5.243, 9.784, 0.597, 6.64)
    truss(p, 6.192, 0.077, 6.452, 9.062, 0.512, 5.76)
    for x in (1.59, 6.177, 10.753):
        p.room(x, 2.497, 4.165, 2.596, walnut, True, 4)
    loggia(p, 0, 2.367, 26.335, 1.43, tin, pattern='iron', slab=rock, boxes=7)
    p.box(rock, 0, 2.029, 0.721, 26.367, 0.398, 1.525)
    if p.close:
        menu(p, -9.358, 0.82, 0.24)
        lantern(p, -7.458, 1.537, 0.31)
        for x in (-11.43, -2.89):
            p.box(wood, x, 6.017, 1.117, 0.16, 2.761, 0.166)
        for x in (-11.88, -4, 3.899, 11.665):
            p.box(rock, x, 0.163, 1.343, 0.328, 3.569, 0.308)
        for x in (-13.15, -0.89, 13.26):
            rainpipe(axis(), [(x, 5.43, 1.17), (x, 5.283, 0.185), (x, -0.57, 0.185)])


workshop({'gofree': gofree})
