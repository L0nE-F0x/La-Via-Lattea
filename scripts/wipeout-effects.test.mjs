import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { groomedSnow, deepSnow, pisteThickness } from '../src/snow-surface.js'
import { person } from '../src/people.js'
import { darkness } from '../src/daylight.js'
import { wipeoutEffects } from '../src/wipeout-effects.js'

function setup(height = () => 0, { camera, shade, pisteHeight } = {}) {
  const scene = new Scene()
  const fx = wipeoutEffects(scene, { height, shade }, camera, pisteHeight)
  const part = (name) => scene.getObjectByName(name)
  const skis = [part('LeadSki'), part('RearSki')]
  const soft = [part('Beanie'), part('LeftGlove'), part('RightGlove')]
  return { fx, part, skis, soft, root: part('Wipeout') }
}

test('a skier hit launches independent skis with bindings and a fan of snow', () => {
  const { fx, skis, soft, part } = setup()
  fx.burst([0, 0], 0, 18, 'ski')
  assert(part('PowderCloud').count > 0)
  assert(skis.every((s) => s.visible && s.children.length >= 2))
  const [a, b] = skis
  fx.update(0.42)
  assert(part('SnowClumps').count > 100)
  assert(a.position.x < -1 && b.position.x > 1)
  assert(Math.abs(a.position.y - b.position.y) > 0.2)
  assert(a.quaternion.angleTo(b.quaternion) > 0.5)
  assert(soft.every((obj) => obj.visible && obj.position.y > 1))
  fx.update(2.03)
  for (const piece of [...skis, ...soft]) {
    assert(piece.position.y < 0.29)
    assert(piece.position.y > -0.01)
  }
})

test('released skis keep the guest’s boot transforms and prints as the crowd slot changes hands', () => {
  const { fx, skis } = setup()
  const guest = person('ski', 4)
  guest.root.position.set(0.67, 0.08, -0.45)
  guest.root.rotation.set(0.13, 1.14, -0.07, 'YXZ')
  guest.root.scale.setScalar(0.94)
  guest.pose(0.35, 0.6, 0.8)
  const blades = guest.limbs.map(({ shoe }) => shoe.children[0])
  fx.burst([0, 0], 0, 15, 'ski', groomedSnow, 0, {
    x: 0.67,
    z: -0.45,
    vx: 9,
    vz: 3,
    yaw: 1.14,
    skiLegs: guest.limbs,
  })
  const release = blades.map((blade) => blade.matrixWorld.clone())
  guest.root.position.x += 30
  guest.root.updateMatrixWorld()
  for (const [i, ski] of skis.entries()) {
    const surface = ski.children[0]
    surface.updateWorldMatrix(true, false)
    assert.equal(surface.geometry, blades[i].geometry)
    assert.equal(surface.material, blades[i].material)
    // The guest frame can stretch the jacket across the shoulders. The
    // loose blade is rigid and sheds the small shear from its parent.
    for (const z of [-0.81, 0, 0.81]) {
      const point = new Vector3(0, 0, z)
      const before = point.clone().applyMatrix4(release[i])
      assert(point.applyMatrix4(surface.matrixWorld).distanceTo(before) < 0.005)
    }
  }
  fx.update(0.32)
  assert(skis.every((s) => s.position.y > 0.42 && Math.abs(s.position.x) < 3))
})

test('a caught edge throws a low fan of snow and leaves all equipment attached', () => {
  const { fx, skis, soft, part } = setup()
  fx.burst([0, 0], 0, 14, 'ski')
  fx.update(0.2)
  fx.burst([0, 0], 0, 14, 'edge')
  fx.update(0.23)
  assert([...skis, ...soft].every((piece) => !piece.visible))
  assert(part('SnowClumps').count > 0)
  const mist = part('PowderCloud').count
  assert(mist > 0 && mist <= 18)
})

test('ski tips stay above a rolling, banked piste even at 20 frames per second', () => {
  const H = (x, z) => 1500 + 0.28 * x - 0.46 * z + 0.1 * Math.sin(x * 1.4)
  const { fx, skis } = setup(H)
  const point = new Vector3()
  for (const yaw of [0, 1.3, -0.7, Math.PI]) {
    fx.burst([-1200, 320], yaw, 17, 'ski')
    for (let i = 0; i < 54; i++) {
      fx.update(1 / 20)
      for (const ski of skis)
        for (const [y, z] of [
          [0.027, -0.784],
          [0.084, 0.79],
          [0.03, 0],
        ]) {
          point.set(0, y, z).applyQuaternion(ski.quaternion).add(ski.position)
          assert(point.y >= H(point.x, point.z))
        }
    }
  }
})

