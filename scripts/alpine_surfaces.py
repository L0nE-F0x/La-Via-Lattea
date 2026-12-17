"""Build repeating material atlases and cylindrical reflection probes for the villages.

python scripts/alpine_surfaces.py SOURCE_FOLDER [PROBE_FOLDER]
The Poly Haven inputs are 1K Diffuse, nor_gl and arm JPEGs. See docs/phase7/materials.md.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / 'public' / 'village'
SCANS = [
    ('rough_wood', 1.15, 1.65, .44, .77),
    ('weathered_brown_planks', 1.18, 1.25, .51, .82),
    ('rustic_stone_wall', 1.46, 1.35, .73, .95),
    ('rough_plaster_03', .86, .76, .70, .92),
]


def atlas(root):
    # Two textures shared across buildings. Both use linear, non-colour
    # storage. Each 1024 cell includes a toroidal gutter for mip filtering.
    color = np.empty((2048, 2048, 3), np.uint8)
    detail = np.empty_like(color)
    for i, (name, contrast, strength, lo, hi) in enumerate(SCANS):
        def read(kind):
            with Image.open(root / f'{name}-{kind}.jpg') as pic:
                data = np.asarray(pic.convert('RGB').resize((960, 960), Image.Resampling.LANCZOS), dtype=np.float32)
            if i == 0:
                data = np.rot90(data)
            return data / 255
        albedo = read('Diffuse') ** 2.2
        arm = read('arm')
        normal = read('nor_gl') * 2 - 1
        if i == 0:
            normal[:, :, :2] = np.stack((-normal[:, :, 1], normal[:, :, 0]), axis=-1)
        normal[:, :, :2] *= strength
        normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 0.01)
        shade = ((albedo + 0.004) / (albedo.mean(axis=(0, 1)) + .004)) ** contrast
        shade *= np.clip(arm[:, :, :1], .24, 1) ** .68
        # Encode relative reflectance in square root space. 0.5 means 1x.
        paint = np.sqrt(shade) * .5
        rough = arm[:, :, 1]
        a, b = np.percentile(rough, [5, 95])
        finish = lo + (hi - lo) * np.clip((rough - a) / max(.08, b - a), 0, 1)
        surface = np.dstack((normal[:, :, :2] * .5 + .5, finish))
        x, y = 1024*(i%2), 1024*(i//2)
        for src, dest in [(paint, color), (surface, detail)]:
            pixels = np.rint(np.clip(src, 0, 1)*255).astype(np.uint8)
            dest[y:y+1024,x:x+1024] = np.pad(pixels, ((32,32),(32,32),(0,0)),mode='wrap')
        print(name, 'linear multiplier p5/p50/p95', np.percentile(shade, [5,50,95]).round(3),
              'roughness', finish.min(), finish.max(), 'dielectric')
    Image.fromarray(color).save(OUT/'surfaces.webp',quality=88,method=5)
    Image.fromarray(detail).save(OUT/'relief.jpg',quality=87,subsampling=0,optimize=True)


def probes(root):
    # Camera 0 looks south (+Z). Image right is west (-X). Four square
    # 90 degree faces per site cover a complete turn. Sample at texel centres.
    size = 1536
    strip = 384
    names = ['col','square'] + [f'base{i}-' for i in range(1,9)]
    result = np.zeros((len(names)*strip, size, 3), dtype=np.uint8)
    phase = (np.arange(size)+.5)*4/size
    face = np.floor(phase+.5).astype(int)
    angle = (phase-face)*np.pi/2
    height = (.5-(np.arange(strip)+.5)/strip)*1.6
    for j, name in enumerate(names):
        for i in range(4):
            with Image.open(root/f'{name}{i}.png') as pic:
                source = np.asarray(pic.convert('RGB'))
            assert source.shape[0] == source.shape[1]
            n = source.shape[0]
            ids = np.where(face%4==i)[0]
            u = np.clip((.5+.5*np.tan(angle[ids]))*n, 0,n-1).astype(int)
            v = np.clip((.5-.5*height[:,None]/np.cos(angle[ids]))*n, 0,n-1).astype(int)
            result[j*strip:(j+1)*strip,ids] = source[v,u]
    Image.fromarray(result).save(OUT/'skyline.webp',quality=85,method=5)


if __name__ == '__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('sources',type=Path)
    cli.add_argument('probes',type=Path,nargs='?')
    args=cli.parse_args()
    OUT.mkdir(exist_ok=True)
    atlas(args.sources)
    if args.probes:
        probes(args.probes)
