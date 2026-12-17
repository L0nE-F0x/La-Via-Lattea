# Checkpoint 37 · Timber, snow and stone

[Play Via Lattea](https://la-via-lattea.netlify.app/) · [Compare the stairs](https://la-via-lattea.netlify.app/progress/#checkpoint-37)

## Where to look

Choose **Piste map → Chalets → La Tana della Volpe → Visit chalet**. Close the menu and back down the steps. Walk right across the slope and turn towards the stone wall. The uphill cut shows the end grain, the boards run vertically and the grain of the brace follows the diagonal. The iron washers and hexagonal bolt heads stand proud of the wood.

The mountain stairs have ten treads. La Baita on Via Louset has 23. The top of each tread samples the same height function as the walking ramp. Rails, planters and the nameboard also use timber, with a separate snow layer on top. Visit the ticket office for the stone courses and snow cornice. A second walk from Piazza Fraiteve to the cinema crosses the snow line along the mapped edge of the paving.

## Maps

The following [CC0 assets from Poly Haven](https://polyhaven.com/license) are the sources for the new page. Rough Wood also supplies one tile of the [earlier building materials](materials.md). The game reads the baked page from the same origin as the game.

| Source | Artist | Input | Use |
| --- | --- | --- | --- |
| [Rough Wood](https://polyhaven.com/a/rough_wood) | Rob Tuytel | 2K | Fine fibres and wear along cut boards |
| [Snow 02](https://polyhaven.com/a/snow_02) | Rob Tuytel | 2K | Crust and crystals on powder, corduroy, rooftops and roadside banks |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Dario Barresi and Rico Cilliers | 2K | Fractures on rock faces, boulders, masonry and paving |
| [Metal Plate 02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | 1K | Brushed and coated fittings, vehicles, lifts and equipment |
| [Rough Linen](https://polyhaven.com/a/rough_linen) | colormass and Rico Cilliers | 1K | Weave on clothing, seat pads and fabric props |
| [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | 1K | Aggregate under slush, lane markings and wheel tracks |

For each source, save the diffuse, OpenGL normal and packed ambient occlusion, roughness and metalness JPEGs as `<asset>-<resolution>-Diffuse.jpg`, `<asset>-<resolution>-nor_gl.jpg` and `<asset>-<resolution>-arm.jpg`. Use the asset identifier from the link and a lowercase resolution, such as `snow_02-2k-nor_gl.jpg`. With NumPy and Pillow installed, run `python3 scripts/surface_detail.py SOURCE_FOLDER` from the repository root.

## Rendering and limits

- The 3072 × 2048 linear JPEG stores two components of surface relief in red and green. Blue holds relative luminance from the diffuse and occlusion maps. Neutral values are 128. The page adds 3,412,210 bytes to the download and about 32 MiB with mipmaps on the GPU. Each 960-pixel tile has 32 pixels of wrapped padding on each side. The shader uses gradients from unwrapped coordinates and fades this layer between 34 and 92 metres.
- Wood and stone keep their larger patterns, and boulders keep their own normal maps. Snow uses two scales in world space. Grooming, time of day, slush, footprints and board tracks contribute independently. The prominence of the close detail varies with lighting and viewing distance.
- Moving hardware uses object coordinates. Cloth follows the outfit UVs. Shared meshes that combine different props use their existing colours to choose a wood, snow or coated finish. This is an approximation, especially for painted objects. Glass, lamps, decals and particles keep their own shading. Fine relief changes light response without moving the silhouette.
- For a regression check, run `node --test scripts/terrace.test.mjs scripts/surface-detail.test.mjs`. Inspect both renderers at the side of the chalet and at the ticket office. Also check the edge of the paving at the cinema, the reflected horizon in the goggles, and snow on the downhill side of the hut.
