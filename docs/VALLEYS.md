# Checkpoint 42 · From the jump hills to the chapel square

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Compare the same camera positions in checkpoints 41 and 42](https://la-via-lattea.netlify.app/progress/#checkpoint-42) · [Coverage and omissions](TOWN_COVERAGE.md) · [Data and credits](https://la-via-lattea.netlify.app/data#town-downloads)

Choose **Plan a trip → Streets**, select a town, search the term below and choose **Walk nearby**. Try **Antonio** first. Walk around the fountain to see both painted walls and the bell above the roof. **Chez Nous** takes you to the chalet at the corner.

| Town | Search | Modelled outlines | Business listings | Walking destinations | New landmark models |
| --- | --- | ---: | ---: | ---: | ---: |
| Pragelato | Trampolini | 956 | 48 | 82 | 4 |
| Montgenèvre | Durancia | 921 | 52 | 189 | 5 |
| Cesana Torinese | Battista | 523 | 52 | 59 | 2 |
| Sauze d’Oulx | Grand Hotel La Torre | 642 | 132 | 147 | 5 |
| Jouvenceaux | Antonio or Chez Nous | 300 | 18 | 15 | 2 |

Across nine bases the game represents 4,318 of 4,377 source outlines as buildings. Of these, 4,288 overlap their survey outline by at least 90% by intersection over union. Another 26 outlines correspond to stations and one to a terrace. The remaining 32 are omitted for clearance or an open square. The [coverage report](TOWN_COVERAGE.md) separates these counts from each town’s individual landmark files, estimates, business checks and signs.

The directory has 505 business listings, 33 checked against operators. A listing can be out of date. Several listings may share one frontage or walking position. Only selected interiors are playable and those rooms are fictional. Keep the existing door and trip identifiers. All the new gallery images are game captures. The three pairs use matching camera positions in the published checkpoint 41 build and this build.

## What shaped each town

- **Pragelato.** Follow the valley from Pattemouche and Plan to the main village. The church, stadium, Gofree and Hotel Passet have individual models. The five jump hills use the [steelwork record](https://www.promozioneacciaio.it/realizzazioni/trampolini-to-2006/), [engineering drawings](https://sintecna.com/file/trampolini.pdf), archived profiles and AGEA aerial observations. The ramps and runouts are visual reconstructions. The [hill builder](../scripts/towns/jump_hills.py) leaves the ski routes alone.
- **Montgenèvre.** IGN outlines and the [local directory](../scripts/towns/montgenevre.py) locate the streets, church and three chapels. At Durancia, compare the roof, timber ribs and three outdoor pool shapes with [the architects’ project](https://soho-archi.com/projet/centre-balneoludique-durancia/). The game adds animated water and steam.
- **Cesana Torinese.** The parish church and town hall frame the old streets. The [local directory](https://www.vacanzecesana.it/) and [municipal and hotel sources](../scripts/towns/cesana.py) inform the shopfronts. The four modelled bridge decks follow the banks above the river bed.
- **Sauze d’Oulx.** The study area now reaches the numbered accesses on Via Richardette. [Municipal listings](https://www.comune.sauzedoulx.to.it/it-it/vivere-il-comune/shopping-aziende), accommodation and restaurant records are reconciled in [the address checks](../scripts/towns/sauze.py). The ten-storey La Torre uses a circle fitted to the upper curve of [the mapped outline](https://www.openstreetmap.org/way/217768978) above the regional footprint. The parish church, Assietta, Chaberton Lodge and Capricorno have their own models.
- **Jouvenceaux.** The two painted walls at [Sant’Antonio Abate](https://www.vallesusa-tesori.it/it/luoghi/cappella-santantonio-abate/) use original, simplified artwork. The 2024 AGEA aerial view and street photographs show an opening by the [fountain](https://www.openstreetmap.org/node/8297204188). The source record `001259/edifc/188` stays in the download with the reason for leaving the square open. A civic point for [Chalet Chez Nous](https://www.chaletcheznous.it/en/contacts) falls behind the inn. The tourism and hotel map pins both favour the neighbouring lodging parcel `001259/edifc/966`. The guide records that judgement. The precise entrance, roof details and painted figures are estimates.

## Terrain, woods and water

The regional 5 m grid now spans 4,224 × 3,456 samples and includes each survey window. A comparison with checkpoint 41 found no height change at the nearest grid samples for the atlas run, lift and main road vertices. The smoothed ground can miss retaining walls and abrupt changes in grade.

The [forest builder](../scripts/towns/woodland.py) uses Meta and WRI canopy heights with Piemonte BDTRE and IGN forest classes to estimate height, cover and type in 8 m squares. Individual trees are approximate. The [water layer](../scripts/towns/waters.py) contains 99 source records for channels, lakes and reservoirs. Actual winter flow varies. The game fits 16 road and path bridges to the banks in Pragelato, Cesana and Claviere. The [walking surface and rendered deck](../src/town-bridges.js) share the same slopes.

## Rebuild and check

Normal play uses the committed game files. For a survey rebuild on this machine the checked source files and the Python environment are outside Git. For another machine see [the survey setup](TOWN_SURVEY.md#repeating-the-audit) and [input ledger](../scripts/towns/snapshot.json). Preserve the original downloads when refreshing a source. Run from the repository root with Blender, Node and the project dependencies installed.

```sh
source "$HOME/.local/share/via-lattea/handoffs/overnight-cd8d5ef/gis/bin/activate"
CACHE="$HOME/.local/share/via-lattea/handoffs/valleys-65b6b97"
DATA="$CACHE/data"
python scripts/towns/check_inventory.py "$DATA"
python scripts/refine.py "$CACHE/relief"
python scripts/towns/woodland.py "$DATA"
python scripts/towns/waters.py "$DATA"
python scripts/towns/compile.py "$DATA" sestriere borgata pragelato sauze jouvenceaux sansicario cesana claviere montgenevre
```

Regenerate affected Blender models after compiling their town. The new landmark commands are below. The two shared prop libraries can be rebuilt independently.

```sh
python scripts/towns/sculpt.py pragelato pragelato_church assunta
python scripts/towns/sculpt.py pragelato pragelato_stadium olimpico
python scripts/towns/sculpt.py pragelato pragelato_lodge gofree
python scripts/towns/sculpt.py pragelato pragelato_hotel passethotel
python scripts/towns/sculpt.py montgenevre montgenevre_churches maurice sainteanne saintroch douleurs
python scripts/towns/sculpt.py montgenevre durancia durancia
python scripts/towns/sculpt.py cesana cesana_church battista
python scripts/towns/sculpt.py cesana cesana_hall palazzocesana
python scripts/towns/sculpt.py sauze sauze_tower latorre
python scripts/towns/sculpt.py sauze sauze_church sauzeparish
python scripts/towns/sculpt.py sauze sauze_hotels assietta chabertonlodge
python scripts/towns/sculpt.py sauze capricorno capricorno
python scripts/towns/sculpt.py jouvenceaux jouvenceaux antonio cheznous
blender -b -t 6 --python-exit-code 1 -P scripts/towns/arredo.py && python scripts/towns/pack.py arredo
blender -b -t 6 --python-exit-code 1 -P scripts/towns/campi.py && python scripts/towns/pack.py campi
```

Repack all towns together and check the deliverable. Keep the district texture within 4,096 pixels per side. The current bake is 3,952 × 3,952. If changing a cached binary, check the version in its runtime request as well.

```sh
python scripts/towns/bake.py
python scripts/towns/check_models.py
node scripts/towns/coverage.mjs
npm test
npm run build
```

For this build the source checks and all nine model checks passed, including contact with terrain, geometry, clearance and dates. All 793 tests passed. The guide playtest selected the actual walking buttons in Chromium using desktop WebGPU for Antonio and an emulated phone viewport with WebGL 2 for Chez Nous. Both reached the expected positions. After publication, run the same checks on production.

```sh
GAME_URL=https://la-via-lattea.netlify.app/ TOWN=jouvenceaux PLACE=Antonio VISIT=1 SIZES=desktop node scripts/guide-playtest.mjs
GAME_URL='https://la-via-lattea.netlify.app/?webgl' TOWN=jouvenceaux PLACE='Chez Nous' VISIT=1 SIZES=phone node scripts/guide-playtest.mjs
```

## Remaining towns

The requested stop is Jouvenceaux. Two towns have only their first map, directory and sign pass. Both already appear in the game.

1. **Claviere** has 211 modelled outlines and 21 business listings. Check the French and Italian overlap before altering footprints. Review the campsite against imagery from Claviere itself before choosing cabin and trailer models.
2. **Sansicario** has 183 modelled outlines and 11 business listings. Separate Alto from the older hamlet. The Cesana directory can identify a business without resolving the correct building in Alto. Retain that uncertainty until a second source resolves it.
