"""Generate selective per-pane window emission masks from the shipped building GLBs.

python3 scripts/window_masks.py [--preview DIR] [asset ...]

Reads public/{chalet,cabin,lodge,hotel}.glb without modifying them and writes
compact RGB masks to public/window-masks/{chalet,cabin,lodge,hotel}.png.
Each RGB channel isolates an independent subset of window panes so one shared
InstancedMesh per style can vary lit rooms stably per building while keeping
walls, shutters, balconies, chimneys, roofs and snow strictly dark at night.
"""

import argparse
import io
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
OUT = PUBLIC / "window-masks"
MASK_SIZE = 512

# Window opening specifications in normalized GLB coordinates:
#   face: '+Z', '-Z', '+X', '-X'
#   (u0, u1, y0, y1, channel) where u is horizontal along the viewed face:
#     +Z -> +x,  -Z -> -x,  +X -> -z,  -X -> +z
#   channel in {0, 1, 2} maps to RGB mask channels.
HOTEL_FLOORS = [
    (0, 0.044, 0.152),
    (1, 0.195, 0.308),
    (2, 0.355, 0.468),
    (3, 0.515, 0.630),
    (4, 0.675, 0.792),
]

# Irregular non-repeating channel schedule across floors and bays so adjacent
# rooms switch independently on every side of the 5-storey hotel.
HOTEL_PATTERN = [
    [0, 1, 2, 0, 2],
    [2, 0, 1, 2, 1],
    [1, 2, 0, 1, 0],
    [0, 2, 1, 0, 2],
    [1, 0, 2, 1, 0],
]

HOTEL_SIDE_PATTERN = [
    [1, 0, 2],
    [0, 2, 1],
    [2, 1, 0],
    [1, 0, 2],
    [0, 1, 2],
]


def _hotel_bays():
    bays = []
    front_upper = [(-0.440, -0.312), (-0.270, -0.152), (-0.068, 0.048), (0.092, 0.238), (0.316, 0.445)]
    front_ground = [
        (-0.438, -0.320, 0.048, 0.148),
        (-0.272, -0.164, 0.048, 0.148),
        (-0.110, 0.050, 0.022, 0.146),
        (0.106, 0.222, 0.048, 0.148),
        (0.332, 0.442, 0.048, 0.148),
    ]
    back_upper = [(-0.442, -0.312), (-0.232, -0.088), (-0.048, 0.072), (0.152, 0.278), (0.312, 0.442)]
    back_ground = [
        (0, -0.442, -0.332),
        (1, -0.222, -0.106),
        (3, 0.164, 0.272),
        (4, 0.320, 0.438),
    ]
    right_upper = [(-0.280, -0.192), (-0.118, 0.062), (0.308, 0.428)]
    right_ground = [(1, -0.118, 0.062), (2, 0.308, 0.408)]
    left_upper = [(-0.428, -0.308), (-0.062, 0.118), (0.192, 0.280)]
    left_ground = [(0, -0.408, -0.308), (1, -0.062, 0.118)]

    for bi, (u0, u1, y0, y1) in enumerate(front_ground):
        bays.append(("+Z", u0, u1, y0, y1, HOTEL_PATTERN[0][bi]))
    for bi, u0, u1 in back_ground:
        bays.append(("-Z", u0, u1, 0.044, 0.152, (HOTEL_PATTERN[0][bi] + 1) % 3))
    for bi, u0, u1 in right_ground:
        bays.append(("+X", u0, u1, 0.044, 0.152, HOTEL_SIDE_PATTERN[0][bi]))
    for bi, u0, u1 in left_ground:
        bays.append(("-X", u0, u1, 0.044, 0.152, (HOTEL_SIDE_PATTERN[0][bi] + 2) % 3))

    for fl, y0, y1 in HOTEL_FLOORS[1:]:
        for bi, (u0, u1) in enumerate(front_upper):
            bays.append(("+Z", u0, u1, y0, y1, HOTEL_PATTERN[fl][bi]))
        for bi, (u0, u1) in enumerate(back_upper):
            bays.append(("-Z", u0, u1, y0, y1, (HOTEL_PATTERN[fl][bi] + 1) % 3))
        for bi, (u0, u1) in enumerate(right_upper):
            bays.append(("+X", u0, u1, y0, y1, HOTEL_SIDE_PATTERN[fl][bi]))
        for bi, (u0, u1) in enumerate(left_upper):
            bays.append(("-X", u0, u1, y0, y1, (HOTEL_SIDE_PATTERN[fl][bi] + 2) % 3))
    return bays


