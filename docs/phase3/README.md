# Phase 3 · Launch and integration

[Current handoff and roadmap](../../HANDOFF.md) · [Live game](https://la-via-lattea.netlify.app/) · [Checkpoint 26](https://la-via-lattea.netlify.app/progress/#checkpoint-26)

**Codex leads.** Start with delegation. Use the owner's latest playtest feedback to adjust these proposed briefs. Keep the first release small enough to prove one new freestyle feature, a linked run, a replayable fall and a downloadable picture. Online play stays deferred.

## 1 · Start four independent sessions

From the Via Lattea project root, check the common base and identify the active sessions.

```sh
git status --short --branch
git fetch origin main
git rev-parse origin/main
git worktree list
vibeforge who
```

Use four fresh VibeForge copies at the same fetched main SHA. The owner normally opens **two Claude Code** and **two Antigravity** sessions. If they are absent, give the owner the four branch names in the [dispatch table](../../HANDOFF.md#phase-3-dispatch) to open. Keep Codex in the main project. Match each CLI to its copy by directory, especially if VibeForge lists unrelated projects. The old department sessions are closed.

Send each brief once from the project root. Set the four shell variables to the current CLI names first. The commands stop on an unset name. The briefs also work as opening prompts in the four copies.

```sh
vibeforge tell "${CLAUDE_1:?set the freestyle CLI name}" - < docs/phase3/claude-1.md
vibeforge tell "${CLAUDE_2:?set the crash CLI name}" - < docs/phase3/claude-2.md
vibeforge tell "${AGY_1:?set the challenges CLI name}" - < docs/phase3/agy-1.md
vibeforge tell "${AGY_2:?set the photo CLI name}" - < docs/phase3/agy-2.md
```

Each session replies with its actual branch, starting SHA, files and proposed hooks. Record the mapping. Send one shared decision on the site, data and interfaces to all four sessions. Work can proceed on isolated geometry, fixtures and UI while the hooks are agreed.

## 2 · Shared agreement for all sessions

- Read `AGENTS.md`, the opening of `HANDOFF.md` and your brief. Work on your assigned branch and files. Flag conflicting changes before editing. A department commit is an integration candidate. Codex publishes the completed checkpoint.
- **Codex owns shared files** including `src/game.js`, `src/main.js`, `src/scenery.js`, `src/render.js`, `src/effects.js`, `src/motion.js`, `src/map.js`, `src/guide.js`, shared controls and styles, recorder wiring, integration tests, assets, gallery and handoff. Send a small proposed patch or function signature for any shared edit. Keep paid generation with Codex.
- **Reference run** — Lower Standard, Sestriere, `atlas.runs[55]`, starts at `[566.9, 667.8]`. Distances are metres from the start. Gate 70, lips at 86, 137.5 and 204, last landing ends at 239. Preserve at least 5.5 m of skier-right bypass and keep 280 m onward clear. There are two runs called Standard. Use the index.
- **New feature candidate** — Survey Baby dx, `atlas.runs[19]`, starting at `[640.2, 627.9]`, before choosing the box location. Run `node scripts/park-site.mjs 19 74` to inspect the alternate site. The old Baby dx layout is a test fixture. Keep `parkSite` pointing to Standard. Get the exact location, approach, exit, clear lane and guest route back to Codex before integration. The Standard challenge can be tested independently of the box.
- **Gameplay contracts** — Preserve scenery → snowpark → height sampling in `createGame`. Count a trick from the settled game snapshot once. Keep `vialattea:trick` out of the score accumulator. Use game time for replay markers, carry the rider's switch stance through landing and keep both boots attached to a strapped snowboard. Replaying or exporting a frame must never award points, advance a challenge or change the live rider.
- **Existing systems** — [Park geometry and events](../snowpark/README.md), [replay engine](../replay/README.md), [Sestriere camera checks](../phase1-sestriere-visual-checks.md). Replay is already wired. Keep the 45-second buffer, nine cameras, mobile timeline and HUD hide/restore. Keep existing `viaRider`, `viaSettings` and `viaStats` saves readable.
- **Return to Codex** — Run focused regressions, `npm test` and `npm run build`. Exercise your feature in the game on WebGPU High and WebGL 2 Balanced with keyboard and emulated touch. When a hook is pending, supply a fixture, local integration evidence and the outstanding check. Keep scratch captures outside the worktree. Commit, confirm a clean tree and report the branch, exact tip, test results, capture paths, outstanding issues and shared edits. Freeze the branch until Codex confirms the merge.

## 3 · Codex integration and publication

1. Review each final tip and its diff against the common base. Confirm the worktree is clean. Merge the gameplay branches first, then the two UI branches. Preserve ancestry so closure can be checked with `git merge-base --is-ancestor`. Wire each shared hook once. Verify real scene behaviour before adding another asset or feature.
2. Reproduce the existing Standard line and the new feature. Include a clean exit, a bypass, a fall and the same fall after seeking backward. Check the local image can be opened. Check a reload, a narrow phone viewport and both orientations. Compare frame times and memory with the previous build in the same scene. Report physical device coverage separately.
3. Run the automated suite below against the **merged production build**. Use a second terminal for the browser tests while the private preview is running. The owner tests on Netlify.

```sh
npm test
npm run build
npm exec -- vite preview --host 127.0.0.1 --port 4268 --strictPort
```

```sh
for renderer in webgpu webgl
do
  VULKAN=1 GAME_URL="http://127.0.0.1:4268/?$renderer" npm run playtest || break
  VULKAN=1 GAME_URL="http://127.0.0.1:4268/?$renderer" node scripts/park-playtest.mjs || break
done
```

Confirm the logs identify WebGPU and WebGL 2. Both playtests exercise desktop and emulated touch. Add tests for the new features. Capture gameplay, update the [gallery](../../GALLERY.md), `public/progress/` and [handoff](../../HANDOFF.md), then rebuild the final package.

## 4 · Publish the checkpoint

Commit on main and push `git push origin main`. Check Netlify's published production deploy is ready and its commit matches `git rev-parse HEAD`. Play the live feature and verify the [live gallery](https://la-via-lattea.netlify.app/progress/) and new images. Give the owner both links and the commit. Before recommending that any copy be discarded, verify every final SHA is in `origin/main` and every worktree is clean.
