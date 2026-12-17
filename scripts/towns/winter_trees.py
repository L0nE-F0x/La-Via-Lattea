"""Winter conifers, with tapering stems and individual sprays.

blender -b -t 4 --python-exit-code 1 -P scripts/towns/winter_trees.py -- peccio
python scripts/towns/winter_trees.py peccio
Pass larice, peccio, spruce, fir or cembra to build each model.
"""

import io
import itertools
import random
import runpy
import sys
from math import cos, pi, sin
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent
SPECIES = {
    "larice": ("Larix decidua", 139844, 56, "Winter larch"),
    "peccio": ("Picea abies", 27031, 64, "Frosted spruce"),
    "spruce": ("Picea abies", 9917, 48, "Norway spruce"),
    "fir": ("Abies alba", 73961, 46, "Silver fir"),
    "cembra": ("Pinus cembra", 21723, 59, "Stone pine"),
}
NAME = sys.argv[-1]
LATIN, SEED, COUNT, FINISH = SPECIES[NAME]
EVERGREEN = NAME != "larice"
LIGHT = NAME in ("spruce", "fir")
sys.path.insert(0, str(SCRIPTS / "towns"))
INTERMEDIATE = SCRIPTS.parent / "public" / "towns" / (NAME + ".blend.glb")
TARGET = INTERMEDIATE.parent.parent / (NAME + ".glb")


