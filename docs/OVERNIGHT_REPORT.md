# Via Lattea overnight notes • 18 December 2026

## Open this version

Run `npm run dev -- --host 127.0.0.1` in the project folder and open the local address Vite prints. The installed game and public site still point to the previous build. All overnight work stays local.

Start with **Piste map → Pistes → Kandahar Agnelli** in Sestriere. Choose the longer route, ride it and buy the simulated pass. Hold **W** to tuck, use **A** and **D** to turn, **S** to brake and **P** for the replay. On touch, steer with the stick, push up to tuck or pull back to brake.

For a street visit choose **Plan a trip → Streets → Sestriere → Park by Surf Shoppe**. Press **E** to step out. Walk with **WASD** and use **T** to change the light.

## Starting point

The checkout was clean at `cd8d5ef`, checkpoint 39. The written roadmap ends at 37. The mobile performance and home screen work in 38 and 39 are part of the baseline. All existing branches and worktrees are being kept. Nothing has been pushed, deployed or published.

The original production build and all 707 tests passed. There is no project type-check command. An external TypeScript check of the JavaScript found 383 existing diagnostics. I am comparing against that baseline and checking the new code separately.

## Riding

**Try the 829 m Kandahar Agnelli.** Look down through the trees towards Sestriere. Build speed on the steep middle section and let the board run across the apron. Begin braking early near other riders. On Borgata’s piste 10, pass to the left of the chair tower about 308 m down.

There was no fixed maximum. Drag rose with speed squared and the wind, board, spray and lens stopped responding well before the fastest sections. The new setup reduces resistance when gliding, strengthens the pull along steep ground and gives a committed turn more grip and speed loss. A broadside stop still takes about 20 m from 72 km/h. The speed increase is a game tuning choice.

The fixed-step test uses morning groomed snow, the all-mountain board and 120 physics updates per second. The constant slopes run for 120 seconds from rest. Acceleration is measured as the board passes 54 km/h. These are game measurements.

| Slope and stance | Acceleration before → after (m/s²) | After 10 seconds (km/h) | Sustained speed (km/h) |
| --- | ---: | ---: | ---: |
| 10° tucked | 0.63 → 1.19 | 46 → 52 | 71 → 105 |
| 15° tucked | 1.47 → 2.20 | 66 → 80 | 88 → 133 |
| 20° tucked | 2.29 → 3.28 | 83 → 107 | 103 → 149 |
| 25° upright | 2.46 → 4.02 | 81 → 113 | 88 → 131 |
| 25° tucked | 3.09 → 4.41 | 97 → 132 | 115 → 160 |
| 30° tucked | 3.86 → 5.33 | 110 → 151 | 126 → 167 |

| Flat from 72 km/h | Before | After |
| --- | ---: | ---: |
| Upright, distance to stop | 202 m | 333 m |
| Tucked, distance to stop | 276 m | 452 m |
| Upright speed after 100 m | 33 km/h | 47 km/h |
| Tucked speed after 100 m | 45 km/h | 57 km/h |
| Braking distance | 20.0 m | 20.2 m |

Run `node scripts/speed-survey.mjs` for the measurements. The following mapped descents start 20 m from the top and stop within 3 m of the end. A test rider steers and brakes for bends, without traffic or obstacles. Separate browser rides include both.

| Mapped run | Peak km/h | End km/h | Seconds |
| --- | ---: | ---: | ---: |
| Sestriere, Kandahar Agnelli | 104 → 145 | 58 → 96 | 40.3 → 31.3 |
| Sestriere, piste 2 | 105 → 134 | 53 → 90 | 44.7 → 36.9 |
| Borgata, piste 10 | 99 → 129 | 47 → 62 | 87.8 → 72.5 |
| Borgata, 32 bassa | 101 → 138 | 55 → 71 | 92.4 → 76.8 |
| Montgenèvre, Les Rhodos | 107 → 149 | 58 → 90 | 58.0 → 45.0 |

### Rides through the live simulation

