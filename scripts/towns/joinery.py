"""blender -b -t 6 --python-exit-code 1 -P scripts/towns/joinery.py"""

import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import (
    GLASS,
    IRON,
    OAK,
    STONE,
    STUCCO,
    Part,
    black,
    brass,
    brown,
    dark,
    export,
    glass,
    pine,
    reset,
    rock,
    slate,
    snow,
    steel,
    tin,
    walnut,
    white,
    wood,
)


def light(name, multiple=False, shutter=False):
    """Clear glass is 1.5 m square, centred at local (0, 0, 0)."""
    part = Part(name)
    box = part.box
    frame = walnut if not multiple else dark
    # Four bronze rebates around the illuminated opening. The glass and
    # curtains remain on the wall, 85 mm behind the outer face.
    for s in [-1, 1]:
        box(frame, 0.815 * s, 0, 0.051, 0.132, 1.76, 0.121, 0.014)
        box((OAK, 0x97643E), 0.754 * s, 0, 0.077, 0.026, 1.55, 0.079, 0.005)
        box(frame, 0, 0.817 * s, 0.047, 1.515, 0.134, 0.112, 0.012)
    box(frame, 0, 0, 0.062, 0.052, 1.51, 0.07, 0.009)
    box(frame, 0, 0.308, 0.074, 1.51, 0.047, 0.058, 0.004)
    if multiple:
        for s in (-1, 1):
            box(frame, s * 0.372, 0, 0.05, 0.028, 1.5, 0.04)
    else:
        box(wood, 0, 0.929, 0.091, 1.988, 0.142, 0.235, 0.012)
        box(tin, 0, 1.009, 0.104, 2.015, 0.031, 0.26)
        part.extrude_x(
            snow, -1, 1, [(1.022, -0.015), (1.026, 0.246), (1.069, 0.241), (1.094, 0.189), (1.098, -0.015)]
        )
    box(slate, 0, -0.89, 0.117, 1.97, 0.109, 0.282, 0.026)
    if not multiple:
        part.extrude_x(
            snow,
            -0.977,
            0.977,
            [(-0.836, -0.016), (-0.856, 0.25), (-0.815, 0.267), (-0.785, 0.231), (-0.788, -0.016)],
        )
    if shutter:
        for s in [-1, 1]:
            x = 1.02 * s
            part.at(x, 0, 0.127, yaw=s * 0.14)
            shade = (OAK, 0x406052) if name == "PineGreen" else (OAK, 0x80422C)
            box(shade, 0.23 * s, 0, 0.024, 0.52, 1.666, 0.065, 0.014)
            for d in [-1, 1]:
                box(shade, 0.23 * s + d * 0.232, 0, 0.08, 0.068, 1.645, 0.068)
                box(dark, 0.23 * s, 0.626 * d, 0.104, 0.52, 0.066, 0.051)
            for j in range(10):
                y = -0.543 + 0.12 * j
                part.extrude_x(
                    shade,
                    0.23 * s - 0.205,
                    0.23 * s + 0.205,
                    [(y, 0.052), (y - 0.047, 0.123), (y + 0.041, 0.117), (y + 0.08, 0.046)],
                )
            for d in [-1, 1]:
                part.rod(brass, (0, d * 0.626, 0.121), (0, d * 0.626, 0.149), 0.032, count=6)
    part.finish()


