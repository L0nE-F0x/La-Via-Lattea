# Via Lattea · Phase 1 Visual Review: Snowpark (`vibeforge/snowpark-kickers-ramps` @ `e950e11`)

**Department:** Visual Audit  
**Reviewed Target:** `vibeforge/snowpark-kickers-ramps` commit `e950e11`  
**Corridor:** Lower Standard, Sestriere — `atlas.runs[55]`, `s = 70–280 m`  
**Evidence Inspected:**
- All 11 rendered captures in `docs/snowpark/01-gate.jpg` through `11-webgl-fallback.jpg` (`1366×768`) + pixel luminance & zoomed crops
- Sampled motion frames from `docs/snowpark/ride.mp4` (`960×540`, `365` frames, `12.4 s`, stepped clock across all 3 kickers + runout)
- Static & quantitative code audit of `src/snowpark.js`, `src/park-shape.js`, `src/park-ride.js`, `src/park-events.js`, `src/game.js` diff, and `scripts/snowpark.test.mjs` against `public/atlas.json`, `height.vl`, and `detail.vl`

**Related Spec:** [Phase 1 Sestriere Integration Visual Check Spec](phase1-sestriere-visual-checks.md)

---

## Executive Verdict

**CONDITIONAL PASS — Strong core snowcraft & layout; 1 blocking visibility bug + 1 medium sign-legibility fix + remaining lighting/camera captures required before full Phase 1 sign-off.**

What already clears the bar cleanly:
- **Seamless snow shader integration (`Observed Pass`):** `parkSnow()` (`src/snowpark.js:149-187`) directly reuses `terrain.surface` (`colorNode`, `normalNode`, `positionNode`) and layers `fwidth()`-antialiased sprayed dye lines. Morning corduroy, grain, sparkle, rider contact shadow (`terrain.focus` offset at `snowpark.js:625-631`), and shadow tint match `atlas.runs[55]` seamlessly with zero visible material seam across all 11 JPEGs and `ride.mp4`.
- **Grounded, zero-float snow geometry (`Observed Pass` on inspected views):** Kickers add continuous `fillet()`-blended height onto `ground(x, z)` and tuck outer mesh toes `-0.07 m` under the piste ribbon (`src/snowpark.js:93`, `park-shape.js:171-181`). Bypass close-ups (`08-bypass-from-above.jpg`, `09-bypass-narrowest.jpg`) and motion frames (`ride.mp4`) confirm flush snow seating, grounded scattered snow lumps (`0/78` sampled toe positions outside the piste ribbon), and zero z-fighting or shimmer.
- **Exact Phase 1 corridor, bypass & runout compliance (`Observed Pass` + Geometrically Verified):**
  - Gate at `s = 70.0 m`; Blue S `s = 81.2–110.0 m` (lip `86.0 m`, lift `0.93 m`); Red M `s = 130.9–179.5 m` (lip `137.5 m`, lift `1.25 m`); Black L `s = 196.0–238.5 m` (lip `204.0 m`, lift `1.39 m`).
  - Last landing finishes at `s = 238.5 m` (`41.5 m` before `280 m`), preserving the entire **`113.1 m` runout** (`10-runout.jpg`, `ride.mp4` end frame).
  - Minimum unobstructed snow bypass (`park.lift < 0.05 m`) on rider's right measures **`5.60 m`** at `s = 215.0 m` (and `>= 5.7 m` at the narrowest `14.8 m` piste pinchpoint near `s = 175 m`), with all signs/flags/info board tucked onto skier's left (`slim: true`). Guests visibly ski down the right bypass in `02`, `03`, `04`, `07`, `08`, and `ride.mp4`.
