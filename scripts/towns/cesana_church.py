"""San Giovanni Battista. Original geometry after the Comune's photo set.

The regional perimeter contains the rectory, nave, apses and tower in
one feature. Use the western door as the frame for the long nave. The
municipal gallery shows the unpaired shaft on the Bousson side.
"""

from math import cos, sin, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop
from blender_mesh import STUCCO, STONE, black, dark, rock, slate, snow, walnut
from campanile import ash, cornice, dial, gallery, granite, pointed
from chapel_parts import arch, cross, roundlight, rubble, timber_gate
from gabled import Axis, hipped

ivory = STUCCO, 0xF3DEC3
shadow = STUCCO, 0xB39776
lintel = STONE, 0x898785
pietra = STONE, 0xB7AE9A
teal = STUCCO, 0x536459


def corbels(p, start, end, y, z, n, slope=0, paint=ivory):
    if not p.close:
        return
    pitch = (end - start) / n
    for i in range(n):
        x = start + pitch * (i + 0.5)
        h = y + slope * pitch * (i + 0.5)
        r = pitch * 0.414
        arch(p, x, h - 0.032, z, r, 0.112, shadow, 10)
        arch(p, x, h, z + 0.027, r + 0.036, 0.092, paint, 10)
        p.box(pietra, x - pitch / 2, h - 0.05, z + 0.009, 0.154, 0.135, 0.136, 0.018)


def torre(axis):
    x, z, r = 9.11, -17.611, 2.797
    p = axis(x, 0, z)
    p.box(granite, 0, 7.86, 0, r * 2, 15.74, r * 2)
    for i in range(4):
        p = axis(x, 0, z, i * pi / 2)
        if i == 1:
            rubble(p, 5.59, 0.27, 6.54, 234, r, 0.301)
        for j in range(3):
            end = 6.97 + j * 4.358
            if p.close:
                for u in (-1, 0, 1):
                    p.box(cornice, u * (r - 0.192), end - 2.19, r + 0.039, 0.388, 4.381, 0.151)
                for u in (-1, 1):
                    corbels(p, u * 1.304 - 1.15, u * 1.304 + 1.15, end - 0.537, r + 0.133, 3, paint=cornice)
            p.panel(black, -0.527 if j % 2 else 0.532, end - 2.27, r + 0.108, 0.191, 1.352)
            p.box(cornice, 0, end, r + 0.072, 2 * r + 0.17, 0.182, 0.168)
    for j in range(2):
        y = 15.65 + j * 4.052
        gallery(axis(x, 0, z), r, y, y + 4.052, missing=(1, 1) if j == 0 else None, rail=False)
        p.box(cornice, 0, y + 0.051, 0, 2 * r + 0.27, 0.207, 2 * r + 0.27)
        for i in range(4):
            corbels(axis(x, 0, z, i * pi / 2), -2.322, 2.322, y + 3.595, r + 0.064, 7, paint=cornice)
    dial(axis(x, 0, z), 0, 19.798, r + 0.146, 1.275)
    p = axis(x, 0, z)
    p.box(cornice, 0, 23.835, 0, 5.947, 0.211, 5.947, 0.061)
    p.box(snow, 0, 23.959, 0, 5.954, 0.063, 5.954)
    pointed(p, 0, 23.981, 0, 2.898, 8.59)
    for i in (-1, 1):
        for j in (-1, 1):
            pointed(p, i * 2.212, 23.979, j * 2.212, 0.943, 2.14, 4)
    cross(p, 0, 32.453, 0, 1.043, 0.044)
    if p.close:
        for i in range(4):
            p = axis(x, 0, z, i * pi / 2)
            p.box(granite, 0, 24.672, 2.281, 0.981, 1.391, 0.775)
            roundlight(p, 0, 24.035, 0.651, 25.124, z=2.634)


