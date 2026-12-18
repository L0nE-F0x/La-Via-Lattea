"""Borgata ticket office and two lift-side sheds, in metres.

BDTRE gives us unusually useful detail here, including the stepped returns
of the ticket hall. The arrangement of the individual windows, terminal
housing, cladding and joinery is inferred. No commercial decals or logos.
"""

from math import dist, hypot
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from alpine_parts import bays, lantern
from blender_mesh import BOARDS, GLASS, IRON, OAK, brass, dark, silver, snow, steel, tin, walnut, white
from gabled import Axis, rainpipe

birch = OAK, 0xBF8D62
beam = OAK, 0x4C3124
larch = BOARDS, 0x704731
marine = IRON, 0x123869
ink = IRON, 0x182434
enamel = IRON, 0xF4F1E8
amber = IRON, 0xEDAD32
light = GLASS, 0xFFF4D8, 0.93
screen = GLASS, 0x2D85AF, 0.76


def machine(p):
    """Outer dimensions match the sales volume generated in shops.py."""
    x = -1.714
    p.box(ink, x, 1.285, 0.338, 1.197, 2.484, 0.676, 0.047 if p.close else 0)
    p.box(enamel, x, 1.409, 0.673, 1.146, 2.21, 0.094, 0.023)
    p.panel(marine, x, 2.401, 0.724, 1.079, 0.155)
    p.panel(dark, x - 0.183, 1.877, 0.73, 0.627, 0.516)
    p.panel(screen, x - 0.183, 1.881, 0.736, 0.584, 0.458)
    if not p.close:
        return
    lettering(p, 'CASSA AUTOMATICA', x, 2.4, 0.731, 0.977, 0.069, enamel)
    # Touch screen and mountain outline, distinct from the physical buttons.
    p.polygon(light, [(x - 0.431, 1.846, 0.742), (x - 0.19, 1.846, 0.742), (x - 0.313, 2.014, 0.742)])
    p.polygon(light, [(x - 0.314, 1.836, 0.744), (x - 0.026, 1.836, 0.744), (x - 0.153, 2.058, 0.744)])
    p.panel(amber, x - 0.189, 1.748, 0.741, 0.279, 0.072)
    p.box(tin, x - 0.183, 1.325, 0.73, 0.623, 0.465, 0.035, 0.012)
    p.box(dark, x - 0.341, 1.404, 0.747, 0.236, 0.185, 0.036, 0.016)
    p.panel(brass, x - 0.341, 1.41, 0.768, 0.185, 0.025)
    p.panel(enamel, x - 0.055, 1.339, 0.751, 0.236, 0.329)
    for i in range(3):
        for j in range(4):
            p.panel(
                dark if j != 3 else marine, x - 0.12 + i * 0.064, 1.427 - j * 0.061, 0.756, 0.049, 0.04
            )
    p.box(marine, x + 0.336, 1.648, 0.729, 0.382, 0.804, 0.033)
    for j, word in enumerate(['TICKET', 'POINT']):
        lettering(p, word, x + 0.336, 1.775 - j * 0.16, 0.751, 0.31, 0.137, enamel)
    p.box(ink, x + 0.331, 1.186, 0.744, 0.374, 0.239, 0.048, 0.016)
    p.panel(amber, x + 0.331, 1.186, 0.77, 0.241, 0.048)
    p.panel(marine, x, 0.471, 0.73, 1.116, 0.257)
    p.box(tin, x, 0.309, 0.644, 1.127, 0.074, 0.184)
    for s in (-1, 1):
        p.panel(silver, x + s * 0.542, 1.326, 0.725, 0.026, 1.838)


def wicket(p, x, width, base, finish):
    """Deep glazed light with a writing shelf and low handover slot."""
    y = base + 0.886
    p.room(x, y, width, 1.483, beam, True, 2, 0.024)
    p.box(finish, x, y, 0.147, width + 0.063, 0.111, 0.334, 0.029 if p.close else 0)
    if p.close:
        p.panel(beam, x, y + 1.102, 0.095, width, 0.078)
        p.box(dark, x, y + 0.185, 0.134, 0.496, 0.173, 0.069, 0.033)
        p.panel(steel, x, y + 0.207, 0.174, 0.396, 0.049)
        for s in (-1, 1):
            a = x + s * width * 0.345
            p.box(beam, a, y + 0.739, 0.077, 0.06, 1.47, 0.101)
            p.rod(dark, (a, y - 0.259, 0.025), (a, y - 0.062, 0.264), 0.027, count=5)


