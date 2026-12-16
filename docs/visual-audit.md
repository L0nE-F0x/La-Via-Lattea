# Via Lattea · Resort-Wide Visual Audit

**Department:** Visual Audit<br>
**Baseline Audited:** Commit `f8bbfec` (Checkpoint 21 · *Customize your rider, land flips and ride facing gondola benches*)<br>
**Date:** 16 December 2026<br>
**Scope:** Full 272 km resort — 9 bases (8 Italian, 1 French), 459 mapped piste segments, 79 lifts across 8 types, 19 mountain huts, 3,066 runtime buildings (3,157 raw), 26 Sestriere surveyed quarter buildings, 2 circular towers, 146 village doors, 3 interior room layouts, 29 shipped GLB models, rendering/lighting/snow/forest/VFX shaders, and front-end UI.<br>
**Companion Documents:** [Meshy Asset Inventory & Acquisition Priority Plan](meshy-asset-inventory.md) · [Phase 1 Sestriere Integration Visual Checks (`atlas.runs[55]`)](phase1-sestriere-visual-checks.md)

> **Phase 1 Coordination Note:** Phase 1 integration is scoped to lower Standard in Sestriere (`atlas.runs[55]`, `s = 70–280 m`, from `(512, 624)` to `(353, 487)`, with a clear bypass and `113 m` runout). Phase 2 Meshy production remains parked until that first Sestriere integration lands. See [phase1-sestriere-visual-checks.md](phase1-sestriere-visual-checks.md) for the corridor geometry, 6 locked inspection cameras, and pass/fail visual gates.

---

## 1. Executive Summary

Via Lattea has built an impressive technical foundation for a browser-based open-mountain snowboarding game: real Piedmont/IGN/Copernicus alpine terrain, a sophisticated TSL corduroy and wind-drift snow shader, atmospheric haze and alpenglow, 459 navigable pistes, animated multi-type lifts, and 26 Meshy-derived 3D models.

However, auditing the whole resort against the owner's four concept art frames (`public/art/02.webp`, `03.webp`, `04.webp`, `12.webp`) and the OpenGame visual bar exposes a sharp **systemic quality gap** that affects nearly every frame:

1. **Global PBR & Post-Processing Bottlenecks (0 Meshy credits to fix):** The game has **zero environment reflections** (`scene.environment` is unset everywhere), **zero PBR texture maps** on all 26 Meshy GLBs (`scripts/resort_models.py` strips normal, roughness, metalness, and AO maps down to a single JPEG albedo + scalar roughness), **up to 19.9% opposed vertex normals** on shipped Meshy GLBs (`fir.glb`, `hardboot.glb`, `mara.glb`, `lodge.glb`), and **no tone mapping or post-processing** outside WebGPU `High` mode (affecting WebGL 2, mobile `Balanced`/`Performance`, interiors, and the fitting room). Fixing these global causes lifts the entire resort simultaneously before buying a single new asset.
2. **Night & Dusk Coherency Breakdown:** 72.4% of village buildings (`2,219` Meshy instances) go completely pitch-dark at dusk/night while distant procedural boxes glow orange; all 292 village doorway lanterns cast zero real light; meanwhile gondola/tram/carpet `glazing()`, baita windows/halos, chimney smoke, gate headers, and shopfronts glow daytime-bright at midnight.
3. **Hero Visual Cliffs in Motion & Close-Ups:** Every exposed ridge is dotted with low-poly "snow-muffin" dodecahedron boulders (up to 480 instances); close-up pines show crossed alpha-cards, white potato-blob snow caps, and screen-space dither dot-nets; riders and crowds wear blocky procedural mittens, boxy bindings, and `wardrobe.js` 5.7×–11× linear dye multipliers; powder mist is unlit `MeshBasicMaterial`; and 4 seated companions on every mountain hut terrace are accidentally baked from procedural fallback mannequins.
4. **Resort-Wide Cloning Beyond Sestriere:** Sestriere is the only base with surveyed buildings, towers, Sant'Edoardo church, and a custom lift canopy (`cit-roc.glb`). Across the other 8 bases (including Montgenèvre in France), **82 of 86 aerial lift terminals** share one timber hall, **all 19 mountain huts** share one teleporting chalet, **all 165 enterable doors** share 3 cloned rooms, **all 18 Montgenèvre shop signs are in Italian**, and **one solitary red car** serves the entire 272 km resort.

### Evidence & Observation Grading

Per the *Report what was observed* discipline, every finding in this audit carries its verification basis:

- **Observed in Captures / 3D Asset Renders:** Verified directly by inspecting the 4 owner concept art plates (`public/art/02.webp`, `03.webp`, `04.webp`, `12.webp`), `public/art/via-lattea-11.jpg`, 28+ gameplay screenshots across Checkpoints 10–21 (`public/progress/`), extracted GLB texture sheets, and orthographic 3D renders of all 28 individual GLBs.
- **Verified in Source / Binary / Runtime Data:** Measured directly via GLB binary buffer linting (normals, UV-sampled linear albedo, bounds, PBR slots), `public/atlas.json` spatial queries, `height.vl`/`detail.vl` elevation sweeps, and line-level code inspection across `src/` and `scripts/`.
- **Unverified in This Audit:** Live temporal motion flicker/TAA shimmer on stepped paths, sustained 60/144 Hz frame-time tails, and physical mobile Safari/Android rendering (this isolated audit worktree has no `node_modules` installed and made no live browser captures beyond the committed Checkpoint 10–21 gallery).

---

## 2. Benchmark Scorecard Against Concept Art & Cheap-Tell Check

### Concept Art Comparison (`public/art/` vs. Latest Captures)