def portal(p):
    # A fan of ribs under the stone archivolt and a narrow inset door.
    p.box(lintel, 0, 3.18, 0.149, 3.002, 0.798, 0.33, 0.038)
    p.box(rock, 0, 3.504, 0.184, 3.343, 0.177, 0.45, 0.037)
    for s in [-1, 1]:
        p.box(lintel, s * 1.13, 1.261, 0.168, 0.448, 3.486, 0.354, 0.028)
    timber_gate(p, 0, -0.386, 0.134, 1.847, 3.232)
    p.panel(teal, 0, 1.154, 0.282, 1.846, 3.029)
    p.panel(dark, 0, 0.784, 0.293, 0.943, 2.31)
    p.panel(walnut, 0, 0.777, 0.298, 0.796, 2.172)
    for j in range(4):
        p.box(rock, 0, -0.781 - j * 0.177, 0.574 + j * 0.257, 2.12 + j * 0.397, 0.782, 0.765, 0.019)
    for i, (r, m) in enumerate([(1.168, ash), (1.315, lintel), (1.462, cornice)]):
        arch(p, 0, 3.617, 0.268 - i * 0.043, r, 0.152, m, 25)
    p.polygon(lintel, [(1.19 * cos(i * pi / 27), 3.621 + 1.19 * sin(i * pi / 27), 0.168) for i in range(28)])
    if p.close:
        for i in range(28):
            a = i * pi / 27
            p.rod(
                cornice,
                (0, 3.621, 0.219),
                (1.152 * cos(a), 3.621 + 1.152 * sin(a), 0.209),
                0.041,
                0.018,
                count=6,
            )
        p.rod(rock, (0, 3.637, 0.104), (0, 3.637, 0.33), 0.206, 0.134, count=14)
        for j in range(5):
            for s in [-1, 1]:
                p.rod(
                    black,
                    (s * 0.72, 0.11 + j * 0.548, 0.283),
                    (s * 0.72, 0.11 + j * 0.548, 0.309),
                    0.037,
                    count=7,
                )


def facciata(p):
    p.panel(p.paint, 0, 4.22, 0.026, 14.362, 8.012)
    # Crumbling limewash around an older, wider stone surround.
    if p.close:
        p.polygon(
            (STUCCO, 0xC1A694),
            [
                (x, y, 0.057)
                for x, y in [
                    (-3.106, 4.02),
                    (-1.73, 3.97),
                    (-1.78, 2.62),
                    (-0.18, 2.53),
                    (0.358, 3.126),
                    (2.487, 2.972),
                    (3.94, 3.246),
                    (3.721, 4.494),
                    (3.175, 4.581),
                    (3.221, 5.969),
                    (2.101, 6.649),
                    (-2.18, 6.68),
                    (-2.268, 6.22),
                    (-2.758, 6.17),
                    (-2.813, 4.684),
                ]
            ],
        )
        for s in [-1, 1]:
            p.box(ivory, s * 3.367, 9.57, 0.081, 0.451, 5.832, 0.118)
            p.box(pietra, s * 1.014, 10.015, 0.108, 0.221, 6.783, 0.137)
            p.box(ivory, s * 6.821, 4.365, 0.064, 0.473, 8.14, 0.098)
            p.box(ivory, s * 5.001, 7.843, 0.091, 0.213, 1.249, 0.127)
            for a, b, h, n in ((-0.79, 0.79, 13.311, 3), (1.087, 3.178, 13.182, 4), (3.58, 6.609, 9.352, 6)):
                if a < 0:
                    if s < 0:
                        continue
                    corbels(p, a, b, h, 0.153, n)
                else:
                    corbels(
                        p,
                        s * a if s > 0 else -b,
                        s * b if s > 0 else -a,
                        h if s > 0 else h - 0.454 * (b - a),
                        0.153,
                        n,
                        -s * 0.454,
                    )
    for x in (-4.995, 5.01):
        roundlight(p, x, 3.719, 0.921, 5.576, 0.064)
    roundlight(p, 0, 8.172, 0.981, 10.491, 0.074)
    p.rod(rock, (0, 12.636, 0.055), (0, 12.636, 0.103), 0.413, count=17)
    p.rod(black, (0, 12.636, 0.104), (0, 12.636, 0.119), 0.232, count=17)
    portal(p)


