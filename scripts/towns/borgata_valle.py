"""Valleverde. Five staggered apartment blocks and the two buried garages.

Plans and door clearances arrive from valleverde.py. Reuse the same textures
as the other buildings. Only model individual rail staves at street range.
"""

from math import dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import along, pairs, workshop
from alpine_parts import bays
from blender_mesh import OAK, BOARDS, STUCCO, black, rock, snow, dark, white, slate, tin

cherry = OAK, 0x6E382B
umber = OAK, 0x42291D
mahogany = BOARDS, 0x53291E
cement = STUCCO, 0xB7B2A4
chalk = STUCCO, 0xDFDBD2
siena = STUCCO, 0xAA6B52
rollers = [(OAK, t) for t in (0xBE702B, 0xE99F43, 0xCD8444, 0xB66B2C, 0xDB963A)]


def pitched(p):
    """Gutters follow each inset, including the two offset end planes."""
    v = p.detail['verts']
    ids = p.detail['indices']
    center, (u, n), half, across = p.detail['axis']
    pitch = p.model['pitch']

    def cross(pt):
        return (pt[0] - center[0]) * n[0] + (pt[1] - center[1]) * n[1]

    def y(pt):
        return p.eave + pitch * (across - abs(cross(pt))) - 0.088

    def point(i, h):
        x, z, dy = v[i]
        return (x, p.eave + dy + h, z)

    p.at()
    border = {}
    for l, m, r in zip(ids[::3], ids[1::3], ids[2::3]):
        p.polygon(snow, [point(i, 0.168) for i in (l, m, r)])
        if p.close:
            p.polygon(umber, [point(i, -0.186) for i in (r, m, l)], shade=0.8)
        for a, b in ((l, m), (m, r), (r, l)):
            if (b, a) in border:
                del border[b, a]
            else:
                border[a, b] = True
    for a, b in border:

        def facet(m, h, j):
            p.polygon(m, [point(a, h), point(b, h), point(b, j), point(a, j)])

        facet(slate, -0.19, 0.036)
        facet(snow, 0.036, 0.168)
        if p.close:
            facet(mahogany, -0.294, -0.19)
    for a, b in pairs(p.detail['outline'], True):
        za, zb = cross(a), cross(b)
        path = [a, b]
        if za * zb < 0:
            path.insert(1, along(a, b, za / (za - zb)))
        for l, r in pairs(path):
            p.polygon(
                p.paint,
                [
                    (l[0], p.eave - 0.356, l[1]),
                    (r[0], p.eave - 0.356, r[1]),
                    (r[0], y(r), r[1]),
                    (l[0], y(l), l[1]),
                ],
            )
    for t in (-0.49, 0.27):
        x, z = [center[j] + u[j] * (half * t) - n[j] * 1.81 for j in (0, 1)]
        h = y((x, z))
        p.box(tin, x, h + 0.349, z, 0.498, 0.742, 0.521)
        p.box(dark, x, h + 0.731, z, 0.31, 0.235, 0.38)
        p.box(slate, x, h + 0.867, z, 0.653, 0.117, 0.649)
        p.box(snow, x, h + 0.977, z, 0.666, 0.111, 0.654)


def screens(p, x, y, w, j, patio=True):
    # Wooden roller shutters. Several snow-season shutters are fully
    # closed, a few reveal the transoms and light from rooms behind.
    h = 2.18 if patio else 1.276
    opening = (0.065, 0.073, 0.04, 0.119, 0.063, 0.753, 0.21, 0.928, 0.048, 0.514, 0.033)[j % 11]
    left = h * (1 - opening)
    m = rollers[j % len(rollers)] if patio else cherry
    p.room(x, y, w, h, umber, opening > 0.47, 3 if w > 1.82 else 2, out=0.018)
    p.panel(m, x, y + h - left / 2 - 0.043, 0.123, w - 0.121, left - 0.023)
    if p.close:
        # Side tracks, slatted highlights, projecting blind box.
        for s in (-1, 1):
            p.panel(umber, x + s * (w / 2 - 0.044), y + h / 2, 0.132, 0.066, h)
        if patio:
            for i in range(1, round(left / 0.19)):
                p.panel(m, x, y + h - i * 0.19, 0.127, w - 0.131, 0.012, 0.762)
        p.box(mahogany, x, y + h + 0.081, 0.091, w + 0.153, 0.162, 0.241)
        p.panel(cherry, x, y + h - left - 0.023, 0.135, w - 0.104, 0.049)


