"""Playable thresholds, sized for the existing lanterns and animated glass.

Use pictograms to distinguish game services from verified street names.
Windows are a separate game surface 482 mm in front of the surveyed wall.
The sockets for the lamps line up at x = ±1.24 m on all five variants.
"""

from math import cos, sin, pi
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import OAK, IRON, BRASS, STONE, Part, export, reset, dark, rock, slate, brass, snow, tin

gunmetal = IRON, 0x303436
gilt = BRASS, 0xF5C576, -0.463
bronzo = BRASS, 0xA97343
larch = OAK, 0x895333
walnut = OAK, 0x4C3024
coffee = OAK, 0x613228
sauge = OAK, 0x344C40
canary = OAK, 0xD7A358
granite = STONE, 0xAC9C8B


def stroke(p, points, r=0.012, mat=gilt, z=0.547):
    for a, b in zip(points, points[1:]):
        p.rod(mat, (a[0], a[1] + 2.344, z), (b[0], b[1] + 2.344, z), r, count=6)


def bar(p, x, y, w, h, mat=gilt, z=0.549):
    p.box(mat, x, 2.344 + y, z, w, h, 0.022, 0.004)


def cup(p):
    p.rod(gilt, (0, -0.098 + 2.344, 0.544), (0, 2.374, 0.544), 0.071, 0.119, count=12)
    bar(p, 0, -0.117, 0.301, 0.023)
    stroke(p, [(0.106, 0.012), (0.155, 0.01), (0.168, -0.028), (0.147, -0.057), (0.087, -0.06)], 0.013)
    for x in (-0.041, 0.015, 0.064):
        stroke(p, [(x + 0.013, 0.068), (x - 0.011, 0.104), (x + 0.009, 0.139)], 0.008)


def skis(p):
    for s in [-1, 1]:
        stroke(
            p, [(s * 0.131, -0.138), (-s * 0.111, 0.122), (-s * 0.155, 0.146)], 0.019, z=0.55 + 0.014 * s
        )
        stroke(p, [(s * 0.166, -0.083), (s * 0.151, 0.089)], 0.0065)
        bar(p, s * 0.165, -0.045, 0.039, 0.013)
        bar(p, s * 0.152, 0.079, 0.019, 0.065)


def room(p):
    # A traditional brass skeleton key, with an open oval bow.
    stroke(p, [(-0.102 + 0.082 * cos(i * pi / 8), 0.083 * sin(i * pi / 8)) for i in range(17)], 0.017)
    bar(p, 0.089, 0, 0.228, 0.036)
    bar(p, 0.177, -0.047, 0.026, 0.077)
    bar(p, 0.113, -0.036, 0.027, 0.059)


def home(p):
    stroke(p, [(-0.183, -0.016), (0, 0.137), (0.181, -0.016)], 0.018)
    stroke(p, [(-0.127, 0.026), (-0.127, -0.114), (0.127, -0.114), (0.127, 0.026)])
    bar(p, -0.022, -0.049, 0.08, 0.137)
    bar(p, 0.103, 0.082, 0.034, 0.093)


def fascia(p, stain, face, picture, detail):
    # Field for the old partner names, or a small relief with brass inlay.
    p.box(stain, 0, 2.342, 0.306, 2.244, 0.497, 0.411, 0.033 if detail else 0)
    p.box(bronzo, 0, 2.339, 0.498, 2.119, 0.438, 0.039)
    p.box(face, 0, 2.339, 0.521, 2.063, 0.391, 0.022)
    if not detail:
        return
    if picture is home:
        p.at(-0.813)
        home(p)
        p.at()
    elif picture:
        picture(p)
        for s in (-1, 1):
            for u in (-1, 1):
                stroke(p, [(s * 0.289, u * 0.022), (s * 0.79, u * 0.047), (s * 0.914, u * 0.001)], 0.007)
            bar(p, s * 0.619, 0, 0.235, 0.015)
            p.rod(gilt, (s * 0.949, 2.343, 0.53), (s * 0.949, 2.343, 0.56), 0.032, count=8)
    p.box(stain, 0, 2.612, 0.322, 2.394, 0.098, 0.656, 0.018)
    p.box(slate, 0, 2.68, 0.318, 2.459, 0.062, 0.699)
    p.box(snow, 0, 2.738, 0.33, 2.429, 0.076, 0.653, 0.029)


