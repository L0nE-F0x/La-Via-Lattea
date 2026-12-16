# Sestriere snowpark

Three kickers on the left side of lower Standard (`atlas.runs[55]`), the Phase 1 section. The gate is at 70 m
and the last landing ends at 239 m. The right side stays open: at least 5.7 m of untouched piste past every
jump, and nothing at all from 280 m to the bottom. Guests come past in single file.

| Kicker  | Lip at | Table | Width, takeoff / landing | Coasting jump |
| ------- | ------ | ----- | ------------------------ | ------------- |
| Blue S  | 86 m   | 6.5 m | 3.4 / 4.2 m              | 16 m, 1.0 s   |
| Red M   | 138 m  | 9.5 m | 3.6 / 4.2 m              | 22 m, 1.2 s   |
| Black L | 204 m  | 12 m  | 3.8 / 4.4 m              | 26 m, 1.4 s   |

Letting the board run clears every table. Holding Jump up the ramp adds height. On black, more than about two
thirds of a full pop reaches the foot of the landing and costs half the points, so scrub speed for it. Flips
work from a pop on any kicker and without one on red and black.

## Moving it

`parkSites` in `src/park-shape.js` says where the park can stand, and `parkSite` picks one. A site is the
piste, the distance of the gate from the top, the offset from the middle and `slim` for a narrow piste. The
jumps take their angles from the hill they land on and their tables from the speed a rider brings there. The
banner, the board, the ropes and the route for guests follow. `parkSites.babyDx` is the first, wider park.
It is not in the game, but every test still runs on it. Try another place before moving:

```sh
node scripts/park-site.mjs                       # where it is now
node scripts/park-site.mjs 25 444                # a piste by its index in the atlas, and the gate
```

## Events

`src/park-events.js` lists what the park announces on the window, with every field:
`vialattea:jump`, `vialattea:landing` and `vialattea:trick`. `state().landing.jump` has the numbers of the
last jump and `state().park` has the place: `name`, `area`, `route`, `startPoint`, `endPoint` and
`halfWidth`. The replay and statistics branches agreed to these names. The statistics count tricks from
`state()` only, so a trick event never adds a second one.

## How it fits together

- `src/park-shape.js` holds the site, the three jumps and the geometry. The park only adds height to the
  surveyed hill.
- `src/park-ride.js` is the takeoff, the flight log and the landing.
- `src/snowpark.js` builds the snow mesh, the gate, the signs and the furniture. Its snow material reuses the
  nodes of the main piste material, so changes to the snow shader reach the jumps too.
- `src/game.js` only calls into these.
- `scripts/park-rider.mjs` rides the park without a browser, for the tests and the site check.

## Hooking it in

`createGame` in `src/game.js` has to keep this order:

```js
const world = scenery(view, a, snow) // pistes and signs stand on the survey
const park = snowpark(view, a, world, { now: () => time }) // terrain.height now includes the jumps
const H = view.terrain.height // so read it here, not before
const deck = terraceAccess(hut, H) // physics, camera, spray, walkHeight and snowHeight follow
```

If `H` is read earlier, the jumps are visible but the board rides through them. If the park comes before
`scenery`, the piste is raised too and every ramp is there twice. A test checks the order.

The snow mesh brings its own normals and gives `terrain.surface` the same `stripe`, `trailS` and `pisteEdge`
as `ribbon`, in metres. `terrain.js`, `snow-shader.js` and `render.js` need no changes.

## Evidence

The stills and `ride.mp4` come from one scripted ride with real key presses on a stepped clock: an Indy on
blue, a Melon 180 on red and a backflip on black, 1030 points. Images 7 to 10 and 12 to 15 use an inspection
camera. Image 11 is the WebGL fallback. Image 12 looks across the join at 175 m, where the piste is 14.8 m
wide and its right edge is 1.17 m higher than the left. The jumps are a sheet that follows the ground, and
its buried edge stays at least 6 cm below the drawn piste all the way round. Images 13 to 15 show 14:30,
17:25 and 21:00.
