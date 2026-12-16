import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene } from 'three/webgpu'
import { groundFall } from '../src/board-fall.js'
import { crashPlayback, crashSeconds, crashSnapshot, glancing } from '../src/crash-playback.js'
import { V } from '../src/geometry.js'
import { delayJourney, publishBody } from '../src/guest-contacts.js'
import { recoverGuest } from '../src/guest-fall.js'
import { motion, tick } from '../src/motion.js'
import { person } from '../src/people.js'
import { createRecorder } from '../src/replay-recorder.js'
import { fallStep, wipeout } from '../src/riding.js'
import { bindingSide, outfits } from '../src/snowgear.js'
import { groomedSnow } from '../src/snow-surface.js'
import { wipeoutEffects } from '../src/wipeout-effects.js'

const slope = { dx: 0.1, dz: 0.22 }
const bank = (x, z) => -0.1 * x - 0.22 * z
const names = ['LeadSki', 'RearSki', 'LeftGlove', 'RightGlove', 'Beanie']

function stage() {
  const scene = new Scene()
  const fx = wipeoutEffects(scene, { height: bank })
  const part = (name) => scene.getObjectByName(name)
  // Everything that reaches the screen, as plain numbers.
  function picture() {
    const flakes = (name) => {
      const { count, instanceMatrix, geometry, visible } = part(name)
      const colours = geometry.attributes.color.array.slice(0, count * 4)
      return { count, visible, places: [...instanceMatrix.array.slice(0, count * 16)], colours: [...colours] }
    }
    return {
      shown: part('Wipeout').visible,
      gear: names.map((name) => {
        const { visible, position, quaternion, scale } = part(name)
        return visible ? [...position.toArray(), ...quaternion.toArray(), ...scale.toArray()] : null
      }),
      cloud: flakes('PowderCloud'),
      clumps: flakes('SnowClumps'),
      shade: flakes('GearShadows'),
    }
  }
  return { scene, fx, part, picture }
}

// A struck guest as the crowd publishes them, with the outfit on the body.
function struck(kind = 'ski', outfit = 5, at = { x: 0.2, z: 0.9, yaw: 0.8, speed: 5 }) {
  const actor = person(kind, outfit)
  actor.root.position.set(at.x, bank(at.x, at.z) + 0.04, at.z)
  actor.root.rotation.set(0, at.yaw, 0, 'YXZ')
  actor.pose(0, 0.3, 0.6)
  actor.root.updateMatrixWorld()
  const body = publishBody({ kind, outfit, started: 0 }, at, 0)
  Object.assign(body, { outfit, variant: 0, scale: 1, skiLegs: kind === 'ski' ? actor.limbs : null })
  return { actor, body }
}

// Crash, slide and get up through the real fall physics. Draw it at an
// uneven frame rate and record every frame, the way the game does.
function session({ hits = [{ at: 0.5 }], seconds = 5, speed = 15, set = stage(), each } = {}) {
  const tape = createRecorder()
  const rates = [60, 144, 75, 50, 120]
  const log = []
  let time = 100,
    p = [0, 0],
    fall = null,
    owed = 0
  const start = time
  const due = [...hits]
  for (let i = 0; time - start < seconds; i++) {
    const dt = 1 / rates[i % rates.length]
    owed += dt
    while (owed >= tick) {
      owed -= tick
      time += tick
      if (!fall && due.length && time - start >= due[0].at) {
        const { kind = 'ski', body, glance = 0, air = 0 } = due.shift()
        const m = motion(0, speed)
        m.lift = air
        const hit = { kind, body, nx: 0.2, nz: -0.98 }
        fall = wipeout(m, hit, speed)
        const crash = set.fx.burst(p, 0, speed, fall.kind, groomedSnow, fall.air, body, glance)
        tape.cue('burst', crash)
        continue
      }
      if (fall) {
        if (fallStep(fall, tick, slope, groomedSnow)) fall = null
        else p = [p[0] + fall.vx * tick, p[1] + fall.vz * tick]
      } else p = [p[0], p[1] + 2 * tick]
    }
    set.fx.update(dt, fall, p, groomedSnow)
    const effects = { yaw: 0, mode: 'ride', speed: fall?.speed ?? 2, hour: 10, surface: groomedSnow }
    tape.frame({ time, clock: time, p: V(p[0], bank(...p), p[1]), kind: 'board', fall, effects })
    log.push({ time, fall: fall && { ...fall }, picture: each === false ? null : set.picture() })
  }
  return { ...set, tape, log, clip: tape.capture(0, Infinity, time), time }
}

