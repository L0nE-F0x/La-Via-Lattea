"""Cable-aligned lifting equipment for the Sestriere station survey.

The pivot is on the return axle in the plane of the rope. +Z points
out towards the first span. Each line has a light silhouette and a near
mesh, with shared materials. Wheels, clamps and the cable still move.
"""

import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import (
    CLOTH,
    GLASS,
    IRON,
    STONE,
    Part,
    brass,
    dark,
    export,
    reset,
    silver,
    snow,
    steel,
    tin,
)

marine = (IRON, 0x233844)
rail = (IRON, 0x879597)
paint = (IRON, 0xD6D9D7)
rubber = (CLOTH, 0x182028)
green = (IRON, 0x256443)
sage = (IRON, 0x678269)
lemon = (IRON, 0xF0A81B)
tomato = (IRON, 0xC32E19)
beacon = (IRON, 0xEE6A0D, 0.8)
lamp = (IRON, 0xFFFFEA, 1.8)
snowglass = (GLASS, 0x182633, 0.262)
both = (-1, 1)


def trim(t, a, b, width=0.025, material=rail):
    t.rod(material, a, b, width, count=5, capped=False)


def pan(t, finish, levels, detail, radius=1.0, steps=10, closed=True):
    def section(y, w, rear, nose):
        r = min(radius, w - 0.06, (nose - rear) / 2 - 0.06)
        n = steps if detail else 3
        ring = []
        for i in range(4):
            x = (w - r) * (1 if i < 2 else -1)
            z = (nose - r) if i in (0, 3) else (rear + r)
            for k in range(n + 1):
                a = (i + k / n) * pi / 2
                ring.append((x + r * sin(a), y, z + r * cos(a)))
        return ring

    loops = [section(*q) for q in levels]
    t.rings(finish, loops, close=closed)
    return loops


