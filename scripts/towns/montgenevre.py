"""Selected public facts and map comparisons for the French side of the pass.

Each row asserts a title and one address line from the resort. The optional
map reference identifies the same business or monument, independently of
the tourism pin. A changed label or a moved pin needs fresh review.
"""

import re
import shapely as g
from coordinates import world
from districts import STUDY

ROOT = 'https://montgenevre.com/prestataire/'
# Page, endpoint, title, address, kind, site, maximum separation in metres, caution
CHECKS = (
    (
        'church',
        'eglise-saint-maurice-791710',
        'Église Saint-Maurice',
        'Rue de l’Église',
        'church',
        'w175091919',
        13,
        '',
    ),
    (
        '793684',
        'chapelle-saint-roch-793684',
        'Chapelle Saint-Roch',
        'Rue de l’Eglise',
        'church',
        'w175090391',
        35,
        'tourism pin 30 m along the lane, chapel footprint preferred',
    ),
    (
        '793531',
        'chapelle-notre-dame-des-sept-douleurs-793531',
        'Chapelle Notre Dame des Sept Douleurs',
        'Rue de la Chapelle',
        'church',
        'w175091525',
        10,
        'mapped chapel identified by the blue front and memorial',
    ),
    (
        '791886',
        'chapelle-sainte-anne-791886',
        'Chapelle Sainte-Anne',
        'Route Nationale 94',
        'church',
        'w175091413',
        10,
        '',
    ),
    (
        'obelisk',
        'obelisque-napoleon-795798',
        'Obélisque Napoléon',
        'Place de l’Obélisque',
        'landmark',
        'n3469636074',
        11,
        'memorial position from map and aerial, separate from road island',
    ),
    (
        '5874001',
        'durancia-centre-balneo-spa-5874001',
        'Durancia – Centre Balnéo & Spa',
        '1100 Route de France',
        'landmark',
        'BATIMENT0000000351626304',
        14,
        'reception and spa in the same building',
    ),
    (
        '477760',
        'office-de-tourisme-de-montgenevre-477760',
        'Office de Tourisme de Montgenèvre',
        '320 Route d’Italie',
        'landmark',
        'n2187436089',
        11,
        '',
    ),
    (
        '271268',
        'La-Poste-Agence-Communale-271268',
        'La Poste – Agence Communale',
        '1 Rue de l’Église',
        'service',
        'n5172913927',
        14,
        'agency pin on municipal building row',
    ),
    (
        '271288',
        'pharmacie-serre-271288',
        'Pharmacie Serre',
        '10 Rue de l’Église',
        'service',
        'n2300711258',
        7,
        '',
    ),
    (
        '268338',
        'ski-service-montgenevre-268338',
        'Ski Service Montgenèvre',
        '8 Rue de l’Eglise',
        'shop',
        'n9152314694',
        10,
        'map and directory disagree on street number, 10 and 8',
    ),
    (
        '269143',
        'intersport-les-montagnards-269143',
        'Intersport – Les Montagnards',
        '14 Rue des Montagnards',
        'shop',
        'n3178770561',
        10,
        '',
    ),
    (
        '269163',
        'intersport-les-anges-269163',
        'Intersport – Les Anges',
        'Rue des Chalmettes',
        'shop',
        'n3178720218',
        10,
        '',
    ),
    (
        '271260',
        'intersport-josephine-pavesi-hameau-de-lobelisque-271260',
        'Intersport Joséphine PAVESI – Hameau de l’Obélisque',
        'Place de l’Obelisque',
        'shop',
        'n8205138514',
        13,
        'residence and street names differ on the map',
    ),
    (
        '2991331',
        'intersport-josephine-pavesi-transalpin-2991331',
        'Intersport Joséphine PAVESI – Transalpin',
        'Immeuble le Transalpin',
        'shop',
        'n3178791577',
        35,
        'tourism pin across the arcade, map shop on Route d’Italie',
    ),
    (
        '2991339',
        'intersport-josephine-pavesi-residence-du-golf-2991339',
        'Intersport Joséphine PAVESI – Résidence du Golf',
        'Résidence du Golf',
        'shop',
        '',
        5,
        '',
    ),
    ('271248', 'proxi-271248', 'Proxi', 'Hameau de l’Obélisque', 'shop', 'n11076456897', 15, ''),
    (
        '271252',
        'astier-sports-skiset-271252',
        'Astier Sports – Skiset',
        '529 Route d’Italie',
        'shop',
        'n5172977857',
        15,
        '',
    ),
    (
        '271277',
        'snowbox-sport-2000-271277',
        'SnowBox – Sport 2000',
        '313 Route d’Italie',
        'shop',
        'n6250031052',
        5,
        '',
    ),
    (
        '271278',
        'spar-montgenevre-271278',
        'Spar Montgenèvre',
        'Résidence Le Napoléon',
        'shop',
        'n5172957515',
        10,
        '',
    ),
    (
        '271279',
        'planete-blanche-skimium-271279',
        'Planète Blanche Skimium',
        '64 rue de la Menuiserie',
        'shop',
        'n5172936562',
        9,
        '',
    ),
    (
        '271291',
        'au-chalet-du-guide-skiset-271291',
        'Au chalet du guide – Skiset',
        '245 rue de l’Obélisque',
        'shop',
        '',
        6,
        '',
    ),
    (
        '271308',
        'le-graal-cafe-271308',
        'Le Graal Café',
        '503 Route d’Italie',
        'bar',
        '',
        6,
        'pin at edge of square, exact building uncertain',
    ),
    (
        '362071',
        'chalet-saint-bernard-362071',
        'Chalet Saint Bernard',
        'Rue de l’Eglise',
        'stay',
        'n5172925244',
        10,
        'two street names for a corner building',
    ),
    (
        '4865881',
        'sno7-go-sport-4865881',
        'Sno7 – Sport 2000',
        '537 Route d’Italie',
        'shop',
        'n6145237303',
        18,
        'previous shop name on map, same residence',
    ),
    (
        '4876521',
        'skipass-ta-bar-a-pates-4876521',
        'Skipass…ta – Bar à pâtes',
        '50 Rue de la Menuiserie',
        'restaurant',
        '',
        6,
        '',
    ),
    (
        '4878944',
        'bar-restaurant-de-lhotel-anova-4878944',
        'Bar – Restaurant de l’Hôtel Anova',
        '511 Rue de l’Obélisque',
        'restaurant',
        '',
        5,
        'within Anova, dining room position estimated',
    ),
    (
        '4879030',
        'les-chalmettes-bar-restaurant-4879030',
        'Les Chalmettes – Bar – Restaurant',
        'Résidence Les Chalmettes',
        'restaurant',
        '',
        6,
        'building complex on the ski side',
    ),
    ('4879044', 'le-transalpin-4879044', 'Le Transalpin', 'Immeuble le Transalpin', 'restaurant', '', 6, ''),
    (
        '4914606',
        'le-petit-creux-snack-restaurant-4914606',
        'Le Petit Creux – Snack – Restaurant',
        '309 Route d’Italie',
        'restaurant',
        '',
        5,
        '',
    ),
    (
        '5397786',
        'sherpa-montgenevre-5397786',
        'Sherpa Montgenèvre 1860',
        '356 Rue de l’Église',
        'shop',
        'n5172912339',
        11,
        '',
    ),
    (
        '6321940',
        'ski-palace-village-6321940',
        'Ski Palace – Village',
        '323 Route d’Italie',
        'shop',
        '',
        5,
        '',
    ),
    ('6705949', 'le-cerf-blanc-6705949', 'Le Cerf Blanc', '364 Rue de l’Eglise', 'shop', '', 6, ''),
    (
        '7249452',
        'la-cabane-a-suc-7249452',
        'La Cabane à Suc’',
        'Télécabine du Chalvet',
        'bar',
        'w1573957713',
        12,
        '',
    ),
    (
        '7509063',
        'isabel-7509063',
        'Isabel',
        '627 route d’Italie',
        'restaurant',
        'n10308747509',
        25,
        'same street number, tourism pin west of mapped restaurant',
    ),
    (
        '7595989',
        'hola-laverie-7595989',
        'Hola Laverie',
        '104, Rue de l’Ecole Marius Faure',
        'service',
        'n7799349485',
        9,
        'street names disagree at the cinema, retain map pin',
    ),
    ('226275', 'anova-hotel-spa-226275', 'Anova Hôtel & Spa', '511 Rue de l’Obélisque', 'stay', '', 5, ''),
)