const hits = (kind = 'ski') => [{ at: 0.5, body: struck(kind).body }]

function near(a, b, tolerance = 1e-5) {
  assert.equal(a.shown, b.shown)
  a.gear.forEach((pose, i) => {
    assert.equal(!pose, !b.gear[i], names[i])
    pose?.forEach((v, k) => assert(Math.abs(v - b.gear[i][k]) < tolerance, names[i] + ' ' + (v - b.gear[i][k])))
  })
  for (const part of ['cloud', 'clumps']) {
    assert.equal(a[part].count, b[part].count, part)
    a[part].places.forEach((v, k) => assert(Math.abs(v - b[part].places[k]) < tolerance * 10, part))
  }
}

test('each drawn frame of a crash comes back off the tape as it looked live', () => {
  for (const kind of ['ski', 'board']) {
    const { log, clip } = session({ hits: hits(kind) })
    // Play it on a stage that never saw the crash.
    const other = stage()
    const film = crashPlayback(other.fx, clip)
    let compared = 0
    for (const frame of log) {
      if (!frame.fall || !frame.picture.shown) continue
      film.show(frame.time - clip.from)
      near(other.picture(), frame.picture)
      compared++
    }
    assert(compared > 100)
  }
})

test('a second of the crash is the same picture at any speed, after two seeks back, and in any order', () => {
  const { clip } = session({ hits: hits() })
  const { fx, picture } = stage()
  const film = crashPlayback(fx, clip)
  const marks = [0.62, 0.9, 1.3, 2.05, 3.1]
  const pass = (rate) => {
    const seen = []
    let t = 0
    for (const mark of marks) {
      while (t + rate / 60 < mark) film.show((t += rate / 60))
      film.show(mark)
      seen.push(picture())
    }
    return seen
  }
  const normal = pass(1)
  assert(normal.every((p) => p.shown && p.gear[0] && p.gear[1]))
  assert(normal.filter((p) => p.clumps.count > 20).length >= 3)
  // Seek back to the start, then play it again slowly. Then once more.
  assert.deepEqual(pass(0.25), normal)
  assert.deepEqual(pass(0.35), normal)
  for (const i of [4, 0, 3, 1, 2, 0, 4]) {
    film.show(marks[i])
    assert.deepEqual(picture(), normal[i])
  }
  // A cold start in the middle of the fall shows its debris at once.
  const cold = stage()
  crashPlayback(cold.fx, clip).show(marks[2])
  assert.deepEqual(cold.picture(), normal[2])
  // Nothing is left over before the hit or once the snow has settled.
  for (const t of [0.2, 0.5 + crashSeconds + 0.2]) {
    film.show(t)
    const { shown, gear, clumps, cloud } = picture()
    assert(!shown && gear.every((g) => !g) && !clumps.count && !cloud.count)
  }
})

test('slow motion blends between the steps of the gear without a stutter', () => {
  const { clip } = session({ hits: hits() })
  const { fx, part } = stage()
  const film = crashPlayback(fx, clip)
  const ski = part('LeadSki')
  let last = null,
    shortest = Infinity,
    longest = 0
  for (let t = 0.62; t < 0.8; t += 0.1 / 60) {
    film.show(t)
    if (last) {
      const moved = ski.position.distanceTo(last)
      shortest = Math.min(shortest, moved)
      longest = Math.max(longest, moved)
    }
    last = ski.position.clone()
  }
  assert(shortest > 0.002 && longest < shortest * 2.5, shortest + ' ' + longest)
})