def fraiteve(detail):
    # The valley survey spans -5.7 to +16.5 m. A curved skirt, inclined
    # continuous glazing and ribbed roof follow the gondola photographs.
    t = Part('Fraiteve' + ('' if detail else 'Far'))
    pan(t, marine, [(1.05, 4.04, -4.91, 15.96), (1.19, 4.55, -5.14, 16.10)], detail, 3.96)
    pan(
        t,
        silver,
        [
            (1.18, 4.56, -5.15, 16.12),
            (1.39, 4.89, -5.38, 16.31),
            (1.65, 5.01, -5.46, 16.4),
            (2.17, 5.04, -5.48, 16.42),
        ],
        detail,
        4.4,
    )
    pan(t, rubber, [(2.16, 5.05, -5.49, 16.43), (2.255, 5.05, -5.49, 16.43)], detail, 4.4, closed=False)
    profile = [
        (2.25, 5.04, -5.48, 16.42),
        (2.98, 4.83, -5.07, 16.14),
        (3.63, 4.41, -4.49, 15.81),
        (4.01, 3.87, -3.89, 15.38),
        (4.18, 3.41, -3.21, 15.05),
    ]
    ribs = pan(t, snowglass, profile, detail, 3.93, closed=False)
    pan(t, tin, [(4.17, 3.43, -3.23, 15.07), (4.27, 3.28, -3.10, 15.03)], detail, 3.94)
    cap = [
        (4.254, 3.39, -3.16, 15.06),
        (4.38, 3.44, -3.21, 15.13),
        (4.49, 3.27, -3.11, 14.99),
        (4.61, 2.6, -2.96, 14.75),
    ]
    pan(t, snow, cap, detail, 3.93)
    if detail:
        for j in range(0, len(ribs[0]), 2):
            for a, b in zip(ribs, ribs[1:]):
                trim(t, a[j], b[j], 0.041, marine)
        for y, w, back, front in (profile[0], profile[-1]):
            pan(
                t,
                silver,
                [
                    (y - 0.025, w + 0.041, back - 0.04, front + 0.04),
                    (y + 0.013, w + 0.04, back - 0.04, front + 0.04),
                ],
                True,
                3.93,
                closed=False,
            )
        for s in both:
            for i in range(9):
                z = 0.51 + i * 1.342
                for (y, w, *_), (top, hi, *_) in zip(profile, profile[1:]):
                    trim(t, (s * w, y, z), (s * hi, top, z), 0.047, marine)
                    trim(t, (s * (w + 0.038), y, z), (s * (hi + 0.027), top, z), 0.012, steel)
                trim(t, (s * 4.895, 1.4, z), (s * 5.04, 2.16, z), 0.016, tin)
                t.box(marine, s * 5.029, 1.89, z + 0.37, 0.031, 0.144, 0.555)
                for j in range(5):
                    t.box(silver, s * 5.055, 1.89, z + 0.16 + 0.102 * j, 0.034, 0.125, 0.038)
                t.box(lamp, s * 4.061, 1.052, z, 0.16, 0.032, 0.83)
                t.box(paint, s * 3.661, 1.058, z, 0.031, 0.032, 1.361)
            for k in range(4):
                trim(
                    t,
                    (s * (1.07 + 0.16 * k), 1.04, -3.36),
                    (s * (1.07 + 0.16 * k), 1.04, 14.62),
                    0.023,
                    steel,
                )
            t.box(rail, s * 0.97, 0.938, 6.34, 0.36, 0.252, 16.94)
            t.box(silver, s * 0.97, 0.818, 6.34, 0.43, 0.058, 16.96)
            for z in [4, 6.25, 8.5, 10.75, 13.0]:
                if s == 1:
                    t.box(tin, 0, 0.914, z, 3.36, 0.22, 0.175)
                t.box(rail, s * 1.51, 0.996, z, 0.15, 0.162, 0.756)
            # Ribbed ventilator openings are inset beneath a snow lip.
            for z in (5.1, 8.7):
                t.box(rail, s * 1.18, 4.699, z, 0.72, 0.38, 2.21, 0.047)
                t.box(snow, s * 1.18, 4.93, z, 0.84, 0.139, 2.33, 0.048)
                for i in range(3):
                    t.box(marine, s * 1.547, 4.658 + 0.08 * i, z, 0.015, 0.042, 1.96)
    # Box girder and a flared bearing above the concrete pier.
    t.box(steel, 0, 0.97, 6.96, 1.36, 0.202, 14.91)
    t.extrude_x(rail, -0.62, 0.62, [(0.638, 2.93), (0.94, 1.72), (0.95, 7.67), (0.638, 4.7)])
    if detail:
        for s in both:
            for j in range(7):
                z = 5.3 + j * 1.334
                t.box(tin, s * 2.58, 1.037, z, 1.774, 0.05, 1.302, 0.01)
                t.box(silver, s * 2.58, 1.008, z + 0.55, 1.63, 0.031, 0.066)
    # Face under the outer glazing leaves the skyline and rope unobstructed.
    t.box(marine, 0, 1.68, -5.52, 4.66, 0.814, 0.194, 0.045)
    t.box(paint, 0, 1.249, -5.505, 4.69, 0.057, 0.191)
    t.finish()


