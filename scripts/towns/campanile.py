"""Bell towers and parish details in the local frame of a mapped facade."""

from math import cos, pi, sin

from architecture import lettering
from blender_mesh import GLASS, STONE, STUCCO, black, brass, dark, rock, walnut, white
from chapel_parts import arch, pendant

granite = STONE, 0xA7A096
cornice = STONE, 0xBBB2A2
ash = STUCCO, 0xB4B1AB
bronze = GLASS, 0x574B3E, 0.07


def chain(p, x, bottom, top, size=0.29, stone=ash, z=0):
    n = max(1, round((top - bottom) / size))
    h = (top - bottom) / n
    if p.close:
        for j in range(n):
            w = h * (1.17 if j % 2 else 0.83)
            p.panel(stone, x - (w / 2 if x > 0 else -w / 2), bottom + (j + 0.5) * h, z + 0.022, w, h)
    else:
        p.panel(stone, x - (h / 2 if x > 0 else -h / 2), (top + bottom) / 2, z + 0.016, h, top - bottom)


def dial(p, x, y, z, r, face=white):
    p.rod(ash, (x, y, z), (x, y, z + 0.035), 1.07 * r, count=28)
    p.rod(face, (x, y, z + 0.032), (x, y, z + 0.048), r, count=28)
    if p.close:
        for i, roman in enumerate(
            ('XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI')
        ):
            a = i * pi / 6
            lettering(
                p, roman, x + 0.8 * r * sin(a), y + 0.8 * r * cos(a), z + 0.057, 0.36 * r, 0.21 * r, black
            )
    for a, length in ((pi / 3, 0.71), (1.55, 0.48)):
        p.rod(
            dark,
            (x, y, z + 0.075),
            (x + length * r * sin(a), y + length * r * cos(a), z + 0.075),
            0.061 * r,
            0.014 * r,
            count=6,
        )
    p.rod(brass, (x, y, z + 0.066), (x, y, z + 0.117), 0.071 * r, count=7)


def rose(p, x, y, z, r):
    p.rod(rock, (x, y, z), (x, y, z + 0.042), r * 1.12, count=24)
    p.rod((GLASS, 0x263241, 0.18), (x, y, z + 0.03), (x, y, z + 0.064), r, count=24)
    arch(p, x, y, z + 0.073, r * 0.88, r * 0.07, dark, 28, 2 * pi)
    if not p.close:
        return
    for k in range(8):
        a = k * pi / 4
        p.rod(
            dark, (x, y, z + 0.08), (x + r * 0.93 * cos(a), y + r * 0.93 * sin(a), z + 0.08), 0.016, count=5
        )
        arch(
            p,
            x + r * 0.62 * cos(a),
            y + r * 0.62 * sin(a),
            z + 0.084,
            r * 0.208,
            r * 0.023,
            brass,
            12,
            2 * pi,
        )
    arch(p, x, y, z + 0.084, r * 0.36, r * 0.044, dark, 18, 2 * pi)


def bells(axis, x, z, base, side, finish, trim=ash, ratio=0.21):
    """An open belfry. Square corner piers and four curved reveals."""
    p = axis(x, base, z)
    d, r = side / 2, side * ratio
    spring = side * 0.74
    top, sill = side * 1.12, side * 0.28
    ledge = side * 0.18
    p.box(finish, 0, sill / 2, 0, side, sill, side)
    p.box(trim, 0, 0, 0, side + 0.19, 0.19, side + 0.19, 0.034)
    p.box(rock, 0, sill, 0, side + 0.07, 0.079, side + 0.07)
    for i in (-1, 1):
        for j in (-1, 1):
            p.box(finish, i * (d + r) / 2, (sill + top) / 2, j * (d + r) / 2, d - r, top - sill, d - r)
    p.box(dark, 0, spring + 0.32, 0, side - 0.26, 0.31, side - 0.26)
    p.box(walnut, 0, spring - 0.12, 0, side * 0.73, 0.15, 0.18)
    for a, h in [(-0.144, 0), (0.13, 0.13)]:
        pendant(p, side * a, spring - 1.13 + h, 0, side * 0.68, bronze)
    n = 15 if p.close else 7
    for i in range(4):
        axis(x, base, z, i * pi / 2)
        # Form the arch out of deep wedges. The sky and bells are visible
        # from each side through the actual opening between the piers.
        for j in range(n):

            def ring(k):
                a = k * pi / n
                u, y = r * cos(a), spring + r * sin(a)
                return [(u, y, d), (u, top, d), (u, top, d - ledge), (u, y, d - ledge)]

            p.rings(finish, [ring(j), ring(j + 1)], close=False)
        if p.close:
            arch(p, 0, spring, d + 0.017, r, 0.051, trim, 18)
            for j in (-1, 1):
                p.box(trim, j * (r + 0.026), (spring + sill) / 2, d + 0.011, 0.052, spring - sill, 0.027)
            for j in range(5):
                u = (j - 2) * r * 0.39
                p.rod(dark, (u, sill, d - 0.116), (u, sill + 0.31, d - 0.116), 0.024, count=4)
            p.box(dark, 0, sill + 0.31, d - 0.116, r * 2, 0.045, 0.046)
    axis(x, base, z)
    for j, w in enumerate([0.086, 0.23, 0.38]):
        p.box(trim, 0, top + j * 0.095, 0, side + w, 0.105, side + w, 0.021)
    axis(x, 0, z)
    return base + top + 0.23