test('closing a replay gives back the live debris, which carries on as if it had never opened', () => {
  const run = (interrupt) => {
    const set = session({ hits: [{ at: 0.5 }, { at: 3.9 }], seconds: 4.4 })
    const { fx, picture, clip } = set
    const frozen = picture()
    assert(frozen.shown && frozen.gear[0] && frozen.clumps.count)
    if (interrupt) {
      const film = crashPlayback(fx, clip)
      for (const t of [1, 4.1, 0.7, 2, 0, 4.3, 0.7]) film.show(t)
      assert.notDeepEqual(picture().gear, frozen.gear)
      film.close()
      assert.equal(film.open, 0)
      assert.deepEqual(picture(), frozen)
    }
    const after = []
    for (let i = 0; i < 60; i++) {
      fx.update(1 / 60)
      after.push(picture())
    }
    // Not one random number of the next crash may have been used up.
    const next = fx.burst([3, 3], 1, 14, 'ski')
    fx.update(0.4)
    return { after, next, last: picture() }
  }
  assert.deepEqual(run(true), run(false))
  // With no debris on the live snow there is nothing to bring back.
  const { fx, picture, clip } = session({ hits: hits(), seconds: 5 })
  assert(!picture().shown)
  const film = crashPlayback(fx, clip)
  film.show(1)
  assert(picture().shown)
  film.close()
  assert(!picture().shown)
})

test('the snapshot is small plain data that outlives the guest, the pool slot and a saved file', () => {
  const { actor, body } = struck('ski', 4)
  const { fx, part } = stage()
  const crash = fx.burst([0, 0], 0, 14, 'ski', groomedSnow, 0, body, 0.2)
  const text = JSON.stringify(crash)
  assert(text.length < 1500, text.length)
  assert.deepEqual(JSON.parse(text), crash)
  assert.deepEqual(structuredClone(crash), crash)
  assert.equal(crash.guest.print, '4:0')
  const blade = actor.limbs[0].shoe.children[0]
  assert.equal(part('LeadSki').children[0].geometry, blade.geometry)
  // The crowd moves on and dresses someone else from the same slot.
  actor.root.position.x += 40
  actor.root.updateMatrixWorld()
  Object.assign(body, { x: 99, outfit: 1, skiLegs: null })
  assert.equal(JSON.stringify(crash), text)
  const reel = fx.film(crash)
  reel.show(0)
  assert(part('LeadSki').position.length() < 2)
  assert.equal(part('LeadSki').children[0].geometry, blade.geometry)
  // Another visit has no memory of that print. It still draws a pair.
  const visit = stage()
  visit.fx.film(JSON.parse(text)).show(0)
  assert(visit.part('LeadSki').visible && visit.part('LeadSki').children[0].geometry)
})

test('a clip that begins during a fall keeps its loose gear on the same path', () => {
  const { tape, clip, time } = session({ hits: hits() })
  const whole = stage()
  const part = stage()
  const full = crashPlayback(whole.fx, clip)
  const late = tape.capture(clip.from + 1.2, Infinity, time)
  // The recorder drops a cue from before the clip unless it has an end.
  if (!late.cues.length) late.cues.push(...clip.cues)
  const film = crashPlayback(part.fx, late)
  for (const t of [0.1, 0.6, 1.4]) {
    film.show(t)
    full.show(t + late.from - clip.from)
    const a = part.picture(),
      b = whole.picture()
    a.gear.forEach((pose, i) => {
      assert.equal(!pose, !b.gear[i])
      pose?.forEach((v, k) => assert(Math.abs(v - b.gear[i][k]) < 1e-6))
    })
    assert(a.shown)
  }
})

