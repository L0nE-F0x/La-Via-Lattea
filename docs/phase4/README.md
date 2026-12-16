# A living resort

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Checkpoint 28 gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-28)

Open **Piste map → Village guide** or press **G**. Selecting a base on the map opens the guide at that village. The guide is also available from Pause. The meeting places, people, menus, timetables and prices are fictional.

## Two trips to try

1. At Sestriere choose **Follow a guest**. Look for Alice in yellow. Watch her walk from the bar, put her skis on, queue for Cit Roc, ride the chair and ski piste 1. She takes a break at Bar del Colle. Press Space or tap the speed button to switch between 1× and 4×. Drag on touch or move the mouse to look around. Esc or the close button leaves the camera and returns control to your rider.
2. At Montgenèvre look for Margaux in blue on her way to Prarial. Follow her down Mandarine. Then choose **Visit the square**. Walk up to the counter and use **E** or the prompt. Until you buy a day pass the game keeps €65 in your wallet.

Guests take their skis off on flat or uphill links. Pragelato has the longest walk from the upper station. In the lift queue, the countdown shows the time until the guest’s departure. At 4× it counts down four times as fast. The clock keeps running while watching a guest. After the lifts close, the camera follows the guest back to the café and then returns control to your rider. Lowering the time starts a new day under the existing wallet and pass rules. At either end of the road, the guide also offers the drive across the border. Look for the shuttle and watch the headlights as it enters the tunnels.

## Departments

Each department started in a separate VibeForge worktree based on checkpoint 27 at `3a4277f`. Each new saved agent has its own brief and skill plus `elite-game-developer`. Model names below are the launch selectors for the dedicated profiles.

| Via Lattea agent | Engine and effort | Branch and merged tip | Attached specialty | Ownership |
| --- | --- | --- | --- | --- |
| Guest Journey Engineer | Claude Code · Opus · xhigh | `vibeforge/phase4-journeys-ab8cc2` · `521d55d` | `via-lattea-journeys` | Guest itineraries, crowd, slope traffic, lift passengers and timetable |
| Village Environment Artist | Antigravity CLI · Gemini 4 Neon · xhigh | `vibeforge/phase4-villages-51375e` · `d2e9402` | `via-lattea-villages` | Site survey, architecture, signs, furniture, materials and night lighting |
| Alpine Traffic Engineer | Claude Code · Opus · high | `vibeforge/phase4-road-adcf18` · `f415316` | `via-lattea-road` | Lane simulation, traffic models, vehicle detail and lighting |
| Piste Operations Artist | Claude Code · Sonnet · high | `vibeforge/phase4-operations-2213ca` · `6f133c8` | `via-lattea-operations` | Piste survey, work schedules, snowcats and groomed swaths |

The lead owns scene integration, the village guide, counter transactions, the observer camera, shared input, test trips, captures, publishing and live verification. All new scenery is built in code. No paid assets or Meshy credits were needed.

## Integration

- The game resolves the nine outdoor counters before building the crowd’s obstacle index. A site has a centre, an approach for the player, a meeting point and solid footprints. The menu, player and guest share the same area indices as the atlas.
- The guest uses the lift’s departure and lane. The observer moves the visible scene to follow the guest without moving the player. The same camera can follow a snowcat. The observer never records itself as a rider in the replay.
- Road traffic follows the graded road in both directions. The player can steer while approaching a bend. The game guides the car back toward its own lane when another vehicle approaches.
- Choose **See the groomer** to visit the current shift or advance to **19:00**. Changing to an earlier hour starts the following day. Keep the machine’s tracks and blade clear. The night camera watches the work without placing the player in its path.
- When the clock runs through closing time, the crews at Pragelato, Sauze d’Oulx, Jouvenceaux and Montgenèvre wait for the last named guest on a shared route to reach the café. The return walk crosses the tracks at Montgenèvre. Other crews can start on schedule. At 30× a late trip can outlast the entire evening shift. The machine then stays in its bay. Jumping straight to the night shift takes guests still on a run back to the café.
- The external `window.viaLattea.state()` snapshot includes the active guest, vehicles and crews under `resort`. Rider stats use a smaller snapshot to avoid copying traffic history every frame.

## Verification

Run `npm test` and `npm run build`. With the production build served internally, set `GAME_URL` to its address with `?webgpu` or `?webgl`. Set `VULKAN=1` on the Vulkan test host. Set `CAPTURES` to an empty directory for screenshots. Use separate directories per renderer and script.

| Command | Coverage |
| --- | --- |
| `npm run playtest` | Existing resort, travel, controls and mobile trip |
| `node scripts/park-playtest.mjs` | Park riding and replay |
| `node scripts/freestyle-playtest.mjs` | Box, line challenge, crashes and photos |
| `node scripts/resort-playtest.mjs` | Village guide, counters, guest camera, traffic and grooming |
| `node scripts/guest-playtest.mjs` | A continuous sample trace from the street to the café. Defaults to Sestriere and Montgenèvre. Override with comma-separated `AREAS` indices. |

## Checkpoint 28 results

The integrated game at `4b2ad1d` passed 555 automated tests with no skips. The nine photographs in the guide and the nine gallery views are captures from the browser. The final gallery includes a new view of the tunnel after the headlight fix.

- **Guest continuity.** During integration, browser traces covered all nine bases. Each trace visited the street, queue, lift, unload, piste and café in order. The interval between recorded boarding and unloading samples contained the scheduled ride duration on every lift. The Sestriere and Montgenèvre trips also ran with the default 12× resort clock.
- **The road.** A continuous Montgenèvre to Sestriere drive covered 20.95 km and passed 76 vehicles. The smallest measured body clearance was 1.47 m. The headlights originally sampled terrain above the roof at the edge of the beam. After extending the road grade behind the lining, the route through both tunnels was repeated, including a comparison at 15,989 m from Sestriere.
- **Piste work.** Each area had a different working route at 19:00. The crew observes skiers and walkers. The spectator camera does not stop the machine. The groomed strips are visual and fade with the snow’s daily wear. The simulation uses the existing snow model for traction.
- **Playback.** The resort snapshot stays fixed while the replay shows earlier road traffic. The camera returns to the rider when playback closes. The groomers and lift passengers remain at the live clock’s position during a replay.
- **Limits.** Guests follow planned paths and can briefly overlap each other in a crowd. Advancing the hour can return a waiting guest to the café. Mobile tests use touch emulation in Chromium. Physical iOS and Android testing and a listening pass for the observer sound mix remain open. Menus, village architecture and operating schedules are artistic interpretations for the game.

All four browser trips passed on WebGPU High and WebGL 2 Balanced with keyboard and emulated touch. The final uninterrupted guest checks recorded 1,289 samples for Alice on WebGPU and 812 for Margaux on WebGL 2. Both guests reached the café. The rider retained position, wallet, pass and score. The gallery loaded all 187 images.
