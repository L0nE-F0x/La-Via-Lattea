"""Pitch and triangulate the actual outline. Keep courtyards open.

Flat roofs use the perimeter without expanding it into a rectangular slab.
On a gable or hip each cut is made in plan before lifting vertices, so no
triangle can span the ridge or the valley between two wings. A gable end
adds a vertical triangular face along the same surveyed wall.
"""

import numpy as np
import shapely as g

from streets import parts


def frame(shape):
    corners = np.array(shape.minimum_rotated_rectangle.exterior.coords[:-1])
    edges = np.roll(corners, -1, axis=0) - corners
    spans = np.linalg.norm(edges, axis=1)
    # Millimetre differences between parallel edges must not reverse a ridge.
    pick = min(
        (i for i in range(4) if spans[i] >= spans.max() - 0.001),
        key=lambda i: (-edges[i][0], -edges[i][1]),
    )
    u = edges[pick] / spans[pick]
    return corners.mean(axis=0), np.array([u, [-u[1], u[0]]]), spans.max() * 0.5, spans.min() * 0.5


def panels(a, b, kind):
    A, B = a + 0.5, b + 0.5
    lo, ro, hi, ri = (-A, -B), (A, -B), (-A, B), (A, B)
    if kind == 'gabled':
        return [[lo, ro, (A, 0), (-A, 0)], [hi, ri, (A, 0), (-A, 0)]]
    if kind == 'hipped':
        left, right = (B - A, 0), (A - B, 0)
        return [[lo, ro, right, left], [ro, ri, right], [hi, ri, right, left], [lo, hi, left]]
    return [[lo, ro, ri, hi]]


def ridge_run(shape, model):
    # A transverse row of cabins can be substantially longer than the
    # parcel depth. Compute the peak per unit, including the two ends.
    if layout := model.get('ridges'):
        length = frame(shape)[2 if layout['across'] else 3] * 2
        return length / (2 * layout['count'])
    return frame(shape)[3] * (2 if model['roof'] == 'skillion' else 1)


def triangulate(shape, kind, pitch, ridges=None):
    center, basis, a, b = frame(shape)
    if ridges and ridges['across']:
        a, b = b, a
        basis = np.array([-basis[1], basis[0]])
    if ridges:
        assert kind == 'gabled' and ridges['count'] >= 2
        # Clip each half-gable independently before lifting. Adjacent
        # snow planes share the valley, with no internal vertical wall.
        step = 2 * b / ridges['count']
        strips = np.linspace(-b, b, 2 * ridges['count'] + 1)
        strips[0] -= 0.5
        strips[-1] += 0.5
        end = a + 0.5
        cuts = [[(-end, u), (end, u), (end, v), (-end, v)] for u, v in zip(strips, strips[1:])]
    else:
        cuts = panels(a, b, kind)

    def world(local):
        return np.asarray(local) @ basis + center

    def lift(x, z):
        if kind == 'flat':
            return 0.0
        u, v = (np.array([x, z]) - center) @ basis.T
        # The centreline runs along the long axis, so a single slope
        # gains height across both halves of the short dimension.
        delta = b + v if kind == 'skillion' else b - abs(v)
        if ridges:
            delta = step / 2 - abs((v+b) % step - step / 2)
        if kind == 'hipped':
            delta = min(delta, a - abs(u))
        return round(max(0, delta) * pitch, 3)

    vertices, index, edges = [], [], []
    vertex_keys = {}

    def vertex(x, z):
        point = round(x, 3), round(z, 3)
        if point not in vertex_keys:
            vertex_keys[point] = len(vertices)
            vertices.append([point[0], point[1], lift(x, z)])
        return vertex_keys[point]

    area = 0
    for panel in cuts:
        projection = (
            shape if kind == 'flat' else shape.intersection(g.Polygon(world(panel)), grid_size=0.0001)
        )
        for section in parts(projection, 0.00001):
            triangles = g.constrained_delaunay_triangles(section)
            for triangle in triangles.geoms:
                p = g.orient_polygons(triangle, exterior_cw=True).exterior
                ids = [vertex(*pt) for pt in p.coords[:-1]]
                if len(set(ids)) == 3:
                    index.extend(ids)
                    area += triangle.area
            # Only exterior edges require infill. Paired internal edges
            # (where the roof changes slope) cancel out in the map below.
    perimeter = {}
    for l, m, n in zip(index[::3], index[1::3], index[2::3]):
        for i, j in [(l, m), (m, n), (n, l)]:
            if (j, i) in perimeter:
                del perimeter[j, i]
            else:
                perimeter[i, j] = True
    for i, j in perimeter:
        if vertices[i][2] > 0.001 or vertices[j][2] > 0.001:
            edges.extend((i, j))
    if not index or abs(area - shape.area) > max(0.12, shape.area * 0.001):
        raise ValueError(('Lost roof area', area, shape.area, kind))
    return vertices, index, edges


if __name__ == '__main__':
    for shape in [
        g.box(0, 0, 6, 6),
        g.box(-200, 123, -180, 163).difference(g.box(-198, 136, -186, 142)),
        g.Polygon([(0, 0), (7, 1), (9, 5), (7, 5), (7, 8), (1, 7)]),
    ]:
        for kind in ('gabled', 'hipped', 'flat', 'skillion'):
            v, t, e = triangulate(shape, kind, 0.31)
            assert (kind == 'flat') == all(q[2] == 0 for q in v)
            assert not e if kind == 'flat' else True
            assert min(q[2] for q in v) >= 0
            if kind == 'skillion':
                assert abs(max(q[2] for q in v) - 2 * frame(shape)[3] * 0.31) < 0.001
    print('Flat, gabled, hipped and single slopes passed, including an open court and a re-entrant corner')
