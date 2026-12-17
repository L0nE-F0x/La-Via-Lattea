"""Hotel Sciatori and Residence Nube d'Argento from their surveyed parcels.

Heights are relative to the median ground. See observations.py for the
sources for the facade, and compounds.py for the three-part property.
"""

from math import pi, dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop, lettering
from alpine_parts import banners, bays, castagno, hearth, lantern, loggia, planter, shutters, steps
from blender_mesh import BOARDS, IRON, OAK, STUCCO, brass, dark, rock, slate, snow, tin, walnut, white
from chapel_parts import rubble
from gabled import Axis, rainpipe, apron

mogano = BOARDS, 0x693729
noce = OAK, 0x552F27
rosso = IRON, 0xE02138, -0.79
ombra = OAK, 0x301F1B
pietra = STUCCO, 0x968A7B


def sciatori_front(p, f):
    # The front rises by almost two metres along the cobbles. The two
    # balconies on the uphill elevation start one floor above the door.
    f()
    if p.close:
        rubble(p, 6.11, 1.921, 2.497, 870, 0.014, size=0.173)
    for x in (-4.396, -1.672, 1.026):
        p.room(x, 2.806, 1.682, 1.397, noce, True, panes=2)
    p.room(3.857, 2.217, 1.331, 2.224, castagno, True)
    p.box(noce, 3.857, 2.489, 0.066, 1.311, 0.446, 0.056)
    p.box(brass, 3.501, 3.194, 0.123, 0.185, 0.033, 0.035)
    # A short timber fence follows the exposed side of the retaining
    # plinth. It leaves the whole upper door approach open.
    if p.close:
        for x in (-6.365, -4.744, -3.123, -1.502):
            p.box(noce, x, 1.306, 0.467, 0.124, 2.821, 0.125)
        for y in (1.828, 2.423):
            p.box(noce, -3.938, y, 0.467, 5.104, 0.145, 0.149, 0.012)
        p.box(snow, -3.938, 2.516, 0.464, 5.096, 0.058, 0.156, 0.017)
        planter(p, -4.556, 2.352, 0.694, 1.313)
        planter(p, -2.127, 2.352, 0.682, 1.198)
    steps(p, 3.857, 2.18, 2.002, 1.758)
    for x in (2.921, 4.826):
        lantern(p, x, 4.049, 0, 0.866)
    for x in (0.32, 1.831):
        p.box(noce, x, 1.873, 0.423, 0.164, 0.939, 0.324)
    p.box(noce, 1.07, 2.303, 0.446, 2.024, 0.123, 0.476, 0.02 if p.close else 0)
    if p.close:
        p.box(snow, 1.07, 2.389, 0.448, 1.956, 0.068, 0.445, 0.025)
    p.box(mogano, 1.204, 6.176, 0.023, 6.884, 2.666, 0.068)
    p.polygon(
        mogano,
        [
            (-5.636, 7.421, 0.041),
            (5.683, 7.421, 0.041),
            (5.683, 8.726, 0.041),
            (0.769, 10.887, 0.041),
            (-5.636, 8.037, 0.041),
        ],
    )
    for i, x in enumerate((-3.633, -0.925, 1.346, 3.779)):
        p.room(x, 5.132, 1.377, 2.098, castagno, i == 0, out=0.061)
        shutters(p, x, 5.121, 1.377, 2.073, mogano, 0.056, 0.303)
    loggia(p, 0.117, 5.052, 10.185, 1.169, noce, pattern='solid')
    banners(p, 0.021, 5.438, 1.117, ['it', 'fr', 'gold', 'blue', 'it', 'fr'], 1.687, 0.939)
    for i, x in enumerate((-2.08, 0.112, 2.88)):
        p.room(x, 7.948, 1.376, 1.49 if i != 1 else 1.968, noce, i == 1, out=0.049)
    loggia(p, 0.199, 7.793, 9.861, 1.107, noce, pattern='solid')
    for x in (-4.589, -2.136, 0.746, 3.198, 4.962):
        top = 10.855 - abs(x - 0.744) * 0.449
        p.box(noce, x, (top + 4.791) / 2, 1.088, 0.168, top - 4.791, 0.178, 0.018 if p.close else 0)
    for t in (-1, 1):
        p.rod(noce, (0.746, 10.698, 1.40), (0.746 + 8.019 * t, 7.084, 1.40), 0.134, count=5)
    # A simple circular name board. No reproduction of the graphic mark.
    if p.close:
        for d, r, finish in ((0.102, 0.734, noce), (0.143, 0.688, white)):
            p.rod(finish, (-5.924, 6.268, d - 0.075), (-5.924, 6.268, d), r, count=20)
        lettering(p, p.signs['stay'].split()[0], -5.924, 6.245, 0.155, 1.189, 0.186, noce)
        for s in (-1, 1):
            p.box(brass, -5.924, 6.247 + s * 0.29, 0.155, 0.698, 0.021, 0.02)


