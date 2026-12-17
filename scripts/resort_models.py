"""Fit the licensed winter models to the game's pivots. Blender 5.3.

blender -b -t 6 -P scripts/resort_models.py -- SOURCE_DIRECTORY [asset ...]
Each input is SOURCE_DIRECTORY/asset/source.glb. Sources stay outside the repo.
The reviewed scans use Blender +Z up, -Y forward. Export Y up, +Z forward.
"""

import sys
from math import atan2, cos, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
source = Path(args[0]).resolve()
out = Path(__file__).resolve().parents[1] / "public"

# Targets in triangles, texels and roughness. Share one albedo per model.
specs = {
    "boulder-granite": (1800, 1024, 0.87),
    "boulder-slab": (1500, 1024, 0.86),
    "car": (19200, 1536, 0.32),
    "snowboard": (1700, 1024, 0.39),
    "freestyle": (1380, 768, 0.43),
    "softboot": (1760, 640, 0.69),
    "hardboot": (1840, 640, 0.43),
    "ski": (860, 768, 0.38),
    "spruce": (2750, 768, 0.86),
    "fir": (2600, 768, 0.86),
    # Leave room in the close tree for the fine sprays in larch_models.py.
    "larch-golden": (1780, 768, 0.84),
    "larch-bare": (1580, 768, 0.88),
    "chalet": (6300, 1024, 0.84),
    "lodge": (7200, 1024, 0.84),
    "hotel": (7400, 1024, 0.82),
    "cabin": (5800, 1024, 0.83),
}


def ramp(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bounds(obj):
    coords = [v.co for v in obj.data.vertices]
    return [Vector(f(c[i] for c in coords) for i in range(3)) for f in (min, max)]


def trim(obj, planes):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for origin, normal in planes:
        bmesh.ops.bisect_plane(
            bm,
            geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
            plane_co=origin,
            plane_no=normal,
            dist=0.00001,
            clear_outer=True,
        )
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00001)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.00001)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()


def simplify(obj, count):
    bpy.context.view_layer.objects.active = obj
    if count < len(obj.data.polygons):
        dec = obj.modifiers.new("Simplify", "DECIMATE")
        dec.ratio = count / len(obj.data.polygons)
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)
    obj.data.shade_smooth()


# Eyes and lip seam measured on the source in 600-pixel orthographic views.
# Replace the scan's bounding-box pivot with the rig's eye-line pivot.
counter_faces = {
    "celine-knit": (270, 399, .178),
    "kenji-knit": (292, 414, .189),
    "dario": (262, 394, .176),
    "lucia": (272, 399, .179),
}
portraits = {
    **counter_faces,
    "gioia": (278, 401, 0.182),
    "nico": (279, 403, 0.183),
    "celine": (287, 406, 0.179),
    "kenji": (291, 409, 0.180),
    "mara": (294, 411, 0.189),
    "alessio": (271, 421, 0.178),
    "lou": (275, 422, 0.177),
    "matteo": (268, 392, 0.182),
    "noemie": (285, 401, 0.180),
}
for name in portraits:
    specs[name] = (5600, 768, 0.74)


