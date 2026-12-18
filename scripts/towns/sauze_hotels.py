"""Bespoke elevations around Sauze, fitted to the regional plans.

Scale the long balconies, corner setback, terrace and dormers by the visible
openings in the municipal photographs. Use original lettering and joinery.
"""

from math import dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
from alpine_parts import assito, bays, castagno, hearth, lantern, loggia, menu, steps
from architecture import workshop, lettering
from blender_mesh import BOARDS, CLOTH, STONE, STUCCO, dark, rock, snow, tin, walnut, white, wood
from chapel_parts import pitched
from gabled import Axis, rainpipe

plank = BOARDS, 0x633824
sable = STONE, 0xB89D81
tallow = STUCCO, 0xF4E7C5
ink = STUCCO, 0xE0B950, 0.23


def awning(p, x, y, z, w, d, canvas):
    p.polygon(
        canvas,
        [(x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y - 0.526, z + d), (x - w / 2, y - 0.526, z + d)][
            ::-1
        ],
    )
    p.box(canvas, x, y - 0.612, z + d, w, 0.172, 0.057)
    if p.close:
        for s in (-1, 1):
            u = x + s * (w / 2 - 0.097)
            p.rod(dark, (u, y - 0.88, z), (u, y - 0.554, z + d), 0.029, count=5)
            p.rod(tin, (u, y - 0.107, z), (u, y - 0.58, z + d), 0.021, count=5)


def assietta(p):
    # The bright front faces the square. Behind it the same large
    # footprint returns down Via Villaggio Alpino with a lower wing.
    assert p.ref == '001259/edifc/198'
    a = Axis(p, 2, 4)
    r = p.r
    p.slab(r, p.foot, 3.971, rock)
    p.wall(r, 3.971, 8.926, p.paint, True)
    p.wall(r, 8.926, p.eave, plank, True)
    # Cross ridge, parallel to the balconies. The back steps down the hill.
    side = Axis(p, 21, 2)
    pitch = 0.472
    apex = p.eave + 6.43 * pitch
    ridge = 7.47
    back = side.world(ridge, 0)
    end = side.world(ridge, -15.42)
    side.gables([(back, r[1]), *range(1, 9), (r[9], end), (end, back)], p.eave, apex, pitch, plank, ridge)
    side.roof(apex, pitch, 7.44, 0.92, -15.987, x=ridge, beams=1.38)
    # Main back slope of the block shown in the orthoimage.
    rear = Axis(p, 18, 21)
    back_pitch = 0.318
    rear.gables(
        list(range(10, 21)) + [(r[21], back), (back, end), (end, r[10])],
        p.eave,
        p.eave + 3.89,
        back_pitch,
        assito,
        1.63,
    )
    rear.roof(p.eave + 3.89, back_pitch, 10.662, 0.791, -23.586, x=1.63, beams=1.81)
    for u, z in ((3.92, -2.56), (12.08, -11.16), (5.71, -14.13)):
        hearth(side(), u, apex - abs(u - ridge) * pitch, z, 1.29, 0.54, tallow)
    # Bay at the centre of the roof plane.
    p = a(-1.46, 0, -0.36)
    p.box(plank, 0, 13.947, -1.05, 2.594, 1.932, 2.612)
    p.room(0, 13.894, 1.906, 0.929, castagno, True, out=0.27)
    p.polygon(plank, [(-1.297, 14.91, 0.256), (1.297, 14.91, 0.256), (0, 15.958, 0.256)])
    pitched(p, 15.921, 0.691, 1.493, 3.727, 0.432, walnut)
    for i in (0, 1, 8, 13, 14, 18, 19, 20, 21):
        left, right = r[i], r[(i + 1) % len(r)]
        w = dist(left, right)
        p.face(left, right)
        for j, x in enumerate(bays(w, max(1, round(w / 3.31)), 0.185)):
            for k in range(3):
                p.room(x, 4.592 + k * 2.839, 1.203, 1.369, walnut, (i + j + k) % 3 == 1)
            p.room(x, 1.201 if i in (0, 1) else 0.135, min(w - 0.224, 2.12), 2.397, walnut, j % 3 != 0)
    # Recessed dining room, café fascia, linked timber rails on three
    # floors, and the narrow column of small windows to the right.
    p = a()
    for j, y in enumerate((4.216, 7.071, 9.928)):
        for x in (-4.238, 0.176):
            p.room(x, y + 0.035, 1.914, 2.061, walnut, (j + x) % 3 < 1.63, out=0.311)
        p.room(3.957, y + 0.79, 1.02, 1.155, walnut, j == 0, out=0.147)
        loggia(p, -2.103, y, 8.791, 1.194, walnut, out=0.237)
    for j, x in enumerate((-5.287, -2.192, 1.057, 4.479)):
        p.room(x, 1.079 if j < 2 else 0.683, 2.78, 2.621, castagno, True, panes=3, out=0.327)
    p.box(castagno, -2.11, 4.576, 1.472, 8.903, 0.8, 0.189)
    lettering(p, p.signs['stay'], -3.842, 4.582, 1.576, 4.692, 0.515, tallow)
    lettering(p, 'BAR', 0.04, 4.59, 1.574, 1.41, 0.286, ink)
    p.box(plank, 6.517, 7.856, 0.212, 1.15, 9.643, 0.441)
    lettering(p, 'ALBERGO', 6.517, 8.265, 0.439, 0.386, 5.532, ink, vertical=True)
    awning(p, -3.967, 4.103, 1.359, 4.69, 1.661, (CLOTH, 0xE9CB98))
    awning(p, 1.264, 4.103, 1.359, 3.361, 1.217, (CLOTH, 0x7FA486))
    for x in (-6.683, -3.781, -0.519, 2.765, 6.067):
        p.box(walnut, x, 2.396, 0.331, 0.21, 3.427, 0.26)
    for x in [-3.735, 2.717]:
        lantern(p, x, 3.404, 0.518)
    menu(p, -0.562, 2.031, 0.534)
    steps(p, -3.989, 1.397, 0.701, 4.864, 0.201)
    rainpipe(p, [(6.883, 12.617, 0.667), (6.883, 12.286, 0.117), (6.883, 0.929, 0.117)])


