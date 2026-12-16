import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { crowd } from '../src/crowd.js'
import { motion } from '../src/motion.js'
import { sweepContact } from '../src/contacts.js'
import { impactSpeed, wipeout } from '../src/riding.js'
import { advanceCourse, applyImpact, delayJourney, publishBody } from '../src/guest-contacts.js'
import { recoverGuest } from '../src/guest-fall.js'
import { person } from '../src/people.js'
import { advance, timedPath } from '../src/slope-traffic.js'
import { createSnowSurface } from '../src/snow-surface.js'

const slope = (_, z) => -0.21 * z
const watched = () => true

function fixture(village = false) {
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  const terrain = { height: village ? () => 0 : slope, shade: { tracks: { skier() {} } } }
  const atlas = { areas: village ? [{ p: [0, 0] }] : [], huts: [], runs: [], lifts: [], towers: [] }
  const world = {
    snow: createSnowSurface(
      village
        ? []
        : [
            {
              p: [
                [0, -20],
                [0, 35],
              ],
              width: 16,
            },
          ],
    ),
    buildings: [],
    footprints: [],
    laneBoxes: [],
    traffic: {},
    counter: { visible: false, position: { x: 400, z: 400 } },
  }
  const people = crowd({ scene, camera, terrain, trunks: [] }, atlas, { quality: 'Performance' }, world)
  function frame(t, p = [0, 0]) {
    camera.position.set(p[0], 3, p[1] - 4)
    people.update(p, 0, 'ride', t, 0, true, 10)
    return people.bodies
  }
  return { people, scene, frame, arrive: world.traffic.arrival }
}

test('contacts follow the last visible position, motion and equipment on both sides of a flat', () => {
  const g = { kind: 'ski', scale: 0.72 }
  const q = { x: 1, z: 0, yaw: 0, speed: 9 }
  const body = publishBody(g, q, 3)
  assert.equal(body.kind, 'ski')
  assert.equal(body.vz, 9)
  assert.equal(body.vx, 0)
  const radius = body.radius
  assert.strictEqual(publishBody(g, { ...q, x: 1.06, z: 0.11, walk: true }, 3.1, 3), body)
  assert.equal(body.kind, 'walk')
  assert(body.radius < radius)
  assert.equal(body.prevX, 1)
  assert.equal(body.prevZ, 0)
  assert(Math.abs(body.vx - 0.6) < 1e-8 && Math.abs(body.vz - 1.1) < 1e-8)
  publishBody(g, { ...q, z: 81 }, 12, 11.9)
  assert.equal(body.dt, 0)
  assert.equal(body.vz, 9)
  assert.equal(body.prevZ, 81)
})

test('the rider and guest agree on square and glancing hits before either velocity changes', () => {
  for (const nx of [0, 0.8, 0.95]) {
    const guest = { kind: 'board', outfit: 3, variant: 1, scale: 0.85 }
    const body = publishBody(guest, { x: 0, z: 0, yaw: 0, speed: 3 }, 4)
    const hit = { body, nx, nz: -Math.sqrt(1 - nx ** 2) }
    const rider = motion(0, 19)
    const fall = wipeout(rider, hit, impactSpeed(rider, hit))
    assert.equal(guest.fall.glance, fall.glance)
    if (nx === 0.8) assert(fall.glance > 0 && fall.glance < 1)
    else assert.equal(fall.glance, nx ? 1 : 0)
    for (const key of ['outfit', 'variant', 'scale']) assert.equal(body[key], guest[key])
  }
})

test('a skier arriving from a lift slides to rest, sheds their skis and rejoins without affecting a matching outfit', () => {
  const { frame, scene, arrive, people } = fixture()
  for (const x of [0, 3, 60]) arrive({ outfit: 3 }, { x, z: 0, y: 0, yaw: 0 }, true, 0.5)
  const bodies = frame(0)
  assert.equal(bodies.length, 2)
  const skiers = scene.children.filter((o) => o.visible && o.getObjectByName('LeadBoot'))
  assert.equal(skiers.length, 2)
  for (const { position: p } of skiers) assert(p.y - slope(p.x, p.z) > 0.07)
  const guest = bodies.find((b) => b.x < 1)
  const neighbor = bodies.find((b) => b !== guest)
  assert.equal(guest.kind, 'ski')
  assert(guest.hit(14, 3))
  assert(!guest.hit())
  let previous = { ...guest },
    parked
  for (let i = 1; i <= 360; i++) {
    const t = i / 60
    // Change the LOD sorting order of the two front guests after impact.
    frame(t, [i < 24 ? 3 : guest.x, guest.z])
    assert.equal(people.bodies, bodies)
    assert.equal(bodies.filter((b) => b === guest).length, 1)
    assert(Math.hypot(guest.x - previous.x, guest.z - previous.z) < 0.29)
    assert.equal(neighbor.down, false)
    if (i === 61) parked = { ...guest }
    if (i === 90) {
      assert(guest.down && guest.height < 1)
      assert(Math.hypot(guest.x - parked.x, guest.z - parked.z) < 1e-6)
      assert(Math.hypot(guest.vx, guest.vz) < 1e-5)
      const visible = scene.children.filter((o) => o.visible && o.getObjectByName('LeadBoot'))
      assert.equal(visible.length, 2)
      for (const name of ['LeadBoot', 'RearBoot']) {
        const lost = visible.filter((o) => !o.getObjectByName(name).children[0].visible)
        assert.equal(lost.length, 1)
        assert(Math.abs(lost[0].rotation.z) > 1.2)
      }
    }
    previous = { ...guest }
  }
  assert(!guest.down)
  assert(guest.z > parked.z + 7)
  assert(guest.vz > 3)
  for (const actor of scene.children.filter((o) => o.visible && o.getObjectByName('LeadBoot'))) {
    assert(actor.getObjectByName('LeadBoot').children[0].visible)
    assert(actor.getObjectByName('RearBoot').children[0].visible)
  }
  frame(7, [700, 700])
  assert.equal(bodies.length, 0)
})

