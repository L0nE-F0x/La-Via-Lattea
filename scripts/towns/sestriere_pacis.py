"""Madonna Regina Pacis on the hill above Via Louset.

Use the surveyed wall at the foot of the little church, including the apse.
The outer roof follows the eaves in the municipal photograph. Small details
are original, including an abstract band of colour in the door lunette.
"""

from math import cos, dist, pi, sin
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import along, direction, pairs, workshop
from blender_mesh import IRON, STUCCO, dark, brass, rock, walnut, white
from chapel_parts import arch, cross, pendant, pietra, pitched, roundlight, rubble, timber_gate

lime = STUCCO, 0xF6F2D9
bronze = IRON, 0x7E6650


def pacis(p):
    r = p.r
    assert p.ref == '001263/edifc/642' and len(r) == 14
    left, right = r[11], r[13]
    yaw = direction(left, right)
    x0, z0 = along(left, right)

    def front(x=0, y=0, z=0, angle=0):
        return p.at(x0 + x * cos(yaw) + z * sin(yaw), y, z0 - x * sin(yaw) + z * cos(yaw), yaw + angle)

    def local(a):
        x, z = a[0] - x0, a[1] - z0
        return x * cos(yaw) - z * sin(yaw), x * sin(yaw) + z * cos(yaw)

    h = p.eave
    slope = p.model['pitch']
    crest = h + 3.46 * slope + 0.19
    p.wall(r, p.foot, 2.32, rock, True)
    p.wall(r, 2.32, h + 0.01, lime, True)
    for k, (a, b) in enumerate(pairs(r, True)):
        p.face(a, b)
        w = dist(a, b)
        rubble(p, w, -0.16, 2.32, k + 76, size=0.164)
        p.panel(pietra, 0, 2.287, 0.039, w, 0.08)
        if k in (13, 9):
            for i in (0.27, 0.692) if k == 9 else (0.614, 0.895):
                p.face(a, b, i)
                roundlight(p, 0, 1.18, 0.75, 1.971)
        if k == 13:
            # Stone returns, the round dark plaque and the shallow canopy
            # at the side entry. No guess at any writing or image on it.
            for t in (0.154, 0.435):
                p.face(a, b, t)
                p.box(rock, 0, 1.17, 0.141, 0.37, 3.21, 0.355)
                rubble(p, 0.37, -0.23, 2.74, int(100 * t), out=0.319, size=0.137)
                p.box(pietra, 0, 2.733, 0.166, 0.47, 0.16, 0.42, 0.021)
                p.rod(walnut, (0, 2.503, 0.17), (0, 2.75, 0.791), 0.075, count=5)
            p.face(a, b, 0.075)
            p.box(white, 0, 1.537, 0.061, 0.955, 1.235, 0.088, 0.026)
            p.rod(bronze, (0, 1.68, 0.091), (0, 1.68, 0.138), 0.33, count=18)
            p.rod(dark, (0, 1.68, 0.129), (0, 1.68, 0.15), 0.294, count=18)
            p.face(a, b, 0.295)
            timber_gate(p, 0, 0.11, 0.03, 0.887, 2.05)
            p.box(pietra, 0, -0.034, 0.19, 2.63, 0.35, 0.57, 0.016)
            p.box(walnut, 0, 2.641, 0.401, 3.47, 0.114, 0.918)
            if p.close:
                for i in range(7):
                    p.box(walnut, (i - 3) * 0.486, 2.547, 0.411, 0.087, 0.116, 0.935)
        if k == 4:
            roundlight(p, 0, 1.28, 0.6, 2.041)
        if k not in [11, 12]:
            # Fill the gable cut right to the underside of each slope,
            # also along the individual returns of the curved rear wall.
            def line(q):
                x, z = local(q)
                return crest - slope * abs(x) - 0.114

            for u, v in (
                [(a, b)]
                if local(a)[0] * local(b)[0] >= 0
                else [
                    (a, along(a, b, local(a)[0] / (local(a)[0] - local(b)[0]))),
                    (along(a, b, local(a)[0] / (local(a)[0] - local(b)[0])), b),
                ]
            ):
                p.at()
                p.polygon(
                    lime, [(u[0], h, u[1]), (v[0], h, v[1]), (v[0], line(v), v[1]), (u[0], line(u), u[1])]
                )

    # Two steps clear the bank. Keep them close to the existing wall.
    front()
    for i in range(2):
        p.box(rock, 0, 0.125 + i * 0.092, 0.24, 2.52 - 0.1 * i, 0.26, 0.99 - 0.42 * i, 0.017)
    half = dist(left, right) * 0.5
    p.polygon(
        lime,
        [
            (-half, h, 0),
            (half, h, 0),
            (half, crest - slope * half - 0.09, 0),
            (0, crest - 0.09, 0),
            (-half, crest - slope * half - 0.09, 0),
        ],
    )
    timber_gate(p, 0, 0.331, 0.04, 1.42, 1.975)
    for s in [-1, 1]:
        roundlight(p, s * 1.904, 1.15, 0.65, 2.12, 0.03)
        p.rod(walnut, (s * 2.76, 2.55, -0.053), (s * 3.65, 3.08, 0.02), 0.104, count=5)
        p.rod(walnut, (s * 2.55, 2.89, -0.043), (s * 2.51, 3.53, 1.04), 0.082, count=5)
    arch(p, 0, 2.57, 0.061, 0.928, 0.198, white)
    arch(p, 0, 2.57, 0.076, 0.831, 0.084, brass)
    p.polygon(
        (STUCCO, 0xEEC273),
        [(0.84 * cos(pi * i / 18), 2.568 + 0.84 * sin(pi * i / 18), 0.065) for i in range(19)],
    )
    if p.close:
        for k in range(13):
            a = (k + 0.5) * pi / 13
            p.rod(
                bronze,
                (0.27 * cos(a), 2.56 + 0.27 * sin(a), 0.09),
                (0.68 * cos(a), 2.56 + 0.68 * sin(a), 0.09),
                0.013,
                count=4,
            )
        arch(p, 0, 2.56, 0.095, 0.18, 0.074, bronze)
        p.rod(walnut, (0, 3.77, -0.03), (0, crest - 0.231, 1.03), 0.11, count=5)
    # A deep eave on the right of the portal where the wall turns.
    pitched(p, crest, slope, 4.13, 13.61, 1.27)
    if p.close:
        for j in range(12):
            z = 0.82 - j * 1.13
            for s in (-1, 1):
                p.rod(
                    walnut,
                    (0, crest - 0.18, z),
                    (s * 4.04, crest - 4.04 * slope - 0.18, z),
                    0.092,
                    count=5,
                )
    p.rod(walnut, (0, crest - 0.228, 1.49), (0, crest - 0.228, -12.43), 0.141, count=6)
    # Belfry astride the ridge. The bell aperture is open all the way
    # through. At distance preserve that cut and the cross silhouette.
    front(0, crest, -2.22)
    p.box(rock, 0, 0.303, 0, 1.012, 1.31, 1.012)
    p.box(pietra, 0, 0.965, 0, 1.11, 0.131, 1.11)
    for side in range(4):
        front(0, crest, -2.22, side * pi / 2)
        rubble(p, 1.014, 0.11, 0.929, side + 2, 0.505, 0.13)
        p.box(lime, 0.37, 1.531, 0.37, 0.272, 1.113, 0.272)
        # Inner arch and the curved reveal wrap around the four openings.
        n = 9 if p.close else 5
        for j in range(n):
            a, b = pi * j / n, pi * (j + 1) / n
            profile = [
                (0.24 * cos(a), 1.619 + 0.24 * sin(a)),
                (0.24 * cos(b), 1.619 + 0.24 * sin(b)),
                (0.24 * cos(b), 2.09),
                (0.24 * cos(a), 2.09),
            ]
            p.rings(lime, [[(x, y, z) for x, y in profile[::-1]] for z in (0.26, 0.506)])
        arch(p, 0, 1.619, 0.512, 0.241, 0.064, pietra)
    front(0, crest, -2.22)
    p.box(walnut, 0, 2.095, 0, 1.28, 0.117, 1.21)
    p.rod(dark, (0, 1.812, -0.26), (0, 1.812, 0.26), 0.028, count=5)
    pendant(p, 0, 1.28, 0, 1.05)
    p.rod(dark, (0, 1.518, 0), (0, 2.07, 0), 0.024, count=6)
    pitched(p, 2.397, 0.314, 0.716, 1.475, 0.738)
    for s in (-1, 1):
        front(0, crest, -2.22, pi if s < 0 else 0)
        p.polygon(lime, [(-0.53, 2.082, 0.51), (0.53, 2.082, 0.51), (0, 2.315, 0.51)])
    cross(p, 0, 2.43, 0, 1.091, 0.034)


workshop({'pacis': pacis})
