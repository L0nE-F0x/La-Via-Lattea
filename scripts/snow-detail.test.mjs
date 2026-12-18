import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, PerspectiveCamera } from 'three/webgpu'
import { crustPixels } from '../src/wind-crust.js'
import { powderSpray } from '../src/powder.js'
import { groomedSnow, deepSnow } from '../src/snow-surface.js'

test('the wind crust rebuilds exactly with two signed slopes, height and sparse facets', () => {
  const pixels = crustPixels()
  assert.deepEqual(crustPixels(), pixels)
  const n = pixels.length / 4
  const dark = [0, 0, 0]
  const light = [0, 0, 0]
  let sparkles = 0
  for (let i = 0; i < pixels.length; i += 4) {
    for (let j = 0; j < 3; j++) {
      dark[j] += Number(pixels[i + j] < 120)
      light[j] += Number(pixels[i + j] > 136)
    }
    if (pixels[i + 3] === 255) sparkles++
  }
  assert([...light, ...dark].every((c) => c > n * 0.03))
  assert(sparkles > n * 0.001 && sparkles < n * 0.005)
})

function sceneForSpray() {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  camera.position.set(0, 2, -5)
  camera.rotateY(0.5)
  const prefs = { quality: 'High', weather: 'Clear' }
  const height = (x, z) => 0.11 * x - 0.33 * z
  const spray = powderSpray(scene, camera, { height }, prefs, () => 0.03)
  const draw = (i, simulate = false) =>
    spray([0, i * 0.39], 1 + i / 30, 0, 0.97, 0.185, 12, true, 0, deepSnow, null, true, simulate)
  return { scene, spray, prefs, draw }
}
test('a replay seek reconstructs identical ski spray without uploading intermediate frames', () => {
  const { scene, draw, spray } = sceneForSpray()
  const [mist, ice] = scene.children
  function sample() {
    spray.rewind(1, 0, 0)
    const version = mist.instanceMatrix.version
    for (let i = 1; i < 30; i++) draw(i, true)
    assert.equal(mist.instanceMatrix.version, version)
    draw(30)
    assert(mist.count > 8 && ice.count > 10)
    assert.equal(mist.instanceMatrix.version, version + 1)
    assert(mist.count <= mist.instanceMatrix.count && ice.count <= ice.instanceMatrix.count)
    const { billowX: x, billowY: y, snowPlane: p } = mist.geometry.attributes
    for (let i = 0; i < mist.count; i++) {
      const m = mist.instanceMatrix.array
      // The floor equation is the projected slope in the actual rotated
      // billboard basis. It should meet the snow on either side of a turn.
      const f = (o) => (m[o + 1] - 0.11 * m[o] + 0.33 * m[o + 2]) * 0.5
      assert(Math.abs(f(i * 16) - p.getX(i)) < 1e-5)
      assert(Math.abs(f(i * 16 + 4) - p.getY(i)) < 1e-5)
      assert(p.getW(i) > 0 && p.getZ(i) > 0)
      const dot = x.getX(i) * y.getX(i) + x.getY(i) * y.getY(i) + x.getZ(i) * y.getZ(i)
      assert(Math.abs(dot) < 1e-5)
    }
    return [mist, ice].map((mesh) => mesh.instanceMatrix.array.slice(0, 16 * mesh.count))
  }
  const first = sample()
  for (let i = 31; i < 90; i++) draw(i)
  assert.deepEqual(sample(), first)
})
test('changing performance mode on a descent switches the volume integration and reuses both pools', () => {
  const { scene, prefs, draw } = sceneForSpray()
  const [mist, ice] = scene.children
  draw(0)
  const full = mist.material
  prefs.quality = 'Performance'
  draw(1)
  const compact = mist.material
  assert.notEqual(full, compact)
  for (let i = 2; i < 180; i++) {
    prefs.quality = i % 2 ? 'Performance' : 'High'
    draw(i)
    assert.equal(mist.material, i % 2 ? compact : full)
    assert.equal(scene.children.length, 2)
    assert(mist.count <= mist.instanceMatrix.count && ice.count <= ice.instanceMatrix.count)
  }
})

test('hard stops spread beyond both tips, protect the chase view and stay low in reduced motion', () => {
  for (const quality of ['High', 'Performance']) {
    function brake(motion, cameraZ, surface) {
      const scene = new Scene()
      const camera = new PerspectiveCamera()
      const spray = powderSpray(scene, camera, { height: () => 0 }, { quality, weather: 'Clear', motion })
      for (let i = 0; i < 60; i++) {
        const z = (27 * i) / 60
        camera.position.set(0, 1.6, z + cameraZ)
        spray([0, z], i / 60, 0, 0, 1.31, 27, true, 0, surface)
      }
      const [mist, chips] = scene.children
      assert(mist.count < mist.instanceMatrix.count && chips.count < chips.instanceMatrix.count)
      const sample = (c) =>
        Array.from({ length: mist.count }, (_, i) => mist.instanceMatrix.array[16 * i + c])
      const opacity = Array.from({ length: mist.count }, (_, i) => mist.geometry.attributes.color.getW(i))
      return { x: sample(12), y: sample(13), opacity }
    }
    for (const surface of [groomedSnow, deepSnow]) {
      const chase = brake('System', -24, surface)
      const front = brake('System', 24, surface)
      const calm = brake('Reduced', -24, surface)
      assert(Math.min(...chase.x) < -2 && Math.max(...chase.x) > 2)
      assert(Math.max(...chase.y) > 1.2 && Math.max(...calm.y) < 0.8)
      assert(chase.x.length > calm.x.length)
      assert.deepEqual(front.x, chase.x)
      assert.deepEqual(front.y, chase.y)
      assert(chase.opacity.some((o, i) => o < front.opacity[i] * 0.7))
      assert(chase.opacity.every((o) => o >= 0 && o < 0.72))
    }
  }
})