| Target Plate | Subject | Build Captures Compared | Eye Score (0–10) | 3 Largest Visual Misses |
|---|---|---|---:|---|
| `public/art/02.webp` | Powder carve in sunlit spruce & larch woods | `20/woods.webp`, `20/turn.webp`, `15/boughs.webp`, `12/sunset.webp` | **5.0** | (1) Unlit grey-white mist billboards + sparse confetti chips instead of volumetric backlit powder spray; (2) flat alpha-card pine boughs with white potato lumps + screen-space dither dot-net + "snow-muffin" dodecahedron rocks; (3) matte plastic rider jacket (no fabric normal/roughness), blocky mitten gloves & boxy bindings. |
| `public/art/03.webp` | Pattemouche red aerial tram over stone hamlet & larches | `19/pattemouche.webp` | **4.0** | (1) Smooth tomato-red `MeshPhongMaterial` box & grey plastic hanger with zero steel weathering, rivets, or metallic reflections; (2) Pattemouche village lacks stone campanile/church, roads, bridges, and organic stone roof massing (dominated by a giant stretched hotel box + tiny timber lift shack); (3) 3 stiff passengers inside a nearly empty cabin. |
| `public/art/04.webp` | Fraiteve silver gondola cabin, lattice pylon & alpine crest | `19/fraiteve.webp`, `21/fraiteve.webp`, `15/soureous.webp` | **4.5** | (1) Procedural glossy-plastic gondola without brushed metallic PBR hull, frost/snow buildup on sill, or real ski models in rack (4 flat red/yellow paddles); (2) rustic wooden shed terminal & bare cylindrical towers instead of modern concrete/glass summit station + lattice tower; (3) blocky dark mitten hands clipping into knees & matte pink goggles inside cabin. |
| `public/art/12.webp` | Sestriere golden-hour panorama (Towers, Cit Roc, beginner park, village glow) | `tower.webp`, `piazza.webp`, `19/cit-roc.webp`, `12/dawn.webp`, `17/first-lift.webp` | **5.0** | (1) Empty white snow desert across Piazza Agnelli — zero streetlights, benches, parked cars, plowed road curbs, or beginner-park netting; (2) flat matte terracotta/cream tower drums & tiled window-box hotel wing lacking warm golden-hour window depth & IBL reflections; (3) 2,219 Meshy village buildings lose all window glow at dusk/night. |

### Nineteen Cheap-Tells Visual Screen (Visual Subset Applicable to Audit)

| Cheap Tell | Status | Observed Evidence |
|---|---|---|
| **1. Primitive stand-ins** | **FAIL** | Dodecahedron/sphere "snow-muffin" rocks (`18/rocks.webp`), blocky mitten gloves & snowboard bindings (`13/binding.webp`, `21/fraiteve.webp`), 14-capsule terrace dog (`la-baita.webp`), flat-plank skis in shop/racks (`17/shop.webp`), cone/triangle hearth flames (`17/hearth.webp`), box books/bottles/espresso machine/ball bouquets (`20/cafe.webp`). |
| **2. Default / flat materials** | **FAIL** | Zero `scene.environment` IBL; all 26 Meshy GLBs stripped to single JPEG albedo + flat scalar roughness (`resort_models.py:305-316`); legacy `MeshLambertMaterial` (`solid`) & `MeshPhongMaterial` on brass, iron, chrome, glass, lift steel, and ski gear. |
| **3. Flat light** | **PARTIAL** | Strong outdoor sun/shadow contrast in `Clear`/`Golden hour`, **FAIL** in `Snowfall` (washes out to flat milky grey, `snowfall.webp`), **FAIL** in village streets at dusk/night (292 unlit doorway lanterns cast zero light, `17/lanterns.webp`), **FAIL** in interiors (zero cast shadows, `20/cafe.webp`). |
| **4. Missing post / tone curve** | **FAIL** | `film()` runs ONLY on WebGPU `High` (`render.js:108,201`). WebGL 2, `Balanced`, `Performance`, `drawInterior()`, interior `street` render target, and `fitting-room.js` run with `NoToneMapping` and zero grade. |
| **5. Empty world / floating / interpenetration** | **FAIL** | Empty Piazza Agnelli & village plazas (`tower.webp`); zero snowmaking/safety nets/patrol/machinery across 459 pistes; 21 floating buildings & 6 floating mountain huts; 45 overlapping building pairs; 8 cm Meshy basement z-fight; hollow concrete lift ramp abutment (`15/soureous.webp`). |
| **6. Placeholder UI** | **PASS (minor gaps)** | Custom self-hosted typography (`Anton`, `Barlow Condensed`, `Barlow`) and crisp Lucide icons; minor gaps in static-photo title screen (`index.html:32`), broken slide crossfade (`lobby.css:2-4`), and heavy mobile `backdrop-filter: blur()`. |
| **12. Generated work left out / underused** | **PARTIAL FAIL** | All 29 GLBs are referenced, but `ski.glb`/`snowboard.glb`/`freestyle.glb` are ignored on 67–71% of shop displays and 100% of terrace/skipass/gondola racks; 4 seated terrace companions synchronously bake procedural fallbacks (`terrace-life.js:399-457`); `rider.glb` is discarded on any custom dye/cut; `nico.glb` has 2 dead crowd slots; 5 Meshy portraits never appear on slopes. |
| **13. Stand-ins while loading** | **PARTIAL FAIL** | Distant crowd/lift proxies (`crowd.js:24-60`), procedural village boxes popping at 41 m worst-case (`scenery.js:210`), and async tree swaps after first frame (`woods.js:179-227`). |
| **17. Flicker / dither in motion** | **PARTIAL (unverified live)** | Screen-space `interleavedGradientNoise` dither draws a visible dot-net on close boughs (`20/woods.webp`, `15/boughs.webp`) and piste poles (`scenery.js:267`). Live 60/144 Hz motion flicker sweep remains unverified. |
| **19. Body / hands proportions & holds** | **PARTIAL FAIL** | Blocky primitive dark mittens clip knees in gondola (`21/fraiteve.webp`); `wardrobe.js` 10-bone analytic skinning has a hard `y = 1.13` underarm discontinuity and non-uniform bone-Y scaling; indoor clerks wear ski helmets, goggles, and winter gloves (`17/skipass.webp`, `17/shop.webp`). |

---

## 3. Ranked Resort-Wide Visual Quality Gaps

Gaps are ranked **1 (highest resort-wide visual impact)** to **18**, grouped into four priority tiers. Global rendering and material pipeline defects sit at the top because fixing them raises every frame across all 9 sectors simultaneously.

### Tier P0 · Global Rendering, Material & Asset-Pipeline Blockers

#### Rank 1 · Missing IBL (`scene.environment`), Stripped Meshy PBR Maps & Legacy Lambert/Phong Materials
- **Impact:** Critical — affects 100% of frames indoors and outdoors across every sector.
- **Observed / Verified:**
  - `scene.environment` and `PMREMGenerator` are **never configured anywhere** in `src/` (outdoor `render.js`, interiors `interiors.js`, or `fitting-room.js`). Reflective and semi-gloss surfaces (`car.glb`, goggle lenses, ski helmets, lift steel, brass/chrome hardware, snowboard topsheets) reflect nothing.
  - `scripts/resort_models.py:305-316` and `scripts/pietro.py:24-35` **discard all source normal, roughness, metalness, and AO maps** from every Meshy download, replacing them with one JPEG albedo, `metallicFactor: 0`, and a single flat scalar `roughnessFactor`. Every single material zone on a model shares identical shading: rubber tyres, chrome grille, red lacquer, and dark glass on `car.glb` all render at `roughness: 0.32, metal: 0`; mirror goggles, polycarbonate helmet shell, hair, and skin on all 10 portraits share `roughness: 0.74–0.76`; wood, stone, snow roofs, and window glass on all 4 Meshy buildings share `roughness: 0.82–0.84` (`21/fraiteve.webp`, `pietro.webp`, `17/first-lift.webp`).
  - Zero `MeshStandardMaterial` instances are authored in JS (only `woods.js:199` uses `MeshStandardNodeMaterial`). Lift carriers and halls use legacy `MeshPhongMaterial` (`lift-carriers.js:14`, `lift-hall.js:26`); all village doors, towers, gates, interior brass/chrome/espresso machines/glassware, and hut tableware use flat vertex-colored `MeshLambertMaterial` (`geometry.js:21`). `craft.js:20,118` also disables bump maps on touch devices.
