"""Blender joinery, winter awnings and interchangeable display inserts for mapped street bays.

Metres. The wall datum is z=0. Shallow goods sit behind reflected glass.
Mount the lettering plane at z=.483. Fit the 3.40 m cassette along x.
"""

import sys
from math import cos, pi, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import (
    OAK,
    CLOTH,
    IRON,
    STONE,
    GLASS,
    STUCCO,
    Part,
    brown,
    brass,
    dark,
    export,
    pine,
    reset,
    rock,
    silver,
    snow,
    steel,
    walnut,
    white,
    wood,
)

cream = (STUCCO, 0xF2DFC0)
auburn = (OAK, 0x693827)
ebony = (OAK, 0x302320)
fir = (OAK, 0x2C5048)
bronze = (IRON, 0x9D6E45)
grey = (STONE, 0x625951)
velvet = (CLOTH, 0x902D32)
night = (GLASS, 0x63442B, -0.73)
light = (11, 0xFFE2AA, 0.91)
leaf = (CLOTH, 0x234634)
cyan = (CLOTH, 0x298C9C)


def shop(name, frame, rail, paint, lower):
    p = Part(name)
    # The stone footing compensates for the crossfall of the pavement.
    p.box(grey, 0, -0.226, 0.103, 3.35, 1.14, 0.279)
    for k in range(7):
        p.box(
            (STONE, 0x817569 if k % 2 else 0x968478),
            (k - 3) * 0.48,
            -0.139,
            0.281,
            0.475,
            0.885,
            0.099,
            0.007,
        )
    p.box(rock, 0, 0.322, 0.264, 3.38, 0.084, 0.285, 0.013)
    p.box(snow, 0, 0.369, 0.333, 3.38, 0.037, 0.165, 0.015)
    p.box(ebony, 0, 1.342, 0.105, 3.39, 2.286, 0.201)
    # Tongue-and-groove lining and three recessed downlights.
    for k in range(17):
        p.box(
            (*[walnut, wood, auburn, brown][k % 4], -0.19),
            (k - 8) * 0.185,
            1.226,
            0.206,
            0.182,
            1.98,
            0.023,
            0.004,
        )
    p.box(pine, -0.562, 0.425, 0.307, 1.956, 0.097, 0.207, 0.009)
    p.box(ebony, 0, 2.202, 0.302, 3.28, 0.144, 0.291, 0.009)
    for x in [-1.179, 0.04, 1.024]:
        p.rod(dark, (x, 2.121, 0.351), (x, 2.136, 0.351), 0.065, count=12)
        p.rod(light, (x, 2.116, 0.351), (x, 2.122, 0.351), 0.051, count=12)
    for x in [-1.617, 0.477, 1.617]:
        p.box(frame, x, 1.152, 0.234, 0.153, 2.44, 0.44, 0.018)
        p.box(rail, x, 1.134, 0.466, 0.078, 2.39, 0.034, 0.013)
        p.box(bronze, x, 0.169, 0.472, 0.12, 0.368, 0.041, 0.006)
        p.box(brass, x, 2.108, 0.469, 0.136, 0.047, 0.036, 0.004)
    # Recessed glazed vestibule. The latch rail and lock surround are solid.
    p.box(ebony, 1.048, 0.985, 0.244, 1.013, 2.301, 0.169)
    p.box(night, 1.048, 1.242, 0.342, 0.88, 1.652, 0.032)
    # A low pool of light at the counter, a transom and an inset blind.
    p.box((GLASS, 0x372920, -0.46), 1.048, 0.655, 0.365, 0.876, 0.511, 0.012)
    p.box((OAK, 0xCA8C52, -0.51), 1.048, 0.933, 0.366, 0.874, 0.044, 0.014)
    for k in range(7):
        p.box((OAK, 0x977452, -0.43), 1.048, 1.814 + 0.037 * k, 0.365, 0.877, 0.029, 0.011)
    p.box((11, 0xE0B778, 0.64), 1.048, 1.656, 0.367, 0.31, 0.018, 0.007)
    for x in [0.61, 1.489]:
        p.box(paint, x, 1.005, 0.382, 0.087, 2.211, 0.108, 0.007)
    for y in [0.356, 1.778, 2.072]:
        p.box(paint, 1.048, y, 0.384, 0.925, 0.07, 0.107, 0.006)
    p.box(paint, 1.048, 0.148, 0.401, 0.979, 0.411, 0.076, 0.008)
    p.box(lower, 1.048, 0.171, 0.439, 0.762, 0.231, 0.042, 0.009)
    p.box(bronze, 1.048, 0.03, 0.451, 0.987, 0.12, 0.04, 0.006)
    p.box(grey, 1.048, -0.306, 0.368, 1.067, 0.614, 0.357, 0.016)
    p.box(rock, 1.048, 0.005, 0.372, 1.079, 0.039, 0.364, 0.009)
    p.box(brass, 0.661, 1.045, 0.446, 0.073, 0.362, 0.036, 0.006)
    for y in [0.924, 1.166]:
        p.rod(bronze, (0.666, y, 0.445), (0.666, y, 0.51), 0.018, count=8)
    p.rod(brass, (0.666, 0.901, 0.515), (0.666, 1.188, 0.515), 0.018, count=10)
    for y in [0.437, 1.79, 2.091]:
        p.box(ebony, -0.569, y, 0.412, 1.996, 0.049, 0.062, 0.005)
        p.box(bronze, -0.569, y - 0.025, 0.427, 1.986, 0.018, 0.033)
    if name == 'Ottone':
        for x in (-1.293, -1.079, -0.864, -0.65, -0.435, -0.22, -0.005, 0.21):
            p.box(brass, x, 1.94, 0.429, 0.012, 0.274, 0.017)
        p.box(brass, -0.585, 1.244, 0.418, 0.026, 1.69, 0.04, 0.006)
        for x in (-1.62, 1.615):
            p.box(cream, x, 1.246, 0.488, 0.046, 1.617, 0.024, 0.005)
            for h in (0.401, 2.093):
                p.box(brass, x, h, 0.488, 0.114, 0.086, 0.042, 0.011)
    elif name == 'Vetrina':
        p.box(walnut, -0.588, 1.245, 0.409, 0.043, 1.68, 0.059, 0.007)
    else:
        p.box(silver, -0.57, 0.476, 0.431, 1.987, 0.031, 0.048, 0.004)
        p.box(silver, -0.57, 2.028, 0.431, 1.987, 0.037, 0.052, 0.004)
        for x in (-1.617, 0.477, 1.617):
            p.box(steel, x, 2.191, 0.478, 0.126, 0.131, 0.079, 0.008)
    # Projecting sign surround. Text itself is generated from the local
    # survey on the client to avoid baking many copies of the same kit.
    p.box(ebony, 0, 2.516, 0.235, 3.383, 0.602, 0.46, 0.014)
    p.box(bronze, 0, 2.513, 0.461, 3.276, 0.507, 0.031, 0.009)
    p.box(frame, 0, 2.806, 0.269, 3.39, 0.096, 0.467, 0.009)
    p.box(rail, 0, 2.215, 0.421, 3.344, 0.047, 0.126, 0.004)
    for x in [-1.622, 1.622]:
        for y in [2.309, 2.72]:
            p.rod(brass, (x, y, 0.47), (x, y, 0.487), 0.016)
    p.box(snow, 0, 2.865, 0.273, 3.37, 0.035, 0.458, 0.015)
    p.finish()


