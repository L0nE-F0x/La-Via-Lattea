"""Three reconstructions in Sestriere from dated survey shapes and street views.

The low retaining structures beside each are separate surveyed buildings.
Sweeps follow the actual outline. The stepped silhouettes, colour, spacing,
projecting balconies, parapets, window patterns and turrets are estimates.
"""

from pathlib import Path
import sys
from math import cos, dist, pi, sin

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import along, arc, direction, offset, pairs, smooth, workshop
from blender_mesh import (
    GLASS,
    IRON,
    OAK,
    STONE,
    STUCCO,
    brass,
    brown,
    dark,
    pine,
    rock,
    silver,
    slate,
    snow,
    steel,
    tin,
    walnut,
    white,
    wood,
)

chestnut = OAK, 0x6B3F2B
weathered = OAK, 0x96623F
iron = IRON, 0x2F2B2D
frame = IRON, 0xA0B3BB
light = STUCCO, 0xF6D9A5, 0.88


def grand(p):
    assert p.ref == '001263/edifc/50' and len(p.r) == 45
    outer = p.r
    side = [outer[i] for i in [28, 34, 36, 38, 39, 42, 44]]
    # Five floors around the bend. The upper rooms overlook a terrace
    # above the lower garage, with four continuous timber galleries.
    h, step = p.eave, p.pitch
    p.basement(top=0.18)
    p.wall(outer, 0.18, h, p.paint, True)
    p.slab(outer, h, h + 0.16, walnut, snow)
    edge = [outer[i] for i in [0, 4, 7, 11, 12, 13, 14, 21, 26, 28, 34, 36, 38, 39, 42, 44]]
    p.trim(edge, h, 0.84, walnut)
    for i in range(1, p.floors):
        p.band(edge, i * step - 0.18, 0.175, -0.16, 0.17, chestnut, True, back=False)
    # Loggia runs all the way to the end cheeks and curves in at the sides.
    rail = smooth([outer[25], *side, outer[1]], cut=2.2, steps=5 if p.close else 2)
    for i in range(1, p.floors):
        y = step * i
        p.band(rail, y - 0.20, 0.24, -0.56, 1.42, chestnut, cap=weathered)
        if p.close:
            p.posts(rail, y - 0.02, y + 0.97, 1.3, 0.065, dark, 1.34)
            for j in range(4):
                p.band(
                    rail,
                    y + 0.105 + j * 0.244,
                    0.16,
                    1.364,
                    1.423,
                    [chestnut, weathered, chestnut, walnut][j],
                )
            p.band(rail, y + 0.961, 0.084, 1.29, 1.46, weathered, cap=snow)
        else:
            p.band(rail, y + 0.125, 0.74, 1.29, 1.4, chestnut)
    # Balcony dividers and the tall door lights on the south side.
    for face, (a, b) in enumerate(pairs(side)):
        width = dist(a, b)
        n = max(1, round(width / 3.92))
        for k in range(n):
            p.face(a, b, (k + 0.5) / n)
            for i in range(p.floors):
                y = i * step
                if i == 0:
                    p.room(0, 0.26, width / n * 0.89, 2.44, chestnut, True, 3)
                else:
                    p.room(
                        0,
                        y + 0.16,
                        min(2.48, width / n * 0.72),
                        2.27,
                        chestnut,
                        (k * 3 + i + face) % 7 == 0,
                        3,
                    )
                    if p.close:
                        p.box(walnut, -width / n / 2 + 0.083, y + 1.30, 0.61, 0.097, 2.63, 1.28)
                        p.box(wood, -width / n / 2 + 0.081, y + 1.4, 1.25, 0.123, 2.9, 0.14, 0.025)
                        p.box(pine, 0, y + 2.8, 0.58, width / n, 0.122, 1.22)
    # North side and the two returns. Group the survey points on the
    # straight stretches so the opening rhythm survives short GIS segments.
    back = [outer[i] for i in [0, 4, 7, 11, 12, 13, 14, 21, 26]]
    for j, (a, b) in enumerate(pairs(back)):
        width = dist(a, b)
        n = max(1, round(width / 3.63))
        for k in range(n):
            p.face(a, b, (k + 0.5) / n)
            for i in range(p.floors):
                y = i * step
                if i == 0 and j == 3 and k in (4, 5, 6):
                    p.room(0, 0.13, width / n - 0.14, 2.68, walnut, True, 3)
                    continue
                p.room(0, y + 0.73, 2.07, 1.65, chestnut, (j + 2 * k + 3 * i) % 5 == 2, 2)
                if p.close:
                    p.box(weathered, 0, y + 0.68, 0.124, 2.27, 0.105, 0.342)
                    p.box(walnut, 0, y + 2.475, 0.056, 2.198, 0.166, 0.22)
                    for s in [-1, 1]:
                        p.panel(brown, s * 1.31, y + 1.55, 0.084, 0.44, 1.713)
        if j == 3:
            p.face(a, b, 5.5 / n)
            p.box(walnut, 0, 3.13, 0.97, 12.14, 0.28, 2.56)
            p.box(snow, 0, 3.335, 0.98, 12.18, 0.19, 2.63, 0.029)
            if p.close:
                for t in range(-5, 6):
                    p.box(wood, t, 2.965, 0.98, 0.136, 0.17, 2.581, 0.016)
                    if t % 2 == 0:
                        p.box(light, t + 0.38, 2.963, 1.46, 0.15, 0.087, 0.155)
    p.at()
    for t in [0.17, 0.5, 0.84]:
        x, z = along(back[6], back[7], t)
        p.at(x + 5, h, z + 5, direction(back[5], back[6]))
        p.box(rock, 0, 0.69, 0, 1.15, 1.4, 0.82)
        p.box(tin, 0, 1.38, 0, 1.48, 0.14, 1.13)
        p.box(snow, 0, 1.51, 0, 1.49, 0.146, 1.16, 0.045)


