# Via Lattea

A work-in-progress Three.js snowboard game in the Cottian Alps. Start in Sestriere, ride a lift or drive the pass to Montgenèvre. Chrome and other current browsers use WebGPU where available, with WebGL 2 as a fallback.

## Play

Run `npm ci` and `npm run dev`. For a production build run `npm run build`. Netlify publishes `dist` from the main branch. Audio is pre-rendered and works without an API account.

### Controls

| On foot | On the board | On a lift |
| --- | --- | --- |
| WASD moves relative to the camera. Hold Shift to run. | A and D carve. Hold W to skate at low speed or tuck at speed. | W fast-forwards. |
| Move the mouse to look or turn with ← and →. | Hold S to set an edge and stop. Release to slide. | E skips to the other station and leaves you on foot. |
| E talks to a local, opens the station guide or orders lunch. | Hold and release Space to jump. A and D spin in the air. Q and E grab. | At the top, E opens the piste list and the option to ride back down on a chair or enclosed lift. |
| L lists nearby lifts. C starts the drive. | R returns to the route with a pass. | Move the mouse to look around. V switches to a wide panorama. |

Mouse movement turns the view immediately. Move up to look up. Click the snow for continuous turning beyond the screen edge. Hold Alt to release the pointer and use the HUD. The pointer also unlocks when you open a menu.

F switches between walking and riding. Strap in on a slope and gravity starts the descent. A piste is guidance on the radar. You can traverse, leave the groomed snow and rejoin a run. M opens the map. Choose **Pin** to get directions while staying in place, or choose the orange travel button to jump to a location. The route planner estimates transfers and walking distances. A straight segment may cross an obstacle.

On touch, drag the left stick to move. Push to the rim to run on foot or pull back to brake on the board. Drag on the scene to look around. The buttons on the right change with your activity.

### Queues and time of day

**L** lists nearby stations with estimated waits. The list and map take you to the entrance. You can also walk there. Press **E** to join the queue and **E** again at the reader to scan your day pass. The line advances automatically. If you miss a departure, stay at the reader and scan for the next one. **F** leaves the line before loading starts. **W** speeds up the wait and the ride. After boarding, **E** skips to the far end.

Click the clock or press **T** to choose a time. The simulated lift day runs from 08:00 to 16:30. Compare the first riders at 08:00 with the morning rush at 10:00 and the afternoon rush at 14:30. Scanned riders can finish boarding after closing. Choose an earlier hour to advance to the following day, refresh the €150 wallet and expire the previous pass. Pausing freezes the simulation. Settings let you change the default 12× clock rate or freeze the light and time of day while the lifts keep moving.

### Two short trips

* **Cit Roc** — Talk to the ticket seller at Sestriere, buy a pass and choose Cit Roc. Join the queue, scan your pass and watch for the chair behind you. At the top press F to ride from where you stand, or press E and choose Piste 1. The towers of Sestriere are visible below.
* **Gimont** — Choose Gimont under Lifts on the map. From the upper station, walk ahead to La Baita. Step onto the terrace, press E, order a dish and use E to eat. Press F to get up. Walk back to the station and take the chair down.

Live lighting follows a winter sun, from dawn through dusk to moonlight. Clear and Golden hour hold the lighting fixed while the resort clock continues. Settings retain your weather and camera choices, including Golden hour, Snowfall and First person. High graphics with WebGPU use ambient occlusion and bloom. The game starts with Performance graphics on touch devices.

## Scope of this checkpoint

- Covering the Italian and French sectors using OpenStreetMap trail centerlines. Segments include connectors and splits. Some runs are mapped only as areas. Segment counts and distances differ from the commercial ski map. This is a fictional game world and should never be used for navigation or current resort conditions.
- Elevation comes from Copernicus GLO-30 resampled onto a local grid. Distant ridge detail, widths, building heights, stations, trees, chair spacing, ticket sales, voices, menus and prices are artistic or gameplay approximations.
- The road is a guided route with braking, steering and acceleration. Fast travel is available through the map. Open terrain allows exploration beyond trails. Collision, crowds and physics are simplified.
- Voices and sound effects are in public/audio. With a local ELEVENLABS_API_KEY in .env, `npm run audio` generates **missing** files using account credits. No API key belongs in the client or Netlify build.

## Sources and reuse

The project code uses the MIT license. The following data and assets have separate terms.

- Trail, lift, building, forest, road and boundary data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via Geofabrik 2026-12-14 extracts. The derived databases public/atlas.json and public/cover.vl are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Elevation and relief contain modified Copernicus DEM data. Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved. [Data and terms](https://registry.opendata.aws/copernicus-dem/).
- Menu images are from the project owner's supplied concept art. Audio was generated for this game using ElevenLabs. Both are provided for the game and excluded from the source code license. Barlow, Barlow Condensed and Anton are distributed by Fontsource under their respective open font licenses.
- Reference maps from [Vialattea](https://www.vialattea.it/piste-e-impianti/) and [Montgenèvre](https://montgenevre.com/hiver/ski/plan-des-pistes). Independent project.
- Review workflow inspired by [Gauntlet Loop](https://github.com/robonuggets/gauntlet-loop) by Jay E at RoboNuggets, based on Matt Shumer's technique.

## Rebuilding the geography

The runtime files are included. For an optional data rebuild, use Python 3.13 with numpy, scipy, pillow, rasterio, shapely, networkx and osmium. In a cache directory place the Geofabrik nord-ovest and provence-alpes-cote-d-azur .osm.pbf files and the four Copernicus GLO-30 GeoTIFFs spanning N44–45 E006–007. Run scripts/extract.py in that directory. From the repo run `python scripts/mountain.py CACHE_DIR` then `python scripts/atlas.py CACHE_DIR/area.json`. The extractor assumes the 2026-12-14 OSM way IDs. Audit split and renamed ways when refreshing.

## Testing and checkpoints

[Play the latest deployment](https://la-via-lattea.netlify.app/) or open the [playtest log](https://la-via-lattea.netlify.app/progress/).

Run `npm test` for geometry, contacts, junctions, movement, navigation, lift clearance, dispatch continuity, queue timing and downhill starts. For the desktop and touch browser playthrough run `npx playwright install chromium`, then `npm run build` and `npm run playtest`. Set GAME_URL to the deployed URL to check a production checkpoint. Optional CAPTURES writes screenshots to that directory. The browser tests exercise real input and sample `window.viaLattea.state()` to check motion and transitions. Set VULKAN=1 for a local Linux WebGPU test where Chromium supports Vulkan.

This checkpoint has 459 mapped segments totalling about 272 km. The 943 directed transfers come from shared track points and intersections within 3.5 m in plan view. This can treat a grade-separated crossing as a turn. The data is a simulation snapshot with gaps. It includes 79 lift lines including carpets and 19 refreshment stops.

Elevation and ground cover are packed in gzip streams with a .vl extension. The data pipeline writes the height grid as delta-coded unsigned 16-bit samples in eighths of a metre. Moving mountain shadows use eight samples of the height grid per terrain vertex. The original fixed horizon file is retained for reference. The 5 m cover grid stores four two-bit values per byte.