def sciatori(p):
    assert p.ref == '001263/edifc/634' and len(p.r) == 15
    r = p.r
    f = Axis(p, 14, 0)
    pitch = p.model['pitch']
    ridge = p.eave + pitch * 7.134
    p.basement(top=0.059)
    p.wall(r, 0.059, 2.491, rock, True)
    p.wall(r, 2.491, 6.704, p.paint, True)
    f.gables(range(len(r)), 6.704, ridge, pitch, p.paint, 0.773)
    f.roof(ridge, pitch, 8.558, 1.845, -21.407, 0.773, noce, 1.476)
    f()
    hearth(p, -4.446, ridge - 5.219 * pitch, -6.218, 1.692, 0.821, rock, True)
    hearth(p, 2.834, ridge - 2.061 * pitch, -15.217, 1.246, 0.721, rock)
    if p.close:
        for x in (-0.67, 2.17):
            p.rod(tin, (x, 10.291, -4.769), (x, 12.099, -4.769), 0.042, count=7)
        p.box(tin, 0.754, 11.463, -4.776, 3.671, 0.108, 0.117)
        lettering(p, p.signs['stay'].split()[1], 0.754, 11.647, -4.687, 3.49, 0.762, rosso)
    else:
        p.box(tin, 0.753, 11.326, -4.762, 0.088, 1.345, 0.08)
    sciatori_front(p, f)
    # Traces of the downhill basement follow the grade. Avoid putting
    # windows below the bank along San Filippo.
    for a, b, n in ((2, 4, 5), (9, 11, 6)):
        w = dist(r[a], r[b])
        for i, x in enumerate(bays(w, n)):
            # This long wall bends at vertex 10. Use its actual normal.
            t = 0.5 + x / w
            k, l = a, b
            if a == 9:
                joint = dist(r[9], r[10]) / w
                if t < joint:
                    k, l, t = 9, 10, t / joint
                else:
                    k, l, t = 10, 11, (t - joint) / (1 - joint)
            p.face(r[k], r[l], t)
            grade = p.grade[k] * (1 - t) + p.grade[l] * t
            if grade < 0.52:
                p.room(0, 0.85, 1.221, 1.103, noce)
            if grade < -1.05:
                p.room(0, -0.867, 1.036, 0.681, ombra)
            p.room(0, 2.841, 1.417, 1.431, castagno, i % 3 == 0)
            p.room(0, 5.114, 1.391, 1.887, noce, i % 4 == 1)
        p.face(r[a], r[b])
        loggia(p, 0, 5.066, w - 0.26, 1.003, castagno, out=0.032, pattern='solid')
        for u in (-0.452, 0.45):
            p.face(r[a], r[b], u + 0.5)
            rainpipe(
                p, [(0, 7.147, 0.996 if a == 2 else 1.746), (0, 6.89, 0.223), (0, 0.301, 0.223)], 0.046
            )
    # The end overlooking the valley has one more visible level.
    p.face(r[4], r[7])
    for i, x in enumerate(bays(dist(r[4], r[7]), 5)):
        for k in (0, 1):
            p.room(x, -0.984 + 2.025 * k, 1.292, 1.147, noce)
        p.room(x, 2.766, 1.386, 1.557, noce, i in (1, 4))
        p.room(x, 5.089, 1.479, 1.972, noce, i == 0)
    for x in (-1.688, 0.691, 3.024):
        p.room(x, 7.849, 1.171, 1.451, castagno)
    loggia(p, -0.071, 4.948, 13.114, 0.923, noce, pattern='rail', boxes=3)
    loggia(p, 0.42, 7.816, 9.065, 0.956, noce, pattern='solid')
    p.face(r[0], r[1])
    for y in (3.037, 5.501):
        p.room(0, y, 1.213, 1.281, castagno)


ocra = OAK, 0xBA7839
forged = IRON, 0x42413F
intonaco = STUCCO, 0xFFF8E9


