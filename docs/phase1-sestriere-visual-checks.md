# Via Lattea · Phase 1 Sestriere Integration Visual Check Spec (`atlas.runs[55]`)

**Department:** Visual Audit<br>
**Integration Corridor:** Lower Standard, Sestriere — `atlas.runs[55]` (`diff = 2`, red, total length `393.1 m`)<br>
**Origin:** `s = 0 m` at `(566.9, 667.8)` (`2,109.4 m` elev), measured downhill along the segment<br>
**Active Zone:** **`s = 70–280 m`**, from `(512.3, 624.0)` to `(353.0, 487.3)` (`210 m` length, `49.5 m` vertical drop)<br>
**Bypass & Runout:** Clear unobstructed bypass lane alongside all park features + final **`113.1 m`** (`s = 280–393.1 m`) preserved as clean runout into `runs[48]` (`Link`, `s = 391.2 m`)<br>
**Integration review** — Rechecked the released Phase 1 tree (`a25a288`) and the phone fix following `953169c`. The original camera plan and recommendations are preserved below.<br>
**Related Docs:** [Resort-Wide Visual Audit](visual-audit.md) · [Meshy Asset Inventory & Acquisition Priority Plan](meshy-asset-inventory.md) · [Phase 1 Snowpark Review (`16c9c03` — Approved)](phase1-snowpark-review.md)

---

## Integrated replay review · 16 December 2026

