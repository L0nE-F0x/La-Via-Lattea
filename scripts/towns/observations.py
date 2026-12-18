"""Visual interpretations. None of these overrides is a measured height.

Use stable source features to select facades. Names, geometry and dates of
the source features are read separately. Images are never packaged or baked.
"""

from dataclasses import dataclass
import math

import numpy as np
from operators import UAPPALA, NEST, PRINCIPI, GRAND
from cesana import MUNICIPIO, PARISH, FRAITEVE, CHABERTON
from references import DIOCESE, ASSUNTA, OLYMPIC_GROUND
from inventory import number, mapped
from sauze import TORRE, PARISH as SAUZE_PARISH, FRESCO, PIAZZA as ASSIETTA, LODGE, K2, CAPRICORNO, CHEZ, MARTIN
from valley_guide import PASSET, GOFREE_DINING
from montgenevre import PAGES as MONTGENEVRE, SOHO


@dataclass(frozen=True)
class Observation:
    url: str
    levels: int
    roof: str
    finish: str
    colour: str
    checked: str = '2026-12-17'
    landmark: str = ''
    eave: float = 0
    pitch: float = 0
    group: bool = False


PACIS = (
    'https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/'
    'cappella-della-madonna-regina-pacis-6473-1-63118d095448cd112c232e2c8f679a47'
)
HALL = 'https://www.comune.sestriere.to.it/it-it/vivere-il-comune/scheda'
CHURCH = (
    'https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/'
    'chiesa-parrocchiale-di-sant-edoardo-6475-1-f9e866f7cd2d2c60'
)
CLOCK = 'https://www.archilovers.com/projects/15828/torre-dell-orologio-progetto-delle-strutture.html'
PIAZZA_CLOCK = 'https://www.gilardi.it/project/torre-orologio-sestriere/'
OLYMPIC = (
    'https://www.lastampa.it/torino/2025/11/12/news/sestriere_villaggio_olimpico_in_vendita-15392581/'
)
DRUMS = 'https://www.aurumhotels.it/hotel-torri/photogallery.html'
TOWER = 'https://sestriere.it/dove-dormire/'
GRAN = 'https://www.gruppoabc.it/en/accommodation/hotel-gran-roc/hotel.html'
PALACE = 'https://www.hoteles.com/en/ho341873/resort-palace-sestriere-1-e-2-sestriere-italy/'
COL = 'https://www.gruppoabc.it/en/accommodation/hotel-du-col/hotel.html'
PIAZZA = 'https://sestriere.it/sestriere-sold-out/'
SAVOY = 'https://hotelsavoysestriere.com/en/story-of-sestriere/'
FRAITEVE = (
    'https://reserving.com/hotels/europe/italy/piedmont/turin/sestriere/il-fraitevino-hotel-bed-breakfast'
)
CRISTALLO = 'https://www.hotelcristallosestriere.com/it/'
MUSEUM = 'https://www.museotorino2006.com/foto-gallery.html'
HERMITAGE = 'https://www.eurospin-viaggi.it/hotel_hermitage_6'
VALLEVERDE = 'https://www.happy.rentals/vacation-rental/12665-studio-valleverde-26b'
BANCHETTA = 'https://www.sestriere2000.com/index.htm'
SCUOLA = 'https://www.scuolasciborgata.com/it/scuola-sci-sestriere-borgata-chi-siamo'
SCIATORI = 'https://www.sciatorihotel.it/'
TEIT = 'https://teit.it/'
PIZZERIA = 'https://www.pizzeriaristoranteteit.com/'
NUBE = 'https://hoescape.com/hotels/nube-d-argento'
RESIDENCE = 'https://www.dltviaggi.it/it/montagna/piemonte/borgata-sestriere/residence-nube-dargento'
CAPRET = 'https://www.mycia.it/menu/sestriere/bar-ristorante-il-capret-jX7HZhD0R'
SMART_POINTS = 'https://www.vialattea.it/news/scopri-i-nuovi-smart-points-vialattea/'
CHISONETTO = 'https://www.jetcamp.com/nl/italie/camping-chisonetto/'

