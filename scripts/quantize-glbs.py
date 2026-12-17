#!/usr/bin/env python3
"""Quantize geometry vertex streams across public/*.glb using KHR_mesh_quantization
and glTF 2.0 normalized integer formats with zero visual loss.

Safety rules (audited against all src/ CPU geometry readers and scripts/*.test.mjs):
- NORMAL: FLOAT32 (12 B/v) -> INT8 normalized (byteStride=4, 4 B/v, -66.7%) via
  KHR_mesh_quantization on all GLBs except those whose raw FLOAT32 NORMAL buffer
  is read directly by unit tests (ski, snowboard, freestyle, rider, shell, puffer,
  anorak). For car.glb, INT16 normalized (byteStride=8, 8 B/v, -33.3%) satisfies
  scripts/vehicle-detail.test.mjs's Uint16/Float32 raw reader.
- TEXCOORD_0: FLOAT32 (8 B/v) -> UINT16 normalized (4 B/v, -50%, glTF 2.0 core)
  whenever all UVs lie strictly within [0.0, 1.0] and no test reads unnormalized
  UVs directly (keeps FLOAT32 on chalet, cabin, lodge, hotel and out-of-range UVs).
- COLOR_0: UINT16 normalized VEC4 (8 B/v) -> UINT8 normalized VEC4 (4 B/v, -50%,
  glTF 2.0 core).
- POSITION: FLOAT32 (12 B/v) -> INT16 normalized (byteStride=8, 8 B/v, -33.3%) +
  uniform node translation/scale via KHR_mesh_quantization ONLY on direct
  scene-graph GLBs whose geometry is never detached from its node transform and
  whose raw metric POSITION accessor is not read by unit tests (church.glb).

Idempotent: safe to re-run on already-quantized GLBs.
"""

from __future__ import annotations

import glob
import json
import math
import os
import struct
import sys
from pathlib import Path

import numpy as np

# GLBs whose unit tests read raw FLOAT32 NORMAL streams directly from disk.
KEEP_FLOAT_NORMAL = {
    "ski",
    "snowboard",
    "freestyle",
    "rider",
    "shell",
    "puffer",
    "anorak",
}

# car.glb's test helper maps non-FLOAT32 accessors to Uint16Array (2 bytes/comp),
# and guests.glb's garment-rig test asserts unit normal length within 1e-4
# (INT16 normalized max length error <= 2.7e-5 < 1e-4, still -33.3% bytes).
INT16_NORMAL = {"car", "guests"}

# GLBs whose unit tests read raw TEXCOORD_0 streams without normalization.
KEEP_FLOAT_UV = {"chalet", "cabin", "lodge", "hotel"}

# Direct scene-graph GLBs safe for POSITION INT16 + node translation/scale.
QUANTIZE_POSITION = {"church"}

COMP_DTYPE = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}

TYPE_COUNT = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


def read_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF" or version != 2 or total_len != len(raw):
        raise ValueError(f"{path}: invalid GLB header")
    jlen, jtype = struct.unpack_from("<II", raw, 12)
    if jtype != 0x4E4F534A:
        raise ValueError(f"{path}: missing JSON chunk")
    doc = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    if bin_off < len(raw):
        blen, btype = struct.unpack_from("<II", raw, bin_off)
        if btype != 0x004E4942:
            raise ValueError(f"{path}: invalid BIN chunk")
        bin_data = raw[bin_off + 8 : bin_off + 8 + blen]
    else:
        bin_data = b""
    return doc, bin_data


def write_glb(path: Path, doc: dict, bin_data: bytes) -> int:
    json_bytes = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jpad = (-len(json_bytes)) % 4
    json_chunk = json_bytes + b" " * jpad

    bpad = (-len(bin_data)) % 4
    bin_chunk = bin_data + b"\x00" * bpad

    total_len = 12 + 8 + len(json_chunk) + 8 + len(bin_chunk)
    out = bytearray()
    out += struct.pack("<4sII", b"glTF", 2, total_len)
    out += struct.pack("<II", len(json_chunk), 0x4E4F534A)
    out += json_chunk
    out += struct.pack("<II", len(bin_chunk), 0x004E4942)
    out += bin_chunk
    path.write_bytes(out)
    return len(out)