test('only guests release gear and repeated impacts reuse buffers across bursts and resets', () => {
  const { fx, root, skis, soft, part } = setup()
  const cloud = part('PowderCloud'),
    snow = part('SnowClumps')
  const identity = () => {
    const ids = []
    root.traverse((obj) => ids.push(obj.id, obj.geometry?.id, obj.material?.id, obj.instanceMatrix?.array))
    return ids
  }
  const before = identity()
  fx.burst([-12, 4], 2, 12, 'ski')
  fx.update(0.4)
  for (const kind of ['tree', 'rock', 'board', 'walk', 'obstacle']) {
    fx.burst([25, 62], 1.4, 9, kind)
    fx.update(0.12)
    const guest = kind === 'board' || kind === 'walk'
    assert(root.visible && soft.every((obj) => obj.visible === guest))
    assert(skis.every((obj) => !obj.visible))
    assert(cloud.count && snow.count)
    assert(snow.instanceMatrix.array[12] > 22)
    fx.update(3)
    assert(!root.visible && !cloud.count && !snow.count)
  }
  fx.burst([0, 0], 0, 20, 'ski')
  fx.clear()
  fx.update(0.2)
  assert(!root.visible && !cloud.count && !snow.count)
  identity().forEach((id, i) => assert.equal(id, before[i]))
})

function points(mesh) {
  const a = mesh.instanceMatrix.array
  return Array.from({ length: mesh.count }, (_, i) => a.slice(i * 16 + 12, i * 16 + 15))
}

const bank = (x, z) => 0.28 * x - 0.38 * z

test('both skis, gloves and hat settle on the raised piste and keep still on a bank', () => {
  const { fx, skis, soft, part } = setup(bank, { pisteHeight: () => pisteThickness })
  const shadows = part('GearShadows')
  fx.burst([0, 0], 0, 18, 'ski')
  fx.update(0.42)
  assert.equal(shadows.count, 0)
  fx.update(2)
  const gear = [...skis, ...soft]
  const poses = () => gear.map((node) => [node.position.toArray(), node.quaternion.toArray()])
  const rest = poses()
  const v = new Vector3()
  for (const node of gear) {
    node.updateWorldMatrix(true, true)
    let lowest = Infinity
    node.traverse((mesh) => {
      if (!mesh.geometry) return
      const vertices = mesh.geometry.attributes.position
      for (let i = 0; i < vertices.count; i++) {
        v.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld)
        lowest = Math.min(lowest, v.y - bank(v.x, v.z) - pisteThickness)
      }
    })
    assert(Math.abs(lowest) < 0.015, node.name + ' clearance ' + lowest)
  }
  assert(shadows.count >= gear.length)
  for (const [x, y, z] of points(shadows)) {
    const clearance = y - bank(x, z) - pisteThickness
    assert(clearance > 0 && clearance < 0.03)
  }
  const alpha = shadows.geometry.attributes.color.getW(0)
  const day = darkness.value
  try {
    darkness.value = 1
    fx.update(0.46, null, null, deepSnow)
    assert(shadows.geometry.attributes.color.getW(0) < alpha * 0.6)
    assert.deepEqual(poses(), rest)
  } finally {
    darkness.value = day
  }
  fx.clear()
  assert.equal(shadows.count, 0)
})

test('loose skis run farther on hardpack and follow the same tumble at 20 and 144 Hz', () => {
  function run(surface, hz) {
    const { fx, skis } = setup(bank)
    fx.burst([0, 0], 0, 18, 'ski', surface)
    const samples = []
    let travel = 0
    const previous = skis.map((ski) => ski.position.clone())
    for (let frame = 1; frame <= 2.5 * hz; frame++) {
      fx.update(1 / hz)
      for (const [i, ski] of skis.entries()) {
        if (frame > 1.25 * hz) travel += ski.position.distanceTo(previous[i])
        previous[i].copy(ski.position)
        if (frame % (hz / 4) === 0) samples.push(ski.position.toArray(), ski.quaternion.toArray())
      }
    }
    return { samples, travel }
  }
  const hard = run(groomedSnow, 20)
  const soft = run(deepSnow, 20)
  assert(hard.travel > soft.travel + 0.2)
  assert.deepEqual(hard.samples, run(groomedSnow, 144).samples)
  assert.deepEqual(soft.samples, run(deepSnow, 144).samples)
})

