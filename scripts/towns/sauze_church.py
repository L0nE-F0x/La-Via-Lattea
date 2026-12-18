"""San Giovanni Battista above Via della Chiesa, Sauze d'Oulx.

The cross-shaped footprint and the westward fall of the lane come from
the regional survey. Interpret the two side chapels, campanile and portal
from the municipality and the photographs of the Gruppo Archeologico.
https://archeocarta.org/sauze-doulx-to-chiesa-san-giovanni-battista/
"""

from math import pi, dist, cos, sin
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))

from architecture import workshop
from blender_mesh import STONE, dark, snow, walnut
from campanile import ash, granite, cornice, dial, gallery, pointed
from chapel_parts import arch, cross, roundlight, rubble, timber_gate
from gabled import Axis, rainpipe, apron

pietra = STONE, 0x988870
calcare = STONE, 0xDBC7A7


def tower(axis):
    # Square base off the north wall, two galleries and a tall octagon.
    x, z = -4.19, -14.21
    p = axis(x, 0, z)
    p.box(granite, 0, 5.527, 0, 4.632, 11.054, 4.632)
    for i in range(4):
        axis(x, 0, z, i * pi / 2)
        if p.close:
            rubble(p, 4.589, 1.28, 10.975, 548 + i, out=2.314, size=0.326)
        if i == 1:
            # The dial replaces the paired openings facing the garden.
            p.box(granite, 0, 12.744, 2.135, 4.434, 3.476, 0.412)
            p.box(calcare, 0, 12.823, 2.357, 2.851, 2.856, 0.113)
            dial(p, 0, 12.831, 2.425, 1.251, calcare)
        else:
            p.panel(dark, 0.263, 9.323, 2.35, 0.203, 0.872)
    axis(x, 0, z)
    gallery(p, 2.246, 11.009, 14.488, rail=False, lights=2)
    gallery(p, 2.246, 14.488, 18.124, rail=False)
    for y in (11.019, 14.481, 18.134):
        p.box(cornice, 0, y, 0, 4.777, 0.192, 4.777, 0.033)
        p.box(snow, 0, y + 0.112, 0, 4.752, 0.052, 4.752)
    p.box(granite, 0, 18.467, 0, 4.531, 0.588, 4.531)
    if p.close:
        for i in range(4):
            axis(x, 0, z, i * pi / 2)
            for j in range(10):
                arch(p, (j - 4.5) * 0.429, 18.367, 2.271, 0.148, 0.043, cornice, 6)
    axis(x, 0, z)
    p.box(calcare, 0, 18.83, 0, 4.767, 0.218, 4.767)
    pointed(p, 0, 18.881, 0, 2.285, 10.294)
    for s in [-1, 1]:
        for t in [-1, 1]:
            pointed(p, s * 1.838, 18.94, t * 1.838, 0.582, 1.923, 4)
    for i in range(4):
        axis(x, 0, z, i * pi / 2)
        p.box(granite, 0, 19.627, 1.838, 0.779, 1.669, 0.603)
        roundlight(p, 0, 18.973, 0.561, 20.196, 2.146, divided=False)
        p.panel(dark, 0, 26.69, 0.535, 0.192, 0.512)
    axis(x, 0, z)
    cross(p, 0, 29.032, 0, 1.422, 0.062)


def portal(p, sill):
    w, h = 2.304, 2.386
    timber_gate(p, 0, sill, 0.034, w, h)
    spring = sill + h - 0.018
    for d, material, r in [(0.044, dark, 1.213), (0.066, walnut, 1.118)]:
        p.polygon(material, [(r * cos(i * pi / 16), spring + r * sin(i * pi / 16), d) for i in range(17)])
    arch(p, 0, spring, 0.076, 1.137, 0.312, calcare, 16, divided=True)
    arch(p, 0, spring, 0.152, 1.258, 0.046, ash, 16)
    for s in (-1, 1):
        for j in range(6):
            p.box(calcare, s * 1.293, sill + (j + 0.5) * h / 6, 0.07, 0.319, h / 6 - 0.008, 0.243, 0.019)
        p.box(granite, s * 1.295, spring - 0.083, 0.08, 0.389, 0.163, 0.321)
    p.box(granite, 0, sill - 0.089, 0.185, 3.09, 0.174, 0.514)
    p.box(pietra, 0, sill - 0.25, 0.322, 3.218, 0.188, 0.866)
    if p.close:
        for j in range(1, 7):
            a = j * pi / 7
            p.rod(dark, (0, spring, 0.091), (1.115 * cos(a), spring + 1.115 * sin(a), 0.091), 0.021, count=4)
        p.rod(calcare, (0, spring, 0.102), (0, spring, 0.157), 0.119, count=9)


