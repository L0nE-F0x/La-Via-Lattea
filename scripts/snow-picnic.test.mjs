import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Scene } from 'three/webgpu'
import { villageSurface } from '../src/base-ground.js'
import { V } from '../src/geometry.js'
import { person } from '../src/people.js'
import { held, tipAfter } from '../src/picnic-kit.js'
import { riders } from '../src/rider-kit.js'
import { contactAge, createSnowPicnic, layout, mouthAction, picnicSite } from '../src/snow-picnic.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { skinSuit } from '../src/wardrobe.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const snow = createSnowSurface(atlas.runs)
const ground = villageSurface(height, snow, 1.5)
const near = (a, b, e = 1e-5) => assert(Math.abs(a - b) < e, a + ' != ' + b)
const foods = ['sandwich', 'chocolate', 'apple', 'water', 'tea']

// Stops beside the pistes above Sestriere, from nearly flat to the limit.
const sites = []
for (const run of atlas.runs) {
  for (let i = 4; i < run.p.length && sites.length < 48; i += 9) {
    const [x, z] = run.p[i]
    if (Math.hypot(x - 59, z - 412) > 3200) continue
    for (const [dx, dz] of [
      [34, 0],
      [0, 34],
    ]) {
      const p = [x + dx, z + dz]
      const site = picnicSite(ground, p, 0.6)
      if (!snow.contains(...p) && site.ok) sites.push({ p, ...site })
    }
  }
}
sites.sort((a, b) => a.grade - b.grade)

function picnic(kit) {
  const scene = new Scene()
  return createSnowPicnic({ scene, camera: { aspect: 1.78 }, terrain: { height } }, { kit })
}
// Choose the food, then let it arrive before the bite.
function bite(scene, at, food, actionAge, more = {}) {
  scene.show({ ...at, ground, time: 10, food, actionAge: Infinity, ...more })
  const shot = scene.show({ ...at, ground, time: 30, food, actionAge, ...more })
  scene.root.updateMatrixWorld(true)
  return shot
}
const world = (node, x = 0, y = 0, z = 0) => node.localToWorld(V(x, y, z))
const find = (scene, name) => scene.root.getObjectByName(name)

function segment(p, a, b) {
  const ab = b.clone().sub(a)
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()))
  return a.clone().addScaledVector(ab, t).distanceTo(p)
}

test('a stop is accepted on real off-piste snow and refused when steep or broken', () => {
  assert(sites.length >= 30, 'found ' + sites.length)
  assert(sites[0].grade < 0.12 && sites.at(-1).grade > 0.35)
  for (const { p, yaw, grade } of sites) {
    if (grade < 0.1) continue
    // The rider looks downhill.
    assert(ground(p[0] + 2 * Math.sin(yaw), p[1] + 2 * Math.cos(yaw)) < ground(...p))
  }
  assert.equal(picnicSite((x) => x * 0.7, [0, 0]).reason, 'steep')
  assert.equal(picnicSite((x, z) => (Math.hypot(x - 0.9, z) < 0.3 ? 0.5 : 0), [0, 0]).reason, 'uneven')
  near(picnicSite(() => 4, [0, 0], 1.23).yaw, 1.23)
})