def railing(p, w, y):
    z = 1.286
    if not p.close:
        p.panel(mahogany, 0, y + 0.523, z, w, 0.545)
        p.box(umber, 0, y + 1.051, z, w, 0.115, 0.091)
        return
    for h in (0.136, 0.953):
        p.box(dark, 0, y + h, z, w, 0.062, 0.079)
    for x in (-w / 2, 0, w / 2):
        p.box(dark, x, y + 0.497, z - 0.053, 0.057, 1.11, 0.062)
    p.box(cherry, 0, y + 1.044, z, w + 0.066, 0.093, 0.134)
    p.box(snow, 0, y + 1.111, z, w + 0.038, 0.045, 0.107)
    # The thin, shaded returns remain visible when looking along a row.
    for i, x in enumerate(bays(w, round(w / 0.179))):
        mat = cherry if i % 5 else mahogany
        p.panel(mat, x, y + 0.554, z + 0.057, 0.093, 0.833)
        for s in (-1, 1):
            u = x + s * 0.046
            p.polygon(
                mat,
                [
                    (u, y + 0.137, z + 0.057),
                    (u, y + 0.137, z),
                    (u, y + 0.971, z),
                    (u, y + 0.971, z + 0.057),
                ][::s],
                shade=0.78,
            )
    for s in (-1, 1):
        x = s * (w / 2 - 0.042)
        for h in (0.139, 1.037):
            p.box(umber, x, y + h, z / 2, 0.074, 0.094, z)
        for j in range(1, 7):
            t = j * z / 7
            p.polygon(
                cherry,
                [
                    (x, y + 0.13, t - 0.056),
                    (x, y + 0.13, t + 0.056),
                    (x, y + 1, t + 0.056),
                    (x, y + 1, t - 0.056),
                ][::-s],
            )


def walkway(p, w, y, d, stair):
    # The approach steps interrupt both the concrete parapet and its rails.
    def rail(x, width):
        p.extrude_x(
            cement,
            x - width / 2,
            x + width / 2,
            [
                (y + dy, z)
                for z, dy in (
                    (-0.046, -1.071),
                    (d - 0.459, -1.071),
                    (d + 0.109, 0.279),
                    (d - 0.132, 0.279),
                    (d - 0.215, 0.01),
                    (-0.046, 0.01),
                )
            ],
        )
        p.box(umber, x, y + 0.876, d - 0.019, width, 0.106, 0.119)
        if p.close:
            p.box(tin, x, y + 0.426, d - 0.094, width, 0.05, 0.075)
            for u in bays(width, max(2, round(width / 1.51)), 0.082):
                p.box(tin, x + u, y + 0.533, d - 0.083, 0.054, 0.844, 0.059)

    p.box(snow, 0, y + 0.051, d * 0.55, w, 0.097, d * 0.87)
    if not stair:
        rail(0, w)
        return
    assert w > 4.21
    for s in (-1, 1):
        rail(s * (w + 1.56) / 4, (w - 1.56) / 2)
        a = (s * 0.797, y + 0.88, d - 0.038)
        b = (a[0], y - 0.289, d + 1.683)
        p.rod(umber, a, b, 0.079, count=4)
        p.rod(cherry, (a[0], y - 0.05, a[2]), (a[0], y - 1.21, b[2]), 0.147, count=4)
        for t in (0.02, 0.5, 0.974):
            p.box(cherry, a[0], y + 0.377 - t * 1.171, a[2] + t * 1.72, 0.103, 1.017, 0.127)
    for i in range(6):
        h = y + 0.014 - i * 0.191
        z = d + 0.056 + i * 0.301
        p.box(umber, 0, h, z, 1.644, 0.082, 0.324)
        if p.close:
            p.box(snow, 0, h + 0.066, z, 1.541, 0.048, 0.273)


def apartment(p, w, bottom, seed, stair):
    count = max(1, round(w / 3.34))
    for i in range(4):
        y = bottom + i * 2.81
        d = 1.219 if i else 2.352
        p.box(chalk, 0, y - 0.092, d / 2, w, 0.184, d + 0.073)
        if i:
            railing(p, w - 0.117, y)
            p.box(mahogany, 0, y - 0.105, d + 0.053, w + 0.023, 0.193, 0.077)
            if p.close:
                for s in (-1, 1):
                    p.box(chalk, s * (w / 2 - 0.072), y + 1.216, 0.687, 0.109, 2.596, 0.131)
                    p.box(white, s * (w / 2 - 0.105), y + 2.563, 0.664, 0.16, 0.205, 1.34)
        else:
            # Raked concrete fascia of the external walkway.
            walkway(p, w, y, d, stair)
        for k, x in enumerate(bays(w, count)):
            screens(p, x, y + 0.106, min(w / count * 0.797, 2.791), seed + i * 7 + k * 9)
            if p.close and k:
                p.box(siena, x - w / count / 2, y + 1.257, 0.344, 0.166, 2.612, 0.737)


def flats(p):
    r = p.detail['outline']
    bottom = p.eave - 11.24
    p.wall(r, p.foot, bottom - 0.194, rock, True)
    p.wall(r, bottom - 0.194, p.eave - 0.356, p.paint, True)
    pitched(p)
    for j, (a, b, garden, doors) in enumerate(p.detail['walls']):
        p.face(a, b)
        w = dist(a, b)
        if garden:
            assert not doors
            apartment(p, w, bottom, j * 13, (p.model['landmark'], j) in (('valleuno', 9), ('valledue', 9)))
        else:
            n = max(1, round(w / 3.11))
            for i, x in enumerate(bays(w, n)):
                for k in range(4):
                    if k < 2 and any(abs(x - u) < 2.539 for u in doors):
                        continue
                    screens(
                        p,
                        x,
                        bottom + k * 2.81 + 0.834,
                        min(w / n * 0.562, 1.596),
                        j + 3 * i + k * 7,
                        False,
                    )
            if w > 3.1 and p.close:
                x = -w / 2 + 0.193
                if not any(abs(x - u) < 1.68 for u in doors):
                    p.box(tin, x, bottom + 5.506, 0.122, 0.087, 11.212, 0.092)
                    for y in (0.55, 4.247, 8.493):
                        p.box(umber, x, bottom + y, 0.107, 0.122, 0.109, 0.206)