PAGES = {key: ROOT + slug for key, slug, *_ in CHECKS}
SOHO = 'https://soho-archi.com/projet/centre-balneoludique-durancia/'
PUBLIC_LAMP = 'https://montgenevre.fr/chemin-de-leau-et-de-lhistoire/'
# Use the short form near the pavement. Keep the complete published name
# as an alias so that the ski-shop branches are separately searchable.
LABELS = {
    '271260': 'Intersport – Hameau de l’Obélisque',
    '2991331': 'Intersport – Transalpin',
    '2991339': 'Intersport – Résidence du Golf',
    '4879030': 'Les Chalmettes – Bar Restaurant',
    '4878944': 'Bar Restaurant de l’Hôtel Anova',
    '4914606': 'Le Petit Creux',
}


def verified_pins(root, html):
    import numpy as np

    for slug, page, title, address, kind, site, distance, note in CHECKS:
        url = ROOT + page
        doc, day = html(root, 'mg-' + slug, url)
        marker = re.search(r'LatLng\((44\.\d+),\s*(6\.\d+)\)', str(doc))
        if (
            not marker
            or doc.select_one('h1').get_text(strip=True) != title
            or address not in doc.select_one('.adresse').stripped_strings
        ):
            raise ValueError('Recheck ' + url)
        (xy,) = world(np.array([[float(marker[2]), float(marker[1])]]))
        pin = g.Point(xy.round(2))
        if not STUDY['montgenevre'].contains(pin):
            raise ValueError('Pin outside town ' + url)
        yield slug, title, address, kind, site, distance, note, pin, day


