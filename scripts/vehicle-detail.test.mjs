import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { frontAxle, parkCar, rearAxle, villageSurface } from '../src/base-ground.js'
import { darkness } from '../src/daylight.js'
import { V, clamp, mix } from '../src/geometry.js'
import { at, bearing, point, wrap } from '../src/routes.js'
import { mountainRoad } from '../src/road.js'
import { buildCar, carParts, mountCar } from '../src/vehicle.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const road = mountainRoad(atlas.road, height)
const { asphalt } = road

// Read the shipped mesh the way the loader hands it over, minus its images.
const shipped = (() => {
  const raw = readFileSync('public/car.glb')
  const n = raw.readUInt32LE(12)
  const doc = JSON.parse(raw.toString('utf8', 20, 20 + n))
  const read = (id) => {
    const { bufferView, componentType, count, type } = doc.accessors[id]
    const start = raw.byteOffset + 28 + n + (doc.bufferViews[bufferView].byteOffset ?? 0)
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type]
    const Array = componentType === 5126 ? Float32Array : Uint16Array
    const end = start + count * size * Array.BYTES_PER_ELEMENT
    return new T.BufferAttribute(new Array(raw.buffer.slice(start, end)), size)
  }
  const { attributes, indices } = doc.meshes[0].primitives[0]
  const geometry = new T.BufferGeometry().setIndex(read(indices))
  geometry.setAttribute('position', read(attributes.POSITION))
  geometry.setAttribute('normal', read(attributes.NORMAL))
  geometry.setAttribute('uv', read(attributes.TEXCOORD_0))
  const material = new T.MeshStandardMaterial({ map: new T.Texture(), metalness: 1 })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Car'
  return mesh
})()

function assembled() {
  const scene = new T.Scene()
  const car = buildCar(scene)
  mountCar(car, shipped)
  return { scene, car, gear: car.userData.gear, wheels: car.children.filter((c) => c.name === 'Wheel') }
}

// The road position, speed limit and pose used by the drive in game.js.
function* trip(dir, from, metres, { steer = 0, brake = false, speed = 14 } = {}) {
  let s = from,
    yaw = bearing(at(road, s), at(road, s + dir * 10)),
    turn = 0,
    offset = -1.85
  const dt = 1 / 120
  while (Math.abs(s - from) < metres && speed > 0) {
    turn = mix(turn, steer, 1 - Math.exp(-9 * dt))
    const entry = speed
    speed = clamp(speed - (brake ? 24 * dt : 0), 0, 42)
    const bend = wrap(bearing(at(road, s + dir * 7), at(road, s + dir * 25)) - yaw)
    speed = mix(speed, Math.min(speed, Math.max(8, 42 - 31 * Math.abs(bend))), dt * 4)
    s = clamp(s + speed * dt * dir, 0, road.len)
    offset = clamp(offset + turn * dt * 4, -2.9, 2.9)
    yaw += wrap(bearing(at(road, s - 3 * dir), at(road, s + 7 * dir)) - yaw) * dt * 9
    const p = point(at(road, s), yaw + Math.PI / 2, offset)
    const facing = yaw + turn * 0.06
    const slope = (a) => Math.atan2(asphalt(...point(p, a, 1)) - asphalt(...point(p, a, -1)), 2)
    yield { s, p, dt, turn, speed, facing, slope, brake: brake || entry - speed > 3 * dt }
  }
}
function follow(car, gear, { p, dt, turn, facing, slope, brake }) {
  car.position.set(p[0], asphalt(...p) + 0.019, p[1])
  car.rotation.set(-slope(facing), facing, slope(facing + Math.PI / 2), 'YXZ')
  gear.drive(dt, { turn, brake, ground: asphalt })
  car.updateMatrixWorld()
}
const roll = (pivot) => pivot.rotation.x

test('the shell and four wheels use every triangle of the shipped car once', () => {
  const { geometry } = shipped
  const { shell, wheels } = carParts(geometry)
  const parts = [shell, ...wheels]
  const key = ([a, b, c]) => a * 2 ** 32 + b * 65536 + c
  const triangles = (g) =>
    Array.from({ length: g.index.count / 3 }, (_, i) => key([0, 1, 2].map((k) => g.index.getX(3 * i + k))))
  const all = parts.flatMap(triangles)
  assert.equal(all.length, 19200)
  assert.deepEqual(
    all.sort((a, b) => a - b),
    triangles(geometry).sort((a, b) => a - b),
  )
  // Welding the seams shows five separate solids. A part that borrowed a
  // triangle from its neighbour would tear as soon as the wheel turned.
  const { position } = geometry.attributes
  const ids = new Map()
  const weld = Array.from({ length: position.count }, (_, i) => {
    const at = [position.getX(i), position.getY(i), position.getZ(i)].join()
    if (!ids.has(at)) ids.set(at, ids.size)
    return ids.get(at)
  })
  const owner = new Map()
  parts.forEach((g, part) => {
    for (const i of g.index.array) {
      assert.equal(owner.get(weld[i]) ?? part, part, 'a seam joins two parts')
      owner.set(weld[i], part)
    }
    for (const name of ['position', 'normal', 'uv'])
      assert.equal(g.attributes[name], geometry.attributes[name], 'vertex data is uploaded once')
  })
  assert.equal(owner.size, ids.size)
})

