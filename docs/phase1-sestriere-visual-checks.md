# Via Lattea · Phase 1 Sestriere Integration Visual Check Spec (`atlas.runs[55]`)

**Department:** Visual Audit  
**Integration Corridor:** Lower Standard, Sestriere — `atlas.runs[55]` (`diff = 2`, red, total length `393.1 m`)  
**Origin:** `s = 0 m` at `(566.9, 667.8)` (`2,109.4 m` elev), measured downhill along the segment  
**Active Zone:** **`s = 70–280 m`**, from `(512.3, 624.0)` to `(353.0, 487.3)` (`210 m` length, `49.5 m` vertical drop)  
**Bypass & Runout:** Clear unobstructed bypass lane alongside all park features + final **`113.1 m`** (`s = 280–393.1 m`) preserved as clean runout into `runs[48]` (`Link`, `s = 391.2 m`)  
**Phase 2 Meshy Status:** **Parked** (0 credits spent) until the first Sestriere Phase 1 integration lands and clears these checks.  
**Related Docs:** [Resort-Wide Visual Audit](visual-audit.md) · [Meshy Asset Inventory & Acquisition Priority Plan](meshy-asset-inventory.md)

---

## 1. Exact Corridor Geometry & Site Constraints (Verified on `atlas.json`, `height.vl`, `detail.vl`, `cover.vl`)

| Station `s` | World `(x, z)` | Elevation | Groomed Width | Downhill Grade | Cross-Slope Camber (`L -> R`) | Cover (`L15/C/R15`) | Clearance to `Baby 1/2` Lift | Notes |
|---:|---|---:|---:|---:|---:|---|---:|---|
| `0 m` | `(566.9, 667.8)` | `2,109.4 m` | `28.2 m` | `17.6°` | `-1.4°` | Open (`3/3/3`) | `78.8 m` | Segment start; heading `231°` (SW) |
| **`70 m`** | **`(512.3, 624.0)`** | **`2,088.6 m`** | **`22.4 m`** | **`16.7°`** | **`+2.7°`** | Open (`3/3/3`) | `71.5 m` | **Phase 1 park entry** |
| `105 m` | `(485.0, 602.1)` | `2,078.7 m` | `18.7 m` | `14.5°` | `+1.2°` | Open (`3/3/3`) | `67.9 m` | Edge poles at `s = 104 m` (`±9.4 m`) |
| `140 m` | `(457.9, 579.9)` | `2,070.0 m` | `15.8 m` | `14.3°` | `+1.9°` | Open (`3/3/3`) | `63.9 m` | Narrowing begins; edge poles at `s = 156 m` |
| **`175 m`** | **`(431.7, 556.7)`** | **`2,060.1 m`** | **`14.8 m`** | **`16.0°`** | **`+4.2°`** | Open (`3/3/3`) | `58.6 m` | **Narrowest pinchpoint (`14.8 m`) & peak camber (`+4.2°`)** |
| `210 m` | `(405.5, 533.6)` | `2,051.8 m` | `16.0 m` | `10.6°` | `+0.4°` | Open (`3/3/3`) | `53.3 m` | Grade eases cleanly; edge poles + disc at `s = 208 m` |
| `245 m` | `(379.2, 510.4)` | `2,045.3 m` | `16.8 m` | `10.0°` | `+0.2°` | Open (`3/3/3`) | `48.0 m` | Ideal flat-camber medium feature / rail landing |
| **`280 m`** | **`(353.0, 487.3)`** | **`2,039.0 m`** | **`17.2 m`** | **`10.2°`** | **`+0.2°`** | Open (`3/3/3`) | `42.8 m` | **Phase 1 park exit**; `Baby dx` `23.1 m` away; poles at `s = 260 m` |
| `340 m` | `(306.9, 448.8)` | `2,031.1 m` | `11.9 m` | `3.9°` | `+0.3°` | `0/3/3` | `35.4 m` | Flat runout deceleration zone |
| `393.1 m` | `(266.1, 414.8)` | `2,026.4 m` | `8.8 m` | `7.3°` | `+1.5°` | `3/3/3` | `30.5 m` | Segment end (`runs[48]` link at `s = 391.2 m`); `207 m` from Sestriere base |

### Key Site Hazards & Sightlines for Integration Teams

