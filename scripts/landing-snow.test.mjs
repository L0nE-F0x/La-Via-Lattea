import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, PerspectiveCamera } from 'three/webgpu'
import { motion } from '../src/motion.js'
import { powderSpray } from '../src/powder.js'
import { landSpin } from '../src/riding.js'
import { groomedSnow, deepSnow, pisteThickness } from '../src/snow-surface.js'

const height = (x, z) => 0.28 * x - 0.36 * z
const contact = { p: [3, -2], yaw: 0.7, speed: 12, impact: 4, skid: 0 }
const [cx, cz] = contact.p

function run(surface = groomedSnow, quality = 'High', pisteHeight) {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  camera.position.set(0, 4, -6)
  const spray = powderSpray(scene, camera, { height }, { quality, weather: 'Clear' }, pisteHeight)
  const [clouds, chips] = scene.children
  // By render time the rider has moved and turned. Stop the continuous
  // spray so we can follow just the grains released on contact.
  function frame(t, landing = null, riding = true, air = 0) {
    spray([4, -1], t, -0.8, -1, 0.8, 0, riding, air, surface, landing)
  }
  return { clouds, chips, frame, camera }
}

function points(mesh) {
  const m = mesh.instanceMatrix.array
  return Array.from({ length: mesh.count }, (_, i) => m.slice(i * 16 + 12, i * 16 + 15))
}

test('snow leaves the saved contact along both edges, including the raised piste shoulder', () => {
  for (const [surface, rise] of [
    [groomedSnow, pisteThickness],
    [deepSnow, 0],
    [deepSnow, 0.04],
  ]) {
    const { chips, frame } = run(surface, 'High', () => rise)
    frame(0, null, true, 1)
    frame(0.1, contact)
    const u = Math.sin(contact.yaw),
      v = Math.cos(contact.yaw)
    const sides = new Set()
    for (const [x, y, z] of points(chips)) {
      const across = v * (x - cx) - u * (z - cz)
      const along = u * (x - cx) + v * (z - cz)
      const clearance = y - height(x, z) - rise
      assert(Math.abs(across) > 0.13 && Math.abs(across) < 0.16)
      assert(Math.abs(along) < 0.66 && clearance > 0 && clearance < 0.06)
      sides.add(Math.sign(across))
    }
    assert.equal(sides.size, 2)
    for (const t of [0.2, 0.3, 0.4]) {
      frame(t)
      for (const [x, y, z] of points(chips)) assert(y > height(x, z) + rise)
    }
  }
})

test('skid spray follows velocity across the board after either a regular or a switch landing', () => {
  for (const side of [-1, 1]) {
    for (const turns of [0, 1]) {
      const rider = motion(contact.yaw, contact.speed)
      rider.spin = turns * Math.PI + side * 0.5
      landSpin(rider)
      assert.equal(rider.switch, !!turns)
      const { frame, chips } = run()
      const angle = rider.yaw + rider.skidAngle
      frame(0, { ...contact, skid: rider.skidAngle })
      frame(0.1)
      const offsets = points(chips).map(([x, , z]) => Math.cos(angle) * (x - cx) - Math.sin(angle) * (z - cz))
      const mean = offsets.reduce((sum, d) => sum + d, 0) / offsets.length
      assert(mean * side < -0.3)
    }
  }
})

test('impact, cross speed and loose snow increase the burst within both graphics budgets', () => {
  function count(impact, skid, surface, quality) {
    const { frame, clouds, chips } = run(surface, quality)
    frame(0.1, { ...contact, impact, skid })
    return [chips.count, clouds.count]
  }
  const soft = count(2, 0)
  const firm = count(5, 0)
  const skid = count(5, 0.9)
  const powder = count(5, 0.9, deepSnow)
  const reduced = count(5, 0.9, deepSnow, 'Performance')
  for (const i of [0, 1]) {
    assert(soft[i] > 0 && soft[i] < firm[i] && firm[i] < skid[i] && skid[i] < powder[i])
    assert(reduced[i] > 0 && reduced[i] < powder[i] / 2)
  }
  assert(powder[0] <= 117 && powder[1] <= 18)
  assert.deepEqual(count(20, 0.9, deepSnow), powder)
})

test('airtime, walking and airborne frames cannot emit a second landing burst', () => {
  const { frame, chips, clouds } = run()
  frame(0.1, contact, false)
  frame(0.2, contact, true, 1)
  frame(0.3)
  assert.equal(chips.count + clouds.count, 0)
})

test('a close camera fades even the heaviest burst before it covers the lens', () => {
  const { frame, clouds, chips, camera } = run(deepSnow)
  camera.position.set(cx, height(cx, cz), cz)
  frame(0, { ...contact, impact: 5, skid: 0.9 })
  for (const mesh of [clouds, chips]) {
    for (let i = 0; i < mesh.count; i++) assert(mesh.geometry.attributes.color.getW(i) < 0.2)
  }
})

test('a standing landing follows the same arc at 30 and 120 Hz and clears within 0.6 seconds', () => {
  function flight(hz) {
    const { frame, clouds, chips } = run(deepSnow)
    frame(0, { ...contact, speed: 0 })
    for (let i = 1; i <= hz / 10; i++) frame(i / hz)
    const arc = points(chips)
    assert(arc.length > 0)
    for (let i = hz / 10 + 1; i <= hz * 0.6; i++) frame(i / hz)
    assert.equal(chips.count + clouds.count, 0)
    return arc
  }
  assert.deepEqual(flight(30), flight(120))
})
