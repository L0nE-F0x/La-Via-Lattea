# Phase 5 · Sestriere pilot

Checkpoint 29 connects a trip someone might actually take to a playable holiday. The first public build covers a Sestriere itinerary and street guides at all nine existing bases. It is an independent prototype. No venue has supplied commercial inventory or approved an official integration.

## A short demonstration

1. Choose **Plan a trip**. Try three days from Friday, then untick equipment if you own a board. Save the draft as a tentative, all-day calendar event. It contains the dates, estimate, selected venues and booking links. It sends no invitations.
2. **Weather** opens a timestamped model forecast for Sestriere. **Streets** opens a local map for each base. Use the Google Maps links to check locations outside the game.
3. Choose **Start holiday** with equipment included. At Surf Shoppe press **E** or tap **Enter**, walk forward to the counter, then interact again. Try Powder with soft boots and stiff bindings. Your choice changes the ride. Your board print and clothing stay as you chose them.
4. Press **H** or tap the day in the upper left to open **My day**. Buy the multi-day game pass. Visit Preskige, walk to its counter, join the lesson and meet at Cit Roc. Select Piste 1, let the board gather speed and alternate left and right three times. Take a photo from Instant replay. On narrow screens, open replay through Pause.
5. Eat on the Alpette terrace, drive Via Fraiteve, and walk up to the hotel fireplace for the night. Reload and choose **Plan a trip → Resume**. Check the journal, wallet, day, pass and returned rental. **Free ride** keeps the journal and grants lift access without buying a pass. **Start riding** retains the original day game.

## Money, equipment and saves

The estimate is for one rider. The default three-day example totals €557. It includes a €177 multi-day pass, €96 equipment, one €55 lesson, €39 lunches and two €95 nights. These illustrative euro amounts are design choices. Ticking a box changes the estimate. Money leaves the game wallet only through play. A day pass costs €65. A multi-day pass covers the remaining days at €59 per day when two or more remain. Real-world prices and availability come from the provider sites.

A new holiday starts with €100 plus €250 per day. A rental lasts one game day with free exchanges. Beginner, all-mountain, freestyle, freeride, carving and powder boards vary in grip, skid, float, braking, glide and takeoff according to the setup. Boot and binding flex change the response. The original medium all-mountain response is the baseline. Hunger accelerates energy loss at 70%. Food helps with both. The hotel restores full energy, while a free overnight stay with friends starts at 75%.

The local versioned save `viaHoliday.v1` contains a draft, one active or completed trip, a bounded ledger and the last six small JPEG thumbnails. It leaves the existing rider, preferences and statistics keys alone. Resume starts in Sestriere and restores resort time, points, kit, wallet, pass and objectives. It does not resume halfway down a run. A replacement requires confirmation. If storage fails the panel warns the player. No account, card details, location permission or server save is involved.

## Sources and boundaries

- [Surf Shoppe](https://surfshoppe.com/) publishes Via Pinerolo 14/D and winter hours. Its map shortcut led to a neighbouring number during the check. [Preskige](https://preskige.com/contacts/) lists an office at Piazza Fraiteve 5/P and a lesson meeting point by Cit Roc. The displayed school hours are lesson times. Both game entrances are approximate adaptations of existing arcade bays. Signage and interiors are original game art.
- [Vialattea Marketplace](https://www.vialattea.it/en/marketplace/) and [Vialattea’s Axess ticket shop](https://vialattea-webshop.axess.shop/it/Products/Tickets/) open outside the game. The calendar marks the trip tentative. These links send no basket, identity or payment information.
- [MET Norway Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation) supplies a forecast on demand at a fixed Sestriere point. The browser caches it through the provider expiry and drops forecasts over 12 hours old. Each day uses the upcoming sample nearest local noon. Precipitation symbols describe a forecast interval. The game does not calculate snow depth, avalanche risk or lift availability. Use the links to [official lift and piste information](https://www.vialattea.it/en/slopes-and-facilities/), [resort weather](https://www.vialattea.it/en/weather-forecast/), [webcams](https://www.vialattea.it/en/webcam/) and [AINEVA](https://bollettini.aineva.it/bulletin) for current information. Resort time and lift operations in the game are simulated.
- [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply the street layer under ODbL. Rebuild `public/streets.json` from the repo root with `python scripts/village_streets.py /path/to/tile-cache`. Pinned tile version and dependencies are in the script. Each map covers 1.28 km around a base using the atlas projection. Paths, tracks, buildings and name coverage vary. Google Maps opens separately through [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started).
- The new guided drive covers about 238 m of Via Fraiteve from [OSM way 37716138](https://www.openstreetmap.org/way/37716138). The centreline shifts up to 1.7 m to clear game walls. The last section before the main road is scenery. Steering is limited to the street, with the speed capped at 11 m/s. The Sestriere–Montgenèvre route retains traffic. A line on the street guide does not guarantee a playable driving route.

## Integration and verification

Three isolated departments started from `daef58e`. The equipment engineer delivered `3d7a2e2`, the road engineer delivered `73f890b` and the hospitality artist delivered `2504640`. The lead integrated the game, planner, street data, journal, forecast, controls and site. No Meshy credits were used.

Run `npm test` and `npm run build`. Against a served production build, run `scripts/holiday-playtest.mjs` with Node, setting `GAME_URL` to the game with `?webgpu` and then `?webgl`. Use `VULKAN=1` where required and set `CAPTURES` to a folder outside the repo. Each run uses real controls for keyboard and emulated portrait touch. The script covers the calendar download, all nine street guides, both desks, the lesson, replay photo, food, drive, hotel, reload, journal and free ride. Forecast failures leave the source links available. Keep the main, park, freestyle and resort playtests in the release checks. Physical phones remain unverified.

## Remaining Phase 5 work

1. Walk the two approaches with the operators, confirm entrance pins, winter schedules and sign treatments, and audit the Cit Roc meeting point and priority pistes against the resort’s source material.
2. Expand from the guided road segment to connected town streets with junctions, parking, pedestrian clearance and traffic. Verify each base on the ground before describing it as accurate.
3. Invite participating venues to supply equipment, lessons, menus, rooms and dated offers. Keep sponsored placements identifiable. Retain the simulated fallback for play. Confirm inventory, checkout and pass fulfilment with Vialattea before adding real transactions.
4. Agree on permitted operational and snow feeds with source times, expiry and outage behaviour. Keep warnings attributable to the issuing agencies. Test lower-end phones, regional languages and an embedded site build with the resort before a partner launch.

Multiplayer remains Phase 6.