test('a local stops following their loop, cannot chat during a fall, and resumes on foot', () => {
  const { frame, people } = fixture(true)
  const walker = frame(0)[0]
  assert.equal(walker.kind, 'walk')
  const count = people.locals.length
  assert(walker.hit(6, 3))
  let stop
  for (let i = 1; i <= 160; i++) {
    frame(i / 30, [walker.x, walker.z])
    assert(people.bodies.includes(walker))
    if (i === 30) stop = { ...walker }
    if (i === 43) {
      assert(walker.down)
      assert(Math.hypot(walker.x - stop.x, walker.z - stop.z) < 1e-6)
      assert(people.locals.length < count)
    }
  }
  assert(!walker.down)
  assert(Math.hypot(walker.x - stop.x, walker.z - stop.z) > 1)
})

test('a collision delays one pupil without changing the other students or the instructor', () => {
  const path = Array.from({ length: 121 }, (_, i) => [0, i * 3])
  const track = timedPath(path, slope, 7)
  const squad = [1, 2, 3, 4].map((outfit, i) => ({ kind: 'board', outfit, delay: 1.1 * i }))
  const entry = {
    track,
    squad,
    delay: 0,
    period: track.duration + 7,
    goals: path.slice(-4).reverse(),
    rank: 0,
    slot: 120,
  }
  const original = { ...entry }
  const pupil = squad[1]
  let previous
  for (let i = 0; i < 270; i++) {
    const t = i / 30
    const control = new Map()
    advance(original, t, 5, watched, (g, q) => control.set(g, q))
    const seen = new Set()
    advanceCourse(entry, t, 5, watched, (g, q) => {
      assert(!seen.has(g))
      seen.add(g)
      if (g.fall) applyImpact(g, q, t)
      if (g !== pupil) assert(Math.abs(control.get(g).z - q.z) < 1e-7)
      else {
        const body = publishBody(g, q, t, (i - 1) / 30)
        if (i === 40) assert(body.hit())
        if (previous) assert(Math.abs(body.z - previous.z) < 0.27)
        if (i === 269) {
          assert(!body.down)
          assert(body.z < control.get(g).z - 8)
          assert(body.vz > 6)
        }
        previous = { ...body }
      }
    })
    assert.equal(seen.size, squad.length)
  }
})

test('the visible fallen rider stays centred on the contact point, and equipment remains on the board', () => {
  for (const kind of ['board', 'ski', 'walk'])
    for (const side of [-1, 1]) {
      const actor = person(kind, 3)
      const feet = actor.limbs.map(({ shoe }) => shoe.position.clone())
      actor.root.position.set(0, kind === 'walk' ? 0.043 : 0.096, 0)
      recoverGuest(actor, kind, { age: 1, side, rise: 2, duration: 1, tilt: 1 }, 0, 0)
      actor.root.updateMatrixWorld()
      const centre = actor.hips.getWorldPosition(new Vector3())
      assert(Math.abs(centre.x) < 0.25 && Math.abs(centre.z) < 0.32)
      assert(centre.y > 0.18 && centre.y < 0.6)
      for (const [i, { shoe, upper, fore }] of actor.limbs.entries()) {
        if (kind === 'board') assert(shoe.position.equals(feet[i]))
        assert(upper.scale.y > 0.22 && upper.scale.y < 0.4)
        assert(fore.scale.y > 0.22 && fore.scale.y < 0.4)
      }
    }
})

test('a sweeping impact catches a moving snowboarder and allows a jump above their lowered silhouette', () => {
  const guest = { kind: 'board', outfit: 1, started: 0 }
  const q = { x: 0, z: 0, yaw: 0, speed: 8, turn: 0 }
  const body = publishBody(guest, q, 0)
  const hit = sweepContact([-2, 0], [2, 0], [], [body], 0, 0.1, 0)
  assert.equal(hit.body, body)
  const player = { vx: 40, vz: 0, yaw: Math.PI / 2, spin: 0, skidAngle: 0 }
  const fall = wipeout(player, hit, impactSpeed(player, hit))
  assert.equal(fall.kind, 'board')
  assert(body.down)
  assert.equal(guest.fall.side, -1)
  delayJourney(guest, 1)
  applyImpact(guest, q, 1)
  publishBody(guest, q, 1, 0)
  assert(sweepContact([-2, 0], [2, 0], [], [body], 0, 0.1, 1))
  assert.equal(sweepContact([-2, 0], [2, 0], [], [body], 0.96, 0.1, 1), null)
})
