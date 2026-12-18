"""The four churches around the old pass road.

IGN BD TOPO outlines, IGN orthophotography and the Montgenèvre municipal
heritage path identify the locations, colours, gables, belfry and fanal.
The timber work and the elevations between photographs are interpretations.
"""

from math import cos, sin, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop
from alpine_parts import lantern
from blender_mesh import GLASS, STUCCO, black, dark, rock, slate, snow, walnut, white, wood
from campanile import cornice, dial, gallery, granite, pointed
from chapel_parts import arch, cross, pietra, roundlight, timber_gate
from gabled import Axis, rainpipe

blue = STUCCO, 0x96B2EB
ocean = STUCCO, 0x628DCF
straw = STUCCO, 0xFFE59D
terracotta = STUCCO, 0xB5744E


def fanal(p, x, y, z):
    """Lamp on a cantilever. A landmark for travellers in bad visibility."""
    top = y + 1.89
    for u in (-0.24, 0.24):
        p.rod(dark, (x + u, y - 1.04, z), (x, top, z), 0.042)
    p.rod(dark, (x, top, z - 0.19), (x, top, z + 1.97), 0.056)
    p.rod(dark, (x, y + 0.433, z), (x, top, z + 1.21), 0.047)
    d = z + 1.83
    p.rod(dark, (x, top + 0.193, d), (x, top - 0.93, d), 0.028)
    h = top - 1.28
    p.rod((GLASS, 0xFFE391, 1), (x, h - 0.25, d), (x, h + 0.25, d), 0.257, 0.355, count=8)
    for base, r, t in ((h - 0.409, 0.068, 0.31), (h + 0.227, 0.425, 0.058)):
        p.rod(dark, (x, base, d), (x, base + 0.197, d), r, t, count=8)
    if p.close:
        for i in range(8):
            a = pi * i / 4
            p.rod(
                dark,
                (x + 0.27 * cos(a), h - 0.238, d + 0.27 * sin(a)),
                (x + 0.363 * cos(a), h + 0.248, d + 0.363 * sin(a)),
                0.019,
                count=5,
            )


def steeple(axis):
    x, z, r = 4.92, -7.612, 2.44
    p = axis(x, 0, z)
    p.box(granite, 0, 7.524, 0, 2 * r, 15.812, 2 * r)
    for i in range(4):
        wall = axis(x, 0, z, i * pi / 2)
        for y in [5.27, 9.3, 12.57]:
            wall.panel(black, 0, y, r + 0.019, 0.136, 0.924)
        if p.close:
            for j in range(14):
                for s in [-1, 1]:
                    wall.panel(cornice, s * (r - 0.137), 1.762 + j * 0.974, r + 0.016, 0.273, 0.253)
    for bottom in (15.42, 18.94):
        gallery(axis(x, 0, z), r, bottom, bottom + 3.52)
    for h in [15.47, 18.997, 22.467]:
        p.box(cornice, 0, h, 0, 2 * r + 0.184, 0.179, 2 * r + 0.184)
    p.box(rock, 0, 22.667, 0, 2 * r + 0.385, 0.24, 2 * r + 0.385, 0.035)
    p.box(snow, 0, 22.816, 0, 2 * r + 0.433, 0.092, 2 * r + 0.433)
    pointed(p, 0, 22.85, 0, 2.594, 5.557)
    cross(p, 0, 28.355, 0, 1.479, 0.079)
    for j in [-1, 1]:
        for k in [-1, 1]:
            pointed(p, j * 2.111, 22.857, k * 2.111, 0.439, 1.1, 4)
            if p.close:
                cross(p, j * 2.111, 23.945, k * 2.111, 0.57, 0.036)
    dial(axis(x, 0, z, pi / 2), 0, 16.488, r + 0.072, 0.841)
    fanal(axis(x, 0, z), -1.942, 23.11, r + 0.056)


