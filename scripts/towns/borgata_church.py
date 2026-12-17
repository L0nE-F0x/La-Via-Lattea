"""Chiesa di Visitazione di Maria Vergine above Via del Colle.

The regional footprint includes the projecting portal and the sacristy
at the back. The two diocesan photographs guide the proportions of the
eaves, the small porch and the stone bell wall above the main ridge.
"""

from math import cos, sin, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from blender_mesh import GLASS, IRON, STUCCO, black, brass, dark, rock, slate, snow, walnut
from chapel_parts import arch, cross, pendant, pietra, rubble, timber_gate
from gabled import Axis, rainpipe

beam = IRON, 0x372C2B
band = STUCCO, 0xBBAF98
limestone = STUCCO, 0xD7CEBA


def bell_wall(front, crest):
    # Open from front to rear. The voussoirs follow the reveals rather
    # than painting an arch on a closed rectangle.
    crest += 0.39
    for s in (-1, 1):
        p = front(0, crest, -3.44)
        p.box(rock, s * 0.821, 0.731, 0, 0.651, 3.836, 0.65)
        for side in (-1, 1):
            front(s * 0.821, crest, -3.44, 0 if side > 0 else pi)
            rubble(p, 0.65, -0.873, 2.62, 173 + int(s * 3 + side), 0.326, 0.124)
        front(s * 1.147, crest, -3.44, s * pi / 2)
        rubble(p, 0.65, -0.877, 2.65, 700 + s, 0, 0.138)
    front(0, crest, -3.44)
    # Front and back of the round head and its capstone.
    n = 15 if p.close else 7
    for i in range(n):
        a, b = pi * i / n, pi * (i + 1) / n
        arching = [
            (0.499 * cos(a), 1.996 + 0.498 * sin(a)),
            (0.499 * cos(b), 1.996 + 0.498 * sin(b)),
            (0.499 * cos(b), 2.66),
            (0.499 * cos(a), 2.66),
        ]
        p.rings(rock, [[(x, y, z) for x, y in arching[::-1]] for z in (-0.318, 0.318)])
    for face in (-1, 1):
        front(0, crest, -3.44, pi if face < 0 else 0)
        arch(p, 0, 1.994, 0.344, 0.502, 0.211, limestone, 15, divided=True)
        p.polygon(rock, [(-1.145, 2.634, 0.325), (1.145, 2.634, 0.325), (0, 3.231, 0.325)])
        if p.close:
            rubble(p, 0.966, 2.668, 2.958, 61 + face, 0.329, 0.114)
            p.box(walnut, 0, 1.79, 0, 1.416, 0.157, 0.309, 0.021)
    front.roof(crest + 3.332, 0.485, 1.28, -3.019, -3.857, timber=slate, gutter=False)
    front(0, crest, -3.44)
    p.box(walnut, 0, 1.802, 0, 1.313, 0.182, 0.299)
    p.box(beam, 0, 1.62, 0, 0.57, 0.23, 0.26)
    pendant(p, 0, 0.77, 0, 1.91, (IRON, 0x594A39))
    for x in (-0.192, 0.192):
        p.rod(dark, (x, 1.71, 0), (x * 0.5, 1.316, 0), 0.029, count=6)
    cross(p, 0, 3.38, 0, 0.926, 0.057)


