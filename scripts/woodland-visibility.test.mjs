import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Matrix4, PerspectiveCamera } from 'three/webgpu'
import { V } from '../src/geometry.js'
import { poseBoardFall } from '../src/board-fall.js'
import { braceFall } from '../src/guest-fall.js'
import { person } from '../src/people.js'
import { foliageWindow } from '../src/woods.js'

function player(kind = 'board') {
  const actor = person(kind)
  actor.board = actor.root.getObjectByName('Snowboard')
  return actor
}

// Cross-section of the opening at a branch's depth, before the rounded
// margin and dither. Test the meshes independently of the sampled joints.
const section = new Box3()
function gap({ min, max }, point) {
  const depth = -point.z
  section.min.set(min.x * depth, min.y * depth, -max.z)
  section.max.set(max.x * depth, max.y * depth, 0)
  return section.distanceToPoint(point)
}

function checkPose(actor, p, sight, height) {
  const camera = new PerspectiveCamera(58, 1.7, 0.11, 29500)
  const transform = new Matrix4()
  const point = V()
  for (const eye of [V(-0.45, 2.18, -4.1), V(3.7, 1.85, 0.4), V(0.3, 2.2, 1.4), V(0, 2.58, -0.08)]) {
    camera.position.copy(p).add(eye)
    camera.lookAt(V(p.x - 0.22, p.y + height, p.z))
    sight.fit(camera, p, actor)
    camera.updateMatrixWorld()
    actor.root.updateMatrixWorld()
    let worst = 0
    actor.root.traverseVisible((node) => {
      if (!node.isMesh) return
      transform.multiplyMatrices(camera.matrixWorldInverse, node.matrixWorld)
      const positions = node.geometry.attributes.position
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(transform)
        worst = Math.max(worst, gap(sight.bounds, point))
      }
    })
    assert(worst < 0.35, 'mesh extends ' + worst + ' m beyond the opening')
    assert(gap(sight.bounds, V(0.09, 0.04, -0.11)) < 0.35)
    assert(gap(sight.bounds, V(0, 0, -eye.length() - 2)) > 0.59)
  }
}

test('low branches clear the board and rider on both edges and through a spinning grab', () => {
  const rider = player()
  const sight = foliageWindow()
  for (const side of [-1, 1]) {
    const p = V(1024, 1948, -5500)
    rider.root.position.copy(p)
    rider.root.rotation.set(0.32, side * 1.15, -0.18, 'YXZ')
    const carve = { cant: side * 0.83, lean: side * 0.68, pressure: 1, transfer: 0.6, brake: 0.9 }
    rider.pose(-0.7 * side, 1, 1, 0, side, 0.35, 1, false, {}, false, 0, 0, 0, 0, 0, 1, null, carve)
    checkPose(rider, p, sight, 1.25)
    p.y += 2.7
    rider.root.position.copy(p)
    rider.root.rotation.set(0.08, side * 2.5, 0, 'YXZ')
    rider.pose(0, 2, 1, side, 0, 0.7)
    checkPose(rider, p, sight, 0.9)
  }
})

test('the opening follows the displaced body and both ends of a strapped or carried board in a fall', () => {
  const sight = foliageWindow()
  const p = V(-9482, 2010, 853)
  for (const kind of ['board', 'walk']) {
    const actor = player(kind)
    for (const side of [-1, 1]) {
      actor.root.position.copy(p)
      actor.root.rotation.set(0.2, 1.5, -0.11, 'YXZ')
      actor.pose()
      if (kind === 'board') {
        poseBoardFall(actor, { age: 0.42, side, tilt: 1, force: 0.7, rise: 1.4, duration: 1.08 })
      } else {
        braceFall(actor, kind, 0.42, side)
        actor.root.translateX(0.63 * side)
        actor.root.translateY(0.22)
        actor.root.rotateZ(1.46 * side)
      }
      checkPose(actor, p, sight, 0.62)
    }
  }
})

test('first person and interior views discard the previous chase camera opening', () => {
  const actor = player()
  const sight = foliageWindow()
  const camera = new PerspectiveCamera()
  const p = V()
  actor.pose()
  camera.position.set(0, 2.1, -4)
  camera.lookAt(p)
  sight.fit(camera, p, actor)
  assert(sight.bounds.max.z > 4)
  actor.root.visible = false
  camera.position.set(0, 1.58, 0)
  camera.lookAt(0, 1.4, 8)
  sight.fit(camera, p, actor)
  assert(gap(sight.bounds, V(0, 0, -0.8)) < 0.35)
  assert(gap(sight.bounds, V(0, 0, -2)) > 0.59)
  sight.clear()
  assert(sight.bounds.isEmpty())
})
