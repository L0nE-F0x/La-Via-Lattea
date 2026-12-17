"""Street details for Blender buildings in the upper Susa valley.

Windows and balconies are in the current local frame, anchored on the
finished wall, with +Z into the street. All measurements are in metres.
Solid joinery at close range, the same main shadow breaks at a distance.
"""

from math import cos, sin

from architecture import lettering
from blender_mesh import BOARDS, GLASS, OAK, black, brass, dark, rock, slate, snow, tin, white

castagno = OAK, 0x5A372C
larice = OAK, 0xAD6A3B
assito = BOARDS, 0x6B4433
lamp = GLASS, 0xFFD390, 0.97


def bays(width, count, margin=0):
    pitch = (width - 2 * margin) / count
    return [(i + 0.5 - count / 2) * pitch for i in range(count)]


def hearth(p, x, roof, z, height=1.64, w=0.65, material=rock, double=False):
    """Masonry chimney with a flue, rain cap and eased snow layer."""
    p.box(material, x, roof + (height - 0.7) * 0.5, z, w, height + 0.7, 0.63)
    y = roof + height
    p.box(black, x, y + 0.08, z, w * 0.79, 0.22, 0.39)
    if p.close:
        for s in (-1, 1):
            p.box(material, x + s * (0.5 * w - 0.054), y + 0.1, z, 0.117, 0.23, 0.64)
        if double:
            p.box(material, x, y + 0.1, z, 0.11, 0.24, 0.64)
        p.box(slate, x, y - 0.05, z, w + 0.095, 0.087, 0.735)
        p.box(slate, x, y + 0.253, z, w + 0.225, 0.104, 0.852)
    p.box(snow, x, y + 0.345, z, w + 0.167, 0.138, 0.815, 0.051 if p.close else 0)


def lantern(p, x, y, z=0, size=1):
    """Hanging carriage lamp on a scrolled wall bracket."""
    if not p.close:
        return

    def pt(a, b):
        return (x, y + a * size, z + b * size)

    p.box(dark, *pt(0.069, 0.041), 0.117 * size, 0.248 * size, 0.086 * size, 0.026)
    p.rod(dark, pt(0.22, 0.041), pt(0.164, 0.334), 0.024 * size, count=6)
    p.rod(dark, pt(0.084, 0.051), pt(0.195, 0.176), 0.021 * size, count=5)
    p.rod(dark, pt(0.166, 0.3), pt(0.083, 0.3), 0.029 * size, count=6)
    p.rod(lamp, pt(-0.195, 0.3), pt(0.042, 0.3), 0.094 * size, 0.135 * size, 6)
    p.rod(dark, pt(-0.255, 0.3), pt(-0.186, 0.3), 0.042 * size, 0.117 * size, 6)
    p.rod(dark, pt(0.034, 0.3), pt(0.143, 0.3), 0.175 * size, 0.027 * size, 6)
    for s in (-1, 1):
        p.rod(
            dark,
            (x + s * 0.091 * size, y - 0.193 * size, z + 0.3 * size),
            (x + s * 0.134 * size, y + 0.04 * size, z + 0.3 * size),
            0.0109 * size,
            count=5,
        )


def shutters(p, x, y, w, h, timber=castagno, z=0, fraction=0.41):
    for s in (-1, 1):
        width = w * fraction
        c = x + s * ((w + width) * 0.5 + 0.044)
        if not p.close:
            p.panel(timber, c, y + h * 0.5, z + 0.037, width, h)
            continue
        p.box(timber, c, y + h * 0.5, z + 0.049, width, h, 0.075, 0.015)
        p.panel(timber, c, y + h * 0.5, z + 0.091, width - 0.101, h - 0.119, 0.78)
        for f in (0.14, 0.86):
            p.panel(timber, c, y + h * f, z + 0.098, width - 0.02, 0.089)
            p.panel(dark, c - s * width * 0.29, y + h * f, z + 0.112, width * 0.48, 0.03)


def planter(p, x, sill, z, width=0.97, wood=castagno):
    if p.close:
        p.box(wood, x, sill, z, width, 0.217, 0.243, 0.015)
        for s in (-1, 1):
            p.box(dark, x + width * s * 0.34, sill, z, 0.043, 0.229, 0.258)
        p.box(snow, x, sill + 0.134, z, width - 0.07, 0.076, 0.243, 0.027)