azure = GLASS, 0x267A96
iceglass = GLASS, 0x4298AB
porphyry = STONE, 0x888076


def nest(p):
    assert p.ref == '001263/edifc/614' and len(p.r) == 37
    # Least squares centre of the long arc on the west side of the
    # regional polygon, vertices zero through fourteen. Terrace setbacks
    # and the steel framework on top follow the operator's exterior views.
    x, z = -340.52, 198.94

    def fan(radius, lower=-2.605, upper=-0.86):
        return arc(x, z, radius, lower, upper, 14 if p.close else 9)

    step = p.pitch
    r = p.r
    p.slab(r, p.foot, 0, porphyry, snow)
    # The small west wing rests on a bank. Only the perimeter above
    # ground receives a window. The lower opening follows the curve.
    for i in (0, 1):
        path = fan(19.64, upper=-1.68 if i == 0 else -1.35)
        y = (i - 2) * step
        for k, (a, b) in enumerate(pairs(path)):
            p.face(a, b)
            p.room(0, y + 0.25, dist(a, b) * 0.84, 2.48, tin, k in (3, 6, 8), 1, 0.094)
        if i:
            p.band(path, y - 0.08, 0.18, -0.26, 1.06, steel, cap=snow)
            p.band(path, y + 0.21, 0.63, 0.93, 0.98, azure)
            p.band(path, y + 0.91, 0.065, 0.9, 1.0, silver)
            if p.close:
                p.posts(path, y, y + 0.94, 1.4, 0.055, frame, 0.95)
    for i, radius in enumerate([17.65, 15.08, 12.54]):
        y = i * step
        front = fan(radius)
        if i == 0:
            rest = r[18:33]
        elif i == 1:
            rest = [
                (-348.6, 214.98),
                (-331.67, 208.6),
                (-330.54, 204.4),
                (-336.4, 182.2),
                (-342.33, 183.9),
            ]
        else:
            rest = [
                (-346.44, 211.7),
                (-334.16, 206.69),
                (-333.52, 203.9),
                (-338.05, 185.92),
                (-343.72, 187.75),
            ]
        boundary = front + rest
        p.slab(boundary, y - 0.04, y + step - 0.13, porphyry, snow)
        p.trim(boundary, y + step - 0.12, 0.3, steel)
        for k, (a, b) in enumerate(pairs(front)):
            w = dist(a, b)
            p.face(a, b)
            p.room(0, y + 0.07, w - 0.046, 2.65, walnut, k % 6 == i, 2 if p.close and w > 1.91 else 1)
            if p.close:
                p.box(white, w / 2, y + 1.41, 0.111, 0.14, 2.823, 0.248)
        # Continuous steel and aqua parapets and a transparent-looking
        # winter canopy. Each bay tapers to the previous radius.
        guard = fan(radius + 1.89)
        p.band(guard, y - 0.125, 0.158, -2.05, 0.156, steel, cap=snow)
        p.band(guard, y + 0.098, 0.713, -0.03, 0.032, iceglass)
        p.band(guard, y + 0.887, 0.085, -0.045, 0.097, frame)
        awning = fan(radius + 2.17)
        for k, ((a, b), (u, v)) in enumerate(zip(pairs(front), pairs(awning))):
            c = (a[0], y + step - 0.08, a[1])
            d = (b[0], y + step - 0.08, b[1])
            e = (u[0], y + step - 0.46, u[1])
            f = (v[0], y + step - 0.46, v[1])
            p.at()
            p.polygon(azure, [c, e, f, d])
            if p.close:
                p.polygon(azure, [d, f, e, c], shade=0.65)
                p.rod(frame, c, e, 0.079, count=5)
                p.rod(snow, (c[0], c[1] + 0.06, c[2]), (e[0], e[1] + 0.068, e[2]), 0.059, count=5)
                g = guard[k]
                p.rod(frame, (g[0], y + 0.013, g[1]), e, 0.065, count=6)
                p.rod(
                    silver,
                    (g[0], y + 1.91, g[1]),
                    (c[0] * 0.28 + e[0] * 0.72, e[1] + 0.074, c[2] * 0.28 + e[2] * 0.72),
                    0.037,
                    count=4,
                )
        p.band(awning, y + step - 0.55, 0.132, -0.036, 0.092, silver, cap=snow)
        for k, (a, b) in enumerate(pairs(rest)):
            w = dist(a, b)
            if w < 2.55:
                continue
            count = max(1, round(w / 3.4))
            for j in range(count):
                p.face(a, b, (j + 0.5) / count)
                p.room(0, y + 0.44, min(2.75, w / count * 0.76), 1.97, tin, i == 1 and j % 2 == 0)
    # Stone-clad lift shaft, glazed belvedere and eagle weather vane.
    p.at()
    rise = p.eave
    c = (-338.93, 201.7)
    p.rod(porphyry, (c[0], 0, c[1]), (c[0], rise + 0.36, c[1]), 4.51, count=22)
    dome = arc(*c, 4.49, 0, 2 * pi, 20 if p.close else 12)[:-1]
    p.wall(dome, rise + 0.32, rise + 3.69, azure, True)
    p.posts(dome, rise + 0.32, rise + 3.75, 2.32, 0.219, frame, 0.065, True)
    p.band(dome, rise + 3.54, 0.272, -0.17, 0.23, frame, True, cap=snow)
    p.at(*[c[0], rise, c[1]])
    p.rod(iceglass, (0, 3.73, 0), (0, 4.52, 0), 4.52, 0.48, count=len(dome))
    if p.close:
        for j in range(10):
            t = j * pi / 5
            p.rod(silver, (cos(t) * 4.48, 3.77, sin(t) * 4.48), (0, 4.58, 0), 0.086, count=6)
    p.rod(tin, (0, 4.41, 0), (0, 4.88, 0), 0.65, 0.42)
    p.rod(brass, (0, 4.75, 0), (0, 5.48, 0), 0.215, 0.097)
    p.rod(iron, (0, 5.03, -0.48), (0, 5.62, 0.28), 0.13, 0.239)
    p.rod(iron, (0, 5.5, 0.18), (0, 5.83, 0.37), 0.18, 0.11)
    p.rod(brass, (0, 5.79, 0.37), (0, 5.68, 0.61), 0.095, 0.02)
    for s in (-1, 1):
        for j in range(6):
            p.rod(
                iron,
                (0, 5.34, 0.02),
                (s * (1.52 - j * 0.109), 6.52 - j * 0.216, 0.16 - j * 0.14),
                0.14,
                0.042,
                count=5,
            )