def face(obj, key):
    eye, mouth, scale = portraits[key]
    lip_height = (eye - mouth) * scale / 300
    top = (300 - eye) / 300
    for v in obj.data.vertices:
        v.co.z -= top
        v.co *= scale
    far = obj.copy()
    far.name = obj.name + "Distant"
    far.data = obj.data.copy()
    bpy.context.collection.objects.link(far)
    # Merge sub-millimetre hair and strap seams before collapsing edges.
    # Otherwise decimation preserves those tiny details at the expense
    # of the helmet or crown. These two silhouettes need a larger budget.
    detailed = key in ("mara", "kenji")
    if detailed:
        bm = bmesh.new()
        bm.from_mesh(far.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0012)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.00004)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # Avoid smoothing across the two sides of a deep fissure.
        bm.normal_update()
        for edge in bm.edges:
            if edge.is_manifold and edge.calc_face_angle() > 1.15:
                edge.smooth = False
        bm.to_mesh(far.data)
        bm.free()
        far.data.validate()
    simplify(far, 2530 if detailed else 925)
    far.data.validate()
    simplify(obj, specs[key][0])

    # Follow the smile with three contour cuts so the painted line between
    # the lips can open into a shadow without stretching the lower lip.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for _ in range(2):
        edges = []
        for e in bm.edges:
            x, y, z = (e.verts[0].co + e.verts[1].co) * 0.5
            if (
                y < -0.055
                and (
                    (abs(z) < 0.014 and abs(abs(x) - 0.035) < 0.023)
                    or (abs(z - lip_height) < 0.013 and abs(x) < 0.038)
                )
                and e.calc_length() > 0.004
            ):
                edges.append(e)
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])

    def lip(x):
        return lip_height + 3.2 * x * x

    for v in bm.verts:
        v.co.z -= lip(v.co.x)
    for z in (-0.001, 0, 0.001):
        faces = [
            p
            for p in bm.faces
            if any(abs(v.co.x) < 0.037 and v.co.y < -0.057 and abs(v.co.z) < 0.006 for v in p.verts)
        ]
        edges = {e for p in faces for e in p.edges}
        bmesh.ops.bisect_plane(
            bm,
            geom=faces + list(edges) + list({v for e in edges for v in e.verts}),
            plane_co=(0, 0, z),
            plane_no=(0, 0, 1),
            dist=0.00001,
        )
    for v in bm.verts:
        v.co.z += lip(v.co.x)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.000003)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate()
    obj.shape_key_add(name="Basis")
    talk = obj.shape_key_add(name="Speak")
    blink = obj.shape_key_add(name="Blink")
    tones = obj.data.color_attributes.new(name="Lip", type="BYTE_COLOR", domain="POINT")
    for i, v in enumerate(obj.data.vertices):
        x, y, z = v.co
        front = ramp(-0.047, -0.081, y)
        jaw = (
            ramp(0.012, -0.011, z - lip_height)
            * ramp(-0.16, -0.11, z)
            * ramp(0.073, 0.019, abs(x))
            * front
        )
        seam = z - lip(x)
        lips = ramp(0.03, 0.012, abs(x)) * front
        inside = lips * ramp(0.0011, 0.0006, abs(seam))
        tones.data[i].color = (1 - 0.91 * inside, 1 - 0.97 * inside, 1 - 0.96 * inside, 1)
        talk.data[i].co.z -= 0.005 * jaw + 0.0045 * lips * ramp(0.0013, -0.0013, seam) * ramp(
            -0.029, -0.005, seam
        )
        talk.data[i].co.y += 0.0025 * jaw + 0.001 * inside
        lid = front * ramp(0.024, 0.012, abs(abs(x) - 0.034)) * ramp(0.014, 0.006, abs(z))
        if key in ("alessio", "lou"):
            lid = 0
        blink.data[i].co.z -= (z + 0.001) * lid * 0.98
        blink.data[i].co.y -= 0.002 * lid
    talk.value = blink.value = 0


# Calibrated cuffs, trouser hem, ankle spread, sleeve centreline and
# sagittal offsets for the four T poses. Metres in the source space.
suits = {
    "shell": (0.741, -0.804, 0.225, 0.534, 0.527, 0.033, 0.052),
    "puffer": (0.723, -0.81, 0.203, 0.545, 0.526, 0.015, 0.045),
    "anorak": (0.751, -0.828, 0.231, 0.524, 0.515, -0.018, 0.012),
    "rider": (0.745, -0.815, 0.229, 0.548, 0.484, 0.005, 0.04),
}
for name in suits:
    specs[name] = (14500 if name == "rider" else 9200, 1536 if name == "rider" else 1024, 0.78)


