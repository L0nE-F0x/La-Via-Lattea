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

from addresses import records
from audit import named_places, normal, game
from coordinates import features
from districts import STUDY, MUNICIPALITIES, NAMES
from operators import SPORT, checked_sites, tourism
from inventory import BUSINESS, mapped, inventory, iso
from references import facts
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
    precision: list = field(default_factory=list)
    checks: list = field(default_factory=list)
    partner: str = None
    trade: str = ''

    def data(self):
        data = {k: v for k, v in vars(self).items() if v or v == 0}
        data['estimated'] = ['entrance']
        if self.accuracy != 'point':
            data['estimated'].append('position')
        if self.host is not None:
            data['estimated'].append('host')
        return data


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
            'grandhotelsestriere.it',
            'principidipiemonte.it',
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
        ('viacarloalliaud', 'viaalliaudcarlo'),
        ('viagiovannibattistaarmand', 'viagbarmand'),
        ('viacarloferragut', 'viaferragutcarlo'),
        ('viamarioferragut', 'viaferragutmario'),
        ('viabompardeugenio', 'viabompard'),
        ('viavincenzopossetto', 'viapossetto'),
        ('viapossettovincenzo', 'viapossetto'),
        ('viacollebasset', 'stradacollebasset'),
        ('viaalcolle', 'viadelcolle'),
        ('viasfilippo', 'viasanfilippo'),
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
    for key, day, street, number, method, point in records(root, town):
        token = address_key(street + ' ' + number)
        if token:
            index[token].append((key, day, point))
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
    national = [q for q in pool if q[0].startswith('anncsu/')]
    official = national or [q for q in pool if 'civico' in q[0]]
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