def skeleton():
    import bpy
    from mathutils import Vector

    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = random.Random(SEED)
    vertices, faces, uv, lit = [], [], [], []

    def add(u):
        x, y, z = u
        vertices.append((x, -z, y))
        return len(vertices) - 1

    def quad(indices, coords, smooth=False):
        faces.append(indices)
        uv.extend((u, 1 - v) for u, v in coords)
        lit.append(smooth)

    def tube(path, radii, n, snow=False):
        # Carry the first radial vector along the axis to avoid twisting
        # the bark when the tip curls upwards.
        tangent = (path[1] - path[0]).normalized()
        side = tangent.cross(Vector((0, 0, 1) if abs(tangent.z) < 0.94 else (1, 0, 0))).normalized()
        sections = []
        for j, (p, r) in enumerate(zip(path, radii)):
            tangent = (path[min(j + 1, len(path) - 1)] - path[max(0, j - 1)]).normalized()
            up = tangent.cross(side).normalized()
            side = up.cross(tangent).normalized()
            ring = []
            for i in range(n):
                a = 2 * pi * i / n
                q = p + (side * cos(a) + up * sin(a)) * r * rng.uniform(0.92, 1.08)
                if NAME not in ("peccio", "larice") and p.y in (0, 12):
                    # Keep the base flat at the root pivot and align the
                    # crown with the 12 m tree used at longer distances.
                    q.y = p.y
                ring.append(add(q))
            sections.append(ring)
        for j, (a, b) in enumerate(itertools.pairwise(sections)):
            v = 0.975 - (j % 4) * 0.236
            for i in range(n):
                k = (i + 1) % n
                u = 0.006 + 0.48 * i / n
                u1 = u + 0.48 / n
                c = [(u, v), (u1, v), (u1, v - 0.236), (u, v - 0.236)]
                if (
                    snow
                    and j
                    and (vertices[a[k]][2] + vertices[a[i]][2]) / 2 - path[j].y > radii[j] * 0.52
                ):
                    c = [(0.002, 0.003), (0.484, 0.003), (0.484, 0.014), (0.002, 0.014)]
                quad([a[i], a[k], b[k], b[i]], c, True)

    def spray(a, b, roll):
        axis = b - a
        u = axis.normalized().cross(Vector((0, 1, 0))).normalized()
        across = (
            (u * cos(roll) + axis.normalized().cross(u) * sin(roll))
            * axis.length
            * (0.342 if LIGHT else 0.316 if EVERGREEN else 0.276)
        )
        # Both sides taper to the bud. Root touches the bough.
        end = b + axis * 0.035
        i = rng.randrange(4)
        v = 0.25 * i
        quad(
            [add(a - across), add(end - across), add(end + across), add(a + across)],
            [(0.506, v + 0.249), (0.999, v + 0.249), (0.999, v + 0.001), (0.506, v + 0.001)],
        )

    def trunk(y):
        return Vector((sin(y * 0.84) * y * 0.018, y, (cos(y * 0.48) - 1) * y * 0.009))

    heights = [
        0,
        0.32,
        0.64,
        1,
        1.48,
        2.06,
        2.85,
        3.41,
        4.3,
        5.13,
        6.1,
        7.12,
        8.25,
        9.2,
        10.1,
        11,
        11.6,
        12,
    ]
    radii = [0.337, 0.255, 0.235, 0.224, 0.212] + [0.212 * (12 - y) / 10 + 0.012 for y in heights[5:]]
    tube([trunk(y) for y in heights], radii, 12)
    for j in range(7):
        a = j * pi * 2 / 7
        q = Vector((cos(a), 0, sin(a)))
        tube(
            [trunk(1.06) + q * 0.14, trunk(0.45) + q * 0.226, trunk(0.11) + q * 0.443],
            [0.084, 0.036, 0.038],
            5,
        )
    count = COUNT
    for j in range(count):
        y = 1.86 + (j + rng.random()) * 9.87 / count
        t = (y - 1.86) / 9.87
        if EVERGREEN:
            y = 2.52 + t * 9.12
        a = j * 2.39996 + rng.uniform(-0.24, 0.24)
        radial = Vector((cos(a), 0, sin(a)))
        tangent = Vector((-sin(a), 0, cos(a)))
        length = rng.uniform(1.82, 2.67) * (1 - t**1.76) * (0.6 + 0.4 * min(1, t * 8)) + 0.12
        droop = rng.uniform(0.06, 0.26) - 0.46 * t
        if EVERGREEN:
            length = rng.uniform(1.91, 2.4) * (1 - 0.91 * t**1.36)
            droop = rng.uniform(0.22, 0.426) - 0.33 * t
        if NAME == "spruce":
            length = rng.uniform(2.03, 2.43) * (1 - 0.91 * t**1.14)
            droop = rng.uniform(0.24, 0.52) - 0.36 * t
        elif NAME == "fir":
            # Silver fir has stacked fans and a flatter crown. The low
            # boughs take more of the weight of the snow.
            y = 2.27 + (int(t * 10) + (t * 10 % 1) * 0.57) * 0.96
            length = rng.uniform(1.98, 2.45) * (1 - 0.93 * t**1.68)
            droop = rng.uniform(0.112, 0.277) - 0.241 * t
        elif NAME == "cembra":
            # A higher, more open bole and a rounded, ascending crown.
            y = 2.93 + t * 8.38
            length = rng.uniform(1.85, 2.36) * (1 - 0.79 * t**2.34)
            droop = rng.uniform(-0.06, 0.196) - 0.38 * t
        twist = rng.uniform(-0.17, 0.21)

        def bough(q, y=y, length=length, radial=radial, tangent=tangent, twist=twist, droop=droop):
            return trunk(y) + length * (
                radial * q
                + tangent * (twist * q * q + 0.032 * sin(q * 6))
                + Vector((0, q * (-droop - 0.16 * sin(q * pi)) + 0.126 * q**4, 0))
            )

        if EVERGREEN:
            if LIGHT:
                shaft = [bough(q) for q in (0, 0.527, 1)]
                tube(shaft, [0.061 * (1 - t * 0.49) * r for r in (1, 0.61, 0.09)], 4, True)
            else:
                shaft = [bough(k / 3) for k in range(4)]
                tube(shaft, [0.059 * (1 - t * 0.57) * r for r in (1, 0.74, 0.39, 0.11)], 4, True)
            fans = 11 if LIGHT else 18 if NAME == "cembra" else 17
            for k in range(fans):
                f = 0.014 + 0.812 * (k + rng.random()) / fans
                if LIGHT:
                    # Put the root on the actual shaft, including on
                    # shortened branches with only one bend in the wood.
                    if f < 0.527:
                        start = shaft[0].lerp(shaft[1], f / 0.527)
                    else:
                        start = shaft[1].lerp(shaft[2], (f - 0.527) / 0.473)
                else:
                    start = bough(f)
                s = 1 if k % 2 else -1
                pitch = {"cembra": (-0.1, 0.75), "fir": (-0.408, 0.16)}.get(NAME, (-0.83, 0.013))
                growth = (
                    radial * rng.uniform(0.36, 0.89)
                    + tangent * s * rng.uniform(0.52, 0.99)
                    + Vector((0, rng.uniform(*pitch), 0))
                ).normalized()
                breadth = (0.814 - 0.383 * f) if LIGHT else (0.707 - 0.35 * f)
                end = start + growth * min(1.36, length * breadth) * rng.uniform(0.83, 1.22)
                if NAME == "cembra":
                    end.y = min(11.77, end.y)
                spray(start, end, rng.uniform(-1.11, -0.09) if s > 0 else rng.uniform(-2.96, -2.04))
            for roll in (-0.04, -0.94, -2.25):
                spray(shaft[1], shaft[-1] + radial * 0.075, roll + rng.uniform(-0.21, 0.21))
            continue
        shaft = [bough(k / 4) for k in range(5)]
        tube(shaft, [0.061 * (1 - t * 0.72) * r for r in (1, 0.78, 0.59, 0.353, 0.102)], 5, not j % 3)
        for k in range(11):
            f = 0.13 + 0.79 * (k + rng.random()) / 11
            start = bough(f)
            s = 1 if k % 2 else -1
            growth = (
                radial * rng.uniform(0.35, 0.75)
                + tangent * s * rng.uniform(0.48, 1)
                + Vector((0, rng.uniform(-0.62, 0.78), 0))
            ).normalized()
            end = start + growth * min(1.29, length * (0.61 - 0.34 * f)) * rng.uniform(0.68, 1.15)
            spray(start, end, rng.uniform(-2.4, 2.4))
        for offset in (-0.63, 1.13):
            spray(shaft[2], shaft[-1], offset + rng.uniform(-0.26, 0.26))
    mesh = bpy.data.meshes.new(LATIN)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    assert not mesh.validate()
    assert abs(max(p[2] for p in vertices) - 12) < 0.06
    mesh.uv_layers.new(name="Bark").data.foreach_set("uv", [v for c in uv for v in c])
    mesh.polygons.foreach_set("use_smooth", lit)
    tree = bpy.data.objects.new(NAME.title(), mesh)
    bpy.context.collection.objects.link(tree)
    bpy.ops.export_scene.gltf(
        filepath=str(INTERMEDIATE),
        export_format="GLB",
        export_animations=False,
        export_materials="NONE",
        export_yup=True,
    )


