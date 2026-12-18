"""Run against the frozen raw inputs, independently of game code."""
import json
from pathlib import Path
import sys
from collections import Counter

import shapely as g
from pyproj import Geod

from coordinates import wgs84
from districts import STUDY, NAMES
from inventory import inventory
from sources import digest


def overlaps(shapes):
    if len(shapes) < 2:
        return []
    indices = g.STRtree(shapes).query(shapes, predicate='intersects').T
    return [(i, j) for i, j in indices if i < j and shapes[i].intersection(shapes[j]).area > 0.01]


def check(cache):
    for name, receipt in json.loads(Path(__file__).with_name('snapshot.json').read_text()).items():
        if digest(cache / name) != receipt['sha256']:
            raise ValueError('Source revision changed: ' + name)
    # Independent scale check across both axes at the corners of the inset.
    geod = Geod(ellps='WGS84')
    for x, z in [(-12800, 3400), (-2020, -7240), (270, 215), (4760, -5560)]:
        for dx, dz in [(100, 0), (0, 100)]:
            metres = geod.inv(*wgs84(x, z), *wgs84(x + dx, z + dz))[2]
            assert abs(metres - 100) < .35, metres
    assert overlaps([g.box(0, 0, 1, 1), g.box(.2, .3, 2, 2)]) == [(0, 1)]
    assert not overlaps(list(STUDY.values()))
    result = []
    for name in NAMES:
        rows, info = inventory(cache, name)
        assert rows and len(rows) == info['official'] + info['extra'] - len(info['duplicates'])
        result.extend(rows)
        for b in rows:
            assert b.geometry.is_valid and b.geometry.area > 0 and not b.geometry.is_empty
            assert b.day and all(b.observations.values()), b.ref
            assert bool(b.height) == bool(b.height_src)
            assert bool(b.levels) == bool(b.levels_src)
            for key in (b.height_src, b.levels_src):
                if key and key != b.ref:
                    assert key in b.observations
    ids = Counter(b.ref for b in result)
    assert max(ids.values()) == 1, ids.most_common(3)
    conflicts = overlaps([b.geometry for b in result])
    assert not conflicts, [(result[i].ref, result[j].ref) for i, j in conflicts][:8]
    print(len(result), 'surveyed outlines. Source checksums, scale, dates, geometry and seams passed.')


if __name__ == '__main__':
    check(Path(sys.argv[1]))
