"""Verify selected operators against their own current address pages.

The patterns select public names and street numbers from the saved page.
The OSM id only identifies a likely site. Keep the earlier labels and
conflicts in the data. A map entry can predate a change of occupier.
"""

import re

# slug, URL, trade name, address and corresponding site, if known.
SESTRIERE = (
    (
        'uappalasestriere',
        'https://www.uappalasestriere.com/',
        'Uappala Sestriere',
        'Via Vincenzo Possetto,? 9',
        'stay',
        'w217624788',
    ),
    (
        'hotelsavoysestriere',
        'https://hotelsavoysestriere.com/',
        'Hotel Savoy',
        'Via Fraiteve,? 7',
        'stay',
        'w217624727',
    ),
    (
        'chaletedelweiss',
        'https://chaletedelweiss.it/',
        'Chalet Edelweiss',
        'Strada Azzurri d.italia,? 7',
        'stay',
        'w169160790',
    ),
    (
        'pizzeriababybar',
        'https://www.pizzeriababybar.com/',
        'Pizzeria Baby Bar',
        'Via Pinerolo,? 9',
        'restaurant',
        'n2409064246',
    ),
    (
        'ilcentrosestriere',
        'https://www.ilcentrosestriere.it/',
        'Il Centro',
        'Piazza Agnelli,? 1C',
        'restaurant',
        None,
    ),
    (
        'lasttango',
        'https://www.lasttango.it/',
        'Last Tango',
        'Via La Gleisa,? 5',
        'restaurant',
        'n2406170372',
    ),
    ('cumale', 'https://cumale.com/', 'Cümalè', 'Via Monterotta,? 6', 'restaurant', None),
    ('qbsestriere', 'https://www.qbsestriere.com/', 'QB Sestriere', 'Via Pinerolo,? 10/C', 'bar', None),
    (
        'nest',
        'https://www.nesthotel.it/contatti',
        'Nest Hotel',
        'Via Assietta,? 1/bis',
        'stay',
        'w217624715',
    ),
    (
        'passet',
        'https://www.passetsport.com/contattaci/',
        'Passet Sport',
        'Via Pinerolo,? 3',
        'shop',
        'n3721583427',
    ),
    ('ada', 'https://adasport.it/', 'Ada Sport', 'Via Louset,? 4/D', 'shop', 'n3721583428'),
)


BORGATA = (
    (
        'banchetta',
        'https://www.sestriere2000.com/index.htm',
        'Hotel Banchetta',
        'Via del Colle 28',
        'stay',
        'n2189750455',
    ),
    (
        'sciatoritel',
        'https://www.sciatorihotel.it/contatti/',
        'Sciatori Hotel & SPA',
        'Via San Filippo 5',
        'stay',
        'w1285097499',
    ),
    ('teit', 'https://teit.it/', "RESIDENZA L'TEIT", 'Via del Colle 10', 'stay', None),
    (
        'scuolaborgata',
        'https://www.scuolasciborgata.com/',
        'Scuola Sci Sestriere Borgata',
        'Via del Colle,? 46',
        'service',
        None,
    ),
    (
        'sciclub',
        'https://sciclubborgata.it/info/',
        'Sci Club Borgata Sestriere',
        'Via del Colle 58',
        'service',
        None,
    ),
)


def checked_sites(root, town, html):
    sites = {'sestriere': SESTRIERE, 'borgata': BORGATA}
    for slug, url, title, street, kind, site in sites.get(town, ()):
        page, day = html(root, 'operator-' + slug, url)
        text = ' '.join(page.get_text(' ', strip=True).split())
        name = re.search(title, text, re.IGNORECASE)
        address = re.search(street + r'\b', text, re.IGNORECASE)
        if not name or not address:
            raise ValueError('Recheck operator name and address on ' + url)
        label = name[0].title() if name[0].isupper() else name[0]
        yield slug, url, day, label, address[0].replace(',', ''), kind, site


# A short list of additional public points around the centre and the two
# branches that were easy to mistake for a duplicate. No images, reviews,
# contact details or marketing text. Missing map positions stay unresolved.
EATING = 'https://sestriere.it/dove-mangiare/'
SHOPPING = 'https://sestriere.it/shopping-e-acquisti-a-sestriere/'
LOOKUP = {
    'ses-eat': (
        EATING,
        {
            'Da Costa': 'restaurant',
            'Biboski': 'bar',
            'Bar dell’orologio': 'bar',
            'Bar Aldo': 'bar',
            'Caffetteria del Colle': 'bar',
            'Cépages': 'bar',
            'Le Stagioni': 'bar',
            'Le Café Crème': 'bar',
            'Osteria del Conte': 'restaurant',
            'Popeye Gelateria Creperia Bar': 'bar',
            'Il Caminetto': 'bar',
            'The View Bar&Pool': 'bar',
        },
    ),
    'ses-shopping': (
        SHOPPING,
        {
            'Passet Sport di Gloria': 'shop',
            'Passet Sport di Monica': 'shop',
            'Fashion Sestriere': 'shop',
            'Batazzi Gioielli': 'shop',
            'Fotografica': 'shop',
        },
    ),
}


def tourism(root, town, html):
    if town != 'sestriere':
        return
    for slug, (url, queries) in LOOKUP.items():
        page, day = html(root, slug, url)
        seen = set()
        for title in page.select('h2'):
            name = ' '.join(title.get_text(' ', strip=True).split())
            if name not in queries:
                continue
            if name in seen:
                raise ValueError('Ambiguous website match ' + name)
            seen.add(name)
            label = title.find_next('h5')
            addr = ' '.join(label.get_text(' ', strip=True).split())
            addr = re.split(r',?\s*(?:10058|–|, Sestriere)', addr, 1)[0].strip(' ,')
            if not re.match(r'^(via |strada |piazza)', addr, re.IGNORECASE) or len(addr) > 55:
                raise ValueError('Recheck ' + name)
            yield slug, url, day, name, addr, queries[name]
        if seen != queries.keys():
            raise ValueError('Recheck titles on ' + url + ' ' + str(queries.keys() - seen))


# The operator's photos and the building outline identify the pair of
# cylinders at Via Possetto and the fanned glass terraces near Via Assietta.
# The ANNCSU point for the latter falls on the adjacent Grand Hotel.
UAPPALA = 'https://www.uappalasestriere.com/corsi-e-skipass'
NEST = 'https://www.nesthotel.it/contatti'
SPORT = 'https://www.sestrieresportcenter.it/The-View.htm'
PRINCIPI = 'https://www.gruppoabc.it/en/accommodation/hotel-principi-di-piemonte.html'
GRAND = 'https://www.crystalski.co.uk/ski-resorts/italy-ski-holidays/sestriere/grand-hotel-sestriere/'
