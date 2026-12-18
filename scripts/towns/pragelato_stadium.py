"""Reconstruction of the five Pragelato hills and the Rivets stands.

Public photographs and design drawings by the engineers give the paired
steel supports, central girder, launch huts, judges' cabin and seating.
The structures are visual estimates fitted to the IGN/ICE terrain inset.
"""

from math import dist, radians, tan
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architecture import workshop, lettering, pairs
from blender_mesh import STUCCO, IRON, GLASS, BOARDS, steel, dark, snow, silver, tin

zinc = IRON, 0x8398A0
rust = BOARDS, 0x9F643D
ice = STUCCO, 0xD7E4EE
stone = STUCCO, 0xA6A59D
blue = IRON, 0x29718D
oxide = IRON, 0xBD4A33
glass = GLASS, 0x486676, 0.17


def lift(p, row):
    x, z = row['start']
    d = dist(row['start'], row['lip'])
    limit = dist(row['lip'], row['axis'][2])
    large = row['k'] >= 95
    half = row['width'] / 2
    h = [v - p.base for v in row['grade']]
    angle = row['angle']
    p.at(x, 0, z, angle)
    # A continuous transition between the steep approach and the table.
    # Keep steel above the real hillside even at the little school jumps.
    m, lip = tan(radians(row['slope'])), tan(radians(row['tilt']))
    grade = []
    for i in range(37):
        u = 1 - i / 36
        rise = lip * u + (m - lip) * (u * u / 0.96 if u < 0.48 else u - 0.24)
        grade.append(max(h[36] + row['table'] + rise * d, h[i] + (1.34 if large else 0.83)))

    def y(t):
        i = max(0, min(35, int(t / d * 36)))
        return grade[i] + (grade[i + 1] - grade[i]) * (t / d * 36 - i)

    def strip(a, b, left, right, bottom, top, material):
        def ring(t):
            return [
                (left, y(t) + bottom, t),
                (right, y(t) + bottom, t),
                (right, y(t) + top, t),
                (left, y(t) + top, t),
            ]

        p.rings(material, [ring(a), ring(b)])

    # Six separately supported spans. The upper landings are sheltered by
    # the launch huts. Keep their heads high above the inrun.
    for j in range(1, 7):
        t = j * (d - 2) / 6
        floor = h[6 * j]
        crest = y(t) - 0.76
        for side in (-1, 1):
            u = side * half * 0.62
            p.box(stone, u, floor - 0.59, t, 0.85, 1.78, 1.01)
            if crest > floor:
                p.rod(zinc, (u, floor - 0.31, t), (u, crest, t), 0.174, count=7)
        p.box(steel, 0, crest, t, half * 1.66, 0.254, 0.53)
        if crest - floor > 2:
            for side in (-1, 1):
                p.rod(steel, (side * half * 0.62, floor, t), (-side * half * 0.62, crest, t), 0.058, count=5)
    segments = 36 if p.close else 12
    for i in range(segments):
        a, b = d * i / segments, d * (i + 1) / segments
        strip(a, b, -half, half, -0.255, 0, silver)
        strip(a, b, -half * 0.64, half * 0.64, -0.82, -0.23, tin)
        strip(a, b, -half + 0.15, half - 0.15, 0, 0.096, snow)
        for s in (-1, 1):
            c = s * half
            strip(a, b, c - 0.063, c + 0.063, 0, 0.367, zinc)
            p.rod(dark, (c, y(a) + 0.925, a), (c, y(b) + 0.925, b), 0.051, count=4)
            if p.close:
                strip(a, b, 0.174 * s - 0.043, 0.174 * s + 0.043, 0.096, 0.11, steel)
                for j in range(2):
                    t = a + (b - a) * 0.5 * j
                    p.box(zinc, c, y(t) + 0.555, t, 0.06, 0.812, 0.067)
                p.box(zinc, 0, y(a) - 0.247, a, half * 2 + 0.22, 0.25, 0.163)
    if large:
        p.box(stone, 0, (grade[0] + h[0]) / 2 - 1, -0.42, 5.36, grade[0] - h[0] + 2.1, 5.86)
        p.box(glass, 0, grade[0] + 1.66, -1.4, 7.72, 3.31, 4.95)
        p.box(rust, 0, grade[0] + 0.57, -1.32, 7.83, 1.15, 4.95)
        p.box(dark, 0, grade[0] + 3.64, -0.58, 8.89, 0.53, 7.98)
        p.box(snow, 0, grade[0] + 3.96, -0.58, 8.93, 0.14, 8.01)
        for s in (-1, 1):
            p.box(tin, 3.54 * s, grade[0] + 1.71, 2.392, 0.25, 3.77, 0.289)
        if p.close:
            for j in range(-4, 5):
                p.box(steel, 0.93 * j, grade[0] + 2.06, 1.104, 0.073, 2.47, 0.124)
            for j in range(33):
                t = (j + 0.5) * 0.34
                p.box(zinc, half - 0.408, y(t) + 0.094, t, 0.686, 0.16, 0.33)
    # The two edges of the landing are probed independently. Bury the
    # skirts below grade so changes of terrain LOD cannot open gaps.
    n = (len(h) - 37) // 3 - 1
    for s in (-1, 1):

        def edge(j):
            u = j / n
            w = half + (row['fan'] / 2 - half) * min(1, u * 1.24)
            return s * w, max(p.foot + 0.35, h[37 + 3 * j + 1 + s]), d + u * limit

        prev = edge(0)
        for j in range(1, n + 1):
            if not p.close and j % 3 and j < n:
                continue
            here = edge(j)

            def rail(q):
                u, v, t = q
                return [
                    (u - 0.078, v - 0.32, t),
                    (u + 0.078, v - 0.32, t),
                    (u + 0.078, v + 0.72, t),
                    (u - 0.078, v + 0.72, t),
                ]

            p.rings(zinc if row['k'] < 95 else blue, [rail(prev), rail(here)])
            if p.close:
                u, v, t = here
                p.box(tin, u, v + 0.30, t, 0.14, 1.22, 0.16)
                p.rod(snow, (prev[0], prev[1] + 0.764, prev[2]), (u, v + 0.764, t), 0.066, count=5)
                if j % 6 == 0:
                    p.box(oxide, u, v + 0.728, t, 0.24, 0.44, 0.32)
            prev = here
    if large:
        for j in (4, 13, 23, 34):
            t = d * j / 36
            sign = -1 if row['k'] == 95 else 1
            u = sign * (half + 3.45)
            bottom = h[j]
            p.rod(zinc, (u, bottom - 4, t), (u, bottom + 14, t), 0.18, 0.116, count=6)
            p.box(dark, u, bottom + 14, t, 2.21, 1.38, 0.392)
            for q in range(3):
                p.panel(ice, u + (q - 1) * 0.687, bottom + 14, t + 0.213, 0.61, 1.19)