- **Fix Path (0 Meshy credits):** Add a sky-driven PMREM `scene.environment` (plus warm studio/room PMREM for interiors & fitting room); re-cook all 26 Meshy GLBs from offline sources preserving and grading normal + ORM (AO/Roughness/Metalness) maps; upgrade key procedural materials (`craft.js`, `village-material.js`, `lift-carriers.js`, `lift-hall.js`, `interiors.js`) to PBR `MeshStandardNodeMaterial` backed by graded CC0 PBR scan sets.

#### Rank 2 · Missing Tone Mapping & Post-Processing Outside WebGPU `High`
- **Impact:** Critical — creates a stark visual cliff for WebGL 2 browsers (Firefox, Safari, fallback desktops), all mobile/touch devices (which default to `Performance`, `preferences.js:19`), all 165 building interiors, and the Customize Rider fitting room.
- **Observed / Verified:**
  - `renderer.toneMapping` is never set in `src/render.js` or `src/fitting-room.js`.
  - The custom TSL post pipeline `film()` (`src/render.js:14-34`: half-res GTAO, bloom at threshold `0.855`, cool/warm split-tone, highlight rolloff, vignette) executes **only** when `prefs.quality === 'High' && renderer.backend.isWebGPUBackend` (`render.js:108,201`).
  - `drawInterior()` (`render.js:259`), the exterior `street` window render target (`render.js:252`), WebGL 2, `Balanced`, `Performance`, and `fitting-room.js:25` all render raw untonemapped HDR (`NoToneMapping`), clipping sunlit snow, bright jackets, and lamps to harsh flat white/neon.
- **Fix Path (0 Meshy credits):** Establish one consistent tone curve (`AgXToneMapping` or shared TSL composite) across both backends, all quality tiers, interiors, `street` render target, and `fitting-room.js`, keeping `film()`'s GTAO/bloom additive on top without double tone-mapping.

#### Rank 3 · Opposed Vertex Normals (3%–20%) & Crushed Dark Albedo in Shipped Meshy GLBs
- **Impact:** Critical — directly causes dark shading patches, black-cutout gear, and broken specular response across trees, buildings, boots, and faces.
- **Observed / Verified (GLB Binary Lint across all 29 shipped files):**
  - `scripts/resort_models.py` never runs `bmesh.ops.recalc_face_normals()` on near meshes (only on distant LODs of `mara`/`kenji`), and `fit()` applies axis swaps/flips before export. Measured percentage of vertices whose stored `NORMAL` opposes incident face winding (`dot < -0.1`):
    - **`fir.glb`: 19.9%** | **`celine.glb` (far): 17.0%** | **`hardboot.glb`: 13.9%** | **`mara.glb`: 12.9% (11.9% far)** | **`lodge.glb`: 11.8%** | **`gioia.glb` (far): 11.1%** | **`kenji.glb`: 8.0% (10.0% far)** | **`spruce.glb`: 9.2%** | **`alessio.glb` (far): 9.4%** | **`chalet.glb`: 8.0%** | **`softboot.glb`: 7.3%** | **`celine.glb` (near): 5.5%** | **`pietro.glb` (far): 7.9%**. (By contrast, `church.glb`, `cit-roc.glb`, and `guests.glb` measure **0.0%**.)
  - UV-sampled linear albedo luminance falls well below physical dielectric floors (`0.08–0.13` per `opengame-look`) on several hero assets: **`softboot.glb`** mean linear `Y = 0.043` (**79.4%** of UV samples `< 0.04`, **93.1%** `< 0.08`), **`celine.glb`** `0.076` (70.4% `< 0.04`), **`nico.glb`** `0.078` (71.5% `< 0.04`), **`alessio.glb`** `0.081` (59.9% `< 0.04`), **`spruce.glb`** `0.131` (68.1% `< 0.04`), and Meshy trousers are so dark that `wardrobe.js` resorts to 5.7×–11× linear boosts.
- **Fix Path (0 Meshy credits):** Recalculate outward normals and validate `oppNrm == 0%` in `resort_models.py`, `pietro.py`, and an automated CI GLB import lint (`scripts/models.test.mjs`); grade dark albedos upward to physical floors and achieve dark appearance via roughness/sheen rather than crushed RGB.

#### Rank 4 · Nighttime & Dusk Lighting Breakdown Across Villages, Lifts & Huts
- **Impact:** Critical — breaks dusk, blue hour, and night play (`17/lanterns.webp`, `12/dawn.webp`, `12/moon.webp`).
- **Observed / Verified:**
  - **72.4% of village buildings go black at night:** Procedural `lodgeMaterial` drives window emissives via `darkness` (`village-material.js:186`), whereas the 4 Meshy building GLBs (`cabin`, `chalet`, `lodge`, `hotel` — **2,219 instances**) have no `emissiveMap` or `darkness` hook (`facades.js:28`). Approaching any lit distant village at night turns buildings pitch-dark as they cross the streaming boundary.
  - **292 doorway lanterns emit zero real light:** `daylight.js:41-91` pools only **3 `PointLight`s** for the entire outdoor world (2 for the nearest lift terminal + 1 shared between either the skipass counter OR the mountain hut). All 146 village doorway pairs (`storefronts.js:50`) use flat unlit `MeshBasicMaterial` boxes + a faint snow decal (`opacity = darkness * 0.22`), leaving characters and walls right under lanterns in deep shadow (`17/lanterns.webp`).
  - **Daytime-bright elements at midnight:**
    - `lift-carriers.js:23-36` `glazing()` never multiplies by `darkness` — all gondola cabins, Pattemouche tram windows, and **all 17 magic carpet tunnels glow bright daytime sky-blue at night**.
    - `facade.js:112-178` baita parallax panes reflect daytime blue/lilac sky at midnight and emit non-billboarded orange `halo()` quads at full power at noon.
    - `shopfronts.js:246-248` bakes blue sky & green firs into RGB and multiplies by `darkness * 0.1 + 0.78` — making daytime window reflections **brighter at night than at noon**.
    - `terrace-life.js:529-535` chimney smoke & mug steam (`MeshBasicNodeMaterial`, `vec3(0.95, 0.95, 0.97)`) glow bright white at night.
    - `gates.js:261-264` lift gate headers and `architecture.js:126,162,170` skipass signs/back wall stay full-bright 24/7 (`MeshBasicMaterial`).
