"""Prepare the ticket-office portrait. Run in Blender with -- <private source.glb>.

Meshy uses a centred 1.9054-unit scan with a forward axis of -Y on import.
The game turns the head around the eye line. Keep the texture islands and
reserve the original density around the eyelids, lips and beard.
"""

import sys
from pathlib import Path

import bmesh
import bpy

source = Path(sys.argv[sys.argv.index("--") + 1])
output = Path(__file__).resolve().parents[1] / "public" / "pietro.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
(head,) = [o for o in bpy.context.scene.objects if o.type == "MESH"]
assert len(head.data.polygons) == 15000 and abs(head.dimensions.z - 1.9054) < 0.001
head.name = "Pietro"
head.data.name = "Portrait"

# Replace the original PBR set with one shared 1K painted albedo.
(albedo,) = [i for i in bpy.data.images if i.colorspace_settings.name == "sRGB"]
albedo.name = "Pietro"
albedo.scale(1024, 1024)
mat = bpy.data.materials.new("Winter light")
tree = mat.node_tree
shader = tree.nodes.get("Principled BSDF")
tex = tree.nodes.new("ShaderNodeTexImage")
tex.image = albedo
tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
shader.inputs["Roughness"].default_value = 0.76
head.data.materials.clear()
head.data.materials.append(mat)


def ramp(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def clean(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00001)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.00001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()


def reduce(obj, count, preserve=False):
    bpy.context.view_layer.objects.active = obj
    dec = obj.modifiers.new("Simplify", "DECIMATE")
    dec.ratio = count / len(obj.data.polygons)
    dec.use_collapse_triangulate = True
    if preserve:
        protect = obj.vertex_groups.new(name="Face")
        protect.add(
            [
                v.index
                for v in obj.data.vertices
                if v.co.y < -0.31 and -0.48 < v.co.z < 0.14 and abs(v.co.x) < 0.34
            ],
            1,
            "REPLACE",
        )
        dec.vertex_group = protect.name
        dec.vertex_group_factor = 30
        dec.invert_vertex_group = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    obj.vertex_groups.clear()
    mesh = obj.data
    mesh.shade_smooth()
    assert not mesh.validate() and len(mesh.materials) == 1
    print(obj.name, len(mesh.polygons), "faces", tuple(round(v, 4) for v in obj.dimensions))


clean(head.data)
distant = head.copy()
distant.data = head.data.copy()
distant.name = "PietroDistant"
distant.data.name = "Helmet"
bpy.context.collection.objects.link(distant)
reduce(distant, 1450)
reduce(head, 9500, True)

# Small triangles let the lids close without dragging the surrounding skin.
bm = bmesh.new()
bm.from_mesh(head.data)
for i in range(2):
    edges = []
    for e in bm.edges:
        x, y, z = (e.verts[0].co + e.verts[1].co) * 0.5
        if (
            y < -0.34
            and (
                (abs(z - 0.015) < 0.061 and abs(abs(x) - 0.179) < 0.11)
                or (abs(z + 0.36) < 0.051 and abs(x) < 0.169)
            )
            and e.calc_length() > 0.019
        ):
            edges.append(e)
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])


# Split three short contours along the smile. The dark lip seam can
# then widen without stretching the painted lower lip into the gap.
def arc(x):
    return 0.362 - 0.57 * x * x


for v in bm.verts:
    v.co.z += arc(v.co.x)
for z in (-0.006, 0, 0.006):
    faces = [
        p
        for p in bm.faces
        if any(abs(v.co.x) < 0.18 and v.co.y < -0.4 and abs(v.co.z) < 0.035 for v in p.verts)
    ]
    edges = {e for p in faces for e in p.edges}
    bmesh.ops.bisect_plane(
        bm,
        geom=faces + list(edges) + list({v for e in edges for v in e.verts}),
        plane_co=(0, 0, z),
        plane_no=(0, 0, 1),
        dist=0.00005,
    )
for v in bm.verts:
    v.co.z -= arc(v.co.x)
bmesh.ops.triangulate(bm, faces=bm.faces[:])
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.00001)
bm.to_mesh(head.data)
bm.free()
for obj in (head, distant):
    for v in obj.data.vertices:
        v.co *= 0.193
    obj.data.update()
    assert not obj.data.validate() and len(obj.data.uv_layers) == 1
    assert all(p.area > 0 for p in obj.data.polygons)

head.shape_key_add(name="Basis")
talk = head.shape_key_add(name="Speak")
blink = head.shape_key_add(name="Blink")
tones = head.data.color_attributes.new(name="Lip", type="BYTE_COLOR", domain="POINT")
for i, v in enumerate(head.data.vertices):
    x, depth, z = v.co / 0.193
    face = ramp(-0.29, -0.425, depth)
    jaw = ramp(-0.316, -0.397, z) * ramp(-0.84, -0.62, z) * ramp(0.37, 0.1, abs(x)) * face
    seam = z + 0.362 - 0.57 * x * x
    lip = ramp(0.16, 0.062, abs(x)) * face
    inside = lip * ramp(0.007, 0.005, abs(seam))
    tones.data[i].color = (1 - 0.93 * inside, 1 - 0.975 * inside, 1 - 0.97 * inside, 1)
    talk.data[i].co.z -= 0.005 * jaw + 0.004 * lip * ramp(0.008, -0.008, seam) * ramp(
        -0.16, -0.025, seam
    )
    talk.data[i].co.y += 0.0025 * jaw + 0.001 * inside
    eye = abs(x) - 0.178
    lid = face * ramp(0.125, 0.061, abs(eye)) * ramp(0.073, 0.029, abs(z - 0.018))
    blink.data[i].co.z -= 0.193 * (z - 0.003 + eye * 0.03) * lid * 0.97
    blink.data[i].co.y -= 0.002 * lid
talk.value = blink.value = 0
print("Exporting", len(head.data.polygons), "near triangles")
bpy.ops.export_scene.gltf(
    filepath=str(output),
    export_format="GLB",
    export_animations=False,
    export_vertex_color="ACTIVE",
    export_image_format="JPEG",
    export_jpeg_quality=89,
    export_try_sparse_sk=True,
    export_morph_normal=False,
)