def pier(detail):
    # Height stretches to the local snow. The bumper overlaps the pedestal
    # by 18 cm. Gauge 5.10 m leaves both lanes and the turn unobstructed.
    t = Part('Pilone' + ('' if detail else 'Far'))
    t.box((STONE, 0xA8A5A0), 0, -3.923, 0, 0.89, 1.41, 1.56, 0.06)
    t.box(steel, 0, -1.28, 0, 0.748, 4.58, 1.294, 0.057)
    pan(
        t,
        (CLOTH, 0xF3B523),
        [
            (-4.38, 0.427, -0.78, 0.78),
            (-4.28, 0.468, -0.826, 0.826),
            (-2.41, 0.468, -0.826, 0.826),
            (-2.33, 0.425, -0.782, 0.782),
        ],
        detail,
        0.134,
        4,
    )
    t.box(rail, 0, 0.637, 0, 0.889, 0.422, 1.703, 0.033)
    if detail:
        for h in (-4.07, -3.98, -2.655):
            pan(
                t,
                marine,
                [(h, 0.475, -0.833, 0.833), (h + 0.038, 0.475, -0.833, 0.833)],
                True,
                0.136,
                4,
                False,
            )
        for s in both:
            t.box(tin, s * 0.344, -0.816, -0.651, 0.049, 2.99, 0.032, 0.008)
            t.box(paint, 0, -1.9, s * 0.657, 0.51, 0.382, 0.031)
            t.box(marine, 0, -1.90, s * 0.677, 0.451, 0.302, 0.017)
            t.box(lemon, 0, -1.88, s * 0.691, 0.06, 0.196, 0.011)
            for i in range(8):
                z = -0.48 + i * 0.132
                t.rod(silver, (s * 0.38, 0.59, z), (s * 0.475, 0.59, z), 0.035, count=6)
        # Service conduit, inspection collar and fasteners.
        trim(t, (0.154, -2.35, -0.675), (0.154, 0.501, -0.675), 0.044, rubber)
        trim(t, (0.283, -2.35, -0.675), (0.283, 0.501, -0.675), 0.025, silver)
        for i in range(4):
            t.box(steel, 0.212, -2.2 + 0.76 * i, -0.725, 0.268, 0.042, 0.055, 0.009)
    t.finish()


