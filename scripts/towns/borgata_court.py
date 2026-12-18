"""The ski school and hotel on opposite sides of the registered court.

Inferred elevations use observed proportions. Horizontal plans, facing
directions and hillside datums come from the Italian building register.
"""

from math import dist, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import lettering, workshop
from alpine_parts import bays, lantern, loggia, menu, steps
from blender_mesh import BOARDS, GLASS, IRON, OAK, STUCCO, brass, dark, rock, slate, snow, tin, white
from gabled import Axis, apron, rainpipe

red = IRON, 0xA62228, -0.39
larix = OAK, 0x653D2A
deep = OAK, 0x321F1A
bruno = BOARDS, 0x35251F
ferro = IRON, 0x333339
tabacco = OAK, 0x81573E
chalk = STUCCO, 0xFFFAF2


def planks(p, width, bottom, y0, y1, left=False, right=False, depth=0.052):
    """Horizontal logs follow the roof. Alternate extended corner laps."""
    if not p.close:
        return
    for j in range(round((max(y0, y1) - bottom) / 0.217)):
        y = bottom + (j + 0.5) * 0.217
        a = 0
        b = 1
        if y > min(y0, y1):
            if y >= max(y0, y1):
                continue
            t = (y - y0) / (y1 - y0)
            if y1 > y0:
                a = t
            else:
                b = t
        u = (a - 0.5) * width - (0.16 if left and not j % 2 and a == 0 else 0)
        v = (b - 0.5) * width + (0.17 if right and not j % 2 and b == 1 else 0)
        if v - u < 0.085:
            continue
        # An open chamfered face keeps each board to four triangles.
        finish = (deep, larix, bruno, larix, deep)[j % 5]
        p.polygon(
            finish,
            [(u, y - 0.102, 0.018), (v, y - 0.102, 0.018), (v, y - 0.067, depth), (u, y - 0.067, depth)],
            shade=0.68,
        )
        p.polygon(
            finish,
            [(u, y - 0.067, depth), (v, y - 0.067, depth), (v, y + 0.104, depth), (u, y + 0.104, depth)],
        )
        for x, join in ((u, left), (v, right)):
            if join:
                p.box(tabacco, x, y, 0, 0.037, 0.196, 0.193, 0.018)


def school_sign(p, title, x, y, z, w, h):
    p.box(ferro, x, y, z, w + 0.106, h + 0.103, 0.119, 0.017)
    p.panel(chalk, x, y, z + 0.064, w, h)
    lettering(p, title, x, y, z + 0.088, w - 0.23, h - 0.148, red)


def school_front(p, f):
    f()
    planks(p, 18.472, 0.694, 6.064, 6.064, True, True)
    # Covered public gallery. Dark storey above the stone dado.
    p.box(larix, 0, 2.828, 1.255, 18.993, 0.342, 0.327)
    p.box(deep, 0, 5.947, 1.269, 19.611, 0.324, 0.337)
    for i, x in enumerate((-9.101, -5.296, -1.624, 2.019, 5.631, 9.11)):
        p.box(deep, x, 3.21, 1.248, 0.249, 6.131, 0.274)
        low = min(-0.32, -0.66 - 0.088 * x)
        p.box(rock, x, (low + 0.747) / 2, 1.246, 0.454, 0.747 - low, 0.437)
        if p.close:
            for y in (2.489, 5.612):
                p.box(tabacco, x, y, 1.245, 0.717, 0.135, 0.389, 0.018)
            if i in (1, 3, 4):
                lantern(p, x, 2.127, 1.391, 0.948)
    loggia(p, 0.016, 3.064, 18.463, 1.538, larix, pattern='solid')
    for i, x in enumerate((-7.18, -3.487, 0.146, 3.812, 7.389)):
        door = i in (0, 3)
        p.room(
            x,
            3.125 if i % 2 == 0 else 3.707,
            2.286,
            2.106 if i % 2 == 0 else 1.438,
            deep,
            i == 1,
            panes=3,
            out=0.063,
        )
        p.room(
            x,
            0.346 if i == 0 else 0.021 if door else 0.742,
            1.742 if door else 2.847,
            2.11 if door else 1.582,
            tabacco,
            i != 2,
            panes=2 if door else 3,
            out=0.067,
        )
        if door:
            y = 0.346 if not i else 0.021
            p.box(larix, x, y + 0.265, 0.176, 1.708, 0.516, 0.087)
            p.box(brass, x - 0.157, y + 1.113, 0.166, 0.052, 0.413, 0.067)
            steps(p, x, y - 0.011, 0.193 if not i else -0.559, 2.075)
            if not i:
                menu(p, x + 1.271, y + 1.342, 0.052)
    # The crests on the original balustrade are intentionally omitted.
    school_sign(p, p.signs['service'], 1.347, 5.888, 1.563, 4.351, 0.694)
    school_sign(p, p.signs['bar'], -7.213, 5.466, 1.485, 1.741, 0.613)
    if p.close:
        for x in (-7.896, -6.503):
            p.rod(dark, (x, 5.685, 1.493), (x, 5.942, 1.39), 0.037, count=5)