def maurice(p):
    assert p.ref == 'BATIMENT0000000315090587'
    axis = Axis(p, 1, 2)
    p.basement(top=1.096, finish=granite)
    p.wall(p.r[2:] + p.r[:2], 1.096, 7.87, p.paint)
    ridge = 11.794
    # Stone east and west ends. A lower slope covers the sacristy.
    front = axis.world(2.8)
    p.wall(p.r[1:3], 1.095, 7.87, granite)
    axis.gables([0, (p.r[1], front), 6, 7, 8], 7.87, ridge, 0.56, granite, -2.78)
    axis.roof(ridge, 0.56, 6.08, 0.919, -25.257, -2.78, beams=1.287)
    for a, b in [(front, p.r[2]), (p.r[2], p.r[3]), (p.r[3], p.r[4]), (p.r[4], p.r[5]), (p.r[5], p.r[6])]:
        x, z = axis.local(a)
        u, v = axis.local(b)
        axis().polygon(
            granite, [(x, 7.87, z), (u, 7.87, v), (u, 9.87 - 0.249 * u, v), (x, 9.87 - 0.249 * x, z)]
        )
    p = axis()
    p.polygon(
        slate, [(2.5, 9.262, 0.655), (8.063, 7.883, 0.655), (8.063, 7.883, -14.845), (2.5, 9.262, -14.845)]
    )
    p.polygon(
        snow, [(2.5, 9.429, 0.655), (8.063, 8.05, 0.655), (8.063, 8.05, -14.845), (2.5, 9.429, -14.845)]
    )
    p.box(walnut, 8.063, 7.841, -5.56, 0.196, 0.312, 12.416)
    for x in (-4.929, 0.471):
        roundlight(p, x, 2.127, 1.228, 3.397, z=0.093)
    for x in [-6.937, 2.56, 7.173]:
        rainpipe(axis(), [(x, 7.822, 0.546), (x, 7.062, 0.181), (x, 0.521, 0.181)])
    for j in range(3):
        wall = p.face(p.r[8], p.r[0], (j + 0.5) / 3)
        roundlight(wall, 0, 4.468, 1.528, 6.027)
    door = p.face(p.r[6], p.r[7], 0.51)
    roundlight(door, 0, 0.433, 2.229, 3.09)
    timber_gate(door, 0, 0.451, 0.094, 1.86, 2.54)
    lantern(door, 1.712, 2.78, 0.16)
    steeple(axis)


def chapel(axis, half, back, ridge, pitch, base, paint):
    p = axis.p
    low = ridge - half * pitch - 0.18
    p.basement(top=base, finish=paint)
    p.wall(p.r, base, low, p.paint, closed=True)
    axis.gables(range(len(p.r)), low, ridge, pitch, p.paint)
    axis.roof(ridge, pitch, half, 0.571, back, beams=1.23)
    cross(axis(), 0, ridge + 0.163, 0.283, 0.968, 0.061)
    return axis()


def douleurs(p):
    # The blue facade is on Rue de la Chapelle, facing uphill.
    axis = Axis(p, 0, 1)
    p = chapel(axis, 2.706, -7.468, 5.59, 0.66, 1.135, terracotta)
    p.polygon(
        blue,
        [
            (-2.11, 1.117, 0.036),
            (2.11, 1.117, 0.036),
            (2.11, 4.025, 0.036),
            (0, 5.383, 0.036),
            (-2.11, 4.025, 0.036),
        ],
    )
    p.panel(blue, 0, 0.759, 0.039, 1.191, 0.745)
    p.box(rock, 0, 0.523, 0.155, 1.332, 0.167, 0.445)
    roundlight(p, 0, 0.568, 1.038, 2.77, 0.053)
    p.panel(wood, 0, 1.694, 0.136, 1.031, 2.22)
    p.polygon(
        straw, [(0.556 * cos(i * pi / 20), 2.746 + 0.556 * sin(i * pi / 20), 0.168) for i in range(21)]
    )
    if p.close:
        for j in range(10):
            a = (j + 0.5) * pi / 10
            p.rod(
                terracotta, (0, 2.747, 0.182), (0.543 * cos(a), 2.747 + 0.543 * sin(a), 0.18), 0.014, count=4
            )
        for j in range(-3, 4):
            p.panel(walnut, j * 0.137, 1.673, 0.144, 0.011, 2.172)
        for s in (-1, 1):
            p.rod(dark, (s * 0.26, 1.874, 0.126), (s * 0.26, 1.874, 0.199), 0.049, count=5)
            for j in range(6):
                x = s * (0.188 + j * 0.323)
                p.box(straw, x, 5.207 - abs(x) * 0.626, 0.041, 0.117, 0.179, 0.097)
        p.panel(white, 1.372, 2.525, 0.048, 0.306, 0.242)
    for a, b in [(1, 2), (3, 0)]:
        wall = p.face(p.r[a], p.r[b], 0.473)
        wall.room(0, 1.431, 0.721, 1.421, rock, panes=1, out=0.087)


