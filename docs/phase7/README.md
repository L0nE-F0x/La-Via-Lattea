# Phase 7 · A weekend in the Via Lattea

[Play the game](https://la-via-lattea.netlify.app/) · [Checkpoint 31 gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-31) · [Checkpoint 30 gallery](https://la-via-lattea.netlify.app/progress/#checkpoint-30)

## Drive to the village

Open **Plan a trip → Streets** and choose a base. The gold streets are playable. Choose **Drive to parking** for an approach or **Start at the bays** for parking practice. **Explore by car** also lists the town starts. The longer valley drives are separate.

Use the radar to follow the road. The P points towards the bays as the crow flies. Follow the bends, especially above Sansicario. Hold back to brake and release when stopped. Keep holding to reverse. The prompt shows the bay number once the whole car fits. Step out with **E** or the touch prompt. Approach the car again to continue. **R** returns to the chosen start.

| Base | Streets to try |
| --- | --- |
| Sestriere | Descend Via Fraiteve to the roundabout, Piazza parking and the Possetto garage. |
| Borgata | Follow Via del Colle past the buildings into the bend. |
| Pragelato | Explore Via Rohrbach and the turn into Via Monte Banchetta. |
| Sauze d’Oulx | Take Via Clotes to Via Miramonti. |
| Jouvenceaux | Make a loop on Via Oulx, Via Baya and Via Fraiteve. |
| Sansicario | Slow down for the hillside hairpins. |
| Cesana Torinese | Drive along Viale Quattro Novembre. |
| Claviere | Follow Via Nazionale between the chalets. |
| Montgenèvre | Try Rue Chante le Vent, Rue des Montagnards and Rue de la Durance. |

## Try the trip

1. Choose **Plan a trip**. Pick **Family home** in Sestriere or **Holiday apartment** in Pragelato. Select an approach and start your holiday. You can also come for one day, or choose a hotel for a longer trip.
2. Look for the signs to Sestriere. Hold **W** or push the stick forward. **A/D** move within the road. **E** skips to the arrival screen. Only a full drive earns the arrival stamp.
3. Choose **Drive into town**. Steer freely and hold **S** or pull back to brake. Keep holding after stopping to reverse. Turquoise spaces are open and purple spaces are covered. Come to a complete stop between the lines, then use **E** to get out. The prompt changes to the name of the parking area when the car fits. Approach the same car to get back in. **R** resets the town drive.
4. Press **H** or tap the day below the location. **Drive → Park at Possetto** starts across from the garage. **Shop forecourt** puts you at the stairs between Surf Shoppe and Cit Roc. Walk down to the ski schools and the espresso counter.
5. Choose **Alimentari** in My day. Use **E** to enter Mercato Alpino, walk to the desk and interact. **Add picnic ingredients** puts bread, salami, toma, tea, water and an apple in your basket for €11. Add another cheese and a portion of pasta for dinner. Check out and either prepare food here or return to your accommodation.
6. At your own kitchen, make pasta, put together a roll, fill the flask and pack the apple. Sleep here to start the next day at full energy. The shelf and backpack survive the night. Only the items in the backpack come out on the mountain.
7. Stop on a gentle, unoccupied patch of snow clear of runs and roads. Press **B** or choose **My day → Backpack**. The guide also offers **Find a snowy clearing**. Sit down, use **E** to choose a bite or drink, and look around with the camera. Take a photo for the journal or use **F** to stand. Resume on foot.

The family home costs nothing. Apartment rent of €72 per night comes out of the game wallet once at the start. Hotel stays cost €95 at check-in for each overnight stay. A day visitor has no overnight charge. Free ride preserves a holiday in progress. The game keeps one local holiday, including the last six journal photos, in this browser. All purchases in the simulation use game money.

## Map coverage and limits

The [Pragelato tourism office](https://www.pragelatoturismo.it/comearrivare.asp) describes access via Pinerolo and via Oulx and Cesana. The two playable drives cover the mountain sections. The eastern drive starts above the Pattemouche hairpins, follows 5.33 km of SP23 past Borgata and reaches Sestriere. The lower stacked hairpins need finer elevation data. The western drive uses the existing pass road from Cesana Torinese. Cars and coaches run on the pass. There is no ambient road traffic on the eastern approach.

Free steering covers western Sestriere including Via Fraiteve, Via Portici, part of Via Vincenzo Possetto, the roundabout, a section of the SP23 and the two parking areas. The garage is covered at ground level. There are 29 open spaces, four covered spaces and five kerb spaces. Checkpoint 31 adds about 6.5 km across the other eight bases, each with three simulated roadside bays. The [selected lines](../../src/village-drives.js) come from the street guide. The roads end where the game needs clearance from slopes, buildings and through traffic. These are separate local drives. The village roads carry no ambient cars.

The [map credits](https://la-via-lattea.netlify.app/data.html) cover the OSM and elevation sources. See [the SP23 generator](../../scripts/arrival_route.py) and [town lanes](../../src/town-lanes.js) for the route data and fitted junctions. Street widths, parking layouts, the garage, steps, doors and building interiors are game approximations. The market, homes, apartments and kiosk are fictional. No private residence or address was used as a model.

The game is independent. The planner links to external providers and labels its forecast. Conditions in the simulation cannot establish whether a road, lift, piste or picnic spot is safe or open. Direct bookings, property listings and multiplayer remain deferred.

## Verification

Run `npm test` and `npm run build`. Against a served production build, set `GAME_URL` with `?webgpu` or `?webgl` and run `node scripts/resort-life-playtest.mjs`. The test plays a holiday through the controls on desktop and emulated touch. Set `CAPTURES` for evidence. With `APPROACH=east` or `APPROACH=west` and `DESKTOP_ONLY=1` it completes the selected drive without skipping. Use `DAY_VISIT=1` to check a day trip, free steering on Via Fraiteve and departure without an overnight charge. Run `node scripts/village-drive-playtest.mjs` for the eight new parking starts, steering, braking, exit and re-entry. Run the existing holiday, resort, park, freestyle and general browser suites alongside it. A physical phone check remains useful.