def canopy(key, fabric, band, long=False):
    p = Part(key)
    # Reverse arms, tension bar, rolled cord and a curved cut-out valance.
    tip = 1.18 if long else 1.016
    fall = 0.30 if long else 0.219
    p.box(dark, 0, 2.862, 0.262, 3.29, 0.124, 0.537, 0.016)
    for s in [-1, 1]:
        x = 1.489 * s
        p.box(steel, x, 2.798, 0.476, 0.121, 0.185, 0.094, 0.012)
        p.rod(silver, (x, 2.748, 0.478), (x - 0.095 * s, 2.708, (tip + 0.44) / 2), 0.022)
        p.rod(steel, (x - 0.095 * s, 2.708, (tip + 0.44) / 2), (x, 2.748, tip), 0.023)
        p.rod(
            dark, (x - 0.095 * s, 2.686, (tip + 0.44) / 2), (x - 0.095 * s, 2.734, (tip + 0.44) / 2), 0.037
        )
    p.rod(dark, (-1.658, 2.776, tip), (1.658, 2.776, tip), 0.035)
    segments = 20
    for n in range(segments):
        x0 = 3.326 * (n / segments - 0.5)
        x1 = x0 + 3.326 / segments
        color = band if n % 5 in (0, 4) and not long else fabric
        p.extrude_x(
            color,
            x0,
            x1,
            [(2.78 + fall, 0.25), (2.825 + fall, 0.25), (2.836, tip + 0.04), (2.79, tip + 0.04)],
        )
        p.extrude_x(
            snow,
            x0,
            x1,
            [(2.823 + fall, 0.259), (2.855 + fall, 0.259), (2.884, tip - 0.098), (2.855, tip - 0.099)],
        )
    for i in range(10):
        for j in range(5):
            x0 = 3.326 * ((5 * i + j) / 50 - 0.5)
            h0 = 2.667 - 0.041 * sin(pi * j / 5)
            h1 = 2.667 - 0.041 * sin(pi * (j + 1) / 5)
            x1 = x0 + 3.326 / 50
            horizontal = tip + 0.043
            top = 2.816
            p.polygon(
                fabric,
                [(x0, h0, horizontal), (x1, h1, horizontal), (x1, top, horizontal), (x0, top, horizontal)],
            )
            p.rod(band, (x0, h0, horizontal), (x1, h1, horizontal), 0.008, count=5, capped=False)
    p.finish()


