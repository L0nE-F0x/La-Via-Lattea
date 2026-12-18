import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Raycaster, Texture, TextureLoader } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Batch, V, group, disposeGroup } from '../src/geometry.js'
import { liftLines } from '../src/lift-lines.js'
import { point } from '../src/routes.js'
import { height } from './height.mjs'

// Use the real Blender shells and assembled station meshes. Only texture
// downloads and the canvas used to paint the station names need stand-ins.
test('lift terminals clear both tracks and wrap the rope around the return wheel', async (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  t.mock.method(GLTFLoader.prototype, 'loadAsync', function () {
    const glb = readFileSync('public/cit-roc.glb')
    return this.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '')
  })
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { loadCitRoc } = await import('../src/lift-hall.js')
  const { stations } = await import('../src/lift-stations.js')
  const { loadModel } = await import('../src/resort-models.js')
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, './towns/stazioni.vlm')
    return new Response(readFileSync('public/towns/stazioni.vlm'))
  })
  const kit = await loadModel('towns/stazioni.vlm')
  assert(kit)
  await loadCitRoc()
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  const { cable } = liftLines(atlas, height)
  const scene = group()
  const halls = stations(scene, height)
  const ray = new Raycaster(V(), V(0, 1, 0), 0, 6)
  for (const l of atlas.lifts) {
    if (l.carpet) continue
    for (const dir of [1, -1]) {
      const node = l.poles.at(dir > 0 ? 0 : -1)
      const batch = new Batch()
      halls.build(l, node.p, batch)
      batch.bake(scene)
      scene.updateMatrixWorld()
      const name = l.name + (dir > 0 ? ' valley' : ' summit')
      if (node.design) {
        const body = scene.getObjectByName(node.design)
        const far = kit.getObjectByName(node.design + 'Far')
        assert(body && far, name + ' missing station kit')
        assert(body.geometry.userData.shared)
        assert(far.geometry.index.count < body.geometry.index.count / 3)
        if (!l.surface) {
          const column = scene.getObjectByName('Pilone')
          const foot = point(node.p, node.yaw, 3.8 * dir)
          assert(column && new Box3().setFromObject(column).min.y < height(...foot) - 0.35)
          assert(
            Math.hypot(column.getWorldPosition(V()).x - foot[0], column.getWorldPosition(V()).z - foot[1]) <
              0.01,
          )
        }
      }
      const at = (x, z) => point(point(node.p, node.yaw, z * dir), node.yaw + Math.PI / 2, x)
      function overhead(p, y) {
        ray.ray.origin.set(p[0], y - 0.4, p[1])
        const hit = ray.intersectObjects(scene.children)[0]
        assert(hit, name + ' missing overhead geometry')
        return hit.point.y - y
      }
      if (!l.tram) {
        // The arc is on the approach side at both ends. A straight line
        // across the axle would leave all three of these probes empty.
        for (const angle of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
          const p = at(l.gauge * Math.cos(angle), -l.gauge * Math.sin(angle))
          const h = overhead(p, node.h)
          assert(h > -0.04 && h < -0.027, name + ' return rope at ' + h)
        }
      }
      if (l.citRoc) {
        const sight = new Raycaster(V(), V(dir * Math.sin(node.yaw), 0, dir * Math.cos(node.yaw)))
        for (const u of [-1.46, 0, 1.46])
          for (const h of [1.27, 1.53, 1.817]) {
            const [x, z] = at(u, -6)
            sight.ray.origin.set(x, node.h + h, z)
            const hit = sight.intersectObjects(scene.children)[0]
            assert.equal(hit?.object.geometry.type, 'CylinderGeometry', name + ' shell cuts into the sign')
          }
      }
      if (node.design && !l.surface) {
        // A straight sightline to the lettering and no panel brushing
        // a grip as the rope leaves the longer gondola enclosure.
        const sight = new Raycaster(V(), V(dir * Math.sin(node.yaw), 0, dir * Math.cos(node.yaw)))
        for (const u of [-2.1, 0, 2.1]) {
          const [x, z] = at(u, -6)
          sight.ray.origin.set(x, node.h + (node.design === 'Fraiteve' ? 1.68 : 1.33), z)
          assert.equal(sight.intersectObjects(scene.children)[0]?.object.geometry.type, 'PlaneGeometry', name)
        }
        // Follow each chair's outer grip all the way through the
        // housing. The cable rises over two metres under Trebials.
        const covered = { Fraiteve: 15.61, Trebials: 16.79, Nuova: 13.28 }[node.design]
        if (covered) {
          for (const side of [-1, 1])
            for (let z = 6.39; z <= covered; z += 0.29) {
              const h = overhead(at(side * (l.gauge + 0.173), z), cable(l, node.s + dir * z, side).h)
              assert(h > 0.285, name + ' enclosure touches the grip at ' + z)
            }
        }
      }
      if (!l.surface) {
        for (const side of [-1, 1]) {
          // Probe the actual outer roller lane. The chair grip reaches
          // 24.3 cm above the rope and the tram bogie reaches 42.9 cm.
          const x = side * (l.tram ? 0.47 : l.gauge + 0.173)
          for (const z of [0.12, 2.32, 3.71, 4.2, 5.08]) {
            const q = cable(l, node.s + dir * z, side)
            const h = overhead(at(x, z), q.h)
            assert(h > (l.tram ? 0.429 : 0.243), name + ' fouls a grip at ' + z)
            if (!l.tram && z < 3) assert(h < 0.28, name + ' missing guide at ' + z)
          }
          if (l.tram) continue
          // As the pivot crosses a knot the rollers travel either side
          // of it, on the current tangent of the rope.
          for (const z of [3.375, l.citRoc || node.design ? 5.375 : 3.85]) {
            const q = cable(l, node.s + dir * z, side)
            const pivot = point([q.x, q.z], q.yaw + Math.PI / 2, 0.173)
            for (const reach of [-0.383, 0.383]) {
              const up = 0.243 * Math.cos(q.pitch) - reach * Math.sin(q.pitch)
              const along = reach * Math.cos(q.pitch) + 0.243 * Math.sin(q.pitch)
              const gap = overhead(point(pivot, q.yaw, along), q.h + up)
              assert(gap > 0 && gap < 0.06, name + ' roller gap ' + gap)
            }
          }
        }
      }
      halls.clear()
      disposeGroup(scene)
      if (node.design) {
        const distant = new Batch()
        halls.build(l, at(345, 0), distant)
        assert(scene.getObjectByName(node.design + 'Far'), name + ' missing far view')
        halls.clear()
        disposeGroup(scene)
      }
    }
  }
})