def vents(p, x, y, z, w, h):
    p.box(tin, x, y, z, w, h, 0.086)
    p.panel(black, x, y, z + 0.053, w - 0.091, h - 0.072)
    if p.close:
        for dx in bays(w - 0.109, round(w / 0.132)):
            p.panel(umber, x + dx, y, z + 0.063, 0.027, h - 0.097)
        for dy in bays(h - 0.077, round(h / 0.083)):
            p.panel(tin, x, y + dy, z + 0.07, w - 0.118, 0.024)


def garage(p):
    main = p.ref == '001263/edi_min/3'
    assert len(p.r) == (84 if main else 6)
    p.at()
    for f in p.detail['faces']:
        p.polygon(snow, [(x, y + 0.141, z) for x, y, z in f])
    for a, b, i in p.detail['walls']:
        x, y, z = a
        u, h, v = b
        w = dist((x, z), (u, v))
        p.at()
        p.polygon(cement, [(x, p.foot, z), (u, p.foot, v), (u, h, v), (x, y, z)])
        p.polygon(snow, [a, b, (u, h + 0.141, v), (x, y + 0.141, z)])
        if (main and not 3 <= i <= 18) or w < 0.013:
            continue
        p.face((x, z), (u, v))

        def beam(m, z, d, l, r):
            def step(x, y):
                return [(x, y + l, z), (x, y + r, z), (x, y + r, z + d), (x, y + l, z + d)]

            p.rings(m, [step(-w / 2 - 0.011, y), step(w / 2 + 0.011, h)])

        top = 1.11 if main else 0.916
        if not p.close:
            p.polygon(
                umber,
                [
                    (-w / 2, y + top - 0.172, -0.113),
                    (w / 2, h + top - 0.172, -0.113),
                    (w / 2, h + top, -0.113),
                    (-w / 2, y + top, -0.113),
                ],
            )
            beam(chalk, -0.034, 0.191, -0.18, 0.301)
            if w > 0.375:
                p.box(dark, -w / 2, y + top * 0.539, -0.141, 0.091, top + 0.077, 0.094)
            continue
        beam(slate, -0.046, 0.18, -0.219, -0.091)
        beam(cement, -0.237, 0.365, -0.091, 0.218)
        beam(snow, -0.233, 0.361, 0.213, 0.32)
        # Short retaining wall crowned with two horizontal timber rails.
        # The hotel side has a lower rail and a separate ventilation strip.
        beam(umber, -0.168, 0.138, top - 0.134, top)
        beam(snow, -0.178, 0.151, top, top + 0.064)
        beam(mahogany, -0.145, 0.096, 0.464, 0.569)
        if w < 0.52:
            continue
        p.box(dark, -w / 2, y + top * 0.539, -0.141, 0.085, top + 0.077, 0.094)
        if w > 2.124:
            p.box(tin, 0, (h + y + top) * 0.5, -0.142, 0.072, top + 0.077, 0.078)
        if main and i in (5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17):
            p.box(chalk, -w / 2, (p.foot + y - 0.223) * 0.5, 0.022, 0.161, y - 0.223 - p.foot, 0.115)
            if w > 1.909 and (i not in (8, 15) or h > 0.222):
                vents(p, 0, (y + h) * 0.5 - 0.64, 0.042, w - 0.693, 0.424)
    # Narrow above-ground ventilators on the garden. Locate them with
    # the actual terrace grade so the concrete hoods stand clear of snow.
    if main:
        for i in (5, 8):
            a, b = p.r[i : i + 2]
            for t in (0.15, 0.452, 0.814):
                x, z = along(a, b, t)
                _, y, _ = min(
                    (v for f in p.detail['faces'] for v in f), key=lambda v: dist((x, z), (v[0], v[2]))
                )
                p.face(a, b, t=t, out=-1.12)
                p.box(cement, 0, y + 0.118, 0, 1.958, 1.074, 0.793)
                p.box(rock, 0, y + 0.694, 0, 2.197, 0.128, 1.034)
                p.box(snow, 0, y + 0.832, 0, 2.2, 0.172, 1.042)
                if p.close:
                    vents(p, 0, y + 0.465, 0.406, 1.625, 0.259)


workshop(
    dict(
        prato=garage,
        corsia=garage,
        **{k: flats for k in ('valleuno', 'valledue', 'vallecurva', 'valletre', 'vallequattro')},
    )
)