def balcony(name, style):
    # Three-metre bay with deck level at zero. Continuous hotel bays share
    # the end posts visually. Chalet decks have individual side returns.
    p = Part(name)
    box = p.box
    cottage = style == "chestnut"
    solid = style == "render"
    modern = style in ("aqua", "smoke")
    end = 1.5 if not cottage else 1.475
    tint = {
        "aqua": (IRON, 0x7EB5B0),
        "smoke": (IRON, 0x7F8382),
        "iron": dark,
        "render": (STUCCO, 0xE5D9AF),
        "chestnut": walnut,
        "ivory": white,
    }[style]
    rail = steel if modern else walnut if cottage else tint
    floor = wood if cottage else white if modern or style == "ivory" else slate
    box(floor, 0, -0.062, 0.513, 3, 0.175, 1.13, 0.018)
    box(tin if not cottage else walnut, 0, -0.125, 1.077, 3, 0.083, 0.105)
    if cottage:
        for s in [-1, 1]:
            box(walnut, s * 1.12, -0.202, 0.545, 0.177, 0.182, 1.252, 0.02)
            p.extrude_x(
                wood,
                s * 1.12 - 0.069,
                s * 1.12 + 0.069,
                [(-0.815, -0.04), (-0.606, -0.04), (-0.23, 0.69), (-0.23, 0.945)],
            )
            box(wood, s * end, 0.81, 0.47, 0.085, 0.108, 0.99, 0.018)
            for j in range(5):
                box(brown, s * end, 0.396, 0.098 + j * 0.199, 0.08, 0.766, 0.172)
    if style == "aqua":
        # Tuscan-white return piers, mint balcony fascia and green glazing
        # on the Olympic Village gallery. Each return is owned by one bay.
        box(white, -1.418, 1.431, 0.568, 0.167, 3.066, 1.175, 0.015)
        box((IRON, 0x5C9993), 0, -0.094, 1.106, 2.998, 0.284, 0.11)
        box(white, 0, -0.224, 1.106, 2.998, 0.068, 0.137)
    if solid:
        box(tint, 0, 0.339, 0.949, 2.995, 0.695, 0.138, 0.016)
        box(dark, 0, 0.734, 0.951, 2.99, 0.096, 0.173)
    elif modern:
        box(dark, 0, 0.424, 1.013, 2.94, 0.046, 0.062)
        glass_tint = (GLASS, 0x508782) if style == "aqua" else (GLASS, 0x3B586D)
        box(glass_tint, 0, 0.478, 0.981, 2.939, 0.754, 0.042)
        for u in [-0.734, 0.734]:
            box(tint, u, 0.453, 1.022, 0.027, 0.809, 0.033)
    elif cottage:
        for j in range(14):
            u = (j - 6.5) * 0.2075
            plank = (OAK, [0x925234, 0x7D482E, 0x87472A, 0x8B5531][j % 4])
            box(plank, u, 0.434 + (j % 2) * 0.014, 1.004, 0.183, 0.759, 0.093, 0.01)
        box(walnut, 0, 0.112, 1.016, 2.964, 0.082, 0.115)
    else:
        for j in range(1, 18):
            u = (j / 18 - 0.5) * 2.965
            box(tint, u, 0.464, 0.997, 0.026, 0.845, 0.036)
        box(tint, 0, 0.148, 0.991, 2.99, 0.047, 0.056)
    for s in [-1, 1]:
        box(rail, s * (end - 0.036), 0.493, 1.0, 0.07, 1.025, 0.081, 0.01)
    if not solid:
        box(rail, 0, 0.868, 0.995, 2.996, 0.073, 0.11, 0.011)
    box(rail, 0, 1.005, 1.003, 3, 0.077, 0.124, 0.013)
    p.extrude_x(
        snow, -1.499, 1.499, [(1.043, 0.93), (1.043, 1.074), (1.069, 1.075), (1.102, 1.04), (1.111, 0.96)]
    )
    box(snow, 0, 0.04, 1.065, 2.991, 0.049, 0.104)
    p.finish()


