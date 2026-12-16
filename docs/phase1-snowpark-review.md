# Via Lattea · Phase 1 Visual Review: Snowpark (`vibeforge/snowpark-kickers-ramps` @ `16c9c03`)

**Department:** Visual Audit<br>
**Reviewed Commits:** Initial review `e950e11` -> Visual fixes **`6e19ef9`** -> Bypass threshold alignment **`16c9c03`** (park geometry unchanged)<br>
**Corridor:** Lower Standard, Sestriere — `atlas.runs[55]`, `s = 70–280 m`<br>
**Evidence Inspected (`6e19ef9` / `16c9c03`):**
- All 15 rendered captures in `docs/snowpark/01-gate.jpg` through `15-night.jpg` (`1366×768`), including **`12-camber-join.jpg` (`C2`)**, **`13-afternoon.jpg` (`14:30`)**, **`14-dusk.jpg` (`17:25`)**, and **`15-night.jpg` (`21:00`)**, plus pixel luminance stats and zoomed verification crops
- Sampled motion frames from `docs/snowpark/ride.mp4` (`960×540`, `365` frames, stepped clock across all 3 kickers + runout)
- Full code & test diffs (`e950e11..6e19ef9` and `6e19ef9..16c9c03`) across `src/snowpark.js`, `src/park-events.js`, `scripts/snowpark.test.mjs`, and `docs/snowpark/README.md`, plus quantitative geometry audit against `public/atlas.json`, `height.vl`, and `detail.vl`

**Related Spec:** [Phase 1 Sestriere Integration Visual Check Spec](phase1-sestriere-visual-checks.md)

---

## Executive Verdict

**APPROVED FOR PHASE 1 INTEGRATION (`16c9c03`) — All 4 visual findings from `e950e11` verified fixed (`6e19ef9`); bypass test tightened to `park.lift < 0.01 m` (`16c9c03`); all Snowpark-specific visual gates (`§3A`) cleared across `09:00`, `14:30`, `17:25`, and `21:00`.**

Remaining uncaptured items (`Golden hour` weather preset, `C3` / `C3b` skyline air shots, and `C6` Replay + HUD composite) stay explicitly marked `Unverified` for the integrated Phase 1 pass alongside `replay-cinematic-camera` and `rider-stats-replay-ui` — they do not block merging `snowpark-kickers-ramps`.

---

## Resolution of All `e950e11` Findings (Verified on `6e19ef9`)

| # | Original Finding (`e950e11`) | Status on `6e19ef9` | Verification Evidence |
|---|---|---|---|
| **1 (P1)** | `ParkPrints` remained visible/floating beyond `620 m` after `ParkProps` hid (`src/snowpark.js:608,620,640`) | **Verified Fixed** | `src/snowpark.js:623` now parents `ParkPrints` directly under `props` (`mesh(prints.geometry(), cloth, props)`). Regression test in `scripts/snowpark.test.mjs:118-171` verifies ancestor visibility of both `ParkProps` and `ParkPrints` at `0 m`, `2,000 m`, and `0 m` while `ParkSnow` remains visible. |
| **2 (P2)** | Over-exposed `#f4f8fc` info board body clipped in sunlight (`mean RGB [251, 249, 241]`), washing out S/M/L table rows | **Verified Fixed** | `src/snowpark.js:197, 207-212` lowers board card albedo to `#c3cfdb` and increases row typography (`700 40px` / `700 33px`). Zoomed crop of `01-gate.jpg` and `13-afternoon.jpg` confirms crisp, high-contrast legibility across all 3 table rows and footer warning. |
| **3 (P3)** | Single `DoubleSide` feather-flag quads read backwards (`AETTAL AIV`) from downhill/bypass views | **Verified Fixed** | `src/snowpark.js:317-340, 612` switches `cloth` to single-sided `FrontSide` and emits opposing front/back flag faces with inverted normals, flipped winding, mirrored `u`, and identical `wave` attributes (asserted per vertex pair in `scripts/snowpark.test.mjs:152-167`). Zoomed crop of `09-bypass-narrowest.jpg` confirms `VIA LATTEA` reads cleanly forwards from downhill with zero z-fighting. |
| **4 (P3)** | Stacked 7-sided cone spruce twigs read slightly cone-like up close | **Verified Fixed** | `src/snowpark.js:498-517` replaces cones with leaning cut spruce stems bearing 10 radially splayed sprigs (`branch()`). Verified in `09-bypass-narrowest.jpg` and close-up foreground of `12-camber-join.jpg` — reads cleanly as cut alpine branches planted in snow. |