def garland():
    p = Part('Cornice')
    rng = Random(73)
    # Two slim stretchers under the arcade soffit and a dressed pine swag.
    p.box(walnut, 0, 2.812, 0.501, 3.351, 0.07, 0.16, 0.011)
    p.box((11, 0xFFE8B8, 0.25), 0, 2.745, 0.504, 3.181, 0.026, 0.041)
    for j in range(41):
        x = (j - 20) * 0.081
        y = 2.784 + 0.044 * cos(x * 3.8)
        for k in range(3):
            h = y + rng.uniform(-0.034, 0.065)
            d = 0.571 + rng.uniform(-0.012, 0.022)
            p.rod(
                (leaf, fir, (CLOTH, 0x346445))[k],
                (x, h, d),
                (x + 0.067, (h - 0.071) + 0.063 * k, d + 0.054),
                0.044,
                0.004,
                5,
                False,
            )
        if j % 4 == 1:
            p.rod(light, (x, y - 0.028, 0.621), (x, y - 0.046, 0.621), 0.018, 0.009, 6)
        if j % 6 == 2:
            p.rod(velvet, (x, y - 0.032, 0.611), (x, y - 0.079, 0.611), 0.024, 0.015, 7)
    p.finish()


def bottle(p, x, y, z, body, cap):
    def band(material, bottom, top, r, s):
        p.rod(material, (x, y + bottom, z), (x, y + top, z), r, s, 7, False)

    band(body, 0, 0.184, 0.039, 0.038)
    band(body, 0.184, 0.223, 0.038, 0.016)
    band(body, 0.223, 0.279, 0.016, 0.016)
    band(cream, 0.039, 0.123, 0.041, 0.041)
    band(cap, 0.248, 0.282, 0.018, 0.018)


def pendant(p, x, h):
    p.rod(ebony, (x, 2.132, 0.32), (x, h, 0.32), 0.007, count=6)
    p.rod(brass, (x, h, 0.32), (x, h - 0.067, 0.32), 0.028, 0.081, 9)
    p.rod(light, (x, h - 0.069, 0.32), (x, h - 0.092, 0.32), 0.044, 0.023, 9)


