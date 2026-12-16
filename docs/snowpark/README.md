# Sestriere snowpark

Three kickers on the left side of Baby dx, between the top of the run and the village. The right side of the
piste stays open for guests and for anyone who wants to ski past.

| Kicker  | Lip at | Table | Takeoff | Landing | Coasting jump |
| ------- | ------ | ----- | ------- | ------- | ------------- |
| Blue S  | 90 m   | 6.5 m | 2°      | 21.5°   | 15 m, 1.0 s   |
| Red M   | 142 m  | 9.5 m | 2.5°    | 23°     | 24 m, 1.3 s   |
| Black L | 201 m  | 13 m  | 4.5°    | 23.5°   | 30 m, 1.5 s   |

Letting the board run clears every table. Holding Jump up the ramp adds height. A full pop at full speed
overshoots the black landing and costs half the points, so scrub speed for it. Flips work from a pop on any
kicker and without one on red and black.

## How it fits together

- `src/park-shape.js` holds the plan and the geometry. The park only adds height to the surveyed hill.
  Change `sestrierePark` to move or resize a jump.
- `src/park-ride.js` is the takeoff, the flight log and the landing.
- `src/snowpark.js` builds the snow mesh, the gate, the signs and the furniture. Its snow material reuses the
  nodes of the main piste material, so changes to the snow shader reach the jumps too.
- `src/game.js` only calls into these. `state().landing.jump` has the kicker's `name` and `size` with the
  `distance`, `time`, `peak`, `speed` and `zone` of the last jump, for stats and replays.

## Evidence

The stills and `ride.mp4` come from one scripted ride with real key presses on a stepped clock: an Indy on
blue, a Melon 180 on red and a backflip on black, 1030 points. Images 7 to 9 use an inspection camera. Image
4 also moves the camera to the side during the ride. Image 10 is the WebGL fallback.