def scuola(p):
    assert p.ref == '001263/edifc/175' and len(p.r) == 8
    r = p.r
    f = Axis(p, 4, 6)
    pitch = p.model['pitch']
    high = p.eave + 16.81 * pitch
    p.basement(top=0.694)
    f.shed_walls(r + [r[0]], 0.694, 0, high, -pitch, bruno)
    # Align the low edge with the service door at the back. The broader
    # rear section covers the bar's projecting left return.
    f(turn=pi)
    apron(p, 0, 20.314, -2.011, 5.185, high + 2.011 * pitch, pitch, deep)
    apron(p, 1.297, 22.937, 5.185, 17.831, high - 5.185 * pitch, pitch, deep)
    p.box(deep, 0, high + 1.928 * pitch - 0.159, -1.958, 20.449, 0.37, 0.208)
    p.box(deep, 1.305, p.eave - 0.303, 17.811, 23.012, 0.372, 0.232)
    if p.close:
        for side in (-1, 1):
            x = side * 10.077
            p.rod(deep, (x, high + 0.145, -2.048), (x, p.eave - 0.365, 17.886), 0.142, count=4)
    # Narrow metal flue and weather hood visible from the upper hotel.
    f()
    h = high - 11.39 * pitch
    p.box(tin, -4.57, h + 0.091, -11.39, 0.553, 0.661, 0.496)
    p.rod(dark, (-4.57, h + 0.357, -11.39), (-4.57, h + 0.85, -11.39), 0.177, count=8)
    p.rod(slate, (-4.57, h + 0.751, -11.39), (-4.57, h + 0.955, -11.39), 0.333, 0.048, 9)
    school_front(p, f)
    # Sloping return and back store room. These are seen from upstairs
    # at the Hermitage, including the bench under two letterbox windows.
    for a, b in [(0, 1), (1, 2), (2, 3), (3, 4), (6, 7), (7, 0)]:
        p.face(r[a], r[b])
        w = dist(r[a], r[b])
        ys = [high + f.local(r[j])[1] * pitch - 0.167 for j in (a, b)]
        planks(p, w, 0.694, *ys, left=a in (0, 3), right=b in (1, 2))
        if a == 0:
            p.room(2.35, 0.338, 1.21, 2.169, tabacco, False, out=0.07)
            p.panel(larix, 2.35, 1.397, 0.147, 1.061, 1.924)
            p.box(brass, 2.728, 1.328, 0.171, 0.146, 0.041, 0.045)
            apron(p, 2.34, 2.412, -0.059, 1.161, 2.962, 0.261, deep)
            lantern(p, 3.319, 2.267, 0.059)
            for x in (-9.493, -5.324, -1.171, 0.965, 5.486, 9.721):
                p.box(deep, x, 1.677, 0.105, 0.229, 3.003, 0.237)
                p.rod(larix, (x, 0.525, 0.129), (x, 2.995, 0.847), 0.121, count=4)
            for x in (-9.839, 9.805):
                rainpipe(p, [(x, 3.187, 1.095), (x, 2.867, 0.123), (x, 0.304, 0.123)])
        elif a == 1:
            for x in (-1.689, 0.466):
                p.room(x, 1.733, 1.981, 0.531, deep, False, out=0.063)
            school_sign(p, p.signs['bar'], 3.892, 3.021, 0.12, 2.153, 0.722)
            for x in (-2.593, 1.801):
                p.box(larix, x, 0.688, 0.385, 0.236, 0.771, 0.414)
            p.box(tabacco, -0.361, 1.034, 0.377, 5.046, 0.124, 0.494, 0.025)
            p.box(snow, -0.361, 1.134, 0.378, 4.992, 0.083, 0.455, 0.022)
        elif a in (3, 6, 7):
            for i, x in enumerate(bays(w, 3 if a == 6 else 2)):
                p.room(x, 1.038 if a == 3 else 0.891, 1.501, 1.24, larix, i == 0, out=0.064)
                y = ys[0] + (ys[1] - ys[0]) * (x / w + 0.5)
                if y > 5.07:
                    p.room(x, 3.598, 1.422, 1.236, tabacco, False, out=0.063)
                if a == 6:
                    p.room(x, -0.649, 1.113, 0.718, deep, False)


