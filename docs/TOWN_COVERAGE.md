# What the game contains

This is a count of the [survey windows and sources](TOWN_SURVEY.md) used by the current local build. Click a town for its downloadable data. Each row corresponds to one street map in the game. [Open the play notes and pictures](OVERNIGHT_REPORT.md).

## Buildings

Source counts include outbuildings. A shape is one source building represented by one or more modelled polygons. The high overlap column requires a 90% intersection over union with the source outline. Separate playable stations and restaurant terraces substitute for the corresponding closed buildings. A skip protects space for gameplay.

| Base | Source | Shapes | High overlap | Stations | Terraces | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 344 | 334 | 330 | 6 | 1 | 3 |
| [Borgata](../public/towns/borgata.json) | 255 | 247 | 244 | 5 | 1 | 2 |
| **Total** | 599 | 581 | 574 | 11 | 2 | 5 |

## Model detail

Estimated attributes are counted independently. Even a photo may show only one wall or part of a roof. A modelled height is counted as an estimate if terrain or a visual check changed the source height. A separate detailed landmark file is counted once here. Several older models, towers, clock parts and station buildings use other files.

| Base | Height estimates | Floor estimates | Roof estimates | Facade estimates | Photo references by building | Individual landmark files |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 146 | 333 | 334 | 334 | 30 | 5 |
| [Borgata](../public/towns/borgata.json) | 140 | 247 | 247 | 247 | 10 | 15 |
| **Total** | 286 | 580 | 581 | 581 | 40 | 20 |

## Business locations

Counted after matching repeated records and checking for conflicting names and addresses. The map includes unverified historical listings. An operator check confirms a name or address on a published page, without guaranteeing the business is currently trading. Unresolved source rows may include duplicates. Their locations remain off the map. Signs count named displays on modelled facades. Playable partner doors are counted separately.

| Base | In guide | Operator checks | Linked to shape | Signs | Partner doors | Unresolved records |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 154 | 14 | 141 | 75 | 2 | 10 |
| [Borgata](../public/towns/borgata.json) | 17 | 5 | 15 | 8 | 0 | 0 |
| **Total** | 171 | 19 | 156 | 83 | 2 | 10 |

An address estimate uses the location of a street number. A site or point comes from the map. These figures describe location evidence and include no claim about the exact entrance.

| Base | Points | Sites | Address estimates | Other positions | Shops | Bars | Restaurants | Stays | Services |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 57 | 36 | 59 | 2 | 69 | 21 | 20 | 26 | 18 |
| [Borgata](../public/towns/borgata.json) | 4 | 6 | 7 | 0 | 2 | 2 | 4 | 6 | 3 |
| **Total** | 61 | 42 | 66 | 2 | 71 | 23 | 24 | 32 | 21 |

## Street guide

The directory also lists named landmarks, parking groups and mapped streets. Walks count working destinations, which can share the same viewpoint. Route lengths count the map records individually and exclude tagged tunnels. The last two columns show portions masked by buildings or a winter piste. These are not additional lengths.

| Base | Results | Walks | Parking groups | Named roads and paths | Surface lines, m | Under buildings, m | Under pistes, m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 262 | 151 | 54 | 33 | 29881 | 51 | 2073 |
| [Borgata](../public/towns/borgata.json) | 33 | 19 | 3 | 5 | 7480 | 4 | 1717 |
| **Total** | 295 | 170 | 57 | 38 | 37361 | 55 | 3790 |

## Trees near buildings

A mapped point comes from OpenStreetMap. Canopy peaks come from [WRI and Meta CHMv2](https://registry.opendata.aws/dataforgood-fb-forestsv2/). Photo estimates use the positions of buildings and garden edges. Each inferred trunk has a source and estimate flags. These counts exclude the wider forest.

| Base | OSM points | Points used | Canopy estimates | Photo estimates | Total in game |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Sestriere](../public/towns/sestriere.json) | 15 | 10 | 393 | 0 | 403 |
| [Borgata](../public/towns/borgata.json) | 0 | 0 | 61 | 8 | 69 |
| **Total** | 15 | 10 | 454 | 8 | 472 |

## Gaps to check

Each omitted feature still has an identifier, date, use, original outline and reason in the town file. The lists below are review leads. They are not signs in the game.

### Sestriere

Skipped `001263/edifc/54` (piste), `001263/edifc/92` (arrival, lift, piste), `001263/edi_min/33` (piste).

Unresolved listings include Faraud bombole, Capricci, Lo Zio Giò, Robe di Kappa, Mimimarket Olimpico, Ada Sport, Marcellin, Multiski, Malan Stephen, Bar Kandahar.

### Borgata

Skipped `001263/edifc/9` (lift, piste), `001263/edifc/11` (lift).

Regenerate the tables from the local survey files with `node scripts/towns/coverage.mjs`.
