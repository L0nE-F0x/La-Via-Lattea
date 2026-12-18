"""One public WMS map per view for private visual checks. Never ship the photos."""
import sys
from pathlib import Path
from PIL import Image

from coordinates import wgs84
from sources import get

IT = 'https://wms.pcn.minambiente.it/ogc'
FR = 'https://data.geopf.fr/wms-r/wms'

# Match the centre and approximate ground width of the top views in views.mjs.
FRAMES = {
    'sestriere': (-145, 215, 830), 'borgata': (1130, -1200, 620),
    'sestriere-regina': (-14, 270, 51),
    'sestriere-assietta': (-282, 167, 166), 'sestriere-principi': (-447, 1096, 123),
    'sestriere-garnel': (-433, 686, 87), 'sestriere-municipio': (-249, 253, 89),
    'borgata-centre': (1202, -1350, 106), 'borgata-sport': (1060, -1216, 85),
    'borgata-amber': (880, -1084, 105),
    'borgata-nuova': (839, -945, 45), 'borgata-trebials': (810, -867, 42),
    'borgata-argento': (1014, -1091, 38), 'borgata-cassa': (870, -962, 51),
    'borgata-front': (852, -1018, 118),
    'borgata-colle': (899, -1069, 63),
    'borgata-sciatori': (1238, -1442, 46), 'borgata-nube': (1054, -1136, 48),
    'borgata-banchetta': (1130, -1280, 67),
    'pragelato': (3105, -3270, 710), 'pragelato-village': (4680, -5700, 1450),
    'sauze': (-1530, -7350, 900), 'jouvenceaux': (-2440, -7120, 525),
    'sansicario': (-5050, -620, 1140), 'cesana': (-6920, 720, 1030),
    'claviere': (-10150, 2310, 660), 'montgenevre': (-12455, 3160, 790)
}


def photo(cache, tag, frame):
    x, z, distance = frame
    dz = round(distance * 0.55431)
    dx = dz * 16 / 9
    west, north = wgs84(x-dx, z-dz)
    east, south = wgs84(x+dx, z+dz)
    is_france = tag.split('-')[0] == 'montgenevre'
    fields = dict(SERVICE='WMS', REQUEST='GetMap', VERSION='1.3.0',
                  FORMAT='image/jpeg', WIDTH=2048, HEIGHT=1152, STYLES='')
    if is_france:
        fields.update(CRS='CRS:84', BBOX=f'{west},{south},{east},{north}',
                      LAYERS='ORTHOIMAGERY.ORTHOPHOTOS')
    else:
        fields.update(CRS='EPSG:4326', BBOX=f'{south},{west},{north},{east}',
                      LAYERS='OI.ORTOIMMAGINI.2012.32')
        fields = {'map': '/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map', **fields}
    p = get(cache, tag+'-orthophoto.jpg', FR if is_france else IT, fields)
    with Image.open(p) as picture:
        assert picture.size == (2048, 1152) and picture.getextrema()[0][1] - picture.getextrema()[0][0] > 70


if __name__ == '__main__':
    root = Path(sys.argv[1])
    root.mkdir(exist_ok=True, parents=True)
    for name, bounds in FRAMES.items():
        photo(root, name, bounds)