def top(name, rustic=False):
    # The top datum is the snow plane, and the rear lip intersects the
    # actual pitched cap. This single beam follows any rake on the gable.
    p = Part(name)
    box = p.box
    fascia = walnut if rustic else dark
    box(fascia, 0, -0.242, 0.172, 3, 0.181, 0.435, 0.011)
    box(wood if rustic else steel, 0, -0.197, 0.411, 3, 0.16, 0.076, 0.009)
    p.extrude_x(
        snow,
        -1.5,
        1.5,
        [
            (-0.142, -0.02),
            (-0.154, 0.479),
            (-0.132, 0.53),
            (-0.064, 0.55),
            (-0.022, 0.492),
            (0.01, 0.243),
            (0.018, -0.02),
        ],
    )
    if rustic:
        for i in [-1, 0, 1]:
            box(wood, i, -0.333, 0.207, 0.139, 0.164, 0.559, 0.02)
            box(pine, i, -0.356, 0.474, 0.068, 0.067, 0.04, 0.009)
    else:
        box(tin, 0, -0.309, 0.446, 3, 0.058, 0.051)
    p.finish()


def entrance(name, painted):
    p = Part(name)
    box = p.box
    timber = (OAK, 0x526357) if painted else walnut
    # Recessed pair of doors, fixed sidelights and a shallow fanlight.
    box(black, 0, 1.247, 0.026, 2.05, 2.63, 0.105)
    for s in (-1, 1):
        x = 0.409 * s
        box(timber, x, 1.102, 0.117, 0.805, 2.185, 0.119, 0.02)
        for y in [0.424, 1.444]:
            box(pine if not painted else steel, x, y, 0.175, 0.662, 0.56 if y < 1 else 1.297, 0.052, 0.01)
            box(
                wood if y < 1 else (GLASS, 0x3D4A50, 0.29),
                x,
                y,
                0.194,
                0.594,
                0.498 if y < 1 else 1.214,
                0.044,
                0.012,
            )
        box(timber, x, 1.715, 0.223, 0.627, 0.046, 0.031)
        box(timber, x, 1.473, 0.223, 0.044, 1.214, 0.031)
        for y in (0.879, 1.282):
            p.rod(brass, (0.088 * s, y, 0.172), (0.088 * s, y, 0.263), 0.031)
        p.rod(brass, (0.088 * s, 0.847, 0.25), (0.088 * s, 1.314, 0.25), 0.018)
        box(rock, s * 0.935, 1.2, 0.096, 0.196, 2.445, 0.313, 0.024)
    box(timber, 0, 2.356, 0.114, 1.727, 0.318, 0.177, 0.02)
    box((GLASS, 0x7F6751, 0.46), 0, 2.343, 0.203, 1.496, 0.174, 0.022)
    for i in (-2, -1, 0, 1, 2):
        box(brass, i * 0.24, 2.34, 0.222, 0.028, 0.2, 0.024)
    box(timber, 0, 2.563, 0.201, 2.23, 0.193, 0.57, 0.025)
    box(slate, 0, 2.663, 0.227, 2.31, 0.062, 0.612)
    box(snow, 0, 2.751, 0.21, 2.36, 0.143, 0.638, 0.055)
    box(slate, 0, 0.015, 0.19, 2.17, 0.162, 0.56, 0.025)
    p.finish()


