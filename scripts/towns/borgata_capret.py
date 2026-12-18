"""Il Capret. Keep the measured L, a working hatch and the deck game.

The bar entrance, dark joinery and white render above a fieldstone base
are visible in the entrance photograph. Roof junctions and the seating
arrangement away from that entrance are estimates.
"""

from math import dist, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from alpine_parts import bays, hearth, lantern, menu, lamp
from blender_mesh import (
    BOARDS,
    GLASS,
    IRON,
    OAK,
    STONE,
    brass,
    dark,
    rock,
    silver,
    snow,
    steel,
    tin,
    walnut,
    white,
    wood,
)
from chapel_parts import rubble
from gabled import Axis, apron, rainpipe

beam = OAK, 0x62412D
board = BOARDS, 0x46312A
old = OAK, 0x382725
joinery = OAK, 0x432C26
table = OAK, 0xBE804A
iron = IRON, 0x222126
ivory = IRON, 0xFFF7E5
bar = BOARDS, 0x673F28
stone = STONE, 0xB5AF9C
wax = GLASS, 0xFFEACA, 0.95


def cupboard(p, x):
    """A small open shelf with flasks and a copper coffee machine."""
    p.box(board, x, 2.076, -0.973, 2.508, 1.855, 0.125)
    for y in (1.551, 2.028, 2.573):
        p.box(table, x, y, -0.799, 2.437, 0.064, 0.319, 0.014)
        p.panel(brass, x, y, -0.633, 2.398, 0.021)
    for row, y in enumerate((1.582, 2.059)):
        for j in range(10):
            if row == 0 and j >= 6:
                break
            u = x + (j - 4.5) * 0.206
            finish = (brass, (GLASS, 0x73512B, 0.3), (GLASS, 0x275444, 0.18), silver)[(row + j * 3) % 4]
            h = (0.193, 0.241, 0.256)[(row + j) % 3]
            p.rod(finish, (u, y, -0.763), (u, y + h, -0.763), 0.061, 0.055, 6)
            p.rod(finish, (u, y + h, -0.763), (u, y + h + 0.072, -0.763), 0.054, 0.018, 6)
            p.rod(brass, (u, y + h + 0.072, -0.763), (u, y + h + 0.142, -0.763), 0.022, count=6)
            p.panel(white, u, y + 0.11, -0.7, 0.093, 0.093)
    p.box(tin, x + 0.695, 1.637, -0.634, 0.746, 0.398, 0.233, 0.033)
    p.box((IRON, 0xA5452F), x + 0.695, 1.828, -0.568, 0.811, 0.221, 0.467, 0.062)
    p.box(silver, x + 0.695, 1.451, -0.557, 0.786, 0.078, 0.53, 0.016)
    for s in (-1, 1):
        u = x + 0.695 + s * 0.163
        p.rod(dark, (u, 1.684, -0.429), (u, 1.756, -0.429), 0.065, count=8)
        p.rod(white, (u, 1.487, -0.404), (u, 1.588, -0.404), 0.048, 0.068, 8)
        p.rod(brass, (u, 1.832, -0.363), (u, 1.832, -0.316), 0.037, count=8)
    for j in range(4):
        u = x - 0.874 + j * 0.199
        p.rod(steel, (u, 2.61, -0.781), (u, 2.741, -0.781), 0.076, 0.062, 8)
        p.rod(silver, (u, 2.74, -0.781), (u, 2.792, -0.781), 0.063, 0.034, 8)


def hatch(p, x):
    # Match the seated server and cloud of steam at the original window.
    for s in (-1, 1):
        u = x + s * 1.166
        p.box(old, u, 2.178, -0.403, 0.155, 1.872, 1.148)
    p.box(walnut, x, 2.991, -0.447, 2.546, 0.171, 1.242)
    p.box(old, x, 1.331, -0.341, 2.523, 0.163, 1.513)
    p.box(table, x, 1.407, 0.092, 2.757, 0.085, 0.844, 0.029)
    if not p.close:
        p.panel(bar, x, 2.144, -0.913, 2.418, 1.849)
        return
    cupboard(p, x)
    for s in (-1, 1):
        u = x + s * 1.017
        p.box(walnut, u, 2.191, 0.086, 0.12, 1.507, 0.184, 0.012)
        p.box(lamp, u, 2.867, -0.442, 0.345, 0.084, 0.41)
        p.rod(iron, (u, 1.112, 0.037), (u, 1.365, 0.348), 0.034, count=5)
    for i in range(3):
        p.box(white, x - 0.715, 1.464 + i * 0.049, 0.183, 0.32, 0.037, 0.225, 0.014)
    p.rod(dark, (x + 0.492, 1.444, 0.162), (x + 0.492, 1.479, 0.162), 0.138, count=12)
    p.rod(white, (x + 0.492, 1.478, 0.162), (x + 0.492, 1.634, 0.162), 0.071, 0.097, 10)
    p.rod(board, (x + 0.492, 1.631, 0.162), (x + 0.492, 1.636, 0.162), 0.081, count=10)