def huts(p):
    for ref, path in p.annexes.items():
        m = p.detail['buildings'][ref]
        lo, hi = m['foot'] - p.base, m['eave'] - p.base
        if ref.startswith('w'):
            # Single judges' tower above the landing slopes.
            p.slab(path, lo, hi - 6.21, stone)
            p.slab(path, hi - 6.21, hi, rust, snow)
            for a, b in pairs(path, True):
                p.face(a, b)
                w = dist(a, b) - 0.95
                n = max(1, round(w / 1.32))
                for j in (0, 1):
                    p.box(glass, 0, hi - 4.547 + 2.82 * j, 0.043, w, 1.84, 0.16)
                    for ix in range(n + 1):
                        p.box(dark, w * (ix / n - 0.5), hi - 4.547 + 2.82 * j, 0.17, 0.069, 1.89, 0.127)
                for j in range(4):
                    p.panel(
                        dark, -w * 0.26 + (j % 2) * w * 0.52, hi - 7.96 - (j // 2) * 3.04, 0.021, 0.62, 1.39
                    )
                p.box(steel, 0, hi - 6.22, 0.18, w + 1.3, 0.27, 0.94)
            p.trim(path, hi, 0.54)
        else:
            p.slab(path, lo, hi - 1.43, stone)
            p.slab(path, hi - 1.43, hi, tin, snow)
            p.trim(path, hi, 0.42)
            for a, b in pairs(path, True):
                if dist(a, b) > 3:
                    p.face(a, b)
                    w = dist(a, b) - 0.51
                    p.panel(glass, 0, hi - 0.698, 0.025, w, 0.91)
                    if p.close:
                        for i in range(int(w / 1.42)):
                            p.box(zinc, -w / 2 + i * 1.42, hi - 0.693, 0.029, 0.079, 0.98, 0.076)


def stands(p):
    assert p.ref == '001201/edifc/22' and len(p.r) == 68
    p.slab(p.r, p.foot, 1.33, stone, snow)
    # Curved rear wing, central steps and raised seating run along the
    # surveyed eastern wall. The lower apron remains open to the field.
    wing = p.r[3:21] + [[4590, -5240], [4569, -5264]]
    p.slab(wing, 1.32, 7.75, p.paint, snow)
    p.trim(wing, 7.75)
    for a, b in pairs(wing, True):
        p.face(a, b)
        w = dist(a, b)
        for y in (3.14, 6.19):
            p.panel(glass, 0, y, 0.025, w - 0.14, 1.87)
            if p.close:
                for t in range(1, max(1, round(w / 1.44))):
                    p.box(zinc, w * (t / round(w / 1.44) - 0.5), y, 0.035, 0.06, 1.97, 0.064)
        p.box(zinc, 0, 4.597, 0.05, w, 0.337, 0.198)
    # Enclosed media pavilion beside the first row.
    path = p.r[52:] + p.r[:4] + [p.r[47]]
    p.slab(path, 1.3, 5.76, glass, snow)
    p.trim(path, 5.76, 0.56)
    for a, b in pairs(path, True):
        w = dist(a, b)
        if w < 1.3:
            continue
        p.face(a, b)
        for y in (1.91, 4.9):
            p.box(steel, 0, y, 0.06, w, 0.43, 0.156)
        n = max(1, round(w / 1.53))
        for t in range(n + 1):
            p.box(tin, w * (t / n - 0.5), 3.5, 0.09, 0.078, 3.87, 0.161)
        if w > 3:
            p.box(dark, 0, -0.02, 0.031, 2.52, 2.68, 0.12)
            p.box(zinc, 0, 1.269, 0.485, 2.889, 0.16, 1.28)
    p.face(p.r[60], p.r[61])
    for j in range(-6, 7):
        p.box(tin, j * 1.66, 3.55, 0.06, 0.091, 4.38, 0.14)
    p.face(p.r[30], p.r[43])
    for j in range(13):
        y = 1.51 + j * 0.368
        z = -1.36 - j * 0.92
        p.box(stone, 0, y - 0.241, z, 49.1, 0.49, 0.97)
        p.box(snow, 0, y + 0.03, z, 49.1, 0.069, 0.93)
        if p.close:
            for k in range(-3, 4):
                p.box(rust, 6.99 * k, y + 0.156, z, 6.13, 0.207, 0.51)
                p.box(snow, 6.99 * k, y + 0.292, z, 6.13, 0.082, 0.47)
    p.box(dark, 0, 6.32, -13.38, 49.3, 0.51, 1.73)
    p.box(blue, 0, 1.37, -0.16, 48.9, 1.18, 0.36)
    lettering(p, 'PRAGELATO', 0, 1.37, 0.035, 10.78, 0.63, snow)
    huts(p)
    for hill in p.detail['spans']:
        lift(p, hill)


workshop({'olimpico': stands})