def hall(p, front):
    front()
    # Recessed counter, two timber wickets, column returns and soffit.
    p.box(larch, 0.85, 0.633, 0.026, 3.976, 0.883, 0.091)
    for x in (-2.772, -0.887, 0.905, 2.73):
        p.box(beam, x, 1.855, 0.088, 0.195, 3.531, 0.196)
    for x in (0.013, 1.818):
        wicket(p, x, 1.59, 0.173, birch)
    machine(p)
    p.box(beam, 0, 3.291, 3.493, 6.394, 0.396, 0.309)
    p.box(beam, 0, 2.855, 0.122, 5.871, 0.512, 0.213)
    p.box(marine, 0, 2.855, 0.265, 5.793, 0.472, 0.112, 0.029)
    lettering(p, p.signs['service'], -0.816, 2.855, 0.327, 2.64, 0.316, enamel)
    p.box(amber, 0, 2.633, 0.314, 5.709, 0.039, 0.035)
    if not p.close:
        return
    p.box(larch, 0, 3.51, 1.653, 6.202, 0.084, 3.501)
    for x in (-2.814, -1.916, -0.907, 0, 0.942, 1.883, 2.816):
        p.box(walnut, x, 3.415, 1.758, 0.113, 0.137, 3.394)
    for x in (-1.428, 1.428):
        p.box(dark, x, 3.398, 1.438, 0.474, 0.146, 0.474, 0.057)
        p.box(light, x, 3.319, 1.438, 0.387, 0.038, 0.387, 0.017)
    for x in (-2.686, 2.686):
        p.box(brass, x, 3.268, 3.641, 0.183, 0.183, 0.058, 0.023)
        p.rod(beam, (x, 2.615, 3.111), (x, 3.251, 3.444), 0.084, count=5)
    for x in (0.984, 1.526, 2.068):
        p.polygon(amber, [(x - 0.169, 2.751, 0.326), (x + 0.169, 2.751, 0.326), (x, 2.967, 0.326)])
    # In the outer eave, a separate identifier faces the arrival flat.
    p.face(p.r[16], p.r[18])
    p.box(marine, 0, 2.731, 0.127, 3.814, 0.417, 0.162, 0.036)
    lettering(p, 'SKIPASS', 0, 2.731, 0.224, 2.285, 0.288, enamel)
    # A wall-mounted piste diagram without copied print or advertising.
    p.face(p.r[9], p.r[10])
    p.box(beam, 0, 1.895, 0.071, 1.992, 1.488, 0.158, 0.047)
    p.panel(white, 0, 1.892, 0.158, 1.886, 1.39)
    p.panel(marine, 0, 2.45, 0.166, 1.863, 0.238)
    lettering(p, 'PISTE', 0, 2.442, 0.177, 1.054, 0.137, enamel)
    for grade, path in p.detail['board']:
        mat = (steel, marine, (IRON, 0xBC2431), ink, tin)[grade]
        depth = 0.17 + grade * 0.003
        width = 0.006 if grade == 4 else 0.009
        pts = [((u - 0.5) * 1.768, 1.253 + v * 1.033) for u, v in path]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            d = hypot(x1 - x0, y1 - y0)
            if d < 0.003:
                continue
            dx, dy = (y1 - y0) * width / d, (x0 - x1) * width / d
            p.polygon(
                mat,
                [
                    (x0 + dx, y0 + dy, depth),
                    (x1 + dx, y1 + dy, depth),
                    (x1 - dx, y1 - dy, depth),
                    (x0 - dx, y0 - dy, depth),
                ],
            )
        if grade == 4:
            for x, y in (pts[0], pts[-1]):
                p.panel(dark, x, y, depth + 0.004, 0.052, 0.052)
                p.panel(amber, x, y, depth + 0.008, 0.034, 0.034)


def office(p):
    r = p.r
    roof = [*r[:9], *r[17:]]
    p.basement(top=0.396)
    p.wall(r, 0.396, p.eave - 0.155, p.paint, True)
    p.slab(roof, p.eave - 0.201, p.eave, beam, snow, True)
    p.trim(roof, p.eave, 0.308)
    p.band(roof, p.eave - 0.383, 0.224, 0.016, 0.174, larch, True)
    front = Axis(p, 12, 13)
    hall(p, front)
    for i, j, n, base in (
        (5, 6, 4, 0.236),
        (4, 5, 4, 0),
        (2, 4, 1, -0.431),
        (1, 2, 2, -0.541),
        (21, 0, 1, -0.44),
    ):
        p.face(r[i], r[j])
        width = dist(r[i], r[j])
        for k, x in enumerate(bays(width, n, 0.739)):
            if (i, k) in ((4, 0), (1, 1)):
                p.room(x, base, 1.187, 2.285, beam, True, 2)
                lantern(p, x + 0.852, 2.164 + base)
            else:
                p.room(x, base + 1.047, 1.76, 1.295, beam, (i + k) % 4 == 0, 3)
        if p.close:
            rainpipe(
                p,
                [
                    (width / 2 - 0.248, p.eave - 0.17, 0.221),
                    (width / 2 - 0.248, p.eave - 0.56, 0.146),
                    (width / 2 - 0.248, base + 0.138, 0.146),
                ],
            )
    p.face(r[8], r[9])
    p.room(0, 0.227, 1.36, 2.429, beam, False)
    if p.close:
        p.box(walnut, 0, 0.637, 0.086, 1.28, 0.693, 0.104)
        p.rod(brass, (0.378, 1.044, 0.146), (0.378, 1.494, 0.146), 0.031)
        for y in (1.067, 1.477):
            p.rod(brass, (0.378, y, 0.032), (0.378, y, 0.157), 0.018)
        p.box(beam, 0, 2.71, 0.15, 1.582, 0.134, 0.359)
        lantern(p, -0.931, 2.211, size=0.89)
    p.face(r[16], r[18])
    for x in (-0.917, 0.917):
        wicket(p, x, 1.638, 0.073, walnut)
    # Lower, darker wing alongside the ticket windows.
    for i in (19, 20):
        p.face(r[i], r[i + 1])
        w = dist(r[i], r[i + 1])
        p.box(larch, 0, 1.741, 0.028, w, 3.564, 0.081)
        p.room(0, 0.951, w - 0.52, 1.491, beam, i == 19, 4, 0.082)
        if p.close:
            for s in (-1, 1):
                p.box(beam, s * (w / 2 - 0.128), 1.692, 0.116, 0.188, 3.752, 0.224)
            p.box(walnut, 0, 0.936, 0.193, w - 0.326, 0.155, 0.356, 0.029)
    front()
    p.extrude_x(tin, 2.924, 13.686, [(3.146, 4.342), (3.343, 4.342), (3.796, 2.426), (3.563, 2.426)])
    p.extrude_x(snow, 2.912, 13.699, [(3.338, 4.352), (3.458, 4.352), (3.911, 2.425), (3.781, 2.425)])
    if p.close:
        for x in (3.316, 4.683, 6.047, 7.139, 8.881, 10.376, 11.802, 13.254):
            p.rod(beam, (x, 3.04, 4.197), (x, 3.378, 2.76), 0.103, count=5)