- **Fix Path (0 Meshy credits):** Paint window-only emissive masks for the 4 building GLBs wired to `darkness`; expand the fixed `daylight.js` point-light pool with hysteresis & smooth fades (e.g., 6–8 slots Desktop / 4 Mobile) covering nearest doorway/street lanterns; modulate `glazing()`, `vapour()`, `facade.js`, `shopfronts.js`, and lift/skipass signs by `darkness` and real lighting.

---

### Tier P1 · High-Impact Gameplay-Route Visual Gaps

#### Rank 5 · "Snow-Muffin" Boulders, Procedural Pine Branch Close-Ups & Missing Winter Larches
- **Impact:** Very High — seen continuously on every descent across all 459 runs (`18/rocks.webp`, `20/turn.webp`, `15/skyline.webp`, `20/woods.webp`, `15/boughs.webp`).
- **Observed / Verified:**
  - **Boulders (`src/woods.js:21-45,143`):** Up to **480 instances** of a single procedural `snowbank(675, true)` mesh — two faceted `DodecahedronGeometry(1, 0)` grey chunks topped by lumpy white `SphereGeometry(1, 10, 6)` scoops and 8 stick lines. Up close (`18/rocks.webp`) and along ridges (`15/skyline.webp`, `20/turn.webp`), they read unmistakably as white mushrooms/muffins rather than jagged alpine rock outcrops (`02.webp`).
  - **Close-up foliage (`src/conifers.js:65-264`, `src/woods.js:157-207`):**
    - Meshy `spruce.glb` and `fir.glb` are capped at **24 instances each** (`12` on mobile) and only selected on 1 in 5 close trees (`(seed >>> 0) % 5 === 0`, `woods.js:202,276`). Over 80% of close trees and **100% of larches** use procedural crossed alpha-cards (`conifers.js`), whose close branches (`15/boughs.webp`, `20/woods.webp`) expose flat needle planes, rigid brown stick cores, smooth white `SphereGeometry(1, 7, 5)` potato-blob snow caps, and dark alpha-mipmap fringes (canvas needles drawn over transparent black without edge-color bleed).
    - **Screen-space dither dot-net (`woods.js:157-169`):** `interleavedGradientNoise` camera-fade punches a visible stippled dot-net through near branches (`20/woods.webp`, `15/boughs.webp`).
    - **Missing iconic tree species:** Golden/bare winter alpine larches (`Larix decidua`) define Via Lattea's silhouette in `02.webp`, `03.webp`, and `12.webp`, yet have **zero GLB assets**.
- **Fix Path:** **Meshy Priority 1** — generate 2 snow-draped alpine boulder clusters + 2 winter alpine larches; fix `spruce.glb`/`fir.glb` opposed normals (9.2% / 19.9%) and raise their instanced cap near the player; bleed leaf colors into transparent texels in `conifers.js` and replace potato snow caps + hard dither fade.

#### Rank 6 · Rider & Crowd Character Fidelity Cliff (Gloves, Bindings, `wardrobe.js` Dye Clipping, Cloned Portraits, Crowd LOD & Baked Fallback Diners)
- **Impact:** Very High — the player avatar occupies screen center for 100% of third-person play, and crowds populate every queue, chair, piste, and terrace.
- **Observed / Verified:**
  - **Blocky primitive gloves, bindings & poles (`snowgear.js:199-252,623-653`):** Visible in every gameplay shot (`13/binding.webp`, `21/fraiteve.webp`, `21/lou.webp`) — dark blocky mittens clip into thighs on lifts and look crude in the Fitting Room; snowboard bindings are stacked grey boxes; active downhill skiers have no ski bindings on `ski.glb` (`people.js:251-262`).
  - **Extreme `wardrobe.js` linear dye clipping (`src/wardrobe.js:49-70`):** `coat * 1.32 + 0.025`, crowd `pants * 5.7 + 0.49`, and custom player `pants * 11 + 0.18` push custom Blue pants to linear RGB `[0.28, 1.04, 7.50]` and Ochre to `[4.90, 2.28, 0.51]`. Combined with baked teal stripes on `anorak.glb` (turning murky green on orange jackets, visible in `21/fraiteve.webp`) and a fixed `y ∈ [0.869, 0.899]` horizontal waist cut re-tinting long jacket hems, jackets and trousers lose fabric depth and blow out into neon plastic. Also `kit?.pants` is falsy for index `0` (`Midnight`), routing it through the wrong formula.
  - **10-bone analytic skinning limits (`wardrobe.js:10-22,57-68`):** Hard branch at `y > 1.13` causes an underarm seam; `connect()` lacks twist control and non-uniformly scales bone Y (`people.js:52`), pinching shoulders/elbows/knees in grabs and chairs; dark gap where `pietro.glb` meets procedural snood collar (`pietro.webp`).
  - **Portrait allocation & indoor headgear defects:**
    - `portraits.js:298` clones `lou.glb` into **3 of 8** slope/lift rider slots (`id=2, 5, 7`, producing identical twin passengers flanking the player in `19/garnel.webp`), while 5 Meshy portraits (`gioia`, `matteo`, `nico`, `mara`, `noemie` — 150 credits) never ski/ride and `nico.glb` has **2 dead slots** (`villagers[0][0]` & `villagers[1][0]`, because crowd IDs are `1..7`).
    - `kenji` and `celine` have no bare/lodge portrait (`rider-kit.js:5,7`), so they wear ski helmets indoors/dining; indoor shop & ticket clerks wear full ski helmets, goggles, and winter gloves (`17/skipass.webp`, `17/shop.webp`).
  - **Baked procedural fallback terrace diners (`terrace-life.js:399-457`):** `company()` synchronously traverses and bakes `person('seat', outfit)` before async GLB loads finish, permanently freezing 4 background diners on every hut terrace as flat vertex-colored primitive mannequins beside the 4 GLB-dressed interactive diners (`la-baita.webp`).
  - **`guests.glb` convex-hull heads & statue LOD (`crowd-lod.js`, `crowd.js:122-128`):** Beyond 43 m (32 m on lifts), guests snap to 87-vertex convex-hull egg heads (`guests.glb`) and completely static walker/boarder statues sliding over the snow.
  - **Wipeout prop mismatch (`wipeout-effects.js:14-34`, `21/impact.webp`):** Colliding with a helmeted skier launches a giant cartoonish red pom-pom beanie and orange-cuff mittens while the skier still wears her white helmet and gloves.
