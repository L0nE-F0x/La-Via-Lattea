"""Street hardware, cut stone and monuments at the passes in metres.

The disk spire at the roundabout and the stone drinking fountain near the
church have separate OSM positions and photo references in furnish.py.
All dimensions, colours and profiles are visual estimates. Leave inscriptions
blank rather than generate a text or reproduce a sculptor's work.

blender -b -t 6 --python-exit-code 1 -P scripts/towns/arredo.py
python scripts/towns/pack.py arredo
"""

import itertools
import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from blender_mesh import (
    CLOTH,
    GLASS,
    IRON,
    Part,
    black,
    brass,
    dark,
    export,
    reset,
    rock,
    silver,
    snow,
    steel,
    tin,
    white,
)

# Finish 12 is honed stone with fine speckling instead of wall joints.
STONE = 12
ice = (GLASS, 0x7B9C9E, 0.04)
nickel = (IRON, 0x88999C)
plinth = (STONE, 0xA89F94)
light_granite = (STONE, 0xD4D0C7)
marble = (STONE, 0x626C70)
brushed = (IRON, 0xB3B8B6)
traffic = (IRON, 0x234972)
yellow = (IRON, 0xF3AE3A)
green = (IRON, 0x33806A)
red = (IRON, 0x96352B)
lamp = (IRON, 0xFFE7AC, 0.94)
copper = (IRON, 0x37615F)


def turned(m, profile, material, n=24, x=0, z=0, close=True):
    # Lathe around y, with the last station returning to the axis
    # at the rim of an open basin. No backfaces inside the basin.
    levels = [
        [(x + r * sin(i * 2 * pi / n), h, z + r * cos(i * 2 * pi / n)) for i in range(n)]
        for h, r in profile
    ]
    m.rings(material, levels, close)


def napoleon():
    # The rebuilt Montgenèvre marker has a flat cap, a subtle taper,
    # dressed stone joints and inset tablets visible above the snow.
    m = Part('Napoleon')
    for y, w, h, finish in [
        (-0.617,3.37,1.647,rock),(0.29,3.24,0.214,plinth),(0.467,3.051,0.159,light_granite),
        (1.211,2.876,1.358,light_granite),(1.945,3.117,0.16,rock),(2.067,3.125,0.112,snow)
    ]:
        m.box(finish,0,y,0,w,h,w,0.035)
    for j in range(4):
        m.at(yaw=pi*j/2)
        m.box(brass,0,1.215,1.437,2.318,1.009,0.037)
        m.box(marble,0,1.217,1.461,2.212,0.937,0.035)
    m.at()
    def corners(t, margin=0):
        r = 1.08 - t*0.449 - margin
        return [(x*r,2.093+12.428*t,z*r) for x,z in ((-1,1),(1,1),(1,-1),(-1,-1))]
    for j in range(21):
        m.rings(light_granite if j%4 else (STONE,0xCDC8BD), [
            corners(j/21,0.017),corners((j+0.035)/21),corners((j+0.98)/21),corners((j+1)/21,0.017)
        ])
    m.box(snow,0,14.572,0,1.238,0.143,1.238,0.049)
    m.finish()