def nube_portico(p, f):
    # A long open arcade behind the vertical RESIDENCE sign. Its glazed
    # west return and doorway face the same direction as the source image.
    f()
    apron(p, -3.203, 17.715, -1.98, 1.825, 3.915, 0.352, castagno)
    apron(p, 5.341, 0.628, -5.509, -1.98, 5.157, 0.352, castagno)
    p.box(noce, -3.191, 2.455, 1.256, 17.373, 0.244, 0.223)
    p.box(rock, -5.076, 0.091, 1.254, 12.484, 1.164, 0.333)
    for x in (-11.056, -8.227, -5.11, -2.143, 1.02, 4.783):
        p.box(pietra, x, 1.152, 1.251, 0.276, 2.812, 0.328)
        p.box(rock, x, 0.086, 1.251, 0.418, 1.452, 0.39)
        if p.close:
            p.box(noce, x, 2.284, 1.241, 0.643, 0.11, 0.378, 0.019)
    for i, x in enumerate([-9.628, -6.596, -3.581, -0.611]):
        p.room(x, 0.719, 1.741, 1.436, noce, i % 2, panes=3)
        shutters(p, x, 0.719, 1.741, 1.436, ocra, 0, fraction=0.278)
        if i % 2 != 0:
            planter(p, x, 0.826, 1.331, 1.473, castagno)
    # The slightly thicker stone surround of the small main threshold.
    p.box(rock, 1.677, 0.138, 0.565, 1.181, 1.238, 1.381)
    p.box(rock, 4.508, 0.128, 0.558, 1.161, 1.218, 1.377)
    for s in (-1, 1):
        p.box(rock, 3.101 + s * 1.684, -0.14, 1.136, 0.26, 1.661, 0.984)
        p.box(slate, 3.101 + s * 1.684, 0.677, 1.136, 0.327, 0.085, 1.072, 0.012)
    p.room(3.068, 0.174, 1.381, 2.205, noce, True)
    p.box(mogano, 3.068, 0.584, 0.045, 1.365, 0.742, 0.09)
    p.box(brass, 2.776, 1.226, 0.153, 0.16, 0.046, 0.035)
    p.box(rock, 3.102, -0.198, 0.627, 2.486, 0.729, 1.298)
    steps(p, 3.102, 0.159, -0.256, 2.354, z=1.261)
    lantern(p, 2.145, 2.021, 0, 0.831)
    # Plain lettering derived from the listing in the street guide.
    usage, title = p.signs['stay'].split(' ', 1)
    for j, line in enumerate((usage, title)):
        y = 2.048 - j * 0.356
        p.box(noce, 4.366, y, 0.061, 1.149, 0.266, 0.119, 0.026)
        p.panel(brass, 4.366, y, 0.131, 1.044, 0.185)
        lettering(p, line, 4.366, y, 0.147, 0.963, 0.121, ombra)
    p.rod(noce, (-4.381, -1.041, 1.972), (-4.381, 7.785, 1.972), 0.081, count=8 if p.close else 4)
    p.box(dark, -4.381, 5.458, 1.962, 0.177, 4.667, 0.239)
    p.box(white, -4.381, 5.458, 2.091, 0.766, 4.704, 0.178, 0.034)
    lettering(p, usage, -4.381, 5.458, 2.193, 0.435, 4.274, rosso, True)
    p.box(snow, -4.381, 7.866, 2.076, 0.79, 0.112, 0.288)
    rainpipe(p, [(4.943, 2.535, 1.891), (4.943, 2.256, 1.291), (4.943, 0.311, 1.291)], 0.071)
    # Sloping glass enclosure facing the side entrance.
    f(5.09, 0, -1.612, pi / 2)
    p.room(0, 0.864, 2.284, 1.871, noce, False, panes=1)
    if p.close:
        for x in (-0.958, -0.237, 0.484, 1.205):
            lo, hi = max(-1.104, x - 0.711), min(1.104, x + 0.711)

            def at(u):
                return (u, 1.799 + (x - u) * 1.232, 0.078)

            p.rod(noce, at(lo), at(hi), 0.061, count=4)


def nube_rooms(p, f, tower):
    # The top two floors stop behind the covered pavement. Fit a
    # continuous balcony at the corner and the hipped rain gutter.
    wall = [
        f.world(x, z) for x, z in [(-11.211, -1.628), (5.02, -1.628), (5.02, -11.172), (-11.211, -11.172)]
    ]
    p.wall(wall, 2.643, 7.918, p.paint, True)
    ridge = p.eave + 4.772 * p.model['pitch']
    segments = list(zip(wall, wall[1:] + wall[:1]))
    tower.gables(segments, 7.918, ridge, p.model['pitch'], p.paint, 6.40)
    tower.roof(ridge, p.model['pitch'], 6.383, 5.902, -12.171, 6.40, castagno, 1.278)
    f()
    hearth(p, -6.038, ridge - 0.366, -5.414, 1.639, 0.691, white)
    f(0, 0, -1.628)
    loggia(
        p,
        -3.095,
        5.869,
        18.387,
        1.166,
        forged,
        pattern='iron',
        slab=white,
        left=False,
        right=False,
        joists=False,
    )
    for i, x in enumerate([-9.473, -6.175, -2.854, 0.292, 3.445]):
        for y in (3.872, 5.916):
            h = 2.064 if y > 5 else 1.458
            p.room(x, y, 1.233, h, noce, (i + round(y)) % 3 == 0)
            shutters(p, x, y, 1.233, h, ocra)
        if p.close:
            planter(p, x, 6.535, 1.205, 1.254)
    for a, b in ((1, 2), (3, 0)):
        p.face(wall[a], wall[b])
        loggia(
            p,
            1.096 if a == 3 else -1.102,
            5.869,
            9.547,
            1.122,
            forged,
            pattern='iron',
            slab=white,
            left=a == 3,
            right=a == 1,
            joists=False,
        )
        for i, x in enumerate(bays(9.285, 3)):
            p.room(x, 5.966, 1.014, 1.937, noce, i == 2)
            shutters(p, x, 5.966, 1.014, 1.937, ocra)
        p.room(0, 8.314, 1.033, 0.869, castagno)
    p.face(wall[2], wall[3])
    for i, x in enumerate(bays(16.032, 5)):
        p.room(x, 7.053, 1.178, 1.134, walnut, i == 1)
        shutters(p, x, 7.053, 1.178, 1.134, ocra)
    for x in (-10.957, 4.865):
        f(x, 0, -1.628)
        rainpipe(p, [(0, 7.936, 1.613), (0, 7.628, 0.107), (0, 3.883, 0.107)], 0.047)


