"""Civic access points where the municipality supplied coordinates.

The access number identifies a doorway or an access to a compound, not the
individual shop. Never infer an operator from a street number. Keep the
survey method because Italian codes 4 and 5 can be quite imprecise.
"""

import csv
import re
from datetime import datetime
from functools import lru_cache
from zipfile import ZipFile

import shapely as g
from districts import MUNICIPALITIES, STUDY
from sources import anncsu


@lru_cache
def italian(root):
    municipalities = {k.encode('ascii') for k in MUNICIPALITIES if k != 'fr'}
    records = []
    with ZipFile(anncsu(root)) as data:
        (filename,) = data.namelist()
        stamp = re.fullmatch(r'INDIR_PIEM_(\d{8})\.csv', filename)
        if not stamp:
            raise ValueError('Unknown address file')
        day = datetime.strptime(stamp[1], '%Y%m%d').date().isoformat()
        with data.open(filename) as lines:
            header = next(lines).decode('utf-8-sig')
            if not header.startswith('CODICE_COMUNE;CODICE_ISTAT;'):
                raise ValueError('Check the national civic register format')
            # Filter the regional file before decoding. Only those public
            # street numbers inside a study area can enter the game.
            selected = (v.decode('utf8') for v in lines if v[5:11] in municipalities)
            for row in csv.DictReader(selected, fieldnames=header.strip().split(';'), delimiter=';'):
                if not row['CIVICO'] or not row['COORD_X_COMUNE'] or not row['COORD_Y_COMUNE']:
                    continue
                x = (float(row['COORD_X_COMUNE'].replace(',', '.')) - 6.88) * 78900
                z = (44.96 - float(row['COORD_Y_COMUNE'].replace(',', '.'))) * 111130
                key = 'anncsu/' + row['CODICE_ISTAT'] + '/' + row['PROGRESSIVO_ACCESSO']
                street = row['ODONIMO'].title()
                number = row['CIVICO'] + row['ESPONENTE']
                records.append((key, day, street, number, row['METODO'], g.Point(x, z)))
    return records


def records(root, town):
    if town == 'montgenevre':
        return
    for key, day, street, number, method, p in italian(root):
        if town in MUNICIPALITIES[key.split('/')[1]] and STUDY[town].covers(p):
            yield key, day, street, number, method, p
