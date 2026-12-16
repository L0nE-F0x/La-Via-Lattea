# Replay and cinematic cameras

The recorder keeps the last 45 seconds of riding. A replay sends those frames back through the same
`view.draw()` with a new camera, so it shows the same rider, snow and trick as the live game.

| File                        | What it does                                                              |
| --------------------------- | ------------------------------------------------------------------------- |
| `src/replay.js`             | `createReplay()`: transport, cameras and state. The way in.               |
| `src/replay-engine.js`      | `replay.engine`: the same replay in the shape the replay interface wants. |
| `src/replay-frames.js`      | The fields of one recorded frame, and how two frames blend.               |
| `src/replay-recorder.js`    | Ring buffer. Finds jumps and crashes, and attaches the trick result.      |
| `src/replay-clip.js`        | A finished piece of footage. Saves and loads.                             |
| `src/replay-cameras.js`     | The camera moves.                                                         |
| `src/replay-director.js`    | Cuts between cameras and slows down the jumps.                            |
| `scripts/replay-wiring.mjs` | The lines that connect it to `src/game.js`.                               |
| `scripts/replay-film.mjs`   | Rides in the real game, then films the replay.                            |

## Connect it

**The game does not use the replay yet.** `src/game.js` belongs to several people at the moment, so its
five small edits are kept as a patch. Two more go in by themselves once the snowpark is in the game:

```sh
node scripts/replay-wiring.mjs          # does the patch still fit?
node scripts/replay-wiring.mjs --write  # apply it
```

It fits this branch and the snowpark branch as of 16 December. It stops with the name of the edit if
`game.js` has changed underneath it.

Afterwards `createGame()` also returns `replay`, which is `replay.engine` below. `main.js` on the interface branch
already attaches `instance.replay`, so nothing changes there. The full replay is at `instance.replay.source`.

## For the interface

`replay.engine` uses **game time**, the clock of the trick history, and has the methods that
`createReplayAdapter()` looks for: `enter({ time, autoplay })`, `exit`, `play`, `pause`, `togglePlay`, `seek`,
`stepFrame`, `setSpeed`, `setCamera`, `setLoop`, `setLoopRange`, `getState`, `getCameras`, `getMarkers`
and `subscribe`. Markers hold only plain airs. Paid tricks and falls come from the history.

`replay` itself uses **seconds from the start of the clip**:

```js
replay.open({ moment: id, before: 4, after: 3 }) // one jump or crash from replay.moments()
replay.open({ last: 12 }) // or { time, before, after }
replay.camera('planted') // ids and labels are in replay.cameras
replay.range(2, 5) // play between two marks, replay.range() clears them
replay.look(dx, dy) // drag in radians, and zoom(factor), while the camera is 'free'
replay.trace('speed', 120) // points for a graph: 'speed', 'altitude' or 'air'
const saved = replay.save() // plain data for IndexedDB, replay.load(saved) opens it
```

`replay.state()` gives `open, playing, ended, time, duration, speed, rate, loop, range, camera, shot, shots,
moments, rider`. `speed` is what the viewer chose. `rate` also includes the director's slow motion.
`open()` returns `null` when there is less than 0.2 s of footage.

### Shapes

Version 1. Fields may be added, but these keep their names and units: metres, seconds, metres per second.

```js
replay.engine.getState() // all times in game time
{ active, playing, canReplay, startTime, endTime, currentTime, speed, camera, loop,
  loopStart, loopEnd, // null without a range
  telemetry } // null while closed
telemetry = { time, p: [x, z], height, mode, speed, air, hour, pitch, surface, switch, wipeout }
replay.engine.getMarkers() // [{ id, time, kind: 'highlight', label }]
replay.engine.getCameras() // [{ id, label, hint }]
```

## Events

`replay.moments()` lists what happened on the tape, as `{ id, type, time, end, ... }` in game time.

| Type    | Fields                                                                                   |
| ------- | ---------------------------------------------------------------------------------------- |
| `jump`  | `airtime, height, distance, speed, spin, flip, grab, landed, trick, feature, size, zone` |
| `crash` | `kind, impact`                                                                           |
| other   | Whatever `replay.mark(type, data)` was given. A `name` in it becomes the label.          |

- `flip` counts turns, negative for a backflip. `spin` is in degrees. `grab` is `'Indy'`, `'Melon'` or `null`.
- `trick` is `null` until the landing has paid out, then `{ points, degrees, grab, flip, save, switch }`.
- `feature`, `size` and `zone` are `null` away from the snowpark.

What comes in from the game:

