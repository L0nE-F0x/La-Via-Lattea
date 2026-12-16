# Via Lattea · Meshy Asset Inventory & Acquisition Priority Plan

**Department:** Visual Audit<br>
**Baseline Audited:** Commit `f8bbfec` (Checkpoint 21)<br>
**Date:** 16 December 2026<br>
**Credits Spent by This Audit:** **0** (read-only audit; no generation calls made)<br>
**Checkpoint 23 update** — Phase 1 shipped at `a25a288`. The following tables describe the original audit. All 26 archived sources had normal and metallic/roughness maps. None had a separate AO texture. The graded maps now ship on the 26 originals and the first two wave 1 models, `boulder-granite` and `boulder-slab`. These new assets cost 60 credits combined. See [Cresta](../HANDOFF.md#checkpoint-23--phase-2-begins-on-cresta) and the [offline export instructions](../README.md#rebuilding-the-character-lift-and-scenery-models).<br>
**Checkpoint 25 update** — Wave 1 models 3 and 4 now ship. The golden larch uses 2,480 triangles and the bare larch uses 2,299. Together they add 802 KiB and cost 60 credits, bringing Wave 1 to 120 credits for four models. See [the forest handoff](../HANDOFF.md#checkpoint-25--through-the-larches) and [the Sauze d’Oulx gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-25).<br>
**Companion Documents:** [Resort-Wide Visual Audit](visual-audit.md) · [Phase 1 Sestriere Integration Visual Checks](phase1-sestriere-visual-checks.md)

---

## 1. Executive Summary & Historical Spend Accounting

Via Lattea currently ships **29 GLB files totalling 11,308.5 KiB (11.04 MiB)** in `public/`:

| Source Category | Files | Total Size | Historical Meshy Credits | Notes |
|---|---:|---:|---:|---|
| **Meshy 7.5/7 text-to-3D (CP 9)** | 1 (`pietro.glb`) | 696.0 KiB | **30** | Generated 15 Dec 2026; private text-to-3D, no image uploads, off Community. |
| **Meshy text-to-3D batch (CP 10)** | 25 | 9,877.9 KiB | **750** | Generated 16 Dec 2026 (25 × 30 credits); 9 portraits, 4 outfits, 5 equipment, 1 car, 2 conifers, 4 buildings. |
| **Derived LOD pack (Blender)** | 1 (`guests.glb`) | 104.6 KiB | **0** | Vertex-colored low-poly pack derived from 18 of the Meshy GLBs (`scripts/crowd.py`). |
| **Original Blender models** | 2 (`church.glb`, `cit-roc.glb`) | 630.0 KiB | **0** | Authored procedurally in Blender (`scripts/church.py`, `scripts/cit_roc.py`). |
| **Total Shipped** | **29** | **11,308.5 KiB (11.04 MiB)** | **780** | Checkpoints 11–21 spent **0** credits. Approved 780-credit allowance is fully spent. |

### Key Inventory Conclusions

1. **Zero Dead Files, Significant Underutilization:** All 29 GLBs are referenced in `src/`, and there are **zero duplicate embedded image hashes** across bundles. However, several paid assets are severely underused: `rider.glb` (1536² hero mesh) vanishes the instant a player changes coat color/cut; `nico.glb` sits in two dead crowd slots; 5 paid portraits never appear on slopes; and `ski.glb`/`snowboard.glb`/`freestyle.glb` are absent from 67–71% of shop displays and 100% of terrace, skipass, and gondola racks.
2. **Every Existing Meshy Asset Needs an Offline PBR & Normal Re-Cook (0 Credits):** `scripts/resort_models.py:305-316` and `scripts/pietro.py:24-35` discard all source normal, roughness, metalness, and AO maps from the private `source.glb` files and skip `bmesh.ops.recalc_face_normals()` on near meshes. As a result, **100% of the 26 Meshy GLBs are albedo-only** and **13 of 26 have 3%–19.9% opposed vertex normals**. Re-cooking the existing offline sources is the single highest-ROI asset action — at **0 Meshy credits**.
3. **Disciplined Meshy vs. Hard-Surface Split for New Assets:** Per `opengame-assets` (*generated meshes excel at organic silhouettes, natural forms, characters, and large varied buildings/vehicles, but top out at "passable" for arm's-length exact hard surfaces*), this plan reserves new Meshy credits strictly for **28 prioritized organic/scenery/character/vehicle assets** across 3 phased waves (~840–990 estimated credits total, starting with a high-impact **Wave 1 of 10 assets / ~300 credits**), while explicitly routing lift carriers, lift terminals, bindings, ski poles, RFID gates, interior café machinery, and tileable wall scans to **Blender scripts or CC0/CC BY sources** so zero credits are wasted.

---

## 2. Complete Inventory of Existing Shipped GLBs (All 29 Files)

All metrics below were measured directly from the shipped binary GLB files in `public/` (`positions`, `normals`, `indices`, UV-sampled embedded JPEG texels, and glTF material definitions).

### 2.1 Existing Meshy Assets — Portraits (10 Models · 300 Credits · 4,760.7 KiB)

All 10 portrait GLBs export 2 meshes (`Near` with `Speak`/`Blink` morph targets + `Distant` LOD, switching at 12 m in `src/portraits.js:313-314`), **albedo-only JPEG**, `metallic: 0`, flat scalar `roughness: 0.74` (`pietro: 0.76`), **0 normal/MR/AO maps**.

| File | Size | Near / Far Tris | Tex | UV-Mean sRGB (Lin Y) | UV `<0.04` | Opp. Norm (Near / Far) | Call Sites & Role | Utilization & Grade | Observed Defects |
|---|---:|---:|---:|---|---:|---:|---|---|---|
| `pietro.glb` | 696.0 KiB | 12,224 / 1,450 | 1024² | `[109, 86, 79]` (`0.190`) | 42.4% | 2.7% / **7.9%** | `portraits.js:295-298` (`riders[1]`, `villagers[0][1]`, `villagers[1][2]`) | Active · **Needs PBR Re-cook** | Matte 0.76 goggle lens & helmet; dark neck-to-snood seam (`pietro.webp`); heaviest portrait (1.6× peers); not player-selectable. |
| `alessio.glb` | 382.8 KiB | 6,968 / 924 | 768² | `[77, 56, 46]` (`0.081`) | **59.9%** | 3.3% / **9.4%** | `rider-kit.js:4` (player), `portraits.js:298` (`riders[0,3]`) | Active · **Needs PBR Re-cook** | Goggles permanently over eyes (`lid=0`, no blink); crushed black helmet (59.9% `<0.04`); matte orange lens (`via-lattea-11.jpg`). |
| `celine.glb` | 440.4 KiB | 7,784 / 921 | 768² | `[66, 48, 45]` (`0.076`) | **70.4%** | **5.5% / 17.0%** | `rider-kit.js:7` (player helmet & lodge!), `portraits.js:295-298` | Active · **Needs PBR Re-cook** | **17.0% opposed normals on far LOD**; crushed dark helmet/hair (`0.076` linY); lacks bare lodge head (wears helmet dining/indoors). |
| `kenji.glb` | 542.9 KiB | 7,707 / **2,518** | 768² | `[100, 81, 74]` (`0.187`) | 48.9% | **8.0% / 10.0%** | `rider-kit.js:5` (player helmet & lodge!), `portraits.js:295,298` | Active · **Needs PBR Re-cook** | **8–10% opposed normals**; oversized 2,518 t far LOD (2.7× peers); lacks bare lodge head. |
| `lou.glb` | 413.6 KiB | 7,214 / 924 | 768² | `[126, 109, 102]` (`0.280`) | 26.0% | 1.2% / 4.4% | `rider-kit.js:6` (player), `portraits.js:298` (`riders[2,5,7]`) | **Over-cloned** · **Needs PBR Re-cook** | Cloned into **3 of 8** slope/lift rider slots (`19/garnel.webp` twins); pink goggles matte plastic (no blink, `lid=0`); never in `villagers`. |
| `gioia.glb` | 418.5 KiB | 7,276 / 922 | 768² | `[100, 48, 43]` (`0.103`) | **73.3%** | 3.8% / **11.1%** | `portraits.js:295-296` (villagers), `rider-kit.js:6` (Lou lodge head) | Underused · **Needs PBR Re-cook** | Never on slopes (`riders`); 73.3% UV `<0.04` (crushed dark burgundy beanie); 11.1% far opposed normals. |
| `mara.glb` | 553.7 KiB | 7,167 / **2,489** | 768² | `[181, 130, 105]` (`0.325`) | 1.6% | **12.9% / 11.9%** | `portraits.js:295-296` (`villagers[0][7]`, `[1][1]`) | Underused · **Needs PBR Re-cook** | **12.9% near / 11.9% far opposed normals**; oversized 2,489 t far LOD; never on slopes or selectable. |
| `matteo.glb` | 437.0 KiB | 7,470 / 924 | 768² | `[71, 61, 48]` (`0.089`) | **63.9%** | 0.6% / 0.5% | `portraits.js:295-296` (`villagers[0][3]`, `[1][4]`) | Underused · **Needs PBR Re-cook** | Clean normals, dark crushed beanie (63.9% `<0.04`); never on slopes or selectable. |
| `nico.glb` | 447.1 KiB | 7,408 / 924 | 768² | `[63, 48, 42]` (`0.078`) | **71.5%** | 0.4% / 0.1% | `portraits.js:295-296` (`[0][0]`, `[1][0]` DEAD; `[1][6]` active), `rider-kit.js:4` (Alessio lodge head) | **Underused (2 dead slots)** · **Needs PBR Re-cook** | `id=0` is never assigned to crowd/residents (`1..7`), so 2 of 3 villager slots are dead; 71.5% UV `<0.04` black beanie. |
| `noemie.glb` | 424.8 KiB | 7,100 / 924 | 768² | `[128, 84, 27]` (`0.165`) | 33.3% | 2.0% / 4.3% | `portraits.js:295-296` (`villagers[0][5]`, `[1][7]`) | Underused · **Needs PBR Re-cook** | Good face/mustard beanie contrast; matte uniform roughness; never on slopes or selectable. |

### 2.2 Existing Meshy Assets — Outerwear & Equipment (9 Models · 270 Credits · 2,565.9 KiB)

All 9 GLBs are single-mesh, **albedo-only JPEG**, `metallic: 0`, flat scalar roughness, **0 normal/MR/AO maps**.

| File | Size | Tris | Tex | Rough | UV-Mean sRGB (Lin Y) | UV `<0.04` | Opp. Norm | Call Sites & Role | Utilization & Grade | Observed Defects |
|---|---:|---:|---:|---:|---|---:|---:|---|---|---|
| `rider.glb` | 604.8 KiB | 14,500 | 1536² | 0.78 | `[129, 77, 58]` (`0.191`) | 46.8% | 0.2% | `rider-kit.js:44`, `wardrobe.js:109` (player default `cut=0,dye=0` ONLY) | **Underused** · **Needs PBR Re-cook** | Clean normals, strong silhouette, but plastic matte sheen (no fabric normal/roughness); discarded whenever player customizes coat cut or color. |
| `shell.glb` | 391.4 KiB | 9,199 | 1024² | 0.78 | `[105, 113, 123]` (`0.297`) | 48.7% | 0.3% | `wardrobe.js:87` (crowd & player) | Active · **Needs PBR Re-cook** | Baked dark shoulder yokes & dark pants force `wardrobe.js` 5.7×–11× linear dye boost; blurry zipper detail close-up (`pietro.webp`). |
| `puffer.glb` | 400.2 KiB | 9,199 | 1024² | 0.78 | `[150, 149, 147]` (`0.464`) | 14.2% | 0.2% | `wardrobe.js:87` (crowd & player) | Active · **Needs PBR Re-cook** | Quilted baffles read flat without normal map; vertex-color dye creates bright flat plastic sheen (`21/lou.webp`). |
| `anorak.glb` | 382.6 KiB | 9,200 | 1024² | 0.78 | `[136, 135, 133]` (`0.428`) | 46.3% | 0.1% | `wardrobe.js:87` (crowd & player) | Active · **Needs Texture Clean + PBR** | **Baked teal sleeve bands** clash when dyed (orange × teal = murky green in `21/fraiteve.webp`); near-black pants (`~0.115` lin) force 11× boost; waist cut clips hem. |
| `softboot.glb` | 125.5 KiB | 1,760 | 640² | 0.69 | `[44, 45, 48]` (`0.043`) | **79.4%** | **7.3%** | `people.js:250` (snowboarders & walkers) | Active · **Needs PBR Re-cook** | **Severe crushed albedo** (93.1% `<0.08`, 79.4% `<0.04` — reads as black lump in shadow); **7.3% opposed normals**. |
| `hardboot.glb` | 159.6 KiB | 1,840 | 640² | 0.43 | `[113, 111, 113]` (`0.301`) | 43.5% | **13.9%** | `people.js:248-250` (skiers & lift riders) | Active · **Needs PBR Re-cook** | **13.9% opposed normals**; uniform 0.43 roughness across plastic shell, rubber sole, and metal buckles (zero metallic channel). |
| `ski.glb` | 119.6 KiB | 860 | 768² | 0.38 | `[84, 88, 144]` (`0.143`) | 11.2% | 0.0% | `people.js:261`, `travelling-gear.js:32`, `interiors.js:554` (33% of shop racks) | **Underused** · **Passable (add PBR)** | Clean geometry (0.0% oppNrm), but unused on 67% of shop skis, terrace racks, skipass rack, and gondola ski quiver; lacks metallic edges/bindings. |
| `snowboard.glb` | 245.0 KiB | 1,700 | 1024² | 0.39 | `[62, 111, 127]` (`0.222`) | 29.7% | 0.4% | `people.js:1020`, `travelling-gear.js:46`, `interiors.js:585` (29% of shop racks) | **Underused** · **Passable (add PBR)** | Good Glacier deck shape/print; unused on 71% of shop boards & terrace racks; flat scalar roughness without clearcoat/edge metal. |
| `freestyle.glb` | 137.2 KiB | 1,380 | 768² | 0.43 | `[80, 79, 66]` (`0.182`) | 57.8% | 2.4% | `people.js:1020`, `travelling-gear.js:46`, `interiors.js:585` | **Underused** · **Passable (add PBR)** | Clean twin-tip deck; 2.4% oppNrm; flat matte 0.43 topsheet without clearcoat or metallic edge. |

### 2.3 Existing Meshy Assets — Scenery, Buildings & Vehicle (7 Models · 210 Credits · 3,247.3 KiB)

All 7 GLBs are single-mesh, **albedo-only JPEG**, `metallic: 0`, flat scalar roughness, **0 normal/MR/AO/emissive maps**.

| File | Size | Tris | Tex | Rough | UV-Mean sRGB (Lin Y) | Opp. Norm | Call Sites & Role | Utilization & Grade | Observed Defects |
|---|---:|---:|---:|---:|---|---:|---|---|---|
| `car.glb` | 935.3 KiB | 19,200 | 1536² | 0.32 | `[93, 66, 67]` (`0.145`) | 1.3% | `vehicle.js:254`, `render.js:62` (1 instance teleported to active base) | Active · **Needs Rework / PBR** | Single static mesh (wheels can't spin/steer); uniform `R=0.32, M=0` across glossy paint, matte tyres, chrome grille & opaque dark glass; no headlights/taillights or driver; heaviest single GLB (935 KB). |
| `spruce.glb` | 245.1 KiB | 2,747 | 768² | 0.86 | `[69, 75, 64]` (`0.131`) | **9.2%** | `woods.js:180-207` (capped 24 desktop / 12 mobile; 1 in 5 close trees) | **Underused** · **Needs PBR Re-cook** | **9.2% opposed normals**; 68.1% UV `<0.04` dark needles; great volumetric silhouette vs alpha-cards, but heavily under-instanced (80% of close spruces stay flat cards). |
| `fir.glb` | 251.6 KiB | 2,598 | 768² | 0.86 | `[76, 85, 79]` (`0.102`) | **19.9%** | `woods.js:180-207` (capped 24 desktop / 12 mobile; 1 in 5 close snowy trees) | **Underused** · **Needs Normal Fix + PBR** | **Worst opposed-normal rate in repo (19.9%)** — 1 in 5 vertices inverted; dark albedo (`0.102` linY); under-instanced like `spruce.glb`. |
| `chalet.glb` | 434.1 KiB | 6,300 | 1024² | 0.84 | `[95, 79, 69]` (`0.119`) | **8.0%** | `facades.js:13` (`601` runtime buildings, 2F) | Active · **Needs Night Emissive + PBR** | **8.0% opposed normals**; **no night emissive map** (goes pitch-black at night despite warm orange daytime-painted windows); stretched up to 2.54× horizontally; 3.42 m balcony overhang past collider. |
| `cabin.glb` | 447.5 KiB | 5,800 | 1024² | 0.83 | `[117, 105, 93]` (`0.197`) | 3.5% | `facades.js:13` (`729` runtime buildings, 2F) | Active · **Needs Night Emissive + PBR** | 3.5% oppNrm; **no night emissive map**; stretched up to 2.56× horizontally; crushed ground-floor joinery setback distorts UVs (`resort_models.py:274`). |
| `lodge.glb` | 489.9 KiB | 7,198 | 1024² | 0.84 | `[122, 101, 79]` (`0.174`) | **11.8%** | `facades.js:10` (`687` runtime buildings, 3F) | Active · **Needs Night Emissive + PBR** | **11.8% opposed normals**; **no night emissive map**; uniform matte 0.84 across snow, glass, stone & timber; balconies warp under 2.21× depth stretch. |
| `hotel.glb` | 447.5 KiB | 7,400 | 1024² | 0.82 | `[116, 101, 90]` (`0.203`) | 3.6% | `facades.js:8` (`202` runtime buildings, 5F) | Active · **Needs Night Emissive + PBR** | 3.6% oppNrm; **no night emissive map**; stretched up to 45 m wide (**~23 px/m** blurry facade texel density); overhangs 3.04 m past collider. |

### 2.4 Non-Meshy Shipped GLBs (3 Files · 0 Credits · 734.6 KiB)

| File | Size | Tris | Origin & Call Site | Grade & Defects |
|---|---:|---:|---|---|
| `guests.glb` | 104.6 KiB | 4,012 (18 meshes) | Derived in `scripts/crowd.py`; loaded by `crowd-lod.js:85` | **Needs Rebuild (0 cr):** 0.0% oppNrm, compact 105 KB, **but** all 10 heads (`170 t`) and 2 boots (`72 t`) are convex-hull faceted eggs with smeared vertex colors and no UVs; rebuild with low-poly UV-mapped heads sharing a single 512² packed atlas. |
| `church.glb` | 391.7 KiB | 5,135 | Blender script `scripts/church.py`; loaded by `church.js:5` | **Needs Multi-Material PBR Split (0 cr):** Clean 0.0% oppNrm geometry of Sant'Edoardo, **but** combines stone, bronze doors, iron cross, glass, and snow onto 1 flat `roughness: 0.89, metal: 0` material (512² procedural gneiss). |
| `cit-roc.glb` | 238.3 KiB | 2,144 / 360 | Blender script `scripts/cit_roc.py`; loaded by `lift-hall.js:667` | **Needs Texture/PBR Upgrade (0 cr):** Clean 0.0% oppNrm Leitner canopy shell, **but** 0 textures (pure vertex-colored enamel `R=0.38, M=0.12`); adding metallic/roughness/weathering detail & specular glass panes will lift Sestriere's hero station. |

---

## 3. Zero-Credit Upgrade Plan for Existing Meshy Assets (Do First!)

Before spending a single new Meshy credit, re-running the offline Blender scripts against the private `source.glb` archive fixes **Ranks 1, 3, 4, and 18** across all 26 already-paid models:

1. **Preserve & Grade PBR Maps (`scripts/resort_models.py`, `scripts/pietro.py`):** Import Meshy's normal, metallic, roughness, and AO maps instead of deleting them. Clamp dielectric metalness to `0`, keep metal only on bare hardware/buckles/edges/trim, halve raw normal-map tilt where noisy, and enforce per-family roughness bands (`skin/wool 0.72–0.85`, `technical fabric 0.58–0.72`, `stone/timber 0.78–0.92`, `paint/board clearcoat 0.28–0.42`, `goggle/car glass 0.06–0.15`, `rubber tyres 0.80–0.90`).
2. **Recalculate Outward Normals Everywhere:** Add `bmesh.ops.recalc_face_normals()` AFTER `trim()`, `simplify()`, and `fit()` for every asset and add an assertion in `scripts/models.test.mjs` failing if opposed normals exceed **0.5%**.
3. **Grade Crushed Dark Albedos & Clean Dye Targets:** Lift `softboot.glb` (`linY 0.043` -> `>= 0.09`), dark beanies/helmets (`celine`, `nico`, `alessio`, `gioia`, `matteo`), and trouser zones on `shell`/`puffer`/`anorak` (neutral mid-greyscale so `wardrobe.js` uses safe `0.8–1.2×` tinting instead of `11×`); remove the baked teal sleeve stripes from `anorak.glb`.
4. **Bake Window-Only Emissive Masks on the 4 Building GLBs:** Add an `emissiveTexture` (black outside window glass, warm amber/ivory inside selected panes) on `chalet`, `cabin`, `lodge`, and `hotel`, wired to `daylight.js`'s `darkness` uniform in `facades.js`.
5. **Split `car.glb` Wheels & Lights + Trim Oversized Far LODs:** Separate the 4 wheels into child nodes in `resort_models.py` for driving spin/steer, add emissive headlight/taillight mask, and re-decimate `kenji.glb`/`mara.glb` far LODs from ~2,500 t down to ~950 t (saving ~240 KB).

---

## 4. New Asset Acquisition Plan (Prioritized)

### 4.1 Hard-Surface Boundary: What Must **NOT** Use Meshy Credits

Per `opengame-assets` (*"Generated meshes top out at 'passable' for exact hard surfaces... generate bodies, far props, large forms and variety; take what the player holds from licensed artists' models or author it"*), the following visual gaps should **NOT** be generated with Meshy — use **Blender scripts** (matching `scripts/cit_roc.py` & `scripts/church.py`) or **licensed CC0 / CC BY PBR assets**:

| Asset Class Needed | Why NOT Meshy | Recommended Authoring Route (0 Credits) |
|---|---|---|
| **Lift Carriers** (modern 6-seat chair, Fraiteve 8-seat gondola, Pattemouche red tram, platter/T-bar) | Requires exact animated sliding/swinging door leaves, cable-grip pitch pivots, seat-offset clearances (`models.test.mjs:129-174`), clean planar glass, and crisp steel frames. | Blender-scripted multi-material PBR GLBs (`scripts/carriers.py`) with metallic steel, brushed aluminium, vinyl cushions, and `darkness`-aware refractive glazing. |
| **Lift Terminal Canopies** (Fraiteve glass/steel gondola terminal, Pattemouche tram hall, tow drive house, magic carpet end-hoods) | Must match surveyed bullwheel/grip clearances across 124 station ends (`HANDOFF.md` CP 19) and sharp modern architecture. | Blender-scripted PBR GLBs (`scripts/terminals.py`, extending `cit_roc.py`'s clean workflow) to replace the 82 cloned timber sheds. |
| **Snowboard & Ski Bindings, Ski Poles, RFID Turnstile Gates** | Small exact mechanical parts with 4 animated strap morph targets (`snowgear.js:199`) and close-up inspection in the Fitting Room; Meshy melts straps/buckles. | Blender-scripted PBR GLBs (`bindings.glb`, `poles.glb`, `gate.glb`) with metallic buckles and clean strap silhouettes. |
| **Café Espresso Machine, Barstools, Tables, Bookshelves, Wine Bottles, Hearth Fireplace & Sofas** | Arm's-length hard surfaces with legible gauges, straight rails, and clean cylindrical glassware; Meshy warps thin rods and symmetry. | Blender-scripted or licensed CC0/CC BY artist models (credit listed in `public/data.html` & `README.md`). |
| **Architectural Wall, Timber, Stone, Slate, Plaster, Asphalt & Fabric Materials** | Generators cannot produce seamlessly tileable calibrated PBR swatches. | Poly Haven CC0 PBR scan sets (albedo + normal + roughness + AO) layered under existing TSL wear/dirt shaders in `craft.js`, `village-material.js`, and `scenery.js`. |
| **Village Streetlamps, Benches, B-Net Safety Fences & Tower Pads** | Thin poles, straight rails, and modular repeating geometry where Meshy produces bumpy tubes. | Blender-scripted / modular instanced PBR kits paired with `daylight.js` pooled point lights. |

---

### 4.2 Prioritized New Meshy Asset Wishlist

**Cost Basis:** Historical Via Lattea cost is **30 Meshy API credits per textured model** (26 models = 780 credits). Estimates below assume `30 cr/model` (plus a ~10–15% retry buffer if a single probe fails QC) and are **estimates only — no credits have been spent or authorized**.

**Mandatory Gate Before Every Wave (`opengame-assets`):**
1. Prove **1 hero model** per class end-to-end (generate -> Blender PBR-preserving cook -> load in-game -> capture studio render beside real reference photograph + in-game frame -> owner/reviewer sign-off) before running the rest of the wave.
2. Check account balance, log every call in a spend ledger before submission, pin model version/fields, and download GLBs immediately (Meshy URLs expire after 3 days).

#### Wave 1 · Priority P1 — Immediate Resort-Wide Visual Lift (10 Models · ~300 Credits)
*Targets the highest-frequency visual tells seen every single minute across all 459 pistes, forests, terraces, and bases.*

| # | Proposed File | Asset Description & Visual Role | Audit Gap Fixed | Target Budget (Tris / Tex) | PBR & Cook Notes | Est. Credits |
|---:|---|---|---|---:|---|---:|
| 1 | `boulder-granite.glb` | Jagged snow-draped Cottian Alps gneiss boulder cluster (large outcrop) | **Rank 5** (replaces 480× "snow-muffin" dodecahedra) | 1,800 t / 1024² | Separate rough stone (`0.88`) & soft snow cap (`0.72`); crisp normal map; grounded base below `y=0` for slope seating. | 30 |
| 2 | `boulder-slab.glb` | Secondary flat/layered snow-dusted alpine rock slab + dry tussock | **Rank 5** (breaks rock repetition along ridges like `15/skyline.webp`) | 1,500 t / 1024² | Pairs with `boulder-granite.glb` in `woods.js` instanced rock pool; zero opposed normals. | 30 |
| 3 | `larch-golden.glb` | Winter alpine larch (*Larix decidua*) retaining late-autumn golden needles & snow flecks | **Rank 5** (signature tree of `02.webp`, `03.webp`, `12.webp` — 0 GLBs today) | 2,800 t / 1024² | 12 m Y-up base at `y=0`; alpha/bark PBR; replace procedural `trees[2]` close larch cards. | 30 |
| 4 | `larch-bare.glb` | High-altitude bare snow-frosted winter larch silhouette | **Rank 5** (forest variety above 1,900 m & Pattemouche/Sauze slopes) | 2,400 t / 1024² | Pairs with `larch-golden.glb`; warm weathered bark normal map; zero opposed normals. | 30 |
| 5 | `dog-retriever.glb` | Curled sleeping golden retriever with winter red bandana/collar | **Rank 15** (replaces 14-capsule surface-nets blob on every hut terrace) | 4,200 t / 1024² | Keep resting posture & tail/chest vertex mask so existing GPU breathing/wag animation works unchanged. | 30 |
| 6 | `glove-pair.glb` | Articulated technical leather/nylon snowboard/ski gloves (mirrored L/R) | **Rank 6** (replaces blocky dark mittens on player, guests & wipeouts) | 1,400 t / 512² | Pivot at wrist anchor (`people.js` hand joint); leather palm `R=0.55`, shell `R=0.72`; neutral greyscale shell for tinting. | 30 |
| 7 | `backpack-freeride.glb` | Compact alpine freeride daypack with ski-carry straps & snow dusting | **Rank 6 & 15** (replaces box/cylinder carry harness & terrace bench packs) | 2,200 t / 768² | Origin at upper-back spine anchor; fabric normal + metallic buckle roughness; neutral base for color variation. | 30 |
| 8 | `snowcat-groomer.glb` | Alpine piste groomer / snowcat (PistenBully/Prinoth silhouette, blade + rear tiller) | **Rank 9 & 12** (iconic ski-resort machinery; parked at bases/huts & dawn/dusk dressing) | 14,000 t / 1536² | Painted red cab (`R=0.35`), matte rubber tracks (`R=0.88`), steel blade (`M=0.7`), emissive beacon/headlights for dusk/night. | 30 |
| 9 | `snowmobile-patrol.glb` | Alpine ski-patrol rescue snowmobile (red/white high-vis livery) | **Rank 9 & 12** (parked at summit terminals, mountain huts & Sestriere base) | 9,500 t / 1024² | Glossy cowling + matte seat/track + emissive headlamp; grounded on skis/track at `y=0`. | 30 |
| 10 | `snow-cannon.glb` | Yellow/blue tripod fan snowmaking cannon with protective tower pad | **Rank 12** (dresses key piste margins, Sestriere beginner bowl `12.webp` & base aprons) | 4,500 t / 1024² | *(May also be Blender-scripted if razor-sharp turbine vanes are preferred; probe 1 first.)* | 30 |

**Wave 1 Subtotal:** **10 models · ~300 credits** (~3.2 MiB estimated bundle growth before KTX2/meshopt).

---

#### Wave 2 · Priority P2 — Regional Resort Identity, France vs. Italy & Character Completeness (12 Models · ~360 Credits)
*Gives the other 8 bases (especially France's Montgenèvre, Pragelato/Pattemouche, Sauze d'Oulx, Jouvenceaux, and Sansicario) distinct architectural identity, eliminates portrait twin-cloning, and populates roads/parking.*

| # | Proposed File | Asset Description & Visual Role | Audit Gap Fixed | Target Budget (Tris / Tex) | PBR & Cook Notes | Est. Credits |
|---:|---|---|---|---:|---|---:|
| 11 | `chalet-savoyard.glb` | Hautes-Alpes / French Savoyard stone-base & honey-larch balcony chalet (2–3F) | **Rank 9** (visually differentiates Montgenèvre, France from Italy) | 6,800 t / 1024² | Unit ground footprint `y=0..1`; baked night window emissive mask; full PBR normal/roughness. | 30 |
| 12 | `residence-montgenevre.glb` | French alpine village slate-roof stone/plaster residence block (3–4F) | **Rank 9 & 10** (reduces procedural boxes & Italian repetition in Montgenèvre's 454 houses) | 7,200 t / 1024² | Unit footprint with night window emissive mask; fits 3–4F footprints currently falling back to procedural boxes. | 30 |
| 13 | `house-piedmont.glb` | Traditional Piedmontese rough-stone house with heavy grey *lose* (stone-slate) snow roof (2–3F) | **Rank 9** (authentic Val Susa / Val Chisone look for Borgata, Jouvenceaux, Sauze d'Oulx, Pragelato) | 6,400 t / 1024² | Unit footprint; warm weathered stone normal map + night window emissive mask. | 30 |
| 14 | `residence-sansicario.glb` | 1970s modernist stepped concrete-and-timber alpine apartment block (4–5F, wide aspect) | **Rank 9 & 10** (signature Sansicario & Sestriere vernacular; fixes 45 m stretching on `hotel.glb`) | 7,600 t / 1024² | Wide ~2.4:1 natural aspect ratio so 35–45 m footprints stop stretching `hotel.glb`; night emissive mask. | 30 |
| 15 | `cottage-narrow.glb` | Compact 1–2F narrow alpine shop/timber barn | **Rank 10** (eliminates 2.56× stretching on `cabin.glb` & covers narrow/1F plots) | 4,800 t / 1024² | Compact square/narrow footprint; night emissive mask; grounded basement skirt. | 30 |
| 16 | `campanile-alpine.glb` | Piedmontese/Savoyard stone village parish church with tall belltower & snow spire | **Rank 9** (landmark for Pragelato/Pattemouche per `03.webp`, Sauze d'Oulx, Jouvenceaux & Cesana) | 8,500 t / 1536² | Grounded stone plinth extending `-4 m` for hillsides; separate warm stained-window emissive & metallic cross/bell. | 30 |
| 17 | `landmark-montgenevre.glb` | Montgenèvre village landmark (historic stone obelisk / French alpine parish facade) | **Rank 9** (gives the French base a recognizable centerpiece on arrival) | 6,500 t / 1024² | Calibrated real-metre proportions; rough limestone/slate PBR + snow caps. | 30 |
| 18 | `kenji-bare.glb` | Bare-hair indoor/lodge portrait of Kenji (matching `kenji.glb` face, no helmet) | **Rank 6 & 11** (stops Kenji wearing a ski helmet at dinner & adds bare-head indoor clerk option) | 6,800 t / 768² | Eye-line pivot + `Speak`/`Blink` morphs + 950 t far LOD; matching skin/hair to `kenji.glb`. | 30 |
| 19 | `celine-bare.glb` | Bare-hair indoor/lodge portrait of Céline (matching `celine.glb` face, no helmet) | **Rank 6 & 11** (stops Céline wearing a ski helmet at dinner & adds bare-head barista/clerk) | 6,800 t / 768² | Eye-line pivot + `Speak`/`Blink` morphs + 950 t far LOD; matching skin/hair to `celine.glb`. | 30 |
| 20 | `rider-woman-2.glb` | Helmeted female skier/boarder portrait (dark teal/matte helmet, raised amber goggles) | **Rank 6** (breaks `lou.glb` 3/8 slope cloning & `19/garnel.webp` twins) | 7,000 t / 768² | Eye-line pivot + `Speak`/`Blink` morphs; glossy goggle lens PBR; 950 t far LOD. | 30 |
| 21 | `rider-man-2.glb` | Helmeted male skier/boarder portrait (slate/burgundy helmet, dark mirror goggles) | **Rank 6** (expands slope/lift portrait pool from 5 to 7 distinct riders) | 7,000 t / 768² | Eye-line pivot + `Speak`/`Blink` morphs; glossy goggle lens PBR; 950 t far LOD. | 30 |
| 22 | `vehicle-shuttle.glb` | White/blue Via Lattea alpine ski-bus / resort shuttle minibus with rear ski basket | **Rank 9 & 16** (populates village plazas, Sestriere square `12.webp`, and pass road) | 12,000 t / 1536² | Separate wheel nodes, matte tyres, glossy body/windows, emissive headlamps/destination board. | 30 |

*(Optional Wave 2 extension: `vehicle-estate.glb` — silver/navy winter station wagon with roof ski box, +30 cr, to populate village parking lots beside `car.glb` and `vehicle-shuttle.glb`.)*

**Wave 2 Subtotal:** **12 models · ~360 credits** (13 models / ~390 cr with `vehicle-estate.glb`).

---

#### Wave 3 · Priority P3 — Close-Up Dining, Wipeout Gear, Mountain Hut Variety & Resort Dressing (6 Models · ~180 Credits)
*Polishes close-camera dining scenes, wipeout authenticity, and high-altitude hut variety.*

| # | Proposed File | Asset Description & Visual Role | Audit Gap Fixed | Target Budget (Tris / Tex) | PBR & Cook Notes | Est. Credits |
|---:|---|---|---|---:|---|---:|
| 23 | `dish-polenta.glb` | Cast-iron skillet of golden polenta concia with melted cheese, mushrooms & herbs | **Rank 15** (replaces 56 ball/box food primitives at close dining camera) | 2,200 t / 768² | Matte cast iron (`R=0.78, M=0.4`) vs glossy melted cheese (`R=0.25`); matches `baita.js` table pivot. | 30 |
| 24 | `dish-tartiflette.glb` | Ceramic gratin dish of bubbling French Savoyard tartiflette with bacon & reblochon crust | **Rank 9 & 15** (fixes French `Tartiflette` reusing polenta mesh in `baita.js:391`) | 2,200 t / 768² | Glazed stoneware rim (`R=0.22`) + browned cheese crust normal/roughness. | 30 |
| 25 | `dish-tagliatelle.glb` | Ceramic bowl of alpine tagliatelle al ragù with herbs & grated cheese | **Rank 15** (replaces 34 toruses + 21 balls in `baita.js:338-371`) | 2,400 t / 768² | Ceramic bowl + realistic pasta/sauce normal detail. | 30 |
| 26 | `planter-winter.glb` | Weathered timber planter trough overflowing with snow-dusted spruce boughs & red winter berries | **Rank 15** (replaces colored sphere clusters on baita balconies & village doors) | 2,600 t / 768² | Organic conifer sprig + berry normal/roughness; replaces `chalet.js:33-41` ball planters. | 30 |
| 27 | `headgear-props.glb` (or 2 separate: `helmet-prop.glb`, `beanie-prop.glb`) | Standalone sculpted ski helmet with goggles + knit alpine beanie prop | **Rank 6, 11 & 15** (replaces sphere shop counter helmets, terrace helmets & cartoon red wipeout beanie) | 1,600 t each / 512² | Neutral albedo for per-guest tinting so wipeout hats match the guest who fell (`HANDOFF.md` CP 21 "Next"). | 30–60 |
| 28 | `baita-high-alpine.glb` | Stone-and-larch high-altitude alpine refuge shell (alternate silhouette for French & >2,200 m huts) | **Rank 9 & 10** (breaks 19-hut cloning; pairs with deep stone foundation) | 8,500 t / 1536² | Grounded `-8 m` stone foundation skirt; night window emissive mask; complements the existing terrace deck. | 30 |

**Wave 3 Subtotal:** **6–7 models · ~180–210 credits**

---

### 4.3 Budget Summary Across All Phases

| Phase | Scope | Models | Est. Meshy Credits | Bundle Impact (Raw GLB, Est.) | Visual Gaps Closed |
|---|---|---:|---:|---:|---|
| **Phase 0 (Code + Offline Re-cook)** | IBL, tone curve, re-cook all 26 existing GLBs (PBR + normals + night emissives), shader & bug fixes | 0 new (26 re-cooked) | **0** | +2.0–3.5 MiB (ORM/normal maps; shrinkable via WebP/KTX2 + LOD trim) | Ranks 1, 2, 3, 4, 6 (code), 7, 10, 11 (code), 13, 14, 18 |
| **Phase 1 (Blender PBR Scripts)** | Lift carriers (3), lift terminals (3), bindings, ski poles, streetlamps/benches, café espresso/furniture kit | ~12 Blender GLBs | **0** | ~2.5–3.5 MiB | Ranks 6 (gear), 8, 11 (hard props), 12 (nets/pads) |
| **Phase 2 · Wave 1 (Meshy P1)** | Boulders (2), larches (2), dog, gloves, backpack, snowcat, snowmobile, snow cannon | 10 Meshy | **~300** | ~3.2 MiB | Ranks 5, 6 (hands/pack), 9 (machinery), 12, 15 (dog) |
| **Phase 2 · Wave 2 (Meshy P2)** | Regional buildings (5), regional landmarks (2), bare heads (2), slope riders (2), shuttle (+ optional estate) | 12–13 Meshy | **~360–390** | ~5.0 MiB | Ranks 6 (portraits/clerks), 9 (France & 8 bases), 10 (stretch), 16 |
| **Phase 2 · Wave 3 (Meshy P3)** | Alpine dishes (3), winter planter, standalone helmet/beanie (1–2), alternate mountain hut | 6–7 Meshy | **~180–210** | ~2.0 MiB | Ranks 6 (wipeout gear), 9 (hut variety), 11, 15 |
| **Grand Total (All Waves)** | Full resort visual parity with concept art | **28–30 new Meshy** | **~840–900** *(+10% retry reserve)* | **~15–17 MiB raw** *(recommend meshopt + WebP/KTX2)* | All 18 ranked visual gaps |

---

## 5. Asset Pipeline & Import Lint Guardrails (Before Spending Any Credits)

To prevent repeating the material-stripping, opposed-normal, and credit-waste traps identified in this audit:

1. **Dry-Run & Spend Ledger First:** Any generation script must run in `--dry-run` mode by default (printing prompt, pinned model version, allow-listed parameters, and credit cost) and append to a local spend ledger before each paid API call. Never store expiring Meshy CDN URLs — archive `source.glb` and job metadata locally immediately upon completion.
2. **Prove One Route End-to-End:** Before batching Wave 1 (e.g., boulders or larches) or Wave 2 (regional buildings), generate **one** asset, run it through the upgraded PBR-preserving Blender cook, load it in Via Lattea, and inspect a 3-panel sheet (**neutral studio render | real Alps photograph / concept plate | live in-game frame**) before paying for the remaining batch.
3. **Automated CI Import Lint (`scripts/models.test.mjs`):** Extend the existing GLB test suite to fail closed on:
   - Opposed vertex normals `> 0.5%` on any near or far mesh.
   - Missing `normalTexture` or `metallicRoughnessTexture` on PBR hero/scenery GLBs (unless explicitly exempted like `guests.glb`).
   - Unmapped `roughnessFactor == 1.0` or non-zero `metallicFactor` on cloth/skin/stone/wood/snow.
   - UV-sampled mean linear albedo `< 0.08` on daytime surfaces without explicit char/rubber exemption.
   - Missing `emissiveTexture` on village building GLBs.
   - Duplicate embedded image hashes across `public/*.glb`.
   - Unlisted assets missing from the license/provenance table in `README.md` / `public/data.html`.
4. **Binary-Safe Git & Compression Hygiene:** Add `*.jpg binary`, `*.jpeg binary`, and (if adopted) `*.ktx2 binary` to `.gitattributes` (currently lists `.glb`, `.webp`, `.vl`, `.png`, `.mp3`, `.woff2` only). When adding normal/ORM maps and Wave 1–3 GLBs, encode embedded textures as WebP (or KTX2 where GPU residency on phones demands it) and meshopt-quantize geometry so total download and mobile tab memory remain within budget.
