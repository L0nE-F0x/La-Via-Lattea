# Survey of the nine playable bases

For the current game see [coverage across all nine bases](TOWN_COVERAGE.md) and [checkpoint 42 field notes](VALLEYS.md). The baseline below comes from `1aae27f`, which used the town layout of `cd8d5ef`. See the [matched pictures and performance table](OVERNIGHT_REPORT.md). The comparison counts small auxiliary buildings. A mapped business may have closed or moved, and the directories can miss businesses.

## Coordinates and boundaries

One game unit is a metre. Use the same local projection for every layer as the existing terrain, with east equal to (longitude − 6.88) × 78,900 and south equal to (44.96 − latitude) × 111,130. The [survey window file](../scripts/towns/districts.py) separates the continuous urban fabric of Sauze and Jouvenceaux. These are practical extents around the named places in this game. They exclude outlying hamlets and mountainside refuges. The Pragelato window covers Pattemouche and Plan (353 outlines), the connecting settlements and the main village (604 more). Its eastern edge at x = 5,560 now fits inside the playable limit of 6,200 and the expanded 5 m terrain grid, whose last sample is at 6,395. The current Sauze window extends along Via Richardette beyond the original audit.

Independently check the alignment against the Via Louset roundabout at (−28.9, 333.9) and the western edge of Piazzale Fraiteve at (−103.3, 201.7), then check the Kandahar parking aisle and the round towers. Their sources are recorded in the [centre survey](phase7/sestriere.md). A GPS location is unsuitable for correcting individual doorways by eye. The ground is the game’s smoothed 5 m survey of bare earth with a 24 m backdrop. Streets, cuts, terraces and roof ridges are not in that model.

Keep the playable space open at the spawn, both ends of lifts, ticket office, promenade, parking bays, mission doors and drive lanes. During testing ride the steep run into town, travel to the street, get out and walk to a door. Keep the old door identities for saved games. Changes to a footprint for these routes must be counted separately from original survey geometry. Examine measured outlines, building height and shape at distance, then at 1.7 m above the pavement. Work on one town at a time. The first is Sestriere, followed by its neighbouring base Borgata.

The first version of the Sauze boundary split the Hotel Miravalle complex across two windows, double-counting two OSM parts. The corrected survey includes the complex in Jouvenceaux. The inventory check tests the entire set for overlaps larger than 0.01 square metres, duplicate IDs, missing dates, scale errors and file changes.

## Findings before editing

The initial comparison uses each feature’s interior point to assign it to an area. Streets below count distinct named OSM roads and paths. Parking counts OSM parking sites. Lift counts include OSM stations and separate terminal objects. They do not count operating chairlifts. The two building columns often refer to the same structures. They must not be added.

| Base | Official outlines | OSM outlines | Named streets | Parking | Lift station records | Biggest differences seen from the air and on the street |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Sestriere | 338 | 227 | 21 | 30 | 6 | Surveyed centre is recognisable. Missing flanks west of town and north of the roundabout, repetitive apartment blocks, empty piazza and generic trades under arcades. |
| Borgata | 255 | 35 | 3 | 2 | 5 | Almost the entire long strip of small buildings beside Via del Colle is absent. The real curved blocks at the southwest end are reduced to separated boxes. |
| Pragelato | 936 | 886 | 44 | 44 | 2 | The original map cuts off east of Pattemouche. Scattered boxes interrupt the terraces and the main village is mostly absent. |
| Sauze d’Oulx | 566 | 429 | 29 | 13 | 4 | Missing northern blocks and narrow connections between the dense centre and the road bends. Many chalet roofs repeat. |
| Jouvenceaux | 300 | 198 | 7 | 6 | 1 | The closely spaced lower cluster, church surroundings and hairpins blend into the upper village. Old buildings do not follow the bends. |
| Sansicario | 189 | 90 | 1 | 9 | 5 | Large connected residential slabs and looping roads on the terraces are mostly missing. The old street looks like an isolated hillside. |
| Cesana Torinese | 524 | 262 | 33 | 12 | 4 | The lift base is south of the old centre. The compact old street fronts and river approaches largely disappear behind a few large roofs. |
| Claviere | 262 | 138 | 16 | 11 | 3 | The national road and terraces dominate the valley. Repeated houses replace the close-packed main street, and the two national surveys overlap at the western end. |
| Montgenèvre | 831 | 813 | 35 | 56 | 21 | Parking, paths and closely packed small buildings are scarce. The real slopeside frontage and eastern development are more continuous. |

The old game filters out buildings below 48 m² and oriented rectangles over 3,200 m², normally shrinks each side to 90% of the bounding box and guesses floor counts by area. It also skips the buildings it would place across a piste or a lift. The comparison uses the resulting 2,970 eligible rectangles across the entire resort, plus 126 central outlines and two round towers. The table in the overnight report counts the subset inside the nine windows. [The audit](../scripts/towns/audit.py) independently matches these shapes to the source set with one-to-one intersection over union. A match does not establish a correct roof, active shop or doorway.

## Evidence

