"""Surveyed hotels on Via del Colle. Run from the sculpt command."""

from math import dist, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop, lettering
from alpine_parts import (
    assito,
    banners,
    bays,
    castagno,
    hearth,
    lamp,
    lantern,
    larice,
    loggia,
    shutters,
    steps,
)
from blender_mesh import brass, BOARDS, IRON, OAK, STUCCO, rock, tin, walnut, white
from chapel_parts import rubble
from gabled import Axis, rainpipe, hipped

noce = OAK, 0x744028
scuro = OAK, 0x402824
bruno = BOARDS, 0x662A26
sasso = STUCCO, 0x897C6F
rosso = IRON, 0xFF2336, -0.896


def banchetta_entrance(p, front):
    r = p.r
    # The reception wing and its entrance vestibule are two separate
    # steps in the survey. Fit a second, smaller gable above the door.
    edges = [*range(13, 28)]
    p.wall(r[13:29], p.foot, 1.132, sasso)
    p.wall(r[13:29], 1.132, 1.353, noce)
    pitch = 0.368
    front.gables(
        [13, 14, 15, 16, 17, 22, 23, 24, 25, 26, 27, (r[18], r[22])], 1.353, 5.693, pitch, p.paint
    )
    front.roof(5.693, pitch, 6.741, -0.278, -10.242, 0, noce, 1.744)
    front()
    # Deeply recessed triangular timber truss under the long eaves.
    p.box(scuro, 0, 3.119, -1.162, 11.965, 0.235, 0.727)
    p.polygon(assito, [(-6.039, 3.192, -1.30), (5.969, 3.192, -1.30), (0, 5.497, -1.30)])
    for s in (-1, 1):
        p.rod(larice, (s * 6.42, 3.088, -0.412), (0, 5.41, -0.412), 0.195, count=4)
        p.rod(noce, (s * 2.493, 3.219, -0.419), (s * 3.792, 4.137, -0.419), 0.138, count=4)
        p.rod(larice, (0, 3.218, -0.481), (s * 1.374, 4.993, -0.481), 0.139, count=4)
        p.rod(scuro, (s * 5.752, 3.136, -0.38), (s * 5.752, 3.136, -1.611), 0.196, count=5)
        p.room(s * 4.33, 1.521, 1.343, 1.372, castagno, True, out=-1.347)
        shutters(p, s * 4.33, 1.521, 1.343, 1.372, bruno, -1.357)
        p.room(s * 2.28, 1.521, 0.804, 1.372, castagno, False, out=-1.349)
    p.box(larice, 0, 4.252, -0.453, 0.334, 2.374, 0.283, 0.021)
    p.box(noce, 0, 3.204, -0.479, 12.552, 0.183, 0.176)
    # Raw stone below the stucco and around the porch. Use measured
    # edges even for the short returns. The stone courses are inferred.
    for i in edges:
        a, b = r[i], r[i + 1]
        if dist(a, b) < 0.58:
            continue
        p.face(a, b)
        rubble(p, dist(a, b), min(p.grade[i], p.grade[i + 1]) - 0.048, 1.112, 810 + i, size=0.172)
    for a, b, n in [(15, 18, 2), (22, 23, 2), (23, 28, 3)]:
        p.face(r[a], r[b])
        for i, x in enumerate(bays(dist(r[a], r[b]), n)):
            p.room(x, -0.046, 1.533, 0.659, scuro, i == 1, panes=2, out=0.066)
    p.face(r[23], r[28])
    for x in bays(dist(r[23], r[28]), 3):
        p.room(x, 1.604, 1.371, 1.319, walnut)
        shutters(p, x, 1.604, 1.371, 1.319, bruno)
    front.gables([18, 19, 20, 21], 1.352, 2.711, 0.386, rock)
    front.roof(2.711, 0.386, 2.248, 1.143, -1.454, timber=larice)
    front()
    p.box(noce, 0, 1.947, 0.072, 2.547, 0.331, 0.239)
    for s in (-1, 1):
        p.rod(larice, (0, 2.466, 0.889), (s * 2.041, 1.696, 0.889), 0.146, count=4)
        p.rod(noce, (s * 1.132, 1.739, 0.939), (s * 1.132, 1.739, -0.918), 0.136, count=5)
        p.rod(noce, (s * 1.149, 0.849, -0.042), (s * 1.149, 1.763, 0.863), 0.099, count=5)
        p.box(rock, s * 1.038, 0.151, 0.084, 0.446, 3.224, 0.28)
        lantern(p, s * 1.04, 1.052, 0.251, 1.116)
        front(s * 1.039, 0, 0.221)
        rubble(p, 0.43, -1.23, 1.671, 576 + s, size=0.098)
        front()
    p.box(noce, 0, 1.485, 0.189, 2.114, 0.393, 0.214, 0.032)
    lettering(p, p.signs['stay'], 0, 1.485, 0.307, 1.972, 0.231, (STUCCO, 0xFFE4AC, -0.619))
    p.box(scuro, 0, 0.063, 0.085, 1.714, 2.463, 0.129)
    p.room(0, -1.084, 1.548, 2.337, noce, True, panes=2, out=0.183)
    if p.close:
        for x in (-0.277, 0.277):
            p.box(brass, x, -0.037, 0.303, 0.293, 0.044, 0.057)
            p.box(noce, x / 0.71, -0.966, 0.268, 0.691, 0.164, 0.084)
    steps(p, 0, -1.111, -1.397, 1.839, tread=0.39)
    # HOTEL in red, fixed to two slender silver support rods. The word
    # is read from the verified listing along with the porch name.
    hotel = p.signs['stay'].split()[0]
    for s in (-1, 1):
        p.rod(
            tin, (-4.305 + s * 0.247, 3.931, -1.876), (-4.305 + s * 0.247, 10.845, -1.876), 0.025, count=6
        )
    if p.close:
        for j in range(len(hotel)):
            p.box(tin, -4.305, 10.435 - j * 1.067, -1.896, 0.773, 0.034, 0.06)
        lettering(p, hotel, -4.305, 8.303, -1.797, 0.795, 5.334, rosso, vertical=True)
    p.box(white, -4.305, 5.201, -1.852, 2.765, 0.47, 0.096, 0.032)
    lettering(p, p.signs['stay'].split(' ', 1)[1], -4.305, 5.201, -1.792, 2.454, 0.318, (IRON, 0x12493E))
    if p.close:
        for s in (-1, 1):
            for h in range(6):
                p.box(
                    lamp,
                    s * (0.397 + h * 0.286),
                    2.349 - (0.397 + h * 0.286) * 0.388,
                    0.905,
                    0.071,
                    0.068,
                    0.063,
                )


