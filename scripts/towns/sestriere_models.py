"""Blender arc segments for the towers of Sestriere, in metres.

blender -b -t 6 --python-exit-code 1 -P scripts/towns/sestriere_models.py
python scripts/towns/pack.py torri

Model references, dates and estimated dimensions in observations.py and
compounds.py. The street and mountain models share radius and floor datums.
"""

import sys
from math import asin, cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import (
    GLASS,
    IRON,
    STUCCO,
    Part,
    black,
    brass,
    dark,
    export,
    reset,
    silver,
    slate,
    snow,
    steel,
    tin,
    white,
)

# Each curved bay is repeated around +Y. Sector edges lie on the same
# radius at both levels of detail. Use real insets rather than black decals.
PITCH = 3.05
RUBY = (10, 0xC2714C)
CLAY = (10, 0xA95C3A)
CHALK = (STUCCO, 0xF5F2E9)
EARTH = (STUCCO, 0xB8B5AB)
ICE = (STUCCO, 0xD7DFDE)
TEAL = (IRON, 0x447A7D)
GREEN = (GLASS, 0x3F6264, 0.16)
LAMP = (GLASS, 0xB59466, 0.73)
REFLECT = (GLASS, 0x293642, 0.12)
FRAME = (IRON, 0xF1EBE0)
RING = {'Rossa': (10.39, 20, RUBY), 'Bianca': (12.87, 26, CHALK), 'Atleti': (11.15, 10, ICE)}


class Arc(Part):
    def __init__(self, kind, detail, section):
        super().__init__(kind + section + ('' if detail else 'Hill'))
        self.kind = kind
        self.detail = detail
        self.r, n, self.paint = RING[kind]
        self.a = pi / n
        self.steps = (6 if n == 10 else 4) if detail else 2

    def skin(self, finish, y, t, r=None, end=None, lo=None, hi=None, n=None):
        r = self.r if r is None else r
        end = r if end is None else end
        lo = -self.a if lo is None else lo
        hi = self.a if hi is None else hi
        count = n or self.steps

        def p(a, h, d):
            return (d * sin(a), h, d * cos(a))

        for i in range(count):
            a = lo + (hi - lo) * (i / count)
            b = lo + (hi - lo) * ((i + 1) / count)
            u, v = a * self.r, b * self.r
            if r == 0 or end == 0:
                self.polygon(
                    finish,
                    [p(a, y, r), p(b, y, r), p(b, t, end)]
                    if end == 0
                    else [p(a, y, r), p(b, t, end), p(a, t, end)],
                )
            else:
                self.polygon(
                    finish,
                    [p(a, y, r), p(b, y, r), p(b, t, end), p(a, t, end)],
                    [(u, y), (v, y), (v, t), (u, t)] if y != t else [(u, r), (v, r), (v, end), (u, end)],
                )

    def lip(self, finish, y, h, inner, outer):
        self.skin(finish, y, y, inner, outer)
        self.skin(finish, y, y + h, outer)
        self.skin(finish, y + h, y + h, outer, inner)

    def opening(self, y0, y1, low, high, width, frame, surround, glass, dist):
        half = asin(0.5 * width / self.r)
        r = self.r
        front = r * cos(half)
        back = front - dist
        x = width / 2
        self.skin(surround, y0, low)
        self.skin(surround, high, y1)
        self.skin(surround, low, high, lo=-self.a, hi=-half, n=2)
        self.skin(surround, low, high, lo=half, hi=self.a, n=2)
        self.skin(surround, low, low, r, back, lo=-half, hi=half, n=2)
        self.skin(surround, high, high, back, r, lo=-half, hi=half, n=2)
        for i in [-1, 1]:
            self.polygon(
                black,
                [
                    (i * x, low, front),
                    (i * x, high, front),
                    (i * x, high, back - 0.011),
                    (i * x, low, back - 0.011),
                ][::i],
            )
        self.polygon(glass, [(-x, low, back), (x, low, back), (x, high, back), (-x, high, back)])
        if not self.detail:
            return
        cy = (low + high) / 2
        for u in [-x + 0.033, 0, x - 0.033]:
            self.box(frame, u, cy, back + 0.026, 0.064, high - low, 0.058)
        for y in [low + 0.034, high - 0.034]:
            self.box(frame, 0, y, back + 0.033, width, 0.062, 0.076)
        self.box(slate, 0, low - 0.033, front - 0.065, width + 0.134, 0.081, 0.346, 0.011)
        self.box(snow, 0, low + 0.03, front + 0.035, width + 0.081, 0.05, 0.14, 0.012)