def ornament():
    m = Part("Fontana")
    turned(
        m,
        [(-2.45, 3.69), (0.28, 3.69), (0.44, 3.81), (0.56, 3.81), (0.61, 3.73), (0.61, 3.51), (0.37, 3.51)],
        plinth,
        56,
    )
    turned(m, [(0.37, 3.5), (0.465, 3.51)], ice, 56)
    turned(
        m,
        [(0.465, 3.71), (0.55, 3.831), (0.593, 3.798), (0.626, 3.75), (0.62, 3.505)],
        snow,
        56,
        close=False,
    )
    turned(m, [(0.43, 2.82), (0.54, 2.78), (1.84, 1.71), (1.93, 1.66)], light_granite, 40)
    turned(m, [(1.89, 1.69), (1.96, 1.74), (2.10, 1.74), (2.17, 1.65)], marble, 40)
    for j in range(24):
        m.at(yaw=j * 2 * pi / 24)
        m.rod(rock, (0, 0.47, 2.846), (0, 1.88, 1.705), 0.035, count=6)
        m.rod(silver, (0, 1.48, 2.05), (0, 1.5, 2.18), 0.045, count=6)
    m.at()
    turned(m, [(2.1, 1.27), (2.57, 1.14), (14.68, 0.035), (14.76, 0.013)], dark, 32)
    turned(m, [(14.45, 0.115), (14.88, 0.02)], copper, 10)
    m.finish()
    # Fifty-seven instances on one spindle. One mesh instead of a
    # separate baked vertex for each bevel on each disk.
    m = Part("Anello")
    turned(m, [(0, 0.67), (0.038, 1), (0.068, 1), (0.082, 0.68)], (IRON, 0x203D40), 32, close=False)
    m.finish()
    m = Part("Spira")
    turned(m, [(-2.4, 3.71), (0.59, 3.81), (0.6, 2.76), (1.98, 1.68)], light_granite, 20)
    turned(m, [(1.93, 1.64), (2.15, 1.68), (14.88, 0.02)], (IRON, 0x203D40), 16)
    m.finish()
    m = Part("Obelisco")
    for mat, y, w, d, h in [
        (rock, -1, 2.74, 2.75, 2.12),
        (light_granite, 0.15, 2.61, 2.67, 0.11),
        (marble, 0.64, 1.88, 1.55, 1),
        (nickel, 1.17, 1.91, 1.58, 0.083),
        (marble, 1.37, 1.44, 1.33, 0.37),
        (rock, 1.58, 1.47, 1.37, 0.06),
    ]:
        m.box(mat, 0, y, -0.36, w, h, d, 0.028)

    def section(y, w):
        return [(x * w, y, z * w - 0.36) for x, z in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]

    m.rings(marble, [section(1.6, 0.563), section(4.36, 0.453), section(4.72, 0.017)])
    for h, w in [(1.89, 1.103), (2.70, 1.04), (3.51, 0.97), (4.34, 0.909)]:
        m.box((STONE, 0x899696), 0, h, -0.36, w, 0.012, w)
    m.at(0, 2.68, 0.167, tilt=-0.04)
    m.box(light_granite, 0, 0, 0, 0.706, 1.18, 0.066, 0.024)
    for x in [-0.285, 0.285]:
        for y in [-0.51, 0.51]:
            m.rod(brass, (x, y, 0.032), (x, y, 0.058), 0.022, count=6)
    m.at()
    m.box(brass, 0, 1.727, 0.22, 0.78, 0.188, 0.05, 0.011)
    m.box(black, 0, 1.727, 0.252, 0.706, 0.125, 0.021)
    m.box(light_granite, 0, 0.356, 0.762, 1.04, 0.42, 0.738, 0.023)
    for x in (-0.529, 0.529):
        m.box(light_granite, x, 0.602, 0.78, 0.128, 0.134, 0.76, 0.014)
    for z in (0.464, 1.137):
        m.box(light_granite, 0, 0.6, z, 1.14, 0.127, 0.128, 0.015)
    m.box(ice, 0, 0.586, 0.79, 0.95, 0.06, 0.562)
    m.rod(silver, (0, 0.888, 0.399), (0, 0.888, 0.53), 0.112, count=16)
    m.rod(brass, (0, 0.888, 0.507), (0, 0.888, 0.775), 0.031)
    m.rod(brass, (0, 0.906, 0.775), (0, 0.812, 0.775), 0.033)
    m.finish()