def fixed(name, detail):
    # The chair stations have exposed return wheels. The mapped polygon
    # includes the platform. Keep the carrier paths open under the frame.
    t = Part(name + ('' if detail else 'Far'))
    drive = name == 'Capret'
    enamel = sage if drive else green
    railcoat = steel if drive else marine
    t.box(railcoat, 0, 0.864, 3.8, 1.256, 0.27, 1.961, 0.043)
    t.box(enamel, 0, 1.199, 1.411, 1.26, 0.54, 8.73, 0.085)
    for s in both:
        t.box(railcoat, s * 0.55, 0.875, 1.51, 0.166, 0.18, 8.75)
        t.box(enamel, s * 1.13, 1.32, 1, 0.196, 0.414, 8.32)
        t.box(railcoat, s * 3.29, 1.115, 0.761, 0.176, 0.391, 6.67)
        for z in (-2.63, 0, 2.46, 4.66):
            t.box(enamel, 0, 1.366, z, 7.46, 0.331, 0.339)
            trim(t, (s * 0.49, 0.878, z), (s * 2.67, 1.31, z), 0.08, enamel)
        t.box(snow, s * 1.13, 1.567, 1, 0.239, 0.086, 8.229)
        # Outside service gallery and bolted trusses.
        t.box(railcoat, s * 3.571, 1.582, 0.831, 0.885, 0.15, 7.19)
        t.box(snow, s * 3.69, 1.68, 0.84, 0.549, 0.104, 7.08)
        t.box(enamel, s * 3.955, 1.692, 0.836, 0.079, 0.204, 7.25)
        if not detail:
            t.box(steel, s * 3.931, 2.514, 0.823, 0.067, 0.062, 7.18)
        for z in [-2.681, 0.82, 4.343]:
            trim(t, (s * 3.93, 1.698, z), (s * 3.93, 2.54, z), 0.039)
        if not detail:
            continue
        for h in [2.136, 2.56]:
            trim(t, (s * 3.93, h, -2.681), (s * 3.93, h, 4.343), 0.031)
            for z in (-2.681, 4.343):
                trim(t, (s * 3.93, h, z), (s * 3.26, h, z), 0.031)
        for z in (-2.681, 4.343):
            trim(t, (s * 3.26, 1.708, z), (s * 3.26, 2.563, z), 0.031)
        for i in range(9):
            z = -2.681 + i * 0.878
            trim(t, (s * 3.93, 1.728, z), (s * 3.93, 2.541, z), 0.023)
            t.rod(silver, (s * 3.97, 1.701, z), (s * 4.021, 1.701, z), 0.047, count=6)
            t.box(tin, s * 3.48, 1.466, z, 0.922, 0.112, 0.102)
            t.box(rail, s * 3.768, 1.318, z, 0.172, 0.244, 0.124)
            if i % 3 == 0:
                t.box(rubber, s * 3.752, 1.189, z, 0.251, 0.112, 0.251)
                t.box(lamp, s * 3.752, 1.118, z, 0.193, 0.054, 0.208)
            if i == 8:
                continue
            trim(t, (s * 3.951, 1.838, z), (s * 3.951, 2.127, z + 0.876), 0.013, rail)
            t.box(silver, s * 3.215, 1.689, z + 0.421, 0.021, 0.108, 0.806)
        for z in [-2.763, 0, 2.445, 4.574]:
            for h in (1.209, 1.513):
                t.box(railcoat, s * 2.036, h, z, 3.091, 0.042, 0.458)
            for u in [1.203, 2.365, 3.153]:
                t.box(railcoat, s * u, 1.353, z, 0.088, 0.268, 0.4)
                for v in (-1, 1):
                    t.rod(
                        silver, (s * u, 1.365, z + v * 0.197), (s * u, 1.365, z + v * 0.24), 0.037, count=6
                    )
        # The aft saddle braces the two ends of the tension carriage.
        for z in (-2.47, 3.35):
            trim(t, (s * 0.22, 1.39, z), (s * 3.61, 1.564, z + 1.05), 0.047, railcoat)
    t.box(railcoat, 0, 1.328, -3.321, 5.09, 0.881, 0.28, 0.045)
    t.box(snow, 0, 1.796, -3.34, 5.181, 0.102, 0.362, 0.032)
    for s in both:
        t.box(marine, s * 2.42, 1.299, -2.869, 0.103, 0.312, 0.883)
        t.box(railcoat, s * 1.73, 1.187, -3.042, 0.105, 0.104, 0.637)
    t.rod(railcoat, (0, 1.411, 0), (0, 1.92, 0), 0.759, 0.684, 20 if detail else 8)
    t.rod(silver, (0, 1.92, 0), (0, 2.06, 0), 0.595, 0.565, 18 if detail else 8)
    # The drive end has a ribbed machinery hood and inspection hatches.
    if drive:
        t.extrude_x(
            enamel,
            -1.59,
            1.59,
            [(1.547, -1.89), (2.49, -1.69), (3.036, -1.156), (3.099, 2.15), (2.88, 2.682), (1.549, 3.112)],
        )
        t.extrude_x(
            snow,
            -1.659,
            1.659,
            [
                (2.969, -1.264),
                (3.133, -1.359),
                (3.289, -0.94),
                (3.302, 2.169),
                (3.135, 2.531),
                (2.94, 2.554),
                (3.056, 2.146),
            ],
        )
        if detail:
            for s in both:
                for k in range(4):
                    z = -0.839 + 0.817 * k
                    t.box(marine, s * 1.601, 2.298, z, 0.066, 1.312, 0.779)
                    t.box(rail, s * 1.641, 2.298, z, 0.063, 1.235, 0.721)
                    for j in range(7):
                        t.box(tin, s * 1.687, 2.086 + 0.094 * j, z, 0.065, 0.047, 0.626)
                    t.box(dark, s * 1.698, 1.903, z - 0.239, 0.056, 0.119, 0.055)
            t.at(0, 2.32, -1.761, tilt=0.213)
            t.box(marine, 0, 0, 0, 2.906, 0.436, 0.108)
            for j in range(5):
                t.box(rail, 0, -0.16 + j * 0.078, -0.065, 2.863, 0.024, 0.064)
            t.at()
    else:
        for s in both:
            trim(t, (s * 0.977, 1.43, 2.57), (s * 0.977, 2.854, 2.57), 0.132, enamel)
            t.box(steel, s * 0.983, 2.57, 2.571, 0.377, 0.533, 0.341)
            trim(t, (s * 0.977, 2.707, 2.568), (s * 0.977, 1.39, -1.983), 0.082, railcoat)
            trim(t, (s * 0.977, 2.707, 2.568), (s * 0.977, 1.406, 5.263), 0.082, railcoat)
            t.box(railcoat, s * 0.979, 1.612, 3.319, 0.199, 0.184, 4.218)
            if detail:
                for z in [1.143, 2.36, 4.765]:
                    t.box(steel, s * 0.979, 1.636, z, 0.306, 0.352, 0.246, 0.018)
                trim(t, (s * 0.963, 2.694, 2.581), (-s * 0.975, 1.645, 2.558), 0.04, steel)
                trim(t, (s * 0.905, 2.756, 2.599), (s * 0.82, 1.958, -0.263), 0.036, brass)
        t.box(enamel, 0, 2.854, 2.563, 2.448, 0.251, 0.421)
        t.box(snow, 0, 3.013, 2.563, 2.47, 0.096, 0.457)
    if detail:
        t.box(railcoat, 2.731, 1.777, 2.47, 0.441, 0.273, 0.41)
        trim(t, (2.719, 1.806, 2.49), (2.719, 2.629, 2.49), 0.043)
        t.rod(dark, (2.719, 2.579, 2.49), (2.719, 2.684, 2.49), 0.12, 0.113, 10)
        t.rod(beacon, (2.719, 2.688, 2.49), (2.719, 2.887, 2.49), 0.081, 0.069, 10)
    t.finish()