def lit_case(p):
    # Vary received light with height and distance from the display lamps.
    # The second texture coordinate is inverted in Blender's glTF export.
    for i, (kind, inverse) in enumerate(p.surfaces):
        if inverse != 1:
            continue
        x, _, h = p.v[i]
        across = min(abs(x + 1.179), abs(x - 0.04))
        level = (0.55 + 0.228 * h) * (1.05 - min(0.47, across * 0.68))
        p.surfaces[i] = (kind, 1 + level)
    p.finish()


def cafe():
    p = Part('Osteria')
    colors = (velvet, fir, bronze)
    for j in range(3):
        h = 0.566 + j * 0.39
        p.box(walnut, -1.072, h - 0.026, 0.298, 0.817, 0.052, 0.15, 0.008)
        p.box(bronze, -1.072, h - 0.011, 0.376, 0.797, 0.009, 0.014)
        for i in range(6):
            bottle(p, -1.398 + i * 0.127, h, 0.303, colors[(i * 2 + j) % 3], colors[(i + j) % 3])
    p.box(walnut, -0.091, 0.704, 0.289, 0.869, 0.483, 0.14, 0.015)
    p.box(pine, -0.091, 0.965, 0.305, 0.914, 0.063, 0.164, 0.011)
    # Espresso machine, copper boiler and a pair of stacked saucers.
    p.box(velvet, 0.072, 1.204, 0.264, 0.427, 0.383, 0.061, 0.014)
    p.box(steel, 0.072, 1.291, 0.327, 0.443, 0.152, 0.082, 0.016)
    for x in [-0.044, 0.185]:
        p.rod(dark, (x, 1.175, 0.331), (x, 1.239, 0.331), 0.035)
        p.rod(cream, (x, 0.997, 0.324), (x, 1.095, 0.324), 0.035, 0.056)
        p.rod(silver, (x, 1.016, 0.314), (x, 1.023, 0.314), 0.071)
    for j in range(4):
        p.rod(cream, (-0.355, 1 + 0.023 * j, 0.306), (-0.355, 1.021 + 0.023 * j, 0.306), 0.069, 0.088)
    for x, h in [(-1.224, 1.976), (-0.817, 1.831), (-0.287, 1.887), (0.169, 1.927)]:
        pendant(p, x, h)
    lit_case(p)


def sport():
    p = Part('Sport')
    wax = (11, 0xF4B22F, 0)
    p.box(dark, -0.55, 0.588, 0.303, 1.94, 0.056, 0.123)
    for j in range(4):
        p.at(-1.333 + j * 0.209, 0.502, 0.302, roll=(-0.065 + j * 0.024))
        color = (velvet, cyan, cream, wax)[j]
        for x in [-0.043, 0.043]:
            # Sidecut profile and the upturned tips are separate sections.
            p.box(color, x, 0.727, 0, 0.069, 1.389, 0.029, 0.008)
            p.box(dark, x, 0.674, 0.024, 0.044, 0.332, 0.036, 0.009)
            p.box(silver, x, 0.787, 0.051, 0.055, 0.12, 0.025, 0.005)
            p.box(steel, x, 0.514, 0.042, 0.06, 0.085, 0.026, 0.006)
            p.box(white, x, 1.226, 0.016, 0.065, 0.067, 0.011)
            p.box(dark, x, 1.168, 0.016, 0.066, 0.024, 0.01)
            p.at(-1.333 + j * 0.209, 0.502, 0.302, roll=(-0.065 + j * 0.024))
            p.extrude_x(
                color,
                x - 0.033,
                x + 0.033,
                [(1.413, -0.013), (1.495, 0.023), (1.491, 0.047), (1.413, 0.014)],
            )
    p.at()
    for i in range(2):
        p.box(pine, -0.068, 0.602 + 0.389 * i, 0.304, 0.842, 0.038, 0.161)
        for x in [-0.288, 0.135]:
            h = 0.628 + 0.389 * i
            p.box(dark, x, h + 0.021, 0.322, 0.304, 0.039, 0.118, 0.008)
            p.box((velvet, cyan)[i], x - 0.024, h + 0.072, 0.31, 0.252, 0.098, 0.098, 0.021)
            p.box((velvet, cyan)[i], x + 0.023, h + 0.163, 0.31, 0.152, 0.193, 0.1, 0.021)
            for k in range(3):
                p.box(silver, x + 0.003, h + 0.077 + k * 0.064, 0.36, 0.136, 0.018, 0.028, 0.005)
    p.box(dark, -0.061, 1.949, 0.287, 0.838, 0.026, 0.032)
    for j in range(2):
        x = -0.272 + j * 0.423
        p.rod(silver, (x, 1.949, 0.279), (x, 1.839, 0.279), 0.007, count=6)
        cloth = (cyan, velvet)[j]
        p.box(cloth, x, 1.609, 0.313, 0.223, 0.406, 0.085, 0.029)
        p.box(cloth, x, 1.83, 0.308, 0.124, 0.09, 0.096, 0.028)
        p.box(white, x, 1.688, 0.361, 0.211, 0.04, 0.008)
        p.box(brass, x, 1.617, 0.367, 0.012, 0.381, 0.012)
        for s in [-1, 1]:
            p.rod(cloth, (x + s * 0.098, 1.769, 0.306), (x + s * 0.158, 1.432, 0.315), 0.062, 0.037)
    lit_case(p)