def lights():
    m = Part("Lampione")
    turned(
        m,
        [(-0.55, 0.14), (0.12, 0.137), (0.15, 0.11), (0.55, 0.101), (0.61, 0.077), (5.79, 0.045)],
        steel,
        10,
    )
    for y, r in [(0.135, 0.138), (0.539, 0.106), (4.61, 0.074), (5.79, 0.059)]:
        turned(m, [(y - 0.036, r), (y + 0.026, r)], silver, 10)
    # Curved runners carrying two recessed oval lights on one side of
    # the upright, with a thin stainless handrail on each flank.
    for x in [-0.158, 0.158]:
        points = [
            (x, 4.645, -0.38),
            (x, 4.628, 0.18),
            (x, 4.694, 0.61),
            (x, 4.872, 1.06),
            (x, 5.116, 1.47),
            (x, 5.45, 1.71),
        ]
        for a, b in itertools.pairwise(points):
            m.rod(steel, a, b, 0.028, count=7)
        m.rod(brushed, (x, 4.653, 0.032), (0, 4.588, 0.032), 0.039)
    for h, z, angle in [(4.67, 0.363, -0.13), (4.873, 1.029, -0.495)]:
        m.at(0, h, z, tilt=angle)
        turned(m, [(-0.079, 0.142), (-0.023, 0.237), (0.044, 0.237), (0.097, 0.132)], tin, 10)
        turned(m, [(-0.117, 0.065), (-0.089, 0.168), (-0.068, 0.184)], lamp, 10)
    m.finish()


def water():
    # Eight carved faces, a small central pier with two draw-off spouts
    # and snow sitting on the rim. No contemporary inscriptions.
    m=Part('Ottagono')
    turned(m,[(-0.84,1.094),(0.073,1.094),(0.138,1.058),(0.61,1.058),(0.652,1.111),
              (0.723,1.111),(0.743,1.096),(0.743,0.92),(0.571,0.92)],marble,8)
    turned(m,[(0.566,0.924),(0.606,0.924)],ice,8)
    turned(m,[(0.742,1.09),(0.779,1.098),(0.788,0.976),(0.732,0.942)],snow,8,close=False)
    turned(m,[(0.532,0.219),(0.673,0.211),(0.72,0.186),(1.469,0.186),(1.499,0.229),
              (1.608,0.229),(1.845,0.032)],light_granite,8)
    turned(m,[(1.575,0.231),(1.625,0.232),(1.894,0.027)],snow,8)
    for a in range(8):
        m.at(yaw=(a+0.5)*pi/4)
        for x in (-0.214,0.214):
            for j in range(7):
                def side(i):
                    return (x+0.159*cos(i*pi/7),0.405+0.159*sin(i*pi/7),0.977)
                m.rod(plinth,side(j),side(j+1),0.02,count=5)
            for t in (-1,1):
                m.box(plinth,x+t*0.159,0.274,0.977,0.038,0.257,0.031)
        if not a%4:
            m.rod(tin,(0,1.102,0.163),(0,1.078,0.642),0.037)
            m.rod(brass,(0,1.092,0.642),(0,1.015,0.642),0.041)
    m.finish()

    m = Part("Acqua")
    m.box(rock, 0, 0.035, 0, 1.06, 0.425, 0.804, 0.042)
    m.box(marble, 0, 0.76, -0.224, 0.322, 1.165, 0.305, 0.055)
    m.box(light_granite, 0, 1.348, -0.224, 0.404, 0.081, 0.374, 0.021)
    m.box(snow, 0, 1.397, -0.228, 0.352, 0.028, 0.314, 0.011)
    for z in [-0.116, 0.345]:
        m.box(plinth, 0, 0.352, z, 1.01, 0.245, 0.12, 0.019)
    for x in [-0.452, 0.452]:
        m.box(plinth, x, 0.352, 0.118, 0.108, 0.245, 0.375, 0.019)
    m.box(ice, 0, 0.353, 0.118, 0.79, 0.131, 0.353)
    m.rod(silver, (0, 1.012, -0.076), (0, 1.012, 0.02), 0.082, count=12)
    m.rod(brass, (0, 1.012, 0.012), (0, 1.012, 0.198), 0.038)
    m.rod(brass, (0, 1.026, 0.198), (0, 0.93, 0.198), 0.041)
    m.finish()
    m = Part("Getto")
    turned(
        m,
        [
            (-0.6, 0.38),
            (0.16, 0.38),
            (0.31, 0.21),
            (0.63, 0.14),
            (0.68, 0.38),
            (0.78, 0.52),
            (0.88, 0.52),
            (0.88, 0.43),
            (0.76, 0.41),
        ],
        light_granite,
    )
    turned(m, [(0.78, 0.43), (0.817, 0.447)], ice)
    turned(m, [(0.81, 0.09), (1.24, 0.067), (1.36, 0.093), (1.47, 0.013)], marble, 12)
    for a in range(3):
        m.at(yaw=a * 2 * pi / 3)
        m.rod(brass, (0, 1.16, 0), (0, 1.115, 0.245), 0.033)
    m.finish()


