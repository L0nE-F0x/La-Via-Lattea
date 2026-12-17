import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Group, Raycaster, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { villageSurface } from '../src/base-ground.js'
import { liftLines } from '../src/lift-lines.js'
import { mountainRoad } from '../src/road.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'

function mockTerrace(t) {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
}

test('La Tana della Volpe meets the snow under the lodge, terrace and stairs', async (t) => {
  mockTerrace(t)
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

test('each chalet has grained treads, clad sides and metal fixings on both stair lengths', async (t) => {
  mockTerrace(t)
  const { terraceAccess } = await import('../src/terrace.js')
  const { timber, stone } = await import('../src/craft.js')
  const { detailMap } = await import('../src/surface-detail.js')
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  const hut = new Group()
  hut.userData = { diners: [], paintShutters() {} }
  const deck = terraceAccess(hut, mountainRoad(atlas.road, height).terrain)
  const fixed = hut.children.length
  let disposed = 0
  for (const [index, site] of atlas.huts.entries()) {
    deck.place(site)
    assert.equal(hut.children.length, fixed + 1)
    assert.equal(disposed, index)
    const flight = hut.children.at(-1)
    flight.geometry.addEventListener('dispose', () => disposed++)
    assert.equal(flight.material, timber)
    const { position, fibre, normal } = flight.geometry.attributes
    assert.equal(position.count, fibre.count)
    for (const attr of [position, fibre, normal]) assert(attr.array.every(Number.isFinite), site.name)
    const hardware = flight.children.find((part) => part.material !== stone)
    assert(hardware.material.metalness > 0.3 && hardware.material.normalNode)
    let scanned = false
    flight.material.normalNode.traverse((node) => {
      if (node.isTextureNode && node.value === detailMap) scanned = true
    })
    assert(scanned)
    // Check the actual top of each step against the world-space walking
    // surface and verify that the exposed end has its own lengthwise grain.
    hut.updateMatrixWorld()
    if (site.name === 'La Tana della Volpe') {
      // The visible side of the first plank in the reported view. Its U
      // axis is measured vertically in metres, independent of plank depth.
      const heights = []
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getX(i) - 7.044) < 0.001 && position.getZ(i) < 4.3) {
          if (normal.getX(i) > 0.999) heights.push([position.getY(i), fibre.getX(i)])
        }
      }
      assert.equal(heights.length, 4)
      const [first, , last] = heights.sort(([a], [b]) => a - b)
      assert(last[0] - first[0] > 1)
      assert(Math.abs(last[0] - first[0] - (last[1] - first[1])) < 0.001)
    }
    const count = site.front != null ? 23 : 10
    for (let i = 0; i < count; i++) {
      const z = 4.15 + 0.3 * i
      // Stay clear of the 5 mm joints between the ends of two boards.
      const p = hut.localToWorld(new Vector3(0.023, 0, z))
      const y = deck.height(p.x, p.z)
      const ray = new Raycaster(new Vector3(p.x, y + 1, p.z), new Vector3(0, -1, 0), 0, 2)
      const top = ray.intersectObject(flight, false)[0]
      assert(top && Math.abs(top.point.y - y) < 0.005, site.name + ' tread ' + i)
      assert.equal(fibre.getZ(top.face.a), 0)
    }
  }
})

test('travelling to a chair or tow near a mountain restaurant leaves the rider at the queue', async (t) => {
  mockTerrace(t)
  const { terraceAccess } = await import('../src/terrace.js')
  const { slideBox } = await import('../src/contacts.js')
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  const H = mountainRoad(atlas.road, height).terrain
  const { stations } = liftLines(atlas, H)
  const hut = new Group()
  hut.userData = { diners: [], paintShutters() {} }
  const deck = terraceAccess(hut, H)
  let capret = false
  for (const h of atlas.huts) {
    for (const st of stations) {
      const [x, z] = st.entrance
      if (Math.hypot(h.p[0] - x, h.p[1] - z) > 24) continue
      deck.place(h)
      for (const p of [st.entrance, st.lane, st.gate]) {
        assert(!deck.boxes.some((b) => slideBox(p.slice(), b, 0.75)), h.name + ' / ' + st.l.name)
      }
      if (st.l.name === 'Capret' && h.name === 'Il Capret') capret = true
    }
  }
  assert(capret)
})