def loggia(
    p,
    x,
    y,
    width,
    depth=0.97,
    timber=castagno,
    out=0,
    pattern='rail',
    slab=None,
    left=True,
    right=True,
    joists=True,
    boxes=0,
):
    """Timber or iron balcony with return rails and exposed carrying beams."""
    slab = slab or timber
    d = out + depth
    p.box(slab, x, y - 0.082, out + depth * 0.49 - 0.015, width + 0.055, 0.166, depth + 0.12)
    if p.close:
        p.box(snow, x, y + 0.027, d - 0.03, width - 0.07, 0.058, 0.165, 0.018)
    if not p.close:
        p.box(timber, x, y + 0.89, d - 0.062, width, 0.119, 0.138)
        p.panel(timber, x, y + 0.424, d - 0.043, width, 0.427 if pattern == 'solid' else 0.241, 0.8)
        for u in (-1, 1):
            p.panel(timber, x + u * (width / 2 - 0.05), y + 0.476, d, 0.113, 0.951)
        return
    n = max(1, round((width - 0.14) / 1.72))
    step = (width - 0.14) / n
    rail = 0.068 if pattern == 'iron' else 0.099
    for i in range(n + 1):
        c = x + (i - n / 2) * step
        if joists:
            p.box(slab, c, y - 0.239, out + depth * 0.49, 0.139, 0.18, depth + 0.115, 0.018)
        p.box(timber, c, y + 0.488, d - 0.058, rail, 1.006, rail)
    p.box(timber, x, y + 0.995, d - 0.057, width + 0.06, 0.084, 0.137)
    p.box(timber, x, y + 0.131, d - 0.06, width - 0.095, 0.081, 0.078)
    p.box(snow, x, y + 1.052, d - 0.048, width, 0.038, 0.111)
    for i in range(n):
        a, b = x + (i - n / 2) * step, x + (i + 1 - n / 2) * step
        if pattern == 'cross':
            for u, v in ((a, b), (b, a)):
                z = d - 0.061 + (0.022 if u < v else -0.022)
                p.rod(timber, (u, y + 0.159, z), (v, y + 0.963, z), 0.068, count=4)
        else:
            count = max(1, int(step / (0.19 if pattern == 'solid' else 0.152)))
            for offset in bays(step - 0.124, count):
                w = {'rail': 0.05, 'solid': 0.138, 'iron': 0.028}.get(pattern, 0.08)
                # A folded strip gives the pickets thickness around acute turns.
                u = (a + b) / 2 + offset
                p.panel(timber, u, y + 0.562, d - 0.038, w, 0.813)
                p.polygon(
                    timber,
                    [
                        (u - w / 2, y + a0, d + b0)
                        for a0, b0 in ((0.16, -0.092), (0.16, -0.038), (0.965, -0.038), (0.965, -0.092))
                    ],
                    shade=0.73,
                )
    for s, side in ((-1, left), (1, right)):
        if not side:
            continue
        end = x + s * (width / 2 - 0.069)
        p.box(timber, end, y + 0.99, out + depth / 2, 0.122, 0.088, depth)
        p.box(timber, end, y + 0.128, out + depth / 2, 0.069, 0.077, depth)
        for j in range(1, 6):
            p.box(timber, end, y + 0.552, out + j * (depth - 0.048) / 6, 0.04, 0.82, 0.04)
    if boxes:
        for off in bays(width, boxes):
            planter(p, x + off, y + 0.816, d + 0.09, min(1.13, width / boxes * 0.71), slab)


def steps(p, x, threshold, bottom, width, z=0, tread=0.296, material=rock):
    n = max(1, round((threshold - bottom) / 0.156))
    rise = (threshold - bottom) / n
    for i in range(n):
        h = threshold - rise * i
        front = z + tread * (i + 1)
        base = max(p.foot, bottom - 0.29)
        p.box(material, x, (h + base) / 2, front - tread / 2, width, h - base, tread)
        if p.close:
            p.box(slate, x, h - 0.016, front - tread / 2 + 0.01, width + 0.028, 0.04, tread + 0.021)


