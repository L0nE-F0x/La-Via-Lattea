import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Scene, Group } from 'three/webgpu'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { prepare } from '../src/routes.js'
import { passengers } from '../src/lift-people.js'
import { crowd } from '../src/crowd.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)

test('a 144 Hz display keeps both boots in stride between 120 Hz steps by Cit Roc', () => {
  const p = [84, 437]
  const camera = new PerspectiveCamera()
  camera.position.set(p[0], height(...p) + 2, p[1])
  const counter = new Group()
  counter.visible = false
  const world = {
    ...lines,
    laneBoxes: lines.lanes,
    traffic: {},
    counter,
    snow: { groomedAt: () => 1 },
  }
  const terrain = { height, shade: { tracks: { skier() {} } } }
  const people = crowd({ scene: new Scene(), terrain, trunks: [], camera }, atlas, { quality: 'High' }, world)
  const last = new Map()
  let walking = 0,
    held = 0
  for (let frame = 0; frame < 288; frame++) {
    const time = Math.floor((frame * 120) / 144) / 120
    people.update(p, 0, 'walk', time, 0, false, 9)
    for (const { contact, limbs } of people.locals) {
      const previous = last.get(contact)
      const boots = limbs.map(({ shoe }) => shoe.position.clone())
      if (previous?.frame === frame - 1) {
        for (const [i, boot] of boots.entries()) {
          const movement = boot.distanceTo(previous.boots[i])
          if (time === previous.time) {
            assert.equal(movement, 0)
            held++
          } else {
            assert(movement < 0.05, 'boot jumped ' + movement + ' m between ticks')
            if (movement > 0.005) walking++
          }
        }
      }
      last.set(contact, { time, boots, frame })
    }
  }
  assert(held > 100 && walking > 100)
})

test('guests walking toward a gondola keep the same pose on a redraw, including the moving row', () => {
  const line = atlas.lifts.find((l) => l.type === 'gondola'),
    station = line.stations[0]
  const scene = new Scene(),
    queue = passengers(scene, height)
  const start = line.ops.start(11, 1)
  function frame(now) {
    queue.begin(station.gate)
    queue.lineUp(station, { now, open: true, hour: 9 })
    queue.finish()
    return scene.children
      .filter((o) => o.visible && !o.isInstancedMesh)
      .flatMap((o) => ['LeadBoot', 'RearBoot'].map((key) => o.getObjectByName(key).position.toArray()))
  }
  let spread = 0
  for (let i = 0; i < 120; i++) {
    const t = start - 6 + i / 60
    const boots = frame(t)
    assert.deepEqual(frame(t), boots)
    for (let j = 0; j < boots.length; j += 2)
      spread = Math.max(spread, Math.abs(boots[j][2] - boots[j + 1][2]))
  }
  assert(spread > 0.3, 'at least one guest completed a walking stride')
})