SPECS = {
    "chalet": {
        "mode": "warm",
        "depth_range": (0.42, 0.54),
        "bays": [
            ("+Z", -0.340, -0.230, 0.124, 0.256, 0),
            ("+Z", -0.040, 0.036, 0.174, 0.238, 1),
            ("+Z", 0.230, 0.340, 0.124, 0.256, 2),
            ("+Z", -0.338, -0.240, 0.486, 0.590, 2),
            ("+Z", -0.066, 0.066, 0.486, 0.630, 0),
            ("+Z", 0.240, 0.338, 0.486, 0.590, 1),
        ],
    },
    "cabin": {
        "mode": "warm",
        "depth_range": (0.41, 0.490),
        "bays": [
            ("+Z", -0.352, -0.240, 0.134, 0.258, 1),
            ("+Z", 0.218, 0.332, 0.134, 0.258, 0),
            ("+Z", -0.320, -0.204, 0.424, 0.543, 0),
            ("+Z", 0.150, 0.266, 0.424, 0.543, 2),
            ("+X", -0.050, 0.086, 0.140, 0.264, 1),
            ("+X", -0.050, 0.086, 0.417, 0.516, 0),
            ("-X", -0.090, 0.040, 0.140, 0.264, 2),
            ("-X", -0.090, 0.040, 0.417, 0.516, 1),
        ],
    },
    "lodge": {
        "mode": "warm",
        "depth_range": (0.40, 0.504),
        "bays": [
            # Ground floor
            ("+Z", -0.395, -0.318, 0.094, 0.203, 0),
            ("+Z", -0.216, -0.157, 0.094, 0.203, 1),
            ("+Z", -0.038, 0.038, 0.120, 0.203, 2),
            ("+Z", 0.157, 0.216, 0.094, 0.203, 0),
            ("+Z", 0.318, 0.395, 0.094, 0.203, 2),
            # Second floor
            ("+Z", -0.386, -0.312, 0.404, 0.500, 2),
            ("+Z", -0.213, -0.170, 0.404, 0.500, 0),
            ("+Z", -0.048, 0.048, 0.404, 0.500, 1),
            ("+Z", 0.170, 0.213, 0.404, 0.500, 2),
            ("+Z", 0.312, 0.386, 0.404, 0.500, 1),
            # Third floor / gable
            ("+Z", -0.296, -0.230, 0.642, 0.740, 1),
            ("+Z", -0.048, 0.048, 0.642, 0.754, 0),
            ("+Z", 0.230, 0.296, 0.642, 0.740, 2),
        ],
    },
    "hotel": {
        "mode": "cool",
        "depth_range": {
            "+Z": (0.34, 0.486),
            "-Z": (0.34, 0.486),
            "+X": (0.34, 0.496),
            "-X": (0.34, 0.497),
        },
        "bays": _hotel_bays(),
    },
}


def unpack_glb(path):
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
        raise ValueError(f"Expected self-contained GLB 2.0 at {path}")
    return json.loads(raw[20 : 20 + size]), raw[28 + size : 28 + size + n]


def read_accessor(doc, blob, idx):
    acc = doc["accessors"][idx]
    bv = doc["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype = {
        5120: np.int8,
        5121: np.uint8,
        5122: np.int16,
        5123: np.uint16,
        5125: np.uint32,
        5126: np.float32,
    }[acc["componentType"]]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    arr = np.frombuffer(blob, dtype=ctype, count=acc["count"] * ncomp, offset=off)
    return arr.reshape(acc["count"], ncomp) if ncomp > 1 else arr


def extract_albedo(doc, blob):
    ref = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]
    src = doc["textures"][ref["index"]]["source"]
    bv = doc["bufferViews"][doc["images"][src]["bufferView"]]
    off = bv.get("byteOffset", 0)
    return np.asarray(Image.open(io.BytesIO(blob[off : off + bv["byteLength"]])).convert("RGB"))


