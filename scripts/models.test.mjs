import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Quaternion } from 'three/webgpu'
import { Batch, V } from '../src/geometry.js'
import { person, liftBoard } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'
import { portrait, distantHead, wearsHat, expression } from '../src/portraits.js'
import { tower } from '../src/towers.js'
import { carriers, fitHanger } from '../src/lift-carriers.js'
import { liftLines } from '../src/lift-lines.js'
import { carrierAt, seatOffset } from '../src/lift-system.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { cable } = liftLines(atlas, height)
const near = (a, b) => assert(Math.abs(a - b) < 1e-5, a + ' != ' + b)
const part = (actor, name) => actor.root.getObjectByName(name)
const position = (actor, name) => part(actor, name).getWorldPosition(V())
const rotation = (node) => node.getWorldQuaternion(new Quaternion())

function checkBinding(actor, i) {
  const boot = part(actor, i ? 'RearBoot' : 'LeadBoot'),
    board = part(actor, 'Snowboard')
  const binding = bindingSide[i]
  const center = board.localToWorld(V().copy(binding))
  near(center.distanceTo(boot.getWorldPosition(V())), 0)
  const toes = new Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2 + binding.yaw)
  near(rotation(board).multiply(toes).angleTo(rotation(boot)), 0)
}

test('both boots stay on the footbeds through a carve, tuck and grab', () => {
  const actor = person()
  actor.root.rotation.set(-0.35, 0.47, -0.2)
  for (const edge of [-0.7, 0, 0.7])
    for (const grab of [-1, 0, 1]) {
      actor.pose(edge, 1, 1, grab, 0.27, 0.68)
      checkBinding(actor, 0)
      checkBinding(actor, 1)
    }
})

test('the carrying glove follows the edge throughout a walk and a run', () => {
  const actor = person('walk')
  for (const pace of [0.4, 1])
    for (let i = 0; i < 24; i++) {
      actor.pose(0, (i * Math.PI) / 12, pace)
      const point = part(actor, 'Snowboard').localToWorld(V(0.218, 0.068, 0))
      near(position(actor, 'CarryGlove').distanceTo(point), 0)
    }
})

test('the day pass meets the reader for the player and different guest heights', () => {
  for (const kind of ['walk', 'seat'])
    for (const id of [0, 2, 4]) {
      const actor = person(kind, id, 'lift')
      actor.pose(0, 1, 0.2, 0, 0, 0, 1, true, {}, false, 1, 1)
      const card = part(actor, 'DayPass')
      near(
        card.localToWorld(V(0.036, -0.115, 0.052)).distanceTo(V(0.39, 1.15, kind === 'seat' ? 0.82 : 0.35)),
        0,
      )
      actor.pose()
      assert.equal(card.visible, false)
    }
})

test('the same lead boot stays attached from placement through pickup, swing and unloading', () => {
  const walk = person('walk'),
    seat = person('seat')
  const deck = liftBoard()
  seat.root.add(deck)
  walk.root.position.z = 0.47
  for (let i = 0; i <= 60; i++) {
    walk.pose(0, 0, 0, 0, 0, 0, 0, false, {}, false, 0, 0, i / 60)
    walk.root.updateMatrixWorld()
    walk.root.traverse((m) => assert(m.matrixWorld.elements.every(Number.isFinite)))
    const free = position(walk, 'RearBoot')
    const local = part(walk, 'Snowboard').worldToLocal(free)
    // The board must pass behind the loose foot, never through it.
    assert(Math.abs(local.x) > 0.175 || Math.abs(local.z) > 0.85 || Math.abs(local.y) > 0.22)
  }
  checkBinding(walk, 0)
  seat.pose(0, 0, 0, 0, 0, 0, 0, true, {}, false, 1)
  for (const name of ['LeadBoot', 'RearBoot', 'Snowboard', 'PassGlove', 'CarryGlove']) {
    near(position(walk, name).distanceTo(position(seat, name)), 0)
  }
  near(rotation(deck).angleTo(rotation(part(walk, 'Snowboard'))), 0)
  for (let i = 0; i <= 180; i++) {
    const stand = Math.max(0, 1 - i / 30, (i - 150) / 30)
    seat.pose(0, 0, 0, 0, 0, 0, i / 60, true, {}, false, stand)
    checkBinding(seat, 0)
    if (i === 145) assert(deck.rotation.x < -0.12)
    if (i === 158) assert(deck.rotation.x > -0.13 && deck.rotation.x < -0.06)
  }
  near(deck.rotation.x, 0)
})