# Estimated visible storeys of the street wing and roof above that wing.
# The tall drums at three complexes have their own massing and survey.
SITES = {
    '001259/edifc/969': Observation(
        FRESCO, 1, 'gabled', 'chapel', 'f0dbb6', '2026-12-18','antonio',eave=4.62,pitch=0.463
    ),
    '001259/edifc/966': Observation(
        CHEZ+'gallery', 2, 'gabled', 'masonry', 'd0a676', '2026-12-18','cheznous',eave=5.42,pitch=0.49
    ),
    '001259/edifc/691': Observation(
        MARTIN, 3, 'gabled', 'hotel', 'edc777', '2026-12-18',eave=8.71,pitch=0.464
    ),
    '001259/edifc/198': Observation(
        ASSIETTA, 4, 'gabled', 'hotel', 'f7f0da', '2026-12-18','assietta',eave=12.76,pitch=0.471
    ),
    '001259/edifc/192': Observation(
        K2, 6, 'flat', 'modern', 'c7b6a4', '2026-12-18',eave=17.99
    ),
    '001259/edifc/925': Observation(
        LODGE, 4, 'flat', 'modern', 'fbefe5', '2026-12-18','chabertonlodge',eave=13.96
    ),
    '001259/edifc/956': Observation(
        CAPRICORNO+'orsa-maggiore-cafe/', 3, 'gabled', 'timber', '643622', '2026-12-18','capricorno',eave=7.03,pitch=0.48
    ),
    '001259/edifc/924': Observation(
        TORRE, 10, 'flat', 'modern', 'fcfaf6', '2026-12-18','latorre',eave=31.82
    ),
    '001259/edifc/951': Observation(
        SAUZE_PARISH, 2, 'gabled', 'chapel', 'edd7ad', '2026-12-18','sauzeparish',eave=6.36,pitch=0.531
    ),
    '001074/edifc/1738': Observation(
        PARISH, 3, 'gabled', 'chapel', 'e3c69b', '2026-12-18','battista',eave=8.07,pitch=0.49
    ),
    '001074/edifc/1750': Observation(
        MUNICIPIO, 3, 'hipped', 'stucco', 'f0daae', '2026-12-18','palazzocesana',eave=10.74,pitch=0.45
    ),
    '001074/edifc/1734': Observation(
        FRAITEVE, 5, 'gabled', 'hotel', 'e9dfd4', '2026-12-18', eave=13.53, pitch=0.38
    ),
    '001074/edifc/1742': Observation(
        CHABERTON, 4, 'hipped', 'hotel', 'dbbc97', '2026-12-18', eave=12.32,pitch=0.32
    ),
    'BATIMENT0000000315090587': Observation(
        MONTGENEVRE['church'], 3, 'gabled', 'chapel', 'd9c8a3', '2026-12-18','maurice',eave=8.85,pitch=0.56
    ),
    'BATIMENT0000000315091205': Observation(
        MONTGENEVRE['793684'], 1, 'gabled', 'chapel', 'c8b298', '2026-12-18','saintroch',eave=4.18,pitch=0.58
    ),
    'BATIMENT0000000315090678': Observation(
        MONTGENEVRE['793531'], 1, 'gabled', 'chapel', 'f2ebdc', '2026-12-18','douleurs',eave=4.02,pitch=0.66
    ),
    'BATIMENT0000000075664137': Observation(
        MONTGENEVRE['791886'], 1, 'gabled', 'chapel', 'edded0', '2026-12-18','sainteanne',eave=3.68,pitch=0.58
    ),
    'BATIMENT0000000351626304': Observation(
        SOHO, 2, 'flat', 'modern', 'be956b', '2026-12-18', 'durancia',eave=8.86
    ),
    'BATIMENT0000002000461237': Observation(
        SOHO, 1, 'flat', 'modern', 'ccc3b2', '2026-12-18',eave=3.27
    ),
    'BATIMENT0000000332442597': Observation(
        MONTGENEVRE['226275'],5,'gabled','meleze','e6d1b6','2026-12-18',eave=15.77,pitch=0.355
    ),
    '001201/edifc/175': Observation(
        PASSET, 3, 'gabled', 'hotel', 'fae6c7', '2026-12-18', 'passethotel', eave=8.07, pitch=0.39
    ),
    '001201/edifc/81': Observation(
        GOFREE_DINING, 2, 'gabled', 'stucco', 'f4d790', '2026-12-18', 'gofree', eave=5.76, pitch=0.56
    ),
    '001201/edifc/22': Observation(
        OLYMPIC_GROUND, 3, 'flat','modern','cbc4b4','2026-12-18','olimpico',eave=8.6
    ),
    'w972829256v1': Observation(
        OLYMPIC_GROUND, 4,'flat','modern','9c7146','2026-12-18',eave=13.1
    ),
    '001201/edi_min/41': Observation(
        OLYMPIC_GROUND, 2, 'flat','modern','936e49','2026-12-18',eave=6.5
    ),
    '001201/edi_min/31': Observation(
        OLYMPIC_GROUND, 3, 'flat','modern','936e49','2026-12-18',eave=9.6
    ),
    '001201/edi_min/30': Observation(
        OLYMPIC_GROUND, 2,'flat','modern','a68a72','2026-12-18',eave=5.7
    ),
    '001201/edifc/1167': Observation(
        ASSUNTA, 3, 'gabled', 'chapel', 'f5efe1', '2026-12-18', 'assunta', eave=8.27, pitch=0.46
    ),
    '001263/edifc/143': Observation(
        CAPRET, 1, 'gabled', 'stucco', 'f9f7ef', '2026-12-18', 'capret', eave=3.887, pitch=0.367
    ),
    # The terminal canopies and individual structures have separate
    # records. The photographs give only the style of this group. The
    # service in the recess at the ticket office has a resort source.
    '001263/edifc/141': Observation(
        SMART_POINTS, 1, 'flat', 'stucco', 'e7dcca', '2026-12-18', 'cassabg', eave=3.803, group=True
    ),
    '001263/edifc/13': Observation(
        'https://gpsnetwork.it/wp-content/uploads/2018/03/Ski-Passion-2017-2018.pdf#page=58',
        1,
        'gabled',
        'timber',
        '523527',
        '2026-12-18',
        'gabbiotto',
        eave=2.623,
        pitch=0.373,
        group=True,
    ),
    '001263/edifc/187': Observation(
        'https://turismotorino.org/it/visita/cosa-fare-e-vedere/outdoor/seggiovia-nube-dargento/',
        1,
        'gabled',
        'timber',
        '5f3c2e',
        '2026-12-18',
        'casello',
        eave=3.0,
        pitch=0.391,
        group=True,
    ),
    # Via del Colle. The camping pitches and adjoining amber apartments
    # are district patterns rather than 125 individual photo matches.
    # Three balcony tiers sit between the partly exposed ground floor
    # and the upper gallery. The photograph shows a very shallow roof.
    '001263/edifc/221': Observation(
        HERMITAGE, 5, 'gabled', 'modern', 'fffaf2', landmark='hermitage', eave=13.62, pitch=0.14
    ),
    '001263/edifc/624': Observation(
        BANCHETTA, 3, 'gabled', 'savoy', 'f1e4d2', landmark='banchetta', pitch=0.377
    ),
    '001263/edifc/634': Observation(
        SCIATORI, 3, 'gabled', 'savoy', 'e2d7c1', landmark='sciatori', eave=7.786, pitch=0.449
    ),
    '001263/edifc/175': Observation(
        SCUOLA, 2, 'skillion', 'timber', '583a2e', landmark='scuolabg', eave=3.442, pitch=0.169
    ),
    # On the court, the basement is fully exposed below the lodgings.
    '001263/edifc/177': Observation(
        PIZZERIA, 3, 'gabled', 'stucco', 'd8caba', landmark='teit', eave=6.64, pitch=0.365
    ),
    # The low commercial building at the road, visible with the sign
    # for L'Teit. No claim about the tenant of the roadside building.
    '001263/edifc/152': Observation(
        TEIT, 1, 'gabled', 'stucco', 'baaea0', landmark='corteteit', eave=4, pitch=0.443
    ),
    '001263/edifc/341': Observation(
        RESIDENCE, 3, 'gabled', 'savoy', 'f7efdb', landmark='nube', eave=8.51, pitch=0.338
    ),
    '001263/edifc/424': Observation(NUBE, 3, 'gabled', 'savoy', 'f7efdb', eave=9.02, pitch=0.338),
    '001263/edifc/514': Observation(NUBE, 2, 'gabled', 'savoy', 'e9e3d8', eave=6.02, pitch=0.337),
    '001263/edifc/639': Observation(
        DIOCESE, 1, 'gabled', 'church', 'f6efd9', landmark='visitazione', eave=4.45, pitch=0.495
    ),
    '001263/edifc/130': Observation(CLOCK, 2, 'flat', 'galleria', 'efecdf'),
    '001263/edifc/49': Observation(COL, 5, 'folded', 'du-col', '975638'),
    '001263/edifc/96': Observation(PIAZZA, 2, 'gabled', 'cinema', 'a48163'),
    '001263/edifc/164': Observation(PIAZZA, 5, 'gabled', 'louset', 'f1e1bb'),
    '001263/edifc/166': Observation(PIAZZA, 2, 'gabled', 'fraiteve', '986f54'),
    '001263/edifc/165': Observation(MUSEUM, 3, 'gabled', 'west', 'd6c7b6'),
    '001263/edifc/612': Observation(FRAITEVE, 4, 'hipped', 'loggia', 'c3825d'),
    '001263/edifc/163': Observation(CRISTALLO, 8, 'flat', 'cristallo', 'ac623b'),
    '001263/edifc/625': Observation(SAVOY, 5, 'gabled', 'savoy', 'faf5e9'),
    '001263/edifc/48': Observation(GRAN, 4, 'flat', 'gran-roc', 'd7d3c6'),
    '001263/edifc/604': Observation(PALACE, 6, 'flat', 'palace', '71675e'),
    '001263/edifc/205': Observation(PALACE, 6, 'flat', 'palace', '72675c'),
    '001263/edifc/609': Observation(TOWER, 1, 'flat', 'portico', 'f4ead9'),
    '001263/edifc/605': Observation(DRUMS, 2, 'flat', 'modern', 'f4efdf'),
    '001263/edifc/50': Observation(GRAND, 5, 'flat', 'grand', 'ce985a', landmark='grand'),
    '001263/edifc/614': Observation(NEST, 3, 'flat', 'nest', 'ac9e8d', landmark='nest'),
    '001263/edifc/603': Observation(PRINCIPI, 5, 'flat', 'principi', 'f5e6c7', landmark='principi'),
    # The low street wing and the terraces below the hotel rooms.
    '001263/edifc/616': Observation(PRINCIPI, 1, 'flat', 'annexe', 'c6b79f'),
    '001263/edi_min/2': Observation(PRINCIPI, 1, 'flat', 'terrace', 'aaa198'),
    '001263/edi_min/36': Observation(GRAND, 1, 'flat', 'terrace', 'c7b099'),
    '001263/edifc/606': Observation(UAPPALA, 2, 'flat', 'olympic-core', 'f5f1e9'),
    '001263/edifc/642': Observation(PACIS, 1, 'gabled', 'church', 'c4baa0', landmark='pacis'),
    '001263/edifc/629': Observation(CHURCH, 1, 'gabled', 'church', '85786d'),
    '001263/edifc/608': Observation(HALL, 3, 'flat', 'municipio', 'bbb9b3', landmark='municipio'),
    **{
        '001263/edifc/' + fid: Observation(OLYMPIC, levels, 'flat', 'olympic', 'f1f2e9')
        for fid, levels in [('610', 4), ('619', 4), ('620', 4), ('37', 4), ('623', 2), ('643', 2)]
    },
}


