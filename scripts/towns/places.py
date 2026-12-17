"""Cross-reference public place names, never directory copy, contacts or reviews.

An OSM feature identifies a point or site. A matched civic number identifies
an address, sometimes a whole block. Neither gives a verified entrance.
"""

from collections import defaultdict, Counter
from dataclasses import dataclass, field
import json
from pathlib import Path
import re
import sys
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup
import shapely as g

from audit import named_places, normal, game
from coordinates import features
from districts import STUDY, MUNICIPALITIES, NAMES
from inventory import BUSINESS, mapped, inventory, iso
from sources import get, write

COMUNE = 'https://www.comune.sestriere.to.it/it-it/vivere-il-comune/shopping-aziende'
PARTNERS = {'school': 'https://preskige.com/contacts/', 'surf': 'https://surfshoppe.com/'}


@dataclass
class Listing:
    name: str
    addr: str
    kind: str
    ref: str
    day: str
    url: str
    coords: tuple = None
    partner: str = None


@dataclass
class Place:
    name: str
    kind: str
    p: list
    source: dict
    accuracy: str
    address: str = ''
    host: int = None
    links: list = field(default_factory=list)
    aliases: list = field(default_factory=list)
    partner: str = None

    def data(self):
        return {k: v for k, v in vars(self).items() if v or v == 0}


def html(root, key, url):
    page = get(root, key + '.html', url)
    receipt = json.loads((root / (page.name + '.source.json')).read_text())
    return BeautifulSoup(page.read_bytes(), 'lxml'), receipt['fetched']


def compact(s):
    return ' '.join(s.split())


def sestriere(root, town):
    page, day = html(root, 'comune-shops', COMUNE)
    service = (
        'studio',
        'consulent',
        'elicotter',
        'artigian',
        'decorazion',
        'impiant',
        'impres',
        'sgombera',
        'combustibil',
        'studi ',
    )
    for h in page.select('h3.card-title'):
        category = h.find_previous('h2').get_text(strip=True).lower()
        card = h.find_parent('div', class_='card-body')
        fields = {
            tr.th.get_text(strip=True): tr.td.get_text(' ', strip=True)
            for tr in card.select('table tr')
            if tr.th and tr.td
        }
        address = compact(fields.get('Indirizzo', ''))
        if not address or 'champlas' in address.lower():
            continue
        if ('borgata' in address.lower() or 'via del colle' in address.lower()) != (town == 'borgata'):
            continue
        address = re.sub(r'P\.zza\b', 'Piazza', address)
        address = re.sub(r'P\.le\b', 'Piazzale', address).replace(', ', ' ')
        name = compact(h.get_text(' ', strip=True)).split(' - ')[0]
        url = urljoin(COMUNE, h.find_parent('a')['href'])
        code = re.search(r'-(\d+)-\d+-[\da-f]+$', url)
        if not code:
            raise ValueError('Check municipal item ids')
        kind = 'service' if category.startswith(service) else 'shop'
        yield Listing(name, address, kind, 'comune.sestriere/' + code[1], day, url)
    if town != 'sestriere':
        return
    # A few individual address checks for the centre. Keep a trace of the
    # cited page and link. No descriptions, star ratings or directory text.
    url = 'https://sestriere.it/dove-dormire/'
    page, day = html(root, 'ses-stay', url)
    for title in page.select('h2.custom-title-dove-dormire'):
        link = title.parent.select_one('a[href^=http]')
        if not link:
            continue
        host = urlparse(link['href']).hostname.removeprefix('www.')
        if host not in (
            'hotelducol.com',
            'hotelilfraitevino.it',
            'hotelgranroc.it',
            'hotelcristallosestriere.com',
            'nesthotel.it',
        ):
            continue
        name = compact(title.get_text(' ', strip=True))
        addr = title.find_next('h5').get_text(' ', strip=True)
        yield Listing(name, addr, 'stay', 'sestriere.it/' + host, day, url)
    # Read the addresses again, and only attach the two existing fitted game
    # bays if their street and number are still on the operator's website.
    doors = {d.get('partner'): d for d in game()[1]['doors'] if d.get('partner')}
    for slug, url in PARTNERS.items():
        page, day = html(root, 'ses-' + slug, url)
        actual = normal(page.get_text(' ', strip=True))
        door = doors[slug]
        address = door['address'].split(',')[0]
        if normal(address) not in actual or normal(door['name']) not in normal(page.title.get_text()):
            raise ValueError('Recheck partner ' + slug)
        yield Listing(
            door['name'],
            address,
            'service' if slug == 'school' else 'shop',
            'operator/' + slug,
            day,
            url,
            tuple(door['wall']),
            slug,
        )