const slide = { age: 0.4, force: 0.8, vx: 0, vz: 8, side: 1, tilt: 1, air: 0, rise: 1.8, kind: 'edge' }

test('an airborne hit waits for snow and releases its first fan at touchdown', () => {
  const { fx, part } = setup(bank, { pisteHeight: () => pisteThickness })
  const chips = part('SnowClumps')
  const clouds = part('PowderCloud')
  fx.burst([0, 0], 0, 16, 'tree', groomedSnow, 1)
  const fall = { ...slide, kind: 'tree', air: 0.15, tilt: 0.7 }
  fx.update(0.25, fall, [0, 2])
  assert.equal(chips.count + clouds.count, 0)
  fall.air = 0
  fx.update(0.125, fall, [0, 3])
  assert(chips.count && clouds.count)
  for (const [x, y, z] of points(chips)) {
    assert(Math.abs(z - 3) < 0.6)
    assert(y > bank(x, z) + pisteThickness)
  }
})

test('shoulder contact lands once on the correct side of the board in either stance', () => {
  for (const side of [-1, 1]) {
    for (const boardYaw of [0, Math.PI]) {
      const { fx, part } = setup()
      fx.burst([0, 0], 0, 12, 'edge')
      const fall = { ...slide, side, boardYaw, vz: 0 }
      fx.update(1.1, fall, [0, 0])
      const chips = part('SnowClumps')
      assert(chips.count > 0)
      for (const [x] of points(chips)) assert(x * side * Math.cos(boardYaw) < -0.2)
      fx.update(0.9, fall, [0, 0])
      assert.equal(chips.count + part('PowderCloud').count, 0)
    }
  }
})

test('a moving slide keeps a wake in the coarse pointer pools and stops emitting at recovery', () => {
  const saved = globalThis.matchMedia
  try {
    globalThis.matchMedia = () => ({ matches: true })
    const { fx, part } = setup()
    const chips = part('SnowClumps')
    const clouds = part('PowderCloud')
    fx.burst([0, 0], 0, 19, 'edge', deepSnow)
    for (let i = 1; i <= 30; i++) {
      fx.update(0.05, { ...slide, age: i / 20 }, [0, 0.4 * i], deepSnow)
      assert(chips.count > 0 && chips.count <= 180)
      assert(clouds.count > 0 && clouds.count <= 32)
    }
    for (const mesh of [chips, clouds]) {
      const trail = points(mesh)
      assert(trail.every(([, , z]) => z > 5))
      assert(trail.some(([, , z]) => z > 11))
      assert(trail.some(([, , z]) => z < 10))
    }
    fx.update(1, { ...slide, age: 2.5 }, [0, 20], deepSnow)
    assert.equal(chips.count + clouds.count, 0)
  } finally {
    if (saved) globalThis.matchMedia = saved
    else delete globalThis.matchMedia
  }
})

test('wet snow suppresses mist, tree cover shades the plume and near particles fade', () => {
  const camera = new PerspectiveCamera()
  camera.position.set(0, 4, -6)
  function sample(surface, shadow = 0) {
    const shade = {
      texture: { image: { data: new Uint8Array(4).fill(shadow), width: 2 } },
      width: 20,
      origin: { value: { x: 0, y: 0 } },
    }
    const { fx, part } = setup(undefined, { camera, shade })
    fx.burst([0, 0], 0, 18, 'tree', surface)
    fx.update(0.12)
    return [part('PowderCloud'), part('SnowClumps')]
  }
  const firm = sample(groomedSnow)
  const dry = sample(deepSnow)
  const wet = sample({ ...deepSnow, wetness: 1 })
  const shaded = sample(deepSnow, 255)
  assert(dry[0].count > wet[0].count)
  for (const i of [0, 1]) {
    assert(dry[i].count > firm[i].count)
    const shadedLight = shaded[i].geometry.attributes.color.getX(0)
    assert(shadedLight < dry[i].geometry.attributes.color.getX(0) * 0.4)
  }
  camera.position.set(0, 0, 0)
  for (const mesh of sample(deepSnow)) {
    const colors = mesh.geometry.attributes.color
    let near = 0
    for (const [i, point] of points(mesh).entries()) {
      if (Math.hypot(...point) > 0.9) continue
      near++
      assert(colors.getW(i) < 0.3)
    }
    assert(near > 0)
  }
})