def smoothstep(a, b, x):
    t = np.clip((x - a) / max(1e-6, b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def glass_intensity(mode, rgb, u_rel, v_rel):
    """Score glass pane transmission in [0, 1], suppressing mullions, frames, walls and snow."""
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)
    luma = 0.299 * r + 0.587 * g + 0.114 * b

    # Soft interior room lamp gradient: brighter toward upper-center, softer near edges/drapes.
    dx = (u_rel - 0.5) * 2.0
    dy = (v_rel - 0.58) * 2.0
    lamp = 0.68 + 0.36 * np.exp(-(dx * dx * 1.15 + dy * dy * 1.45))
    edge_soft = smoothstep(0.0, 0.08, u_rel) * smoothstep(0.0, 0.08, 1.0 - u_rel)
    edge_soft *= smoothstep(0.0, 0.08, v_rel) * smoothstep(0.0, 0.08, 1.0 - v_rel)

    if mode == "warm":
        # Existing warm painted glass on chalet, cabin and lodge.
        # Reject dark brown muntins/frames, cool grey stone, green shutters and white snow.
        warmth = r - b
        not_snow = 1.0 - smoothstep(168.0, 200.0, np.minimum(np.minimum(r, g), b))
        not_green = 1.0 - smoothstep(0.0, 14.0, g - r)
        bright = smoothstep(118.0, 178.0, r) * smoothstep(74.0, 128.0, g) * smoothstep(82.0, 138.0, luma)
        is_warm = smoothstep(32.0, 68.0, warmth)
        raw = bright * is_warm * not_snow * not_green
        return np.clip(raw * lamp * (0.45 + 0.55 * edge_soft), 0.0, 1.0)

    # Cool blue-grey glazing on hotel.glb (including darker shaded panes on -X and ground lobby).
    # Reject warm tan plaster / dark brown frames (R - B > 14), white snow/slabs (min RGB > 176),
    # and near-black mullions (B < 46).
    not_warm = 1.0 - smoothstep(6.0, 18.0, r - b)
    not_snow = 1.0 - smoothstep(168.0, 196.0, np.minimum(np.minimum(r, g), b))
    not_dark = smoothstep(46.0, 88.0, b) * smoothstep(42.0, 82.0, luma)
    cool = smoothstep(-6.0, 10.0, b - r)
    curtain = 0.80 + 0.20 * smoothstep(0.10, 0.32, np.minimum(u_rel, 1.0 - u_rel))
    raw = not_warm * not_snow * not_dark * (0.58 + 0.42 * cool)
    return np.clip(raw * lamp * curtain * (0.35 + 0.65 * edge_soft), 0.0, 1.0)


def bleed_gutter(mask, covered, steps=1):
    """Extend window pixels strictly into unmapped UV gutter texels."""
    out = mask.copy()
    valid = covered.copy()
    for _ in range(steps):
        gutter = ~valid
        if not np.any(gutter):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(mask.shape[:2], dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy = slice(max(0, -dy), mask.shape[0] - max(0, dy))
            sx = slice(max(0, -dx), mask.shape[1] - max(0, dx))
            ty = slice(max(0, dy), mask.shape[0] - max(0, -dy))
            tx = slice(max(0, dx), mask.shape[1] - max(0, -dx))
            nbr_valid = valid[sy, sx]
            acc[ty, tx] += out[sy, sx] * nbr_valid[..., None]
            cnt[ty, tx] += nbr_valid
        fill = gutter & (cnt > 0)
        if not np.any(fill):
            break
        out[fill] = acc[fill] / cnt[fill, None]
        valid[fill] = True
    return out


def match_bay(px, fn, bays, depth_spec):
    """Return matching channel index (0..2) and relative (u, v) per sample, or -1 outside bays."""
    n = len(px)
    ch_out = np.full(n, -1, dtype=np.int8)
    u_out = np.zeros(n, dtype=np.float32)
    v_out = np.zeros(n, dtype=np.float32)
    if abs(fn[1]) >= 0.45:
        return ch_out, u_out, v_out
    for face, u0, u1, y0, y1, ch in bays:
        dmin, dmax = depth_spec[face] if isinstance(depth_spec, dict) else depth_spec
        if face == "+Z":
            if abs(fn[2]) <= 0.45:
                continue
            u_coord, depth = px[:, 0], px[:, 2]
        elif face == "-Z":
            if abs(fn[2]) <= 0.45:
                continue
            u_coord, depth = -px[:, 0], -px[:, 2]
        elif face == "+X":
            if abs(fn[0]) <= 0.45:
                continue
            u_coord, depth = -px[:, 2], px[:, 0]
        elif face == "-X":
            if abs(fn[0]) <= 0.45:
                continue
            u_coord, depth = px[:, 2], -px[:, 0]
        else:
            continue
        y_coord = px[:, 1]
        hit = (
            (depth >= dmin)
            & (depth <= dmax)
            & (u_coord >= u0)
            & (u_coord <= u1)
            & (y_coord >= y0)
            & (y_coord <= y1)
        )
        if np.any(hit):
            ch_out[hit] = ch
            u_out[hit] = np.clip((u_coord[hit] - u0) / max(1e-6, u1 - u0), 0.0, 1.0)
            v_out[hit] = np.clip((y_coord[hit] - y0) / max(1e-6, y1 - y0), 0.0, 1.0)
    return ch_out, u_out, v_out


def build_mask(key, preview_dir=None):
    spec = SPECS[key]
    doc, blob = unpack_glb(PUBLIC / f"{key}.glb")
    prim = doc["meshes"][0]["primitives"][0]
    pos = read_accessor(doc, blob, prim["attributes"]["POSITION"])
    uv = read_accessor(doc, blob, prim["attributes"]["TEXCOORD_0"])
    indices = read_accessor(doc, blob, prim["indices"])
    albedo = extract_albedo(doc, blob)
    size = albedo.shape[0]

    tris = indices.reshape(-1, 3)
    p0, p1, p2 = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-8)
    uvs = uv[tris] * size

    depth_spec = spec["depth_range"]
    bays = spec["bays"]

    mask = np.zeros((size, size, 3), dtype=np.float32)
    covered = np.zeros((size, size), dtype=bool)
    win_hit = np.zeros((size, size), dtype=bool)
    outside_hit = np.zeros((size, size), dtype=bool)
    roof_hit = np.zeros((size, size), dtype=bool)

    for t in range(len(tris)):
        u0, v0 = uvs[t, 0]
        u1, v1 = uvs[t, 1]
        u2, v2 = uvs[t, 2]
        area = (u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0)
        # Check triangle corners even for degenerate UV slivers so eaves/frames never bleed.
        tri_ch, _, _ = match_bay(np.array([p0[t], p1[t], p2[t]]), fn[t], bays, depth_spec)
        if np.all(tri_ch < 0):
            uc, vc = (u0 + u1 + u2) / 3.0, (v0 + v1 + v2) / 3.0
            for uu, vv in ((u0, v0), (u1, v1), (u2, v2), (uc, vc)):
                outside_hit[min(size - 1, max(0, int(vv))), min(size - 1, max(0, int(uu)))] = True
        if abs(area) < 1e-6:
            continue
        x0 = max(0, int(math.floor(min(u0, u1, u2))))
        x1 = min(size - 1, int(math.ceil(max(u0, u1, u2))))
        y0 = max(0, int(math.floor(min(v0, v1, v2))))
        y1 = min(size - 1, int(math.ceil(max(v0, v1, v2))))
        if x0 > x1 or y0 > y1:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(y0, y1 + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)
        inv_a = 1.0 / area
        w0 = ((u1 - gx) * (v2 - gy) - (v1 - gy) * (u2 - gx)) * inv_a
        w1 = ((u2 - gx) * (v0 - gy) - (v2 - gy) * (u0 - gx)) * inv_a
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
        if not np.any(inside):
            continue
        iy, ix = np.nonzero(inside)
        ty = y0 + iy
        tx = x0 + ix
        covered[ty, tx] = True
        px = w0[inside, None] * p0[t] + w1[inside, None] * p1[t] + w2[inside, None] * p2[t]
        roof_hit[ty, tx] |= px[:, 1] > 0.80

        ch_arr, u_rel, v_rel = match_bay(px, fn[t], bays, depth_spec)
        in_win = ch_arr >= 0
        if np.any(~in_win):
            outside_hit[ty[~in_win], tx[~in_win]] = True
        if np.any(in_win):
            wy, wx = ty[in_win], tx[in_win]
            vals = glass_intensity(spec["mode"], albedo[wy, wx], u_rel[in_win], v_rel[in_win])
            chs = ch_arr[in_win]
            for c in (0, 1, 2):
                sel = chs == c
                if np.any(sel):
                    mask[wy[sel], wx[sel], c] = np.maximum(mask[wy[sel], wx[sel], c], vals[sel])
            lit = vals > 0.02
            if np.any(lit):
                win_hit[wy[lit], wx[lit]] = True

    # Forbid any UV texel touched by a non-window triangle (eaves, roofs, walls, shutters, balconies).
    mask[outside_hit | roof_hit] = 0.0
    win_hit[outside_hit | roof_hit] = False

    # Downsample exact 2x2 blocks and enforce hard zero on any block touching non-window surfaces.
    step = size // MASK_SIZE
    block_outside = outside_hit.reshape(MASK_SIZE, step, MASK_SIZE, step).any(axis=(1, 3))
    block_cov = covered.reshape(MASK_SIZE, step, MASK_SIZE, step).any(axis=(1, 3))
    block_roof = roof_hit.reshape(MASK_SIZE, step, MASK_SIZE, step).any(axis=(1, 3))

    small_f = mask.reshape(MASK_SIZE, step, MASK_SIZE, step, 3).mean(axis=(1, 3))
    small_f = bleed_gutter(small_f, block_cov, steps=1)
    small_f[block_outside | block_roof] = 0.0

    small_np = np.rint(np.clip(small_f, 0.0, 1.0) * 255.0).astype(np.uint8)
    small_np[small_np < 4] = 0
    small = Image.fromarray(small_np, mode="RGB")

    OUT.mkdir(parents=True, exist_ok=True)
    out_path = OUT / f"{key}.png"
    small.save(out_path, "PNG", optimize=True)

    # Audit against the saved 512x512 mask on actual covered non-window geometry.
    m_up = np.repeat(np.repeat(small_np, step, axis=0), step, axis=1)
    roof_leak = int(m_up[roof_hit].max()) if np.any(roof_hit) else 0
    outside_leak = int(m_up[outside_hit].max()) if np.any(outside_hit) else 0
    ch_pct = [100.0 * np.count_nonzero(small_np[..., c]) / (MASK_SIZE * MASK_SIZE) for c in range(3)]
    print(
        f"{key:8s} {out_path.stat().st_size:6d} B | ch% R={ch_pct[0]:.2f} G={ch_pct[1]:.2f} B={ch_pct[2]:.2f} | roof_leak={roof_leak} outside_leak={outside_leak}",
        flush=True,
    )
    if roof_leak > 0 or outside_leak > 0:
        raise RuntimeError(f"{key}: mask leaked into non-window surface (roof={roof_leak}, outside={outside_leak})")
    for c, pct in enumerate(ch_pct):
        if pct < 0.08:
            raise RuntimeError(f"{key}: channel {c} coverage too low ({pct:.3f}%)")

    if preview_dir is not None:
        render_preview(key, pos, uv, indices, albedo, small_np, Path(preview_dir))


def render_preview(key, pos, uv, indices, albedo, mask_np, preview_dir):
    """Render 4-side + top night preview and channel color-code preview to verify zero bleed."""
    preview_dir.mkdir(parents=True, exist_ok=True)
    H_a, W_a = albedo.shape[:2]
    H_m, W_m = mask_np.shape[:2]
    size = 360
    tris = indices.reshape(-1, 3)
    views = [
        ("+Z", lambda p: (p[:, 0], p[:, 1], p[:, 2])),
        ("-Z", lambda p: (-p[:, 0], p[:, 1], -p[:, 2])),
        ("+X", lambda p: (-p[:, 2], p[:, 1], p[:, 0])),
        ("-X", lambda p: (p[:, 2], p[:, 1], -p[:, 0])),
        ("+Y", lambda p: (p[:, 0], 0.5 - p[:, 2], p[:, 1])),
    ]
    night_panels = []
    chan_panels = []
    weights = np.array([1.0, 0.55, 0.0], dtype=np.float32)

    for _, proj in views:
        u_w, v_w, d_w = proj(pos)
        sx = (u_w + 0.72) / 1.44 * size
        sy = (1.06 - v_w) / 1.12 * size
        night_img = np.full((size, size, 3), [10, 16, 30], dtype=np.uint8)
        chan_img = np.full((size, size, 3), [12, 12, 16], dtype=np.uint8)
        zbuf = np.full((size, size), -1e9, dtype=np.float32)

        x0, x1, x2 = sx[tris[:, 0]], sx[tris[:, 1]], sx[tris[:, 2]]
        y0, y1, y2 = sy[tris[:, 0]], sy[tris[:, 1]], sy[tris[:, 2]]
        z0, z1, z2 = d_w[tris[:, 0]], d_w[tris[:, 1]], d_w[tris[:, 2]]
        uv0, uv1, uv2 = uv[tris[:, 0]], uv[tris[:, 1]], uv[tris[:, 2]]
        area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        for t in np.nonzero(np.abs(area) > 1e-3)[0]:
            ax, ay, az = x0[t], y0[t], z0[t]
            bx, by, bz = x1[t], y1[t], z1[t]
            cx, cy, cz = x2[t], y2[t], z2[t]
            minx = max(0, int(math.floor(min(ax, bx, cx))))
            maxx = min(size - 1, int(math.ceil(max(ax, bx, cx))))
            miny = max(0, int(math.floor(min(ay, by, cy))))
            maxy = min(size - 1, int(math.ceil(max(ay, by, cy))))
            if minx > maxx or miny > maxy:
                continue
            xs = np.arange(minx, maxx + 1, dtype=np.float32) + 0.5
            ys = np.arange(miny, maxy + 1, dtype=np.float32) + 0.5
            gx, gy = np.meshgrid(xs, ys)
            inv_a = 1.0 / area[t]
            w0 = ((bx - gx) * (cy - gy) - (by - gy) * (cx - gx)) * inv_a
            w1 = ((cx - gx) * (ay - gy) - (cy - gy) * (ax - gx)) * inv_a
            w2 = 1.0 - w0 - w1
            inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
            if not np.any(inside):
                continue
            zz = w0 * az + w1 * bz + w2 * cz
            sub_z = zbuf[miny : maxy + 1, minx : maxx + 1]
            hit = inside & (zz > sub_z)
            if not np.any(hit):
                continue
            sub_z[hit] = zz[hit]
            tu = (w0[hit] * uv0[t, 0] + w1[hit] * uv1[t, 0] + w2[hit] * uv2[t, 0]) % 1.0
            tv = (w0[hit] * uv0[t, 1] + w1[hit] * uv1[t, 1] + w2[hit] * uv2[t, 1]) % 1.0
            apx = np.clip((tu * W_a).astype(np.int32), 0, W_a - 1)
            apy = np.clip((tv * H_a).astype(np.int32), 0, H_a - 1)
            mpx = np.clip((tu * W_m).astype(np.int32), 0, W_m - 1)
            mpy = np.clip((tv * H_m).astype(np.int32), 0, H_m - 1)
            base = albedo[apy, apx].astype(np.float32) / 255.0
            m = mask_np[mpy, mpx].astype(np.float32) / 255.0

            lit = np.clip(m @ weights, 0.0, 1.0)
            any_win = np.max(m, axis=-1)
            unlit = np.clip(any_win - lit, 0.0, 1.0)
            diffuse = base * np.array([0.22, 0.27, 0.38]) * (1.0 - 0.72 * unlit[..., None])
            glow = lit[..., None] * np.array([1.05, 0.74, 0.34])
            col = np.clip(diffuse + glow, 0.0, 1.0)
            night_img[miny : maxy + 1, minx : maxx + 1][hit] = np.rint(col * 255).astype(np.uint8)

            c_col = np.clip(base * 0.28 + m * 1.15, 0.0, 1.0)
            chan_img[miny : maxy + 1, minx : maxx + 1][hit] = np.rint(c_col * 255).astype(np.uint8)
        night_panels.append(night_img)
        chan_panels.append(chan_img)

    sheet = np.concatenate([np.concatenate(chan_panels, axis=1), np.concatenate(night_panels, axis=1)], axis=0)
    Image.fromarray(sheet).save(preview_dir / f"{key}_mask_preview.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, default=None, help="Optional directory for 3D diagnostic sheets")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    targets = args.names or list(SPECS.keys())
    for key in targets:
        if key not in SPECS:
            raise SystemExit(f"Unknown building style: {key}")
        build_mask(key, args.preview)


if __name__ == "__main__":
    main()
