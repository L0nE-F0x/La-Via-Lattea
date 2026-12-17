"""Small Alpine chapels. Metre-scale joinery, cut stones and slate roofs.

Everything is drawn in the current wall frame, with +Z facing the street.
The two levels of detail use the same structural dimensions.
"""

from math import cos, sin, pi
from random import Random

from blender_mesh import STONE, GLASS, black, brass, dark, rock, slate, snow, walnut, wood

pietra = STONE, 0xB5A58F
stones = [(STONE, c) for c in (0xB6A78C, 0xC5B79E, 0xAE9D83, 0xBFB098, 0xAFA490, 0xAC9D86)]


def rubble(p, width, bottom, top, seed, out=0, size=0.175):
    """Break the exposed face into irregular courses with mortar reveals."""
    if not p.close:
        return
    rng = Random(seed)
    j = 0
    while bottom < top - 0.035:
        height = min(top - bottom, size * rng.uniform(0.59, 1.35))
        x = -width * 0.5
        while x < width * 0.5 - 0.035:
            length = min(width * 0.5 - x, size * rng.uniform(1.45, 4.72))
            if not j % 2 and x == -width * 0.5:
                length *= 0.56
            d = out + rng.uniform(0.006, 0.029)
            cut = min(0.065, 0.24 * length, 0.24 * height)
            l, r = x + 0.012, x + length - 0.01
            b, t = bottom + 0.01, bottom + height - 0.009
            if t > b + 0.026 and r > l + 0.04:
                p.polygon(
                    rng.choice(stones),
                    [
                        (l + cut, b, d),
                        (r, b + cut * 0.19, d),
                        (r - cut * 0.13, t - cut * 0.21, d),
                        (l, t, d),
                        (l, b + cut, d),
                    ],
                )
            x += length
        bottom += height
        j += 1


def arch(p, x, y, z, radius, width, material, slices=13, span=pi, divided=False):
    n = slices if p.close else max(5, slices // 2)

    def pt(a, r):
        return x + cos(a) * r, y + sin(a) * r, z

    for i in range(n):
        a = span * i / n
        b = span * (i + 1) / n
        if divided and p.close:
            a += 0.012
            b -= 0.012
        p.polygon(
            stones[i % len(stones)] if divided else material,
            [pt(a, radius), pt(a, radius + width), pt(b, radius + width), pt(b, radius)],
        )


def roundlight(p, x, sill, w, spring, z=0, divided=True):
    radius = w * 0.5
    n = 13 if p.close else 7

    def fill(r, d, finish):
        points = [(x - r, sill, d), (x + r, sill, d)]
        points.extend((x + cos(pi * i / n) * r, spring + sin(pi * i / n) * r, d) for i in range(n + 1))
        p.polygon(finish, points)

    fill(radius + 0.01, z + 0.04, walnut)
    fill(radius * 0.78, z + 0.05, (GLASS, 0x4D4B47, 0.31))
    arch(p, x, spring, z + 0.067, radius, 0.145, rock, divided=divided)
    if p.close:
        p.box(rock, x, sill, z + 0.077, w + 0.29, 0.115, 0.144)
        p.panel(walnut, x, (sill + spring) / 2, z + 0.072, 0.03, spring - sill)
        p.panel(walnut, x, spring, z + 0.072, w * 0.89, 0.041)
        for s in (-1, 1):
            p.box(
                pietra,
                x + s * (radius + 0.07),
                (sill + spring) / 2,
                z + 0.033,
                0.142,
                spring - sill,
                0.074,
            )


def timber_gate(p, x, sill, z, w, h):
    p.panel(black, x, sill + h * 0.5, z + 0.043, w + 0.13, h + 0.12)
    if not p.close:
        p.panel(walnut, x, sill + h * 0.5, z + 0.065, w, h)
        return
    for s in (-1, 1):
        u = x + s * w * 0.25
        p.box(walnut, u, sill + h * 0.5, z + 0.07, w * 0.5 - 0.012, h, 0.05, 0.012)
        for j in range(3):
            y = sill + (j + 0.5) * h / 3
            p.box(wood, u, y, z + 0.098, w * 0.39, h / 3 - 0.121, 0.025, 0.011)
            p.box(walnut, u, y, z + 0.124, w * 0.36, h / 3 - 0.17, 0.051, 0.019)
        p.rod(
            brass,
            (x + s * 0.094, sill + h * 0.4, z + 0.165),
            (x + s * 0.094, sill + h * 0.49, z + 0.165),
            0.018,
            count=6,
        )
    for s in (-1, 1):
        p.box(pietra, x + s * (w + 0.18) / 2, sill + h / 2, z + 0.08, 0.175, h + 0.24, 0.17, 0.026)
    p.box(rock, x, sill + h + 0.076, z + 0.099, w + 0.56, 0.187, 0.205, 0.014)


def pitched(p, ridge, slope, half, depth, front, material=walnut, cover=True):
    """A pair of solid slopes with a fascia, ridge flashing and real soffits."""
    for s in (-1, 1):
        span = half + 0.02

        def plank(y, thickness, left, right, lo, hi, finish):
            def sec(x):
                v = y - slope * abs(x)
                return [(x, v - thickness, lo), (x, v, lo), (x, v, hi), (x, v - thickness, hi)]

            p.rings(finish, [sec(left), sec(right)])

        a, b = (0, span) if s == 1 else (-span, 0)
        plank(ridge, 0.137, a, b, front - depth, front, material)
        if cover:
            plank(ridge + 0.042, 0.065, a - 0.014, b + 0.014, front - depth - 0.035, front + 0.035, slate)
            plank(ridge + 0.155, 0.122, a - 0.017, b + 0.017, front - depth - 0.052, front + 0.051, snow)
        if p.close and cover:
            count = max(1, round(depth / 0.45))
            for i in range(count):
                z = front - i * depth / count
                delta = ((i * 5 + 2) % 7) * 0.011
                p.box(
                    slate,
                    s * span,
                    ridge - half * slope - 0.005,
                    z - depth / (count * 2),
                    0.1 + delta,
                    0.067,
                    depth / count - 0.005,
                )
            p.box(
                material,
                s * span * 0.86,
                ridge - half * slope * 0.86 - 0.21,
                front - depth / 2,
                0.19,
                0.225,
                depth + 0.12,
            )
            plank(ridge - 0.089, 0.147, a, b, front - 0.105, front + 0.01, material)


def pendant(p, x, y, z, size=1, metal=brass):
    # Bell mouth, waist, shoulder, crown and clapper.
    n = 10 if p.close else 6
    p.rings(
        metal,
        [
            [
                (x + cos(2 * pi * i / n) * r * size, y + v * size, z - sin(2 * pi * i / n) * r * size)
                for i in range(n)
            ]
            for r, v in [(0.184, 0), (0.182, 0.032), (0.133, 0.083), (0.102, 0.26), (0.058, 0.292)]
        ],
    )
    p.rod(dark, (x, y - 0.047 * size, z), (x, y + 0.387 * size, z), 0.018 * size, count=5)


def cross(p, x, y, z, h, width=0.044, material=dark):
    p.box(material, x, y + h * 0.49, z, width, h, width)
    p.box(material, x, y + h * 0.7, z, h * 0.5, width, width)
