# Via Lattea handoff · 18 December 2026

## Start here · Checkpoint 42

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Compare the villages](https://la-via-lattea.netlify.app/progress/#checkpoint-42) · [Field notes and rebuild](docs/VALLEYS.md) · [Coverage by town](docs/TOWN_COVERAGE.md)

Choose **Plan a trip → Streets → Jouvenceaux**, search for **Antonio** and select **Walk nearby**. The stone fountain faces the painted walls of Sant’Antonio Abate. Repeat with **Chez Nous** to see the chalet around the corner. Both searches work from a fresh trip.

The owner asked to stop after Jouvenceaux. This pass added 18 individual landmark models across Pragelato, Montgenèvre, Cesana Torinese, Sauze d’Oulx and Jouvenceaux. Sestriere and Borgata had their first passes in checkpoint 40. All nine towns now have surveyed building outlines and streets. Keep the existing save and door identifiers, access to lifts and parking, and the distinction between a guide listing and a playable room.

**For a future session** the two remaining detailed passes are Claviere and Sansicario. Claviere needs a check of the border overlap and campsite buildings. In Sansicario, distinguish the numbered addresses of the older hamlet from the businesses at Sansicario Alto. See [the starting evidence and limitations](docs/VALLEYS.md#remaining-towns). No follow-on work is scheduled.

Publish completed checkpoints to `origin/main`. Verify the production deploy matches the Git commit and check the game and gallery on the live Netlify domain before handing back.

## Riding · Checkpoint 41

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Watch both runs and compare the snow](https://la-via-lattea.netlify.app/progress/#checkpoint-41) · [Handling, graphics and verification](docs/RIDING.md)

Choose **Skis → Quick run** and alternate left and right through the late light on Kandahar Agnelli. Open **Settings → Equipment** and try the same slope on a snowboard. In **Race**, go between the flags and beat your own splits. **Resort** opens the original Sestriere start. **Plan a trip** keeps the previous holiday and its journal. The six rental profiles apply to the current sport. Existing saves still use the key `setup.board`.

## Earlier stops · Checkpoint 40

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Before and after](https://la-via-lattea.netlify.app/progress/#checkpoint-40) · [Playtest report](docs/OVERNIGHT_REPORT.md) · [Survey coverage](docs/TOWN_COVERAGE.md) · [Data and rebuild notes](docs/TOWN_SURVEY.md)

Checkpoints 38 and 39 brought mobile performance work and the installable game. Checkpoint 40 kept both, added the faster board in `1aae27f` and completed the first survey passes in Sestriere and Borgata. At that point the other seven towns had an audit and baseline pictures only.

Try **Plan a trip → Streets → Borgata → Visitazione → Walk nearby**, then use the same search for **Il Capret**. From **Piste map → Pistes** ride the longer **Kandahar Agnelli**. Tuck down the steep section and check the runout. Use **Settings → Ride motion → Reduced** for a steady field of view.

## Earlier stops · Checkpoint 37

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Latest gameplay gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-37) · [Phase 7 walkthrough](docs/phase7/README.md)

**Piste map → Chalets → La Tana della Volpe → Visit chalet** opens the menu on the terrace. Close it, back down the steps and walk right until the chalet marker reads 10 m. Look towards the stone wall to see the timber boards and their diagonal brace. See the [scan sources and rebuild instructions](docs/phase7/surfaces.md).

**Phase 7 · Building materials** covers all nine bases. Choose **Plan a trip → Streets → Sestriere → Park by Surf Shoppe** and change the time with **T**. Check the glass from the street and the timber inside the shop. See [art sources, limitations and rebuild commands](docs/phase7/materials.md).

Checkpoint 34 opens the full mapped car park. Choose **Plan a trip → Streets → Sestriere → Drive through Kandahar** to pass the kiosk with Hotel Du Col on your right. **Park by Surf Shoppe** places the car opposite the shop.

The pedestrian route connects the Kandahar shop row, Via Louset, Piazza Fraiteve and the cinema. Choose **Plan a trip → Streets → Sestriere → Park by Surf Shoppe** for the full walk. **Piste map → Places → Cinema Fraiteve → Go here** starts in front of the cinema. See [survey references and limits](docs/phase7/sestriere.md).

Checkpoint 32 added live glass, fitted gear and new boarding animations. Start a free day in Sestriere, use the map to visit Caffè Stella, then ride Baby 1 and Cit Roc. In the café walk along the wall to see the changing view and the room reflected in the glass. Try the same spot after dark.

The game has playable streets at all nine bases. Start with **Plan a trip → Streets** and choose **Drive to parking** in Claviere. Follow Via Nazionale towards the P on the radar. **Start at the bays** skips the approach. Open **Plan a trip** and choose the approach via Pragelato or Cesana. In Sestriere, steer the car freely in the central and western streets, try parking at Possetto, or walk down from the shop row to the Cit Roc ski schools. Use **H** for the itinerary, **B** for the backpack. The market and kitchens are walk-in interiors. Groceries stay in the current local holiday save.

The owner wants to pitch a playable trip planner to Vialattea. The game is independent and transactions are simulated. Keep real provider links and current weather separate from game data. Priorities include verified street and piste geometry, venue-approved information and official booking and operations integrations. Keep online play deferred. Codex coordinates integration, credits, testing and publication. Preserve the department worktrees.

## Game roadmap

The goal is a browser-playable ski holiday across all nine Via Lattea bases, from the first espresso through the last run and après-ski. The owner prioritised graphics, freestyle and replays together, then resort life and progression. Phases 1 to 4 below record releases. The later milestones and assignments are the recommended breakdown of those priorities. **Keep multiplayer and shared resort features at the end.**

| Phase | Status | Player outcome and finish line |
| --- | --- | --- |
| 1 · First Sestriere run | **Live** · checkpoint 22, `a25a288` | Ride the three Standard kickers on improved mountain terrain and snow. Watch a 45-second replay through nine cameras, see one result per trick and hear the nine-track soundtrack. The mobile replay follow-up shipped in `8b4c51b`. |
| 2 · Resort visuals and assets | **Live** · checkpoints 23–26, `688b3c2` | Improved surface maps on 26 existing assets, two Cresta rock formations, the drive to France, two larches, rider fabrics and lit villages. |
| 3 · Freestyle, crashes and photography | **Live** · checkpoint 27 | Ride the Baby dx box, link Blue, Red and Black on Standard, review a fall in slow motion and save a clean still. |
| 4 · A living resort | **Live** · checkpoint 28 | Follow a guest on foot, in line, on the lift and down to a café at each of nine bases. Visit each village’s landmark, pass cars and shuttles on the road and follow an evening grooming shift. |
| 5 · A ski holiday that carries over | **Pilot live** · checkpoint 29 | Sestriere trip planner, real provider links, model forecast, nine street maps, guided town drive, playable rentals and lesson, hotel, energy, wallet and journal. Remaining work is in the [pilot notes](docs/phase5/README.md). |
| 6 · Multiplayer | **Deferred** | Once the solo holiday works, explore a small private group riding together. Prove joining, leaving and reconnecting on one run before expanding. |
| 7 · Digital resort | **Two town surveys** · checkpoint 40 | Mountain arrivals, free driving and parking, a walk to Cit Roc, homes and apartments in Sestriere and Pragelato, groceries and picnics. Extend the playable streets and ground surveys town by town. |

### Geographic detail and commercial integrations

The nine-town street guide is the starting point. Add connected, drivable streets at the next level. For detailed neighbourhoods, verify doorways, parking, room layouts and walks to lifts with local knowledge. Treat every town as a candidate for this level of detail. Keep simulated venues and prices separate from independently verified partner data. Live resort feeds and any future booking or listing service need separate agreements. Shared resort experiences remain deferred with multiplayer.

### Graphics and asset work across phases

The [visual audit](docs/visual-audit.md) and [Meshy inventory](docs/meshy-asset-inventory.md) describe a checkpoint 21 baseline. Their numbered production passes and asset waves are separate from the game roadmap. Verify findings against current code before opening work. The four new rock and tree models used 120 credits. The remaining asset ideas belong to the backlog.

- **Freestyle follow-ups** — Checkpoint 32 adds mittens and packs. Continue checking binding contact and rider close-ups. Crashes already use the skier’s own equipment.
- **Phase 4** — village buildings, street furniture, landmarks, working snowcats and road traffic use original geometry. No credits spent. Further changes to lift carriers and terminals, snowmaking equipment, portraits and the resort dog remain optional.
- **Phase 5 candidates** — café and shop fixtures, dishes, equipment displays, hut and hotel variety. Continue checking reflections, shadows, snow contact, frame times and loading on both renderers throughout.
- The owner welcomes Meshy use and can reload credits. Codex coordinates purchases, checks the current balance and generation cost, reviews one result before a batch and records spend. Never assume a historic balance is current. Keep private inputs, receipts, credentials and raw downloads outside Git. See the [offline pipeline](README.md#rebuilding-the-character-lift-and-scenery-models). The existing ElevenLabs music pass is complete.

## Publishing every checkpoint

Commit each completed checkpoint and push it to [GitHub main](https://github.com/L0nE-F0x/La-Via-Lattea/tree/main). Netlify automatically deploys that branch. Confirm the live deploy matches the commit and verify the production links before handing it over. The owner plays exclusively on Netlify.

## Checkpoint history

Everything below is a record of the project at the time of each checkpoint. Earlier “Next” notes, spending limits, filenames and branch tips may have been superseded. Use the roadmap and integration notes above for current work.

## Checkpoint 37 · Timber, snow and stone

- The same terrace serves 19 chalets. La Tana della Volpe has a full-height, timber-clad flight against the stone wall. La Baita on Via Louset uses the longer version. The walking ramp and mapped chalet positions are unchanged.
- One 3072 × 2048 texture combines six CC0 scans. It supplies finer detail for buildings, equipment, lifts, rooms, vehicles, rock, snow and roads. New detail fades with distance. Mixed prop batches infer the finish from their vertex colours. Glass, lighting, printed artwork and effects keep separate shading. No generation credits spent.
- All 699 automated tests passed. WebGPU and WebGL 2 covered the 10 m view, walking down and up and ordering lunch. Desktop and emulated touch covered a day on the slopes. Additional checks covered the town square, three shop interiors and driving in Claviere. The [gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-37) has a draggable comparison. The two rock studies use a separate camera. Browser evidence is in `~/.local/share/via-lattea/handoffs/surfaces-d184a7b`.

## Checkpoint 36 · La Tana della Volpe

- The slope drops about 10 m below the chalet’s back corner. Mountain chalets now extend the masonry where their fixed foundations fall short. The stairs follow the ground underneath each tread. The mapped position, deck height, tables and walking surface are unchanged.
- All 695 tests passed, including a check for gaps above both terrain grids. WebGPU covered the original view across the piste. WebGL 2 covered the rear wall, walking down and back up the stairs, and lunch on the terrace. [Three views from play](https://la-via-lattea.netlify.app/progress/#checkpoint-36).

## Checkpoint 35 · Evening lights at Surf Shoppe

- Shared sawn wood, boards, stone and plaster on buildings across the resort. Ten directional panoramas for exterior glass, ground contact and light spill, selective window glow, detailed storefronts and new lighting in the towers. Live indoor window cameras remain separate. The reflections approximate the surroundings and exclude moving objects.
- Six original Meshy 7.5 jobs with 4K PBR texturing cost 210 credits. Each output passed through Blender and the material pipeline. The balance read 2,391 after this batch. All measured walls, street routes and gameplay remain in place.
- All 694 tests passed. WebGPU and WebGL 2 covered morning and dusk across all nine bases, the Sestriere walk to the cinema, holiday and resort life. Keyboard and emulated touch covered travel and shopping. The timed walk uses keyboard movement. See [13 views](https://la-via-lattea.netlify.app/progress/#checkpoint-35). Evidence is in `~/.local/share/via-lattea/handoffs/phase7-eba8af2/lead`.

## Checkpoint 34 · The roofline above Surf Shoppe

- On base `7c1b105`, added sixteen folded roof bays, two timber galleries with glazed railings, four red central bays and a full drive along Piazzale Kandahar. The 143 game spaces occupy two rows within the 6,421 m² mapped outline. The game checks car clearance and pedestrian exits in each bay. Keep the bay count, booth, sign positions, heights and roof pitch labelled as estimates. See the [visual references](docs/phase7/sestriere.md).
- The cinema side of Piazza Fraiteve has dormers. The opposite side has a raised gallery. The pedestrian route now passes below the La Baita steps on Via Louset and measures 508 m. The terrace uses a longer flight than the high mountain huts. The game infers ridges on 61 smaller buildings. Other towns and several large blocks still use earlier façades.
- All 689 automated tests passed. WebGPU High and WebGL 2 Balanced covered a drive of over 170 m past the booth, the complete walk, map, shops, holiday and resort life. Touch input used Chromium emulation for driving and menus. The timed walk used keyboard input. A WebGPU run also covered lunch and descending the terrace steps. The [nine captures](https://la-via-lattea.netlify.app/progress/#checkpoint-34) include four views using a separate camera. No Meshy jobs. Evidence is in `~/.local/share/via-lattea/handoffs/phase7-7c1b105/lead`.
- A live WebGL 2 start in Claviere exposed a texture race in `56763f8`. When the timber image arrives late, the renderer now seeds it from the identical grain image already loaded for the terrain. The delayed-image check reproduced the failure on the old build. Repeat with `SLOW_GRAIN=1 AISLE=1` on both renderers.

## Checkpoint 33 · From Surf Shoppe to Piazza Fraiteve

- On base `64f84f0`, extended Sestriere from 26 to 126 regional building footprints. Replaced the old shop slots with entrances fitted to the Kandahar and Fraiteve frontages. The game uses Piemonte BDTRE 2026 and OpenStreetMap geometry. Business listings were checked separately on 17 December. The survey has a 31 March 2026 cutoff. Keep individual thresholds, parking bays and façades marked approximate.
- New free driving covers about 2.8 km including the Via Pinerolo connection. The 22 playable Kandahar spaces sit inside the mapped lot. The pedestrian route from the rental shop to the far end of the square measures 502 m. The cinema is an exterior. Other towns still have the previous level of detail.
- All 687 automated tests passed. The car controller drove 12 sections both ways with no collisions. WebGPU High and WebGL 2 Balanced passed the map, parking, shop visits and complete walk. The holiday and resort life suites passed on both renderers. Mobile checks used emulation, with keyboard input for the walk. No new Meshy jobs. Evidence is in `~/.local/share/via-lattea/handoffs/phase7-64f84f0/lead`. [See the seven captures](https://la-via-lattea.netlify.app/progress/#checkpoint-33).

## Checkpoint 32 · The view from Caffè Stella

- On base `52fb4b4`, merged lighting `14b7f41`, garments `60bc1c3` and lifts `442241e`. Integration includes the outdoor updates while indoors, all five tow tape channels and the hardware and clothing attachments. Copies and reports stay under `~/.local/share/via-lattea/handoffs/phase7-52fb4b4`.
- Thirty private text-to-3D requests at 35 credits each used **1,050 Meshy credits**. No reference images or human likenesses were uploaded. Sources, job IDs, hashes and receipts are in `~/.local/share/via-lattea/authoring/c32`. See the README for offline regeneration. Keep the balance out of budgets for future work until checked again.
- The daylight, room and reflected views use off-axis cameras. Side bays face along the shop frontage so adjacent solid buildings do not seal the windows. Perspective follows the player. Room props use a bounded reflection ray against a simple description of the lights and glass. There is no scene-wide hardware ray tracer. High and Balanced request 4× MSAA at startup. Terrain and wood grain use up to 16× anisotropy on High.
- The four close suits and three crowd variants have 22 deformation bones with four weights per vertex. The replay test compares pickup, tension and release across 19 surface lifts. The pose tape records the body. Carrier timing during a scrub still comes from the live lift clock. Physical phones remain untested.
- The production build and 683 automated tests passed. WebGPU High and WebGL 2 Balanced passed the main, park, freestyle, resort, holiday, resort life and village driving playtests using keyboard and emulated touch. All eight room variants, Baby 1 and Cit Roc were also checked separately. See [the 15 gallery captures](https://la-via-lattea.netlify.app/progress/#checkpoint-32).

## Checkpoint 31 · Take the wheel in every village

- Eight additional local drives use 6.5 km of selected OpenStreetMap centre lines, three game bays per village, a roadside diagram and a radar marker. The [walkthrough](docs/phase7/README.md) lists roads and controls. The mountain approaches and pass remain separate guided drives. No Meshy credits used.
- The town car and pavement grid are shared. Register sign footprints before guest route planning and stream the geometry near the road. Keep the car, boots, board and forest clearances on the same layout. See `src/village-drives.js` for the fitted routes and the entry and bay coordinates. The production build exports the street lines to `town-drives.json`.
- The new playtest exercises the parking starts on keyboard and emulated touch. A separate continuous Claviere drive reached bay 2 and returned to walking. Field checks are still needed for kerb widths, signage, road access, address accuracy and actual parking sites.
- Include `~/.local/share/via-lattea/handoffs/assignment-messaging.md` in every future assignment brief. Send Viby one combined report at each merge, phase deployment or blocker. Do not wake a finished agent or reprocess an already merged tip.

## Checkpoint 30 · A weekend in the Via Lattea

- Five VibeForge branches integrated from 5bdee6d. The motor team supplied 96f0ab0, mountain approach 1356ab5, square 040a891, picnic 2723c02 and interiors 902dafd. See the [walkthrough, coverage and verification notes](docs/phase7/README.md). Original code and procedural artwork, zero Meshy credits.
- Use the SP23 road surface for feet and boards at Ciclabile bassa. Drive mode distinguishes the through road, two guided routes and the free-steering town motor. The lift queue also has an approach function. Keep the drive entry point named startMountainDrive.
- The planner still reads version 1 holiday saves. An absent food field starts with empty storage. The day visitor option lasts one day. Apartments are prepaid and hotel nights are charged at check-in.
- Priorities for field review include the locations of shop and school entrances, the steps to Cit Roc, the real garage arrangement and the lower Pattemouche hairpins. Verify touch controls on physical phones.

## Checkpoint 29 · Try a weekend in Sestriere

- The pilot merges equipment `3d7a2e2`, Via Fraiteve `73f890b` and the two walk-in venues `2504640` on the Phase 4 release `daef58e`. Original game art and open data, zero Meshy credits.
- Three, seven and fourteen-day holidays share one versioned local save. Free ride preserves it. Exercise the day transition and resume flow with `scripts/holiday-playtest.mjs` on both renderers. See [the walkthrough and limitations](docs/phase5/README.md).
- Public information and bookings open on provider sites. The in-game venue entrances, game lift clock, prices and purchases are illustrative.

## Checkpoint 28 · From the square to the slopes

[Phase 4 integration and verification](docs/phase4/README.md) covers the four departments, playtests, controls and clock. The team started in separate copies at `3a4277f`. The merged commits include journeys `521d55d`, villages `d2e9402`, road `f415316` and operations `6f133c8`.

- Nine village counters serve different local specials. The wallet reserves €65 while the player still needs a lift pass.
- Each guest keeps the same outfit and boards a reserved seat on a scheduled departure. Press **Space** or tap the speed button to switch between 1× and 4×. **Esc** returns to the rider.
- The road between Sestriere and Montgenèvre has traffic in both directions. Steering assistance helps with oncoming vehicles. Instant replay shows the recorded traffic and keeps the live state paused.
- Each base has a grooming crew. Advancing to the evening shift clears the earlier crowd. Changing to an earlier hour starts a new day.
- The build at `4b2ad1d` passed 555 tests without skips. Browser checks cover WebGPU High, WebGL 2 Balanced, keyboard and emulated touch. Physical phone testing and a human listening pass remain open.
- The [crash replay follow-up](docs/phase3/README.md) records the skier’s fall style at the instant of impact. Its two regression tests bring the total to 557.

## Checkpoint 27 · Three jumps and a photograph

[Phase 3 integration and checks](docs/phase3/README.md) · [Gameplay gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-27)

| Phase 3 department | Frozen tip in main | Responsibility |
| --- | --- | --- |
| Via Lattea Gameplay Engineer · Claude Code | `611d4d5` | [Baby dx box](docs/phase3/claude-1.md), ramp, contact, pose, exit and bypass |
| Via Lattea Replay and Rendering Engineer · Claude Code | `339e026` | [Crash replay](docs/phase3/claude-2.md), fall variety, matching gear and repeatable debris |
| Via Lattea Gameplay Engineer · Claude Code | `91bdc0f` | [Standard line](docs/phase3/agy-1.md), settled scoring, retry and career totals |
| Via Lattea Game UI and Camera Engineer · Antigravity | `1878aff` | [Photo mode](docs/phase3/agy-2.md), framing controls, local PNG and state restoration |

The departments started in independent copies at `45cf750`. All four tips are ancestors of the integrated game at `c487ac6`. See the [branch and file roster](docs/phase3/README.md#departments). The four original briefs are historical records. No new paid assets were needed.

- **Baby dx** has a 12 m deck, 9 m left of centre at 96 m. Cover 65% of it and leave over the end for a 100-point 50-50. Hold a turn for at least 4 m sideways for a 150-point Boardslide. The approach ramp starts at 87 m. The right bypass is over 25 m wide.
- **Lower Standard** links one clean settled trick from each kicker in order. The total is the sum already paid. Enter or the card button retries the run. R keeps the short reset. A fall at the padded gate offers a retry. The earlier run-in is free.
- **Replay** saves visible guest poses, original impacts, ski transforms and debris seeds. The live crowd and grooming clock stay paused. Press P and seek back before a crash. The ordinary riding plume and tracks are not reconstructed after a seek. A clip beginning partway through a burst can approximate some earlier snow.
- **Photo** opens with S in replay. Press G to toggle the grid, S to save, and Esc to return to the previous camera and playhead. The renderer waits for the selected camera to present before copying the scene.
- **Verification** covered 477 automated tests with no skips, plus the full trip, the park trip and the freestyle trip on WebGPU High and WebGL 2 Balanced. Browser checks cover keyboard and emulated touch. A physical phone and a human listen to the existing soundtrack remain open.

## Checkpoint 26 · Last light in Sauze

| Phase 2 department | Frozen tip in main | What shipped |
| --- | --- | --- |
| Claude 1 · `vibeforge/phase2-larch-forest` | `86ea40a` | Golden and bare larches, with fitted models and a follow-up fix for all four tree species in dense groves |
| Claude 2 · `vibeforge/phase2-car-detail` | `44e5400` | Moving wheels, steering, suspension and lamps, integrated with the graded pass and two tunnels |
| Antigravity 1 · `vibeforge/phase2-rider-fabrics` | `b42115c` | Rider and guest fabrics, dark clothing detail and fitting-room lighting |
| Antigravity 2 · `vibeforge/phase2-village-windows` | `187fcc5` | Selective window lighting and foundations, with the town detail hook in `src/scenery.js` |

At checkpoint 26, **406 tests passed with zero skips**. The production build, full playthrough and dedicated snowpark/replay playtest passed on WebGPU and WebGL 2, desktop and emulated touch. Netlify matched all 268 built files. Live checks included saving and restoring Céline's outfit, loading all four window masks, walking, jumping, driving both ways, riding 16 bis and decoding all 170 gallery images. Those counts are a baseline. Physical phone testing, a human listen to the soundtrack and the owner's latest playtest feedback remain open.


[Play on Netlify](https://la-via-lattea.netlify.app/) · [Five views of the village and rider](https://la-via-lattea.netlify.app/progress/#checkpoint-26)

- The rider fabric work at `b42115c` brings the fitting room, player and guests closer in colour. Check Céline in a teal puffer with graphite trousers before and after saving. The gallery uses a fixed camera on 29 bassa.
- The village work at `187fcc5` assigns a stable selection of window panes to each building. Visit Sauze d’Oulx with Live weather at 17:15 and 21:00. In Sestriere use **Map → Places → Hotel Pino** to check the doorway and return to the same spot.
- The town refreshes every 60 m. Full detail starts within 260 m and persists until the building is over 285 m away. At the first refresh from the top of Standard, house 216 is still about 254 m away. Its detailed model should appear before the park gate at 70 m.
- Run `node --test scripts/fabric-colours.test.mjs scripts/window-lighting.test.mjs` for the focused checks. If the building meshes or their UVs change, review the pane coordinates in `scripts/window_masks.py` and run `python scripts/window_masks.py` with NumPy and Pillow. The four generated PNGs ship with the game.

## Checkpoint 25 · Through the larches

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Five views above Sauze d’Oulx](https://la-via-lattea.netlify.app/progress/#checkpoint-25)

- In **Piste map → Pistes**, try 16 bis at Golden hour, 29 bis near the start and Gran Pista alta for a longer view. The gallery uses fixed cameras. The two close-ups follow individual trees beside 29 bis.
- Species vary by altitude, shelter and location throughout the resort. The existing seed still determines each trunk’s size, position and collision radius. Lighter shadows distinguish open larch crowns. Distant spruce and fir shading now accounts for the shade between branches.
- Two private Meshy jobs used **60 credits total**. Blender fits the trunks, then `scripts/larch_models.py` adds needle and twig cutouts and packs the surface maps. Rebuild both stages together using the commands in the README. The models replace one in three eligible close larches and one in five eligible spruce and fir trees use their own models.
- Each species has room for 128 close models on desktop and 64 on touch. The densest groves sampled on an 8 m grid needed up to 90 and 42 respectively. To check a change, move across the eight locations in `scripts/larches.test.mjs`. Trees that stay within close range should retain the same model. Switching to the distant silhouette beyond that range is expected.
- `src/larch-worker.js` paints the procedural trees during renderer and terrain setup. Browsers without a usable worker paint the same textures inline. Each species can lose its GLB independently and still draw. Run `node --test scripts/larches.test.mjs` to check placement, contacts, fallback paths, cutouts, shadows and model dimensions. Touch testing used browser emulation.

## Checkpoint 24 · The road to Montgenèvre

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Five driving views](https://la-via-lattea.netlify.app/progress/#checkpoint-24)

- Press **C** on foot or tap the car icon. Drive to France and return from Montgenèvre. The existing car mesh now has four separate wheel pivots, front steering, suspension travel, brake lights and low beams. The shadow under the car only darkens the road. No new car asset or generation credits were needed.
- The route still follows the smoothed atlas line. `src/road.js` fits a longitudinal profile to the approaches and grades the adjacent terrain. Its two tunnels at 15,440–17,300 m and 17,520–18,864 m are approximations for gameplay. Refit them if the atlas route changes. Driving uses `road.asphalt` for the car, beams, camera and altitude. On the mountain above, terrain, trees and skiers use `road.terrain`.
- Run `node --test scripts/road.test.mjs scripts/vehicle-detail.test.mjs` to check road grades, tunnel mouths on both terrain grids, wheel placement, lights and parking. For visual checks, drive both ways through the tunnels in daylight and check a bend after dark. The original steepest centreline section was near 17,144 m.

## Replay on phones · Follow-up to checkpoint 23

[Gallery](https://la-via-lattea.netlify.app/progress/#replay-on-phones) · [Visual checks](docs/phase1-sestriere-visual-checks.md)

On a narrow phone use **Pause → Instant replay**. Swipe across the camera names, choose Orbit, rotate the phone, then try Hide UI, Show controls and Exit. The original Phase 1 permalink still has the portrait bug. Use the main Netlify domain for the fix. The extended park playtest now checks all three phone sizes.

## Checkpoint 23 · Phase 2 begins on Cresta

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-23) · [Fixed Phase 1 build](https://6b21f674c34947ff1e4fd69d--la-via-lattea.netlify.app/)

- **Compare the ridge** — Search for Cresta in Pistes. The gallery uses a fixed external camera and a posed rider near the top of run 187. Both rock models follow the snow plane and use the existing collision circles, placement and jump clearance. The procedural mesh remains available while loading.
- **Lighting** — The 26 original private GLBs each contained a tangent normal map, base colour and a metalness/roughness map. None had a separate ambient occlusion map. The offline material pass preserves every byte of the fitted geometry and colour textures. Check the puffer in Customize rider and the rock shelves at different sun angles.
- **Budget** — Two new original text-to-3D jobs used 60 Meshy credits in total. The private phase2 folder holds the requests, IDs, source files, SHA-256 hashes, comparisons and cumulative spend log. The rest of the material work used no credits.
- **Follow-up shipped** — Vehicle wheels, larches, rider fabrics and window lighting shipped in checkpoints 24–26.

## Checkpoint 22 · Phase 1 on lower Standard

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Nine captures](https://la-via-lattea.netlify.app/progress/#checkpoint-22) · [Snowpark](docs/snowpark/README.md) · [Replay](docs/replay/README.md)

- **Start here** — Piste map → Pistes → search Snowpark → Standard · Snowpark → Ride piste. A new test exercises the first day-pass click while coming from the title map. The dialog now opens after the first frame is ready.
- **Park** — The lower of two segments named Standard is run 55. Ride left for the blue, red and black jumps, or pass on the right. The narrowest measured bypass is 5.57 m. For the black jump at 09:00, coast to the lip at about 18.9 m/s with a 0.25 s hold. Tucking can carry you past the landing.
- **Cameras and stats** — P opens replay, H hides controls, and I opens Rider Stats. The nine cameras use the recorded rider. Trackside accounts for both cloth flags and flexible piste poles. In Trick history, Watch works within the 45-second rolling recording. Session and career stats use the landing result once per jump.
- **Mountain and sound** — Check the distant ridges, groomer lines and windblown snow from Cit Roc and on Standard. Nine original ElevenLabs tracks rotate between the village, lift, ride and café. The music pass used 10,987 of 12,000 credits. Browser playback and meter checks are automated. Human listening and physical phone tests remain open.
- **Integration** — Rendering `bd10fe1`, park `9c4e457`, replay `fcf9ba7`, stats `cd1bb6d`, music `45c477e` and audit `d6b78e4`. The replay hooks are in `src/game.js`. Keep scenery, park and height sampling in that order.
- **Follow-up shipped** — Checkpoint 23 restored the surface maps from the original Meshy sources.

## Checkpoint 21 · Pick your rider

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Eleven captures](https://la-via-lattea.netlify.app/progress/#checkpoint-21) · [Branch gallery](GALLERY.md)

- **Before the first run** — Choose Customize rider. Select Man or Woman and use the arrows to try Alessio, Kenji, Lou or Céline. Mix three jacket cuts, eight colours, six trousers and eight board designs across two deck shapes. Drag to turn the preview or use the rotation buttons. Save rider stores the outfit in this browser. Closing without saving discards edits. If storage is blocked, the choice lasts until reload. Pause and choose Title screen to change again during a visit. The riders use the existing portraits and share a skeleton and handling. The gear is cosmetic. No new model purchases.
- **Kandahar Nasi bis** — Let go of tuck and brake. Hold Space for 0.75 seconds, release and immediately tap S for a backflip or W for a frontflip. On touch, centre the stick, hold Jump, release and flick back or forward. A fresh press commits to one flip per charged jump. A full turn adds 400 points. A backflip with an Indy and 180 earns 780 on a clean switch landing. A rushed landing can catch the board on the snow. Check Controls → Tricks for either input method.
- **Terrain sweep** — For each of 459 mapped runs we simulated a full jump 23% of the way down at 10 m/s in the morning, then 67% down at 14 m/s in switch in the afternoon. A tap after 75 ms produced 1,822 complete rotations, 12 short landings and two rejected requests out of 1,836 attempts. Both directions preserved the no-flip jump’s position, speed, impact and stance in every case. This uses the terrain and snow data without live obstacles or traffic.
- **On impact** — Four guest falls vary the sweep, torso, legs and bracing arm. Consecutive impacts choose different movements. Skis keep the guest’s print and leave the boots with separate impulses. Both boots of a strapped snowboarder stay attached. Falls use joint animation and approximate snow contact. Loose hats and gloves are still temporary effects. Scattered gear can pass through people and scenery.
- **Sestriere–Fraiteve** — Two rows of three seats face each other. The far passenger steps in first, turns and sits. The player and second guest settle opposite. The player’s boots stay in place during the change of pose. The player group remains three people. The tram still takes standing passengers. The boarding test covers mixed and dedicated gondolas in both directions.
- **Walking** — Some displays redraw a simulation tick twice. The second draw used to reset the gait to a standstill. On a replay in Sestriere, abrupt boot movements over 7.5 cm fell from 101 to zero. A moving camera at an emulated 144 Hz near Cit Roc recorded 18,661 guest samples including 3,112 repeated poses with no abrupt boot or trouser jumps.
- **First visit** — Startup now follows actual loading stages until the first completed graphics frame. The rider and car load in parallel with terrain. Some bystanders can still gain detail after entry. The map retries a failed download. Arrow keys, Home and End move through its list in one tab stop. Enter takes focus to the travel action. On short screens, close the selected card to return to the list. Space activates focused buttons. Old or malformed settings fall back to usable values.
- **Coverage** — 261 tests and the Vite build passed. WebGPU and WebGL 2 trips passed on desktop and emulated touch, including changing and reloading a rider on touch and landing in switch. Repeated changes covered 24 previews and saves in one browser. Separate checks covered a reload, changing rider after a piste trip, keeping the purchased pass, a failed map request and recovery, and layouts from 320 × 568 to 1536 × 864. Physical phones, sustained frame rates and real high-refresh displays remain unverified. Vite flags the shared player and rendering chunk at 678 kB before compression.
- **Gallery** — Eleven new WebPs total 1,441,560 bytes. The gondola and impact shots use an inspection camera. The impact was staged. All 141 gallery images decoded and all 106 links resolved. The title, data and gallery pages passed the WhatsApp, Facebook and Twitter social card checks.
- **Release history** — Netlify resumed publishing after the owner restored account credits. The combined changes through 19 and then 20 were confirmed on the production domain. Verify the latest main commit against the published deploy for each new checkpoint.
- **Next** — Try the new rider menu and trick timing on physical phones. Check walking towards Cit Roc on a high refresh display. Look at the remaining bystander detail changes on arrival, then review matching the scattered hat and gloves to what each guest actually wears.

## Checkpoint 20 · The sound of snow

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven captures](https://la-via-lattea.netlify.app/progress/#checkpoint-20) · [Branch gallery](GALLERY.md)

- **On the board** — Switch Music off in Settings for a run down Kandahar Nasi bis. Glide straight, set an edge, then brake across the slope. The cut, skid and snow under the board drive both the hiss and the fine spray, including in switch. Spray now starts on the raised piste surface. A jump leaves the wind in your ears, a landing has weight and a slide on your jacket muffles the scrape.
- **Around the resort** — Boots roll from heel to toe on hard snow, sink into powder and tap on wood. A loose rear boot scuffs as you push. Skiers and snowboarders passing close by follow the camera in stereo. Only one pass sounds at a time. The chair leaves the station hum behind, the cable recording no longer repeats two stray clacks between towers and the attendant occasionally calls the group forward after a scan.
- **Audio settings** — The 14 Italian and French lines have individual level trims. Music and background sounds ease back under speech. Music and Spoken dialogue have separate switches. Sound mutes everything. Captions stay on. Muting before a visit skips audio downloads. One audio context mixes the existing recordings with filtered noise. The music streams, short clips load on demand and inactive loops stop. No new audio files or controls.
- **Cost** — Estimated sample memory at 48 kHz is 5.4 MiB for the first greeting, breeze and shared noise. Loading all 20 short clips plus noise would take about 23.3 MiB. These estimates use the recording durations, channels and 32-bit samples, excluding the music stream and browser overhead. The spray keeps its existing particle pools.
- **Measurements** — A 97 s stereo recording of a WebGL 2 touch trip measured −28.5 LUFS with a −5.7 dB true peak. With music off, a glide measured −35.8 dBFS RMS, carving −29.8 and braking −28.7. The first 90 ms of a landing rose 9.5 dB above the preceding 200 ms. The first Cit Roc tower produced four knocks 86 ms apart. The muted interval reached digital silence. These are browser measurements at 48 kHz. Listening on speakers or headphones, physical phones and sustained mobile frame rates remain unverified.
- **Coverage** — On all 459 runs, 7,344 snow samples at four times of day gave stronger contact from glide to turn to stop and matching levels on both edges. Separate simulations at 30 and 144 Hz used 822 guest routes across 337 runs. All 3,288 passes at 1.5 m triggered once on the correct side. None of the 3,288 at 6 m triggered. These checks use a stationary listener and simulated audio nodes. In an isolated stereo render, a skier passing at 15 m/s and 1.2 m gave an 11.5 dB difference between ears.
- **Checks** — 239 tests and the Vite build passed. Both WebGPU and WebGL 2 trips passed on desktop and emulated touch, including saved mute and French speech with music off. Separate browser recordings covered Caffè Stella, the drive to Montgenèvre, an edge catch and recovery, toggling speech mid-line, a suspended audio context and the one-foot ramp at Cit Roc. Vite still warns about the game chunk.
- **Gallery** — Seven cropped browser views with controls hidden total 878,322 bytes. All 130 images decoded and all 95 links resolved. The social card checks passed on the title, gallery and data pages. The branch gallery links two existing captures per checkpoint from 12 through 20.
- **Release** — Before this push Netlify had skipped 17 through 19 because account credits were exceeded. The live domain served 16. Check the published commit and verify the deferred village, fall, lift and sound changes on Netlify before marking them live.
- **Next** — Review the first visit on desktop and phones, starting with the title composition in both orientations. Follow a new rider to the pass window and the first lift.

## Checkpoint 19 · Up on the wire

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven lift captures](https://la-via-lattea.netlify.app/progress/#checkpoint-19) · [Branch gallery](GALLERY.md)

- **Cit Roc and Garnel** — The view passes below the reader and swings around the group inside the piers. A continuous snow ramp follows the approach, with ski marks through the bend. Scan and exit hints leave the screen as each action expires. The skip button clears the riders on desktop. Wide and Panorama ease in before the next hall.
- **On the line** — The cable leaves the stations level and takes up the slope through the guide wheels. The Cit Roc nameplate follows the canopy, the centre post has a protective wrap and the return ropes continue round the wheels. Timber halls clear the grips on steep lines. The bench swings from the grip under acceleration and braking. Listen for four knocks at a support when riding at normal speed.
- **Passengers** — Riders glance around, set a glove on the lowered bar and lift it away before the bar opens. Skis move with the boots. The loose boot clears the bench on the way out. The board turns upright through the gondola and tram doors and stows automatically. The Pattemouche camera follows the open side of the lattice towers in both directions.
- **Coverage** — The station tests cover 124 non-carpet ends, including 86 aerial ends. A separate sweep across 126 boarding sequences, including both carriers on mixed lines, found no cuts in 26,586 views from the camera to the rider. Another 72,720 views covered ten seconds at both ends of aerial trips in Chase and Wide, with and without Panorama. These checks cover the static gate, station and rope geometry. They exclude moving people, other cabins, the carpet tunnels, nearby scenery and manual camera turns. Joint contact and seat motion are approximations.
- **Cost** — Compared with 18 at the lower end of each of the 79 lifts, the nearby station, gate and cable geometry gained 84,288 bytes at Cit Roc and at most 472,572 bytes at Nuova Nube. The number of meshes rose by at most one. These counts cover vertex and index buffers for the static lift structures, excluding textures, terrain ribbons, people and moving carriers.
- **Checks** — 223 tests and the Vite build passed. The WebGPU and WebGL 2 trips both passed on desktop and emulated touch. In the built game, keyboard and emulated touch trips from the ticket office reached the Cit Roc ramp with the rear foot loose. The first tower produced four audio events 86 ms apart and fast-forward added none. The timing was checked in the browser. Listening on speakers, physical phones and sustained frame rates remain unverified. Vite still warns about the main game chunk.
- **Gallery** — Seven cropped browser captures total 1.11 MB. All 123 gallery images decoded, all 88 links resolved and social card checks passed. The branch gallery pairs two existing WebPs per checkpoint from 12 to 19. Keep it up to date alongside the public gallery.
- **Release** — Before this push Netlify had skipped 17 and 18 because account credits were exceeded. The live game and gallery served 16. Check the published commit and verify the deferred village, falls and lift changes on Netlify before marking them live.
- **Next** — Review the first visit from the title screen to the pass window on desktop and phones. Check the composition in both orientations and how easily a new rider can find the first lift.

## Checkpoint 18 · Catching an edge

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven riding captures](https://la-via-lattea.netlify.app/progress/#checkpoint-18)

- **Kandahar Nasi bis** — Land a fast jump nearly sideways to catch an edge. On heels, the rider sits back onto one hip and braces with a glove. On toes, the knees and forearms take the weight. Both boots stay in their bindings when strapped in, including in switch. The board pivots across the slope and the rider pushes up after the slide stops. Hold S or pull back on the stick to dig in sooner. Keep holding to stay planted and release to ride away.
- **2001 and 79 alta** — A glance along a trunk or rock carries speed past it. A direct hit checks the rider. Gravity pulls the slide down the local slope and loose snow adds drag. The jacket leaves a wide bed beside the board scrape. The first-person camera follows the fall with a level horizon unless reduced motion is on. The speedometer follows the slide.
- **Standard** — A skier can release both skis from the boots. Each keeps its print, spins independently and can strike the snow on its tip, edge or binding. The skis return when the guest stands. The scattered hat and gloves are temporary props for guest impacts. Loose items respond to snow and terrain only. The falls use joint poses and approximate contact, so crowded collisions can still overlap.
- **Coverage** — Two locations per run across all 459 runs, regular in the morning and switch in the afternoon. All 5,508 simulated impacts settled before recovery. Braking shortened all 918 paired edge slides from a mean of 6.52 m to 5.06 m. In a separate sample with seven skier outfits, all 2,295 pieces settled by 2.75 s. These sweeps use the mapped terrain and snow with staged impacts, without live traffic.
- **Checks** — 213 tests passed. The WebGPU and WebGL 2 trips passed on desktop and emulated touch. In the built game, a keyboard ride into a tree on 2001 stopped and resumed under control. Separate Kandahar runs covered braking, holding, release, switch, first person and reset. A slide of 5.73 m shortened to 4.25 m on keyboard and 5.82 m to 4.31 m on touch. Browser captures also covered staged approaches to a wall, rock, tree, pedestrian, skier and snowboarder. The seven gallery images are crops with the controls hidden. Physical phones and sustained mobile performance remain unverified. Vite still flags the large game chunk.
- **Release** — Before this push, Netlify reported that account credits had been exceeded and skipped checkpoint 17. The live game and gallery still served checkpoint 16. The village drive, entrances, purchases and room exits passed again in the combined build. Verify the published commit and both galleries before counting 17 or 18 as live.
- **Next** — Once publication is verified, review the first visit from the title screen to the first ride, especially the composition on phones and the path to the pass window.

## Checkpoint 17 · First tracks in the village

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven village captures](https://la-via-lattea.netlify.app/progress/#checkpoint-17)

- **Sestriere** — Start on foot and look from the ski rack to the red car. Chase and Wide ease back near the square. Boot prints cross the approach to the ticket window. In First person, look through the side glass at the lamps and the clerk lifting a pass. The gesture runs on a loop independently of purchases. The snowbanks and tyre marks are scenery. The road and snow physics are unchanged.
- **Nine bases** — The parked car rests on all four tyres. Checks of the model against the survey surface plus piste height ranged from 28 mm into the snow to 3 mm above it across both terrain grids. Pedestrians give the ski rack and the chatting pair room. Claviere’s arrival moved 4.3 m to the village side of the covered Baby lift. Cesana’s view turns clear of the station posts. Map markers stay in place.
- **Village streets** — Try Hotel Gran Roc and Caffè Luna in Sauze d’Oulx. Steps follow the grade, with the entrance action on the snow in front. Balcony heights follow the sill. The lanterns light the snow after dark. The glass doors use illustrated views that shift as you walk past. The ticket office has a furnished space behind the glass.
- **Places** — Look for the helmets and bindings in Neve Sport, the cups under the espresso machine at Caffè Stella and the fire between the bookcases at Hotel Larice. Daylight fades across the rugs. Furniture and equipment cast soft contact shadows. Walk back to the door to leave.
- **Checks** — 194 tests passed, including approaches at all 146 doors, 25 seconds of pedestrian motion at each base, glove clearance and indoor movement. Both WebGPU and WebGL 2 trips passed on desktop and emulated touch. Separate browser checks covered the Claviere counter and drive, four uphill entrances, coffee, rest, pass purchase and exit positions. The gallery uses seven full gameplay frames with controls hidden. Physical phones and sustained mobile performance remain unverified. Vite still flags the large game chunk.
- **Next** — Make tree and guest collisions carry the rider along the slope with friction from the snow. Check board attachment, shoulder and boot contact through the slide and recovery.

## Checkpoint 16 · A half turn over Kandahar

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven riding captures](https://la-via-lattea.netlify.app/progress/#checkpoint-16)

- **Kandahar Nasi bis** — Hold Space or Jump for a full crouch. Steer at takeoff and release near the apex. The rider winds up on the edge, tucks and carries the turn into switch. The yellow nose now trails. Repeat to bring it back around. Hold the turn longer for a 360 or steer against it to slow the rotation. The board follows the same flight path in each case.
- **Grabs** — Tap Q for an Indy or E for a Melon early enough to reach the edge. The glove goes between the knees or around the thigh, the free arm balances the rider and the legs extend for contact. A late reach earns no grab bonus. A tap of Jump in the final 120 ms queues a small hop once the board has settled.
- **Landings** — The knees and snow spray respond to the speed into the slope. Turn within 34° of a half or full rotation for spin credit. Landing across the line of travel costs speed and can halve the score. A hard edge catch carries the rider downhill into a short fall. Points appear only after stable contact. Natural crests, caught edges and interrupted landings pay nothing. The leading foot follows the board even on a missed trick.
- **Coverage** — Simulated 15 inputs at two points on each of 459 runs, in opposite stances at 10 and 14 m/s. A full jump with 0.45 s of steering earned 917 half turns in 918 attempts with no falls. Holding the turn throughout a full jump gave 719 credited 360s and nine edge catches. These samples use the terrain and snow without traffic or obstacles. Browser checks covered two opposite 180s, a 360 on Marmottes, a saved skid on Standard, recovery from an edge catch and a buffered hop on 27 alta.
- **Checks** — 183 tests passed. The WebGPU and WebGL 2 trips check rotation after release and switch on keyboard and emulated touch. Checked the controls and landing message at 13 screen sizes. The gallery hides the controls and uses six tighter crops. Physical phones remain unverified. Vite still flags the large game chunk.
- **Next** — Make falls after tree and guest impacts follow the slope and snow friction. Keep the board attached and check the pose against the snow as the rider slides and gets up.

## Checkpoint 15 · Through the trees

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven gameplay captures](https://la-via-lattea.netlify.app/progress/#checkpoint-15)

- **Piste 2001** — In Chase or Wide, turn into the trees at the edge of the run. The view tucks in around trunks, rocks, walls and lift towers, holds briefly, then eases back out. The lens rises above the helmet in very tight spaces. First person stays a deliberate choice in Settings. The view follows the grade over 12 m and clears the snow between the rider and the camera.
- **Falls** — Near branches fade around the moving helmet, arms, boots and both ends of the board, including during a tumble. The canopy still casts shadows. Piste markers fade as they reach the lens. In a replay of the same turn on 2001, the largest change in camera pitch over 50 ms fell from 8.05° to 2.31° across 104 samples on the approach. The rider followed the same path through the tree impact.
- **Village** — Step outside a shop, then turn with the arrow keys or drag across the scene. A long touch drag now reaches the game in full. Awnings step with the pavement or roll up under low eaves. Checked the view around four Sestriere shopfronts, including the uphill end of Noleggio Sci.
- **Coverage** — Sampled both camera distances every 6 m along 459 runs and through full turns at 146 doors and 122 lift queues. Across 168,468 samples the sight line stayed at least 42 cm above the snow. These checks use simplified rider and obstacle shapes and omit branches, guests and overhangs. Browser captures cover fast turns, falls, rocks, towers and doorways. The gallery hides the controls and uses two tighter crops.
- **Checks** — 163 automated tests passed. Chromium trips passed on WebGPU and WebGL 2 with keyboard and emulated touch. They check Wide, First person and Chase outside a shop, including a 400 px touch drag. Physical phones remain unverified. Vite still reports the large game chunk.
- **Next** — Carry spin through takeoff and judge landings by impact speed and remaining rotation. Keep switch landings and jumping on foot working.

## Checkpoint 14 · From heel to toe

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven riding captures](https://la-via-lattea.netlify.app/progress/#checkpoint-14)

- **Linked turns** — On Kandahar Nasi bis, let the board gather speed, then hold D and ease over to A. The ankles roll the board first, the hips follow and the rider shifts weight from the leading foot towards the tail. Heel and toe turns bend the knees and move the hands differently. A half turn swaps the leading boot and the edges while steering stays relative to travel.
- **Braking** — Hold S or pull back on the stick. The edge loads as the board turns sideways, even without steering. At rest on a slope it settles across the hill. Release to slide downhill. Snow sprays from the working edge and leaves a wider mark during the stop. The contact shadow follows the edge over the raised piste and its margins.
- **Touch** — On landscape phones the station button sits beside the stick while riding or skating. Checked eight emulated viewport sizes from 540 × 320 landscape to 1024 × 768 and 390 × 844 portrait. Physical phones remain unverified.
- **Checks** — 145 automated tests passed, including both boot positions, linked turns, stops from 24 headings, switch, snow spray and track shape. Chromium trips passed on WebGPU and WebGL 2 with keyboard and emulated touch. A separate browser trip checked a regular stop on Kandahar Nasi bis, a switch stop on Marmottes and braking in powder on ex pista 7. Vite still reports the large game chunk.
- **Terrain samples** — A separate movement simulation ran four pairs of turns and stops per mapped run at two positions and two times of day. All 1,836 trials held still, and all 1,782 stops above a 4.6% grade settled across the slope on the uphill edge. These samples omit obstacles, other people and jumps. The gallery uses seven browser captures with the controls hidden, six cropped for closer views.
- **Next** — Carry angular momentum through takeoff and use impact speed and remaining rotation to distinguish a clean landing, a skid and a caught edge. Preserve switch landings and jumping on foot.

## Checkpoint 13 · One foot free

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Seven gameplay captures](https://la-via-lattea.netlify.app/progress/#checkpoint-13)

- **Cit Roc** — Ride with the front boot attached. E skips to the approach. The rider levels the deck and glides out between the skiers, who take separate lines onto the snow. The ramp follows the arrival terrain. Let go to plant the rear boot, or keep W held to skate. A and D turn the board even at rest. S brakes.
- **Bindings** — Press Space to fasten the rear boot or F to walk. Either choice can be made on the ramp and waits for a stop. At rest on a flat in regular stance, holding W releases the rear boot for a push. With both boots fastened, Space jumps and W tucks. On touch, push the stick forward to skate, pull back to brake and use Strap in or Walk. The gallery shows two cropped side views from play.
- **Other stations** — E opens the station guide near the top. At Gimont, step off and walk around the end of the return queue to La Baita. Chairs unload in both directions. Tows and carpets turn clear of the end post or arch. Enclosed cars still unload on foot. Chalmettes follows the actual chair or cabin assigned at the reader.
- **Checks** — 123 automated tests passed. They include the 110 open lift exits across both countries, the first unassisted downhill slide on firm and deep snow, boot and buckle contact, and skier spacing. Chromium trips passed on WebGPU and WebGL 2 with keyboard and emulated touch. Separate browser checks covered the platter, J-bar, drag lift, carpet and both Chalmettes departures. Physical phones remain unverified. Other guests can still cross the rider's line after the ramp. The existing large bundle warning remains.
- **Next** — Check the edge angle under braking and compare heel-side and toe-side body position through a pair of linked turns.

## Checkpoint 12 · Light, snow and piste signs

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Ten gameplay captures](https://la-via-lattea.netlify.app/progress/#checkpoint-12)

- **Piste 1.** Set weather to Live and choose Last runs with T. Look across the valley for layers of haze, cloud shadows on the slopes and warm light along the ridges. Try Dusk and Night from the same spot. The gallery includes close side views made with a capture camera.
- **Kandahar Agnelli.** Take the 829 m segment. The top sign at the first fork follows the left bend. Take the right branch to join Standard. There are 131 paired boards across the Italian and French sectors. They follow the game's mapped connections and available shoulder space. The prompt compares the two departures from the fork, so it stays consistent through a curved approach. Boards have collision footprints and a clearing around them.
- **Cit Roc.** Seven sets of ski and snowboard graphics follow guests through the line, the lift and the descent. Watch a skier turn to see the boots, shoulders and pole plants move. The rider's own deck keeps the yellow tip. All equipment uses existing models and no additional credits.
- **Snow.** Look for the raised edge of a carve, skiers' paired tracks and broken snow beside the groomed lane. Powder follows the shade and thins near the lens. The terrain height, traction model and lift schedules are unchanged.
- **Checks.** 112 automated tests passed, including board placement, lighting, gear and snow. Chromium tests cover WebGPU and WebGL 2 on desktop and emulated touch. Physical phone performance remains unverified. The existing large bundle warning remains.

## Checkpoint 11 · Lift lines, switch riding and collisions

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Eight gameplay captures](https://la-via-lattea.netlify.app/progress/#checkpoint-11) · [Share image](https://la-via-lattea.netlify.app/art/via-lattea-11.jpg)

- **Cit Roc.** Join with E. The front boot stays in its binding from the entrance through the scan and the ride. The free boot pushes beside the deck. Skiers keep both boots planted. The same rule applies at other chair and tow queues. Enclosed cabins board on foot. At a mixed terminal, a missed scan now waits for another carrier of the same type.
- **Standard.** Hold and release Space, then use A or D to spin. A 180 changes the leading foot and a 360 keeps it. Check the yellow tip and the Switch indicator. The landing preserves the board angle and the remaining skid costs speed. The board rotates around the slope normal independently of the direction of travel.
- **Piste 2001.** Glancing contact redirects the player. A direct closing speed of 4.2 m/s or more knocks the rider down for roughly two to three seconds. Trunks and rocks use rounded collision shapes. Near piste guests have moving contacts and a timed fall and recovery. The skier's blades disappear while the two released skis tumble. Gloves and the hat are temporary props. Snowboards remain attached. The simulation uses animated falls and approximates the bounce and slide. Very close branches can still enter the view.
- **Sharing.** The game, gallery and credits have static Open Graph and large image card metadata. The 1200 × 630 JPEG uses a close game camera on Kandahar Agnelli and the game's type and logo. Version the image URL again when replacing it. If the production domain moves, update the absolute URLs on all three pages.
- **Checks.** 96 automated tests passed. WebGPU and WebGL 2 passed the desktop and emulated touch trips. Separate runs staged contact with live slope traffic and trees, and checked the two half turns and the full turn on Standard. Physical devices and delivery inside a real WhatsApp conversation remain unverified.
- **Assets.** This checkpoint used existing models and no new Meshy credits. The approved allowance is spent.

## Checkpoint 10 · Through the woods and into town

[Play on Netlify](https://la-via-lattea.netlify.app/) · [13 gameplay captures](https://la-via-lattea.netlify.app/progress/#checkpoint-10)

- **Sestriere.** Tap Space or the touch Jump button on foot. Running carries momentum through takeoff. The jump also works indoors. Walk up to the Cit Roc queue and watch passengers carry skis to the platform. On the mountain, short flat sections can be coasted on momentum. Long flats and uphill links switch to walking, with a stop to change gear.
- **Villages.** Map → Places lists 146 entrances across all nine bases, including 18 in Sestriere. The brass lanterns mark playable doors. Press E to enter, walk to the counter or hearth and press F to leave. There are three shared first-person layouts with a local view captured at the door. Try Caffè Stella in Borgata, Hotel Pino in Sestriere, Sci & Tavole in Sansicario and Caffè Luna in Montgenèvre. Hut entrances are at the inner arch by the terrace. Names and services are fictional.
- **Buildings and woods.** Four modelled exteriors fit 2,219 of the 3,066 ordinary building footprints after the landmark exclusions, including 35 with centred playable doors. Their detailed versions stream within 185 m. Other buildings retain their earlier exteriors. The basement aligns to the wall behind the porch. Check the downhill foundation at the Sansicario shop. On piste 2001 above Sauze d’Oulx, look across the valley for the denser treeline. Survey masks and clearances protect trails, lift lines and doorways.
- **People.** Ten portraits including Pietro, four outerwear meshes, two boot types, two board designs and one ski share the existing motion and contact system. Three guest jacket cuts mix with seven palettes. At distance, instanced poses use a lightweight pack derived from the same files. The geometry and texture fallbacks keep travel possible during loading. The original car is the fallback for the red crossover.
- **Credits.** All 25 new Meshy jobs succeeded at 30 credits each. The 750-credit allowance is exhausted. Including Pietro, the project has used 780 credits. No further generation is covered by this approval. Keep originals, job records and credentials private. See [rebuilding the models](README.md#rebuilding-the-character-and-lift-models) and [asset terms](README.md#sources-and-reuse).

### Desktop comparison

The same WebGPU High, Clear, 1480 × 832 Cit Roc entrance at 10:00 as checkpoint 9. Each sample covers 160 advancing frames. The three samples follow 1.5 seconds of settling time. Memory is measured through Chrome DevTools after garbage collection.

| Metric | Checkpoint 9 | Checkpoint 10 |
| --- | ---: | ---: |
| Median frame interval | 16.7 ms | 16.7 ms |
| 95th percentile across samples | 16.7–16.8 ms | 16.7–16.8 ms |
| Used JavaScript heap | 53.7–54.6 MB | 59.0–59.7 MB |
| Backing storage | 184.5 MB | 204.5–205.3 MB |
| Encoded resource bodies | 16.37 MB | 25.71 MB |

The desktop measurements hit the display refresh limit. The forest placement comparison counted 58% more desktop trees and 59% more mobile trees across 11 views. The browser runs use emulated touch. Physical phones and long sessions still need review.

**Verification.** The 77 tests cover contacts, jumping, flat traffic, lift transfers, forest clearances, entrances and model bounds. The production build and desktop and touch trips passed in WebGPU and WebGL 2. Separate street-level checks covered all three interior types and included visits in Italy and France. The Blender rebuild reproduced the 25 new exports and the combined crowd pack byte for byte.

**Next review.** Try a busy queue on a physical phone, particularly the first trip following a cold load. Check the French and Italian shop names with staff before using real venues. Additional rooms, unique landmarks and interior occupants can build on the door index and the cached layouts.

## Desktop checkpoint 9 · People, lifts and Sestriere

[Play on Netlify](https://la-via-lattea.netlify.app/) · [Checkpoint 9 gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-9)

1. **People.** Walk forward from the Sestriere start and talk to Pietro in the white helmet. He has a detailed head with speech and blink shapes and a simpler version beyond 12 m. The same actor plays Luc in France. Other guests still use the procedural faces. Check the orange rider’s glove on the board, the pass at the reader and the leading boot through pickup and unloading. The new binding positions are shared across all three boards in `src/snowgear.js`. The arm and leg motion remains procedural.
2. **Lifts.** Buy a pass and ride Cit Roc at 10:00. Compare the grip on the pitched cable, rollers under the canopy and passengers on the chair. Six places are modelled, with the existing group limit of two guests plus the player. V changes the view. Stay aboard to see the approach and take the return trip from the station guide. Repeat on Sestriere – Fraiteve and Pattemouche – Anfiteatro. The return wheels rotate. Individual small rollers are static. At arrival the game still places the player on foot at the clear exit.
3. **Town.** From the piazza, face the gap between Torre Rossa and Sant’Edoardo. The comparison in the gallery uses the same spot as checkpoint 8. The windows, glazed top floor, adjacent stucco wing and ribs of the white tower are interpretations of photographs. The atlas, surveyed outlines, tower roof heights and collision edges are unchanged.

**Asset record.** One approved Meshy generation used all 30 credits for Pietro. The terminal, equipment and towers used no generation credits. Keep the private input GLB on the authoring machine. The [model rebuild instructions](README.md#rebuilding-the-character-and-lift-models) and [sources and reuse](README.md#sources-and-reuse) cover both game exports. Re-running the Blender scripts offline reproduced both files byte for byte.

**Desktop comparison.** Chromium on the same desktop GPU, WebGPU High, Clear, 1480 × 832, standing at the Cit Roc entrance at 10:00. Each preview used a fresh page, a 1.5 s settling period and three samples of 160 animation frames with the simulation advancing. Memory readings are post-GC Chrome DevTools values. Encoded resource bodies include everything fetched through that point in the trip. MB here means one million bytes.

| Metric | Checkpoint 8 | Checkpoint 9 |
| --- | ---: | ---: |
| Median frame interval | 16.7 ms | 16.7 ms |
| 95th percentile across samples | 16.7–16.8 ms | 16.7–16.8 ms |
| Used JavaScript heap | 55.0–55.5 MB | 53.7–54.6 MB |
| Backing storage | 184.6 MB | 184.5 MB |
| Encoded resource bodies | 15.41 MB | 16.37 MB |

These measurements describe the desktop queue at the display refresh limit. GPU memory, long sessions and real phone performance remain unmeasured. The browser tests use emulated touch. Check a physical phone before increasing the number of detailed portraits.

**Verification.** `npm test` passed 57 tests. The production build and both desktop and touch playthroughs passed with WebGPU and WebGL 2. The scripted trips check both directions and the panorama for all three lifts. Separate browser checks rode through both Cit Roc arrivals without skipping and verified the conversation and boarding with both new GLB requests blocked.

**Next review.** Compare the two terminals with local staff, especially the upper station, which currently reuses the lower shell. Check the board tail and seated posture from the side on steep approaches. Review the hotel wing at street level before revising any additional shops. No more Meshy spend is included in this checkpoint.

## Checkpoint 9 brief · Meshy and Blender

The next pass focuses on **human characters, lift machinery and distinctive resort architecture**. Use the player's live checkpoint 8 feedback first. They know Sestriere well and want to show the game to people who work at the resort. Match recognizable places, believable movement and equipment contact in actual gameplay. The longer-term ticketing and advertising ideas can wait.

[Play the main branch on Netlify](https://la-via-lattea.netlify.app/) · [Checkpoint images](https://la-via-lattea.netlify.app/progress/) · [Map and terrain credits](https://la-via-lattea.netlify.app/data.html)

### Original comparison plan

Use the local `Concept Art & Visual References/Art/` folder. Compare the same framing and lighting before and after each change. Start with a close-up at the Sestriere ticket office, the Cit Roc queue and loading platform, then carve toward the two towers. The folder is excluded from Git. A clean checkout still has the game and the browser captures in `public/progress/`.

1. **People.** Compare references 01, 07 and 08. Start with one rider and one nearby guest. Check faces in conversation, shoulder and hip motion, cloth folds and how gloves, boots and bindings meet. Keep the pose and contact logic in `src/people.js` working across walking, carving, carrying the board, scanning a pass, sitting and disembarking. Look at `src/portraits.js`, `src/snowgear.js` and `src/crowd.js` before replacing a mesh. Keep a guest recognizable through distance changes.
2. **Lifts.** Start with Cit Roc, then compare the Pattemouche tram and Fraiteve gondola against references 03 and 04. Model the parts visible from the queue and chair, especially the wheels, grip, hanger, seats and weathered terminal structure. Use `src/lift-hall.js`, `src/lift-stations.js` and `src/lift-carriers.js`. Match the existing moving pivots, rope path, loading clearance and passenger positions. Test both directions and the panoramic view.
3. **Architecture.** Compare references 09, 10 and 12. Use one recognizable facade near Piazza Agnelli as the first test. Retain the surveyed footprint, roof elevation, collision edges and sight lines in `src/quarter.js` and `src/piazza.js`. Use photos and survey data to check proportions. The current shop names and displays are illustrative.

### Asset workflow and checks

- Meshy access was verified with a read-only balance check. Checkpoint 8 used no generation credits. Use the local Meshy configuration for offline authoring. Keep credentials and raw generation jobs outside Git, the browser and the Netlify build. Track generation cost, asset origin and reuse terms for the resort demo.
- Blender 5.3 produced the existing Sant’Edoardo model. See `scripts/church.py`, `public/church.glb` and `src/church.js` for the first working example. Rebuild it with `blender --background --factory-startup -P scripts/church.py`. For new assets, check scale in metres, orientation, topology, pivots, material count and reduced-detail versions in Blender. Keep the Three.js runtime self-contained.
- Compare frame time, memory and download size in the same scene before scaling up to a crowd. Run `npm test`, `npm run build` and `VULKAN=1 npm run playtest` on the desktop. Set `GAME_URL` to a running preview with `?webgl` for the fallback. Checkpoint 8 passed 49 tests and both browser playthroughs with emulated touch. A physical phone still needs testing.

## Desktop checkpoint 8 · Sestriere terrain and snow

1. Open Piste map, select the 829 m Kandahar Agnelli segment and move across the graph. Compare its 227 m descent with the grade changes you remember. The gauge reports the steepest direction under the board. The graph follows the mapped piste direction.
2. Ride at 08:00 and 14:30, then traverse into powder. Follow another rider through a junction. Ride 90 tris to cross from prepared snow to powder, then check the walk from the Gimont summit to La Baita.
3. Walk toward the two hotel towers and the stone church from Cit Roc. The Piazza Agnelli footprints come from the regional database. Shop signs and window displays are scenery. The mapped buildings have exterior collision walls and the restaurant interactions use the existing terrace system.

`src/elevation.js` is the shared sampler. Rebuild the data in the order described in [README](README.md#rebuilding-the-geography). `src/snow-surface.js` drives both the contact model and the snow shader. `src/crowd.js` keeps active trajectories stable while `src/slope-traffic.js` models slope and lift journeys. Local tracks and guest history have limits. For further validation, compare winter survey points and real piste limits at junctions, check shop entrances and treelines on foot and measure a physical phone's memory use with the detail grid enabled.

## Desktop checkpoint 7 · Lift operations

Start at Sestriere, buy the day pass and choose Cit Roc. Press E at the entrance, wait for the reader and press E to scan. Hold W to speed up the wait. Try V during the ride, then E to skip. Compare the same queue at 08:00, 10:00, 14:30 and after closing using T. See the [controls and operating hours](README.md#queues-and-time-of-day).

- `src/lift-system.js` gives each departure an index shared by the gate, passengers and carrier. `src/lift-lines.js` samples the rope, places the stations and keeps starts and exits clear. `src/lift-people.js` animates the same outfit and seat through each trip. `src/gates.js` builds the lane and its moving arms.
- `src/resort.js` separates cable time from the accelerated resort clock. The game starts at 09:00. The hours and demand model are fictional. `src/daylight.js` updates the sky, shadows and lights. Clear and Golden hour are fixed lighting presets.
- In the browser tests, compare both graphics backends, check a physical phone when available, and look for hand or boot clipping on steep ramps. Distant guests use simplified geometry. The station footprints, line lengths and loading motions are procedural. Player exits still place the rider on foot at a clear spot at the destination.
- Netlify builds from `main`. [Play the game](https://la-via-lattea.netlify.app/) or [review the checkpoint captures](https://la-via-lattea.netlify.app/progress/).

## Desktop checkpoint 6 · Earlier work

Start with the two short trips in [README](README.md). The local build includes new character rigs and clothing, a slope-driven snowboard controller, camera-relative walking, lift exits at both ends, NPC conversations, terrace access, a route planner and a lighting and terrain pass. The browser captures in `public/progress/` show this pass. The deployment links point to the latest build.

- **Cit Roc.** Press F while standing at the upper station. Release the controls and check the downhill acceleration. Try linked turns, an uphill traverse and holding S across pause. For the fork, start on Kandahar Agnelli and select Standard. Route changes update the guide while the rider keeps momentum.
- **Gimont.** Take the lift up and walk to La Baita. Talk to Nina by the side table, pin the upper station, order lunch from the middle table and walk back out. Use the station guide for the return ride. The chalet labelled Baita Gimont is a separate location.
- **Testing.** Run `npm test`, `npm run build` and `npm run playtest`. The browser checks include touch emulation, the desktop trips, buying a pass for a downhill ride and returning by gondola and cable car. See the README for graphics options.
- **Next review.** Try this on a physical phone. Check edge response, clipping around chairs and tables, and camera clearance in tight spaces. Gear and lift changes are instant. Terrace layouts share geometry, pedestrians use short local paths, and walks between mapped routes can cross obstacles. Compare movement and the player silhouette against the local reference art.

## Original laptop notes · Checkpoint 5

The rest of this file records the first feedback and the original test plan for [checkpoint 5](https://github.com/L0nE-F0x/La-Via-Lattea/tree/399524dee9c79599abc687fe3d482b2b23d05fc5) (`399524d`).

[Play the latest deployment](https://la-via-lattea.netlify.app/) · [Gameplay captures and review history](https://la-via-lattea.netlify.app/progress/)

### First impressions from the player

- Walking around town felt particularly bad. It should feel natural to explore on foot.
- Snowboarding also felt clunky. Both movement modes need substantial work.
- Terrain realism was the strongest part of the build. It still has a long way to go to match the visual references.

The player did not specify a device, input method or preferred control scheme. The causes below are hypotheses to test.

### First session on the desktop

1. **Walk around Sestriere.** Approach the ticket counter, circle the ski rack and car, turn around, stop beside the seller and look around while moving. Currently A and D rotate the character, W and S move along that heading, and the view recenters after a drag. Compare this with camera-relative movement and independent look. Check for abrupt stops or snagging near obstacles.
2. **Ride Cit Roc and take Piste 1.** Try short taps, linked turns, braking to a stop, traversing and leaving the piste. Repeat on Kandahar Agnelli and take the Standard branch. Check whether automatic steering pulls the rider back toward the centerline as soon as input ends. Compare with assistance reduced. Watch for camera swings and abrupt changes of direction at junctions.
3. **Judge the feel in motion.** Repeat the same routes with keyboard and pointer, then touch. Compare input response, turn radius, stopping distance and camera stability at different frame rates. Keep the most controllable version. The existing scripted tests verify interactions and route geometry. They cannot tell whether steering feels good.

### Where to start

- `src/game.js` contains `press`, `release`, pointer input, `advance` for movement and steering, `follow` for junctions and `render` for chase camera placement. Check `src/contacts.js` for collisions and `src/routes.js` for trail geometry.
- Next, revisit terrain in `src/terrain.js` and `src/woods.js`. Continue the [Gauntlet Loop](https://github.com/robonuggets/gauntlet-loop) with independent comparisons of gameplay against the supplied art. Start with `Concept Art & Visual References/Art/01_Sestriere_First_Carve.png`. The reference folder is local and excluded from Git.
- See [README](README.md) for setup. Run `npm ci`, then `npm run dev` on a fresh machine. Audio is already generated. Run `npm test`, `npm run build` and `npm run playtest` before the next gameplay checkpoint. Pushing to `main` deploys through Netlify. Checkpoint 5 passed WebGPU and WebGL 2 browser playthroughs with emulated touch. Physical phone testing is still open.