- **Fix Path:** Fix `wardrobe.js` dye math/waist mask, `terrace-life.js` `company()` GLB baking bug, `portraits.js` slot balancing, and `guests.glb` UV-atlas far heads (0 credits); add **Meshy Priority 1/2** articulated gloves, backpack, 2 bare portraits (`kenji-bare`, `celine-bare`), 2 extra helmeted slope portraits, and standalone helmet/beanie wipeout props; script crisp Blender PBR bindings & ski poles.

#### Rank 7 · Unlit Powder Mist, Faceted Snow Chips & Washed-Out Snowfall Weather
- **Impact:** High — snow spray is the signature kinetic visual feedback of snowboarding (`02.webp`, `12/sunset.webp`, `20/woods.webp`, `snowfall.webp`).
- **Observed / Verified:**
  - `src/powder.js:67` and `src/wipeout-effects.js:64` render all powder spray billows and wind spindrift with **unlit `MeshBasicMaterial`**, tinting only via CPU shadow-atlas lookup + flat moonlight lerp. Against a golden sunset (`12/sunset.webp`), powder clouds read as flat grey-blue smoke smudges with zero warm golden forward-scattering or backlighting.
  - `powder.js:108,133-151` uses tumbling `IcosahedronGeometry(1, 0)` facets for both snow chips and snowfall flakes — reading as oversized flat polygons/confetti dots near the camera (`12/sunset.webp`, `20/woods.webp`, `snowfall.webp`).
  - `daylight.js:201-210` `Snowfall` preset multiplies `sun.intensity *= 0.12` and `hemi.intensity *= 1.58` with fog density `0.00057`, washing distant ridges into featureless milky white (`snowfall.webp`).
  - Wind spindrift (`powder.js:154-173`) uses only 10 giant 5–6.5 m flat billboards that clip steep slopes.
- **Fix Path (0 Meshy credits):** Switch mist billboards to soft-normal lit `MeshLambertNodeMaterial` (with directional sun forward-scattering / backlighting term and depth-soft fading); swap icosahedron snowfall flakes for soft multi-scale depth-faded crystal sprites; rebalance `Snowfall` contrast/fog so slopes retain form and depth.

#### Rank 8 · Lift Infrastructure Uniformity, Primitive Carriers & Ramp Geometry Defects
- **Impact:** High — lifts are core vertical travel and scenic framing moments across all 79 lines (`19/cit-roc.webp`, `19/pattemouche.webp`, `19/fraiteve.webp`, `19/garnel.webp`, `15/soureous.webp`, `13/baby.webp`, `13/jolly.webp`).
- **Observed / Verified:**
  - **Zero carrier GLBs across all 79 lifts (`src/lift-carriers.js`):** All 6-seat/5-seat chairs, octagonal gondolas, Pattemouche red tram, platter pucks, and T-bars are 100% procedural `MeshPhongMaterial` boxes/tubes with zero weathering, metal PBR, or real reflections. (All 34 standard chairlifts are modeled as 5-seaters.)
  - **82 identical timber terminals across 41 aerial lifts (`src/lift-hall.js:485-506,806-813`):** Only `Cit Roc` gets `cit-roc.glb`. Flagship high-alpine gondolas (`Sestriere-Fraiteve`, `Cesana-Ski Lodge`, `Chalvet`, `Fournéous`, `Rocher de l'Aigle`) and the Pattemouche cable car all use the same rustic wooden shed roof. All 19 surface tows lack terminal housings or station nameplates.
  - **Overused RFID gantries (`src/gates.js:252-285`):** Every lift station — including **all 17 nursery magic carpets and 19 surface tows** — spawns the exact same 3-lane RFID turnstile bank and 4.37 m gantry; only 1 fence segment gets orange diamond netting (`gates.js:216`).
  - **Concrete ramp & snow-seam defects:** Boarding/exit snow aprons (`gates.js:18-109`) use flat `MeshLambertMaterial` (`solid`) instead of `snow-shader.js`, creating a sharp seam against groomed pistes; uphill/summit ramp abutments expose stark hollow grey concrete wedges and bright orange confetti warning rectangles (`15/soureous.webp`, `19/garnel.webp`).
  - **Magic carpet tunnels (`lift-stations.js:108-157`, `13/jolly.webp`, `17/claviere.webp`):** Segmented polygonal white arches with visible crease notches, bare primary-blue curbs, zero snow accumulation on roof, zero end housings, and daytime-blue glow at night.
  - **Static windsock (`lift-hall.js:819-834`) & bare pylons (`lift-stations.js:17-106`):** Zero tower numbers, signage, weathering, or windsock wind animation.
- **Fix Path:** Author **Blender-scripted multi-material PBR GLBs** (NOT Meshy — exact moving door/grip/seat/clearance tolerances!) for 3 lift carrier families (modern chair, Fraiteve gondola, Pattemouche tram) and 3 terminal shells (modern glass/steel gondola terminal, tram station, tow drive house); upgrade tower/gate/ramp materials to weathered PBR + `snow-shader.js`; strip 3-lane RFID gantries off magic carpets & surface tows; animate windsocks in TSL.

#### Rank 9 · Village & Mountain Hut Cloning, Empty Plazas & Italy–France Border Blindness
- **Impact:** High — undermines the core appeal of skiing an international 9-village Alpine domain (`tower.webp`, `10/france.webp`, `17/claviere.webp`, `la-baita.webp`, `19/pattemouche.webp`).
- **Observed / Verified:**
  - **8 of 9 bases have zero landmarks:** Only Sestriere has towers, Sant'Edoardo church, and 26 surveyed quarter buildings. Sauze d'Oulx (391 buildings), Jouvenceaux (435), Cesana Torinese (724), Pragelato (251), Borgata (47), Sansicario (213), Claviere (166), and Montgenèvre (454) have **zero churches/campanili, town squares, bridges, or regional architecture**.
  - **Montgenèvre (France) reads as Italy:** All **18 Montgenèvre village doors** display Italian names (`Caffè Luna`, `Tavole Sport`, `Hotel Larice` — `10/france.webp`, `src/entrances.js:5-9`); all 454 buildings use the exact same 4 Italian alpine GLBs; ordering French **`Tartiflette`** at `Les Anges`/`Les Terrasses` serves the exact same **polenta** 3D mesh (`baita.js:391`).
  - **19 mountain huts share 1 teleporting baita:** Only the nameboard text and shutter tint change across all 19 huts (identical layout, deck, dog, 4 baked diners, and server).
  - **9 bases share 1 teleporting skipass kiosk & 1 solitary red car:** Identical booth, clerk, 2 chatting NPCs, and lone red `car.glb` parked on bare snow at every base (`17/first-lift.webp`, `17/claviere.webp`).
  - **Empty village plazas & zero street life:** Piazza Agnelli (`tower.webp`) and all 8 other village centers are bare snowfields with **zero standalone streetlights**, zero benches, zero parked cars, zero snow-plow berms, zero resort buses, and zero mountain machinery (snowcats/snowmobiles).