def sainteanne(p):
    axis = Axis(p, 3, 0)
    p = chapel(axis, 3.187, -6.35, 5.008, 0.519, 0.455, rock)
    p.panel(blue, 0, 1.351, 0.032, 4.422, 1.799)
    p.polygon(blue, [(2.132 * cos(j * pi / 20), 2.244 + 2.132 * sin(j * pi / 20), 0.046) for j in range(21)])
    arch(p, 0, 2.244, 0.071, 1.875, 0.294, ocean, 21)
    for s in [-1, 1]:
        p.box(white, s * 2.042, 1.281, 0.079, 0.316, 1.762, 0.071)
        p.box(pietra, s * 2.042, 2.19, 0.105, 0.431, 0.103, 0.119)
        p.box(white, s * 0.597, 1.378, 0.063, 0.217, 2.572, 0.061)
    arch(p, 0, 2.659, 0.082, 0.484, 0.169, white, 18)
    p.rod(white, (0, 2.681, 0.069), (0, 2.681, 0.115), 0.523, count=20)
    p.rod(rock, (0, 2.792, 0.109), (0, 2.792, 0.128), 0.237, count=18)
    p.room(0, -0.059, 1.022, 2.511, dark, False, panes=1, out=0.111)
    p.box(rock, 0, 0.003, 0.104, 1.455, 0.142, 0.388)
    if p.close:
        for j in range(7):
            p.box(dark, (j - 3) * 0.121, 1.226, 0.175, 0.017, 2.176, 0.023)
        for j in range(17):
            a = (j + 0.5) * pi / 17
            p.rod(
                straw,
                (2.012 * cos(a), 2.24 + 2.012 * sin(a), 0.073),
                (2.012 * cos(a), 2.24 + 2.012 * sin(a), 0.084),
                0.053,
                count=6,
            )


def saintroch(p):
    axis = Axis(p, 9, 0)
    p = chapel(axis, 3.016, -8.562, 5.527, 0.564, 0.272, rock)
    roundlight(p, 0, -0.142, 1.476, 1.987)
    timber_gate(p, 0, -0.146, 0.058, 1.322, 2.066)
    cross(p, 0, 2.932, 0.104, 0.938, 0.052)
    for s in (-1, 1):
        p.rod(walnut, (0, 2.958, 0.169), (s * 0.977, 2.467, 0.169), 0.093, count=4)
        p.polygon(
            slate, [(0, 2.998, 0), (0, 2.998, 0.408), (s * 1.035, 2.46, 0.409), (s * 1.035, 2.46, 0)][::s]
        )
        p.rod(black, (s * 0.304, 1.303, 0.205), (s * 0.304, 1.303, 0.22), 0.097, count=10)
    p.panel(dark, 1.387, 1.863, 0.053, 0.283, 0.207)
    for s in (-1, 1):
        rainpipe(axis(), [(s * 2.687, 3.561, 0.075), (s * 1.824, 3.361, 0.098), (s * 1.824, -0.166, 0.098)])


workshop({'maurice': maurice, 'sainteanne': sainteanne, 'saintroch': saintroch, 'douleurs': douleurs})