cream = STUCCO, 0xF4E9CD
bone = STUCCO, 0xEEE5CA
bronze = IRON, 0x544338


def turret(p, x, z, y, size, high=True):
    p.at(x, y, z)
    height = 2.18 * size if high else 1.24 * size
    p.rod(bone, (0, -0.2, 0), (0, height, 0), size * 0.61, count=4)
    p.rod(tin, (0, height - 0.12, 0), (0, height + 0.014, 0), size * 0.87, count=4)
    p.rod(slate, (0, height, 0), (0, height + 1.4 * size, 0), size * 0.94, size * 0.07, count=4)
    p.rod(brass, (0, height + 1.28 * size, 0), (0, height + 2.03 * size, 0), 0.045, count=5)
    if not p.close:
        return
    p.rod(brass, (0, height + 1.57 * size, 0), (0, height + 1.73 * size, 0), 0.108, 0.074, count=7)
    for j in range(4):
        p.at(x, y, z, (j + 0.5) * pi / 2)
        for sign in (-1, 1):
            p.panel(tin, sign * size * 0.184, height * 0.68, 0.439 * size, size * 0.244, height * 0.35)
            for k in range(4):
                p.panel(
                    bronze,
                    sign * size * 0.184,
                    height * (0.52 + k * 0.08),
                    0.448 * size,
                    size * 0.247,
                    height * 0.025,
                )