def refine(root, town, points, addresses, tree, rejected, buildings):
    def feature(site):
        if not site:
            return None
        return next(
            (q for q in points if any(k == site or re.sub(r'v\d+$', '', k) == site for k in q.source)),
            None,
        )

    def attach(q, name, addr, url, source, observations):
        if q.name != name and q.name not in q.aliases:
            q.aliases.append(q.name)
        q.name = name
        q.source.update({**source, **observations})
        if addr:
            q.address = addr
        if url not in q.links:
            q.links.append(url)

    def candidate(name, addr, kind, ref, day, url):
        item = Listing(name, addr, kind, ref, day, url)
        p, refs, accuracy = ground(item, addresses)
        if p is None:
            rejected.append(
                dict(name=name, address=addr, source=ref, day=day, url=url, reason='no civic match')
            )
            return None
        return Place(
            name,
            kind,
            [round(p.x, 2), round(p.y, 2)],
            {ref: day, **refs},
            accuracy,
            addr,
            nearest_host(tree, p),
            links=[url],
        )

    if town == 'montgenevre':
        from montgenevre import verified_pins, LABELS, PAGES
        for slug, title, address, kind, site, limit, note, pin, day in verified_pins(root, html):
            name = LABELS.get(slug, title)
            url = PAGES[slug]
            refs = {'montgenevre.com/' + slug: day}
            if site and not site.startswith('BATIMENT'):
                q = feature(site)
                if not q or pin.distance(g.Point(q.p)) > limit:
                    raise ValueError('Recheck resort site ' + url)
                attach(q, name, q.address or address, url, refs, {})
                q.kind = kind
            else:
                if site:
                    host = next(i for i, b in enumerate(buildings) if b.ref == site)
                else:
                    host = nearest_host(tree, pin, limit)
                if host is None or pin.distance(buildings[host].geometry) > limit:
                    raise ValueError('Recheck building ' + url)
                b = buildings[host]
                refs[b.ref] = b.day
                # A tourism pin on a square does not identify the kiosk.
                q = Place(name, kind, list(pin.coords[0]), refs, 'point', address,
                          host if slug != '271308' else None, links=[url])
                points.append(q)
            if title != name:
                q.aliases.append(title)
            q.checks.append('tourism')
            if note:
                q.precision.append(note)
    for slug, url, day, label, addr, kind, site in checked_sites(root, town, html):
        ref = 'operator/' + slug
        fresh = candidate(label, addr, kind, ref, day, url)
        q = feature(site)
        if not fresh:
            continue
        if q is None:
            # Do not assume that an earlier business at the same address
            # is the current occupier or another branch of the new operator.
            points.append(fresh)
            q = fresh
        else:
            attach(q, label, addr, url, {ref: day}, fresh.source)
            q.kind = kind
            if slug == 'passet':
                # The old map pin for Pinerolo is next to the other store
                # on Louset. Use the separate numbered accesses instead.
                q.p, q.accuracy, q.host = fresh.p, fresh.accuracy, fresh.host
                q.precision.append('address preferred over map pin near second branch')
            if slug == 'nest':
                q.precision.append('operator photo and building shape preferred over civic point')
        q.checks.append('operator')

    # Resolve an independently identified site before considering addresses.
    # Civic pins on the approach road can be well away from a piste chalet.
    for entry, name, addr, url, ref, day in facts(root, town, html):
        site = entry.site
        key = ref + '/' + normal(name)
        q = feature(site)
        if q:
            if entry.preferred:
                attach(q, name, addr, url, {key: day}, {})
                q.kind = entry.kind
                q.links.remove(url)
                q.links.insert(0, url)
            else:
                if name != q.name and name not in q.aliases:
                    q.aliases.append(name)
                if not q.address:
                    q.address = addr
                q.source[key] = day
                if url not in q.links:
                    q.links.append(url)
        elif site:
            # Additional named buildings such as a church often have a
            # cadastral use but no name attached to the footprint itself.
            host = next((i for i, b in enumerate(buildings) if b.ref == site), None)
            if host is None and re.match(r'^\d{6}/', site):
                code, layer, _ = site.split('/')
                source, shape, tags = next(r for r in features(root, code, layer) if r[0] == site)
                date = iso(tags['data_agg']) or iso(tags['data_acq'])
                assert STUDY[town].contains(shape.representative_point())
            elif host is None:
                source, date, shape, _ = next(r for r in mapped(root, town) if r[0].split('v')[0] == site)
                host = nearest_host(tree, shape.representative_point())
            else:
                building = buildings[host]
                source, date, shape = building.ref, building.day, building.geometry
            p = shape.representative_point()
            q = Place(
                name,
                entry.kind,
                [round(p.x, 2), round(p.y, 2)],
                {key: day, source: date},
                'site' if shape.area else 'point',
                addr,
                host,
                links=[url],
            )
            if host is not None and source in buildings[host].observations:
                previous = buildings[host].name
                if previous and previous != name:
                    q.aliases.append(previous)
            points.append(q)
        else:
            q = candidate(name, addr, entry.kind, key, day, url)
            if q is None:
                continue
            if q.host is not None and buildings[q.host].use.startswith(('chiesa','cappella','église','chapelle')) and q.kind in BUSINESS:
                q.host = None
                q.precision.append('civic point near a church, storefront unconfirmed')
            if q.host is not None and buildings[q.host].use.startswith(('garage', 'parcheggio')):
                q.host = None
                q.precision.append('access near a garage, no street facade identified')
            points.append(q)
        if entry.note:
            q.precision.append(entry.note)
        check = 'operator' if entry.operator else 'directory'
        if check not in q.checks:
            q.checks.append(check)

    for slug, url, day, name, addr, kind in tourism(root, town, html):
        ref = 'sestriere.it/' + slug + '/' + normal(name)
        if name.startswith('Passet Sport'):
            q = next(
                q
                for q in points
                if normal(q.name) == 'passetsport' and address_key(q.address)[:2] == address_key(addr)[:2]
            )
            attach(q, name, q.address, url, {ref: day}, {})
            q.checks.append('tourism')
            continue
        if name == 'The View Bar&Pool':
            sport = feature('w217534437')
            q = Place(
                name,
                kind,
                sport.p,
                {ref: day, **sport.source, 'operator/sportcenter': '2026-12-17'},
                'site',
                addr,
                sport.host,
                links=[url, SPORT],
            )
            q.checks.append('operator')
            q.precision.append('terrace at the sport centre, conflicting civic point')
        else:
            q = candidate(name, addr, kind, ref, day, url)
            if not q:
                continue
            old = feature({'Bar Aldo': 'n442331226', 'Il Caminetto': 'n3721581067'}.get(name))
            if old:
                attach(old, name, addr, url, {ref: day}, q.source)
                old.checks.append('tourism')
                continue
        q.checks.append('tourism')
        points.append(q)

    # A restaurant's web page and the map may describe two businesses in
    # one building. Keep the mapped name, date and point for comparison,
    # flag the conflict and do not invent two adjacent shop signs.
    if town == 'sestriere':
        for old, slug in [('n2419128804', 'qbsestriere'), ('n2409064244', 'cumale')]:
            site = feature(old)
            new = next(q for q in points if 'operator/' + slug in q.source)
            if site and site.host == new.host:
                site.precision.append(
                    'different restaurant listed in the same building, verify current name'
                )
            if site and slug == 'qbsestriere' and address_key(site.address) == address_key(new.address):
                new.p = site.p
                new.accuracy = 'site'
                new.precision.append('earlier mapped bar at this address')
                new.source.update(site.source)
                rejected.append(
                    dict(
                        name=site.name,
                        address=site.address,
                        source=next(iter(site.source)),
                        day=next(iter(site.source.values())),
                        reason='another bar confirmed on operator site at this address',
                    )
                )
                points.remove(site)

    if town=='jouvenceaux':
        from sauze import chez_nous
        chez_nous(root,html,points,buildings)

    methods = {key: method for key, _, _, _, method, _ in records(root, town)}
    for q in points:
        if q.accuracy == 'point' and address_key(q.address):
            national = [p for k, d, p in addresses.get(address_key(q.address), []) if k in methods]
            if national and all(p.distance(g.Point(q.p)) > 35 for p in national):
                q.precision.append('mapped point and civic register disagree')
        for k in q.source:
            if k in methods:
                q.precision.append('ANNCSU method ' + methods[k])
        if q.accuracy in ('address', 'block') and q.host is None:
            q.precision.append('building unconfirmed')


