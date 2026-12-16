import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { guestCamera, journeyPanel } from '../src/journey-view.js'
import { nearestBase, specials, counterOrder } from '../src/resort-guide.js'

const { areas } = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url)))

test('Guide opens at the nearest base and defaults to Sestriere before travel', () => {
  assert.equal(areas[nearestBase(areas)].name, 'Sestriere')
  areas.forEach(({ p: [x, z] }, i) => assert.equal(nearestBase(areas, [x + 10, z - 5]), i))
})

test('Every square sells its own special without spending day-pass money', () => {
  assert.equal(specials.length, areas.length)
  assert.equal(new Set(specials.map(([name]) => name)).size, areas.length)
  specials.forEach(([item, price], i) => {
    assert.ok(price > 0)
    assert.equal(counterOrder(i, price + 64, false).money, price + 64)
    const order = counterOrder(i, price + 65, false)
    assert.equal(order.money, 65)
    assert.ok(order.message.includes(item))
    assert.equal(counterOrder(i, price - 1, true).money, price - 1)
    assert.equal(counterOrder(i, price, true).money, 0)
  })
})

test('The departure timer counts down without repeating the activity announcement', () => {
  const timer = {}
  const announcements = []
  const caption = {
    set textContent(text) {
      announcements.push(text)
    },
  }
  const panel = journeyPanel({
    querySelector: (key) => ({ small: caption, '[role="timer"]': timer })[key] ?? {},
  })
  const guest = { stage: 'queue', activity: 'Waiting for Pattemouche-Anfiteatro' }
  for (const [wait, expected] of [
    [846.4, '14m 07s'],
    [60, '1m 00s'],
    [0.1, '1s'],
  ]) {
    panel.update({ ...guest, wait })
    assert.equal(timer.hidden, false)
    assert.equal(timer.textContent, 'Departs in ' + expected)
  }
  assert.deepEqual(announcements, [guest.activity])
  panel.update({ stage: 'lift', wait: null })
  assert.equal(timer.hidden, true)
  assert.equal(timer.textContent, '')
})

test('Guest camera keeps a skier in view from street to high chair and over a crest', () => {
  const state = {}
  const obstacles = { height: (x, z) => 90 - Math.abs(z) * 0.38, walls: [], boxes: [], trees: [], towers: [] }
  for (const stage of ['street', 'queue', 'lift', 'unload', 'piste', 'cafe']) {
    for (let n = 0; n < 60; n++) {
      const p = [0, n / 10 - 3]
      const yaw = (n % 2 ? 1 : -1) * (Math.PI - 0.01)
      const y = obstacles.height(...p) + (stage === 'lift' ? 12 : 0)
      const before = state.heading
      const shot = guestCamera(state, { stage, p, yaw, y }, 1 / 60, obstacles)
      assert.ok(shot.eye.y >= obstacles.height(shot.eye.x, shot.eye.z) + 0.8)
      assert.ok(Math.abs(shot.aim.y - y - 1) < 0.6)
      if (before != null) assert.ok(Math.abs(state.heading - before) < 0.034)
      assert.ok(shot.focus.distanceTo(shot.eye) < 11)
    }
  }
})

test('Guest camera retracts at a wall then eases back to the walking distance', () => {
  const state = {}
  const obstacles = { height: () => 0, walls: [], boxes: [], trees: [], towers: [] }
  const frame = () => -guestCamera(state, { stage: 'street', p: [0, 0], yaw: 0 }, 1 / 60, obstacles).eye.z
  const free = frame()
  obstacles.walls.push([0, -2.5, 10, 0.5, 0])
  assert.ok(frame() < 2.25)
  obstacles.walls.length = 0
  assert.ok(frame() < free)
  for (let i = 0; i < 180; i++) frame()
  assert.ok(Math.abs(frame() - free) < 0.01)
})

test('The night camera can frame the blade and tiller in portrait or landscape', () => {
  for (const aspect of [390 / 844, 320 / 568, 844 / 390, 16 / 9]) {
    const row = { p: [0, 0], yaw: 0, stage: 'groomer' }
    const rig = {}
    const shot = guestCamera(rig, row, 1 / 60, {
      aspect,
      height: () => 0,
      trees: [],
      walls: [],
      boxes: [],
      towers: [],
    })
    const width = 2 * rig.range * aspect * Math.tan((shot.fov * Math.PI) / 360)
    assert.ok(width > 11.5)
    assert.ok(shot.fov < 80)
  }
})
