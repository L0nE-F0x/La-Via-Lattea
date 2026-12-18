# What the game contains

This is a count of the [survey windows and sources](TOWN_SURVEY.md) used by the game. Click a town for its downloadable data. Each row corresponds to one street map in the game. [Open the current play notes and pictures](VALLEYS.md).

## Buildings

Source counts include outbuildings. A shape is one source building represented by one or more modelled polygons. The high overlap column requires a 90% intersection over union with the source outline. Separate playable stations and restaurant terraces substitute for the corresponding closed buildings. Skipped footprints protect playable space or a documented opening in a square.

| Base | Source | Shapes | High overlap | Stations | Terraces | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 344 | 334 | 330 | 6 | 1 | 3 |
| [Borgata](../public/towns/borgata.json) | 255 | 248 | 245 | 5 | 0 | 2 |
| [Pragelato](../public/towns/pragelato.json) | 957 | 956 | 956 | 1 | 0 | 0 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 653 | 642 | 635 | 4 | 0 | 7 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 303 | 300 | 300 | 1 | 0 | 2 |
| [Sansicario](../public/towns/sansicario.json) | 189 | 183 | 183 | 3 | 0 | 3 |
| [Cesana Torinese](../public/towns/cesana.json) | 530 | 523 | 522 | 4 | 0 | 3 |
| [Claviere](../public/towns/claviere.json) | 218 | 211 | 205 | 2 | 0 | 5 |
| [Montgenèvre](../public/towns/montgenevre.json) | 928 | 921 | 912 | 0 | 0 | 7 |
| **Total** | 4377 | 4318 | 4288 | 26 | 1 | 32 |

## Model detail

Estimated attributes are counted independently. Even a photo may show only one wall or part of a roof. A modelled height is counted as an estimate if terrain or a visual check changed the source height. A separate detailed landmark file is counted once here. Several older models, towers, clock parts and station buildings use other files.

| Base | Height estimates | Floor estimates | Roof estimates | Facade estimates | Photo references by building | Individual landmark files |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 146 | 333 | 334 | 334 | 30 | 5 |
| [Borgata](../public/towns/borgata.json) | 141 | 248 | 248 | 248 | 11 | 19 |
| [Pragelato](../public/towns/pragelato.json) | 196 | 949 | 956 | 956 | 8 | 4 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 163 | 635 | 641 | 642 | 6 | 5 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 56 | 300 | 300 | 300 | 3 | 2 |
| [Sansicario](../public/towns/sansicario.json) | 66 | 181 | 181 | 183 | 0 | 0 |
| [Cesana Torinese](../public/towns/cesana.json) | 81 | 523 | 523 | 523 | 4 | 2 |
| [Claviere](../public/towns/claviere.json) | 84 | 202 | 211 | 211 | 0 | 0 |
| [Montgenèvre](../public/towns/montgenevre.json) | 205 | 669 | 921 | 921 | 7 | 5 |
| **Total** | 1138 | 4040 | 4315 | 4318 | 69 | 42 |

## Business locations

Counted after matching repeated records and checking for conflicting names and addresses. The map includes unverified historical listings. An operator check confirms a name or address on a published page, without guaranteeing the business is currently trading. Unresolved source rows may include duplicates. Their locations remain off the map. Signs count named displays on modelled facades. Playable partner doors are counted separately.

| Base | In guide | Operator checks | Linked to shape | Signs | Partner doors | Unresolved records |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 154 | 14 | 141 | 75 | 2 | 10 |
| [Borgata](../public/towns/borgata.json) | 17 | 5 | 17 | 9 | 0 | 0 |
| [Pragelato](../public/towns/pragelato.json) | 48 | 4 | 42 | 28 | 0 | 0 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 132 | 8 | 124 | 98 | 0 | 3 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 18 | 1 | 11 | 10 | 0 | 0 |
| [Sansicario](../public/towns/sansicario.json) | 11 | 0 | 10 | 8 | 0 | 0 |
| [Cesana Torinese](../public/towns/cesana.json) | 52 | 1 | 47 | 37 | 0 | 0 |
| [Claviere](../public/towns/claviere.json) | 21 | 0 | 20 | 16 | 0 | 0 |
| [Montgenèvre](../public/towns/montgenevre.json) | 52 | 0 | 49 | 45 | 0 | 0 |
| **Total** | 505 | 33 | 461 | 326 | 2 | 13 |

An address estimate uses the location of a street number. A site or point comes from the map. These figures describe location evidence and include no claim about the exact entrance.

| Base | Points | Sites | Address estimates | Other positions | Shops | Bars | Restaurants | Stays | Services |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 57 | 36 | 59 | 2 | 69 | 21 | 20 | 26 | 18 |
| [Borgata](../public/towns/borgata.json) | 4 | 6 | 7 | 0 | 2 | 2 | 4 | 6 | 3 |
| [Pragelato](../public/towns/pragelato.json) | 31 | 11 | 6 | 0 | 8 | 4 | 16 | 10 | 10 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 72 | 7 | 52 | 1 | 34 | 17 | 21 | 41 | 19 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 1 | 3 | 13 | 1 | 3 | 1 | 2 | 11 | 1 |
| [Sansicario](../public/towns/sansicario.json) | 9 | 2 | 0 | 0 | 2 | 1 | 6 | 2 | 0 |
| [Cesana Torinese](../public/towns/cesana.json) | 15 | 5 | 30 | 2 | 21 | 6 | 6 | 13 | 6 |
| [Claviere](../public/towns/claviere.json) | 16 | 5 | 0 | 0 | 6 | 2 | 4 | 8 | 1 |
| [Montgenèvre](../public/towns/montgenevre.json) | 44 | 8 | 0 | 0 | 21 | 3 | 8 | 10 | 10 |
| **Total** | 249 | 83 | 167 | 6 | 166 | 57 | 87 | 127 | 68 |

