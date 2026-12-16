# Claude Code 2 · Crashes and replay

Use branch `vibeforge/phase3-crash-replay` in your fresh Via Lattea copy. Read `docs/phase3/README.md` for the team agreement and return checklist. Send Codex your branch and starting SHA first.

**Own** `src/board-fall.js`, `src/guest-fall.js`, `src/wipeout-effects.js`, optional new `src/crash-playback.js` and new `scripts/crash-playback.test.mjs`. Inspect existing contact and replay code before choosing a change. Codex wires shared files.

Make a glancing collision, a direct skier impact and a tree fall read differently. Build on the existing fall styles and terrain-following slide. Keep snowboards attached. Only a skier can shed skis. Match loose gear to the guest where the current models allow it. Vary motion by speed, direction and impact while keeping a recorded fall repeatable.

Coordinate with Codex on the smallest extra recorded data needed. Verify a fall at normal speed and slow motion, seek backward twice and compare the same point in time. Look for duplicated debris, floating equipment, broken recovery and live-state changes after replay exit. Include real collision footage and the replay comparison. Commit and freeze for Codex integration.