def menu(p, x, y, z=0, timber=castagno):
    """Small glazed menu case with a bronze hinge and warm light."""
    if not p.close:
        return
    p.box(timber, x, y, z + 0.118, 0.541, 0.73, 0.179, 0.022)
    p.panel((GLASS, 0xD7BD8F, 0.51), x, y, z + 0.214, 0.431, 0.594)
    p.panel(white, x, y, z + 0.219, 0.396, 0.56)
    for i in range(7):
        p.panel(tin, x, y + 0.19 - i * 0.055, z + 0.226, 0.236 if i % 3 == 0 else 0.296, 0.012)
    p.box(brass, x - 0.249, y + 0.097, z + 0.204, 0.029, 0.076, 0.017)
    p.box(timber, x, y + 0.376, z + 0.119, 0.602, 0.054, 0.26, 0.013)
    p.box(snow, x, y + 0.412, z + 0.102, 0.55, 0.034, 0.22)


def traced_panel(p, text, x, y, z, w, h, material=castagno, ink=white, rise=0.175):
    """Arched entrance board with individual raised, radial letters."""
    n = 15 if p.close else 6
    radius = (w * w / 4 + rise * rise) / (2 * rise)
    from math import asin

    span = asin(w / (radius * 2))

    def pt(t, r, d):
        a = (t - 0.5) * span * 2
        return x + sin(a) * (radius + r), y + cos(a) * (radius + r) - radius, z + d

    p.rings(
        material,
        [
            [pt(i / n, r, d) for r, d in [(-h / 2, -0.071), (h / 2, -0.071), (h / 2, 0), (-h / 2, 0)]]
            for i in range(n + 1)
        ],
    )
    if not p.close:
        return
    base = p.matrix.copy()
    from mathutils import Matrix, Vector

    for j, ch in enumerate(text):
        if ch == ' ':
            continue
        ratio = 0.041 + (j + 0.5) * 0.918 / len(text)
        p.matrix = (
            base
            @ Matrix.Translation(Vector(pt(ratio, 0, 0.013)))
            @ Matrix.Rotation((0.5 - ratio) * span * 2, 4, 'Z')
        )
        letter_height = min(w * 0.904 / len(text), h * 0.586)
        accent = ch in ("'", '’')
        lettering(
            p,
            ch,
            0,
            0.36 * letter_height if accent else 0,
            0,
            w * 0.835 / len(text),
            letter_height * (0.307 if accent else 1),
            ink,
        )
    p.matrix = base


def banners(p, x, y, z, order, spacing=1.52, size=1):
    """Cloth on short inclined poles along a gallery."""
    from blender_mesh import STUCCO

    red, blue, green, cream = (0xDE293A, 0x1A4EB6, 0x128649, 0xFCF2DF)
    arrangements = {
        'it': (green, cream, red),
        'fr': (blue, cream, red),
        'blue': (blue, blue, blue),
        'gold': (0xF3C042, 0xF3C042, 0xF3C042),
    }
    for j, name in enumerate(order):
        colours = arrangements[name]
        a = x + (j + 0.5 - len(order) * 0.5) * spacing
        start = (a, y, z)
        end = (a, y + 1.55 * size, z + 0.778 * size)
        p.rod(tin, start, end, 0.021 * size, count=6 if p.close else 4)
        if p.close:
            p.rod(brass, end, (a, end[1] + 0.064 * size, end[2] + 0.032 * size), 0.041 * size, count=6)

        def pt(u, v):
            wave = sin(6.9 * u - 1.2 * v + j)
            tail = (1 - u) * v
            return (
                a + size * u * (0.685 + 0.087 * wave),
                end[1] - size * (0.058 + v * 0.766 + u * 0.437 + 0.095 * wave * u),
                end[2] - size * (0.391 * tail - u * 0.123 + wave * u * 0.137),
            )

        count = 3 if p.close else 1
        for i, colour in enumerate(colours):
            for k in range(count):
                u = (i + k / count) / 3
                t = (i + (k + 1) / count) / 3
                for h in range(count):
                    # Single cloth, visible from both the court and the rooms.
                    points = [
                        pt(u, h / count),
                        pt(u, (h + 1) / count),
                        pt(t, (h + 1) / count),
                        pt(t, h / count),
                    ]
                    p.polygon((STUCCO, colour), points)
                    p.polygon((STUCCO, colour), points[::-1])