| From                           | When                                  | Payload                                         |
| ------------------------------ | ------------------------------------- | ----------------------------------------------- |
| `vialattea:landing` on window  | First contact after a kicker          | `event.detail` from the snowpark                |
| `replay.mark('trick', result)` | The board has settled and points paid | `{ degrees, points, grab, flip, save, switch }` |

The names in `event.detail` are the snowpark's, listed in its `src/park-events.js`: `name`, `size`, `zone`, `distance`
and `peak`. The tape shows those numbers on the jump, so that a replay and the trick history agree. Note that `time`
there is seconds in the air, not a moment. `vialattea:jump` and `vialattea:trick` are not used: the recorder finds
takeoffs and crashes in the frames, and the trick result also covers jumps away from the park.

## Cameras

`auto` is the director's cut. The others are `ridden`, `chase`, `front`, `side`, `planted`, `orbit`, `drone`
and `free`. Every path is planned from the whole clip, so it has no lag, and a view depends only on the clip
time. Scrubbing shows exactly what playback shows.

Jumps that follow each other closely each get a shot of their own, with the cut on the snow between them.
The director never cuts in mid-air, stays on one side of the rider, and changes the view clearly at each cut.
Jumps with at least 0.55 s of air play at 0.35 speed. With reduced motion there is no slow motion and no orbit.

Cameras read the ground from `view.terrain.snowHeight` when they are planned, so the kickers count as soon as
the snowpark shapes that height. They keep clear of everything in `boxes` and `posts`, which include the park
furniture once the snowpark is in.

`draw()` centres the sun's shadow box, the lamps and the forest on the rider it is given. In a replay that is the
recorded rider.

On the Phase 1 section and its runout, tests ride the middle and both edges. No sight line comes within 0.42 m of
the snow. The director and the trackside camera never show a piste marker close enough to dissolve.

## Evidence

Filmed on the Phase 1 section, lower Standard in Sestriere (`atlas.runs[55]`, 70 to 280 m), with real key
presses. The flip runs from 92 to 108 m. A test rides the whole section with every camera. Remake the film with
`VULKAN=1 FILM=30 node scripts/replay-film.mjs <folder>`.

- [directors-cut.mp4](directors-cut.mp4) is the automatic edit of a backflip with an Indy.
- [cameras.jpg](cameras.jpg) shows the nine cameras at one moment, in the order of `replay.cameras`.
- [flip.jpg](flip.jpg) has every eighth film frame of the trackside shot.
- [kickers.jpg](kickers.jpg) follows the three kickers on Standard from takeoff to landing with the trackside camera,
  in a scratch copy with the snowpark at 16c9c03 and its flags listed in `park.flags`.
- [standard.jpg](standard.jpg) has the three kickers on Standard from the director, front, trackside and orbit
  cameras, in a scratch copy with the snowpark, the interface and the new snow of bd10fe1.
- [black-kicker.jpg](black-kicker.jpg) is the black jump on Standard, replayed through the fixed review camera C3b
  at 218, 222 and 226 m. WebGPU High above, WebGL 2 Balanced below, in a scratch copy with the snowpark.
- [live-and-tape.jpg](live-and-tape.jpg) holds a live frame against the tape. The third picture is the
  difference, four times brighter. A few trees have another level of detail. The rider, snow and shadows match.
- [interface.jpg](interface.jpg) is the interface branch driving these cameras, in a scratch copy of both
  branches, on Kandahar Agnelli.
- [oldest.jpg](oldest.jpg) is the start of a 45 second tape on Kandahar Agnelli, 746 m uphill of the live rider.

## Not done

- A replay is silent. The interface has to call `sound.pause()` when it opens one, as its branch does, or the
  last wind and edge sounds keep playing.
- Lifts stand still and footprints are not redrawn. Board tracks are pressed into the snow again.
- The rider wears the current outfit, not the one from the time of the ride.
- Driving and interiors are not recorded.
- Cameras do not step around other guests.
- Each moving camera takes the side of the rider with fewer piste markers. Near the edge of a narrow piste one can
  still flicker past it for a few frames, mostly in the runout. The director picks another camera there.
- Cameras frame the rider, not the kicker. Trackside shows the ramp at takeoff. The closer cameras can miss it.
- Trackside raises its tripod to see over a lip, prefers the rider's front and keeps piste markers and flags from
  crossing a jump. The flags come from `park.flags`, a list of `[x, z, half the width, height]`. Without that list
  it cannot see them.
- A grab snaps into place after a jump along the timeline. It is smooth in playback.