test('scrubbing through a run of crashes keeps the buffers, the objects and the open reels bounded', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ at: 0.5 + i * 4.2, kind: i % 2 ? 'tree' : 'ski' }))
  const { clip, scene, fx, part } = session({ hits: many, seconds: 34, each: false })
  assert.equal(clip.cues.length, 8)
  const objects = () => {
    const ids = []
    scene.traverse((o) => ids.push(o.id, o.geometry?.id, o.instanceMatrix?.array.length))
    return ids
  }
  const before = objects()
  const film = crashPlayback(fx, clip)
  for (let i = 0; i < 400; i++) {
    film.show((i * 13.37) % clip.duration)
    assert(film.open <= 3)
    assert(part('SnowClumps').count <= 370 && part('PowderCloud').count <= 58)
    assert(part('GearShadows').count <= 13)
  }
  assert.deepEqual(objects(), before)
  film.close()
  assert(!part('Wipeout').visible && film.open === 0)
})

test('loose gear matches the guest: a skier loses the skis, a boarder only the mitts', () => {
  const { fx, part } = stage()
  const shown = () => names.filter((name) => part(name).visible)
  const cuffs = () => {
    const { color } = part('LeftGlove').geometry.attributes
    const seen = new Set()
    for (let i = 0; i < color.count; i++) seen.add(color.getX(i).toFixed(3) + color.getY(i).toFixed(3))
    return seen
  }
  const burst = (kind, outfit, glance) => {
    const { body } = struck(kind, outfit)
    fx.burst([0, 0], 0, 14, kind, groomedSnow, 0, body, glance)
    return shown()
  }
  assert.deepEqual(burst('ski', 2, 0), ['LeadSki', 'RearSki'])
  assert.deepEqual(burst('ski', 2, 1), ['LeadSki', 'RearSki'])
  assert.deepEqual(burst('board', 4, 0), ['LeftGlove', 'RightGlove'])
  const blue = cuffs()
  assert.deepEqual(burst('walk', 3, 0), ['LeftGlove', 'RightGlove'])
  assert.notDeepEqual(cuffs(), blue)
  // A brush takes nothing off, and a trunk has nothing to lose.
  assert.deepEqual(burst('board', 4, 1), [])
  fx.burst([0, 0], 0, 14, 'tree')
  assert.deepEqual(shown(), [])
  // The board stays on the guest who wears it.
  const rider = person('board', 4)
  const fall = { age: 1, side: 1, rise: 2, duration: 1, tilt: 1, glance: 0 }
  recoverGuest(rider, 'board', fall, 0, 0)
  assert(rider.root.getObjectByName('Snowboard').visible)
  assert(rider.limbs[0].hand.scale.x < 0.9)
  recoverGuest(rider, 'board', null, 0, 0)
  assert.equal(rider.limbs[0].hand.scale.x, 1)
  assert(outfits[4])
})

test('the angle of the hit, seen from the other body, tells a scrape from a square blow', () => {
  const head = { nx: 0, nz: -1 }
  assert.equal(glancing({ vx: 0, vz: 14 }, head), 0)
  assert(glancing({ vx: 13, vz: 4.4 }, head) > 0.95)
  const half = glancing({ vx: 10, vz: 9 }, head)
  assert(half > 0.1 && half < 0.6)
  // Both ride down the same piste at speed. Only the drift between them counts.
  const body = { vx: 0, vz: 12 }
  assert.equal(glancing({ vx: 5, vz: 12 }, { nx: -1, nz: 0, body }), 0)
  assert.equal(glancing({ vx: 0, vz: 0 }, head), 0)
  // Without a contact normal the two positions have to do.
  const aside = crashSnapshot([0, 0], 0, 8, 'ski', groomedSnow, 0, { x: 0.9, z: 0.1, yaw: 0, vx: 0, vz: 3 })
  const ahead = crashSnapshot([0, 0], 0, 8, 'ski', groomedSnow, 0, { x: 0.1, z: 0.9, yaw: 0, vx: 0, vz: 3 })
  assert(aside.glance > 0.9 && ahead.glance === 0)
})

