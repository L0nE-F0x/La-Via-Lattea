"""Reusable Blender joinery for landmarks fitted to a single survey parcel.

Plans use the survey X,Z in metres. Heights are relative to the middle of
the actual terrain under the polygon. Keep the base at the fitted foot so
the part and the fallback shell have identical contact with the mountain.
"""

import json
from math import atan2, cos, dist, sin
from pathlib import Path
import sys
import bpy

from blender_mesh import Part, GLASS, STUCCO, dark, brass, rock, snow, tin, export, reset


def workshop(builders):
    folder = Path(sys.argv[sys.argv.index('--') + 1])
    for key, site in json.loads((folder / 'sites.json').read_text()).items():
        reset()
        for close in [True, False]:
            b = House(site, close)
            builders[key](b)
            b.finish()
        export(key, folder=folder)


def lettering(p, label, x, y, z, width, height, material, vertical=False):
    """Plain lettering from Blender's built-in font on the current face.

    Keep the measured wall and signboard independent of font metrics.
    No decal downloads, copies of shop logos or font files in the game.
    """
    if not p.close or not label:
        return
    if vertical:
        step = height / len(label)
        for i, ch in enumerate(label):
            lettering(p, ch, x, y + (len(label) / 2 - i - 0.5) * step, z, width, step * 0.87, material)
        return
    curve = bpy.data.curves.new('Lettering', 'FONT')
    curve.body = label
    curve.resolution_u = 3
    curve.fill_mode = 'FRONT'
    obj = bpy.data.objects.new('Type', curve)
    bpy.context.collection.objects.link(obj)
    view = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = view.to_mesh()
    try:
        if not mesh.vertices:
            return
        mesh.calc_loop_triangles()
        coords = [v.co for v in mesh.vertices]
        l, r = min(v.x for v in coords), max(v.x for v in coords)
        b, t = min(v.y for v in coords), max(v.y for v in coords)
        scale = min(height / (t - b), width / (r - l))
        pts = [(x + (v.x - (l + r) / 2) * scale, y + (v.y - (b + t) / 2) * scale, z) for v in coords]
        for tri in mesh.loop_triangles:
            if tri.normal.z > 0.5:
                p.polygon(material, [pts[i] for i in tri.vertices])
    finally:
        view.to_mesh_clear()
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(curve)


def along(a, b, f=0.5):
    return a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f


def smooth(plan, cut=1.8, steps=4, closed=False):
    """Tangent returns where a continuous rail bends around a wall."""
    result = []
    for i, v in enumerate(plan):
        if not closed and i in (0, len(plan) - 1):
            result.append(v)
            continue
        a, b = plan[i - 1], plan[(i + 1) % len(plan)]
        start = along(v, a, min(0.48, cut / dist(a, v)))
        end = along(v, b, min(0.48, cut / dist(b, v)))
        for n in range(steps + 1):
            t = n / steps
            result.append(along(along(start, v, t), along(v, end, t), t))
    return result


def pairs(plan, closed=False):
    return zip(plan, plan[1:] + (plan[:1] if closed else []))


def direction(a, b):
    return atan2(a[1] - b[1], b[0] - a[0])


def offset(path, out, closed=False):
    normals = [(sin(direction(a, b)), cos(direction(a, b))) for a, b in pairs(path, closed)]
    pts = []
    for i, (x, z) in enumerate(path):
        a = normals[i - 1] if i or closed else normals[0]
        b = normals[i] if i < len(normals) else normals[-1]
        d = out / max(0.55, 1 + a[0] * b[0] + a[1] * b[1])
        pts.append((x + (a[0] + b[0]) * d, z + (a[1] + b[1]) * d))
    return pts


def orient(plan):
    return plan if sum(x * v - z * u for (x, z), (u, v) in pairs(plan, True)) < 0 else plan[::-1]


def arc(x, z, radius, start, end, n):
    return [
        (x + radius * sin(start + (end - start) * i / n), z + radius * cos(start + (end - start) * i / n))
        for i in range(n + 1)
    ]


