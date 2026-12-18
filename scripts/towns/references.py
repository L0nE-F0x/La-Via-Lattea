"""Read public facts from individual sources and cross-check the feature ids.

A site can be a previously listed business, a regional building or an
unnamed map shape. The expressions are assertions on archived sources.
If the name or the address disappears, stop instead of placing a stale sign.
"""

from dataclasses import dataclass
from functools import lru_cache
import re
from urllib.parse import urlparse

from operators import EATING

DIOCESE = 'https://chieseitaliane.chiesacattolica.it/chieseitaliane/AccessoEsterno.do?codice=83064&mode=daPortaleOA&tipo=auto'
TICKETS = 'https://www.trenitalia.com/it/i-partner/comprensorio-sciistico-vialattea.html'
TORINO = 'https://turismotorino.org/it/visita/'
PAGES = {
    'ses-stay': 'https://sestriere.it/dove-dormire/',
    'ses-eat': EATING,
    'bg-valle': 'https://www.casadaprivato.it/case-vacanza/condominio-valleverde-torino-384773',
    'bg-food': 'https://sestriere.it/servizi/market-and-food/',
    'bg-spel': TORINO + 'dove-mangiare/ristorante-la-spelonca/',
    'bg-pizza': TORINO + 'dove-mangiare/lteit-pizzeria-ristorante/',
    'bg-iaya': TORINO + 'cosa-fare-e-vedere/montagna-in-inverno/iaya-sport',
    'bg-res': TORINO + 'dove-dormire/nube-d%27argento',
    'bg-hr': TORINO + 'dove-dormire/hermitage-2',
    'bg-centro': 'https://sestriere.it/estate-a-sestriere/centro_sportivo_borgata/',
    'visitazione': DIOCESE,
    'vl-casse': TICKETS,
}


@dataclass(frozen=True)
class Record:
    page: str
    name: str
    kind: str
    address: str = ''
    site: str = ''
    note: str = ''
    preferred: bool = False


BORGATA = (
    Record('bg-valle', 'Condominio Valleverde', 'building', 'Via del Colle 58'),
    Record(
        'bg-centro',
        'Centro sportivo Borgata',
        'landmark',
        site='001263/pe_uins/6',
        note='mapped sports grounds, individual court uses subject to change',
    ),
    Record('visitazione', 'Chiesa di Visitazione di Maria Vergine', 'church', site='001263/edifc/639'),
    Record('vl-casse', 'Cassa Borgata', 'service', site='w996059112'),
    Record('ses-stay', 'Hotel Hermitage', 'stay', 'Via al Colle 50', 'w287737210'),
    Record('bg-hr', 'Hermitage', 'stay', 'Via al colle 50', 'w287737210'),
    Record('ses-stay', 'Residence Nube d’Argento', 'stay', 'Via al Colle 11', 'w287737218'),
    Record('bg-res', "Nube d'Argento", 'stay', 'Via al colle 11', 'w287737218'),
    Record('ses-stay', 'Campeggio Chisonetto', 'stay', 'Via del Colle 5', 'w236623916'),
    Record('ses-stay', 'Residence L’Teit', 'stay', 'Via del Colle 10', 'operator/teit'),
    Record('bg-pizza', "L'Teit Pizzeria Ristorante", 'restaurant', 'Via Del Colle 10A'),
    Record('ses-eat', 'Bar Scuola Sci Borgata', 'bar', 'Via del Colle, 46'),
    Record('ses-eat', 'Il Capret', 'restaurant', 'Via del Colle 48', 'n5396324762'),
    Record('ses-eat', 'L’antica Spelonca', 'restaurant', 'Via Visitazione 23', 'w1285097498'),
    Record(
        'bg-spel',
        'Ristorante la Spelonca',
        'restaurant',
        'Via Visitazione 32',
        'w1285097498',
        'street numbers disagree, 23 and 32. Map site retained',
    ),
    Record(
        'bg-food',
        'Dispensa del borgo',
        'shop',
        'Via del Colle 58d',
        'comune.sestriere/37458',
        'grocery names disagree at 58d, verify the trading name',
        True,
    ),
    Record(
        'bg-iaya',
        '(?-i:Iaya Sport)',
        'shop',
        'Via Del Colle, 46',
        'comune.sestriere/37484',
        'rental names and street numbers disagree, 46 and 13a. Possible second location',
    ),
)

BY_TOWN = {'borgata': BORGATA}


def facts(root, town, html):
    @lru_cache
    def read(page):
        doc, day = html(root, page, PAGES[page])
        return ' '.join(doc.get_text(' ', strip=True).split()), day

    for entry in BY_TOWN.get(town, ()):
        url = PAGES[entry.page]
        text, day = read(entry.page)
        title = re.search(entry.name, text, re.I)
        addr = re.search(entry.address + r'\b', text, re.I) if entry.address else None
        if not title or (entry.address and not addr):
            raise ValueError('Recheck ' + entry.name + ' on ' + url)
        slug = urlparse(url).hostname.removeprefix('www.') + '/' + entry.page
        yield entry, title[0], addr[0] if addr else '', url, slug, day
