import test from 'node:test'
import assert from 'node:assert/strict'
import { footJump } from '../src/foot-jump.js'
import { motion, tick, walkStep } from '../src/motion.js'

test('a standing jump has a ballistic arc and a single landing', () => {
  const hop = footJump()
  hop.press()
  const heights = Array.from({ length: 120 }, () => hop.step(tick, 2042))
  const peak = Math.max(...heights)
  assert(peak > 0.53 && peak < 0.56)
  const landing = heights.findIndex((h) => !h)
  assert(landing >= 78 && landing <= 81)
  assert(heights.slice(landing).every((h) => h === 0))
  assert.equal(hop.bend, 0)
})

test('a jump keeps its world trajectory on a cross-slope and lands on the new support', () => {
  const flat = footJump(),
    down = footJump(),
    up = footJump()
  for (const hop of [flat, down, up]) {
    hop.step(tick, 2000)
    hop.press()
  }
  let hf, hd, hu
  for (let i = 1; i <= 130; i++) {
    const change = i * tick * 0.86
    hf = flat.step(tick, 2000)
    hd = down.step(tick, 2000 - change)
    hu = up.step(tick, 2000 + change)
    if (hu) assert(Math.abs(hu + change - hf) < 1e-8)
    if (hf) assert(Math.abs(hd - change - hf) < 1e-8)
    if (i === 65) assert(!hu && hf && hd)
    if (i === 90) assert(!hf && hd)
  }
  assert.equal(hd, 0)
})
test('air taps cannot double jump, only the last 120 ms can buffer a new jump', () => {
  const hop = footJump()
  hop.press()
  for (let i = 0; i < 82; i++) {
    if (i === 12) hop.press()
    hop.step(tick, 0)
  }
  assert.equal(hop.step(tick, 0), 0)
  hop.press()
  for (let i = 0; i < 86; i++) {
    if (i === 77) hop.press()
    hop.step(tick, 0)
  }
  assert(hop.step(tick, 0) > 0.1)
  hop.reset()
  assert.equal(hop.step(tick, 2000), 0)
  hop.press()
  hop.cancel()
  assert.equal(hop.step(tick, 2000), 0)
})
test('a running jump carries momentum when the movement key is released', () => {
  const body = motion(0, 4.8)
  for (let i = 0; i < 24; i++) walkStep(body, tick, 0, 0, 0, false, { dx: 0, dz: 0 }, true)
  assert(body.speed > 4 && body.speed < 4.8)
})