test('speech returns to neutral and distant guests retain their headgear colour', () => {
  const crown = (b) => {
    let k = 0
    for (let i = 3; i < b.p.length; i += 3) if (b.p[i + 1] > b.p[k + 1]) k = i
    return V().fromArray(b.c, k).normalize()
  }
  for (let id = 1; id <= 7; id++) {
    const far = new Batch()
    distantHead(far, id, 'walk', 0, 0)
    const { b, zones } = portrait(id, wearsHat('walk', id), true)
    near(crown(b).distanceTo(crown(far)), 0)
    const geometry = b.geom()
    const animate = expression(geometry, zones)
    const positions = geometry.attributes.position.array
    const neutral = positions.slice()
    animate(0.46, true)
    assert.notDeepEqual(positions, neutral)
    animate(1, false)
    assert.deepEqual(positions, neutral)
  }
})

test('carriers keep their grip on the rope and their floor level in both directions', () => {
  const models = carriers()
  for (const [name, type] of [
    ['Cit Roc', 'six'],
    ['Pattemouche-Anfiteatro', 'cable_car'],
    ['Sestriere - Fraiteve', 'gondola'],
  ]) {
    const l = atlas.lifts.find((l) => l.name === name)
    const root = models.passing(type)
    for (const dir of [-1, 1]) {
      const r = l.ops.departure(5, dir, 10)
      assert.equal(r.type, type)
      for (const f of [0, 0.02, 0.33, 0.67, 0.98, 1]) {
        const q = carrierAt(r, l.ops.trip * f, cable)
        root.position.set(q.x, q.y, q.z)
        root.rotation.y = q.yaw
        fitHanger(root, l, q)
        const [body, grip] = root.children
        near(grip.getWorldPosition(V()).y, q.h)
        near(grip.rotation.x, q.pitch)
        near(body.rotation.x, 0)
      }
      if (type === 'six') {
        assert.deepEqual(
          [-1, 0, 1].map((lane) => seatOffset(r, lane)),
          [-0.93, 0.31, 1.55],
        )
        const body = root.children[0].geometry
        body.computeBoundingBox()
        const width = Math.max(body.boundingBox.max.x, -body.boundingBox.min.x)
        assert(width < l.gauge - 0.47)
        // Swinging around the bullwheel must clear the central pier.
        const station = l.stations[dir > 0 ? 1 : 0]
        for (let i = 0; i <= 100; i++) {
          const q = carrierAt(r, l.ops.trip + (l.ops.turn * i) / 100, cable)
          const [x, z] = station.local([q.x, q.z])
          const dx = Math.max(0, Math.abs(x) - 0.47),
            dz = Math.max(0, Math.abs(z - 3.8) - 0.8)
          assert(Math.hypot(dx, dz) > width)
        }
      }
    }
  }
})

test('Piazza tower cornices stay inside the established roof envelope', () => {
  for (const [, , color, radius, floors] of atlas.towers) {
    const g = tower(new Batch(), color, radius, floors)
    g.computeBoundingBox()
    near(g.boundingBox.max.y, (36.5 / 34) * floors * 3.05)
    near(g.boundingBox.max.x, (13.8 / 13) * radius)
    near(g.boundingBox.min.z, (-13.8 / 13) * radius)
  }
})

function glb(name) {
  const bytes = readFileSync('public/' + name + '.glb')
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  assert.equal(data.materials.length, 1)
  assert([...data.buffers, ...(data.images || [])].every((b) => !b.uri))
  return (name) => {
    const part = data.meshes[data.nodes.find((n) => n.name === name).mesh]
    const [p] = part.primitives
    return {
      ...data.accessors[p.attributes.POSITION],
      triangles: data.accessors[p.indices].count / 3,
      keys: part.extras?.targetNames,
    }
  }
}
test('the two self-contained Blender exports share scale and origin between detail levels', () => {
  for (const [asset, name] of [
    ['pietro', 'Pietro'],
    ['cit-roc', 'Canopy'],
  ]) {
    const model = glb(asset)
    const near = model(name),
      far = model(name + 'Distant')
    assert(far.triangles < near.triangles * 0.2)
    for (const key of ['min', 'max'])
      for (let i = 0; i < 3; i++) assert(Math.abs(far[key][i] - near[key][i]) < 0.02)
    if (name === 'Pietro') {
      assert.deepEqual(near.keys, ['Speak', 'Blink'])
      assert(near.min[1] > -0.2 && near.max[1] > 0.17 && near.max[1] < 0.2)
    } else {
      assert(near.min[1] > 1 && near.max[2] > 8 && near.min[2] < -4)
    }
  }
})
