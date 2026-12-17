"""Fit original models to the game's street pivots with Blender 5.3.

blender -b -t 6 --python-exit-code 1 -P scripts/towns/street_models.py -- SOURCE [names ...]
Raw work stays in SOURCE/<name>/source.glb. No credentials are needed.
"""

import sys
from math import pi
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
source = Path(args[0]).resolve()
out = Path(__file__).resolve().parents[2] / "public" / "towns"
out.mkdir(parents=True, exist_ok=True)

# Metres xyz in game axes, target triangles close and distant, albedo size.
# -Y in Blender is +Z in Three. Vehicles arrive nose left.
specs = {
    "panchina": ((1.84, 0.915, 0.69), 4100, 540, 512, 0),
    "bidone": ((0.51, 1.09, 0.51), 2200, 310, 384, 0),
    "citycar": ((1.72, 1.59, 3.72), 9100, 1280, 768, pi / 2),
    "navetta": ((2.15, 2.09, 5.18), 8450, 1250, 768, pi / 2),
    "portasci": ((1.49, 1.745, 0.72), 6500, 750, 640, 0),
    "terrazza": ((1.98, 0.94, 0.98), 6900, 720, 640, 0),
    "vasca": ((0.925, 0.573, 0.925), 1850, 380, 512, 0),
    "familiare": ((1.89, 1.94, 4.61), 8850, 1150, 768, pi / 2),
    "gianni": ((0.662, 1.78, 0.385), 13700, 1570, 1024, 0),
    "marta": ((0.602, 1.68, 0.347), 13850, 1620, 1024, 0),
    "guida": ((0.543, 1.82, 0.438), 13400, 1530, 1024, 0),
    "pulmino": ((2.32, 2.84, 7.68), 11200, 1370, 896, pi / 2),
}


def bounds(ob):
    return [Vector(fn(v.co[i] for v in ob.data.vertices) for i in range(3)) for fn in (min, max)]


def align(o, w, h, d):
    lo, hi = bounds(o)
    scale = Vector((w, d, h))
    for v in o.data.vertices:
        for i in range(3):
            v.co[i] = ((v.co[i] - lo[i]) / (hi[i] - lo[i]) - (0 if i == 2 else 0.5)) * scale[i]
        # Put every foot on the same tangent plane, without slicing tyres.
        if v.co.z < 0.027:
            v.co.z = max(0, (v.co.z - 0.016) * 0.027 / 0.011)
    o.data.update()


def settle_feet(mesh):
    # A low-detail collapse can shorten a tyre or remove a bench foot.
    # Give the four corner contact patches the same resting plane.
    for x in [-1, 1]:
        for y in [-1, 1]:
            support = [v for v in mesh.vertices if x * v.co.x > 0 and y * v.co.y > 0]
            gap = min(v.co.z for v in support)
            if gap < 0.0001:
                continue
            assert gap < 0.16
            for v in support:
                v.co.z -= gap * max(0, 1 - (v.co.z - gap) / 0.18)
    mesh.update()


def simplify(obj, count):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00007)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.00003)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.polygons) > count:
        bpy.context.view_layer.objects.active = obj
        dec = obj.modifiers.new("Collapse", "DECIMATE")
        dec.ratio = count / len(mesh.polygons)
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)
    mesh.shade_smooth()
    # Preserve the crisp slat and tyre edges while smoothing curved castings.
    mesh.set_sharp_from_angle(angle=1.06)
    mesh.update()
    mesh.validate(verbose=True)
    assert not mesh.validate() and len(mesh.uv_layers) == 1


def textures(mat, size, name):
    mat.name = name
    for node in mat.node_tree.nodes:
        if node.type == "NORMAL_MAP":
            node.inputs["Strength"].default_value = 0.62
        if node.type != "TEX_IMAGE":
            continue
        image = node.image
        destinations = [l.to_node.type for l in node.outputs["Color"].links]
        if image.colorspace_settings.name == "sRGB":
            target = size
            image.name = name + "_paint"
        elif "NORMAL_MAP" in destinations:
            target = size // 2
            image.name = name + "_grain"
        else:
            target = size // 4
            image.name = name + "_finish"
        image.scale(target, target)


def convert(key):
    dims, close, far, texels, angle = specs[key]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source / key / "source.glb"))
    (obj,) = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    obj.data.transform(Matrix.Rotation(angle, 4, "Z") @ obj.matrix_world)
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.name = obj.data.name = "Street"
    textures(obj.active_material, texels, key)
    if key == "vasca":
        # The original plant is a dense lump. Keep the stone bowl and
        # seat a separately modelled, wind-swept spruce in the opening.
        align(obj, 0.925, 1.09, 0.925)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.bisect_plane(
            bm,
            geom=[*bm.verts, *bm.edges, *bm.faces],
            dist=0.00001,
            plane_co=(0, 0, 0.573),
            plane_no=(0, 0, 1),
            clear_outer=True,
        )
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    simplify(obj, close)
    align(obj, *dims)
    distant = obj.copy()
    distant.data = obj.data.copy()
    distant.name = distant.data.name = "District"
    bpy.context.collection.objects.link(distant)
    simplify(distant, far)
    align(distant, *dims)
    if key in ("panchina", "citycar", "navetta", "pulmino", "familiare"):
        settle_feet(distant.data)
    for part in [obj, distant]:
        print("Fitted", key, part.name, len(part.data.polygons), *bounds(part), flush=True)
        part.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / (key + ".glb")),
        export_format="GLB",
        use_selection=True,
        export_extras=False,
        export_animations=False,
        export_vertex_color="NONE",
        export_image_format="JPEG",
        export_jpeg_quality=88,
        export_yup=True,
    )


for name in args[1:] or specs:
    convert(name)
