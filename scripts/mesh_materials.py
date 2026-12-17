"""Grade private Meshy surface maps after Blender has fitted the geometry.

python scripts/mesh_materials.py PATH/TO/c10 [asset ...]
Uses Pillow and NumPy offline. The approved meshes, colour JPEG, face morphs,
UVs and distance levels stay byte-identical. No provider calls.
"""

import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

PUBLIC = Path(__file__).resolve().parents[1] / "public"

# Normal resolution, slope multiplier, minimum and maximum roughness.
# The small faces, boots and gear never fill the screen during a run.
PROFILES = {
    "pietro gioia nico celine kenji mara alessio lou matteo noemie": (256, 0.36, 0.72, 0.85),
    "shell puffer anorak": (512, 0.52, 0.58, 0.72),
    "rider": (768, 0.52, 0.58, 0.72),
    "softboot": (256, 0.44, 0.62, 0.88),
    "hardboot": (256, 0.41, 0.33, 0.82),
    "snowboard freestyle ski": (384, 0.43, 0.28, 0.42),
    "boulder-granite boulder-slab": (512, 0.5, 0.72, 0.91),
    "car": (768, 0.32, 0.12, 0.85),
    "spruce fir": (384, 0.35, 0.77, 0.91),
    "chalet lodge hotel cabin": (512, 0.48, 0.78, 0.92),
}
METALS = {"car", "tow-reel", "polenta", "barista", "campana", "scarpone", "cervo", "lanterna"}
ALPINE = {
    "celine-knit kenji-knit dario lucia": (384, .32, .63, .82),
    "summit-pack patrol-mitt": (512, .57, .48, .84),
    "lanterna": (384, .54, .26, .71),
    "abete rosone festone scuro": (384, .61, .47, .86),
    "fioriera": (512, .68, .48, .89),
    "tow-reel red-stake": (256, .62, .28, .68),
    "gneiss quartzite cairn": (512, .66, .68, .96),
    "cembra peccio larice": (512, .44, .72, .94),
    "barista campana polenta cervo": (384, .44, .23, .59),
    "scarpone casco cappuccino cantina": (384, .38, .19, .68),
    "forno edelweiss fonduta velluto legna cornetti camp-sack mugo": (384, .58, .48, .87),
}
SPECS = {key: values for names, values in PROFILES.items() for key in names.split()}


DEFAULT = list(SPECS)
SPECS.update({key: values for names, values in ALPINE.items() for key in names.split()})


def unpack(path):
    raw = path.read_bytes()
    magic, version, length, size, tag = struct.unpack_from("<4sIII4s", raw)
    n, binary = struct.unpack_from("<I4s", raw, 20 + size)
    if (magic, version, length, tag, binary, 28 + size + n) != (
        b"glTF",
        2,
        len(raw),
        b"JSON",
        b"BIN\0",
        len(raw),
    ):
        raise ValueError(f"Expected a self-contained GLB 2.0 at {path}")
    return json.loads(raw[20 : 20 + size]), raw[28 + size :]


