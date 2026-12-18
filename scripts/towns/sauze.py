"""Public addresses shared by Sauze d'Oulx and its Jouvenceaux hamlet.

The municipality lists one location under several headings, even with
separate IDs for the same ski counter in winter and the bike shop in summer.
Read names and addresses only, explicitly distinguishing other settlements
and the mountain refuges. Never distribute contact information.
"""

import re
from urllib.parse import urljoin

from valley_guide import Record

MUNICIPAL = 'https://www.comune.sauzedoulx.to.it/it-it/vivere-il-comune/'
TORINO = 'https://turismotorino.org/it/visita/dove-dormire/'
PARISH = (
    MUNICIPAL
    + 'cosa-vedere/chiesa-parrocchiale-di-san-giovanni-battista-6462-1-74d10c4297dc87d8dce333ccc102bfba'
)
FONTE = MUNICIPAL + 'cosa-vedere/antica-fontana-di-sauze-d-oulx-43226-1-dfd48635dca06ed8dc074a62e0af9f8f'
MOLLINO = MUNICIPAL + 'cosa-vedere/chalet-mollino-43227-1-b27286483b14e31689ecf10a983616e1'
TORRE = MUNICIPAL + 'dove-dormire/hotel-torre-438-1-2ead186f084cd963a6789add447eaa8e'
ASSIETTA = 'https://www.albergoassietta.it/it/'
ANTONIO = 'https://www.chieseromaniche.it/Schede/1309-Sauze-d-Oulx-Sant-Antonio-Abate.htm'
PIAZZA = MUNICIPAL + 'dove-dormire/hotel-assietta-650-1-e38680854e23aa1179502f0a8a130307'
LODGE = MUNICIPAL + 'dove-dormire/chaberton-lodge-spa-53787-1-68cdcef9f5b4238cdab0ddab30b015d6'
K2 = MUNICIPAL + 'dove-dormire/hotel-k2-43070-1-924436b2725113297de31b88bd10008c'
ETOILE = MUNICIPAL + 'dove-dormire/hotel-etoile-des-neiges-43069-1-e09e2bc7353fbc66332850983c596e79'
MARTIN = MUNICIPAL + 'dove-dormire/hotel-martin-642-1-af274b76228f01e67aa6dbeb5a081ea5'
CAPRICORNO = 'https://chaletilcapricorno.it/'
FRESCO = 'https://www.vallesusa-tesori.it/it/luoghi/cappella-santantonio-abate/'
CHEZ = 'https://www.chaletcheznous.it/en/'
PAGES = {
    'operator-capricorno': CAPRICORNO,
    'jou-brasserie': 'https://turismotorino.org/visit/where-to-eat/jouvenceaux',
    'op-capri-orsa': CAPRICORNO + 'orsa-maggiore-cafe/',
    'op-capri-naskira': CAPRICORNO + 'naskira-restaurant/',
    'operator-cheznous': CHEZ,
    'sz-m-hotels': MUNICIPAL + 'dove-dormire',
    'sz-m-food': MUNICIPAL + 'dove-mangiare',
    'sz-m-stores': MUNICIPAL + 'shopping-aziende',
    'sz-church': PARISH,
    'sz-rc': ANTONIO,
    'sz-assietta': ASSIETTA,
    'operator-assietta': ASSIETTA + 'bar-e-ristorante/',
    'operator-latorre': 'https://www.gruppoabc.it/struttura/hotel-la-torre/',
    'operator-fauresport': 'https://www.fauresport.it/it/contattaci/',
    'operator-chabertonlodge': 'https://www.chabertonlodge.it/it/contatti',
    'operator-clotes': 'https://clotesskicenter.com/',
    **{
        'sz-' + slug: TORINO + slug
        for slug in (
            'etoile-des-neiges-1',
            'des-amis',
            'chalet-chez-nous',
            'one-room-1',
            'casa-perron',
            'sauze',
            'gran-baita',
            'appartamenti-piero-gros',
        )
    },
}

