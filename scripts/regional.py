"""Fetch the public regional products, outside the game folder.

Usage: python scripts/regional.py CACHE_DIR
The game ships a small derivative. No network access at play time.
"""
from pathlib import Path
from zipfile import ZipFile
import sys

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

WCS = 'https://geomap.reteunitaria.piemonte.it/ws/taims/rp-01/taimsdtmwcs/wcs_ice_2009_2011_dtm'
IGN = 'https://data.geopf.fr/wmts'
TOWN = ('https://www.datigeo-piem-download.it/static/regp01/BDTRE2026_VECTOR/'
        'BDTRE_DATABASE_GEOTOPOGRAFICO_2026-LIMI_COMUNI_10_GAIMSDWL-001263-EPSG32632-GPKG.zip')
X0, Y0 = 321748, 4971671
# Keep the original four requests reproducible. An overlapping fifth
# window covers the upper Chisone valley east of the original mosaic.
ICE = [(x, y, 8000) for x in (X0, X0+8000) for y in (Y0, Y0+9500)]
ICE.append((333748, 4981171, 7000))
COLUMNS, ROWS = range(16993,17003), range(4098,4106)


def retrieve(folder):
    session = requests.Session()
    session.mount('https://', HTTPAdapter(max_retries=Retry(
        total=4, backoff_factor=1.1, status_forcelist=(429, 500, 502, 503, 504))))
    folder.mkdir(exist_ok=True, parents=True)

    def fetch(name, url, params, valid):
        path = folder / name
        if path.is_file() and valid(path.read_bytes()):
            return path
        print(name, flush=True)
        r = session.get(url, params=params, timeout=90)
        if url == IGN and r.status_code == 404:  # wholly outside French coverage
            path.write_bytes(bytes(256 * 256 * 4))
            return path
        r.raise_for_status()
        if not valid(r.content):
            raise ValueError(f'Unexpected response for {name}')
        path.write_bytes(r.content)
        return path

    # ICE WCS in native UTM zone 32, aligned on the source cell edges.
    for x, y, span in ICE:
        fetch(f'ice-{x}-{y}.tif', WCS, dict(
            service='WCS',request='GetCoverage',version='1.0.0',coverage='DTM',
            crs='EPSG:32632',bbox=f'{x},{y},{x+span},{y+9500}',resx=5,resy=5,
            format='GEOTIFF_16'),lambda data:data[:2] in (b'II',b'MM'))

    town = fetch('ses26.zip',TOWN,{},lambda data:data[:2]==b'PK')
    with ZipFile(town) as archive:
        name, = [n for n in archive.namelist() if n.endswith('.gpkg')]
        (folder/'ses26.gpkg').write_bytes(archive.read(name))

    # A single map extract includes the ski area outlines and hotel footprints.
    fetch('sest-osm.json', 'https://api.openstreetmap.org/api/0.6/map.json',
          {'bbox': '6.876,44.933,6.904,44.957'}, lambda data:b'"elements"' in data)

    # Normal heights, not the surface model that includes trees and buildings.
    for y in ROWS:
        for x in COLUMNS:
            fetch(f'ign-{x}-{y}.bil',IGN,dict(
                SERVICE='WMTS',REQUEST='GetTile',VERSION='1.0.0',
                LAYER='ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', STYLE='normal',
                TILEMATRIXSET='WGS84G_6_14',TILEMATRIX=14,TILEROW=y,TILECOL=x,
                FORMAT='image/x-bil;bits=32'),lambda data:len(data)==256*256*4)


if __name__ == '__main__':
    retrieve(Path(sys.argv[1]))