def suit(obj, key):
    cuff, hem, feet, shoulder, wrist, body_depth, sleeve_depth = suits[key]
    # Keep the game's hands and shoes, since these are the IK end points
    # for the deck, reader and poles. Keep the padded hood behind the neck.
    for v in obj.data.vertices:
        if v.co.z > 0.45:
            v.co.z -= 0.092 * ramp(0.056, 0.115, v.co.y)
    trim(
        obj,
        [
            ((0, 0, 0.688), (0, 0, 1)),
            ((0, 0, hem), (0, 0, -1)),
            ((cuff, 0, 0), (1, 0, 0)),
            ((-cuff, 0, 0), (-1, 0, 0)),
        ],
    )
    simplify(obj, specs[key][0])
    for v in obj.data.vertices:
        x, y, z = v.co
        if z > 0.45:
            z += 0.092 * ramp(0.056, 0.115, y)
        s = -1 if x < 0 else 1
        arm = ramp(0.18, 0.30, abs(x)) * ramp(0.27, 0.41, z)
        leg = ramp(-0.012, -0.14, z)
        # Widen at joints, keep the knee and boot centre on the same plumb
        # line. Capture the jacket's slight asymmetry and fabric tension.
        u = (abs(x) - 0.183) / (cuff - 0.183)
        t = min(1, max(0, z / hem))
        base_x = x * 0.925 - s * (feet * 0.925 - 0.099) * t * leg * ramp(0.0, 0.102, abs(x))
        base_y = (y - body_depth) * 0.95
        base_z = 0.888 + (0.461 * z / shoulder if z >= 0 else -0.754 * t)
        v.co.x = base_x * (1 - arm) + s * (0.183 + 0.611 * u) * arm
        v.co.y = base_y * (1 - arm) + (y - sleeve_depth) * arm
        v.co.z = base_z * (1 - arm) + (1.349 + z - shoulder - (wrist - shoulder) * u) * arm
    obj.data.update()


# Width, depth, height in metres, triangle limit, base colour texels.
# Tow carriages and packs rotate around their centre. Furniture stands on
# the floor and the upright mitten will rotate around a wrist inside its cuff.
alpine = {
    "summit-pack": (.318, .177, .475, 4700, 1024),
    "patrol-mitt": (.144, .093, .225, 1500, 512),
    "tow-reel": (.40, .23, .32, 1150, 512),
    "red-stake": (.115, .115, 2.56, 312, 512),
    "gneiss": (2.05, 1.89, 1.58, 2200, 1024),
    "quartzite": (2.09, 1.88, 1.49, 2040, 1024),
    "peccio": (4.6, 4.6, 12, 4800, 1024),
    "cembra": (5.3, 5.3, 12, 4500, 1024),
    # The alternate larch now has its own Blender build in towns/larice.py.
    "barista": (.935, .795, .618, 7100, 1024),
    "cappuccino": (.211, .211, .111, 1800, 512),
    "forno": (.464, .335, .264, 3600, 768),
    "polenta": (.332, .264, .202, 2400, 512),
    "edelweiss": (.263, .26, .415, 3600, 512),
    "fonduta": (.446, .305, .112, 4200, 768),
    "velluto": (.99, .957, .947, 5200, 1024),
    "cervo": (.331, .331, .483, 2400, 512),
    "legna": (.545, .385, .493, 3800, 768),
    "scarpone": (.157, .334, .367, 3700, 768),
    "casco": (.256, .302, .24, 3400, 768),
    "cantina": (.641, .137, .427, 1900, 768),
    "cornetti": (.495, .26, .151, 3300, 768),
    "cairn": (2.08, 1.91, 1.48, 1970, 1024),
    "camp-sack": (.31, .165, .56, 3300, 768),
    "mugo": (1.56, 1.39, .92, 1600, 768),
    "campana": (.195, .16, .338, 2800, 512),
    "lanterna": (.285, .27, .57, 1400, 768),
    "abete": (.76, .76, 1.38, 2600, 768),
    "festone": (2.5, .20, .48, 2300, 768),
    "rosone": (.87, .12, .87, 1500, 768),
    "scuro": (.54, .085, 1.42, 660, 768),
    "fioriera": (1.58, .48, .61, 2700, 1024),
}
for name, (*_, triangles, pixels) in alpine.items():
    specs[name] = (triangles, pixels, .68)


