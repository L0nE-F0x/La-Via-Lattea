"""Fit a pitched roof and its joinery to actual angled street walls.

The positive Z axis points out of the facade. Facades use survey coordinates,
finishes use metre-scale UVs. Each roof plane meets the wall at its own
height even on a skew plan. Heights are relative to the parcel datum.
"""

from math import cos, sin, dist

from architecture import along, direction
from blender_mesh import dark, tin, walnut
from chapel_parts import pitched


class Axis:
    def __init__(self, p, left, right, turn=0):
        a, b = (p.r[i] if isinstance(i, int) else i for i in (left, right))
        self.p = p
        self.x, self.z = along(a, b)
        self.angle = direction(a, b) + turn
        self.c, self.s = cos(self.angle), sin(self.angle)

    def world(self, x=0, z=0):
        return self.x + x * self.c + z * self.s, self.z - x * self.s + z * self.c

    def local(self, pt):
        x, z = pt[0] - self.x, pt[1] - self.z
        return x * self.c - z * self.s, x * self.s + z * self.c

    def __call__(self, x=0, y=0, z=0, turn=0):
        u, v = self.world(x, z)
        return self.p.at(u, y, v, self.angle + turn)

    def gables(self, ids, bottom, ridge, pitch, finish, centre=0):
        """Vertical closure under the two sloping planes. Split at the ridge."""
        p = self()
        for k in ids:
            if isinstance(k, int):
                k = p.r[k], p.r[(k + 1) % len(p.r)]
            a, b = (self.local(pt) for pt in k)
            path = [a, b]
            if (a[0] - centre) * (b[0] - centre) < -1e-7:
                path.insert(1, along(a, b, (centre - a[0]) / (b[0] - a[0])))
            for v, w in zip(path, path[1:]):
                if dist(v, w) < 0.005:
                    continue

                def point(t, high):
                    x, z = t
                    y = ridge - pitch * abs(x - centre) - 0.063 if high else bottom
                    return x, y, z

                p.polygon(finish, [point(v, False), point(w, False), point(w, True), point(v, True)])

    def roof(self, ridge, pitch, half, front, back, x=0, timber=walnut, beams=0, gutter=True):
        """A slate roof with projecting rafters and an optional pair of gutters."""
        p = self(x)
        depth = front - back
        assert depth > 0 and half > 0
        pitched(p, ridge, pitch, half, depth, front, timber)
        if not p.close:
            return
        for s in (-1, 1):
            if gutter:
                y = ridge - half * pitch - 0.094
                p.rod(tin, (s * (half + 0.047), y, back), (s * (half + 0.047), y, front), 0.073, count=7)
            if beams:
                count = max(2, round(depth / beams) + 1)
                for j in range(count):
                    z = back + 0.23 + (depth - 0.45) * j / (count - 1)
                    p.rod(
                        timber,
                        (0, ridge - 0.18, z),
                        (s * (half - 0.09), ridge - half * pitch - 0.15, z),
                        0.085,
                        count=5,
                    )
        p.box(timber, 0, ridge - 0.195, (front + back) / 2, 0.201, 0.227, depth + 0.20)

    def shed_walls(self, path, bottom, back, high, pitch, finish):
        """Continue angled survey walls up to the underside of an apron."""
        p = self()
        for a, b in zip(path, path[1:]):
            x, z = self.local(a)
            u, v = self.local(b)
            y = high - 0.09 - pitch * (z - back)
            t = high - 0.09 - pitch * (v - back)
            assert min(y, t) > bottom
            p.polygon(finish, [(x, bottom, z), (u, bottom, v), (u, t, v), (x, y, z)])


def rainpipe(p, path, r=0.043, material=dark):
    if not p.close:
        return
    for a, b in zip(path, path[1:]):
        if dist(a, b) > 0.003:
            p.rod(material, a, b, r, count=7)


def hipped(p, x, z, width, depth, eave, pitch, timber=walnut):
    """A low four-sided roof about the current origin, with a true hip."""
    from blender_mesh import slate, snow

    a, b = width / 2, depth / 2
    rise = min(a, b) * pitch
    at = [(x - a, z + b), (x + a, z + b), (x + a, z - b), (x - a, z - b)]
    ridge = [(x + (u - x) * max(0, 1 - b / a), z + (v - z) * max(0, 1 - a / b)) for u, v in at]
    p.polygon(timber, [(u, eave - 0.118, v) for u, v in at[::-1]], shade=0.74)
    for j, a in enumerate(at):
        k = (j + 1) % 4
        edge = [a, at[k]]
        path = [ridge[k]]
        if dist(ridge[k], ridge[j]) > 0.0001:
            path.append(ridge[j])
        for y0, y1, finish in ((-0.118, 0, timber), (0, 0.056, slate), (0.056, 0.174, snow)):
            p.polygon(
                finish, [(u, eave + y0, v) for u, v in edge] + [(u, eave + y1, v) for u, v in edge[::-1]]
            )
        p.polygon(
            snow, [(u, eave + 0.174, v) for u, v in edge] + [(u, eave + rise + 0.174, v) for u, v in path]
        )
        if p.close:
            p.rod(tin, (a[0], eave - 0.074, a[1]), (at[k][0], eave - 0.074, at[k][1]), 0.075, count=7)
    return rise


def apron(p, x, width, back, front, high, pitch, trim=walnut):
    """A continuous single slope above an entrance gallery, +Z downhill."""
    from blender_mesh import slate, snow

    assert front > back

    def plank(a, b, y, h, material, extension=0):
        z0, z1 = back - extension, front + extension
        h0 = high + y + extension * pitch
        h1 = high + y - (z1 - back) * pitch
        p.extrude_x(material, x + a, x + b, [(h0, z0), (h1, z1), (h1 - h, z1), (h0 - h, z0)])

    a, b = -width / 2, width / 2
    plank(a, b, 0, 0.179, trim)
    plank(a - 0.028, b + 0.028, 0.043, 0.059, slate, 0.027)
    plank(a - 0.03, b + 0.03, 0.158, 0.124, snow, 0.028)
    if p.close:
        n = max(2, round(width / 1.32))
        for j in range(n):
            c = (j + 0.5) * width / n - width / 2
            plank(c - 0.076, c + 0.076, -0.171, 0.144, trim)
        end = high - (front - back) * pitch - 0.099
        p.rod(tin, (x + a, end, front + 0.056), (x + b, end, front + 0.056), 0.073, count=7)