def sauzeparish(p):
    assert p.ref == '001259/edifc/951'
    axis = Axis(p, 11, 0)
    pitch = 0.494
    ridge = p.eave + 4.68 * pitch
    p.wall(p.r, p.foot, 4.196, pietra, True)
    side = [
        0,
        (p.r[1], p.r[4]),
        (p.r[4], axis.world(3.99, -17.77)),
        (axis.world(-3.89, -17.77), p.r[7]),
        (p.r[7], p.r[10]),
        10,
        11,
    ]
    axis.gables(side, 4.196, ridge, pitch, pietra)
    axis.gables([(axis.world(3.99, -17.77), axis.world(-3.89, -17.77))], 4.196, ridge, pitch, pietra)
    axis.roof(ridge, pitch, 5.13, 0.39, -18.03, beams=1.462)
    axis.gables([4, 5, 6], 4.196, 7.304, 0.45, pietra)
    axis.roof(7.304, 0.45, 4.258, -16.623, -26.464, beams=1.621)
    # The low shed roofs tuck below the continuous nave eaves. Run
    # along the skew transept edges so no gaps open up at the corners.
    for s, k in ((-1, 8), (1, 2)):
        w = abs(axis.local(p.r[k])[0])
        skew = Axis(p, k, k + 1)
        skew.shed_walls(p.r[k - 1 : k + 3], 4.196, -w, 4.765 + w * 0.258, 0.258, pietra)
        apron(skew(), 0.057, 9.812, -w + 3.17, 0.372, 4.765 + (w - 3.17) * 0.258, 0.258)
    for i in [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11]:
        a, b = p.r[i], p.r[(i + 1) % len(p.r)]
        p.face(a, b)
        lim = 6.019 if i in (0, 10, 11) else (4.816 if i == 5 else 4.251)
        rubble(
            p,
            dist(a, b),
            max(p.foot, min(p.grade[i], p.grade[(i + 1) % len(p.r)]) - 0.16),
            lim,
            346 + i,
            size=0.281,
        )
        if i in (2, 8, 5):
            roundlight(p, 0, 1.516, 1.065, 2.981, 0.023)
        if i in (0, 10):
            roundlight(p, -1.38, 2.064, 1.084, 3.565, 0.024)
        if i in (1, 3):
            rainpipe(p, [(-1.7, 4.839, 0.165), (-1.7, 4.54, 0.088), (-1.7, -1.12, 0.088)])
    p.face(p.r[0], p.r[1])
    timber_gate(p, -1.37, -0.953, 0.091, 1.33, 2.027)
    arch(p, -1.37, 1.046, 0.09, 0.669, 0.195, calcare, 11, divided=True)
    for s in (-1, 1):
        p.box(cornice, -1.37 + s * 0.793, 0.014, 0.072, 0.209, 2.154, 0.177)
    p.box(granite, -1.37, -1.065, 0.161, 1.926, 0.22, 0.466)
    p.box(pietra, -1.37, -1.241, 0.25, 2.036, 0.164, 0.723)
    cross(p, 1.851, 1.216, 0.088, 1.16, 0.059)
    p = axis()
    portal(p, -1.813)
    roundlight(p, 0, 3.116, 1.451, 4.427, 0.034)
    cross(p, 0, ridge + 0.048, 0.212, 1.49, 0.057)
    tower(axis)


workshop({'sauzeparish': sauzeparish})
