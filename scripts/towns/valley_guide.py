"""Independent checks on published names, addresses and mapped sites.

Use an assertion against the actual page before publishing any label.
When the same page lists several neighbours, require the number to follow
that name within the same listing. Preserve contradictory sources.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Record:
    page: str
    name: str
    kind: str
    address: str = ''
    site: str = ''
    note: str = ''
    preferred: bool = False
    label: str = ''
    operator: bool = False
    span: int = 0


PR = 'https://www.pragelatoturismo.it/'
PR_CAT = PR + 'ricettivita-tipo.asp?tipo='
PR_ITEM = PR + 'ricettivita-dettagli.asp?ID='
PASSET = 'https://albergopasset.com/'
GOFREE = PR_ITEM + '20'
PLAN = PR_ITEM + '44'
GOFREE_DINING = PR_ITEM + '12'
PAGES = {
    'operator-albergopasset': PASSET,
    'operator-kinka': 'https://www.villaggiokinka.it/',
    'operator-almulino': 'https://almulino.metro.biz/?lang=en',
    'pr-eat': PR_CAT + 'Ristorante',
    'pr-Bar': PR_CAT + 'Bar',
    'pr-Hotel': PR_CAT + 'Hotel',
    'pr-CasaFerie': PR_CAT + 'CasaFerie',
    'pr-BedBreakfast': PR_CAT + 'BedBreakfast',
    'pr-info': PR + 'infoutili.asp',
    'pr-centro2': 'https://turismotorino.org/visit/things-to-do-and-things-to-see/mountain-in-winter/centro-olimpico-del-fondo',
    'pr-ofmulino': 'https://turismotorino.org/it/visita/dove-mangiare/al-mulino/',
    'pr-gofree': GOFREE,
    'pr-eat-go': GOFREE_DINING,
    'pr-club': PLAN,
}


def listing(page, label, kind, address, site='', note='', *, title=None, preferred=False):
    return Record(page, title or label, kind, address, site, note, preferred, label, span=115)


PRAGELATO = (
    Record(
        'operator-albergopasset',
        'Albergo Passet',
        'stay',
        'Via Nazionale 121',
        'n11515887278',
        operator=True,
    ),
    Record(
        'operator-albergopasset',
        'Ristorante Passet',
        'restaurant',
        'Via Nazionale 121',
        'n11515868871',
        preferred=True,
        operator=True,
    ),
    Record('operator-almulino', 'Al Mulino', 'restaurant', 'Via Rohrbach 13', 'w239438981', operator=True),
    Record(
        'operator-kinka',
        'Villaggio Kinka',
        'stay',
        'Via Trieste, 6',
        'w1444400268',
        preferred=True,
        operator=True,
    ),
    listing('pr-eat', 'Al Mulino', 'restaurant', 'Via Rohrbach 13', 'w239438981'),
    Record(
        'pr-ofmulino',
        'Al Mulino',
        'restaurant',
        'Via Rohrbach 3',
        'w239438981',
        'tourism pages disagree on 3 and 13, map and operator both give 13',
    ),
    listing('pr-eat', 'Albergo Passet', 'stay', 'Via Nazionale, 121', 'n11515887278'),
    listing(
        'pr-eat',
        'Bucaneve by Slunch',
        'restaurant',
        'Via Rohrbach,5',
        'n11108994427',
        'at the ski centre, several civic numbers for the complex',
        title=r'Buca\.\.\.Neve by Slunch',
    ),
    listing(
        'pr-eat',
        'Come una volta',
        'restaurant',
        'Via Nazionale, 90',
        'n13248562495',
        'map and directory disagree on number, 92 and 90',
    ),
    listing(
        'pr-eat',
        'Il Lupo e la Greppia',
        'restaurant',
        'Via del Beth, 13',
        'n2497087997',
        'business name and civic number disagree at 9 and 13, retain map pin',
    ),
    listing(
        'pr-eat',
        "Il Rivet d'Or",
        'restaurant',
        'Via Rivet , 9',
        'n11052261296',
        'map and directory disagree on number, 7 and 9',
    ),
    listing('pr-eat', 'L Teit', 'restaurant', 'Via Roma 44', 'n14067872396'),
    listing('pr-eat', 'La Cantina degli Amici', 'restaurant', 'Via Nazionale 262', 'n12052803781'),
    listing('pr-eat', 'Antica Osteria', 'restaurant', 'Via del Beth, 26'),
    listing('pr-Bar', 'Baby Kinka', 'bar', r'P\.zza Lantelme', 'n11108999583'),
    listing('pr-Bar', 'Caffetteria Gourmant', 'bar', 'Via Nazionale, 73', 'n1575896056'),
    listing('pr-Bar', 'Centro Sportivo Rivets', 'bar', 'Strada Reale Vecchia, 1/3', 'n1576660236'),
    listing('pr-Bar', 'Il Tapp-One', 'restaurant', 'Via Cacciatori, 1', 'n1575896049'),
    listing('pr-Hotel', 'Il Giglio', 'stay', 'Via Roma 36'),
    listing('pr-CasaFerie', 'Casa Guigas', 'stay', 'Via Colle del Piz 3'),
    listing('pr-BedBreakfast', "'L Dahu'", 'stay', 'Via Roma 24', 'n14067869104'),
    listing('pr-info', 'Studio Dentistico', 'service', 'Via Trento, 4', 'n10689391928'),
    listing('pr-info', 'Evocasa Pragelato', 'service', 'Via Nazionale, 126'),
    listing('pr-info', 'Habito Immobiliare', 'service', 'Via Nazionale, 53', 'n11061429527'),
    listing('pr-info', 'Pragelato Case', 'service', r'V\. Nazionale, 120'),
    listing('pr-info', 'Chisone Immobiliare', 'service', r'V\. Nazionale, 76'),
    listing('pr-info', 'Studio Pragelato Immobiliare', 'service', r'V\. Nazionale, 80', 'n11985643857'),
    listing(
        'pr-info',
        'Albergian',
        'shop',
        'Via Nazionale, 74',
        'w248737612',
        'map and directory disagree on number, 55 and 74',
    ),
    listing('pr-info', 'Farmacia dei Borghi', 'service', 'Via Nazionale, 146', 'n1575896084'),
    listing(
        'pr-info',
        'Sport da Rigat',
        'shop',
        'Via Nazionale, 122',
        'n1575896066',
        'map and directory disagree on number, 124 and 122',
    ),
    listing('pr-info', 'Tabaccheria La Rua', 'shop', r'V\. Nazionale, 86', 'n11063006843'),
    listing('pr-info', 'Italian Alps', 'shop', 'Viale IV Novembre, 11', 'n12033761298'),
    listing(
        'pr-info',
        'Il Piccolo Forno',
        'shop',
        r'V\. Nazionale, 81',
        'n5053666422',
        'street addresses disagree, Via Albergian 2 and Via Nazionale 81',
    ),
    listing('pr-info', 'Biblioteca Comunale', 'landmark', '', 'n11052298531'),
    listing('pr-info', 'Museo del Costume', 'landmark', '', 'n1941606243'),
    listing('pr-info', 'La Casetta dei Gofri', 'restaurant', 'Strada Reale Vecchia', 'n8706704921'),
    listing('pr-info', 'Ufficio del Turismo di Pragelato', 'landmark', r'P\.zza Lantelme', 'w247512783'),
    listing(
        'pr-info',
        'Golf Pragelato',
        'landmark',
        r'V\. Rohrbach, 5',
        'n6480230638',
        'mapped clubhouse area, not the extent of the golf course',
        title='Golf (?:Club )?Pragelato',
    ),
    Record(
        'pr-club',
        'Club Med',
        'stay',
        'Via Rohrbach',
        'w261131286',
        'mapped resort extent, not a reception desk',
        label='Club Med Pragelato Vialattea',
    ),
    Record(
        'pr-gofree',
        'Villaggio Gofree',
        'stay',
        'Via Nazionale 52',
        'w247116795',
        'mapped campsite extent, civic point well outside grounds',
        label='Villaggio Gofree',
    ),
    Record('pr-eat-go', 'Gofree', 'restaurant', 'Via Nazionale 52', 'n11056382224', label='Gofree'),
    Record(
        'pr-centro2',
        'Centro Olimpico del Fondo',
        'landmark',
        'Via Rohrbach, 9',
        'w240692268',
        'regional directory gives 9, local directory gives 7. Centre retained',
    ),
    listing('pr-info', 'Centro Fondo Olimpico Pragelato', 'landmark', r'V\. Rohrbach, 7', 'w240692268'),
)