test('a trunk drops its snow from above, a scrape sends a sheet to one side and the skis off low', () => {
  const { fx, part } = stage()
  const flakes = () => {
    const { instanceMatrix, count } = part('SnowClumps')
    return Array.from({ length: count }, (_, i) => instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15))
  }
  const high = (list) => list.filter(([x, y, z]) => y - bank(x, z) > 1.6).length
  fx.burst([0, 0], 0, 14, 'tree')
  fx.update(0.5)
  assert(high(flakes()) > 15)
  fx.burst([0, 0], 0, 14, 'rock')
  fx.update(0.5)
  assert(high(flakes()) < 8)

  const lean = (glance) => {
    let left = 0,
      all = 0,
      peak = 0
    for (let i = 0; i < 12; i++) {
      const { body } = struck('ski', 5, { x: 0.8, z: 0.2, yaw: 0.1, speed: 6 })
      fx.burst([0, 0], 0, 12, 'ski', groomedSnow, 0, body, glance)
      for (let k = 0; k < 30; k++) {
        fx.update(1 / 60)
        if (k === 8)
          for (const [x] of flakes()) {
            all++
            if (x < 0) left++
          }
        for (const name of ['LeadSki', 'RearSki']) {
          const { x, y, z } = part(name).position
          peak += Math.max(0, y - bank(x, z)) / 720
        }
      }
    }
    return { left: left / all, peak }
  }
  const square = lean(0),
    scrape = lean(1)
  assert(Math.abs(square.left - 0.5) < 0.12)
  assert(scrape.left > 0.75)
  assert(square.peak > scrape.peak * 1.6)
})

const point = (object) => object.getWorldPosition(V())
function riderFall(kind, glance, side = 1, speed = 16) {
  const m = motion(0, speed)
  if (kind === 'edge') m.skidAngle = side * 1.4
  const fall = wipeout(m, kind === 'edge' ? { kind } : { kind, nx: -side, nz: 0 }, speed)
  fall.glance = glance
  return fall
}
function pose(rider, fall) {
  rider.root.position.set(0, 0, 0)
  rider.root.rotation.set(0, 0, 0, 'YXZ')
  rider.pose(0, fall.age * 3, 0, 0, 0, fall.tilt, fall.age, false, {}, false, 0, 0, false, 0, 0, 1)
  groundFall(rider, fall, () => 0)
  rider.root.updateMatrixWorld()
}

test('trunk, rider and scrape each have their own fall, with both boots on the board and no snaps', () => {
  const rider = person()
  const board = rider.root.getObjectByName('Snowboard')
  const shapes = new Map()
  for (const side of [1, -1])
    for (const [kind, glance] of [
      ['edge', 0],
      ['tree', 0],
      ['ski', 0],
      ['ski', 0.5],
      ['ski', 1],
    ]) {
      const fall = riderFall(kind, glance, side)
      const last = new Map()
      const shape = []
      while (!fallStep(fall, tick)) {
        pose(rider, fall)
        assert(rider.root.matrixWorld.elements.every(Number.isFinite))
        for (const [i, { shoe, calf, fore, hand }] of rider.limbs.entries()) {
          assert(board.worldToLocal(point(shoe)).distanceTo(bindingSide[i]) < 1e-6)
          for (const joint of [calf, fore, hand]) {
            const p = point(joint)
            assert(p.y > 0.04, 'joint under the snow')
            if (last.has(joint)) assert(p.distanceTo(last.get(joint)) < 0.14, kind + glance)
            last.set(joint, p)
          }
        }
        if (fall.age < 0.75) shape.push(point(rider.helmet), ...rider.limbs.map(({ hand }) => point(hand)))
      }
      shapes.set(kind + glance + side, shape)
    }
  const apart = (a, b) => Math.max(...a.slice(0, b.length).map((p, i) => p.distanceTo(b[i])))
  for (const side of [1, -1]) {
    const [edge, tree, square, , scrape] = ['edge0', 'tree0', 'ski0', 'ski0.5', 'ski1'].map((k) =>
      shapes.get(k + side),
    )
    for (const pair of [
      [edge, tree],
      [tree, square],
      [square, scrape],
      [tree, scrape],
    ])
      assert(apart(...pair) > 0.12, side + ' ' + apart(...pair))
  }
})