def visitazione(p):
    assert p.ref == '001263/edifc/639' and len(p.r) == 17
    r = p.r
    front = Axis(p, 7, 8)
    slope = p.model['pitch']
    crest = p.eave + slope * 3.57
    p.wall(r, p.foot, -0.12, pietra, True)
    p.wall(r, -0.12, 1.5, p.paint, True)
    # Use the full survey outline for the walls. The rear slope extends
    # over a recessed wall beside the sacristy with visible timber braces.
    front.gables([0, 1, 2, 3, 4, 5, 9, 10, 14, 15, 16], 1.49, crest, slope, p.paint)
    p.wall([r[6], r[9]], 1.49, crest - 1.3, p.paint)
    # The gap above the porch follows the skew main face.
    front()
    (u, v), (x, z) = map(front.local, [r[6], r[9]])
    p.polygon(
        p.paint,
        [
            (u, crest - 1.35, v),
            (x, crest - 1.35, z),
            (x, crest - x * slope - 0.08, z),
            (0, crest - 0.08, (v + z) / 2),
            (u, crest + u * slope - 0.08, v),
        ],
    )
    front.gables([11, 12, 13], 1.49, crest, slope, p.paint)
    front.roof(crest, slope, 4.321, -1.52, -14.321, beams=1.08, gutter=False)
    # Only the right pitch continues over the sacristy.
    front()
    for h, t, surf in [(0, 0.158, beam), (0.047, 0.061, slate), (0.168, 0.13, snow)]:

        def section(a):
            y = crest - a * slope + h
            return [(a, y - t, -14.318), (a, y, -14.318), (a, y, -8.199), (a, y - t, -8.199)]

        p.rings(surf, [section(4.318), section(6.483)])
    for s in (-1, 1):
        end = -14.318 if s < 0 else -8.19
        rainpipe(p, [(s * 4.349, crest - 2.25, -1.55), (s * 4.349, crest - 2.25, end)], 0.07)
        for x in [1.898, 3.621]:
            p.box(beam, x * s, crest - x * slope - 0.206, -2.504, 0.207, 0.245, 2.04)
    p.box(beam, 0, crest - 0.213, -2.04, 0.242, 0.279, 1.397)
    for k in range(6):
        z = -8.38 - k * 1.12
        p.rod(beam, (4.17, crest - 2.235, z), (6.42, crest - 3.338, z), 0.083, count=5)
    rainpipe(p, [(6.51, crest - 3.314, -8.24), (6.51, crest - 3.314, -14.38)], 0.07)
    # Low gabled vestibule with copper downpipes and a semicircle
    # of bronze glazing over the panelled chestnut entrance.
    porch = 2.94
    front.gables([6, 7, 8], 1.49, porch, 0.436, p.paint)
    front.roof(porch, 0.436, 2.32, 0.521, -2.964, timber=beam)
    front()
    for s in [-1, 1]:
        rainpipe(
            p,
            [
                (s * 2.37, 1.889, 0.264),
                (s * 1.588, 1.719, 0.107),
                (s * 1.588, -0.331, 0.107),
                (s * 1.588, -0.439, 0.24),
            ],
            0.039,
        )
        if p.close:
            for i in [0.056, 1.667]:
                p.box(beam, s * 1.591, i, 0.098, 0.132, 0.036, 0.097)
            p.rod(beam, (s * 1.028, 2.296, -0.065), (s * 1.03, 2.296, 0.52), 0.064, count=5)
    p.box(rock, 0, -0.526, 0.128, 2.25, 0.165, 0.638, 0.019)
    p.box(pietra, 0, -0.441, 0.097, 2.036, 0.068, 0.514, 0.014)
    timber_gate(p, 0, -0.395, 0.008, 1.515, 1.966)
    for finish, radius, out in [(walnut, 0.849, 0.062), ((GLASS, 0x39322E, 0.188), 0.77, 0.083)]:
        p.polygon(
            finish,
            [
                (radius * cos(i * pi / 18), 1.591 + 0.832 * radius * sin(i * pi / 18), out)
                for i in range(19)
            ],
        )
    if p.close:
        for i in range(9):
            a = pi * (i + 0.5) / 9
            p.rod(beam, (0, 1.596, 0.102), (0.77 * cos(a), 1.598 + 0.635 * sin(a), 0.102), 0.014, count=4)
        p.box(beam, 0, 1.651, 0.121, 1.724, 0.059, 0.065)
        # A small notice and the pair of brass pulls.
        p.panel(limestone, -0.465, 0.985, 0.199, 0.237, 0.31)
        p.panel(band, -0.47, 1.08, 0.206, 0.17, 0.023)
    p.face(r[6], r[9])
    p.box(pietra, 0, 3.451, 0.028, 1.132, 1.236, 0.106)
    p.box(beam, 0, 3.411, 0.086, 0.843, 1.087, 0.103)
    p.panel((GLASS, 0x2E3D4B, 0.12), 0, 3.45, 0.152, 0.742, 0.956)
    if p.close:
        for x in (-0.201, 0, 0.201):
            p.box(beam, x, 3.45, 0.178, 0.022, 1.002, 0.022)
        for y in (3.21, 3.67):
            p.box(beam, 0, y, 0.184, 0.738, 0.02, 0.02)
        # Only the opening of the inscription is legible in the photo.
        lettering(p, 'D O M', 0, 5.096, 0.017, 0.58, 0.147, (IRON, 0x594933))
        for i, w in enumerate([0.338, 0.814, 0.575]):
            p.panel(brass, 0, 4.885 - i * 0.132, 0.02, w, 0.036)
    # Small barred side opening with a reveal and a deep stone sill.
    p.face(r[13], r[14], 0.46)
    p.box(pietra, 0, 1.766, 0.033, 0.872, 1.347, 0.095)
    p.panel(black, 0, 1.77, 0.087, 0.63, 1.139)
    if p.close:
        for j in range(-2, 3):
            p.rod(walnut, (j * 0.119, 1.252, 0.097), (j * 0.119, 2.316, 0.097), 0.015, count=4)
        p.box(pietra, 0, 1.136, 0.1, 0.917, 0.092, 0.232)
    bell_wall(front, crest)


workshop({'visitazione': visitazione})