def common_room(p):
    r = p.r
    if p.kind == 'Rossa':
        p.opening(0, PITCH, 1.02, 2.02, 1.274, dark, RUBY, REFLECT, 0.184)
        if p.detail:
            p.box(CLAY, 0, 2.07, r - 0.018, 1.43, 0.09, 0.067)
    else:
        p.opening(0, PITCH, 0.89, 2.16, 1.224, steel, CHALK, REFLECT, 0.16)
        # A subtly projecting white rib between each pair of openings.
        # Its own return catches the low winter sun on the western face.
        p.at(yaw=p.a)
        p.box(EARTH, 0, PITCH / 2, r + 0.081, 0.657, PITCH, 0.217)
        p.box(white, 0, PITCH / 2, r + 0.197, 0.565, PITCH, 0.04)
        p.at()


def atleti_room(p, crown):
    r = p.r
    h = PITCH - 0.22 if crown else PITCH
    p.opening(
        0,
        h,
        0.15 if crown else 0.69,
        h - 0.16 if crown else h - 0.36,
        2.46,
        steel,
        (GLASS, 0x304650) if crown else CHALK,
        GREEN,
        0.154,
    )
    for i in [-1, 1]:
        p.at(yaw=i * 0.128)
        p.box(steel, 0, h / 2, r + 0.024, 0.119, h, 0.112)
        if p.detail:
            p.box(silver, 0, h / 2, r + 0.098, 0.048, h, 0.045)
        p.at()
    if p.detail:
        p.box(FRAME, 0, 1.73, r - 0.19, 2.43, 0.086, 0.061)
        p.box(tin, 0, h - 0.21, r - 0.104, 2.52, 0.167, 0.165)
    p.at(yaw=p.a)
    p.box(steel, 0, h / 2, r - 0.023, 0.085, h, 0.155)
    if crown:
        p.box(TEAL, 0, h / 2, r + 0.059, 0.15, h, 0.07)
    p.at()


def base(p):
    r = p.r
    hub = p.kind == 'Atleti'
    rr = r * 0.58 if hub else r - 0.24
    p.skin(EARTH, -7.4, 0.07, rr)
    p.skin(REFLECT, 0.065, PITCH - 0.231, rr)
    p.lip(CHALK, PITCH - 0.245, 0.223, rr - 0.11, r + 0.081)
    p.skin(white, PITCH - 0.023, PITCH, r + 0.081, r)
    p.at(yaw=p.a)
    p.box(tin if hub else white, 0, 1.485, rr, 0.274, 2.95, 0.287)
    p.at()
    if p.detail:
        for i in (-1, 0, 1):
            p.at(yaw=p.a * i / 2)
            p.box(steel, 0, 1.413, rr + 0.026, 0.066, 2.857, 0.12)
        p.at()
        p.skin(silver, 2.155, 2.22, rr + 0.028)
        p.skin(slate, 0, 0.18, rr + 0.042)
        if hub:
            # Cylindrical wings cantilever over the lobby. Cast steel
            # spokes follow each window centre on the soffit.
            p.box(steel, 0, PITCH - 0.34, (rr + r) * 0.5, 0.19, 0.223, r - rr)


