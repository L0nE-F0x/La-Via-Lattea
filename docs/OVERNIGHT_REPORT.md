# Via Lattea overnight notes • 18 December 2026

## Open this version

Run `npm run dev -- --host 127.0.0.1` in the project folder and open the local address Vite prints. The installed game and public site still point to the previous build. All overnight work stays local.

Start with **Piste map → Pistes → Kandahar Agnelli** in Sestriere. Choose the longer route, ride it and buy the simulated pass. Hold **W** to tuck, use **A** and **D** to turn, **S** to brake and **P** for the replay. On touch, steer with the stick, push up to tuck or pull back to brake.

For a street visit choose **Plan a trip → Streets → Sestriere → Park by Surf Shoppe**. Press **E** to step out. Walk with **WASD** and use **T** to change the light.

For a shorter look, open [Streets](overnight/guide.webp), search for **Torre Rossa** and select **Walk nearby**. You’ll arrive [opposite the red tower, church and clock](overnight/rossa-walk.webp). Try **Principi di Piemonte** for the upper hotel. Pinch or use the zoom buttons to explore the map. The source link on a place opens the corresponding record or data notes.

## Starting point

The checkout was clean at `cd8d5ef`, checkpoint 39. The written roadmap ends at 37. The mobile performance and home screen work in 38 and 39 are part of the baseline. All existing branches and worktrees are being kept. Nothing has been pushed, deployed or published.

The original production build and all 707 tests passed. There is no project type-check command. An external TypeScript check of the JavaScript found 383 existing diagnostics. I am comparing against that baseline and checking the new code separately.

## Riding · local commit `1aae27f`

**Try the 829 m Kandahar Agnelli.** Look down through the trees towards Sestriere. Build speed on the steep middle section and let the board run across the apron. Begin braking early near other riders. On Borgata’s piste 10, pass to the left of the chair tower about 308 m down.

There was no fixed maximum. Drag rose with speed squared and the wind, board, spray and lens stopped responding well before the fastest sections. The new setup reduces resistance when gliding, strengthens the pull along steep ground and gives a committed turn more grip and speed loss. A broadside stop still takes about 20 m from 72 km/h. The speed increase is a game tuning choice.

The fixed-step test uses morning groomed snow, the all-mountain board and 120 physics updates per second. The constant slopes run for 120 seconds from rest. Acceleration is measured as the board passes 54 km/h. These are game measurements.

| Slope and stance | Acceleration before → after (m/s²) | After 10 seconds (km/h) | Sustained speed (km/h) |
| --- | ---: | ---: | ---: |
| 10° tucked | 0.63 → 1.19 | 46 → 52 | 71 → 105 |
| 15° tucked | 1.47 → 2.20 | 66 → 80 | 88 → 133 |
| 20° tucked | 2.29 → 3.28 | 83 → 107 | 103 → 149 |
| 25° upright | 2.46 → 4.02 | 81 → 113 | 88 → 131 |
| 25° tucked | 3.09 → 4.41 | 97 → 132 | 115 → 160 |
| 30° tucked | 3.86 → 5.33 | 110 → 151 | 126 → 167 |

| Flat from 72 km/h | Before | After |
| --- | ---: | ---: |
| Upright, distance to stop | 202 m | 333 m |
| Tucked, distance to stop | 276 m | 452 m |
| Upright speed after 100 m | 33 km/h | 47 km/h |
| Tucked speed after 100 m | 45 km/h | 57 km/h |
| Braking distance | 20.0 m | 20.2 m |

Run `node scripts/speed-survey.mjs` for the measurements. The following mapped descents start 20 m from the top and stop within 3 m of the end. A test rider steers and brakes for bends, without traffic or obstacles. Separate browser rides include both.

| Mapped run | Peak km/h | End km/h | Seconds |
| --- | ---: | ---: | ---: |
| Sestriere, Kandahar Agnelli | 104 → 145 | 58 → 96 | 40.3 → 31.3 |
| Sestriere, piste 2 | 105 → 134 | 53 → 90 | 44.7 → 36.9 |
| Borgata, piste 10 | 99 → 129 | 47 → 62 | 87.8 → 72.5 |
| Borgata, 32 bassa | 101 → 138 | 55 → 71 | 92.4 → 76.8 |
| Montgenèvre, Les Rhodos | 107 → 149 | 58 → 90 | 58.0 → 45.0 |

### Rides through the live simulation