test('the pose of a fall depends on the recorded values alone', () => {
  const one = person(),
    two = person()
  const ages = []
  const fall = riderFall('ski', 0.4)
  while (!fallStep(fall, tick)) ages.push({ ...fall })
  const shot = (rider, f) => {
    pose(rider, f)
    return [rider.root, ...rider.limbs.map((l) => l.hand)].map((o) => o.matrixWorld.toArray())
  }
  const forward = ages.map((f) => shot(one, f))
  for (let i = ages.length - 1; i >= 0; i -= 7) assert.deepEqual(shot(two, structuredClone(ages[i])), forward[i])
})

test('a guest stands on their skis before the hit, falls the same way again, and spins out of a scrape', () => {
  const actor = person('ski', 3)
  const show = (guest, t) => {
    delayJourney(guest, t)
    actor.root.position.set(0, 0.042, 0)
    actor.root.rotation.set(0, 0, 0, 'YXZ')
    actor.pose(0, 0.2, 0.67, 0, 0, 0, t)
    recoverGuest(actor, 'ski', guest.fall, 0, 0)
    actor.root.updateMatrixWorld()
    return [actor.root, ...actor.limbs.flatMap((l) => [l.hand, l.shoe])].map((o) => o.matrixWorld.toArray())
  }
  const blades = () => actor.limbs.every(({ shoe }) => shoe.children[0].visible)
  const hit = (glance) => {
    const guest = { kind: 'ski', outfit: 3, started: 0 }
    publishBody(guest, { x: 0, z: 0, yaw: 0, speed: 8 }, 10).hit(-9, 13, glance)
    guest.fall.glance = glance
    return guest
  }
  const guest = hit(0)
  const first = show(guest, 10.6)
  assert(!blades())
  show(guest, 9.4)
  assert(blades())
  show(guest, 12)
  assert.deepEqual(show(guest, 10.6), first)
  assert(!blades())

  const spin = [0, 1].map((glance) => {
    let total = 0
    for (let i = 0; i < 60; i++) {
      const g = hit(glance)
      show(g, 11)
      total += Math.abs(g.fall.motion.sweep) / 60
    }
    return total
  })
  assert(spin[1] > spin[0] * 1.3, spin.join(' '))
})

test('an old cue without a seed still plays, and an effects object without films keeps its impulses', () => {
  const { clip } = session({ hits: [{ at: 0.5, kind: 'tree' }] })
  clip.cues[0].data = [[0, 1], 0, 14, 'ski', { ...groomedSnow }, 0]
  const { fx, picture } = stage()
  const film = crashPlayback(fx, clip)
  film.show(1)
  const first = picture()
  assert(first.shown && first.gear.every(Boolean))
  film.show(0.1)
  film.show(1)
  assert.deepEqual(picture(), first)

  const calls = []
  const plain = Object.fromEntries(
    ['burst', 'update', 'clear'].map((name) => [name, (...args) => calls.push([name, ...args])]),
  )
  const simple = crashPlayback(plain, clip)
  for (let t = 0; t < 2; t += 1 / 60) simple.show(t)
  const bursts = calls.filter(([name]) => name === 'burst')
  assert.equal(bursts.length, 1)
  assert.deepEqual(bursts[0].slice(1, 5), [[0, 1], 0, 14, 'ski'])
  calls.length = 0
  simple.show(0.2)
  assert.equal(calls[0][0], 'clear')
  simple.close()
  assert.equal(calls.at(-1)[0], 'clear')
})