def groceries():
    p = Part('Alimenti')
    rng = Random(24)
    for j in range(3):
        y = 0.891 + j * 0.4
        p.box(wood, -0.569, y - 0.03, 0.296, 1.906, 0.057, 0.153, 0.009)
        for i in range(10):
            x = -1.414 + i * 0.187
            height = rng.uniform(0.133, 0.282)
            p.box(
                rng.choice([velvet, pine, cream, fir, wood]),
                x,
                y + height / 2,
                0.302,
                0.156,
                height,
                0.141,
                0.017,
            )
            p.box(cream, x, y + height * 0.52, 0.377, 0.108, 0.054, 0.009)
            p.box(brass, x, y + height * 0.85, 0.377, 0.16, 0.013, 0.011)
    for j in range(3):
        x = -1.211 + j * 0.636
        p.box(walnut, x, 0.569, 0.287, 0.602, 0.143, 0.156, 0.008)
        for i in range(5):
            k = x + (i - 2) * 0.107
            p.rod((CLOTH, 0xC67F3C), (k - 0.031, 0.62, 0.322), (k + 0.061, 0.821, 0.322), 0.051, 0.043, 7)
        p.box(wood, x, 0.632, 0.376, 0.599, 0.048, 0.031)
        p.box(pine, x, 0.566, 0.376, 0.599, 0.059, 0.031)
    for x in [-1.34, -0.55, 0.182]:
        pendant(p, x, 2.002)
    lit_case(p)


def boutique():
    p = Part('Bottega')
    # A pair of tailor's forms with carved shoulders and folded scarves.
    for s in [-1, 1]:
        x = -0.56 + s * 0.357
        p.rod(steel, (x, 0.482, 0.307), (x, 0.502, 0.307), 0.095)
        p.rod(brass, (x, 0.483, 0.311), (x, 1.238, 0.311), 0.017)
        coat = velvet if s > 0 else (CLOTH, 0x234866)

        def profile(w, y, d):
            return [(x + w * cos(j * pi / 5), y, 0.305 - d * sin(j * pi / 5)) for j in range(10)]

        p.rings(
            coat,
            [
                profile(w, y, d)
                for w, y, d in [
                    (0.22, 0.84, 0.06),
                    (0.232, 0.877, 0.078),
                    (0.164, 1.166, 0.066),
                    (0.215, 1.454, 0.087),
                    (0.228, 1.53, 0.077),
                    (0.079, 1.636, 0.058),
                ]
            ],
        )
        for side in [-1, 1]:
            p.rod(coat, (x + side * 0.169, 1.466, 0.301), (x + side * 0.263, 0.92, 0.311), 0.072, 0.041)
        p.rod(pine, (x, 1.57, 0.303), (x, 1.713, 0.303), 0.044, 0.058)
        p.rod(cream, (x, 1.536, 0.304), (x, 1.621, 0.304), 0.101, 0.092, 10)
        p.box(cream, x - 0.066, 1.414, 0.389, 0.07, 0.291, 0.027, 0.009)
        for k in range(5):
            p.rod(
                brass,
                (x + 0.025, 0.994 + 0.106 * k, 0.361),
                (x + 0.025, 0.994 + 0.106 * k, 0.395),
                0.01,
                count=6,
            )
    for side in [-1, 1]:
        x = -0.56 + side * 0.833
        for i in range(4):
            y = 0.639 + 0.35 * i
            p.box(walnut, x, y, 0.286, 0.203, 0.033, 0.123)
            p.box([pine, white, velvet, brass][i], x, y + 0.091, 0.31, 0.152, 0.137, 0.121, 0.012)
            p.box(cream, x, y + 0.096, 0.374, 0.105, 0.024, 0.012)
        pendant(p, x, 2.028)
    lit_case(p)