def alpine_fit(obj, key):
    w, d, h, limit, _ = alpine[key]
    rock = key in ("gneiss", "quartzite", "cairn")
    tree = key in ("cembra", "peccio")
    if not rock:
        simplify(obj, limit)
    low, high = bounds(obj)
    size = high - low
    pivot = (low + high) / 2
    if key not in ("summit-pack", "tow-reel"):
        pivot.z = low.z
    if tree:
        foot = [v.co for v in obj.data.vertices if v.co.z < low.z + .017 * size.z]
        for i in (0, 1):
            pivot[i] = sum(v[i] for v in foot) / len(foot)
    if key == "scarpone":
        w, d = d, w
    for v in obj.data.vertices:
        x, y, z = v.co - pivot
        x, y, z = x * w / size.x, y * d / size.y, z * h / size.z
        if rock:
            z -= h - .98
        if key in ("tow-reel", "scarpone"):
            x, y = -y, x
        if key == "patrol-mitt":
            # Roll the outer panel away from the body, curl the fingers
            # towards the palm and tuck the projecting thumb into the grip.
            along = z - .052
            thumb = ramp(.01, .048, x)
            curl = .021 * ramp(.094, .171, along) + .039 * thumb
            x, y, z = -y - curl, -.026 - x + .014 * thumb, -along
        if key == "camp-sack":
            # Lay the harness against the snow under the foam pad, with
            # the flatter middle section compressed by the sitter.
            seat = z - .28
            x, y, z = seat, -x, (.0825 - y) * (.91 + .09 * ramp(.07, .21, abs(seat)))
        if key == "summit-pack":
            # Slight concavity where the harness wraps around the parka.
            y += .032 * (x / (.5 * w)) ** 2
        v.co = x, y, z
    if rock:
        outcrop(obj, key, limit)
    elif not tree:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.normal_update()
        for edge in bm.edges:
            if edge.is_manifold and edge.calc_face_angle() > 1.22:
                edge.smooth = False
        bm.to_mesh(obj.data)
        bm.free()


def fit(obj, key):
    lo, hi = bounds(obj)
    size = hi - lo
    center = (hi + lo) * 0.5
    if key.startswith("larch-"):
        # The trunk, not the centre of the widest boughs, is the pivot.
        base = [v.co for v in obj.data.vertices if v.co.z < lo.z + 0.032 * size.z]
        for axis in (0, 1):
            center[axis] = (min(v[axis] for v in base) + max(v[axis] for v in base)) / 2
        s = 12 / size.z
        crown = max((v.co - center).xy.length for v in obj.data.vertices)
        width = min(s, 2.75 / crown)
        for v in obj.data.vertices:
            x, y, z = v.co - center
            h = z * s + 6
            radius = max(0.00001, (x*x+y*y)**0.5)
            scale = min(width, (0.249 + 3.1 * ramp(0.96, 1.7, h)) / radius)
            v.co = (x * scale, y * scale, h)
        return
    if key in ("chalet", "lodge", "hotel", "cabin"):
        # The surveyed collision boundary follows the wall at street
        # level. Keep the snow cornice and balconies outside that box.
        base = [v.co for v in obj.data.vertices if v.co.z < lo.z + 0.072 * size.z]
        for axis in range(2):
            lower = min(v[axis] for v in base)
            upper = max(v[axis] for v in base)
            center[axis] = (lower + upper) * 0.5
            size[axis] = upper - lower
    for v in obj.data.vertices:
        x, y, z = v.co - center
        if key == "car":
            # The scan faces -X. Match the wheelbase of the contact shadow.
            v.co = (-y * 2.34, x * 4.4 / size.x, (z + size.z / 2) * 2.32)
        elif key in ("spruce", "fir"):
            s = 12 / size.z
            v.co = (x * s * 1.12, y * s * 1.12, (z + size.z / 2) * s)
        elif key in ("chalet", "lodge", "hotel", "cabin"):
            # Scale the ground floor to a unit footprint, preserving eaves.
            height = z / size.z + 0.5
            depth = -y / size.y
            # Align masonry to the basement instead of the front step.
            # Keep the recessed joinery clear of the interactive double doors.
            wall = {"chalet": 0.447, "lodge": 0.311, "hotel": 0.495, "cabin": 0.481}[key]
            wall_depth = (min(depth, wall) + 0.5) / (wall + 0.5) - 0.5
            joinery = max(0, depth - wall)
            setback = min(1, 0.017 / (0.5 - wall))
            canopy = ramp(0.203, 0.29, height)
            v.co = (x / size.x, -wall_depth - joinery * (setback + canopy * (0.68 - setback)), height)
        elif key in ("softboot", "hardboot"):
            height = 0.311 if key == "hardboot" else 0.296
            v.co = (-y * 0.15 / size.y, x * 0.336 / size.x - 0.051, (z / size.z + 0.5) * height)
        elif key in ("snowboard", "freestyle"):
            # A raised mountain illustration on the scan must sit flat
            # under the bindings. Keep the sidecut and add twin kick.
            f = 2 * z / size.z
            base = (-0.041, -0.017) if key == "snowboard" else (-0.012, 0.011)
            h = 0.011 + 0.025 * ramp(*base, -y) + 0.109 * (max(0, abs(f) - 0.71) / 0.29) ** 2
            v.co = (-x * 0.307 / size.x, -f * 0.846, h)
        elif key == "ski":
            f = 2 * z / size.z
            h = (
                0.006
                + 0.03 * ramp(-0.013, 0.006, -y)
                + 0.089 * (max(0, f - 0.84) / 0.16) ** 2
                + 0.009 * (max(0, -f - 0.92) / 0.08) ** 2
            )
            v.co = (-x * 0.89, -f * 0.80, h)
    obj.data.update()