- **Piste edge-pole & disc clearance (`Observed Pass` + Geometrically Verified):** All 10 existing `atlas.runs[55]` edge poles (`s = 52, 104, 156, 208, 260 m`, left & right) and both route discs (`s = 52` L, `s = 208` R) sit on `park.lift = 0.000 m`. Minimum horizontal clearance to raised jump snow (`lift >= 0.05 m`) is **`1.40 m`** (`s = 156 m` L) and **`1.41 m`** (`s = 208 m` L; `1.87 m` from the shaper's shovel). Right-side bypass poles have `6.43–9.30 m` clearance.
- **Lit materials & WebGL 2 boot (`Code-Confirmed Pass` / `Observed Pass` at 09:00):** `ParkProps` uses lit `solid` (`MeshLambertMaterial`) and `ParkPrints` uses lit `MeshLambertNodeMaterial` (not unlit `MeshBasicMaterial`), and `11-webgl-fallback.jpg` confirms clean rendering on WebGL 2.

---

## Findings Ranked by Severity

### 1. [P1 · Must-Fix] Floating Banners, Signs & Flags Beyond `620 m` (`Code-Confirmed Failure`)
- **Where:** `src/snowpark.js:608, 620, 640`
- **Defect:** `update(p, t)` toggles `props.visible = distance(p, center) < 620` (`center = at(line, 137) = (460.2, 581.9)`), which hides `ParkProps` (the steel gate truss and legs, info-board steel legs, S/M/L sign posts, and all 5 flagpole shafts). However, **`ParkPrints` (`mesh(prints.geometry(), cloth, root)` at line 620) is parented directly to `root` and is never hidden.**
- **Real Resort Impact:** Several high-visibility Sestriere vantage points sit beyond `620 m` with direct sightlines back across lower Standard: **Cit Roc** chairlift crosses `620 m` mid-ascent (`398–909 m` from park center), plus **Garnel** (`650–873 m`), **Principi** (`858–908 m`), **Sises** (`799–1,252 m`), and **Sestriere–Fraiteve** (`920–3,163 m`). From any position beyond `620 m`, the `SNOWPARK SESTRIERE` banner, info board face, S/M/L signs, and 5 waving feather flags float in mid-air with zero poles or trusses.
- **Required Fix:** Parent `ParkPrints` to `props` (`mesh(prints.geometry(), cloth, props)`) — or retain a reference `printsMesh` and toggle `props.visible = printsMesh.visible = distance(p, center) < 620`. Add a regression check asserting print visibility matches prop visibility at `distance > 620 m`.

### 2. [P2 · Should-Fix] Over-Exposed / Washed-Out Info Board Panel (`Observed Defect`)
- **Where:** `src/snowpark.js:225` (`#f4f8fc` board body fill); visible in `docs/snowpark/01-gate.jpg`, `07-line-overview.jpg`, and `ride.mp4` (`frame_01–02`).
- **Defect:** The info board fills its main table card with near-pure white `#f4f8fc` (`~0.95` sRGB) on a lit `MeshLambertNodeMaterial` facing the morning sun. In `01-gate.jpg` (zoomed crop of the info board), the white panel clips to `mean RGB [251, 249, 241]`, washing out the three kicker rows (`Blue kicker / 7 m table`, `Red kicker / 10 m table`, `Black kicker / 12 m table`) at approach distance, whereas the dark navy `#162331` header and gate banner right beside it remain crisp and effortless to read.
- **Recommended Fix:** Lower the white panel albedo to matte cool slate (`#c6d2de`–`#d0dae4`) with slightly heavier row typography, or style the body in the same dark navy (`#162331` / `#1d2e40`) with high-contrast white/colored badges as the gate banner and HUD.

### 3. [P3 · Polish / Replay-Relevant] Mirrored Feather-Flag Text from Downhill & Bypass Angles (`Observed Defect`)
- **Where:** `src/snowpark.js:488-489, 610`; visible in `docs/snowpark/09-bypass-narrowest.jpg`.
- **Defect:** Each feather flag is a single `DoubleSide` quad, so from downhill, the bypass lane (`09-bypass-narrowest.jpg`), or upcoming Phase 1 replay orbit / `C3` skyline cameras, `VIA LATTEA` renders backwards (`AETTAL AIV`). *(Note: the gate banner, info board, and S/M/L signs already use a matte slate `0x344657` backing box in `board()` at `snowpark.js:388`, so they do not exhibit backwards text.)*
- **Recommended Fix:** Emit paired front/back flag quads offset by `~0.004 m` along the flag normal with mirrored `u` coordinates and identical `wave` attributes so `VIA LATTEA` reads forwards from both sides.

### 4. [P3 · Optional Polish] Geometric Spruce-Twig Landing Markers (`Observed Polish Note`)
- **Where:** `src/snowpark.js:505-528`; visible in `02-blue-air.jpg`, `04-red-air.jpg`, `06-black-air.jpg`, `09-bypass-narrowest.jpg`, and `ride.mp4`.
- **Observation:** The stacked 7-sided cone boughs (`b.line(..., radius, 0.004, 7)`) mark landing edges cleanly from the air, but up close (`09-bypass-narrowest.jpg`) and from chase height (`ride.mp4`) read slightly like miniature dark-green conical trees / traffic cones rather than cut spruce branches. Slight asymmetric lean/forked twigs or a softer muted pine value would improve realism without touching draw calls.

---

## Gate-by-Gate Audit Matrix (`docs/phase1-sestriere-visual-checks.md`)

| Gate / Check | Status | Exact Evidence |
|---|---|---|
| **Corridor bounds (`s = 70–280 m`) & `113 m` runout** | **Observed Pass** | `07-line-overview.jpg`, `10-runout.jpg`, `ride.mp4`; `s = 70.0–238.5 m`, `0` props `>= 280 m` |
| **Bypass lane (`>= 5.5 m` at `s = 175 m` pinchpoint)** | **Observed Pass** | `08-bypass-from-above.jpg`, `09-bypass-narrowest.jpg`; measured min **`5.60 m`** at `s = 215.0 m` (`>= 5.7 m` at `s = 175 m`); guests pass cleanly |
| **Snow surface match (`parkSnow` = `terrain.surface`)** | **Observed Pass (09:00 Clear)** · *Unverified at 14:30 / Golden / Dusk* | `01`–`11`, `ride.mp4`, `snowpark.js:149-187` |
| **Zero floating & zero z-fighting — Snow Kickers** | **Observed Pass (bypass/chase)** · *C2 grazing SW view Unverified* | `08`, `09`, `ride.mp4`, `snowpark.js:93` (`-0.07 m` toe tuck) |
| **Zero floating — Park Props & Prints (all ranges)** | **Code-Confirmed Failure (`> 620 m`)** | `src/snowpark.js:608, 620, 640`: `ParkPrints` stays visible after `ParkProps` hides beyond `620 m` |
| **No unlit night-glow props** | **Code-Confirmed Pass** · *Visually Unverified at Dusk/Night* | Lit `MeshLambertMaterial` (`props`) & `MeshLambertNodeMaterial` (`prints`); no Dusk/Night captures supplied |
| **Pole & sign clearance (`s = 52, 104, 156, 208, 260 m`)** | **Observed Pass** | `park.lift = 0.000 m` at all 10 poles & both discs; min toe clearance `1.40 m` (`s = 156` L) / `1.41 m` (`s = 208` L) |
| **Signage readability & craft** | **Observed Defect (P2 / P3)** | `#f4f8fc` info board clips to `[251, 249, 241]` (`01-gate.jpg`); feather flags read backwards (`AETTAL AIV`, `09-bypass-narrowest.jpg`) |
| **WebGL 2 fallback parity** | **Observed Pass (09:00 Clear)** | `11-webgl-fallback.jpg` boots & renders cleanly (`p50 = 144.0`, `p95 = 191.4`, `clip>=250: 1.23%`) |

### Fixed Camera & Lighting Matrix Coverage (`docs/phase1-sestriere-visual-checks.md §2`)

| Check | `09:00 Clear` (WebGPU) | `14:30 Live` (Worn) | `Golden hour` | `Dusk / Night` | WebGL 2 / Balanced |
|---|---|---|---|---|---|
| **C1 · Park Entry (`s = 55 m`)** | Covered (`01-gate.jpg`) | **Missing** | **Missing** | **Missing** | **Missing** |
| **C2 · Grazing SW Camber Join (`s = 175 m`, L `+7 m`, `h + 0.6 m`)** | **Missing** | **Missing** | **Missing** | **Missing** | **Missing** |
| **C3 · Hero Skyline Reference (`s = 175 m`, R `+9 m` `(437.7, 550.0)`, vFOV `40°` -> `s = 190 m`)** | **Missing** | **Missing** | **Missing** | **Missing** | **Missing** |
| **C3b · Black Kicker Hero Air (`s = 211 m`, R `+9 m` `(410.66, H+1.8, 526.17)`, vFOV `40°`, track torso `s = 222–226 m`, `0.5` charge)** | **Missing** | **Missing** | **Missing** | **Missing** | **Missing** |
| **C4 · Bypass & Width (`s = 125 m`, `h + 12 m`)** | Covered (`07`, `08`, `09`) | **Missing** | **Missing** | **Missing** | Red run-in (`11`) |
| **C5 · Runout & Exit (`s = 285 m`)** | Covered (`10-runout.jpg`) | **Missing** | **Missing** | **Missing** | **Missing** |
| **C6 · Replay + HUD Composite** | *Deferred to Replay + UI integration* | — | — | — | — |

---

## Pre-Existing Resort Baseline Issues Confirmed (Not Snowpark Regressions)

1. **`chalet #216` Mid-Flight LOD Pop (`ride.mp4` `frame_08` -> `frame_10`):** As flagged in [Phase 1 Visual Check Spec §1](phase1-sestriere-visual-checks.md), `chalet #216` on skier's left visibly pops from simplified LOD box (`frame_08`) to full textured chalet (`frame_10`) while the rider is airborne off the Black kicker (`185 m` building detail radius, Resort Audit Rank 12).
2. **WebGL 2 Highlight / Contrast Difference (`11-webgl-fallback.jpg` vs `03-red-run-in.jpg`):** Pre-existing global pipeline gap (`film()` post/tone-mapping only runs on WebGPU High, Resort Audit Rank 2) — not introduced by the snowpark.

---

## Checklist to Close Snowpark Visual Sign-Off

1. **Fix `ParkPrints` 620 m cull bug (`src/snowpark.js:620, 640`)** so banners/signs/flags hide together with their steel trusses & poles (plus unit/smoke check at `distance > 620 m`).
2. **Lower info-board background luminance (`src/snowpark.js:225`)** so the `S / M / L` table rows stay crisp and unclipped in `01-gate.jpg` and `07-line-overview.jpg`.
3. *(Recommended before replay orbit integration)* **Fix double-sided mirrored `VIA LATTEA` feather flags (`src/snowpark.js:489`)**.
4. **Capture the remaining lighting & camera gates** on `atlas.runs[55]`:
   - **`C2`** (grazing skier's-left `+7 m` snow-level check across the Red landing `+3.4°`–`+4.9°` camber at `s = 150–175 m`),
   - **`C3`** (kept at `s = 175 m`, skier's-right `+9 m` `(437.7, 550.0)`, vFOV `40°` -> `s = 190 m` as the skyline alignment reference) **+ `C3b`** (real-jump Black kicker companion at `s = 211 m`, skier's-right `+9 m` `(410.66, H + 1.8, 526.17)`, vFOV `40°`, tracking actual torso around `s = 222–226 m` with `0.5` charge — avoiding `s = 207 m` due to the `s = 208 m` route disc),
   - **`14:30 Live`**, **`Golden hour`**, and **`Dusk/Night`** captures (at least `C1` + one kicker view each, proving afternoon wear, backlit contrast, and zero night-glow on props/prints).
