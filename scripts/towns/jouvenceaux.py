"""The chapel and inn in the old village of Jouvenceaux.

Mapped plans and measured grade. Interpret the stone bell wall, plaster
and gallery of painted scenes from the Vallesusa Tesori street views.
The little figures are original shapes in the mesh, not image textures.
See also https://archeocarta.org/sauze-doulx-jovenceaux-to-cappella-santantonio-abate/
"""

from math import pi, cos, sin, dist
from pathlib import Path
from random import Random
import sys

sys.path.insert(0, str(Path(__file__).parent))
from alpine_parts import lantern, hearth, shutters, steps
from architecture import workshop, lettering
from blender_mesh import STUCCO, dark, rock, walnut, snow, white
from campanile import granite, cornice
from chapel_parts import arch, pendant, cross, roundlight, rubble, timber_gate
from gabled import Axis, rainpipe

sand = STUCCO, 0xECCCA3
ivory = STUCCO, 0xE5CDA4
sea = STUCCO, 0x374A48
red = STUCCO, 0x904B39
sienna = STUCCO, 0x63382F
ochre = STUCCO, 0xBA8A4F
flesh = STUCCO, 0xC39372
umber = STUCCO, 0x483027
malachite = STUCCO, 0x64796E


def scene(p, x, y, width, height, bg, n, seed, lower=False):
    """Faded fresco register with chipped lime, borders and painted robes."""
    rng = Random(seed)
    p.panel(sienna, x, y, 0.021, width, height)
    p.panel(ivory, x, y, 0.029, width - 0.068, height - 0.053)
    p.panel(bg, x, y, 0.036, width - 0.128, height - 0.116)
    if not p.close:
        return

    def poly(col, pts, depth):
        p.polygon(col, [(u, v, depth) for u, v in pts])

    def circle(col, u, v, r, z):
        poly(col, [(u + r * cos(i * pi / 6), v + r * sin(i * pi / 6)) for i in range(12)], z)

    for i in range(n):
        h = min(height * 0.83, width / n * 1.94) * rng.uniform(0.81, 1.0)
        u = x + width * ((i + 0.5) / n - 0.5) * 0.923
        v = y - height * 0.406

        def robe(col, outline, depth):
            poly(col, [(u + h * a, v + h * b) for a, b in outline], depth)

        garment = [red, ochre, malachite, ivory, sienna][(i + seed) % 5]
        robe(umber, [(-0.205, 0), (0.183, 0), (0.155, 0.717), (0.044, 0.798), (-0.122, 0.731)], 0.044)
        robe(garment, [(-0.176, 0.039), (0.149, 0.009), (0.132, 0.691), (-0.101, 0.719)], 0.052)
        robe(
            ivory if i % 2 else sienna,
            [(-0.122, 0.073), (-0.038, 0.131), (0.122, 0.64), (0.037, 0.705)],
            0.059,
        )
        circle(ochre, u, v + h * 0.873, h * 0.142, 0.047)
        circle(umber, u, v + h * 0.845, h * 0.116, 0.054)
        circle(flesh, u - h * 0.006, v + h * 0.821, h * 0.076, 0.063)
        robe(
            garment,
            [(-0.113, 0.562), (0.131, 0.43), (0.197, 0.639), (0.12, 0.694), (0.089, 0.574), (-0.124, 0.643)],
            0.067,
        )
        circle(flesh, u - 0.105 * h, v + 0.593 * h, 0.041 * h, 0.074)
    for i in range(round(width * height * 5)):
        u = x + rng.uniform(-0.49, 0.49) * width
        v = y + rng.uniform(-0.493, 0.487) * height
        d = rng.uniform(0.011, 0.059)
        if lower and i % 3 == 0:
            v = y - height * 0.49
            d *= 2.5
        poly(
            sand, [(u - d, v), (u + d, v - d), (u + 0.721 * d, v + d), (u - 0.47 * d, v + 1.138 * d)], 0.083
        )


def bell_wall(p):
    """A thin stone bell gable with sky visible through both lights."""
    p.box(granite, 0, 4.762, 0, 2.181, 3.046, 0.821)
    p.box(cornice, 0, 6.274, 0, 2.263, 0.128, 0.892)
    for r, w, bottom, spring, depth in [(0.52, 1.054, 6.32, 7.959, 0.82), (0.182, 0.465, 8.80, 9.174, 0.52)]:
        top = spring + 1.21 * r
        for s in (-1, 1):
            p.box(granite, s * (w + r) / 2, (bottom + top) / 2, 0, w - r, top - bottom, depth)
        for j in range(12):

            def section(i):
                u = r * cos(pi * i / 12)
                v = spring + r * sin(pi * i / 12)
                return [(u, v, depth / 2), (u, top, depth / 2), (u, top, -depth / 2), (u, v, -depth / 2)]

            p.rings(granite, [section(j), section(j + 1)], close=False)
        if p.close:
            arch(p, 0, spring, depth / 2 + 0.03, r, 0.104, cornice, 12, divided=True)
        p.box(cornice, 0, top + 0.102, 0, 2 * w + 0.086, 0.218, depth + 0.053)
        p.box(snow, 0, top + 0.216, 0, 2 * w + 0.127, 0.051, depth + 0.101)
    p.box(walnut, 0, 7.946, 0, 1.189, 0.201, 0.28)
    pendant(p, 0, 7.197, 0, 2.16, dark)
    p.rod(granite, (0, 9.591, 0), (0, 10.165, 0), 0.546, 0.024, count=4)
    if p.close:
        p.rod(dark, (0, 7.644, 0), (1.247, 7.611, 0.6), 0.038)
        p.rod(dark, (1.235, 7.614, 0.6), (1.101, 4.387, 0.6), 0.016)
        rubble(p, 2.143, 4.532, 6.249, 49, 0.412, 0.235)