These are full Chromium runs in the local production game, with skiers, trees, lifts, collisions and terrain streaming active. A Playwright rider selects the piste on the map and presses the normal keys. It steers around guests when the amber warning lights up. The measurements start as control passes to the rider and finish within 4 m of the foot. The two Sestriere rides and Les Rhodos finished inside the piste without falls on both builds. An early trial on the fast build hit a skier on the runout. That prompted the warning and a matching amber mark on the radar.

| Run | Peak km/h | Entering last 100 m | At finish | Time |
| --- | ---: | ---: | ---: | ---: |
| Kandahar Agnelli | 105 → 141 | 75 → 109 | 58 → 90 | 41.3 → 32.6 s |
| Sestriere 2 | 105 → 131 | 79 → 106 | 54 → 82 | 48.0 → 40.4 s |
| Les Rhodos | 107 → 144 | 78 → 117 | 59 → 89 | 59.5 → 46.9 s |

| Kandahar, 564 m down, before | Same descent after |
| --- | --- |
| ![Before, 91 km/h](overnight/kandahar-before.webp) | ![After, 134 km/h](overnight/kandahar-after.webp) |

Watch for [the crossing warning](overnight/kandahar-pass.webp). The camera comes down towards the snow, looks farther ahead and widens from 56° to 73° on this run. Wind, edge noise and fine snow grow with speed. Extra reflectors alternate down the faster pistes every 26 m.

Borgata’s longer browser runs also finished inside the piste. Piste 10 took 73.4 s with a peak of 126 km/h. 32 bassa took 79.3 s and reached 129 km/h. In a separate deliberate crash test the chair tower stopped the board at 307.2 m. Overtaking remains risky. In other attempts skiers turned across the test rider’s path on 10 and Les Rhodos. The test rider now brakes earlier when people are crossing the finish. The table records the earlier full-speed passes.

Reproduce the rides with `npm run build` followed by `node scripts/descent-playtest.mjs 25 3 388` on a machine with Chromium installed through Playwright. Set `CAPTURES` to a folder for screenshots and traces. Traffic and timing vary between runs.

The first speed pass moved the automatically sized jumps. The raked park lane now keeps its original approach resistance, with a smooth transition. Standard’s lips stay at 86, 138 and 204 m. Baby dx uses the same updated air resistance on the box and on snow. The guest skiers have separate routes and speed profiles. One-foot skating is unchanged.

The browser ride also exposed a pre-existing problem with the Standard challenge. The performance update’s compact stream of rider data left out the attempt, piste and distance. I restored those values without bringing back the full snapshot. [All three landings now register](overnight/standard-line.webp) and pay 50 each. The [replay at 141 km/h](overnight/kandahar-replay.webp) now names the piste in that frame even if you’ve already joined a different run. Old clips still open.

**Settings → Ride motion → Reduced** keeps the lens steady at speed. System reduced motion also disables the new camera bob, extra spray and haptic pulses. Board vibration can be switched off separately in supported browsers. With music off, the first-person test reached 140.67 km/h and replayed at 140.67. The browser recorded five pulses of 14–17 ms and the mixed audio peaked at 0.21 of full scale above 100 km/h. In WebGL 2 with reduced motion the lens stayed within 0.4° of 56° and no pulses were requested. These are browser checks. A physical phone and headphones still need a human pass.

## Towns

Sestriere comes first because it opens the game and hosts the holiday. The rankings below use the largest numbers of missing or badly shaped footprints. They include mapped garages, sheds and small detached structures. Each linked image pairs the original overhead view with a street view at eye height. These are matched test cameras in the actual game, with the HUD hidden.

| Priority | Town | Rebuild | Source outlines | Old game | Good overlap | Height / floors on record | Named OSM businesses | Views |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | Pragelato | Not started | 957 | 247 | 84 | 860 / 7 | 41 | [Before](overnight/pragelato-before.webp) |
| 2 | Montgenèvre | Not started | 928 | 402 | 293 | 801 / 320 | 40 | [Before](overnight/montgenevre-before.webp) |
| 3 | Cesana Torinese | Not started | 530 | 255 | 132 | 494 / 0 | 20 | [Before](overnight/cesana-before.webp) |
| 4 | Sauze d’Oulx | Not started | 580 | 339 | 206 | 518 / 7 | 78 | [Before](overnight/sauze-before.webp) |
| 5 | Borgata | Partly done | 255 | 30 | 21 | 164 / 0 | 9 | [Before](overnight/borgata-before.webp) |
| 6 | Jouvenceaux | Not started | 303 | 179 | 103 | 282 / 0 | 3 | [Before](overnight/jouvenceaux-before.webp) |
| 7 | Claviere | Not started | 218 | 119 | 46 | 180 / 9 | 21 | [Before](overnight/claviere-before.webp) |
| 8 | Sestriere | Partly done | 344 | 213 | 166 | 302 / 1 | 93 | [Before](overnight/sestriere-before.webp) · [After](overnight/sestriere-after.webp) |
| 9 | Sansicario | Not started | 189 | 74 | 31 | 168 / 2 | 11 | [Before](overnight/sansicario-before.webp) |