# Match by source ID across all three municipal sections. In particular
# the restaurant is on another level of the hotel at the same address.
MAP = {
    53787: 'n5036248771',
    43076: 'n5036248771',
    57720: 'n12137334583',
    650: 'n2345285715',
    44347: 'n12121088910',
    452: 'w403499240',
    440: 'n14351910147',
    43070: 'n12121114930',
    442: 'w674365959',
    43072: 'n14352122500',
    43077: 'n14351910176',
    444: 'n12137328510',
    445: 'w323688943',
    43073: 'w824172663',
    43074: 'n14352122498',
    43075: 'n14351910144',
    647: 'w676827391',
    438: 'n12974289007',
    648: 'n12121130465',
    43061: 'n14351910158',
    43090: 'n12137334584',
    43111: 'n3304644540',
    43116: 'n14351910171',
    43093: 'n2345283679',
    43127: 'n14351910179',
    43099: 'n3304650009',
    54317: 'w824172663',
    14674: 'n3304644539',
    43120: 'n14351910175',
    44335: 'n12121088911',
    43092: 'n6328414880',
    43107: 'w762717211',
    43079: 'n2345285715',
    43084: 'n6272289578',
    43088: 'n5036256059',
    43098: 'w597013616',
    53793: 'n12121114930',
    43100: 'n7810616985',
    43105: 'n3304642176',
    53794: 'n12974289007',
    43110: 'n12121114942',
    43115: 'n5036256064',
    43124: 'n14351910144',
    43125: 'n7728969171',
    44075: 'n14351836128',
    49802: 'n14351910145',
    43144: 'n6337945701',
    43145: 'n11951674917',
    43141: 'n14351836127',
    43138: 'n14351836126',
    43130: 'n14351910146',
    43133: 'n14351910180',
    60032: 'n14351910156',
    56910: 'n14351910173',
    43179: 'n6356545003',
    43180: 'n687483602',
    43928: 'n14351910178',
    43158: 'n2345283678',
    43147: 'w403499239',
    43146: 'n3304664197',
    43161: 'n2345283679',
    43948: 'n14351910179',
    54125: 'n9865472638',
    43153: 'n3304632122',
    43154: 'n687483603',
    43182: 'n6794593770',
    54760: 'w824172663',
}
NOTES = {
    53787: 'hotel outline and garden preferred over the access point on Via del Rio',
    445: 'map and municipal addresses disagree on 12 and 9, map pin retained',
    44335: 'map and municipal numbers disagree on 9 and 11, map pin retained',
    54125: 'map and municipal numbers disagree on 9 and 11',
    43075: 'hotel and café occupy the same complex, different civic numbers',
    43091: 'restaurant and hotel have different listed numbers',
    43158: 'verify the entrance on Via Clotes, map pin retained',
}
# Later heading links, linked services, unnumbered lodging outside both
# study polygons and trades without an identified retail front.
SKIP = {
    652,
    654,
    655,
    43052,
    44414,
    43121,
    43082,
    43083,
    43102,
    43085,
    43086,
    43087,
    43949,
    43108,
    43950,
    43113,
    43122,
    43951,
    43126,
    9332,
    43933,
    43162,
    43163,
    43164,
    49849,
    49850,
    49851,
    61648,
    61649,
    49799,
    49800,
    49803,
    49804,
    49805,
    43195,
    49794,
    43194,
    43185,
    43198,
    43201,
    43204,
    43205,
    43206,
    43207,
    43209,
    43189,
    43191,
    43943,
    49795,
}
HAMLET = {
    43066,
    451,
    452,
    43069,
    642,
    442,
    43057,
    43059,
    43062,
    43063,
    44620,
    43080,
    53795,
    43091,
    43142,
    49756,
    43147,
    43183,
}