def crest(p, a, b, y):
    # Raised scroll gable with iron finial. A glass stair behind the
    # central arch is modelled as a vertical bay across the full facade.
    p.face(a, b, y=y)
    line = [
        (-4.24, -0.14),
        (-4.24, 0.38),
        (-3.41, 0.61),
        (-3.07, 0.86),
        (-2.85, 1.22),
        (-2.72, 1.85),
        (-2.45, 2.16),
        (-1.92, 2.39),
        (-1.57, 2.36),
        (-1.39, 2.66),
        (-1.02, 2.96),
        (-0.66, 3.11),
        (0, 3.18),
    ]
    points = line + [(-u, v) for u, v in line[-2::-1]]
    p.rings(cream, [[(u, v, w) for u, v in points[::-1]] for w in (-1.31, 0.25)])
    for (u, v), (l, m) in pairs(points):
        p.rod(dark, (u, v, 0.27), (l, m, 0.27), 0.141, count=5, capped=False)
        if p.close:
            p.rod(snow, (u, v + 0.11, 0.27), (l, m + 0.11, 0.27), 0.076, count=5, capped=False)
    p.rod(bronze, (0, 3.1, -0.21), (0, 4.91, -0.21), 0.078, 0.041)
    p.rod(brass, (0, 3.26, -0.21), (0, 3.73, -0.21), 0.21, 0.10)
    p.rod(bronze, (-0.38, 4.39, -0.21), (0.38, 4.39, -0.21), 0.055, count=5)
    if p.close:
        for side in (-1, 1):
            p.rod(bronze, (side * 1.22, 3.0, 0.312), (0, 4.18, 0.312), 0.049, count=6)


def entrance(p):
    # Timber porte-cochere, taking its supports into the original base
    # footprint. There is no decorative post out on a walkable route.
    a = (-444.1, 1083.8)
    b = (-446.4, 1065.8)
    p.face(a, b)
    p.box(walnut, 0, 4.92, -2.59, 17.81, 0.4, 11.42)
    p.box(pine, 0, 4.691, -1.14, 17.55, 0.081, 7.98)
    for sign in [-1, 1]:
        path = [(0, 8.99), (sign * 9.57, 4.97), (sign * 9.57, 5.35), (0, 9.37)]
        # This local gable runs at right angles to the main facade.
        outline = path if sign > 0 else path[::-1]

        def roof(points, z0, z1, finish):
            p.rings(finish, [[(u, v, z) for u, v in points] for z in [z0, z1]])

        roof(outline, -8.18, 3.02, walnut)
        roof([(u, v + 0.32) for u, v in outline], -8.21, 3.11, snow)
        p.box(rock, sign * 7.82, 2.46, -1.74, 1.79, 4.81, 3.37, 0.075)
        p.box(walnut, sign * 7.81, 4.41, -1.73, 2.22, 0.39, 3.78, 0.05)
        p.rod(wood, (sign * 7.45, 4.79, 1.98), (0, 8.96, 1.98), 0.18, count=6)
        p.rod(pine, (sign * 7.4, 4.79, 1.91), (sign * 3.98, 7.34, 1.91), 0.14, count=5)
        if p.close:
            for j in range(11):
                x = (j + 0.44) * 0.806
                h = 3.97 - abs(x) * 0.41
                p.box(chestnut, sign * x, h / 2 + 5.04, 1.62, 0.793, h, 0.17)
                p.box(wood, sign * x, 4.613, -0.29, 0.131, 0.163, 6.26)
            for k in range(4):
                p.box(light, sign * (1.28 + 1.62 * k), 4.544, 0.92, 0.247, 0.089, 0.198)
    p.box(wood, 0, 6.86, 1.99, 0.26, 4.06, 0.29, 0.029)
    p.box(brass, 0, 6.35, 2.21, 0.24, 0.45, 0.057)
    p.rod(tin, (0, 9.34, 2.85), (0, 10.82, 2.85), 0.061, 0.033)
    p.rod(brass, (0, 9.71, 2.85), (0, 10.02, 2.85), 0.156, 0.063)
    # Layered entrance lights and a wooden screen break up the long
    # stone plinth on the side of the porte-cochere.
    p.box(walnut, 0, 3.34, -3.25, 11.5, 3.26, 0.36)
    for j in range(-2, 3):
        p.room(2.21 * j, 1.88, 2.16, 2.67, chestnut, True, 2, -3.05)
    for side in [-1, 1]:
        p.box(walnut, side * 4.04, 3.41, -1.17, 0.42, 3.18, 3.83)
        p.box(bone, side * 4.04, 3.19, 0.76, 0.37, 2.63, 0.2)
        p.box(bronze, side * 4.04, 3.67, 0.96, 0.294, 0.62, 0.284)
        p.box(light, side * 4.04, 3.67, 1.027, 0.262, 0.448, 0.26)
        p.box(tin, side * 4.04, 4.029, 1.015, 0.398, 0.095, 0.4)
    p.box(wood, 0, 2.42, -7.71, 15.95, 4.93, 0.46)
    for i in range(-3, 4):
        p.room(2 * i, 1.14, 1.96, 3.56, walnut, True, 2, -7.4)


