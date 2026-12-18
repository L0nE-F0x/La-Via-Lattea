"""Santa Maria Assunta, La Ruà. BDTRE 001201/edifc/1167.

The church, transept, sacristy and attached parish house share the polygon.
The official Comune di Pragelato image and description identify the front,
three stages of the tower, lime render, Luserna plinth and painted quoins.
Depths, back, heights and the smaller parish windows are interpretations.
"""

from math import cos, pi, sin
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from blender_mesh import STUCCO, black, brass, dark, rock, snow, walnut
from campanile import ash, bells, chain, dial, rose
from chapel_parts import arch, cross, roundlight, timber_gate
from gabled import Axis, hipped, rainpipe

grey = STUCCO, 0xB7B6B1
plinth = STUCCO, 0x929395


def tower(axis):
    x, z, d, level = -7.10, -2.18, 3.24, 12.75
    p = axis(x, 0, z)
    p.box(p.paint, 0, (level + p.foot) / 2, 0, d, level - p.foot, d)
    p.box(grey, 0, 8.01, 0, d + 0.18, 0.19, d + 0.18, 0.032)
    for i in range(4):
        axis(x, 0, z, pi / 2 * i)
        for side in (-1, 1):
            chain(p, side * d / 2, -0.66, 12.74, stone=grey, z=d / 2)
        if i in (0, 3):
            for y in (4.66, 9.69):
                p.panel(black, 0, y, d / 2 + 0.021, 0.62, 1.04)
                p.box(rock, 0, y - 0.542, d / 2 + 0.036, 0.8, 0.079, 0.178)
                if p.close:
                    for j in range(-2, 3):
                        p.box(walnut, j * 0.11, y, d / 2 + 0.049, 0.024, 1.03, 0.033)
                        p.box(dark, 0, y + j * 0.18, d / 2 + 0.05, 0.62, 0.022, 0.023)
            dial(p, 0, 11.43, d / 2, 0.69)
    cap = bells(axis, x, z, level, d, p.paint, grey, 0.193)
    hipped(p, 0, 0, d + 0.69, d + 0.69, cap, 0.23)
    cross(p, 0, cap + 0.47, 0, 1.16, 0.039)
    if p.close:
        arch(p, 0, cap + 1.28, 0.028, 0.196, 0.027, dark, 18, 2 * pi)


def facade(axis):
    p = axis()
    sill = -1.51
    p.box(plinth, 0, -1.255, 0.014, 12.07, 0.962, 0.06)
    for side in (-1, 1):
        chain(p, side * 6.02, -0.81, 8.23)
        p.rod(grey, (0, 10.85, 0.093), (side * 6.121, 8.04, 0.093), 0.156, count=5)
    rose(p, 0, 5.39, 0, 0.937)
    lettering(p, 'D.O.M.', 0, 7.68, 0.034, 1.45, 0.31, (STUCCO, 0x955738))
    cross(p, 0, 11.1, 0, 1.19, 0.062)
    if p.close:
        arch(p, 0, 11.93, 0.04, 0.215, 0.032, dark, 18, 2 * pi)
    # The shallow projecting narthex has a timber door and a recessed
    # arched fanlight. Keep the projection inside the approach allowance.
    p.box(p.paint, 0, 0.003, 0.298, 4.25, 3.81, 0.61)
    p.polygon(p.paint, [(-2.126, 1.88, 0.604), (2.126, 1.88, 0.604), (0, 2.68, 0.604)])
    axis.roof(2.834, 0.341, 2.46, 0.856, -0.06)
    p = axis()
    roundlight(p, 0, sill, 2.71, 0.13, 0.617, False)
    timber_gate(p, 0, sill, 0.692, 2.62, 1.64)
    for side in (-1, 1):
        p.box(ash, side * 1.81, -1.261, 0.367, 0.68, 0.674, 0.62)
        if p.close:
            p.box(walnut, side * 1.825, -0.344, 0.652, 0.46, 0.69, 0.102)
            p.panel(snow, side * 1.825, -0.344, 0.712, 0.368, 0.573)
            for k in range(5):
                p.panel(black, side * 1.825, -0.233 - k * 0.043, 0.723, 0.248, 0.012)
    if p.close:
        # Comet above the entrance.
        for j in range(5):
            a = 2 * pi * j / 5
            p.rod(
                brass,
                (-0.48, 3.56, 0.086),
                (-0.48 + 0.44 * sin(a), 3.56 + 0.44 * cos(a), 0.086),
                0.022,
                count=5,
            )
        for y in (3.51, 3.74):
            p.rod(brass, (-0.31, 3.56, 0.088), (1.49, y, 0.088), 0.023, count=5)


def assunta(p):
    assert p.ref == '001201/edifc/1167' and len(p.r) == 33
    nave = Axis(p, 1, 2)
    # Reuse the full measured perimeter at ground level. Split the rising
    # walls at the transept and above the two subsidiary lean-tos.
    p.slab(p.r, p.foot, 5.73, p.paint, snow)
    p.basement(top=-0.86)
    ridge = 11.04
    main = p.r[0:4] + [nave.world(6.05, -21.8), p.r[22], nave.world(-6.02, -31.6), p.r[27], p.r[28]]
    nave.gables(list(zip(main, main[1:] + main[:1])), 5.71, ridge, 0.46, p.paint)
    nave.roof(ridge, 0.46, 6.61, 0.406, -32.52, timber=grey)
    for j in (23, 24, 25, 27):
        # Narrow windows on the unbuilt flank.
        if j == 27:
            for t in (0.22, 0.76):
                p.face(p.r[j], p.r[j + 1], t)
                roundlight(p, 0, 2.74, 1.42, 5.28)
        else:
            p.face(p.r[j], p.r[j + 1])
            p.room(0, 1.92, 1.02, 1.53)
    nave()
    hipped(p, -8.24, -26.85, 6.18, 11.18, 5.76, 0.36)
    hipped(p, -6.63, -18.98, 2.84, 6.48, 5.76, 0.3)
    hipped(p, 8.1, -2.586, 4.33, 4.06, 5.76, 0.35)
    # North-east parish house, with the jog of the lane retained.
    presbytery = [nave.world(5.74, -3.84)] + p.r[6:20] + [nave.world(5.74, -20.18)]
    p.slab(presbytery, 5.72, 7.56, (STUCCO, 0xE0D9C8))
    nave()
    hipped(p, 10.34, -11.96, 10.58, 17.56, 7.58, 0.39)
    for j in (12, 15, 17):
        for t in (0.24, 0.76):
            p.face(p.r[j], p.r[j + 1], t)
            for y in (1.54, 4.87):
                p.room(0, y, 1.12, 1.61, walnut)
    p.face(p.r[27], p.r[28], 0.11)
    rainpipe(p, [(0, 7.71, 0.898), (0, 7.13, 0.205), (0, -0.51, 0.205)])
    facade(nave)
    tower(nave)


workshop({'assunta': assunta})