def battista(p):
    assert p.ref == '001074/edifc/1738'
    axis = Axis(p, 2, 3)
    p.basement(top=0.317, finish=granite)
    p.wall(p.r, 0.317, 5.389, pietra, True)
    # Keep the tapered aisles on the surveyed perimeter. Continue their
    # eaves across the lower rectory and the three apses at the east end.
    p.wall([p.r[26], p.r[27], p.r[28], p.r[2], p.r[3], p.r[4]], 5.389, 7.228, pietra)
    axis.gables([3, (p.r[28], p.r[2]), 26, 27], 7.228, 11.296, 0.476, pietra)
    for s in (-1, 1):
        path = [axis.world(3.46 * s), axis.world(7.19 * s)][::s]
        axis.gables([tuple(path)], 7.228, 11.296, 0.476, p.paint)
        # The aisles end against the vertical clerestory walls.
        for name, base, cap in ((walnut, -0.148, 0), (slate, 0, 0.053), (snow, 0.053, 0.177)):

            def section(x):
                h = 11.296 - 0.476 * abs(x)
                return [
                    (x, h + base, -28.729),
                    (x, h + cap, -28.729),
                    (x, h + cap, 0.35),
                    (x, h + base, 0.35),
                ]

            p.rings(name, [section(3.48 * s), section(8.035 * s)][::s])
    p = axis()
    p.box(p.paint, 0, 9.586, -13.55, 7.21, 5.819, 27.1)
    axis.gables(
        [
            (axis.world(-3.605, 0), axis.world(3.605, 0)),
            (axis.world(3.605, -27.092), axis.world(-3.605, -27.092)),
        ],
        12.491,
        14.476,
        0.478,
        p.paint,
    )
    axis.roof(14.476, 0.478, 4.092, 0.339, -27.739, beams=1.35)
    p = axis()
    cross(p, 0, 14.534, 0.187, 1.154, 0.056)
    # Lower gable facing the same court on the north-west corner.
    hipped(p, -14.247, 1.221, 15.008, 10.511, 5.612, 0.374)
    hipped(p, -8.046, -25.156, 8.86, 8.296, 5.494, 0.417)
    hipped(p, 9.552, -22.134, 8.755, 13.42, 6.233, 0.423)
    hipped(p, 2.063, -27.787, 17.61, 9.46, 7.282, 0.408)
    p.box(pietra, 0, 6.44, -20.056, 13.416, 2.236, 16.076)
    for i in range(3):
        x = 5.02 * (i - 1)
        y = 9.754 if i == 1 else 7.88
        z = -28.701 if i == 1 else -27.308
        radius = 3.35 if i == 1 else 2.298
        p.rod(pietra, (x, 3.19, z), (x, y, z), radius, count=15)
        p.rod(slate, (x, y, z), (x, y + 1.75, z), radius + 0.315, 0.167, count=15)
        p.rod(snow, (x, y + 0.106, z), (x, y + 1.837, z), radius + 0.311, 0.167, count=15)
    for s in (-1, 1):
        wall = axis(s * 3.609, 0, -13.57, s * pi / 2)
        for x in (-9, -4, 1, 6):
            roundlight(wall, x, 10.246, 0.703, 11.193)
    p.face(p.r[3], p.r[4])
    corbels(p, -5.51, 5.51, 7.014, 0.05, 16, paint=pietra)
    for x in (-5.247, 0, 5.247):
        p.box(pietra, x, 3.66, 0.041, 0.213, 6.661, 0.159)
    p.face(p.r[0], p.r[1])
    roundlight(p, 1.775, 0.75, 1.021, 2.577)
    roundlight(p, -1.775, 0.75, 1.021, 2.577)
    facciata(axis())
    torre(axis)


workshop({'battista': battista})
