// Share the fitted centre lines as data alongside the original street guide.
import { writeFileSync } from 'node:fs'
import { centreLine, promenade } from '../src/sestriere-centre.js'
import { fraiteveSquare, kandaharLot, viaLouset } from '../src/centre-survey.js'
import { villageDrives } from '../src/village-drives.js'
import { streets, viaFraiteve } from '../src/town-survey.js'

const drives = {
  attribution: '© OpenStreetMap contributors, OpenMapTiles and OpenFreeMap. Via Lattea game adaptations.',
  licence: 'https://opendatacommons.org/licenses/odbl/1-0/',
  coordinates: 'Metres east and south of 6.88 E, 44.96 N. Game layout only.',
  towns: [
    {
      name: 'Sestriere',
      fraiteveSquare,
      kandaharLot,
      viaLouset,
      promenade,
      lanes: [
        ...streets,
        ...centreLine,
        { name: viaFraiteve.name, p: viaFraiteve.nodes.map(([, x, z]) => [x, z]) },
      ],
    },
    ...villageDrives.slice(1).map(({ name, lanes }) => ({ name, lanes })),
  ],
}
writeFileSync('dist/town-drives.json', JSON.stringify(drives) + '\n')