def cabin():
    # A compact glazed leaf and deep scarfed jambs on a planked surround.
    # Stay inside the same half-metre reveal as the larger alpine doors.
    p = Part("CabinDoor")
    box = p.box
    fir = (OAK, 0x4A3227)
    box(fir, 0, 1.072, 0.033, 2.792, 2.409, 0.082)
    for s in (-1, 1):
        for i in range(5):
            box(walnut if i % 3 else brown, (0.709 + i * 0.151) * s, 1.09, 0.079, 0.144, 2.308, 0.039)
        box(wood, s * 0.554, 1.018, 0.103, 0.164, 2.299, 0.223, 0.013)
        box(fir, s * 1.051, 2.053, 0.167, 0.153, 0.224, 0.533, 0.013)
    box(fir, 0, 1.03, 0.079, 0.977, 2.201, 0.144)
    for i in range(-3, 4):
        box(wood, i * 0.131, 0.495, 0.14, 0.122, 0.877, 0.081)
    box(pine, 0, 1.427, 0.146, 0.83, 1.021, 0.079)
    box((GLASS, 0x384851, 0.264), 0, 1.427, 0.186, 0.741, 0.933, 0.039)
    box(wood, 0, 1.427, 0.213, 0.062, 0.935, 0.037)
    box(wood, 0, 1.427, 0.217, 0.766, 0.059, 0.042)
    box(brass, -0.343, 0.913, 0.236, 0.055, 0.135, 0.107)
    box(brass, -0.271, 0.921, 0.286, 0.212, 0.031, 0.037)
    box(wood, 0, 2.206, 0.182, 2.84, 0.132, 0.539)
    box(slate, 0, 2.292, 0.181, 2.905, 0.066, 0.572)
    box(snow, 0, 2.376, 0.187, 2.94, 0.139, 0.612, 0.042)
    box(rock, 0, -0.015, 0.199, 1.537, 0.147, 0.518, 0.021)
    box(dark, 0.839, 1.61, 0.145, 0.144, 0.276, 0.136)
    box((GLASS, 0xE7AD66, 0.82), 0.839, 1.61, 0.182, 0.166, 0.21, 0.118)
    p.finish()

    p = Part("Notches")
    for i in range(15):
        d = 0.195 if i % 2 else 0.36
        p.box(walnut if i % 3 else wood, 0, -i * 0.2 - 0.1, 0.026, 0.176, 0.189, d, 0.012)
        y, z = -i * 0.2 - 0.1, 0.027 + d * 0.5
        p.polygon(
            brown,
            [(-0.069, y - 0.079, z), (0.069, y - 0.079, z), (0.069, y + 0.079, z), (-0.069, y + 0.079, z)],
        )
    p.finish()


def service():
    p = Part("Garage")
    box = p.box
    box(black, 0, 1.199, 0.021, 2.978, 2.428, 0.079)
    for j in range(12):
        box((IRON, 0x6D6C64), 0, 0.113 + 0.186 * j, 0.064, 2.69, 0.18, 0.049, 0.008)
    for s in [-1, 1]:
        box(tin, s * 1.402, 1.173, 0.078, 0.14, 2.333, 0.236, 0.012)
        box(glass, s * 0.716, 1.881, 0.112, 1.063, 0.222, 0.045)
    box(tin, 0, 2.332, 0.091, 2.997, 0.128, 0.284)
    box(snow, 0, 2.436, 0.101, 2.992, 0.098, 0.264, 0.025)
    box(dark, 0, 0.828, 0.139, 0.38, 0.052, 0.12)
    p.finish()
    p = Part("Flue")
    p.box(rock, 0, 0.65, 0, 0.68, 1.8, 0.65, 0.02)
    p.box(slate, 0, 1.495, 0, 0.795, 0.122, 0.795, 0.018)
    for x in [-0.25, 0.25]:
        for z in [-0.25, 0.25]:
            p.box(tin, x, 1.709, z, 0.089, 0.342, 0.089)
    p.box(slate, 0, 1.907, 0, 0.921, 0.119, 0.9, 0.024)
    p.box(snow, 0, 2.031, 0, 0.966, 0.154, 0.925, 0.046)
    p.finish()