def office():
    p = Part('Ufficio')
    # Framed paper notices, with no invented services or opening hours.
    for x in [-1.212, -0.573, 0.07]:
        for j in range(3):
            y = 0.757 + 0.45 * j
            p.box(dark, x, y, 0.259, 0.52, 0.359, 0.078, 0.008)
            p.box(cream, x, y, 0.302, 0.487, 0.32, 0.018)
            p.box([cyan, fir, bronze][j], x, y + 0.053, 0.314, 0.408, 0.16, 0.01)
            for k in [0, 1]:
                p.box(steel, x - 0.037, y - 0.067 - 0.04 * k, 0.315, 0.315, 0.012, 0.011)
        pendant(p, x, 2.061)
    lit_case(p)


def reception():
    p = Part('Accueil')
    p.box(night, -0.551, 1.27, 0.242, 1.947, 1.654, 0.033)
    for s in [-1, 1]:
        for i in range(7):
            x = -0.56 + s * (0.625 + i * 0.046)
            p.rod((CLOTH, 0xCFBB91), (x, 0.474, 0.283), (x, 2.107, 0.283), 0.031, 0.034, 6, False)
        pendant(p, -0.56 + s * 0.338, 1.827)
        p.box(wood, -0.56 + s * 0.429, 0.758, 0.308, 0.079, 0.514, 0.073, 0.012)
    p.box(pine, -0.56, 1.023, 0.313, 1.165, 0.094, 0.157, 0.013)
    p.box(velvet, -0.56, 0.764, 0.274, 0.799, 0.438, 0.065, 0.01)
    p.box(brass, -0.246, 1.102, 0.32, 0.108, 0.031, 0.086)
    p.rod(brass, (-0.246, 1.105, 0.32), (-0.246, 1.158, 0.32), 0.043, 0.014, 9)
    p.box(bronze, -0.746, 1.162, 0.311, 0.212, 0.169, 0.034, 0.008)
    p.box(cream, -0.746, 1.162, 0.334, 0.183, 0.144, 0.021)
    lit_case(p)


def fine_goods():
    p = Part('Orafo')
    # Velvet stands, neck forms, pendant chains and ring trays.
    for x, h in [(-1.228, 0.66), (-0.605, 0.83), (0.053, 0.66)]:
        p.box(ebony, x, (h + 0.435) / 2, 0.288, 0.554, h - 0.434, 0.131, 0.018)
        p.box(brass, x, h, 0.299, 0.547, 0.017, 0.139)
        p.box(velvet, x, h + 0.059, 0.303, 0.517, 0.094, 0.136, 0.019)
        for k in range(5):
            p.rod(
                brass,
                (x + (k - 2) * 0.093, h + 0.07, 0.36),
                (x + (k - 2) * 0.093, h + 0.07, 0.382),
                0.023,
                0.018,
                8,
                False,
            )
        p.rod(ebony, (x, h + 0.114, 0.296), (x, h + 0.283, 0.296), 0.073, 0.044)

        def shoulder(w, y, d):
            return [(x + w * cos(j * pi / 6), h + y, 0.308 - d * sin(j * pi / 6)) for j in range(12)]

        p.rings(
            cream,
            [
                shoulder(0.072, 0.225, 0.054),
                shoulder(0.186, 0.376, 0.058),
                shoulder(0.179, 0.414, 0.051),
                shoulder(0.065, 0.494, 0.043),
                shoulder(0.064, 0.546, 0.043),
            ],
        )
        for side in [-1, 1]:
            p.rod(brass, (x + side * 0.091, h + 0.46, 0.361), (x, h + 0.294, 0.361), 0.008, count=5)
        p.rod(brass, (x, h + 0.298, 0.357), (x, h + 0.253, 0.374), 0.025, 0.005, 6)
        pendant(p, x, 1.924)
    lit_case(p)