def listings(root, town, html):
    seen = set()
    for page, kind in [('sz-m-hotels', 'stay'), ('sz-m-food', 'restaurant'), ('sz-m-stores', 'shop')]:
        url = PAGES[page]
        soup, day = html(root, page, url)
        for h in soup.select('h3.card-title'):
            link = urljoin(url, h.find_parent('a')['href'])
            code = int(re.search(r'-(\d+)-\d+-[a-f0-9]+$', link)[1])
            if code in SKIP or code in seen or (code in HAMLET) != (town == 'jouvenceaux'):
                continue
            seen.add(code)
            card = h.find_parent('div', class_='card-body')
            rows = {
                r.th.get_text(strip=True): r.td.get_text(' ', strip=True)
                for r in card.select('table tr')
                if r.th and r.td
            }
            addr = ' '.join(rows['Indirizzo'].replace(' ,', ',').split())
            addr = addr.replace('P.zza III Rgt Alpini', 'Piazza III Reggimento Alpini').replace(
                'Fraz. ', 'Frazione '
            )
            name = ' '.join(h.get_text(' ', strip=True).strip(' *').split())
            name = re.sub(r'^Noleggio attrezzatura invernale - ', '', name)
            name = name.replace('Hotel Park Hotel', 'Park Hotel').split(' - Rifugio')[0]
            category = h.find_previous('h2').get_text(strip=True).lower()
            tag = kind
            if kind == 'restaurant' and (name.startswith('Bar') or 'Wine Bar' in name or 'Pub' in name):
                tag = 'bar'
            if kind == 'shop' and category.startswith(
                ('agenzie', 'istituti', 'lavand', 'parruc', 'fotogr', 'impianti')
            ):
                tag = 'service'
            if code == 43183:
                assert category.startswith('tabaccherie')
                name = 'Tabaccheria ' + name
            record = Record(
                page, name, tag, addr, MAP.get(code, ''), NOTES.get(code, ''), preferred=code in (53787, 650)
            )
            yield record, name, addr, link, 'comune.sauzedoulx/' + str(code), day


SAUZE = (
    Record(
        'operator-capricorno', 'Il Capricorno', 'stay', 'Via Case Sparse, 21', 'n7179691934', operator=True
    ),
    Record(
        'op-capri-naskira',
        'Naskira Restaurant',
        'restaurant',
        'Via Case Sparse, 21',
        'n7179691932',
        operator=True,
    ),
    Record(
        'op-capri-orsa', 'Orsa Maggiore Cafè', 'bar', 'Via Case Sparse, 21', 'n7179691933', operator=True
    ),
    Record(
        'sz-church',
        'Chiesa Parrocchiale di San Giovanni Battista',
        'church',
        'Via della Chiesa, 8',
        'w593497750',
        'municipal contact address, map on the same page points to Via Assietta 22',
    ),
    Record(
        'operator-chabertonlodge', 'Chaberton Lodge', 'stay', 'Via del Rio, 15', 'n5036248771', operator=True
    ),
    Record(
        'operator-latorre', 'Hotel La Torre', 'stay', 'Via della Torre, 4', 'n12974289007', operator=True
    ),
    Record('sz-assietta', 'Hotel Assietta', 'stay', 'Piazza Assietta 4', 'n2345285715', operator=True),
    Record(
        'operator-fauresport', 'Faure Sport', 'shop', 'Piazza Assietta, 11', 'n11951674917', operator=True
    ),
    Record(
        'operator-clotes',
        'Clotes Ski Center',
        'shop',
        'via Clotes 24 bis',
        'n3304664197',
        'operator lists 24 bis at the lift, municipal and map addresses give 24',
        operator=True,
    ),
    Record('sz-sauze', 'Sauze', 'stay', 'Via Miramonti 12', 'w323688943'),
    Record(
        'sz-gran-baita',
        'Gran Baita',
        'stay',
        'Via Villaggio Alpino 21',
        'comune.sauzedoulx/439/hotelgranbaita',
    ),
)

