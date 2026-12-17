import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Group, Raycaster, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { villageSurface } from '../src/base-ground.js'
import { liftLines } from '../src/lift-lines.js'
import { mountainRoad } from '../src/road.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'

test('La Tana della Volpe meets the snow under the lodge, terrace and stairs', async (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { terraceAccess } = await import('../src/terrace.js')
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  const H = mountainRoad(atlas.road, height).terrain
  const snow = createSnowSurface(atlas.runs)
  const site = atlas.huts.find((h) => h.name === 'La Tana della Volpe')
  const lift = atlas.lifts.find((l) => l.name === 'Nuova Nube')
  const hut = new Group()
  hut.userData = { diners: [], paintShutters() {} }
  const deck = terraceAccess(hut, H)
  deck.place(site, liftLines(atlas, H).landing(lift))
  hut.updateMatrixWorld()

  // Probe sideways just above the drawn snow triangles, below the bottom
  // of the fixed chalet shell. A hit on the far wall must not count.
  for (const step of [1.5, 2]) {
    const ground = villageSurface(H, snow, step)
    function check(x, z, dx, dz) {
      const p = hut.localToWorld(new Vector3(x, 0, z))
      p.y = ground(p.x, p.z) + 0.1
      const out = new Vector3(dx, 0, dz).applyQuaternion(hut.quaternion)
      const ray = new Raycaster(p.addScaledVector(out, 0.5), out.negate(), 0, 0.75)
      assert(ray.intersectObject(hut).length, `gap at (${x}, ${z}) on the ${step} m grid`)
    }
    for (let x = -5.5; x <= 5.5; x++) check(x, -11.65, 0, -1)
    for (let z = -11; z <= -4; z++) check(6.05, z, 1, 0)
    for (let z = -3.5; z < 4; z++) check(6.9, z, 1, 0)
    check(7, 3.96, 1, 0)
    for (let i = 0; i < 10; i++) check(7, 4.15 + 0.3 * i, 1, 0)
  }
})