def signs():
    m = Part("Fermata")
    turned(m, [(-0.61, 0.133), (0.11, 0.133), (0.182, 0.092), (0.186, 0.044), (3.18, 0.044)], silver, 10)
    for sign in [0, pi]:
        m.at(yaw=sign)
        m.box(traffic, 0, 2.786, 0.042, 0.648, 0.738, 0.098, 0.019)
        m.box(white, 0, 2.812, 0.094, 0.562, 0.515, 0.016)
        m.box(traffic, 0, 2.848, 0.109, 0.289, 0.327, 0.017, 0.008)
        m.box(white, 0, 2.88, 0.121, 0.213, 0.128, 0.012)
        for x in [-0.089, 0.089]:
            m.rod(yellow, (x, 2.757, 0.115), (x, 2.757, 0.131), 0.019)
            m.box(dark, x, 2.67, 0.11, 0.044, 0.059, 0.015)
        m.box(tin, 0, 1.539, 0.078, 0.44, 0.643, 0.051, 0.017)
        m.box(white, 0, 1.539, 0.105, 0.39, 0.593, 0.009)
        for x in [-0.087, 0.087]:
            m.box(traffic, x, 1.74, 0.112, 0.15, 0.055, 0.009)
            for i in range(5):
                m.box(silver, x, 1.663 - i * 0.066, 0.112, 0.145, 0.021, 0.008)
    m.finish()
    m = Part("Presa")
    m.box(dark, 0, 0.02, 0, 0.56, 0.291, 0.445, 0.054)
    m.box(green, 0, 0.806, 0, 0.46, 1.474, 0.396, 0.065)
    m.box(white, 0, 1.02, 0.085, 0.395, 1.104, 0.283, 0.051)
    m.box(tin, 0, 1.253, 0.232, 0.3, 0.409, 0.024, 0.01)
    m.box((GLASS, 0x233C4B, 0.37), 0, 1.312, 0.248, 0.247, 0.131, 0.015)
    m.box((IRON, 0x58D6AC, 0.55), 0, 1.153, 0.248, 0.17, 0.023, 0.015)
    m.rod(dark, (0, 0.79, 0.201), (0, 0.79, 0.254), 0.085, count=14)
    for sign in [-1, 1]:
        points = [
            (sign * 0.16, 0.549, 0),
            (sign * 0.253, 0.47, 0),
            (sign * 0.262, 0.284, 0),
            (sign * 0.243, 0.252, 0),
            (sign * 0.213, 0.328, 0.085),
            (sign * 0.261, 0.675, 0.172),
            (sign * 0.244, 0.974, 0.093),
        ]
        for a, b in itertools.pairwise(points):
            m.rod(dark, a, b, 0.014, count=6)
        m.rod(steel, points[-1], (sign * 0.205, 1.107, 0.068), 0.036)
    m.finish()
    m = Part("Posta")
    m.rod(steel, (0, -0.46, 0), (0, 1, 0), 0.054)
    m.box(red, 0, 1.148, 0, 0.508, 0.649, 0.359, 0.047)
    m.box(white, 0, 1.076, 0.181, 0.245, 0.17, 0.015)
    m.box(black, 0, 1.304, 0.178, 0.37, 0.047, 0.019)
    m.box(brass, 0, 1.348, 0.18, 0.392, 0.035, 0.064, 0.009)
    m.finish()


