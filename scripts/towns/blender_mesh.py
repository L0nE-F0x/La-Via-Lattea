"""Blender workshop for reusable street joinery and measured landmarks.

Model coordinates are in metres. X along a wall, Y upwards, +Z towards
the pavement. Export one mesh per reusable piece with physical texture
coordinates, a finish channel and baked linear vertex colour. Three binds
the common CC0 material scans, glass probes, lighting and snow at runtime.
"""

from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parents[2] / "public" / "towns"

OAK, BOARDS, STONE, STUCCO, IRON, GLASS, SNOW, BRASS, CLOTH, SLATE = range(10)
walnut = (OAK, 0x633B28)
wood = (OAK, 0x9B5830)
pine = (OAK, 0xCB8950)
brown = (BOARDS, 0x925230)
dark = (IRON, 0x29272A)
steel = (IRON, 0x64727A)
silver = (IRON, 0xAAB0B1)
tin = (IRON, 0x505861)
white = (STUCCO, 0xEDE9DD)
brass = (BRASS, 0xD4A05C)
rock = (STONE, 0xA39583)
snow = (SNOW, 0xF3F8FF)
glass = (GLASS, 0x2E4152)
slate = (SLATE, 0x545861)
black = (STUCCO, 0x221E1B)


def linear(hexcode):
    def value(i):
        v = ((hexcode >> i) & 255) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    return [value(i) for i in (16, 8, 0)]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def export(filename, quiet=False, folder=OUT):
    folder.mkdir(exist_ok=True, parents=True)
    bpy.ops.export_scene.gltf(
        filepath=str(folder / (filename + ".glb")),
        export_format="GLB",
        export_extras=False,
        export_animations=False,
        export_yup=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_cameras=False,
        export_lights=False,
    )


class Part:
    def __init__(self, name):
        self.name = name
        self.v = []
        self.faces = []
        self.colours = []
        self.uv = []
        self.surfaces = []
        self.matrix = Matrix.Identity(4)

    def at(self, x=0, y=0, z=0, yaw=0, tilt=0, roll=0):
        self.matrix = (
            Matrix.Translation(Vector((x, y, z)))
            @ Matrix.Rotation(yaw, 4, "Y")
            @ Matrix.Rotation(roll, 4, "Z")
            @ Matrix.Rotation(tilt, 4, "X")
        )
        return self

    def polygon(self, finish, vertices, uv=None, shade=1.0):
        points = [Vector(p) for p in vertices]
        axis = (points[1] - points[0]).cross(points[2] - points[0])
        if axis.length < 1e-9:
            return
        if uv is None:
            # Project in metres onto the dominant plane. Long grain follows
            # the longer dimension of each frame rail, even on chamfer faces.
            normal = max(range(3), key=lambda i: abs(axis[i]))
            axes = [i for i in range(3) if i != normal]
            if finish[0] == OAK:
                axes.sort(key=lambda i: max(p[i] for p in points) - min(p[i] for p in points), reverse=True)
            offset = (len(self.faces) * 0.218321) % 1.434 if finish[0] == OAK else 0
            uv = [(p[axes[0]] + offset, p[axes[1]] + offset * 0.5) for p in points]
        i = len(self.v)
        color = linear(finish[1])
        emit = finish[2] if len(finish) > 2 else 0
        for p, (u, v) in zip(points, uv):
            x, y, z = self.matrix @ p
            self.v.append((x, -z, y))
            self.colours.append((*[min(1, c * shade) for c in color], 1))
            self.uv.append((u, 1 - v))
            self.surfaces.append(((finish[0] + 0.5) / 16, 1 - emit))
        self.faces.append(list(range(i, len(self.v))))

    def rings(self, finish, levels, close=True):
        for j in range(len(levels) - 1):
            lower, upper = levels[j], levels[j + 1]
            for i in range(len(lower)):
                k = (i + 1) % len(lower)
                self.polygon(finish, [lower[i], lower[k], upper[k], upper[i]])
        if close:
            self.polygon(finish, list(reversed(levels[0])))
            self.polygon(finish, levels[-1])

    def box(self, finish, x, y, z, w, h, d, bevel=0):
        # The chamfer follows the longest face. On a facade its front rim
        # catches light even when the wall is in shade.
        a, b, c = w * 0.5, h * 0.5, d * 0.5
        if min(a, b, c) <= 0:
            raise ValueError((self.name, w, h, d))
        r = min(bevel, a * 0.7, b * 0.7, c * 0.75)

        def section(width, height, q):
            return [(x + i * width, y + j * height, z + q) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]

        front = section(a - r, b - r, c)
        sides = [section(a, b, -c)]
        if r:
            sides.append(section(a, b, c - r))
        self.rings(finish, [*sides, front])

    def extrude_x(self, finish, left, right, yz):
        # Vertices run counterclockwise around the right (+X) cap.
        if sum(a * d - b * c for (a, b), (c, d) in zip(yz, yz[1:] + yz[:1])) < 0:
            yz = list(reversed(yz))
        self.rings(finish, [[(x, y, z) for y, z in yz] for x in (left, right)])

    def rod(self, finish, a, b, radius, end=None, count=8, capped=True):
        axis = (Vector(b) - Vector(a)).normalized()
        radial = axis.cross(Vector((0, 1, 0) if abs(axis.y) < 0.95 else (1, 0, 0))).normalized()
        up = axis.cross(radial)

        def point(o, r, i):
            angle = i * 2 * pi / count
            return Vector(o) + (radial * cos(angle) + up * sin(angle)) * r

        self.rings(
            finish,
            [
                [point(o, r, i) for i in range(count)]
                for o, r in [(a, radius), (b, radius if end is None else end)]
            ],
            capped,
        )

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.v, [], self.faces)
        mesh.validate()
        mesh.update()
        assert not mesh.validate()
        layer = mesh.uv_layers.new(name="Grain")
        surface = mesh.uv_layers.new(name="Finish")
        tint = mesh.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="POINT")
        # Adding an attribute may move existing data blocks.
        layer = mesh.uv_layers["Grain"]
        surface = mesh.uv_layers["Finish"]
        layer.data.foreach_set("uv", [k for loop in mesh.loops for k in self.uv[loop.vertex_index]])
        surface.data.foreach_set("uv", [k for loop in mesh.loops for k in self.surfaces[loop.vertex_index]])
        tint.data.foreach_set("color", [k for row in self.colours for k in row])
        mesh.color_attributes.active_color_index = 0
        mesh.uv_layers.active_index = 0
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.get("Alpine") or bpy.data.materials.new("Alpine")
        mesh.materials.append(mat)
        mesh.calc_loop_triangles()
        print("Blender", self.name, len(mesh.loop_triangles), "triangles", flush=True)
        return obj