1. **Pinchpoint & Cross-Slope Hazard (`s = 140–190 m`):** Groomed width drops to **`14.8 m`** at `s = 175–180 m` with a **`+4.2°` cross-slope** (skier's right is ~`0.55 m` higher across a `7.5 m` span). Park features placed here need deep downhill foundation skirts (`>= 0.8 m` below snow) to prevent floating edges, and must preserve at least **`>= 5.5 m`** of clear groomed bypass width.
2. **Existing Piste Edge Poles & Discs (`src/scenery.js:295-311`):** Procedural poles spawn every `52 m` on both edges (`s = 52, 104, 156, 208, 260, 312, 364 m`), with route discs at `s = 52, 208, 364 m`. Features, bypass lines, and replay camera rails must either stay clear of or explicitly mask overlapping edge poles.
3. **Hero Sestriere Skyline Framing (Looking Downhill `229°–262°`):** From `s = 175 m`, the downhill sightline cleanly frames **Torre Rossa** (`519 m`, `258°`, `+1.0°` pitch), **Torre Bianca** (`687 m`, `262°`, `+0.8°` pitch), and **Cit Roc lower canopy** (`363 m`, `252°`, `-5.4°` pitch) with zero forest obstruction (`cover = 3` open snow throughout `±15 m`).
4. **Known Local Visual Defects Visible Inside This Corridor (From Resort Audit):**
   - **Chalet `#216` (`chalet.glb` at `(291, 522)`, `145 m` from `s = 175 m`):** Sits right inside the `185 m` building detail radius — susceptible to the **41 m worst-case LOD pop** (`scenery.js:210`), **8 cm basement z-fight** (`lodges.js:341-342`), **8.0% opposed normals**, and **nighttime window blackout** (`facades.js:28`).
   - **Afternoon / Golden-Hour Backlighting (`229°` SW heading):** Riding downhill points directly toward the late-afternoon/sunset sun, exposing **unlit `MeshBasicMaterial` powder mist** (`powder.js:67`, grey smudge against gold sky) and **non-tone-mapped WebGL 2 / Balanced highlights** (`render.js:108`).
   - **Adjacent Lift Cables & Snow-Muffin Rocks:** `Baby 1/2` platter pylons sit `43–71 m` to skier's right; procedural "snow-muffin" boulders outside the `piste` mask remain visible along the flanks.

---

## 2. Fixed Phase 1 Inspection Cameras (Repeatable Before/After Sheet)

Every Phase 1 integration review captures these **6 locked cameras** across **4 lighting states** (`09:00 Clear`, `14:30 Live` worn snow, `Golden hour`, and `Dusk/Night`) on both **WebGPU High** and **WebGL 2 / Balanced**:

| Cam ID | Placement | Aim Target | What It Proves |
|---|---|---|---|
| **C1 · Park Entry** | `s = 55 m`, `h + 2.2 m` | Downhill along `s = 70 -> 140 m` | Approach readability, clear visual split between park line and bypass lane, zero overlapping edge poles at `s = 104 m`. |
| **C2 · Camber & Skirt Join** | `s = 175 m`, skier's left edge `+7 m`, `h + 0.6 m` (grazing snow level) | Across `s = 175 m` feature base & lip | Zero floating snow lip over `+4.2°` cross-slope (`<= 0.05 m` gap), zero coplanar z-fighting where feature meets raised piste ribbon (`pisteThickness`), snow-shader material match. |
| **C3 · Hero Skyline Air** | `s = 195 m`, skier's left `+9 m`, `h + 1.8 m` | Mid-air rider over kicker at `s = 175–210 m` toward `250°` | Rider silhouette against Torre Rossa, Torre Bianca, and Cit Roc; gloves/bindings/jacket shading; powder takeoff/landing spray; replay camera framing. |
| **C4 · Bypass & Width Check** | `s = 125 m`, `h + 12 m` (elevated) | Downhill corridor `s = 140–230 m` | Continuous clear bypass lane (`>= 5.5 m` at `s = 175 m`), clear spacing between consecutive features, zero collision with `Baby 1/2` (`43–64 m` right). |
| **C5 · Runout & Exit** | `s = 285 m`, `h + 2.5 m` | Downhill runout `s = 280–393 m` toward Sestriere base | Unobstructed `113 m` runout, clean transition onto `runs[48]`, `chalet #216` grounding/LOD stability & night emissive consistency. |
| **C6 · Replay + HUD Composite** | Active replay orbit around `s = 210–250 m` (full DOM screenshot, desktop `1366×768` + mobile `844×390` & `390×844`) | Rider + full HUD / stats / replay controls | Clean replay camera clearance (`>= 0.42 m` above snow/features), HUD legibility on snow & dusk sky, zero overlap with radar/gauge/touch controls, clean HUD-hide mode. |

---

## 3. Department-Specific Visual Pass/Fail Gates

### A. Snowpark Kickers, Ramps & Rails (`snowpark-kickers-ramps`)
- **Snow Surface Match:** Snow decks, takeoffs, and landing rollers must sample or match `snow-shader.js` / `Craft.powder` (NOT flat vertex-colored `solid` `MeshLambertMaterial`), so park snow tracks the same morning corduroy, afternoon wear, and cool/warm shadow tint as `atlas.runs[55]`.
- **Zero Floating & Zero Z-Fighting (`opengame-scene-audit`):** Every kicker/rail foundation extends `>= 0.8 m` below `H(x,z)` to absorb the `+4.2°` cross-slope at `s = 175–180 m`. No coplanar overlap with the raised piste ribbon (either displace/integrate cleanly or clear by `>= 1 cm` with feathered transition aprons).
- **Clear Bypass & Runout:** Bypass lane stays visually unmistakable (clear grooming / optional low marker stakes, never blocked by landing aprons) and `>= 5.5 m` wide even at `s = 175 m`; `s = 280–393.1 m` stays 100% obstacle-free.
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

## 4. Gate to Unpark Phase 2 Meshy Production

Phase 2 Meshy asset generation remains **parked (0 credits spent)** until:
1. The integrated Sestriere `atlas.runs[55]` (`s = 70–280 m`) build passes all 6 fixed camera checks (**C1–C6**) on WebGPU and WebGL 2 across the 4 lighting states.
2. The Phase 0 zero-credit pipeline prerequisites ([Meshy Asset Inventory §3 & §5](meshy-asset-inventory.md)) are in place — specifically `scene.environment` IBL, consistent tone mapping, PBR-preserving Blender cook (`normal` + `ORM` + `recalc_face_normals()`), and CI import lint (`oppNrm <= 0.5%`) — so Wave 1 Meshy credits produce ship-grade PBR assets on the first cook.