test('boots, pack, cloth, board and helmet all meet the live snow', () => {
  const scene = picnic()
  for (const { p, yaw } of sites) {
    bite(scene, { p, yaw }, 'sandwich', Infinity)
    const gap = (v) => v.y - ground(v.x, v.z)
    for (const { shoe } of scene.actor.limbs) {
      const sole = []
      for (const x of [-0.06, 0.06]) for (const z of [-0.105, 0.2]) sole.push(gap(world(shoe, x, 0, z)))
      const low = Math.min(...sole)
      assert(low > -0.03 && low < -0.005, 'sole ' + low)
    }
    const cloth = find(scene, 'PicnicCloth'),
      seat = find(scene, 'PicnicSeat')
    for (let x = -0.28; x < 0.3; x += 0.07)
      for (let z = -0.2; z < 0.22; z += 0.08) {
        const h = gap(world(cloth, x, 0, z))
        assert(h > 0 && h < 0.045, 'cloth ' + h)
      }
    for (const x of [-0.2, 0.2]) for (const z of [-0.1, 0.1]) assert(gap(world(seat, x, 0, z)) < 0.001)
    assert(gap(world(seat, 0, 0.165, 0)) > 0.07)
    const tail = gap(world(find(scene, 'PicnicBoard'), 0, 0.02, -0.846))
    assert(tail < -0.2 && tail > -0.36, 'tail ' + tail)
    const flask = find(scene, 'PicnicFlask')
    for (const [x, z] of [
      [0.036, 0],
      [-0.036, 0],
      [0, 0.036],
      [0, -0.036],
    ])
      assert(gap(world(flask, x, 0, z)) < 0.05)
    near(world(flask, 0, 1, 0).sub(world(flask)).y, 1)
    // The whole scene fits the radius promised to the caller.
    for (const at of [layout.board, layout.helmet, ...Object.values(layout.boots)])
      assert(Math.hypot(...at) + 0.2 < layout.radius)
    assert(Math.hypot(layout.cloth[0], layout.cloth[1]) + 0.37 < layout.radius)
  }
})

test('the rider keeps natural joints through every reach, bite and sip', () => {
  const scene = picnic()
  for (const at of [sites[0], sites[sites.length >> 1], sites.at(-1)])
    for (const from of [null, ...foods])
      for (const to of [null, ...foods]) {
        scene.hide()
        scene.show({ ...at, ground, time: 10, food: from })
        for (let i = 0; i <= 60; i++) {
          const t = i / 15
          scene.show({ ...at, ground, time: 20 + t, food: to, actionAge: to ? t : Infinity })
          near(scene.actor.strain, 0)
          const { torso, limbs } = scene.actor
          for (const { s, upper, fore, hand, thigh, calf, shoe } of limbs) {
            const label = [from, to, t, s].join(' ')
            near(thigh.scale.y, 0.434)
            near(calf.scale.y, 0.422)
            near(upper.scale.y, 0.321)
            near(fore.scale.y, 0.283)
            near(fore.position.distanceTo(hand.position), 0.283, 1e-4)
            near(upper.position.distanceTo(fore.position), 0.321, 1e-4)
            const ankle = V(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
            near(calf.position.distanceTo(ankle), 0.422, 1e-4)
            const down = (part) => V(0, -1, 0).applyQuaternion(part.quaternion)
            const elbow = Math.PI - down(upper).angleTo(down(fore))
            const knee = Math.PI - down(thigh).angleTo(down(calf))
            assert(elbow > 0.55 && elbow < 3.1, 'elbow ' + elbow + ' ' + label)
            assert(knee > 1 && knee < 2.9, 'knee ' + knee)
            assert(
              down(fore).angleTo(down(hand)) < 1.52,
              'wrist ' + down(fore).angleTo(down(hand)) + ' ' + label,
            )
            // Wrists stay outside the trouser leg and the jacket.
            assert(segment(hand.position, thigh.position, calf.position) > 0.085, 'thigh ' + label)
            assert(segment(hand.position, calf.position, ankle) > 0.085, 'shin ' + label)
            const chest = hand.position
              .clone()
              .sub(torso.position)
              .applyQuaternion(torso.quaternion.clone().invert())
            assert(Math.hypot(chest.x / 0.18, chest.z / 0.14) > 1 || chest.y > 0.55, 'chest ' + label)
          }
        }
      }
})

test('every rider brings each food and drink to their own lips', () => {
  for (const rider of riders.keys()) {
    const scene = picnic({ rider, cut: rider % 3, dye: rider + 1, pants: rider, deck: rider })
    for (const food of foods)
      for (const eaten of held[food].bites ? [1, 2, 3] : [0]) {
        scene.hide()
        bite(scene, sites[4], food, 0.95, { eaten })
        const neck = scene.actor.helmet.parent
        const item = find(scene, 'Picnic-' + food)
        const mouth = world(neck, 0, -0.075, 0.103)
        // The rim is a ring. Solid food meets the lips at its bitten end.
        const points = []
        const top = tipAfter(food, eaten)
        if (food === 'tea')
          for (let i = 0; i < 48; i++)
            points.push(world(item, held.tea.t * Math.sin(i), held.tea.top, held.tea.t * Math.cos(i)))
        else points.push(world(item, 0, top, 0))
        const reach = Math.min(...points.map((p) => p.distanceTo(mouth)))
        assert(reach < 0.022, riders[rider].name + ' ' + food + ' ' + reach)
        // The glove holding it stays off the face.
        const { hand } = scene.actor.limbs[food === 'tea' ? 1 : 0]
        const centre = world(neck, 0, -0.01, 0)
        assert(world(hand).distanceTo(centre) > 0.13)
      }
    scene.dispose()
  }
})

// The player's own full-detail garment. Its texture is not needed here.
function garment(name) {
  const bytes = readFileSync('public/' + name + '.glb')
  const json = bytes.readUInt32LE(12)
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + json))
  const geometry = new BufferGeometry()
  const { POSITION, NORMAL } = data.meshes[0].primitives[0].attributes
  for (const [key, id] of [
    ['position', POSITION],
    ['normal', NORMAL],
  ]) {
    const a = data.accessors[id],
      view = data.bufferViews[a.bufferView]
    assert.equal(a.componentType, 5126)
    const values = []
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < 3; k++)
        values.push(
          bytes.readFloatLE(
            28 + json + (view.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (view.byteStride ?? 12) + 4 * k,
          ),
        )
    geometry.setAttribute(key, new Float32BufferAttribute(values, 3))
  }
  return new Mesh(geometry, new MeshBasicMaterial())
}

