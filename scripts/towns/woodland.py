"""Bake a compact stand survey for the whole playable mountain.

python scripts/towns/woodland.py /path/to/town-cache

Meta and World Resources Institute, 2026. Version 2 High Resolution Canopy
Height Maps. Source imagery for CHM © 2016 Vantor. CC BY 4.0.
Stand classification from Regione Piemonte, BDTRE 2026, CC BY 4.0 and
IGN BD TOPO®, Licence Ouverte 2.0.
The species of an individual tree cannot be inferred from canopy height.
"""

from collections import Counter
import gzip
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import Window
import shapely as g

from coordinates import PROJECT, features, france, wgs84
from gardens import MAP
from sources import TOWNS, canopy

# One byte per 8 x 8 m square. Two bits of species, three of height and
# three of crown cover. Sample the source in strips, in game metres.
WEST, NORTH, SIDE = -15000, -9600, 8
WIDTH, HEIGHT = 2688, 2400


def groups(root):
    clip = g.box(WEST, NORTH, WEST + WIDTH * SIDE, NORTH + HEIGHT * SIDE)
    kinds = {
        'larici': 1,
        'altre conifere': 2,
        'abeti': 2,
        'pini': 2,
        'ontano': 3,
        'altre latifoglie': 3,
        'aceri, tigli e frassini': 3,
        'pioppi': 3,
    }
    for _, poly, t in france(root, 'zone_de_vegetation'):
        group = {'Forêt fermée de conifères': 2, 'Forêt fermée de feuillus': 3}.get(t['nature'])
        if group:
            yield poly, group
    for code in TOWNS:
        for _, poly, t in features(root, code, 'bosco', ['bosco_essz']):
            typ = kinds.get(t['bosco_essz'])
            if typ and poly.intersects(clip):
                yield poly, typ


def crowns(path):
    with rasterio.open(path) as f:
        assert f.crs.to_epsg() == 3857 and f.count == 1 and f.dtypes == ('uint8',)
        # Web Mercator is separable along our two axes. Sample the middle
        # of every square metre without resampling the intervening ridges.
        size = WIDTH * SIDE
        east = WEST + 0.5 + np.arange(size)
        south = NORTH + 0.5 + np.arange(HEIGHT * SIDE)
        u = MAP.transform(*wgs84(east, np.zeros(size)))[0]
        v = MAP.transform(*wgs84(np.zeros_like(south), south))[1]
        x = np.floor((u - f.transform.c) / f.transform.a).astype(int)
        z = np.floor((v - f.transform.f) / f.transform.e).astype(int)
        assert 0 <= x[0] < x[-1] < f.width and 0 <= z[0] < z[-1] < f.height
        out = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
        for j in range(0, HEIGHT, 64):
            rows = z[j * SIDE : (j + 64) * SIDE]
            band = f.read(1, window=Window(x[0], rows[0], x[-1] - x[0] + 1, rows[-1] - rows[0] + 1))
            band = band[np.ix_(rows - rows[0], x - x[0])].reshape(-1, SIDE, WIDTH, SIDE)
            band[(band < 4) | (band > 60)] = 0
            covered = np.count_nonzero(band, axis=(1, 3))
            mean = band.sum(axis=(1, 3)) / np.maximum(1, covered)
            # Weight the upper crown. A lone high pixel must not seed a
            # tree or set the height of a mature group on its own.
            tall = np.minimum(mean + 5, band.max(axis=(1, 3)))
            height = np.clip(np.rint((mean * 0.44 + tall * 0.56) / 3) - 1, 0, 7)
            density = np.rint(covered * 7 / SIDE**2)
            out[j : j + len(height)] = np.where(density, height * 8 + density, 0)
    return out


def bake(root):
    stands = rasterize(
        list(groups(root)),
        out_shape=(HEIGHT, WIDTH),
        transform=from_origin(WEST, NORTH, SIDE, -SIDE),
        dtype='uint8',
    )
    field = crowns(canopy(root))
    field |= np.where(field != 0, stands << 6, 0).astype(np.uint8)
    payload = gzip.compress(field.tobytes(), compresslevel=9, mtime=0)
    print('Woodland cells by type', Counter((field[field > 0] >> 6).tolist()), len(payload), 'bytes')
    (PROJECT / 'public' / 'woodland.vl').write_bytes(payload)


if __name__ == '__main__':
    bake(Path(sys.argv[1]))