---

## Gate-by-Gate Audit Matrix (`docs/phase1-sestriere-visual-checks.md`)

| Gate / Check | Status (`16c9c03`) | Exact Evidence |
|---|---|---|
| **Corridor bounds (`s = 70–280 m`) & `113 m` runout** | **Observed Pass** | `07-line-overview.jpg`, `10-runout.jpg`, `ride.mp4`; gate `70.0 m`, Blue `81.2–110.0 m` (lip `86.0 m`), Red `130.9–179.5 m` (lip `137.5 m`), Black `196.0–238.5 m` (lip `204.0 m`); `0` props `>= 280 m` |
| **Bypass lane (`>= 5.5 m` requirement)** | **Observed Pass** | `08-bypass-from-above.jpg`, `09-bypass-narrowest.jpg`; minimum **`~5.57 m`** (`5.569 m`) at **`s = 215.72 m`** measured to `park.lift >= 0.01 m` (`0.01 m` longitudinal scan + cross-slope bisection; enforced across `d = 0..5.5 m` in `scripts/snowpark.test.mjs` at `16c9c03`); guests pass cleanly |
| **Snow surface match (`parkSnow` = `terrain.surface`)** | **Observed Pass (`09:00`, `14:30`, `17:25`, `21:00`)** | `01`–`15`, `ride.mp4`: morning corduroy (`01`–`12`), afternoon worn ski tracks crossing directly up Blue ramp (`13-afternoon.jpg`), twilight (`14-dusk.jpg`), and moonlight (`15-night.jpg`) match `atlas.runs[55]` with zero material seam |
| **Zero floating & zero z-fighting — Terrain-Following Snow (`C2`)** | **Observed Pass** | **`12-camber-join.jpg` (`C2`)** grazing across `s = 175 m` (`14.8 m` width, `1.17 m` R-to-L cross-slope drop): continuous terrain-following snow sheet passes with a buried perimeter seam (`9,680` perimeter samples checked against rendered ribbon, **min burial `6.52 cm`**), zero gaps, zero z-fighting, continuous corduroy; `0/78` sampled snow-lump toes outside piste ribbon *(note: the `>= 0.8 m` buried foundation rule applies only to rigid structures)* |
| **Zero floating — Park Props & Prints (all ranges)** | **Verified Pass** | `ParkPrints` parented to `ParkProps` (`snowpark.js:623`); automated visibility regression check at `2,000 m` (`scripts/snowpark.test.mjs:118-150`) |
| **No unlit night-glow props (`17:25 Dusk` & `21:00 Night`)** | **Observed Pass** | **`14-dusk.jpg`** (`p50 = 119.5`, `p95 = 145.9`, `clip>=250: 0.00%`) and **`15-night.jpg`** (`p50 = 78.1`, `p95 = 93.3`, `p99 = 104.5`, `clip>=250: 0.00%`): gate banner, info board, feather flags, crash pads, and S/M/L signs dim naturally with twilight and moonlight with zero unlit full-bright cards |
| **Pole & sign clearance (`s = 52, 104, 156, 208, 260 m`)** | **Observed Pass** | `park.lift = 0.000 m` at all 10 poles & both route discs; min snow-toe clearance `1.40 m` (`s = 156` L) / `1.41 m` (`s = 208` L) |
| **Signage readability & craft** | **Observed Pass** | Crisp `#c3cfdb` info board (`01-gate.jpg`, `13-afternoon.jpg`), both-sided `VIA LATTEA` flags (`09-bypass-narrowest.jpg`), organic cut spruce branch landing markers (`09`, `12`) |
| **WebGL 2 fallback parity** | **Observed Pass (`11-webgl-fallback.jpg`)** | Archived Red run-in capture confirms clean WebGL 2 boot & rendering (`p50 = 144.0`, `p95 = 191.4`); author also reported checking `12`–`15` on WebGL 2 |

### Fixed Camera & Lighting Matrix Status (`docs/phase1-sestriere-visual-checks.md §2`)