def leaves(p, s, stain, light, kind, close):
    x = s * 0.46
    p.box(stain, x, 1.047, 0.39, 0.907, 2.124, 0.126)
    p.box(gunmetal, x, 1.358, 0.452, 0.736, 1.385, 0.042)
    p.box(light, x, 0.34, 0.452, 0.759, 0.559, 0.085, 0.031 if close else 0)
    if not close:
        return
    # Glazed upper leaves with inset returns, lower raised field panels.
    for f in (-1, 1):
        p.box(stain, x + f * 0.36, 1.362, 0.481, 0.038, 1.329, 0.044, 0.009)
        p.box(light, x, 1.359 + f * 0.677, 0.479, 0.75, 0.052, 0.048, 0.006)
    p.box(stain, x, 0.344, 0.482, 0.679, 0.451, 0.047, 0.018)
    for y in (0.159, 0.523):
        p.box(light, x, y, 0.503, 0.579, 0.017, 0.019)
    if kind == 'Caffe':
        # A gentle sunburst in the fanlight.
        p.box(stain, x, 1.837, 0.5, 0.717, 0.041, 0.047)
        for t in (-1, 1):
            p.rod(bronzo, (x, 1.837, 0.501), (x + t * 0.181, 2.009, 0.501), 0.013, count=6)
    elif kind in ('Casa', 'Locanda'):
        p.box(stain, x, 1.654, 0.503, 0.72, 0.036, 0.054)
        p.box(stain, x, 1.841, 0.503, 0.037, 0.407, 0.052)
    elif kind == 'Sci':
        for dx in (-0.111, 0.111):
            p.box(light, x + dx, 0.336, 0.517, 0.021, 0.349, 0.019)
    elif kind == 'Bottega':
        p.box(light, x, 1.73, 0.493, 0.701, 0.041, 0.054)
    # Offset rail grip. Both pins meet the setback plate on the stile.
    p.box(dark, s * 0.083, 1.031, 0.461, 0.104, 0.667, 0.043, 0.013)
    for y in (0.801, 1.226):
        p.rod(bronzo, (s * 0.086, y, 0.47), (s * 0.128, y, 0.564), 0.033, count=7)
        p.rod(brass, (s * 0.124, y - 0.031, 0.562), (s * 0.124, y + 0.031, 0.562), 0.04, count=8)
    p.rod(brass, (s * 0.124, 0.767, 0.561), (s * 0.124, 1.257, 0.561), 0.026, count=8)
    p.box(bronzo, x, 0.054, 0.49, 0.815, 0.068, 0.039)


def entrance(name, frame, edge, face, picture=None, close=True):
    p = Part(name)
    p.box(walnut, 0, 1.029, 0.158, 2.089, 2.407, 0.39)
    p.box(rock, 0, -0.129, 0.195, 2.221, 0.268, 0.581)
    p.box(slate, 0, 0.009, 0.213, 2.189, 0.054, 0.614)
    for s in (-1, 1):
        # A narrow stone boot and the shelf below each instanced lamp.
        p.box(frame, s * 1.014, 1.098, 0.236, 0.213, 2.225, 0.52, 0.018 if close else 0)
        p.box(edge, s * 1.225, 1.564, 0.237, 0.322, 0.061, 0.548)
        p.box(walnut, s * 1.226, 1.624, 0.053, 0.257, 0.596, 0.129)
        if close:
            p.box(granite, s * 1.019, 0.079, 0.247, 0.246, 0.519, 0.543, 0.023)
            p.box(granite, s * 1.019, 0.367, 0.244, 0.272, 0.078, 0.564, 0.017)
            p.box(edge, s * 1.011, 1.233, 0.488, 0.149, 1.596, 0.086, 0.028)
            p.box(bronzo, s * 1.011, 1.236, 0.542, 0.02, 1.517, 0.025)
            p.box(frame, s * 1.011, 2.07, 0.273, 0.317, 0.104, 0.569, 0.022)
            p.rod(dark, (s * 1.226, 1.311, 0.081), (s * 1.226, 1.542, 0.443), 0.033, count=5)
            for y in (0.779, 1.972):
                p.rod(bronzo, (s * 0.919, y - 0.067, 0.511), (s * 0.919, y + 0.067, 0.511), 0.018, count=6)
        leaves(p, s, frame, edge, name, close)
    fascia(p, frame, face, picture, close)
    p.finish()


def step():
    # Repeated at most three times on the slope. The leading edge is
    # the same treadDepth() used to compute the entry's contact box.
    p = Part('Gradino')
    p.box(rock, 0, -0.529, -0.314, 2.292, 0.964, 0.611)
    for i in (-1, 0, 1):
        p.box(granite, i * 0.777, -0.045, -0.158, 0.773, 0.089, 0.316, 0.012)
        for z in (-0.082, -0.046):
            p.box(tin, i * 0.773, 0.001, z, 0.761, 0.004, 0.011)
    p.finish()


reset()
entrance('Sci', larch, canary, (IRON, 0x1A434B), skis)
entrance('Caffe', coffee, larch, (IRON, 0x782E29), cup)
entrance('Locanda', walnut, larch, (IRON, 0x3C3041), room)
entrance('Casa', sauge, walnut, (IRON, 0x364536), home)
entrance('Bottega', walnut, larch, (IRON, 0x29272B))
entrance('Usci', walnut, larch, gunmetal, close=False)
step()
export('ingressi', folder=Path(sys.argv[sys.argv.index('--') + 1]))
