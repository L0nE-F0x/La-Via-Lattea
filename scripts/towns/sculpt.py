"""Build surveyed, site-specific landmarks in Blender and pack each separately.

python scripts/towns/sculpt.py sestriere sestriere_hotels [grand nest principi]
The working GLBs stay in a temporary folder. Each .vlm is a gzip-compressed
standard GLB with two named, textured meshes in metres. No images are baked.
"""

import gzip
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

import shapely as g

from compile import OUT
from sources import write
from typology import ground
from valleverde import details
from jump_hills import sections


def piste_board(area, bounds):
    """Small local trail diagram. Draw from the same OSM lines the player skis."""
    atlas = json.loads((OUT.parent / 'atlas.json').read_text())
    clip = g.box(*bounds)
    x, z, x1, z1 = bounds
    layers = []
    for key in ('runs', 'lifts'):
        for route in atlas[key]:
            if route['area'] != area or route['name'] == 'Link':
                continue
            for line in g.get_parts(g.LineString(route['p']).intersection(clip)):
                if line.length < 95:
                    continue
                path = [
                    (round((u - x) / (x1 - x), 4), round((v - z) / (z1 - z), 4))
                    for u, v in line.simplify(64).coords
                ]
                layers.append([route.get('diff', 4), path])
    return layers


def sculpt(town, script, names):
    quantize = runpy.run_path('scripts/quantize-glbs.py')['quantize_glb']
    data = json.loads((OUT / (town + '.json')).read_text())
    with tempfile.TemporaryDirectory(prefix='via-lattea-') as tmp:
        folder = Path(tmp)
        chosen = {}
        records = {b['ref']: b for b in data['buildings']}
        for index, b in enumerate(data['buildings']):
            m = b.get('model', {})
            key = m.get('landmark')
            if not key or names and key not in names:
                continue
            (poly,) = b.get('modelPolygons', b['polygons'])
            (ring,) = poly
            assert key not in chosen
            annexes = {}
            for ref in m.get('joined', []):
                row = records[ref]
                ((outer,),) = row.get('modelPolygons', row['polygons'])
                assert row['model']['annex'] == key
                annexes[ref] = outer
            chosen[key] = dict(
                annexes=annexes,
                ref=b['ref'],
                model=m,
                signs={
                    place['kind']: place['sign']['text']
                    for place in data['places']
                    if place.get('host') == index and 'sign' in place
                },
                ring=ring,
                grade=(ground(ring) - m['terrain'][1]).round(3).tolist(),
                bounds=g.Polygon(ring).bounds,
            )
            chosen[key]['detail'] = details(data, chosen[key])
            if 'drum' in b:
                chosen[key]['detail']['drum'] = b['drum']
            if 'deck' in b:
                chosen[key]['detail']['deck'] = b['deck']
            if key == 'durancia':
                chosen[key]['detail']['pools'] = data['baths']
            if key == 'olimpico':
                chosen[key]['detail'] = sections(data)
            if key == 'cassabg':
                chosen[key]['detail']['board'] = piste_board(data['area'], [197, -1210, 3041, 823])
        assert chosen and set(names) <= set(chosen)
        write(folder / 'sites.json', chosen)
        subprocess.run(
            [
                'blender',
                '-b',
                '-t',
                '6',
                '--python-exit-code',
                '1',
                '-P',
                str(Path(__file__).with_name(script + '.py')),
                '--',
                tmp,
            ],
            check=True,
        )
        for key in chosen:
            path = folder / (key + '.glb')
            quantize(path)
            raw = path.read_bytes()
            packed = gzip.compress(raw, compresslevel=9, mtime=0)
            (OUT / (key + '.vlm')).write_bytes(packed)
            print(key, len(raw) // 1024, 'KiB compressed to', len(packed) // 1024, 'KiB')


if __name__ == '__main__':
    sculpt(sys.argv[1], sys.argv[2], sys.argv[3:])