- **Fix Path:** Fix French venue names in `entrances.js` (0 credits); add **Meshy Priority 1/2** regional building pack (Savoyard, Piedmontese stone/*lose*, Sansicario modernist, narrow shop cottage), regional church campanili/Montgenèvre landmark, second mountain hut shell, snowcat/snowmobile, and 2 additional vehicles/shuttle; add scripted streetlamp/bench/plow-berm village dressing kit.

#### Rank 10 · Floating/Buried Alpine Architecture, 41 m Hard LOD Pop & Meshy Footprint Stretching
- **Impact:** High — visible geometric breakage across sloped mountain villages and huts (`10/borgata.webp`, `10/france.webp`, `19/pattemouche.webp`, `21/impact.webp`).
- **Observed / Verified (Measured on `height.vl` + `detail.vl`):**
  - **Floating downhill buildings & huts:** **21 village buildings** (7 Meshy) drop past their basement skirt (worst: Sestriere `#98`, **17.29 m** drop); **6 of 19 mountain huts** float past `baitaShell`'s `-4.20 m` bottom — worst: Sestriere `La Baita` (**11.96 m** house drop, **8.10 m** deck drop!) and Borgata `La Tana della Volpe` (**8.69 m** house / **5.02 m** deck); **12 huts** expose raw unclad `baitaShell` below the `-1.2 m` rubble skirt.
  - **Buried uphill stories:** **223 village buildings** have an uphill corner rising `> 3.12 m` (>1 full floor) above center `H(x,z)` (worst: Sauze d'Oulx `#2387` at **+13.30 m**).
  - **41 m worst-case building hard pop (`scenery.js:210,246`):** `town()` only rebuilds after 146 m of player movement, while high detail cuts off at 185 m from `(bx, bz)`. Walking toward a building at 186 m brings the player to **41 m** from a flat procedural box before it abruptly pops into a different-silhouette Meshy GLB (and kills its window lights at night!).
  - **Extreme non-uniform stretching of unit Meshy buildings (`facades.js:61`):** `cabin.glb` stretches up to **2.56×** width / **2.48×** depth; `chalet.glb` **2.54×** width / **2.40×** depth (balconies protruding up to **3.42 m** past colliders); `hotel.glb` stretches up to **45 m** wide (aspect 1.35–3.07, dropping its single 1024² albedo to **~23 px/m**).
  - **Coplanar / intersecting meshes:** `lodges.js:334-348` draws procedural `rows.basement` up to `+0.08 m`, z-fighting the bottom 8 cm of all 2,219 Meshy buildings (and doubling basements during async load); `baitaShell()` plinth (`lodges.js:386`) pokes 1.5–2.0 cm outside `facade.js`'s side/rear mortar; `chalet.js` nameboard snow & planters intersect `facade.js` balcony rail/balusters; **45 overlapping building pairs** exist in `lines.buildings`.
- **Fix Path (0 Meshy credits + narrower cottage GLB):** Shrink `town()` rebuild threshold (`146 m` → `50 m`) or expand detail radius (`260 m`); dynamically size downhill foundations to `max(6.24, drop + 1.5)` on buildings & huts; clamp Meshy basement top to `-0.02 m`; retire `baitaShell()` and fix `chalet.js`/`facade.js` collisions; tighten `facade()` aspect tolerances once narrower/wider regional building GLBs exist.

---

### Tier P2 · Medium-Impact Craft, Interior & Environmental Dressing Gaps

#### Rank 11 · Interiors: 3 Cloned Rooms for 165 Doors, Primitive Props, Unshadowed Light & Broken Side Windows
- **Impact:** Medium-High — jarring tonal drop from the open alpine outdoors into cartoon-like rooms (`20/cafe.webp`, `17/hearth.webp`, `17/shop.webp`).
- **Observed / Verified:**
  - **165 enterable doors share 3 identical shells (`interiors.js:148-196`):** Only sign text, clerk outfit, and rug tint vary. Identical Italian art prints (`02.webp`/`04.webp`) and English counter text (`DAY PASS €65`, `ESPRESSO €2`) appear even in France.
  - **Broken side-window projection (`render.js:235-260`, `interiors.js:278-303`):** A single forward-facing `1280 × 512` `RenderTarget` is cropped across **all 5 windows** — including perpendicular left/right walls — with **35% UV overlap** duplicating street buildings across adjacent panes, frozen between 30-minute ticks, and rendered untonemapped.
  - **Primitive props & unused GLBs:** **67% of shop skis (8/12) and 71% of shop snowboards (20/28)** are still flat boxes/spheres instead of `ski.glb`/`snowboard.glb`/`freestyle.glb` (`interiors.js:551-614`); counter helmets are colored spheres with a painted highlight dot; symmetrical bottle grids (`42` identical cylinders), `144` box books, `18`-icosahedron flower blobs, blocky espresso machine, and 33 triangle-cone hearth flames (`17/hearth.webp`); flat painted rug shows uniform specular sheen; zero cast shadows (only coplanar `y = 0.014` contact-alpha decals piercing table pedestals); clerks wear ski helmets/goggles indoors.
- **Fix Path:** Load `ski.glb`/`snowboard.glb`/`freestyle.glb` on 100% of shop racks; render 3 directional window cameras (or cubemap) through tone mapping; enable real interior shadow casting + matte fabric rug PBR + animated shader hearth fire; replace espresso machine/furniture/books/bottles with crisp Blender-scripted or CC0/CC BY hard-surface kits; give clerks bare-head portraits.

#### Rank 12 · Empty Pistes: Zero Snowmaking, Safety Netting, Trailhead Boards or Snowpark Dressing
- **Impact:** Medium — long alpine descents feel cleaner and starker than a real Italian/French ski resort (`12/fork.webp`, `15/skyline.webp`, `12/webp`).
- **Observed / Verified:** Beyond fork signs (`piste-signs.js`) and 52 m edge poles (`scenery.js:295-311`), all 459 pistes have **zero** snow cannons/lances, zero orange B-nets/catch fences on exposed turns or beginner zones (`12.webp`), zero hazard mattresses on trees/towers near runs, zero trailhead resort map boards, zero summit crosses/altitude boards, and zero snowpark features.
- **Fix Path:** Add **Meshy Priority 1/3** snow cannon + patrol sled/trailhead board + modular scripted B-net fences & tower pads near junctions, steep drop-offs, and beginner bases.

#### Rank 13 · Fitting Room, Title Screen & Mobile HUD Polish
- **Impact:** Medium — the very first screens a stranger sees (`21/lou.webp`, `21/celine.webp`, `index.html`).
- **Observed / Verified:**
  - **Fitting room (`src/fitting-room.js:25-97`):** Forced WebGL 2, `NoToneMapping`, 6.8× total direct light intensity clipping dyed clothing, zero `scene.environment`, zero cast shadows (CSS oval blob over blurred static `/art/04.webp`), completely static A-pose (no idle breathing), detached snowboard floating in mid-air, and unreachable from the in-game Pause menu (`main.js:430-446`).
  - **Title screen (`index.html:32-34`, `main.js:72-163`, `lobby.css:2-4`):** Static 4-photo slideshow + 145 flat 2D `ctx.arc` white circles instead of live 3D resort view; `lobby.css:3` (`transition: none`) breaks slide crossfades; `<progress max="7">` jumps in coarse 14% increments.
  - **HUD performance & mobile traps (`style.css:122,594,1135-1138`):** Heavy `backdrop-filter: blur(10px–12px)` over live 3D canvas on all devices including phones; `#volume` mute button hidden (`display: none`) on viewports `<= 630 px`; `hud()` rebuilds `#radar` + `innerHTML` every 140 ms.
- **Fix Path (0 Meshy credits):** Fix fitting-room lighting, tone mapping, IBL, shadows, idle breathing, grounded board rack, and Pause-menu access; restore title crossfade (or live 3D backdrop); strip `backdrop-filter` on mobile/coarse-pointer; keep `#volume` reachable on narrow phones.

#### Rank 14 · Sestriere Landmarks & Piazza Storefront Finish
- **Impact:** Medium — Sestriere is the flagship spawn village (`tower.webp`, `piazza.webp`, `15/noleggio.webp`, `17/lanterns.webp`).
- **Observed / Verified:**
  - `towers.js` (Torre Rossa & Torre Bianca) use smooth untextured matte vertex-colored stucco with flat boxy windows and no base terraces/lighting.
  - `church.glb` (`scripts/church.py:73-80`) puts gneiss masonry, bronze doors, iron ridge cross, recessed windows, and snow cap onto **1 single `roughness: 0.89, metallic: 0` material** (512² procedural texture) with no parvis paving.
  - `shopfronts.js` renders flat non-parallaxed cartoon window wallpaper separated from the stone wall behind it by a visible black void (`15/noleggio.webp`, `17/lanterns.webp`), and `piazza.js:35-52` stepped awnings hover awkwardly above sloping arcade entrances; `door-glass.js:69-95` shifts surface glass glare *with* interior parallax UVs.
- **Fix Path (0 Meshy credits):** Split `church.py` into multi-material PBR (rough stone + normal, metallic bronze/iron, snow); add stucco normal/roughness + warm emissive windows to `towers.js`; recess shopfront frames flush into walls, separate fixed glass Fresnel reflection from interior parallax in `door-glass.js` & `shopfronts.js`, and ground Piazza Agnelli with paved apron/curbs/lamps.

#### Rank 15 · Mountain Hut Terrace Hero Props & Unused Equipment GLBs
- **Impact:** Medium — close-up dining camera studies the terrace table and deck directly (`la-baita.webp`, `terrace.webp`).
- **Observed / Verified:**
  - 14-capsule surface-nets dog (`terrace-life.js:331-395`) looks blobby up close; food dishes are clusters of spheres/toruses/boxes (`baita.js:329-397`, `terrace-life.js:589-711`); beer/spritz glasses are opaque matte Lambert cylinders; helmets/backpacks/gloves on benches are primitives; terrace ski racks and skipass ski rack (`skipass-rack.js`, `terrace-life.js:145-182`) ignore `ski.glb`/`snowboard.glb`; `chalet.js` right rail (flat `solid` boxes) clashes with `baita.js` left rail (bump-mapped `timber`), and balcony planters use solid colored spheres (`chalet.js:33-41`).
- **Fix Path:** Reuse `ski.glb`/`snowboard.glb` on terrace & skipass racks (0 credits); unify rails & upgrade drink glasses to refractive PBR; add **Meshy Priority 1/3** `dog-retriever.glb`, hero alpine dishes (`polenta`, `tartiflette`, `tagliatelle`), and sculpted evergreen planters.

---

### Tier P3 · Secondary Polish & Edge-Case Refinements

#### Rank 16 · Road Corridor & Driving Mode Visuals
- **Impact:** Low-Medium — experienced during the Sestriere–Montgenèvre pass drive (`10/car.webp`, `10/france.webp`).
- **Observed / Verified:** `scenery.js:150-186` draws a blurry 9 m asphalt ribbon with floating white dash lines (`+0.192 m` vs `+0.161 m` road) and minimal red/white delineator posts — zero guardrails, snowplow berms, road signs, bridges/tunnels, or oncoming traffic. `car.glb` slides along the spline with static non-rotating wheels, no headlights/taillights, no tire spray/exhaust, and opaque dark windows with no driver.
- **Fix Path:** Add snowplow verge berms, guardrails, and road signs procedurally; separate wheel meshes & emissive headlights/taillights on `car.glb` in Blender; add **Meshy Priority 2** secondary vehicles & resort shuttle.

#### Rank 17 · Steep-Slope Terrain Contour Striping & Distant Village Clusters
- **Impact:** Low-Medium — visible on steep bare faces (`15/soureous.webp`, `16/sunset.webp`) and mid-range valley looks (`21/impact.webp`, `12/alpenglow.webp`).
- **Observed / Verified:** Steep off-piste slopes exhibit subtle diagonal/horizontal contour striping (5 m DEM/spline quantization + normal sampling stride in `terrain.js:305-327`); distant villages outside 185 m read as ungrounded clusters of identical tan shoeboxes sitting on bare snow without connecting roads, yards, or garden trees (`21/impact.webp`).
- **Fix Path (0 Meshy credits):** Smooth steep-face normal derivative/micro-strata blending in `terrain.js`; widen village garden tree clustering (`woods.js:319-339`) and add subtle ground-apron/road-network tinting around village footprints.

#### Rank 18 · Underused Shipped GLB Budget & Oversized Far LODs
- **Impact:** Low-Medium (efficiency + visual variety at 0 credit cost).
- **Observed / Verified:**
  - `rider.glb` (604.8 KB, 14.5k tris, 1536² — highest-detail character mesh) is **only** visible when player keeps default `cut=0 && dye=0`.
  - `kenji.glb` (2,518 t far) and `mara.glb` (2,489 t far) carry **2.7×** heavier distant LODs than the other 8 portraits (~924 t), and `pietro.glb` near mesh is 12,224 t vs ~7,300 t for peers.
  - `ski.glb`, `snowboard.glb`, and `freestyle.glb` sit unused on skipass racks, terrace racks, gondola ski quivers, and 67–71% of shop interior racks.
- **Fix Path (0 Meshy credits):** Enable `rider.glb` as a selectable hero cut/recolor option; re-decimate `kenji`/`mara` far LODs cleanly to ~950 t; wire `ski.glb`/`snowboard.glb`/`freestyle.glb` onto every rack across the resort.

---

## 4. Whole-Resort Coverage Matrix (All 9 Bases)

| Base | Country | Elev | Runs / Lifts / Huts | Buildings (Meshy / Proc) | Unique Landmarks | Major Visual Gaps Specific to Sector |
|---|---|---:|---|---:|---|---|
| **Sestriere** | Italy | 2,035 m | 57 / 9 / 3 | 385 (275 / 110) | Torre Rossa, Torre Bianca, Sant'Edoardo, 26 Quarter blocks, Cit Roc canopy | Empty Piazza Agnelli snow desert; matte tower/church materials; Fraiteve gondola uses wooden shed; `La Baita` floats -11.96 m; building `#98` floats -17.29 m; 275 Meshy houses dark at night. |
| **Borgata** | Italy | 1,840 m | 52 / 10 / 4 | 47 (22 / 25) | None | Cloned Sestriere kiosk/car; `La Tana della Volpe` floats -8.69 m; >53% buildings still procedural boxes; no historic Piedmontese stone/*lose* vernacular. |
| **Pragelato** | Italy | 1,600 m | 1 / 1 / 0 | 251 (196 / 55) | None | Pattemouche cable car (`03.webp` target) uses flat Phong red box + tiny timber shack; village lacks alpine stone campanile, river/bridge & hamlet massing; giant stretched `hotel.glb` dominates arrival. |
| **Sauze d’Oulx** | Italy | 1,509 m | 111 / 17 / 4 | 391 (284 / 107) | None | Largest Italian piste hub yet zero historic village core/church landmark; building `#2387` buried +13.30 m uphill; `La Marmotta` floats -6.95 m; 5 magic carpets with full RFID turnstile gantries. |
| **Jouvenceaux** | Italy | 1,380 m | 0 / 0 / 0 | 435 (313 / 122) | None | Dense 435-building valley village with zero unique chapel/fountain/street architecture; 72% Meshy buildings dark at night; empty snow streets. |
| **Sansicario** | Italy | 1,700 m | 59 / 9 / 2 | 213 (152 / 61) | None | Missing iconic 1970s stepped modernist Sansicario architecture; wide ridges exposed to repeated "snow-muffin" boulders (`15/skyline.webp`); 4 magic carpets with full RFID gantries. |
| **Cesana Torinese** | Italy | 1,354 m | 12 / 4 / 0 | 724 (563 / 161) | None | Largest building count in the resort (724) yet zero valley church/river bridge/town center; Cesana-Ski Lodge gondola uses rustic timber hall; 563 buildings dark at night. |
| **Claviere** | Italy | 1,760 m | 61 / 6 / 4 | 166 (103 / 63) | None | Cloned Sestriere kiosk/car directly beside glowing-at-night blue plastic Baby carpet tunnel (`17/claviere.webp`); no Italy–France border markers/customs cue; `Chalet Col Saurel` floats -6.12 m. |
| **Montgenèvre** | **France** | 1,850 m | 106 / 23 / 2 | 454 (311 / 143) | None | **Border blindness:** all 18 village doors carry Italian names (`Caffè Luna`, `Tavole Sport`); zero French Savoyard building styles or village obelisk/church; 5 gondolas/mixed lifts use identical timber hall; `Tartiflette` serves polenta mesh; `Les Terrasses` floats -5.31 m. |

---

## 5. Recommended Execution Order (Maximum Lift per Dollar)

Following `opengame-look` (*global causes before per-map tuning*, *materials before props*) and `opengame-assets` (*prove one route end-to-end before a batch*):

1. **Phase 0 · Zero-Credit Global Pipeline & Bug Fix Pass (Fixes Ranks 1–4, 6-code, 7, 10, 11-code, 13, 14, 18):**
   - Add sky/room PMREM `scene.environment` + unified tone curve across WebGPU/WebGL 2/Balanced/Performance/Interiors/Fitting Room.
   - Re-cook all 26 existing Meshy GLBs offline (`scripts/resort_models.py`, `pietro.py`): preserve & grade PBR normal/ORM maps, recalculate normals (`oppNrm -> 0%`), lift dark albedos (`softboot`, portraits, pants), paint night window emissive masks on the 4 building GLBs, rebuild `guests.glb` with UV-atlas heads.
   - Fix `wardrobe.js` dye math/waist cut, `terrace-life.js` `company()` GLB baking bug, `glazing()`/`vapour()`/`shopfronts.js`/`facade.js` night-glow bugs, lit powder mist shader, 41 m building LOD pop, floating downhill foundations, Montgenèvre French door names, 100% GLB ski/board racks, and Fitting Room presentation.
2. **Phase 1 · Blender-Scripted Hard-Surface PBR Packs (0 Meshy credits — Fixes Ranks 6-gear, 8, 11-props):**
   - Modern chairlift, Fraiteve gondola, and Pattemouche tram PBR GLBs + 3 modern lift terminal canopies (replacing 82 identical timber sheds).
   - Crisp snowboard/ski bindings, ski poles, magic carpet end-hoods, village streetlights/benches, café espresso machine, and ski-shop counter helmets.
3. **Phase 2 · Targeted Meshy Waves (See [Meshy Asset Inventory](meshy-asset-inventory.md) — Fixes Ranks 5, 6-accessories/heads, 9, 12, 15, 16):**
   - **Wave 1 (~270–300 cr):** Alpine boulders (2), winter larches (2), sleeping golden retriever, articulated gloves, freeride backpack, snowcat groomer, patrol snowmobile, snow cannon.
   - **Wave 2 (~360–420 cr):** Regional architecture (Savoyard chalet, Montgenèvre residence, Piedmontese *lose* house, Sansicario modernist block, narrow cottage), regional landmarks (alpine campanile, Montgenèvre landmark), bare heads for Kenji & Céline, 2 additional slope rider heads, 2 additional vehicles/shuttle.
   - **Wave 3 (~210–270 cr):** Hero alpine dishes (polenta, tartiflette, tagliatelle), winter planters, standalone helmet/beanie wipeout props, second high-altitude mountain hut shell, patrol toboggan/trailhead board.