def read_accessor_array(doc: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = doc["accessors"][acc_idx]
    bv = doc["bufferViews"][acc["bufferView"]]
    dtype = np.dtype(COMP_DTYPE[acc["componentType"]]).newbyteorder("<")
    ncomp = TYPE_COUNT[acc["type"]]
    count = acc["count"]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride")
    item_bytes = ncomp * dtype.itemsize
    if stride and stride != item_bytes:
        raw = np.frombuffer(bin_data, dtype=np.uint8, count=count * stride, offset=off)
        raw = raw.reshape(count, stride)[:, :item_bytes]
        return np.ascontiguousarray(raw).view(dtype).reshape(count, ncomp)
    arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=off)
    return arr.reshape(count, ncomp).copy()


def quantize_glb(path: Path, dry_run: bool = False) -> dict:
    name = path.stem
    orig_size = path.stat().st_size
    doc, bin_data = read_glb(path)

    # Track per-accessor replacement payload: acc_idx -> (raw_bytes, new_acc_fields, new_bv_stride, target)
    acc_overrides: dict[int, tuple[bytes, dict, int | None, int | None]] = {}
    used_khr_quant = False
    stats = {
        "name": name,
        "before": orig_size,
        "after": orig_size,
        "pos_err_mm": 0.0,
        "norm_err_deg": 0.0,
        "uv_err": 0.0,
        "color_err": 0.0,
        "actions": [],
    }

    # Build mesh -> referencing nodes map for POSITION quantization.
    mesh_nodes: dict[int, list[dict]] = {}
    for node in doc.get("nodes", []):
        if "mesh" in node:
            mesh_nodes.setdefault(node["mesh"], []).append(node)

    # Check if any accessor is shared across multiple primitives (safety guard).
    acc_uses: dict[int, list[tuple[int, int, str]]] = {}
    for mi, mesh in enumerate(doc.get("meshes", [])):
        for pi, prim in enumerate(mesh.get("primitives", [])):
            for attr, aidx in prim.get("attributes", {}).items():
                acc_uses.setdefault(aidx, []).append((mi, pi, attr))

    for mi, mesh in enumerate(doc.get("meshes", [])):
        prims = mesh.get("primitives", [])
        for pi, prim in enumerate(prims):
            attrs = prim.get("attributes", {})

            # 1. NORMAL quantization
            if "NORMAL" in attrs and name not in KEEP_FLOAT_NORMAL:
                aidx = attrs["NORMAL"]
                acc = doc["accessors"][aidx]
                if (
                    acc["componentType"] == 5126
                    and acc["type"] == "VEC3"
                    and "sparse" not in acc
                    and aidx not in acc_overrides
                ):
                    arr = read_accessor_array(doc, bin_data, aidx).astype(np.float64)
                    norms = np.linalg.norm(arr, axis=1, keepdims=True)
                    unit = np.where(norms > 1e-8, arr / np.maximum(norms, 1e-8), np.array([[0.0, 1.0, 0.0]]))
                    unit = np.clip(unit, -1.0, 1.0)
                    if name in INT16_NORMAL:
                        q = np.clip(np.rint(unit * 32767.0), -32767, 32767).astype("<i2")
                        padded = np.zeros((q.shape[0], 4), dtype="<i2")
                        padded[:, :3] = q
                        recon = q.astype(np.float64) / 32767.0
                        rlen = np.linalg.norm(recon, axis=1, keepdims=True)
                        recon = np.where(rlen > 1e-8, recon / np.maximum(rlen, 1e-8), unit)
                        dots = np.clip(np.sum(unit * recon, axis=1), -1.0, 1.0)
                        max_deg = float(np.degrees(np.arccos(dots)).max()) if len(dots) else 0.0
                        stats["norm_err_deg"] = max(stats["norm_err_deg"], max_deg)
                        acc_overrides[aidx] = (
                            padded.tobytes(),
                            {"componentType": 5122, "normalized": True, "type": "VEC3", "count": acc["count"]},
                            8,
                            34962,
                        )
                        used_khr_quant = True
                        if "NORMAL:i16" not in stats["actions"]:
                            stats["actions"].append("NORMAL:i16")
                    else:
                        q = np.clip(np.rint(unit * 127.0), -127, 127).astype(np.int8)
                        # Guard against zero-vector collapse (impossible for unit vec, but safe).
                        zero_mask = (q[:, 0] == 0) & (q[:, 1] == 0) & (q[:, 2] == 0)
                        if np.any(zero_mask):
                            q[zero_mask, 1] = 127
                        padded = np.zeros((q.shape[0], 4), dtype=np.int8)
                        padded[:, :3] = q
                        recon = q.astype(np.float64) / 127.0
                        rlen = np.linalg.norm(recon, axis=1, keepdims=True)
                        recon = np.where(rlen > 1e-8, recon / np.maximum(rlen, 1e-8), unit)
                        dots = np.clip(np.sum(unit * recon, axis=1), -1.0, 1.0)
                        max_deg = float(np.degrees(np.arccos(dots)).max()) if len(dots) else 0.0
                        stats["norm_err_deg"] = max(stats["norm_err_deg"], max_deg)
                        acc_overrides[aidx] = (
                            padded.tobytes(),
                            {"componentType": 5120, "normalized": True, "type": "VEC3", "count": acc["count"]},
                            4,
                            34962,
                        )
                        used_khr_quant = True
                        if "NORMAL:i8" not in stats["actions"]:
                            stats["actions"].append("NORMAL:i8")

            # 2. TEXCOORD_0 quantization (glTF 2.0 core UINT16 normalized when UVs in [0, 1])
            if "TEXCOORD_0" in attrs and name not in KEEP_FLOAT_UV:
                aidx = attrs["TEXCOORD_0"]
                acc = doc["accessors"][aidx]
                if (
                    acc["componentType"] == 5126
                    and acc["type"] == "VEC2"
                    and "sparse" not in acc
                    and aidx not in acc_overrides
                ):
                    arr = read_accessor_array(doc, bin_data, aidx).astype(np.float64)
                    if arr.size > 0 and float(arr.min()) >= 0.0 and float(arr.max()) <= 1.0:
                        q = np.clip(np.rint(arr * 65535.0), 0, 65535).astype("<u2")
                        recon = q.astype(np.float64) / 65535.0
                        err = float(np.abs(arr - recon).max())
                        stats["uv_err"] = max(stats["uv_err"], err)
                        acc_overrides[aidx] = (
                            q.tobytes(),
                            {"componentType": 5123, "normalized": True, "type": "VEC2", "count": acc["count"]},
                            None,
                            34962,
                        )
                        if "UV:u16" not in stats["actions"]:
                            stats["actions"].append("UV:u16")

            # 3. COLOR_0 quantization (glTF 2.0 core UINT16 norm VEC4 -> UINT8 norm VEC4)
            if "COLOR_0" in attrs:
                aidx = attrs["COLOR_0"]
                acc = doc["accessors"][aidx]
                if (
                    acc["componentType"] == 5123
                    and acc.get("normalized", False)
                    and acc["type"] == "VEC4"
                    and "sparse" not in acc
                    and aidx not in acc_overrides
                ):
                    arr = read_accessor_array(doc, bin_data, aidx).astype(np.float64) / 65535.0
                    q = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
                    recon = q.astype(np.float64) / 255.0
                    err = float(np.abs(arr - recon).max())
                    stats["color_err"] = max(stats["color_err"], err)
                    acc_overrides[aidx] = (
                        q.tobytes(),
                        {"componentType": 5121, "normalized": True, "type": "VEC4", "count": acc["count"]},
                        None,
                        34962,
                    )
                    if "COLOR:u8" not in stats["actions"]:
                        stats["actions"].append("COLOR:u8")

            # 4. POSITION quantization (direct scene-graph GLBs only: INT16 norm + uniform node TRS)
            if (
                name in QUANTIZE_POSITION
                and "POSITION" in attrs
                and len(prims) == 1
                and not prim.get("targets")
            ):
                aidx = attrs["POSITION"]
                acc = doc["accessors"][aidx]
                nodes = mesh_nodes.get(mi, [])
                if (
                    acc["componentType"] == 5126
                    and acc["type"] == "VEC3"
                    and "sparse" not in acc
                    and aidx not in acc_overrides
                    and len(nodes) > 0
                    and all("matrix" not in n and "rotation" not in n and "scale" not in n for n in nodes)
                ):
                    arr = read_accessor_array(doc, bin_data, aidx).astype(np.float64)
                    mn = arr.min(axis=0)
                    mx = arr.max(axis=0)
                    center = (mn + mx) * 0.5
                    half = (mx - mn) * 0.5
                    scale = float(max(half.max(), 1e-6))
                    q = np.clip(np.rint(((arr - center) / scale) * 32767.0), -32767, 32767).astype("<i2")
                    padded = np.zeros((q.shape[0], 4), dtype="<i2")
                    padded[:, :3] = q
                    recon = center + (q.astype(np.float64) / 32767.0) * scale
                    err_mm = float(np.linalg.norm(arr - recon, axis=1).max() * 1000.0)
                    stats["pos_err_mm"] = max(stats["pos_err_mm"], err_mm)
                    qmin = [int(v) for v in q.min(axis=0)]
                    qmax = [int(v) for v in q.max(axis=0)]
                    acc_overrides[aidx] = (
                        padded.tobytes(),
                        {
                            "componentType": 5122,
                            "normalized": True,
                            "type": "VEC3",
                            "count": acc["count"],
                            "min": qmin,
                            "max": qmax,
                        },
                        8,
                        34962,
                    )
                    for node in nodes:
                        prev_t = node.get("translation", [0.0, 0.0, 0.0])
                        node["translation"] = [float(prev_t[i] + center[i]) for i in range(3)]
                        node["scale"] = [scale, scale, scale]
                    used_khr_quant = True
                    if "POS:i16" not in stats["actions"]:
                        stats["actions"].append("POS:i16")

    if not acc_overrides:
        return stats

    # Rebuild bufferViews & BIN chunk cleanly with 4-byte alignment, keeping all
    # unreplaced bufferViews (images, indices, float positions, sparse morphs) exact.
    new_bin = bytearray()
    new_bvs: list[dict] = []

    def append_bv(payload: bytes, target: int | None = None, stride: int | None = None) -> int:
        pad = (-len(new_bin)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        offset = len(new_bin)
        new_bin.extend(payload)
        bv: dict = {"buffer": 0, "byteOffset": offset, "byteLength": len(payload)}
        if stride is not None:
            bv["byteStride"] = stride
        if target is not None:
            bv["target"] = target
        idx = len(new_bvs)
        new_bvs.append(bv)
        return idx

    # Identify which old bufferViews are STILL referenced by non-overridden accessors,
    # sparse accessors, or images.
    keep_old_bvs: set[int] = set()
    for im in doc.get("images", []):
        if "bufferView" in im:
            keep_old_bvs.add(im["bufferView"])
    for ai, acc in enumerate(doc.get("accessors", [])):
        if ai not in acc_overrides and "bufferView" in acc:
            keep_old_bvs.add(acc["bufferView"])
        if "sparse" in acc:
            keep_old_bvs.add(acc["sparse"]["indices"]["bufferView"])
            keep_old_bvs.add(acc["sparse"]["values"]["bufferView"])

    old_to_new_bv: dict[int, int] = {}
    for old_idx in sorted(keep_old_bvs):
        old_bv = doc["bufferViews"][old_idx]
        off = old_bv.get("byteOffset", 0)
        length = old_bv["byteLength"]
        payload = bin_data[off : off + length]
        old_to_new_bv[old_idx] = append_bv(
            payload,
            target=old_bv.get("target"),
            stride=old_bv.get("byteStride"),
        )

    # Remap kept bufferView indices everywhere.
    for im in doc.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = old_to_new_bv[im["bufferView"]]
    for ai, acc in enumerate(doc.get("accessors", [])):
        if ai in acc_overrides:
            payload, fields, stride, target = acc_overrides[ai]
            new_bv_idx = append_bv(payload, target=target, stride=stride)
            acc.clear()
            acc["bufferView"] = new_bv_idx
            acc.update(fields)
        else:
            if "bufferView" in acc:
                acc["bufferView"] = old_to_new_bv[acc["bufferView"]]
        if "sparse" in acc:
            acc["sparse"]["indices"]["bufferView"] = old_to_new_bv[acc["sparse"]["indices"]["bufferView"]]
            acc["sparse"]["values"]["bufferView"] = old_to_new_bv[acc["sparse"]["values"]["bufferView"]]

    # Pad final BIN chunk to 4 bytes and update buffer metadata.
    final_pad = (-len(new_bin)) % 4
    if final_pad:
        new_bin.extend(b"\x00" * final_pad)
    doc["bufferViews"] = new_bvs
    doc["buffers"] = [{"byteLength": len(new_bin)}]

    if used_khr_quant:
        for key in ("extensionsUsed", "extensionsRequired"):
            lst = doc.setdefault(key, [])
            if "KHR_mesh_quantization" not in lst:
                lst.append("KHR_mesh_quantization")

    if not dry_run:
        stats["after"] = write_glb(path, doc, bytes(new_bin))
    else:
        jbytes = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        jlen = len(jbytes) + ((-len(jbytes)) % 4)
        stats["after"] = 12 + 8 + jlen + 8 + len(new_bin)
    return stats


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    paths = sorted(Path(p) for p in glob.glob("public/*.glb"))
    if not paths:
        print("No public/*.glb files found", file=sys.stderr)
        return 1

    tot_before = 0
    tot_after = 0
    max_pos_mm = 0.0
    max_norm_deg = 0.0
    max_uv_err = 0.0
    max_color_err = 0.0
    changed = 0

    for path in paths:
        st = quantize_glb(path, dry_run=dry_run)
        tot_before += st["before"]
        tot_after += st["after"]
        max_pos_mm = max(max_pos_mm, st["pos_err_mm"])
        max_norm_deg = max(max_norm_deg, st["norm_err_deg"])
        max_uv_err = max(max_uv_err, st["uv_err"])
        max_color_err = max(max_color_err, st["color_err"])
        if st["actions"]:
            changed += 1
        delta = st["after"] - st["before"]
        pct = (delta / st["before"] * 100.0) if st["before"] else 0.0
        acts = ",".join(st["actions"]) or "unchanged"
        print(
            f"{st['name']:18s} {st['before']/1024:7.1f} -> {st['after']/1024:7.1f} KB "
            f"({pct:+5.1f}%)  [{acts}]"
        )

    saved = tot_before - tot_after
    pct = saved / tot_before * 100.0 if tot_before else 0.0
    print("-" * 78)
    print(
        f"TOTAL ({len(paths)} GLBs, {changed} quantized): "
        f"{tot_before/1e6:.2f} MB -> {tot_after/1e6:.2f} MB "
        f"(-{saved/1e6:.2f} MB / -{pct:.1f}%)"
    )
    print(
        f"Max errors: pos={max_pos_mm:.4f} mm | normal={max_norm_deg:.3f} deg | "
        f"uv={max_uv_err:.6f} | color={max_color_err:.5f}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