def arcade():
    # A 3.2 m stone-and-render shop bay. Deep imposts extend below
    # the nominal sill for the rising edge of Piazzale Agnelli.
    p = Part("Arcata")
    box = p.box
    box((GLASS, 0x243442, 0.19), 0, 1.26, 0.035, 3.15, 3.14, 0.099)
    for i in [-1, 0, 1]:
        box(walnut, i * 0.725, 1.14, 0.118, 0.069, 2.72, 0.071)
    box(walnut, 0, 1.72, 0.119, 2.98, 0.081, 0.077)
    box((IRON, 0x876C54), 0, 0.022, 0.114, 3, 0.186, 0.096)
    for s in [-1, 1]:
        box(rock, s * 1.446, 0.667, 0.163, 0.307, 2.22, 0.439, 0.017)
        box(rock, s * 1.428, 1.693, 0.185, 0.373, 0.251, 0.534, 0.014)
        box(slate, s * 1.415, 1.789, 0.21, 0.389, 0.073, 0.55, 0.012)
        box(rock, s * 1.45, 0.155, 0.194, 0.343, 0.454, 0.521, 0.012)
    # True arched reveals, 18 individual voussoirs. The back is recessed
    # into the display glazing, flush edges in neighbouring instances.
    for j in range(18):
        a = (j + 0.50) * pi / 18
        x = [a + (k * 0.495) * pi / 18 for k in (-1, 1)]

        def curve(t, d):
            return ((1.264 + d) * cos(t), 1.783 + (0.933 + d) * sin(t))

        xy = [curve(x[0], 0), curve(x[0], 0.19), curve(x[1], 0.19), curve(x[1], 0)]
        p.rings(
            (STONE, [0xBDB5A3, 0xBFB6A6, 0xB2A990][j % 3]),
            [[(u, v, w) for u, v in xy] for w in (0.036, 0.415)],
        )
        lower = [curve(t, 0.179) for t in x]
        fill = [*lower, (lower[1][0], 2.946), (lower[0][0], 2.946)]
        p.rings(white, [[(u, v, w) for u, v in reversed(fill)] for w in (0.04, 0.289)])
    for s in [-1, 1]:
        box(white, s * 1.51, 2.359, 0.14, 0.179, 1.146, 0.315)
    box(white, 0, 2.998, 0.204, 3.2, 0.173, 0.514)
    box(slate, 0, 3.094, 0.251, 3.2, 0.065, 0.654)
    box(snow, 0, 3.168, 0.276, 3.2, 0.119, 0.664, 0.016)
    p.finish()


def basement():
    p = Part("Cantina")
    box = p.box
    box(slate, 0, 0, 0.036, 1.998, 0.819, 0.214, 0.029)
    box((GLASS, 0x1C2C3C, 0.04), 0, 0, 0.148, 1.801, 0.65, 0.066)
    for s in [-1, 1]:
        box(rock, 0, s * 0.393, 0.112, 2.14, 0.186, 0.326, 0.014)
        box(rock, s * 0.961, 0, 0.116, 0.173, 0.654, 0.236, 0.009)
    for i in range(9):
        box(tin, (i - 4) * 0.205, 0, 0.224, 0.034, 0.704, 0.03)
    box(dark, 0, -0.077, 0.241, 1.833, 0.047, 0.036)
    box(snow, 0, -0.276, 0.202, 1.814, 0.055, 0.159, 0.007)
    p.finish()


def parapet():
    p = Part("Parapetto")
    for x in (-1.48, 0, 1.48):
        p.box(tin, x, 0.52, 0, 0.052, 1.16, 0.054)
        p.box(steel, x, 0.085, 0, 0.165, 0.127, 0.12)
    for y in (0.26, 0.69):
        p.box(steel, 0, y, 0.033, 3.0, 0.036, 0.036)
    p.box(walnut, 0, 1.098, 0, 3.0, 0.072, 0.124, 0.012)
    p.box(snow, 0, 1.161, 0, 3.0, 0.068, 0.129, 0.019)
    p.finish()


reset()
parapet()
arcade()
basement()
light("Casement")
light("Ribbon", True)
light("Chestnut", False, True)
light("PineGreen", False, True)
for style in ("iron", "chestnut", "ivory", "aqua", "smoke", "render"):
    balcony("Rail" + style.title(), style)
top("Cornice")
top("Rafter", True)
entrance("GreenDoor", True)
entrance("LarchDoor", False)
cabin()
service()
export("joinery")
