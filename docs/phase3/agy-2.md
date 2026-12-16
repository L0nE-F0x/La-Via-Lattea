# Antigravity 2 · Replay photography

Use branch `vibeforge/phase3-photo-mode` in your fresh Via Lattea copy. Read `docs/phase3/README.md` for the team agreement and return checklist. Send Codex your branch and starting SHA first.

**Own** new `src/replay-photo.js`, `src/replay-photo.css`, `scripts/replay-photo.test.mjs` and the necessary edits to `src/replay-ui.js`. Keep stats and challenge UI with Antigravity 1. Codex owns the renderer, replay engine, shared CSS and stylesheet imports.

Let a player pause the existing replay, compose a shot with the existing cameras and save a clean still locally. Support keyboard and touch. Restore the camera, playhead, controls and prior play/pause state on exit, cancellation or failure. Preserve timeline dragging, Free camera gestures, portrait scrolling and Hide UI. Leave publishing and online sharing out of scope.

Agree with Codex on a renderer capture hook early. Prove the actual saved file decodes with the intended dimensions, shows the selected frame and contains no HUD, blank frame or stale pose on WebGPU and WebGL 2. Use the black jump on Standard around 222 m as a reference and Trackside for garment detail. Include a failure-path test and a touch capture. Commit and freeze for integration.