def crown(p):
    r = p.r
    red = p.kind == 'Rossa'
    hub = p.kind == 'Atleti'
    if red:
        p.lip(CLAY, -0.15, 0.27, r - 0.03, r + 0.32)
        p.lip(snow, 0.106, 0.052, r - 0.02, r + 0.33)
        p.opening(0.12, 2.83, 0.58, 2.39, 2.335, steel, CLAY, REFLECT, 0.154)
        if p.detail:
            p.box(dark, 0, 1.99, r - 0.166, 2.36, 0.041, 0.104)
    elif hub:
        atleti_room(p, True)
    else:
        common_room(p)
    brim = r + (1.14 if red else 0.67 if hub else 0.31)
    p.lip(dark if hub else CHALK, 2.81, 0.213, r - 0.45, brim)
    p.skin(steel, 3.02, 3.117, brim + 0.03)
    p.skin(snow, 3.113, 3.24, brim + 0.038, brim + 0.071)
    p.skin(snow, 3.24, 3.385, brim + 0.071, 0)
    if p.detail:
        if red:
            p.skin(white, 2.72, 2.829, r + 0.227, r + 1.12)
        if not hub:
            rr = r - 0.11
            for y in [3.55, 3.91, 4.22]:
                p.skin(steel, y, y + 0.043, rr)
                p.skin(steel, y + 0.043, y, rr - 0.019)
            for i in (-0.5, 0.5):
                a = i * p.a
                p.rod(
                    dark, (rr * sin(a), 3.18, rr * cos(a)), (rr * sin(a), 4.25, rr * cos(a)), 0.031, count=5
                )
        else:
            p.box(steel, 0.26, 3.448, r * 0.64, 0.85, 0.387, 0.79)
            p.box(snow, 0.26, 3.664, r * 0.64, 0.888, 0.083, 0.844, 0.018)


def clock(full):
    # Upright on the plinth at the Agnelli shopping centre.
    name = 'Orologio' + ('' if full else 'Hill')
    p = Part(name)
    p.box(CHALK, 0, 7.77, 0, 6.52, 16.66, 6.52, 0.035)
    p.box(slate, 0, 16.024, 0, 6.7, 0.176, 6.7)
    p.box(snow, 0, 16.18, 0, 6.754, 0.14, 6.754, 0.032)
    for side in range(4):
        yaw = pi * side / 2
        p.at(yaw=yaw)
        # Two faces visible from the square. Continue the dial detail
        # on the rear faces as an estimate. All hands use game time.
        p.rod(tin, (0, 13.223, 3.247), (0, 13.223, 3.297), 1.28, count=48 if full else 16)
        p.rod(
            (11, 0xFFFDF7, 0.29),
            (0, 13.223, 3.296),
            (0, 13.223, 3.32),
            1.248,
            count=48 if full else 16,
        )
        p.rod(brass, (0, 13.223, 3.32), (0, 13.223, 3.458), 0.097, count=12 if full else 6)
        for i in range(60 if full else 12):
            a = pi * i / (30 if full else 6)
            major = not full or i % 5 == 0
            p.at(3.326 * sin(yaw), 13.223, 3.326 * cos(yaw), yaw=yaw, roll=a)
            p.box(
                black if major else steel,
                0,
                1.063 if major else 1.137,
                0.017,
                0.086 if major else 0.027,
                0.261 if major else 0.09,
                0.046,
            )
        if side in (2, 3) and full:
            p.at(yaw=yaw)
            for j in range(3):
                h = 1.76 + 3.16 * j
                p.box(steel, 0.62, h, 3.269, 0.725, 1.539, 0.063)
                p.box(REFLECT, 0.62, h, 3.302, 0.578, 1.352, 0.037)
                p.box(slate, 0.62, h - 0.829, 3.349, 0.91, 0.066, 0.204)
    p.at()
    if full:
        p.rod(steel, (0, 16, 0), (0, 16.99, 0), 0.249)
        p.rod(tin, (0, 16.97, 0), (0, 17.137, 0), 0.367)
    p.finish()


reset()
for full in [True, False]:
    for style in RING:
        for section, fn in [('Base', base), ('Room', common_room), ('Crown', crown)]:
            part = Arc(style, full, section)
            if style == 'Atleti' and section == 'Room':
                atleti_room(part, False)
            else:
                fn(part)
            part.finish()
    clock(full)
hand = Part('ClockHand')
hand.box((IRON, 0x912B27), 0, 0.462, 0.013, 0.103, 1.16, 0.055, 0.016)
hand.finish()
export('torri')