def shoes():
    p = Part('Scarpe')
    for j in range(3):
        h = 0.526 + j * 0.406
        p.box(pine, -0.56, h - 0.04, 0.301, 1.908, 0.063, 0.168, 0.009)
        for k in range(4):
            x = -1.263 + k * 0.46
            material = [velvet, ebony, fir, bronze, white][(j * 3 + 2 * k) % 5]
            p.box(dark, x, h + 0.013, 0.312, 0.319, 0.046, 0.121, 0.015)
            p.box(material, x - 0.011, h + 0.061, 0.308, 0.286, 0.083, 0.113, 0.027)
            p.box(material, x + 0.066, h + 0.118, 0.311, 0.126, 0.176, 0.101, 0.025)
            for n in range(3):
                p.rod(
                    cream,
                    (x - 0.023 + 0.02 * n, h + 0.093 + 0.018 * n, 0.312),
                    (x + 0.017 + 0.015 * n, h + 0.083 + 0.014 * n, 0.369),
                    0.006,
                    count=5,
                )
    for x in [-1.175, -0.569, 0.053]:
        pendant(p, x, 1.984)
    lit_case(p)


def optical():
    p = Part('Ottica')
    for j in range(4):
        h = 0.591 + j * 0.316
        p.box(brass, -0.558, h - 0.012, 0.298, 1.924, 0.033, 0.13)
        for k in range(5):
            x = -1.298 + k * 0.362
            tint = (dark, bronze, velvet, steel, cyan)[(2 * j + k) % 5]
            p.box(ebony, x, h + 0.033, 0.304, 0.208, 0.061, 0.097, 0.012)
            for s in (-1, 1):
                a = x + s * 0.065
                p.rod(tint, (a, h + 0.114, 0.295), (a, h + 0.114, 0.321), 0.061, 0.061, 10)
                p.rod(night, (a, h + 0.114, 0.322), (a, h + 0.114, 0.328), 0.052, count=10)
                p.box(silver, a + 0.013, h + 0.139, 0.331, 0.04, 0.006, 0.006)
            p.box(tint, x, h + 0.123, 0.311, 0.04, 0.011, 0.021)
    for x in [-1.16, -0.562, 0.04]:
        pendant(p, x, 2.009)
    lit_case(p)


def lounge():
    p = Part('Salotto')
    for x in (-1.24, 0.12):
        p.rod(ebony, (x, 0.466, 0.302), (x, 0.573, 0.302), 0.072, 0.013)
        p.rod(brass, (x, 0.534, 0.302), (x, 1.56, 0.302), 0.009)
        p.rod((CLOTH, 0xEBBC7A, 0.38), (x, 1.492, 0.302), (x, 1.721, 0.302), 0.16, 0.092, 12)
    for j in range(5):
        p.box((CLOTH, 0x784239), -0.561 + (j - 2) * 0.167, 0.874, 0.302, 0.169, 0.478, 0.095, 0.021)
    p.box(velvet, -0.561, 0.713, 0.342, 0.885, 0.136, 0.113, 0.024)
    for s in (-1, 1):
        x = -0.561 + s * 0.422
        p.box(wood, x, 0.584, 0.302, 0.049, 0.221, 0.127)
        p.box(velvet, x, 0.829, 0.334, 0.121, 0.244, 0.136, 0.021)
        p.at(-0.561 + s * 0.233, 0.92, 0.36, roll=-s * 0.139)
        p.box((CLOTH, 0xC59B69), 0, 0, 0, 0.213, 0.214, 0.056, 0.023)
        p.at()
    p.box(ebony, -0.563, 1.681, 0.247, 0.772, 0.496, 0.049, 0.012)
    p.box(cream, -0.563, 1.681, 0.273, 0.668, 0.416, 0.013)
    for j in range(3):
        p.polygon(
            (CLOTH, 0x586977 - j * 0x0F0F0F),
            [
                (-0.866 + j * 0.104, 1.506, 0.282 + j * 0.002),
                (-0.543 + j * 0.115, 1.506, 0.282 + j * 0.002),
                (-0.732 + j * 0.142, 1.85 - j * 0.028, 0.282 + j * 0.002),
            ],
        )
    lit_case(p)