JOUVENCEAUX = (
    Record(
        'jou-brasserie',
        'Jouvenceaux',
        'restaurant',
        r'Frz\. Jouvenceaux, 35',
        'comune.sauzedoulx/53795/ristorantebrasseriejouvenceaux',
        'tourism and municipal maps disagree, address only',
    ),
    Record(
        'operator-cheznous',
        'Chalet Chez Nous',
        'stay',
        'Frazione Jouvenceaux, 41',
        'comune.sauzedoulx/43066/hotelchaletcheznous',
        operator=True,
    ),
    Record('sz-rc', "Cappella di Sant'Antonio Abate", 'church', 'Frazione Jouvenceaux', 'w892735336'),
    Record(
        'sz-etoile-des-neiges-1',
        'Etoile Des Neiges',
        'stay',
        'Borgata Jouvenceaux 24',
        'comune.sauzedoulx/43069/hoteletoiledesneiges',
    ),
    Record(
        'sz-des-amis', 'Des Amis', 'stay', 'Frazione Jouvenceaux 131', 'comune.sauzedoulx/451/hoteldesamis'
    ),
    Record(
        'sz-chalet-chez-nous',
        'Chalet Chez Nous',
        'stay',
        'Frazione Jovenceaux 41',
        'comune.sauzedoulx/43066/hotelchaletcheznous',
    ),
    Record(
        'sz-one-room-1', 'One Room', 'stay', 'Frazione Jouvenceaux 35', 'comune.sauzedoulx/44620/oneroom'
    ),
    Record(
        'sz-casa-perron',
        'Casa Perron',
        'stay',
        'Frazione Jouvenceaux 85',
        'comune.sauzedoulx/43063/casevacanzaperron',
    ),
    Record(
        'sz-appartamenti-piero-gros',
        'Appartamenti Piero Gros',
        'stay',
        "Localita' Jouvenceux 5/A",
        'comune.sauzedoulx/43059/appartamentipierogros',
    ),
)


def la_torre(root, data):
    """Fit the cylindrical upper block separately from the larger plinth.

    The map also records the projecting vertical service core, a flat roof,
    colour and storey count. The height and fenestration are interpretations.
    """
    if data['id'] != 'sauze':
        return
    from inventory import mapped
    from observations import circle

    row = next(b for b in data['buildings'] if b['ref'] == '001259/edifc/924')
    ref, day, shape, props = next(s for s in mapped(root, 'sauze') if s[0].startswith('w217768978v'))
    ring = list(shape.exterior.coords)
    assert len(ring) == 23 and props['roof:shape'] == 'flat' and props['building:colour'] == 'white'
    x, z, r = circle(ring[:10] + ring[14:-1])
    assert 14 < r < 14.5 and int(props['building:levels']) == row['model']['floors'] == 10
    row.setdefault('related', {})[ref] = day
    row['drum'] = dict(
        ref=ref,
        x=x,
        z=z,
        radius=r,
        levels=int(props['building:levels']),
        core=ring[10:14],
        estimated=['center', 'radius', 'height', 'facade', 'roof details'],
    )


def chez_nous(root, html, points, buildings):
    """The civic point sits on a house behind the mapped accommodation.

    Use the adjacent lodging parcel only after checking both independent
    pins. The operator link opens a map centred on the side street. It is
    a corroboration of location, never a survey of the hotel's door.
    """
    import shapely as g
    from urllib.parse import parse_qs, urlparse

    def atlas(lat, lon):
        return g.Point(round((float(lon) - 6.88) * 78900, 2), round((44.96 - float(lat)) * 111130, 2))

    place = next(q for q in points if 'operator/cheznous/chaletcheznous' in q.source)
    key = 'sz-chalet-chez-nous'
    tourism, _ = html(root, key, PAGES[key])
    pin = atlas(*re.search(r'"latitude":([.0-9]+),"longitude":([.0-9]+)', str(tourism)).groups())
    url = CHEZ + 'contacts'
    details, day = html(root, 'jou-chez-coord', url)
    href = details.select_one('a[href*="maps?ll="]')['href']
    nearby = atlas(*parse_qs(urlparse(href).query)['ll'][0].split(','))
    i = next(i for i, b in enumerate(buildings) if b.ref == '001259/edifc/966')
    b = buildings[i]
    assert 'ricettive' in b.use and b.geometry.distance(pin) < 3 and b.geometry.distance(nearby) < 6
    assert b.geometry.distance(g.Point(place.p)) < 9 and b.geometry.distance(pin) < buildings[
        place.host
    ].geometry.distance(pin)
    place.precision.append('tourism and hotel maps favour the lodging parcel beside the civic address')
    place.source.update({b.ref: b.day, 'operator/cheznous/contacts': day})
    place.links.append(url)
    place.p = list(pin.coords[0])
    place.accuracy = 'point'
    place.host = i