def cabin(p, left, right, centre, half, front, back):
    """Hut against a lift clearance. Follow even the clipped rear edges."""
    a = Axis(p, left, right)
    pitch = p.model['pitch']
    ridge = p.eave + (half - 0.39) * pitch
    p.basement(top=0.322)
    finish = BOARDS, int(p.model['color'], 16)
    a.gables(range(len(p.r)), 0.322, ridge, pitch, finish, centre)
    a.roof(ridge, pitch, half, front, back, centre, beam, 0.992)
    if not p.close:
        a(centre)
        p.rod(tin, (0, ridge, back + 0.717), (0, ridge + 1.343, back + 0.717), 0.041, count=4)
        return
    p.band(p.r, 0.307, 0.132, -0.012, 0.079, beam, True)
    for j, pt in enumerate(p.r):
        nxt = p.r[(j + 1) % len(p.r)]
        w = dist(pt, nxt)
        if w < 0.725:
            continue
        p.face(pt, nxt)
        y0, y1 = [ridge - abs(a.local(q)[0] - centre) * pitch - 0.226 for q in (pt, nxt)]
        for k in range(int((min(y0, y1) - 0.475) / 0.197)):
            p.panel(walnut if k % 3 else beam, 0, 0.517 + k * 0.197, 0.012, w, 0.024)
        for s, y in [(-1, y0), (1, y1)]:
            p.box(beam, s * (w / 2 - 0.091), (y + 0.32) / 2, 0.023, 0.142, y - 0.307, 0.144, 0.014)
    a(centre)
    # Slender aerial with a two-point brace anchored through the ridge.
    p.rod(steel, (0, ridge - 0.21, back + 0.717), (0, ridge + 0.704, back + 0.717), 0.043, count=7)
    p.rod(dark, (0, ridge + 0.688, back + 0.717), (0, ridge + 1.343, back + 0.717), 0.019, count=5)
    p.rod(tin, (0, ridge + 0.386, back + 0.717), (0, ridge - 0.104, back + 1.051), 0.018, count=5)


def window(p, i, j, width, lights, entry=False):
    p.face(p.r[i], p.r[j])
    if entry:
        p.room(0, 0.006, width, 2.206, beam, lights, 2, 0.035)
        if p.close:
            p.box(larch, 0, 0.435, 0.106, width - 0.146, 0.756, 0.058)
            p.box(brass, width * 0.317, 1.104, 0.177, 0.037, 0.268, 0.096)
            lantern(p, -width / 2 - 0.213, 2.037, size=0.829)
    else:
        p.room(0, 1.056, width, 1.184, beam, lights, 2 if width < 2 else 4, 0.039)
        if p.close:
            p.box(birch, 0, 1.022, 0.096, width + 0.11, 0.079, 0.227)
            p.box(beam, 0, 2.267, 0.073, width + 0.134, 0.093, 0.191)


def nuova(p):
    cabin(p, 0, 1, 0, 1.56, 0.473, -3.059)
    window(p, 0, 1, 1.753, True)
    window(p, 1, 2, 1.184, True)
    window(p, 8, 0, 1.041, False, True)


def argento(p):
    cabin(p, 14, 15, -2.36, 3.196, 0.442, -5.326)
    window(p, 16, 17, 2.274, True)
    window(p, 17, 0, 1.097, False, True)
    window(p, 15, 16, 3.615, True)
    window(p, 13, 15, 1.366, True)


workshop({'cassabg': office, 'casello': argento, 'gabbiotto': nuova})