def places(root, town, buildings):
    tree = g.STRtree([b.geometry for b in buildings])
    points = []
    sites = {k: i for i, b in enumerate(buildings) for k in b.observations if k[0] in 'wr'}
    addresses = civics(root, town)
    rows = mapped(root, town)
    frontages = defaultdict(list)
    for ref, day, shape, tags in rows:
        if 'highway' in tags and 'name' in tags:
            frontages[street_key(tags['name'])].append(shape)
    for ref, day, shape, kind, t in named_places(rows):
        p = shape.representative_point()
        address = ' '.join(t.get(k, '') for k in ('addr:street', 'addr:housenumber')).strip()
        host = nearest_host(tree, p) if kind not in ('square', 'parking') else None
        if shape.area and ref in sites:
            host = sites[ref]
        points.append(
            Place(
                t['name'],
                kind,
                [round(p.x, 2), round(p.y, 2)],
                {ref: day},
                'site' if shape.area else 'point',
                address,
                host,
                trade=(t.get('shop') or t.get('amenity') or t.get('office') or '')
                if kind in BUSINESS
                else '',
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
            if (
                exact
                or (
                    not q.address
                    and q.kind == item.kind
                    and normal(q.name) == normal(item.name)
                    # A name may still be on the right square even when a
                    # calculated address is on the wrong end of the street.
                    and address_key(item.addr)
                    and any(
                        shape.distance(g.Point(q.p)) < 12 for shape in frontages[address_key(item.addr)[0]]
                    )
                )
                or (d is not None and d < 75)
                or (d is None and normal(q.name) == normal(item.name))
            ):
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
            if item.ref == 'comune.sestriere/37494' and 'n3721581844v1' in q.source:
                # The municipal listing avoids the spelling error in the
                # historic shop pin. Retain that spelling for searches.
                q.aliases.append(q.name)
                q.name = item.name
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
    refine(root, town, points, addresses, tree, rejected, buildings)
    # Public named buildings often lack a classified OSM shop or amenity.
    for i, b in enumerate(buildings):
        if not b.name or any(
            (similar(b.name, q.name) or b.name in q.aliases)
            and (q.host == i or b.geometry.distance(g.Point(q.p)) < 12)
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
        write(
            root / (town + '-places.json'), dict(places=[p.data() for p in items], unresolved=unresolved)
        )