These are full Chromium runs in the local production game, with skiers, trees, lifts, collisions and terrain streaming active. A Playwright rider selects the piste on the map and presses the normal keys. It steers around guests when the amber warning lights up. The measurements start as control passes to the rider and finish within 4 m of the foot. The two Sestriere rides and Les Rhodos finished inside the piste without falls on both builds. An early trial on the fast build hit a skier on the runout. That prompted the warning and a matching amber mark on the radar.

| Run | Peak km/h | Entering last 100 m | At finish | Time |
| --- | ---: | ---: | ---: | ---: |
| Kandahar Agnelli | 105 → 141 | 75 → 109 | 58 → 90 | 41.3 → 32.6 s |
| Sestriere 2 | 105 → 131 | 79 → 106 | 54 → 82 | 48.0 → 40.4 s |
| Les Rhodos | 107 → 144 | 78 → 117 | 59 → 89 | 59.5 → 46.9 s |

| Kandahar, 564 m down, before | Same descent after |
| --- | --- |
| ![Before, 91 km/h](overnight/kandahar-before.webp) | ![After, 134 km/h](overnight/kandahar-after.webp) |

Watch for [the crossing warning](overnight/kandahar-pass.webp). The camera comes down towards the snow, looks farther ahead and widens from 56° to 73° on this run. Wind, edge noise and fine snow grow with speed. Extra reflectors alternate down the faster pistes every 26 m.

Borgata’s longer browser runs also finished inside the piste. Piste 10 took 73.4 s with a peak of 126 km/h. 32 bassa took 79.3 s and reached 129 km/h. In a separate deliberate crash test the chair tower stopped the board at 307.2 m. Overtaking remains risky. In other attempts skiers turned across the test rider’s path on 10 and Les Rhodos. The test rider now brakes earlier when people are crossing the finish. The table records the earlier full-speed passes.

Reproduce the rides with `npm run build` followed by `node scripts/descent-playtest.mjs 25 3 388` on a machine with Chromium installed through Playwright. Set `CAPTURES` to a folder for screenshots and traces. Traffic and timing vary between runs.

The first speed pass moved the automatically sized jumps. The raked park lane now keeps its original approach resistance, with a smooth transition. Standard’s lips stay at 86, 138 and 204 m. Baby dx uses the same updated air resistance on the box and on snow. The guest skiers have separate routes and speed profiles. One-foot skating is unchanged.

The browser ride also exposed a pre-existing problem with the Standard challenge. The performance update’s compact stream of rider data left out the attempt, piste and distance. I restored those values without bringing back the full snapshot. [All three landings now register](overnight/standard-line.webp) and pay 50 each. The [replay at 141 km/h](overnight/kandahar-replay.webp) now names the piste in that frame even if you’ve already joined a different run. Old clips still open.

**Settings → Ride motion → Reduced** keeps the lens steady at speed. System reduced motion also disables the new camera bob, extra spray and haptic pulses. Board vibration can be switched off separately in supported browsers. With music off, the first-person test reached 140.67 km/h and replayed at 140.67. The browser recorded five pulses of 14–17 ms and the mixed audio peaked at 0.21 of full scale above 100 km/h. In WebGL 2 with reduced motion the lens stayed within 0.4° of 56° and no pulses were requested. These are browser checks. A physical phone and headphones still need a human pass.

## Towns

The town audit follows the riding checkpoint. Sestriere is first because the game starts there and the holiday pilot uses it. Borgata, Pragelato, Sauze d’Oulx, Jouvenceaux, Sansicario, Cesana Torinese, Claviere and Montgenèvre are waiting for the audit.

## Assets and checks

The riding checkpoint has 717 passing tests. The external TypeScript comparison has 382 existing diagnostics and no new ones. The main WebGPU checks passed on desktop and emulated touch, including chair, gondola and tram rides, skating clear, switch landings, steering, braking and walking. The two-day holiday check also passed with keyboard and touch.

No new Meshy credits used so far. Test records and the original production build are in `~/.local/share/via-lattea/handoffs/overnight-cd8d5ef/`.