def banchetta_salone(p, front):
    r = p.r
    # Low stone dining room. The ridge is much shallower than the two
    # entrance roofs and the snow falls away on all four sides.
    p.wall(r[7:14], p.foot, 0.589, rock)
    p.wall(r[7:14], 0.589, 3.358, sasso)
    p.band(r[7:14], 0.679, 0.121, -0.025, 0.138, noce)
    p.band(r[7:14], 3.054, 0.193, -0.058, 0.129, castagno)
    for a, b in ((8, 9), (9, 13)):
        width = dist(r[a], r[b])
        p.face(r[a], r[b])
        rubble(p, width, 0.793, 3.043, 378 + a, 0.023, size=0.189)
        for i, x in enumerate(bays(width, 3)):
            p.room(x, 1.079, 1.977, 1.634, noce, i != 0, panes=3, out=0.065)
            if p.close:
                p.box(noce, x, 2.755, 0.111, 2.167, 0.127, 0.219, 0.029)
        loggia(p, 0, 0.447 if a == 8 else 0.253, width, 1.121, noce, pattern='cross', boxes=2)
    front()
    hipped(p, -11.165, -8.018, 11.461, 10.472, 3.176, 0.217)
    hearth(p, -11.925, 4.019, -7.564, 1.036, 0.597, p.paint)


