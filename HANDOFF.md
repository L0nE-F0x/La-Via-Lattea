# Via Lattea handoff · 15 December 2026

**Resume with movement and camera feel.** [Checkpoint 5](https://github.com/L0nE-F0x/La-Via-Lattea/tree/399524dee9c79599abc687fe3d482b2b23d05fc5) (`399524d`) is the first playable baseline. The first playtest feedback is recorded below. No controls or terrain changes have been made in response yet.

[Play the latest deployment](https://la-via-lattea.netlify.app/) · [Gameplay captures and review history](https://la-via-lattea.netlify.app/progress/)

## First impressions from the player

- Walking around town felt particularly bad. It should feel natural to explore on foot.
- Snowboarding also felt clunky. Both movement modes need substantial work.
- Terrain realism was the strongest part of the build. It still has a long way to go to match the visual references.

The player did not specify a device, input method or preferred control scheme. The causes below are hypotheses to test.

## First session on the desktop

1. **Walk around Sestriere.** Approach the ticket counter, circle the ski rack and car, turn around, stop beside the seller and look around while moving. Currently A and D rotate the character, W and S move along that heading, and the view recenters after a drag. Compare this with camera-relative movement and independent look. Check for abrupt stops or snagging near obstacles.
2. **Ride Cit Roc and take Piste 1.** Try short taps, linked turns, braking to a stop, traversing and leaving the piste. Repeat on Kandahar Agnelli and take the Standard branch. Check whether automatic steering pulls the rider back toward the centerline as soon as input ends. Compare with assistance reduced. Watch for camera swings and abrupt changes of direction at junctions.
3. **Judge the feel in motion.** Repeat the same routes with keyboard and pointer, then touch. Compare input response, turn radius, stopping distance and camera stability at different frame rates. Keep the most controllable version. The existing scripted tests verify interactions and route geometry. They cannot tell whether steering feels good.

## Where to start

- `src/game.js` contains `press`, `release`, pointer input, `advance` for movement and steering, `follow` for junctions and `render` for chase camera placement. Check `src/contacts.js` for collisions and `src/routes.js` for trail geometry.
- Next, revisit terrain in `src/terrain.js` and `src/woods.js`. Continue the [Gauntlet Loop](https://github.com/robonuggets/gauntlet-loop) with independent comparisons of gameplay against the supplied art. Start with `Concept Art & Visual References/Art/01_Sestriere_First_Carve.png`. The reference folder is local and excluded from Git.
- See [README](README.md) for setup. Run `npm ci`, then `npm run dev` on a fresh machine. Audio is already generated. Run `npm test`, `npm run build` and `npm run playtest` before the next gameplay checkpoint. Pushing to `main` deploys through Netlify. Checkpoint 5 passed WebGPU and WebGL 2 browser playthroughs with emulated touch. Physical phone testing is still open.