## Street guide

The directory also lists named landmarks, parking groups and mapped streets. Walks count working destinations, which can share the same viewpoint. Route lengths count the map records individually and exclude tagged tunnels. The last two columns show portions masked by buildings or a winter piste. These are not additional lengths.

| Base | Results | Walks | Parking groups | Named roads and paths | Surface lines, m | Under buildings, m | Under pistes, m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 262 | 151 | 54 | 33 | 29881 | 51 | 2073 |
| [Borgata](../public/towns/borgata.json) | 33 | 24 | 3 | 5 | 7480 | 4 | 1717 |
| [Pragelato](../public/towns/pragelato.json) | 208 | 82 | 51 | 72 | 73283 | 375 | 241 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 237 | 147 | 23 | 50 | 42352 | 150 | 5502 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 49 | 15 | 13 | 13 | 15851 | 84 | 783 |
| [Sansicario](../public/towns/sansicario.json) | 35 | 15 | 13 | 3 | 18345 | 17 | 2438 |
| [Cesana Torinese](../public/towns/cesana.json) | 148 | 59 | 27 | 55 | 24992 | 212 | 648 |
| [Claviere](../public/towns/claviere.json) | 79 | 36 | 11 | 28 | 20946 | 69 | 3211 |
| [Montgenèvre](../public/towns/montgenevre.json) | 300 | 189 | 56 | 35 | 37183 | 65 | 3111 |
| **Total** | 1351 | 718 | 251 | 294 | 270313 | 1027 | 19724 |

## Trees near buildings

A mapped point comes from OpenStreetMap. Canopy peaks come from [WRI and Meta CHMv2](https://registry.opendata.aws/dataforgood-fb-forestsv2/). Photo estimates use the positions of buildings and garden edges. Each inferred trunk has a source and estimate flags. These counts exclude the wider forest.

| Base | OSM points | Points used | Canopy estimates | Photo estimates | Total in game |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 15 | 10 | 393 | 0 | 403 |
| [Borgata](../public/towns/borgata.json) | 0 | 0 | 61 | 8 | 69 |
| [Pragelato](../public/towns/pragelato.json) | 0 | 0 | 960 | 0 | 960 |
| [Sauze d’Oulx](../public/towns/sauze.json) | 2 | 1 | 835 | 0 | 836 |
| [Jouvenceaux](../public/towns/jouvenceaux.json) | 0 | 0 | 508 | 0 | 508 |
| [Sansicario](../public/towns/sansicario.json) | 0 | 0 | 393 | 0 | 393 |
| [Cesana Torinese](../public/towns/cesana.json) | 5 | 0 | 646 | 0 | 646 |
| [Claviere](../public/towns/claviere.json) | 18 | 17 | 254 | 0 | 271 |
| [Montgenèvre](../public/towns/montgenevre.json) | 29 | 29 | 329 | 0 | 358 |
| **Total** | 69 | 57 | 4379 | 8 | 4444 |

## Gaps to check

Each omitted feature still has an identifier, date, use, original outline and reason in the town file. The lists below are review leads. They are not signs in the game.

### Sestriere

Skipped `001263/edifc/54` (piste), `001263/edifc/92` (arrival, lift, piste), `001263/edi_min/33` (piste).

Unresolved listings include Faraud bombole, Capricci, Lo Zio Giò, Robe di Kappa, Mimimarket Olimpico, Ada Sport, Marcellin, Multiski, Malan Stephen, Bar Kandahar.

### Borgata

Skipped `001263/edifc/9` (lift, piste), `001263/edifc/11` (lift).

### Pragelato

No skipped shapes or unresolved listings in this extract. Unrecorded sites can still be missing.

### Sauze d’Oulx

Skipped `001259/edifc/801` (piste), `001259/edifc/10` (arrival, lift, piste), `001259/edifc/30` (piste, spawn), `001259/edi_min/27` (lift, piste), `001259/edi_min/8` (arrival, lift, piste), `001259/edi_min/28` (arrival, lift, piste), `w671227934v1` (arrival, piste).

Unresolved listings include Farola, Ristorante RIBATE', Easy Wash (Lavanderia a gettoni).

### Jouvenceaux

Skipped `001259/edifc/188` (piazza), `001259/edi_min/24` (arrival, lift, piste).

### Sansicario

Skipped `001074/edifc/267` (lift, piste), `001074/edifc/12` (lift), `001074/edi_min/180` (piste).

### Cesana Torinese

Skipped `001074/edi_min/64` (lift), `001074/edi_min/34` (piste), `001074/edi_min/44` (piste).

### Claviere

Skipped `001087/edifc/6` (piste), `BATIMENT0000000075664076` (piste), `BATIMENT0000000332442619` (lift, piste), `BATIMENT0000000315098646` (piste), `w1033917560v1` (arrival, piste).

### Montgenèvre

Skipped `BATIMENT0000000291929691` (cable, lift, piste), `BATIMENT0000000075664984` (arrival, lift, piste), `BATIMENT0000000075664871` (lift), `BATIMENT0000000291929739` (lift, piste), `BATIMENT0000000315090553` (lift, piste), `BATIMENT0000000315090554` (lift, piste), `w1033917555v1` (arrival, piste, split).

Regenerate the tables from the local survey files with `node scripts/towns/coverage.mjs`.
