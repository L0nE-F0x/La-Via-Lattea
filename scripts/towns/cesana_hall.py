"""Casa del Comune. Fit the splayed corner and projecting council loggia
to Piazza Vittorio Amedeo. The Comune photograph fixes the open shutters,
stone arcade, flanking arches and upper turret. Rear bays are inferred.
"""

from math import atan, dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from alpine_parts import banners, castagno, hearth, lantern, shutters
from architecture import workshop, lettering
from blender_mesh import GLASS, STUCCO, STONE, walnut, dark, slate, snow
from campanile import dial
from chapel_parts import roundlight, timber_gate
from gabled import Axis, hipped, rainpipe

panna = STUCCO, 0xF3E4C4
ocre = STUCCO, 0xE5B769
ceppo = STONE, 0x9C9587
silver = STUCCO, 0xC2BEAE
grigio = STUCCO, 0x948976


def scuro(p, x, sill, w=1.48, h=1.967, z=0, trim=True):
    if trim:
        p.panel(ocre, x, sill + h / 2, z + 0.022, w + 0.511, h + 0.379)
        if p.close:
            p.polygon(
                silver,
                [
                    (x - w * 0.67, sill + h + 0.068, z + 0.045),
                    (x + w * 0.67, sill + h + 0.068, z + 0.045),
                    (x, sill + h + 0.428, z + 0.045),
                ],
            )
    p.room(x, sill, w, h, castagno, out=z + 0.038)
    shutters(p, x, sill, w, h, castagno, z + 0.076)
    p.box(ceppo, x, sill, z + 0.108, w + 0.373, 0.112, 0.236)


def balcone(p):
    p.box(ceppo, 0, 1.93, 0.399, 4.592, 0.25, 1.248)
    for y, h in [(1.97, 0.198), (3.156, 0.204)]:
        p.box(silver, 0, y, 0.96, 4.394, h, 0.211)
    if p.close:
        for i in range(-9, 10):
            x = i * 0.221
            p.rod(silver, (x, 2.064, 0.961), (x, 2.622, 0.961), 0.108, 0.051, count=7)
            p.rod(silver, (x, 2.622, 0.961), (x, 3.074, 0.961), 0.051, 0.094, count=7)
    for s in [-1, 1]:
        p.box(ceppo, s * 2.07, 2.582, 0.424, 0.283, 1.226, 1.075)
        p.box(silver, s * 2.07, 2.608, 0.915, 0.361, 1.411, 0.339)
    banners(p, -0.04, 2.543, 1.16, ['it', 'blue'], spacing=1.453, size=1.51)


def corner(p):
    axis = Axis(p, 20, 23)
    # A broad, clipped octagon continuing the chamfer between the two wings.
    ring = [
        (-2.279, 0.09),
        (2.279, 0.09),
        (5.39, -3.342),
        (5.39, -7.459),
        (2.093, -10.487),
        (-2.154, -10.487),
        (-5.239, -7.522),
        (-5.239, -3.218),
    ]
    plan = [axis.world(x, z) for x, z in ring]
    p.wall(plan, -1.467, 2.074, ceppo, True)
    p.wall(plan, 2.074, 11.96, panna, True)
    for y, h, d in [
        (1.981, 0.273, 0.259),
        (5.84, 0.197, 0.127),
        (9.89, 0.184, 0.223),
        (11.74, 0.234, 0.457),
    ]:
        p.band(plan, y, h, -0.054, d, silver, True)
    for i, a in enumerate(plan):
        b = plan[(i + 1) % 8]
        p.face(a, b)
        for x in (-0.965, 0.965):
            p.room(x, 10.16, 1.151, 1.366, dark)
            if p.close:
                p.box(grigio, x, 10.041, 0.041, 1.386, 0.164, 0.213)
        if i == 0:
            for x in (-1.094, 1.094):
                roundlight(p, x, -1.442, 1.711, 0.867, 0.107)
                timber_gate(p, x, -1.389, 0.139, 1.423, 2.244)
            roundlight(p, 0, 1.987, 1.963, 4.194, 0.08)
            balcone(p)
            dial(p, 0, 5.85, 0.164, 0.472)
            scuro(p, 0, 6.236, 1.648, 2.241)
        elif i == 7:
            roundlight(p, 0, -1.324, 1.87, 0.814, 0.064)
            scuro(p, 0, 2.716, 1.679, 1.721, trim=False)
            p.box(silver, 0, 4.586, 0.006, 4.341, 0.173, 0.353)
            for j, text in enumerate(['CASA', 'DEL', 'COMVNE']):
                lettering(p, text, 0, 8.935 - j * 0.94, 0.053, 0.445 * len(text), 0.529, dark)
        elif i == 1:
            for y in (2.77, 6.324):
                scuro(p, 0, y)
    p = axis()

    def roof(y, w):
        return [(x * w, y, (z + 5.13) * w - 5.13) for x, z in ring]

    p.rings(walnut, [roof(11.8, 1.195), roof(12.132, 1.192)])
    p.rings(slate, [roof(12.132, 1.193), roof(14.713, 0.073)])
    p.rings(snow, [roof(12.246, 1.195), roof(14.865, 0.076)])
    if p.close:
        for a, b in zip(roof(12.249, 1.195), roof(14.866, 0.076)):
            p.rod(snow, a, b, 0.057, count=5)


