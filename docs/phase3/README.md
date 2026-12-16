# Phase 3 · Sestriere freestyle

[Handoff and roadmap](../../HANDOFF.md) · [Play](https://la-via-lattea.netlify.app/) · [Checkpoint 27](https://la-via-lattea.netlify.app/progress/#checkpoint-27)

## Departments

The four independent copies started from `45cf750`. The brief filenames are historical. The two gameplay branches used separate Claude Code sessions with the same game agent.

| Brief | Via Lattea agent | Branch | Files |
| --- | --- | --- | --- |
| [Freestyle box](claude-1.md) | Gameplay Engineer · Claude Code | `vibeforge/phase3-freestyle-box` | park-box, box-ride, park-box tests |
| [Crash replay](claude-2.md) | Replay and Rendering Engineer · Claude Code | `vibeforge/phase3-crash-replay` | board-fall, guest-fall, wipeout-effects, crash-playback and tests |
| [Line challenge](agy-1.md) | Gameplay Engineer · Claude Code | `vibeforge/phase3-line-challenges` | line-challenge and tests, stats-observer, rider-stats and stats-ui |
| [Photo mode](agy-2.md) | Game UI and Camera Engineer · Antigravity | `vibeforge/phase3-photo-mode` | replay-photo and tests, replay-ui |

Codex owns the shared gameplay and rendering hooks, recording, guest contacts, controls, map, integration tests, gallery and release. The box uses procedural geometry and the crashes use the existing equipment. No Meshy credits were used for this checkpoint.

## Gameplay contracts

- **Baby dx** uses `atlas.runs[19]`. The yellow deck measures 12 × 1.5 m, from 96 to 108 m down the piste, 9 m left of centre. The approach and deck use one height model. Guests take the main lane. Keep the wide right bypass open.
- **Box results** only settle on the snow after a successful exit. A 50-50 pays 100 and a Boardslide pays 150. The observer consumes `snap.boxResult` once per ID at its original game time. A roll-off belongs to that slide. Travel and resets clear it. Switch stance survives the slide.
- **Standard** uses the lower of two runs with that name, `atlas.runs[55]`. The gate is at 70 m. Blue, Red and Black have lips at 86, 137.5 and 204 m. The last landing ends at 239 m. Retain the 5.5 m right bypass and leave 280 m onward clear. See the [park geometry](../snowpark/README.md).
- **Line scoring** uses the same settled landings as Rider Stats. Link one positive clean result per kicker in order within one attempt. A save, miss or fall breaks the line. The result card totals the three individual awards. It pays no bonus. Ride again starts at the top. R retains the short reset.
- **Replays** use game time, including the 45-second limit. The recorder stores guest samples and impact cues independently of live journeys. Replaying, scrubbing and [saving a photo](../replay/README.md) leave scores, challenge state and the live rider untouched. Keep earlier `viaRider`, `viaSettings` and `viaStats` saves readable.
- **Skier impacts** record the fall style at age zero while the skier is still standing. For an older clip missing the first pose, playback uses the first available motion from the same guest and impact. If none was saved, a repeatable approximation preserves the live sequence of falls.

## Repeat the checks

Use a production build for browser checks. Local previews are for development. The owner playtests on Netlify.

```sh
npm test
npm run build
npm exec -- vite preview --host 127.0.0.1 --port 4268 --strictPort
```

In a second terminal run the three trips in each renderer and confirm the selected backend in the logs.

```sh
set -e
for renderer in webgpu webgl
do
  export VULKAN=1 GAME_URL="http://127.0.0.1:4268/?$renderer"
  npm run playtest
  node scripts/park-playtest.mjs
  node scripts/freestyle-playtest.mjs
done
```

The freestyle trip buys a pass from the map, rides both slides and the bypass, links Standard, compares downloaded PNGs against the selected frame, retries, hits a gate support, seeks twice and reloads the career. It pauses on the Retry card to check a long waypoint and trick message together at five touch sizes and two desktop sizes. Set `CAPTURES` to a directory outside the project to retain frames and PNGs. Browser touch emulation covers both orientations. Report any physical phone checks separately.

Before retiring any department, verify that its final commit is an ancestor of `origin/main`, its worktree is clean, the published Netlify deploy matches main, and the live game and gallery work.
