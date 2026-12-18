"""La Torre, Sauze d’Oulx.

Two plans, a surveyed podium and an independent map of the white upper
cylinder. The revolving sequence of rooms has a single opening per bay.
Heights, columns, casements, sky lantern and steps are a visual study of
the municipal and hotel views. Keep the roof silhouette in both meshes.
"""

from math import cos, sin, pi, atan2, dist
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
from architecture import workshop, lettering
from blender_mesh import IRON, STONE, STUCCO, GLASS, dark, rock, silver, snow, tin

green = IRON, 0x245245
teal = IRON, 0x1C433E
concrete = STUCCO, 0xD8D8D4
marble = STONE, 0xC6C2B7
slate = STONE, 0x78756F
blue = GLASS, 0x527384, 0.08


def rail(p, r, y, start, end, posts, mat=green, height=0.87):
    pts = [
        (r * sin(start + (end - start) * i / posts), r * cos(start + (end - start) * i / posts))
        for i in range(posts + 1)
    ]
    for (x, z), (u, v) in zip(pts, pts[1:]):
        p.rod(mat, (x, y, z), (x, y + height, z), 0.03, count=5)
        for t in (0.29, 0.59, 1):
            p.rod(mat, (x, y + height * t, z), (u, y + height * t, v), 0.027 if t < 1 else 0.043, count=5)
    x, z = pts[-1]
    p.rod(mat, (x, y, z), (x, y + height, z), 0.03, count=5)


def entrance(p, x, z, front, r, deck, lobby):
    p.at(x, 0, z, front)
    # The lower storey is recessed behind a white colonnade. A shallow
    # fan of treads bridges the difference to the car court uphill.
    p.rod(teal, (0, deck, 0), (0, lobby, 0), r - 0.94, count=48)
    p.rod(marble, (0, deck - 0.25, 0), (0, deck, 0), r + 0.46, count=72)
    for i in range(4):
        radius = r + 0.77 + i * 0.385
        for j in range(6):
            a = (j - 2.5) * 0.118
            p.at(x + radius * sin(front + a), 0, z + radius * cos(front + a), front + a)
            p.box(marble, 0, deck - 0.46 - i * 0.088, 0, radius * 0.12, 0.92 - i * 0.168, 0.86)
            if p.close:
                p.box(slate, 0, deck - 0.056 - i * 0.172, 0.431, radius * 0.119, 0.054, 0.057)
    width = 2 * (r - 1.01) * sin(pi / 24)
    for i in range(24):
        a = front + i * pi / 12
        p.at(x, 0, z, a)
        p.rod(p.paint, (0, deck, r - 0.39), (0, lobby, r - 0.39), 0.497, 0.353, count=16 if p.close else 8)
        if p.close:
            p.rod(concrete, (0, deck + 0.002, r - 0.39), (0, deck + 0.15, r - 0.39), 0.54, count=16)
        p.at(x, 0, z, a + pi / 24)
        door = i in (0, 23)
        p.room(
            0,
            deck + 0.021 if door else deck + 0.34,
            width - 0.17,
            lobby - deck - (0.68 if door else 0.48),
            green,
            bright=i % 4 != 2,
            panes=2 if door else 3,
            out=r - 0.91,
        )
        if p.close and door:
            p.box(green, 0, lobby - 0.36, r - 0.83, width - 0.08, 0.68, 0.095)
            for j in range(3):
                p.box(silver, 0, deck + 0.28 + j * 0.21, r - 0.735, width - 0.4, 0.049, 0.046)
    if not p.close:
        return
    p.at(x, 0, z, front)
    p.box(concrete, 0, lobby + 0.135, r + 0.004, 6.15, 0.66, 0.38)
    lettering(p, p.signs['stay'], 0, lobby + 0.147, r + 0.216, 5.72, 0.498, teal)
    for i in range(4):
        cx = (i - 1.5) * 0.49
        for k in range(5):
            a = 2 * k * pi / 5
            p.polygon(
                green,
                [
                    (cx + 0.193 * sin(a + t), lobby + 0.77 + 0.193 * cos(a + t), r + 0.043)
                    for t in (0, 4 * pi / 5, -4 * pi / 5)
                ],
            )
    for s in [-1, 1]:
        rail(p, r + 0.37, deck, s * 0.354, s * 1.55, 10)
        for a in [s * 0.416, s * 1.2]:
            cx, cz = (r + 0.33) * sin(a), (r + 0.33) * cos(a)
            p.rod(teal, (cx, deck, cz), (cx, lobby - 0.53, cz), 0.054)
            p.rod((GLASS, 0xEBD2A4, 0.92), (cx, lobby - 0.52, cz), (cx, lobby + 0.024, cz), 0.145, 0.24, 6)
            p.rod(teal, (cx, lobby, cz), (cx, lobby + 0.243, cz), 0.284, 0.037, 6)