def public_space():
    m = Part("Raccolta")
    for x in [-0.349, 0.349]:
        for z in [-0.34, 0.34]:
            m.rod(dark, (x - 0.043, 0.116, z), (x + 0.043, 0.116, z), 0.123, count=10)
            m.rod(steel, (x - 0.052, 0.116, z), (x + 0.052, 0.116, z), 0.045)
    m.rod(copper, (0, 0.143, 0), (0, 1.074, 0), 0.621, 0.636, 16)
    turned(
        m,
        [(0.983, 0.64), (1.043, 0.644), (1.223, 0.614), (1.435, 0.474), (1.573, 0.283), (1.633, 0.092)],
        green,
        16,
    )
    for y in [0.219, 0.921, 1.056]:
        turned(m, [(y, 0.644), (y + 0.051, 0.644)], nickel, 16)
    for j in range(4):
        m.at(0, 1.32, 0, yaw=j * pi / 2).box(brushed, 0, 0, 0.523, 0.432, 0.232, 0.079, 0.032)
        m.box(dark, 0, -0.003, 0.562, 0.358, 0.161, 0.011)
        m.box(white, 0, -0.663, 0.626, 0.266, 0.255, 0.013)
    m.rod(steel, (0, 1.614, 0), (0, 1.681, 0), 0.075, 0.058)
    m.finish()
    m = Part("Archetto")
    for x in [-0.716, -0.358, 0, 0.358, 0.716]:
        arc = [(x, 0.267 + 0.407 * sin(j * pi / 8), 0.291 * cos(j * pi / 8)) for j in range(9)]
        p = [(x, -0.116, 0.291), *arc, (x, -0.116, -0.291)]
        for a, b in itertools.pairwise(p):
            m.rod(silver, a, b, 0.021, count=6)
    for z in [-0.291, 0.291]:
        m.rod(tin, (-0.751, 0.126, z), (0.751, 0.126, z), 0.031)
    m.finish()
    for name, tint in (("Bandiera", 0x148851), ("Drapeau", 0x233876)):
        m = Part(name)
        turned(m, [(-0.64, 0.21), (0.145, 0.21), (0.237, 0.141), (0.246, 0.076), (6.94, 0.036)], silver, 10)
        m.rod(brass, (0, 6.922, 0), (0, 7.019, 0), 0.059)

        def point(x, y):
            return (0.045 + x, 5.93 + y - 0.202 * x + 0.065 * sin(2 * x + y), 0.21 * sin(4 * x + y * 1.2))

        for j in range(18):
            x = j * 0.086
            pts = [point(t, y) for t, y in [(x, 0), (x + 0.086, 0), (x + 0.086, 0.92), (x, 0.92)]]
            mat = (CLOTH, [tint, 0xF8F3E5, 0xC33231][j // 6])
            m.polygon(mat, pts)
            m.polygon(mat, pts[::-1])
        m.finish()


def supports():
    m = Part("Piedistallo")
    m.box(rock, 0, -0.61, 0, 0.995, 1.172, 0.986, 0.046)
    m.box(light_granite, 0, -0.041, 0, 1, 0.082, 1, 0.018)
    m.finish()
    m = Part("Brina")
    # The cast zinc basin has a square opening.
    m.box((STONE, 0x383734), 0, -0.058, 0, 0.847, 0.106, 0.847)
    levels = []
    for y, r in [(-0.025, 0.42), (0.027, 0.392), (0.054, 0.327), (0.065, 0.228)]:
        levels.append(
            [
                (x * r, y, z * r)
                for x, z in [
                    (-0.95, 1),
                    (0.964, 1),
                    (1, 0.912),
                    (1, -0.965),
                    (0.93, -1),
                    (-0.965, -1),
                    (-1, -0.932),
                    (-1, 0.926),
                ]
            ]
        )
    m.rings(snow, levels)
    m.finish()


reset()
ornament()
napoleon()
lights()
water()
signs()
public_space()
supports()
export("arredo")
