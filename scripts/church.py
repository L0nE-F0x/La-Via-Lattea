"""Rebuild public/church.glb with blender --background --factory-startup -P scripts/church.py

Sant'Edoardo, Sestriere. Meter dimensions follow the BDTRE footprint.
Wall details and colours are a visual reconstruction. No source photos
are embedded. One indexed mesh, a single material and a tile of gneiss.
"""

import itertools
from math import cos, pi, sin
from pathlib import Path
from random import Random

import bmesh
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(1936)
vertices, faces, colors, uvs = [], [], [], []
rounded = set()
stone, trim, metal = 0xB5B4B2, 0xA29F9A, 0x392F2B
snow, slate, shadow = 0xF9FCFF, 0x686368, 0x292834


def masonry():
    """Course lengths vary. Micro shadows and fractured edges stay in texture space."""
    random = np.random.default_rng(29)
    y, x = np.mgrid[:512, :512]

    def noise(size):
        a = random.standard_normal((size, size))

        def interp(t):
            f = t * size / 512
            return f.astype(int), (f.astype(int) + 1) % size, f % 1

        i, j, u = interp(x)
        k, l, v = interp(y)
        return (a[k, i] * (1 - u) + a[k, j] * u) * (1 - v) + (a[l, i] * (1 - u) + a[l, j] * u) * v

    xx = (x + noise(38) * 0.9 + noise(121) * 0.55 + noise(512) * 0.36) % 512
    yy = (y + noise(24) * 0.69 + noise(103) * 0.37 + noise(512) * 0.33) % 512
    v = np.zeros_like(xx)
    # Twelve courses in a six metre repeat.
    for j in range(12):
        off = rng.randrange(512)
        row = (yy >= j * 512 / 12) & (yy < (j + 1) * 512 / 12)
        start = 0
        while start < 512:
            end = start + rng.randint(61, 130)
            if end > 465:
                end = 512
            h = yy % (512 / 12)
            w = (xx + off) % 512
            local = row & (w >= start) & (w < end)
            edge = np.minimum.reduce([h, 512 / 12 - h, w - start, end - w])
            v[local] = (
                rng.uniform(0.72, 0.94)
                - 0.48 * np.exp(-edge[local].clip(min=0) / 1.3)
                + 0.14 * np.exp(-abs(512 / 12 - h[local] - 2.8) / 1.8)
            )
            start = end
    fissure = noise(36) + 0.56 * noise(85) + 0.42 * noise(210)
    v += 0.034 * noise(512) + 0.032 * noise(17) + 0.092 * (fissure - np.roll(fissure, 2, 0))
    rgb = v[..., None] * np.array([0.99, 1, 1.025]) + noise(7)[..., None] * np.array([0.015, 0, -0.014])
    pixels = np.ones((512, 512, 4), dtype=np.float32)
    pixels[:, :, :3] = rgb.clip(0, 1)
    # White lookup for the untextured joinery, flutes and snow.
    pixels[:5, :5, :] = 1
    image = bpy.data.images.new("Serizzo", width=512, height=512, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    material = bpy.data.materials.new("Gneiss and limestone")
    tree = material.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    bsdf = tree.nodes.get("Principled BSDF")
    tree.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.89
    return material


# Author in game coordinates x, elevation, z. Blender is Z-up.
def face(col, points, uv=None):
    start = len(vertices)
    vertices.extend((x, -z, y) for x, y, z in points)
    faces.append(tuple(range(start, start + len(points))))
    rgba = tuple(((col >> k & 255) / 255) ** 2.2 for k in (16, 8, 0)) + (1,)
    colors.extend([rgba] * len(points))
    uvs.extend(uv or [(0.00488, 0.00488)] * len(points))


def box(c, x, y, z, w, h, d):
    x0, x1, y0, y1, z0, z1 = x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2
    corners = [(a, b, e) for b in (y0, y1) for a, e in ((x0, z1), (x1, z1), (x1, z0), (x0, z0))]
    for j in range(4):
        k = (j + 1) % 4
        face(c, [corners[q] for q in (j, k, k + 4, j + 4)])
    face(c, corners[4:])
    face(c, corners[:4][::-1])


def wall(a, b, bottom, top, c=stone):
    x, z = a
    X, Z = b
    d = ((X - x) ** 2 + (Z - z) ** 2) ** 0.5
    face(
        c,
        [(x, bottom, z), (X, bottom, Z), (X, top, Z), (x, top, z)],
        [(u / 6, v / 6) for u, v in ((0, bottom), (d, bottom), (d, top), (0, top))],
    )


def course(x, z, profile, c, n=10):
    start = len(faces)
    for i in range(n):
        a, b = 2 * pi * i / n, 2 * pi * (i + 1) / n
        for (h, r), (H, R) in itertools.pairwise(profile):
            face(
                c,
                [
                    (x + sin(t) * w, v, z + cos(t) * w)
                    for t, w, v in ((a, r, h), (b, r, h), (b, R, H), (a, R, H))
                ],
            )

    rounded.update(range(start, len(faces)))


def arch(x, y, z, r, width, depth, c, side=0, n=12, inset=False):
    # A stepped archivolt and a shaded soffit. Side faces run along Z.
    def point(i, w, p):
        a = i * pi / n
        u = w * cos(a)
        return (x + p * side if side else x + u, y + w * sin(a), z - side * u if side else z + p)

    for j in range(n):
        k = j + 1
        if inset:
            face(shadow, [point(j, 0, -depth), point(j, r, -depth), point(k, r, -depth)])
        face(c, [point(j, r, 0), point(j, r + width, 0), point(k, r + width, 0), point(k, r, 0)])
        face(0x777374, [point(j, r, -depth), point(j, r, 0), point(k, r, 0), point(k, r, -depth)])


def roof(x0, x1, y0, y1, z0, z1):
    # Vertical profile of each roof slope. A varied lip of powder hangs
    # over a contrasting slate drip course on both gable ends.
    for h, d, c in [(0, 0.2, slate), (0.2, 0.34, snow)]:
        n = 14 if c == snow else 1
        start = None
        for i in range(n + 1):
            f = i / n
            x = x0 + (x1 - x0) * f
            y = y0 + (y1 - y0) * f + h
            back, front = z0, z1
            if c == snow and 0 < i < n:
                front += rng.uniform(0.02, 0.29)
                back -= rng.uniform(0.03, 0.21)
                y -= rng.uniform(0.01, 0.068)
            drape = 0
            if c == snow and 0 < i < n:
                drape = 0.12 + rng.uniform(0.01, 0.22) * sin(f * pi)
            end = [(x, y - drape, front), (x, y, back), (x, y + d, back), (x, y + d, front)]
            if c == snow and drape > 0.243:
                face(
                    0xDDEDFF,
                    [
                        (x - 0.06, y - drape + 0.06, front - 0.01),
                        (x + 0.04, y - drape + 0.06, front - 0.01),
                        (x - 0.01, y - drape - rng.uniform(0.13, 0.31), front + 0.04),
                    ],
                )
            if start:
                for j in range(4):
                    k = (j + 1) % 4
                    if j == 2 and c == snow:
                        rounded.add(len(faces))
                    face(c, [start[j], start[k], end[k], end[j]])
            else:
                face(c, end[::-1])
            start = end
        face(c, end)


def bank(x, y, z, w, d, h):
    """Asymmetric snow pushed up to either side of the stairs."""
    n = 11
    ring = [
        (
            sin(2 * pi * i / n) * rng.uniform(0.85, 1.14) * w,
            cos(2 * pi * i / n) * rng.uniform(0.87, 1.14) * d,
        )
        for i in range(n)
    ]
    start = len(faces)
    last = None
    for r, v in [(1, -1.9), (0.94, 0), (0.64, 0.68), (0.27, 0.94)]:
        new = [(x + u * r, y + v * h + rng.uniform(-0.08, 0.08), z + b * r) for u, b in ring]
        if last:
            for j in range(n):
                face(snow, [last[j - 1], last[j], new[j], new[j - 1]])
        last = new
    face(snow, new)
    rounded.update(range(start, len(faces)))


def church():
    # Nave, lower aisles, projecting porch and polygonal apse.
    for side in [-1, 1]:
        lo, hi = (-10.65, 9.45) if side > 0 else (9.45, -10.65)
        wall((side * 8, hi), (side * 8, lo), -3, 7.8)
        wall(
            (side * 5.95, 13.75 if side > 0 else -10.65),
            (side * 5.95, -10.65 if side > 0 else 13.75),
            7.6,
            11.45,
        )
        wall((max(side * 8, side * 5.95), -10.65), (min(side * 8, side * 5.95), -10.65), -3, 7.8)
        left, right = sorted([side * 8, side * 4.95])
        wall((left, 9.45), (right, 9.45), -3, 7.8)
        box(slate, side * 8, 7.45, -0.6, 0.26, 0.25, 20.45)
        box(trim, side * 5.98, 11.06, 1.5, 0.24, 0.36, 24.5)
        for j in range(5):
            z = -8.45 + 4 * j
            # Slender, round-headed aisle windows with deep stone surrounds.
            x = 8.02 * side
            box(shadow, x, 3.85, z, 0.06, 2.34, 1.19)
            arch(8.17 * side, 5.02, z, 0.6, 0.19, 0.15, trim, side, 8, inset=True)
            box(trim, x, 2.62, z, 0.48, 0.23, 1.82)
            box(snow, x, 2.77, z, 0.54, 0.1, 1.89)
            for a in [-1, 1]:
                box(trim, side * 8.07, 3.84, z + a * 0.7, 0.2, 2.44, 0.2)
            box(metal, side * 8.06, 4.12, z, 0.06, 2.76, 0.096)
            box(metal, side * 8.06, 4.58, z, 0.06, 0.08, 1.19)
        roof(*((-8.37, -4.85, 7.59, 8.96) if side < 0 else (4.85, 8.37, 8.96, 7.59)), -11, 9.82)
        roof(*((-6.36, 0, 11.27, 13.53) if side < 0 else (0, 6.36, 13.53, 11.27)), -11, 14.1)
    wall((5.95, -10.65), (-5.95, -10.65), -3, 11.45)
    wall((-5.95, 13.75), (5.95, 13.75), 7.59, 11.45)
    for side, z in [(-1, -10.65), (1, 13.75)]:
        face(
            stone,
            [(-5.95 * side, 11.45, z), (5.95 * side, 11.45, z), (0, 13.65, z)],
            [(0, 11.45 / 6), (11.9 / 6, 11.45 / 6), (0.992, 13.65 / 6)],
        )
    for i in range(14):
        a, b = i * pi / 14, (i + 1) * pi / 14

        def apse(t, r):
            return (r * cos(t), -10.6 - r * sin(t))

        wall(apse(a, 4.66), apse(b, 4.66), -3, 7.52)
        for y, h, col in [(7.32, 0.24, slate), (7.55, 0.4, snow)]:
            x, z = apse(a, 4.98)
            X, Z = apse(b, 4.98)
            face(col, [(x, y, z), (X, y, Z), (X, y + h, Z), (x, y + h, z)])
            face(col, [(x, y + h, z), (X, y + h, Z), (0, y + h + 1.78, -10.6)])
    # Porch shadows on the three bronze doors and the recessed back wall.
    wall((-5.7, 9.48), (5.7, 9.48), -3, 8.5, 0x797679)
    box(0x797678, 0, 7.67, 11.45, 11.76, 0.3, 4.53)
    for i in [-1, 0, 1]:
        x = i * 3.72
        h, w = (4.32, 2.12) if not i else (2.98, 1.44)
        box(shadow, x, 2 + h / 2, 9.52, w + 0.22, h + 0.2, 0.16)
        box(0x332B25, x, 2 + h / 2, 9.62, w, h, 0.1)
        for a in [-1, 1]:
            u = x + a * w * 0.24
            for j in range(3):
                box(0x1E1918, u, 2 + h * (j + 0.5) / 3, 9.68, 0.43 * w, h * 0.29, 0.08)
                box(0x433934, u, 2 + h * (j + 0.5) / 3, 9.73, 0.34 * w, h * 0.235, 0.05)
            box(0xC39454, x + a * 0.11, 3.2, 9.8, 0.065, 0.49, 0.09)
        # Solid spandrels follow the curve of the archivolt.
        for j in range(12):
            a, b = j * pi / 12, (j + 1) * pi / 12
            l, r = x + 1.55 * cos(b), x + 1.55 * cos(a)
            face(
                trim,
                [
                    (l, 6.02 + 1.55 * sin(b), 13.75),
                    (r, 6.02 + 1.55 * sin(a), 13.75),
                    (r, 7.59, 13.75),
                    (l, 7.59, 13.75),
                ],
            )
        arch(x, 6.02, 13.78, 1.55, 0.33, 1.1, trim)
        arch(x, 6.02, 13.85, 1.59, 0.08, 0.12, 0xC5BCB1)
        arch(x, 6.02, 13.9, 1.84, 0.1, 0.16, slate)
    for x in [-5.58, -1.86, 1.86, 5.58]:
        course(
            x,
            13.28,
            [
                (2.39, 0.48),
                (2.52, 0.48),
                (2.57, 0.35),
                (2.66, 0.31),
                (5.19, 0.275),
                (5.3, 0.36),
                (5.37, 0.31),
                (5.74, 0.47),
                (5.87, 0.49),
            ],
            0xBFB9B0,
            12,
        )
        box(trim, x, 5.93, 13.28, 1, 0.19, 1)
        box(trim, x, 2.39, 13.28, 1, 0.16, 1)
        box(snow, x, 2.47, 13.28, 1.03, 0.065, 1.03)
        box(trim, x, 6.78, 13.19, 0.63, 1.58, 1.12)
        # A row of foliate facets around the capital.
        for i in range(10):
            a = 2 * pi * i / 10
            face(
                0xD5CDBD,
                [
                    (x + sin(a + w) * r, y, 13.28 + cos(a + w) * r)
                    for w, y, r in [
                        (0, 5.32, 0.38),
                        (0.26, 5.67, 0.48),
                        (0, 5.79, 0.56),
                        (-0.26, 5.67, 0.48),
                    ]
                ],
            )
    for x in [-5.56, 5.56]:
        side = np.sign(x)
        arch(x + 0.39 * side, 6.02, 11.41, 1.5, 0.24, 0.84, trim, side)
        box(trim, x, 6.8, 9.64, 0.78, 1.54, 0.57)
        for j in range(12):
            a, b = j * pi / 12, (j + 1) * pi / 12
            left, right = 11.41 - 1.5 * side * cos(a), 11.41 - 1.5 * side * cos(b)
            face(
                trim,
                [
                    (side * 5.9, 6.02 + 1.5 * sin(a), left),
                    (side * 5.9, 6.02 + 1.5 * sin(b), right),
                    (side * 5.9, 7.62, right),
                    (side * 5.9, 7.62, left),
                ],
            )
    for i in range(4):
        box(slate, 0, -0.02 + i * 0.09, 11.17, 12.41 - i * 0.14, 3.51 + i * 0.18, 8.85 - i * 0.67)
        box(trim, 0, 1.76 + i * 0.18, 11.17, 12.42 - i * 0.14, 0.08, 8.87 - i * 0.67)
    for sign in [-1, 1]:
        bank(6.48 * sign, 1.84, 12.21, 1.56, 2.86, 1.41 if sign < 0 else 1.19)
        bank(5.93 * sign, 1.91, 14.92, 1.85, 1.86, 0.90)
        bank(1.86 * sign, 2.27, 13.55, 0.71, 0.41, 0.32)
    # Niche, light carved figure, staff and ridge cross.
    box(shadow, 0, 9.71, 13.77, 1.15, 2.2, 0.08)
    arch(0, 10.81, 13.91, 0.575, 0.15, 0.12, slate, inset=True)
    course(
        0,
        14.05,
        [
            (8.64, 0.25),
            (10.08, 0.32),
            (10.32, 0.36),
            (10.47, 0.15),
            (10.6, 0.207),
            (10.8, 0.19),
            (10.94, 0.11),
            (10.95, 0),
        ],
        0xFFF4E1,
        9,
    )
    # Folded cloak, sleeves meeting at the waist and a circlet.
    for side in [-1, 1]:
        face(
            0xE6DBCB,
            [
                (0.32 * side, 10.29, 14.18),
                (0.36 * side, 9.87, 14.35),
                (0.05 * side, 9.57, 14.46),
                (0.08 * side, 9.83, 14.43),
            ],
        )
        face(0xD6C7B7, [(0.07 * side, 9.64, 14.44), (0.27 * side, 8.62, 14.24), (0.02 * side, 8.62, 14.4)])
    course(0, 14.05, [(10.8, 0.202), (10.91, 0.227), (10.94, 0.21), (10.94, 0)], 0xD9C6A0, 8)
    course(0, 14.26, [(10.58, 0.08), (10.69, 0.06), (10.77, 0.011)], 0xE6DBCB, 6)
    box(0xE7DCC0, -0.34, 9.81, 14.31, 0.055, 2.38, 0.055)
    box(0xE7DCC0, -0.34, 10.86, 14.31, 0.27, 0.056, 0.057)
    box(snow, 0, 8.62, 13.98, 1.24, 0.16, 0.96)
    box(metal, 0, 14.55, 13.4, 0.078, 1.95, 0.084)
    box(metal, 0, 14.97, 13.4, 1.27, 0.078, 0.084)
    for s in [-1, 1]:
        box(metal, s * 0.59, 14.97, 13.4, 0.055, 0.24, 0.077)


church()
mesh = bpy.data.meshes.new("Sant’Edoardo")
mesh.from_pydata(vertices, [], faces)
for index in rounded:
    mesh.polygons[index].use_smooth = True
mesh.update()
obj = bpy.data.objects.new(mesh.name, mesh)
bpy.context.scene.collection.objects.link(obj)
uv = mesh.uv_layers.new()
uv.data.foreach_set("uv", np.array(uvs, dtype=np.float32).ravel())
tint = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
tint.data.foreach_set("color", np.array(colors, dtype=np.float32).ravel())
# Weld adjoining panels in Blender while retaining per-face material tints.
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0001)
bm.to_mesh(mesh)
bm.free()
mesh.update()
mesh.materials.append(masonry())
bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).resolve().parents[1] / "public" / "church.glb"),
    export_animations=False,
    export_vertex_color="ACTIVE",
    export_image_format="JPEG",
    export_jpeg_quality=86,
)