def circle(points):
    pts = np.array(points)
    a, b, c = np.linalg.lstsq(
        np.column_stack([pts * 2, np.ones(len(pts))]), np.sum(pts**2, axis=1), rcond=None
    )[0]
    return [round(float(a), 2), round(float(b), 2), round(math.sqrt(c + a * a + b * b), 2)]


def towers(root, town):
    if town != 'sestriere':
        return []
    result = []
    for key, day, shape, tags in mapped(root, town):
        way = key.split('v')[0]
        if way in ('w217624706', 'w707051738'):
            levels = int(number(tags['building:levels']))
            x, z = shape.centroid.coords[0]
            radius = math.sqrt(shape.area / math.pi)
            result.append(
                dict(
                    kind='rossa' if way == 'w217624706' else 'bianca',
                    ref=key,
                    day=day,
                    x=round(x, 2),
                    z=round(z, 2),
                    radius=round(radius, 2),
                    floors=levels,
                    pitch=3.05,
                    photo=DRUMS,
                    checked='2026-12-17',
                    estimates=['pitch', 'facade', 'roof'],
                )
            )
        elif way == 'w217624788':
            # Two cylindrical upper wings over the irregular podium are
            # indistinct in the ground-level polygon. Fit the two south arcs
            # of the OSM building and compare to the public 2012 orthophoto.
            coords = shape.exterior.coords[:-1]
            for left in (True, False):
                arc = [
                    (x, z) for x, z in coords if (x < -383 and z >= 517 if left else x > -362 and z >= 510)
                ]
                assert len(arc) >= 5
                x, z, r = circle(arc)
                assert 8 < r < 14
                result.append(
                    dict(
                        kind='atleti',
                        ref=key,
                        day=day,
                        x=x,
                        z=z,
                        radius=r,
                        floors=8,
                        pitch=3.05,
                        photo=UAPPALA,
                        checked='2026-12-17',
                        estimates=['center', 'radius', 'floors', 'pitch', 'facade', 'roof'],
                    )
                )
    assert len(result) == 4
    return result


def compare_positions(data):
    # A larger OSM site polygon sits northeast of the
    # regional walls. Retain both records and show the source discrepancy.
    for p in data['places']:
        if p['kind'] != 'church' or 'host' not in p:
            continue
        row = data['buildings'][p['host']]
        if row.get('model', {}).get('landmark') == 'pacis':
            row.setdefault('related', {}).update(p['source'])
            row['positionNote'] = (
                'Regional walls match the chapel approach. The OSM polygon extends northeast.'
            )
            p.setdefault('precision', []).append('The mapped site and surveyed footprint disagree.')
            row['model']['photoDetail'] = (
                'https://www.vitadiocesanapinerolese.it/chiesa/cronaca/'
                'a-sestriere-due-vescovi-per-i-100-anni-della-cappella-regina-pacis/'
            )
