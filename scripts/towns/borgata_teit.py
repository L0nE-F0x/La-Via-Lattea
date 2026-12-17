"""The two roofs on L'Teit's court. Build from the registered outlines.

The restaurant's summer photographs show the steps, carved sign, doorway
and upper galleries. The lodging page shows the low gable nearer the road.
The exact bays and the back of both buildings are interpretations.
"""

from math import dist, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop
from alpine_parts import (
    assito,
    bays,
    castagno,
    hearth,
    lantern,
    larice,
    loggia,
    menu,
    planter,
    shutters,
    steps,
    traced_panel,
)
from blender_mesh import slate, GLASS, OAK, black, brass, rock, snow, walnut, white
from gabled import Axis, rainpipe

darkwood = OAK, 0x43322D


def entry(p, front, floor):
    # Twin timber leaves, arch, wall menu and small windows. The dark
    # reveal is backed with glass, not an additional gameplay entrance.
    front()
    steps(p, 0, floor, -1.49, 1.996)
    front(0, floor)
    p.box(black, 0, 1.111, 0.035, 1.746, 2.222, 0.091)
    # A deep, shadowed reveal and stepping stone behind the two leaves.
    p.panel((OAK, 0x382421), 0, 1.112, 0.084, 1.525, 2.085)
    p.panel(black, 0, 1.097, 0.087, 1.182, 1.893)
    if p.close:
        p.panel((OAK, 0x593825), 0, 1.053, 0.095, 0.983, 1.821)
        for x in (-0.217, 0.217):
            p.panel((OAK, 0x382E2C, -0.76), x, 1.196, 0.103, 0.353, 1.172)
            p.panel((OAK, 0x261D1C), x, 0.375, 0.103, 0.353, 0.331)
        p.panel(brass, 0.063, 0.904, 0.134, 0.089, 0.021)
        p.box(black, 0, 0.047, 0.126, 1.524, 0.081, 0.137)
        p.box((OAK, 0x7E7364), 0, 0.068, 0.371, 1.425, 0.039, 0.442)
    p.box(castagno, 0, 2.137, 0.116, 1.89, 0.124, 0.193, 0.02)
    for s in (-1, 1):
        p.box(larice, s * 0.827, 1.077, 0.103, 0.119, 2.154, 0.195)
        if p.close:
            front(s * 0.812, floor, 0.187, s * 0.264)
            p.box(larice, 0, 1.044, 0.376, 0.083, 2.043, 0.777, 0.023)
            # Upper glass and solid kick panels face the arch.
            for side in (-1, 1):
                edge = 0.047 * side
                p.box(assito, edge, 0.353, 0.372, 0.016, 0.487, 0.582)
                p.box((GLASS, 0x483934, 0.12), edge, 1.308, 0.378, 0.018, 1.222, 0.583)
                p.box(brass, edge * 1.46, 1.034, 0.677, 0.035, 0.042, 0.139)
            front(0, floor)
    traced_panel(
        p, 'BAR PIZZERIA ' + p.signs['restaurant'], 0, 2.497, 0.204, 2.738, 0.419, darkwood, white, 0.228
    )
    lantern(p, 1.245, 2.057, 0, 0.86)
    menu(p, -1.306, 1.635, 0, darkwood)
    p.room(-2.49, 1.018, 0.881, 1.068, darkwood, True)
    shutters(p, -2.49, 1.018, 0.881, 1.068, darkwood)
    p.room(2.061, 1.023, 0.741, 0.944, castagno)
    planter(p, -2.49, 0.969, 0.214, 0.979)
    if p.close:
        # A rough-cut bench against the wall, to the right of the door.
        for x in (1.62, 3.05):
            p.box(castagno, x, 0.013, 0.46, 0.222, 0.936, 0.371)
        p.box(assito, 2.345, 0.521, 0.445, 1.921, 0.12, 0.46, 0.029)
        p.box(snow, 2.345, 0.605, 0.445, 1.901, 0.063, 0.396, 0.026)


