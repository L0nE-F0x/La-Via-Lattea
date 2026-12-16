import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bindingChange } from '../src/bindings.js'
import { groundFall } from '../src/board-fall.js'
import { motion } from '../src/motion.js'
import { person } from '../src/people.js'
import { drawInputs, recorded } from '../src/replay-frames.js'
import { carvePose, fallStep, wipeout } from '../src/riding.js'
import { groomedSnow } from '../src/snow-surface.js'

// These fail when another part of the game starts to draw something that the
// recorder does not know about. Add the field to src/replay-frames.js.
const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const parameters = (text, start) => {
  const from = text.indexOf(start) + start.length
  return text
    .slice(from, text.indexOf(') {', from))
    .split(',')
    .map((s) => s.trim().split(/\s*=/)[0])
    .filter(Boolean)
}

test('the tape holds every input of the live draw call, in order', () => {
  assert.deepEqual(parameters(source('render.js'), 'function draw('), drawInputs)
})

test('the snow and guest call keeps the order the replay plays back', () => {
  assert.deepEqual(parameters(source('effects.js'), 'function update('), [
    ...['p', 'yaw', 'mode', 't', 'speed', 'edge', 'air', 'slip', 'onPiste', 'open', 'hour', 'surface'],
    ...['landing', 'fall', 'recordedGuests'],
  ])
})

const covered = (value, name) => {
  for (const key of Object.keys(value)) assert(recorded[name].includes(key), `${name}.${key} is not recorded`)
}

test('every value the riding model hands to the pose is on the tape', () => {
  const m = motion(0, 14)
  covered(carvePose(m), 'carve')
  for (const hit of [{ kind: 'edge' }, { kind: 'tree', nx: 0, nz: -1 }]) {
    const fall = wipeout(motion(0, 14), hit, 12)
    fallStep(fall, 1 / 120)
    covered(fall, 'fall')
  }
  for (const [from, to] of [
    ['skate', 'ride'],
    ['ride', 'walk'],
  ])
    covered(bindingChange(from, to).pose(), 'skating')
  covered(groomedSnow, 'surface')
})

test('the rider never reads a pose field that is missing from the tape', () => {
  const missing = new Set()
  const watch = (value, name, nested = {}) =>
    new Proxy(value, {
      get(target, key) {
        if (key in nested) return nested[key]
        if (typeof key === 'string' && !recorded[name].includes(key)) missing.add(name + '.' + key)
        return target[key]
      },
    })
  const rider = person('board')
  const seat = person('seat')
  const carve = watch({ ...carvePose(motion(0, 14)), float: 0.5, flip: 1, clearance: 1 }, 'carve')
  const chair = watch({ t: 4, exitAge: -8, lane: 0 }, 'chair')
  const cabin = watch({ t: -5, type: 'gondola' }, 'cabin')
  for (const skating of [
    watch({ loose: 1, stand: 0.4, stroke: 0.3, push: 1 }, 'skating', { chair: undefined, cabin: undefined }),
    watch({ loose: 1, bend: 0.6 }, 'skating', { chair, cabin: undefined }),
    watch({}, 'skating', { cabin, chair: undefined }),
  ])
    for (const actor of [rider, seat, person('walk')])
      actor.pose(0.2, 1, 0.5, 0.4, 0.1, 0.3, 1, true, {}, false, 0.5, 0.5, 0.2, 0.1, 0, 1, skating, carve)
  const fall = wipeout(motion(0, 14), { kind: 'edge' }, 12)
  for (let i = 0; i < 60; i++) fallStep(fall, 1 / 120)
  groundFall(rider, watch(fall, 'fall'), () => 0)
  assert.deepEqual([...missing], [])
})
