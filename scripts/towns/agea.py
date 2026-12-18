"""Inspect a small local window of Italy's official 2024 orthophoto.

Source © AGEA, Ortofoto AgEA volo 2024, CC BY 4.0. WMTS grid coordinates
are Web Mercator. Download only the tiles under a requested view, with
receipts outside the repository. No aerial image enters the game.
"""

import json
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image

from coordinates import wgs84
from sources import get

SERVICE = 'https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2024/ImageServer/WMTS'
GRID = SERVICE + '/tile/1.0.0/AgEA_Ortofoto_AgEA_2024/default/GoogleMapsCompatible/'
CREDIT = (
    '© AGEA – Agenzia per le Erogazioni in Agricoltura, Ortofoto AgEA volo 2024, CC BY 4.0, '
    'site checks and interpreted geometry. ' + SERVICE + '?SERVICE=WMTS&REQUEST=GetCapabilities'
)


def pixel(x, z, level):
    lon, lat = wgs84(x, z)
    size = 256 * (2**level)
    return (lon + 180) * size / 360, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * size / 2


def centres(u, v, level):
    size = 256 * (2**level)
    x = ((u + 0.5) * 360 / size - 180 - 6.88) * 78900
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (v + 0.5) / size))))
    return x, (44.96 - lat) * 111130


def view(root, bounds, level=18):
    x, z, right, bottom = bounds
    left, top = map(math.floor, pixel(x, z, level))
    east, south = map(math.ceil, pixel(right, bottom, level))
    w, h = east - left, south - top
    if not (0 < w <= 2048 and 0 < h <= 2048):
        raise ValueError((bounds, level))
    image = Image.new('RGB', (w, h))
    sources = {}
    for v in range(top // 256, (south - 1) // 256 + 1):
        for u in range(left // 256, (east - 1) // 256 + 1):
            tag = f'agea24-{level}-{v}-{u}.jpg'
            path = get(root, tag, GRID + f'{level}/{v}/{u}')
            with Image.open(path) as raster:
                assert raster.size == (256, 256)
                image.paste(raster, (256 * u - left, 256 * v - top))
            row = json.loads((root / (tag + '.source.json')).read_text())
            sources[f'{level}/{v}/{u}'] = row['fetched']
    vx, vz = centres(np.arange(left, east), np.arange(top, south), level)
    return image, vx, vz, sources


if __name__ == '__main__':
    root = Path(sys.argv[1])
    label = sys.argv[2]
    x, z, d = map(float, sys.argv[3:6])
    zoom = int(sys.argv[6]) if len(sys.argv) > 6 else 18
    image, _, _, _ = view(root, (x - d, z - d * 0.5625, x + d, z + d * 0.5625), zoom)
    image.save(root / ('reference-2024-' + label + '.png'))
