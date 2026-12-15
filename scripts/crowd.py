"""Make the shared, vertex-coloured long-range crowd from the game GLBs.
Run after resort_models.py and pietro.py, with blender -b -P scripts/crowd.py.
"""

from pathlib import Path

import bmesh
import bpy
import numpy as np

root = Path(__file__).resolve().parents[1] / "public"
bpy.ops.wm.read_factory_settings(use_empty=True)
neutral = bpy.data.materials.new("Crowd")
portraits = ["pietro", "gioia", "matteo", "celine", "noemie", "kenji", "mara", "alessio", "lou", "nico"]
targets = dict.fromkeys(portraits, 170)
targets.update(
    shell=650, puffer=650, anorak=650, softboot=72, hardboot=72, ski=50, snowboard=86, freestyle=86
)

for asset, count in targets.items():
    bpy.ops.import_scene.gltf(filepath=str(root / (asset + ".glb")))
    label = asset.capitalize()
    if asset in portraits:
        bpy.data.objects.remove(bpy.data.objects[label + "Distant"], do_unlink=True)
        obj = bpy.data.objects[label]
        obj.shape_key_clear()
        for attr in list(obj.data.color_attributes):
            obj.data.color_attributes.remove(attr)
    else:
        obj = bpy.data.objects[label]
    bpy.context.view_layer.objects.active = obj
    data = obj.data
    data.validate()
    data.shade_smooth()
    if len(data.color_attributes):
        data.color_attributes.active_color_index = 0
        data.color_attributes.render_color_index = 0
    data.name = label
    image = bpy.data.images[label]
    w, h = image.size
    rgb = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(rgb)
    rgb = rgb.reshape(h, w, 4)
    # Sample each incident UV island into a single linear vertex colour.
    # Keep no texture, UV seams or skeleton on the exported instance.
    tint = np.zeros((len(data.vertices), 4))
    uv = data.uv_layers.active.data
    for i, loop in enumerate(data.loops):
        u, v = uv[i].uv
        tint[loop.vertex_index] += rgb[int(v * h) % h, int(u * w) % w]
    tint[:, :3] /= np.maximum(tint[:, 3:], 0.01)
    tint[:, 3] = 1
    colors = data.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="POINT")
    colors.data.foreach_set("color", tint.astype(np.float32).ravel())
    data.uv_layers.remove(data.uv_layers.active)

    # Long-range hats can occupy four pixels. Retain their full envelope
    # without spending most of the triangles on strands of hair or laces.
    bm = bmesh.new()
    bm.from_mesh(data)
    if asset in portraits or asset.endswith("boot"):
        bmesh.ops.delete(bm, geom=bm.faces[:], context="FACES_ONLY")
        bmesh.ops.delete(bm, geom=bm.edges[:], context="EDGES_FACES")
        bmesh.ops.convex_hull(bm, input=bm.verts[:])
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    else:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00002)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(data)
    bm.free()
    dec = obj.modifiers.new("Long range", "DECIMATE")
    dec.ratio = min(1, count / len(obj.data.polygons))
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    data = obj.data
    data.shade_smooth()
    if len(data.color_attributes):
        data.color_attributes.active_color_index = 0
        data.color_attributes.render_color_index = 0
    data.materials.clear()
    data.materials.append(neutral)
    print(label, len(data.polygons), flush=True)

bpy.ops.export_scene.gltf(
    filepath=str(root / "guests.glb"),
    export_format="GLB",
    export_animations=False,
    export_vertex_color="ACTIVE",
)