def nube(p):
    assert p.ref == '001263/edifc/341' and len(p.r) == 7
    r = p.r
    l = p.annexes['001263/edifc/424']
    d = p.annexes['001263/edifc/514']
    assert len(l) == 12 and len(d) == 5 and r[1] == l[11] and r[6] == d[4]
    f = Axis(p, 1, 2)
    tower = Axis(p, 1, 2, pi / 2)
    full = [*r[1:], *d[:2], *l[1:11]]
    p.basement(full, 0.857)
    p.wall(full, 0.857, 2.907, p.paint, True)
    # The south wing has an independently pitched roof and a low side
    # door. The seam below the taller block is not a second facade.
    back = [*r[3:], *d[:2], l[1], l[2], l[3], f.world(-15.772, -6.029), r[3]]
    p.wall(back, 2.907, 5.434, intonaco)
    tower.gables(list(zip(back, back[1:])), 5.434, 7.292, 0.335, intonaco, 11.061)
    tower.roof(7.292, 0.335, 5.853, 9.646, -16.719, 11.061, noce, 1.529)
    p.face(r[3], r[4])
    p.box(rock, -0.568, 1.58, 0.019, 2.694, 1.543, 0.062)
    p.room(-0.234, 0.436, 1.245, 2.155, castagno, out=0.052)
    steps(p, -0.234, 0.405, 0.027, 1.572)
    lantern(p, 0.653, 2.322)
    p.face(r[4], r[5])
    p.box(rock, 0, 1.668, 0.01, 10.09, 1.626, 0.078)
    for x in (-2.371, 0.098, 2.468):
        p.room(x, 1.314, 1.173, 1.001, noce, x > 1, out=0.062)
        shutters(p, x, 1.314, 1.173, 1.001, ocra, 0.069)
        p.room(x, 3.112, 1.271, 2.046, castagno, x < 0)
        shutters(p, x, 3.112, 1.271, 2.046, ocra)
    loggia(p, 0.091, 3.04, 8.418, 1.121, noce, pattern='rail', slab=white)
    for x in (-3.719, -0.532):
        top = 7.25 - abs(x) * 0.335
        p.box(rock, x, (top + 2.913) * 0.5, 0, 0.547, top - 2.913, 0.061)
    rainpipe(p, [(-5.151, 5.121, 0.742), (-4.946, 4.728, 0.15), (-4.946, 0.06, 0.15)])
    for a, b, n in ((r[5], r[6], 4), (r[6], d[0], 4)):
        p.face(a, b)
        for x in bays(dist(a, b), n):
            p.room(x, 1.197, 1.302, 1.318, noce)
            p.room(x, 3.617, 1.249, 1.525, castagno, x < 0)
            shutters(p, x, 3.617, 1.249, 1.525, ocra)
    # Boxed stair return in the survey's small western extension.
    f()
    apron(p, -14.961, 8.758, -11.293, -4.777, 5.189, 0.306)
    apron(p, -12.196, 3.669, -6.678, -0.342, 4.336, 0.204)
    f.shed_walls(l[3:8], 2.907, -11.293, 5.189, 0.306, intonaco)
    f.shed_walls(l[7:10], 2.907, -6.678, 4.336, 0.204, intonaco)
    for a, b, n in ((l[6], l[7], 2), (l[7], l[8], 1), (l[8], l[9], 1)):
        p.face(a, b)
        for x in bays(dist(a, b), n):
            p.room(x, 1.093, 1.003, 1.227, noce)
    f.shed_walls([l[9], l[10], r[1], r[2], r[3]], 2.907, -1.98, 3.915, 0.352, p.paint)
    nube_rooms(p, f, tower)
    nube_portico(p, f)


workshop({'sciatori': sciatori, 'nube': nube})