def directory(root, town):
    if town in ('sestriere', 'borgata'):
        yield from sestriere(root, town)


def street_key(s):
    name = normal(s)
    for before, after in [
        ('piazzale', 'piazza'),
        ('viasauzedicesana', 'viasauze'),
        ('viaiiireggalpini', 'viaiiireggimentoalpini'),
    ]:
        name = name.replace(before, after)
    return name


def address_key(address):
    m = re.match(r'^([^\d]+?)\s*,?\s*(\d+)\s*/?\s*([a-zA-Z]*)', address)
    if not m:
        return None
    return street_key(m[1]), m[2], normal(m[3])


def civics(root, town):
    index = defaultdict(list)
    for code, names in MUNICIPALITIES.items():
        if code == 'fr' or town not in names:
            continue
        for key, point, t in features(root, code, 'acc_int_civico_tp_str'):
            if not t['tp_str_nom'] or not STUDY[town].contains(point):
                continue
            street = street_key(t['tp_str_nom'])
            no = str(t['civico_num'])
            sub = normal(str(t['civico_sub'] or ''))
            index[street, no, sub].append((key, iso(t['data_agg']) or iso(t['data_acq']), point))
    for key, day, shape, t in mapped(root, town):
        if t.get('addr:housenumber') and t.get('addr:street'):
            token = address_key(t['addr:street'] + ' ' + t['addr:housenumber'])
            if token:
                index[token].append((key, day, shape.representative_point()))
    return index


def ground(item, index):
    if item.coords:
        return g.Point(item.coords), {}, 'partner' if item.partner else 'point'
    k = address_key(item.addr)
    if not k:
        return None, {}, None
    pool, accuracy = index.get(k), 'address'
    if not pool:
        accuracy = 'block'
        pool = [r for key, rows in index.items() if key[:2] == k[:2] for r in rows]
    if not pool:
        return None, {}, None
    # Do not average addresses on opposite sides of a village.
    official = [q for q in pool if 'civico' in q[0]]
    if official:
        pool = official
    if any(a[2].distance(b[2]) > 17 for a in pool for b in pool):
        return None, {}, None
    key, day, p = min(pool, key=lambda q: q[0])
    return p, {key: day}, accuracy


def similar(a, b):
    def title(s):
        s = re.sub(
            r'^(?:hotel|cafe|bar|ristorante|pizzeria|gioi?elleria|noleggio sci|residence)\s+',
            '',
            s,
            flags=re.I,
        )
        return normal(s)

    a, b = title(a), title(b)
    if {a, b} <= {'sestrierecarni', 'sestrierescarni'} or {a, b} <= {
        'fotootticacardinale',
        'fotocardinalebynino',
    }:
        return True
    if a.startswith('ilpunto') and b.startswith('ilpunto'):
        return True
    return a == b or (min(len(a), len(b)) >= 6 and (a in b or b in a))


def nearest_host(index, point, radius=5):
    ids, distances = index.query_nearest(point, return_distance=True, max_distance=radius)
    if len(ids):
        return int(min(zip(distances, ids))[1])