# Hotel Hermitage. The photography shows brown horizontal rails, cream
# roller shutters, an upper gallery and shallow arches over the dining room.
ocra = STUCCO, 0xE3AD5F
miele = STUCCO, 0xD49648
warm = STUCCO, 0xD4CABC
smalto = IRON, 0xB3AE9E


def blind(p, x, y, w, h, open_height, index, out=0, patio=False):
    p.room(x, y, w, h, white, index % 3 == 2, out=out)
    folded = h - open_height
    if folded > 0.07:
        finish = ocra if index % 4 else miele
        p.panel(finish, x, y + h - folded / 2 - 0.038, out + 0.121, w - 0.152, folded - 0.064)
        if p.close:
            p.box(smalto, x, y + h - folded + 0.012, out + 0.121, w - 0.138, 0.045, 0.055)
            if not patio:
                for j in range(1, round(folded / 0.16)):
                    p.panel(miele, x, y + h - j * 0.16, out + 0.127, w - 0.153, 0.011, 0.79)
    if p.close:
        p.box(warm, x, y + h + 0.022, out + 0.068, w + 0.112, 0.111, 0.211, 0.012)
        for s in (-1, 1):
            p.box(smalto, x + s * (w / 2 - 0.065), y + h * 0.5, out + 0.106, 0.038, h, 0.075)


def rails(p, x, y, w, d, return_side=True):
    # Painted horizontal planks bolted to slim iron uprights.
    for i in range(4) if p.close else (0, 3):
        h = y + 0.205 + i * 0.256
        p.box(deep, x, h, d, w, 0.131 if p.close else 0.239, 0.069)
        if return_side and p.close:
            for s in (-1, 1):
                p.box(larix, x + s * (w / 2 - 0.032), h, d / 2, 0.065, 0.129, d)
    for t in (-0.455, 0, 0.455):
        p.box(ferro, x + t * w, y + 0.505, d - 0.06, 0.049, 1.041, 0.047)
    if p.close:
        p.box(ferro, x, y + 1.068, d, w + 0.04, 0.058, 0.113)
        p.box(snow, x, y + 1.114, d, w, 0.037, 0.114)


def arched_window(p, x, y, w, h, entry=False):
    # The openings are segmental, with a shallow rise of the lintel.
    top = y + h
    p.room(x, y, w, h, larix, True, panes=2 if entry else 3, out=0.037)
    p.panel(deep, x, top - 0.033, 0.116, w + 0.091, 0.139)
    n = 11 if p.close else 5
    arc = [(x + u * w, top + 0.254 * (1 - 4 * u * u)) for u in (i / n - 0.5 for i in range(n + 1))]
    for a, b in zip(arc, arc[1:]):
        p.polygon(
            (GLASS, 0xA69474, 0.499),
            [(a[0], top - 0.06, 0.099), (b[0], top - 0.06, 0.099), (*b, 0.099), (*a, 0.099)],
        )
    p.rings(
        warm,
        [
            [(u, v + rise, z) for rise, z in ((0, 0.056), (0, 0.188), (0.144, 0.188), (0.144, 0.056))]
            for u, v in arc
        ],
    )
    if entry:
        p.box(larix, x, y + 0.259, 0.169, w - 0.075, 0.502, 0.093)
        for s in [-1, 1]:
            p.box(brass, x + s * 0.132, y + 1.094, 0.182, 0.044, 0.412, 0.07)