def antonio(p):
    assert p.ref == '001259/edifc/969'
    r = p.r
    side = Axis(p, 9, 11)
    axis = Axis(p, side.world(4.28, 0), side.world(4.28, -7.48))
    p.wall(r, p.foot, -0.169, rock, True)
    p.wall(r, -0.169, 3.89, p.paint, True)
    axis.gables(range(len(r)), 3.89, 6.393, 0.453, p.paint)
    axis.roof(6.393, 0.453, 4.862, 2.65, -11.906, beams=1.14)
    p = side()
    rubble(p, 8.611, -0.501, 0.079, 612, size=0.136)
    timber_gate(p, -2.187, 0.11, 0.05, 1.072, 1.897)
    steps(p, -2.187, 0.115, -0.192, 1.394)
    scene(p, -2.596, 3.542, 2.947, 1.789, sea, 4, 3)
    scene(p, -2.596, 2.373, 2.947, 0.712, sienna, 5, 8, True)
    scene(p, 0.075, 3.512, 2.314, 1.764, malachite, 2, 4)
    scene(p, 0.075, 2.341, 2.314, 0.693, red, 4, 1, True)
    scene(p, 2.766, 3.207, 2.976, 2.455, sea, 2, 11, True)
    bell_wall(side(-4.71, 0, -0.471, 0))
    p.face(r[0], r[1])
    rubble(p, dist(r[0], r[1]), -0.763, -0.286, 74, size=0.169)
    timber_gate(p, -1.429, -0.378, 0.072, 1.142, 1.987)
    steps(p, -1.429, -0.377, -0.777, 1.474)
    p.panel(ivory, 1.457, 0.966, 0.072, 1.093, 0.761)
    arch(p, 1.457, 1.344, 0.083, 0.546, 0.111, granite, 11, divided=True)
    for s in (-1, 1):
        p.box(cornice, 1.457 + s * 0.565, 0.96, 0.071, 0.136, 0.816, 0.124)
    scene(p, 0.046, 2.647, 6.569, 1.143, sienna, 10, 7, True)
    for sign in (-1, 1):
        scene(p, sign * 1.938, 3.824, 2.614, 1.201, red, 3, 6)
        scene(p, sign * 1.344, 4.782, 1.414, 0.708, sea, 2, 8)
    roundlight(p, 0, 3.31, 0.688, 4.718, 0.021)
    cross(axis(0, 0, 2.462), 0, 6.492, 0, 0.824, 0.039)


def cheznous(p):
    assert p.ref == '001259/edifc/966'
    r = p.r
    a = Axis(p, 3, 0)
    p.wall(r, p.foot, 0.613, granite, True)
    p.wall(r, 0.613, 4.833, p.paint, True)
    a.gables(range(4), 4.833, 7.878, 0.454, p.paint, centre=-0.288)
    a.roof(7.878, 0.454, 5.917, 0.783, -14.161, x=-0.288, beams=1.23)
    hearth(a(), -1.748, 7.219, -3.306, 1.168, 0.89, white)
    hearth(a(), 0.023, 7.856, -9.796, 0.796, 0.745, white)
    for k in (0, 2, 3):
        p.face(r[k], r[(k + 1) % 4])
        w = dist(r[k], r[(k + 1) % 4])
        rubble(p, w, -0.58, 0.727, 871 + k, size=0.153)
        for j in (-1, 0, 1):
            x = w * j * 0.301
            p.room(x, 3.226, 1.101, 1.457, walnut, j != 1)
            if j != 0:
                shutters(p, x, 3.231, 1.106, 1.441)
            if k != 3 or j:
                p.room(x, 0.891, 1.28, 1.302, walnut, j % 2 == 0)
        if k == 3:
            timber_gate(p, -0.425, 0.63, 0.074, 1.293, 2.135)
            lantern(p, 0.816, 2.586, 0.068)
            steps(p, -0.425, 0.631, 0.372, 1.57)
        if k == 0:
            rainpipe(p, [(-6.526, 5.475, 0.437), (-6.526, 5.048, 0.131), (-6.526, 0.451, 0.131)])
            p.box(walnut, -1.944, 3.081, 0.097, 2.605, 0.439, 0.167)
            lettering(p, p.signs['stay'], -1.944, 3.083, 0.189, 2.346, 0.198, white)
            for x in (-5.584, -2.173, 2.03, 5.743):
                lantern(p, x, 4.441, 0.048, 0.837)
            if p.close:
                for i in range(37):
                    p.rod(
                        (STUCCO, 0xF3B26C, 0.91),
                        (i * 0.361 - 6.49, 4.984, 0.193),
                        (i * 0.361 - 6.49, 5.061, 0.193),
                        0.041,
                        count=6,
                    )
    a()
    p.room(-0.064, 5.567, 1.336, 0.97, walnut, True)
    p.box(walnut, 0, 5.223, 0.121, 4.545, 0.139, 0.216)


workshop({'antonio': antonio, 'cheznous': cheznous})