test('the skinned suits rest on the pad without sinking through the pack', () => {
  const p = V()
  for (const name of ['rider', 'shell', 'puffer', 'anorak'])
    for (const at of [sites[0], sites.at(-1)]) {
      const scene = picnic()
      bite(scene, at, null, Infinity)
      const suit = skinSuit(garment(name), 'picnic-' + name, 1, scene.actor)
      scene.actor.frame.children[0].add(suit)
      scene.root.updateMatrixWorld(true)
      suit.skeleton.update()
      const seat = find(scene, 'PicnicSeat')
      let low = Infinity
      const { position } = suit.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < 0.62 || position.getY(i) > 1.1) continue
        suit.getVertexPosition(i, p).applyMatrix4(suit.matrixWorld)
        seat.worldToLocal(p)
        if (Math.abs(p.x) < 0.2 && Math.abs(p.z) < 0.15) low = Math.min(low, p.y)
      }
      // The pad's pressed top is 16 cm above the base of the pack.
      assert(low > 0.135 && low < 0.175, name + ' ' + low)
    }
})

test('bites leave the food on contact and a new stop has a full meal', () => {
  const scene = picnic()
  const show = (time, food, actionAge, more) =>
    scene.show({ ...sites[2], ground, time, food, actionAge, ...more })
  const left = () => find(scene, 'Picnic-sandwich').userData.bites
  show(0, 'sandwich')
  show(5, 'sandwich')
  for (let n = 1; n <= 4; n++) {
    const at = 5 * n
    show(at + contactAge - 0.05, 'sandwich', contactAge - 0.05)
    assert.equal(left(), Math.min(3, n - 1))
    for (const t of [contactAge + 0.01, 1.5, 3]) show(at + t, 'sandwich', t)
    assert.equal(left(), Math.min(3, n))
  }
  scene.hide()
  assert.equal(left(), 0)
  // With an explicit count the bite in progress shows its old size first.
  show(40, 'sandwich')
  show(45, 'sandwich', 0.3, { eaten: 1 })
  assert.equal(left(), 0)
  show(46, 'sandwich', 1.3, { eaten: 1 })
  assert.equal(left(), 1)
  // Food requested together with a bite is fetched before it is eaten.
  scene.hide()
  show(60, null)
  show(61, 'apple', 0)
  show(62, 'apple', 1)
  assert.equal(find(scene, 'Picnic-apple').userData.bites, 0)
  show(63.2, 'apple', 2.2)
  assert.equal(find(scene, 'Picnic-apple').userData.bites, 1)
})