def principi(p):
    assert p.ref == '001263/edifc/603' and len(p.r) == 74
    r = p.r
    h = p.eave
    step = p.pitch
    p.slab(r, p.foot, 1.87, porphyry, snow)
    # The long southern annexe steps down as it passes the entrance.
    south = r[19:41] + [(-446.53, 1095.54)]
    p.slab(south, 1.80, 5.18, bone, snow)
    p.trim(south, 5.03, 0.36, walnut)
    p.slab(
        [*r[13:20], (-435.21, 1096.72), (-446.21, 1090.59), (-456.74, 1087.87)], 1.78, 7.27, cream, snow
    )
    for i in [16, 23, 24, 25, 26, 27, 30, 31]:
        a, b = r[i : i + 2]
        length = dist(a, b)
        n = max(1, round(length / 3.48))
        for j in range(n):
            p.face(a, b, (j + 0.5) / n)
            p.room(0, 2.24, min(length / n * 0.81, 2.71), 2.25, chestnut, j % 3 == 0)
            if i == 16:
                p.room(0, 5.29, 1.37, 1.58, chestnut)
            if p.close and i in (26, 27):
                p.box(walnut, length / n / 2 - 0.098, 3.411, 0.136, 0.2, 3.072, 0.41)
                p.box(wood, 0, 4.89, 0.17, length / n, 0.132, 0.4)
    # The arced west side and the rounded ends follow the regional survey.
    curved = r[58:] + r[:13]
    shape = curved + [(-460.72, 1087.95), (-459.6, 1056.99)]
    p.slab(shape, 1.82, h, cream, snow)
    p.trim(shape, h - 0.035, 0.53, tin)
    route = (
        smooth(curved, 1.15, 2)
        if p.close
        else [r[i] for i in [58, 60, 62, 65, 68, 70, 72, 0, 1, 3, 5, 6, 7, 8, 9, 10, 11, 12]]
    )
    for level in range(1, 5):
        y = level * step
        for section in (route[: len(route) // 2], route[len(route) // 2 - 1 :]):
            p.band(section, y - 0.18, 0.204, -0.22, 1.08, bone, cap=snow)
            p.band(section, y - 0.168, 0.073, 1.02, 1.105, dark)
            p.band(section, y + 0.942, 0.08, 0.96, 1.08, iron)
            if p.close:
                p.band(section, y + 0.355, 0.04, 1.014, 1.055, iron)
                p.posts(section, y + 0.021, y + 0.963, 0.273, 0.036, iron, 1.026)
            else:
                p.wall(offset(section, 1.02), y + 0.21, y + 0.78, bronze)
    # The last metre of the northern curve faces the low arrival wing.
    for j, (a, b) in enumerate(pairs(curved)):
        if dist(a, b) < 1.82:
            continue
        count = 2 if dist(a, b) > 4.62 else 1
        for k in range(count):
            p.face(a, b, (k + 0.5) / count)
            for level in range(1, 5):
                y = level * step
                p.room(0, y + 0.12, 1.38, 2.21, iron, level == ((j + 1) % 4) + 1)
                if p.close:
                    p.box(cream, 0, y + 2.43, 0.106, 1.521, 0.153, 0.223)
    # Six tall stair lights, two rounded piers, a seventh storey, and two
    # slender belvederes give the upper central block its distinct profile.
    u = (-453.14, 1086.81)
    v = (-456.11, 1057.69)
    block = [u, v, (-473.39, 1058.71), (-472.23, 1084.41)]
    height = h + 2 * step
    p.slab(block, 1.82, height, cream, snow)
    p.trim(block, height - 0.025, 0.5, dark)
    width = dist(u, v)
    for end in [-1, 1]:
        p.face(u, v)
        delta = end * (width * 0.5 - 1.74)
        p.rod(cream, (delta, 1.77, -0.49), (delta, height + 0.2, -0.49), 2.12, count=20)
        p.rod(tin, (delta, height + 0.08, -0.49), (delta, height + 0.25, -0.49), 2.28, count=20)
        p.rod(snow, (delta, height + 0.25, -0.49), (delta, height + 0.43, -0.49), 2.34, 2.11, count=20)
    for i in range(7):
        y = i * step
        p.face(u, v)
        p.room(0, y + 0.064, 3.71, step - 0.104, frame, i == 1, 4)
        if p.close:
            p.box(cream, 0, y + 0.059, 0.118, 4.03, 0.171, 0.191)
            for side in (-1, 1):
                p.box(white, side * 1.916, y + step / 2, 0.164, 0.15, step, 0.376)
                p.box(bone, side * 8.9, y + step / 2, 0.067, 0.075, step, 0.223)
        for sign in [-1, 1]:
            for t in [3.43, 6.97]:
                p.room(t * sign, y + 0.77, 1.99, 1.62, iron, (i + int(t) + sign) % 4 == 2)
                if p.close:
                    p.box(bone, t * sign, y + 0.674, 0.099, 2.21, 0.133, 0.339)
                    p.box(iron, t * sign, y + 1.31, 0.229, 2.05, 0.048, 0.061)
                    for k in range(-4, 5):
                        p.panel(iron, t * sign + 0.231 * k, y + 1.039, 0.231, 0.042, 0.54)
        if i < 4:
            continue
        for j, (a, b) in enumerate(list(pairs(block, True))[1:]):
            width = dist(a, b)
            count = round(width / 3.94)
            for k in range(count):
                p.face(a, b, (k + 0.5) / count)
                p.room(0, y + 0.78, 1.491, 1.621, iron, k % 4 == 1)
    crest(p, u, v, height)
    p.face(u, v, y=height)
    p.panel(azure, 0, 0, 0.322, 3.67, 0.09)
    for i in range(14):
        a, b = pi * i / 14, pi * (i + 1) / 14
        pt = (1.81 * cos(a), 1.81 * sin(a), 0.331)
        end = (1.81 * cos(b), 1.81 * sin(b), 0.331)
        p.polygon(azure, [(0, 0, 0.331), pt, end])
        if p.close:
            p.rod(iron, pt, end, 0.066, count=5, capped=False)
            if i % 2 == 1:
                p.rod(frame, (0, 0, 0.354), pt, 0.03, count=4)
    for d in [-1, 1]:
        p.box(bone, d * 2.05, -0.096, 0.205, 0.261, 1.36, 0.496)
        p.box(white, d * 2.05, 0.482, 0.22, 0.481, 0.179, 0.51, 0.029)
    p.box(white, 0, 0.022, 0.214, 4.35, 0.184, 0.482, 0.026)
    for k in range(5):
        # Five hotel storeys are exposed on the unglazed returns behind
        # the round piers, above the connecting wings.
        y = (k + 1) * step
        for a, b in [(block[1], block[2]), (block[3], block[0])]:
            for j in [0.232, 0.47, 0.723]:
                p.face(a, b, j)
                if k < 3:
                    p.room(0, y + 0.74, 1.53, 1.51, iron, j == 0.47)

    for i in (2, 3):
        x, z = along(block[i], block[i - 2], 0.04)
        turret(p, x, z, height, 1.25)
    for x, z in [(-471.6, 1054.35), (-469.55, 1088.57)]:
        turret(p, x, z, h, 0.76, False)
    entrance(p)


workshop({'grand': grand, 'nest': nest, 'principi': principi})