def pack(doc, blob):
    doc["buffers"][0]["byteLength"] = len(blob)
    meta = json.dumps(doc, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    head = struct.pack("<4sIII4s", b"glTF", 2, 28 + len(meta) + len(blob), len(meta), b"JSON")
    return head + meta + struct.pack("<I4s", len(blob), b"BIN\0") + blob


def image(doc, blob, ref):
    texture = doc["textures"][ref["index"]]
    view = doc["bufferViews"][doc["images"][texture["source"]]["bufferView"]]
    offset = view.get("byteOffset", 0)
    return Image.open(io.BytesIO(blob[offset : offset + view["byteLength"]])).convert("RGB")


def scaled(source, side):
    return np.asarray(source.resize((side, side), Image.Resampling.BOX), dtype=np.float32)


def surface(key, maps, pixels, low, high, base):
    # Green encodes roughness. Stretch each scan within a plausible material
    # band, without turning the brightest stitch on a jacket into metal.
    raw = scaled(maps, pixels) / 255
    g = raw[:, :, 1]
    if key == "car":
        # Keep windows glossy and rubber matte around a satin paint finish.
        roughness = np.interp(g, [0.10, 0.22, 0.45, 0.52, 0.62], [low, 0.28, 0.36, 0.47, high])
    else:
        a, b = np.percentile(g, [5, 95])
        roughness = low + (high - low) * np.clip((g - a) / max(0.09, b - a), 0, 1)
    if key.startswith("boulder-") or key in ("gneiss", "quartzite", "cairn"):
        # Snow on the ledges is a smoother dielectric than exposed gneiss.
        snow = np.clip((scaled(base, pixels).min(axis=2) - 160) / 60, 0, 1)
        roughness = 0.88 + 0.15 * (roughness - 0.8) - 0.16 * snow
    channels = np.zeros_like(raw)
    channels[:, :, 0] = 255
    channels[:, :, 1] = np.round(roughness * 255)
    if key in METALS:
        channels[:, :, 2] = np.round(7 * np.clip((raw[:, :, 2] - 0.65) / 0.35, 0, 1)) * 32
    # A small indexed PNG stores the graded channels together.
    return Image.fromarray(channels.astype("uint8")).quantize(colors=128, dither=Image.Dither.NONE)


def grade(key, source, target):
    pixels, strength, low, high = SPECS[key]
    src, data = unpack(source)
    doc, blob = unpack(target)
    (material,) = doc["materials"]
    pbr = material["pbrMetallicRoughness"]
    (original,) = src["materials"]
    raw = original["pbrMetallicRoughness"]
    base = image(doc, blob, pbr["baseColorTexture"])
    reference = image(src, data, raw["baseColorTexture"])
    if np.abs(scaled(base, 128) - scaled(reference, 128)).mean() > 6:
        raise ValueError(f"{key}: albedo does not match source UV atlas")

    # A repeated cook replaces only our own two trailing views. Never strip
    # another artist's image, or truncate geometry that follows a texture.
    views = doc["bufferViews"]
    images, textures = doc["images"], doc["textures"]
    if len(images) == len(textures) == 3:
        if [im.get("name") for im in images[1:]] != ["Detail", "Surface"] or [
            im["bufferView"] for im in images[1:]
        ] != [len(views) - 2, len(views) - 1]:
            raise ValueError(f"{key}: unexpected image layout")
        blob = blob[: views[-2]["byteOffset"]]
        del views[-2:], images[1:], textures[1:]
    if len(images) != 1 or len(textures) != 1:
        raise ValueError(f"{key}: expected one base colour atlas")

    def add(name, im, codec, **kwargs):
        nonlocal blob
        out = io.BytesIO()
        im.save(out, codec, optimize=True, **kwargs)
        encoded = out.getvalue()
        images.append(
            {"name": name, "mimeType": "image/" + codec.lower(), "bufferView": len(views)}
        )
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(encoded)})
        blob += encoded + bytes(-len(encoded) % 4)
        textures.append(dict(textures[0], source=len(images) - 1))
        return {"index": len(textures) - 1}

    # Average tangent vectors, then restore unit length. No sRGB conversion
    # or JPEG chroma subsampling on directional data.
    normals = scaled(image(src, data, original["normalTexture"]), pixels) - 127.5
    normals /= np.maximum(np.linalg.norm(normals, axis=2, keepdims=True), 1)
    detail = Image.fromarray(np.rint((normals + 1) * 127.5).astype("uint8"))
    maps = image(src, data, raw["metallicRoughnessTexture"])
    mr = surface(key, maps, pixels // 2, low, high, base)
    start = len(blob)
    material["normalTexture"] = dict(
        add("Detail", detail, "JPEG", quality=87, subsampling=0), scale=strength
    )
    pbr.update(
        metallicRoughnessTexture=add("Surface", mr, "PNG"),
        metallicFactor=int(key in METALS),
        roughnessFactor=1,
    )
    result = pack(doc, blob)
    temp = target.with_suffix(".glb.tmp")
    temp.write_bytes(result)
    temp.replace(target)
    print(f"{key:18} {pixels:4}px  +{len(blob) - start:7} bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    for key in args.names or [name for name in DEFAULT if not name.startswith("boulder-")]:
        src = args.source / key / "source.glb"
        if key == "pietro":
            src = args.source.parent / "pietro-source.glb"
        grade(key, src, PUBLIC / (key + ".glb"))
