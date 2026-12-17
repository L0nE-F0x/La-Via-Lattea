# Sestriere centre · survey and walk checks

## Scale and landmarks

The game measures metres east and south of 6.88° E, 44.96° N. The scale is 78,900 m per degree east and 111,130 m per degree north. Check the layout against two independent OpenStreetMap anchors, the western mouth of Via Fraiteve at (−157.4, 388.8) and the junction of Via Piave and Via Pinerolo at (158.0, 163.1). They are 388 m apart in plan. The tower side is south. Keep the shop row between Via Pinerolo and the long Kandahar car park.

| Reference | East, south in m | Basis |
| --- | --- | --- |
| Via Louset at the roundabout | −28.9, 333.9 | OSM way 524100882 |
| Approach to the pedestrian square | −70.0, 241.9 | OSM way 368544217 |
| Piazzale Fraiteve | −103.3, 201.7 | OSM way 368544200, west edge |
| Cinema Fraiteve auditorium | −35, 182 | OSM building 217624741 over the regional footprint |
| Market 2035 | −78.9, 172.3 | OSM node 3721583041 |
| Via Pinerolo shopping block | 51 to 201, 132 to 341 | BDTRE hotel and commercial frontage |
| Kandahar aisle | 194.1, 181.2 to 84, 340.6 | OSM way 406471855 |

## Reconstructing the roofline

Use [the Kandahar parking polygon](https://www.openstreetmap.org/way/406471856) for the surface and steering limits. The outline encloses 6,421 m² in game coordinates. The blue spaces are a playable layout in two rows with gaps for the booth, crossings and changes of width. The count, kiosk position and rail openings are estimates.

The owner's aerial view and May 2025 Street View screenshot show the long pitched frontage, the booth and the open side facing the mountain. Compare the two timber wings and the red centre with [Hotel Du Col](https://www.gruppoabc.it/en/accommodation/hotel-du-col/hotel.html) and [the wider view](https://www.ltur.com/ch/ferien/hotel-du-col-145353). The game builds the sixteen gables, balcony rails, supports, glazing and snow in local coordinates. The glass shader approximates mountain colours and evening lights. No reference images ship in the game.

Compare the [shopping street](https://sestriere.it/shopping-e-acquisti-a-sestriere/), [Via Louset](https://sestriere.it/sestriere-sold-out/) and [square](https://www.happy.rentals/vacation-rental/12665-studio-valleverde-26b) with the different galleries, stepped balconies, lamps and dormers. The position of the La Baita terrace is an adaptation for play. On 61 smaller buildings the game infers a ridge from the footprint. Heights, roof pitches, materials and individual window arrangements still need field measurements.

## Player checks

Walk from Surf Shoppe to the roundabout on the Kandahar side, up pedestrian Via Louset, then enter the square between its two long shopping blocks. Find Preskige, the cinema and the supermarket from the same pedestrian space. Check the shop across the aisle from the parking area. Visit the square from the map with clear space to walk away. Keep the square and lower Via Louset car-free. Test the uphill streets from the Via Fraiteve junction with car-width clearance. Treat the position within a shared façade, signs, widths, and any connections between surveyed paths as estimates.

Run `scripts/sestriere-centre-playtest.mjs` against each build with `GAME_URL` set to the game URL. Use `AISLE=1` to drive the lot, then `WALK=1` in a separate run to follow the full route. Combine `AISLE=1` with `SLOW_GRAIN=1` to hold the timber image until the car appears and test startup with a late texture. The WebGL 2 run uses touch emulation for driving and menus. Both runs use keyboard input for the timed walk.

## Sources

- [Regione Piemonte BDTRE 2026](https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon%3Ada9b12ba-866a-4f0f-8704-5b7b753e4f15), CC BY 4.0. Local outlines simplified and heights derived from above-ground volumes. The published data are current to 31 March 2026. Individual measurements may be older.
- [OpenStreetMap contributors](https://www.openstreetmap.org/#map=17/44.9578/6.8804), ODbL. Local streets, pedestrian areas, parking and cinema checked 17 December 2026.
- [Municipal directory](https://www.comune.sestriere.to.it/it-it/vivere-il-comune/shopping-aziende), [Surf Shoppe](https://surfshoppe.com/) and [Preskige](https://preskige.com/contacts/). Business listings checked separately from the geometry. Doors are fitted to the frontages. These are game locations.
