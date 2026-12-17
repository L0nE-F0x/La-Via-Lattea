# Checkpoint 35 · Timber, glass and evening light

[Play](https://la-via-lattea.netlify.app/) · [See the building gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-35)

Choose **Plan a trip → Streets → Sestriere → Park by Surf Shoppe**. Leave the car and look up at the folded roofs. Take a few steps sideways to see the glass move against the curtains and the balcony posts. Use **T** or the clock to switch between morning, dusk and night. In the **Village guide**, try the squares in Jouvenceaux, Pragelato and Montgenèvre.

## What changes on the mountain

- The shared building materials cover the village housing, hand-built town blocks, both towers, the church, nine landmark cafés and Du Col. The four existing Meshy housing styles keep their baked maps and room masks. Timber and split stone share the same finish in furnished rooms, mountain huts, lift buildings and ticket booths. Colour, roughness and fine surface normals respond to the light. The joins in exposed beams follow the actual direction of the cut.
- The 146 public entrances share the new lantern model. Du Col gets barrel planters, potted firs, evergreen swags and carved edelweiss medallions. The attic dormers at the square have louvred shutters. Surf Shoppe puts two of the game's rideable decks in its street display.
- A half-metre ground light map adds soft contact shadows and warm spill to snow, asphalt and paving. It follows the viewer in 64 m steps with a margin for turning back. The nearby lamps share the three existing point lights with the lift stations, ticket counter and hut. Individual windows, soffit strips and lantern glass use emission.
- Reflections look up directions in ten panoramas rendered from the game. They respond to view angle, dusk, snowfall and night. They fade to sky and snow outside town. They cannot show a passing car or person in real time. Walk-in rooms still use a separate live outdoor camera. The balcony rooms, curtains and shop displays viewed from outside are artistic impressions.

The mapped footprints, roof heights, parking, doors and collisions are unchanged. The decorations are original designs. They illustrate a winter season in the game. Individual shop decorations have not been surveyed.

## Surface sources

The material scans are [CC0 assets from Poly Haven](https://polyhaven.com/license). The game serves only the baked atlases.

| Source | Artist | Use |
| --- | --- | --- |
| [Rough Wood](https://polyhaven.com/a/rough_wood) | Rob Tuytel | Sawn wood |
| [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks) | Dimitrios Savva and Rico Cilliers | Boarding |
| [Rustic Stone Wall](https://polyhaven.com/a/rustic_stone_wall) | Dimitrios Savva | Masonry |
| [Rough Plaster 03](https://polyhaven.com/a/rough_plaster_03) | Rob Tuytel | Render and fine mineral grain |

Run `python scripts/alpine_surfaces.py SOURCE_FOLDER` with Pillow and NumPy. Supply each asset's 1K JPEGs named `<asset>-Diffuse.jpg`, `<asset>-nor_gl.jpg` and `<asset>-arm.jpg`. The 2048² atlases pack linear reflectance multipliers, normal XY and roughness. Each 960² tile has a 32-pixel wrapped border. The shader computes gradients before wrapping, with anisotropic filtering capped at the device limit.

To rebuild `skyline.webp`, add the probe folder as the second argument. Each probe uses four square 90° views with a level horizon in the order +Z, −X, −Z, +X, numbered 0 through 3. The first two sets are `col0.png` through `col3.png` at (174, 211), 4.8 m above ground, and `square0.png` through `square3.png` at (−93, 202), 4.9 m above ground. For areas 1 through 8, capture `base1-0.png` through `base8-3.png` at the area centre, 6.7 m above ground. The initial sources came from the previous game build with the HUD hidden. No street photographs or map imagery are embedded.

## Six new models

The six private jobs used original text prompts through Meshy v2, with Meshy 7.5 geometry and Meshy 7 texturing at 4K with PBR. Each job cost 35 API credits. The six receipts total **210 credits**. Raw output, receipts and credentials stay outside Git. The resulting GLBs are project artwork outside the MIT code licence.

Keep each original GLB and its embedded material maps in `$SOURCE/<key>/source.glb`. Run these commands from the repository root.

```sh
set -- fioriera lanterna abete rosone festone scuro
blender -b --factory-startup --python-exit-code 1 -P scripts/resort_models.py -- "$SOURCE" "$@"
python scripts/mesh_materials.py "$SOURCE" "$@"
node --test scripts/village-surfaces.test.mjs
```

Blender scales each mesh in metres, sets the base at floor level, reduces geometry and resizes the diffuse map. The material pass repacks normal, roughness and metallic detail. Nearby fittings share geometry and one instanced draw per model. The loader requests them within 140 m and draws instances within roughly 68 m.