def chabertonlodge(p):
    # A broad low crescent under the curved hotel block. Keep its arc in
    # the garden-facing wall: there is no full-height slab over the spa.
    assert p.ref == '001259/edifc/925'
    r = p.r
    level = 2.572
    p.slab(r, p.foot, level, rock, cap=snow)
    p.band(r, level - 0.803, 0.754, -0.01, 0.132, wood, True)
    p.trim(r, level, 1.431, walnut)
    for i in range(6, 18):
        a, b = r[i : i + 2]
        width = dist(a, b)
        n = max(1, round(width / 3.097))
        p.face(a, b)
        for j, x in enumerate(bays(width, n)):
            p.room(x, -1.531, min(width / n - 0.423, 2.99), 3.231, castagno, (i + j) % 3 != 0, panes=3)
            if p.close:
                p.box(walnut, x, 0.195, 0.073, width / n - 0.391, 0.052, 0.081)
                for s in (-1, 1):
                    p.box(walnut, x + width * s / n * 0.25, level - 0.246, 0.596, 0.104, 0.234, 1.554)
        if i == 9:
            p.box(wood, 0, level - 0.484, 0.134, width - 0.027, 0.706, 0.106)
            lettering(p, p.signs['stay'], 0, level - 0.472, 0.2, width - 0.474, 0.523, ink)
        if i in (7, 10, 13, 16):
            lantern(p, width * 0.457, 1.298, 0.02, 1.02)
    a = Axis(p, 9, 14)
    # Derive the run of the hotel from the continuous curve of its podium.
    bow = [a.world(x * 0.884 - 0.762, -9.639 + z * 0.821) for x, z in (a.local(v) for v in r[8:16])]
    plan = bow + [
        a.world(15.41, -26.345),
        a.world(2.332, -26.397),
        a.world(1.968, -23.257),
        a.world(-14.86, -23.114),
    ]
    p.slab(plan, level + 0.025, 10.424, p.paint)
    p.slab(plan, 10.419, p.eave, (BOARDS, 0xA26337), cap=snow)
    p.trim(plan, p.eave, 1.031, walnut)
    p.band(bow, 6.574, 0.198, 0, 1.079, white, cap=snow)
    p.band(bow, 7.702, 0.065, 0.931, 1.013, dark)
    p.band(bow, 6.881, 0.047, 0.95, 0.991, dark)
    if p.close:
        p.posts(bow, 6.795, 7.713, 0.145, 0.028, dark, 0.987)
        for y in (10.743, 11.148, 11.516, 11.933, 12.309, 12.655, 13.027, 13.383):
            p.band(bow, y, 0.037, 0, 0.044, castagno, back=False)
    for i, v in enumerate(plan):
        nxt = plan[(i + 1) % len(plan)]
        w = dist(v, nxt)
        if w < 1.75:
            continue
        p.face(v, nxt)
        n = round(w / 3.167)
        for j, x in enumerate(bays(w, n)):
            p.room(x, 3.378, 1.157, 2.04, walnut, i % 2 == 1)
            p.room(x, 6.759, 1.394, 2.42, walnut, (i + j) % 4 == 1)
            p.room(x, 11.554, 1.325, 1.227, castagno, j % 3 == 1, out=0.025)
            if p.close and i < 7:
                p.box(tin, x - w / n * 0.409, 8.086, 0.978, 0.05, 2.65, 0.071)
                p.box(tin, x - w / n * 0.409, 9.396, 0.499, 0.057, 0.064, 1.024)
                for u in (-1, 1):
                    xx = x + w / n * u * 0.25
                    p.rod(castagno, (xx, 12.802, 0.005), (xx, p.eave - 0.159, 0.887), 0.067, count=4)
    p = a()
    for x, z in [(3.76, -16.173), (-5.662, -21.333), (13.783, -18.23)]:
        hearth(p, x, p.eave, z, 1.634, 0.735, tin)
    for i in range(3):
        p.face(r[i], r[i + 1])
        for j, x in enumerate(bays(dist(r[i], r[i + 1]), max(1, round(dist(r[i], r[i + 1]) / 3.2)))):
            p.room(x, 2.825, 1.071, 2.055, walnut, j % 3 == 0)


workshop({'assietta': assietta, 'chabertonlodge': chabertonlodge})
