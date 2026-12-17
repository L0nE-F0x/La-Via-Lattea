"""Export, quantise and compress a reusable Blender kit for the town renderer.

Run from the repository root with python scripts/towns/kit.py vetrine
"""

import gzip
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile


def pack(name):
    folder = Path(__file__).resolve().parent
    target = folder.parents[1] / 'public' / 'towns' / (name + '.vlm')
    quantize = runpy.run_path('scripts/quantize-glbs.py')['quantize_glb']
    with tempfile.TemporaryDirectory(prefix='via-lattea-kit-') as tmp:
        subprocess.run(
            [
                'blender',
                '-b',
                '-t',
                '6',
                '--python-exit-code',
                '1',
                '-P',
                str(folder / (name + '.py')),
                '--',
                tmp,
            ],
            check=True,
        )
        src = Path(tmp) / (name + '.glb')
        quantize(src)
        raw = src.read_bytes()
        data = gzip.compress(raw, compresslevel=9, mtime=0)
        target.write_bytes(data)
    print(name, len(raw) // 1024, 'KiB compressed to', len(data) // 1024, 'KiB')


if __name__ == '__main__':
    for arg in sys.argv[1:]:
        pack(arg)