def beauty():
    p = Part('Cura')
    for j in range(3):
        h = 0.604 + j * 0.389
        p.box(white, -0.56, h - 0.027, 0.306, 1.918, 0.05, 0.129)
        for i in range(16):
            x = -1.431 + i * 0.116
            dye = (fir, cyan, velvet, pine)[(j + i // 4) % 4]
            tall = 0.151 + 0.044 * ((i // 4 + j) % 3)
            if i // 4 % 2:
                p.box(white, x, h + tall / 2, 0.307, 0.103, tall, 0.084, 0.004)
                p.box(dye, x, h + tall * 0.718, 0.351, 0.097, 0.045, 0.008)
            else:
                p.rod(dye, (x, h, 0.3), (x, h + tall, 0.3), 0.044, 0.038, 7)
                p.rod(cream, (x, h + tall, 0.3), (x, h + tall + 0.044, 0.3), 0.023, 0.023, 7)
                p.box(white, x, h + tall * 0.51, 0.341, 0.056, 0.048, 0.008)
    for x in [-1.31, -0.56, 0.19]:
        pendant(p, x, 1.966)
    lit_case(p)


def pastry():
    p = Part('Dolci')
    p.box(walnut, -0.55, 0.678, 0.306, 1.902, 0.403, 0.139, 0.012)
    for k in range(8):
        p.box(pine, -1.37 + k * 0.233, 0.661, 0.38, 0.182, 0.281, 0.024, 0.011)
    for j in range(2):
        h = 0.888 + j * 0.285
        p.box(brass, -0.555, h - 0.027, 0.292, 1.916, 0.026, 0.161)
        for i in range(7):
            x = -1.347 + i * 0.262
            cake = (auburn, cream, velvet, wood, pine)[(i + 3 * j) % 5]
            p.rod(cream, (x, h - 0.012, 0.292), (x, h + 0.007, 0.292), 0.079, 0.102, count=10)
            p.rod(cake, (x, h + 0.008, 0.292), (x, h + 0.103, 0.292), 0.091, count=10)
            p.rod(white, (x, h + 0.074, 0.292), (x, h + 0.085, 0.292), 0.095, count=10)
            p.rod(velvet, (x, h + 0.093, 0.294), (x, h + 0.143, 0.294), 0.034, 0.009, count=7)
    for x in [-1.224, -0.557, 0.101]:
        pendant(p, x, 1.796)
        p.box(brass, x, 1.409, 0.315, 0.141, 0.082, 0.016, 0.005)
        p.box(cream, x, 1.409, 0.325, 0.117, 0.058, 0.008)
        p.rod(brass, (x, 1.322, 0.31), (x, 1.399, 0.31), 0.01)
    lit_case(p)


reset()
optical()
lounge()
beauty()
pastry()
shop('Vetrina', walnut, wood, fir, (OAK, 0x487365))
shop('Ottone', ebony, brass, walnut, auburn)
shop('Metallo', dark, steel, dark, (IRON, 0x5A656C))
fine_goods()
shoes()
canopy('Sole', (CLOTH, 0xF6AC03), (CLOTH, 0x4A3727), True)
canopy('Bosco', (CLOTH, 0x264D42), (CLOTH, 0xDFCFAB))
canopy('Vino', velvet, (CLOTH, 0xBA6E50))
garland()
cafe()
sport()
groceries()
boutique()
office()
reception()
export('vetrine', folder=Path(sys.argv[sys.argv.index('--') + 1]))
