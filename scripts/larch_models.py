"""Finish the fitted Blender trees with fine branches on the same draw call.

Run once on each *fresh* resort_models.py larch export, from the project root.
The original PBR maps stay in the private Meshy source directory.
"""

import io
import random
import sys
from math import atan2, cos, pi, sin
from pathlib import Path

import numpy as np
from mesh_materials import image, pack, scaled, surface, unpack
from PIL import Image, ImageDraw


def sprig(rng, gold, frost):
    # Paint at twice resolution. A branch starts on the left at mid-height.
    canvas = Image.new("RGBA", (1024, 512))
    draw = ImageDraw.Draw(canvas)
    tint = ["#815327", "#ad712c", "#cb8730", "#dfac4e", "#efbf60"]
    wood = ["#594237", "#624933", "#79563a", "#877367"]

    def line(x, y, a, b, width, color):
        draw.line((x * 2, y * 2, a * 2, b * 2), color, max(1, round(2 * width)))

    def twig(x, y, angle, length, width, depth):
        n = round(length / 8)
        for j in range(n):
            a = x + length / n * cos(angle)
            b = y + length / n * sin(angle)
            w = width * (1 - 0.72 * j / n)
            line(x, y, a, b, w, rng.choice(wood))
            if rng.random() < frost * abs(cos(angle)):
                line(x, y - w * 0.65, a, b - w * 0.65, w + 1.8, "#b9cadd")
                line(x, y - w, a, b - w, w + 0.4, "#f7f7f6")
            if gold:
                color = rng.choice(tint)
                for i in range(10):
                    h = rng.uniform(0, 2 * pi)
                    r = rng.uniform(3, 11)
                    line(
                        a,
                        b,
                        a + r * cos(h),
                        b + r * sin(h),
                        rng.uniform(1.2, 2.2),
                        color if i % 3 else rng.choice(tint),
                    )
            if depth and j > 0 and rng.random() < 0.68:
                twig(
                    a,
                    b,
                    angle + rng.choice([-1, 1]) * rng.uniform(0.55, 1.03),
                    length * rng.uniform(0.25, 0.55),
                    w * 0.68,
                    depth - 1,
                )
            x, y = a, b
            angle += rng.uniform(-0.11, 0.14)

    for i in range(28):
        f = (i + rng.random()) / 28
        sign = 1 if rng.random() < 0.64 else -1
        twig(
            8 + f * 448,
            128 + 12 * sin(pi * f),
            sign * rng.uniform(0.35, 1.15),
            (1.1 - f * 0.55) * rng.uniform(48, 99),
            rng.uniform(2.4, 5),
            1,
        )
    for i in range(24):
        a = i / 24
        b = (i + 1) / 24
        y = 128 + 12 * sin(pi * a)
        v = 128 + 12 * sin(pi * b)
        w = 9 - 6 * a
        line(6 + 478 * a, y, 6 + 478 * b, v, w, "#614936")
        if rng.random() < frost:
            line(
                6 + 478 * a,
                y - w * 0.55,
                6 + 478 * b,
                v - w * 0.55,
                w * 0.75,
                "#e6eef9",
            )
    return canvas.resize((512, 256), Image.Resampling.LANCZOS)


