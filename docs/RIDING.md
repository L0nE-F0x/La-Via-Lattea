# Two ways down · Checkpoint 41

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Watch the runs and compare the snow](https://la-via-lattea.netlify.app/progress/#checkpoint-41)

## A first lap

Choose **Skis → Quick run**. The drop starts 82 m down Kandahar Agnelli at 16:00 with a free pass. The first pitch is steep enough to build speed without pushing. Carve across the piste, release and roll onto the opposite edge. The gold bar gives you 2.6 seconds to finish another turn. Tap the brake as you steer to tighten an arc. Hold the brake to bring the skis across the fall line and stop.

Try **Settings → Equipment → Snowboard** on that slope. Watch the different tracks behind you, then press **P** and use the side camera. Replays keep the equipment you wore at the time. **Resort** still starts in Sestriere. You can resume a saved holiday from **Plan a trip**.

| Action | Keyboard | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Choose equipment | Select on title | Tap on title | D-pad left for board, right for skis |
| Quick run or Race | Enter for Quick run or select Race | Tap either start | A or X |
| Carve or spin | A / D | Steer | Left stick |
| Tuck or push on flats | W | Forward | Right trigger |
| Check speed or stop | Tap or hold S | Pull back | Left trigger, B for full brake |
| Jump | Hold and release Space | Hold and release Jump | Hold and release A |
| Flip at takeoff | Tap W or S | Flick forward or back | Flick left stick up or down |
| Grab | Q / E | Left / Right or Indy / Melon | LB / RB |
| Retry the sprint | R, or Enter after the result | Retry or Race again | X |

**Race** times the 530 m between the two arches. The white chevrons on each pair of flags point into the opening. Each missed pair adds two seconds. Cross both arches for a valid time. Ride on after the finish or retry immediately. During a race you can also pause and leave the course to keep riding. Changing sports ends a timed attempt. Records are local to this browser and separate by sport. Each split compares with the corresponding gate of your fastest complete run.

## What informed the changes

These are design observations from published reviews and store listings checked on 18 December 2026. The percentages are snapshots. All mechanics, course layout and rendering were implemented in Via Lattea.

- **Shredders** had 94% positive English reviews on [Steam](https://store.steampowered.com/app/1874170/). [NME’s Xbox review](https://www.nme.com/reviews/shredders-review-3185454) describes how momentum, precise edging and repeat attempts let a player find a better line. Here the rider can release one edge quickly while the torso follows the force on the snow. Clean linked arcs preserve speed and the pause menu offers a fresh start at the top.
- **Lonely Mountains: Snow Riders** had 92% positive overall reviews on [Steam](https://store.steampowered.com/app/2545360/). [PC Gamer](https://www.pcgamer.com/games/sports/lonely-mountains-snow-riders-review/) highlights learning when to tuck and when to brake into tight bends. [Xbox Tavern](https://www.xboxtavern.com/lonely-mountains-snow-riders-review/) highlights the way light and tracks reveal the surface. The sprint gives those small decisions a measurable consequence. Steering into a short brake check turns you more sharply. The track, sound and plume show where the edge bit.
- **Grand Mountain Adventure 2** had 4.6 out of 5 from about 2,800 ratings on the [US App Store](https://apps.apple.com/us/app/grand-mountain-adventure-2/id6475040075). Its free exploration, equipment choices and trick chains suggested offering a short challenge alongside an open ride. In Via Lattea you can choose the same slope on either sport, use the six existing rental profiles and score through carving between jumps.

## What changed underfoot

The fixed 120 Hz simulation separates edge pressure, rotation of the body and travel direction. Skis take a tighter radius on packed snow and can double-pole across a flat runout. The board skids more freely and has a slower edge transition. On a chairlift the skier keeps both feet in the bindings. A snowboarder still pushes with the free boot until strapping in.

A scored arc needs at least 2.4 m of travel, about 11° of heading change and at least 5 m/s on a loaded edge. The second turn earns 30 points, then 45, 60 and up to 75 for each further link. Five or more clean turns can reduce the speed lost specifically to carving by up to 28%. Braking, snow resistance and air drag still apply. A jump press can catch a natural crest up to 100 ms late or queue a new jump in the last 150 ms before landing.

The comparison below starts at 72 km/h on level groomed snow with neutral equipment. It measures simulation time. Display, input device and browser latency are separate.

| Measurement | Checkpoint 40 board | Checkpoint 41 board | Checkpoint 41 skis |
| --- | ---: | ---: | ---: |
| Neutral to half edge | 83 ms | 50 ms | 42 ms |
| Full edge to half of the opposite edge | 158 ms | 75 ms | 67 ms |
| Release from full to 10% edge | 200 ms | 108 ms | 108 ms |
| Heading change in a 0.6 s turn | 19.1° | 20.7° | 25.8° |
| Same turn, brake for the first 0.2 s | 16.7° | 25.4° | 31.8° |

## Snow and visibility

A wind-shaped surface breaks up the groomer's ridges. Small facets catch the sun. Skis cut two narrow grooves, with more weight on the outside ski. A board cuts a broader line. A sideways stop throws up small ballistic fragments and a sheet of fine powder that expands, drifts and settles. The portion passing between the camera and the rider thins out. Scrubbing a replay reconstructs the preceding second of spray.

The powder uses a shared 64³ density field. High and Balanced sample five points along each billow on desktop. Performance and coarse pointers use three. WebGPU High adds light shafts using the sun's shadow map at 32% of the full width and height. Valley haze and powder also run on WebGL 2. **Ride motion → Reduced** steadies the lens, tones down spray and disables vibration. The **Vibration** switch also works independently.

The gallery uses in-game browser captures. The first divider compares the same stretch of piste around 300 m at 09:00 and 138 km/h. The second shows the front replay camera 0.69 s after applying the brake at about 99 km/h near the 165 m mark with Golden hour selected. The two inputs started within 0.4 m of each other. The silent 30 fps video combines the game's replay cameras and slows the jumps.

## Verification

A paired Chromium WebGPU High test used the full 829 m Kandahar Agnelli descent at 1280 × 720 with no screenshots during timing. The earlier build was `61c92d0`. On this machine it averaged 59 fps with a 16.7 ms median and 16.7 ms 95th percentile. Two runs with the new handling and light averaged 60 and 59 fps. The medians were 16.7 ms, with 95th percentiles of 16.8 and 16.7 ms. The final run included the wider braking spray. Both builds peaked near 145 km/h. These figures cover one browser and GPU.

Both sports completed Kandahar Agnelli, piste 2 and Les Rhodos. Keyboard skis and touch snowboard cleared all nine gates and retained the best time on retry. Tests also covered ski and board replays after changing gear, a ski lift exit, a holiday with rented skis, a controller disconnect while charging a jump, WebGL 2 and reduced motion. Touch screens and the standard controller were emulated in Chromium. Physical controller feel, haptic strength and sustained mobile GPU performance still depend on the device.

Use the following commands after installing dependencies and Chromium for Playwright. For frame measurements, run one browser at a time. The browser checks also accept `GAME_URL` and an optional `CAPTURES` directory.

```sh
npm run build
npm test
node scripts/turn-survey.mjs
PERF=1 node scripts/descent-playtest.mjs 25
SPORT=Skis node scripts/descent-playtest.mjs 25 3 388
node scripts/quick-run-playtest.mjs
WEBGL=1 node scripts/quick-run-playtest.mjs
node scripts/race-playtest.mjs
TOUCH=portrait SPORT=Snowboard node scripts/race-playtest.mjs
node scripts/gamepad-playtest.mjs
```
