import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { height } from './height.mjs'
import { prepare, distance, wrap, at, bearing, nextFork } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { slideBox } from '../src/contacts.js'
import { liftLines } from '../src/lift-lines.js'
import { planSigns } from '../src/piste-signs.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const runs = atlas.runs.map(prepare)
const lifts = liftLines(atlas, height)
const snow = createSnowSurface(runs)
const signs = planSigns(atlas, snow, lifts, height)

test('direction boards match selectable downhill forks on both sides of the border', () => {
  assert(signs.length >= 110)
  assert(signs.some((b) => b.run.area === 8))
  assert(signs.some((b) => b.run.name === 'Kandahar Agnelli' && b.panels[1].run.name === 'Standard'))
  for (const { run, split, panels, s } of signs) {
    const branch = nextFork(runs, run, s, 42)
    assert.equal(branch.exit, split)
    assert(panels[0].angle > panels[1].angle)
    const index = branch.side === 'left' ? 0 : 1
    assert.equal(panels[index].run, branch.line)
    assert.equal(panels[1 - index].run, run)
    assert(panels.every((p) => p.run.name !== 'Link' && p.run.diff < 4))
  }
})

test('posts and solid panels stay off groomed runs and away from buildings and lift lanes', () => {
  const boxes = lifts.footprints.concat(lifts.lanes, lifts.buildings)
  for (const [i, { run, s, p, posts, yaw, box }] of signs.entries()) {
    for (const q of [p, ...posts]) {
      assert(!snow.contains(...q))
      assert(!lifts.liftClear(...q))
      assert(slideBox([...q], box, 0) > 0)
      assert(!boxes.some((b) => slideBox([...q], b, 0.7)))
    }
    assert(!signs.slice(0, i).some((b) => distance(b.p, p) < 54))
    assert(Math.abs(wrap(bearing(p, at(run, s - 26)) - yaw)) < 1)
  }
})

test('the arrow stays on the right when the main piste bends farther left than its branch', () => {
  const line = prepare({
    name: 'A',
    p: [
      [0, 0],
      [0, 30],
      [30, 45],
    ],
    links: [[30, 1, 0]],
  })
  const branch = prepare({
    name: 'B',
    p: [
      [0, 30],
      [12, 60],
    ],
  })
  for (const s of [0, 20, 26, 30, 32]) assert.equal(nextFork([line, branch], line, s, 40).side, 'right')
})