test('motion is smooth, holds still when paused and returns to rest', () => {
  const scene = picnic()
  const at = sites[6]
  const hands = () => scene.actor.limbs.map(({ hand }) => hand.position.clone())
  scene.show({ ...at, ground, time: 0, age: 0 })
  let previous = null
  const script = [null, 'sandwich', 'tea', 'water', 'apple', 'chocolate', null]
  for (let i = 0; i < script.length * 6 * 60; i++) {
    const time = i / 60
    const step = Math.floor(time / 6)
    const since = time - step * 6
    scene.show({
      ...at,
      ground,
      time,
      age: time,
      food: script[step],
      actionAge: since > 1.5 ? since - 1.5 : Infinity,
    })
    const now = hands()
    if (previous)
      for (const j of [0, 1]) assert(now[j].distanceTo(previous[j]) < 0.07, script[step] + ' ' + since)
    previous = now
  }
  const state = { ...at, ground, time: 50, age: 50, food: 'tea', actionAge: 1.1 }
  scene.show(state)
  const still = hands()
  scene.show(state)
  for (const [j, p] of hands().entries()) near(p.distanceTo(still[j]), 0)
  assert.deepEqual(mouthAction('apple', -1), mouthAction(null, Infinity))
  near(mouthAction('tea', 3).raise, 0)
  near(mouthAction('sandwich', 6).chew, 0)
})

test('the camera stays above the snow with the rider and lunch in frame', () => {
  const scene = picnic()
  for (const { p, yaw } of sites)
    for (const aspect of [0.46, 0.75, 1.78, 2.3]) {
      const shot = bite(scene, { p, yaw }, null, Infinity, { aspect })
      assert(shot.eye.y - ground(shot.eye.x, shot.eye.z) > 0.31)
      const forward = shot.aim.clone().sub(shot.eye).normalize()
      const side = forward
        .clone()
        .cross(V(0, 1, 0))
        .normalize()
      const above = side.clone().cross(forward)
      const tall = Math.tan((shot.fov * Math.PI) / 360)
      for (const node of [
        scene.actor.helmet,
        find(scene, 'PicnicCloth'),
        find(scene, 'PicnicSeat'),
        ...scene.actor.limbs.flatMap(({ hand, shoe }) => [hand, shoe]),
      ]) {
        const to = world(node).sub(shot.eye)
        const depth = to.dot(forward)
        assert(depth > 1)
        assert(Math.abs(to.dot(side)) < depth * tall * aspect, 'side ' + aspect)
        assert(Math.abs(to.dot(above)) < depth * tall, 'height ' + aspect)
      }
      for (const look of [-3, -1.5, 1.5, 3])
        for (const lookUp of [-1, 0, 1]) {
          const { eye } = scene.show({ p, yaw, ground, time: 30, look, lookUp, aspect })
          assert(eye.y - ground(eye.x, eye.z) > 0.31)
        }
    }
})

test('hiding and changing rider leave the live actors and shared art alone', () => {
  const live = person('seat')
  live.pose(0, 0, 0, 0, 0, 0, 2)
  const before = live.limbs.map(({ hand }) => hand.geometry)
  let kit = { rider: 0, cut: 0, dye: 0, pants: 0, deck: 0 }
  const scene = new Scene()
  const lunch = createSnowPicnic({ scene, camera: { aspect: 1 }, terrain: { height } }, { kit: () => kit })
  assert.equal(lunch.visible, false)
  lunch.show({ ...sites[0], time: 1, food: 'tea' })
  assert.equal(lunch.visible, true)
  const first = lunch.actor
  lunch.hide()
  assert.equal(lunch.visible, false)
  lunch.show({ ...sites[0], time: 2 })
  assert.equal(lunch.actor, first)
  const children = lunch.root.children.length
  kit = { ...kit, rider: 2, deck: 3 }
  lunch.show({ ...sites[0], time: 3 })
  assert.notEqual(lunch.actor, first)
  assert.equal(first.root.parent, null)
  assert.equal(lunch.root.children.length, children)
  for (const [i, { hand }] of live.limbs.entries()) assert.equal(hand.geometry, before[i])
  let triangles = 0,
    draws = 0
  lunch.root.traverseVisible((m) => {
    if (!m.isMesh) return
    draws++
    triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
  })
  assert(draws < 45 && triangles < 95000, draws + ' draws, ' + triangles)
  lunch.dispose()
  assert.equal(scene.children.length, 0)
  lunch.dispose()
})
