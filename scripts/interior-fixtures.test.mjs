import assert from 'node:assert/strict'
import test from 'node:test'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Raycaster, Texture, TextureLoader, Vector3 } from 'three/webgpu'

// Exercise the actual room meshes and walk bounds synchronously, before
// optional models arrive. The browser playtest covers decoded textures.
test('walking indoors', async (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  t.mock.method(GLTFLoader.prototype, 'loadAsync', () => new Promise(() => {}))
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { interiors, moveInside, viewInside } = await import('../src/interiors.js')
  const enter = interiors()
  for (const kind of ['shop', 'cafe', 'lodge']) {
    await t.test(kind + ' has a clear approach, grounded furniture and space at the exit', () => {
      const room = enter({ kind, name: kind }, [0, 0], 0)
      const { scene, p } = room
      scene.updateMatrixWorld()
      const panes = scene.children.filter((m) => room.windows.banks.some((b) => b.glass === m.material))
      assert.equal(panes.length, 5, 'two pairs of windows plus the glazed front door')
      for (const pane of panes) {
        const origin = pane.localToWorld(new Vector3(0.29, 0.21, -0.005))
        const out = new Vector3(0, 0, -1).transformDirection(pane.matrixWorld)
        const ray = new Raycaster(origin, out, 0, 0.9)
        assert.equal(ray.intersectObjects(scene.children).length, 0, 'open aperture for sunlight')
      }
      function walk(vx, vz) {
        for (let i = 0; i < 180; i++) moveInside(room, { vx, vz, yaw: 0 }, 1 / 60)
      }
      function hit(x, y, z, dx, dy, dz) {
        const ray = new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz))
        return ray.intersectObjects(scene.children).find(({ object }) => !object.material.transparent)
      }
      walk(0, 3)
      assert(p[1] > 1.55 && p[1] < 1.8, 'able to reach the counter or the raised hearth')
      const front = hit(0, 0.025, p[1], 0, 0, 1)
      assert(front.distance > 0.28 && front.distance < 0.46)
      walk(0, -3)
      assert(p[1] < -2 && hit(0, 1.59, p[1], 0, 0, -1).distance > 0.16)

      for (const side of [-1, 1]) {
        const x = side * (kind === 'shop' ? 3.96 : kind === 'lodge' ? 3.24 : 3.576)
        // A horizontal ray just above the boards should meet a solid base.
        const base = hit(x, 0.004, -3, 0, 0, 1)
        const edge = { shop: -2.2, cafe: -1.96, lodge: -1.485 }[kind]
        assert(Math.abs(base.point.z - edge) < 0.025, 'front fixture is seated on the floor')
        if (kind === 'shop') {
          const binding = hit(0, 1.49, -0.531, side, 0, 0)
          assert(binding.distance < 3.57, 'both racks expose their bindings to the aisle')
        } else {
          p[0] = x
          p[1] = 2.25
          walk(0, 2)
          assert(hit(x, 1.59, p[1], 0, 0, 1).distance > 0.26, 'camera stays clear of shelving')
        }
      }
      const draw = (hour) =>
        viewInside(room, { camera: room.camera, drawInterior() {} }, 0, 0, 0, 0, 0, 0, hour)
      draw(12)
      const full = room.sun.intensity
      assert.equal(room.daylight.opacity, 1)
      draw(21)
      assert(room.sun.intensity < full && room.light.intensity > 0)
      assert.equal(room.daylight.opacity, 0)
      assert.equal(scene.children.filter((m) => m.material?.transparent).length, 2)
    })
  }
})
