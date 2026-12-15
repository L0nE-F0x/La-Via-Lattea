import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Raycaster, Vector3 } from 'three/webgpu'
import { Batch } from '../src/geometry.js'
import { person } from '../src/people.js'
import { officeWindows, staffWindow } from '../src/skipass-office.js'
import { rackSki } from '../src/skipass-rack.js'

test('the service opening stays clear between the four glazed windows', () => {
  const office = new Group()
  const trim = new Batch()
  officeWindows(office, trim)
  assert.equal(office.children.length, 1)
  const pane = office.children[0]
  assert.equal(pane.material.transparent, true)
  assert.equal(pane.material.depthWrite, false)
  trim.bake(office)
  const sight = (x, z, dx, dz) =>
    new Raycaster(new Vector3(x, 1.56, z), new Vector3(dx, 0, dz)).intersectObject(office)
  assert.equal(sight(0, 3, 0, -1).length, 0)
  for (const side of [-1, 1]) {
    assert.equal(sight(side * 0.956, 3, 0, -1)[0].object, pane)
    assert.equal(sight(side * 3, 0.41, -side, 0)[0].object, pane)
  }
})

test('the clerk lifts one pass above the sill and lowers it clear of the worktop', () => {
  const clerk = person('walk', 4)
  const serve = staffWindow(clerk)
  const hand = clerk.limbs[1].hand
  const bounds = new Box3()
  for (let i = 0; i <= 630; i++) {
    serve(i / 60)
    clerk.root.updateMatrixWorld(true)
    assert(bounds.setFromObject(hand, true).max.z < 0.96)
    if (i === 108) {
      const pass = hand.getObjectByName('DayPass')
      assert(pass.visible)
      assert(bounds.setFromObject(pass, true).min.y > 1.141)
      assert(new Vector3(1, 0, 0).transformDirection(pass.matrixWorld).z > 0.75)
    }
  }
  const pass = hand.getObjectByName('DayPass')
  assert(!pass.visible)
  serve(12.3)
  assert(pass.visible)
  assert.equal(hand.getObjectByName('DayPass'), pass)
})

test('the ten rack skis have solid bases and curl up only at the tips', () => {
  for (const [i, h] of [1.73, 1.55, 1.81, 1.41, 1.64].entries()) {
    for (const side of [-1, 1]) {
      const batch = new Batch()
      batch.add(rackSki(i, h, side), 0xffffff)
      const ski = batch.bake()
      function back(y) {
        const cast = new Raycaster(new Vector3(0, y, -1), new Vector3(0, 0, 1))
        return cast.intersectObject(ski)[0].point.z
      }
      for (let y = 0.02; y < h - 0.07; y += 0.095) assert(Math.abs(back(y)) < 0.0001)
      assert(back(h + 0.14) > 0.04)
    }
  }
})