test('each wheel turns about its own hub and the front pair clears the arches', () => {
  const { wheels } = assembled()
  assert.equal(wheels.length, 4)
  wheels.forEach((pivot, i) => {
    const { x, y, z } = pivot.position
    assert.equal(Math.sign(x), i % 2 ? 1 : -1)
    assert(Math.abs(Math.abs(x) - 0.785) < 0.005)
    assert(Math.abs(z - (i < 2 ? frontAxle : rearAxle)) < 0.005)
    const { geometry } = pivot.children[0]
    const { position } = geometry.attributes
    const tread = Array(24).fill(0)
    for (const k of geometry.index.array) {
      const a = position.getY(k) - y,
        b = position.getZ(k) - z
      const sector = Math.floor((Math.atan2(a, b) / (2 * Math.PI) + 0.5) * 24) % 24
      tread[sector] = Math.max(tread[sector], Math.hypot(a, b))
    }
    // An off-centre pivot would show as a hop once per turn.
    assert(Math.max(...tread) - Math.min(...tread) < 0.007, 'wheel ' + i)
    assert(Math.abs(Math.max(...tread) - 0.379) < 0.003)
  })
  const { shell } = carParts(shipped.geometry)
  const p = V()
  for (const pivot of wheels.slice(0, 2))
    for (const steer of [-0.46, 0.46])
      for (const i of shell.index.array) {
        p.fromBufferAttribute(shell.attributes.position, i).sub(pivot.position)
        // The hidden liner sits behind the tyre. Check the visible arch.
        if (Math.abs(p.x + pivot.position.x) < 0.6 || p.x * pivot.position.x < -0.5) continue
        p.applyAxisAngle(V(0, 1, 0), -steer)
        assert(Math.abs(p.x) > 0.136 || Math.hypot(p.y, p.z) > 0.379, 'tyre rubs the arch')
      }
})

test('the wheels roll with the distance covered and steer into the bend in both directions', () => {
  for (const dir of [1, -1])
    for (const from of [1500, 9560, 10300, 19800]) {
      const { car, gear, wheels } = assembled()
      let last,
        covered = 0,
        turned = 0,
        tightest = 0,
        steered = 0
      for (const step of trip(dir, from, 110)) {
        const before = roll(wheels[0])
        follow(car, gear, step)
        if (last) {
          const metres = Math.hypot(step.p[0] - last.p[0], step.p[1] - last.p[1])
          covered += metres
          const angle = wrap(roll(wheels[0]) - before)
          assert(angle > 0, 'rolls forward')
          turned += angle
          const curve = wrap(step.facing - last.facing) / metres
          if (Math.abs(curve) > Math.abs(tightest)) tightest = curve
        }
        if (Math.abs(wheels[0].rotation.y) > Math.abs(steered)) steered = wheels[0].rotation.y
        wheels.forEach((w, i) => {
          assert.equal(roll(w), roll(wheels[0]))
          assert.equal(w.rotation.y, i < 2 ? wheels[0].rotation.y : 0)
        })
        assert(Math.abs(steered) <= 0.46)
        last = step
      }
      assert(Math.abs((turned * 0.379) / covered - 1) < 0.01, `${turned * 0.379} m rolled in ${covered} m`)
      if (Math.abs(tightest) > 0.05) {
        // The wheel angle of a bicycle on the same bend, less its smoothing.
        const ideal = Math.atan((frontAxle - rearAxle) * tightest)
        assert(steered / ideal > 0.5 && steered / ideal < 1.1, `${steered} for ${ideal}`)
      }
    }
})

test('steering input turns the front wheels towards the side the car moves to', () => {
  for (const steer of [-1, 1]) {
    const { car, gear, wheels } = assembled()
    for (const step of trip(1, 700, 12, { steer })) follow(car, gear, step)
    assert(wheels[0].rotation.y * steer > 0.12)
    const ahead = V(0, 0, 1).applyEuler(new T.Euler(0, wheels[0].rotation.y, 0))
    assert.equal(Math.sign(ahead.x), steer, '+X is the left side of the car')
  }
})