def entrance(p, x, y):
    p.box(board, x, y + 1.244, 0.042, 1.864, 2.753, 0.113)
    p.room(x, y, 1.236, 2.327, old, False, 1, 0.112)
    p.box(old, x, y + 2.438, 0.171, 1.713, 0.328, 0.132)
    lettering(p, 'BAR', x, y + 2.447, 0.247, 0.953, 0.205, ivory)
    lettering(p, 'BAR', x - 0.777, y + 1.634, 0.104, 0.223, 0.853, ivory, True)
    if p.close:
        p.box(joinery, x, y + 0.413, 0.2, 1.179, 0.764, 0.07)
        p.box(tin, x, y + 0.082, 0.224, 1.173, 0.104, 0.073)
        p.rod(brass, (x + 0.424, y + 0.817, 0.253), (x + 0.424, y + 1.332, 0.253), 0.026, count=7)
        for h in (0.872, 1.272):
            p.rod(brass, (x + 0.424, y + h, 0.184), (x + 0.424, y + h, 0.26), 0.021, count=6)
        p.box(dark, x - 0.775, y + 2.133, 0.17, 0.2, 0.274, 0.161, 0.023)
        p.rod(steel, (x - 0.775, y + 2.14, 0.247), (x - 0.775, y + 2.14, 0.269), 0.062, count=9)
        menu(p, x + 1.106, y + 1.273)
        # Crossed cutlery on the dark panel at the entrance.
        u = x + 0.763
        for s in (-1, 1):
            p.rod(
                brass, (u - 0.094 * s, y + 1.709, 0.14), (u + 0.068 * s, y + 1.992, 0.153), 0.019, 0.014, 5
            )
        p.rod(table, (u - 0.058, y + 1.976, 0.151), (u - 0.106, y + 2.072, 0.151), 0.018, 0.027, 6)
        for v in (-0.029, 0, 0.029):
            p.rod(
                table,
                (u + 0.06, y + 1.974, 0.151),
                (u + 0.106 + v, y + 2.074 - v * 0.52, 0.15),
                0.011,
                0.008,
                5,
            )


def front(p, f, top):
    f()
    x, z = f.local(p.detail['deck']['p'])
    assert abs(z - 3.19) < 0.01
    half = dist(p.r[5], p.r[6]) / 2
    # Leave the real opening clear of any opaque surface.
    sill = 1.128
    hx = x + 0.305
    for a, b in [(-half, hx - 1.15), (hx + 1.15, half)]:
        p.panel(p.paint, (a + b) / 2, (top + sill) / 2, 0, b - a, top - sill)
    p.panel(p.paint, hx, (top + 2.98) / 2, 0, 2.3, top - 2.98)
    hatch(p, hx)
    entrance(p, 0.616, 0.317)
    p.room(3.581, 1.129, 2.438, 1.756, joinery, True, 3)
    p.room(-4.101, 1.129, 1.467, 1.737, joinery, True, 2)
    p.room(0.616, 2.995, 1.767, 0.735, joinery, False, 1)
    p.box(bar, hx, 3.456, 0.141, 3.753, 0.738, 0.23, 0.058)
    lettering(p, p.signs['restaurant'], hx, 3.46, 0.271, 3.194, 0.359, ivory)
    if p.close:
        rubble(p, 2 * half, 0.07, 1.121, 284)
        for s in (-1, 1):
            p.box(brass, hx + s * 1.692, 3.457, 0.26, 0.089, 0.089, 0.047, 0.017)
            p.panel(table, hx, 3.456 + s * 0.298, 0.265, 3.566, 0.032)
        for q in (3.581, -4.101):
            p.box(old, q, 2.352, 0.112, 2.379 if q > 0 else 1.467, 0.109, 0.124)
        for q in (-4.879, 2.153, 4.89):
            p.box(joinery, q, top / 2 + 0.538, 0.052, 0.152, top - 1.105, 0.217)
        lantern(p, -0.476, 2.826, 0.083, 0.817)
        lantern(p, 2.122, 3.141, 0.146, 0.94)
        for q in (-4.791, -3.968, 0.019, 1.638, 4.272):
            p.rod(beam, (q, 3.904, 0.062), (q, 3.52, 1.424), 0.098, count=5)
            p.rod(beam, (q, 3.18, 0.048), (q, 3.742, 0.827), 0.087, count=5)
    # The attached deck runs past the narrower east wing. Its open end
    # needs a short outer rail, not another solid room.
    a, b = x - 6.79, -4.985
    for k in range(4):
        u = a + (b - a) * k / 3
        p.box(beam, u, 0.908, 0.023, 0.153, 1.229, 0.168)
        if p.close:
            p.box(tin, u, 0.41, 0.023, 0.165, 0.249, 0.18)
    for y in (0.576, 1.112, 1.486):
        p.box(walnut, (a + b) / 2, y, 0.037, b - a + 0.18, 0.116, 0.188)
    p.box(snow, (a + b) / 2, 1.591, 0.036, b - a + 0.196, 0.103, 0.194, 0.024)