def roof(p, x, z, front, r):
    y = p.eave
    p.at(x, 0, z, front)
    p.rod(tin, (0, y - 0.1, 0), (0, y + 0.063, 0), r + 0.069, count=64)
    p.rod(snow, (0, y + 0.063, 0), (0, y + 0.195, 0), r + 0.128, count=64)
    p.rod(concrete, (0, y, 0), (0, y + 2.24, 0), 8.45, count=48)
    p.rod(snow, (0, y + 2.24, 0), (0, y + 2.39, 0), 8.52, count=48)
    p.rod(tin, (0, y + 2.37, 0), (0, y + 2.69, 0), 5.62, count=40)
    p.rod(blue, (0, y + 2.68, 0), (0, y + 3.39, 0), 5.48, 0.89, count=36)
    p.rod(tin, (0, y + 3.39, 0), (0, y + 3.52, 0), 0.92, count=20)
    if p.close:
        rail(p, r - 0.56, y + 0.15, 0, 2 * pi, 32, tin, 0.924)
        for i in range(18):
            a = 2 * pi * i / 18
            p.rod(tin, (0, y + 3.52, 0), (5.53 * sin(a), y + 2.71, 5.53 * cos(a)), 0.057, count=5)
        p.rod(tin, (0, y + 3.082, 0), (0, y + 3.14, 0), 2.71, count=36)
    for i in range(16):
        p.at(x, 0, z, front + i * pi / 8)
        p.room(0, y + 0.31, 3.17, 1.68, tin, out=8.451, panes=4)
    p.at(x, 0, z, front)
    for u, v, h in [(8.8, 2.26, 10.75), (-7.81, -7.7, 6.9), (-2.5, -9.5, 4.89)]:
        p.rod(tin, (u, y + 0.19, v), (u, y + 2.17, v), 0.21, count=6)
        p.rod(dark, (u, y + 2.15, v), (u, y + h, v), 0.065, 0.029, 5)
        if p.close:
            p.rod(tin, (u - 0.63, y + h - 2, v), (u + 0.63, y + h - 2, v), 0.047, count=5)


def latorre(p):
    plan = p.detail['drum']
    x, z, r = (plan[k] for k in ('x', 'z', 'radius'))
    core = plan['core']
    # Align the entrance to the curved lip facing Via della Torre.
    front = atan2(sum(v[0] - x for v in p.r[21:25]), sum(v[1] - z for v in p.r[21:25]))
    deck, lobby = 2.43, 6.89
    p.slab(p.r, p.foot, 1.597, rock, cap=marble)
    p.band(p.r, 1.597, 0.09, -2.42, 0.058, snow, True)
    p.at(x, 0, z)
    p.rod(p.paint, (0, 1.57, 0), (0, deck - 0.15, 0), r + 0.35, count=72)
    entrance(p, x, z, front, r, deck, lobby)
    p.at(x, 0, z)
    p.rod(concrete, (0, lobby - 0.1, 0), (0, lobby + 0.43, 0), r + 0.017, count=96)
    p.rod(p.paint, (0, lobby + 0.427, 0), (0, p.eave, 0), r, count=96)
    shaft = [*core, [x, z]]
    p.slab(shaft, 1.47, p.eave + 0.87, p.paint, cap=snow)
    u, v = core[1:3]
    p.face(u, v)
    width = dist(u, v)
    p.box(concrete, 0, p.eave + 0.82, 0, width + 0.07, 0.14, 0.125)
    p.box(teal, 0, (p.eave + 2.35) / 2, 0, 0.19, p.eave - 0.65, 0.073)
    pitch = (p.eave - lobby - 0.53) / (plan['levels'] - 1)
    for i in range(32):
        a = front + (i + 0.5) * pi / 16
        if abs((a - atan2(u[0] - x, u[1] - z) + pi) % (2 * pi) - pi) < 0.156:
            continue
        p.at(x, 0, z, a)
        if p.close:
            p.panel(concrete, 0, (p.eave + lobby) / 2, r + 0.007, 0.031, p.eave - lobby - 0.16)
        for j in range(plan['levels'] - 1):
            y = lobby + 0.924 + j * pitch
            lit = (i * 17 + j * 11 + i * j * 7) % 13 < 5
            if p.close:
                p.room(0, y, 1.146, 1.364, dark, lit, out=r - 0.005, shade=0.77 if (i + j) % 3 else 1)
                p.box(slate, 0, y + 0.052, r + 0.081, 1.254, 0.122, 0.236)
                p.panel(tin, 0, y + 0.68, r + 0.054, 0.97, 0.036)
            else:
                p.panel((GLASS, 0x31404A, 0.65 if lit else 0.047), 0, y + 0.655, r + 0.025, 1.14, 1.36)
    roof(p, x, z, front, r)


workshop({'latorre': latorre})
