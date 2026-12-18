"""Read public facts from individual sources and cross-check the feature ids.

A site can be a previously listed business, a regional building or an
unnamed map shape. The expressions are assertions on archived sources.
If the name or the address disappears, stop instead of placing a stale sign.
"""

from functools import lru_cache
import re
from urllib.parse import urlparse

from operators import EATING
import valley_guide
import cesana
import sauze
from valley_guide import Record

DIOCESE = 'https://chieseitaliane.chiesacattolica.it/chieseitaliane/AccessoEsterno.do?codice=83064&mode=daPortaleOA&tipo=auto'
TICKETS = 'https://www.trenitalia.com/it/i-partner/comprensorio-sciistico-vialattea.html'
TORINO = 'https://turismotorino.org/it/visita/'
ASSUNTA = (
    'https://www.comune.pragelato.to.it/it-it/vivere-il-comune/cosa-vedere/'
    'chiesa-di-santa-maria-assunta-42989-1-abeab113f2bcca81d3230ade8d6a0bfe'
)
OLYMPIC_GROUND = 'https://www.promozioneacciaio.it/realizzazioni/trampolini-to-2006/'
PAGES = {
    **valley_guide.PAGES,
    **cesana.PAGES,
    **sauze.PAGES,
    'pr-olympic': OLYMPIC_GROUND,
    'pr-church': ASSUNTA,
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

PRAGELATO = (
    *valley_guide.PRAGELATO,
    Record('pr-olympic','Trampolini olimpici','landmark',site='w247121452',
           note='Torino 2006 stadium, historic jumps shown as scenery only'),
    Record('pr-church', 'Chiesa di Santa Maria Assunta', 'church', site='w144008725'),
)

BY_TOWN = {'sauze':sauze.SAUZE,'jouvenceaux':sauze.JOUVENCEAUX, 'cesana': cesana.CESANA, 'borgata': BORGATA, 'pragelato': PRAGELATO}


def facts(root, town, html):
    @lru_cache
    def read(page):
        doc, day = html(root, page, PAGES[page])
        return ' '.join(doc.get_text(' ', strip=True).split()), day

    if town in ('sauze','jouvenceaux'):
        yield from sauze.listings(root,town,html)
    for entry in BY_TOWN.get(town, ()):
        url = PAGES[entry.page]
        text, day = read(entry.page)
        title = re.search(entry.name, text, re.I)
        addr = re.search(entry.address + r'\b', text, re.I) if entry.address else None
        if entry.span and entry.address:
            pair = re.search(
                rf'(?:{entry.name}).{{0,{entry.span}}}?(?P<address>{entry.address})\b', text, re.I
            )
            if not pair:
                raise ValueError(f'Recheck {entry.label} and {entry.address} on {url}')
            address = pair['address']
        else:
            address = addr[0] if addr else ''
        if not title or (entry.address and not addr):
            raise ValueError('Recheck ' + entry.name + ' on ' + url)
        slug = urlparse(url).hostname.removeprefix('www.') + '/' + entry.page
        address = re.sub(r'^V\. ', 'Via ', address)
        if entry.operator:
            slug = 'operator/' + entry.page.removeprefix('operator-')
        yield entry, entry.label or title[0], address, url, slug, day