def exterior(p):
    r = p.r
    for i, j, n, y in (
        (0, 2, 3, 0.108),
        (2, 3, 3, 0),
        (3, 4, 4, -0.108),
        (4, 5, 2, -0.104),
        (7, 8, 3, 0.258),
        (8, 9, 2, 1.064),
        (9, 10, 2, 0.52),
    ):
        p.face(r[i], r[j])
        width = dist(r[i], r[j])
        if p.close:
            rubble(p, width, y - 0.291, 1.119, i * 237, 0.006 if i == 0 else 0, 0.218)
        for k, x in enumerate(bays(width, n, 0.466)):
            if (i, k) in ((0, 1), (3, 3), (4, 0)):
                p.room(x, y, 1.211, 2.518, joinery, i == 4, 2)
                if p.close:
                    p.box(board, x, y + 0.388, 0.104, 1.062, 0.634, 0.082)
                    lantern(p, x - 0.811, y + 2.415, size=0.914)
                    p.box(rock, x, y + 0.044, 0.149, 1.439, 0.113, 0.354)
                    if i == 4:
                        menu(p, x + 0.879, y + 1.291)
                continue
            w = min(1.834, (width - 1.003) / n - 0.339)
            p.room(x, max(1.061, y + 1.049), w, 1.506, joinery, (i + k) % 4 != 1, 2 if w < 1.618 else 3)
            if p.close:
                p.box(old, x, max(1.061, y + 1.049) + 1.157, 0.085, w, 0.083, 0.096)
                p.box(beam, x, max(1.061, y + 1.049), 0.115, w + 0.086, 0.089, 0.242)
        if not p.close:
            continue
        for s in (-1, 1):
            p.box(joinery, s * (width / 2 - 0.154), 2.402, 0.05, 0.127, 2.588, 0.158)
        if i in (0, 3, 4):
            apron(p, 0, width + 0.083, -0.126, 0.762, 3.427, 0.31, beam)
            if i == 4:
                # Another business is mapped at this end of the parcel.
                # Do not guess its current trading name on the east door.
                p.box(board, 0, 2.886, 0.116, 1.86, 0.429, 0.127)
                lettering(p, 'BAR', 0, 2.886, 0.191, 1.495, 0.273, white)
        if i in (2, 7, 9):
            rainpipe(
                p,
                [
                    (-width / 2 + 0.27, 3.77, 0.257),
                    (-width / 2 + 0.27, 3.312, 0.122),
                    (-width / 2 + 0.27, y + 0.3, 0.125),
                ],
            )
    p.face(r[7], r[8])
    if p.close:
        for k in range(3):
            x = (k - 1) * 2.542
            p.box(beam, x, 3.377, 0.126, 2.344, 0.382, 0.245, 0.031)
            p.box(snow, x, 3.598, 0.173, 2.456, 0.137, 0.321, 0.037)
            for l in range(10):
                p.box(wood, x + (l - 4.5) * 0.218, 3.361, 0.243, 0.128, 0.271, 0.067, 0.028)


def capret(p):
    p.basement(top=1.128)
    pitch = p.model['pitch']
    ridge = p.eave + 3.88 * pitch
    a = Axis(p, 5, 6, pi / 2)
    b = Axis(p, 0, 2)
    a.gables([3, 4, 6, 7, 8], 1.128, ridge, pitch, p.paint, 2.496)
    a.roof(ridge, pitch, 4.494, 14.369, -5.729, 2.496, joinery, 1.889)
    b.gables([9, 10, 0, 1, 2], 1.128, ridge - 0.035, pitch, p.paint, -0.384)
    b.roof(ridge - 0.035, pitch, 4.871, 0.61, -9.67, -0.384, joinery, 1.678)
    a()
    hearth(p, 1.68, ridge - 0.467, 10.668, 1.181, 0.693, rock, True)
    exterior(p)
    front(p, Axis(p, 5, 6), ridge - pitch * 2.496 - 0.047)


workshop({'capret': capret})