def palazzo(p):
    assert p.ref == '001074/edifc/1750'
    axis = Axis(p, 18, 20)
    p.basement(top=0.719, finish=ceppo)
    main = p.r[9:] + p.r[:3]
    p.wall(main, 0.719, 9.692, p.paint, True)
    p.wall(main, 9.692, 10.23, castagno, True)
    p.wall(p.r[2:10], 0.719, 8.119, p.paint)
    p.slab(main, 10.12, 10.235, walnut)
    # The large main hip terminates behind the walls of the turret.
    hipped(axis(), -2.518, -6.138, 20.55, 14.207, 10.311, 0.419)
    hipped(axis(), 8.271, -11.849, 12.754, 9.065, 10.31, 0.407)
    hipped(axis(), 6.051, -17.413, 10.383, 13.136, 8.113, 0.472)
    # Lower return, facing the little street behind the town hall.
    for i in range(3, 9):
        a, b = p.r[i : i + 2]
        if dist(a, b) > 2.75:
            wall = p.face(a, b)
            for y in (1.191, 4.578):
                scuro(wall, 0, y, 1.041, 1.573)
    p = axis()
    for j, x in enumerate([-9.971, -6.281, -2.603, 1.327, 5.407]):
        for i, y in enumerate([0.344, 3.553, 6.911]):
            y -= max(0, j - 1) * 0.172
            if j == 4:
                p.panel(ocre, x, 5.36, 0.034, 2.79, 8.423)
                if i == 2:
                    roundlight(p, x, 6.397, 1.765, 8.191, 0.063)
                else:
                    p.room(x, y, 1.787, 1.814, out=0.083)
                p.box(grigio, x, y, 0.14, 2.086, 0.127, 0.27)
            else:
                scuro(p, x, y, 1.428, 1.76)
    for x in [-11.63, -4.541, 3.612]:
        rainpipe(p, [(x, 10.097, 0.923), (x, 9.324, 0.188), (x, -0.401, 0.188)])
    for x in [-6.183, -3.491, -0.799]:
        a = axis.world(x, -2.922)
        p.at(a[0], 11.779, a[1], axis.angle, atan(0.419))
        p.box(slate, 0, 0, 0, 1.336, 0.212, 1.66)
        p.box((GLASS, 0x576879, 0.12), 0, 0.117, 0, 1.17, 0.072, 1.446)
    hearth(axis(), -7.959, 11.812, -7.941, height=2.416)
    for i, n in [(17, 3), (23, 3), (12, 1), (16, 1)]:
        a, b = p.r[i], p.r[(i + 1) % len(p.r)]
        for j in range(n):
            if i == 23 and j == 0:
                continue
            wall = p.face(a, b, (j + 0.5) / n)
            for y in [0.994, 4.07, 7.353]:
                scuro(wall, 0, y, 1.639, 1.819)
    lantern(p.face(p.r[23], p.r[0]), 1.606, 2.33)
    corner(p)


workshop({'palazzocesana': palazzo})