def gallery(p, half, bottom, top, missing=None, rail=True, lights=3):
    # Double or triple round-headed lights cut through all four outer walls. The
    # centre is open, with a real bell and the thickness of the reveals.
    assert lights in (2, 3)
    pitch, r, spring = 1.015, 0.41, top - 0.836
    windows = [(i - (lights - 1) / 2) * pitch for i in range(lights)]
    piers = [(-1, -pitch / 2), (1, pitch / 2)] if lights == 3 else [(0, 0)]
    p.box(granite, 0, bottom + 0.358, 0, half * 2, 0.716, half * 2)
    p.box(walnut, 0, top - 0.472, 0, half * 1.79, 0.224, 0.184)
    if p.close:
        pendant(p, 0, top - 1.541, 0, 2.54)
    base = p.matrix.copy()
    from mathutils import Matrix

    for i in range(4):
        p.matrix = base @ Matrix.Rotation(i * pi / 2, 4, 'Y')
        h = top - bottom - 0.716
        for j in [-1, 1]:
            end = windows[-1] + r
            p.box(granite, j * (half + end) * 0.5, top - h / 2, half - 0.177, half - end, h, 0.354)
        for j, u in piers:
            if (i, j) != missing:
                if p.close and not rail:
                    x, z = u, half - 0.183
                    p.rod(cornice, (x, top - h, z), (x, spring, z), 0.127, count=10)
                    p.box(cornice, x, spring, z, 0.34, 0.175, 0.392)
                    p.box(cornice, x, top - h + 0.083, z, 0.32, 0.166, 0.36)
                else:
                    p.box(cornice, u, top - h / 2, half - 0.183, pitch - 2 * r, h, 0.367)
            if not rail and p.close:
                p.box(granite, u, top - 0.418, half - 0.183, pitch - 2 * r, 0.836, 0.367)
        for x in windows:
            n = 11 if p.close else 4
            for j in range(n):

                def ring(k):
                    a = k * pi / n
                    u = x + cos(a) * r
                    y = spring + sin(a) * r
                    return [(u, y, half), (u, top, half), (u, top, half - 0.37), (u, y, half - 0.37)]

                p.rings(granite, [ring(j), ring(j + 1)], close=False)
            if p.close:
                arch(p, x, spring, half + 0.017, r, 0.095, cornice, 11, divided=True)
                for s in [-1, 1]:
                    p.box(cornice, x + s * r, spring, half + 0.011, 0.115, 0.126, 0.175)
        if p.close and rail:
            for j in range(3):
                p.box(walnut, 0, bottom + 0.995 + j * 0.367, half - 0.449, 3.08, 0.112, 0.094)
    p.matrix = base


def pointed(p, x, y, z, r, h, n=8):
    def rim(step, size):
        return [
            (x + size * cos((i + 0.5) * pi * 2 / n), y + step, z - size * sin((i + 0.5) * pi * 2 / n))
            for i in range(n)
        ]

    p.rings(granite, [rim(0, r), rim(h, r * 0.036)])
    if p.close:
        for a, b in zip(rim(0, r), rim(h, r * 0.036)):
            p.rod(cornice, a, b, 0.026, 0.011, count=4)