def finish(key, source, target):
    gold = key == "larch-golden"
    rng = random.Random(727 if gold else 3701)
    doc, raw = unpack(target)
    src, packed = unpack(source)
    (mat,) = doc["materials"]
    pbr = mat["pbrMetallicRoughness"]
    if len(doc["images"]) != 1:
        raise ValueError("Run the Blender fit before dressing " + key)
    bark = image(doc, raw, pbr["baseColorTexture"])
    original = src["materials"][0]
    # Keep the 768 square UV layout and use the margins for sprays. The
    # tangent vectors outside the source islands are neutral on the twigs.
    atlas = Image.new("RGBA", (1024, 1024))
    pixels = scaled(bark, 768)
    if gold:
        pixels *= np.array([0.94, 0.81, 0.61])
    atlas.paste(Image.fromarray(np.clip(pixels, 0, 255).astype("uint8")), (0, 0))
    cells = [(0, 768, 512, 256), (512, 768, 512, 256)] + [
        (768, i * 128, 256, 128) for i in range(6)
    ]
    for i, (x, y, w, h) in enumerate(cells):
        spray = sprig(rng, gold, (0.09 if gold else 0.38) + 0.08 * (i % 3))
        atlas.paste(spray.resize((w, h), Image.Resampling.LANCZOS), (x, y))
    tangent = Image.new("RGB", (256, 256), (128, 128, 255))
    directions = scaled(image(src, packed, original["normalTexture"]), 192) - 127.5
    directions /= np.maximum(np.linalg.norm(directions, axis=2, keepdims=True), 1)
    tangent.paste(Image.fromarray(np.rint((directions + 1) * 127.5).astype("uint8")))
    rough = Image.new("RGB", (256, 256), (255, 209 if gold else 218, 0))
    maps = image(
        src, packed, original["pbrMetallicRoughness"]["metallicRoughnessTexture"]
    )
    rough.paste(surface(key, maps, 192, 0.75, 0.94, bark).convert("RGB"))
    rough = rough.quantize(colors=64, dither=Image.Dither.NONE)
    primitive = doc["meshes"][0]["primitives"][0]
    ids = [primitive["attributes"][k] for k in ("POSITION", "NORMAL", "TEXCOORD_0")] + [
        primitive["indices"]
    ]

    def read(index):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        columns = {"VEC2": 2, "VEC3": 3, "SCALAR": 1}[a["type"]]
        dtype = {5126: "<f4", 5123: "<u2"}[a["componentType"]]
        return np.frombuffer(
            raw,
            dtype=dtype,
            offset=view.get("byteOffset", 0) + a.get("byteOffset", 0),
            count=columns * a["count"],
        ).reshape((-1, columns))

    points, normals, uv, tri = [read(i) for i in ids]
    pos = points.tolist()
    nrm = normals.tolist()
    tex = (uv * 0.75).tolist()
    indices = tri.flatten().tolist()
    limit = 2480 if gold else 2300
    # Spread the sprays over the real outer boughs, anchored at their vertices.
    unique = np.unique(points, axis=0)
    tips = [v for v in unique if 1.6 < v[1] < 11.87 and np.hypot(v[0], v[2]) > 0.22]
    rng.shuffle(tips)

    def card(p, angle, pitch, length, roll):
        x, y, w, h = rng.choice(cells)
        u = np.array([cos(angle), 0, sin(angle)])
        v = np.array([-u[2], 0, u[0]])
        up = np.array([0, 1, 0])
        along = cos(pitch) * u + sin(pitch) * up
        side = cos(roll) * (cos(pitch) * up - sin(pitch) * u) + sin(roll) * v
        normal = np.cross(along, side)
        quad = [
            p + length * (a * along + b * 0.27 * side)
            for a, b in [(-0.04, 1), (-0.04, -1), (0.96, -1), (0.96, 1)]
        ]
        if any(
            v[1] < 1.45 or v[1] > 11.99 or np.hypot(v[0], v[2]) > 3.26 for v in quad
        ):
            return
        i = len(pos)
        pos.extend(quad)
        nrm.extend([normal] * 4)
        tex.extend(
            [
                ((x + a) / 1024, (y + b) / 1024)
                for a, b in [(2, 2), (2, h - 2), (w - 2, h - 2), (w - 2, 2)]
            ]
        )
        indices.extend([i, i + 1, i + 2, i, i + 2, i + 3])

    for p in tips * 3:
        if len(indices) // 3 + 2 > limit:
            break
        x, y, z = p
        if gold and len(indices) >= 2230 * 3 and y < 6.75:
            continue
        radius = np.hypot(x, z)
        length = min(1.55, 2.95 - radius, 2.28 - y * 0.16) * rng.uniform(0.56, 0.98)
        angle = atan2(z, x) + rng.uniform(-1.18, 1.18)
        card(p, angle, rng.uniform(-0.8, 0.40), length, rng.uniform(-1.38, 1.38))
    if len(indices) // 3 > limit or len(pos) >= 65536:
        raise ValueError("Mesh budget exceeded")
    blob = bytearray()
    views = doc["bufferViews"] = []

    def store(data):
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)})
        blob.extend(data)
        blob.extend(bytes(-len(blob) % 4))
        return len(views) - 1

    for index, values in zip(ids, [pos, nrm, tex, indices]):
        a = doc["accessors"][index]
        array = np.array(values, dtype="<f4" if a["componentType"] == 5126 else "<u2")
        a["count"] = len(values)
        a["bufferView"] = store(array.tobytes())
        a.pop("byteOffset", None)
        if "min" in a:
            a.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
    doc["images"] = []
    doc["textures"] = []

    def embed(im, codec, **opts):
        if max(im.size) > 1024:
            raise ValueError(f"{key} {codec} texture exceeds 1024 px")
        output = io.BytesIO()
        im.save(output, format=codec, **opts)
        i = len(doc["images"])
        doc["images"].append(
            {
                "mimeType": "image/" + codec.lower(),
                "bufferView": store(output.getvalue()),
            }
        )
        tex = {"source": i}
        if codec == "WEBP":
            tex = {"extensions": {"EXT_texture_webp": tex}}
            doc["extensionsRequired"] = ["EXT_texture_webp"]
            doc["extensionsUsed"] = ["EXT_texture_webp"]
        doc["textures"].append(tex)
        return {"index": i}

    # The renderer tests coverage. Keep three useful edge values and solid centres.
    atlas.putalpha(atlas.getchannel("A").point(lambda v: round(v / 85) * 85))
    mat.update(alphaMode="MASK", alphaCutoff=0.24, doubleSided=True)
    pbr.update(
        baseColorTexture=embed(atlas, "WEBP", quality=77, method=6),
        metallicFactor=0,
        roughnessFactor=1,
    )
    mat["normalTexture"] = dict(
        embed(tangent, "JPEG", quality=86, subsampling=0), scale=0.35
    )
    pbr["metallicRoughnessTexture"] = embed(rough, "PNG")
    target.write_bytes(pack(doc, blob))
    print(key, len(indices) // 3, "triangles", target.stat().st_size, "bytes")


if __name__ == "__main__":
    for name in sys.argv[2:] or ["larch-golden", "larch-bare"]:
        finish(
            name,
            Path(sys.argv[1]) / name / "source.glb",
            Path("public") / (name + ".glb"),
        )