test('all four tyres meet the road on climbs, descents and cambers', () => {
  const contact = V()
  let steepest = 0
  for (const dir of [1, -1])
    for (const from of [
      980, 4000, 5200, 7050, 10400, 14300, 15440, 17144, 17300, 17520, 18744, 18864, 19400,
    ]) {
      const { car, gear, wheels } = assembled()
      const gaps = []
      for (const step of trip(dir, from, 90)) {
        follow(car, gear, step)
        steepest = Math.max(steepest, Math.abs(car.rotation.z), Math.abs(car.rotation.x))
        for (const { position: q } of wheels) {
          contact.set(q.x, q.y - 0.379, q.z).applyMatrix4(car.matrixWorld)
          gaps.push(Math.abs(contact.y - asphalt(contact.x, contact.z)))
        }
      }
      gaps.sort((a, b) => a - b)
      const gap = gaps[Math.floor(gaps.length * 0.95)]
      assert(gap < 0.005, `${dir > 0 ? 'from' : 'towards'} Sestriere at ${from} m: ${gap}`)
    }
  assert(steepest > 0.08 && steepest < 0.18)
})

test('leaving the wheel parks the car with still, straight wheels on the fitted plane', () => {
  const { car, gear, wheels } = assembled()
  const hubs = wheels.map((w) => w.position.clone())
  darkness.value = 1
  for (const step of trip(1, 10300, 60, { steer: 1 })) follow(car, gear, step)
  assert(roll(wheels[0]) && wheels[0].rotation.y && gear.running.value > 0.99 && gear.beam.visible)
  parkCar(car, atlas.areas[8].p, 1, villageSurface(height, { pisteHeight: () => 0 }, 1.5))
  gear.rest()
  wheels.forEach((w, i) => {
    assert.deepEqual(w.rotation.toArray().slice(0, 3), [0, 0, 0])
    assert(w.position.equals(hubs[i]), 'parking keeps its own contact fit')
  })
  assert.equal(gear.running.value + gear.braking.value, 0)
  assert.equal(gear.beam.visible, false)
  // The jump from the car park back to the road must not spin the wheels.
  const [first] = trip(-1, road.len - 11, 5)
  follow(car, gear, first)
  assert.equal(roll(wheels[0]), 0)
  darkness.value = 0
})

test('brake lights follow the pedal and the beams come on at dusk over the road ahead', () => {
  const { car, gear, wheels } = assembled()
  for (const step of trip(1, 700, 20)) follow(car, gear, step)
  assert(gear.running.value > 0.99)
  assert(gear.braking.value < 0.01)
  assert.equal(gear.beam.visible, false, 'no pool of light by day')
  let end
  for (const step of trip(1, 720, 20, { brake: true })) {
    follow(car, gear, step)
    end = step
  }
  assert.equal(end.speed, 0)
  assert(gear.braking.value > 0.99)
  const still = roll(wheels[0])
  for (let i = 0; i < 60; i++) follow(car, gear, { ...end, brake: false })
  assert.equal(roll(wheels[0]), still, 'no creep at a standstill')
  assert(gear.braking.value < 0.01)

  darkness.value = 0.4
  follow(car, gear, end)
  assert(gear.beam.visible)
  const { position } = gear.beam.geometry.attributes
  const q = V()
  for (let i = 0; i < position.count; i++) {
    q.fromBufferAttribute(position, i).add(gear.beam.position)
    const above = q.y - asphalt(q.x, q.z)
    assert(above > 0.04 && above < 0.25)
    q.sub(car.position)
    assert(q.x * Math.sin(end.facing) + q.z * Math.cos(end.facing) > 2, 'starts at the bumper')
  }
  darkness.value = 0
})

test('the procedural car still drives while the model loads', () => {
  const car = buildCar(new T.Scene())
  const { gear } = car.userData
  const before = car.children.length
  for (const step of trip(1, 700, 5)) follow(car, gear, step)
  gear.rest()
  assert.equal(car.children.length, before)
  assert(car.children[0].geometry.attributes.color, 'vertex-coloured fallback')
})

test('tunnels light the car in daylight and the contact can only darken the road', () => {
  const { car, gear } = assembled()
  const material = car.getObjectByName('Contact').material
  assert.equal(material.fog, false)
  const pixels = material.map.image.data
  let opaque = 0
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i] + pixels[i + 1] + pixels[i + 2], 0)
    opaque = Math.max(opaque, pixels[i + 3])
  }
  assert(opaque > 180)
  darkness.value = 0
  const [inside] = trip(1, 17144, 10)
  follow(car, gear, inside)
  gear.drive(0.016, { ground: asphalt, tunnel: 1 })
  assert.equal(gear.beam.visible, true)
  gear.drive(0.016, { ground: asphalt })
  assert.equal(gear.beam.visible, false)
  gear.drive(0.016, { ground: asphalt, tunnel: 1 })
  gear.rest()
  assert.equal(gear.cover.value, 0)
  assert.equal(gear.beam.visible, false)
})