def textures():
    sys.path.insert(0, str(SCRIPTS))
    import numpy as np
    from larch_models import sprig
    from mesh_materials import pack, unpack
    from PIL import Image
    from spruce import plume

    rng = random.Random(4731 if NAME in ("larice", "peccio") else SEED + 77)
    doc, blob = unpack(INTERMEDIATE)
    prim = doc["meshes"][0]["primitives"][0]
    faces = doc["accessors"][prim["indices"]]["count"] // 3
    assert faces <= 5000

    # Anisotropic bark furrows at four scales. The relief is the gradient
    # of the same fissures that catch grey light on the higher branches.
    def noise(w, h):
        g = Image.frombytes("L", (w, h), rng.randbytes(w * h))
        return np.array(g.resize((512, 1024), Image.Resampling.BICUBIC)) / 255.0 - 0.5

    grain = noise(74, 14) + 0.8 * noise(149, 54) + 0.44 * noise(256, 107) + 0.32 * noise(512, 600)
    ridges = np.tanh(grain * 1.91)
    light = ridges * 22 + noise(33, 8) * 33 + noise(461, 981) * 28
    pigment = {"fir": [121, 109, 92], "spruce": [100, 71, 52], "cembra": [107, 77, 60]}.get(
        NAME, [104, 82, 65]
    )
    bark = np.array(pigment) + light[:, :, None]
    bark[:18] = np.array([224, 232, 237]) + light[:18, :, None] * 0.37
    atlas = Image.new("RGBA", (1024, 1024))
    atlas.paste(Image.fromarray(np.clip(bark, 0, 255).astype("uint8")), (0, 0))
    for i in range(4):
        frost = {"fir": 0.422, "spruce": 0.161, "cembra": 0.336}.get(NAME, 0.182)
        branch = plume(rng, frost + 0.175 * i, NAME) if EVERGREEN else sprig(rng, False, 0.21 + i * 0.14)
        atlas.paste(branch, (512, 256 * i))
    atlas.putalpha(atlas.getchannel("A").point(lambda v: round(v / 85) * 85))
    dy, dx = np.gradient(ridges)
    norm = np.stack([-dx, dy, np.ones_like(dy)], axis=-1)
    norm /= np.linalg.norm(norm, axis=2)[:, :, None]
    relief = Image.new("RGB", (512, 512), (128, 128, 255))
    relief.paste(
        Image.fromarray(np.rint((norm + 1) * 127.5).astype("uint8")).resize(
            (256, 512), Image.Resampling.BOX
        )
    )
    if LIGHT or NAME == "cembra":
        # The same snow catch that lightens a twig raises its surface.
        # Keep the background normals flat in the cut-outs.
        branch = np.asarray(atlas.crop((512, 0, 1024, 1024)).resize((256, 512)), dtype=float) / 255.0
        foam = branch[:, :, 3] * (0.22 + 0.84 * branch[:, :, :3].mean(axis=2))
        drift = Image.fromarray(np.uint8(np.clip(foam * 239, 0, 255)))
        from PIL import ImageFilter

        broad = np.asarray(drift.filter(ImageFilter.GaussianBlur(1.8)), dtype=float) / 255
        y, x = np.gradient(foam * 1.46 + broad * 6.17)
        bumps = np.stack([-x, y, np.full_like(y, 0.75)], axis=-1)
        bumps /= np.linalg.norm(bumps, axis=2)[:, :, None]
        relief.paste(Image.fromarray(np.rint((bumps + 1) * 127.5).astype("uint8")), (256, 0))
    rough = Image.new("RGB", (256, 256), (255, 210, 0))
    rough.paste(
        Image.fromarray(
            np.stack([255 + grain * 0, 217.0 - ridges * 22, grain * 0], axis=-1).astype("uint8")
        ).resize((128, 256))
    )
    doc["images"], doc["textures"] = [], []

    def embed(name, image, codec, **opts):
        nonlocal blob
        out = io.BytesIO()
        image.save(out, codec, **opts)
        data = out.getvalue()
        index = len(doc["images"])
        doc["images"].append(
            {"name": name, "mimeType": "image/" + codec.lower(), "bufferView": len(doc["bufferViews"])}
        )
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)})
        blob += data + bytes(-len(data) % 4)
        ref = {"source": index}
        if codec == "WEBP":
            ref = {"extensions": {"EXT_texture_webp": ref}}
            doc["extensionsUsed"] = doc["extensionsRequired"] = ["EXT_texture_webp"]
        doc["textures"].append(ref)
        return {"index": index}

    pbr = {
        "baseColorTexture": embed("Branchwork", atlas, "WEBP", quality=69, method=6),
        "metallicRoughnessTexture": embed("Surface", rough, "PNG", optimize=True),
        "metallicFactor": 0,
    }
    if LIGHT:
        pbr["roughnessFactor"] = 1
    mat = {
        "name": FINISH,
        "alphaMode": "MASK",
        "alphaCutoff": 0.245,
        "doubleSided": True,
        "pbrMetallicRoughness": pbr,
        "normalTexture": dict(embed("Bark", relief, "JPEG", quality=80, subsampling=0), scale=0.51),
    }
    doc["materials"] = [mat]
    prim["material"] = 0
    INTERMEDIATE.write_bytes(pack(doc, blob))
    runpy.run_path(str(SCRIPTS / "quantize-glbs.py"))["quantize_glb"](INTERMEDIATE)
    print(NAME, faces, "triangles", INTERMEDIATE.stat().st_size, "bytes")
    assert INTERMEDIATE.stat().st_size < 780000
    INTERMEDIATE.replace(TARGET)


if "bpy" in sys.modules:
    skeleton()
else:
    textures()