“Good overlap” requires one building per match with at least 50% intersection over union, measured against the old rectangles, town polygons and towers. 129 of the 4,304 outlines match within the stricter 90% threshold. These counts cover the [nine study areas](../scripts/towns/districts.py), not whole municipalities. They describe mapped features, not a census. A business name on a map does not confirm that it is trading today. The original 146 playable doors mainly use fictional names. They are not 146 verified businesses.

The [coverage tables](TOWN_COVERAGE.md) count the records and estimates in each rebuilt district. The [audit and source notes](TOWN_SURVEY.md) give the places, roads, parking areas, dates and biggest gaps. Sestriere has 302 buildings with a source height, but only one matched footprint with an explicit floor count. Across all nine areas only three matched outlines give a roof form. Facade and roof reconstructions need separate evidence or an estimate flag.

### Sestriere · first pass complete, partly verified

The survey checkpoint is `21e9937`. The [municipal directory](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/shopping-aziende) supplies additional names and addresses. Several street numbers share one regional address point. Those are approximate building locations. I kept unresolved records off the street. The two existing playable partner doors remain approximate, checked against [Surf Shoppe](https://surfshoppe.com/) and [Preskige](https://preskige.com/contacts/).

The OSM tower records have 13 and 17 levels. Those are parts of larger footprints, in addition to the single floor count for a whole matched building. The six registered lift buildings overlap operational lifts. Duplicating them as closed houses would block boarding. The [regional surface model](https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon%3A12a0bdd2-166a-4825-8645-1a4605b70f48) has no public file link in its catalogue entry. The service for the regional accommodation register timed out. The building volume heights can be lower than the visible upper floors. For instance, the 7 m record at [Hotel Cristallo](https://www.hotelcristallosestriere.com/it/) cannot describe all of its visible balconies. I am keeping the raw measurement separate from the estimated silhouette.

I extended the survey along Via Principi di Piemonte to include [the hotel and its neighbours](https://www.gruppoabc.it/en/accommodation/hotel-principi-di-piemonte.html). The [Sestriere data build](../public/towns/sestriere.json) now has 334 building shapes, six working stations and one restaurant terrace. Three small structures were set aside to protect a piste or arrival. 330 shapes meet the 90% overlap test. 146 model heights, 333 floor counts and all roof and facade treatments are estimates. 30 have individual photographic references. The game keeps nine specially modelled buildings, removes 86 old boxes and draws 325 surveyed buildings in groups.

The [national address register](https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/index.html) helped locate more businesses. The register can put a street number at the wrong end of a square. There are **154 business locations** in the joined data. 57 are map pins, 36 are sites, 59 rely on street numbers and two are the playable partner doors. 141 have a likely building and 14 have direct operator checks. None of the shop entrances are surveyed to the metre. Ten listings remain unresolved, including possible old or duplicate names.

The new street guide starts with 262 results, including 54 parking areas after merging overlapping map records. It shows the real outlines on the street map and the close piste map. The guide offers 151 checked starting points on nearby ground plus the two partner entrances. A walk is an estimated view from the street. It does not imply that there is a playable interior or public access to a car park. The later courtyard and minor-track pass added five of those views. I checked all five. Only Popeye had a clear match for a sign. I also checked the upper hotel, Nest Hotel and Torre Rossa in the game with desktop and touch controls. If the new map cannot load, the previous atlas and starting points still work.

The 508 m browser walk from Surf Shoppe to the far side of Piazza Fraiteve passed in 109 seconds. The touchscreen drive through Kandahar passed in WebGL 2. The first square view was 60 fps and 208 MiB in WebGPU. The first close-up pass adds 18 original Blender pieces for roof edges, chimneys, balconies, shutters, window frames and doors. A single 532 KiB file now serves the district, including the additional terrace railing. The square drew 1,495 instances, held 60 fps and used 209 MiB. I checked the fit in 14 extra views, including the wings of the Olympic Village, Hotel Cristallo, Gran Roc, Palace, Savoy and Il Fraitevino. The winter larch in front of Il Fraitevino was collapsing into angular sheets. I rebuilt the [12 m tree in Blender](overnight/larice.webp) with branches, bark and frosted twigs. This fixes the same tree across the resort and reduces the file from 535 KB to 300 KB. The same three viewpoints held 60 fps in both renderers. The [alternate spruce beside the white tower](overnight/peccio.webp) now uses real branches and frosted needle clusters, 346 KB down from 704 KB. The new tree tests check the trunks at the snow line and full camera lean. The first street layout fits 123 objects at their mapped points, shifts 18 slightly for clearance, adds 29 crossing locations and skips four conflicts. Temporary tables, people, parked vehicles, ski racks and planters are estimates. The parking booth was missing from the first clearance check. I moved the shuttle to a free strip of the same parking area and added the booth and railings to the check. The player’s marked bays remain open.

[See Piazzale Agnelli at dusk and Uappala](overnight/sestriere-landmarks.webp). The [red and white hotel towers](https://www.aurumhotels.it/hotel-torri/photogallery.html) have new curved Blender models with two detail levels. [Uappala](https://www.uappalasestriere.com/corsi-e-skipass) has its two upper cylinders. I corrected the first identification after comparing the hotel’s photos and address with the [neighbouring Olympic Village](https://www.lastampa.it/torino/2025/11/12/news/sestriere_villaggio_olimpico_in_vendita-15392581/). The [shopping centre](https://www.gilardi.it/project/torre-orologio-sestriere/) has arches, three upper wings and [the white clock tower](https://www.archilovers.com/projects/15828/torre-dell-orologio-progetto-delle-strutture.html). The hands show resort time. The two historic floor counts are mapped. The upper wings, clock and Uappala storeys are visual estimates. These are building parts and do not increase the count of buildings. Where the ground falls away steeply, retaining walls are still more exposed than in the reference photos.

[Street furniture, people, the shuttle and a ski rack](overnight/sestriere-street-life.webp) now show up around the centre. Both the [disk spire](https://climbfinder.com/en/climbs/colle-del-sestriere-pragelato) and [stone drinking fountain](https://www.komoot.com/highlight/2101649) have separate Blender models. Their positions come from the map. The shapes, signs, lamp style, and temporary contents of the car parks are estimates. The game streams 369 parked vehicles including the ski shuttle, 15 additional visitors, 26 café sets, 25 ski racks and 32 planters in Sestriere. Two terrain settings now agree within 17 mm on the worst twist under a vehicle or table. The Kandahar drive and 508 m walk passed again. The moving vehicles still use their previous rigs.

[Grand Hotel, Nest and Principi di Piemonte](overnight/sestriere-hotels.webp) now have individual Blender models. The low garage once left Grand Hotel with a five-storey blank wall. The new check exposes the upper rooms above a neighbour’s roof and fixed 112 sections on 38 buildings. I refitted the windows around a small bend in the north wall and cleared the trees from the approach to Principi. Its ploughed forecourt is estimated. The three models together add 1.41 MiB on demand. Each has a simpler version for the slopes.

[75 shopfronts](overnight/sestriere-shops.webp) now carry names from the directory. Search for **Passet Sport di Gloria** and choose **Walk nearby**. Try **Bonori** after dark. The shops use 19 original Blender pieces with frames, awnings, lit cases and different goods. The name and trade come from a record. The exact bay, lettering, colours and window contents are estimates. 35 have a mapped point, 26 have a mapped site and 14 use an address. The two partner stores still have their own playable doors. The remaining names stay in the guide. All 75 windows were checked in the game. I removed railings through the glass, moved tables and plants, and raised the walking view where the road dips below the shop. Three signed shops have no safe arrival in the current layout.

[The gondola and chair stations](overnight/sestriere-stations.webp) now look quite different from each other. Try **Piste map → Lifts → Sestriere - Fraiteve**, join the queue and scan the pass. The metal enclosure, exposed machinery at Garnel and Capret, and the two types of surface lift housing use 12 Blender meshes including the support column and distance versions. Cit Roc keeps its existing model. The mechanism heights and colours are estimates. The gondola still runs straight through the real intermediate stop. The game keeps Combetta available regardless of the real operating schedule.

A test trip exposed a wall across the Capret queue at the Borgata end. I turned Il Capret’s terrace toward the forecourt and raised the floor to clear the bank behind it. The boarding prompt and view now work on desktop and touch. I rode Capret, Garnel and the Fraiteve gondola up and back, plus the Baby tows and Combetta uphill. I used the skip button after departing and checked the arrivals.

[Two views through the evergreens, before on the left](overnight/evergreens.webp) show the difference beside the piste and in the woods. The three remaining fir, spruce and stone pine models now have branches, bark, individual sprays of needles and clumps of snow. The three downloads shrank from 1.42 MB to 0.96 MB. In the denser view the WebGPU renderer drew 3.59 million triangles, down from 4.32 million. It held 60 fps with the same trunk collisions. I checked 22 views on each renderer.

The [town hall at Via Europa 1](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/scheda) now has its long stepped wing, curved chamber, glass blocks, rooflight and flags. Type **Municipio di Sestriere** in Streets. The entrance used to point you towards the back of the building. I extended Via Europa to the entrance with an estimated walk, using the road endpoint and the footprint. The model keeps all 49 corners. The regional height of 3 m alone did not describe the exposed levels on the slope. [See the town hall and the existing church](overnight/sestriere-civic.webp). I compared the church with [the town’s photo](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/chiesa-parrocchiale-di-sant-edoardo-6475-1-f9e866f7cd2d2c60) and kept its three arches, statue and stonework.

Sestriere’s map includes 29.88 km of OpenStreetMap roads and paths, counting each source line. I found and repaired about 517 m of gaps where the road-edge and centre-line surveys almost agreed. A short bend on Via Monterotta is estimated to keep it out of two buildings. Some mapped routes pass below buildings or under winter snow. The checks flag 51 m beneath buildings and 2.07 km shared with pistes. Those lengths are not open as separate streets in the game. The passage below the west arcade is one example. Drive on the gold route in Streets.

[Regina Pacis before and after](overnight/sestriere-pacis.webp) shows the new chapel with its arched windows, exposed stone, rafter ends and open belfry. Search **Regina Pacis** in Streets. The ordinary house windows are gone. The map footprint disagrees with the survey by several metres. I kept the regional walls, which line up better with the path and the aerial view. I estimated the roof, side porch and painted panel from [the town’s description and photo](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/cosa-vedere/cappella-della-madonna-regina-pacis-6473-1-63118d095448cd112c232e2c8f679a47) and [centenary pictures](https://www.vitadiocesanapinerolese.it/chiesa/cronaca/a-sestriere-due-vescovi-per-i-100-anni-della-cappella-regina-pacis/). The optional café arrow no longer covers the tower when you arrive. Walk four metres to restore it. The bell and cross are visible on desktop and phone. This pass includes both churches but the memorial at the chapel is still a map pin.

### Borgata · in progress

The survey now has 248 building models including the restaurant, plus five working lift sites. Two small structures would close part of a lift approach. 245 shapes meet the 90% overlap check. 141 heights and all 248 roof, floor and facade choices are estimates. The campground alone accounts for 125 of the small buildings. Its [winter photo](https://www.jetcamp.com/nl/italie/camping-chisonetto/) shows dark, low timber cabins. The campsite and curved apartments behind [Hotel Hermitage](https://www.eurospin-viaggi.it/hotel_hermitage_6) use group estimates, separate from eleven individual photo checks.

Search **Il Capret** in the street guide to arrive beside the terrace. The map point lines up with the restaurant. The register puts number 48 a long way up the road. I kept the mapped site. There are 17 business locations with five direct operator checks. I kept [Dispensa del borgo](https://sestriere.it/servizi/market-and-food/) and Poloni at one address. [Iaya Sport](https://turismotorino.org/it/visita/cosa-fare-e-vedere/montagna-in-inverno/iaya-sport) and Yaya Sport have different numbers and may be two locations. The guide flags these conflicts. [L’Antica Spelonca](https://sestriere.it/dove-mangiare/) is on the mapped building. The local and [province](https://turismotorino.org/it/visita/dove-mangiare/ristorante-la-spelonca/) sources give numbers 23 and 32.

[Camping Chisonetto by day and at dusk](overnight/borgata-camp.webp) now has 125 low timber structures. I added a small glazed door with a porch light and notched log ends in Blender. There is room for that door on 115 of them. The exact doors and chimneys are estimates. Testing at night revealed a lit window behind the door. Distant walls now reserve the same opening as the close model in both towns. The kit is 596 KiB. I checked 14 daytime views per renderer, plus three evening views.

[The chapel before and after](overnight/borgata-visitazione.webp) shows the change from the first survey model. Search **Visitazione** to see the square. I rebuilt the [chapel](https://chieseitaliane.chiesacattolica.it/chieseitaliane/AccessoEsterno.do?codice=83064&mode=daPortaleOA&tipo=auto) in Blender with a stone pier, bell, cross and glazed timber door. The southeast entrance and 4.45 m eaves are estimates. The regional 3 m height would cut off the upper facade. Both detail levels fit in 110 KiB together. I checked ten views and the approach on desktop and emulated phone. Nine surveyed paved courts and four minor tracks give the village more walkable spaces. The guide now has 18 arrival points, including the [sports centre](https://sestriere.it/estate-a-sestriere/centro_sportivo_borgata/).

[L’Teit from the court, on foot and at dusk](overnight/borgata-teit.webp) is another comparison with the initial survey model. Search **Teit pizzeria**. I used the [restaurant photographs](https://www.pizzeriaristoranteteit.com/) for its open timber doors, staircase, arched sign and upper galleries. [The accommodation page](https://teit.it/) also shows a low building by the road. Its association with that particular footprint is an estimate. The pizzeria and lodging have separate addresses on one host building. Its downhill side exposes three levels, including the restaurant. The names come from listings. The sign location, lettering, colours, rear elevations and fit to the bank are inferred. There is no playable restaurant interior. I checked the models in daylight and at dusk, then walked in from the guide. Both buildings together add 276 KiB on approach. The build passed with 749 tests and no new type errors.

[Hotel Banchetta from Via del Colle](overnight/borgata-banchetta.webp) has a long upper wing, a stone dining room with a hipped roof, and two projecting entrance gables. [Hotel photographs](https://www.sestriere2000.com/index.htm) and a [winter aerial](https://www.inghams.co.uk/ski-holidays/ski-resorts/italy/milky-way-ski-area/sestriere/hotel-banchetta) show the shutters, balcony, flags and tall HOTEL letters. The regional 5 m figure is too low for all three occupied floors and the attic. The eaves of the main wing are estimated at 9.12 m above the building’s middle ground level. The new model is 438 KiB with both detail levels. I checked 23 views in the two renderers, including the lit porch. Search **Hotel Banchetta** on a phone for a direct view from the yard.

[Planting before and after](overnight/gardens.webp) shows Banchetta and the approach to Plagnol. In this first planting pass Borgata had 62 trees inferred from [Meta and WRI canopy peaks](https://registry.opendata.aws/dataforgood-fb-forestsv2/) and five from the [hotel views](https://www.sestriere2000.com/index.htm). Sestriere has 393 inferred crowns plus 10 of the 15 individual tree points in OSM. All species are estimates. The wider forest is separate. I filtered the positions against both pavement settings, the piste geometry and the game’s lift clearance grid. That last check removed two trunks. The trees use the same Blender assets and collisions as the rest of the forest. The extra survey download is about 17 KiB. The Sestriere street view was 60 fps on both renderers with about 2 MiB more GPU resources. There are 751 passing tests.

I reran both descents into Borgata after the planting and hotel changes. Piste 10 took 74.73 s and reached 126.42 km/h. 32 bassa took 78.67 s and reached 137.98 km/h. Both stayed on the piste and finished without a fall. Both recorded 60 fps and a 16.8 ms 95th percentile. One frame on 32 bassa lasted 167 ms. The other 9,183 frames across both runs stayed under 100 ms.

[Residence Nube d’Argento and Hotel Sciatori](overnight/borgata-lodges.webp) use another 488 KiB on approach. The [residence](https://hoescape.com/hotels/nube-d-argento) spans three touching regional footprints. The [OSM outline](https://www.openstreetmap.org/way/287737218) covers 99%, 79% and 94% of them. The guide now highlights all three and the game loads one building. The gallery, vertical sign and rear wing are modelled together. Search **Residence Nube** in portrait to see the sign. At [Sciatori](https://www.sciatorihotel.it/) I used the flags, two levels of balconies and gable of the [uphill entrance](https://www.yesalps.com/en/hotels/turin-alps/sciatori-fac5c2688a2.html). The exposed lower floors, exact levels and six flag designs are estimates. Both models were checked in both renderers. I walked to Sciatori on desktop and repeated the phone arrival at Nube until the full sign cleared the display. 752 tests passed and the type comparison found no new errors.

[Hotel Hermitage and the ski school](overnight/borgata-colle.webp) face the same court. Search **Scuola Sci Sestriere Borgata** on a phone or **Hotel Hermitage** on desktop. Their two new Blender models total 542 KiB. I matched the [arched ground floor, shutters and upper gallery](https://www.eurospin-viaggi.it/hotel_hermitage_6) and the [school’s sign and timber balcony](https://www.scuolasciborgata.com/it/scuola-sci-sestriere-borgata-chi-siamo). The [rear view](https://www.dltviaggi.it/it/montagna/piemonte/borgata-sestriere/hotel-hermitage-2) helped me correct the roof slope. I estimate five levels at the hotel and two at the school’s front. The raw height fields are 6 and 3 m. The hotel eaves are estimated at 13.62 m, and the ski school rises from about 3.44 m to 6.28 m. The garden has both conifers from the photographs. The town now has 61 canopy estimates and seven photo-guided trees. A [courtyard photograph](https://www.happy.rentals/vacation-rental/12665-studio-valleverde-26b) showed a shallow gable and a dark attic at Hermitage, which I added in the next pass.

One side view showed a playable shop door standing by itself. I checked all the walk-in game rooms and refitted all 17 affected ones. Thirteen moved less than 10 m. Two moved 43 m and 58 m to leave the school and the hotel free of fictional signs. The 18th is beyond the new survey. These are game interiors, separate from the 17 real-world business records. Their names, saved identities and trip roles stay intact. All 17 map arrivals, room entries and exits passed on desktop and on emulated touch. Both Hermitage and school guide walks passed. The build passed, with 753 tests and no new type errors.

[Valleverde from the air, lawn and back of the hotel](overnight/valleverde.webp) compares the first survey on the left with the finished models on the right. The [listing](https://www.casadaprivato.it/case-vacanza/condominio-valleverde-torino-384773) puts the apartments at Via del Colle 58. The five roof sections and 15 connected footprints are my interpretation of the aerial and survey. The number of floors, shutters, rear windows and balconies are estimates. I rebuilt both garage roofs to follow the grade. The ground drops 8.5 m across the larger garage. Its old flat roof hid the lower floors. The roofs remain closed to walkers.

Search **Valleverde** for the view from the back of the hotel. I checked this arrival in portrait and landscape, and replayed all 17 room trips on desktop. The five doors on the crescent stayed in place. A test now checks the actual model triangles in front of every such door. These seven new models total 1.62 MiB. In the same courtyard view on WebGPU the update used 211.7 MiB, up from 204.2 MiB, at 60 fps before and after. The build and 756 tests passed. Type checking still found 365 existing errors with no new diagnostics.

[Three more chairlifts before and after](overnight/borgata-lifts.webp) shows [Trebials](https://www.skiresort.info/ski-resort/via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre/ski-lifts/l2043/), [Nuova Nube](https://gpsnetwork.it/wp-content/uploads/2018/03/Ski-Passion-2017-2018.pdf#page=53) and [Nube d’Argento](https://turismotorino.org/it/visita/cosa-fare-e-vedere/outdoor/seggiovia-nube-dargento/). Their Blender housings replace timber sheds at both ends. The first two use the ground survey lengths of 22.76 and 19.58 m. I inferred the third from its lift type. The upper stations and exact finishes are estimates. The equipment download grew by 198 KiB. Tests now trace both chair paths out to the far end of each long housing, including the 2.3 m climb at Trebials. The build passed with 757 tests and no new type errors. I boarded and unloaded all five lines on desktop and rode back down on all four chairlifts. The long harness was interrupted on the last return, so I repeated Trebials separately and confirmed the complete round trip.

[Cassa Borgata and two lift cabins](overnight/borgata-ticket.webp) replace an estate-agent display and two generic buildings. Try **Streets → Borgata → Cassa Borgata → Walk nearby** before buying a pass. The [resort](https://www.vialattea.it/news/scopri-i-nuovi-smart-points-vialattea/) identifies a ticket machine here. Its exact location and design are estimates. The wall map uses the game’s paths and lifts. I bought the [simulated €65 pass on a phone](overnight/borgata-pass.webp) and on desktop, then checked that the wallet charged once and the lift chooser opened on both renderers. The original seller still works at the start. These three Blender assets add about 159 KiB near the slopes. All 758 tests passed, with no new type diagnostics. All three chairlifts also passed touch WebGL boarding and arrival checks.

[Il Capret before and after](overnight/borgata-capret.webp) shows the approach, the table and lunch. I kept the original café, staff, dog and guests. The [new L-shaped building](overnight/borgata-capret-views.webp) uses the full regional outline and takes about 213 KiB. The [entrance photo](https://www.mycia.it/menu/sestriere/bar-ristorante-il-capret-jX7HZhD0R) guides the stone base, white walls and timber window frames. I placed the outdoor tables on the south side to leave the lift approaches open. Search **Il Capret** and hold **W** to walk up the steps. All 17 Borgata business results now link to a building. Valuncrò is a separate listing by the same building. I could not confirm the current name over that door. I checked the three bites, 100 points and return to walking on both renderers. I also joined and rode Capret and Nuova Nube through to their exits. All 759 tests passed.

[The sports centre before and after](overnight/borgata-courts.webp) shows the winter enclosures. Search **Padel** or **Beach volley** in Streets and [walk through the gates](overnight/borgata-padel.webp). The regional tennis label is out of date. The [municipality](https://www.comune.sestriere.to.it/it-it/novita/avvisi/2024/news-comunicati-stampa/borgata-sestriere-inaugurato-il-nuovo-campo-da-padel-la-frazione-sempre-piu-accogliente-grazie-ai-lavori-del-psr-324061-1-aaad7ed8fecb9272246ff036d00d3605) announced the new padel court in July 2024. I measured the blue area in the national aerial survey at about 10 × 20.5 m. The fence heights, openings, lamps and winter snow are estimates. The shared Blender pieces add 139 KiB. I checked both approaches in the game, including the walk on desktop and emulated touch. The build and all 760 tests passed with no new type errors.

### Performance

The paired Kandahar rides ran at 60 fps before and after, with 16.8 ms at the 95th percentile on both builds. The longest frame was 100 ms before and 117 ms after. In the fast build there was one frame over 100 ms. Screenshots were off for this test.

Fixed cameras on this PC use Chromium WebGPU High at 1280 × 720 and WebGL 2 Balanced at 844 × 390 with touch emulation. The baseline game took 3.23 s and 3.07 s respectively from Start to walking on a local server. The street timings below are from 85 frames after 50 warm-up frames. Memory is Three’s estimate of renderer resources in MiB at that view. It excludes browser overhead. Towns are visited in atlas order in the same session, so the totals include previous stops. A 60 Hz display caps measured frame rates.

| Street | Baseline fps GPU / GL | Renderer MiB GPU / GL | CPU draw p95 ms GPU / GL | After |
| --- | ---: | ---: | ---: | --- |
| Sestriere | 60 / 60 | 233.9 / 201.2 | 3.7 / 3.2 | 60 / 60 fps, 217.5 / 183.7 MiB, 2.8 / 2.7 ms |
| Borgata | 60 / 60 | 270.5 / 237.8 | 2.7 / 2.9 | Pending |
| Pragelato | 60 / 60 | 286.9 / 254.3 | 2.4 / 2.8 | Pending |
| Sauze d’Oulx | 60 / 60 | 344.2 / 311.6 | 3.3 / 6.3 | Pending |
| Jouvenceaux | 60 / 60 | 321.1 / 288.4 | 3.5 / 3.4 | Pending |
| Sansicario | 60 / 60 | 297.3 / 264.6 | 3.2 / 3.8 | Pending |
| Cesana Torinese | 60 / 60 | 316.4 / 283.7 | 3.1 / 3.5 | Pending |
| Claviere | 60 / 60 | 338.2 / 305.5 | 3.3 / 4.6 | Pending |
| Montgenèvre | 60 / 60 | 358.9 / 326.2 | 3.1 / 6.2 | Pending |

After Sestriere, Start to walking took 3.18 s on desktop and 2.90 s on emulated touch. The same two views produced a cumulative 44.56 MiB of network transfers compared with 38.18 MiB before. Desktop draw calls rose from 223 to 278. Touch went from 201 to 248. The two 85-frame checks held 60 fps at the chapel entrance. An earlier short close-up during the test suite dipped to 50 fps. I ran the matched benchmarks separately. The new art increases transfer cost even where renderer memory is down. These checks do not measure a physical phone or a slow network.

## Assets and checks

[Playable entrances before and after](overnight/game-doors.webp) shows the new Blender frames. The game uses 146 entrances in all. At generic shops, hotels and cafés a brass symbol now takes the place of a fictional trade sign. Names still appear in the game map and on the interaction prompt. The first version also removed the written names from the holiday homes and apartments. The test for those signs caught this. I restored the five previously authored service nameplates and kept both partner shop displays. The kit is 131 KiB. I visited the 17 moved Borgata rooms and all 18 Sestriere rooms, then repeated six Sestriere visits on touch. I checked all variants including the simpler model from across the piste. The build and 754 tests passed with no new type errors.

The Sestriere pass has 745 passing tests and no new type errors. The riding checkpoint has 717 passing tests. The external TypeScript comparison has 382 existing diagnostics and no new ones. The main WebGPU and WebGL 2 checks passed on desktop and emulated touch, including chair, gondola and tram rides, skating clear, switch landings, steering, braking and walking. The two-day holiday check also passed with keyboard and touch.

Twelve Meshy jobs used **420 credits**, checked against receipts and the balance. These cover a bench, litter bin, planter, ski rack, café table, city car, estate, van, ski shuttle and three visitors. Blender produced close and distant versions with shared materials. I inspected all twelve in the game and reworked the planter, the distant bench feet and two sets of wheels. No credits purchased. Test records and the original production build are in `~/.local/share/via-lattea/handoffs/overnight-cd8d5ef/`.