def banchetta(p):
    assert len(p.r) == 32 and p.ref == '001263/edifc/624'
    r = p.r
    front = Axis(p, 20, 21)
    tower = Axis(p, 20, 21, pi / 2)
    # Follow each setback along the lane. The internal front edge is
    # inferred from the segment that remains visible east of reception.
    corner = front.world(-14.993, -9.965)
    mask = r[:8] + [corner] + r[28:]
    top = p.eave + 6.661 * p.model['pitch']
    p.basement(mask, 0.115)
    p.wall(mask, 0.115, 8.079, p.paint, True)
    tower.gables(
        [*range(7), (r[7], corner), (corner, r[28]), 28, 29, 30, 31],
        8.079,
        top,
        p.model['pitch'],
        p.paint,
        16.561,
    )
    tower.roof(top, p.model['pitch'], 7.753, 14.021, -15.965, 16.561, noce, 1.19)
    # Wide, ochre chimneys and snow guards on both roof planes.
    front()
    for x, z, w, h in (
        (10.21, -19.841, 0.68, 1.53),
        (-1.134, -13.231, 1.08, 1.135),
        (-11.61, -18.703, 0.64, 1.438),
    ):
        hearth(p, x, top - abs(z + 16.561) * p.model['pitch'], z, h, w, p.paint, w > 1)
    if p.close:
        for s in (-1, 1):
            z = -16.561 + s * 6.785
            y = top - 6.785 * p.model['pitch'] + 0.307
            p.rod(tin, (-15.153, y, z), (13.442, y, z), 0.041, count=6)
            for x in bays(28.721, 23):
                p.box(tin, x - 0.877, y - 0.083, z, 0.054, 0.239, 0.062)
    # Raised rooms above the low roofs. The flags face Via del Colle.
    front(0, 0, -9.871)
    for j, x in enumerate(bays(27.729, 9)):
        x -= 0.91
        p.room(x, 7.136, 1.149, 1.185, noce, j % 4 == 2)
        shutters(p, x, 7.136, 1.149, 1.185, bruno)
        # Entrance ridge and chimney hide the central low bays.
        if abs(x) > 3.476:
            p.room(x, 4.586 if x < -4 else 3.994, 1.406, 1.677 if x < 0 else 2.097, castagno, j % 3 == 2)
            shutters(p, x, 4.623 if x < -4 else 4.015, 1.406, 1.617 if x < 0 else 2.008, bruno)
    loggia(p, 9.049, 3.967, 7.723, 1.198, noce, pattern='rail', boxes=1)
    banners(p, 8.675, 4.442, 1.16, ['gold', 'blue', 'it'], 1.74, 1.288)
    for x in (8.236, 11.393):
        p.room(x, 1.128, 1.246, 1.968, castagno, x < 10)
    # Short end gables with two individual first-floor balconies.
    for a, b, sgn in [(5, 7, -1), (29, 31, 1)]:
        c = corner if a == 5 else r[b]
        p.face(r[a], c)
        for j, x in enumerate(bays(dist(r[a], c), 4, 0.564)):
            p.room(x, 7.112, 1.224, 1.226, noce, j == 2)
            shutters(p, x, 7.112, 1.224, 1.226, bruno)
            if j != 0:
                p.room(x, 3.678, 1.464, 2.021, castagno, j == 3)
                shutters(p, x, 3.678, 1.464, 2.021, bruno)
                loggia(p, x, 3.646, 2.177, 0.842, noce, boxes=int(j == 1))
            else:
                p.room(x, 4.284, 1.239, 1.409, noce, True)
            if sgn == 1 or j <= 1:
                p.room(x, 1.598 if sgn < 0 else 0.924, 1.449, 1.477, castagno, j == 1)
                shutters(p, x, 1.598 if sgn < 0 else 0.924, 1.449, 1.477, bruno)
        p.room(0, 9.502, 1.272, 0.974, castagno)
        shutters(p, 0, 9.502, 1.272, 0.974, bruno)
    for a, b in ((0, 2), (3, 5)):
        p.face(r[a], r[b])
        for j, x in enumerate(bays(dist(r[a], r[b]), 5)):
            for k in range(3):
                h = 1.69 + k * 2.73
                p.room(x, h, 1.252, 1.236, noce, (j + k) % 5 == 2, out=0.035)
                shutters(p, x, h, 1.252, 1.236, bruno, 0.037)
    for x in (-14.427, 12.718):
        front(x, 0, -9.957)
        rainpipe(p, [(0, 8.713, 1.322), (0, 8.491, 1.322), (0, 8.107, 0.219), (0, 0.232, 0.219)], 0.061)
    banchetta_salone(p, front)
    banchetta_entrance(p, front)


workshop({'banchetta': banchetta})