def lower(p, f):
    f()
    # The leftmost bay is next to the upper retaining wall. The front
    # ground level falls three metres between the two ends.
    p.box(warm, -14.172, 1.726, 0.025, 8.916, 1.208, 0.144)
    for x in (-17.12, -14.643, -12.213):
        p.room(x, 1.119, 2.373, 1.02, larix, True, out=0.104)
    p.box(deep, -14.696, 2.325, 0.158, 5.798, 0.502, 0.187, 0.032)
    p.panel(white, -14.696, 2.325, 0.258, 5.696, 0.403)
    lettering(p, p.signs['stay'].title(), -14.696, 2.324, 0.275, 4.889, 0.348, deep)
    for i, x in enumerate((-8.194, -4.905, -1.612, 1.711, 4.953, 8.116, 11.31, 14.541, 17.512)):
        arched_window(
            p,
            x,
            0.574 if i == 0 else -0.435 if i == 2 else 0.248,
            2.22 if i == 2 else 2.583,
            1.271 if i == 0 else 2.258 if i == 2 else 1.575,
            i == 2,
        )
        if i in (1, 2, 3):
            lantern(p, x - 1.532, 1.688, 0.023, 1.106)
        if x > 2:
            p.room(x, -1.064, 1.665, 0.693, larix, False)
    steps(p, -1.612, -0.445, -0.755, 2.417)
    menu(p, -0.23, 0.937, 0.072)
    p.box(warm, 0, 2.626, 0.408, 37.949, 0.193, 1.036)
    if p.close:
        for x in bays(37.559, 20):
            if abs(x + 14.696) < 3.21:
                continue
            p.rod(deep, (x, 2.144, 0.049), (x, 2.562, 0.854), 0.097, count=4)
            p.box(larix, x, 2.441, 0.488, 0.157, 0.147, 1.087)
    for x in (-18.654, 18.623):
        rainpipe(
            p, [(x, 13.47, 1.511), (x, 10.621, 1.589), (x, 10.37, 0.14), (x, 0.029, 0.14)], 0.055, smalto
        )


def upper(p, f):
    f()
    # Four recessed pairs, plus a narrower circulation bay in the centre.
    for floor in range(3):
        y = 2.819 + floor * 2.739
        for i, x in enumerate((-16.724, -9.31, -2.415, 2.422, 9.323, 16.692)):
            blind(
                p,
                x,
                y + 0.646,
                1.616,
                1.498,
                0.957 if (floor * 6 + i) in (3, 7, 10, 15) else 0.091,
                i + floor,
            )
        for i, x in enumerate((-12.981, -5.419, 5.414, 12.992)):
            # White side piers cast deep reveals across the balcony doors.
            p.box(white, x, y - 0.095, 0.698, 4.179, 0.206, 1.557)
            for s in (-1, 1):
                p.box(p.paint, x + s * 1.957, y + 1.269, 0.269, 0.271, 2.711, 0.605)
                blind(
                    p,
                    x + s * 0.78,
                    y + 0.054,
                    1.488,
                    2.069,
                    1.406 if i + floor == 4 else 0.086,
                    i + floor,
                    patio=True,
                )
            rails(p, x, y, 4.011, 1.416)
        p.room(0, y + 0.776, 1.551, 1.289, white, floor == 2)
        if p.close:
            p.box(warm, 0, y + 0.68, 0.076, 1.741, 0.107, 0.218)
    top = 11.036
    for j, x in enumerate(bays(36.45, 10)):
        if j % 2:
            blind(p, x, top + 0.057, 2.114, 1.974, 0.118 if j != 3 else 1.412, j, patio=True)
        else:
            p.box(chalk, x, 12.116, 0.585, 3.236, 2.489, 1.301)
            blind(p, x, top + 0.672, 1.772, 1.396, 0.102, j, out=1.243)
    rail_top = top + 0.98
    for z, width in [(1.493, 38.874), (-16.511, 38.722)]:
        p.box(white, -0.119, top + 0.281, z, width, 1.362, 0.258)
        p.box(smalto, -0.119, rail_top, z, width + 0.061, 0.072, 0.315)
        if p.close:
            p.box(snow, -0.116, rail_top + 0.063, z, width + 0.05, 0.083, 0.309)
    # Shallow corrugations under the upper parapet.
    if p.close:
        for x in bays(38.791, 185):
            p.panel(warm, x - 0.111, top + 0.281, 1.632, 0.021, 1.294, 0.879)
    for s in (-1, 1):
        p.box(white, -0.114 + s * 19.301, top + 0.286, -7.465, 0.209, 1.362, 18.197)
        p.box(smalto, -0.114 + s * 19.301, rail_top, -7.465, 0.275, 0.081, 18.262)


