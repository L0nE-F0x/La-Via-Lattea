"""Cit Roc canopy. Rebuild with blender -b --factory-startup -P scripts/cit_roc.py.

Origin on the bullwheel axle at rope height. The departure line runs +Z in
game metres. The two shells share a single vertex-coloured material. Frost,
weather streaks, panes and reflections are authored here, without photo maps.
"""

from itertools import pairwise
from math import cos, pi, sin
from pathlib import Path
from random import Random

import bmesh
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
paint = bpy.data.materials.new("Enamel")
shader = paint.node_tree.nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value = 0.38
shader.inputs["Metallic"].default_value = 0.12
steel, dark, snow = 0x8495A6, 0x192433, 0xF5FAFF


def linear(c, intensity=1):
    return [intensity * (((c >> k) & 255) / 255) ** 2.2 for k in (16, 8, 0)] + [1]


def canopy(name, detail):
    vertices, faces, colors = [], [], []

    def face(points, tints):
        k = len(vertices)
        vertices.extend((x, -z, y) for x, y, z in points)
        faces.append(tuple(range(k, k + len(points))))
        colors.extend(tints)

    # Broad ends and rounded haunches, with a projecting lip above the
    # dark window band. Keep the lower apron clear of the uphill grip.
    sections = [
        (1.04, 4.23, 0x566374),
        (1.11, 4.39, 0xA8B2BC),
        (1.26, 4.53, 0xDFE4E6),
        (1.84, 4.73, 0xE9EFF3),
        (1.89, 4.74, 0x9DA6B1),
        (1.93, 4.74, 0xCB2619),
        (2.03, 4.75, 0xFB3820),
        (2.08, 4.74, dark),
        (2.25, 4.69, 0x273345),
        (2.50, 4.59, 0x526780),
        (2.66, 4.52, 0x1F2E45),
        (3.02, 4.31, 0x243246),
        (3.32, 4.05, 0x1D2531),
        (3.60, 3.72, 0x344256),
        (3.75, 3.46, 0x121B27),
        (3.82, 3.36, steel),
        (3.90, 3.34, snow),
        (3.96, 3.21, snow),
    ]
    if not detail:
        sections = [sections[i] for i in (0, 3, 5, 6, 8, 11, 13, 15, 17)]

    def point(a, h, r, excess=0):
        # The centre of the roof is 2.05 m beyond the wheel.
        if detail and h in (2.50, 2.66):
            h += 0.085 * sin(10 * a) + 0.041 * sin(7 * a)
        return ((r + excess) * sin(a), h, 2.05 + (r + 2.05 + excess) * cos(a))

    rng = Random(2022)
    count = 32 if detail else 20
    for i in range(count):
        a, b = 2 * pi * i / count, 2 * pi * (i + 1) / count
        tone = rng.uniform(0.9, 1.08)
        for low, high in pairwise(sections):
            y, r, c = low
            h, R, C = high
            window = 2.08 <= y < 3.75
            panel = [point(a, y, r), point(b, y, r), point(b, h, R), point(a, h, R)]
            if window:
                # Each pane sees a different slice of sky and ridge.
                light = tone * (0.57 + 0.39 * cos(a * 5) ** 2)
            else:
                light = tone
            if 1.89 <= y < 2.08 or not detail or h == 1.93:
                C = c
            if detail and h in (2.03, 2.08, 3.90):
                C = c
            face(panel, [linear(c, light)] * 2 + [linear(C, light)] * 2)
            if detail and y < 3.82:
                w = 0.005 if window else 0.003
                face(
                    [
                        point(a - w, y, r, 0.012),
                        point(a + w, y, r, 0.012),
                        point(a + w, h, R, 0.012),
                        point(a - w, h, R, 0.012),
                    ],
                    [linear(dark if window else steel)] * 4,
                )
                if y == 1.26:
                    # Runoff below the joint and a worn lower edge.
                    t = rng.uniform(0.031, 0.059)
                    face(
                        [
                            point(a + w, y, r, 0.005),
                            point(a + t, y, r, 0.005),
                            point(a + w, h, R, 0.005),
                        ],
                        [linear(c, k) for k in (0.68, 0.98, 0.84)],
                    )
        for y, r, c, top in [(1.04, 4.23, 0x425061, False), (3.96, 3.21, snow, True)]:
            ring = [(0, y, 2.05), point(a, y, r), point(b, y, r)]
            face(ring if top else ring[::-1], [linear(c)] * 3)

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    tint = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    tint.data.foreach_set("color", np.array(colors, dtype=np.float32).ravel())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00001)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    assert not mesh.validate() and all(p.area > 0.00001 for p in mesh.polygons)
    mesh.materials.append(paint)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    print(name, len(mesh.polygons), "triangles")


canopy("Canopy", True)
canopy("CanopyDistant", False)
bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).resolve().parents[1] / "public" / "cit-roc.glb"),
    export_animations=False,
    export_vertex_color="ACTIVE",
)
