"""Galvanised sports enclosures, winter guards and court floodlights.

2.5 m modules. Separate close wire and glass keep both sides transparent.
blender -b -t 6 --python-exit-code 1 -P scripts/towns/campi.py
python scripts/towns/pack.py campi
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_mesh import IRON, GLASS, Part, dark, tin, silver, steel, snow, export, reset

pine = IRON, 0x286551
wire = IRON, 0x184938
frame = IRON, 0x505A68
cyan = IRON, 0x164478
light = GLASS, 0xFCE5B7, 0.16


def net(p, low, top, material):
    # A ribbon for each diagonal wire. Clip each edge to the top and
    # bottom of the frame. Avoid a solid surface standing in for wire.
    w = 1.25
    for s in (-1, 1):
        for i in range(-8, 32):
            b = i * 0.202
            u = max(-w, low - b)
            v = min(w, top - b)
            if v - u < 0.055:
                continue
            x, q = u * s, v * s
            y, r = u + b, v + b
            z = s * 0.008
            section = [(x, y - 0.009, z), (q, r - 0.009, z), (q, r + 0.009, z), (x, y + 0.009, z)]
            p.polygon(material, section)
            p.polygon(material, section[::-1])


def panel(name, h, metal, mesh, glass=False):
    p = Part(name)
    for s in (-1, 1):
        p.box(metal, s * 1.221, (h - 0.414) / 2, 0, 0.056, h + 0.414, 0.088)
        p.box(tin, s * 1.219, 0.041, 0, 0.062, 0.416, 0.127)
    p.box(metal, 0, h - 0.028, 0, 2.499, 0.059, 0.074)
    if glass:
        p.box(metal, 0, 2.962, 0, 2.475, 0.076, 0.074)
        p.box(cyan, 0, 0.156, 0, 2.46, 0.105, 0.093)
    else:
        p.box(metal, 0, h * 0.49, 0, 2.475, 0.039, 0.06)
    p.finish()
    p = Part(name + 'Close')
    if glass:
        for x in (-1.076, 1.076):
            for y in (0.389, 1.439, 2.734):
                p.box(silver, x, y, 0, 0.258, 0.077, 0.067, 0.016)
                p.rod(dark, (x, y, -0.043), (x, y, 0.043), 0.019, count=5)
        p.box(silver, 0, 1.491, 0, 0.028, 2.943, 0.025)
    net(p, 2.969 if glass else -0.207, h - 0.041, mesh)
    p.box(snow, 0, h + 0.022, 0, 2.49, 0.047, 0.089, 0.022)
    p.finish()


def lights():
    p = Part('Fari')
    p.box(frame, 0, 2.493, 0, 0.141, 5.794, 0.133, 0.016)
    p.box(steel, 0, 5.413, 0, 1.086, 0.071, 0.087)
    p.box(steel, 0, 0.121, 0, 0.218, 0.546, 0.191, 0.022)
    for s in (-1, 1):
        x = s * 0.295
        p.rod(frame, (0, 5.149, 0), (x, 5.424, 0), 0.022, count=5)
        p.at(x, 5.583, 0, 0, 0.58)
        p.box(tin, 0, 0, 0, 0.471, 0.331, 0.147, 0.036)
        p.box(light, 0, 0, 0.071, 0.408, 0.251, 0.056, 0.022)
        p.box(snow, 0, 0.159, -0.021, 0.459, 0.078, 0.128, 0.026)
        for k in range(3):
            p.box(steel, 0, 0.064 * (k - 1), -0.069, 0.391, 0.025, 0.057)
        p.at()
    p.finish()


reset()
panel('Rete', 4.27, pine, wire)
panel('Campo', 2.924, pine, wire)
panel('Vetro', 3.97, frame, steel, True)
panel('Poste', 3.044, frame, steel)
p = Part('Cristallo')
p.box(silver, 0, 1.488, 0, 2.424, 2.909, 0.023)
p.finish()
lights()
export('campi')
