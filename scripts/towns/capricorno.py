"""Chalet Il Capricorno, the timber lodge above Sauze d'Oulx.

See the operator's winter end elevation at /orsa-maggiore-cafe/ and
summer /terraces/. The sloping plan tapers into the hillside. Keep the
dining terrace clear for the separately grounded furniture and visitors.
"""

from math import dist, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
from architecture import workshop, lettering
from alpine_parts import castagno, hearth, lantern, loggia, menu, shutters, steps
from blender_mesh import BOARDS, STUCCO, rock, slate, walnut, tin, white
from chapel_parts import rubble, timber_gate
from gabled import Axis, apron

larice = BOARDS, 0x573020
lamp = STUCCO, 0xF9BD4D, 0.65


def capricorno(p):
    assert p.ref == '001259/edifc/956'
    r = p.r
    a = Axis(p, 8, 9)
    front = Axis(p, 9, a.world(8.58, -13.03))
    # Keep the irregular lower storey against the scarp. The gabled
    # section above it is shorter, with the roof ridge running north.
    p.slab(r, p.foot, 2.651, rock, cap=slate)
    for i in range(len(r)):
        start, end = r[i], r[(i + 1) % len(r)]
        p.face(start, end)
        rubble(
            p,
            dist(start, end),
            min(p.grade[i], p.grade[(i + 1) % len(r)]) - 0.173,
            2.628,
            180 + i,
            size=0.224,
        )
    p = a()
    p.box(larice, -1.332, 4.822, -6.535, 17.828, 4.472, 11.532)
    top = 9.973
    for s in (-1, 1):
        p = a(7.578 if s > 0 else -10.246, 0, -6.535, s * pi / 2)
        p.polygon(larice, [(-5.767, 7.024, 0.016), (5.767, 7.024, 0.016), (0, top, 0.016)])
        for x in [-3.05, 0, 3.05]:
            p.room(x, 3.037, 1.213, 1.897, castagno, x != 0, out=0.047)
            p.room(x, 5.71, 1.065, 1.348, castagno, x == 0, out=0.044)
            shutters(p, x, 5.732, 1.06, 1.309, z=0.05)
        p.room(0, 7.896, 1.293, 0.812, walnut, True, out=0.037)
        if s > 0:
            loggia(p, 0, 2.789, 10.937, 1.067, walnut, pattern='rail')
            p.box(castagno, -1.67, 3.545, 1.083, 5.326, 0.597, 0.121)
            lettering(p, 'RISTORANTE', -1.67, 3.534, 1.16, 4.674, 0.449, lamp)
    front.roof(top, 0.495, 6.674, 0.585, -19.798, beams=1.34)
    p = a()
    hearth(p, -4.953, 9.187, -8.151, 1.927, 0.967, rock, True)
    hearth(p, 2.769, 8.91, -4.415, 1.733, 0.632, rock)
    for i, x in enumerate([-7.194, -4.137, -0.885, 2.52, 5.534]):
        p.room(x, 2.984, 2.698, 2.111, castagno, i % 2 == 1, 3, out=-0.751)
        p.room(x, 5.603, 1.396, 1.177, walnut, i % 3 == 0, out=-0.751)
        shutters(p, x, 5.591, 1.39, 1.18, z=-0.758)
    loggia(p, -0.791, 2.781, 16.905, 1.696, walnut, out=-0.747, pattern='cross', slab=rock)
    for x in (-7.731, -4.643, -1.477, 1.871, 5.248, 7.536):
        p.box(walnut, x, 0.568, 0.456, 0.154, 4.294, 0.172)
    apron(p, -0.317, 17.429, -0.513, 1.236, 2.773, 0.169)
    for x in (-6.271, -3.234, 3.481, 6.579):
        if x < 4:
            p.room(x, -0.583, 2.329, 2.315, walnut, True, 3, out=0.046)
        lantern(p, x, 1.929, 0.097)
    timber_gate(p, 0.138, -0.239, 0.062, 1.927, 2.155)
    steps(p, 0.138, -0.249, -0.864, 2.285)
    menu(p, -1.438, 0.896, 0.105)
    for key, x, y, width in [
        ('stay', 0.144, 5.347, 7.023),
        ('restaurant', 3.516, 3.428, 4.637),
        ('bar', -4.589, 2.183, 6.796),
    ]:
        z = {'bar': 1.327, 'restaurant': 1.007, 'stay': -0.662}[key]
        p.box(castagno, x, y, z, width, 0.519, 0.137)
        lettering(
            p, p.signs[key], x, y, z + 0.08, width - 0.457, 0.397, lamp if key != 'restaurant' else white
        )
    if p.close:
        for x in (-7.98, -1.96, 1.971, 7.241):
            p.rod(tin, (x, 2.786, 0.877), (x, 4.843, -0.734), 0.062, count=6)


workshop({'capricorno': capricorno})