class House(Part):
    def __init__(self, site, close):
        super().__init__('Street' if close else 'Ridge')
        self.close = close
        self.r = site['ring']
        self.grade = site['grade']
        self.bounds = site['bounds']
        self.model = m = site['model']
        self.base = m['terrain'][1]
        self.foot = m['foot'] - self.base
        self.eave = m['eave'] - self.base
        self.floors = m['floors']
        self.pitch = self.eave / self.floors
        self.ref = site['ref']
        self.signs = site.get('signs', {})
        self.detail = site.get('detail', {})
        self.annexes = site.get('annexes', {})
        self.paint = STUCCO, int(m['color'], 16)
        assert orient(self.r) is self.r

    def finish(self):
        x0, z0, x1, z1 = self.bounds
        self.v = [(x - (x0 + x1) / 2, z + (z0 + z1) / 2, y) for x, z, y in self.v]
        assert min(v[2] for v in self.v) <= self.foot + 0.002
        return super().finish()

    def face(self, a, b, t=0.5, y=0, out=0):
        x, z = along(a, b, t)
        angle = direction(a, b)
        return self.at(x + sin(angle) * out, y, z + cos(angle) * out, angle)

    def panel(self, finish, x, y, z, w, h, shade=1):
        a, b = w / 2, h / 2
        self.polygon(
            finish,
            [(x - a, y - b, z), (x + a, y - b, z), (x + a, y + b, z), (x - a, y + b, z)],
            shade=shade,
        )

    def slab(self, plan, bottom, top, finish, cap=None, underside=False):
        # The exporter triangulates this single simple contour in Blender.
        self.at()
        outline = orient(plan)
        upper = [(x, top, z) for x, z in outline]
        self.polygon(cap or finish, upper)
        if underside:
            self.polygon(finish, [(x, bottom, z) for x, z in outline[::-1]], shade=0.72)
        self.wall(outline, bottom, top, finish, True)

    def wall(self, path, bottom, top, finish, closed=False):
        self.at()
        for a, b in pairs(path, closed):
            x, z = a
            u, v = b
            self.polygon(
                finish,
                [(x, bottom, z), (u, bottom, v), (u, top, v), (x, top, z)],
                [(0, 0), (dist(a, b), 0), (dist(a, b), top - bottom), (0, top - bottom)],
            )

    def band(self, path, y, h, inner, outer, finish, closed=False, cap=None, back=True):
        """Sweep a sill, cornice or guardrail with mitred, gapless corners."""
        self.at()
        low = offset(path, inner, closed)
        high = offset(path, outer, closed)
        contour = [
            [(a[0], y, a[1]), (b[0], y, b[1]), (b[0], y + h, b[1]), (a[0], y + h, a[1])]
            for a, b in zip(low, high)
        ]
        for a, b in pairs(contour, closed):
            for j in range(4 if back else 3):
                k = (j + 1) % 4
                self.polygon(
                    cap if j == 2 and cap else finish,
                    [a[j], b[j], b[k], a[k]],
                    shade=0.66 if j == 0 else 1,
                )
        if not closed:
            self.polygon(finish, contour[0])
            self.polygon(finish, contour[-1][::-1])

    def trim(self, path, top, width=0.47, material=tin, closed=True):
        self.band(path, top - 0.16, 0.19, -0.05, width, material, closed, back=False)
        self.band(path, top + 0.03, 0.15, -0.08, width + 0.025, snow, closed, back=False)

    def room(self, x, sill, w, h, frame=dark, bright=False, panes=2, out=0, shade=1):
        # Casement with a shaded reveal and a separate lower sill. Glazing
        # takes its reflection, interior and lighting from the game clock.
        y = sill + h / 2
        pane = (GLASS, 0x536273 if not bright else 0x9F9471, 0.71 if bright else 0.08)
        self.panel(frame, x, y, out + 0.034, w, h, 0.75)
        if not self.close:
            self.panel(pane, x, y, out + 0.04, w - 0.18, h - 0.2, shade)
            return
        step = (w - 0.13) / panes
        for i in range(panes):
            self.panel(
                pane, x + (i + 0.5 - panes / 2) * step, y, out + 0.052, step - 0.065, h - 0.19, shade
            )
        # The two jamb returns and the sill are solid where their depth is
        # legible. The narrow muntins share the dark, inset backing panel.
        for s in [-1, 1]:
            x0 = x + s * w / 2
            x1 = x0 + s * 0.025
            self.polygon(
                frame,
                [
                    (x0, sill, out + 0.033),
                    (x0, sill + h, out + 0.033),
                    (x1, sill + h, out - 0.046),
                    (x1, sill, out - 0.046),
                ][::s],
            )
        self.panel(frame, x, sill + 0.06, out + 0.102, w + 0.076, 0.106)
        self.polygon(
            frame,
            [
                (x - w / 2, sill + 0.113, out + 0.102),
                (x + w / 2, sill + 0.113, out + 0.102),
                (x + w / 2, sill + 0.113, out),
                (x - w / 2, sill + 0.113, out),
            ],
        )
        if h > 1.65:
            self.panel(frame, x, sill + h * 0.82, out + 0.073, w - 0.16, 0.049)
        if h > 2.04:
            self.panel(brass, x + 0.089, sill + 0.98, out + 0.079, 0.033, 0.16)

    def posts(self, path, bottom, top, spacing, size, finish, out=0, closed=False):
        pts = offset(path, out, closed)
        for a, b in pairs(pts, closed):
            count = max(1, round(dist(a, b) / spacing))
            for i in range(count):
                self.face(a, b, i / count)
                self.box(finish, 0, (top + bottom) / 2, 0, size, top - bottom, size)
        if not closed:
            self.face(pts[-2], pts[-1], 1)
            self.box(finish, 0, (top + bottom) / 2, 0, size, top - bottom, size)
        self.at()

    def basement(self, path=None, top=0, finish=rock):
        self.wall(path or self.r, self.foot, top, finish, True)