def places(root, town, buildings):
    tree = g.STRtree([b.geometry for b in buildings])
    points = []
    addresses = civics(root, town)
    rows = mapped(root, town)
    for ref, day, shape, kind, t in named_places(rows):
        p = shape.representative_point()
        address = ' '.join(t.get(k, '') for k in ('addr:street', 'addr:housenumber')).strip()
        host = nearest_host(tree, p) if kind not in ('square', 'parking') else None
        points.append(
            Place(
                t['name'],
                kind,
                [round(p.x, 2), round(p.y, 2)],
                {ref: day},
                'site' if shape.area else 'point',
                address,
                host,
            )
        )
    rejected = []
    listings = list(directory(root, town))
    # Historical municipal and current map listings can disagree. Do not
    # create a second store from a conflicting or repeated trade name.
    seen = set()
    for item in sorted(listings, key=lambda r: (not r.partner, r.ref)):
        key = (normal(item.name), normal(item.addr))
        if key in seen:
            continue
        seen.add(key)
        p, refs, accuracy = ground(item, addresses)
        conflict = None
        matches = []
        for n, q in enumerate(points):
            if q.kind not in BUSINESS or not similar(item.name, q.name):
                continue
            if q.kind != item.kind and {q.kind, item.kind} - {'shop', 'service'}:
                continue
            d = p.distance(g.Point(q.p)) if p else None
            if (
                item.ref.startswith('sestriere.it/')
                and q.kind == 'stay'
                and normal(item.name) == normal(q.name)
            ):
                matches.append((0, 0, n))
                continue
            if (
                item.ref.startswith('comune.sestriere/')
                and not q.address
                and d
                and d > 90
                and normal(item.name) == normal(q.name)
            ):
                conflict = q
            exact = address_key(q.address) and address_key(q.address) == address_key(item.addr)
            if not exact and q.address and address_key(item.addr) and address_key(q.address):
                if address_key(q.address)[:2] != address_key(item.addr)[:2]:
                    continue
            if exact or (d is not None and d < 75) or (d is None and normal(q.name) == normal(item.name)):
                matches.append((0 if exact else 1, d or 0, n))
        if item.partner:
            conflict = None
        if item.ref.startswith('comune.sestriere/') and any(
            q.partner
            and q.address
            and address_key(q.address) == address_key(item.addr)
            and not similar(q.name, item.name)
            for q in points
        ):
            rejected.append(
                dict(
                    name=item.name,
                    address=item.addr,
                    source=item.ref,
                    day=item.day,
                    url=item.url,
                    reason='same number as an operator with a different name',
                )
            )
            continue
        if matches and (p or len(matches) == 1):
            q = points[min(matches)[2]]
            if item.name != q.name and item.name not in q.aliases:
                q.aliases.append(item.name)
            if item.partner:
                q.p, q.accuracy, q.name, q.partner = list(item.coords), 'partner', item.name, item.partner
            if not q.address or item.partner:
                q.address = item.addr
        elif conflict:
            rejected.append(
                dict(
                    name=item.name,
                    address=item.addr,
                    source=item.ref,
                    day=item.day,
                    url=item.url,
                    reason='other location on map',
                )
            )
            continue
        elif p:
            q = Place(
                item.name,
                item.kind,
                [round(p.x, 2), round(p.y, 2)],
                {},
                accuracy,
                item.addr,
                nearest_host(tree, p),
                partner=item.partner,
            )
            points.append(q)
        else:
            rejected.append(
                dict(name=item.name, address=item.addr, source=item.ref, day=item.day, url=item.url)
            )
            continue
        q.source.update({item.ref: item.day, **refs})
        if item.url not in q.links:
            q.links.append(item.url)
    # Public named buildings often lack a classified OSM shop or amenity.
    for i, b in enumerate(buildings):
        if not b.name or any(
            similar(b.name, q.name) and (q.host == i or b.geometry.distance(g.Point(q.p)) < 12)
            for q in points
        ):
            continue
        p = b.geometry.representative_point()
        kind = 'church' if b.use == 'chiesa' else 'building'
        points.append(
            Place(
                b.name,
                kind,
                [round(p.x, 2), round(p.y, 2)],
                {b.ref: b.day, **{k: v for k, v in b.observations.items() if k[:1] in 'nrw'}},
                'site',
                host=i,
            )
        )
    return points, rejected


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for town in sys.argv[2:] or NAMES:
        buildings, _ = inventory(root, town)
        items, unresolved = places(root, town, buildings)
        print(
            town,
            len(items),
            'places,',
            sum(p.kind in BUSINESS for p in items),
            'businesses,',
            len(unresolved),
            'unresolved',
        )
        print(Counter(p.accuracy for p in items))
        write(root / (town + '-places.json'), dict(places=[p.data() for p in items], unresolved=unresolved))
