# Via Lattea

A work-in-progress Three.js snowboard game in the Cottian Alps. Start in Sestriere, ride a lift or drive the pass to Montgenèvre. Chrome and other current browsers use WebGPU where available, with WebGL 2 as a fallback.

## Play

Run `npm ci` and `npm run dev`. For a production build run `npm run build`. Netlify publishes `dist` from the main branch. Audio is pre-rendered and works without an API account.

Walk with WASD, turn with A and D, interact with E. Use L for lifts, C for the drive, M for the map and F to change between walking and riding. In the air hold A or D to spin, Q or E to grab. Hold and release Space to jump. R resets the line. Drag to look around. Touch controls appear on phones.

Golden hour is the default for new sessions. In Settings you can change the sunlight, enable falling snow or switch to first person. High graphics with WebGPU use ambient occlusion and bloom. The game starts with Performance graphics on touch devices.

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

The runtime files are included. For an optional data rebuild, use Python 3.13 with numpy, scipy, pillow, rasterio, shapely, networkx and osmium. In a cache directory place the Geofabrik nord-ovest and provence-alpes-cote-d-azur .osm.pbf files and the four Copernicus GLO-30 GeoTIFFs spanning N44–45 E006–007. Run scripts/extract.py in that directory. From the repo run `python scripts/mountain.py CACHE_DIR` then `python scripts/horizon.py` and `python scripts/atlas.py CACHE_DIR/area.json`. The extractor assumes the 2026-12-14 OSM way IDs. Audit split and renamed ways when refreshing.

## Testing and checkpoints

[Play the latest deployment](https://la-via-lattea.netlify.app/) or open the [playtest log](https://la-via-lattea.netlify.app/progress/).

Run `npm test` for geometry, contact and junction tests. For the desktop and touch browser playthrough run `npx playwright install chromium`, then `npm run build` and `npm run playtest`. Set GAME_URL to the deployed URL to check a production checkpoint. Optional CAPTURES writes screenshots to that directory. Set VULKAN=1 for a local Linux WebGPU test where Chromium supports Vulkan.

This checkpoint has 459 mapped segments totalling about 272 km. The 943 directed transfers come from shared track points and intersections within 3.5 m in plan view. This can treat a grade-separated crossing as a turn. The data is a simulation snapshot with gaps. It includes 79 lift lines including carpets and 19 refreshment stops.

Elevation, sunlight obstruction and ground cover are packed in gzip streams with a .vl extension. The data pipeline writes the height grid as delta-coded unsigned 16-bit samples in eighths of a metre. The horizon grid quantizes the maximum slope toward the sun at a 48 m spacing. The 5 m cover grid stores four two-bit values per byte.