The first release left Hide UI and Exit outside the viewport at 320 and 390 pixels wide. The updated replay keeps them beside the replay badge, lets the camera strip scroll separately and brings the selected camera back into view after rotation. In landscape the timeline now sits beside the clock. The score appears under the telemetry so it leaves the board visible. [Replay pictures](https://la-via-lattea.netlify.app/progress/#replay-on-phones).

**Method.** Each run used the integrated game, the same steering inputs, and a 30-tick jump press (0.25 s) on Black. No tuck or braking. The inspection harness stepped the game's 120 Hz simulation, recorded every fifth tick and sought the real replay by distance. C1 through C5 use test-only camera positions. C3 aims at the centreline at 190 m. C3b follows the recorded rider's torso at 222 m. Both cameras use a 40° vertical field of view. C6 uses the shipping Orbit camera and replay controls.

| Lighting | Speed at Black lip | Recorded air at 222 m | Landing on both renderers |
| --- | ---: | ---: | --- |
| 09:00 Clear | 19.16 m/s | 2.13 m | Clean |
| 14:30 Live | 17.48 m/s | 1.32 m | Clean |
| Golden hour preset | 17.65 m/s | 1.40 m | Clean |
| 19:15 Live | 17.98 m/s | 1.58 m | Clean |

The coasting line through the first two jumps gave a slightly faster morning approach than the earlier 18.9 m/s example. C3 and C3b kept both towers in frame on WebGPU High and WebGL 2 Balanced. The rider sits lower against the mountains in the slower afternoon shots. The minimum sampled Orbit sightline clearance was 1.04 m over the 210–250 m section, measured every 0.5 m at 81 points per sightline.

**Screen coverage.** The C6 run covered 1366×768, 1536×864, 844×390, 390×844 and 320×568. The regular HUD stayed hidden during replay. All eight renderer and light combinations were checked for clipped actions, clean view, control restoration and the stats dialog. Screens used Chromium with touch emulation. Physical phone performance remains unverified. Run `VULKAN=1 node scripts/park-playtest.mjs` after a build to repeat the mobile controls regression test.

## 1. Exact Corridor Geometry & Site Constraints (Verified on `atlas.json`, `height.vl`, `detail.vl`, `cover.vl`)

| Station `s` | World `(x, z)` | Elevation | Groomed Width | Downhill Grade | Cross-Slope Camber (`L -> R`) | Cover (`L15/C/R15`) | Clearance to `Baby 1/2` Lift | Notes |
|---:|---|---:|---:|---:|---:|---|---:|---|
| `0 m` | `(566.9, 667.8)` | `2,109.4 m` | `28.2 m` | `17.6°` | `-1.4°` | Open (`3/3/3`) | `78.8 m` | Segment start; game yaw `231°` (geo `309° NW`) |
| **`70 m`** | **`(512.3, 624.0)`** | **`2,088.6 m`** | **`22.4 m`** | **`16.7°`** | **`+3.4°`** | Open (`3/3/3`) | `71.5 m` | **Phase 1 park entry** |
| `105 m` | `(485.0, 602.1)` | `2,078.7 m` | `18.7 m` | `14.5°` | `+1.2°` | Open (`3/3/3`) | `67.9 m` | Edge poles at `s = 104 m` (`±9.4 m`) |
| `140 m` | `(457.9, 579.9)` | `2,070.0 m` | `15.8 m` | `14.3°` | `+1.9°` | Open (`3/3/3`) | `63.9 m` | Narrowing begins; edge poles at `s = 156 m` |
| **`175 m`** | **`(431.7, 556.7)`** | **`2,060.1 m`** | **`14.8 m`** | **`16.0°`** | **`+4.9°`** | Open (`3/3/3`) | `58.6 m` | **Narrowest pinchpoint (`14.8 m`) & peak camber (`+4.9°` at `s=175`, `+4.2°` at `s=180`)** |
| `210 m` | `(405.5, 533.6)` | `2,051.8 m` | `16.0 m` | `10.6°` | `+0.4°` | Open (`3/3/3`) | `53.3 m` | Grade eases cleanly; edge poles + disc at `s = 208 m` |
| `245 m` | `(379.2, 510.4)` | `2,045.3 m` | `16.8 m` | `10.0°` | `+0.2°` | Open (`3/3/3`) | `48.0 m` | Ideal flat-camber medium feature / rail landing |
| **`280 m`** | **`(353.0, 487.3)`** | **`2,039.0 m`** | **`17.2 m`** | **`10.2°`** | **`+0.2°`** | Open (`3/3/3`) | `42.8 m` | **Phase 1 park exit**; `Baby dx` `23.1 m` away; poles at `s = 260 m` |
| `340 m` | `(306.9, 448.8)` | `2,031.1 m` | `11.9 m` | `3.9°` | `+0.3°` | `0/3/3` | `35.4 m` | Flat runout deceleration zone |
| `393.1 m` | `(266.1, 414.8)` | `2,026.4 m` | `8.8 m` | `7.3°` | `+1.5°` | `3/3/3` | `30.5 m` | Segment end (`runs[48]` link at `s = 391.2 m`); `207 m` from Sestriere base |

### Key Site Hazards & Sightlines for Integration Teams

*(Coordinate convention from `src/elevation.js:1` & `src/routes.js:3`: `+x` East, `+z` South, `+y` Up; `bearing = atan2(dx, dz)` so game yaw `229°` at `s = 175 m` is **geographic `311° NW`**. In Y-up right-handed coordinates, skier's **right** is `F × U = (+0.662, -0.750)` [geo `41° NE`] and skier's **left** is `U × F = (-0.662, +0.750)` [geo `221° SW`].)*

1. **Pinchpoint & Cross-Slope Hazard (`s = 140–190 m`):** Groomed width drops to **`14.8 m`** at `s = 175–180 m` with a **`+4.9°` (`s = 175 m`) / `+4.2°` (`s = 180 m`) cross-slope** (skier's right / NE edge is ~`0.6–0.7 m` higher than skier's left / SW edge across a `7.5 m` half-span). Rigid structures (rails, boxes, rigid bases) placed across the cross-slope need deep downhill foundation skirts (`>= 0.8 m` below snow) to prevent floating edges on the low (skier's left) side; terrain-following snow features pass with a continuous buried perimeter seam below the rendered piste ribbon and zero gaps or z-fighting. All features must preserve at least **`>= 5.5 m`** of clear groomed bypass width (measured to `park.lift >= 0.01 m`).
2. **Existing Piste Edge Poles & Discs (`src/scenery.js:295-311`):** Procedural poles spawn every `52 m` on both edges (`s = 52, 104, 156, 208, 260, 312, 364 m`), with route discs at `s = 52, 208, 364 m`. Features, bypass lines, and replay camera rails must either stay clear of or explicitly mask overlapping edge poles.
3. **Hero Sestriere Skyline Framing (Skier's Left of Downhill `311° NW`):** From `s = 175 m` riding `311° NW` (game yaw `229°`), all three Sestriere landmarks sit downhill and to **skier's left** (WNW/W): **Cit Roc lower canopy** (`363 m`, `147 m` left, game yaw `252°` / geo `288° WNW`, `-5.4°` pitch), **Torre Rossa** (`519 m`, `255 m` left, game yaw `258°` / geo `282° WNW`, `+1.0°` pitch), and **Torre Bianca** (`687 m`, `383 m` left, game yaw `262°` / geo `278° W`, `+0.8°` pitch), over open snow (`cover = 3` throughout `±15 m`).
4. **Known Local Visual Defects Visible Inside This Corridor (From Resort Audit):**
   - **Chalet `#216` (`chalet.glb` at `(291, 522)`, `145 m` from `s = 175 m`, `67 m` to skier's left):** Sits right inside the `185 m` building detail radius — susceptible to the **41 m worst-case LOD pop** (`scenery.js:210`), **8 cm basement z-fight** (`lodges.js:341-342`), **8.0% opposed normals**, and **nighttime window blackout** (`facades.js:28`).
   - **Afternoon / Golden-Hour Side-Backlighting:** `Golden hour` sun sits at `(-0.77, 0.154, 0.38)` (game yaw `296°` / geo `244° WSW`, `8.9°` elev) — just `37°` off the `C3` skyline sightline (`281° WNW`), directly exposing **unlit `MeshBasicMaterial` powder mist** (`powder.js:67`) and **non-tone-mapped WebGL 2 / Balanced highlights** (`render.js:108`).
   - **Adjacent Lift Cables & Snow-Muffin Rocks:** `Baby 1/2` platter pylons sit `43–71 m` to **skier's right** (NE); procedural "snow-muffin" boulders outside the `piste` mask remain visible along the flanks.

---

## 2. Fixed Phase 1 Inspection Cameras (Repeatable Before/After Sheet)

Every Phase 1 integration review captures these **locked cameras** (`C1–C6`, plus the Black kicker real-jump companion `C3b`) across **4 lighting states** (`09:00 Clear`, `14:30 Live` worn snow, `Golden hour`, and `Dusk/Night`) on both **WebGPU High** and **WebGL 2 / Balanced**:

| Cam ID | Placement | Aim Target | What It Proves |
|---|---|---|---|
| **C1 · Park Entry** | `s = 55 m`, `h + 2.2 m` | Downhill along `s = 70 -> 140 m` | Approach readability, clear visual split between park line and bypass lane, zero overlapping edge poles at `s = 104 m`. |
| **C2 · Camber & Skirt Join** | `s = 175 m`, **skier's left** `+7 m` (`(427.1, 562.0)`, low-camber SW side), `h + 0.6 m` (grazing snow level) | Inward across centerline `s = 175 m` (game yaw `139°` / geo `41° NE`) | Zero floating snow lip over `+4.9°` (`s=175`) / `+4.2°` (`s=180`) cross-slope (`<= 0.05 m` gap), zero coplanar z-fighting where feature meets raised piste ribbon (`pisteThickness`), snow-shader material match. |
| **C3 · Hero Skyline Reference** | `s = 175 m`, **skier's right** `+9 m` (`(437.7, 550.0)`, NE side), `h + 1.8 m`, **vFOV `40°`** | Across centerline at `s = 190 m` (`17.5 m` away, game yaw `259.5°` / geo `280.5° WNW`); **identify rider by replay position** (nearby bypass guests can also wear orange) | Locked skyline-alignment reference (unchanged): frames centerline `s = 190 m` directly in front of **Torre Rossa** (game yaw `258.9°`, `<0.6°` offset), **Torre Bianca** (`263.1°`), and **Cit Roc** (`253.7°`) within one `9.4°` skyline span. |
| **C3b · Black Kicker Hero Air** | `s = 211 m`, **skier's right** `+9 m` (`(410.66, H + 1.8, 526.17)`, `H = 2,051.73 m`), **vFOV `40°`** | Lock still to airborne rider torso at **`s = 222 m`** (`15.9 m` away, game yaw `274.9°` / geo `265.1° W`). **Verified `09:00` physics reference:** coast with no tuck or brakes, **`0.25 s` hold** -> **`18.9 m/s`** at Black lip, **`1.95 m` above snow at `s = 222 m`**, clean landing (record lip speed in other lighting states; coasting at `0.51 s` also lands clean, while tucking overshoots at both holds). **Video note:** start the fixed-`211 m` shot **only once the rider reaches `s = 204 m`** (the `s = 208 m` route disc crosses the rider earlier at `s = 156–188 m`). | Real-jump skyline companion off Black kicker (`lip = 204 m`, `3.18 m` clear of the `s = 208 m` skier's-right route disc `(412.22, 528.95)`): places airborne rider cleanly in **open sky** with **both Torre Bianca & Torre Rossa** visible below/beside the rider (confirmed on replay `97416e6` `docs/replay/black-kicker.jpg` & replay `89a22f9`). Checks clean-landing trajectory, skyline framing, powder spray, and WebGPU High vs. WebGL 2 Balanced parity across all 4 times of day. *(Use the replay **`Trackside` (`planted`)** camera for close-up jacket, gloves, boots & bindings shading.)* |
| **C4 · Bypass & Width Check** | `s = 125 m`, `h + 12 m` (elevated) | Downhill corridor `s = 140–230 m` | Continuous clear bypass lane (`>= 5.5 m` at `s = 175 m`), clear spacing between consecutive features, zero collision with `Baby 1/2` (`43–64 m` right). |
| **C5 · Runout & Exit** | `s = 285 m`, `h + 2.5 m` | Downhill runout `s = 280–393 m` toward Sestriere base | Unobstructed `113 m` runout, clean transition onto `runs[48]`, `chalet #216` grounding/LOD stability & night emissive consistency. |
| **C6 · Replay + HUD Composite** | Active replay orbit around `s = 210–250 m` (full DOM screenshot, desktop `1366×768` + mobile `844×390` & `390×844`) | Rider + full HUD / stats / replay controls | Clean replay camera clearance (`>= 0.42 m` above snow/features), HUD legibility on snow & dusk sky, zero overlap with radar/gauge/touch controls, clean HUD-hide mode. |

---

## 3. Department-Specific Visual Pass/Fail Gates

### A. Snowpark Kickers, Ramps & Rails (`snowpark-kickers-ramps`)
- **Snow Surface Match:** Snow decks, takeoffs, and landing rollers must sample or match `snow-shader.js` / `Craft.powder` (NOT flat vertex-colored `solid` `MeshLambertMaterial`), so park snow tracks the same morning corduroy, afternoon wear, and cool/warm shadow tint as `atlas.runs[55]`.
- **Zero Floating & Zero Z-Fighting (`opengame-scene-audit`):** Rigid structures (rails, boxes, rigid ramp bases, posts) placed on the cross-slope must extend foundations `>= 0.8 m` below `H(x,z)` to absorb the `+4.9°` (`s = 175 m`) / `+4.2°` (`s = 180 m`) camber without floating edges. Terrain-following snow features (such as continuous displaced snow meshes) pass by burying their perimeter seam cleanly below the rendered piste ribbon with zero gaps and zero coplanar z-fighting.
- **Clear Bypass & Runout:** Bypass lane stays visually unmistakable (clear grooming / optional low marker stakes, never blocked by landing aprons) and `>= 5.5 m` wide (measured to `park.lift >= 0.01 m`) along the entire active corridor; `s = 280–393.1 m` stays 100% obstacle-free.
- **No Unlit Night-Glow Props:** Any park banners, start markers, or rail paint must be lit (`MeshLambertNodeMaterial` / `MeshStandardNodeMaterial`) or `darkness`-modulated — never unlit `MeshBasicMaterial` glowing full-bright at dusk/night.
- **Pole & Sign Clearance:** No piste edge pole (`s = 104, 156, 208, 260 m`) or disc (`s = 208 m`) penetrates a kicker, rail, or bypass line.

### B. Replay & Cinematic Camera (`replay-cinematic-camera`)
- **Zero Camera Clipping:** Near plane (`0.11 m`) and camera-to-rider sightline stay clear of terrain (`>= 0.42 m`), kicker/rail solids, and piste edge poles across the entire `s = 70–280 m` corridor and `113 m` runout (`opengame-scene-audit`).
- **Renderer Parity:** Replay playback renders through the exact active scene post-pipeline (`film()` on WebGPU High, consistent tone curve when landed on WebGL 2/Balanced) with zero ungrounded shadow-box cliff cuts (ensure `terrain.focus()` / `anchorSun()` follows the replayed rider position so the `68 m` shadow box stays centered on the rider!).
- **Motion Smoothness:** Smooth camera easing with zero single-frame jumps or `interleavedGradientNoise` dot-net flashing across foreground poles/features; replay state cleanly suspends or aligns dynamic `powderSpray` / `tracks` without stale ghost particles teleporting.

### C. Rider Stats & Replay UI (`rider-stats-replay-ui`)
- **Design Language Parity:** Uses Via Lattea's self-hosted `Anton` / `Barlow Condensed` / `Barlow` typography and Lucide icons — zero browser-default fonts, debug raw text, or emoji glyphs.
- **Responsive Non-Overlap:** Zero overlap between stats/replay controls and `#place`, `#objective`, `#callout`, `#gauge`, `#radar`, `#shortcuts`, `#tools`, or mobile `#touch` controls across desktop (`1366×768`, `1536×864`) and phone (`320×568`, `390×844`, `844×390`).
- **Mobile & Snow Contrast:** High-contrast dark pill backing readable against both clipped sunlit snow (`p95 > 205`) and night sky; avoid `backdrop-filter: blur()` on mobile/coarse-pointer viewports; provide a clean HUD-hidden mode for cinematic replay viewing/captures.

---

## 4. Original production recommendations

These recommendations predate integration. Two rock models shipped in checkpoint 23 before the complete portrait review. The camera review above covers the integrated builds. Environment lighting, tone mapping and the resort-wide normal audit remain separate graphics work.

The original proposal listed two prerequisites for production.
1. The integrated Sestriere `atlas.runs[55]` (`s = 70–280 m`) build passes all 6 fixed camera checks (**C1–C6**) on WebGPU and WebGL 2 across the 4 lighting states.
2. The Phase 0 zero-credit pipeline prerequisites ([Meshy Asset Inventory §3 & §5](meshy-asset-inventory.md)) are in place — specifically `scene.environment` IBL, consistent tone mapping, PBR-preserving Blender cook (`normal` + `ORM` + `recalc_face_normals()`), and CI import lint (`oppNrm <= 0.5%`) — so Wave 1 Meshy credits produce ship-grade PBR assets on the first cook.