def baths(root, data, shapes):
    """Attach the outdoor pools to the spa without changing IGN footprints."""
    if data['id'] != 'montgenevre':
        return
    from inventory import mapped
    from streets import rings
    from typology import heights

    pools = data['baths'] = []
    roofs = g.union_all(shapes, grid_size=0.01).buffer(0.082, join_style='mitre')
    for ref, day, outline, tags in mapped(root, data['id']):
        if ref.split('v')[0] not in ('w512074113', 'w512074114', 'w512074115'):
            continue
        assert tags['leisure'] == 'swimming_pool'
        s = outline.difference(roofs, grid_size=0.01).simplify(0.06)
        assert s.geom_type == 'Polygon' and s.area > 0.8 * outline.area
        pools.append(
            dict(
                source={ref: day},
                rings=rings(outline),
                rim=rings(s)[0],
                photo=SOHO,
                checked='2026-12-18',
                estimated=['rim', 'waterLevel', 'material'],
            )
        )
    assert len(pools) == 3
    spa = next(q for q in data['places'] if 'montgenevre.com/5874001' in q['source'])
    # The outdoor lap pool connects to the curved glass hall on a level
    # deck. Trace the deck separately from the water and clip it against
    # the walls. Reserve this larger solid in the collision map too.
    hall = data['buildings'][spa['host']]['polygons'][0][0]
    for pool in pools:
        if 'w512074113v1' in pool['source']:
            deck = g.union_all(
                [g.Polygon(pool['rim']).buffer(0.85, join_style='mitre'), g.LineString(hall[26:31])]
            ).convex_hull
            deck = deck.difference(roofs, grid_size=0.01).simplify(0.046)
            assert deck.geom_type == 'Polygon' and deck.area < 400
            pool['deck'] = rings(deck)[0]
            pool['estimated'].append('deck')
    for pool, (low, _, high) in zip(
        pools, heights([g.Polygon(q.get('deck', q['rim'])) for q in pools]), strict=True
    ):
        pool.update(host=spa['host'], floor=round(low - 0.33, 2), surface=round(high + 0.186, 2))
    spa['links'].append(SOHO)
    spa['aliases'] = ['Balnéo', 'Spa']
    marker = next(q for q in data['places'] if 'montgenevre.com/obelisk' in q['source'])
    marker['aliases'] = ['Place de l’Obélisque']