def outcrop(obj, key, count):
    # Align the low ledge with the second contact at (+.61, -.41) in
    # woods.js. Match the original 0.98 m cap, leaving enough below
    # the local snow plane to seat the exposed face on steep terrain.
    angle = atan2(0.41, 0.61)
    for v in obj.data.vertices:
        x, y, z = v.co
        if key == "boulder-slab":
            x, y, z = (0.11 - x) * 1.04, -y, (z + 0.154) * 1.74
        elif key == "boulder-granite":
            x, y, z = (x + 0.08) * 1.01, y * 1.23, (z + 0.32) * 0.895
        v.co = (x * cos(angle) - y * sin(angle), x * sin(angle) + y * cos(angle), z)
    obj.name = obj.data.name = "Outcrop"
    far = obj.copy()
    far.name = "OutcropDistant"
    far.data = obj.data.copy()
    bpy.context.collection.objects.link(far)
    for lod, limit in ((obj, count), (far, 298)):
        simplify(lod, limit)
        bm = bmesh.new()
        bm.from_mesh(lod.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # Avoid smoothing across the two sides of a deep fissure.
        bm.normal_update()
        for edge in bm.edges:
            if edge.is_manifold and edge.calc_face_angle() > 1.15:
                edge.smooth = False
        bm.to_mesh(lod.data)
        bm.free()
        lod.data.update()


def convert(key):
    count, pixels, roughness = specs[key]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source / key / "source.glb"))
    (obj,) = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    obj.name = obj.data.name = key.capitalize()
    (albedo,) = [i for i in bpy.data.images if i.colorspace_settings.name == "sRGB"]
    albedo.name = obj.name
    albedo.scale(pixels, pixels)
    mat = bpy.data.materials.new(obj.name)
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = albedo
    tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    trim(obj, [])
    if key.startswith("boulder-"):
        outcrop(obj, key, count)
    elif key in alpine:
        alpine_fit(obj, key)
    elif key in portraits:
        face(obj, key)
    elif key in suits:
        suit(obj, key)
    else:
        simplify(obj, count)
        fit(obj, key)
    obj.data.update()
    obj.data.validate(verbose=True)
    assert not obj.data.validate() and len(obj.data.uv_layers) == 1
    print("Fitted", key, len(obj.data.polygons), *bounds(obj), flush=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / (key + ".glb")),
        export_format="GLB",
        export_animations=False,
        export_vertex_color="ACTIVE",
        export_image_format="JPEG",
        export_jpeg_quality=87,
        export_try_sparse_sk=True,
        export_morph_normal=False,
    )


for asset in args[1:] or [key for key in specs if key not in counter_faces and key not in alpine and not key.startswith(("boulder-", "larch-"))]:
    convert(asset)