- The [Regione Piemonte BDTRE 2026 release](https://igr.piemonte.it/scheda-informativa/bdtre-base-cartografica-riferimento) is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use the feature ID inside the original municipality, layer and edition. The UUID column repeats across many different buildings. Use constructed buildings, including detached minor buildings, excluding cemetery tombs. Match the largest above-ground volume that covers more than a tenth of each outline. Recorded heights are attributes of the source and can be rounded or outdated. The layer dates include earlier surveys.
- The French [IGN BD TOPO®](https://www.data.gouv.fr/datasets/bd-topo-r) records come from the public Géoplateforme WFS, under [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The source ID is the IGN cleabs identifier. Keep the recorded height, floor-count field and material codes separate. On the Claviere seam, 52 overlapping records were cross-referenced to one retained building. This is a spatial match and needs visual review.
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), through Geofabrik’s [Nord-Ovest](https://download.geofabrik.de/europe/italy/nord-ovest.html) and [Provence-Alpes-Côte d’Azur](https://download.geofabrik.de/europe/france/provence-alpes-cote-d-azur.html) extracts. Both PBF headers give 16 December 2026, 21:21:18 UTC. Retain type, object ID, version and edit date. Use mapped names and attributes, not user account or contact details. Declared building tags are joined at 40% intersection over union or better. Additional largely disjoint outlines are retained. Possible duplicates with an ambiguous overlap stay out. Missing records and stale survey data make even this union an approximation.
- [Italian national orthophotography](https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0) from AGEA 2012 and [IGN orthophotography](https://data.geopf.fr/wms-r/wms?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0) were used as visual comparisons only. Piemonte’s 2024 AGEA viewer timed out. Older images help check street patterns. They cannot establish present-day occupancy. A perspective game camera also shifts features on steep slopes relative to a vertical orthophoto. No aerial or third-party street photograph goes into the game.
- The existing [Italian and French elevation pipeline](../scripts/regional.py) uses Piemonte ICE DTM and IGN RGE ALTI®. Refer to [game data credits](../public/data.html) for those and the wide-area grid.

## Repeating the audit

Use a separate cache for each edition. The [input ledger](../scripts/towns/snapshot.json) records the downloaded file hashes and exact requests. The French service and latest OSM files can change. The private overnight cache retains the checked files. New downloads should be reviewed as a new survey.

```sh
CACHE="$HOME/.cache/via-lattea/town-survey"
uv venv "$CACHE/venv" --python 3.13
source "$CACHE/venv/bin/activate"
uv pip install -r scripts/towns/requirements.txt
python scripts/towns/sources.py "$CACHE/data"
python scripts/towns/osm.py "$CACHE/data"
python scripts/towns/places.py "$CACHE/data" sestriere
python scripts/towns/check_inventory.py "$CACHE/data"
python scripts/towns/audit.py "$CACHE/data"
python scripts/towns/aerial.py "$CACHE/reference"
CAPTURES="$CACHE/webgpu" node scripts/towns/views.mjs
WEBGL=1 CAPTURES="$CACHE/webgl" node scripts/towns/views.mjs
```

The camera script compiles an instrumented production build into a unique temporary directory with a local preview. It uses the game loader, terrain, lighting and scenery, with fixed cameras in place of player movement. No camera controls are compiled into the normal build. The standard playtests use the game’s normal controls.

## Sestriere district build

The original [Sestriere centre](phase7/sestriere.md) supplies the fitted arcades and playable shop bays. Compile the district after the audit, with the same checked input folder.

```sh
python scripts/towns/compile.py "$CACHE/data" sestriere
python scripts/towns/check_models.py sestriere
python scripts/towns/roofs.py
python scripts/towns/bake.py
node --test scripts/town-survey.test.mjs
```

The [downloadable district](../public/towns/sestriere.json) separates each footprint's original polygons from changes for routes. Exterior rings are clockwise in east and south coordinates. Ring zero encloses the building, later rings enclose courts. A mapped tower can be a part of a larger complex. The [game clearance model](../scripts/towns/clearance.mjs) includes the actual boarding and unloading areas, pistes, roads, parked vehicle, ticket point, mission stops and chalet decks. The checker re-samples the ground along every wall at intervals of at most 80 cm, with a 1.25 m lattice inside. The underlying terrain is coarser. A stone foundation extends below the lowest sample and a roof must clear the highest one. The geometry tests cover the compiled massing. Artist-model decoration, arcades and shop awnings still need a visual pass.

The [Comune di Sestriere directory](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/shopping-aziende) uses the [municipal legal notices](https://www.comune.sestriere.to.it/it-it/note-legali). Import the public business name, its address and source link. Skip contacts. Match OSM points, address points and business names, then cross-check selected central hotel addresses at [Sestriere tourism](https://sestriere.it/dove-dormire/). Keep contradictory or unplaced records separate. A branch can share a name with another store. Co-located points and old names still need field verification. Do not send a player to an unlocated shop.

The addition of [ANNCSU](https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/index.html) revealed eight further structures along Via Principi di Piemonte. The revised audit includes that road up to the hotel. Agenzia delle Entrate and Istat publish the [national register](https://www.dati.gov.it/node/view-dataset/dataset?id=c069fc68-1d79-4eb4-a01f-c78da6bd053f) under CC BY 4.0. The 1 December Piedmont file supplies access identifiers, dates and the [location method](https://www.istat.it/wp-content/uploads/2022/05/Specifiche-tecniche-anccsu-2024.pdf#page=8). Sestriere uses methods 4 and 5. Treat these as estimates. At Piazza Fraiteve 2/A the register and mapped shop disagree by over 100 m. The street guide retains the map pin, the conflicting access ID and the warning. A municipal listing alone is insufficient to assume a shop is still open.

The [operator checks](../scripts/towns/operators.py) compare public names and street numbers again when regenerating. Examples include [Passet Sport on Via Pinerolo](https://www.passetsport.com/contattaci/) and [the separate shop on Via Louset](https://sestriere.it/shopping-e-acquisti-a-sestriere/). The [Nest Hotel](https://www.nesthotel.it/contatti) photo matches the stepped glass building in the 2012 aerial. Its civic point falls on Grand Hotel. The earlier Shackleton name is an alias. [The View](https://www.sestrieresportcenter.it/The-View.htm) belongs on the sports centre. The older map entry Bar Kandahar shares an address with [QB Sestriere](https://www.qbsestriere.com/). Only the latter appears in the main list. Conflicts and uncertain building matches stay explicit in the data.

The [street review](../scripts/towns/observations.py) records the building ID, reference and date for estimated silhouettes. The most important comparisons so far are [Du Col’s folded glazing](https://www.gruppoabc.it/en/accommodation/hotel-du-col/hotel.html), [Hotel Cristallo’s stacked balconies](https://www.hotelcristallosestriere.com/it/), [the arcades](https://sestriere.it/sestriere-sold-out/), [the two hotel drums](https://www.aurumhotels.it/hotel-torri/photogallery.html) and [the aqua balcony rails at the Olympic Village](https://www.lastampa.it/torino/2025/11/12/news/sestriere_villaggio_olimpico_in_vendita-15392581/). The two smaller towers at the separate [Uappala site](https://www.uappalasestriere.com/corsi-e-skipass) use circles fitted to the southern arcs of [the OSM complex](https://www.openstreetmap.org/way/217624788). Plate heights, colours and facade finishes are all estimates. The ground floor volume of a large building does not necessarily represent its full height. Records keep both values.

On the Italian side, the [ICE DSM catalogue](https://www.dati.gov.it/node/view-dataset/dataset?id=359ead97-80d9-4444-81cd-f4938bd1d40d) returned no download URL. The regional [accommodation register](https://www.dati.gov.it/node/view-dataset/dataset?id=cec52351-cf22-478a-b2ef-66ab50b02c5b) timed out. No facts are inferred from these unavailable files.


The wall check distinguishes a whole party wall from a low garage against a taller hotel. It reserves the adjoining roof including ridge, snow and trim, then admits windows and balconies above that level. This exposed 112 wall segments on 38 buildings in the first Sestriere check. Playable doors stay on street-facing walls.

The game loads the compressed `towns/districts.vl` extract alongside the height grids. Each district hides only its superseded boxes. The stable entrance order and the original road alignment remain available to the trip and lift systems. Footprint walls stop the player and feed the skier obstacle index. The ground shader and tree filter share a sparse texture made from the physical surfaces, sidewalks and mapped connectors. It is sampled on the same grid on both graphics backends. Grey road surfaces beyond the marked drives can be explored on foot. The car still follows the designated network.

## Fitting the street details

The [Blender workshop](../scripts/towns/blender_mesh.py) uses local metres, with +Z towards the street and Y up in the game. The second texture coordinates encode material type and window illumination. The renderer uses the same scanned grain, stone, plaster and reflection maps as the rest of the village. Only the small geometry library is new. Rebuild it from the project root with Blender 5.3 and the survey environment.

```sh
blender -b -t 6 --python-exit-code 1 -P scripts/towns/joinery.py
python scripts/towns/pack.py joinery
node --test scripts/town-survey.test.mjs
```

The solid trim follows the same pitch and bay spacing as the painted windows. A clearance check against neighbouring buildings limits deep balconies to free facades. The deck height also needs at least 2.76 m over the uphill pavement. The boiler flue uses a point inside a roof triangle, at its interpolated height. These details are architectural estimates, including the choice of shutters and handrails. Ordinary access doors are decoration. A game entrance keeps its operating handle and stair collision.

A local inspection can be repeated with `NEARBY=20 CAMERAS='{"fraitevino":[-111.8,158.87,1.72,-114.07,143.57,7.6,66]}' CAPTURES=/tmp/via-towns node scripts/towns/views.mjs 0`. The JSON includes nearby named instances to help track a visual issue to the right model. The test page is built in a temporary directory. It never changes the production game.

### Piazzale Agnelli and the western skyline

[The builder](https://www.gilardi.it/project/torre-orologio-sestriere/) identifies the site and uses of the shopping centre. The [structural design views](https://www.archilovers.com/projects/15828/torre-dell-orologio-progetto-delle-strutture.html) show a square clock shaft, a low arcade and several separate eaves. The source outline wraps the open court. [The fitting script](../scripts/towns/compounds.py) measures the northern edge, takes the intersection of the estimated roof sections with the surveyed outline and keeps the arcade face at the ground-floor level. The clock has two visible faces in the reference. The other two are a design assumption. The dial advances by the resort minute.

[The two original hotel towers have different diameters](https://www.studiostefanelli.it/dettaglio-progetto.asp?cat=4&id=69). The game uses the radii from the OSM shapes, separate floor counts and roof details. The new cylinders at Uappala (mapped as Villaggio degli Atleti) have separate supports for clearance under the projecting rooms. They use an estimated eight levels. All five parts belong to existing buildings. Their dated references and estimates are in the source JSON. The ground-plan overlap measure counts the main surveyed outlines only.

```sh
blender -b -t 6 --python-exit-code 1 -P scripts/towns/sestriere_models.py
python scripts/towns/pack.py torri
```

Check the pillar, arc and appurtenance footprints with `python scripts/towns/check_models.py sestriere`. Compare the centre at `WEATHER=Live` with a fixed hour in the optional eighth camera field. The closest inspection of the white tower should also include the spruce at (−267.18, 396.65).

### Winter trees

The close spruce, fir, stone pine and bare larch use the same seeded locations, heights and trunk radii as before. Their original geometry and frost patterns can be rebuilt without a source download or credits.

```sh
for tree in larice peccio spruce fir cembra
do
  blender -b -t 4 --python-exit-code 1 -P scripts/towns/winter_trees.py -- "$tree"
  python scripts/towns/winter_trees.py "$tree"
done
node --test scripts/larches.test.mjs scripts/alpine-assets.test.mjs
```

### Individual garden trees

The [Meta and World Resources Institute CHMv2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) release from 2026 covers these towns in quadkey `1202230011`. Source imagery for CHM © 2016 Vantor. Accessed 17 December 2026, adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The private cache stores the one regional GeoTIFF and its hash. Existing caches can add it with `python scripts/towns/sources.py "$CACHE/data" canopy`. The [dataset notebook](https://github.com/facebookresearch/dinov3/blob/main/notebooks/chmv2_dataset_exploration.ipynb) documents the metre units.

[The planting pass](../scripts/towns/gardens.py) reads the local raster tiles. It keeps survey dates and the pixel column, row and original height proxy. A point in a BDTRE garden or vegetated plot gets the plot ID and date as well. Each putative crown must remain distinct from nearby peaks and clear of gameplay corridors. These are inferred positions above ground. The census of OSM tree points is separate and takes precedence. The game stores only the accepted trunk position, estimated height and species variant in its small binary. The forest renderer handles the rest. Photographs informed both green margins of Banchetta’s drive, where CHMv2 misses most of the visible trees.

### Street furniture and traffic

[The placement pass](../scripts/towns/furnish.py) reads mapped nodes and uses the segment tangent for most orientations. A nearby path takes priority for a bench. On sloping ground the seat faces downhill. The database records the original point, the displayed position and any displacement. Real positions have no invented opening hours, contents, service schedules or capacity. The estimated decoration beside a business refers back to its place record. A parked vehicle refers back to a parking polygon, or to a reserved game space if it belongs to a player. OSM nodes and regional surfaces can describe the same road or parking lot.

The [disk spire](https://climbfinder.com/en/climbs/colle-del-sestriere-pragelato) and the [stone fountain](https://www.komoot.com/highlight/2101649) stand over different OSM points. The latter is near the [memorial dedicated to Fausto Coppi](https://www.comune.sestriere.to.it/it-it/novita/avvisi/2020/news-comunicati-stampa/sestriere-inaugurato-al-colle-il-monumento-intitolato-a-fausto-coppi-172586-1-b4043911fcd337ccf797c04f5ec7dc99). No inscription or likeness has been copied. All street furniture designs and the number of disks are visual approximations. The measured positions use OSM dates. Each temporary placement refers to an underlying dated feature.

The [pavement probe](../scripts/towns/pavement.mjs) uses the same wheelbase, centreline, road grid and terrain interpolation as the game. Reject a vehicle site if wheel heights depart from the best plane by more than 19 mm at either terrain setting. Use the same geometry for collision clearance checks, including both official game lots, the Kandahar booth, garage and railing.

```sh
blender -b -t 6 --python-exit-code 1 -P scripts/towns/arredo.py
python scripts/towns/pack.py arredo
# Optional reprocessing of the original private Meshy exports
blender -b -t 6 --python-exit-code 1 -P scripts/towns/street_models.py -- "$MESHY_SOURCES"
python scripts/towns/pack.py panchina bidone vasca terrazza portasci citycar navetta familiare pulmino gianni marta guida
node --test scripts/town-objects.test.mjs
```

The shipping models contain fitted, decimated meshes and their textures, so the build needs neither the private source art nor an API key. Place the original GLBs at `$MESHY_SOURCES/<asset>/source.glb` for an art rebuild. The two named meshes share a material. The full and simplified versions agree at the tyre and foot contacts. A square snow cap and a separate alpine spruce replace the original lumpy plant. The moving drive vehicles and player use separate rigs.


## Individual street models

Run `python scripts/towns/sculpt.py sestriere sestriere_hotels` after compiling the district. Each `.vlm` file contains a gzipped, self-contained GLB in metres with two meshes. Ground contacts follow the exact compiled ring. Both meshes use the same pivot and material atlas. The smaller version loads with the larger one. The renderer releases both geometries after leaving the area. An offline failure keeps the footprint, roof, window pattern and collision shell.

Compare the [Grand Hotel galleries](https://www.crystalski.co.uk/ski-resorts/italy-ski-holidays/sestriere/grand-hotel-sestriere/), the [Nest lookout and terrace supports](https://www.nesthotel.it/contatti), the [entrance to Principi](https://www.gruppoabc.it/en/accommodation/hotel-principi-di-piemonte.html) and [its west front](https://www.booking.com/hotel/it/principi-di-piemonte-sestriere.en-gb.html) with the [in-game views](overnight/sestriere-hotels.webp). Two extra aerial frames in `aerial.py` cover Via Assietta and the upper hotel. A dated visual interpretation provides the ploughed approach at the end of Via Principi di Piemonte. The entrance width and band of cleared snow are estimates. Extra storeys on the centre of the hotel, the belvederes and the glass railings are also estimates. No photographs are in the models.

The 1.41 MiB compressed total uses 36,571 / 4,293 triangles at Grand Hotel, 9,561 / 3,238 at Nest and 35,690 / 5,584 at Principi. Two Blender builds produced identical files. The large hotel walls have been checked in the game from the valley, on the terrace and from the upper roads. The geometry checks also compare roofline, ground datum and reduced triangles on both levels.

## Street directory and viewpoints

The directory uses the dated town JSON on demand. It retains separate branches, alternative spellings and the location uncertainty on each place. Overlapping parking records at the same grade are grouped when the overlap covers at least 20% of the smaller outline, or when a point is inside one. The 75 Sestriere parking records produce 54 map areas. A label for an unnamed area describes a nearby street. It conveys no access right. A game lift can differ from the map pin. For example Combetta is about 45 m away in the simulation. The game lift name is marked separately when it is the only available name.

`visits.py` samples street edges, paths and the edges and insets of plazas. It excludes building shells, mission areas, drive lanes, parked vehicles and objects, leaving at least 1.12 m around the standing point. Both terrain grids must have less than 33 cm of rise across a 1.3 m sample. Points looking through intervening buildings are rejected. The resulting poses are estimates. The saved view key hashes the town, the source ID and the name, so reordering the directory cannot redirect a walk. The game loads only checked keys from its own map. If a key is stale, it starts at the village base.

Use `node --test scripts/street-guide.test.mjs` for the data checks. With the built game on a local server, set `GAME_URL` and run `VISIT=1 node scripts/guide-playtest.mjs`. This checks four viewports, pinch zoom, search by former name, clear and keyboard selection, fallback to the old atlas, and arrival on foot. To select a different place set `TOWN` to its district ID and `PLACE` to a name with a walk. Use `?webgl` for the other renderer.

## Windows on the main streets

`places.py` retains the source trade and any alternate spellings. For example, the town directory supplies the current spelling of Bonori while the earlier spelling remains searchable. `shop-bays.mjs` reads the exact ground-floor modules used for the game. `shops.py` assigns one tenant per bay, giving priority to checked listings and mapped points. The building, side of the street, slope, low balconies, distance from a known point and existing playable doors all constrain the match. A site with conflicting businesses can be in the guide without a sign. The date of a name belongs to its source. The choice of bay and goods is always estimated.

Visual references for the yellow Passet signs and L’Orso Bianco come from [the local tourism directory](https://sestriere.it/shopping-e-acquisti-a-sestriere/). Compare [Maison Clataud at the Colle](https://www.getyourguide.com/en-gb/sestriere-l189264/winter-equipment-rental-maison-clataud-sestriere-al-barachin--t1026076/) with [the address in the tourist guide](https://turismotorino.org/it/visita/cosa-fare-e-vedere/montagna-in-inverno/maison-clataud-sport/). The font, cloth, glass, metal, window displays and lighting are original interpretations. The panels have no company artwork or borrowed textures.

Run `python scripts/towns/kit.py vetrine` to recreate the 527 KiB kit and `node --test scripts/town-shops.test.mjs` to check fitted names, dimensions and materials. A shared lettering texture serves the active town. Window contents stream within 49 m on desktop and 28 m on the lighter setting. The guide samples additional walkable space in front of the displays within 5.3 m of a path or street edge. The camera accounts for the height difference between the pavement and the bottom of the display. Check the [result at street level](overnight/sestriere-shops.webp).

## Station fits

`terminals.py` joins each station to the nearest cable end, preserving the original survey polygon. Its envelope gives minimum lateral, minimum along, maximum lateral and maximum along in metres from the axle, measured towards the span. The generated `src/surveyed-lifts.js` ties the model and collider to the OSM lift way even when the optional town file cannot load. Use `python scripts/towns/kit.py stazioni` for the 472 KiB kit. Run `node --test scripts/lift-hall.test.mjs scripts/terrace.test.mjs` for the two detail levels, lettering, ground contact, rotating rope, grip clearance and restaurant approach checks.

The [resort plan](https://www.vialattea.it/wp-content/uploads/2026/10/Skimap-26-27-TOT_V12_21.10.26-1.pdf#page=2) and [local authority](https://www.servizipubblicaamministrazione.it/servizi/saturnweb/Dettaglio.aspx?CE=umdvl1222&Pub=5921&RicCro=1) identify the lift types. Compare [the gondola glazing](https://www.skiresort.it/comprensorio-sciistico/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-monginevro/impianti-risalita/l2023/), [Garnel’s exposed green frame](https://www.skiresort.info/ski-resort/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre/ski-lifts/l2042/) and [the Capret line](https://www.skiresort.info/ski-resort/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre/ski-lifts/l2049/) with the [in-game pictures](overnight/sestriere-stations.webp). The 22 m valley gondola enclosure follows the regional dimensions. The chair equipment sits above part of the platform. The opposite ends use related estimated machinery. The [real intermediate stop](https://www.outdooractive.com/en/poi/sestriere/pic-nic-area-middle-station-fraiteve-gondola-lift/805533538/) is absent on the continuous game cable. Appearance of both Baby headworks and the [Combetta return](https://www.piemonteoutdoor.it/it/attivita/comprensori-sciistici/vialattea/sestriere/combetta) is estimated. The two Baby lines share one registered outline.

I checked the two forecourts against the 2012 aerial in `aerial.py`. The connecting path follows OSM way 1047681660. It remains snow covered on the pistes. The angle of [Il Capret](https://sestriere.it/dove-mangiare/) at the other end of the Capret lift is a fitted estimate. Its playable steps now leave the queue clear beside the east wing of Piemonte 001263/edifc/143.

### Civic buildings

The [municipal photo and address](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/scheda) and the 2012 AGEA view show the low curved hall, two wings and rooflight at site `001263/edifc/608`. The address also appears on the map. I treated the regional 3 m attribute as incomplete for the whole building. The model has three visible levels on the lower side and a shallower low wing. Its dimensions above ground are estimates. The Blender build is `python scripts/towns/sculpt.py sestriere sestriere_municipio municipio`. The approach is an estimated fork from `001263/el_str_tp_str/291` to the flag entrance and the offices. The existing Blender model at [Sant’Edoardo](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/chiesa-parrocchiale-di-sant-edoardo-6475-1-f9e866f7cd2d2c60) has the same triple arcade, proportions and pale stone niche as the reference.

### Roads, steps and paths

The first road layer skipped the last 1.65 m around each regional road. A small discrepancy between a surface and the centre of an approach could therefore hide the approach. [The join](../scripts/towns/street_layout.py) now extends the mapped lane right to the physical edge and narrows it inside that band. The offline check rejects uncovered portions longer than the 9 cm rounding allowance, before the snow and foundations are applied. The street map can use several separate visible spans of the same route. Raw geometry, source and date remain in each way. The Piedmont road-name axes often cut across buildings. Their line on the map is restricted to sections supported by a street surface. The widths of roads without a width tag are estimates.

Via Monterotta needed a small local bend around two corners. That alignment is estimated, has the same endpoints and stays within the mapped road width. The database preserves its OSM line. The measurements in `coverage.network` count lengths of the surface OSM ways, including paths, excluding tunnels and with shared segments counted for each record. `underBuildings` and `underPistes` separate occluded parts of the route. An example is [a pedestrian passage with a negative layer](https://www.openstreetmap.org/way/368544204) at the west arcade. The game cannot walk underneath the building. The route remains in the source layer. The grade and the original path are retained. The set of streets that accept a car is separate and marked in gold.

### Regina Pacis

The outline of [Madonna Regina Pacis](https://www.openstreetmap.org/way/1125918247) on the map has an area of about 140 m². The regional wall footprint is 73 m² and lies several metres southwest. The footpath and the position relative to the adjoining shops in the [national aerial view](https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0) are a better fit for the latter. The site record keeps both IDs, an explanation and the map warning. The [town's description and side view](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/cappella-della-madonna-regina-pacis-6473-1-63118d095448cd112c232e2c8f679a47) and [centenary photos](https://www.vitadiocesanapinerolese.it/chiesa/cronaca/a-sestriere-due-vescovi-per-i-100-anni-della-cappella-regina-pacis/) support the gable, masonry, plaster, small belfry, timber corbels and arched openings. Their dimensions above the 3 m eave are estimated. The chapel has two mesh levels and uses the same textures as the other landmarks. Rebuild with `python scripts/towns/sculpt.py sestriere sestriere_pacis pacis`. The entrance apron is an estimate and the patterned half circle above the doorway is an original interpretation.

## Borgata

Run `python scripts/towns/compile.py "$CACHE/data" borgata` followed by `python scripts/towns/check_models.py borgata`, `python scripts/towns/bake.py` and `node scripts/towns/coverage.mjs`. The footprint keys for this part of Sestriere share the 001263 prefix. The campground row in OSM is one site, while BDTRE records individual structures. Avoid duplicating the site as a giant building.

[Individual records](../scripts/towns/references.py) match the source name and an address when given. They use a specific OSM feature, regional building or registered civic point. [Operator contacts](../scripts/towns/operators.py) include [Banchetta](https://www.sestriere2000.com/index.htm), [Sciatori](https://www.sciatorihotel.it/contatti/), [the apartments at number 10](https://teit.it/), [the ski school](https://www.scuolasciborgata.com/) and [the ski club](https://sciclubborgata.it/info/). The [restaurant at 10A](https://turismotorino.org/it/visita/dove-mangiare/lteit-pizzeria-ristorante/) is distinct from the apartments. The [resort partner's list](https://www.trenitalia.com/it/i-partner/comprensorio-sciistico-vialattea.html) identifies the ticket booth. The [chapel inventory](https://chieseitaliane.chiesacattolica.it/chieseitaliane/AccessoEsterno.do?codice=83064&mode=daPortaleOA&tipo=auto) gives a name, front and side photographs. The photos themselves stay outside the project.

The old regional aerial and the newer source geometry agree on the long crescent behind Hermitage. Its timber gallery, colour and number of visible floors are group estimates from a [front view](https://www.eurospin-viaggi.it/hotel_hermitage_6). In the northeast, 125 small camping structures use a [common reference](https://www.jetcamp.com/nl/italie/camping-chisonetto/). These two sets carry `groupReference`. They do not count towards individual facade checks. The names and locations that disagree are given in [the morning notes](OVERNIGHT_REPORT.md#borgata--in-progress). They remain searchable but cannot receive inferred commercial signs.

The same joinery build now includes `CabinDoor` and `Notches`. Keep the small roofed entrance off the steep banks. `scripts/towns/doorways.mjs` samples both terrain resolutions before writing an estimated exterior door index to the runtime block. It leaves gameplay doors and named shop bays alone. The index also reserves the correct opening in the distant wall. Chimney number, timber shade and joinery are estimates.

Rebuild Visitazione with `python scripts/towns/sculpt.py borgata borgata_church visitazione`. The model uses the survey wall directions and terrain at each corner. The chapel silhouette and finishes come from the diocesan record above. Heights and ornament sizes remain estimates. `gabled.py` fits gable ends, slate roof planes, beams and gutters to angled walls. The roof is aligned to the street entrance.

The Italian surface import also accepts ground-level paved courtyards from BDTRE `aatt` and physical, at-grade tracks from `ar_vms`. These layers have their own polygon edges. They carry no inferred vehicle access. They can join two walking surfaces or provide a landing beside an entrance. Green spaces, abstract axes and unidentified surfaces in those layers are excluded.

Build the two L’Teit court models with `python scripts/towns/sculpt.py borgata borgata_teit teit corteteit`. I used the mixed residential and commercial use, numbers 10 and 10A, [summer views of the entrance](https://www.pizzeriaristoranteteit.com/) and the old aerial to identify the frontage. The separate road building is a probable match to the [winter photograph](https://teit.it/). The reference does not identify its tenant. Only the mixed-use building carries the restaurant name. The three downhill levels include the exposed lower floor. The raw 4 m attribute is kept.

For a bespoke model, `shops.PANELS` assigns a reviewed photograph and wall to a specific matched name and business type. The words come from the listing. Blender reads this record when producing lettering. A failed match therefore requires review at model build time. `scripts/street-guide.test.mjs` checks that the sign comes from one such record and the walking approach looks at this wall. `alpine_parts.py` builds rails, shutters, lights, chimney pots, stepped thresholds and arched lettering. The game reads two levels of detail from each compressed model and the same licensed texture scans as the joinery kit.

`python scripts/towns/sculpt.py borgata borgata_hotels banchetta` rebuilds Hotel Banchetta. Its 32 surveyed corners include a short extension for the doorway. The proportions of the high wing and projecting roofs come from the [hotel](https://www.sestriere2000.com/index.htm) and an [aerial view](https://www.inghams.co.uk/ski-holidays/ski-resorts/italy/milky-way-ski-area/sestriere/hotel-banchetta). The covered line between the high and low wings is inferred from the exposed continuation. The survey entrance edge also orients the search view.

Build both lodgings with `python scripts/towns/sculpt.py borgata borgata_lodges sciatori nube`. For [Sciatori](https://www.sciatorihotel.it/) the [front view](https://www.yesalps.com/en/hotels/turin-alps/sciatori-fac5c2688a2.html) shows a high gable, flags, attic and two projecting balconies. The basement follows the grade. For Nube, [winter street views](https://hoescape.com/hotels/nube-d-argento) and [summer photographs](https://www.dltviaggi.it/it/montagna/piemonte/borgata-sestriere/residence-nube-dargento) show the porch, outer stair, shutters, separate roof planes and a vertical sign. The inferred ridge heights and rear window layouts are artistic choices. The sign position can also guide the arrival bearing on narrow displays.

`compounds.shared_roofs` checks the exact registration numbers against a single enclosing [OSM feature](https://www.openstreetmap.org/way/287737218). It requires a connected plan, a photo reference for every part and agreement on the listing. The three source records stay distinct for contact, coverage and map display. They share the lowest footing for the exterior. Both levels of model detail must enclose the annex footprints. The renderer swaps the whole group in one operation so the fallback walls cannot show through the shared roof.

Build the two sides of the hotel forecourt with `python scripts/towns/sculpt.py borgata borgata_court hermitage scuolabg`. I matched [the resort listing](https://sestriere.it/dove-dormire/) and [provincial site](https://turismotorino.org/it/visita/dove-dormire/hermitage-2) to the 001263/edifc/221 outline. The [close view](https://www.eurospin-viaggi.it/hotel_hermitage_6) shows three balcony floors over the arches and another floor behind the parapet. The [courtyard photograph](https://www.happy.rentals/vacation-rental/12665-studio-valleverde-26b) shows the end gable and the dark attic. Its exact pitch is estimated. The [balcony view](https://www.dltviaggi.it/it/montagna/piemonte/borgata-sestriere/hotel-hermitage-2) and [school front](https://www.scuolasciborgata.com/it/scuola-sci-sestriere-borgata-chi-siamo) give a single slope, a corner return and the two signs. `roofs.py` also fits a single-pitch plane to the cheaper model. I checked the court against the 2012 aerial and the garden at 001263/ar_vrd/119. Both conifers have raster support. The two trunk positions are estimates. The northern one moves 2.06 m towards the garden centre for clearance. The first-party hotel page returned HTTP 403 to the reproducible importer. Its listing counts as a directory check.

#### Borgata chairlifts

The [lift inventory](https://www.skiresort.com/en/ski-resort/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre/ski-lifts/) identifies the two detachable quads and fixed-grip Nube d’Argento. At [Trebials](https://www.skiresort.info/ski-resort/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre/ski-lifts/l2043/), the curved glazing and white shoulder match the valley view. A [2017–18 installation photo, page 53](https://gpsnetwork.it/wp-content/uploads/2018/03/Ski-Passion-2017-2018.pdf#page=53) shows a ribbed green shell at Nuova Nube. Estimated cable-axis housings span 22.76 and 19.58 m on the respective survey sites. The southern end of each tray rises above the sloped rope. Both chair paths are ray-tested along the housing. The model assumes similar equipment at the upper station. Each central post replaces four corner obstacles. The chair motion and original travel times remain in use.

At [Nube d’Argento](https://turismotorino.org/it/visita/cosa-fare-e-vedere/outdoor/seggiovia-nube-dargento/), the surveyed 2.37 m strip sits entirely on one side of the running rope. It cannot span the whole lift. The exposed fixed-grip support, return brake, hood and silver finish are estimates. The photographs of a different Nube d’Argento at Madonna di Campiglio were excluded. All three use the shared equipment build described under Sestriere.

#### Valleverde

The [address source](https://www.casadaprivato.it/case-vacanza/condominio-valleverde-torino-384773) matches Via del Colle 58. The [summer courtyard](https://www.happy.rentals/vacation-rental/12665-studio-valleverde-26b) gives a second angle on the five roofs visible in the AGEA frame `borgata-amber`. It shows three balcony rails above the raised walkway, metal frames, recessed full-height shutters, vents and a spruce. The guide uses the address to locate the complex and marks the 15-parcel extent as an estimate. [OSM](https://www.openstreetmap.org/way/287737208) combines both western sections. One east outline lies several metres away from the BDTRE walls. The roof groups use the connected BDTRE records in [valleverde.py](../scripts/towns/valleverde.py). They preserve the individual contacts around the setback walls and exclude a detached building by the campsite.

Run `python scripts/towns/sculpt.py borgata borgata_valle valleuno valledue vallecurva valletre vallequattro prato corsia` after compilation. The workshop passes in the door bays and trims the gallery to the correct side of the garage. The height, pitch, exact materials, door positions, shared roof and terrace grading remain estimates. Both garage roofs use split grid triangles sampled on the game terrain. There is a height-aware view through the open court to the galleries. The sight line can clear a low roof even when a ground-level route must go round it. The game still treats the roof gardens as closed structures.

### Playable interiors

`rooms.py` keeps the original array index and host key. The new room data is separate from the business directory. Never treat a game entrance as evidence for a trading name or a cultural landmark. After assigning real shop displays, solve for the nearest clear wall modules with the smallest combined change in location and direction. Check the sill and the full approach on both terrain grids. Leave the actual partner shops, existing central arcade entrances and unchanged buildings in place. Reserve each new entrance before distributing trees, street furniture, guide arrivals, decorative doors and window rows. If optional district data is missing the original door layout still applies.

Use `TOWN=borgata node scripts/town-rooms-playtest.mjs` against the local build, or supply `GAME_URL`, `MOBILE=1` and `CAPTURES` to change renderer, use touch or save views. The test selects the actual map list for every relocated room, checks its landing, opens the interior and exits. The survey tests additionally check wall alignment, the walk out and stable IDs. These rooms are labelled as game interiors in the main map.

Rebuild the playable entrance kit with `python scripts/towns/kit.py ingressi`. It uses the same 482 mm glass offset and two lantern mounting points as the original door. Five detailed variants, a 216-triangle shared frame for distance and a single granite tread use the same finish atlas. The actual collision depth determines the tread location. The grocer, partner shops, family homes and apartments keep their existing authored nameplates. The brass symbols on the generated rooms represent game services. Check named rooms with `TOWN=sestriere MOBILE=1 node scripts/town-rooms-playtest.mjs`.

### Cassa Borgata and the two small lift cabins

The [Trenitalia listing](https://www.trenitalia.com/it/i-partner/comprensorio-sciistico-vialattea.html), [OpenStreetMap ticket site](https://www.openstreetmap.org/way/996059112) and [resort notice of 12 January 2024](https://www.vialattea.it/news/scopri-i-nuovi-smart-points-vialattea/) support a ticket office with a machine here. The notice does not identify an exact bay. The stepped front of Piemonte 001263/edifc/141 gives a recess 5.86 m wide. I placed a terminal in that recess. Its size, position and appearance are estimates. A [2021 press photograph](https://torino.repubblica.it/cronaca/2021/12/11/news/a_sestriere_lo_sci_parte_con_un_assembramento_poche_casse_aperte_sciatori_in_fila-329799897/) illustrates ticketing equipment in Sestriere. It does not establish this particular building’s facade. The two adjacent cabins at separate lifts have a similar level of evidence. All three have group references, separate from individually verified photographs.

Rebuild with `python scripts/towns/sculpt.py borgata borgata_tickets cassabg casello gabbiotto`. The diagram inside the recess uses the ski runs and lifts in the OpenStreetMap atlas. Both cabins follow the edges cut back for the player’s lift approach. The terminal has its own solid footprint. Only the front offers the standard in-game sale while lifts are running. Test with `TOWN=borgata PLACE="Cassa Borgata" VISIT=1 SIZES="desktop phone" node scripts/guide-playtest.mjs` on the local preview.

### Il Capret

The [resort directory](https://sestriere.it/dove-mangiare/) and [OpenStreetMap restaurant](https://www.openstreetmap.org/node/5396324762) support Il Capret. The [bar photograph](https://www.mycia.it/menu/sestriere/bar-ristorante-il-capret-jX7HZhD0R) shows dark mullions, white plaster over fieldstone, the vertical BAR panel and crossed cutlery, a glazed door and metal roofing. The older national orthophoto and BDTRE agree on two meeting wings. The [2021 food guide](https://www.sestriere.it/wp-content/uploads/2019/06/Gustoinquota_2021_LOWRES.pdf#page=2) lists Valuncrò by Capret. Its [OSM point](https://www.openstreetmap.org/node/5396324763) is at the east end. I kept both records, with no claim about the current operator of that door. This is a single 185.14 m² surveyed outline. The 3 m volume record is retained. The low intersecting roofs, working hatch, exact finishes and arrangement of the dining scene are estimates.

Build with `python scripts/towns/sculpt.py borgata borgata_capret capret`. The game keeps the source pin and holiday identity. During compilation the deck, tables, shelter and ten steps are fitted to the 10.13 m south wall, clear of two boarding areas. Without the local district pack the old moving chalet is available. Check both turnarounds with `TOWN=borgata TERRACES=1 INDICES=none node scripts/town-rooms-playtest.mjs`. Set `TERRACE="Il Capret"` in the camera tool to see the live dining scene. Setting it has no effect on published builds.

### Borgata sports centre

The [municipal notice of 28 July 2024](https://www.comune.sestriere.to.it/it-it/novita/avvisi/2024/news-comunicati-stampa/borgata-sestriere-inaugurato-il-nuovo-campo-da-padel-la-frazione-sempre-piu-accogliente-grazie-ai-lavori-del-psr-324061-1-aaad7ed8fecb9272246ff036d00d3605) confirms the padel opening and beach volleyball. The 2026 Piemonte download still calls 001263/attr_sp/10 a tennis court. Keep both original outlines and attributes. Use the national [2024 aerial survey](https://geodati.gov.it/geoportal-catalog/rest/metadata/item/agea%3AOI%3AORTOIMMAGINI%3Am005%2B-%2B%2B-%2B2026-09-25%2B13%3A30%3A51/html) to locate the smaller court inside the old parcel. © AGEA – Agenzia per le Erogazioni in Agricoltura, Ortofoto AgEA volo 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The national service worked where the regional viewer timed out. I checked the village, campsite and lift forecourt against this newer flight too. It shows summer ground cover.

[agea.py](../scripts/towns/agea.py) requests the necessary [WMTS](https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2024/ImageServer/WMTS?SERVICE=WMTS&REQUEST=GetCapabilities) tile. [sport.py](../scripts/towns/sport.py) fits a rectangle to the continuous blue pixels inside the register boundary. The area and lengths are checked independently. A revision that fails the fit needs a fresh review. The date and tile identifiers are attached to the estimate. Only interpreted geometry enters the data. The photographs stay out of the build. The gate layout and finishes are visual estimates. Rebuild the instanced meshes with `blender -b -t 6 --python-exit-code 1 -P scripts/towns/campi.py` and `python scripts/towns/pack.py campi`. The wire, glazing and posts share the renderer’s street kit. Each collision segment has the same footprint as its panels.

### Borgata lanes and walking views

The same municipal notice identifies porphyry on the internal streets. The model fits three BDTRE paved courts beside the chapel, and estimates widths only on short paved sections of Via Visitazione and Via San Filippo with adequate clearance between the buildings. The road names, individual feature IDs and dates are retained. The pattern, colour, extent and de-icing are estimates. The filter excludes road axes passing through houses, the long approach and distant farm tracks. A single mipmapped 256 × 256 single-channel texture describes the curved courses. The existing terrain mask reserves 255 for the stones. No individual cobble needs a mesh or collider.

The guide has 24 walking views in Borgata. For Camping Chisonetto, select camping structures with most of their area inside the mapped site, then look towards the nearest visible edge from a road or path. For the ski club use the west side of the registered building, without assuming an exact door. Combetta and Trebials are viewed from the road beyond the queue. Verify all approaches with the baked town and the two terrain settings.
