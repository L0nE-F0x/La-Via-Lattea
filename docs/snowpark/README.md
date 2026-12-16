# Sestriere snowpark

Three kickers on the left side of Baby dx, between the top of the run and the village. The right side of the
piste stays open for guests and for anyone who wants to ski past.

| Kicker  | Lip at | Table | Takeoff | Landing | Coasting jump |
| ------- | ------ | ----- | ------- | ------- | ------------- |
| Blue S  | 90 m   | 6.5 m | 2°      | 21.5°   | 15 m, 1.0 s   |
| Red M   | 142 m  | 9.5 m | 2.5°    | 23°     | 23 m, 1.3 s   |
| Black L | 202 m  | 13 m  | 4.5°    | 23.5°   | 30 m, 1.5 s   |

Letting the board run clears every table. Holding Jump up the ramp adds height. A full pop at full speed
overshoots the black landing and costs half the points, so scrub speed for it. Flips work from a pop on any
kicker and without one on red and black.

## Moving it

The site is not final. Only `parkSite` in `src/park-shape.js` says where the park stands: the piste, the
distance of the gate from the top and the offset from the middle. The jumps take their angles from the hill
they land on and their tables from the speed a rider brings there. The banner, the board, the ropes and the
route for guests follow. Try a place before moving it:

```sh
node scripts/park-site.mjs                       # where it is now
node scripts/park-site.mjs 25 444                # a piste by its index in the atlas, and the gate
```

It wants a straight piste, 28 m wide, for about 170 m. Kandahar Agnelli (25) at 444 m also works. Standard
(55) at 74 m is only 15 m wide, which leaves no room for guests.

## Events

`src/park-events.js` lists what the park announces on the window, with every field:
`vialattea:jump`, `vialattea:landing` and `vialattea:trick`. The last one is on hold until the rider
statistics stop counting each trick twice. `state().landing.jump` has the numbers of the last jump and
`state().park` has the place: `name`, `area`, `route`, `startPoint`, `endPoint` and `halfWidth`.

## How it fits together

- `src/park-shape.js` holds the site, the three jumps and the geometry. The park only adds height to the
  surveyed hill.
- `src/park-ride.js` is the takeoff, the flight log and the landing.
- `src/snowpark.js` builds the snow mesh, the gate, the signs and the furniture. Its snow material reuses the
  nodes of the main piste material, so changes to the snow shader reach the jumps too.
- `src/game.js` only calls into these.
- `scripts/park-rider.mjs` rides the park without a browser, for the tests and the site check.

## Evidence

The stills and `ride.mp4` come from one scripted ride with real key presses on a stepped clock: an Indy on
blue, a Melon 180 on red and a backflip on black, 1030 points. Images 7 to 9 use an inspection camera. Image
4 also moves the camera to the side during the ride. Image 10 is the WebGL fallback.
