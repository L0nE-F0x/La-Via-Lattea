"""Collect public survey material once into a local, non-game cache.

    python scripts/towns/sources.py /path/outside/repo [piemonte ign osm anncsu canopy]
"""
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# ISTAT, Elenco comuni italiani. A strip south of Sestriere is over the
# Sauze di Cesana boundary. Oulx covers the north edge of Jouvenceaux.
TOWNS = {
    '001263': 'Sestriere', '001201': 'Pragelato', '001259': "Sauze d’Oulx",
    '001074': 'Cesana Torinese', '001087': 'Claviere',
    '001258': 'Sauze di Cesana', '001175': 'Oulx',
}
BDTRE = ('https://www.datigeo-piem-download.it/static/regp01/BDTRE2026_VECTOR/'
         'BDTRE_DATABASE_GEOTOPOGRAFICO_2026-LIMI_COMUNI_10_GAIMSDWL-{}-EPSG32632-GPKG.zip')
IGN = 'https://data.geopf.fr/wfs/ows'
REGIONS = ['italy/nord-ovest', 'france/provence-alpes-cote-d-azur']
GEO = 'https://download.geofabrik.de/europe/'
HTTP = requests.Session()
HTTP.mount('https://', HTTPAdapter(max_retries=Retry(
    total=4, backoff_factor=2, status_forcelist=[429, 502, 503, 504])))


def digest(path, algorithm='sha256'):
    with path.open('rb') as f:
        return hashlib.file_digest(f, algorithm).hexdigest()


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def get(cache, name, url, params=None):
    """Cache atomically. A second run reads the same snapshot even when upstream changes."""
    path = cache / name
    receipt = cache / (name + '.source.json')
    if path.exists() and receipt.exists():
        old = json.loads(receipt.read_text())
        if old['sha256'] != digest(path):
            raise ValueError('Local input changed: ' + str(path))
        return path
    if path.exists():  # Manually prefetched downloads are allowed inputs.
        when = datetime.fromtimestamp(path.stat().st_mtime, timezone.utc)
        link = requests.Request('GET', url, params=params).prepare().url
        modified = None
    else:
        print('Fetching', name, flush=True)
        tmp = cache / (name + '.fetch')
        with HTTP.get(url, params=params, stream=True, timeout=(15, 120)) as response:
            response.raise_for_status()
            modified = response.headers.get('Last-Modified')
            link = response.url
            with tmp.open('wb') as stream:
                for chunk in response.iter_content(1024 * 256):
                    stream.write(chunk)
        tmp.replace(path)
        when = datetime.now(timezone.utc)
    write(receipt, dict(url=link, fetched=when.date().isoformat(), modified=modified, sha256=digest(path)))
    return path


def anncsu(root):
    url = 'https://anncsu.open.agenziaentrate.gov.it/age-inspire/opendata/anncsu/getds.php?INDIR_PIEM'
    return get(root, 'anncsu-piemonte.zip', url)


def piemonte(root):
    for istat in TOWNS:
        zip_path = get(root, istat + '.zip', BDTRE.format(istat))
        with ZipFile(zip_path) as archive:
            file, = [f for f in archive.namelist() if f.endswith('.gpkg')]
            (root / (istat + '.gpkg')).write_bytes(archive.read(file))


def ign(root):
    # Includes all of Montgenèvre's village and the Colletto Verde road.
    for layer in ['batiment', 'troncon_de_route', 'zone_d_activite_ou_d_interet',
                  'toponymie', 'erp', 'transport_par_cable', 'equipement_de_transport',
                  'construction_surfacique', 'cimetiere', 'terrain_de_sport',
                  'surface_hydrographique', 'zone_de_vegetation']:
        start = 0
        seen = set()
        while True:
            params = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature',
                          TYPENAMES='BDTOPO_V3:' + layer, outputFormat='application/json',
                          SRSNAME='EPSG:4326', BBOX='6.692,44.914,6.750,44.946,CRS:84',
                          count=1000, startIndex=start)
            if layer != 'toponymie':
                params['sortBy'] = 'cleabs'
            path = get(root, f'ign-{layer}-{start}.json', IGN, params)
            data = json.loads(path.read_text())
            if 'features' not in data:
                raise ValueError(f'Unexpected WFS response in {path}')
            n = len(data['features'])
            print('  ', layer, n, 'of', data['numberMatched'], flush=True)
            seen.update(f['id'] for f in data['features'])
            start += n
            if start == int(data['numberMatched']):
                break
            if not n or len(seen) != start:
                raise ValueError(f'Unstable pagination on {layer}')
            time.sleep(0.8)


# All nine study areas fit in this one WRI / Meta zoom-10 quadkey.
CANOPY = '1202230011'


def canopy(root):
    prefix = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/'
    return get(root, 'wri2-' + CANOPY + '.tif', prefix + CANOPY + '.tif')


def osm(root):
    for region in REGIONS:
        name = region.split('/')[-1] + '-latest.osm.pbf'
        url = GEO + region + '-latest.osm.pbf'
        expected = get(root, name + '.md5', url + '.md5').read_text().split()[0]
        path = get(root, name, url)
        if digest(path, 'md5') != expected:
            raise ValueError(f'Geofabrik checksum mismatch, refresh {name} and its checksum together')


if __name__ == '__main__':
    cache = Path(sys.argv[1])
    cache.mkdir(exist_ok=True, parents=True)
    for source in sys.argv[2:] or ['piemonte', 'ign', 'osm', 'anncsu', 'canopy']:
        {'piemonte': piemonte, 'ign': ign, 'osm': osm, 'anncsu': anncsu, 'canopy': canopy}[source](cache)
