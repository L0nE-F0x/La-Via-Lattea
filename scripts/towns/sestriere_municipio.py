"""Sestriere, Via Europa 1. The survey gives one 3 m unit for the entire site.

Fit the individual wings and the round assembly room to the ground polygon.
Lengths follow the registered vertices. The relative storeys and materials
are interpretations of the town's photograph and the 2012 orthophoto.
"""

from math import dist, sin
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import pairs, workshop
from blender_mesh import (
    BOARDS,
    CLOTH,
    GLASS,
    IRON,
    STUCCO,
    dark,
    silver,
    snow,
    steel,
    walnut,
    white,
)

board = BOARDS, 0x473737
copper = IRON, 0x62413A
concrete = STUCCO, 0xB7B8BA
grout = STUCCO, 0xAEAFAF
seam = STUCCO, 0x777A7E
green = IRON, 0x2C5946
glass = GLASS, 0x90ACB6, 0.08


def blocks(p, a, b, y, w, h, t=0.5):
    """Each square of the stairwell has a glazed centre with pale mortar."""
    p.face(a, b, t)
    p.panel(white, 0, y + h * 0.5, 0.025, w + 0.2, h + 0.2)
    p.panel(glass, 0, y + h * 0.5, 0.039, w, h)
    if not p.close:
        return
    for u, v in [(1, 0), (0, 1)]:
        n = round((w if u else h) / 0.254)
        for j in range(1, n):
            k = j / n - 0.5
            p.panel(grout, u * w * k, y + h * (0.5 + v * k), 0.054, w if v else 0.049, h if u else 0.049)
    for s in [-1, 1]:
        p.box(copper, s * (w + 0.18) / 2, y + h / 2, 0.061, 0.11, h + 0.4, 0.14)
        p.box(copper, 0, y + h * (0.5 + s * 0.5) + s * 0.123, 0.061, w + 0.27, 0.091, 0.14)


def banner(p, base):
    # Only the colours are evoked. No municipal or other emblems.
    for i, colours in enumerate([(0x2556A1,) * 3, (0x187C51, 0xFCF7EF, 0xB4272A), (0x214987,) * 3]):
        x = (i - 1) * 1.04
        p.rod(silver, (x, base, 0.27), (x - 0.76, base + 3.36, 1.46), 0.036, count=6)
        for j, colour in enumerate(colours):
            pts = []
            for k, v in [(j, 0), (j, 1), (j + 1, 1), (j + 1, 0)]:
                pts.append(
                    (
                        x - 0.76 - k * 0.284 + v * 0.18,
                        base + 3.33 - v * 0.8 - k * 0.18,
                        1.46 + 0.14 * sin(k * 2 + i + v * 0.4) - v * 0.26,
                    )
                )
            p.polygon((CLOTH, colour), pts)
            p.polygon((CLOTH, colour), pts[::-1])


def lantern(p, x, z, h, edge, height):
    p.at(x, h, z, -0.43)
    w = edge / 2
    p.box(concrete, 0, 0.16, 0, edge + 0.32, 0.39, edge + 0.32)
    top = (0, height, 0)
    corners = [(-w, 0.35, -w), (-w, 0.35, w), (w, 0.35, w), (w, 0.35, -w)]
    for a, b in pairs(corners, True):
        p.polygon(glass, [a, b, top])
        p.rod(copper, a, top, 0.056, count=4)
        if p.close:
            p.rod(copper, tuple((i + j) * 0.5 for i, j in zip(a, b)), top, 0.034, count=4)


def cast(p, path, bottom, top):
    """Fine seams between the lifts of exposed concrete."""
    p.wall(path, bottom, top, concrete)
    if not p.close:
        return
    step = (top - bottom) / max(1, round((top - bottom) / 0.79))
    for a, b in pairs(path):
        w = dist(a, b)
        p.face(a, b)
        for n in range(1, round((top - bottom) / step)):
            p.panel(seam, 0, bottom + n * step, 0.01, w - 0.007, 0.014)
        for n in range(1, round(w / 3.28)):
            p.panel(seam, w * (n / round(w / 3.28) - 0.5), (top + bottom) / 2, 0.011, 0.012, top - bottom)