def winch(name, detail):
    # Twin headworks above the Baby tows. Leave the lower wheel and
    # clamps exposed. A shorter matching return hood on Combetta.
    t = Part(name + ('' if detail else 'Far'))
    twin = name == 'Baby'
    color = tomato if twin else marine
    top = 2.148 if twin else 1.672
    t.box(marine, 0, 0.856, 0.873, 1.63, 0.329, 4.171, 0.04)
    t.rod(steel, (0, 0.589, 0), (0, 1.096, 0), 0.537, 0.374, 18 if detail else 8)
    t.extrude_x(
        color,
        -1.023,
        1.023,
        [
            (0.97, -1.257),
            (top - 0.331, -1.144),
            (top, -0.716),
            (top, 2.139),
            (top - 0.293, 2.399),
            (0.97, 2.601),
        ],
    )
    t.extrude_x(
        snow,
        -1.09,
        1.09,
        [
            (top - 0.032, -0.829),
            (top + 0.117, -0.98),
            (top + 0.219, -0.72),
            (top + 0.25, 2.19),
            (top + 0.132, 2.36),
            (top - 0.04, 2.211),
        ],
    )
    for s in both:
        t.box(steel, s * 1.409, 1.044, 0.678, 0.796, 0.13, 3.905)
        t.box(snow, s * 1.406, 1.136, 0.68, 0.716, 0.091, 3.84)
        if not detail:
            continue
        for z in (-1.16, 0.657, 2.457):
            trim(t, (s * 1.736, 1.067, z), (s * 1.736, 1.957, z), 0.034, tin)
            trim(t, (s * 0.371, 0.746, z), (s * 1.646, 1.021, z), 0.054, rail)
        for h in (1.491, 1.933):
            trim(t, (s * 1.73, h, -1.16), (s * 1.73, h, 2.49), 0.026, steel)
        for j in range(3):
            z = -0.124 + j * 0.929
            t.box(rail, s * 1.047, top - 0.365, z, 0.079, 0.526, 0.823)
            for k in range(4):
                t.box(marine, s * 1.102, top - 0.515 + 0.092 * k, z, 0.068, 0.046, 0.713)
        t.box(lamp, s * 1.349, 0.961, 0.771, 0.125, 0.037, 1.77)
    t.finish()


reset()
for detail in [False, True]:
    fraiteve(detail)
    pier(detail)
    for key in ('Garnel', 'Capret'):
        fixed(key, detail)
    for key in ('Baby', 'Combetta'):
        winch(key, detail)
export('stazioni', folder=Path(sys.argv[sys.argv.index('--') + 1]))
