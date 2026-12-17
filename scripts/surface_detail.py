"""Bake six CC0 scans into one linear detail map for the game.

Supply Poly Haven diffuse, OpenGL normal and ARM JPEGs in the source folder
as <asset>-<resolution>-<channel>.jpg. See docs/phase7/surfaces.md.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

# Source, resolution, slope gain, albedo gain. Brightness is relative to
# the material underneath. Neutral grey represents a flat, unshaded surface.
SCANS = [
    ('rough_wood', '2k', 1.45, .47),
    ('snow_02', '2k', 1.20, 1.35),
    ('rock_face_03', '2k', 1.16, .58),
    ('metal_plate_02', '1k', 2.60, .52),
    ('rough_linen', '1k', 2.0, .95),
    ('asphalt_02', '1k', 1.25, .65),
]


def pack(folder):
    page = np.empty((2048, 3072, 3), dtype=np.uint8)
    for i, (name, res, relief, contrast) in enumerate(SCANS):
        def read(kind):
            with Image.open(folder / f'{name}-{res}-{kind}.jpg') as pic:
                if name == 'snow_02':
                    # Use the clear snow in the middle of the survey. The
                    # board and boot marks themselves come from gameplay.
                    pic = pic.crop((492, 492, 1556, 1556))
                data = np.asarray(pic.convert('RGB').resize((960, 960), Image.Resampling.LANCZOS),
                                  dtype=np.float32) / 255
            if name == 'snow_02':
                # Crossfade opposite edges of the crop before tiling it.
                for _ in range(2):
                    border = data[:48].copy()
                    fade = np.linspace(0, 1, len(border))[:, None, None]
                    seam = (border + data[:-49:-1]) * .5
                    data[:48] = seam + (border - seam) * fade
                    data[:-49:-1] = seam + (data[:-49:-1] - seam) * fade
                    data = data.swapaxes(0, 1)
            return np.rot90(data) if name == 'rough_wood' else data

        color = (read('Diffuse') ** 2.2).mean(axis=2)
        ao = read('arm')[:, :, 0]
        normal = read('nor_gl')[:, :, :2] * 2 - 1
        if name == 'rough_wood':
            normal = np.stack((-normal[:, :, 1], normal[:, :, 0]), axis=2)
        light = ((color + .008) / (color.mean() + .008)) ** contrast * ao ** .7
        light /= light.mean()
        packed = np.dstack((normal * relief, light - 1))
        pixels = np.rint(np.clip(packed * 127 + 128, 0, 255)).astype(np.uint8)
        x, y = i % 3 * 1024, i // 3 * 1024
        page[y:y+1024, x:x+1024] = np.pad(pixels, ((32, 32), (32, 32), (0, 0)), mode='wrap')
        print(name, 'RMS', packed.std(axis=(0, 1)).round(3))
    # All three channels carry geometry or shading data. Keep full chroma.
    target = Path(__file__).resolve().parents[1] / 'public/village/detail.jpg'
    Image.fromarray(page).save(target, quality=86, subsampling=0, optimize=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('sources', type=Path)
    pack(cli.parse_args().sources)