def offices(p, a, b, y, h, bays, broad, seed=1):
    for i in range(bays):
        p.face(a, b, (i + 0.5) / bays)
        p.room(0, y, broad, h, walnut, (i * 3 + seed) % 7 == 0, 1 if broad < 1.6 else 3)


def municipio(p):
    r = p.r
    assert p.ref == '001263/edifc/608' and len(r) == 49
    # Storeys open out to each terrace, beginning at the lower road. The
    # actual terrain climbs by almost seven metres across this site.
    z = -1.75
    eave = p.eave
    mid = z + 3.19
    high = mid + 3.12
    p.basement(top=z)
    # The parallel rows of offices, facing the road and the low court.
    wing = r[1:17]
    top = high + 3.12
    cast(p, wing, z, top)
    p.slab(wing, top, top + 0.19, steel, snow)
    p.trim(wing, top, 0.19, copper)
    p.band([r[1], r[2]], high, 0.185, -0.04, 0.28, seam, back=False)
    offices(p, r[1], r[2], high + 0.81, 1.48, 18, 1.56)
    # Windows of the middle level emerge where the upper street dips.
    for j in range(10, 18):
        p.face(r[1], r[2], (j + 0.5) / 18)
        p.room(0, mid + 0.91, 1.37, 1.44, walnut, panes=1)
    for a, b in [(r[5], r[6]), (r[6], r[7]), (r[8], r[9]), (r[10], r[11]), (r[12], r[13])]:
        bays = max(2, round(dist(a, b) / 2.26))
        for j in range(3):
            offices(p, a, b, z + 0.89 + j * 3.14, 1.72, bays, 1.79, j)
        p.band([a, b], mid - 0.25, 0.27, -0.1, 0.58, grout, cap=snow)
        if p.close:
            p.band([a, b], mid + 0.93, 0.065, 0.46, 0.54, green)
            p.posts([a, b], mid, mid + 0.94, 0.34, 0.043, green, out=0.5)
    # Cantilevered council offices and the recessed strip of glazing below.
    a, b = r[14], r[15]
    for j in (0, 1):
        offices(p, a, b, z + 0.44 + 3.19 * j, 2.29, 7, 3.21, j)
        p.band([a, b], mid + 3.12 * j - 0.29, 0.34, -0.11, 1.45, concrete, cap=snow)
    # A solid balustrade encloses the deep balcony above the ground floor,
    # stopping at the open corner on the flag end.
    p.band([a, b], mid + 0.036, 0.82, 1.18, 1.38, concrete, cap=snow)
    p.band([a, b], mid + 0.85, 0.09, 1.18, 1.38, snow)
    p.posts([a, b], mid, high - 0.22, 8.8, 0.32, concrete, out=1.05)
    p.face(a, b)
    p.box(concrete, 0, high + 1.46, 0.61, dist(a, b), 3.08, 1.24)
    p.box(copper, 0, top + 0.014, 0.71, dist(a, b) + 0.38, 0.18, 1.66)
    p.box(seam, 0, high - 0.11, 1.38, dist(a, b) + 0.02, 0.14, 0.16)
    if p.close:
        for j in range(4):
            p.panel(seam, 0, high + 0.47 + j * 0.73, 1.24, dist(a, b), 0.02)
        for i in range(-5, 5):
            p.panel(seam, (i + 0.5) * 2.26, high + 1.53, 1.24, 0.023, 2.94)
    p.box(snow, 0, top + 0.146, 0.71, dist(a, b) + 0.4, 0.11, 1.69)
    for n in range(11):
        p.room(
            (n - 5) * 2.26,
            high + 1.22,
            0.97 if n < 9 else 0.67,
            1.38 if n < 9 else 0.65,
            walnut,
            n % 5 == 1,
            1,
            1.25,
        )
    # Low east roof with the pyramidal rooflight on the downhill side.
    east = r[22:34]
    roof = high + 0.41
    cast(p, east, z, roof)
    p.slab(east, roof, roof + 0.18, copper, snow)
    p.trim(east, roof, 0.19, copper)
    lantern(p, -218, 251, roof + 0.18, 4.05, 2.5)
    for j in (23, 25, 27, 28, 31):
        a, b = r[j : j + 2]
        offices(p, a, b, mid + 1.34, 1.05, max(2, round(dist(a, b) / 2.7)), 0.86)
        if j != 31:
            offices(p, a, b, z + 0.84, 1.52, max(2, round(dist(a, b) / 2.7)), 1.47)
    # The council chamber curves onto the high pavement behind the glass-
    # block stairwell. Two separate cuts leave the entry path open.
    heart = [r[1], *r[16:23], *r[33:], r[0]]
    h = eave - 0.88
    cast(p, [*heart, r[1]], z, high)
    p.wall(heart, high, h, board, True)
    p.slab(heart, h, h + 0.22, copper, snow)
    p.trim(heart, h, 0.13, copper)
    p.band(r[36:43], high - 0.16, 0.19, -0.08, 0.18, dark)
    for j in range(37, 42):
        offices(p, r[j], r[j + 1], high + 0.82, 2.15, 2, 1.18, j)
    for k in (41, 42, 43):
        p.face(r[k], r[k + 1])
        p.room(0, high + 0.87, dist(r[k], r[k + 1]) * 0.57, 1.39, copper, panes=1)
    for j in [33, 36]:
        offices(p, r[j], r[j + 1], high + 0.49, 2.35, round(dist(r[j], r[j + 1]) / 2.6), 1.9, j)
    blocks(p, r[18], r[19], mid - 0.19, 6.09, 6.02)
    blocks(p, r[20], r[21], mid, 3.34, 5.87)
    p.band(r[15:18], high - 0.021, 0.19, -0.08, 0.82, concrete, cap=snow)
    p.band(r[15:18], high + 1.175, 0.056, 0.71, 0.81, green)
    p.posts(r[15:18], high + 0.15, high + 1.22, 0.365 if p.close else 1.2, 0.044, green, out=0.76)
    offices(p, r[15], r[16], mid + 1.18, 0.91, 2, 0.98)
    offices(p, r[16], r[17], mid + 1.18, 0.91, 3, 0.96)
    p.face(r[16], r[17])
    p.room(0, z + 0.1, 4.48, 2.84, dark, True, 4)
    p.box(copper, 0, mid - 0.11, 0.81, 5.24, 0.25, 1.73)
    p.box(snow, 0, mid + 0.075, 0.8, 5.28, 0.146, 1.77)
    if p.close:
        banner(p, high)
        for i in [18, 20]:
            p.face(r[i], r[i + 1])
            p.box(copper, 0, mid - 0.56, 0.22, dist(r[i], r[i + 1]), 0.88, 0.58)
    # Raised clerestory along the angle of the long wing.
    p.face(r[1], r[2], 0.08, h, -4.45)
    p.box(board, 0, -0.19, 0, 14.34, 1.45, 4.22)
    for s in (-1, 1):
        p.box(glass, 0, 0.19, s * 2.131, 13.82, 0.49, 0.08)
        for i in range(-6, 7):
            p.box(copper, 1.04 * i, 0.19, s * 2.20, 0.057, 0.63, 0.057)
    p.box(snow, 0, 0.52, 0, 14.55, 0.23, 4.35)
    p.box(copper, 0, 0.72, 0, 14.55, 0.21, 2.92)
    p.box(snow, 0, 0.86, 0, 14.55, 0.12, 2.95)
    p.at()


workshop({'municipio': municipio})