| Check | `09:00 Clear` (WebGPU) | `14:30 Live` (Worn) | `Golden hour` Weather | `Dusk / Night` | WebGL 2 / Balanced |
|---|---|---|---|---|---|
| **C1 · Park Entry (`s = 55 m`)** | **Pass** (`01-gate.jpg`) | **Pass** (`13-afternoon.jpg`) | *Unverified* (`17:25` dusk covered in `14-dusk.jpg`) | **Pass** (`14-dusk.jpg` `17:25`) | *Author-checked (not archived)* |
| **C2 · Grazing SW Camber Join (`s = 175 m`, L `+7 m`, `h + 0.6 m`)** | **Pass** (`12-camber-join.jpg`) | *Unverified* | *Unverified* | *Unverified* | *Author-checked (not archived)* |
| **C3 · Hero Skyline Reference (`s = 175 m`, R `+9 m` `(437.7, 550.0)`, vFOV `40°` -> `s = 190 m`)** | *Pending integrated pass* | *Pending* | *Pending* | *Pending* | *Pending* |
| **C3b · Black Kicker Hero Air (`s = 211 m`, R `+9 m` `(410.66, H+1.8, 526.17)`, vFOV `40°`, rider `s = 222 m`, coast no tuck/brakes, `0.25 s` hold -> `18.9 m/s` lip / `1.95 m` height at `09:00`)** | *Reference verified in replay `97416e6` `black-kicker.jpg`; full 4-time matrix pending integrated pass* | *Pending* | *Pending* | *Pending* | *Reference in `97416e6` `black-kicker.jpg`* |
| **C4 · Bypass & Width (`s = 125 m`, `h + 12 m`)** | **Pass** (`07`, `08`, `09`) | *Unverified* | *Unverified* | **Pass** (`15-night.jpg` `21:00`) | **Pass** (Red run-in `11-webgl-fallback.jpg`) |
| **C5 · Runout & Exit (`s = 285 m`)** | **Pass** (`10-runout.jpg`) | *Unverified* | *Unverified* | *Unverified* | *Author-checked (not archived)* |
| **C6 · Replay + HUD Composite** | *Deferred to Replay + UI integration* | — | — | — | — |

---

## Pre-Existing Resort Baseline Issues Confirmed (Not Snowpark Regressions)

1. **`chalet #216` Mid-Flight LOD Pop (`ride.mp4`) & Night Blackout (`15-night.jpg`):** `chalet #216` on skier's left pops LOD mid-flight on Black kicker (Resort Audit Rank 12) and stays dark-walled at `21:00` in `15-night.jpg` (Resort Audit Rank 4, Meshy night building blackout).
2. **WebGL 2 Highlight / Contrast Difference (`11-webgl-fallback.jpg` vs `03-red-run-in.jpg`):** Pre-existing global pipeline gap (`film()` post/tone-mapping only runs on WebGPU High, Resort Audit Rank 2) — not introduced by the snowpark.

---

## Remaining Phase 1 Sign-Off Items (For Integrated Pass)

Snowpark (`16c9c03`) itself has **zero open visual blockers**. Once `snowpark-kickers-ramps`, `replay-cinematic-camera`, and `rider-stats-replay-ui` integrate on `atlas.runs[55]`, the combined Phase 1 visual sign-off will close out:
1. **`C3`** (unchanged skyline alignment reference at `s = 175 m`, vFOV `40°`; identify rider by replay position since bypass guests can wear orange) and **`C3b`** (Black kicker hero air from `s = 211 m`, skier's right `+9 m` `(410.66, H + 1.8, 526.17)`, vFOV `40°`, locked still at **rider `s = 222 m`** — verified `09:00` physics reference: coast with no tuck/brakes, **`0.25 s` hold** -> `18.9 m/s` at Black lip, `1.95 m` above snow at `222 m`, clean landing; record lip speed in other lighting states; coasting at `0.51 s` also lands clean while tucking overshoots at both holds; **start video shots only once the rider reaches `s = 204 m`** so the `s = 208 m` disc at `s = 156–188 m` never crosses the rider — confirmed on replay `97416e6` & `89a22f9`; clothing/gloves/bindings close-up verified on **`Trackside`**),
2. **`Golden hour`** weather preset capture (specifically verifying side-backlit powder spray and highlight roll-off across WebGPU High + WebGL 2),
3. **`C6`** integrated Replay + HUD composite across desktop (`1366×768`) and mobile (`844×390`, `390×844`).