def hermitage(p):
    assert p.ref == '001263/edifc/221' and len(p.r) == 12
    f = Axis(p, 0, 6)
    r = p.r
    p.basement(top=0.172)
    p.wall(r, 0.172, 10.846, p.paint, True)
    p.wall(r, 10.846, 13.534, p.paint, True)
    f()
    # The uppermost floor projects beyond both end walls. The thin
    # metal edge and snow line are separate from the solid parapet.
    for y in (10.843, 13.423):
        p.box(white, -0.122, y, -7.489, 38.916, 0.306, 18.324)
    # The courtyard photograph shows the low ridge, a timber attic and
    # a little row of vents. The end walls rise above the lower parapet.
    axis = Axis(p, 0, 6, pi / 2)
    slope = p.model['pitch']
    ridge = p.eave + 9.3 * slope
    axis.gables(range(len(r)), 13.51, ridge, slope, p.paint, 7.47)
    axis.roof(ridge, slope, 9.32, 19.46, -19.692, 7.47, white)
    for s in (-1, 1):
        f(-0.113 + s * 19.3, 0, -7.47, s * pi / 2)
        for k in (-1, 1):
            p.polygon(
                bruno,
                [
                    (0, 11.994, 0),
                    (k * 9.02, 11.994, 0),
                    (k * 9.02, p.eave - 0.029, 0),
                    (0, ridge - 0.087, 0),
                ][::k],
            )
            p.box(white, k * 8.941, 12.757, 0, 0.297, 1.658, 0.198)
        for j, x in enumerate((-4.939, -2.5, 0.312)):
            blind(p, x, 12.189, 1.063, 1.184, 0.079 if j else 0.74, j)
        if p.close:
            for x in bays(4.135, 9):
                p.box(white, 4.618 + x, 12.993, 0.037, 0.359, 0.509, 0.067)
                p.panel(ferro, 4.618 + x, 12.993, 0.076, 0.237, 0.401)
    f()
    for x, z in ((-15.41, -11.81), (6.38, -10.294), (8.443, -10.294)):
        h = ridge - slope * abs(z + 7.47)
        p.box(warm, x, h + 0.324, z, 0.711, 0.787, 0.577)
        p.box(ferro, x, h + 0.686, z, 0.687, 0.196, 0.552)
        p.box(tin, x, h + 0.829, z, 0.855, 0.095, 0.769)
        p.box(snow, x, h + 0.924, z, 0.847, 0.107, 0.773)
    lower(p, f)
    upper(p, f)
    # The two ends are not parallel. Keep the deck backs and frames
    # on the measured lines instead of mirroring the wider end.
    for a, b in ((6, 7), (9, 0)):
        p.face(r[a], r[b])
        length = dist(r[a], r[b])
        if a == 9:
            for k in range(3):
                y = 2.819 + 2.739 * k
                for i, (x, w) in enumerate(
                    ((-5.07, 1.318), (-2.96, 0.717), (-1.64, 0.741), (0.429, 1.23), (2.17, 0.826))
                ):
                    blind(
                        p,
                        x,
                        y + (0.795 if w > 1 else 1.165),
                        w,
                        1.218 if w > 1 else 0.825,
                        1.025 if not k and w > 1 else 0.124,
                        k + i,
                        0.061,
                    )
                p.box(white, 5.357, y - 0.102, 0.684, 4.165, 0.217, 1.552)
                rails(p, 5.357, y, 4.128, 1.371)
                blind(p, 4.914, y + 0.092, 1.638, 2.044, 0.089, k, 0.064, True)
            for x in (-5.07, 0.429, 4.919):
                p.room(x, 1.89, 1.676, 0.531, deep, out=0.08)
            continue
        for i, x in enumerate(bays(length, 4, 0.242)):
            for floor in range(3):
                y = 2.819 + 2.739 * floor
                if i in (0, 3):
                    p.box(white, x, y - 0.102, 0.626, 3.268, 0.217, 1.368)
                    rails(p, x, y, 3.139, 1.251)
                    blind(p, x, y + 0.092, 1.566, 2.04, 0.089, i + floor, 0.064, True)
                else:
                    blind(p, x, y + 0.676, 1.382, 1.337, 1.125 if i + floor == 3 else 0.151, i, 0.064)
            p.room(x, 0.427, 1.892, 1.362, deep, i == 1)
    p.face(r[7], r[9])
    # Rear hotel rooms and service windows are inferred.
    for j, x in enumerate(bays(dist(r[7], r[9]), 13, 0.332)):
        for i in range(4):
            y = 3.503 + 2.739 * i
            p.room(x, y, 1.439, 1.369, white, (i + j) % 3 == 1, out=0.072)
            if (i * 3 + j) % 5:
                p.panel(ocra, x, y + 0.701, 0.221, 1.283, 1.202, 0.917 if j % 3 == 2 else 1)
        if j < 6:
            p.room(x, 0.843, 1.236, 1.183, deep, j % 3 == 0, out=0.072)
        else:
            p.room(x, 1.932, 1.104, 0.425, larix, out=0.072)
    for x in (-17.991, -7.623, 17.981):
        rainpipe(
            p, [(x, 13.553, 1.41), (x, 10.539, 1.44), (x, 10.184, 0.169), (x, 0.571, 0.169)], 0.053, smalto
        )


workshop({'scuolabg': scuola, 'hermitage': hermitage})
