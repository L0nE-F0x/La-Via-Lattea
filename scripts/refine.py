"""Fuse regional bare-earth relief with the far-field DEM in atlas metres.
Run after regional.py. Keep the source cache outside public/.
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from rasterio.merge import merge
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from regional import ROWS, COLUMNS, ICE
from towns.districts import STUDY
import grids

W, H, SCALE = 4224, 3456, 5
WEST, NORTH = -14720, -8640


def coverage(atlas):
    mask = Image.new('L', (W, H))
    draw = ImageDraw.Draw(mask)
    def pixel(p):
        return (round((p[0]-WEST)/SCALE), round((p[1]-NORTH)/SCALE))
    for line in [r['p'] for r in atlas['runs'] + atlas['lifts']] + [atlas['road']]:
        draw.line(list(map(pixel, line)), fill=1, width=2)
    for place in atlas['areas'] + atlas['huts']:
        draw.point(pixel(place['p']), fill=1)
    draw.rectangle([pixel((-2100,-2200)), pixel((2900,4100))], fill=1)
    # Routes alone miss large parts of each village. In particular the
    # Pattemouche lift and La Ruà are almost four kilometres apart.
    for district in STUDY.values():
        draw.polygon([pixel(p) for p in district.exterior.coords], fill=1)
    # Keep full detail in the woods, village and bowls between pistes,
    # tapering gently back to the broader DEM beyond the resort.
    t = np.clip((108-distance_transform_edt(np.asarray(mask)==0))/52, 0, 1)
    return (t*t*(3-2*t)).astype('f4')


def field(raster):
    good = (raster > 400) & (raster < 4000)
    border = distance_transform_edt(np.pad(good,1))[1:-1,1:-1]
    weights = np.clip((border-1)/12,0,1).astype('f4')
    data = np.where(good, raster, 0)
    def sample(i, j):
        xy = [i, j]
        return map_coordinates(data, xy, order=1), map_coordinates(weights, xy, order=1)
    return sample


def refine(folder):
    dem, geo = merge([folder/f'ice-{x}-{y}.tif' for x, y, _ in ICE])
    italy = field(dem[0])
    france = field(np.block([[np.fromfile(folder/f'ign-{x}-{y}.bil', '<f4').reshape(256,256)
                              for x in COLUMNS] for y in ROWS]))
    project = Transformer.from_crs(4326,32632,always_xy=True)
    background = grids.heights().astype('f4')/8
    fade = coverage(json.loads(Path('public/atlas.json').read_text()))
    delta = np.zeros((H,W),dtype='f4')
    for row in range(0,H,144):
        z,x = np.mgrid[row:row+144,0:W] * SCALE
        z += NORTH
        x += WEST
        lon,lat = 6.88+x/78900,44.96-z/111130
        e,n = project.transform(lon,lat)
        i,iw = italy((n-geo.f)/geo.e-.5,(e-geo.c)/geo.a-.5)
        f,fw = france(((90-lat)*16384/180-ROWS.start)*256-.5,
                      ((180+lon)*16384/180-COLUMNS.start)*256-.5)
        base = map_coordinates(background,[(z+24576)/24,(x+32768)/24],order=1)
        # Prefer the Italian grid on the Italian side of the border. When
        # both surveys cover the same ridge, keep a continuous cross-fade.
        fw *= (1-iw)
        delta[row:row+144] = (i-base)*iw+(f-base)*fw
    delta = gaussian_filter(delta,.43)*fade
    print('Correction in metres', np.percentile(delta,[0,1,50,99,100]))
    # Residual in sixteenths of a metre, predicted from left, above and
    # above-left. Zero runs compress cheaply away from the ski area.
    d = np.rint(delta * 16).astype('<i2')
    d[:,1:] -= d[:,:-1]
    d[1:] -= d[:-1]
    grids.save('detail',d)


if __name__ == '__main__':
    refine(Path(sys.argv[1]))