def stair(front, y):
    # The side stair hugs the wall rather than crossing the court.
    p = front()
    x = -5.146
    loggia(p, -5.79, y, 1.481, 1.031, darkwood, pattern='rail', right=False)
    n = 14
    lower = -1.362
    p.box(slate, x + 3.099, lower - 0.212, 0.587, 0.448, 0.42, 1.053)
    dx, dy = 3.21 / n, (y - lower) / n
    if p.close:
        for s in (-1, 1):
            p.box(castagno, x - 0.74 + s * 0.503, 0.139, 0.894, 0.118, 2.772, 0.118)
        for line in range(6):
            for j in range(6 - line // 2):
                a, b = x - 1.092 + j * 0.159 + (line % 2) * 0.046, -0.986 + line * 0.14
                d = 0.685 + ((line * 4 + j * 7) % 5) * 0.022
                p.rod(walnut, (a, b, 0.114), (a, b, d), 0.079, count=7)
                p.rod(larice, (a, b, d), (a, b, d + 0.008), 0.067, count=7)
    for d in (0.18, 0.957):
        p.rod(assito, (x, y - 0.096, d), (x + dx * n, lower - 0.08, d), 0.095, count=4)
    if p.close:
        for i in range(n):
            a, b = x + dx * (i + 0.5), y - dy * (i + 1)
            p.box(castagno, a, b - 0.048, 0.589, dx + 0.029, 0.101, 0.963)
            p.box(snow, a + 0.052, b + 0.014, 0.586, 0.119, 0.031, 0.952)
            if i % 2 == 0:
                p.box(darkwood, a, b + 0.476, 0.968, 0.065, 1.069, 0.069)
    else:
        p.rod(castagno, (x, y - 0.062, 0.56), (x + dx * n, lower - 0.066, 0.56), 0.273, count=4)
    if p.close:
        p.box(darkwood, x + dx * n - 0.066, lower + 0.418, 0.967, 0.071, 1.176, 0.075)
    for h in (0.27, 0.969):
        p.rod(darkwood, (x, y + h, 0.969), (x + dx * n, lower + h, 0.969), 0.055, count=5)


def teit(p):
    assert len(p.r) == 19 and p.ref == '001263/edifc/177'
    r = p.r
    f = Axis(p, 18, 0)
    main = Axis(p, 18, 0, pi / 2)
    # Three visible levels from the lower court. Only two on the lane.
    p.basement(top=-0.827)
    p.wall(r, -0.827, 4.411, p.paint, True)
    p.wall(r, 4.411, 5.431, p.paint, True)
    ridge = p.eave + 7.84 * p.model['pitch']
    pitch = p.model['pitch']
    # Close the wall directly over the projecting stair wing.
    join = f.world(-3.618, 0)
    outer = [18, *range(15), (r[15], join), (join, r[18])]
    main.gables(outer, 5.431, ridge, pitch, p.paint, 7.812)
    main.roof(ridge, pitch, 8.886, 13.532, -4.796, 7.812, castagno, 1.79)
    wing = Axis(p, 18, 0, pi / 2)
    # The low roof runs into the complete wall on the tall section.
    wing.gables([15, 16, 17], 5.431, 6.926, 0.367, assito, 3.17)
    wing.roof(6.926, 0.367, 4.06, -3.267, -7.575, 3.17, castagno)
    f()
    for x, z, h, w in ((9.62, -5.88, 1.431, 1.068), (-0.74, -9.63, 1.372, 0.706)):
        hearth(p, x, ridge - abs(z + 7.812) * pitch, z, h, w, rock, True)
    entry(p, f, -1.149)
    stair(f, 1.677)
    f()
    p.room(-5.798, 1.685, 1.166, 2.189, darkwood, False)
    p.room(-5.706, 4.263, 0.916, 0.85, castagno)
    loggia(p, 0.47, 1.769, 6.44, 1.041, darkwood, pattern='rail', boxes=3)
    for x in (-1.763, 0.141, 2.576):
        p.room(x, 1.796, 1.369, 2.041, darkwood, x < 0)
    loggia(p, 4.21, 4.401, 14.824, 1.079, darkwood, boxes=3)
    for i, x in enumerate(bays(14.7, 6)):
        p.room(4.21 + x, 4.447, 1.293, 1.73, darkwood, i in (1, 4), out=0.042)
    p.face(r[0], r[1])
    for i, x in enumerate(bays(8.1, 3)):
        p.room(x, -0.031, 1.112, 1.29, darkwood, i != 1)
        shutters(p, x, -0.031, 1.112, 1.29, darkwood)
        p.room(x, 2.365, 1.059, 1.391, darkwood)
    for a, b, n in ((1, 2, 2), (3, 5, 2), (5, 10, 6), (10, 11, 2), (16, 17, 2)):
        width = dist(r[a], r[b])
        for i, x in enumerate(bays(width, n)):
            p.face(r[a], r[b])
            bottom = 1.21 if max(p.grade[a], p.grade[b]) < 0.61 else 2.574
            p.room(x, bottom, 1.22, 1.26, darkwood, (a + i) % 4 == 0)
            p.room(
                x,
                4.272 if a == 16 else 4.626,
                1.09,
                1.113 if a == 16 else 1.281,
                darkwood,
                False,
                out=0.051,
            )
            if a == 5:
                shutters(p, x, 4.626, 1.09, 1.281, darkwood, 0.053)
    for x, z in ((-3.393, -0.015), (11.759, 0.054)):
        f()
        rainpipe(
            p,
            [
                (x, 6.3, 1.074),
                (x, 6.148, 1.074),
                (x, 5.886, z + 0.112),
                (x, -0.754, z + 0.112),
                (x, -0.836, z + 0.198),
            ],
            0.05,
        )
    # Gable windows above the rear wing.
    for a, b in ((1, 2), (10, 11)):
        p.face(r[a], r[b], 0.78)
        p.room(0, 6.61, 0.836, 0.968, castagno)


def corteteit(p):
    assert len(p.r) == 10 and p.ref == '001263/edifc/152'
    r = p.r
    f = Axis(p, 4, 5)
    pitch = p.model['pitch']
    ridge = p.eave + 4.12 * pitch
    p.basement(top=0.438)
    p.wall(r, 0.438, 3.349, p.paint, True)
    # Survey steps to a narrower, offset ridge at the rear.
    split = f.world(-4.15, -11.314)
    f.gables([3, 4, 5, 6, (r[7], split), (split, r[3])], 3.349, ridge, pitch, p.paint)
    f.roof(ridge, pitch, 4.842, 1.498, -11.753, timber=castagno, beams=1.677)
    f.gables([0, 1, 2, 7, 8, 9], 3.349, 5.437, 0.403, p.paint, -3.223)
    f.roof(5.437, 0.403, 4.412, -5.163, -15.891, -3.223, castagno, 1.6)
    f()
    hearth(p, -1.791, ridge - 1.791 * pitch, -7.04, 1.52, 0.744)
    loggia(p, 0, 2.566, 5.975, 1.118, larice, pattern='solid')
    p.box(assito, 0, 3.091, -0.019, 8.258, 1.083, 0.069)
    for s in (-1, 1):
        p.polygon(
            assito,
            [
                (0, 3.536, 0.036),
                (s * 4.18, 3.536, 0.036),
                (s * 4.18, 3.86, 0.036),
                (0, ridge - 0.11, 0.036),
            ],
        )
        p.room(s * 2.827, 0.748, 0.815, 1.104, castagno, s > 0)
        p.room(s * 0.799, 2.612, 1.315, 1.726, castagno, True, out=0.045)
        p.box(larice, s * 2.81, 3.292, 0.993, 0.105, 1.641, 0.12)
        p.rod(castagno, (s * 4.532, 3.425, 1.259), (0, ridge - 0.251, 1.259), 0.137, count=5)
    p.room(0, -0.014, 1.602, 2.158, walnut, True)
    steps(p, 0, 0, -0.342, 1.89)
    lantern(p, -1.216, 1.862)
    for a, b, n in ((5, 6, 4), (8, 9, 2), (1, 2, 1), (3, 4, 2)):
        p.face(r[a], r[b])
        for i, x in enumerate(bays(dist(r[a], r[b]), n)):
            s = 1.059 if a != 5 else 0.876
            p.room(x, s, 1.104, 1.274, castagno, i % 2)
            if a in (8, 3):
                shutters(p, x, s, 1.104, 1.274, castagno)
    p.face(r[9], r[0])
    p.room(0, 0.524, 1.572, 2.128, castagno, True)
    loggia(p, 0, 2.76, 5.31, 0.868, larice, pattern='solid')
    p.room(-0.22, 2.804, 1.221, 1.41, castagno)
    p.box(assito, 0, 2.613, 0.055, 5.351, 0.196, 0.217)
    lantern(p, 1.211, 2.104)
    for k in (0.096, 0.89):
        p.face(r[5], r[6], k)
        rainpipe(p, [(0, 3.624, 0.788), (0, 3.285, 0.098), (0, 0.385, 0.098)], 0.049)


workshop({'teit': teit, 'corteteit': corteteit})
